import { Fragment } from 'preact';
import type { Mark, Tree } from '../evidence.ts';
import type { Box, Json } from '../json.ts';
import { isBox, pathTo } from '../json.ts';

const brackets = (value: Box) => (Array.isArray(value) ? (['[', ']'] as const) : (['{', '}'] as const));
const keyOf = (value: Box, key: string) => (Array.isArray(value) ? '' : `${key}: `);
/** An object that fits on a line when it is an item of a list. */
const isFlat = (value: Json): boolean => isBox(value) && !Array.isArray(value) && !Object.values(value).some(isBox);

const SPOKEN: Partial<Record<Mark, string>> = {
  missing: ' (missing)',
  stray: ' (wrong place)',
  wrong: ' (wrong value)',
};

interface NodeProps {
  value: Json;
  marks: Tree['marks'];
  path?: string;
  depth?: number;
  isInline?: boolean;
}

function Node({ value, marks, path = '', depth = 0, isInline = false }: NodeProps) {
  if (!isBox(value)) return <span class="value">{JSON.stringify(value)}</span>;
  const [open, close] = brackets(value);
  const lineAt = (level: number) => (isInline ? ' ' : `\n${'  '.repeat(level)}`);
  return (
    <>
      {open}
      {Object.entries(value).map(([key, child], i) => {
        const here = pathTo(path, key, Array.isArray(value));
        const mark = marks[here];
        return (
          <Fragment key={key}>
            {i > 0 && ','}
            {lineAt(depth + 1)}
            <span class={mark && `mark ${mark}`}>
              {keyOf(value, key)}
              <Node
                value={child}
                marks={marks}
                path={here}
                depth={depth + 1}
                isInline={Array.isArray(value) && isFlat(child)}
              />
              {mark && SPOKEN[mark] && <span class="spoken">{SPOKEN[mark]}</span>}
            </span>
          </Fragment>
        );
      })}
      {lineAt(depth)}
      {close}
    </>
  );
}

/** Data with its late, missing and misplaced fields marked. */
export function Drawing({ value, marks }: Tree) {
  return (
    <pre>
      <Node value={value} marks={marks} />
    </pre>
  );
}

const ADDRESS_KEYS = ['id', 'path'];

/** A part of a response on one line. What says where a late field belongs stands out. */
export function Part({ value }: { value: Json }) {
  if (!isBox(value)) return <>{JSON.stringify(value)}</>;
  const [open, close] = brackets(value);
  return (
    <>
      {open}
      {Object.entries(value).map(([key, child], i) => (
        <Fragment key={key}>
          {i > 0 && ', '}
          <span class={ADDRESS_KEYS.includes(key) ? 'address' : undefined}>
            {keyOf(value, key)}
            <Part value={child} />
          </span>
        </Fragment>
      ))}
      {close}
    </>
  );
}
