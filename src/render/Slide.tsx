import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CANVAS_H,
  CANVAS_W,
  CODE_LINE_HEIGHT,
  LABEL_PX,
  SMALL_LINE_HEIGHT,
  SMALL_TEXT_PX,
  sectionColors,
  themeColors,
} from '../design/tokens';
import { MONO_FAMILY, MONO_WEIGHT, VOICES } from '../design/voices';
import { templateDef } from '../design/templates';
import type { Box, TextSlotDef } from '../design/templates';
import { fitCode, fitText, layoutFixedText } from '../layout/autofit';
import { wrapText } from '../layout/textMeasure';
import type { Framing } from '../layout/imageGesture';
import type { Deck, ImageSlot, Slide as SlideModel, TextField } from '../model/types';
import { useFontsReady } from './useFontsReady';
import { ImageBox } from './ImageBox';
import { filteredImageKey } from './filteredImage';

export interface SlideProps {
  deck: Deck;
  slide: SlideModel;
  assetUrls?: Record<string, string>;
  filteredUrls?: Record<string, string>;
  editable?: boolean;
  onTextChange?: (field: TextField, value: string) => void;
  onImageSlotChange?: (index: number, patch: Partial<ImageSlot>) => void;
  onFilesDropped?: (slotIndex: number, files: File[]) => void;
  onAddImageRequest?: (slotIndex: number) => void;
  onImageHover?: (slotIndex: number | null) => void;
  busySlots?: Record<number, boolean>;
  onSplitSlide?: () => void;
  /** Presentation: live zoom/pan overrides keyed by slot index, never written to the deck. */
  presentInteractive?: boolean;
  liveFraming?: Record<number, Framing>;
  onLiveFramingChange?: (index: number, framing: Framing) => void;
  /** PDF print: pre-baked pictures per slot index (already cropped/filtered/rounded). */
  bakedImages?: Record<number, { url: string; frame: Box }>;
}

function EditableText(props: {
  value: string;
  style: CSSProperties;
  editable: boolean;
  placeholder: string;
  field?: TextField;
  onCommit?: (value: string) => void;
}) {
  const { value, style, editable, placeholder, field, onCommit } = props;
  if (!editable) {
    // Lines arrive already wrapped by layout/; `pre` prevents the DOM from re-wrapping
    // them differently than the canvas measurement (which would break parity with ODP).
    return <div style={{ whiteSpace: 'pre', ...style }}>{value}</div>;
  }
  return (
    <div
      className="zt-editable"
      contentEditable
      suppressContentEditableWarning
      spellCheck={false}
      data-placeholder={value ? undefined : placeholder}
      data-text-field={field}
      style={{ whiteSpace: 'pre-wrap', ...style, outline: 'none' }}
      onPaste={(e) => {
        // Plain-text paste only: model text is plain, rich clipboard HTML must not leak in.
        // (List paste is intercepted earlier, in capture phase, by the editor.)
        const text = e.clipboardData.getData('text/plain');
        if (!text) return;
        e.preventDefault();
        const selection = window.getSelection();
        if (!selection?.rangeCount) return;
        const range = selection.getRangeAt(0);
        range.deleteContents();
        const fragment = document.createDocumentFragment();
        text.split('\n').forEach((part, i) => {
          if (i > 0) fragment.appendChild(document.createElement('br'));
          fragment.appendChild(document.createTextNode(part));
        });
        range.insertNode(fragment);
        range.collapse(false);
        selection.removeAllRanges();
        selection.addRange(range);
      }}
      onBlur={(e) => {
        const next = e.currentTarget.innerText.replace(/\u00a0/g, ' ');
        if (next !== value) onCommit?.(next);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.currentTarget.blur();
      }}
    >
      {value}
    </div>
  );
}

/**
 * The one slide renderer for editor, presentation and print (plan §3):
 * every position comes from design/templates.ts, every image from layout/cropRect.
 */
