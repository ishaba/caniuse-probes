import { WORDS } from '../outcome.ts';
import type { PageData } from './data.ts';
import type { Directive, Pair, results } from './results.ts';
import { headerSnippet, settingSnippet } from './snippets.ts';
import { listed, splitName, withoutNote } from './words.ts';

export interface Advice {
  title: string;
  code?: string | undefined;
  note?: string | undefined;
  /** What gets worse for a reader who follows it. */
  trap?: string | undefined;
}

/** What to change in a pair that does not work, the better option first. Code in the texts is in backticks. */
export function advice(data: PageData, found: ReturnType<typeof results>, pair: Pair, directive: Directive): Advice[] {
  const { broken, uncured, worse } = found.remedy(pair, directive);
  if (!broken) return [];

  const client = data.clients.find(({ id }) => id === pair.client)!;
  const { title: product } = splitName(client.name);
  const settings = found
    .alternatives(pair, directive)
    .withServer.filter(({ name }) => splitName(name).title === product)
    .map(({ name, pair: { client: id } }) => ({
      title: `Another setting of ${product} works`,
      code: settingSnippet(id),
      note: `This is “${name}” in the table, measured with the same release.`,
    }));

  const nameOf = (query: PageData['cases'][number]) =>
    query.directive === directive ? withoutNote(query.checks) : `@${query.directive}`;
  const left = uncured.map((one) => `${nameOf(one.case)}, now “${WORDS[one.after]}”`);
  const traps = worse.map((one) => `${nameOf(one.case)} goes from “${WORDS[one.before]}” to “${WORDS[one.after]}”`);
  const harm = traps.length ? listed(traps) : undefined;
  const code = headerSnippet(pair.client, client.accept);

  if (uncured.length < broken && code)
    return [
      ...settings,
      {
        title: left.length ? `This fixes ${broken - left.length} of the ${broken} failing queries` : 'This fixes it',
        code,
        note: left.length ? `Not fixed: ${listed(left)}.` : undefined,
        trap: harm && `With this header, ${harm}. Do not send it with such a query.`,
      },
    ];
  if (settings.length) return settings;
  return [
    {
      title: 'No fix was found',
      note: `One other header was tried, and it does not help: \`Accept: ${client.accept.replaceAll(',', ', ')}\``,
      trap: harm && `It also makes things worse: ${harm}.`,
    },
  ];
}
