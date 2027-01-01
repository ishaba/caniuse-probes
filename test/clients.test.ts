// The real clients against scripted responses, where the right verdict is known beforehand.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { cases } from '../src/cases.ts';
import type { ClientId } from '../src/clients/index.ts';
import { clientIds, clients } from '../src/clients/index.ts';
import { collect } from '../src/clients/collect.ts';
import { send } from '../src/http.ts';
import { expectedFrom, measurePair } from '../src/measure.ts';
import { ASKS } from '../src/page/data.ts';
import { REQUESTS, readWire } from '../src/pairs.ts';
import { contains, judge, plain, same } from '../src/verdict.ts';
import { assemble, splitParts } from '../src/wire.ts';
import type { Handler, Script } from './stubs.ts';
import { END, json, partOf, scripted, withStub } from './stubs.ts';

const caseOf = (id: string) => cases.find((one) => one.id === id) as (typeof cases)[number];
const expectedOf = (id: string) => {
  const { data, first, errorPaths = [] } = caseOf(id);
  return { data, first, errorPaths };
};
const RELAY = 'relayCasesDeferObjectQuery$defer$relayCasesDeferObject_Late';
const FIRST = { data: { hello: 'world', nested: { ok: 'fine' } }, hasNext: true };
const OLD = {
  first: FIRST,
  last: { incremental: [{ label: RELAY, path: ['nested'], data: { slow: 'late' } }], hasNext: false },
};
const NEW = {
  first: { ...FIRST, pending: [{ id: '0', path: ['nested'], label: RELAY }] },
  last: { incremental: [{ id: '0', data: { slow: 'late' } }], completed: [{ id: '0' }], hasNext: false },
};
const KNOWS: Record<ClientId, (typeof OLD | typeof NEW)[]> = {
  urql: [OLD, NEW],
  'apollo-2022': [OLD],
  'apollo-v0.2': [NEW],
  relay: [OLD, NEW],
};

const observe = (client: ClientId, id: string, script: Script) =>
  withStub(scripted(script), async (url) => judge(await clients[client].run(url, caseOf(id).query), expectedOf(id)));

