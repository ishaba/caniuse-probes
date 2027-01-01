import { toHash } from './address.ts';
import { advice } from './advice.ts';
import type { PageData, Row } from './data.ts';
import { evidence } from './evidence.ts';
import { PAGE, REPOSITORY } from './links.ts';
import { isRight } from '../outcome.ts';
import { reportsOn } from './reports.ts';
import type { Directive } from './results.ts';
import { DIRECTIVES, answer, results } from './results.ts';
import { causeOf, lossOf, rateOf, splitName, withoutNote } from './words.ts';

/** "Apollo Client 4.3.12, 2022 format" */
function named({ name, version }: PageData['clients'][number]): string {
  const { title, format } = splitName(name);
  return [`${title} ${version}`, format].filter(Boolean).join(', ');
}

/** Every answer of the page as text, for a reader that does not run scripts. */
export function renderAnswers(data: PageData): string {
  const { clients, servers, cases, measured, runs } = data;
  const found = results(data);
  const pairs = clients.flatMap((client) => servers.map((server) => ({ client, server })));
  type Both = (typeof pairs)[number];
  const verdictOf = ({ client, server }: Both, directive: Directive): string => {
    const { verdict, why } = answer(found.summary({ client: client.id, server: server.id }, directive));
    return `${verdict} ${why}`;
  };

  function failure({ client, server }: Both, hit: Row[]): (string | undefined)[] {
    const row = hit[0]!;
    const query = cases.find(({ id }) => id === row.case)!;
    const seen = evidence(row, query);
    const cause = causeOf(row, seen, client, server);
    return [
      `${hit.length > 1 ? 'One of these queries' : 'The query'}, ${withoutNote(query.checks)}: \`${query.query}\``,
      rateOf(row),
      lossOf(seen),
      seen.message && `The client reports: ${seen.message}`,
      row.refusal && `The server says (${row.refusal.status}): ${row.refusal.message}`,
      cause && `Why: ${cause}`,
    ];
  }

  function answerFor(both: Both, directive: Directive): (string | undefined)[] {
    const pair = { client: both.client.id, server: both.server.id };
    const { outcome, hit, rows } = found.summary(pair, directive);
    const heading = `### @${directive}: ${verdictOf(both, directive)}`;
    const mixed = rows
      .filter((row) => isRight(row))
      .flatMap((row) => {
        const rate = rateOf(row);
        return rate ? [`- ${withoutNote(cases.find(({ id }) => id === row.case)!.checks)}: ${rate}`] : [];
      });
    if (outcome === 'works')
      return [heading, mixed.length ? `Not every run was the same:\n\n${mixed.join('\n')}` : undefined];
    const { withClient, withServer } = found.alternatives(pair, directive);
    const names = (others: typeof withClient) =>
      others.map((one) => one.name).join('; ') || 'nothing that was measured';
    return [
      heading,
      ...(outcome === 'whole' ? [] : failure(both, hit)),
      ...reportsOn(hit[0]!, directive).map(({ name, date, says }) => `Related: ${name} (${date}): ${says}`),
      ...advice(data, found, pair, directive).flatMap(({ title, code, note, trap }) => [
        `**${title}**`,
        code && `\`\`\`js\n${code}\n\`\`\``,
        note,
        trap && `Warning: ${trap}`,
      ]),
      `Pairs that work with @${directive}:\n\n- ${both.client.name} with: ${names(withClient)}\n- ${both.server.name} with: ${names(withServer)}`,
    ];
  }

  const section = (both: Both): (string | undefined)[] => [
    `## ${both.client.name} with ${both.server.name}`,
    `Measured ${measured} with ${named(both.client)} and ${both.server.name} ${both.server.version}. Client setup: ${both.client.setup}.`,
    ...DIRECTIVES.flatMap((directive) => answerFor(both, directive)),
    `On the page: ${PAGE}${toHash({ client: both.client.id, server: both.server.id, directive: 'defer' }, data)}`,
  ];

  const row = (cells: string[]) => `| ${cells.join(' | ')} |`;
  const table = [
    row(['Client', 'Server', '@defer', '@stream']),
    '|---|---|---|---|',
    ...pairs.map((both) =>
      row([
        named(both.client),
        `${both.server.name} ${both.server.version}`,
        ...DIRECTIVES.map((directive) => verdictOf(both, directive)),
      ]),
    ),
  ].join('\n');

  const { parameters, rows: servedAs } = data.formats;
  const formats = [
    row(['Server', ...parameters.map((name) => (name.includes('=') ? `\`${name}\`` : name))]),
    '|---|---|---|---|---|---|',
    ...servedAs.map(({ name, answers }) => row([name, ...answers])),
  ].join('\n');

  return `${[
    '# Do @defer and @stream work with your GraphQL client and server?',
    `Real clients ran against real servers, last on ${measured}: ${clients.length} client setups, ${servers.length} servers, ${cases.length} queries, at least ${runs} runs each. Data lost in one run is enough for a “No”; data comes early if it did in most runs.`,
    `- An answer holds only for the versions and the client setup named with it. Anything else was not measured: say so first, and do not derive it from a result here.
- A failure that comes and goes can be missed, so "nothing is lost" means that no loss was seen.
- Relay ran with a network layer written for this suite. With another one, data can get lost.
- The clients ran in Node.js without a normalized cache. The formats are still a draft, and later releases may differ.
- To measure another version of a server, see ${REPOSITORY}/blob/main/AGENTS.md`,
    table,
    'What each server answers to a query with @defer, by the parameter of `multipart/mixed` in the `Accept` header. The 2022 format has two names, and no server here knows both. A client that reads both formats can ask for both: every server here that can send data early then does.',
    formats,
    ...pairs.flatMap(section),
  ]
    .filter(Boolean)
    .join('\n\n')}\n`;
}
