import type { Outcome } from '../../outcome.ts';
import { WORDS, isRight } from '../../outcome.ts';
import type { PageData } from '../data.ts';
import type { Directive, Pair, results, Summary } from '../results.ts';
import { isMixed, outcomeOf } from '../results.ts';
import { splitName } from '../words.ts';
import { Sign, Status, classOf } from './common.tsx';

interface Props {
  data: PageData;
  found: ReturnType<typeof results>;
  directive: Directive;
  chosen: Pair;
  onPick: (pair: Pair) => void;
}

/** Every client with every server. */
export function Overview({ data: { clients, servers }, found: { summary, total }, directive, chosen, onPick }: Props) {
  const lost = total(directive, 'wrong data');
  return (
    <section>
      <h2>
        {total(directive, 'works')} of {clients.length * servers.length} pairs work with @{directive}.{' '}
        {lost > 0 ? (
          <em>{lost} can lose data without an error.</em>
        ) : (
          <span class="soft">{total(directive, 'refused')} end in an error.</span>
        )}
      </h2>
      <table class="grid">
        <caption class="spoken">@{directive}: servers in rows, clients in columns</caption>
        <thead>
          <tr>
            <td />
            {clients.map(({ id, name, version }) => {
              const { title, format } = splitName(name);
              return (
                <th key={id} scope="col" class={id === chosen.client ? 'chosen' : undefined}>
                  {title}
                  {format && <small>{format}</small>}
                  <small>{version}</small>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {servers.map(({ id: server, name, version }) => (
            <tr key={server}>
              <th scope="row" class={server === chosen.server ? 'chosen' : undefined}>
                {name}
                <small>{version}</small>
              </th>
              {clients.map(({ id: client, name: clientName }) => (
                <td key={client}>
                  <Cell
                    name={`${clientName} with ${name}`}
                    summary={summary({ client, server }, directive)}
                    isChosen={client === chosen.client && server === chosen.server}
                    onPick={() => onPick({ client, server })}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Cell({
  name,
  summary,
  isChosen,
  onPick,
}: {
  name: string;
  summary: Summary;
  isChosen: boolean;
  onPick: () => void;
}) {
  const { rows, outcome, hit, isSometimes } = summary;
  const hasBars = rows.length > 1;
  const share = hasBars && !isRight({ outcome }) ? ` in ${hit.length} of ${rows.length} queries` : '';
  const label = `${name}: ${WORDS[outcome]}${share}${isSometimes ? ', not every time' : ''}`;
  return (
    <button type="button" class={classOf(outcome)} aria-pressed={isChosen} aria-label={label} onClick={onPick}>
      <span class="state">
        <Sign outcome={outcome} />
        <b>{WORDS[outcome]}</b>
      </span>
      {hasBars && (
        <span class="bars">
          {rows.map((row) => (
            <i key={row.case} class={`${classOf(outcomeOf(row))}${isMixed(row) ? ' mixed' : ''}`} />
          ))}
        </span>
      )}
    </button>
  );
}

const MEANINGS: Record<Outcome, string> = {
  works: 'Part of the data shows early, and the final result is right.',
  whole: 'The data is right, but all of it comes at the end.',
  refused: 'The client reports an error that the plain query does not have.',
  'wrong data': 'Fields were missing or in the wrong place, and there was no error.',
  unfinished: 'The client had not finished after 5 seconds.',
};

export function Legend({ data: { clients, servers, cases, runs, pairs } }: { data: PageData }) {
  const outcomes = (Object.keys(MEANINGS) as Outcome[]).filter((outcome) =>
    pairs.some((row) => row.outcome === outcome),
  );
  return (
    <section class="legend" id="how" aria-label="How it is measured">
      <dl>
        {outcomes.map((outcome) => (
          <div key={outcome}>
            <dt>
              <Status outcome={outcome} />
            </dt>
            <dd>{MEANINGS[outcome]}</dd>
          </div>
        ))}
      </dl>
      <p>
        {clients.length} client setups ran against {servers.length} servers with {cases.length} queries, at least {runs}{' '}
        times each. Data lost in one run is enough for a “No”. Data shows early if it did in most runs. For @defer, each
        bar is one query. The server responses shown here come from a separate request, so their parts can be in a
        different order.
      </p>
    </section>
  );
}
