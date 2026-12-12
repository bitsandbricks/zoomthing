import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TEMPLATE_IDS } from '../model/types';
import type { TemplateId, Theme, Voice } from '../model/types';
import { templateDef } from '../design/templates';
import { ScaledSlide } from '../render/ScaledSlide';
import { generateSpikeOdp } from '../export/odp/spike';
import { ingestImage, UnsupportedImageError } from '../images/ingest';
import { saveAssetBlob } from '../storage/db';
import { registerAssetBlob } from '../storage/assetRegistry';
import { useEditorStore } from './store';
import type { ImageAssignment } from './store';
import { useFilteredImageUrls } from './useFilteredImageUrls';
import './Editor.css';

const THEMES: Theme[] = ['dark', 'light'];
const VOICES: Voice[] = ['syne', 'instrument', 'grotesk'];
const ANCHORS = ['top', 'middle', 'bottom'] as const;

async function downloadSpikeOdp(): Promise<void> {
  const blob = await generateSpikeOdp();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'zoomthing-m0-spike.odp';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function Editor() {
  const { t } = useTranslation();
  const deck = useEditorStore((s) => s.deck);
  const selectedSlideId = useEditorStore((s) => s.selectedSlideId);
  const assetUrls = useEditorStore((s) => s.assetUrls);
  const ready = useEditorStore((s) => s.ready);
  const canUndo = useEditorStore((s) => s.past.length > 0);
  const canRedo = useEditorStore((s) => s.future.length > 0);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);
  const [busySlots, setBusySlots] = useState<Record<number, boolean>>({});
  const [imageError, setImageError] = useState<string | null>(null);
  const [hoverSlot, setHoverSlot] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingTargetRef = useRef(-1);
  const filteredUrls = useFilteredImageUrls(deck, assetUrls);

  const slide = deck.slides.find((s) => s.id === selectedSlideId) ?? deck.slides[0];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        useEditorStore.getState().undo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        useEditorStore.getState().redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!imageError) return;
    const timer = setTimeout(() => setImageError(null), 6000);
    return () => clearTimeout(timer);
  }, [imageError]);

  const handleFiles = async (targetSlot: number, files: File[]) => {
    if (!slide) return;
    const st = useEditorStore.getState;
    const imageCount = templateDef(slide.template).boxesForSlide(slide).images.length;
    if (!imageCount) {
      setImageError(t('image.noImageSlot'));
      return;
    }
    let indices: number[];
    if (targetSlot >= 0) {
      indices = Array.from({ length: imageCount - targetSlot }, (_, i) => targetSlot + i);
    } else {
      const empty = Array.from({ length: imageCount }, (_, i) => i).filter((i) => !slide.images[i]);
      const filled = Array.from({ length: imageCount }, (_, i) => i).filter((i) => slide.images[i]);
      indices = [...empty, ...filled];
    }
    indices = indices.slice(0, files.length);
    if (!indices.length) return;

    setBusySlots((prev) => {
      const next = { ...prev };
      for (const i of indices) next[i] = true;
      return next;
    });

    const assignments: ImageAssignment[] = [];
    let unsupported = 0;
    let failed = 0;
    try {
      for (let n = 0; n < indices.length; n++) {
        try {
          const ingested = await ingestImage(files[n]!);
          await saveAssetBlob(ingested.asset.id, ingested.blob).catch(() => undefined);
          const url = registerAssetBlob(ingested.asset.id, ingested.blob);
          assignments.push({ slotIndex: indices[n]!, asset: ingested.asset, url });
        } catch (err) {
          if (err instanceof UnsupportedImageError) unsupported += 1;
          else failed += 1;
        }
      }
      if (assignments.length) st().assignImages(slide.id, assignments);
      if (unsupported) setImageError(t('image.unsupported'));
      else if (failed) setImageError(t('image.failed'));
    } finally {
      setBusySlots((prev) => {
        const next = { ...prev };
        for (const i of indices) delete next[i];
        return next;
      });
    }
  };
  const handleFilesRef = useRef(handleFiles);
  handleFilesRef.current = handleFiles;

  // Paste an image anywhere in the editor (but not into text fields / editable text).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      const files = [...(e.clipboardData?.files ?? [])];
      if (!files.length) return;
      e.preventDefault();
      void handleFilesRef.current(hoverSlot ?? -1, files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [hoverSlot]);

  // Keep the browser from navigating away when files are dropped outside a slide.
  useEffect(() => {
    const prevent = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    window.addEventListener('dragover', prevent);
    window.addEventListener('drop', prevent);
    return () => {
      window.removeEventListener('dragover', prevent);
      window.removeEventListener('drop', prevent);
    };
  }, []);

  const openPicker = (targetSlot: number) => {
    pendingTargetRef.current = targetSlot;
    fileInputRef.current?.click();
  };

  if (!ready || !slide) {
    return <div className="zt-loading">{t('editor.loading')}</div>;
  }

  const st = useEditorStore.getState;

  return (
    <div className="zt-editor">
      <header className="zt-topbar">
        <span className="zt-brand">{t('app.name')}</span>
        <input
          key={deck.id}
          className="zt-title-input"
          defaultValue={deck.title}
          aria-label={t('editor.deckTitle')}
          onBlur={(e) => {
            const v = e.currentTarget.value;
            if (v !== deck.title) st().setDeckTitle(v);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
        <label className="zt-field">
          {t('editor.theme')}
          <select value={deck.theme} onChange={(e) => st().setTheme(e.currentTarget.value as Theme)}>
            {THEMES.map((th) => (
              <option key={th} value={th}>
                {t(`themes.${th}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="zt-field">
          {t('editor.voice')}
          <select value={deck.voice} onChange={(e) => st().setVoice(e.currentTarget.value as Voice)}>
            {VOICES.map((v) => (
              <option key={v} value={v}>
                {t(`voices.${v}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="zt-field">
          {t('editor.template')}
          <select
            value={slide.template}
            onChange={(e) => st().changeTemplate(slide.id, e.currentTarget.value as TemplateId)}
          >
            {TEMPLATE_IDS.map((id) => (
              <option key={id} value={id}>
                {t(`templates.${templateDef(id).nameKey}`)}
              </option>
            ))}
          </select>
        </label>
        {slide.template === 'titulo' && (
          <label className="zt-field">
            {t('editor.anchor')}
            <select
              value={slide.anchor ?? 'top'}
              onChange={(e) => st().setAnchor(slide.id, e.currentTarget.value as (typeof ANCHORS)[number])}
            >
              {ANCHORS.map((a) => (
                <option key={a} value={a}>
                  {t(`anchors.${a}`)}
                </option>
              ))}
            </select>
          </label>
        )}
        {slide.template === 'seccion' && (
          <label className="zt-field">
            {t('editor.sectionStyle')}
            <select
              value={slide.sectionStyle ?? 'inverted'}
              onChange={(e) =>
                st().setSectionStyle(slide.id, e.currentTarget.value as 'inverted' | 'accent')
              }
            >
              <option value="inverted">{t('sectionStyles.inverted')}</option>
              <option value="accent">{t('sectionStyles.accent')}</option>
            </select>
          </label>
        )}
        {slide.template.startsWith('imagen-texto') && (
          <label className="zt-check">
            <input
              type="checkbox"
              checked={slide.swapped ?? false}
              onChange={(e) => st().setSwapped(slide.id, e.currentTarget.checked)}
            />
            {t('editor.swap')}
          </label>
        )}
        <span className="zt-spacer" />
        <button type="button" className="zt-btn" onClick={() => st().addSlide()}>
          {t('editor.newSlide')}
        </button>
        <button type="button" className="zt-btn" onClick={() => st().duplicateSlide(slide.id)}>
          {t('editor.duplicateSlide')}
        </button>
        <button type="button" className="zt-btn" onClick={() => st().undo()} disabled={!canUndo}>
          {t('editor.undo')}
        </button>
        <button type="button" className="zt-btn" onClick={() => st().redo()} disabled={!canRedo}>
          {t('editor.redo')}
        </button>
        <button
          type="button"
          className="zt-btn zt-btn-accent"
          disabled={exporting}
          onClick={() => {
            setExporting(true);
            void downloadSpikeOdp().finally(() => setExporting(false));
          }}
        >
          {t('editor.exportTestOdp')}
        </button>
      </header>

      <div className="zt-body">
        <aside className="zt-rail">
          {deck.slides.map((s, i) => (
            <div
              key={s.id}
              className={`zt-thumb${s.id === slide.id ? ' zt-thumb-selected' : ''}`}
              draggable
              onDragStart={(e) => {
                setDragIndex(i);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', String(i));
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
              }}
              onDrop={(e) => {
                e.preventDefault();
                const from = Number.parseInt(e.dataTransfer.getData('text/plain'), 10);
                if (Number.isInteger(from)) st().moveSlide(from, i);
                setDragIndex(null);
              }}
              onClick={() => st().selectSlide(s.id)}
              data-dragging={dragIndex === i ? 'true' : undefined}
            >
              <div className="zt-thumb-frame">
                <ScaledSlide deck={deck} slide={s} assetUrls={assetUrls} filteredUrls={filteredUrls} />
              </div>
              <button
                type="button"
                className="zt-thumb-delete"
                title={t('editor.deleteSlide')}
                aria-label={t('editor.deleteSlide')}
                onClick={(e) => {
                  e.stopPropagation();
                  st().deleteSlide(s.id);
                }}
              >
                ×
              </button>
            </div>
          ))}
        </aside>
        <main className="zt-stage">
          <ScaledSlide
            deck={deck}
            slide={slide}
            assetUrls={assetUrls}
            filteredUrls={filteredUrls}
            editable
            busySlots={busySlots}
            onTextChange={(field, value) => st().updateSlideText(slide.id, field, value)}
            onImageSlotChange={(index, patch) => st().updateImageSlot(slide.id, index, patch)}
            onFilesDropped={(index, files) => void handleFiles(index, files)}
            onAddImageRequest={(index) => openPicker(index)}
            onImageHover={setHoverSlot}
          />
          {imageError && (
            <div className="zt-image-error" role="alert">
              {imageError}
            </div>
          )}
        </main>
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/svg+xml"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.currentTarget.files ?? [])];
          e.currentTarget.value = '';
          if (files.length) void handleFiles(pendingTargetRef.current, files);
        }}
      />
    </div>
  );
}
