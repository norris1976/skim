import { waterAt } from './physics';
import { fontDisplay, palette, trailColors } from './theme';
import type {
  AimGuide,
  Camera,
  Conditions,
  LiveRipple,
  Particle,
  Phase,
  ScorePop,
  Stone,
  StoneRun,
  TrailPoint,
} from './types';
import { clamp } from './util';

export interface PastTrail {
  run: StoneRun;
  color: string;
}

export interface RenderFrame {
  time: number;
  width: number;
  height: number;
  phase: Phase;
  cam: Camera;
  cond: Conditions;
  stone: Stone;
  aim: AimGuide;
  trail: TrailPoint[];
  trailColor: string;
  past: PastTrail[];
  particles: Particle[];
  ripples: LiveRipple[];
  pops: ScorePop[];
  showStone: boolean;
  stoneAlpha: number;
  pullVisual: boolean;
}

const grains = new WeakMap<CanvasRenderingContext2D, CanvasPattern | null>();

export function waterlineOf(height: number): number {
  return height * 0.6;
}

export function worldToScreen(
  x: number,
  y: number,
  cam: Camera,
  width: number,
  height: number,
): { x: number; y: number } {
  return {
    x: cam.focus * width + (x - cam.x) * cam.zoom + cam.shakeX,
    y: waterlineOf(height) - (y - cam.y) * cam.zoom + cam.nudge + cam.shakeY,
  };
}

export function renderFrame(ctx: CanvasRenderingContext2D, frame: RenderFrame): void {
  const { width, height } = frame;
  if (width < 2 || height < 2) return;
  const waterY = waterlineOf(height);

  drawSky(ctx, width, height, waterY);
  drawSun(ctx, width, waterY, frame.cam.x);
  drawHills(ctx, width, waterY, frame.cam.x);
  drawReeds(ctx, width, waterY, frame.time, frame.cam.x, true);
  drawBoat(ctx, width * 0.7, waterY - 8, frame.time);
  drawWater(ctx, frame, waterY);
  drawShimmer(ctx, frame, waterY);
  drawSavedRipples(ctx, frame);
  drawLiveRipples(ctx, frame);
  drawTargets(ctx, frame);
  drawPastTrails(ctx, frame);
  drawLiveTrail(ctx, frame);
  drawParticles(ctx, frame);
  const stoneScreen = worldToScreen(frame.stone.x, frame.stone.y, frame.cam, width, height);
  if (frame.phase === 'aim' || frame.phase === 'fly' || frame.phase === 'sink' || frame.phase === 'reveal') {
    drawShadow(ctx, frame, stoneScreen);
  }
  drawShore(ctx, frame, stoneScreen, waterY);
  if (frame.showStone) drawStone(ctx, frame, stoneScreen);
  if (frame.aim.active) drawAim(ctx, frame, stoneScreen);
  drawPops(ctx, frame);
  drawBirds(ctx, width, waterY, frame.time);
  drawGrain(ctx, width, height);
}

function drawSky(ctx: CanvasRenderingContext2D, width: number, height: number, waterY: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, waterY);
  sky.addColorStop(0, palette.skyTop);
  sky.addColorStop(1, palette.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
}

