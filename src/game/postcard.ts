import { mulberry32 } from './rng';
import { waterAt } from './physics';
import { fontDisplay, fontUi, palette, trailColors } from './theme';
import type { Conditions, StoneRun } from './types';

export interface PostcardInput {
  dayNumber: number;
  skips: number;
  metres: number;
  rank: string;
  runs: readonly StoneRun[];
  cond: Conditions;
  replay: boolean;
}

export async function renderPostcard(input: PostcardInput): Promise<HTMLCanvasElement> {
  try {
    await Promise.all([
      document.fonts.load(`700 120px ${fontDisplay}`),
      document.fonts.load(`500 32px ${fontUi}`),
    ]);
  } catch {
    // Fall back to whatever faces the canvas already has.
  }
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  drawPostcard(ctx, input);
  return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('postcard'))), 'image/png');
  });
}

function drawPostcard(ctx: CanvasRenderingContext2D, input: PostcardInput): void {
  const { width, height } = ctx.canvas;
  const horizon = 790;

  const sky = ctx.createLinearGradient(0, 0, 0, horizon + 40);
  sky.addColorStop(0, palette.skyTop);
  sky.addColorStop(1, palette.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  const sunX = 760;
  const sunY = 250;
  ctx.fillStyle = 'rgba(233, 180, 76, 0.9)';
  ctx.beginPath();
  ctx.arc(sunX + 10, sunY + 8, 92, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = palette.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 92, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = palette.ink;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(sunX, sunY, 112, 0, Math.PI * 2);
  ctx.strokeStyle = palette.mustard;
  ctx.lineWidth = 3;
  ctx.stroke();

  drawPosterHills(ctx, width, horizon);
  drawPosterWater(ctx, width, height, horizon, input);

  ctx.fillStyle = palette.ink;
  ctx.font = `700 92px ${fontDisplay}`;
  ctx.textBaseline = 'top';
  ctx.fillText('SKIM', 72, 78);
  ctx.font = `500 28px ${fontUi}`;
  ctx.fillText('the daily skip', 78, 180);

  ctx.textAlign = 'right';
  ctx.font = `600 26px ${fontUi}`;
  ctx.fillText(input.replay ? 'REPLAY' : 'DAILY', width - 72, 86);
  ctx.font = `700 54px ${fontDisplay}`;
  ctx.fillText(`#${input.dayNumber}`, width - 72, 118);
  ctx.textAlign = 'left';

  ctx.textAlign = 'center';
  ctx.font = `700 168px ${fontDisplay}`;
  ctx.fillStyle = palette.ink;
  ctx.fillText(String(input.skips), width / 2, 300);
  ctx.font = `600 28px ${fontUi}`;
  ctx.fillText('SKIPS', width / 2, 470);

  ctx.font = `700 54px ${fontDisplay}`;
  ctx.fillStyle = palette.sun;
  ctx.fillText(input.rank, width / 2, 530);
  ctx.font = `600 36px ${fontUi}`;
  ctx.fillStyle = palette.ink;
  ctx.fillText(`${input.metres} m`, width / 2, 590);
  ctx.textAlign = 'left';

  ctx.font = `500 24px ${fontUi}`;
  ctx.fillStyle = palette.foam;
  ctx.fillText('same lake for everyone', 72, height - 72);

  stamp(ctx, width);

  const grainRand = mulberry32(input.dayNumber * 997 + input.skips);
  ctx.save();
  ctx.globalAlpha = 0.14;
  for (let i = 0; i < 1800; i++) {
    const x = grainRand() * width;
    const y = grainRand() * height;
    ctx.fillStyle = grainRand() > 0.5 ? '#1B2A2F' : '#FBEEDC';
    ctx.fillRect(x, y, 1.4, 1.4);
  }
  ctx.restore();

  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 8;
  ctx.strokeRect(28, 28, width - 56, height - 56);
}

function drawPosterHills(ctx: CanvasRenderingContext2D, width: number, horizon: number): void {
  ctx.fillStyle = '#F0B89A';
  ctx.beginPath();
  ctx.moveTo(0, horizon);
  ctx.quadraticCurveTo(180, horizon - 150, 360, horizon - 40);
  ctx.quadraticCurveTo(560, horizon - 190, 780, horizon - 70);
  ctx.quadraticCurveTo(940, horizon - 150, width, horizon - 30);
  ctx.lineTo(width, horizon + 8);
  ctx.lineTo(0, horizon + 8);
  ctx.fill();

  ctx.fillStyle = '#1C5962';
  ctx.beginPath();
  ctx.moveTo(0, horizon + 4);
  ctx.quadraticCurveTo(140, horizon - 70, 280, horizon + 6);
  ctx.quadraticCurveTo(460, horizon - 120, 680, horizon + 8);
  ctx.quadraticCurveTo(860, horizon - 80, width, horizon - 10);
  ctx.lineTo(width, horizon + 16);
  ctx.lineTo(0, horizon + 16);
  ctx.fill();
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 3;
  ctx.stroke();
}

function drawPosterWater(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  horizon: number,
  input: PostcardInput,
): void {
  const water = ctx.createLinearGradient(0, horizon, 0, height);
  water.addColorStop(0, palette.water);
  water.addColorStop(1, palette.waterDeep);
  ctx.fillStyle = water;
  ctx.fillRect(0, horizon, width, height - horizon);

  ctx.strokeStyle = palette.foam;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let x = 0; x <= width; x += 8) {
    const world = (x / width) * 36;
    const y = horizon + 18 + waterAt(input.cond, 2.2, world).y * 70;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  let maxX = 12;
  for (const run of input.runs) maxX = Math.max(maxX, run.sinkX, run.metres + 1);
  const left = 96;
  const right = width - 96;
  const mapX = (worldX: number) => left + (worldX / maxX) * (right - left);

  input.runs.forEach((run, index) => {
    const color = trailColors[index] ?? palette.ink;
    const yBase = horizon + 150 + index * 46;
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    const points = run.trail.length > 0 ? run.trail : [{ x: 0.4, y: 0.4 }, { x: Math.max(run.sinkX, 0.4), y: 0 }];
    let drawing = false;
    for (const point of points) {
      if (point.y < -0.2) {
        drawing = false;
        continue;
      }
      const x = mapX(Math.max(0, point.x));
      const y = yBase - Math.min(point.y, 2.1) * 32;
      if (!drawing) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      drawing = true;
    }
    ctx.stroke();

    for (const ripple of run.ripples) {
      ctx.strokeStyle = ripple.clean ? palette.mustard : palette.foam;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(mapX(ripple.x), yBase + 8, 16, 6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  });

  ctx.font = `500 22px ${fontUi}`;
  ctx.textAlign = 'right';
  ctx.fillStyle = palette.foam;
  ctx.fillText('three stones', width - 72, height - 72);
  ctx.textAlign = 'left';
}

function stamp(ctx: CanvasRenderingContext2D, width: number): void {
  ctx.save();
  ctx.translate(width - 210, 560);
  ctx.rotate(-0.14);
  ctx.strokeStyle = palette.mustard;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 52, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = palette.mustard;
  ctx.font = `600 16px ${fontUi}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DAWN', 0, -8);
  ctx.fillText('LAKE', 0, 12);
  ctx.restore();
}
