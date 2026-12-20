import type { StoneRun } from './types';

const KEY = 'skim-save-v1';

export interface DaySave {
  dateKey: string;
  dayNumber: number;
  completed: boolean;
  pending: boolean;
  runs: StoneRun[];
  score: number;
  skips: number;
  metres: number;
  furthest: number;
}

export interface SaveData {
  v: 1;
  muted: boolean;
  streak: number;
  lastOfficialDate: string | null;
  bestScore: number;
  bestSkips: number;
  bestMetres: number;
  days: Record<string, DaySave>;
}

export function emptySave(): SaveData {
  return {
    v: 1,
    muted: false,
    streak: 0,
    lastOfficialDate: null,
    bestScore: 0,
    bestSkips: 0,
    bestMetres: 0,
    days: {},
  };
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptySave();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    if (parsed.v !== 1 || !parsed.days) return emptySave();
    return {
      ...emptySave(),
      ...parsed,
      days: parsed.days,
      v: 1,
    };
  } catch {
    return emptySave();
  }
}

export function writeSave(save: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // Private mode and full disks should not stop the throw.
  }
}
