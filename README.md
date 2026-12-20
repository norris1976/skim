# SKIM

The daily skip. Flick a flat stone across a dawn lake. Same wind and chop for everyone, three stones a day.

## Play

```bash
npm install
npm run dev
```

Open the lake and drag back from the stone — or from anywhere on the lower half of the screen — then release. Drag length is power, drag angle is the launch angle, and the dotted arc is the first moment of flight. On a keyboard, hold Space to charge, aim with the arrow keys, and release Space to throw.

- **Daily** uses the UTC date as the seed. Day 1 is 2026-12-20. Everyone shares the wind, the chop, and the targets. `?d=12` replays that day's lake.
- **Practice** is unlimited, with a fresh lake each throw.
- A shallow hit under about 12° is a clean skip and builds a combo up to x3. Ducks and buoys are worth 25 points. Lily pads grant a bonus skip.
- Leaving mid-throw spends that daily stone, so the official run stays one per day. Streak and personal best live in `localStorage`.

## Share

After the third stone, SKIM prints a 1080×1350 postcard and a spoiler-free line for each throw: `〰` skip, `💫` clean skip, `🦆` target, `🫧` sink. Share uses the device share sheet when it can attach the PNG, and falls back to copy and download.

## Deploy

Static Vite build. On Vercel, import this GitHub repository. Framework preset Vite, output directory `dist`. `npm run build` typechecks, then emits `dist`.
