import { Soundscape } from './audio';
import {
  challengeFromSearch,
  dailyConditions,
  previousDateKey,
  randomConditions,
} from './daily';
import {
  createStone,
  currentWind,
  launchVelocity,
  overlapsTarget,
  predictFlight,
  spinFromAim,
  stepStone,
  TUNING,
} from './physics';
import { canvasToBlob, renderPostcard } from './postcard';
import { renderFrame, trailColorFor, worldToScreen, type RenderFrame } from './render';
import { formatShare, linesForRuns, rankInfo } from './share';
import { loadSave, writeSave, type DaySave, type SaveData } from './storage';
import type {
  AimGuide,
  Camera,
  Conditions,
  HudState,
  LiveRipple,
  Mode,
  Particle,
  Phase,
  ResultView,
  ScorePop,
  ShareMark,
  Stone,
  StoneRun,
  TargetHit,
  TrailPoint,
} from './types';
import { clamp, damp, downsample } from './util';

const MAX_PULL = 156;

function emptyAim(): AimGuide {
  return {
    active: false,
    angle: 0.22,
    power: 0,
    spin: 0,
    outcome: 'none',
    predicted: [],
    pullX: 0,
    pullY: 0,
  };
}

function forfeitRun(): StoneRun {
  return {
    trail: [],
    ripples: [],
    targetHits: [],
    events: ['sink'],
    skips: 0,
    metres: 0,
    points: 0,
    sinkX: TUNING.restX,
  };
}

function cloneRun(run: StoneRun): StoneRun {
  return {
    ...run,
    trail: run.trail.map((point) => ({ ...point })),
    ripples: run.ripples.map((ripple) => ({ ...ripple })),
    targetHits: run.targetHits.map((hit) => ({ ...hit })),
    events: run.events.slice(),
  };
}

export class SkimGame {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly onHud: (hud: HudState) => void;
  private readonly audio = new Soundscape();
  private save: SaveData;

  private mode: Mode = 'daily';
  private phase: Phase = 'aim';
  private dayNumber = 1;
  private dateKey = '2026-12-20';
  private isToday = true;
  private cond: Conditions;
  private stone: Stone = createStone();
  private aim: AimGuide = emptyAim();
  private cam: Camera = {
    x: 1.25,
    y: 0,
    zoom: 48,
    focus: 0.2,
    shakeX: 0,
    shakeY: 0,
    nudge: 0,
  };

  private wantX = 1.25;
  private wantY = 0;
  private wantZoom = 48;
  private wantFocus = 0.2;
  private baseZoom = 48;
  private needsSnap = true;

  private dailyRuns: StoneRun[] = [];
  private practiceRun: StoneRun | null = null;
  private pending = false;
  private dailyComplete = false;
  private stoneIndex = 0;
  private showResults = false;
  private result: ResultView | null = null;
  private muted = false;

  private trail: TrailPoint[] = [];
  private throwRipples: StoneRun['ripples'] = [];
  private throwTargets: TargetHit[] = [];
  private throwEvents: ShareMark[] = [];
  private throwSkips = 0;
  private throwPoints = 0;
  private maxX = TUNING.restX;
  private sinkX = TUNING.restX;
  private mult = 1;
  private launchTime = 0;

  private particles: Particle[] = [];
  private ripples: LiveRipple[] = [];
  private pops: ScorePop[] = [];
  private shakeAmp = 0;
  private timeScale = 1;
  private slowLeft = 0;
  private revealT = 0;
  private simTime = 0;
  private clock = 0;
  private banner: string | null = null;
  private bannerUntil = 0;
  private width = 0;
  private height = 0;
  private running = false;
  private raf = 0;
  private last = 0;
  private signature = '';
  private reduced = false;
  private keyboardHint = false;
  private hasThrown = false;

  private dragging = false;
  private pointerId: number | null = null;
  private dragSamples: { y: number; t: number }[] = [];
  private spaceHeld = false;
  private keyAngle = 0.24;
  private keyPower = 0;
  private keyAiming = false;
  private readonly keys = new Set<string>();

  private resizeObserver: ResizeObserver | null = null;

