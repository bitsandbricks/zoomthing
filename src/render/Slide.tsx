import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CANVAS_H,
  CANVAS_W,
  CODE_LINE_HEIGHT,
  IMAGE_RADIUS,
  LABEL_PX,
  SMALL_LINE_HEIGHT,
  SMALL_TEXT_PX,
  sectionColors,
  themeColors,
} from '../design/tokens';
import type { ThemeColors } from '../design/tokens';
import { MONO_FAMILY, MONO_WEIGHT, VOICES } from '../design/voices';
import { templateDef } from '../design/templates';
import type { Box, TextSlotDef } from '../design/templates';
import { fitCode, fitText, layoutFixedText } from '../layout/autofit';
import { wrapText } from '../layout/textMeasure';
import { cropRect } from '../layout/cropRect';
import type { Deck, ImageSlot, Slide as SlideModel, TextField } from '../model/types';
import { useFontsReady } from './useFontsReady';

export interface SlideProps {
  deck: Deck;
  slide: SlideModel;
  assetUrls?: Record<string, string>;
  editable?: boolean;
  onTextChange?: (field: TextField, value: string) => void;
}

function EditableText(props: {
  value: string;
  style: CSSProperties;
  editable: boolean;
  placeholder: string;
  onCommit?: (value: string) => void;
}) {
  const { value, style, editable, placeholder, onCommit } = props;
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
      style={{ whiteSpace: 'pre-wrap', ...style, outline: 'none' }}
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

function ImageBox(props: {
  box: Box;
  slot: ImageSlot | null | undefined;
  assetWidth?: number;
  assetHeight?: number;
  url?: string;
  colors: ThemeColors;
}) {
  const { box, slot, assetWidth, assetHeight, url, colors } = props;
  const shell: CSSProperties = {
    position: 'absolute',
    left: box.x,
    top: box.y,
    width: box.w,
    height: box.h,
    borderRadius: IMAGE_RADIUS,
    overflow: 'hidden',
  };
  if (!slot || !url || !assetWidth || !assetHeight) {
    return (
      <div style={{ ...shell, background: colors.bg === '#000000' ? '#1f1f1f' : '#e8e8e8' }} aria-hidden>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: colors.fg,
            opacity: 0.35,
            fontSize: 96,
            fontFamily: MONO_FAMILY,
          }}
        >
          +
        </div>
      </div>
    );
  }
  const crop = cropRect(assetWidth, assetHeight, box.w, box.h, slot.zoom, slot.focusX, slot.focusY, slot.fit);
  const s = crop.dw / crop.sw;
  const filterStyle =
    slot.filter === 'bw'
      ? 'grayscale(1) contrast(1.03)'
      : slot.filter === 'duotone'
        ? 'grayscale(1) contrast(1.05)'
        : undefined;
  const captionParts = [slot.caption?.trim(), slot.credit?.trim()].filter(Boolean);
  return (
    <div style={shell}>
      <div
        style={{
          position: 'absolute',
          left: crop.dx,
          top: crop.dy,
          width: crop.dw,
          height: crop.dh,
          borderRadius: IMAGE_RADIUS,
          overflow: 'hidden',
        }}
      >
        <img
          src={url}
          alt=""
          draggable={false}
          style={{
            position: 'absolute',
            left: -crop.sx * s,
            top: -crop.sy * s,
            width: assetWidth * s,
            height: assetHeight * s,
            maxWidth: 'none',
            filter: filterStyle,
            userSelect: 'none',
          }}
        />
        {slot.filter === 'duotone' && (
          <div style={{ position: 'absolute', inset: 0, background: colors.accent, opacity: 0.38, mixBlendMode: 'color' }} />
        )}
      </div>
      {captionParts.length > 0 && (
        <div
          style={{
            position: 'absolute',
            left: 24,
            bottom: 24,
            maxWidth: box.w - 48,
            background: 'rgba(0,0,0,0.82)',
            color: '#FFFFFF',
            fontFamily: MONO_FAMILY,
            fontWeight: MONO_WEIGHT,
            fontSize: LABEL_PX,
            lineHeight: 1.3,
            padding: '10px 22px',
            borderRadius: 999,
            whiteSpace: 'pre-wrap',
          }}
        >
          {captionParts.join(' · ')}
        </div>
      )}
    </div>
  );
}

/**
 * The one slide renderer for editor, presentation and print (plan §3):
 * every position comes from design/templates.ts, every image from layout/cropRect.
 */
export function Slide({ deck, slide, assetUrls = {}, editable = false, onTextChange }: SlideProps) {
  const { t } = useTranslation();
  const fontsReady = useFontsReady();
  const voice = VOICES[deck.voice];
  const colors =
    slide.template === 'seccion'
      ? sectionColors(deck.theme, slide.sectionStyle ?? 'inverted')
      : themeColors(deck.theme);
  const geom = templateDef(slide.template).boxesForSlide(slide);

  const urlKey = slide.images.map((s) => (s ? (assetUrls[s.assetId] ?? '') : '')).join('|');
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

  /** titulo / imagen-texto: title (display) stacked over body (36px) in one anchored block. */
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
    slide.template === 'titulo' ||
    slide.template === 'seccion' ||
    slide.template.startsWith('imagen-texto');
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
    >
      {geom.images.map((box, i) => {
        const slot = slide.images[i] ?? null;
        const asset = slot ? deck.assets[slot.assetId] : undefined;
        return (
          <ImageBox
            key={i}
            box={box}
            slot={slot}
            assetWidth={asset?.width}
            assetHeight={asset?.height}
            url={slot ? assetUrls[slot.assetId] : undefined}
            colors={colors}
          />
        );
      })}

      {slide.template === 'titulo' && renderStacked(slide.anchor ?? 'top')}
      {slide.template === 'seccion' && renderStacked('bottom')}
      {(slide.template === 'imagen-texto-h' || slide.template === 'imagen-texto-v') && renderStacked('top')}
      {slide.template === 'frase' && geom.texts.map(renderSlot)}
      {slide.template === 'dato' && geom.texts.map(renderSlot)}
      {slide.template === 'codigo' && geom.texts.map(renderSlot)}

      {editable && anyOverflow && (
        <div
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
          }}
        >
          {t('editor.textOverflow')}
        </div>
      )}
    </div>
  );
}
