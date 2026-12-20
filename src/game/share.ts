import type { ShareMark, StoneRun } from './types';

const LADDER = [
  { min: 0, title: 'Pebble' },
  { min: 5, title: 'Skipper' },
  { min: 10, title: 'Skimmer' },
  { min: 20, title: 'Stone Whisperer' },
  { min: 35, title: 'Lake Legend' },
] as const;

export function rankInfo(skips: number): {
  title: string;
  next: string | null;
  at: number | null;
} {
  let index = 0;
  for (let i = 0; i < LADDER.length; i++) {
    if (skips >= LADDER[i].min) index = i;
  }
  const current = LADDER[index] ?? LADDER[0];
  const next = LADDER[index + 1];
  return {
    title: current.title,
    next: next?.title ?? null,
    at: next?.min ?? null,
  };
}

const MARK: Record<ShareMark, string> = {
  skip: '〰',
  clean: '💫',
  target: '🦆',
  sink: '🫧',
};

export function emojiLine(events: readonly ShareMark[]): string {
  const marks = events.length > 0 ? events : (['sink'] as const);
  return `🪨${marks.map((mark) => MARK[mark]).join('')}`;
}

export function linesForRuns(runs: readonly StoneRun[]): string[] {
  return runs.map((run) => emojiLine(run.events));
}

export function formatShare(
  day: number,
  skips: number,
  metres: number,
  lines: readonly string[],
  link?: string,
): string {
  const text = [`SKIM #${day} · ${skips} skips · ${metres} m`, ...lines];
  if (link) text.push('', link);
  return text.join('\n');
}
