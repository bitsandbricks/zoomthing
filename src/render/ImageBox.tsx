import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, DragEvent, PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { IMAGE_RADIUS, LABEL_PX } from '../design/tokens';
import type { ThemeColors } from '../design/tokens';
import type { Box } from '../design/templates';
import { cropRect } from '../layout/cropRect';
import { panBy, resetFraming, zoomAtCursor } from '../layout/imageGesture';
import type { Framing } from '../layout/imageGesture';
import { MONO_FAMILY, MONO_WEIGHT } from '../design/voices';
import type { ImageSlot } from '../model/types';
import './ImageBox.css';

export interface ImageBoxProps {
  box: Box;
  slotIndex: number;
  slot: ImageSlot | null | undefined;
  assetWidth?: number;
  assetHeight?: number;
  url?: string;
  filteredUrl?: string;
  /** Pre-baked picture (PDF print): already cropped/filtered/rounded, placed at `frame` (canvas coords). */
  bakedImage?: { url: string; frame: Box };
  colors: ThemeColors;
  editable?: boolean;
  /** Presentation mode: wheel/drag zoom live without any editing UI, never persisted by this component. */
  interactiveZoom?: boolean;
  busy?: boolean;
  zoomActive?: boolean;
  framingOverride?: Framing | null;
  onFramingOverrideChange?: (framing: Framing) => void;
  onZoomToggle?: (active: boolean) => void;
  onSlotChange?: (patch: Partial<ImageSlot>) => void;
  onFilesDropped?: (files: File[]) => void;
  onAddRequest?: () => void;
  onHoverChange?: (hover: boolean) => void;
}

const FILTER_CYCLE: ImageSlot['filter'][] = ['none', 'bw', 'duotone'];

