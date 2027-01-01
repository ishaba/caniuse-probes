import { ApolloClient, HttpLink, InMemoryCache, gql } from '@apollo/client';
import { Defer20220824Handler } from '@apollo/client/incremental';
import { Client, fetchExchange } from '@urql/core';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { ClientId } from '../src/clients/index.ts';
import { clients } from '../src/clients/index.ts';
import { FIRST, fromHash, toHash } from '../src/page/address.ts';
import { advice } from '../src/page/advice.ts';
import { renderAnswers } from '../src/page/answers.ts';
import type { Row } from '../src/page/data.ts';
import { measuredVersion, pageData, readableParts, refusalOf } from '../src/page/data.ts';
import { evidence } from '../src/page/evidence.ts';
import { PREVIEW, renderPage } from '../src/page/html.ts';
import { leaves } from '../src/page/json.ts';
import { DIRECTIVES, answer, results } from '../src/page/results.ts';
import { headerSnippet } from '../src/page/snippets.ts';
import { isWorse } from '../src/outcome.ts';
import { appTask } from '../src/page/tasks.ts';
import { causeOf } from '../src/page/words.ts';
import { readSessions } from '../src/sessions.ts';
import { plain } from '../src/verdict.ts';
import { END, partOf, scripted, withStub } from './stubs.ts';

/**
 * A session that never changes, for tests that need a failure to look at. The latest results are only asked to agree
 * with themselves: a library that was repaired must not make a test fail.
 */
const data = pageData(readSessions().filter(({ date }) => date === '2026-12-30T23:49:12.805Z'));
const live = pageData();
const found = results(data);
const { summary, remedy } = found;
const everyPair = data.clients.flatMap(({ id: client }) => data.servers.map(({ id: server }) => ({ client, server })));

const nested = {
  data: { hello: 'world', nested: { ok: 'fine', slow: 'late' } },
  first: { hello: 'world', nested: { ok: 'fine' } },
};
const row = (outcome: Row['outcome'], detail?: string): Row => ({
  ...data.pairs[0]!,
  outcome,
  detail,
  counts: { [outcome]: 10 },
});

test('a lost field is shown both where it is missing and where it turned up', () => {
  const { shown, missing, stray } = evidence(
    row('wrong data', 'ended with {"hello":"world","nested":{"ok":"fine"},"slow":"late"}'),
    nested,
  );
  assert.deepEqual([missing, stray], [['nested.slow'], ['slow']]);
  assert.deepEqual(leaves(shown!.value), { hello: 'world', 'nested.ok': 'fine', 'nested.slow': 'late', slow: 'late' });
  assert.deepEqual(shown!.marks, { 'nested.slow': 'missing', slow: 'stray' });
});

test('a value that differs from the right one is not drawn as right', () => {
  const { shown, stray, wrong } = evidence(
    row('wrong data', 'ended with {"hello":"other","nested":{"ok":"fine","slow":"late"}}'),
    nested,
  );
  assert.deepEqual([stray, wrong], [[], ['hello']]);
  assert.equal(leaves(shown!.value)['hello'], 'other');
});

test('a failure without a final state is told, never drawn as the right answer', () => {
  for (const one of [
    row('wrong data', 'showed too much'),
    row('wrong data', 'ended with null'),
    row('refused', 'HTTP 406'),
    row('unfinished'),
  ]) {
    const { shown, message } = evidence(one, nested);
    assert.equal(shown, undefined);
    assert.ok(message);
  }
});

test("a server's answer is shown with everything that has a meaning", () => {
  const path = ['nested'];
  const errors = [{ message: 'boom' }];
  assert.deepEqual(
    readableParts([
      { data: { hello: 'world' }, errors, hasNext: true },
      { pending: [{ id: '3', path }], incremental: [{ id: '2', data: {} }], completed: [{ id: '2' }], hasNext: true },
      { completed: [{ id: '3', errors }] },
      { completed: [{ id: '4' }], hasNext: false },
    ]),
    [
      { data: { hello: 'world' }, errors },
      { pending: [{ id: '3', path }], incremental: [{ id: '2', data: {} }] },
      { completed: [{ id: '3', errors }] },
    ],
  );
});

