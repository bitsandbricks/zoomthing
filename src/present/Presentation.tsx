import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Framing } from '../layout/imageGesture';
import type { Deck } from '../model/types';
import { ScaledSlide } from '../render/ScaledSlide';
import {
  TRANSITION_MS,
  canTransition,
  framingsDiffer,
  interpolateFraming,
  storedFramings,
} from './transition';
import './Presentation.css';

interface TransitionState {
  toIndex: number;
  from: Framing[];
  to: Framing[];
}

export function Presentation(props: {
  deck: Deck;
  assetUrls: Record<string, string>;
  filteredUrls: Record<string, string>;
  onExit: () => void;
}) {
  const { deck, assetUrls, filteredUrls, onExit } = props;
  const { t } = useTranslation();
  const rootRef = useRef<HTMLDivElement>(null);
  const wasFullscreenRef = useRef(false);
  const [index, setIndex] = useState(0);
  const [liveFraming, setLiveFraming] = useState<Record<number, Framing>>({});
  const [transition, setTransition] = useState<TransitionState | null>(null);
  const [progress, setProgress] = useState(0);

  // Fullscreen on entry (best-effort: still presents windowed if denied).
  useEffect(() => {
    rootRef.current?.requestFullscreen?.().catch(() => undefined);
  }, []);

  // Leaving fullscreen with Esc also leaves the presentation.
  useEffect(() => {
    const onChange = () => {
      if (document.fullscreenElement) {
        wasFullscreenRef.current = true;
      } else if (wasFullscreenRef.current) {
        wasFullscreenRef.current = false;
        onExit();
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [onExit]);

  // Transition animation loop.
  useEffect(() => {
    if (!transition) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / TRANSITION_MS);
      setProgress(p);
      if (p < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        setIndex(transition.toIndex);
        setTransition(null);
        setProgress(0);
        setLiveFraming({});
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [transition]);

  const navigate = (dir: 1 | -1) => {
    if (transition) return;
    const target = index + dir;
    if (target < 0 || target >= deck.slides.length) return;
    const current = deck.slides[index]!;
    const next = deck.slides[target]!;
    const from = storedFramings(current).map((f, i) => liveFraming[i] ?? f);
    const to = storedFramings(next);
    if (canTransition(current, next) && framingsDiffer(from, to)) {
      setTransition({ toIndex: target, from, to });
      setProgress(0);
    } else {
      setIndex(target);
      setLiveFraming({});
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      switch (e.key) {
        case 'Escape':
          onExit();
          break;
        case 'ArrowRight':
        case 'ArrowDown':
        case 'PageDown':
          e.preventDefault();
          navigate(1);
          break;
        case 'ArrowLeft':
        case 'ArrowUp':
        case 'PageUp':
          e.preventDefault();
          navigate(-1);
          break;
        case ' ':
          e.preventDefault();
          navigate(1);
          break;
        case '0':
          // Restore the stored framing of this slide (live zoom is discarded).
          if (!transition) setLiveFraming({});
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const displayIndex = transition ? transition.toIndex : index;
  const displaySlide = deck.slides[displayIndex]!;
  const displayFraming = useMemo<Record<number, Framing>>(() => {
    if (!transition) return liveFraming;
    const out: Record<number, Framing> = {};
    transition.from.forEach((f, i) => {
      out[i] = interpolateFraming(f, transition.to[i]!, progress);
    });
    return out;
  }, [transition, progress, liveFraming]);

  return (
    <div ref={rootRef} className="zt-present" data-slide-index={displayIndex}>
      <ScaledSlide
        deck={deck}
        slide={displaySlide}
        assetUrls={assetUrls}
        filteredUrls={filteredUrls}
        presentInteractive={!transition}
        liveFraming={displayFraming}
        onLiveFramingChange={(i, framing) => {
          if (transition) return;
          setLiveFraming((prev) => ({ ...prev, [i]: framing }));
        }}
      />
      <button
        type="button"
        className="zt-present-exit"
        onClick={onExit}
        title={t('present.exitHint')}
        aria-label={t('present.exit')}
      >
        ×
      </button>
    </div>
  );
}
