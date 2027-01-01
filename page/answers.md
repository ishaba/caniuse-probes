# Do @defer and @stream work with your GraphQL client and server?

Real clients ran against real servers, last on 31 December 2026: 4 client setups, 5 servers, 10 queries, at least 40 runs each. Data lost in one run is enough for a “No”; data comes early if it did in most runs.

- An answer holds only for the versions and the client setup named with it. Anything else was not measured: say so first, and do not derive it from a result here.
- A failure that comes and goes can be missed, so "nothing is lost" means that no loss was seen.
- Relay ran with a network layer written for this suite. With another one, data can get lost.
- The clients ran in Node.js without a normalized cache. The formats are still a draft, and later releases may differ.
- To measure another version of a server, see https://github.com/ishaba/caniuse-probes/blob/main/AGENTS.md

| Client | Server | @defer | @stream |
|---|---|---|---|
| urql 6.0.4 | GraphQL Yoga 6.2.1 | Yes. Data shows early, and nothing is lost. | Yes. Data shows early, and nothing is lost. |
| urql 6.0.4 | Apollo Server 6.0.1 | No. The client reports an error in 8 of 9 queries. | No. The client reports an error in the only query. |
| urql 6.0.4 | Mercurius 16.14.3 | No. The client reports an error in 8 of 9 queries. | No. The client reports an error in the only query. |
| urql 6.0.4 | Hot Chocolate 16.8.3 | Yes. Data shows early, and nothing is lost. | Safe, but no gain. All data comes at once. |
| urql 6.0.4 | Spring for GraphQL 2.1.1 | Safe, but no gain. All data comes at once. | No. The client reports an error in the only query. |
| Apollo Client 4.3.12, 2022 format | GraphQL Yoga 6.2.1 | Yes. Data shows early, and nothing is lost. | Yes. Data shows early, and nothing is lost. |
| Apollo Client 4.3.12, 2022 format | Apollo Server 6.0.1 | No. The client reports an error in 8 of 9 queries. | No. The client reports an error in the only query. |
| Apollo Client 4.3.12, 2022 format | Mercurius 16.14.3 | Yes. Data shows early, and nothing is lost. | No. The client reports an error in the only query. |
| Apollo Client 4.3.12, 2022 format | Hot Chocolate 16.8.3 | No. Fields go missing in 6 of 9 queries, without an error. | Safe, but no gain. All data comes at once. |
| Apollo Client 4.3.12, 2022 format | Spring for GraphQL 2.1.1 | Safe, but no gain. All data comes at once. | No. The client reports an error in the only query. |
| Apollo Client 4.3.12, v0.2 format | GraphQL Yoga 6.2.1 | Yes. Data shows early, and nothing is lost. | Yes. Data shows early, and nothing is lost. |
| Apollo Client 4.3.12, v0.2 format | Apollo Server 6.0.1 | Yes. Data shows early, and nothing is lost. | Yes. Data shows early, and nothing is lost. |
| Apollo Client 4.3.12, v0.2 format | Mercurius 16.14.3 | No. The client reports an error in 8 of 9 queries. | No. The client reports an error in the only query. |
| Apollo Client 4.3.12, v0.2 format | Hot Chocolate 16.8.3 | Not always. Fields go missing in 1 of 9 queries, without an error. | Safe, but no gain. All data comes at once. |
| Apollo Client 4.3.12, v0.2 format | Spring for GraphQL 2.1.1 | Safe, but no gain. All data comes at once. | No. The client reports an error in the only query. |
| Relay 21.0.1 | GraphQL Yoga 6.2.1 | Yes. Data shows early, and nothing is lost. | Yes. Data shows early, and nothing is lost. |
| Relay 21.0.1 | Apollo Server 6.0.1 | Yes. Data shows early, and nothing is lost. | Yes. Data shows early, and nothing is lost. |
| Relay 21.0.1 | Mercurius 16.14.3 | Yes. Data shows early, and nothing is lost. | No. The client reports an error in the only query. |
| Relay 21.0.1 | Hot Chocolate 16.8.3 | Yes. Data shows early in most runs, and nothing is lost. | Safe, but no gain. All data comes at once. |
| Relay 21.0.1 | Spring for GraphQL 2.1.1 | Safe, but no gain. All data comes at once. | No. The client reports an error in the only query. |

