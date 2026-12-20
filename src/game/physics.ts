import type { Conditions, Impact, Stone, Target, TrailPoint } from './types';
import { clamp } from './util';

/** Metres, seconds, radians. Tuned so a flat fast stone can clear 20 skips and a steep one plunks. */
export const TUNING = {
  gravity: 11.4,
  restX: 0.42,
  restY: 0.46,
  minAngle: 0.09,
  maxAngle: 0.74,
  minLaunch: 6.6,
  maxLaunch: 17.6,
  maxSkipIncidence: (23 * Math.PI) / 180,
  cleanIncidence: (12 * Math.PI) / 180,
  crestIncidence: (18 * Math.PI) / 180,
  minSkipVx: 2.2,
  minSpin: 4.2,
  bounce: 0.57,
  cleanBounce: 0.68,
  minBounceVy: 1.02,
  maxBounceVy: 3.05,
  vxRetain: 0.942,
  cleanVxRetain: 0.968,
  spinRetain: 0.96,
  airDrag: 0.045,
  spinDrag: 0.12,
  skipLock: 0.072,
  lift: 0.04,
  submerge: 0.28,
};

export function waterAt(cond: Conditions, time: number, x: number): { y: number; slope: number } {
  const k1 = cond.k;
  const w1 = cond.waveSpeed * k1;
  const a1 = cond.amp;
  const th1 = k1 * x - w1 * time + cond.phase;
  const k2 = k1 * 2.15;
  const w2 = w1 * 1.33;
  const a2 = a1 * 0.4;
  const th2 = k2 * x - w2 * time + cond.phase2;
  return {
    y: a1 * Math.sin(th1) + a2 * Math.sin(th2),
    slope: a1 * k1 * Math.cos(th1) + a2 * k2 * Math.cos(th2),
  };
}

export function currentWind(cond: Conditions, time: number): number {
  const gust = 1 + cond.gust * Math.sin(time * cond.gustFreq + cond.gustPhase);
  return cond.windAccel * gust;
}

export function createStone(x = TUNING.restX, y = TUNING.restY): Stone {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    spin: 0,
    phase: 0,
    sinking: false,
    sinkTime: 0,
    skipLock: 0,
  };
}

export function launchVelocity(angle: number, power: number, spin: number): {
  vx: number;
  vy: number;
  spin: number;
} {
  const speed = TUNING.minLaunch + clamp(power, 0, 1) * (TUNING.maxLaunch - TUNING.minLaunch);
  return {
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    spin,
  };
}

export function spinFromAim(angle: number, power: number, flick: number): number {
  const flat = 1 - clamp(angle / TUNING.maxAngle, 0, 1);
  return 17 + clamp(power, 0, 1) * 28 + flat * 14 + flick;
}

function sinkStone(stone: Stone, surface: number): void {
  stone.sinking = true;
  stone.y = Math.min(stone.y, surface - 0.01);
  stone.vy = Math.min(stone.vy, -0.55);
  stone.vx *= 0.42;
}

