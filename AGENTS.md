# caniuse-probes

Runs real GraphQL clients against real servers and checks whether `@defer` and `@stream` give the right data. `README.md` explains how a pair is judged and what the limits are.

## To answer a question about compatibility

Read `page/answers.md`. It has every pair with its versions, cause and fix. You do not have to run anything.

- A result holds only for the versions, the client setup and the ten queries it names. If the user has other versions, say that they were not measured. Do not guess from a neighbouring version.
- Name the versions and the date together with the answer.
- The other limits are at the top of `page/answers.md`. Repeat the ones that matter to the question.

## To measure

This was made on macOS. Linux was not tried. It does not run on Windows without WSL.

| Command                           | Needs                                             | Time                                                                                     |
| --------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `npm ci`                          | Node.js 24.2 or newer, git                        | 1 minute                                                                                 |
| `npm run pairs -- apollo-server`  | the same; also for `graphql-yoga` and `mercurius` | 2 minutes                                                                                |
| `npm run pairs -- hot-chocolate`  | .NET 10 SDK                                       | 3 minutes                                                                                |
| `npm run pairs -- spring-graphql` | Java 17 (`java` on the `PATH`), Maven             | 3 minutes                                                                                |
| `npm run pairs`                   | all of these                                      | 12 minutes, more when Maven and NuGet download for the first time; 400 MB in this folder |

- Start with one server. Run the full suite only if the user asks for it.
- Another version of a server: `npm run pairs -- hot-chocolate@15.1.23`. The versions of the clients are in `package.json`.
- A run for one server only prints. It changes no results. A full run adds a file to `results/pairs/` and never changes the others.
- One run at a time in one copy of this folder.
- Unset `NODE_ENV` first: with `production`, `npm ci` leaves out tools that a run needs.
- It downloads and runs third-party packages and starts servers on 127.0.0.1. Do not install system software for it without asking.

## To read what a run prints

- Only problems are printed: client, query, outcome, and the outcome with another `Accept` header. A right result is printed too if that header makes it worse.
- A server name with nothing under it: everything is right. No server name: nothing was measured.
- `asked for v0.1, answered in v0.2` is about the server alone (`wire[]` in the results). v0.1 is the 2022 format. In `wire[]`, `renamed` asks for it by its other name, `incrementalSpec=v0.1`, and `either` asks for v0.2 or the 2022 format.
- Warnings from Relay are expected.
- Compare with `page/answers.md`, which joins all sessions of the same versions, or with `pairs[]` of the files in `results/pairs/`: `server`, `client`, `case`, `outcome`, `counts` and `remedy.outcome` (with the other header). `works` and `whole` are right results.
- The file has other names for three outcomes: `whole` is printed as "all at once", `refused` as "error", `wrong data` as "data lost".
- A failure can come and go: `page/answers.md` then says in how many runs and sessions it was seen. For the same versions, a run without it is not a difference. For another version it is news, but a few clean runs do not prove a fix: `RUNS=100` looks longer.
- `CHANGED` after a full run means that the verdict of a pair is not what the earlier sessions said. Report it. Never delete or repeat a session because of its result.

## To change the code

- `npm run check` has to pass, and `npm run format` formats the code. After a change to `src/page/` or `results/`, run `npm run page` too: a test compares the built files.
- `npm run test:page` tries the page in real browsers.
- Never edit `results/`, `page/index.html` or `page/answers.md` by hand.
- Do not change the right answers in `src/cases.ts` to make a pair pass.
