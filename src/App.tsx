import { useEffect, useRef } from 'react';
import { Editor } from './editor/Editor';
import { FixtureStage } from './editor/FixtureStage';
import { useEditorStore } from './editor/store';
import { saveDeck } from './storage/db';
import type { Theme, Voice } from './model/types';

export default function App() {
  const params = new URLSearchParams(window.location.search);

  if (params.get('fixture') === 'templates') {
    const theme: Theme = params.get('theme') === 'light' ? 'light' : 'dark';
    const voiceParam = params.get('voice');
    const voice: Voice =
      voiceParam === 'instrument' || voiceParam === 'grotesk' ? voiceParam : 'syne';
    return <FixtureStage theme={theme} voice={voice} slideKey={params.get('slide')} />;
  }

  return <EditorApp />;
}

function EditorApp() {
  const ready = useEditorStore((s) => s.ready);
  const deck = useEditorStore((s) => s.deck);
  const initRef = useRef(false);

  useEffect(() => {
    if (initRef.current) return;
    initRef.current = true;
    void useEditorStore.getState().init();
  }, []);

  // Debounced autosave to IndexedDB.
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      void saveDeck(deck).catch(() => undefined);
    }, 600);
    return () => clearTimeout(t);
  }, [deck, ready]);

  return <Editor />;
}
