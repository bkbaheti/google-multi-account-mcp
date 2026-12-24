// One MCP server process driven over stdio.
import { spawn } from 'node:child_process';

export class Server {
  constructor(command, args, homeDir, extraEnv = {}) {
    this.nextId = 1;
    this.waiting = new Map();
    this.buffer = '';
    this.child = spawn(command, args, {
      env: {
        ...process.env,
        HOME: homeDir,
        MCP_GOOGLE_CONFIG_PATH: `${homeDir}/.config/mcp-google/config.json`,
        MCP_GOOGLE_TOKEN_STORE: 'file',
        MCP_GOOGLE_PASSPHRASE: 'parity-passphrase',
        MCP_GOOGLE_NO_BROWSER: '1',
        MCP_GOOGLE_TRACE_REQUESTS: '1',
        ...extraEnv,
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    // Outgoing requests, as each server logs them on standard error.
    this.sent = [];
    let errors = '';
    this.child.stderr.on('data', (chunk) => {
      errors += chunk;
      let newline = errors.indexOf('\n');
      while (newline >= 0) {
        const line = errors.slice(0, newline);
        errors = errors.slice(newline + 1);
        if (line.startsWith('[mcp-google] request ')) this.sent.push(JSON.parse(line.slice(21)));
        newline = errors.indexOf('\n');
      }
    });
    this.child.stdout.on('data', (chunk) => {
      this.buffer += chunk;
      let newline = this.buffer.indexOf('\n');
      while (newline >= 0) {
        const line = this.buffer.slice(0, newline).trim();
        this.buffer = this.buffer.slice(newline + 1);
        if (line) {
          const message = JSON.parse(line);
          const resolve = this.waiting.get(message.id);
          if (resolve) {
            this.waiting.delete(message.id);
            resolve(
              message.result !== undefined ? { result: message.result } : { error: message.error },
            );
          }
        }
        newline = this.buffer.indexOf('\n');
      }
    });
  }

  // Sends one request and resolves with its reply, or null after 30 seconds.
  request(method, params) {
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      this.child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) })}\n`,
      );
      setTimeout(() => resolve(null), 30000);
    });
  }

  async initialize() {
    await this.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'parity', version: '1' },
    });
    this.child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`,
    );
  }

  // Calls a tool and returns its text and error flag.
  async tool(name, args) {
    const reply = await this.request('tools/call', { name, arguments: args });
    const result = reply?.result;
    return {
      text: result?.content?.[0]?.text ?? JSON.stringify(reply),
      isError: result?.isError === true,
    };
  }

  close() {
    this.child.kill();
  }
}