What each server answers to a query with @defer, by the parameter of `multipart/mixed` in the `Accept` header. The 2022 format has two names, and no server here knows both. A client that reads both formats can ask for both: every server here that can send data early then does.

| Server | `incrementalSpec=v0.2` | `deferSpec=20220824` | both of these | `incrementalSpec=v0.1` | no version |
|---|---|---|---|---|---|
| GraphQL Yoga | v0.2 | 2022 format | v0.2 | error | 2022 format |
| Apollo Server | v0.2 | error | v0.2 | error | error |
| Mercurius | error | 2022 format | 2022 format | error | error |
| Hot Chocolate | v0.2 | v0.2 | v0.2 | 2022 format (error in 1 of 8 queries) | v0.2 |
| Spring for GraphQL | all at once | all at once | all at once | all at once | all at once |

## urql with GraphQL Yoga

Measured 31 December 2026 with urql 6.0.4 and GraphQL Yoga 6.2.1. Client setup: fetchExchange only, no cache.

### @defer: Yes. Data shows early, and nothing is lost.

### @stream: Yes. Data shows early, and nothing is lost.

On the page: https://ishaba.github.io/caniuse-probes/page/#urql+graphql-yoga

## urql with Apollo Server

Measured 31 December 2026 with urql 6.0.4 and Apollo Server 6.0.1. Client setup: fetchExchange only, no cache.

### @defer: No. The client reports an error in 8 of 9 queries.

One of these queries, one deferred fragment at the root: `query Q { hello ...Late @defer } fragment Late on Query { slow }`

The client reports: Apollo Server received an operation that uses incremental delivery (@defer or @stream), but the client accepts multipart/mixed HTTP responses only without the 'incrementalSpec=v0.2' parameter or with a different 'incrementalSpec' version, and Apollo Server only supports 'incrementalSpec=v0.2'. To enable incremental delivery support, add the HTTP header 'Accept: multipart/mixed; incrementalSpec=v0.2'.

Why: urql accepts `multipart/mixed`, but names no version of the format. Apollo Server sends late data only as v0.2, and only to a client that asks for `incrementalSpec=v0.2`. So it refuses the whole query.

Related: urql-graphql/urql#2995 (March 2023): the same pair with older versions. It also needed another header.

**This fixes it**

```js
const accept = [
  'multipart/mixed;incrementalSpec=v0.2',
  'multipart/mixed;deferSpec=20220824',
  'application/graphql-response+json',
  'application/json',
].join(',');

new Client({
  url,
  exchanges,
  fetchOptions: { headers: { accept } },
});
```

Warning: With this header, @stream goes from “error” to “data lost”. Do not send it with such a query.

Pairs that work with @defer:

- urql with: GraphQL Yoga; Hot Chocolate
- Apollo Server with: Apollo Client, v0.2 format; Relay

### @stream: No. The client reports an error in the only query.

The query, a list sent item by item: `query Q { items @stream(initialCount: 1) { id } }`

The client reports: Apollo Server received an operation that uses incremental delivery (@defer or @stream), but the client accepts multipart/mixed HTTP responses only without the 'incrementalSpec=v0.2' parameter or with a different 'incrementalSpec' version, and Apollo Server only supports 'incrementalSpec=v0.2'. To enable incremental delivery support, add the HTTP header 'Accept: multipart/mixed; incrementalSpec=v0.2'.

Why: urql accepts `multipart/mixed`, but names no version of the format. Apollo Server sends late data only as v0.2, and only to a client that asks for `incrementalSpec=v0.2`. So it refuses the whole query.

Related: urql-graphql/urql#2995 (March 2023): the same pair with older versions. It also needed another header.

**No fix was found**

One other header was tried, and it does not help: `Accept: multipart/mixed;incrementalSpec=v0.2, multipart/mixed;deferSpec=20220824, application/graphql-response+json, application/json`

Warning: It also makes things worse: a list sent item by item goes from “error” to “data lost”.

Pairs that work with @stream:

- urql with: GraphQL Yoga
- Apollo Server with: Apollo Client, v0.2 format; Relay

On the page: https://ishaba.github.io/caniuse-probes/page/#urql+apollo-server

## urql with Mercurius

Measured 31 December 2026 with urql 6.0.4 and Mercurius 16.14.3. Client setup: fetchExchange only, no cache.

