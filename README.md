# caniuse-probes

[caniuse.graphql.now](https://caniuse.graphql.now) says which GraphQL projects support `@defer`, `@stream`, `onError` and other new features. Two projects can both say "yes" and still not work together. This suite starts the real servers, queries them through the real clients, and checks the result against the right answer.

[Open the results](https://ishaba.github.io/caniuse-probes/page/), or `page/index.html` in this folder. `page/answers.md` has the same answers as text, and `AGENTS.md` tells a coding agent how to use and repeat them. `results/` holds what was measured: every full run of the pairs in its own file, with the verdict of every query, its counts, and one response of each server as evidence. Not every response is kept.

## Where this fits

- [caniuse.graphql.now](https://caniuse.graphql.now) lists what each project says it supports. This suite runs the projects and records what happened.
- [graphql-conformance](https://github.com/jbellenger/graphql-conformance) compares execution engines with GraphQL.js. This suite uses released clients and servers over HTTP.
- [graphql-http](https://github.com/graphql/graphql-http) checks one server against the HTTP specification. This suite checks a client and a server together.

Some of these failures were reported before by other people, and the page links to their reports. This suite adds one table for all pairs, the exact versions, and a command that repeats each result.

One example shows why pairs matter. The [documentation of Apollo Client](https://www.apollographql.com/docs/react/data/defer) sets up `Defer20220824Handler`, which asks for the 2022 format as `deferSpec=20220824`. The [documentation of Hot Chocolate](https://chillicream.com/docs/hotchocolate/server/http-transport) uses the name `incrementalSpec=v0.1` for its format of that shape. An application that uses this handler with Hot Chocolate 16 can lose data, and neither side reports an error.

## What it measures

| Command         | Question                                                                                                                                                                    | Output                               |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `npm run pairs` | Does this client work with this server? 4 client setups, 5 servers, 10 queries, 10 runs each                                                                                | a new file in `results/pairs/`       |
| `npm run probe` | Does this server do what caniuse says? No client involved                                                                                                                   | `results/features.json`              |
| `npm run since` | Which release added the feature, or broke it? Binary search over real releases                                                                                              | `results/since.json`                 |
| `npm run fix`   | What does each patch in `fixes/` change? urql is built without them, with each one and with both, then run against every server. See [the order](#the-two-patches-for-urql) | `results/fix.json`                   |
| `npm run page`  | Builds the page and its text version from the files above                                                                                                                   | `page/index.html`, `page/answers.md` |

`npm run check` runs the type checker and the tests. `npm run test:page` tries the page in Google Chrome, and in the Firefox and WebKit of Playwright if they are installed. One server, or another version of it: `npm run pairs -- hot-chocolate@15.1.23`.

You need:

- Node.js 24.2 or newer and git. That is enough for `npm run pairs -- apollo-server`, `graphql-yoga` and `mercurius`.
- the .NET 10 SDK for Hot Chocolate
- Java 17 (`java` on your `PATH`) and Maven for Spring

Set `DOTNET` and `MVN` if those tools are not on your `PATH`. The suite was made on macOS. Linux was not tried, and Windows needs WSL.

Start with `npm ci`. All commands together take about 20 minutes and 2.5 GB in `installs/`, and `since` and `fix` need the network every time. A full run of `pairs` adds a file, the other commands replace theirs. A run for one server only prints.

## How a pair is judged

`src/cases.ts` holds the right answer to every query, written by hand. A server first has to give it without the directive. Then the client runs the query with the directive, and its results are compared with that answer.

- **works**: the client showed a right part of the data, and the first complete result came later by at least a quarter of the time a slow field takes. Showing complete data again does not count.
- **all at once**: the data is right, nothing came early.
- **error**: the client reported an error that the plain query does not have, whatever the data was.
- **unfinished**: the client had not finished after 5 seconds. Nothing is known about its final data.
- **data lost**: the client finished and reported no such error, but data or a field error was missing or misplaced: at the end, or in something it showed before. Every result has to hold all that is neither deferred nor streamed (`first` in `src/cases.ts`; with `@defer(if: false)` that is everything), must not lose what an earlier one had, and must not have anything else than the right answer.

In `results/` three of these have other names: `whole` is "all at once", `refused` is "error" and `wrong data` is "data lost".

Every query runs ten times in a session. Most pairs give the same result every time, but one loss comes and goes, because it depends on how the server groups its first parts. Its rate changes from session to session, so a count is not a probability, and a session can miss it. So three things are kept apart.

**What a session saw.** Every full run adds a file to `results/pairs/`. It is never changed, replaced or left out because of its result. A run for one server only prints and does not count.

**What all sessions say.** `src/sessions.ts` puts together all sessions with the same versions of the server, its direct dependencies and the client:

- Lost data counts if one run saw it. Later sessions without it do not take it back.
- An error or a timeout can also come from the machine. If most runs do not have it, it counts only until there is another session, and after that only if a second session saw it too. The page still says that it was seen.
- Data comes early if it did in most runs. A server may ignore `@defer` when it likes ([draft](https://github.com/graphql/graphql-spec/pull/1110)), so one response that came at once is not a failure. The page says how many there were. It does not say why: the server, the connection and a busy machine look the same from here.
- This is asked of each query, and a pair works with `@defer` only if all eight that defer something pass. The ninth, `@defer(if: false)`, only has to be right, because it asks for everything at once. So 10 of the 20 pairs work. If data had to come early in every run, it would be 9: Relay with Hot Chocolate had one query that came at once in 2 of 40 runs.
- A new version starts without a history, so a failure that was repaired goes away by itself.

**What changed.** After a full run, `CHANGED` names every pair whose verdict is not what the earlier sessions said. It is news to look at, not an error. A few clean runs of a new version do not prove a repair: `RUNS=100 npm run pairs -- hot-chocolate` looks longer.

No test asks the latest results for a failure. Tests that need one use a fixed session, and scripted responses show that the suite can see it. If a mistake of the suite is corrected, `SUITE` in `src/sessions.ts` goes up. Older sessions stay in the folder and no longer count, and the page cannot be built until there is a new one.

## Why you can believe a "yes"

- A server that ignores a feature must not pass. The tests run the probes against a stub server that does nothing new. Two probes, `http-query` and `executable-documents-descriptions`, only ask that the request is not refused, so they are left out of that test. `graphql-http` runs next to the real servers as a control.
- The tests also run every client against scripted responses with a known verdict: right ones, lost data, broken connections, unexpected errors, parts that come together.
- `defer` and `stream` need exactly the right data, in order, without errors, with a part of it first.
- Servers, clients and their direct dependencies have exact versions. The results record those of the servers in Node.js, their dependencies and the clients; the rest is in `package-lock.json` and `servers/`. Dependencies of the servers' dependencies are resolved when they are installed, so a later run may get newer ones. `npm run since` takes the newest GraphQL.js of a major version and records which one it got.

## The two patches for urql

`1-urql-streamed-items.patch` can be used alone. `2-urql-accept.patch` cannot: with the new header Yoga and Apollo Server answer `@stream` in the v0.2 format, and urql without the first patch then puts the items next to the list and reports nothing. The query worked with Yoga before, and Apollo Server refused it. For the same reason, do not set such an `Accept` header by hand in an application that uses `@stream` with the released urql.

The second patch looks for the directives in the parsed query, so a string or a comment that mentions them changes nothing. `@defer(if: false)` still counts as `@defer`. The suite itself removes directives from its own ten queries with a regular expression, which would not be enough for other queries.

## Limits

- One machine (macOS, Apple silicon), one schema, and only the versions listed.
- Clients run in Node.js without a normalized cache. No browser was used. The suggested `Accept` headers stay under the 128 characters above which a browser asks a server of another origin for permission first.
- Relay has no network layer of its own for `@defer`. The one used here, `src/clients/relay`, was written for this suite. It converts both formats into what Relay reads. With a simpler one, data can get lost. Rob Richard published [another one](https://github.com/robrichard/defer-relay-example); it was not measured.
- "Data lost" says that a pair does not work. It does not say who has to change: the format is still a draft, and both sides may follow a version of it.
- `npm run since` assumes that the answer changes once in the range it searches.
- The advice to send another `Accept` header comes from the same ten queries. It can make a query worse that is not among them.

## Corrections

- **30 December 2026: Relay works with Apollo Server.** This pair was listed as "error", and the mistake was ours. The network layer that this suite uses with Relay could read the v0.2 format but asked only for the 2022 format, which Apollo Server refuses. Now it asks for both, so 10 of the 20 pairs work with `@defer`, not 9. No library was changed. That 9 was this mistake. It is not the 9 that a stricter rule gives, see [How a pair is judged](#how-a-pair-is-judged). The tests now compare the header that every client really sends with the format that the results name.
- **31 December 2026: a session without the failure is a result too.** A test used to refuse results in which the loss that comes and goes was not seen, and a full run replaced the one before. One session without it was lost that way, and the session of 30 December in this folder is the one that was run in its place. Now every session is kept. The rules above were written on this day, after one more session: in it, data for Relay with Hot Chocolate came at once in 2 of 10 runs of one query. By the old rule, that the worst run decides, this pair would not count as working.

## Not there yet

- Every run is started by hand.
- The results are from one machine and two days.
- A new release of a client or a server is not noticed until someone runs the suite again.

## Adding things

- A server: a folder in `servers/` that serves `servers/schema.graphql` on `$PORT`, an entry in `src/servers.ts`, and its caniuse data in `caniuse-data/projects/`.
- A client: a function that takes a URL and a query and returns every result the client showed and whether it finished, an entry in `src/clients/index.ts`, and the format it asks for in `ASKS` in `src/page/data.ts`.
- A query: an entry in `src/cases.ts` with its right answer. Every client and server gets it.

MIT. `caniuse-data/` is a copy of the [caniuse data](https://github.com/graphql-community/caniuse), and `fixes/` changes [urql](https://github.com/urql-graphql/urql); both are MIT too.

Most of this code was written by coding agents under the direction of the author, who is responsible for it.