test('a client that is given the answer on the page loses the same fields', async () => {
  const lossy = data.pairs.filter(({ outcome }) => outcome === 'wrong data');
  const explained = lossy.flatMap((lost) => {
    const query = data.cases.find(({ id }) => id === lost.case)!;
    const { parts, missing, stray } = evidence(lost, query);
    return parts ? [{ lost, query, parts, missing, stray }] : [];
  });
  // How many there are depends on the order in which the parts of the captured responses came.
  assert.ok(explained.length > 0);
  for (const { lost, query, parts, missing, stray } of explained) {
    const last = parts.length - 1;
    const script = [...parts.map((part, i) => partOf({ ...(part as object), hasNext: i < last })), END];
    const { snapshots } = await withStub(scripted(script), (url) => clients[lost.client].run(url, query.query));
    const again = evidence({ ...lost, detail: `ended with ${JSON.stringify(plain(snapshots.at(-1)!.data))}` }, query);
    assert.deepEqual([again.missing, again.stray], [missing, stray], lost.case);
  }
});

test('a release that brought a feature is not described as one that broke it', () => {
  const found = {
    caniuse: '2.0.0',
    caniuseVersionExists: true,
    range: ['1.0.0', '3.0.0'] as [string, string],
    change: { last: '1.0.0', first: '1.1.0' },
  };
  assert.equal(measuredVersion({ ...found, tried: { '1.0.0': 'no', '1.1.0': 'yes' } }), 'first works in 1.1.0');
  assert.equal(
    measuredVersion({ ...found, tried: { '1.0.0': 'yes', '1.1.0': 'no' } }),
    'worked in 1.0.0, stopped in 1.1.0',
  );
});

// These two are about sentences of the page. If one fails, correct the sentence and keep the results.
test('no server knows both names of the 2022 format, as the page says', () => {
  const { parameters, rows } = live.formats;
  const [old, renamed] = [parameters.indexOf('deferSpec=20220824'), parameters.indexOf('incrementalSpec=v0.1')];
  for (const { name, answers } of rows)
    assert.ok(![answers[old]!, answers[renamed]!].every((answer) => answer.startsWith('2022 format')), name);
});
test('asked for both formats, every server that can send data early does, as the page says', () => {
  const { parameters, rows } = live.formats;
  for (const { name, answers } of rows)
    if (answers.some((answer) => /^(v0.2|2022 format)/.test(answer)))
      assert.match(answers[parameters.indexOf('both of these')]!, /^(v0.2|2022 format)/, name);
});

test('no error message is cut off in the results', () => {
  for (const { detail, client, server } of data.pairs) assert.ok(!detail?.endsWith('…'), `${client} ${server}`);
});
test('every error with @defer has a cause, and names the format that is missing', () => {
  for (const pair of everyPair) {
    const { outcome, hit } = summary(pair, 'defer');
    if (outcome !== 'refused') continue;
    const client = data.clients.find(({ id }) => id === pair.client)!;
    const server = data.servers.find(({ id }) => id === pair.server)!;
    for (const one of hit) {
      const query = data.cases.find(({ id }) => id === one.case)!;
      const cause = causeOf(one, evidence(one, query), client, server);
      const wanted = pair.server === 'apollo-server' ? 'incrementalSpec=v0.2' : 'deferSpec=20220824';
      assert.match(cause ?? '', new RegExp(`only to a client that asks for \`${wanted}\``));
    }
  }
});
test('what a server says is shown if the client keeps it back, and not twice', () => {
  const captured = (detail: string, parts: string | [] = 'HTTP 406') =>
    ({ detail, parts }) as unknown as Parameters<typeof refusalOf>[0];
  const body = '{"errors":[{"message":"ask for v0.2"}]}';
  assert.deepEqual(refusalOf(captured(body), 'status 406'), { status: 'HTTP 406', message: 'ask for v0.2' });
  assert.equal(refusalOf(captured(body), 'the server: ask for v0.2'), undefined);
  assert.equal(refusalOf(captured('<html>'), 'status 406'), undefined);
  assert.equal(refusalOf(captured(body, []), 'status 406'), undefined);
});
test('a task that changes files asks first, and says so before it is copied', () => {
  for (const pair of everyPair)
    for (const directive of DIRECTIVES) {
      const task = appTask(data, found, pair, directive);
      if (!task) continue;
      const hasFix = advice(data, found, pair, directive).some(({ code }) => code);
      assert.match(task.limits, hasFix ? /only after you agree/ : /changes no code/);
      assert.match(
        task.text,
        hasFix ? /Edit no file yet[\s\S]*wait for my answer[\s\S]*Only if I agree/ : /Change no code/,
      );
    }
});