### @defer: No. The client reports an error in 8 of 9 queries.

One of these queries, one deferred fragment at the root: `query Q { hello ...Late @defer } fragment Late on Query { slow }`

The client reports: Server received an operation that uses incremental delivery (@defer), but the client does not accept multipart/mixed HTTP responses. To enable incremental delivery support, add the HTTP header "Accept: multipart/mixed; deferSpec=20220824".

Why: urql accepts `multipart/mixed`, but names no version of the format. Mercurius sends late data only as the 2022 format, and only to a client that asks for `deferSpec=20220824`. So it refuses the whole query.

**This fixes it**

```js
const accept = [
  'multipart/mixed;incrementalSpec=v0.2',
  'multipart/mixed;deferSpec=20220824',
  'application/graphql-response+json',
  'application/json',
].join(',');

new Client({
  url,
  exchanges,
  fetchOptions: { headers: { accept } },
});
```

Pairs that work with @defer:

- urql with: GraphQL Yoga; Hot Chocolate
- Mercurius with: Apollo Client, 2022 format; Relay

### @stream: No. The client reports an error in the only query.

The query, a list sent item by item: `query Q { items @stream(initialCount: 1) { id } }`

The client reports: Unknown directive "@stream".

Why: Mercurius does not know @stream, so it refuses the whole query.

**No fix was found**

One other header was tried, and it does not help: `Accept: multipart/mixed;incrementalSpec=v0.2, multipart/mixed;deferSpec=20220824, application/graphql-response+json, application/json`

Pairs that work with @stream:

- urql with: GraphQL Yoga
- Mercurius with: nothing that was measured

On the page: https://ishaba.github.io/caniuse-probes/page/#urql+mercurius

## urql with Hot Chocolate

Measured 31 December 2026 with urql 6.0.4 and Hot Chocolate 16.8.3. Client setup: fetchExchange only, no cache.

### @defer: Yes. Data shows early, and nothing is lost.

### @stream: Safe, but no gain. All data comes at once.

Related: ChilliCream/graphql-platform#11241 (December 2026): the same result. The open pull request ChilliCream/graphql-platform#10438 adds support for @stream.

Pairs that work with @stream:

- urql with: GraphQL Yoga
- Hot Chocolate with: nothing that was measured

On the page: https://ishaba.github.io/caniuse-probes/page/#urql+hot-chocolate

## urql with Spring for GraphQL

Measured 31 December 2026 with urql 6.0.4 and Spring for GraphQL 2.1.1. Client setup: fetchExchange only, no cache.

### @defer: Safe, but no gain. All data comes at once.

Pairs that work with @defer:

- urql with: GraphQL Yoga; Hot Chocolate
- Spring for GraphQL with: nothing that was measured

### @stream: No. The client reports an error in the only query.

The query, a list sent item by item: `query Q { items @stream(initialCount: 1) { id } }`

The client reports: Validation error (UnknownDirective@[items]) : Unknown directive 'stream'

Why: Spring for GraphQL does not know @stream, so it refuses the whole query.

**No fix was found**

One other header was tried, and it does not help: `Accept: multipart/mixed;incrementalSpec=v0.2, multipart/mixed;deferSpec=20220824, application/graphql-response+json, application/json`

Pairs that work with @stream:

- urql with: GraphQL Yoga
- Spring for GraphQL with: nothing that was measured

On the page: https://ishaba.github.io/caniuse-probes/page/#urql+spring-graphql

## Apollo Client, 2022 format with GraphQL Yoga

Measured 31 December 2026 with Apollo Client 4.3.12, 2022 format and GraphQL Yoga 6.2.1. Client setup: incrementalHandler: new Defer20220824Handler(), fetchPolicy: 'no-cache'.

### @defer: Yes. Data shows early, and nothing is lost.

### @stream: Yes. Data shows early, and nothing is lost.

On the page: https://ishaba.github.io/caniuse-probes/page/#apollo-2022+graphql-yoga

## Apollo Client, 2022 format with Apollo Server

Measured 31 December 2026 with Apollo Client 4.3.12, 2022 format and Apollo Server 6.0.1. Client setup: incrementalHandler: new Defer20220824Handler(), fetchPolicy: 'no-cache'.

### @defer: No. The client reports an error in 8 of 9 queries.

One of these queries, one deferred fragment at the root: `query Q { hello ...Late @defer } fragment Late on Query { slow }`

