import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FIRST } from './page/address.ts';
import { renderAnswers } from './page/answers.ts';
import { pageData } from './page/data.ts';
import { PREVIEW, renderPage } from './page/html.ts';
import { ANSWERS } from './page/links.ts';
import { answer, results } from './page/results.ts';

const FOLDER = join(import.meta.dirname, '../page');
const data = pageData();
writeFileSync(join(FOLDER, 'index.html'), await renderPage(data));
writeFileSync(join(FOLDER, ANSWERS), renderAnswers(data));
console.log(`page/index.html, page/${ANSWERS}`);
const { verdict, why } = answer(results(data).summary(FIRST, FIRST.directive));
if (!PREVIEW.endsWith(`${verdict} ${why}`))
  console.log(`page/preview.png is out of date, it should say: ${verdict} ${why}`);
