import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { BuildOptions } from 'esbuild';
import { build } from 'esbuild';
import type { PageData } from './data.ts';
import { ANSWERS, PAGE } from './links.ts';

const TITLE = 'Does @defer work with your GraphQL client and server?';
const ABOUT =
  'Real GraphQL clients run against real servers with @defer and @stream. See which pairs work, which fail and which lose data.';
/** What `page/preview.png` says. It is drawn by hand, so a test compares it with the first answer. */
export const PREVIEW =
  'Does @defer work with Apollo Client and Hot Chocolate? No. Fields go missing in 6 of 9 queries, without an error.';
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
<rect width="32" height="32" rx="7"/>
<path d="M8 8v16M14 8v16M26 8v16" stroke="#fff" stroke-width="3.5"/>
<path d="M20 8v16" stroke="#ff7a6d" stroke-width="3.5"/>
</svg>`;

async function bundle(file: string, options: BuildOptions = {}): Promise<string> {
  const { outputFiles } = await build({
    entryPoints: [join(import.meta.dirname, file)],
    jsx: 'automatic',
    jsxImportSource: 'preact',
    bundle: true,
    minify: true,
    ...options,
    write: false,
  });
  return outputFiles[0]!.text.trim();
}

/** Node.js does not run JSX, so the view is bundled before it is called. */
async function firstView(data: PageData): Promise<string> {
  const code = await bundle('server.tsx', { format: 'esm' });
  const { render } = (await import(
    `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`
  )) as typeof import('./server.tsx');
  return render(data);
}

function fontFace(name: string, weights: string): string {
  const id = name.toLowerCase().replaceAll(' ', '-');
  const file = createRequire(import.meta.url).resolve(`@fontsource-variable/${id}/files/${id}-latin-wght-normal.woff2`);
  const source = `url(data:font/woff2;base64,${readFileSync(file, 'base64')}) format("woff2")`;
  // `block`, because the font is in the file and there is nothing to wait for.
  return `@font-face{font-family:"${name}";font-weight:${weights};font-display:block;src:${source}}`;
}

const hashOf = (text: string): string => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

/** One file that needs nothing else: the first view is already in the HTML, the script makes it answer. */
export async function renderPage(data: PageData): Promise<string> {
  const [view, css, script] = await Promise.all([
    firstView(data),
    bundle('page.css'),
    bundle('browser.tsx', { format: 'iife', target: 'es2022' }),
  ]);
  if (/<\/script/i.test(script)) throw new Error('the script would close its own element');
  const styles = [fontFace('Schibsted Grotesk', '400 900'), fontFace('JetBrains Mono', '100 800'), css].join('\n');
  // Escaped, so that a server's answer cannot close the element either.
  const json = JSON.stringify(data).replaceAll('<', '\\u003c');
  const policy = [
    "default-src 'none'",
    `script-src ${hashOf(script)}`,
    `style-src ${hashOf(styles)}`,
    'font-src data:',
    'img-src data:',
    // Lighthouse asks for robots.txt from the page itself.
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');

  return `<!doctype html>
<!-- Without JavaScript this page shows one pair. All pairs, with versions, causes and fixes, are in ${ANSWERS}: ${PAGE}${ANSWERS} -->
<!-- Built by \`npm run page\`. Contains Preact (MIT, preactjs.com) and the fonts Schibsted Grotesk and JetBrains Mono (SIL Open Font License 1.1, openfontlicense.org). -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${TITLE}</title>
<meta name="description" content="${ABOUT}">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0c0c0d" media="(prefers-color-scheme: dark)">
<link rel="canonical" href="${PAGE}">
<link rel="alternate" type="text/markdown" href="${ANSWERS}" title="All answers as text">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(ICON)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${PAGE}">
<meta property="og:title" content="${TITLE}">
<meta property="og:description" content="${ABOUT}">
<meta property="og:image" content="${PAGE}preview.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${PREVIEW}">
<meta name="twitter:card" content="summary_large_image">
<style>${styles}</style>
</head>
<body>
<noscript><p>Without JavaScript this page shows one pair. <a href="${ANSWERS}">Read all pairs as text</a>.</p></noscript>
<div id="root">${view}</div>
<script type="application/json" id="data">${json}</script>
<script>${script}</script>
</body>
</html>
`;
}