The client reports: Apollo Server received an operation that uses incremental delivery (@defer or @stream), but the client asked for the legacy incremental delivery format ('multipart/mixed; deferSpec=20220824'), which is no longer supported by Apollo Server. To enable incremental delivery support, add the HTTP header 'Accept: multipart/mixed; incrementalSpec=v0.2'.

Why: Apollo Client asks for the 2022 format, `deferSpec=20220824`. Apollo Server sends late data only as v0.2, and only to a client that asks for `incrementalSpec=v0.2`. So it refuses the whole query.

**Another setting of Apollo Client works**

```js
import {
  GraphQL17Alpha9Handler,
} from '@apollo/client/incremental';

new ApolloClient({
  link,
  cache,
  incrementalHandler: new GraphQL17Alpha9Handler(),
});
```

This is “Apollo Client, v0.2 format” in the table, measured with the same release.

Pairs that work with @defer:

- Apollo Client, 2022 format with: GraphQL Yoga; Mercurius
- Apollo Server with: Apollo Client, v0.2 format; Relay

### @stream: No. The client reports an error in the only query.

The query, a list sent item by item: `query Q { items @stream(initialCount: 1) { id } }`

The client reports: Apollo Server received an operation that uses incremental delivery (@defer or @stream), but the client asked for the legacy incremental delivery format ('multipart/mixed; deferSpec=20220824'), which is no longer supported by Apollo Server. To enable incremental delivery support, add the HTTP header 'Accept: multipart/mixed; incrementalSpec=v0.2'.

Why: Apollo Client asks for the 2022 format, `deferSpec=20220824`. Apollo Server sends late data only as v0.2, and only to a client that asks for `incrementalSpec=v0.2`. So it refuses the whole query.

**Another setting of Apollo Client works**

```js
import {
  GraphQL17Alpha9Handler,
} from '@apollo/client/incremental';

new ApolloClient({
  link,
  cache,
  incrementalHandler: new GraphQL17Alpha9Handler(),
});
```

This is “Apollo Client, v0.2 format” in the table, measured with the same release.

Pairs that work with @stream:

- Apollo Client, 2022 format with: GraphQL Yoga
- Apollo Server with: Apollo Client, v0.2 format; Relay

On the page: https://ishaba.github.io/caniuse-probes/page/#apollo-2022+apollo-server

## Apollo Client, 2022 format with Mercurius

Measured 31 December 2026 with Apollo Client 4.3.12, 2022 format and Mercurius 16.14.3. Client setup: incrementalHandler: new Defer20220824Handler(), fetchPolicy: 'no-cache'.

### @defer: Yes. Data shows early, and nothing is lost.

### @stream: No. The client reports an error in the only query.

The query, a list sent item by item: `query Q { items @stream(initialCount: 1) { id } }`

The client reports: Response not successful: Received status code 400

The server says (HTTP 400): Unknown directive "@stream".

Why: Mercurius does not know @stream, so it refuses the whole query.

**No fix was found**

One other header was tried, and it does not help: `Accept: multipart/mixed;incrementalSpec=v0.1, multipart/mixed;deferSpec=20220824, application/json`

Pairs that work with @stream:

- Apollo Client, 2022 format with: GraphQL Yoga
- Mercurius with: nothing that was measured

On the page: https://ishaba.github.io/caniuse-probes/page/#apollo-2022+mercurius

## Apollo Client, 2022 format with Hot Chocolate

Measured 31 December 2026 with Apollo Client 4.3.12, 2022 format and Hot Chocolate 16.8.3. Client setup: incrementalHandler: new Defer20220824Handler(), fetchPolicy: 'no-cache'.

### @defer: No. Fields go missing in 6 of 9 queries, without an error.

One of these queries, a deferred fragment inside an object: `query Q { hello nested { ok ...Late @defer } } fragment Late on Nested { slow }`

`nested.slow` is missing at the end. `slow` turned up in the wrong place.

Why: One format has two names. Apollo Client asks for the 2022 format as `deferSpec=20220824`. Hot Chocolate knows it as `incrementalSpec=v0.1`, so it answers in the newer v0.2. There a late part has no `path`, only an `id`, and a `pending` entry says which place that is. Apollo Client looks for a path, finds none, and puts the field at the top. Both projects do what their documentation says.

