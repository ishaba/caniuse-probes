import { useLayoutEffect, useMemo, useState } from 'preact/hooks';
import type { Choice } from '../address.ts';
import { FIRST, fromHash, toHash } from '../address.ts';
import type { PageData } from '../data.ts';
import type { Pair } from '../results.ts';
import { results } from '../results.ts';
import { Authors } from './authors.tsx';
import { Details, Queries } from './details.tsx';
import { Footer, Header } from './frame.tsx';
import { Next } from './next.tsx';
import { Legend, Overview } from './overview.tsx';
import { Question } from './question.tsx';
import { Repeat } from './repeat.tsx';

/** The same width as in `page.css`: here the details are below the table and not next to it. */
const ONE_COLUMN = '(max-width: 62rem)';

export function App({ data }: { data: PageData }) {
  const found = useMemo(() => results(data), [data]);
  const [choice, choose] = useChoice(data);
  const summary = found.summary(choice, choice.directive);
  const row = summary.rows.find((one) => one.case === choice.query) ?? summary.hit[0]!;
  const client = data.clients.find(({ id }) => id === choice.client)!;
  const server = data.servers.find(({ id }) => id === choice.server)!;

  const showDetails = () => {
    if (matchMedia(ONE_COLUMN).matches) document.getElementById('details')!.scrollIntoView();
  };
  const choosePair = ({ client, server }: Pair) => choose({ client, server, directive: choice.directive });
  const pick = (pair: Pair) => {
    choosePair(pair);
    showDetails();
  };
  const pickQuery = (query: string) => {
    choose({ ...choice, query });
    showDetails();
  };
  /** The button that was pressed disappears together with its section, so the focus moves on. */
  const goTo = (pair: Pair) => {
    choosePair(pair);
    document.getElementById('details')!.focus();
  };

  return (
    <>
      <Header data={data} />
      <main>
        <Question data={data} choice={choice} summary={summary} onChoose={choose} />
        <div class="body">
          <Overview data={data} found={found} directive={choice.directive} chosen={choice} onPick={pick} />
          <Details data={data} client={client} server={server} summary={summary} row={row} />
          <Queries data={data} summary={summary} row={row} onQuery={pickQuery} />
          {summary.outcome !== 'works' && (
            <Next data={data} found={found} pair={choice} directive={choice.directive} onPick={goTo} />
          )}
          <Legend data={data} />
        </div>
        <Repeat data={data} found={found} />
        <Authors data={data} />
      </main>
      <Footer data={data} />
    </>
  );
}

/** The choice lives in the address, so that a link leads back to what is on the screen. */
function useChoice(data: PageData): [Choice, (choice: Choice) => void] {
  const [choice, setChoice] = useState(FIRST);
  useLayoutEffect(() => {
    const follow = () => {
      const linked = fromHash(location.hash, data);
      if (linked) setChoice(linked);
    };
    follow();
    addEventListener('hashchange', follow);
    return () => removeEventListener('hashchange', follow);
  }, [data]);

  const choose = (next: Choice) => {
    // Words move when the reader changes something, not while the page opens.
    document.documentElement.classList.add('is-in-use');
    setChoice(next);
    history.replaceState(null, '', toHash(next, data));
  };
  return [choice, choose];
}
