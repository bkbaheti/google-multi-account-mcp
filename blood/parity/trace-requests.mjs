// Preloaded into the TypeScript server (node --import) to log each outgoing HTTPS request
// in the same form the Blood server logs with MCP_GOOGLE_TRACE_REQUESTS.
import https from 'node:https';

const realRequest = https.request;
https.request = function tracedRequest(...args) {
  const request = realRequest.apply(this, args);
  const chunks = [];
  const realWrite = request.write;
  const realEnd = request.end;
  request.write = function write(chunk, ...rest) {
    if (chunk && typeof chunk !== 'function') chunks.push(Buffer.from(chunk));
    return realWrite.call(this, chunk, ...rest);
  };
  request.end = function end(chunk, ...rest) {
    if (chunk && typeof chunk !== 'function') chunks.push(Buffer.from(chunk));
    const url = `${request.protocol}//${request.host}${request.path}`;
    const secret = url.startsWith('https://oauth2.googleapis.com/');
    const line = {
      method: request.method,
      url: secret ? url.split('?')[0] : url,
      contentType: String(request.getHeader('content-type') ?? ''),
      body: secret ? '' : Buffer.concat(chunks).toString('utf8'),
    };
    process.stderr.write(`[mcp-google] request ${JSON.stringify(line)}\n`);
    return realEnd.call(this, chunk, ...rest);
  };
  return request;
};
