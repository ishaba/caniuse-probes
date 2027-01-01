import type { PageData } from '../data.ts';
import { REPOSITORY } from '../links.ts';
import type { results } from '../results.ts';
import { REPEAT_TASK } from '../tasks.ts';
import { listed } from '../words.ts';
import { Copy, Task } from './common.tsx';

interface Props {
  data: PageData;
  found: ReturnType<typeof results>;
}

/** What a run shows is taken from the results, so that a new measurement cannot leave an old sentence here. */
export function steps({ data, found }: Props) {
  const refused = data.clients.filter(
    ({ id }) => found.summary({ client: id, server: 'apollo-server' }, 'defer').outcome === 'refused',
  );
  const lost = found.summary({ client: 'apollo-2022', server: 'hot-chocolate' }, 'defer');
  return [
    {
      title: 'See an error',
      needs: 'Node.js 24.2 or newer, and git. About 3 minutes.',
      code: `git clone ${REPOSITORY}
cd caniuse-probes
npm ci
npm run pairs -- apollo-server`,
      result: `${refused.length} of the ${data.clients.length} client setups report an error: ${listed(refused.map(({ name }) => name.replace(/, (.*)/, ' ($1)')))}. Setups without a problem are not printed.`,
    },
    {
      title: 'See data get lost',
      needs: 'Also the .NET 10 SDK. About 3 minutes.',
      code: 'npm run pairs -- hot-chocolate',
      result: `Apollo Client in the 2022 format loses data in ${lost.hit.length} of the ${lost.rows.length} @defer queries.`,
    },
    {
      title: 'Measure every pair',
      needs: 'Also Java 17 and Maven. 12 minutes or more, and about 400 MB.',
      code: 'npm run pairs\nnpm run page',
      result:
        'Adds a file to results/pairs/, then builds this page from all runs of the same versions: page/index.html.',
    },
  ];
}

export function Repeat(props: Props) {
  return (
    <section class="repeat" aria-labelledby="repeat">
      <h2 id="repeat">Repeat it</h2>
      <p class="soft">
        You can run every measurement on your own machine. The suite installs packages from npm, NuGet and Maven, and
        its servers listen on 127.0.0.1 only. It was made on macOS. Linux was not tried, and Windows needs WSL.
      </p>
      <div class="ways">
        <div>
          <h3>By hand</h3>
          <ol>
            {steps(props).map(({ title, needs, code, result }) => (
              <li key={title}>
                <h4>{title}</h4>
                <p class="soft">{needs}</p>
                <div class="code">
                  <pre tabIndex={0} role="region" aria-label={`Commands: ${title}`}>
                    {code}
                  </pre>
                  <Copy label={`Copy the commands: ${title}`} text={code} />
                </div>
                <p class="soft">{result}</p>
              </li>
            ))}
          </ol>
        </div>
        <Task isOpen {...REPEAT_TASK} />
      </div>
    </section>
  );
}
