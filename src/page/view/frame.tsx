import type { PageData } from '../data.ts';
import { ANSWERS, REPOSITORY } from '../links.ts';

export function Header({ data }: { data: PageData }) {
  return (
    <header>
      <strong>
        <svg class="logo" viewBox="0 0 32 32" aria-hidden="true">
          <rect width="32" height="32" rx="7" />
          <path d="M8 8v16M14 8v16M26 8v16" />
          <path class="lost" d="M20 8v16" />
        </svg>
        Caniuse Probes
      </strong>
      <span class="date">
        measured <time dateTime={data.date}>{data.measured}</time>
      </span>
      <nav aria-label="Page">
        <a href="#repeat">Repeat it</a>
        <a href="#authors">For library authors</a>
        <a class="how" href="#how">
          How it’s measured
        </a>
        <a class="as-text" href={ANSWERS}>
          All answers as text
        </a>
        <a href={REPOSITORY}>GitHub</a>
      </nav>
    </header>
  );
}

export function Footer({ data }: { data: PageData }) {
  return (
    <footer>
      <div>
        <p>Measured on {data.measured}, on the versions shown above. Other versions may behave differently.</p>
        <ul>
          <li>
            <a href={`${REPOSITORY}#limits`}>Known limits</a>
          </li>
          <li>
            <a href={`${REPOSITORY}#corrections`}>Corrections</a>
          </li>
          <li>
            <a href={ANSWERS}>All answers as text</a>
          </li>
        </ul>
      </div>
      <div>
        <p>Is a result wrong, or is a client or server missing?</p>
        <ul>
          <li>
            <a href={`${REPOSITORY}/issues/new`}>Open an issue</a>
          </li>
          <li>
            <a href={REPOSITORY}>Source code</a>
          </li>
          <li>
            <a href="https://caniuse.graphql.now">Can I use GraphQL</a>
          </li>
        </ul>
      </div>
      <p class="made">
        <span>
          Made by <a href="https://github.com/ishaba">Ilia Shabanov</a>
        </span>
        <span>MIT License</span>
      </p>
    </footer>
  );
}
