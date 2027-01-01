import type { PageData, Row } from './data.ts';
import type { Outcome } from '../outcome.ts';
import { WORDS, isRight } from '../outcome.ts';
import type { Evidence } from './evidence.ts';

// Sentences that both the page and `answers.md` say. Code is in backticks.

export const listed = (items: string[]): string =>
  items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items.join('');

/** "Apollo Client, 2022 format" is a client and the format it is set to. */
export function splitName(name: string): { title: string; format?: string | undefined } {
  const [title, format] = name.split(', ');
  return { title: title!, format };
}

/** What a query checks, without the remark in brackets. */
export const withoutNote = (checks: string): string => checks.replace(/ \([A-Z].*\)$/, '');

/** Every item of a list loses the same field, so it is named once. */
const fields = (paths: string[]): string[] => [
  ...new Set(paths.map((path) => `\`${path.replaceAll(/\[\d+\]/g, '[]')}\``)),
];

export function lossOf({ missing, stray, wrong }: Evidence): string {
  const gone = fields(missing);
  return [
    gone.length && `${listed(gone)} ${gone.length > 1 ? 'are' : 'is'} missing at the end.`,
    stray.length && `${listed(fields(stray))} turned up in the wrong place.`,
    wrong.length && `${listed(fields(wrong))} came with a wrong value.`,
  ]
    .filter(Boolean)
    .join(' ');
}

const FORMATS: Partial<Record<string, { name: string; parameter: string }>> = {
  'v0.1': { name: 'the 2022 format', parameter: '`deferSpec=20220824`' },
  'v0.2': { name: 'v0.2', parameter: '`incrementalSpec=v0.2`' },
};

type Client = Pick<PageData['clients'][number], 'name' | 'asks'>;
type Server = Pick<PageData['servers'][number], 'name' | 'speaks'>;

/** Nothing, if the cause is not known. */
export function causeOf(row: Row, { parts }: Evidence, client: Client, server: Server): string | undefined {
  const { title } = splitName(client.name);
  if (row.outcome === 'refused') return refusalCause(row, title, client.asks, server);
  if (row.client !== 'apollo-2022' || row.outcome !== 'wrong data' || row.answered !== 'v0.2' || !parts)
    return undefined;
  return `One format has two names. ${title} asks for the 2022 format as \`deferSpec=20220824\`. ${server.name} knows it as \`incrementalSpec=v0.1\`, so it answers in the newer v0.2. There a late part has no \`path\`, only an \`id\`, and a \`pending\` entry says which place that is. ${title} looks for a path, finds none, and puts the field at the top. Both projects do what their documentation says.`;
}

function refusalCause({ detail, refusal }: Row, client: string, asks: Client['asks'], server: Server) {
  const said = `${detail} ${refusal?.message}`;
  const unknown = /unknown directive\W+(\w+)/i.exec(said)?.[1];
  if (unknown) return `${server.name} does not know @${unknown}, so it refuses the whole query.`;
  const [only, ...others] = server.speaks;
  const spoken = only && !others.length && only !== asks ? FORMATS[only] : undefined;
  if (!spoken || !/multipart\/mixed/.test(said)) return undefined;
  const asked = FORMATS[asks];
  const request = asked
    ? `${client} asks for ${asked.name}, ${asked.parameter}.`
    : `${client} accepts \`multipart/mixed\`, but names no version of the format.`;
  return `${request} ${server.name} sends late data only as ${spoken.name}, and only to a client that asks for ${spoken.parameter}. So it refuses the whole query.`;
}

/** Nothing, if every run ended the same. */
export function rateOf({ outcome, counts, runs, sessions, seenIn }: Row): string | undefined {
  const others = Object.entries(counts).filter(([other]) => other !== outcome) as [Outcome, number][];
  if (!others.length) return undefined;
  if (!isRight({ outcome }))
    return `Seen in ${counts[outcome]} of ${runs} runs, in ${seenIn} of ${sessions} sessions. The rate changes from session to session.`;
  const once = others.filter(([other]) => !isRight({ outcome: other }));
  return [
    `Data came early in ${counts.works ?? 0} of ${runs} runs.`,
    counts.whole && `It came all at once in ${counts.whole}.`,
    ...once.map(([other, count]) => `One session saw “${WORDS[other]}” in ${count}, and no other session did.`),
  ]
    .filter(Boolean)
    .join(' ');
}

export function onSite(since?: string): string {
  if (since === undefined || since === '?') return 'unknown';
  return since ? `since ${since}` : 'yes';
}
