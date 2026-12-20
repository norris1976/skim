import { hashString, mulberry32 } from './rng';
import type { Conditions, Target, TargetKind } from './types';

/** Day #1 is 2026-12-20 UTC. */
const EPOCH = Date.UTC(2026, 11, 20);
const DAY_MS = 86_400_000;

export function dayNumberFromDate(date: Date): number {
  const utc = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.floor((utc - EPOCH) / DAY_MS) + 1;
}

export function dateKeyFromDay(day: number): string {
  const date = new Date(EPOCH + (day - 1) * DAY_MS);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function previousDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1) - DAY_MS);
  const yy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function challengeFromSearch(search: string, now = new Date()): {
  dayNumber: number;
  dateKey: string;
  isToday: boolean;
} {
  const today = Math.max(1, dayNumberFromDate(now));
  const params = new URLSearchParams(search);
  const raw = params.get('d');
  let day = today;
  if (raw && /^[0-9]+$/.test(raw)) {
    const n = Number(raw);
    if (n >= 1 && n <= 100_000) day = n;
  }
  return {
    dayNumber: day,
    dateKey: dateKeyFromDay(day),
    isToday: day === today,
  };
}

const KINDS: TargetKind[] = ['duck', 'buoy', 'lily', 'duck', 'lily', 'buoy'];

function makeTargets(rand: () => number): Target[] {
  const targets: Target[] = [];
  let x = 6.5 + rand() * 2.2;
  const count = 5;
  for (let i = 0; i < count; i++) {
    const kind = KINDS[Math.floor(rand() * KINDS.length)] ?? 'buoy';
    targets.push({
      id: i,
      kind,
      x,
      radius: kind === 'lily' ? 0.82 : kind === 'duck' ? 0.6 : 0.68,
      bob: rand() * Math.PI * 2,
      hit: false,
    });
    x += 4.4 + rand() * 4.6;
  }
  return targets;
}

export function conditionsFromSeed(seed: number, stoneIndex: number): Conditions {
  const rand = mulberry32(seed);
  const amp = 0.028 + rand() * 0.05;
  const k = 0.46 + rand() * 0.5;
  const waveSpeed = 0.8 + rand() * 1.1;
  const phase = rand() * Math.PI * 2;
  const phase2 = rand() * Math.PI * 2;
  const tailwind = rand() < 0.58;
  const mag = 0.25 + rand() * 1.25;
  const windAccel = (tailwind ? 1 : -1) * mag;
  const targets = makeTargets(rand);
  const gustPhase = rand() * Math.PI * 2;
  const gustFreq = 1.25 + rand() * 1.45;
  const baseGust = 0.04 + rand() * 0.05;
  const index = Math.max(0, stoneIndex);
  const boost = index === 0 ? 1 : index === 1 ? 1.22 : 1.48;
  const gustAdd = index === 0 ? 0 : index === 1 ? 0.13 : 0.28;
  return {
    seed,
    amp: amp * (1 + index * 0.08),
    k,
    waveSpeed,
    phase,
    phase2,
    windAccel: windAccel * boost,
    windKmh: windAccel * boost * 8.6,
    gust: baseGust + gustAdd,
    gustFreq,
    gustPhase,
    targets: targets.map((target) => ({ ...target })),
  };
}

export function dailyConditions(dateKey: string, stoneIndex: number): Conditions {
  return conditionsFromSeed(hashString(`skim-v1-${dateKey}`), stoneIndex);
}

export function randomConditions(): Conditions {
  const seed = (Math.floor(Math.random() * 0x7fffffff) ^ (Date.now() >>> 0)) >>> 0;
  return conditionsFromSeed(seed || 1, 0);
}
