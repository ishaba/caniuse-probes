import { isRight } from '../outcome.ts';
import { advice } from './advice.ts';
import type { PageData } from './data.ts';
import { ANSWERS, PAGE, REPOSITORY } from './links.ts';
import type { Directive, Pair, results } from './results.ts';
import { answer } from './results.ts';
import { listed, onSite, splitName } from './words.ts';

/** A job that a reader can give to a coding agent. */
export interface AgentTask {
  title: string;
  /** Who it is for, where to run it and what the agent does. */
  does: string;
  /** What it leaves alone, and what the reader gets. */
  limits: string;
  /** All that the agent sees: it does not see the page. */
  text: string;
}

const CANIUSE = 'https://github.com/graphql-community/caniuse';
const URQL = 'https://github.com/urql-graphql/urql';
const NO_SYSTEM = 'Do not install system software and do not use sudo: tell me what is missing.';

/** Lines after the first are indented, or Markdown ends the list there. */
const steps = (items: string[]): string =>
  items.map((item, i) => `${i + 1}. ${item.replaceAll(/\n(?=.)/g, '\n   ')}`).join('\n');
const blocks = (items: (string | undefined)[]): string => items.filter(Boolean).join('\n\n');

export const REPEAT_TASK: AgentTask = {
  title: 'With a coding agent',
  does: 'The first two steps, written as a task. Run it in an empty folder. The agent checks what is installed, does the short runs, and tells you every difference from the published results.',
  limits:
    'It changes no code and installs no system software. It does run third-party packages, so use a container if you can. It does not run the full suite.',
  text: blocks([
    `Reproduce one result of ${REPOSITORY}`,
    'This downloads and runs third-party packages and starts servers on this machine. Use a container if you can, and keep secrets out of its environment.',
    steps([
      `Check for macOS or Linux (on Windows, WSL), git, Node.js 24.2 or newer, and the .NET 10 SDK. ${NO_SYSTEM}`,
      'Clone the repository into a new, empty folder. Read README.md and AGENTS.md before you run anything in it.',
      'Run `npm ci` and `npm run pairs -- apollo-server`. If you have .NET 10, also run `npm run pairs -- hot-chocolate`. Do not run the full suite.',
      'Compare what is printed with page/answers.md, as AGENTS.md describes. Tell me every difference, with the versions and the date of the published results.',
    ]),
    'The results hold only for the versions, client setups and ten queries they name. Do not extend them to others.',
  ]),
};

/** For an application that uses a pair with a failing query. Nothing for other pairs. */
export function appTask(
  data: PageData,
  found: ReturnType<typeof results>,
  pair: Pair,
  directive: Directive,
): AgentTask | undefined {
  const options = advice(data, found, pair, directive);
  if (!options.length) return undefined;

  const client = data.clients.find(({ id }) => id === pair.client)!;
  const server = data.servers.find(({ id }) => id === pair.server)!;
  const { title: product } = splitName(client.name);
  const summary = found.summary(pair, directive);
  const { withClient, withServer } = found.alternatives(pair, directive);
  const names = (others: typeof withClient) => listed(others.map(({ name }) => name)) || 'nothing that was measured';
  const hasFix = options.some(({ code }) => code);
  const hasTrap = options.some(({ trap }) => trap);

  const texts = options.map(({ title, code, note, trap }) =>
    blocks([`${title}.`, code && `\`\`\`js\n${code}\n\`\`\``, note, trap]),
  );
  const change = hasFix
    ? blocks([
        `Propose ${options.length > 1 ? 'the first of these changes' : 'this change'} and no other. Edit no file yet. Show me a diff for this project, and say which operations of step 2 it fixes, which it does not fix and which it makes worse. Then stop, and wait for my answer.`,
        ...texts,
      ])
    : blocks([
        'Change no code. Give me the list of step 2 and the ways out.',
        ...texts,
        hasTrap ? 'Check that the project does not send that header.' : undefined,
        `One way is to remove @${directive} from these operations. The other is a pair that works with it. ${client.name} works with: ${names(withClient)}. ${server.name} works with: ${names(withServer)}.`,
      ]);

  const text = blocks([
    `Find out if a known failure of @${directive} affects this project${hasFix ? ', and propose a fix. Change nothing until I agree' : ''}.`,
    `Measured on ${data.measured}: ${product} ${client.version} with ${server.name} ${server.version}, client setup: ${client.setup}. With @${directive}: ${answer(summary).why} Causes and examples: ${PAGE}${ANSWERS}, section “${client.name} with ${server.name}”.`,
    steps([
      `Find the installed versions of ${product} and ${server.name} in the lockfile, and how the client is set up. If the server is not in this repository, ask me. If a version or the format of the client differs from the above, that combination was not measured: tell me, and change no code until I answer. A cache is no reason to stop: the measurement had none, to show what the client makes of the response. Name it in your report.`,
      `List every operation that uses @defer or @stream, with file and line. If none uses @${directive}, say so and stop.`,
      change,
      ...(hasFix
        ? [
            `Only if I agree: make the change that I agreed to, and run the tests of this project. If you can reach a development server, run one of the operations with and without @${directive}: the final data has to be the same. If you cannot, say that the fix was not verified.`,
          ]
        : []),
    ]),
    'Do not commit or push.',
  ]);
  return {
    title: 'Check your own project',
    does: `Give this task to a coding agent in the repository of your application. It compares your versions with the ones measured here and lists every operation that uses @defer or @stream${hasFix ? '. If the change above fits, it shows you a diff' : ', with file and line'}.`,
    limits: hasFix
      ? 'It edits your files only after you agree to the diff, and then runs your tests. It does not commit or push.'
      : `It changes no code. You get the list and two ways out: remove @${directive} from these operations, or move to a pair that works.`,
    text,
  };
}

