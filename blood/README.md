# mcp-google in Blood

This folder holds a rewrite of the server in [Blood](https://blood-lang.org), a pre-alpha
systems language. It builds one native binary that speaks MCP on standard input and output.
It offers the same 66 tools, 7 prompts and 2 resources as the TypeScript server and reads
the same config file and stored tokens.

The TypeScript server in `src/` is unchanged and stays the published package.

## Read this first

- Blood is pre-alpha. Its authors promise no backward compatibility before 1.0, and this
  port is pinned to Blood 0.0.22.
- HTTPS to Google uses Blood's own TLS 1.3 and certificate code. Its authors mark that code
  **unaudited and not for production**. Treat this binary as experimental for real accounts
  until that changes.
- The token-file encryption uses Blood's standard AES-GCM and PBKDF2, which carry the same
  warning.

## Build and run

You need Blood 0.0.22 and Clang 16 or newer. Install Blood with its
[installer](https://github.com/anomalyco/blood/blob/dev/tools/install/install.sh), then:

```sh
cd blood
blood pkg fetch       # once, on a fresh checkout
./build.sh            # writes ./mcp-google, stamped with the commit and build time
```

Point an MCP client at the binary:

```json
{ "mcpServers": { "google": { "command": "/absolute/path/to/blood/mcp-google" } } }
```

## Test

```sh
cd blood
blood test            # unit tests, with Google and the filesystem replaced by fakes
blood check           # types and ownership for all code, tested or not
```

One test talks to the real system keychain, under its own service name
`mcp-google-selftest`. It runs only when asked:

```sh
MCP_GOOGLE_TEST_KEYCHAIN=1 blood test -k 'real keychain'
```

The parity check runs the TypeScript server and the Blood binary through the same requests
and fails when any reply differs:

```sh
pnpm install --ignore-scripts && pnpm run build   # in the repo root, once
cd blood && ./build.sh
node parity/compare.mjs             # all three parts
node parity/compare.mjs --offline   # skip the parts that reach Google
```

It has four parts.

| Part | What it covers | Needs network |
|---|---|---|
| requests | Protocol replies, argument validation, account tools, prompts, resources | no |
| oauth | Starting an authorization, and each way the loopback callback refuses a request | one step |
| live | 33 tool calls that reach Google with a token Google refuses, a failed refresh and a revoke | yes |
| wire | Every Gmail, Drive and Calendar tool once: the method, URL, query and body each server sends to Google | yes |

The live and wire parts need no Google account. They seed a made-up token, so Google
refuses every call and nothing is read or changed. What is compared is each request as it
leaves the server and how each server reports the refusal. It runs the servers with a temporary home folder and the
file token store, so it never touches your keychain or your real config. Install with
`--ignore-scripts` so the TypeScript server also uses the file store.

## Configuration

The config file, its location and the OAuth client settings are the same as the TypeScript
server's: `~/.config/mcp-google/config.json`, `MCP_GOOGLE_CONFIG_PATH`, `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET` and `MCP_GOOGLE_PASSPHRASE`.

Three settings are new:

| Variable | Effect |
|---|---|
| `MCP_GOOGLE_TOKEN_STORE` | `keychain` or `file` picks the token store. Unset, the keychain is used when it answers. |
| `MCP_GOOGLE_NO_BROWSER` | Any value stops the server from opening the browser on add and reauth. The URL is still returned. |
| `MCP_GOOGLE_TRACE_REQUESTS` | Any value logs each outgoing request to standard error: method, URL, content type and body. The `Authorization` header is never logged, nor the body of a token call. Mail and file content you send is logged, so use it only to debug. |

## Where tokens are kept

- **Keychain.** macOS Keychain through `/usr/bin/security`, or the Secret Service on Linux
  through `secret-tool`. Entries use the service name `mcp-google`, so tokens the TypeScript
  server saved with keytar are found. macOS asks once whether `security` may read an entry
  that another program created. A secret is passed to the tool on standard input, never on
  its command line.
- **Encrypted file.** One file per account in `~/.config/mcp-google/tokens`, readable only
  by you. The format is the TypeScript server's. Files it wrote are read as they are. New
  files use a 12-byte nonce, which the TypeScript server reads too.

## What differs from the TypeScript server

Replies match byte for byte on everything the parity check covers, on macOS and on Linux. These points differ:

1. Argument errors use the same words, but only for the checks the tool schemas declare:
   type, required, enum, array items and nested fields.
2. A file-system failure while saving a download or an attachment says
   `Could not write file: <path>` in place of Node's error text.
3. Once a callback settles an authorization, the listener is closed. Node kept answering
   further requests on a connection the browser held open. A browser that connects must
   send its request within two seconds.
4. `gmail_get_messages_batch` fetches messages one after another, not in parallel. The
   reply is the same. A read that Google answers with 408, 429, 500, 502, 503 or 504 is retried up
   to three times. googleapis also retried the other 5xx codes. A wait Google asks for is
   capped at five seconds, because the server has one thread.
5. Bad base64 inside a Gmail message body decodes to nothing. Node skipped the bad
   characters.
6. A token whose stored form is longer than about 1,900 bytes cannot be saved to the macOS
   keychain, because `security` reads its commands in short lines. The save fails with a
   message that names the fix: set `MCP_GOOGLE_TOKEN_STORE=file`.
7. A number such as `1e2` in `maxResults` reaches Google as `100`, as before; other unusual
   number spellings are sent as written.
8. `src/utils/retry.ts`, `throttle.ts`, `logger.ts`, `coerce.ts` and the cache in `cache.ts`
   are not ported. No tool calls them, and the string coercion never runs because
   validation refuses a string for a number or boolean first. `cache://stats` reports
   zeros, as it does today.

## Layout

| Path | Holds |
|---|---|
| `src/main.blood`, `src/proto.blood`, `src/request_log.blood` | The event loop, the MCP protocol, the optional request log |
| `src/google_tools.blood`, `src/oauth.blood`, `src/auth.blood` | Account tools, the PKCE flow, access tokens |
| `src/tokens.blood`, `src/token_stores.blood`, `src/legacy_gcm.blood` | Token storage |
| `src/caps.blood`, `src/errors.blood`, `src/validate.blood` | Capabilities, structured errors, argument checks |
| `src/gmail`, `src/drive`, `src/calendar` | One folder per Google service: REST calls and tools |
| `src/catalog` | Tool names, descriptions and argument schemas |
| `src/*_tests.blood` | Tests beside the code they check |
| `parity` | The comparison against the TypeScript server |

The catalog in `src/catalog` was taken from the TypeScript server's `tools/list` output.
When a tool's schema changes there, change it here too; the parity check fails until both
agree.