  constructor(canvas: HTMLCanvasElement, onHud: (hud: HudState) => void) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.canvas = canvas;
    this.ctx = ctx;
    this.onHud = onHud;
    this.save = loadSave();
    this.muted = this.save.muted;
    this.audio.setMuted(this.muted);
    const challenge = challengeFromSearch(location.search);
    this.dayNumber = challenge.dayNumber;
    this.dateKey = challenge.dateKey;
    this.isToday = challenge.isToday;
    this.cond = dailyConditions(this.dateKey, 0);
    this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.keyboardHint = window.matchMedia('(pointer: fine)').matches;
    canvas.style.touchAction = 'none';
  }

  start(): void {
    this.restoreDaily();
    this.bind();
    this.resize();
    this.running = true;
    this.last = performance.now();
    this.emit();
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  }

  destroy(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.resizeObserver?.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.canvas.removeEventListener('touchmove', this.onTouchMove);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.audio.close();
  }

  setMode(mode: Mode): void {
    if (mode === this.mode) return;
    if (this.phase === 'fly' || this.phase === 'sink' || this.phase === 'reveal') return;
    this.mode = mode;
    this.banner = null;
    this.clearAim();
    if (mode === 'practice') {
      this.showResults = false;
      this.practiceRun = null;
      this.cond = randomConditions();
      this.resetThrow();
      this.resetStone();
      this.phase = 'aim';
      this.aimCamera(true);
    } else {
      this.restoreDaily();
      if (this.phase === 'aim') this.aimCamera(true);
      else this.frameRuns(this.dailyRuns, true);
    }
    this.emit();
  }

  toggleMute(): void {
    this.muted = !this.muted;
    this.audio.setMuted(this.muted);
    this.save.muted = this.muted;
    writeSave(this.save);
    this.emit();
  }

  dismissResults(): void {
    this.showResults = false;
    this.emit();
  }

  openResults(): void {
    if (!this.result) this.result = this.buildResult(false);
    this.showResults = true;
    this.emit();
  }

  async postcardDataUrl(): Promise<string> {
    const canvas = await this.postcardCanvas();
    return canvas.toDataURL('image/png');
  }

  downloadPostcard(): void {
    void this.postcardCanvas().then((canvas) => {
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `skim-${this.dateKey}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      });
    });
  }

  async copyText(): Promise<boolean> {
    const text = this.result?.shareText ?? this.shareText(this.dailyRuns);
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  async share(): Promise<'shared' | 'copied' | 'cancelled'> {
    const text = this.result?.shareText ?? this.shareText(this.dailyRuns);
    try {
      const canvas = await this.postcardCanvas();
      const blob = await canvasToBlob(canvas);
      const file = new File([blob], `skim-${this.dateKey}.png`, { type: 'image/png' });
      const nav = navigator;
      if (nav.share && nav.canShare?.({ files: [file] })) {
        await nav.share({ files: [file], text, title: 'SKIM' });
        return 'shared';
      }
      if (nav.share) {
        await nav.share({ text, title: 'SKIM' });
        return 'shared';
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    }
    const copied = await this.copyText();
    return copied ? 'copied' : 'cancelled';
  }

  private bind(): void {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    this.canvas.addEventListener('touchmove', this.onTouchMove, { passive: false });
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas);
  }

  private resize = (): void => {
    const rect = this.canvas.getBoundingClientRect();
    this.width = rect.width || window.innerWidth;
    this.height = rect.height || window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(this.width * dpr));
    this.canvas.height = Math.max(1, Math.round(this.height * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.baseZoom = this.zoomFor(this.width, this.height);
    if (this.phase === 'aim') this.aimCamera(this.needsSnap);
    else if (this.phase === 'overview' || this.phase === 'reveal') this.frameRuns(this.visibleRuns(), this.needsSnap);
    else this.wantZoom = this.baseZoom;
    if (this.needsSnap) {
      this.snapCamera();
      this.needsSnap = false;
    }
  };

  private tick = (now: number): void => {
    if (!this.running) return;
    const dt = Math.min(0.05, (now - this.last) / 1000 || 0);
    this.last = now;
    this.update(dt);
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  };

  private update(dt: number): void {
    this.clock += dt;
    if (this.banner && this.clock > this.bannerUntil) this.banner = null;
    if (this.slowLeft > 0) {
      this.slowLeft -= dt;
      if (this.slowLeft <= 0) this.timeScale = 1;
    }
    this.updateAimKeys(dt);
    if (this.phase === 'fly') this.updateFlight(dt);
    else if (this.phase === 'sink') this.updateSink(dt);
    else this.simTime += dt;
    if (this.phase === 'reveal') this.updateReveal(dt);
    else if (this.phase === 'aim') this.aimCamera(false);
    this.updateJuice(dt);
    this.updateCamera(dt);
    this.emit();
  }

  private updateAimKeys(dt: number): void {
    if (this.phase !== 'aim' || this.showResults || this.dragging) return;
    if (this.keys.has('ArrowUp')) this.keyAngle = clamp(this.keyAngle + dt * 0.45, TUNING.minAngle, TUNING.maxAngle);
    if (this.keys.has('ArrowDown')) this.keyAngle = clamp(this.keyAngle - dt * 0.45, TUNING.minAngle, TUNING.maxAngle);
    if (this.spaceHeld) this.keyPower = Math.min(1, this.keyPower + dt / 1.05);
    if (!this.keyAiming && !this.spaceHeld) return;
    const length = Math.max(0.08, this.keyPower) * MAX_PULL;
    this.aim.angle = this.keyAngle;
    this.aim.power = this.keyPower;
    this.aim.spin = spinFromAim(this.keyAngle, this.keyPower, 0);
    this.aim.pullX = -Math.cos(this.keyAngle) * length;
    this.aim.pullY = Math.sin(this.keyAngle) * length;
    this.aim.active = this.spaceHeld || this.keys.has('ArrowUp') || this.keys.has('ArrowDown');
    if (this.aim.active) this.refreshPrediction();
    else this.aim.predicted = [];
  }

  private updateFlight(dt: number): void {
    let left = dt;
    while (left > 0) {
      const step = Math.min(1 / 120, left);
      this.simTime += step;
      const wind = currentWind(this.cond, this.simTime);
      const impact = stepStone(this.stone, step, this.cond, this.simTime, wind);
      this.maxX = Math.max(this.maxX, this.stone.x);
      this.pushTrail(true);
      this.collectTargets();
      if (impact?.kind === 'skip') this.onSkip(impact);
      if (impact?.kind === 'sink') {
        this.onSink(impact);
        break;
      }
      left -= step;
    }
    if (this.phase !== 'fly') return;
    if (this.stone.x > 150 || this.simTime - this.launchTime > 16) {
      this.onSink({
        kind: 'sink',
        clean: false,
        x: this.stone.x,
        y: 0,
        speed: 0,
        incidence: 1,
      });
    }
    this.wantX = this.stone.x;
    this.wantY = clamp(this.stone.y - 1.15, 0, 4.2);
    this.wantZoom = this.baseZoom;
    this.wantFocus = 0.3;
  }

  private updateSink(dt: number): void {
    const step = dt * this.timeScale;
    this.simTime += step;
    stepStone(this.stone, step, this.cond, this.simTime, 0);
    this.pushTrail(false);
    this.wantX = this.stone.x;
    if ((this.stone.sinkTime > 0.72 && this.slowLeft <= 0) || this.stone.sinkTime > 1.35) {
      this.beginReveal();
    }
  }

  private updateReveal(dt: number): void {
    this.revealT += dt;
    this.frameRuns(this.visibleRuns(), false);
    if (this.revealT > 1.28) this.afterReveal();
  }

  private updateJuice(dt: number): void {
    const motion = this.phase === 'sink' ? Math.max(this.timeScale, 0.45) : 1;
    const step = dt * motion;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const particle = this.particles[i];
      if (!particle) continue;
      particle.life -= step;
      if (particle.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      if (particle.kind === 'bubble') {
        particle.vy += 0.8 * step;
        particle.x += Math.sin(this.clock * 7 + particle.y * 3) * 0.25 * step;
      } else {
        particle.vy -= 8.5 * step;
      }
      particle.x += particle.vx * step;
      particle.y += particle.vy * step;
    }
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const ripple = this.ripples[i];
      if (!ripple) continue;
      ripple.age += step;
      if (ripple.age > ripple.maxAge) this.ripples.splice(i, 1);
    }
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const pop = this.pops[i];
      if (!pop) continue;
      pop.life -= dt;
      pop.y += 0.45 * dt;
      if (pop.life <= 0) this.pops.splice(i, 1);
    }
    if (this.particles.length > 200) this.particles.splice(0, this.particles.length - 200);
  }

  private updateCamera(dt: number): void {
    this.cam.x = damp(this.cam.x, this.wantX, 3.5, dt);
    this.cam.y = damp(this.cam.y, this.wantY, 2.8, dt);
    this.cam.zoom = damp(this.cam.zoom, this.wantZoom, 2.8, dt);
    this.cam.focus = damp(this.cam.focus, this.wantFocus, 2.6, dt);
    this.cam.nudge *= Math.exp(-dt * 9);
    if (this.shakeAmp > 0.4) {
      this.cam.shakeX = (Math.random() - 0.5) * this.shakeAmp;
      this.cam.shakeY = (Math.random() - 0.5) * this.shakeAmp;
      this.shakeAmp *= Math.exp(-dt * 6.5);
    } else {
      this.shakeAmp = 0;
      this.cam.shakeX = 0;
      this.cam.shakeY = 0;
    }
  }

  private onSkip(impact: NonNullable<ReturnType<typeof stepStone>>): void {
    this.throwSkips += 1;
    if (impact.clean) {
      this.mult = Math.min(3, this.mult + 1);
      const points = Math.round(10 * this.mult);
      this.throwPoints += points;
      this.throwEvents.push('clean');
      this.spawnPop(impact.x, impact.y + 0.35, `CLEAN x${this.mult}`);
      this.audio.chime(this.mult);
    } else {
      const points = Math.round(10 * this.mult);
      this.throwPoints += points;
      this.throwEvents.push('skip');
      this.spawnPop(impact.x, impact.y + 0.35, `+${points}`);
    }
    this.throwRipples.push({ x: impact.x, y: impact.y, clean: impact.clean });
    this.spawnRipples(impact.x, impact.y, impact.speed, impact.clean);
    this.spawnDroplets(impact.x, impact.y, impact.speed, impact.clean);
    this.audio.plip(this.throwSkips);
    this.cam.nudge = this.reduced ? -2 : -8;
    this.vibrate(10);
    this.trail.push({ x: this.stone.x, y: this.stone.y });
  }

  private onSink(impact: NonNullable<ReturnType<typeof stepStone>>): void {
    if (this.phase !== 'fly') return;
    this.phase = 'sink';
    this.throwEvents.push('sink');
    this.sinkX = impact.x;
    this.audio.plunk();
    this.shakeAmp = this.reduced ? 0 : 12;
    this.timeScale = this.reduced ? 1 : 0.34;
    this.slowLeft = this.reduced ? 0.2 : 0.5;
    this.spawnBubbles(impact.x, impact.y);
    this.spawnDroplets(impact.x, impact.y, 4, false);
    this.vibrate(20);
  }

  private beginReveal(): void {
    this.phase = 'reveal';
    this.timeScale = 1;
    this.revealT = 0;
    this.commitRun();
    if (this.mode === 'daily') {
      this.pending = false;
      this.stoneIndex = Math.min(2, this.dailyRuns.length);
      this.persist();
    }
    this.frameRuns(this.visibleRuns(), false);
  }

  private afterReveal(): void {
    if (this.mode === 'practice') {
      const skips = this.practiceRun?.skips ?? 0;
      const info = rankInfo(skips);
      this.banner = `${info.title} · ${skips} skips`;
      this.bannerUntil = this.clock + 3.6;
      this.cond = randomConditions();
      this.resetThrow();
      this.resetStone();
      this.phase = 'aim';
      this.aimCamera(true);
      this.emit();
      return;
    }
    if (this.dailyRuns.length >= 3) {
      this.completeDaily();
      return;
    }
    this.cond = dailyConditions(this.dateKey, this.dailyRuns.length);
    this.stoneIndex = this.dailyRuns.length;
    this.resetThrow();
    this.resetStone();
    this.phase = 'aim';
    this.aimCamera(true);
  }

  private completeDaily(): void {
    this.dailyComplete = true;
    this.pending = false;
    const isNewBest = this.applyOfficialResult();
    this.result = this.buildResult(isNewBest);
    this.showResults = true;
    this.phase = 'overview';
    this.persist();
    this.frameRuns(this.dailyRuns, false);
  }

  private commitRun(): StoneRun {
    const metres = Math.max(0, Math.round(this.maxX - TUNING.restX));
    this.throwPoints += metres;
    const run: StoneRun = {
      trail: downsample(this.trail, 90),
      ripples: this.throwRipples.slice(),
      targetHits: this.throwTargets.slice(),
      events: this.throwEvents.length > 0 ? this.throwEvents.slice() : ['sink'],
      skips: this.throwSkips,
      metres,
      points: this.throwPoints,
      sinkX: this.sinkX || this.maxX,
    };
    if (this.mode === 'daily') this.dailyRuns.push(run);
    else this.practiceRun = run;
    this.trail = [];
    this.throwSkips = 0;
    this.throwPoints = 0;
    this.throwEvents = [];
    this.throwRipples = [];
    this.throwTargets = [];
    this.mult = 1;
    return run;
  }

  private collectTargets(): void {
    for (const target of this.cond.targets) {
      if (!overlapsTarget(this.stone, target, this.cond, this.simTime)) continue;
      target.hit = true;
      this.throwEvents.push('target');
      this.throwTargets.push({ x: target.x, kind: target.kind });
      if (target.kind === 'lily') {
        this.throwSkips += 1;
        const points = Math.round(10 * this.mult);
        this.throwPoints += points;
        this.spawnPop(target.x, 0.55, 'LILY +1');
      } else {
        this.throwPoints += 25;
        this.spawnPop(target.x, 0.6, target.kind === 'duck' ? 'DUCK +25!' : 'BUOY +25!');
      }
      this.audio.target(target.kind);
      this.vibrate(12);
      this.spawnDroplets(target.x, 0.05, 5, true);
      this.cam.nudge = this.reduced ? -1 : -4;
    }
  }

  private launch(): void {
    if (this.phase !== 'aim' || this.showResults) return;
    if (this.mode === 'daily' && (this.dailyComplete || this.dailyRuns.length >= 3)) return;
    if (this.aim.power < 0.1) {
      this.clearAim();
      return;
    }
    const launched = launchVelocity(this.aim.angle, this.aim.power, this.aim.spin);
    if (this.mode === 'practice') this.practiceRun = null;
    this.resetThrow();
    this.stone = createStone();
    this.stone.vx = launched.vx;
    this.stone.vy = launched.vy;
    this.stone.spin = launched.spin;
    this.maxX = this.stone.x;
    this.sinkX = this.stone.x;
    this.launchTime = this.simTime;
    this.trail = [{ x: this.stone.x, y: this.stone.y }];
    this.phase = 'fly';
    this.hasThrown = true;
    this.clearAim();
    this.keyPower = 0;
    this.spaceHeld = false;
    this.audio.unlock();
    this.audio.whoosh();
    this.vibrate(8);
    if (this.mode === 'daily') {
      this.pending = true;
      this.persist();
    }
  }

  private restoreDaily(): void {
    const stored = this.save.days[this.dateKey];
    this.dailyRuns = stored ? stored.runs.map(cloneRun) : [];
    this.pending = Boolean(stored?.pending);
    this.dailyComplete = Boolean(stored?.completed);
    let dirty = false;
    if (stored && !stored.completed && stored.pending) {
      this.dailyRuns.push(forfeitRun());
      this.pending = false;
      dirty = true;
    }
    if (!this.dailyComplete && this.dailyRuns.length >= 3) {
      this.dailyComplete = true;
      this.pending = false;
      this.applyOfficialResult();
      dirty = true;
    }
    if (dirty) this.persist();
    this.stoneIndex = Math.min(2, this.dailyRuns.length);
    const condIndex = this.dailyComplete ? 2 : Math.min(2, this.dailyRuns.length);
    this.cond = dailyConditions(this.dateKey, condIndex);
    this.practiceRun = null;
    if (this.dailyComplete) {
      this.phase = 'overview';
      this.result = this.buildResult(false);
      this.showResults = true;
      this.resetStone();
    } else {
      this.phase = 'aim';
      this.showResults = false;
      this.result = this.dailyRuns.length > 0 ? this.buildResult(false) : null;
      this.resetThrow();
      this.resetStone();
    }
  }

  private applyOfficialResult(): boolean {
    if (!this.isToday) return false;
    const totals = this.tally(this.dailyRuns);
    let isNewBest = false;
    if (this.save.lastOfficialDate !== this.dateKey) {
      const previous = previousDateKey(this.dateKey);
      this.save.streak = this.save.lastOfficialDate === previous ? this.save.streak + 1 : 1;
      this.save.lastOfficialDate = this.dateKey;
    }
    if (totals.points > this.save.bestScore) {
      this.save.bestScore = totals.points;
      isNewBest = true;
    }
    this.save.bestSkips = Math.max(this.save.bestSkips, totals.skips);
    this.save.bestMetres = Math.max(this.save.bestMetres, totals.metres);
    return isNewBest;
  }

  private buildResult(isNewBest: boolean): ResultView {
    const totals = this.tally(this.dailyRuns);
    const info = rankInfo(totals.skips);
    const lines = linesForRuns(this.dailyRuns);
    return {
      dayNumber: this.dayNumber,
      dateKey: this.dateKey,
      replay: !this.isToday,
      skips: totals.skips,
      metres: totals.metres,
      furthest: totals.furthest,
      points: totals.points,
      rank: info.title,
      nextRank: info.next,
      skipsToNext: info.at === null ? null : Math.max(0, info.at - totals.skips),
      streak: this.save.streak,
      bestScore: Math.max(this.save.bestScore, totals.points),
      isNewBest,
      shareText: formatShare(this.dayNumber, totals.skips, totals.metres, lines, this.challengeLink()),
      lines,
      perStone: this.dailyRuns.map((run) => ({
        skips: run.skips,
        metres: run.metres,
        points: run.points,
      })),
    };
  }

  private shareText(runs: readonly StoneRun[]): string {
    const totals = this.tally(runs);
    return formatShare(this.dayNumber, totals.skips, totals.metres, linesForRuns(runs), this.challengeLink());
  }

  private challengeLink(): string {
    const url = new URL(location.href);
    url.hash = '';
    url.search = '';
    url.searchParams.set('d', String(this.dayNumber));
    return url.toString();
  }

  private async postcardCanvas(): Promise<HTMLCanvasElement> {
    const runs = this.mode === 'daily' ? this.dailyRuns : this.practiceRun ? [this.practiceRun] : this.dailyRuns;
    const totals = this.tally(runs);
    return renderPostcard({
      dayNumber: this.dayNumber,
      skips: totals.skips,
      metres: totals.metres,
      rank: rankInfo(totals.skips).title,
      runs,
      cond: this.cond,
      replay: !this.isToday,
    });
  }

  private persist(): void {
    const totals = this.tally(this.dailyRuns);
    const day: DaySave = {
      dateKey: this.dateKey,
      dayNumber: this.dayNumber,
      completed: this.dailyComplete,
      pending: this.pending,
      runs: this.dailyRuns.map(cloneRun),
      score: totals.points,
      skips: totals.skips,
      metres: totals.metres,
      furthest: totals.furthest,
    };
    this.save.days[this.dateKey] = day;
    this.save.muted = this.muted;
    writeSave(this.save);
  }

  private tally(runs: readonly StoneRun[]): {
    skips: number;
    metres: number;
    points: number;
    furthest: number;
  } {
    let skips = 0;
    let metres = 0;
    let points = 0;
    let furthest = 0;
    for (const run of runs) {
      skips += run.skips;
      metres += run.metres;
      points += run.points;
      furthest = Math.max(furthest, run.metres);
    }
    return { skips, metres, points, furthest };
  }

  private resetStone(): void {
    this.stone = createStone();
  }

  private resetThrow(): void {
    this.throwSkips = 0;
    this.throwPoints = 0;
    this.throwEvents = [];
    this.throwRipples = [];
    this.throwTargets = [];
    this.trail = [];
    this.maxX = TUNING.restX;
    this.mult = 1;
  }

  private clearAim(): void {
    this.aim = emptyAim();
    this.dragging = false;
    this.pointerId = null;
  }

  private refreshPrediction(): void {
    const launched = launchVelocity(this.aim.angle, Math.max(this.aim.power, 0.08), this.aim.spin);
    const ghost = createStone();
    ghost.vx = launched.vx;
    ghost.vy = launched.vy;
    ghost.spin = launched.spin;
    const wind = currentWind(this.cond, this.simTime);
    const predicted = predictFlight(ghost, this.cond, this.simTime, wind, 0.4);
    this.aim.predicted = predicted.points;
    this.aim.outcome = this.aim.power > 0.06 ? predicted.outcome : 'fly';
  }

  private pushTrail(force: boolean): void {
    const last = this.trail[this.trail.length - 1];
    if (!last || force || this.stone.x - last.x > 0.16 || Math.abs(this.stone.y - last.y) > 0.12) {
      this.trail.push({ x: this.stone.x, y: this.stone.y });
    }
    if (this.trail.length > 480) this.trail.splice(0, this.trail.length - 480);
  }

  private spawnRipples(x: number, y: number, speed: number, clean: boolean): void {
    for (let i = 0; i < 3; i++) {
      this.ripples.push({
        x,
        y,
        age: -i * 0.07,
        maxAge: 0.8 + i * 0.16,
        maxR: (0.45 + speed * 0.03) * (1 + i * 0.55),
        clean,
      });
    }
  }

  private spawnDroplets(x: number, y: number, speed: number, clean: boolean): void {
    const count = 7 + Math.floor(Math.min(10, speed * 0.45));
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x,
        y,
        vx: (Math.random() - 0.35) * (1.2 + speed * 0.12),
        vy: 0.8 + Math.random() * (1.4 + speed * 0.08),
        life: 0.35 + Math.random() * 0.35,
        max: 0.7,
        r: 1.4 + Math.random() * 1.8,
        kind: Math.random() > 0.7 ? 'spray' : 'drop',
        clean,
      });
    }
  }

  private spawnBubbles(x: number, y: number): void {
    for (let i = 0; i < 12; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 0.4,
        y: y - Math.random() * 0.1,
        vx: (Math.random() - 0.5) * 0.4,
        vy: 0.2 + Math.random() * 0.5,
        life: 0.7 + Math.random() * 0.6,
        max: 1.3,
        r: 1.5 + Math.random() * 2.4,
        kind: 'bubble',
        clean: false,
      });
    }
  }

  private spawnPop(x: number, y: number, text: string): void {
    this.pops.push({ x, y, text, life: 0.95, max: 0.95 });
  }

  private vibrate(ms: number): void {
    if (this.muted || this.reduced) return;
    try {
      navigator.vibrate?.(ms);
    } catch {
      // Some browsers expose vibrate and then refuse it.
    }
  }

  private aimCamera(snap: boolean): void {
    this.baseZoom = this.zoomFor(this.width, this.height);
    const narrow = this.width < 720;
    this.wantX = narrow ? 0.62 : 1.2;
    this.wantY = 0;
    this.wantZoom = this.baseZoom;
    this.wantFocus = narrow ? 0.36 : 0.2;
    if (snap) this.snapCamera();
  }

  private frameRuns(runs: readonly StoneRun[], snap: boolean): void {
    let maxX = 12;
    for (const run of runs) maxX = Math.max(maxX, run.sinkX, run.metres + TUNING.restX);
    const span = Math.max(14, maxX + 2);
    const fit = (Math.max(this.width, 1) * 0.88) / span;
    this.baseZoom = this.zoomFor(this.width, this.height);
    this.wantZoom = clamp(Math.min(this.baseZoom, fit), 18, this.baseZoom);
    this.wantX = Math.max(1.2, maxX * 0.48);
    this.wantY = 0;
    this.wantFocus = 0.5;
    if (snap) this.snapCamera();
  }

  private snapCamera(): void {
    this.cam.x = this.wantX;
    this.cam.y = this.wantY;
    this.cam.zoom = this.wantZoom;
    this.cam.focus = this.wantFocus;
  }

  private zoomFor(width: number, height: number): number {
    if (width < 2 || height < 2) return 48;
    return clamp(Math.min(width / 16.5, height / 8.4), 32, 74);
  }

  private visibleRuns(): StoneRun[] {
    if (this.mode === 'practice') return this.practiceRun ? [this.practiceRun] : [];
    return this.dailyRuns;
  }

  private inFlight(): boolean {
    return this.phase === 'fly' || this.phase === 'sink';
  }

  private displayRuns(): StoneRun[] {
    return this.mode === 'daily' ? this.dailyRuns : [];
  }

  private liveMetres(): number {
    if (!this.inFlight()) return 0;
    return Math.max(0, Math.round(this.maxX - TUNING.restX));
  }

  private displaySkips(): number {
    if (this.mode === 'practice') {
      if (this.inFlight()) return this.throwSkips;
      return this.practiceRun?.skips ?? 0;
    }
    const done = this.displayRuns().reduce((sum, run) => sum + run.skips, 0);
    return done + (this.inFlight() ? this.throwSkips : 0);
  }

  private displayScore(): number {
    if (this.mode === 'practice') {
      if (this.inFlight()) return this.throwPoints + this.liveMetres();
      return this.practiceRun?.points ?? 0;
    }
    const done = this.displayRuns().reduce((sum, run) => sum + run.points, 0);
    return done + (this.inFlight() ? this.throwPoints + this.liveMetres() : 0);
  }

  private displayMetres(): number {
    if (this.mode === 'practice') {
      if (this.inFlight()) return this.liveMetres();
      return this.practiceRun?.metres ?? 0;
    }
    const done = this.displayRuns().reduce((sum, run) => sum + run.metres, 0);
    return done + this.liveMetres();
  }

  private hintText(): string {
    if (this.mode === 'practice') {
      return this.hasThrown ? 'Drag back to throw again' : this.idleHint();
    }
    if (this.dailyComplete) return "Today's lake is logged";
    if (this.stoneIndex <= 0) return this.idleHint();
    if (this.stoneIndex === 1) return 'Stone 2 · the wind is gusting';
    return 'Last stone · make it count';
  }

  private idleHint(): string {
    return this.keyboardHint ? 'Drag back to throw · or hold Space' : 'Drag back to throw';
  }

  private emit(): void {
    const skips = this.displaySkips();
    const info = rankInfo(skips);
    const hud: HudState = {
      mode: this.mode,
      phase: this.phase,
      dayNumber: this.dayNumber,
      dateKey: this.dateKey,
      replay: !this.isToday,
      windKmh: this.cond.windKmh,
      gusting: this.cond.gust >= 0.12,
      stoneIndex: this.mode === 'daily' ? this.stoneIndex : 0,
      stonesDone: this.mode === 'daily' ? this.dailyRuns.length : 0,
      score: this.displayScore(),
      skips,
      metres: this.displayMetres(),
      multiplier: this.inFlight() ? this.mult : 1,
      muted: this.muted,
      hint: this.hintText(),
      showHint: this.phase === 'aim' && !this.showResults,
      banner: this.banner,
      showResults: this.showResults && this.mode === 'daily',
      dailyComplete: this.dailyComplete,
      canToggleMode: this.phase === 'aim' || this.phase === 'overview',
      streak: this.save.streak,
      bestScore: this.save.bestScore,
      rank: info.title,
      keyboardHint: this.keyboardHint,
      result: this.result,
    };
    const signature = JSON.stringify(hud);
    if (signature === this.signature) return;
    this.signature = signature;
    this.onHud(hud);
  }

  private draw(): void {
    const past =
      this.mode === 'daily'
        ? this.dailyRuns.map((run, index) => ({ run, color: trailColorFor(index) }))
        : this.practiceRun
          ? [{ run: this.practiceRun, color: trailColorFor(0) }]
          : [];
    const colorIndex = this.mode === 'daily' ? Math.min(2, this.dailyRuns.length) : 0;
    const frame: RenderFrame = {
      time: this.simTime,
      width: this.width,
      height: this.height,
      phase: this.phase,
      cam: this.cam,
      cond: this.cond,
      stone: this.stone,
      aim: this.aim,
      trail: this.trail,
      trailColor: trailColorFor(this.inFlight() || this.phase === 'aim' ? colorIndex : colorIndex),
      past,
      particles: this.particles,
      ripples: this.ripples,
      pops: this.pops,
      showStone: this.phase !== 'overview',
      stoneAlpha: this.stone.sinking ? clamp(1 - this.stone.sinkTime / 0.85, 0, 1) : 1,
      pullVisual: this.phase === 'aim',
    };
    renderFrame(this.ctx, frame);
    const screen = worldToScreen(TUNING.restX, TUNING.restY, this.cam, this.width, this.height);
    this.canvas.dataset.phase = this.phase;
    this.canvas.dataset.skips = String(this.displaySkips());
    this.canvas.dataset.score = String(this.displayScore());
    this.canvas.dataset.metres = String(this.displayMetres());
    this.canvas.dataset.stoneX = screen.x.toFixed(1);
    this.canvas.dataset.stoneY = screen.y.toFixed(1);
    this.canvas.dataset.mode = this.mode;
  }

  private stoneAnchor(): { x: number; y: number } {
    return worldToScreen(TUNING.restX, TUNING.restY, this.cam, this.width, this.height);
  }

  private localPoint(event: PointerEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  private onPointerDown = (event: PointerEvent): void => {
    if (this.phase !== 'aim' || this.showResults) return;
    if (this.mode === 'daily' && this.dailyComplete) return;
    const point = this.localPoint(event);
    const anchor = this.stoneAnchor();
    const near = Math.hypot(point.x - anchor.x, point.y - anchor.y) < 190;
    if (!near && point.y < this.height * 0.42) return;
    this.audio.unlock();
    this.dragging = true;
    this.pointerId = event.pointerId;
    this.dragSamples = [{ y: point.y, t: performance.now() }];
    this.canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
    this.applyPull(point.x - anchor.x, point.y - anchor.y, 0);
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (!this.dragging || event.pointerId !== this.pointerId) return;
    event.preventDefault();
    const point = this.localPoint(event);
    const anchor = this.stoneAnchor();
    this.dragSamples.push({ y: point.y, t: performance.now() });
    if (this.dragSamples.length > 8) this.dragSamples.shift();
    this.applyPull(point.x - anchor.x, point.y - anchor.y, this.flick());
  };

  private onPointerUp = (event: PointerEvent): void => {
    if (!this.dragging || (this.pointerId !== null && event.pointerId !== this.pointerId)) return;
    this.dragging = false;
    this.pointerId = null;
    if (this.aim.power >= 0.1) this.launch();
    else this.clearAim();
  };

  private onContextMenu = (event: Event): void => {
    event.preventDefault();
  };

  private onTouchMove = (event: TouchEvent): void => {
    if (this.dragging) event.preventDefault();
  };

  private applyPull(pullX: number, pullY: number, flick: number): void {
    const worldDx = -pullX;
    const worldDy = pullY;
    let angle = Math.atan2(worldDy, worldDx);
    let scale = 1;
    if (worldDx < 12) {
      angle = TUNING.minAngle;
      scale = 0.45;
    }
    angle = clamp(angle, TUNING.minAngle, TUNING.maxAngle);
    const power = clamp((Math.hypot(pullX, pullY) / MAX_PULL) * scale, 0, 1);
    this.aim.active = true;
    this.aim.angle = angle;
    this.aim.power = power;
    this.aim.spin = spinFromAim(angle, power, flick);
    this.aim.pullX = pullX;
    this.aim.pullY = pullY;
    this.keyAngle = angle;
    this.refreshPrediction();
  }

  private flick(): number {
    const now = performance.now();
    const recent = this.dragSamples.filter((sample) => now - sample.t < 100);
    if (recent.length < 2) return 0;
    const first = recent[0];
    const last = recent[recent.length - 1];
    if (!first || !last) return 0;
    const dt = Math.max(0.016, (last.t - first.t) / 1000);
    return clamp((last.y - first.y) / dt / 1500, -6, 14);
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'Space' || event.code === 'ArrowUp' || event.code === 'ArrowDown') {
      if (!this.showResults && (this.phase === 'aim' || this.phase === 'fly')) event.preventDefault();
    }
    if (this.phase !== 'aim' || this.showResults) return;
    if (event.code === 'Space' && !event.repeat) {
      this.audio.unlock();
      this.spaceHeld = true;
      this.keyAiming = true;
    }
    if (event.code === 'ArrowUp' || event.code === 'ArrowDown') this.keyAiming = true;
    this.keys.add(event.code);
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
    if (event.code !== 'Space' || !this.spaceHeld) return;
    this.spaceHeld = false;
    if (this.phase === 'aim' && this.keyPower > 0.12 && !this.dragging) {
      this.aim.angle = this.keyAngle;
      this.aim.power = this.keyPower;
      this.aim.spin = spinFromAim(this.keyAngle, this.keyPower, 0);
      this.launch();
    } else if (!this.dragging) {
      this.keyPower = 0;
      this.aim.active = false;
    }
  };

  private onBlur = (): void => {
    this.spaceHeld = false;
    this.keys.clear();
    if (this.dragging) this.clearAim();
  };
}