test('the preview picture gives the first answer of the page', () => {
  const { verdict, why } = answer(summary(FIRST, FIRST.directive));
  assert.ok(PREVIEW.endsWith(`${verdict} ${why}`), `${verdict} ${why}`);
});
test('every measured pair has an answer that agrees with its rows', () => {
  const { summary } = results(live);
  for (const pair of everyPair)
    for (const directive of DIRECTIVES) {
      const found = summary(pair, directive);
      const outcomes = found.rows.filter((one) => one.case !== 'defer-off').map((one) => one.outcome);
      assert.ok(outcomes.length > 0 && found.hit.length > 0, `${pair.client} ${pair.server} ${directive}`);
      assert.equal(
        answer(found).verdict === 'Yes.',
        outcomes.every((outcome) => outcome === 'works'),
      );
      assert.equal(found.outcome === 'wrong data', outcomes.includes('wrong data'));
    }
});

test('the header advice names what it makes worse and what it does not fix', () => {
  const { worse } = remedy({ client: 'urql', server: 'apollo-server' }, 'defer');
  assert.deepEqual(
    worse.map((one) => one.case.id),
    ['stream-list'],
  );
  const { broken, uncured } = remedy({ client: 'apollo-2022', server: 'hot-chocolate' }, 'defer');
  assert.deepEqual([broken, uncured.map((one) => [one.case.id, one.after])], [6, [['defer-list-label', 'refused']]]);
});

test('every choice survives a link, and a broken link is ignored', () => {
  for (const pair of everyPair) {
    assert.deepEqual(fromHash(toHash({ ...pair, directive: 'defer' }, data), data), {
      ...pair,
      directive: 'defer',
      query: undefined,
    });
    for (const { id: query, directive } of data.cases) {
      const choice = { ...pair, directive, query };
      assert.deepEqual(fromHash(toHash(choice, data), data), choice);
    }
  }
  assert.equal(toHash(FIRST, data), '#apollo-2022+hot-chocolate');
  assert.equal(fromHash('#relay%2Bmercurius', data)?.server, 'mercurius');
  for (const hash of ['', '#', '#%', '#urql', '#nobody+mercurius', '#constructor+toString'])
    assert.equal(fromHash(hash, data), undefined);
});

