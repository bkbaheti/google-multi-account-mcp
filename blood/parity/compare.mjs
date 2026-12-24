// Runs the TypeScript server and the Blood server through the same requests and reports
// every reply that differs. Exit status 1 when any differ.
//
// usage: node compare.mjs [--offline] [path-to-blood-binary]
//
// Three parts:
//   requests  protocol, validation and account-store replies (no network)
//   oauth     starting an authorization and the loopback callback's refusals
//   live      tools that reach Google with a token Google refuses (needs network)
// With --offline the parts that need Google are skipped.
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { liveScenario } from './live.mjs';
import { oauthScenario } from './oauth.mjs';
import { requests } from './requests.mjs';
import { ask } from './run.mjs';
import { wireScenario } from './wire.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const flags = process.argv.slice(2).filter((arg) => arg.startsWith('--'));
const online = !flags.includes('--offline');
const bloodBinary = resolve(
  process.argv.slice(2).find((arg) => !arg.startsWith('--')) ?? join(here, '..', 'mcp-google'),
);
const typescript = ['node', [resolve(here, '..', '..', 'dist', 'cli.js')]];
const blood = [bloodBinary, []];
const home = (name) => mkdtempSync(join(tmpdir(), `mcp-parity-${name}-`));

// The TypeScript server opens the system browser. A do-nothing `open` first on PATH keeps
// the check from opening real consent pages.
const stubBin = home('bin');
for (const name of ['open', 'xdg-open']) {
  writeFileSync(join(stubBin, name), '#!/bin/sh\nexit 0\n');
  chmodSync(join(stubBin, name), 0o755);
}
const stubPath = `${stubBin}:${process.env.PATH}`;

let different = 0;
let total = 0;
function check(label, expected, actual) {
  total += 1;
  if (expected === actual) return;
  different += 1;
  console.log(`DIFFERENT ${label}\n  typescript: ${expected}\n  blood:      ${actual}\n`);
}

// Fields that differ between two builds of the same code.
function withoutBuild(request, reply) {
  const text = JSON.stringify(reply);
  if (request.params?.name !== 'google_version') return text;
  return text
    .replace(/\\"commit\\": \\"[^"]*\\"/, '\\"commit\\": \\"-\\"')
    .replace(/\\"buildDate\\": \\"[^"]*\\"/, '\\"buildDate\\": \\"-\\"');
}

const [tsReplies, bloodReplies] = await Promise.all([
  ask(home('ts'), ...typescript, requests),
  ask(home('blood'), ...blood, requests),
]);
tsReplies.forEach((entry, index) => {
  const label = `request ${index + 1}: ${entry.request.method} ${entry.request.params?.name ?? ''} ${JSON.stringify(entry.request.params?.arguments ?? '')}`;
  check(
    label,
    withoutBuild(entry.request, entry.reply),
    withoutBuild(entry.request, bloodReplies[index].reply),
  );
});
const requestsTotal = total;

const [tsFlows, bloodFlows] = await Promise.all([
  oauthScenario(home('ts'), ...typescript, stubPath, online),
  oauthScenario(home('blood'), ...blood, stubPath, online),
]);
tsFlows.forEach((flow, index) => {
  for (const key of Object.keys(flow))
    check(
      `oauth flow ${index + 1}: ${key}`,
      JSON.stringify(flow[key]),
      JSON.stringify(bloodFlows[index][key]),
    );
});
const oauthTotal = total - requestsTotal;

let liveTotal = 0;
if (online) {
  const [tsLive, bloodLive] = await Promise.all([
    liveScenario(home('ts'), ...typescript),
    liveScenario(home('blood'), ...blood),
  ]);
  tsLive.forEach((entry, index) => {
    check(
      `live: ${entry.call}`,
      JSON.stringify([entry.isError, entry.text]),
      JSON.stringify([bloodLive[index].isError, bloodLive[index].text]),
    );
  });
  liveTotal = total - requestsTotal - oauthTotal;
}

// A request in a form that ignores what may differ without changing its meaning: the
// order of query parameters and JSON keys, MIME boundaries, and generated ids and dates.
function sorted(value) {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sorted(value[key])]),
    );
  return value;
}
function plainMime(text) {
  return text
    .replace(/boundary="?([^"\r\n;]+)"?/g, 'boundary=<b>')
    .replace(/^--[^\r\n]+/gm, '--<b>')
    .replace(/^(Message-ID|Date): .*$/gim, '$1: <generated>');
}
function canonical(request) {
  const url = new URL(request.url);
  const query = [...url.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b));
  let body = request.body;
  try {
    const json = JSON.parse(body);
    const withRaw = (node) => {
      if (node && typeof node === 'object') {
        for (const key of Object.keys(node)) {
          if (key === 'raw' && typeof node[key] === 'string')
            node[key] = plainMime(Buffer.from(node[key], 'base64url').toString('utf8'));
          else if (key === 'requestId') node[key] = '<generated>';
          else withRaw(node[key]);
        }
      }
      return node;
    };
    body = JSON.stringify(sorted(withRaw(json)));
  } catch {
    body = plainMime(body);
  }
  return JSON.stringify({
    method: request.method,
    url: `${url.origin}${url.pathname}`,
    query,
    contentType: plainMime(request.contentType).replace(/;\s*charset=utf-8/i, ''),
    body,
  });
}

let wireTotal = 0;
if (online) {
  const preload = ['--import', resolve(here, 'trace-requests.mjs')];
  const [tsWire, bloodWire] = await Promise.all([
    wireScenario(home('ts'), typescript[0], typescript[1], preload),
    wireScenario(home('blood'), blood[0], blood[1]),
  ]);
  const before = total;
  tsWire.forEach((entry, index) => {
    check(
      `wire requests: ${entry.call}`,
      JSON.stringify(entry.requests.map(canonical)),
      JSON.stringify(bloodWire[index].requests.map(canonical)),
    );
    check(
      `wire reply: ${entry.call}`,
      JSON.stringify([entry.isError, entry.text]),
      JSON.stringify([bloodWire[index].isError, bloodWire[index].text]),
    );
  });
  wireTotal = total - before;
}

console.log(
  `requests ${requestsTotal}, oauth ${oauthTotal}, live ${online ? liveTotal : 'skipped'}, wire ${online ? wireTotal : 'skipped'}: ${total - different} of ${total} identical`,
);
process.exit(different === 0 ? 0 : 1);
