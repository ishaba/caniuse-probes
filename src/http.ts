// Not `fetch`: it adds headers of its own, such as `sec-fetch-mode`, and a server may react to them.
import { request } from 'node:http';
import { StringDecoder } from 'node:string_decoder';

const TIME_LIMIT_MS = 10_000;

export interface Answer {
  status: number;
  type: string;
  text: string;
  json?: unknown;
  /** What had arrived by when: `text` up to that moment, and milliseconds since the request. */
  arrivals: { at: number; text: string }[];
}

export function send(
  url: string,
  { method = 'POST', body, accept = 'application/json' }: { method?: string; body: unknown; accept?: string },
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const began = performance.now();
    const payload = JSON.stringify(body);
    const outgoing = request(
      url,
      {
        method,
        signal: AbortSignal.timeout(TIME_LIMIT_MS),
        headers: {
          'content-type': 'application/json',
          accept,
          'content-length': Buffer.byteLength(payload),
          // Apollo Server's CSRF protection wants it for anything that is not a plain POST.
          'apollo-require-preflight': '1',
        },
      },
      (response) => {
        const decoder = new StringDecoder('utf8');
        const arrivals: Answer['arrivals'] = [];
        let text = '';
        response.on('data', (chunk: Buffer) => {
          text += decoder.write(chunk);
          arrivals.push({ at: performance.now() - began, text });
        });
        response.on('error', reject);
        response.on('end', () => {
          const answer: Answer = {
            status: response.statusCode ?? 0,
            type: response.headers['content-type'] ?? '',
            text,
            arrivals,
          };
          try {
            answer.json = JSON.parse(text);
          } catch {
            // Not JSON, for example multipart: the caller reads `text`.
          }
          resolve(answer);
        });
      },
    );
    outgoing.on('error', reject);
    outgoing.end(payload);
  });
}
