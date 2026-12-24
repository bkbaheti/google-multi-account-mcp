// Walks one server through the start of an authorization and the ways its loopback
// callback can refuse a request. Returns what was observed, with random values replaced.
import { connect } from 'node:net';
import { Server } from './server.mjs';

function parseStart(text) {
  const url = new URL(
    text.split('\n').find((line) => line.startsWith('https://accounts.google.com/')) ??
      'https://invalid/',
  );
  const sessionId = /Session ID: (\S+)/.exec(text)?.[1] ?? '';
  return {
    url,
    sessionId,
    redirect: url.searchParams.get('redirect_uri') ?? '',
    state: url.searchParams.get('state') ?? '',
  };
}

// The reply text with the values that differ on every run replaced by their names.
function stable(text, start) {
  return text
    .replaceAll(start.url.toString(), '<auth-url>')
    .replaceAll(start.sessionId, '<session>')
    .replaceAll(start.state, '<state>');
}

async function fetchText(url) {
  const response = await fetch(url);
  return `${response.status} ${await response.text()}`;
}

async function oneFlow(server, tool, args, visit) {
  const started = await server.tool(tool, args);
  const start = parseStart(started.text);
  const params = [...start.url.searchParams.keys()];
  const seen = {
    started: stable(started.text, start),
    isError: started.isError,
    paramNames: params,
    fixedParams: Object.fromEntries(
      params
        .filter((name) => !['state', 'code_challenge', 'redirect_uri'].includes(name))
        .map((name) => [name, start.url.searchParams.get(name)]),
    ),
    redirectFull: start.redirect,
    redirectShape: start.redirect.replace(/:\d+\//, ':<port>/'),
    challengeLength: (start.url.searchParams.get('code_challenge') ?? '').length,
    stateLength: start.state.length,
    sessionShape: start.sessionId.replace(/[0-9a-f]/g, 'x'),
    visits: [],
  };
  for (const path of visit(start)) {
    seen.visits.push(
      await fetchText(`${start.redirect.replace('/callback', '')}${path}`).catch(
        (error) => `fetch failed: ${error.cause?.code ?? error.message}`,
      ),
    );
    seen.visits.push(
      stable(
        (await server.tool('google_check_pending_auth', { sessionId: start.sessionId })).text,
        start,
      ),
    );
  }
  return seen;
}

export async function oauthScenario(homeDir, command, args, pathWithStubOpen, online) {
  const server = new Server(command, args, homeDir, { PATH: pathWithStubOpen });
  await server.initialize();
  const flows = [];
  // A request for another path is refused and leaves the session pending; a denied consent fails it.
  flows.push(
    await oneFlow(server, 'google_add_account', { capabilities: ['mail:read'] }, () => [
      '/favicon.ico',
      '/callback?error=access_denied',
    ]),
  );
  // A callback with the wrong state is refused as a possible forgery.
  flows.push(
    await oneFlow(
      server,
      'google_add_account',
      { presets: ['scheduler'], capabilities: ['drive:appfiles'] },
      () => ['/callback?code=4%2F0AbCd&state=not-the-state'],
    ),
  );
  // A callback without a code fails the session.
  flows.push(
    await oneFlow(server, 'google_add_account', { capabilities: ['calendar:read'] }, (start) => [
      `/callback?state=${start.state}`,
    ]),
  );
  // A made-up code reaches Google, which refuses it.
  if (online)
    flows.push(
      await oneFlow(server, 'google_add_account', { capabilities: ['mail:read'] }, (start) => [
        `/callback?code=4%2F0AbCdEfGh-made-up&state=${start.state}`,
      ]),
    );
  // A connection to the callback port that sends nothing must not stop the server answering.
  const idle = await oneFlow(
    server,
    'google_add_account',
    { capabilities: ['mail:read'] },
    () => [],
  );
  const port = Number(/:(\d+)\/callback/.exec(idle.redirectFull)?.[1] ?? 0);
  const socket = connect(port, '127.0.0.1');
  await new Promise((resolve) => socket.once('connect', resolve));
  const answered = await Promise.race([
    server.request('ping').then((reply) => reply !== null),
    new Promise((resolve) => setTimeout(() => resolve(false), 5000)),
  ]);
  socket.destroy();
  delete idle.redirectFull;
  flows.push({ ...idle, answersWhileACallbackConnectionIsIdle: answered });
  for (const flow of flows) delete flow.redirectFull;
  server.close();
  return flows;
}