/** The formats that an `Accept` header names, or none if it names no version. */
const namedIn = (accept = ''): string[] =>
  accept
    .split(',')
    .map((type) => type.replaceAll(/[\s"]/g, ''))
    .filter((type) => type.startsWith('multipart/mixed'));

for (const client of clientIds)
  test(`${client}: really asks for the format that the results say it asks for`, async () => {
    const sent: (string | undefined)[] = [];
    await withStub(
      (request, response) => {
        sent.push(request.headers.accept);
        json(response, { data: caseOf('defer-object').data });
      },
      (url) => clients[client].run(url, caseOf('defer-object').query),
    );
    assert.deepEqual(sent.map(namedIn), [namedIn(REQUESTS[ASKS[client]])]);
  });

const LATER = 100;
for (const client of clientIds)
  for (const { first, last } of KNOWS[client]) {
    const name = `${client}, ${first === FIRST ? '2022' : 'v0.2'}`;
    const outcomes = async (script: Script, wanted: string): Promise<void> =>
      assert.equal((await observe(client, 'defer-object', script)).outcome, wanted);

    test(`${name}: a right response works, also in single bytes`, async () => {
      await outcomes([partOf(first) + '\r\n---', LATER, partOf(last).slice(5) + END], 'works');
      const bytes = (text: string) => [...Buffer.from(text)].map((byte) => Buffer.from([byte]));
      await outcomes([...bytes(partOf(first) + '\r\n---'), LATER, ...bytes(partOf(last).slice(5) + END)], 'works');
    });
    test(`${name}: parts that come together are not early`, () =>
      outcomes([LATER, partOf(first) + partOf(last) + END], 'whole'));
    test(`${name}: closing the connection late does not make the data early`, () =>
      outcomes([partOf(first) + partOf(last) + '\r\n---', LATER, '--\r\n'], 'whole'));
    test(`${name}: data that never comes is wrong data`, () =>
      outcomes([partOf(first), LATER, partOf({ hasNext: false }), END], 'wrong data'));
    test(`${name}: an unexpected error is not a success`, () => {
      const errors = [{ message: 'unexpected' }];
      const patch = { ...last.incremental[0], errors };
      return outcomes([partOf(first), LATER, partOf({ ...last, incremental: [patch] }), END], 'refused');
    });
    test(`${name}: a broken connection is reported`, () =>
      outcomes([partOf(first) + '\r\n---', LATER, 'destroy'], 'refused'));
  }

for (const { first, last } of [OLD, NEW])
  test(`relay: data in the first part is kept (${first === FIRST ? '2022' : 'v0.2'})`, async () => {
    assert.equal((await observe('relay', 'defer-object', [partOf({ ...first, ...last }), END])).outcome, 'whole');
  });

for (const [format, script] of [
  ['incrementalSpec=v0.2', NEW],
  ['deferSpec=20220824', OLD],
] as const)
  test(`relay: works with a server that refuses everything but ${format}`, async () => {
    const picky: Handler = (request, response, body) => {
      if (!namedIn(request.headers.accept).some((type) => type.endsWith(format)))
        return void response
          .writeHead(406, { 'content-type': 'application/json' })
          .end('{"errors":[{"message":"no"}]}');
      return void scripted([partOf(script.first) + '\r\n---', LATER, partOf(script.last).slice(5) + END])(
        request,
        response,
        body,
      );
    };
    const { outcome } = await withStub(picky, async (url) =>
      judge(await clients.relay.run(url, caseOf('defer-object').query), expectedOf('defer-object')),
    );
    assert.equal(outcome, 'works');
  });

test('relay: a fragment that comes in several patches deeper down is put together', async () => {
  const label = 'relayCasesDeferOverlapQuery$defer$relayCasesDeferOverlap_Late';
  const patch = (...path: string[]) => ({ label, path, data: { slow: 'late' } });
  const script: Script = [
    partOf({ data: { nested: { ok: 'fine', deep: { ok: 'fine' } } }, hasNext: true }) + '\r\n---',
    LATER,
    partOf({ incremental: [patch('nested', 'deep'), patch('nested')], hasNext: false }).slice(5),
    END,
  ];
  assert.equal((await observe('relay', 'defer-overlap', script)).outcome, 'works');
});
test('relay: a fragment is not shown before all of it has come', async () => {
  const label = 'relayCasesDeferOverlapQuery$defer$relayCasesDeferOverlap_Late';
  const early = { nested: { ok: 'fine', deep: { ok: 'fine' } } };
  const patch = (path: string[], hasNext: boolean) =>
    partOf({ incremental: [{ label, path, data: { slow: 'late' } }], hasNext });
  const script = [
    partOf({ data: early, hasNext: true }),
    patch(['nested', 'deep'], true),
    LATER,
    patch(['nested'], false),
    END,
  ];
  const { snapshots } = await withStub(scripted(script), (url) =>
    clients.relay.run(url, caseOf('defer-overlap').query),
  );
  const shown = snapshots.map(({ data }) => plain(data)).filter((data, i, all) => !same(data, all[i - 1]));
  assert.deepEqual(shown, [plain(early), plain(caseOf('defer-overlap').data)]);
});
test('relay: a fragment that failed as a whole is an error', async () => {
  const failed = { completed: [{ id: '0', errors: [{ message: 'gone', path: ['nested'] }] }], hasNext: false };
  const seen = await observe('relay', 'defer-object', [partOf(NEW.first), LATER, partOf(failed), END]);
  assert.match(seen.detail ?? '', /failed as a whole: gone/);
});
test('text that is cut in the middle of a character stays whole', async () => {
  const data = { hello: 'world', nested: { ok: 'fine', slow: 'поздно 🙂' } };
  const last = { incremental: [{ label: RELAY, path: ['nested'], data: { slow: data.nested.slow } }], hasNext: false };
  const bytes = [...Buffer.from(partOf(OLD.first) + partOf(last) + END)].map((byte) => Buffer.from([byte]));
  await withStub(scripted(bytes), async (url) => {
    const seen = await clients.relay.run(url, caseOf('defer-object').query);
    assert.deepEqual(plain(seen.snapshots.at(-1)?.data), plain(data));
    const answer = await send(url, { body: {} });
    assert.deepEqual(assemble(splitParts(answer.type, answer.text)), data);
  });
});
test('send: a broken connection is an error', async () => {
  await assert.rejects(withStub(scripted([partOf(OLD.first), LATER, 'destroy']), (url) => send(url, { body: {} })));
});
test('relay: streamed items keep their place in both formats', async () => {
  const label = 'relayCasesStreamListQuery$stream$items';
  const item = (id: string) => ({ id });
  const old: Script = [
    partOf({ data: { items: [item('1')] }, hasNext: true }) + '\r\n---',
    LATER,
    partOf({ incremental: [{ label, path: ['items', 1], items: [item('2')] }], hasNext: true }).slice(5),
    partOf({ incremental: [{ label, path: ['items', 2], items: [item('3')] }], hasNext: false }),
    END,
  ];
  const byId: Script = [
    partOf({ data: { items: [item('1')] }, pending: [{ id: '0', path: ['items'], label }], hasNext: true }) + '\r\n---',
    LATER,
    partOf({ incremental: [{ id: '0', items: [item('2')] }], hasNext: true }).slice(5),
    partOf({ incremental: [{ id: '0', items: [item('3')] }], completed: [{ id: '0' }], hasNext: false }),
    END,
  ];
  for (const script of [old, byId]) assert.equal((await observe('relay', 'stream-list', script)).outcome, 'works');
});
test('relay: a response that stops early is an error, not a result', async () => {
  assert.equal((await observe('relay', 'defer-object', [partOf(OLD.first), LATER, END])).outcome, 'refused');
});
test('relay: a patch it cannot place is an error', async () => {
  const lost = { incremental: [{ label: 'nobody', path: ['nested'], data: { slow: 'late' } }], hasNext: false };
  assert.equal(
    (await observe('relay', 'defer-object', [partOf(OLD.first), LATER, partOf(lost), END])).outcome,
    'refused',
  );
});

test('collect: a client that does not finish is unfinished and gets cancelled', async () => {
  let cancelled = false;
  const seen = await collect((sink) => {
    sink.next({ data: { hello: 'world' } });
    return () => (cancelled = true);
  }, 20);
  assert.deepEqual([seen.finished, seen.snapshots.length, cancelled], [false, 1, true]);
});
test('collect: later events change nothing', async () => {
  let late: (() => void) | undefined;
  const data = { hello: 'world' };
  const seen = await collect((sink) => {
    sink.next({ data });
    sink.done();
    late = () => (sink.next({ data: null }), sink.done());
    return () => {};
  });
  data.hello = 'changed';
  late?.();
  assert.deepEqual([seen.finished, seen.snapshots.map((one) => one.data)], [true, [{ hello: 'world' }]]);
});
describe('giving up', { concurrency: true }, () => {
  for (const client of clientIds)
    test(`${client}: giving up closes the connection`, async () => {
      let closed = false;
      const finished = await withStub(
        (_, response) => {
          response.writeHead(200, { 'content-type': 'multipart/mixed; boundary="-"' });
          response.write(partOf(KNOWS[client][0]?.first ?? {}) + '\r\n---');
          response.on('close', () => (closed = true));
        },
        async (url) => {
          const seen = await clients[client].run(url, caseOf('defer-object').query);
          await new Promise((resolve) => setTimeout(resolve, 200));
          return seen.finished;
        },
      );
      assert.deepEqual([finished, closed], [false, true]);
    });
});

test('measurePair runs ten times and one bad run decides', async () => {
  let runs = 0;
  const good = { snapshots: [{ at: 0, data: caseOf('defer-root').data, errors: [] }], finished: true };
  const measured = await measurePair(
    async () => (++runs === 7 ? { snapshots: [], finished: true } : good),
    'unused',
    caseOf('defer-root'),
    expectedOf('defer-root'),
  );
  assert.deepEqual([measured.outcome, measured.counts], ['wrong data', { whole: 9, 'wrong data': 1 }]);
});
test('the first part of every right answer is part of it, and all of it without a directive that is on', () => {
  for (const { id, data, first } of cases) {
    assert.ok(contains(data, first), id);
    assert.equal(same(data, first), id === 'defer-off', id);
  }
});
test('a server that gives a wrong plain answer is not measured', async () => {
  const errors = [{ message: 'x', path: ['nested', 'boom'] }];
  const ask = (id: string, answer: object) =>
    withStub(
      (_, response, body) => {
        assert.doesNotMatch(body, /@defer/);
        json(response, answer);
      },
      (url) => expectedFrom(url, caseOf(id)),
    );
  await assert.rejects(ask('defer-root', { data: { hello: 'world', slow: 'other' } }), /wrong answer/);
  await assert.rejects(ask('defer-root', { data: caseOf('defer-root').data, errors }), /wrong answer/);
  await assert.rejects(ask('defer-error', { data: caseOf('defer-error').data }), /wrong answer/);
  assert.deepEqual(await ask('defer-error', { data: caseOf('defer-error').data, errors }), expectedOf('defer-error'));
});

test('the reference client needs real time between the parts', async () => {
  const read = (script: Script) =>
    withStub(scripted(script), (url) =>
      readWire(url, caseOf('defer-object').query, 'v0.2', expectedOf('defer-object')),
    );
  assert.equal((await read([partOf(NEW.first) + '\r\n---', LATER, partOf(NEW.last).slice(5) + END])).outcome, 'works');
  assert.equal((await read([partOf(NEW.first) + partOf(NEW.last) + END])).outcome, 'whole');
  assert.equal((await read([partOf(NEW.first) + END])).outcome, 'refused');
  assert.equal((await read(['\r\n---\r\n\r\n{"data":', END])).outcome, 'refused');
});
test('no suggested Accept header makes a browser ask for permission first', () => {
  for (const { remedy } of Object.values(clients)) assert.ok(remedy.accept.length <= 128, remedy.accept);
});
