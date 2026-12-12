import { useEffect, useState } from 'react';
import { createTestDeck, fixtureSlideIndex } from '../fixtures/testDeck';
import type { Theme, Voice } from '../model/types';
import { ScaledSlide } from '../render/ScaledSlide';
import type { FixtureDeck } from '../fixtures/testDeck';

/** Test harness view (not a product mode): one fixture slide filling the window. Used by the M1 captures. */
export function FixtureStage(props: { theme: Theme; voice: Voice; slideKey: string | null }) {
  const [fixture, setFixture] = useState<FixtureDeck | null>(null);
  useEffect(() => {
    let cancelled = false;
    void createTestDeck({ theme: props.theme, voice: props.voice }).then((f) => {
      if (!cancelled) setFixture(f);
    });
    return () => {
      cancelled = true;
    };
  }, [props.theme, props.voice]);

  if (!fixture) return <div style={{ height: '100vh', background: '#111111' }} />;
  const { deck, synthetic } = fixture;
  const slide = deck.slides[fixtureSlideIndex(deck.slides, props.slideKey)]!;
  return (
    <div style={{ height: '100vh', background: '#111111' }}>
      <ScaledSlide deck={deck} slide={slide} assetUrls={synthetic.urls} />
    </div>
  );
}