export function stepStone(
  stone: Stone,
  dt: number,
  cond: Conditions,
  time: number,
  windAx: number,
): Impact | null {
  if (stone.sinking) {
    stone.vy -= TUNING.gravity * 0.42 * dt;
    stone.vx *= 1 - 2.1 * dt;
    stone.x += stone.vx * dt;
    stone.y += stone.vy * dt;
    stone.phase += stone.spin * dt;
    stone.sinkTime += dt;
    return null;
  }

  stone.vy -= TUNING.gravity * dt;
  stone.vx += windAx * dt;
  stone.vx -= stone.vx * TUNING.airDrag * dt;
  stone.spin -= stone.spin * TUNING.spinDrag * dt;
  stone.x += stone.vx * dt;
  stone.y += stone.vy * dt;
  stone.phase += stone.spin * dt;
  if (stone.skipLock > 0) stone.skipLock = Math.max(0, stone.skipLock - dt);

  const water = waterAt(cond, time, stone.x);
  if (stone.y < water.y - TUNING.submerge && stone.skipLock <= 0) {
    sinkStone(stone, water.y);
    return {
      kind: 'sink',
      clean: false,
      x: stone.x,
      y: water.y,
      speed: Math.hypot(stone.vx, stone.vy),
      incidence: Math.PI / 2,
    };
  }

  if (stone.y > water.y || stone.vy >= 0 || stone.skipLock > 0) return null;

  stone.y = water.y;
  const thetaV = Math.atan2(stone.vy, Math.max(0.2, stone.vx));
  const thetaS = Math.atan(water.slope);
  const incidence = thetaS - thetaV;
  const speed = Math.hypot(stone.vx, stone.vy);
  // A rising face is already steeper via slope. A crest only punishes a hit that is also steep.
  const clippedCrest = water.y > cond.amp * 0.85 && water.slope > 0.06 && incidence > TUNING.crestIncidence;
  const canSkip =
    !clippedCrest &&
    incidence > -0.2 &&
    incidence < TUNING.maxSkipIncidence &&
    stone.vx > TUNING.minSkipVx &&
    Math.abs(stone.spin) > TUNING.minSpin;

  if (!canSkip) {
    sinkStone(stone, water.y);
    return { kind: 'sink', clean: false, x: stone.x, y: water.y, speed, incidence };
  }

  const clean = incidence < TUNING.cleanIncidence;
  let vy = Math.abs(stone.vy) * (clean ? TUNING.cleanBounce : TUNING.bounce);
  vy = clamp(vy, TUNING.minBounceVy, TUNING.maxBounceVy);
  stone.vy = vy;
  stone.vx *= clean ? TUNING.cleanVxRetain : TUNING.vxRetain;
  if (water.slope > 0.05) stone.vx *= 0.984;
  stone.spin *= TUNING.spinRetain;
  stone.y = water.y + TUNING.lift;
  stone.skipLock = TUNING.skipLock;
  return { kind: 'skip', clean, x: stone.x, y: water.y, speed, incidence };
}

export function overlapsTarget(stone: Stone, target: Target, cond: Conditions, time: number): boolean {
  if (target.hit || (stone.sinking && stone.sinkTime > 0.02)) return false;
  const surface = waterAt(cond, time, target.x).y;
  if (Math.abs(stone.x - target.x) > target.radius) return false;
  if (stone.y > surface + 0.7) return false;
  if (stone.y < surface - 0.12) return false;
  return true;
}

export function predictFlight(
  stone: Stone,
  cond: Conditions,
  time: number,
  windAx: number,
  duration = 0.4,
): { points: TrailPoint[]; outcome: 'fly' | 'skip' | 'sink' } {
  const ghost: Stone = { ...stone };
  const points: TrailPoint[] = [{ x: ghost.x, y: ghost.y }];
  const step = 1 / 90;
  let outcome: 'fly' | 'skip' | 'sink' = 'fly';
  let t = time;
  // Draw only the first slice of flight, but color it from the first real impact.
  for (let acc = 0; acc < 1.35; acc += step) {
    const impact = stepStone(ghost, step, cond, t, windAx);
    t += step;
    if (impact && outcome === 'fly') outcome = impact.kind;
    if (acc <= duration) {
      const last = points[points.length - 1];
      if (!last || Math.hypot(ghost.x - last.x, ghost.y - last.y) > 0.14) {
        points.push({ x: ghost.x, y: ghost.y });
      }
    }
    if (ghost.sinking || (outcome !== 'fly' && acc > duration)) break;
  }
  return { points, outcome };
}

export function simulateThrow(
  angle: number,
  power: number,
  cond: Conditions,
): { skips: number; clean: number; metres: number; time: number } {
  const spin = spinFromAim(angle, power, 0);
  const launched = launchVelocity(angle, power, spin);
  const stone = createStone();
  stone.vx = launched.vx;
  stone.vy = launched.vy;
  stone.spin = launched.spin;
  let skips = 0;
  let clean = 0;
  let t = 0;
  const dt = 1 / 120;
  while (t < 18 && !stone.sinking && stone.x < 160) {
    const impact = stepStone(stone, dt, cond, t, currentWind(cond, t));
    if (impact?.kind === 'skip') {
      skips += 1;
      if (impact.clean) clean += 1;
    }
    t += dt;
  }
  return { skips, clean, metres: Math.max(0, stone.x - TUNING.restX), time: t };
}
