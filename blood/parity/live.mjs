// Seeds an account with a token Google will refuse, then calls tools that reach Google.
// Both servers must report Google's refusal the same way. Nothing here needs a real account.
import { createCipheriv, createHash, pbkdf2Sync, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Server } from './server.mjs';

const ALL_SCOPES = [
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.labels',
  'https://www.googleapis.com/auth/gmail.settings.basic',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.events',
];
const MAIL_ONLY = [
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/gmail.readonly',
];

const accounts = [
  {
    id: '6f1d2c3b-4a59-4e68-9b7a-0c1d2e3f4a5b',
    email: 'priya.nair@example.org',
    alias: 'work',
    labels: ['work'],
    scopes: ALL_SCOPES,
    addedAt: '2026-03-02T09:15:00.000Z',
  },
  {
    id: '0b9a8c7d-6e5f-4a3b-8c2d-1e0f9a8b7c6d',
    email: 'tomas.berg@example.org',
    alias: 'mailonly',
    labels: [],
    scopes: MAIL_ONLY,
    addedAt: '2026-04-11T16:40:00.000Z',
  },
  // This account's token expired long ago, so the first call tries to refresh it.
  {
    id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f',
    email: 'meera.iyer@example.org',
    alias: 'stale',
    labels: [],
    scopes: MAIL_ONLY,
    addedAt: '2026-05-20T08:05:00.000Z',
    expiresAt: 1000,
  },
];

// Writes a token file in the format both servers read.
function writeToken(tokensDir, account) {
  const salt = randomBytes(32);
  // The TypeScript server writes a 16-byte nonce and the Blood server a 12-byte one. Each reads both.
  const iv = randomBytes(account.alias === 'work' ? 16 : 12);
  const key = pbkdf2Sync('parity-passphrase', salt, 100000, 32, 'sha256');
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const token = {
    accessToken: 'ya29.not-a-real-token-for-parity',
    refreshToken: '1//not-a-real-refresh-token',
    expiresAt: account.expiresAt ?? 4102444800000,
    scopes: account.scopes,
  };
  const sealed = Buffer.concat([
    cipher.update(JSON.stringify({ accountId: account.id, token }), 'utf8'),
    cipher.final(),
  ]);
  const name = `token-${createHash('sha256').update(account.id).digest('hex').slice(0, 16)}.enc`;
  writeFileSync(
    join(tokensDir, name),
    [salt, iv, cipher.getAuthTag(), sealed].map((part) => part.toString('base64')).join(':'),
    { mode: 0o600 },
  );
}

export function seedHome(homeDir) {
  const configDir = join(homeDir, '.config', 'mcp-google');
  const tokensDir = join(configDir, 'tokens');
  mkdirSync(tokensDir, { recursive: true, mode: 0o700 });
  writeFileSync(
    join(configDir, 'config.json'),
    JSON.stringify(
      { version: 1, accounts: accounts.map(({ expiresAt, ...account }) => account) },
      null,
      2,
    ),
  );
  for (const account of accounts) writeToken(tokensDir, account);
}

export const liveCalls = [
  ['gmail_list_labels', { accountId: 'work' }],
  [
    'gmail_search_messages',
    { accountId: 'priya.nair@example.org', query: 'is:unread newer_than:2d', maxResults: 5 },
  ],
  ['gmail_get_message', { accountId: 'work', messageId: '18f3a9c2d4e5b6a7', format: 'metadata' }],
  ['gmail_get_thread', { accountId: 'work', threadId: '18f3a9c2d4e5b6a7' }],
  [
    'gmail_get_messages_batch',
    { accountId: 'work', messageIds: ['18f3a9c2d4e5b6a7', '18f3a9c2d4e5b6a8'] },
  ],
  ['gmail_list_filters', { accountId: 'work' }],
  ['gmail_get_vacation', { accountId: 'work' }],
  [
    'gmail_create_draft',
    {
      accountId: 'work',
      to: 'meera.iyer@example.org',
      subject: 'Quarterly plan',
      body: 'Draft attached below.',
    },
  ],
  ['gmail_trash', { accountId: 'work', messageId: '18f3a9c2d4e5b6a7' }],
  ['gmail_trash', { accountId: 'work', messageId: '18f3a9c2d4e5b6a7', confirm: true }],
  ['drive_search_files', { accountId: 'work', query: 'roadmap' }],
  ['drive_list_files', { accountId: 'work' }],
  ['drive_get_file', { accountId: 'work', fileId: '1xQ7rT9aBcDeFgHiJkLmNoPqRsTuVwXyZ' }],
  ['drive_get_file_content', { accountId: 'work', fileId: '1xQ7rT9aBcDeFgHiJkLmNoPqRsTuVwXyZ' }],
  ['drive_list_shared_drives', { accountId: 'work' }],
  ['drive_create_folder', { accountId: 'work', name: 'Planning 2027' }],
  ['calendar_list_calendars', { accountId: 'work' }],
  [
    'calendar_list_events',
    { accountId: 'work', timeMin: '2026-12-01T00:00:00Z', timeMax: '2026-12-31T00:00:00Z' },
  ],
  ['calendar_get_event', { accountId: 'work', eventId: '5tq9v2k1m3n4p5q6r7s8t9u0v1' }],
  [
    'calendar_freebusy',
    { accountId: 'work', timeMin: '2026-12-24T00:00:00Z', timeMax: '2026-12-25T00:00:00Z' },
  ],
  [
    'calendar_create_event',
    {
      accountId: 'work',
      summary: 'Design review',
      start: '2026-12-28T10:00:00+05:30',
      end: '2026-12-28T11:00:00+05:30',
    },
  ],
  // Gates: an account that lacks the capability is refused before any call to Google.
  ['drive_search_files', { accountId: 'mailonly', query: 'roadmap' }],
  [
    'gmail_create_draft',
    { accountId: 'mailonly', to: 'meera.iyer@example.org', subject: 'Hello', body: 'Hi' },
  ],
  ['calendar_list_calendars', { accountId: 'mailonly' }],
  ['gmail_list_filters', { accountId: 'mailonly' }],
  // A refresh with a made-up refresh token, which Google refuses.
  ['gmail_list_labels', { accountId: 'stale' }],
  ['gmail_search_messages', { accountId: 'stale', query: 'from:billing' }],
  ['google_remove_account', { accountId: 'stale' }],
  ['google_reauth_account', { accountId: 'work', capabilities: ['mail:read'] }],
  ['google_set_account_alias', { accountId: 'mailonly', alias: 'Work' }],
  ['google_set_account_description', { accountId: 'mailonly', description: 'Personal mail' }],
  ['google_list_accounts', {}],
];

export async function liveScenario(homeDir, command, args) {
  seedHome(homeDir);
  const server = new Server(command, args, homeDir);
  await server.initialize();
  const seen = [];
  for (const [name, args_] of liveCalls) {
    const reply = await server.tool(name, args_);
    // `lastUsedAt` is the time of the call.
    seen.push({
      call: `${name} ${JSON.stringify(args_)}`,
      isError: reply.isError,
      text: reply.text.replace(/"lastUsedAt": "[^"]+"/g, '"lastUsedAt": "<now>"'),
    });
  }
  const resource = await server.request('resources/read', { uri: 'accounts://list' });
  seen.push({
    call: 'resources/read accounts://list',
    isError: false,
    text: JSON.stringify(resource),
  });
  server.close();
  return seen;
}
