import { WORDS, isRight } from '../../outcome.ts';
import type { PageData, Row } from '../data.ts';
import { evidence } from '../evidence.ts';
import { reportsOn, urlOf } from '../reports.ts';
import type { Summary } from '../results.ts';
import { answer, outcomeOf } from '../results.ts';
import { causeOf, lossOf, rateOf, splitName, withoutNote } from '../words.ts';
import { Prose, Sign, classOf } from './common.tsx';
import { Drawing, Part } from './json.tsx';

type Client = PageData['clients'][number];
type Server = PageData['servers'][number];
type Query = PageData['cases'][number];

const queryOf = (data: PageData, id: string): Query => data.cases.find((one) => one.id === id)!;

interface Props {
  data: PageData;
  client: Client;
  server: Server;
  summary: Summary;
  row: Row;
}

/** What happened in the chosen pair, one query at a time. */
export function Details({ data, client, server, summary, row }: Props) {
  const query = queryOf(data, row.case);
  return (
    <section class="details" id="details" aria-label="The chosen pair" tabIndex={-1}>
      <h2>
        <span class={`again ${classOf(summary.outcome)}`} aria-hidden="true">
          {answer(summary).verdict}{' '}
        </span>
        {client.name} <span class="soft">with</span> {server.name}
      </h2>
      <Proof key={`${client.id} ${server.id} ${row.case}`} row={row} query={query} client={client} server={server} />
      <pre class="query">{query.query.replaceAll(' fragment ', '\nfragment ')}</pre>
      <p class="small soft">Client setup: {client.setup}.</p>
    </section>
  );
}

/** The queries behind the answer. The chosen one is shown in the details. */
export function Queries({
  data,
  summary: { rows },
  row,
  onQuery,
}: Pick<Props, 'data' | 'summary' | 'row'> & { onQuery: (id: string) => void }) {
  if (rows.length < 2) return null;
  return (
    <ul class="queries" aria-label="Queries">
      {rows.map((one) => {
        const outcome = outcomeOf(one);
        return (
          <li key={one.case}>
            <button type="button" aria-pressed={one === row} onClick={() => onQuery(one.case)}>
              <Sign outcome={outcome} />
              <span>{withoutNote(queryOf(data, one.case).checks)}</span>
              <span class={`outcome ${classOf(outcome)}`}>{WORDS[outcome]}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Proof({ row, query, client, server }: { row: Row; query: Query; client: Client; server: Server }) {
  const seen = evidence(row, query);
  const { parts, expected, shown, message } = seen;
  const loss = lossOf(seen);
  const rate = rateOf(row);
  const reports = reportsOn(row, query.directive);
  const cause = causeOf(row, seen, client, server);
  const { title } = splitName(client.name);
  const isRefused = row.outcome === 'refused';
  const why = cause && (
    <p class="wide">
      <strong>Why.</strong> <Prose text={cause} />
    </p>
  );
  return (
    <div class="proof">
      {isRefused && why}
      {loss && (
        <p class="wide">
          <Prose text={loss} />
        </p>
      )}
      {rate && <p class="wide">{rate}</p>}
      {parts && (
        <figure class="wide">
          <figcaption>{server.name} sends</figcaption>
          <ol>
            {parts.map((part, i) => (
              <li key={i}>
                <pre>
                  <Part value={part} />
                </pre>
              </li>
            ))}
          </ol>
        </figure>
      )}
      {shown ? (
        <>
          <figure>
            <figcaption>Expected</figcaption>
            <Drawing {...expected} />
          </figure>
          <figure>
            <figcaption>{title} shows</figcaption>
            <Drawing {...shown} />
          </figure>
        </>
      ) : (
        <figure class="wide">
          <figcaption>{isRefused ? `${title} reports` : 'What was seen'}</figcaption>
          <p class="message">{message}</p>
        </figure>
      )}
      {row.refusal && (
        <figure class="wide">
          <figcaption>
            {server.name} says, with {row.refusal.status}
          </figcaption>
          <p class="message">{row.refusal.message}</p>
        </figure>
      )}
      {!isRefused && why}
      {!isRight(row) && (
        <p class="wide">
          <a href="#next">What to do</a>
        </p>
      )}
      {reports.map(({ name, date, says }) => (
        <p key={name} class="wide small soft">
          Related: <a href={urlOf(name)}>{name}</a> ({date}): {says}
        </p>
      ))}
    </div>
  );
}
