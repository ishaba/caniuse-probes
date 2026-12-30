import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

export type Handler = (request: IncomingMessage, response: ServerResponse, body: string) => unknown;

export async function withStub<T>(handler: Handler, use: (url: string) => Promise<T>): Promise<T> {
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk: Buffer) => (body += String(chunk)));
    request.on('end', () => handler(request, response, body));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    return await use(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

export function json(response: ServerResponse, body: unknown, status = 200, type = 'application/json'): void {
  response.writeHead(status, { 'content-type': type });
  response.end(JSON.stringify(body));
}

export const partOf = (part: object): string =>
  `\r\n---\r\ncontent-type: application/json\r\n\r\n${JSON.stringify(part)}`;
export const END = '\r\n-----\r\n';

/** What to write, and how many milliseconds to wait in between. */
export type Script = readonly (string | Buffer | number)[];
export const scripted =
  (script: Script, parameters = ''): Handler =>
  async (_, response) => {
    response.writeHead(200, { 'content-type': `multipart/mixed; boundary="-"${parameters}` });
    for (const step of script) {
      if (step === 'destroy') return void response.destroy();
      if (typeof step === 'number') await new Promise((resolve) => setTimeout(resolve, step));
      else {
        response.write(step);
        await new Promise((resolve) => setImmediate(resolve));
      }
    }
    response.end();
  };
export const multipart = (parts: readonly object[]): Handler => scripted([...parts.flatMap((part) => [partOf(part), 20]), END]);
