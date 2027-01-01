import { useEffect, useId, useState } from 'preact/hooks';
import type { Outcome } from '../../outcome.ts';
import { WORDS } from '../../outcome.ts';
import type { AgentTask } from '../tasks.ts';

export const classOf = (outcome: Outcome): string => outcome.replace(' ', '-');

const SIGNS: Record<Outcome, string> = {
  works: 'M3 8.6 6.5 12 13 4.6',
  whole: 'M3 8h10',
  refused: 'm4 4 8 8M12 4l-8 8',
  unfinished: 'M8 3v5l3.5 2',
  'wrong data': 'M8 2.6v6.6M8 13v.2',
};

const COUNTED: Record<Outcome, [string, string]> = {
  works: ['works', 'work'],
  whole: [WORDS.whole, WORDS.whole],
  refused: ['error', 'errors'],
  unfinished: [WORDS.unfinished, WORDS.unfinished],
  'wrong data': ['loses data', 'lose data'],
};

export function Sign({ outcome }: { outcome: Outcome }) {
  return (
    <svg class={`sign ${classOf(outcome)}`} viewBox="0 0 16 16" aria-hidden="true">
      <path d={SIGNS[outcome]} />
    </svg>
  );
}

/** "9 work", "1 loses data": a number of queries as the start of a sentence. */
function counted(outcome: Outcome, count: number): string {
  const [one, many] = COUNTED[outcome];
  return `${count} ${count === 1 ? one : many}`;
}

export function Status({ outcome, count }: { outcome: Outcome; count?: number }) {
  return (
    <span class={`status ${classOf(outcome)}`}>
      <Sign outcome={outcome} />
      {count === undefined ? WORDS[outcome] : counted(outcome, count)}
    </span>
  );
}

/** Text with code in backticks. */
export function Prose({ text }: { text: string }) {
  return text.split('`').map((piece, i) => (i % 2 ? <code key={i}>{piece}</code> : piece));
}

const FEEDBACK_MS = 1600;
const COPY_ICONS = {
  ready:
    'M10.5 5.5V3.8c0-.7-.6-1.3-1.3-1.3H3.8c-.7 0-1.3.6-1.3 1.3v5.4c0 .7.6 1.3 1.3 1.3h1.7M6.8 5.5h5.4c.7 0 1.3.6 1.3 1.3v5.4c0 .7-.6 1.3-1.3 1.3H6.8c-.7 0-1.3-.6-1.3-1.3V6.8c0-.7.6-1.3 1.3-1.3Z',
  Copied: SIGNS.works,
  'Not allowed': SIGNS.refused,
};

function useCopy(text: string, onFailure?: () => void): [keyof typeof COPY_ICONS, () => Promise<void>] {
  const [state, setState] = useState<keyof typeof COPY_ICONS>('ready');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState('Copied');
    } catch {
      setState('Not allowed');
      onFailure?.();
    }
    setTimeout(() => setState('ready'), FEEDBACK_MS);
  };
  return [state, copy];
}

export function Copy({ label, text }: { label: string; text: string }) {
  const [state, copy] = useCopy(text);
  return (
    <>
      <button type="button" class="copy" aria-label={label} title={label} onClick={copy}>
        <svg class="sign" viewBox="0 0 16 16" aria-hidden="true">
          <path d={COPY_ICONS[state]} />
        </svg>
      </button>
      <span class="spoken" role="status">
        {state !== 'ready' && state}
      </span>
    </>
  );
}

const NOTES = { Copied: 'Copied. Paste it into your agent.', 'Not allowed': 'Could not copy. Select the text below.' };

/** The button says what it copies, because the task itself is out of sight. */
export function Task({
  title,
  does,
  limits,
  text,
  level = 3,
  isOpen = false,
}: AgentTask & { level?: 3 | 4; isOpen?: boolean }) {
  const id = useId();
  const [open, setOpen] = useState(isOpen);
  const [state, copy] = useCopy(text, () => setOpen(true));
  const [note, setNote] = useState('');
  useEffect(() => {
    if (state !== 'ready') setNote(NOTES[state]);
  }, [state]);
  const Title = `h${level}` as 'h3';
  return (
    <div class="task">
      <Title>{title}</Title>
      <p>{does}</p>
      <p class="soft">{limits}</p>
      <div class="actions">
        <button type="button" class="give" aria-label={`Copy the task: ${title}`} onClick={copy}>
          <svg class="sign" viewBox="0 0 16 16" aria-hidden="true">
            <path d={COPY_ICONS[state]} />
          </svg>
          Copy the task
        </button>
        <button type="button" class="read" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {open ? 'Hide it' : 'Read it first'}
          <svg class="sign" viewBox="0 0 16 16" aria-hidden="true">
            <path d="m4 6 4 4 4-4" />
          </svg>
        </button>
        <span class="soft" role="status">
          {note}
        </span>
      </div>
      <div class="code is-text" id={id} hidden={!open}>
        <pre tabIndex={0} role="region" aria-label={`The task: ${title}`}>
          {text}
        </pre>
      </div>
    </div>
  );
}