**This fixes 5 of the 6 failing queries**

```js
// Hot Chocolate calls the 2022 format v0.1.
const accept = [
  'multipart/mixed;incrementalSpec=v0.1',
  'multipart/mixed;deferSpec=20220824',
  'application/json',
].join(',');

new HttpLink({
  uri: url,
  // `headers` is not enough: Apollo Client
  // puts its own format in front of it.
  fetch: (url, options) =>
    fetch(url, {
      ...options,
      headers: { ...options.headers, accept },
    }),
});
```

Not fixed: a labelled deferred fragment inside every item of a list, now “error”.

Pairs that work with @defer:

- Apollo Client, 2022 format with: GraphQL Yoga; Mercurius
- Hot Chocolate with: urql; Relay

### @stream: Safe, but no gain. All data comes at once.

Related: ChilliCream/graphql-platform#11241 (December 2026): the same result. The open pull request ChilliCream/graphql-platform#10438 adds support for @stream.

Pairs that work with @stream:

- Apollo Client, 2022 format with: GraphQL Yoga
- Hot Chocolate with: nothing that was measured

On the page: https://ishaba.github.io/caniuse-probes/page/#apollo-2022+hot-chocolate

## Apollo Client, 2022 format with Spring for GraphQL

Measured 31 December 2026 with Apollo Client 4.3.12, 2022 format and Spring for GraphQL 2.1.1. Client setup: incrementalHandler: new Defer20220824Handler(), fetchPolicy: 'no-cache'.

### @defer: Safe, but no gain. All data comes at once.

Pairs that work with @defer:

- Apollo Client, 2022 format with: GraphQL Yoga; Mercurius
- Spring for GraphQL with: nothing that was measured

### @stream: No. The client reports an error in the only query.

The query, a list sent item by item: `query Q { items @stream(initialCount: 1) { id } }`

The client reports: Validation error (UnknownDirective@[items]) : Unknown directive 'stream'

Why: Spring for GraphQL does not know @stream, so it refuses the whole query.

**No fix was found**

One other header was tried, and it does not help: `Accept: multipart/mixed;incrementalSpec=v0.1, multipart/mixed;deferSpec=20220824, application/json`

Pairs that work with @stream:

- Apollo Client, 2022 format with: GraphQL Yoga
- Spring for GraphQL with: nothing that was measured

On the page: https://ishaba.github.io/caniuse-probes/page/#apollo-2022+spring-graphql

## Apollo Client, v0.2 format with GraphQL Yoga

Measured 31 December 2026 with Apollo Client 4.3.12, v0.2 format and GraphQL Yoga 6.2.1. Client setup: incrementalHandler: new GraphQL17Alpha9Handler(), fetchPolicy: 'no-cache'.

### @defer: Yes. Data shows early, and nothing is lost.

### @stream: Yes. Data shows early, and nothing is lost.

On the page: https://ishaba.github.io/caniuse-probes/page/#apollo-v0.2+graphql-yoga

## Apollo Client, v0.2 format with Apollo Server

Measured 31 December 2026 with Apollo Client 4.3.12, v0.2 format and Apollo Server 6.0.1. Client setup: incrementalHandler: new GraphQL17Alpha9Handler(), fetchPolicy: 'no-cache'.

### @defer: Yes. Data shows early, and nothing is lost.

### @stream: Yes. Data shows early, and nothing is lost.

On the page: https://ishaba.github.io/caniuse-probes/page/#apollo-v0.2+apollo-server

## Apollo Client, v0.2 format with Mercurius

Measured 31 December 2026 with Apollo Client 4.3.12, v0.2 format and Mercurius 16.14.3. Client setup: incrementalHandler: new GraphQL17Alpha9Handler(), fetchPolicy: 'no-cache'.

### @defer: No. The client reports an error in 8 of 9 queries.

One of these queries, one deferred fragment at the root: `query Q { hello ...Late @defer } fragment Late on Query { slow }`

The client reports: Response not successful: Received status code 406

The server says (HTTP 406): Server received an operation that uses incremental delivery (@defer), but the client does not accept multipart/mixed HTTP responses. To enable incremental delivery support, add the HTTP header "Accept: multipart/mixed; deferSpec=20220824".

