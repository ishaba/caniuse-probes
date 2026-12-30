import type { Observation, SeenError, Snapshot } from '../verdict.ts';
import { SLOW_FIELD_MS } from '../verdict.ts';

export const GIVE_UP_MS = 50 * SLOW_FIELD_MS;

export interface Sink {
  next(result: { data: unknown; errors?: readonly SeenError[] | undefined }): void;
  done(): void;
}

/** `start` returns a function that cancels a request that takes too long. What the client does after the end is not recorded. */
export function collect(start: (sink: Sink) => () => void, giveUpMs = GIVE_UP_MS): Promise<Observation> {
  return new Promise((resolve, reject) => {
    const began = performance.now();
    const snapshots: Snapshot[] = [];
    let ended = false;
    const end = (finished: boolean): void => {
      if (ended) return;
      ended = true;
      clearTimeout(timer);
      resolve({ snapshots, finished });
    };
    const timer = setTimeout(() => {
      end(false);
      stop?.();
    }, giveUpMs);
    let stop: (() => void) | undefined;
    try {
      stop = start({
        next: ({ data, errors = [] }) => {
          if (ended) return;
          // Clients may reuse and mutate the same object between results.
          snapshots.push({
            at: performance.now() - began,
            data: structuredClone(data),
            errors: errors.map(({ message, path }) => ({ message: tidy(message), path })),
          });
        },
        done: () => end(true),
      });
    } catch (error) {
      clearTimeout(timer);
      reject(error as Error);
    }
  });
}

const tidy = (message: string): string => message.replace(/\s+/g, ' ').slice(0, 400);
export const toSeen = (error: unknown): SeenError => ({ message: error instanceof Error ? error.message : String(error) });
