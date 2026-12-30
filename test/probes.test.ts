// A probe that says "yes" to a server that merely ignored the request is worse than no probe.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare } from '../src/probe.ts';
import { probes } from '../src/probes.ts';
import type { Handler } from './stubs.ts';
import { json, multipart, withStub } from './stubs.ts';

const probe = (name: string, handler: Handler) =>
  withStub(handler, (url) => (probes[name] as (typeof probes)[string])(url));

const ignoresNewFeatures: Handler = (_, response) =>
  json(response, {
    data: {
      hello: 'world',
      slow: 'late',
      items: [{ id: '1' }, { id: '2' }, { id: '3' }],
      find: '1',
      echo: null,
      nested: null,
    },
  });
// These two ask only that the request is not refused, so a server that answers everything does pass them.
const NOT_REFUSED = ['http-query', 'executable-documents-descriptions'];

for (const name of Object.keys(probes).filter((one) => !NOT_REFUSED.includes(one)))
  test(`${name}: ignoring the feature is not support`, async () => {
    assert.equal((await probe(name, ignoresNewFeatures)).verdict, 'no');
  });

test('on-error: ordinary null propagation is neither HALT nor NULL', async () => {
  const result = await probe('on-error', (_, response) =>
    json(response, { data: { hello: 'world', nested: null }, errors: [{ message: 'boom' }] }),
  );
  assert.equal(result.verdict, 'no');
});

test('on-error: both modes make a "yes", one of them is partial', async () => {
  const server =
    (knowsHalt: boolean): Handler =>
    (_, response, body) => {
      const isNull = (JSON.parse(body) as { onError: string }).onError === 'NULL';
      if (!isNull && !knowsHalt) return json(response, { errors: [{ message: 'unknown mode' }] }, 400);
      return json(response, {
        data: isNull ? { hello: 'world', nested: { ok: 'fine', boom: null } } : null,
        errors: [{ message: 'boom' }],
      });
    };
  assert.equal((await probe('on-error', server(true))).verdict, 'yes');
  assert.equal((await probe('on-error', server(false))).verdict, 'partial');
});

test('on-error: refusing HALT, or an error without the null, is not support', async () => {
  const result = await probe('on-error', (_, response, body) =>
    (JSON.parse(body) as { onError: string }).onError === 'NULL'
      ? json(response, { data: { hello: 'world', nested: { ok: 'fine' } }, errors: [{ message: 'boom' }] })
      : json(response, { data: null, errors: [{ message: 'unknown mode' }] }, 400),
  );
  assert.equal(result.verdict, 'no');
});

test('http-query: a server that also runs mutations is flagged', async () => {
  const result = await probe('http-query', (_, response, body) =>
    json(response, { data: body.includes('mutation') ? { bump: 1 } : { hello: 'world' } }),
  );
  assert.equal(result.detail, 'also runs mutations');
});

test('stream: a multipart response with the whole list in one part is not support', async () => {
  const result = await probe('stream',
    multipart([{ data: { items: [{ id: '1' }, { id: '2' }, { id: '3' }] } }]),
  );
  assert.equal(result.verdict, 'no');
});

test('defer: answering in another format than asked is written down', async () => {
  const result = await probe('defer',
    multipart([
      { data: { hello: 'world' }, pending: [{ id: '0', path: [] }], hasNext: true },
      { incremental: [{ id: '0', data: { slow: 'late' } }], completed: [{ id: '0' }], hasNext: false },
    ]),
  );
  assert.equal(result.verdict, 'yes');
  assert.match(result.detail ?? '', /v0\.1: answers in v0\.2/);
});

test('defer: deferred data that never comes is not support', async () => {
  const result = await probe('defer', (_, response) => json(response, { data: { hello: 'world' }, hasNext: true }));
  assert.equal(result.verdict, 'no');
});

test('defer and stream: exactly the right data, whole and without errors', async () => {
  const first = { data: { items: [{ id: '1' }] }, hasNext: true };
  const rest = (...ids: string[]) => ({ path: ['items', 1], items: ids.map((id) => ({ id })) });
  const verdictOf = async (last: object) => (await probe('stream', multipart([first, last]))).verdict;
  assert.equal(await verdictOf({ incremental: [rest('2', '3')], hasNext: false }), 'yes');
  assert.equal(await verdictOf({ incremental: [rest('1', '1')], hasNext: false }), 'no');
  assert.equal(await verdictOf({ incremental: [rest('3', '2')], hasNext: false }), 'no');
  assert.equal(await verdictOf({ incremental: [rest('2', '3')], hasNext: true }), 'no');
  assert.equal(await verdictOf({ incremental: [{ ...rest('2', '3'), errors: [{ message: 'x' }] }], hasNext: false }), 'no');
  const wrongName = [{ data: { hello: 'world' }, hasNext: true }, { incremental: [{ path: [], data: { slow: 'early' } }], hasNext: false }];
  assert.equal((await probe('defer', multipart(wrongName))).verdict, 'no');
});

test('the evidence shows the response that made the "yes"', async () => {
  const answer = multipart([
    { data: { hello: 'world' }, hasNext: true },
    { incremental: [{ path: [], data: { slow: 'late' } }], hasNext: false },
  ]);
  const result = await probe('defer', (request, response, body) =>
    request.headers.accept?.includes('deferSpec') ? answer(request, response, body) : json(response, { errors: [] }, 406),
  );
  assert.equal(result.verdict, 'yes');
  assert.match(result.evidence, /^200 multipart/);
});

test('a comparison needs a measurement', () => {
  assert.equal(compare('unknown', 'error'), 'not comparable');
  assert.equal(compare('yes', 'error'), 'not comparable');
  assert.equal(compare('not applicable', 'yes'), 'not comparable');
  assert.equal(compare('unknown', 'no'), 'fills a gap');
  assert.equal(compare('partial', 'partial'), 'agrees');
  assert.equal(compare('partial', 'yes'), 'differs');
});
