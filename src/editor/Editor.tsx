import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { TEMPLATE_IDS } from '../model/types';
import type { Deck, Slide, TemplateId, Theme, Voice } from '../model/types';
import { templateDef } from '../design/templates';
import type { Box } from '../design/templates';
import { ScaledSlide } from '../render/ScaledSlide';
import { Slide as SlideView } from '../render/Slide';
import { ensureFontsLoaded } from '../render/useFontsReady';
import { themeColors } from '../design/tokens';
import { bakeImage } from '../export/odp/bakeImage';
import { exportDeckToOdp } from '../export/odp/exportDeck';
import { ingestImage, UnsupportedImageError } from '../images/ingest';
import { createSlide, newId } from '../model/factory';
import { migrateDeck } from '../model/migrations';
import { validateDeck } from '../model/validate';
import { getAssetBlob as getStoredAssetBlob, listDecks, saveAssetBlob, saveDeck } from '../storage/db';
import type { StoredDeck } from '../storage/db';
import { assetUrlsRecord, getAssetBlob as getRegisteredBlob, registerAssetBlob } from '../storage/assetRegistry';
import { serializeZoom, zoomFileName, ZoomFileError } from '../storage/zoomFile';
import { isDriveConfigured, getAccessToken } from '../drive/googleApi';
import {
  downloadDriveFile,
  ensureDriveFolder,
  getDriveLink,
  listZoomFiles,
  saveDriveLink,
  uploadDriveFile,
} from '../drive/driveFiles';
import type { DriveFileInfo } from '../drive/driveFiles';
import { importDeckFile, RecipeError } from '../storage/importDeck';
import { parsePastedList } from './pasteList';
import { useEditorStore } from './store';
import type { ImageAssignment } from './store';
import { useFilteredImageUrls } from './useFilteredImageUrls';
import { Presentation } from '../present/Presentation';
import './Editor.css';

const THEMES: Theme[] = ['dark', 'light'];
const VOICES: Voice[] = ['syne', 'instrument', 'grotesk'];
const ANCHORS = ['top', 'middle', 'bottom'] as const;

function isImportFile(file: File): boolean {
  return /\.(zip|zoom)$/i.test(file.name) || file.type === 'application/zip' || file.type === 'application/x-zip-compressed';
}

async function downloadDeckOdp(deck: Deck, assetUrls: Record<string, string>): Promise<boolean> {
  const { blob, reduced } = await exportDeckToOdp(deck, assetUrls);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = zoomFileName(deck.title).replace(/\.zoom$/, '.odp');
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return reduced;
}

