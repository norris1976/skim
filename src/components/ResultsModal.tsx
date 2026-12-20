import { useEffect, useRef } from 'react';
import type { ResultView } from '../game/types';

interface ResultsModalProps {
  result: ResultView;
  previewUrl: string | null;
  note: string | null;
  onShare: () => void;
  onCopy: () => void;
  onDownload: () => void;
  onPractice: () => void;
  onClose: () => void;
}

export function ResultsModal({
  result,
  previewUrl,
  note,
  onShare,
  onCopy,
  onDownload,
  onPractice,
  onClose,
}: ResultsModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="overlay">
      <div
        className="card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="skim-rank"
        tabIndex={-1}
        ref={dialogRef}
        data-testid="results"
      >
        <div className="card-head">
          <p className="kicker">{result.replay ? 'Replay' : 'Daily'} · SKIM #{result.dayNumber}</p>
          <p className="stamp">{result.rank}</p>
        </div>
        <h2 className="rank" id="skim-rank">
          {result.rank}
        </h2>
        <div className="stats">
          <div className="stat">
            <b>{result.skips}</b>
            <span>skips</span>
          </div>
          <div className="stat">
            <b>{result.metres}</b>
            <span>metres</span>
          </div>
          <div className="stat">
            <b>{result.points}</b>
            <span>points</span>
          </div>
        </div>
        <p className="meta">
          {result.streak > 0 ? `${result.streak}-day streak` : 'Streak starts today'}
          {' · '}
          Best {result.bestScore} pts
          {result.furthest > 0 ? ` · Furthest stone ${result.furthest} m` : ''}
        </p>
        {result.isNewBest ? <p className="best">New personal best</p> : null}
        {note ? <p className="note">{note}</p> : null}
        <div className="actions">
          <button type="button" className="primary" onClick={onShare}>
            Share
          </button>
          <button type="button" className="ghost" onClick={onCopy}>
            Copy text
          </button>
          <button type="button" className="ghost" onClick={onDownload}>
            Download postcard
          </button>
        </div>
        {result.nextRank && result.skipsToNext !== null ? (
          <p className="next">
            Next: {result.nextRank} in {result.skipsToNext} skips
          </p>
        ) : (
          <p className="next">The lake knows your name.</p>
        )}
        <ol className="stones">
          {result.perStone.map((stone, index) => (
            <li key={index}>
              <span>Stone {index + 1}</span>
              <span>
                {stone.skips} skips · {stone.metres} m · {stone.points} pts
              </span>
            </li>
          ))}
        </ol>
        <pre className="emoji">{result.shareText}</pre>
        {previewUrl ? (
          <img className="preview" src={previewUrl} alt="Postcard of today's skips across the dawn lake" />
        ) : (
          <div className="preview pending">Printing postcard…</div>
        )}
        <div className="secondary">
          <button type="button" className="ghost" data-testid="practice-from-results" onClick={onPractice}>
            Throw in practice
          </button>
          <button type="button" className="texty" onClick={onClose}>
            View the lake
          </button>
        </div>
      </div>
    </div>
  );
}
