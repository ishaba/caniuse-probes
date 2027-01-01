import type { Advice } from '../advice.ts';
import { advice } from '../advice.ts';
import type { PageData } from '../data.ts';
import type { Directive, Pair, results } from '../results.ts';
import { appTask } from '../tasks.ts';
import { Copy, Prose, Sign, Task } from './common.tsx';

interface Props {
  data: PageData;
  found: ReturnType<typeof results>;
  pair: Pair;
  directive: Directive;
  onPick: (pair: Pair) => void;
}

/** Where to go from a pair that does not work. */
export function Next(props: Props) {
  const { data, found, pair, directive } = props;
  const task = appTask(data, found, pair, directive);
  return (
    <section class="next" aria-labelledby="next">
      <h2 id="next">What to do</h2>
      <div>
        {advice(data, found, pair, directive).map((one) => (
          <Fix key={one.title} {...one} />
        ))}
      </div>
      <div>
        <Others {...props} />
        {task && <Task key={task.text} {...task} />}
      </div>
    </section>
  );
}

function Fix({ title, code, note, trap }: Advice) {
  return (
    <div class="fix">
      <h3>{title}</h3>
      {code && (
        <div class="code">
          <pre tabIndex={0} role="region" aria-label="Code">
            {code}
          </pre>
          <Copy label="Copy the code" text={code} />
        </div>
      )}
      {note && (
        <p class="note">
          <Prose text={note} />
        </p>
      )}
      {trap && (
        <p class="note trap">
          <Sign outcome="wrong data" />
          <span>{trap}</span>
        </p>
      )}
    </div>
  );
}

function Others({ data: { clients, servers }, found, pair, directive, onPick }: Props) {
  const { withClient, withServer } = found.alternatives(pair, directive);
  return (
    <div class="others">
      <h3>Or choose a pair that works with @{directive}</h3>
      <Group name={clients.find(({ id }) => id === pair.client)!.name} pairs={withClient} onPick={onPick} />
      <Group name={servers.find(({ id }) => id === pair.server)!.name} pairs={withServer} onPick={onPick} />
    </div>
  );
}

function Group({
  name,
  pairs,
  onPick,
}: {
  name: string;
  pairs: { name: string; pair: Pair }[];
  onPick: (pair: Pair) => void;
}) {
  if (!pairs.length) return <p>With {name}: none of those measured.</p>;
  return (
    <p>
      With {name}:
      {pairs.map((one) => (
        <button key={one.name} type="button" onClick={() => onPick(one.pair)}>
          <Sign outcome="works" />
          {one.name}
        </button>
      ))}
    </p>
  );
}