Why: Apollo Client asks for v0.2, `incrementalSpec=v0.2`. Mercurius sends late data only as the 2022 format, and only to a client that asks for `deferSpec=20220824`. So it refuses the whole query.

**Another setting of Apollo Client works**

```js
import {
  Defer20220824Handler,
} from '@apollo/client/incremental';

new ApolloClient({
  link,
  cache,
  incrementalHandler: new Defer20220824Handler(),
});
```

This is “Apollo Client, 2022 format” in the table, measured with the same release.

Pairs that work with @defer:

- Apollo Client, v0.2 format with: GraphQL Yoga; Apollo Server
- Mercurius with: Apollo Client, 2022 format; Relay

### @stream: No. The client reports an error in the only query.

The query, a list sent item by item: `query Q { items @stream(initialCount: 1) { id } }`

The client reports: Response not successful: Received status code 400

The server says (HTTP 400): Unknown directive "@stream".

Why: Mercurius does not know @stream, so it refuses the whole query.

**No fix was found**

One other header was tried, and it does not help: `Accept: multipart/mixed;incrementalSpec=v0.2, application/graphql-response+json, application/json`

Pairs that work with @stream:

- Apollo Client, v0.2 format with: GraphQL Yoga; Apollo Server
- Mercurius with: nothing that was measured

On the page: https://ishaba.github.io/caniuse-probes/page/#apollo-v0.2+mercurius

## Apollo Client, v0.2 format with Hot Chocolate

Measured 31 December 2026 with Apollo Client 4.3.12, v0.2 format and Hot Chocolate 16.8.3. Client setup: incrementalHandler: new GraphQL17Alpha9Handler(), fetchPolicy: 'no-cache'.

### @defer: Not always. Fields go missing in 1 of 9 queries, without an error.

The query, the deferred fragment repeats fields that were already sent: `query Q { nested { ok deep { ok } } ...Late @defer } fragment Late on Query { nested { ok slow deep { ok slow } } }`

Seen in 10 of 40 runs, in 4 of 4 sessions. The rate changes from session to session.

`nested.ok` and `nested.deep.ok` are missing at the end.

Related: apollographql/apollo-kotlin#6979 (July 2026): a similar loss in another client, when the server puts late data into the first part.

Related: ChilliCream/graphql-platform#10042 (July 2026): may late data come in the first part? The Hot Chocolate side says the draft allows it. An Apollo developer asks if both projects mean the same format by v0.2.

**No fix was found**

One other header was tried, and it does not help: `Accept: multipart/mixed;incrementalSpec=v0.2, application/graphql-response+json, application/json`

Pairs that work with @defer:

- Apollo Client, v0.2 format with: GraphQL Yoga; Apollo Server
- Hot Chocolate with: urql; Relay

### @stream: Safe, but no gain. All data comes at once.

Related: ChilliCream/graphql-platform#11241 (December 2026): the same result. The open pull request ChilliCream/graphql-platform#10438 adds support for @stream.

Pairs that work with @stream:

- Apollo Client, v0.2 format with: GraphQL Yoga; Apollo Server
- Hot Chocolate with: nothing that was measured

On the page: https://ishaba.github.io/caniuse-probes/page/#apollo-v0.2+hot-chocolate

## Apollo Client, v0.2 format with Spring for GraphQL

Measured 31 December 2026 with Apollo Client 4.3.12, v0.2 format and Spring for GraphQL 2.1.1. Client setup: incrementalHandler: new GraphQL17Alpha9Handler(), fetchPolicy: 'no-cache'.

### @defer: Safe, but no gain. All data comes at once.

Pairs that work with @defer:

- Apollo Client, v0.2 format with: GraphQL Yoga; Apollo Server
- Spring for GraphQL with: nothing that was measured

### @stream: No. The client reports an error in the only query.

The query, a list sent item by item: `query Q { items @stream(initialCount: 1) { id } }`

The client reports: Validation error (UnknownDirective@[items]) : Unknown directive 'stream'

Why: Spring for GraphQL does not know @stream, so it refuses the whole query.

**No fix was found**

One other header was tried, and it does not help: `Accept: multipart/mixed;incrementalSpec=v0.2, application/graphql-response+json, application/json`

Pairs that work with @stream:

- Apollo Client, v0.2 format with: GraphQL Yoga; Apollo Server
- Spring for GraphQL with: nothing that was measured

