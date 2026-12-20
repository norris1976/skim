import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Hud } from './components/Hud';
import { ResultsModal } from './components/ResultsModal';
import { SkimGame } from './game/engine';
import type { HudState } from './game/types';

export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<SkimGame | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const game = new SkimGame(canvas, setHud);
    gameRef.current = game;
    game.start();
    return () => {
      game.destroy();
      if (gameRef.current === game) gameRef.current = null;
    };
  }, []);

  const shareKey = hud?.result?.shareText ?? '';
  const showResults = Boolean(hud?.showResults && hud.result);

  useEffect(() => {
    if (!showResults) return;
    const game = gameRef.current;
    if (!game) return;
    let cancel = false;
    setPreview(null);
    void game.postcardDataUrl().then((url) => {
      if (!cancel) setPreview(url);
    }).catch(() => {
      if (!cancel) setPreview(null);
    });
    return () => {
      cancel = true;
    };
  }, [showResults, shareKey]);

  const onMode = useCallback((mode: 'daily' | 'practice') => {
    gameRef.current?.setMode(mode);
  }, []);

  const onMute = useCallback(() => {
    gameRef.current?.toggleMute();
  }, []);

  const onResults = useCallback(() => {
    gameRef.current?.openResults();
  }, []);

  const onClose = useCallback(() => {
    setNote(null);
    gameRef.current?.dismissResults();
  }, []);

  const onPractice = useCallback(() => {
    setNote(null);
    gameRef.current?.setMode('practice');
  }, []);

  const onShare = useCallback(() => {
    void gameRef.current?.share().then((status) => {
      if (status === 'copied') setNote('Share text copied.');
      else if (status === 'shared') setNote('Shared.');
      else setNote(null);
    });
  }, []);

  const onCopy = useCallback(() => {
    void gameRef.current?.copyText().then((ok) => {
      setNote(ok ? 'Copied.' : 'Select the text above to copy it.');
    });
  }, []);

  const onDownload = useCallback(() => {
    gameRef.current?.downloadPostcard();
  }, []);

  return (
    <div className="app">
      <canvas ref={canvasRef} aria-label="Dawn lake. Drag back on the lower half to skip a stone." />
      {hud ? <Hud hud={hud} onMode={onMode} onMute={onMute} onResults={onResults} /> : null}
      {showResults && hud?.result ? (
        <ResultsModal
          result={hud.result}
          previewUrl={preview}
          note={note}
          onShare={onShare}
          onCopy={onCopy}
          onDownload={onDownload}
          onPractice={onPractice}
          onClose={onClose}
        />
      ) : null}
    </div>
  );
}
