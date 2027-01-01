import { hydrate } from 'preact';
import type { PageData } from './data.ts';
import { App } from './view/app.tsx';

const data = JSON.parse(document.getElementById('data')!.textContent!) as PageData;
hydrate(<App data={data} />, document.getElementById('root')!);
