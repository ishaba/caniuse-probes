import type { ComponentChildren } from 'preact';
import type { Variant } from '../../fix.ts';
import { BY_HARM } from '../../outcome.ts';
import type { PageData } from '../data.ts';
import { REPOSITORY } from '../links.ts';
import { outcomeOf } from '../results.ts';
import { caniuseTask, urqlTask } from '../tasks.ts';
import { listed, onSite } from '../words.ts';
import { Status, Task } from './common.tsx';

const shortCommit = (commit: string) => <code>{commit.slice(0, 7)}</code>;

export function Authors({ data }: { data: PageData }) {
  return (
    <div class="authors">
      <h2 id="authors">For library authors</h2>
      <Formats data={data} />
      <Fixes data={data} />
      <Comparison data={data} />
    </div>
  );
}

function Formats({ data: { formats } }: { data: PageData }) {
  return (
    <section>
      <h3>What each server answers</h3>
      <p>
        The queries with @defer were sent with these parameters of <code>multipart/mixed</code> in the{' '}
        <code>Accept</code> header. The 2022 format has two names, and no server here knows both.
      </p>
      <p>
        <strong>A client that reads both formats can ask for both.</strong> Every server here that can send data early
        then does.
      </p>
      <Table
        label="The format of the answer, by server and header"
        head={['Server', ...formats.parameters.map((name) => (name.includes('=') ? <code>{name}</code> : name))]}
        rows={formats.rows.map(({ name, answers }) => [name, ...answers])}
      />
    </section>
  );
}

const VARIANTS: [Variant, string][] = [
  ['none', 'As released'],
  ['accept', 'Header only'],
  ['items', 'List patch only'],
  ['both', 'Both'],
];

function Fixes({ data }: { data: PageData }) {
  const { fix, servers, cases } = data;
  const nameOf = (id: string) => servers.find((server) => server.id === id)?.name;
  const checksOf = (id: string) => cases.find((one) => one.id === id)?.checks;
  const counts = (server: string, variant: Variant) => {
    const outcomes = fix.rows
      .filter((row) => row.server === server)
      .map((row) => outcomeOf({ case: row.case, outcome: row.outcomes[variant] }));
    return BY_HARM.toReversed()
      .filter((outcome) => outcomes.includes(outcome))
      .map((outcome) => (
        <Status key={outcome} outcome={outcome} count={outcomes.filter((one) => one === outcome).length} />
      ));
  };
  return (
    <section>
      <h3>Two patches for urql</h3>
      <p>
        urql asks for no particular format, so two servers refuse it. Naming the formats makes them answer. But a server
        may then choose v0.2, and urql puts streamed items of that format next to the list instead of into it.{' '}
        <a href={`${REPOSITORY}/tree/main/fixes`}>One patch for each</a> was measured on urql at commit{' '}
        {shortCommit(fix.commit)}. Each number is a count of queries.
      </p>
      <p>
        <strong>The list patch has to come first.</strong> The header alone makes {fix.worse.length} of{' '}
        {fix.rows.length} queries lose data without an error:{' '}
        {listed([...new Set(fix.worse.map((row) => checksOf(row.case)!))])}, with{' '}
        {listed([...new Set(fix.worse.map((row) => nameOf(row.server)!))])}.
      </p>
      <Table
        label="Queries by outcome, with and without the patches"
        head={['Server', ...VARIANTS.map(([, title]) => title)]}
        rows={servers.map(({ id, name }) => [name, ...VARIANTS.map(([variant]) => counts(id, variant))])}
      />
      <Task level={4} {...urqlTask(data)} />
    </section>
  );
}

/** The verdicts of a probe, as a reader would say them. */
const SUPPORT: Partial<Record<string, string>> = { yes: 'works', no: 'does not work' };

function Comparison({ data }: { data: PageData }) {
  const { caniuse } = data;
  const head = ['Server', 'Feature', 'The site says', 'Measured here'];
  return (
    <section>
      <h3>Compared with caniuse.graphql.now</h3>
      <p>
        {caniuse.checks} features were checked on the servers alone, without a client. {caniuse.agrees} results agree
        with the site. The rest differ, or the site has no answer:
      </p>
      <Table
        label="Features that differ from the site"
        head={head}
        rows={caniuse.notable.map(({ server, version, feature, since, measured }) => [
          `${server} ${version}`,
          <code>{feature}</code>,
          onSite(since),
          SUPPORT[measured] ?? measured,
        ])}
      />
      <p>
        For {caniuse.versionsChecked} features, older releases were run to find the one that added it.{' '}
        {caniuse.wrongVersions.length} differ from the site:
      </p>
      <Table
        label="Releases that differ from the site"
        head={head}
        rows={caniuse.wrongVersions.map(({ server, feature, site, measured }) => [
          server,
          <code>{feature}</code>,
          site,
          measured,
        ])}
      />
      <p class="small soft">Site data at commit {shortCommit(caniuse.commit)}.</p>
      <Task level={4} {...caniuseTask(data)} />
    </section>
  );
}

function Table({ label, head, rows }: { label: string; head: ComponentChildren[]; rows: ComponentChildren[][] }) {
  return (
    <div class="scroll" tabIndex={0} role="region" aria-label={label}>
      <table>
        <thead>
          <tr>
            {head.map((title, i) => (
              <th key={i} scope="col">
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([title, ...cells], i) => (
            <tr key={i}>
              <th scope="row">{title}</th>
              {cells.map((cell, j) => (
                <td key={j}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