On the page: https://ishaba.github.io/caniuse-probes/page/#apollo-v0.2+spring-graphql

## Relay with GraphQL Yoga

Measured 31 December 2026 with Relay 21.0.1 and GraphQL Yoga 6.2.1. Client setup: a network layer written for this suite, which asks for both formats and converts them for Relay; deferDeduplicatedFields: true.

### @defer: Yes. Data shows early, and nothing is lost.

### @stream: Yes. Data shows early, and nothing is lost.

On the page: https://ishaba.github.io/caniuse-probes/page/#relay+graphql-yoga

## Relay with Apollo Server

Measured 31 December 2026 with Relay 21.0.1 and Apollo Server 6.0.1. Client setup: a network layer written for this suite, which asks for both formats and converts them for Relay; deferDeduplicatedFields: true.

### @defer: Yes. Data shows early, and nothing is lost.

### @stream: Yes. Data shows early, and nothing is lost.

On the page: https://ishaba.github.io/caniuse-probes/page/#relay+apollo-server

## Relay with Mercurius

Measured 31 December 2026 with Relay 21.0.1 and Mercurius 16.14.3. Client setup: a network layer written for this suite, which asks for both formats and converts them for Relay; deferDeduplicatedFields: true.

### @defer: Yes. Data shows early, and nothing is lost.

### @stream: No. The client reports an error in the only query.

The query, a list sent item by item: `query Q { items @stream(initialCount: 1) { id } }`

The client reports: No data returned for operation `relayCasesStreamListQuery`, got error(s): Unknown directive "@stream". See the error `source` property for more information.

Why: Mercurius does not know @stream, so it refuses the whole query.

**No fix was found**

One other header was tried, and it does not help: `Accept: multipart/mixed;incrementalSpec=v0.1, multipart/mixed;deferSpec=20220824, application/json`

Pairs that work with @stream:

- Relay with: GraphQL Yoga; Apollo Server
- Mercurius with: nothing that was measured

On the page: https://ishaba.github.io/caniuse-probes/page/#relay+mercurius

## Relay with Hot Chocolate

Measured 31 December 2026 with Relay 21.0.1 and Hot Chocolate 16.8.3. Client setup: a network layer written for this suite, which asks for both formats and converts them for Relay; deferDeduplicatedFields: true.

### @defer: Yes. Data shows early in most runs, and nothing is lost.

Not every run was the same:

- the deferred fragment repeats fields that were already sent: Data came early in 38 of 40 runs. It came all at once in 2.

### @stream: Safe, but no gain. All data comes at once.

Related: ChilliCream/graphql-platform#11241 (December 2026): the same result. The open pull request ChilliCream/graphql-platform#10438 adds support for @stream.

Pairs that work with @stream:

- Relay with: GraphQL Yoga; Apollo Server
- Hot Chocolate with: nothing that was measured

On the page: https://ishaba.github.io/caniuse-probes/page/#relay+hot-chocolate

## Relay with Spring for GraphQL

Measured 31 December 2026 with Relay 21.0.1 and Spring for GraphQL 2.1.1. Client setup: a network layer written for this suite, which asks for both formats and converts them for Relay; deferDeduplicatedFields: true.

### @defer: Safe, but no gain. All data comes at once.

Pairs that work with @defer:

- Relay with: GraphQL Yoga; Apollo Server; Mercurius; Hot Chocolate
- Spring for GraphQL with: nothing that was measured

### @stream: No. The client reports an error in the only query.

The query, a list sent item by item: `query Q { items @stream(initialCount: 1) { id } }`

The client reports: No data returned for operation `relayCasesStreamListQuery`, got error(s): Validation error (UnknownDirective@[items]) : Unknown directive 'stream' Validation error (UnknownArgument@[items]) : Unknown field argument 'label' Validation error (UnknownArgument@[items]) : Unknown field argument 'initialCount' See the error `source` property for more information.

Why: Spring for GraphQL does not know @stream, so it refuses the whole query.

**No fix was found**

One other header was tried, and it does not help: `Accept: multipart/mixed;incrementalSpec=v0.1, multipart/mixed;deferSpec=20220824, application/json`

Pairs that work with @stream:

- Relay with: GraphQL Yoga; Apollo Server
- Spring for GraphQL with: nothing that was measured

On the page: https://ishaba.github.io/caniuse-probes/page/#relay+spring-graphql