export function Editor() {
  const { t } = useTranslation();
  const deck = useEditorStore((s) => s.deck);
  const selectedSlideId = useEditorStore((s) => s.selectedSlideId);
  const assetUrls = useEditorStore((s) => s.assetUrls);
  const ready = useEditorStore((s) => s.ready);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);
  const [busySlots, setBusySlots] = useState<Record<number, boolean>>({});
  const [imageError, setImageError] = useState<string | null>(null);
  const [hoverSlot, setHoverSlot] = useState<number | null>(null);
  const [zoomBusy, setZoomBusy] = useState(false);
  const [saveMenuOpen, setSaveMenuOpen] = useState(false);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveFiles, setDriveFiles] = useState<DriveFileInfo[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const driveConfigured = isDriveConfigured();
  const [saveMenuPos, setSaveMenuPos] = useState<{ top: number; right: number } | null>(null);
  const saveMenuRef = useRef<HTMLDivElement>(null);
  const saveBtnRef = useRef<HTMLButtonElement>(null);
  const savePanelRef = useRef<HTMLDivElement>(null);
  const [presenting, setPresenting] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [printData, setPrintData] = useState<Record<string, Record<number, { url: string; frame: Box }>> | null>(
    null,
  );
  const [recentOpen, setRecentOpen] = useState(false);
  const [recents, setRecents] = useState<StoredDeck[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const zoomInputRef = useRef<HTMLInputElement>(null);
  const slideClipboardRef = useRef<Slide | null>(null);
  const handleImportRef = useRef<(file: File) => Promise<void>>(async () => undefined);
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

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  // Save menu: close on outside click or Escape.
  useEffect(() => {
    if (!saveMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      const inside =
        saveMenuRef.current?.contains(target) || savePanelRef.current?.contains(target);
      if (!inside) setSaveMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSaveMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [saveMenuOpen]);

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

  // Paste handling (capture phase so list paste wins over the editable's own handler):
  // images anywhere outside text fields; a pasted list inside slide text becomes
  // one `big-quote` slide per item (one undo step for the whole paste).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) {
        if (target?.isContentEditable) return;
        e.preventDefault();
        void handleFilesRef.current(hoverSlot ?? -1, files);
        return;
      }
      const editableEl = target?.closest?.('.zt-editable') as HTMLElement | null;
      const field = editableEl?.dataset.textField;
      if (editableEl && field && field !== 'code' && slide && slide.template !== 'code') {
        const items = parsePastedList(e.clipboardData?.getData('text/plain') ?? '');
        if (items) {
          e.preventDefault();
          e.stopPropagation();
          const newSlides = items.map((item) => {
            const s = createSlide('big-quote');
            s.texts = { title: item, ...(slide.texts.source ? { source: slide.texts.source } : {}) };
            return s;
          });
          const slideIsEmpty =
            !slide.images.some(Boolean) && Object.values(slide.texts).every((v) => !v?.trim());
          if (slideIsEmpty) {
            // Pasting into a blank slide replaces it instead of leaving a stray empty slide.
            useEditorStore.getState().replaceSlideWithSlides(slide.id, newSlides);
          } else {
            useEditorStore.getState().insertSlidesAfter(slide.id, newSlides);
          }
        }
      }
    };
    window.addEventListener('paste', onPaste, true);
    return () => window.removeEventListener('paste', onPaste, true);
  }, [hoverSlot, slide]);

  // Keep the browser from navigating away on file drops; a dropped .zoom/recipe
  // zip anywhere in the editor imports that deck (image boxes handle their own drops).
  useEffect(() => {
    const prevent = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      const file = e.dataTransfer.files?.[0];
      if (file && isImportFile(file)) void handleImportRef.current(file);
    };
    window.addEventListener('dragover', prevent);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', prevent);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  const openPicker = (targetSlot: number) => {
    pendingTargetRef.current = targetSlot;
    fileInputRef.current?.click();
  };

  // Slide shortcuts: Alt+N new slide, Ctrl+C/V copy/paste slide, Ctrl+D duplicate.
  // Copy/paste only apply outside text editing (native text copy/paste wins inside);
  // the others don't produce text, so they also work while slide text is focused.
  useEffect(() => {
    const onShortcuts = (e: KeyboardEvent) => {
      if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'Enter')) {
        e.preventDefault();
        setPresenting(true);
        return;
      }
      const target = e.target as HTMLElement | null;
      const inForm = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if (inForm) return;
      const st = useEditorStore.getState;
      const key = e.key.toLowerCase();
      if (e.altKey && !e.ctrlKey && !e.metaKey && key === 'n') {
        e.preventDefault();
        st().addSlide();
      } else if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === 'c' || key === 'v')) {
        if (target?.isContentEditable) return; // native text clipboard inside slide text
        if (key === 'c') {
          const state = st();
          const source = state.deck.slides.find((s) => s.id === state.selectedSlideId) ?? state.deck.slides[0];
          if (source) slideClipboardRef.current = structuredClone(source);
          e.preventDefault();
        } else if (slideClipboardRef.current) {
          e.preventDefault();
          const copy: Slide = { ...structuredClone(slideClipboardRef.current), id: newId() };
          st().insertSlidesAfter(st().selectedSlideId, [copy]);
        }
      } else if ((e.ctrlKey || e.metaKey) && !e.altKey && key === 'd') {
        e.preventDefault();
        st().duplicateSlide(st().selectedSlideId);
      }
    };
    window.addEventListener('keydown', onShortcuts);
    return () => window.removeEventListener('keydown', onShortcuts);
  }, []);

  const persistBlobs = async (blobs: Map<string, Blob>) => {
    const urls: Record<string, string> = {};
    for (const [id, blob] of blobs) {
      await saveAssetBlob(id, blob).catch(() => undefined);
      urls[id] = registerAssetBlob(id, blob);
    }
    return urls;
  };

  const loadExternalDeck = async (rawDeck: unknown, persisted: Map<string, Blob>) => {
    const validated = validateDeck(migrateDeck(rawDeck));
    if (!validated.ok) throw new ZoomFileError(`Invalid deck: ${validated.errors.join('; ')}`);
    const urls = await persistBlobs(persisted);
    useEditorStore.getState().loadDeck(validated.deck, {
      ...assetUrlsRecord(Object.keys(validated.deck.assets)),
      ...urls,
    });
    setRecentOpen(false);
    setImageError(null);
  };

  const saveDeckSafe = (d: Deck) => saveDeck(d).catch(() => undefined);

  const handleZoomFile = async (file: File) => {
    try {
      const parsed = await importDeckFile(await file.arrayBuffer());
      // Flush the current deck's pending autosave before switching.
      await saveDeckSafe(useEditorStore.getState().deck);
      await loadExternalDeck(parsed.deck, parsed.blobs);
    } catch (err) {
      if (err instanceof RecipeError) {
        setImageError(`${t('zoom.failed')} ${err.message}`);
      } else {
        setImageError(err instanceof ZoomFileError ? t('zoom.invalidFile') : t('zoom.failed'));
      }
    }
  };
  handleImportRef.current = handleZoomFile;

  const buildDeckZoomBlob = async (target: Deck): Promise<Blob> => {
    const blobs = new Map<string, Blob>();
    for (const id of Object.keys(target.assets)) {
      const blob = getRegisteredBlob(id) ?? (await getStoredAssetBlob(id).catch(() => undefined));
      if (blob) blobs.set(id, blob);
    }
    return serializeZoom(target, blobs);
  };

  const handleSaveZoom = async () => {
    setZoomBusy(true);
    try {
      const file = await buildDeckZoomBlob(deck);
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = zoomFileName(deck.title);
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err) {
      setImageError(
        err instanceof ZoomFileError && err.message.startsWith('Missing')
          ? t('zoom.missingAsset')
          : t('zoom.failed'),
      );
    } finally {
      setZoomBusy(false);
    }
  };

  const toggleRecents = async (open: boolean) => {
    setRecentOpen(open);
    if (open) {
      try {
        setRecents(await listDecks());
      } catch {
        setRecents([]);
      }
    }
  };

  // After printing, drop the print view and release its baked image URLs.
  useEffect(() => {
    if (!printData) return;
    const urls = Object.values(printData).flatMap((rec) => Object.values(rec).map((b) => b.url));
    const onAfterPrint = () => {
      for (const url of urls) URL.revokeObjectURL(url);
      setPrintData(null);
    };
    window.addEventListener('afterprint', onAfterPrint);
    return () => window.removeEventListener('afterprint', onAfterPrint);
  }, [printData]);

  const handleSaveToDrive = async () => {
    if (driveBusy) return;
    setDriveBusy(true);
    setImageError(null);
    try {
      const token = await getAccessToken();
      const folderId = await ensureDriveFolder(token);
      const name = zoomFileName(deck.title);
      const blob = await buildDeckZoomBlob(deck);
      const uploaded = await uploadDriveFile(token, folderId, name, blob, getDriveLink(deck.id)?.fileId);
      saveDriveLink(deck.id, { fileId: uploaded.id, name: uploaded.name });
      setNotice(t('drive.saved'));
    } catch (err) {
      setImageError(
        err instanceof ZoomFileError && err.message.startsWith('Missing')
          ? t('zoom.missingAsset')
          : t('drive.failed'),
      );
    } finally {
      setDriveBusy(false);
    }
  };

  const handleListDriveFiles = async () => {
    if (driveBusy) return;
    setDriveBusy(true);
    setImageError(null);
    try {
      const token = await getAccessToken();
      const folderId = await ensureDriveFolder(token);
      setDriveFiles(await listZoomFiles(token, folderId));
    } catch {
      setImageError(t('drive.failed'));
    } finally {
      setDriveBusy(false);
    }
  };

  const handleOpenDriveFile = async (file: DriveFileInfo) => {
    if (driveBusy) return;
    setDriveBusy(true);
    setImageError(null);
    try {
      const token = await getAccessToken();
      const parsed = await importDeckFile(await downloadDriveFile(token, file.id));
      await saveDeckSafe(useEditorStore.getState().deck);
      await loadExternalDeck(parsed.deck, parsed.blobs);
      saveDriveLink(parsed.deck.id, { fileId: file.id, name: file.name });
    } catch (err) {
      if (err instanceof RecipeError) setImageError(`${t('zoom.failed')} ${err.message}`);
      else setImageError(err instanceof ZoomFileError ? t('zoom.invalidFile') : t('drive.failed'));
    } finally {
      setDriveBusy(false);
    }
  };

  const handleExportPdf = async () => {
    if (pdfBusy) return;
    setPdfBusy(true);
    setImageError(null);
    try {
      await ensureFontsLoaded();
      const sourceByAsset = new Map<string, HTMLImageElement>();
      for (const assetId of Object.keys(deck.assets)) {
        const url = assetUrls[assetId];
        if (!url) continue;
        const img = new Image();
        img.src = url;
        await img.decode().catch(() => undefined);
        if (img.naturalWidth > 0) sourceByAsset.set(assetId, img);
      }
      const colors = themeColors(deck.theme);
      const data: Record<string, Record<number, { url: string; frame: Box }>> = {};
      for (const slide of deck.slides) {
        const boxes = templateDef(slide.template).boxesForSlide(slide).images;
        const rec: Record<number, { url: string; frame: Box }> = {};
        for (let i = 0; i < boxes.length; i++) {
          const slot = slide.images[i];
          const asset = slot ? deck.assets[slot.assetId] : undefined;
          const img = slot ? sourceByAsset.get(slot.assetId) : undefined;
          if (!slot || !asset || !img) continue;
          const baked = await bakeImage(img, slot, boxes[i]!, colors.bg, colors.accent, {
            maxScale: 2,
            preferPng: asset.mime === 'image/png' || asset.mime === 'image/svg+xml',
            useMozJpeg: true,
            jpegQuality: 85,
          });
          const url = URL.createObjectURL(new Blob([baked.data as unknown as BlobPart], { type: baked.mime }));
          const bakedImg = new Image();
          bakedImg.src = url;
          await bakedImg.decode().catch(() => undefined);
          rec[i] = { url, frame: baked.frame };
        }
        data[slide.id] = rec;
      }
      setPrintData(data);
      // Wait until every print slide reports ready (fonts + baked images decoded).
      for (let attempt = 0; attempt < 50; attempt++) {
        const readyCount = document.querySelectorAll('.zt-print-root [data-slide-ready="true"]').length;
        if (readyCount >= deck.slides.length) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      window.print();
    } catch {
      setImageError(t('editor.pdfFailed'));
    } finally {
      setPdfBusy(false);
    }
  };

  const handleOpenRecent = async (stored: StoredDeck) => {
    try {
      const blobs = new Map<string, Blob>();
      const rawAssets = (migrateDeck(stored.deck) as Deck).assets ?? {};
      for (const id of Object.keys(rawAssets)) {
        const blob = await getStoredAssetBlob(id).catch(() => undefined);
        if (blob) blobs.set(id, blob);
      }
      await saveDeckSafe(useEditorStore.getState().deck);
      await loadExternalDeck(stored.deck, blobs);
    } catch (err) {
      setImageError(err instanceof ZoomFileError ? t('zoom.invalidFile') : t('zoom.failed'));
    }
  };

  if (!ready || !slide) {
    return <div className="zt-loading">{t('editor.loading')}</div>;
  }

  const st = useEditorStore.getState;

  if (presenting) {
    return (
      <Presentation
        deck={deck}
        assetUrls={assetUrls}
        filteredUrls={filteredUrls}
        onExit={() => setPresenting(false)}
      />
    );
  }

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
        {slide.template === 'title' && (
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
        {slide.template === 'section' && (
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
        {slide.template.startsWith('image-text') && (
          <label className="zt-check">
            <input
              type="checkbox"
              checked={slide.swapped ?? false}
              onChange={(e) => st().setSwapped(slide.id, e.currentTarget.checked)}
            />
            {t('editor.swap')}
          </label>
        )}
        <button
          type="button"
          className="zt-btn"
          aria-label={t('editor.newSlide')}
          title={t('editor.newSlideShortcut')}
          onClick={() => st().addSlide()}
        >
          +
        </button>
        <span className="zt-spacer" />
        <button type="button" className="zt-btn zt-btn-accent" title="F5" onClick={() => setPresenting(true)}>
          {t('editor.present')}
        </button>
        <button
          type="button"
          className="zt-btn"
          onClick={() => {
            void saveDeckSafe(deck).then(() => {
              st().newDeck();
              setRecentOpen(false);
            });
          }}
        >
          {t('editor.newDeck')}
        </button>
        <button
          type="button"
          className="zt-btn"
          aria-expanded={recentOpen}
          onClick={() => void toggleRecents(!recentOpen)}
        >
          {t('editor.recentDecks')}
        </button>
        <button type="button" className="zt-btn" onClick={() => zoomInputRef.current?.click()}>
          {t('editor.openZoom')}
        </button>
        <div className="zt-save-menu-wrap" ref={saveMenuRef}>
          <button
            type="button"
            className="zt-btn"
            ref={saveBtnRef}
            aria-haspopup="menu"
            aria-expanded={saveMenuOpen}
            disabled={zoomBusy || pdfBusy || exporting || driveBusy}
            onClick={() => {
              if (!saveMenuOpen) {
                const rect = saveBtnRef.current?.getBoundingClientRect();
                if (rect) setSaveMenuPos({ top: rect.bottom + 6, right: window.innerWidth - rect.right });
              }
              setSaveMenuOpen((v) => !v);
            }}
          >
            {t('editor.saveZoom')} <span aria-hidden>▾</span>
          </button>
          {saveMenuOpen &&
            saveMenuPos &&
            createPortal(
            <div
              ref={savePanelRef}
              className="zt-save-menu"
              role="menu"
              style={{ top: saveMenuPos.top, right: saveMenuPos.right }}
            >
              <button
                type="button"
                role="menuitem"
                className="zt-save-menu-item"
                disabled={zoomBusy}
                onClick={() => {
                  setSaveMenuOpen(false);
                  void handleSaveZoom();
                }}
              >
                {t('editor.exportZoom')}
              </button>
              <button
                type="button"
                role="menuitem"
                className="zt-save-menu-item"
                disabled={pdfBusy}
                onClick={() => {
                  setSaveMenuOpen(false);
                  void handleExportPdf();
                }}
              >
                {t('editor.exportPdf')}
              </button>
              <button
                type="button"
                role="menuitem"
                className="zt-save-menu-item"
                disabled={exporting}
                onClick={() => {
                  setSaveMenuOpen(false);
                  setExporting(true);
                  void downloadDeckOdp(deck, assetUrls)
                    .then((reduced) => {
                      if (reduced) setImageError(t('odp.reduced'));
                    })
                    .catch(() => setImageError(t('odp.failed')))
                    .finally(() => setExporting(false));
                }}
              >
                {t('editor.exportOdp')}
              </button>
              {driveConfigured && (
                <button
                  type="button"
                  role="menuitem"
                  className="zt-save-menu-item"
                  disabled={driveBusy}
                  onClick={() => {
                    setSaveMenuOpen(false);
                    void handleSaveToDrive();
                  }}
                >
                  {t('editor.saveToDrive')}
                </button>
              )}
            </div>,
            document.body,
          )}
        </div>
      </header>

      {recentOpen && (
        <div className="zt-recent-panel">
          <div className="zt-recent-heading">{t('editor.recentDecks')}</div>
          <div className="zt-recent-section">{t('editor.onThisDevice')}</div>
          {recents.length ? (
            recents.map((stored) => (
              <button
                key={stored.id}
                type="button"
                className="zt-recent-item"
                onClick={() => void handleOpenRecent(stored)}
              >
                <span className="zt-recent-title">
                  {stored.deck.title?.trim() || t('editor.untitledDeck')}
                  {getDriveLink(stored.id) && (
                    <span className="zt-drive-badge">{t('drive.badge')}</span>
                  )}
                </span>
                <span className="zt-recent-meta">
                  {`${stored.deck.slides?.length ?? 0} ${t('editor.slides')} · ${new Date(stored.updatedAt).toLocaleString('en-US')}`}
                </span>
              </button>
            ))
          ) : (
            <div className="zt-recent-empty">{t('editor.recentEmpty')}</div>
          )}
          {driveConfigured && (
            <>
              <div className="zt-recent-section zt-recent-section-drive">{t('editor.googleDrive')}</div>
              <button
                type="button"
                className="zt-recent-item"
                disabled={driveBusy}
                onClick={() => void handleListDriveFiles()}
              >
                <span className="zt-recent-title">{t('drive.openFromDrive')}</span>
              </button>
              {driveFiles &&
                (driveFiles.length ? (
                  driveFiles.map((file) => (
                    <button
                      key={file.id}
                      type="button"
                      className="zt-recent-item"
                      disabled={driveBusy}
                      onClick={() => void handleOpenDriveFile(file)}
                    >
                      <span className="zt-recent-title">{file.name}</span>
                      <span className="zt-recent-meta">
                        {file.modifiedTime ? new Date(file.modifiedTime).toLocaleString('en-US') : ''}
                      </span>
                    </button>
                  ))
                ) : (
                  <div className="zt-recent-empty">{t('drive.noFiles')}</div>
                ))}
            </>
          )}
        </div>
      )}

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
            onSplitSlide={() => st().splitSlide(slide.id)}
          />
          {imageError && (
            <div className="zt-image-error" role="alert">
              {imageError}
            </div>
          )}
          {notice && (
            <div className="zt-drive-notice" role="status">
              {notice}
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
      <input
        ref={zoomInputRef}
        type="file"
        accept=".zoom,.zip,application/zip"
        hidden
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (file) void handleZoomFile(file);
        }}
      />
      {printData &&
        createPortal(
          <div className="zt-print-root" aria-hidden>
            {deck.slides.map((slide) => (
              <div className="zt-print-page" key={slide.id}>
                <SlideView deck={deck} slide={slide} assetUrls={assetUrls} bakedImages={printData[slide.id]} />
              </div>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