function drawSun(ctx: CanvasRenderingContext2D, width: number, waterY: number, camX: number): void {
  const radius = clamp(Math.min(width, waterY) * 0.085, 26, 62);
  const x = width * 0.76 - camX * 1.6;
  const y = waterY - clamp(waterY * 0.34, 78, 150);
  ctx.fillStyle = 'rgba(233, 180, 76, 0.85)';
  ctx.beginPath();
  ctx.arc(x + 5, y + 4, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = palette.sun;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = palette.ink;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, radius + 9, 0, Math.PI * 2);
  ctx.strokeStyle = palette.mustard;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawHills(ctx: CanvasRenderingContext2D, width: number, waterY: number, camX: number): void {
  ridge(ctx, width, waterY, -camX * 4, '#F3B79A', [28, 86, 40, 120, 54, 96, 34], false);
  ridge(ctx, width, waterY, -camX * 9, '#1C5962', [18, 54, 26, 78, 22, 64, 16], true);
}

function ridge(
  ctx: CanvasRenderingContext2D,
  width: number,
  waterY: number,
  shift: number,
  color: string,
  heights: number[],
  outline: boolean,
): void {
  ctx.beginPath();
  ctx.moveTo(-40 + shift, waterY + 12);
  const span = width + 120;
  heights.forEach((height, index) => {
    const x = -40 + shift + (index / (heights.length - 1)) * span;
    const y = waterY - height;
    const prevX = -40 + shift + ((index - 0.45) / (heights.length - 1)) * span;
    if (index === 0) ctx.lineTo(x, y);
    else ctx.quadraticCurveTo(prevX, y - 12, x, y);
  });
  ctx.lineTo(width + 80, waterY + 16);
  ctx.lineTo(-40, waterY + 16);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  if (outline) {
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function drawReeds(
  ctx: CanvasRenderingContext2D,
  width: number,
  waterY: number,
  time: number,
  camX: number,
  distant: boolean,
): void {
  const clusters = distant ? [0.08, 0.18, 0.84, 0.9] : [];
  ctx.lineCap = 'round';
  for (const cluster of clusters) {
    const baseX = cluster * width - camX * 3;
    for (let i = 0; i < 4; i++) {
      const x = baseX + i * 7;
      const h = 16 + (i % 3) * 8;
      const sway = Math.sin(time * 1.4 + i + cluster * 8) * 4;
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x, waterY + 2);
      ctx.quadraticCurveTo(x + sway, waterY - h * 0.55, x + sway * 0.35, waterY - h);
      ctx.stroke();
      if (i % 2 === 0) {
        ctx.fillStyle = palette.mustard;
        ctx.beginPath();
        ctx.ellipse(x + sway * 0.35, waterY - h, 1.7, 4.2, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawBoat(ctx: CanvasRenderingContext2D, x: number, y: number, time: number): void {
  const bob = Math.sin(time * 1.3) * 2.2;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.fillStyle = palette.ink;
  ctx.beginPath();
  ctx.moveTo(-18, 0);
  ctx.quadraticCurveTo(-16, 8, 0, 8);
  ctx.quadraticCurveTo(18, 8, 20, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = palette.sun;
  ctx.fillRect(-7, 2, 14, 2.2);
  ctx.fillRect(1, -8, 2, 8);
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  const oar = Math.sin(time * 2.2) * 3;
  ctx.moveTo(2, -2);
  ctx.lineTo(16, 5 + oar);
  ctx.moveTo(-2, -1);
  ctx.lineTo(-16, 4 - oar);
  ctx.stroke();
  ctx.restore();
}

function drawWater(ctx: CanvasRenderingContext2D, frame: RenderFrame, waterY: number): void {
  const { width, height } = frame;
  ctx.beginPath();
  ctx.moveTo(0, height);
  sampleSurface(frame, (x, y) => ctx.lineTo(x, y));
  ctx.lineTo(width, height);
  ctx.closePath();
  const body = ctx.createLinearGradient(0, waterY - 10, 0, height);
  body.addColorStop(0, palette.water);
  body.addColorStop(0.55, '#184F58');
  body.addColorStop(1, palette.waterDeep);
  ctx.fillStyle = body;
  ctx.fill();

  ctx.beginPath();
  sampleSurface(frame, (x, y, first) => (first ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.strokeStyle = palette.foam;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  ctx.beginPath();
  sampleSurface(frame, (x, y, first) => (first ? ctx.moveTo(x, y + 7) : ctx.lineTo(x, y + 7)), 1.7);
  ctx.strokeStyle = 'rgba(234, 246, 242, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function sampleSurface(
  frame: RenderFrame,
  plot: (x: number, y: number, first: boolean) => void,
  harmonic = 1,
): void {
  const { width } = frame;
  let first = true;
  for (let sx = 0; sx <= width; sx += 8) {
    const worldX = frame.cam.x + (sx - frame.cam.focus * width) / frame.cam.zoom;
    const water = waterAt(frame.cond, frame.time * harmonic, worldX);
    const point = worldToScreen(worldX, water.y, frame.cam, frame.width, frame.height);
    plot(point.x, point.y, first);
    first = false;
  }
}

function drawShimmer(ctx: CanvasRenderingContext2D, frame: RenderFrame, waterY: number): void {
  const { width, height, time, cond } = frame;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, waterY - 8, width, height - waterY + 8);
  ctx.clip();
  const drift = (time * 18 + cond.windKmh * 4) % 80;
  ctx.strokeStyle = 'rgba(234, 246, 242, 0.28)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 7; i++) {
    const y = waterY + 24 + i * ((height - waterY) / 8);
    ctx.beginPath();
    ctx.moveTo(-40 + drift, y);
    ctx.lineTo(width * 0.42 + drift * 0.3, y);
    ctx.stroke();
  }
  const sunX = width * 0.76;
  ctx.strokeStyle = 'rgba(251, 238, 220, 0.45)';
  for (let i = 0; i < 5; i++) {
    const y = waterY + 16 + i * 22;
    const half = 18 + i * 6;
    ctx.beginPath();
    ctx.moveTo(sunX - half, y);
    ctx.lineTo(sunX + half * 0.4, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTargets(ctx: CanvasRenderingContext2D, frame: RenderFrame): void {
  for (const target of frame.cond.targets) {
    const surface = waterAt(frame.cond, frame.time, target.x).y;
    const bob = Math.sin(frame.time * 1.6 + target.bob) * 0.04;
    const point = worldToScreen(target.x, surface + bob, frame.cam, frame.width, frame.height);
    ctx.save();
    ctx.globalAlpha = target.hit ? 0.35 : 1;
    ctx.translate(point.x, point.y + (target.hit ? 6 : 0));
    if (target.kind === 'duck') drawDuck(ctx, frame.time + target.bob);
    else if (target.kind === 'lily') drawLily(ctx);
    else drawBuoy(ctx, frame.time + target.bob);
    ctx.restore();
  }
}

function drawDuck(ctx: CanvasRenderingContext2D, time: number): void {
  ctx.fillStyle = palette.cream;
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(0, -2, 11, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(8, -7, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = palette.mustard;
  ctx.beginPath();
  ctx.moveTo(11, -7);
  ctx.lineTo(17, -6 + Math.sin(time * 3) * 0.4);
  ctx.lineTo(11, -4);
  ctx.fill();
  ctx.fillStyle = palette.ink;
  ctx.beginPath();
  ctx.arc(9.4, -8, 0.8, 0, Math.PI * 2);
  ctx.fill();
}

function drawBuoy(ctx: CanvasRenderingContext2D, time: number): void {
  ctx.fillStyle = palette.mustard;
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, -6 + Math.sin(time) * 0.5, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = palette.sun;
  ctx.fillRect(-7, -7, 14, 2.4);
}

function drawLily(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = palette.foam;
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(0, 0, 16, 7, 0, 0.3, Math.PI * 2 - 0.4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = palette.mustard;
  ctx.beginPath();
  ctx.arc(2, -1, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = palette.sun;
  ctx.beginPath();
  ctx.arc(2, -1, 1.1, 0, Math.PI * 2);
  ctx.fill();
}

function drawPastTrails(ctx: CanvasRenderingContext2D, frame: RenderFrame): void {
  for (const past of frame.past) drawTrail(ctx, frame, past.run.trail, past.color, 2.2, 0.85);
}

function drawLiveTrail(ctx: CanvasRenderingContext2D, frame: RenderFrame): void {
  if (frame.trail.length > 1) drawTrail(ctx, frame, frame.trail, frame.trailColor, 2.4, 0.95);
}

function drawTrail(
  ctx: CanvasRenderingContext2D,
  frame: RenderFrame,
  points: TrailPoint[],
  color: string,
  width: number,
  alpha: number,
): void {
  if (points.length < 2) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  points.forEach((point, index) => {
    const screen = worldToScreen(point.x, point.y, frame.cam, frame.width, frame.height);
    if (index === 0) ctx.moveTo(screen.x, screen.y);
    else ctx.lineTo(screen.x, screen.y);
  });
  ctx.stroke();
  ctx.restore();
}

function drawSavedRipples(ctx: CanvasRenderingContext2D, frame: RenderFrame): void {
  for (const past of frame.past) {
    for (const ripple of past.run.ripples) {
      const screen = worldToScreen(ripple.x, ripple.y, frame.cam, frame.width, frame.height);
      ctx.strokeStyle = ripple.clean ? palette.mustard : 'rgba(234, 246, 242, 0.7)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(screen.x, screen.y, 10, 3.6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

function drawLiveRipples(ctx: CanvasRenderingContext2D, frame: RenderFrame): void {
  for (const ripple of frame.ripples) {
    if (ripple.age <= 0) continue;
    const t = clamp(ripple.age / ripple.maxAge, 0, 1);
    const screen = worldToScreen(ripple.x, ripple.y, frame.cam, frame.width, frame.height);
    const rx = ripple.maxR * t * frame.cam.zoom;
    ctx.save();
    ctx.globalAlpha = (1 - t) * 0.85;
    ctx.strokeStyle = ripple.clean ? palette.mustard : palette.foam;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(screen.x, screen.y, Math.max(2, rx), Math.max(1.2, rx * 0.3), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawParticles(ctx: CanvasRenderingContext2D, frame: RenderFrame): void {
  for (const particle of frame.particles) {
    const screen = worldToScreen(particle.x, particle.y, frame.cam, frame.width, frame.height);
    const alpha = clamp(particle.life / particle.max, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    if (particle.kind === 'bubble') {
      ctx.strokeStyle = palette.foam;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, particle.r, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = particle.clean ? palette.mustard : palette.foam;
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, particle.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawShadow(
  ctx: CanvasRenderingContext2D,
  frame: RenderFrame,
  stoneScreen: { x: number; y: number },
): void {
  const surface = waterAt(frame.cond, frame.time, frame.stone.x).y;
  const onWater = worldToScreen(frame.stone.x, surface, frame.cam, frame.width, frame.height);
  const height = Math.max(0, frame.stone.y - surface);
  const scale = clamp(1 - height * 0.28, 0.25, 1);
  ctx.save();
  ctx.globalAlpha = 0.22 * scale;
  ctx.fillStyle = palette.ink;
  ctx.beginPath();
  ctx.ellipse(onWater.x, onWater.y + 3, 16 * scale, 4.5 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  void stoneScreen;
}

function drawShore(
  ctx: CanvasRenderingContext2D,
  frame: RenderFrame,
  stoneScreen: { x: number; y: number },
  waterY: number,
): void {
  const rest = worldToScreen(frame.stone.x, frame.stone.y, frame.cam, frame.width, frame.height);
  const anchor = frame.phase === 'aim' ? rest : worldToScreen(0.42, 0.46, frame.cam, frame.width, frame.height);
  if (anchor.x > frame.width * 0.55) return;
  const crestX = anchor.x;
  const crestY = Math.min(anchor.y + 12, waterY + 6);
  const { width, height } = frame;
  void stoneScreen;

  ctx.beginPath();
  ctx.moveTo(-30, height + 30);
  ctx.lineTo(-30, crestY + 36);
  ctx.quadraticCurveTo(crestX - 90, crestY + 54, crestX - 8, crestY + 4);
  ctx.quadraticCurveTo(crestX + 36, crestY - 22, crestX + 86, crestY + 18);
  ctx.quadraticCurveTo(crestX + 150, waterY + 10, crestX + 170, height + 30);
  ctx.closePath();
  ctx.fillStyle = palette.peach;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(crestX - 70, crestY + 28);
  ctx.quadraticCurveTo(crestX - 10, crestY - 18, crestX + 48, crestY + 10);
  ctx.quadraticCurveTo(crestX + 10, crestY + 36, crestX - 70, crestY + 28);
  ctx.fillStyle = palette.cream;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-30, height + 30);
  ctx.lineTo(-30, crestY + 36);
  ctx.quadraticCurveTo(crestX - 90, crestY + 54, crestX - 8, crestY + 4);
  ctx.quadraticCurveTo(crestX + 36, crestY - 22, crestX + 86, crestY + 18);
  ctx.quadraticCurveTo(crestX + 150, waterY + 10, crestX + 170, height + 30);
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 2.25;
  ctx.stroke();

  ctx.fillStyle = palette.stone;
  ctx.beginPath();
  ctx.ellipse(crestX - 36, crestY + 26, 8, 4, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(crestX + 24, crestY + 22, 5, 3, 0.3, 0, Math.PI * 2);
  ctx.fill();

  if (crestX < width * 0.4) {
    drawReeds(ctx, 80, crestY + 8, frame.time, 0, false);
    // A small near cluster, drawn in local space by reusing distant reeds at a fake width.
    ctx.save();
    ctx.translate(crestX - 78, 8);
    reedClump(ctx, frame.time);
    ctx.restore();
  }
}

function reedClump(ctx: CanvasRenderingContext2D, time: number): void {
  for (let i = 0; i < 5; i++) {
    const x = i * 8;
    const h = 22 + (i % 3) * 10;
    const sway = Math.sin(time * 1.5 + i) * 5;
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.quadraticCurveTo(x + sway, -h * 0.6, x + sway * 0.3, -h);
    ctx.stroke();
    ctx.fillStyle = palette.mustard;
    ctx.beginPath();
    ctx.ellipse(x + sway * 0.3, -h, 2, 5, 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawStone(
  ctx: CanvasRenderingContext2D,
  frame: RenderFrame,
  stoneScreen: { x: number; y: number },
): void {
  let x = stoneScreen.x;
  let y = stoneScreen.y;
  if (frame.pullVisual && frame.aim.active) {
    x += frame.aim.pullX * 0.12;
    y += frame.aim.pullY * 0.12;
  }
  const len = clamp(frame.cam.zoom * 0.48, 24, 40);
  const thick = len * 0.36;
  const wobble = Math.sin(frame.stone.phase * 0.12) * 0.16;
  const tilt = Math.atan2(frame.stone.vy, Math.max(0.2, frame.stone.vx)) * 0.22 + wobble;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(frame.phase === 'aim' ? -0.15 : tilt);
  ctx.globalAlpha = frame.stoneAlpha;
  ctx.fillStyle = palette.stone;
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.ellipse(0, 0, len / 2, thick / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(251, 238, 220, 0.9)';
  ctx.beginPath();
  ctx.ellipse(-len * 0.12, -thick * 0.14, len * 0.16, thick * 0.16, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (frame.aim.active) {
    const sweep = clamp(frame.aim.spin / 48, 0.4, 1.6);
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = palette.mustard;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, len * 0.72, -sweep, sweep * 0.2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawAim(
  ctx: CanvasRenderingContext2D,
  frame: RenderFrame,
  stoneScreen: { x: number; y: number },
): void {
  const color =
    frame.aim.outcome === 'sink' ? palette.sun : frame.aim.outcome === 'skip' ? palette.mustard : palette.ink;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([2, 6]);
  ctx.beginPath();
  ctx.moveTo(stoneScreen.x, stoneScreen.y);
  ctx.lineTo(stoneScreen.x + frame.aim.pullX, stoneScreen.y + frame.aim.pullY);
  ctx.stroke();
  ctx.setLineDash([]);
  let lastX = -999;
  let lastY = -999;
  for (const point of frame.aim.predicted) {
    const screen = worldToScreen(point.x, point.y, frame.cam, frame.width, frame.height);
    if (Math.hypot(screen.x - lastX, screen.y - lastY) < 14) continue;
    lastX = screen.x;
    lastY = screen.y;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(screen.x, screen.y, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPops(ctx: CanvasRenderingContext2D, frame: RenderFrame): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.font = `700 22px ${fontDisplay}`;
  for (const pop of frame.pops) {
    const screen = worldToScreen(pop.x, pop.y, frame.cam, frame.width, frame.height);
    const alpha = clamp(pop.life / pop.max, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 5;
    ctx.strokeStyle = palette.cream;
    ctx.strokeText(pop.text, screen.x, screen.y);
    ctx.fillStyle = palette.mustard;
    ctx.fillText(pop.text, screen.x, screen.y);
    ctx.restore();
  }
}

function drawBirds(ctx: CanvasRenderingContext2D, width: number, waterY: number, time: number): void {
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const x = ((time * 18 + i * 220) % (width + 80)) - 40;
    const y = waterY * 0.22 + i * 16 + Math.sin(time * 2 + i) * 4;
    const flap = Math.sin(time * 6 + i) * 3;
    ctx.beginPath();
    ctx.moveTo(x - 7, y);
    ctx.quadraticCurveTo(x - 3, y - 4 - flap, x, y);
    ctx.quadraticCurveTo(x + 3, y - 4 - flap, x + 7, y);
    ctx.stroke();
  }
}

function drawGrain(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  let pattern = grains.get(ctx);
  if (pattern === undefined) {
    pattern = makeGrain(ctx);
    grains.set(ctx, pattern);
  }
  if (!pattern) return;
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

function makeGrain(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const canvas = document.createElement('canvas');
  canvas.width = 140;
  canvas.height = 140;
  const grain = canvas.getContext('2d');
  if (!grain) return null;
  const image = grain.createImageData(140, 140);
  for (let i = 0; i < image.data.length; i += 4) {
    const shade = 150 + Math.random() * 90;
    image.data[i] = shade;
    image.data[i + 1] = shade - 10;
    image.data[i + 2] = shade - 24;
    image.data[i + 3] = Math.random() < 0.5 ? 16 + Math.random() * 26 : 0;
  }
  grain.putImageData(image, 0, 0);
  return ctx.createPattern(canvas, 'repeat');
}

export function trailColorFor(index: number): string {
  return trailColors[index] ?? palette.ink;
}
