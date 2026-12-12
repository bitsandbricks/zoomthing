import { useEffect, useState } from 'react';
import { MONO_FAMILY, MONO_WEIGHT, VOICES } from '../design/voices';
import type { Voice } from '../model/types';

/** Explicitly load every face the design system can use, so canvas measurement matches rendering. */
export async function ensureFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  const loads = Promise.all(
    (Object.keys(VOICES) as Voice[]).flatMap((v) => [
      document.fonts.load(`${VOICES[v].displayWeight} 64px ${VOICES[v].displayFamily}`),
      document.fonts.load(`${VOICES[v].textWeight} 36px ${VOICES[v].textFamily}`),
    ]),
  );
  const mono = document.fonts.load(`${MONO_WEIGHT} 36px ${MONO_FAMILY}`);
  const ui = Promise.all([400, 500, 600].map((w) => document.fonts.load(`${w} 16px 'Manrope', sans-serif`)));
  await Promise.allSettled([loads, mono, ui, document.fonts.ready]);
}

export function useFontsReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void ensureFontsLoaded().then(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return ready;
}
