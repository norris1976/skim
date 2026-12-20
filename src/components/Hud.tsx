import type { HudState } from '../game/types';

interface HudProps {
  hud: HudState;
  onMode: (mode: 'daily' | 'practice') => void;
  onMute: () => void;
  onResults: () => void;
}

export function Hud({ hud, onMode, onMute, onResults }: HudProps) {
  const speed = Math.abs(Math.round(hud.windKmh));
  const windName = speed < 2 ? 'Calm' : hud.windKmh >= 0 ? 'Tailwind' : 'Headwind';
  const showCount = hud.skips > 0 || hud.stonesDone > 0 || hud.phase === 'reveal' || hud.phase === 'overview';
  const dayLabel = hud.replay ? `Replay · Day ${hud.dayNumber}` : `Day ${hud.dayNumber}`;

  return (
    <div className="hud" data-testid="hud" data-phase={hud.phase} data-skips={hud.skips} data-score={hud.score} data-metres={hud.metres}>
      <div>
        <header className="top">
          <div className="brand">
            <h1 className="logo">SKIM</h1>
            <p className="tagline">the daily skip</p>
            <p className="dayline">
              {dayLabel}
              {hud.streak > 0 ? ` · ${hud.streak}-day streak` : ''}
            </p>
          </div>
          <div className="controls">
            {hud.dailyComplete && !hud.showResults && hud.mode === 'daily' ? (
              <button type="button" className="results-btn" onClick={onResults}>
                Results
              </button>
            ) : null}
            <button
              type="button"
              className="icon-btn"
              aria-pressed={hud.muted}
              aria-label={hud.muted ? 'Unmute sound' : 'Mute sound'}
              onClick={onMute}
            >
              {hud.muted ? <MutedIcon /> : <SoundIcon />}
            </button>
            <div className="mode" role="group" aria-label="Mode">
              <button
                type="button"
                data-testid="mode-daily"
                aria-pressed={hud.mode === 'daily'}
                disabled={!hud.canToggleMode && hud.mode !== 'daily'}
                onClick={() => onMode('daily')}
              >
                Daily
              </button>
              <button
                type="button"
                data-testid="mode-practice"
                aria-pressed={hud.mode === 'practice'}
                disabled={!hud.canToggleMode && hud.mode !== 'practice'}
                onClick={() => onMode('practice')}
              >
                Practice
              </button>
            </div>
          </div>
        </header>
        <div className="wind" aria-label={`${windName} ${speed} kilometres per hour`}>
          <span className="arrow-rot" style={{ transform: `rotate(${hud.windKmh >= 0 ? 0 : 180}deg)` }}>
            <span className={hud.gusting ? 'arrow gusting' : 'arrow'} aria-hidden="true">
              →
            </span>
          </span>
          <span>
            {windName} {speed} km/h
          </span>
          {hud.gusting ? <span className="gust">Gusting</span> : null}
        </div>
        {hud.mode === 'daily' ? (
          <div className="pips" aria-label={`Stone ${Math.min(hud.stoneIndex + 1, 3)} of 3`}>
            {[0, 1, 2].map((index) => {
              const used = index < hud.stonesDone;
              const now = !used && index === hud.stoneIndex && !hud.dailyComplete;
              return <span key={index} className={used ? 'used' : now ? 'now' : ''} />;
            })}
            <span className="pip-label">3 stones</span>
          </div>
        ) : (
          <p className="pip-label">Unlimited throws</p>
        )}
        {showCount ? (
          <div className="hero" aria-hidden="true">
            <strong>{hud.skips}</strong>
            <em>{hud.skips === 1 ? 'skip' : 'skips'}</em>
            <p className="scoreline">
              {hud.score} pts · {hud.metres} m
            </p>
            {hud.multiplier > 1 ? <div className="mult">x{hud.multiplier}</div> : null}
          </div>
        ) : null}
      </div>
      <div className="lower">
        {hud.banner ? <p className="banner">{hud.banner}</p> : null}
        {hud.showHint ? <p className="hint">{hud.hint}</p> : null}
      </div>
      <p className="sr-only" aria-live="polite">
        {hud.phase === 'overview' && hud.result
          ? `Daily complete. ${hud.result.skips} skips, ${hud.result.metres} metres, ${hud.result.points} points. ${hud.result.rank}.`
          : ''}
      </p>
    </div>
  );
}

function SoundIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path d="M3 7h3l4-3v10l-4-3H3V7z" fill="#1B2A2F" />
      <path d="M12 6.5c.8.8 1.2 1.6 1.2 2.5S12.8 10.7 12 11.5" fill="none" stroke="#1B2A2F" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function MutedIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path d="M3 7h3l4-3v10l-4-3H3V7z" fill="#1B2A2F" />
      <path d="M12 7l4 4M16 7l-4 4" fill="none" stroke="#1B2A2F" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