export function ImageBox(props: ImageBoxProps) {
  const { t } = useTranslation();
  const {
    box,
    slotIndex,
    slot,
    assetWidth,
    assetHeight,
    url,
    filteredUrl,
    bakedImage,
    colors,
    editable = false,
    interactiveZoom = false,
    busy = false,
    zoomActive = false,
    framingOverride,
    onFramingOverrideChange,
    onZoomToggle,
    onSlotChange,
    onFilesDropped,
    onAddRequest,
    onHoverChange,
  } = props;

  const rootRef = useRef<HTMLDivElement>(null);
  const dragCount = useRef(0);
  const panStart = useRef<{ x: number; y: number; framing: Framing } | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [captionOpen, setCaptionOpen] = useState(false);
  const [captionDraft, setCaptionDraft] = useState('');
  const [creditDraft, setCreditDraft] = useState('');

  const hasImage = Boolean(slot && url && assetWidth && assetHeight);
  const effective: Framing = framingOverride ?? {
    zoom: slot?.zoom ?? 1,
    focusX: slot?.focusX ?? 0.5,
    focusY: slot?.focusY ?? 0.5,
  };

  const shell: CSSProperties = {
    position: 'absolute',
    left: box.x,
    top: box.y,
    width: box.w,
    height: box.h,
    borderRadius: IMAGE_RADIUS,
    overflow: 'hidden',
  };

  const onDragEnter = (e: DragEvent) => {
    if (!editable) return;
    e.preventDefault();
    e.stopPropagation();
    dragCount.current += 1;
    setDropActive(true);
  };
  const onDragOver = (e: DragEvent) => {
    if (!editable) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
  };
  const onDragLeave = (e: DragEvent) => {
    if (!editable) return;
    e.stopPropagation();
    dragCount.current -= 1;
    if (dragCount.current <= 0) {
      dragCount.current = 0;
      setDropActive(false);
    }
  };
  const onDrop = (e: DragEvent) => {
    if (!editable) return;
    e.preventDefault();
    e.stopPropagation();
    dragCount.current = 0;
    setDropActive(false);
    const files = [...e.dataTransfer.files];
    if (files.length) onFilesDropped?.(files);
  };
  const dropHandlers = { onDragEnter, onDragOver, onDragLeave, onDrop };

  // Wheel / trackpad pinch zoom (native listener so preventDefault works against page zoom).
  // Active in the editor's zoom mode, and directly (no mode) in presentation.
  useEffect(() => {
    if (!slot || !assetWidth || !assetHeight) return;
    if (!((editable && zoomActive) || interactiveZoom)) return;
    const el = rootRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cursor = {
        x: ((e.clientX - rect.left) / rect.width) * box.w,
        y: ((e.clientY - rect.top) / rect.height) * box.h,
      };
      const units = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * box.h : e.deltaY;
      const factor = Math.exp(-units * (e.ctrlKey ? 0.01 : 0.0015));
      const base = framingOverride ?? { zoom: slot.zoom, focusX: slot.focusX, focusY: slot.focusY };
      onFramingOverrideChange?.(
        zoomAtCursor(
          { iw: assetWidth, ih: assetHeight, bw: box.w, bh: box.h, fit: slot.fit },
          base,
          cursor,
          base.zoom * factor,
        ),
      );
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [editable, zoomActive, interactiveZoom, slot, assetWidth, assetHeight, box, framingOverride, onFramingOverrideChange]);

  const onPointerDown = (e: ReactPointerEvent) => {
    if (!slot || !((editable && zoomActive) || interactiveZoom)) return;
    panStart.current = { x: e.clientX, y: e.clientY, framing: effective };
    setDragging(true);
    rootRef.current?.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    if (!panStart.current || !slot || !assetWidth || !assetHeight || !rootRef.current) return;
    const rect = rootRef.current.getBoundingClientRect();
    const delta = {
      x: ((e.clientX - panStart.current.x) / rect.width) * box.w,
      y: ((e.clientY - panStart.current.y) / rect.height) * box.h,
    };
    onFramingOverrideChange?.(
      panBy(
        { iw: assetWidth, ih: assetHeight, bw: box.w, bh: box.h, fit: slot.fit },
        panStart.current.framing,
        delta,
      ),
    );
  };
  const endPan = () => {
    panStart.current = null;
    setDragging(false);
  };

  const saveCaption = () => {
    onSlotChange?.({
      caption: captionDraft.trim() || undefined,
      credit: creditDraft.trim() || undefined,
    });
    setCaptionOpen(false);
  };

  const dropOverlay = dropActive && (
    <div className="zt-image-drop-overlay">
      <span>{slot && hasImage ? t('image.replaceImage') : t('image.addImage')}</span>
    </div>
  );
  const busyOverlay = busy && (
    <div className="zt-image-busy">
      <span>{t('image.processing')}</span>
    </div>
  );

  if (!hasImage || !slot || !assetWidth || !assetHeight) {
    return (
      <div
        ref={rootRef}
        className="zt-image-box zt-image-empty"
        data-image-slot={slotIndex}
        style={{ ...shell, background: colors.bg === '#000000' ? '#1f1f1f' : '#e8e8e8' }}
        role={editable ? 'button' : undefined}
        tabIndex={editable ? 0 : undefined}
        aria-label={editable ? t('image.addImage') : undefined}
        onMouseEnter={() => onHoverChange?.(true)}
        onMouseLeave={() => onHoverChange?.(false)}
        onClick={() => {
          if (editable) onAddRequest?.();
        }}
        onKeyDown={(e) => {
          if (editable && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onAddRequest?.();
          }
        }}
        {...dropHandlers}
      >
        <div className="zt-image-empty-plus" aria-hidden>
          <span className="zt-image-empty-icon">+</span>
          <span className="zt-image-empty-label">{t('image.addImage')}</span>
        </div>
        {dropOverlay}
        {busyOverlay}
      </div>
    );
  }

  const crop = cropRect(assetWidth, assetHeight, box.w, box.h, effective.zoom, effective.focusX, effective.focusY, slot.fit);
  const s = crop.dw / crop.sw;
  const usingFiltered = Boolean(filteredUrl);
  const displayUrl = filteredUrl ?? url;
  // Until the canvas-processed variant is ready, approximate with CSS (replaced in M2 by the shared pixel filter).
  const filterStyle = usingFiltered
    ? undefined
    : slot.filter === 'bw'
      ? 'grayscale(1) contrast(1.03)'
      : slot.filter === 'duotone'
        ? 'grayscale(1) contrast(1.05)'
        : undefined;
  const captionParts = [slot.caption?.trim(), slot.credit?.trim()].filter(Boolean);
  const captionPill =
    captionParts.length > 0 ? (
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
          pointerEvents: 'none',
        }}
      >
        {captionParts.join(' · ')}
      </div>
    ) : null;

  if (bakedImage) {
    return (
      <div ref={rootRef} className="zt-image-box" data-image-slot={slotIndex} data-baked="true" style={shell}>
        <div
          style={{
            position: 'absolute',
            left: bakedImage.frame.x - box.x,
            top: bakedImage.frame.y - box.y,
            width: bakedImage.frame.w,
            height: bakedImage.frame.h,
            borderRadius: IMAGE_RADIUS,
            overflow: 'hidden',
          }}
        >
          <img
            src={bakedImage.url}
            alt=""
            draggable={false}
            style={{ width: '100%', height: '100%', display: 'block', userSelect: 'none' }}
          />
        </div>
        {captionPill}
      </div>
    );
  }

  const toolBtn = (pressed: boolean): CSSProperties => ({
    background: pressed ? colors.accent : 'rgba(0,0,0,0.78)',
    color: '#FFFFFF',
    border: '1px solid rgba(255,255,255,0.35)',
    borderRadius: 999,
    fontFamily: MONO_FAMILY,
    fontSize: 22,
    lineHeight: 1.3,
    padding: '9px 18px',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  });

  return (
    <div
      ref={rootRef}
      className="zt-image-box"
      data-image-slot={slotIndex}
      data-zoom-mode={zoomActive ? 'true' : 'false'}
      data-framing-zoom={effective.zoom}
      data-filter={slot.filter}
      style={{
        ...shell,
        cursor: zoomActive || interactiveZoom ? (dragging ? 'grabbing' : 'grab') : undefined,
        touchAction: zoomActive ? 'none' : undefined,
      }}
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endPan}
      onPointerCancel={endPan}
      onDoubleClick={(e) => {
        if (!((editable && zoomActive) || interactiveZoom)) return;
        e.preventDefault();
        // Editor zoom mode resets to zoom 1/center (plan §8); presentation restores stored framing.
        if (interactiveZoom && !editable) {
          onFramingOverrideChange?.({ zoom: slot.zoom, focusX: slot.focusX, focusY: slot.focusY });
        } else {
          onFramingOverrideChange?.(resetFraming());
        }
      }}
      {...dropHandlers}
    >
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
          src={displayUrl}
          alt=""
          draggable={false}
          data-filtered={usingFiltered ? 'true' : undefined}
          style={{
            position: 'absolute',
            left: -crop.sx * s,
            top: -crop.sy * s,
            width: assetWidth * s,
            height: assetHeight * s,
            maxWidth: 'none',
            filter: filterStyle,
            userSelect: 'none',
            pointerEvents: 'none',
          }}
        />
        {!usingFiltered && slot.filter === 'duotone' && (
          <div style={{ position: 'absolute', inset: 0, background: colors.accent, opacity: 0.38, mixBlendMode: 'color', pointerEvents: 'none' }} />
        )}
      </div>

      {captionPill}

      {editable && (
        <div
          className="zt-image-toolbar"
          style={{ opacity: zoomActive || captionOpen ? 1 : undefined }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <button type="button" style={toolBtn(zoomActive)} aria-pressed={zoomActive} onClick={() => onZoomToggle?.(!zoomActive)}>
            {t('image.zoom')}
          </button>
          <button type="button" style={toolBtn(false)} onClick={() => onAddRequest?.()}>
            {t('image.replace')}
          </button>
          <button
            type="button"
            style={toolBtn(slot.fit === 'contain')}
            aria-pressed={slot.fit === 'contain'}
            onClick={() => onSlotChange?.({ fit: slot.fit === 'cover' ? 'contain' : 'cover' })}
          >
            {t('image.fit')}
          </button>
          <button
            type="button"
            style={toolBtn(slot.filter !== 'none')}
            onClick={() => {
              const next = FILTER_CYCLE[(FILTER_CYCLE.indexOf(slot.filter) + 1) % FILTER_CYCLE.length]!;
              onSlotChange?.({ filter: next });
            }}
          >
            {`${t('image.filter')}: ${t(`image.filters.${slot.filter}`)}`}
          </button>
          <button
            type="button"
            style={toolBtn(captionOpen)}
            aria-expanded={captionOpen}
            onClick={() => {
              if (!captionOpen) {
                setCaptionDraft(slot.caption ?? '');
                setCreditDraft(slot.credit ?? '');
              }
              setCaptionOpen((v) => !v);
            }}
          >
            {t('image.caption')}
          </button>
        </div>
      )}

      {editable && captionOpen && (
        <form
          className="zt-image-captionpanel"
          style={{ width: `min(560px, ${box.w - 48}px)` }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onSubmit={(e) => {
            e.preventDefault();
            saveCaption();
          }}
        >
          <label>
            {t('image.caption')}
            <input
              value={captionDraft}
              onChange={(e) => setCaptionDraft(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setCaptionOpen(false);
                }
              }}
            />
          </label>
          <label>
            {t('image.credit')}
            <input
              value={creditDraft}
              onChange={(e) => setCreditDraft(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setCaptionOpen(false);
                }
              }}
            />
          </label>
          <div className="zt-image-caption-actions">
            <button type="submit" style={toolBtn(true)}>
              {t('image.save')}
            </button>
            <button type="button" style={toolBtn(false)} onClick={() => setCaptionOpen(false)}>
              {t('image.cancel')}
            </button>
          </div>
        </form>
      )}

      {dropOverlay}
      {busyOverlay}
    </div>
  );
}
