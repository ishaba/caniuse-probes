import type { Choice } from '../address.ts';
import type { PageData } from '../data.ts';
import type { Directive, Summary } from '../results.ts';
import { answer } from '../results.ts';
import { classOf } from './common.tsx';

interface Option<Id extends string> {
  id: Id;
  name: string;
  version?: string;
}

/** A real select lies over the word, so every browser and phone brings its own list and keys. */
function Pick<Id extends string>(props: {
  label: string;
  options: Option<Id>[];
  value: Id;
  onPick: (id: Id) => void;
  isCode?: boolean;
}) {
  const { label, options, value, onPick, isCode } = props;
  return (
    <span class={isCode ? 'pick code-word' : 'pick'}>
      <span key={value} class="word" aria-hidden="true">
        {options.find(({ id }) => id === value)!.name}
      </span>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="m4 6 4 4 4-4" />
      </svg>
      <select aria-label={label} value={value} onChange={({ currentTarget }) => onPick(currentTarget.value as Id)}>
        {options.map(({ id, name, version }) => (
          <option key={id} value={id}>
            {version ? `${name} (${version})` : name}
          </option>
        ))}
      </select>
    </span>
  );
}

const FEATURES: Option<Directive>[] = [
  { id: 'defer', name: '@defer' },
  { id: 'stream', name: '@stream' },
];

const IDEAS: Record<Directive, string> = {
  defer: 'With @defer a server sends the fast fields first and the slow ones later.',
  stream: 'With @stream a server sends a list item by item.',
};

export function Question({
  data,
  choice,
  summary,
  onChoose,
}: {
  data: PageData;
  choice: Choice;
  summary: Summary;
  onChoose: (choice: Choice) => void;
}) {
  const { client, server, directive } = choice;
  const { verdict, why } = answer(summary);
  return (
    <>
      {/* Each line keeps its place, so that the table does not jump when another pair is chosen. */}
      <h1>
        <span class="line">
          Does{' '}
          <Pick
            label="Feature"
            isCode
            options={FEATURES}
            value={directive}
            onPick={(id) => onChoose({ client, server, directive: id })}
          />{' '}
          work with{' '}
        </span>
        <span class="line">
          <Pick
            label="Client"
            options={data.clients}
            value={client}
            onPick={(id) => onChoose({ client: id, server, directive })}
          />{' '}
        </span>
        <span class="line">
          and{' '}
          <Pick
            label="Server"
            options={data.servers}
            value={server}
            onPick={(id) => onChoose({ client, server: id, directive })}
          />
          ?
        </span>
      </h1>
      <div class="summary">
        <p class={`verdict ${classOf(summary.outcome)}`} role="status">
          <span key={`${client} ${server} ${directive}`} class="word">
            <b>{verdict}</b> {why.replace(/(\d+) of (\d+)/, '$1\u00a0of\u00a0$2')}
          </span>
        </p>
        <p class="idea">
          {IDEAS[directive]} The format is still a draft, and projects follow different versions of it. A failure here
          does not say which side has to change.
        </p>
      </div>
    </>
  );
}