test('the code on the page sends exactly the header that was measured', async (context) => {
  const seen: (string | undefined)[] = [];
  const server = createServer((request, response) => {
    seen.push(request.headers.accept);
    response.setHeader('content-type', 'application/json').end('{"data":{"hello":"world"}}');
  }).listen(0);
  context.after(() => server.close());
  const url = `http://localhost:${(server.address() as AddressInfo).port}/`;
  const run = <T>(id: ClientId, scope: Record<string, unknown>): T => {
    const code = headerSnippet(id, clients[id].remedy.accept)!.replace('\nnew ', '\nreturn new ');
    return new Function(...Object.keys(scope), code)(...Object.values(scope)) as T;
  };

  const urql = run<Client>('urql', { url, Client, exchanges: [fetchExchange] });
  await urql.query('query { hello }', {}, { preferGetMethod: false }).toPromise();
  const link = run<HttpLink>('apollo-2022', { url, HttpLink });
  const apollo = new ApolloClient({ link, cache: new InMemoryCache(), incrementalHandler: new Defer20220824Handler() });
  await apollo.query({
    query: gql`
      query {
        ... @defer {
          hello
        }
      }
    `,
  });
  apollo.stop();

  assert.deepEqual(seen, [clients.urql.remedy.accept, clients['apollo-2022'].remedy.accept]);
});

test('every fix that was measured comes with code, and every header that does harm with a warning', () => {
  for (const pair of everyPair)
    for (const directive of DIRECTIVES) {
      const { broken, uncured, worse } = remedy(pair, directive);
      const given = advice(data, found, pair, directive);
      const place = `${pair.client} ${pair.server} ${directive}`;
      if (broken > uncured.length) assert.ok(given.at(-1)?.code, place);
      if (broken && worse.length) assert.ok(given.at(-1)?.trap, place);
    }
});

test('another setting of Apollo Client is advised where it works, and does no harm to the other directive', () => {
  const settings = everyPair.flatMap((pair) =>
    DIRECTIVES.flatMap((directive) =>
      found
        .alternatives(pair, directive)
        .withServer.filter((other) => pair.client.startsWith('apollo') && other.pair.client.startsWith('apollo'))
        .filter(() => summary(pair, directive).outcome !== 'works')
        .map((other) => ({ pair, directive, other: other.pair })),
    ),
  );
  assert.ok(settings.length > 0);
  for (const { pair, directive, other } of settings) {
    assert.match(advice(data, found, pair, directive)[0]!.title, /^Another setting/);
    for (const one of DIRECTIVES) assert.ok(!isWorse(summary(other, one), summary(pair, one)));
  }
});

const unindented = (text: string) => text.replaceAll('\n   ', '\n');

test('a task for an application names the versions, and carries every fix and every warning', () => {
  for (const pair of everyPair)
    for (const directive of DIRECTIVES) {
      const task = appTask(data, found, pair, directive)?.text;
      const options = advice(data, found, pair, directive);
      assert.equal(task === undefined, options.length === 0);
      if (!task) continue;
      const { version } = data.clients.find(({ id }) => id === pair.client)!;
      const server = data.servers.find(({ id }) => id === pair.server)!;
      for (const text of [version, `${server.name} ${server.version}`]) assert.ok(task.includes(text));
      for (const { code, trap } of options)
        for (const text of [code, trap]) assert.ok(!text || unindented(task).includes(text));
    }
});

test('the text for agents answers every pair, each with its own versions and date', () => {
  const { summary } = results(live);
  const sections = renderAnswers(live).split('\n## ').slice(1);
  assert.equal(sections.length, everyPair.length);
  for (const [i, pair] of everyPair.entries()) {
    const client = live.clients.find(({ id }) => id === pair.client)!;
    const server = live.servers.find(({ id }) => id === pair.server)!;
    const section = sections[i]!;
    for (const part of [client.name, client.version, `${server.name} ${server.version}`, live.measured])
      assert.ok(section.includes(part), `${part} in ${section.split('\n')[0]}`);
    for (const directive of DIRECTIVES)
      assert.ok(section.includes(`### @${directive}: ${answer(summary(pair, directive)).verdict}`));
  }
});

test('the files in page/ are what `npm run page` builds from the results', async () => {
  const published = (name: string) => readFileSync(new URL(`../page/${name}`, import.meta.url), 'utf8');
  assert.ok(published('index.html') === (await renderPage(live)), 'run `npm run page`');
  assert.ok(published('answers.md') === renderAnswers(live), 'run `npm run page`');
});
