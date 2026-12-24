// Sends a fixed list of requests to one server and returns each with its reply.
import { Server } from './server.mjs';

export async function ask(homeDir, command, args, requests) {
  const server = new Server(command, args, homeDir);
  const replies = [];
  for (const request of requests)
    replies.push({ request, reply: await server.request(request.method, request.params) });
  server.close();
  return replies;
}