/** For somebody who decides about the two patches in `fixes/`. */
export function urqlTask({ fix, servers, cases }: PageData): AgentTask {
  const notRight = (variant: 'none' | 'both') =>
    fix.rows.filter(({ outcomes }) => !isRight({ outcome: outcomes[variant] })).length;
  const text = blocks([
    'Check two patches for urql in a checkout of urql. Publish nothing.',
    `The patches are 1-urql-streamed-items.patch and 2-urql-accept.patch in ${REPOSITORY}/tree/main/fixes. They change packages/core/src and add tests and changesets. They were measured on urql at commit ${fix.commit} with ${servers.length} servers and ${cases.length} queries each: as released, ${notRight('none')} of ${fix.rows.length} queries are not right; with both patches, ${notRight('both')}. The second patch without the first makes ${fix.worse.length} queries lose data with no error, so never apply it alone.`,
    'This runs the tests of urql with code from a repository that you do not know. Read both patches in full first, and tell me what they change.',
    steps([
      `Use a clean checkout of ${URQL}. If this folder is not one, clone it into a new, empty folder. Save the two patch files next to it. ${NO_SYSTEM}`,
      'On the current main branch, run `git apply --check` with patch 1, apply it, run the check with patch 2, and then discard these changes. Tell me if a check fails.',
      `On a new local branch at commit ${fix.commit}, run the tests of packages/core the way the documentation of urql says. Apply patch 1, then patch 2, with \`git apply\`, and run them again after each.`,
      'For each test that a patch adds, tell me whether it fails without the change to the source next to it.',
    ]),
    `Report what passed and what failed, with the commands. Do not commit, push, or open a pull request or an issue. The numbers above hold for that commit and for the servers and queries of the suite, which are on ${PAGE}`,
  ]);
  return {
    title: 'Test the patches',
    does: 'For anyone who decides about these patches. In a clean checkout of urql, a coding agent reads both, checks that they apply to the current main branch, and runs the tests of urql before and after each.',
    limits:
      'It changes only that checkout, on a new local branch. You get what passed and what failed, with the commands. It does not repeat the measurements in the table, and it publishes nothing.',
    text,
  };
}

/** For somebody who keeps the data of the site, or a server that the site describes. */
export function caniuseTask({ caniuse, servers }: PageData): AgentTask {
  const differing = servers.filter(({ name }) => caniuse.notable.some((one) => one.server === name));
  const features = caniuse.notable.map(
    ({ server, version, feature, since, measured }) =>
      `- ${server} ${version}, ${feature}: the site says ${onSite(since)}, measured ${measured}`,
  );
  const releases = caniuse.wrongVersions.map(
    ({ server, feature, site, measured }) => `- ${server}, ${feature}: the site says ${site}, measured: ${measured}`,
  );
  const text = blocks([
    'Check where measurements differ from the data of caniuse.graphql.now, and draft the corrections that still stand. Publish nothing.',
    `${REPOSITORY} ran ${caniuse.checks} checks of ${servers.length} servers on their own and compared them with ${CANIUSE} at commit ${caniuse.commit}. ${caniuse.agrees} agree. These do not, or were unknown there:`,
    features.join('\n'),
    `The release in which a feature appeared was searched for in ${caniuse.versionsChecked} cases. ${caniuse.wrongVersions.length} differ:`,
    releases.join('\n'),
    steps([
      'Clone both repositories into new, empty folders. Read README.md and AGENTS.md of caniuse-probes.',
      `For every line above, look at the current data of the site. The copy that was compared is in caniuse-data/projects/ of caniuse-probes, one file for each server, field \`features.<feature>.since\`. Drop the lines that the site has changed since.`,
      'Show me the evidence for the others: `evidence` of that feature in results/features.json, which is the response of the server, and `tried` in results/since.json, which is the answer of each release that was run.',
      `Read the check in src/probes.ts and the setup of the server in servers/. A “no” says that this server, set up this way, did not pass this check with this version. Tell me if an option that the setup leaves out could explain it, or a note in the data of the site.`,
      `Only if I ask for it, measure again: \`npm ci\`, then ${listed(differing.map(({ id }) => `\`npm run probe -- ${id}\``))}. AGENTS.md says what each server needs. ${NO_SYSTEM} A run for one server only prints, and a line with \`<- caniuse:\` is a difference. This downloads and runs third-party packages and starts servers on this machine. Do not run \`npm run since\`.`,
      'For every line that still stands, change the data in your clone of caniuse, and show me the diff with one sentence of evidence for each change.',
    ]),
    'Do not commit, push, or open a pull request or an issue. A result holds only for the version that was measured: do not extend it to others.',
  ]);
  return {
    title: 'Draft the corrections',
    does: 'For anyone who keeps the data of the site, or one of these servers. A coding agent drops the differences that the site has corrected since, and shows you the evidence for the rest.',
    limits:
      'It edits only its own clone of the site data. You get a diff, with one sentence of evidence for each change. It measures again only if you ask, and it publishes nothing.',
    text,
  };
}
