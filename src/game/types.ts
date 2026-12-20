export type Mode = 'daily' | 'practice';

export type Phase = 'aim' | 'fly' | 'sink' | 'reveal' | 'overview';

export type TargetKind = 'buoy' | 'duck' | 'lily';

export type ShareMark = 'skip' | 'clean' | 'target' | 'sink';

export interface Target {
  id: number;
  kind: TargetKind;
  x: number;
  radius: number;
  bob: number;
  hit: boolean;
}

export interface Conditions {
  seed: number;
  amp: number;
  k: number;
  waveSpeed: number;
  phase: number;
  phase2: number;
  windAccel: number;
  windKmh: number;
  gust: number;
  gustFreq: number;
  gustPhase: number;
  targets: Target[];
}

export interface Stone {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  phase: number;
  sinking: boolean;
  sinkTime: number;
  skipLock: number;
}

export interface Impact {
  kind: 'skip' | 'sink';
  clean: boolean;
  x: number;
  y: number;
  speed: number;
  incidence: number;
}

export interface TrailPoint {
  x: number;
  y: number;
}

export interface RippleMark {
  x: number;
  y: number;
  clean: boolean;
}

export interface TargetHit {
  x: number;
  kind: TargetKind;
}

export interface StoneRun {
  trail: TrailPoint[];
  ripples: RippleMark[];
  targetHits: TargetHit[];
  events: ShareMark[];
  skips: number;
  metres: number;
  points: number;
  sinkX: number;
}

export interface AimGuide {
  active: boolean;
  angle: number;
  power: number;
  spin: number;
  outcome: 'none' | 'fly' | 'skip' | 'sink';
  predicted: TrailPoint[];
  pullX: number;
  pullY: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  r: number;
  kind: 'drop' | 'spray' | 'bubble';
  clean: boolean;
}

export interface LiveRipple {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  maxR: number;
  clean: boolean;
}

export interface ScorePop {
  x: number;
  y: number;
  text: string;
  life: number;
  max: number;
}

export interface Camera {
  x: number;
  y: number;
  zoom: number;
  focus: number;
  shakeX: number;
  shakeY: number;
  nudge: number;
}

export interface StoneStat {
  skips: number;
  metres: number;
  points: number;
}

export interface ResultView {
  dayNumber: number;
  dateKey: string;
  replay: boolean;
  skips: number;
  metres: number;
  furthest: number;
  points: number;
  rank: string;
  nextRank: string | null;
  skipsToNext: number | null;
  streak: number;
  bestScore: number;
  isNewBest: boolean;
  shareText: string;
  lines: string[];
  perStone: StoneStat[];
}

export interface HudState {
  mode: Mode;
  phase: Phase;
  dayNumber: number;
  dateKey: string;
  replay: boolean;
  windKmh: number;
  gusting: boolean;
  stoneIndex: number;
  stonesDone: number;
  score: number;
  skips: number;
  metres: number;
  multiplier: number;
  muted: boolean;
  hint: string;
  showHint: boolean;
  banner: string | null;
  showResults: boolean;
  dailyComplete: boolean;
  canToggleMode: boolean;
  streak: number;
  bestScore: number;
  rank: string;
  keyboardHint: boolean;
  result: ResultView | null;
}
