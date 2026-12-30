# caniuse-probes

[caniuse.graphql.now](https://caniuse.graphql.now) says which GraphQL projects support `@defer`, `@stream`, `onError` and other new features. Two projects can both say "yes" and still not work together. This suite starts the real servers, talks to them through the real clients, and compares what the user would see with the right answer.

Open `page/index.html` for the results. `results/*.json` holds what was measured: the verdict of every query with counts, and one response of each server as evidence. Not every response is kept.

## What it measures

| Command | Question | Output |
|---|---|---|
| `npm run pairs` | Does this client work with this server? 4 client setups, 5 servers, 10 queries, 10 runs each | `results/pairs.json` |
| `npm run probe` | Does this server do what caniuse says? No client involved | `results/features.json` |
| `npm run since` | Which release added the feature, or broke it? Binary search over real releases | `results/since.json` |
| `npm run fix` | What does each patch in `fixes/` change? urql is built without them, with each one and with both, then run against every server. See [the order](#the-two-patches-for-urql) | `results/fix.json` |
| `npm run page` | Builds the page from the files above | `page/index.html` |

`npm run check` runs the type checker and the tests. One server, or another version of it: `npm run pairs -- hot-chocolate@15.1.23`.

You need Node.js 24, git, the .NET 10 SDK, and Java 17 with Maven. Set `DOTNET` and `MVN` if they are not on your `PATH`. Start with `npm ci`. The first run downloads the servers, `since` and `fix` need the network every time, and all of it together takes about 20 minutes and 2.5 GB in `installs/`. A full run replaces the files in `results/`; a run for one server only prints.

## How a pair is judged

`src/cases.ts` holds the right answer to every query, written by hand. A server first has to give it without the directive. Then the client runs the query with the directive, and its results are compared with that answer.

- **works**: the client showed a right part of the data, and the first complete result came later by at least a quarter of the time a slow field takes. Showing complete data again does not count.
- **whole** ("one piece" on the page): the data is right, nothing came early.
- **refused** ("error" on the page): the client reported an error that the plain query does not have, whatever the data was.
- **unfinished**: the client had not finished after 5 seconds. Nothing is known about its final data.
- **wrong data**: the client finished and reported no such error, but data or a field error was missing or misplaced: at the end, or in something it showed before. Every result has to hold all that is neither deferred nor streamed (`first` in `src/cases.ts`; with `@defer(if: false)` that is everything), must not lose what an earlier one had, and must not have anything else than the right answer.

Every query runs ten times, the worst result counts, and the file keeps how often each one was seen. This matters for one failure, which depends on how the server groups its first parts. Its rate changes with the load and the age of the server process, so the count is not a probability, and ten runs can miss it. `RUNS=100 npm run pairs -- hot-chocolate` looks longer.

## Why you can believe a "yes"

- A server that ignores a feature must not pass. The tests run the probes against a stub server that does nothing new. Two probes, `http-query` and `executable-documents-descriptions`, only ask that the request is not refused, so they are left out of that test. `graphql-http` runs next to the real servers as a control.
- The tests also run every client against scripted responses with a known verdict: right ones, lost data, broken connections, unexpected errors, parts that come together.
- `defer` and `stream` need exactly the right data, in order, without errors, with a part of it first.
- Servers, clients and their direct dependencies have exact versions, and the results record them. Dependencies of the servers' dependencies are resolved when they are installed, so a later run may get newer ones. `npm run since` takes the newest GraphQL.js of a major version and records which one it got.

## The two patches for urql

`1-urql-streamed-items.patch` can be used alone. `2-urql-accept.patch` cannot: with the new header Yoga and Apollo Server answer `@stream` in the v0.2 format, and urql without the first patch then puts the items next to the list and reports nothing. The query worked with Yoga before, and Apollo Server refused it. For the same reason, do not set such an `Accept` header by hand in an application that uses `@stream` with the released urql.

The second patch looks for the directives in the parsed query, so a string or a comment that mentions them changes nothing. `@defer(if: false)` still counts as `@defer`. The suite itself removes directives from its own ten queries with a regular expression, which would not be enough for other queries.

## Limits

- One machine (macOS, Apple silicon), one schema, and only the versions listed.
- Clients run in Node.js without a normalized cache. No browser was used. The suggested `Accept` headers stay under the 128 characters above which a browser asks a server of another origin for permission first.
- Relay has no network layer of its own for `@defer`. The one used here, `src/clients/relay`, was written for this suite. It converts both formats into what Relay reads. With a simpler one, data can get lost.
- "Wrong data" says that a pair does not work. It does not say who has to change: the format is still a draft, and both sides may follow a version of it.
- `npm run since` assumes that the answer changes once in the range it searches.
- The page suggests another `Accept` header only from these queries. When a pair has a failing query, all ten are run with that header, so that the page can say what it makes worse.
- One run at a time in one copy of this folder.

## Adding things

- A server: a folder in `servers/` that serves `servers/schema.graphql` on `$PORT`, and an entry in `src/servers.ts`.
- A client: a function that takes a URL and a query and returns every result the client showed and whether it finished, and an entry in `src/clients/index.ts`.
- A query: an entry in `src/cases.ts` with its right answer. Every client and server gets it.

MIT. `caniuse-data/` is a copy of the [caniuse data](https://github.com/graphql-community/caniuse), and `fixes/` changes [urql](https://github.com/urql-graphql/urql); both are MIT too.

Most of this code was written by coding agents under the direction of the author, who is responsible for it.
