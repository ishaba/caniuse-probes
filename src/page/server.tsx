import { render as toHtml } from 'preact-render-to-string';
import type { PageData } from './data.ts';
import { App } from './view/app.tsx';

export const render = (data: PageData): string => toHtml(<App data={data} />);