export function Slide({
  deck,
  slide,
  assetUrls = {},
  filteredUrls = {},
  editable = false,
  onTextChange,
  onImageSlotChange,
  onFilesDropped,
  onAddImageRequest,
  onImageHover,
  busySlots = {},
  onSplitSlide,
  presentInteractive = false,
  liveFraming,
  onLiveFramingChange,
  bakedImages,
}: SlideProps) {
  const { t } = useTranslation();
  const fontsReady = useFontsReady();
  const voice = VOICES[deck.voice];
  const colors =
    slide.template === 'section'
      ? sectionColors(deck.theme, slide.sectionStyle ?? 'inverted')
      : themeColors(deck.theme);
  const geom = templateDef(slide.template).boxesForSlide(slide);

  const urlKey = slide.images
    .map((s, i) =>
      s
        ? (bakedImages?.[i]?.url ??
          filteredUrls[filteredImageKey(s.assetId, s.filter, colors.accent)] ??
          assetUrls[s.assetId] ??
          '')
        : '',
    )
    .join('|');
  const [imagesReady, setImagesReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setImagesReady(false);
    const urls = [...new Set(urlKey.split('|').filter(Boolean))];
    if (!urls.length) {
      setImagesReady(true);
      return;
    }
    void Promise.all(
      urls.map((u) => {
        const img = new Image();
        img.src = u;
        return img.decode().catch(() => undefined);
      }),
    ).then(() => {
      if (!cancelled) setImagesReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [urlKey]);

  const ready = fontsReady && imagesReady;

  // Zoom mode keeps a local framing override and commits it once, when leaving the mode,
  // so one gesture is one history entry instead of one per wheel tick.
  const [zoomIndex, setZoomIndex] = useState(-1);
  const [framingOverride, setFramingOverride] = useState<Framing | null>(null);

  const commitZoom = () => {
    if (zoomIndex >= 0 && framingOverride) {
      const current = slide.images[zoomIndex];
      if (
        current &&
        (current.zoom !== framingOverride.zoom ||
          current.focusX !== framingOverride.focusX ||
          current.focusY !== framingOverride.focusY)
      ) {
        onImageSlotChange?.(zoomIndex, framingOverride);
      }
    }
    setZoomIndex(-1);
    setFramingOverride(null);
  };

  const toggleZoom = (index: number, active: boolean) => {
    if (active) {
      setZoomIndex(index);
      setFramingOverride(null);
    } else {
      commitZoom();
    }
  };

  useEffect(() => {
    setZoomIndex(-1);
    setFramingOverride(null);
  }, [slide.id]);

  useEffect(() => {
    if (zoomIndex < 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      commitZoom();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomIndex, framingOverride, slide.images]);

  const fits = useMemo(() => {
    const map = new Map<TextField, { size: number; lines: string[]; overflow: boolean }>();
    for (const slot of geom.texts) {
      const text = slide.texts[slot.field] ?? '';
      if (slot.kind === 'display' || slot.kind === 'codeTitle') {
        map.set(
          slot.field,
          fitText({
            text,
            width: slot.box.w,
            height: slot.box.h,
            minSize: slot.min ?? 24,
            maxSize: slot.max ?? 96,
            family: voice.displayFamily,
            weight: voice.displayWeight,
            lineHeight: voice.displayLineHeight,
          }),
        );
      } else if (slot.kind === 'small') {
        map.set(
          slot.field,
          layoutFixedText({
            text,
            width: slot.box.w,
            height: slot.box.h,
            size: SMALL_TEXT_PX,
            family: voice.textFamily,
            weight: voice.textWeight,
            lineHeight: SMALL_LINE_HEIGHT,
          }),
        );
      } else if (slot.kind === 'label') {
        map.set(
          slot.field,
          layoutFixedText({
            text,
            width: slot.box.w,
            height: slot.box.h,
            size: LABEL_PX,
            family: MONO_FAMILY,
            weight: MONO_WEIGHT,
            lineHeight: 1.3,
          }),
        );
      } else if (slot.kind === 'code') {
        map.set(
          slot.field,
          fitCode({
            text,
            width: slot.box.w,
            height: slot.box.h,
            family: MONO_FAMILY,
            weight: MONO_WEIGHT,
          }),
        );
      }
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide.texts, slide.template, slide.swapped, deck.voice]);

  const outfit = (field: TextField) => fits.get(field);
  const slotOf = (field: TextField) => geom.texts.find((s) => s.field === field);
  const textValue = (field: TextField) => slide.texts[field] ?? '';

  const textStyleFor = (slot: TextSlotDef, size: number): CSSProperties => {
    const base: CSSProperties = { color: colors.fg };
    switch (slot.kind) {
      case 'display':
      case 'codeTitle':
        return { ...base, fontFamily: voice.displayFamily, fontWeight: voice.displayWeight, fontSize: size, lineHeight: voice.displayLineHeight };
      case 'small':
        return { ...base, fontFamily: voice.textFamily, fontWeight: voice.textWeight, fontSize: SMALL_TEXT_PX, lineHeight: SMALL_LINE_HEIGHT };
      case 'label':
        return { ...base, fontFamily: MONO_FAMILY, fontWeight: MONO_WEIGHT, fontSize: LABEL_PX, lineHeight: 1.3 };
      case 'code':
        return { ...base, fontFamily: MONO_FAMILY, fontWeight: MONO_WEIGHT, fontSize: size, lineHeight: CODE_LINE_HEIGHT };
    }
  };

  const commit = (field: TextField) => (v: string) => onTextChange?.(field, v);

  const renderSlot = (slot: TextSlotDef) => {
    const fit = outfit(slot.field);
    const value = textValue(slot.field);
    const display = editable ? value : fit ? fit.lines.join('\n') : value;
    return (
      <div
        key={slot.field}
        data-overflow={fit?.overflow ? 'true' : undefined}
        style={{
          position: 'absolute',
          left: slot.box.x,
          top: slot.box.y,
          width: slot.box.w,
          height: slot.box.h,
          overflow: 'visible',
          outline: editable && fit?.overflow ? '3px dashed #E11D48' : undefined,
          outlineOffset: 6,
        }}
      >
        <EditableText
          value={display}
          editable={editable}
          placeholder={t('editor.addText')}
          field={slot.field}
          onCommit={commit(slot.field)}
          style={{
            ...textStyleFor(slot, fit?.size ?? slot.min ?? SMALL_TEXT_PX),
            minHeight: editable ? (slot.min ?? SMALL_TEXT_PX) : undefined,
            ...(slot.kind === 'code' ? { whiteSpace: 'pre' as const } : {}),
          }}
        />
      </div>
    );
  };

  /** title / image-text: title (display) stacked over body (36px) in one anchored block. */
  const renderStacked = (anchor: 'top' | 'middle' | 'bottom') => {
    const titleSlot = slotOf('title');
    if (!titleSlot) return null;
    const bodySlot = slotOf('body');
    const bodyText = bodySlot ? textValue('body') : '';
    const bodyFit = bodySlot ? outfit('body') : undefined;
    const titleText = textValue('title');
    // Title gets what remains of the block after the body (and its gap) when a body exists.
    const reserve = bodyText && bodyFit ? bodyFit.lines.length * SMALL_TEXT_PX * SMALL_LINE_HEIGHT + 40 : 0;
    const titleFit = fitText({
      text: titleText,
      width: titleSlot.box.w,
      height: Math.max(48, titleSlot.box.h - reserve),
      minSize: titleSlot.min ?? 24,
      maxSize: titleSlot.max ?? 96,
      family: voice.displayFamily,
      weight: voice.displayWeight,
      lineHeight: voice.displayLineHeight,
    });
    const justify = anchor === 'middle' ? 'center' : anchor === 'bottom' ? 'flex-end' : 'flex-start';
    const overflow = titleFit.overflow || (bodyFit?.overflow ?? false);
    return (
      <div
        data-overflow={overflow ? 'true' : undefined}
        style={{
          position: 'absolute',
          left: titleSlot.box.x,
          top: titleSlot.box.y,
          width: titleSlot.box.w,
          height: titleSlot.box.h,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: justify,
          outline: editable && overflow ? '3px dashed #E11D48' : undefined,
          outlineOffset: 6,
        }}
      >
        <EditableText
          value={editable ? titleText : titleFit.lines.join('\n')}
          editable={editable}
          placeholder={t('editor.addTitle')}
          field="title"
          onCommit={commit('title')}
          style={{
            ...textStyleFor(titleSlot, titleText ? titleFit.size : (titleSlot.min ?? 64)),
            minHeight: editable ? (titleSlot.min ?? 64) : undefined,
          }}
        />
        {bodySlot && (
          <div style={{ marginTop: bodyText ? 40 : 0 }}>
            {bodyText || editable ? (
              <EditableText
                value={editable ? bodyText : (bodyFit?.lines.join('\n') ?? bodyText)}
                editable={editable}
                placeholder={t('editor.addBody')}
                field="body"
                onCommit={commit('body')}
                style={{ ...textStyleFor(bodySlot, SMALL_TEXT_PX), minHeight: editable ? SMALL_TEXT_PX : undefined }}
              />
            ) : null}
          </div>
        )}
      </div>
    );
  };

  // Stacked templates share one box between title and body, so overflow must be
  // judged on the combined height at minimum title size, not on each slot alone.
  const isStackedTemplate =
    slide.template === 'title' ||
    slide.template === 'section' ||
    slide.template.startsWith('image-text');
  let stackedOverflow = false;
  if (isStackedTemplate) {
    const titleSlot = slotOf('title');
    const bodyFit = slotOf('body') ? outfit('body') : undefined;
    const titleText = textValue('title');
    if (titleSlot && titleText) {
      const minSize = titleSlot.min ?? 24;
      const titleLines = wrapText(
        titleText,
        titleSlot.box.w * 0.99,
        minSize,
        voice.displayFamily,
        voice.displayWeight,
      );
      const reserve =
        bodyFit && textValue('body') ? bodyFit.lines.length * SMALL_TEXT_PX * SMALL_LINE_HEIGHT + 40 : 0;
      stackedOverflow =
        titleLines.length * minSize * voice.displayLineHeight > titleSlot.box.h - reserve + 0.5;
    }
  }
  const anyOverflow = stackedOverflow || geom.texts.some((s) => outfit(s.field)?.overflow);

  return (
    <div
      data-slide-ready={ready ? 'true' : 'false'}
      data-overflow={anyOverflow ? 'true' : undefined}
      style={{
        position: 'relative',
        width: CANVAS_W,
        height: CANVAS_H,
        flex: 'none',
        background: colors.bg,
        color: colors.fg,
        overflow: 'hidden',
        opacity: ready ? 1 : 0,
        fontFamily: voice.textFamily,
      }}
      onPointerDown={(e) => {
        if (!editable || zoomIndex < 0) return;
        const boxEl = (e.target as HTMLElement).closest('[data-image-slot]');
        if (!boxEl || boxEl.getAttribute('data-image-slot') !== String(zoomIndex)) commitZoom();
      }}
      onDragOver={(e) => {
        if (editable) e.preventDefault();
      }}
      onDrop={(e) => {
        if (!editable || !onFilesDropped) return;
        if ((e.target as HTMLElement).closest('[data-image-slot]')) return; // handled by the box
        const files = [...e.dataTransfer.files];
        // .zoom / recipe zip packages are imported at the window level, not as slot images.
        if (files.length === 1 && /\.(zip|zoom)$/i.test(files[0]!.name)) return;
        if (files.length) {
          e.preventDefault();
          onFilesDropped(-1, files);
        }
      }}
    >
      {geom.images.map((box, i) => {
        const slot = slide.images[i] ?? null;
        const asset = slot ? deck.assets[slot.assetId] : undefined;
        return (
          <ImageBox
            key={`${slide.id}-${i}`}
            box={box}
            slotIndex={i}
            slot={slot}
            assetWidth={asset?.width}
            assetHeight={asset?.height}
            url={slot ? assetUrls[slot.assetId] : undefined}
            filteredUrl={
              slot ? filteredUrls[filteredImageKey(slot.assetId, slot.filter, colors.accent)] : undefined
            }
            bakedImage={bakedImages?.[i]}
            colors={colors}
            editable={editable}
            busy={busySlots[i] ?? false}
            zoomActive={editable && zoomIndex === i}
            interactiveZoom={presentInteractive}
            framingOverride={
              editable && zoomIndex === i ? framingOverride : (liveFraming?.[i] ?? null)
            }
            onFramingOverrideChange={(f) => {
              if (editable && zoomIndex === i) setFramingOverride(f);
              else onLiveFramingChange?.(i, f);
            }}
            onZoomToggle={(active) => toggleZoom(i, active)}
            onSlotChange={(patch) => onImageSlotChange?.(i, patch)}
            onFilesDropped={editable ? (files) => onFilesDropped?.(i, files) : undefined}
            onAddRequest={editable ? () => onAddImageRequest?.(i) : undefined}
            onHoverChange={(hover) => onImageHover?.(hover ? i : null)}
          />
        );
      })}

      {slide.template === 'title' && renderStacked(slide.anchor ?? 'top')}
      {slide.template === 'section' && renderStacked('bottom')}
      {(slide.template === 'image-text-horizontal' || slide.template === 'image-text-vertical') && renderStacked('top')}
      {slide.template === 'big-quote' && geom.texts.map(renderSlot)}
      {slide.template === 'big-number' && geom.texts.map(renderSlot)}
      {slide.template === 'code' && geom.texts.map(renderSlot)}

      {editable && anyOverflow && (
        <button
          type="button"
          title={t('editor.textOverflow')}
          onClick={(e) => {
            e.stopPropagation();
            onSplitSlide?.();
          }}
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            right: 24,
            top: 24,
            zIndex: 20,
            background: '#B45309',
            color: '#FFFFFF',
            fontFamily: MONO_FAMILY,
            fontSize: LABEL_PX,
            lineHeight: 1.3,
            padding: '8px 18px',
            borderRadius: 999,
            border: 'none',
            cursor: onSplitSlide ? 'pointer' : 'default',
          }}
        >
          {onSplitSlide ? t('editor.splitSlide') : t('editor.textOverflow')}
        </button>
      )}
    </div>
  );
}
