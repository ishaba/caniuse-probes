// Usage: npm run test:page. Needs Google Chrome; add the browsers of Playwright to run them too.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import type { Browser, BrowserContextOptions, Page } from 'playwright-core';
import { chromium, firefox, webkit } from 'playwright-core';
import { pageData } from '../src/page/data.ts';
import { FIRST } from '../src/page/address.ts';
import { answer, results } from '../src/page/results.ts';

const PAGE = pathToFileURL(join(import.meta.dirname, '../page/index.html')).href;
const data = pageData();
const { clients, servers } = data;
/** What the page has to say, taken from the results and not written down here. */
const wanted = (pair: Parameters<ReturnType<typeof results>['summary']>[0]): string => {
  const { verdict, why } = answer(results(data).summary(pair, 'defer'));
  return `${verdict} ${why}`;
};
const RELAY_YOGA = wanted({ client: 'relay', server: 'graphql-yoga' });
const PHONE = { width: 375, height: 812 };
const DESKTOP = { width: 1440, height: 900 };

const engines = {
  chrome: () => chromium.launch({ channel: 'chrome' }),
  ...(existsSync(firefox.executablePath()) && { firefox: () => firefox.launch() }),
  ...(existsSync(webkit.executablePath()) && { webkit: () => webkit.launch() }),
};

for (const [name, launch] of Object.entries(engines))
  describe(name, () => {
    let browser: Browser;
    before(async () => void (browser = await launch()));
    after(() => browser.close());

    /** Opens the page, and fails if anything was reported while it was in use. */
    async function visit(hash: string, use: (page: Page) => Promise<void>, options: BrowserContextOptions = {}) {
      const context = await browser.newContext({ viewport: DESKTOP, reducedMotion: 'reduce', ...options });
      const page = await context.newPage();
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
      await page.goto(PAGE + hash);
      await use(page);
      await context.close();
      assert.deepEqual(problems, []);
    }
    const verdict = (page: Page) =>
      page
        .locator('.verdict')
        .innerText()
        .then((text) => text.replaceAll('\u00a0', ' '));
    const hash = (page: Page) => new URL(page.url()).hash;

    test('answers before its script runs', () =>
      visit('', async (page) => assert.equal(await verdict(page), wanted(FIRST)), {
        javaScriptEnabled: false,
      }));

    test('answers another question, and the address follows', () =>
      visit('', async (page) => {
        await page.getByLabel('Client', { exact: true }).selectOption('relay');
        assert.equal(await verdict(page), wanted({ client: 'relay', server: 'hot-chocolate' }));
        assert.equal(hash(page), '#relay+hot-chocolate');
        await page.getByLabel('Feature', { exact: true }).selectOption('stream');
        assert.equal(hash(page), '#relay+hot-chocolate+stream-list');
      }));

    test('the table and the list of queries work from the keyboard', () =>
      visit('', async (page) => {
        await page.getByRole('button', { name: 'urql with Mercurius' }).press('Enter');
        assert.equal(await verdict(page), wanted({ client: 'urql', server: 'mercurius' }));
        await page.getByRole('button', { name: 'two labelled fragments' }).press('Space');
        assert.equal(hash(page), '#urql+mercurius+defer-two');
      }));

    test('the focus stays on the page when the chosen button disappears', () =>
      visit('#apollo-2022+apollo-server', async (page) => {
        await page.locator('.others button').first().press('Enter');
        assert.match(await verdict(page), /^Yes\./);
        assert.equal(await page.evaluate(() => document.activeElement?.id), 'details');
      }));

    test('a link opens what it was copied from, and a broken one the first pair', async () => {
      await visit('#relay+graphql-yoga+defer-list', async (page) => {
        assert.equal(await verdict(page), RELAY_YOGA);
        assert.match(await page.locator('.queries [aria-pressed=true]').innerText(), /every item of a list/);
      });
      await visit('#%', async (page) => assert.equal(await verdict(page), wanted(FIRST)));
    });

    test('a jump to another part of the page keeps the chosen pair', () =>
      visit('#relay+graphql-yoga', async (page) => {
        await page.getByRole('link', { name: 'How it’s measured' }).press('Enter');
        assert.equal(await verdict(page), RELAY_YOGA);
      }));

    for (const viewport of [DESKTOP, PHONE, { width: 320, height: 640 }])
      test(`the table stays where it is, and nothing is cut off, at ${viewport.width}px`, () =>
        visit(
          '',
          async (page) => {
            const tops = new Set<number>();
            for (const client of clients)
              for (const server of servers) {
                await page.getByLabel('Client', { exact: true }).selectOption(client.id);
                await page.getByLabel('Server', { exact: true }).selectOption(server.id);
                tops.add(
                  await page.evaluate(() =>
                    Math.round(document.querySelector('.body')!.getBoundingClientRect().top + scrollY),
                  ),
                );
                assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width);
              }
            assert.equal(tops.size, 1, `the table starts at ${[...tops].join(', ')}`);
          },
          { viewport },
        ));
  });
