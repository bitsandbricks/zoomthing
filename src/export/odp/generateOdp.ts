import { zipSync } from 'fflate';
import type { Zippable } from 'fflate';
import { PX_TO_CM, PX_TO_PT, CODE_LINE_HEIGHT, SMALL_LINE_HEIGHT, SMALL_TEXT_PX, sectionColors, themeColors, LABEL_PX } from '../../design/tokens';
import type { ThemeColors } from '../../design/tokens';
import { templateDef } from '../../design/templates';
import type { Box, TextSlotDef } from '../../design/templates';
import { MONO_FAMILY, MONO_WEIGHT, VOICES } from '../../design/voices';
import type { VoiceDef } from '../../design/voices';
import { fitCode, fitText, layoutFixedText } from '../../layout/autofit';
import type { FitResult } from '../../layout/autofit';
import { maxLineWidth } from '../../layout/textMeasure';
import type { Slide, Theme, Voice } from '../../model/types';
import { ensureFontsLoaded } from '../../render/useFontsReady';
import { bakeImage } from './bakeImage';

export interface OdpPageInput {
  theme: Theme;
  voice: Voice;
  slide: Slide;
  /** Source images by assetId (natural size drives cropRect). */
  images: ReadonlyMap<string, HTMLImageElement>;
  /** Original asset MIME types (PNG/SVG originals bake to PNG even in cover). */
  assetMimes?: ReadonlyMap<string, string>;
}

export interface GenerateOdpOptions {
  /** Max upscale of baked pictures over their box size (plan §12: at most 1.5x). */
  maxImageScale?: number;
}

const MIME = 'application/vnd.oasis.opendocument.presentation';
const encoder = new TextEncoder();

interface Para {
  lines: string[];
  size: number;
  family: string;
  weight: number;
  color: string;
  lineHeight: number;
  marginTopPx?: number;
  preserve?: boolean;
}
type Shape =
  | { type: 'rect'; box: Box; color: string }
  | { type: 'image'; box: Box; href: string }
  | { type: 'text'; box: Box; paras: Para[]; captionFill?: boolean };

function esc(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
function fmt(n: number): string {
  return String(Math.round(n * 1000) / 1000);
}
function cm(px: number): string {
  return `${fmt(px * PX_TO_CM)}cm`;
}
function pt(px: number): string {
  return `${fmt(px * PX_TO_PT)}pt`;
}
function firstFamily(stack: string): string {
  return stack.split(',')[0]!.trim().replace(/^'|'$/g, '');
}
/**
 * Family name exported to ODP. Heavy weights carry their style name
 * ("Syne ExtraBold", "Space Grotesk Bold"): numeric weights alone made
 * Google Slides fall back to thinner faces, while named families resolve
 * to the matching static instance.
 */
function exportFamilyName(stack: string, weight: number): string {
  const base = firstFamily(stack);
  if (weight >= 900) return `${base} Black`;
  if (weight >= 800) return `${base} ExtraBold`;
  if (weight >= 700) return `${base} Bold`;
  return base;
}
/** CSS font-family list entry: names with spaces must be quoted or parsers (Google Slides) read them as separate families. */
function cssFamily(stack: string, weight = 400): string {
  return `'${exportFamilyName(stack, weight)}'`;
}
function encodeLine(line: string, preserve: boolean): string {
  if (!preserve) return esc(line);
  return line
    .split(/(\t| +)/g)
    .map((tok) => {
      if (tok === '\t') return '<text:tab/>';
      if (/^ +$/.test(tok)) return tok.length === 1 ? ' ' : `<text:s text:c="${tok.length}"/>`;
      return esc(tok);
    })
    .join('');
}

function fitForSlot(slot: TextSlotDef, text: string, voice: VoiceDef): FitResult {
  switch (slot.kind) {
    case 'display':
    case 'codeTitle':
      return fitText({
        text,
        width: slot.box.w,
        height: slot.box.h,
        minSize: slot.min ?? 24,
        maxSize: slot.max ?? 96,
        family: voice.displayFamily,
        weight: voice.displayWeight,
        lineHeight: voice.displayLineHeight,
      });
    case 'small':
      return layoutFixedText({
        text,
        width: slot.box.w,
        height: slot.box.h,
        size: SMALL_TEXT_PX,
        family: voice.textFamily,
        weight: voice.textWeight,
        lineHeight: SMALL_LINE_HEIGHT,
      });
    case 'label':
      return layoutFixedText({
        text,
        width: slot.box.w,
        height: slot.box.h,
        size: LABEL_PX,
        family: MONO_FAMILY,
        weight: MONO_WEIGHT,
        lineHeight: 1.3,
      });
    case 'code':
      return fitCode({ text, width: slot.box.w, height: slot.box.h, family: MONO_FAMILY, weight: MONO_WEIGHT });
  }
}

function paraFor(slot: TextSlotDef, fit: FitResult, voice: VoiceDef, color: string): Para {
  const base = { lines: fit.lines, size: fit.size, color, preserve: slot.kind === 'code' };
  switch (slot.kind) {
    case 'display':
    case 'codeTitle':
      return { ...base, family: voice.displayFamily, weight: voice.displayWeight, lineHeight: voice.displayLineHeight };
    case 'small':
      return { ...base, family: voice.textFamily, weight: voice.textWeight, lineHeight: SMALL_LINE_HEIGHT };
    case 'label':
      return { ...base, family: MONO_FAMILY, weight: MONO_WEIGHT, lineHeight: 1.3 };
    case 'code':
      return { ...base, family: MONO_FAMILY, weight: MONO_WEIGHT, lineHeight: CODE_LINE_HEIGHT };
  }
}

const TEXT_WIDEN = 1.04; // width margin so importer text insets/wrapping do not re-wrap exported lines (§12)

export async function generateOdp(pages: OdpPageInput[], options: GenerateOdpOptions = {}): Promise<Blob> {
  await ensureFontsLoaded();
  const pictures: Array<{ name: string; data: Uint8Array; mime: string }> = [];
  const pageShapes: Shape[][] = [];

  for (let pi = 0; pi < pages.length; pi++) {
    const page = pages[pi]!;
    const slide = page.slide;
    const voice = VOICES[page.voice];
    const colors: ThemeColors =
      slide.template === 'seccion'
        ? sectionColors(page.theme, slide.sectionStyle ?? 'inverted')
        : themeColors(page.theme);
    const geom = templateDef(slide.template).boxesForSlide(slide);
    const shapes: Shape[] = [{ type: 'rect', box: { x: 0, y: 0, w: 1920, h: 1080 }, color: colors.bg }];

    for (let i = 0; i < geom.images.length; i++) {
      const slot = slide.images[i] ?? null;
      const box = geom.images[i]!;
      const img = slot ? page.images.get(slot.assetId) : undefined;
      if (!slot || !img) continue;
      const assetMime = page.assetMimes?.get(slot.assetId);
      const baked = await bakeImage(img, slot, box, colors.bg, colors.accent, {
        maxScale: options.maxImageScale ?? 1.5,
        preferPng: slot.fit === 'contain' || assetMime === 'image/png' || assetMime === 'image/svg+xml',
      });
      const name = `Pictures/p${pi}-i${i}.${baked.ext}`;
      pictures.push({ name, data: baked.data, mime: baked.mime });
      shapes.push({ type: 'image', box: baked.frame, href: name });

      // Caption/credit pill as an editable filled text box over the image (§6/§12).
      const captionText = [slot.caption?.trim(), slot.credit?.trim()].filter(Boolean).join(' · ');
      if (captionText) {
        const maxW = box.w - 48;
        const fit = layoutFixedText({
          text: captionText,
          width: maxW - 44,
          height: 10000,
          size: LABEL_PX,
          family: MONO_FAMILY,
          weight: MONO_WEIGHT,
          lineHeight: 1.3,
        });
        const textW = maxLineWidth(fit.lines, LABEL_PX, MONO_FAMILY, MONO_WEIGHT);
        const h = fit.lines.length * LABEL_PX * 1.3 + 20;
        shapes.push({
          type: 'text',
          box: { x: box.x + 24, y: box.y + box.h - 24 - h, w: Math.min(maxW, textW + 44), h },
          captionFill: true,
          paras: [
            { lines: fit.lines, size: LABEL_PX, family: MONO_FAMILY, weight: MONO_WEIGHT, color: '#FFFFFF', lineHeight: 1.3 },
          ],
        });
      }
    }

    const isStacked =
      slide.template === 'titulo' || slide.template === 'seccion' || slide.template.startsWith('imagen-texto');
    if (isStacked) {
      const titleSlot = geom.texts.find((s) => s.field === 'title');
      const bodySlot = geom.texts.find((s) => s.field === 'body');
      const titleText = slide.texts.title ?? '';
      const bodyText = slide.texts.body ?? '';
      if (titleSlot && titleText) {
        const bodyFit = bodySlot && bodyText ? fitForSlot(bodySlot, bodyText, voice) : null;
        const reserve = bodyFit ? bodyFit.lines.length * SMALL_TEXT_PX * SMALL_LINE_HEIGHT + 40 : 0;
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
        const titleH = titleFit.lines.length * titleFit.size * voice.displayLineHeight;
        const bodyH = bodyFit ? bodyFit.lines.length * SMALL_TEXT_PX * SMALL_LINE_HEIGHT : 0;
        const totalH = titleH + (bodyFit ? 40 + bodyH : 0);
        const anchor =
          slide.template === 'seccion' ? 'bottom' : slide.template === 'titulo' ? (slide.anchor ?? 'top') : 'top';
        const startY =
          anchor === 'bottom'
            ? titleSlot.box.y + titleSlot.box.h - totalH
            : anchor === 'middle'
              ? titleSlot.box.y + (titleSlot.box.h - totalH) / 2
              : titleSlot.box.y;
        const paras: Para[] = [
          {
            lines: titleFit.lines,
            size: titleFit.size,
            family: voice.displayFamily,
            weight: voice.displayWeight,
            color: colors.fg,
            lineHeight: voice.displayLineHeight,
          },
        ];
        if (bodySlot && bodyFit) {
          paras.push({ ...paraFor(bodySlot, bodyFit, voice, colors.fg), marginTopPx: 40 });
        }
        shapes.push({
          type: 'text',
          box: { x: titleSlot.box.x, y: startY, w: titleSlot.box.w * TEXT_WIDEN, h: Math.max(totalH, 1) },
          paras,
        });
      }
    } else {
      for (const slot of geom.texts) {
        const text = slide.texts[slot.field] ?? '';
        if (!text) continue;
        const fit = fitForSlot(slot, text, voice);
        const para = paraFor(slot, fit, voice, colors.fg);
        shapes.push({
          type: 'text',
          // Frame height shrinks to the actual content: tall boxes made importers
          // center long text vertically and push it past the slot (overflow).
          box: {
            ...slot.box,
            w: Math.min(slot.box.w * TEXT_WIDEN, 1920 - slot.box.x),
            h: Math.max(1, para.lines.length * para.size * para.lineHeight),
          },
          paras: [para],
        });
      }
    }
    pageShapes.push(shapes);
  }

  // ---- automatic styles -------------------------------------------------
  const fontFaces = new Map<string, string>(); // decl name -> family name
  const textStyles = new Map<string, { name: string; para: Para }>();
  const bgStyles = new Map<string, string>(); // color -> style name
  const fontFaceName = (stack: string, weight = 400) => {
    const family = exportFamilyName(stack, weight);
    const name = family.replace(/[^A-Za-z0-9_-]/g, '-');
    fontFaces.set(name, family);
    return name;
  };
  const textStyleName = (para: Para) => {
    const key = `${para.family}|${para.weight}|${para.size}|${para.color}|${para.lineHeight}|${para.marginTopPx ?? 0}`;
    let entry = textStyles.get(key);
    if (!entry) {
      entry = { name: `T${textStyles.size}`, para };
      textStyles.set(key, entry);
    }
    return entry.name;
  };
  const bgStyleName = (color: string) => {
    let name = bgStyles.get(color);
    if (!name) {
      name = `BG${bgStyles.size}`;
      bgStyles.set(color, name);
    }
    return name;
  };
  // Force style registration for every paragraph before serializing shapes.
  for (const shapes of pageShapes)
    for (const shape of shapes) {
      if (shape.type === 'rect') bgStyleName(shape.color);
      if (shape.type === 'text') for (const para of shape.paras) textStyleName(para);
    }

  const styleDecls = [
    ...[...fontFaces.entries()].map(
      ([name, family]) => `<style:font-face style:name="${esc(name)}" svg:font-family="'${esc(family)}'"/>`,
    ),
    // Zero text insets: importer defaults (0.25cm sides / 0.13cm top) shifted every text box down-right in Google Slides.
    '<style:style style:name="F-none" style:family="graphic"><style:graphic-properties draw:fill="none" draw:stroke="none" fo:padding-left="0cm" fo:padding-right="0cm" fo:padding-top="0cm" fo:padding-bottom="0cm"/></style:style>',
    '<style:style style:name="CAP" style:family="graphic"><style:graphic-properties draw:fill="solid" draw:fill-color="#111111" draw:stroke="none"/></style:style>',
    ...[...bgStyles.entries()].map(
      ([color, name]) =>
        `<style:style style:name="${name}" style:family="graphic"><style:graphic-properties draw:fill="solid" draw:fill-color="${esc(color)}" draw:stroke="none"/></style:style>`,
    ),
    ...[...textStyles.values()].map(({ name, para }) => {
      const marginTop = para.marginTopPx ? ` fo:margin-top="${pt(para.marginTopPx)}"` : '';
      // Explicit line-height: without it importers substitute ~1.2 and long text overflows.
      const paraProps = `<style:paragraph-properties fo:line-height="${Math.round(para.lineHeight * 100)}%"${marginTop}/>`;
      const family = cssFamily(para.family, para.weight);
      const decl = fontFaceName(para.family, para.weight);
      return (
        // Paragraph style: these styles are referenced from <text:p>, which expects
        // paragraph styles. Using family="text" (character styles) made importers
        // (LibreOffice, Google Slides) drop the fonts entirely.
        `<style:style style:name="${name}" style:family="paragraph">${paraProps}` +
        `<style:text-properties style:font-name="${esc(decl)}" fo:font-family="${esc(family)}" fo:font-size="${pt(para.size)}" fo:font-weight="${para.weight}" fo:color="${esc(para.color)}"/></style:style>`
      );
    }),
  ].join('');

  const frameAttrs = (box: Box) =>
    `svg:x="${cm(box.x)}" svg:y="${cm(box.y)}" svg:width="${cm(box.w)}" svg:height="${cm(box.h)}"`;
  const serializeShape = (shape: Shape): string => {
    if (shape.type === 'rect') {
      // Shape elements carry their own geometry/style in ODF; wrapping <draw:rect/>
      // in a <draw:frame> (as for images/text) made importers drop the background.
      return `<draw:rect draw:style-name="${bgStyleName(shape.color)}" ${frameAttrs(shape.box)}/>`;
    }
    if (shape.type === 'image') {
      return `<draw:frame draw:style-name="F-none" ${frameAttrs(shape.box)}><draw:image xlink:type="simple" xlink:href="${esc(shape.href)}"/></draw:frame>`;
    }
    const paras = shape.paras
      .map((para) => {
        const style = textStyleName(para);
        if (!para.lines.length) return `<text:p text:style-name="${style}"/>`;
        return para.lines
          .map((line) => `<text:p text:style-name="${style}">${encodeLine(line, para.preserve ?? false)}</text:p>`)
          .join('');
      })
      .join('');
    return `<draw:frame draw:style-name="${shape.captionFill ? 'CAP' : 'F-none'}" ${frameAttrs(shape.box)}><draw:text-box>${paras}</draw:text-box></draw:frame>`;
  };

  const NS =
    'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" ' +
    'xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" ' +
    'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" ' +
    'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" ' +
    'xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" ' +
    'xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" ' +
    'xmlns:xlink="http://www.w3.org/1999/xlink"';
  const officeAttrs = `office:version="1.2"`;

  const pagesXml = pages
    .map((page, i) => {
      const inner = pageShapes[i]!.map(serializeShape).join('');
      return `<draw:page draw:name="${esc(page.slide.id)}" draw:master-page-name="Default">${inner}</draw:page>`;
    })
    .join('');

  const contentXml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<office:document-content ${NS} ${officeAttrs}>` +
    `<office:font-face-decls>${[...fontFaces.entries()]
      .map(([name, family]) => `<style:font-face style:name="${esc(name)}" svg:font-family="'${esc(family)}'"/>`)
      .join('')}</office:font-face-decls>` +
    `<office:automatic-styles>${styleDecls}</office:automatic-styles>` +
    `<office:body><office:presentation>${pagesXml}</office:presentation></office:body>` +
    `</office:document-content>`;

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<office:document-styles ${NS} ${officeAttrs}>` +
    `<office:styles></office:styles>` +
    // Page layouts and master pages belong in automatic-styles (ODF schema;
    // the validator rejects both inside office:styles).
    `<office:automatic-styles>` +
    `<style:page-layout style:name="L1"><style:page-layout-properties fo:page-width="28cm" fo:page-height="15.75cm" fo:margin="0cm" style:print-orientation="landscape"/></style:page-layout>` +
    `</office:automatic-styles>` +
    `<office:master-styles>` +
    `<style:master-page style:name="Default" style:page-layout-name="L1"/>` +
    `</office:master-styles></office:document-styles>`;

  const now = new Date().toISOString();
  const metaXml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<office:document-meta ${NS} ${officeAttrs}><office:meta>` +
    `<meta:generator xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0">ZOOMthing</meta:generator>` +
    `<dc:date xmlns:dc="http://purl.org/dc/elements/1.1/">${esc(now)}</dc:date>` +
    `<meta:creation-date xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0">${esc(now)}</meta:creation-date>` +
    `</office:meta></office:document-meta>`;

  const manifestEntries = [
    `<manifest:file-entry manifest:full-path="/" manifest:media-type="${MIME}"/>`,
    `<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>`,
    `<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>`,
    `<manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>`,
    `<manifest:file-entry manifest:full-path="Pictures/" manifest:media-type="application/binary"/>`,
    ...pictures.map(
      (p) => `<manifest:file-entry manifest:full-path="${esc(p.name)}" manifest:media-type="${p.mime}"/>`,
    ),
  ].join('');
  const manifestXml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">` +
    `${manifestEntries}</manifest:manifest>`;

  const files: Zippable = {
    mimetype: [encoder.encode(MIME), { level: 0 }],
    'content.xml': encoder.encode(contentXml),
    'styles.xml': encoder.encode(stylesXml),
    'meta.xml': encoder.encode(metaXml),
    'META-INF/manifest.xml': encoder.encode(manifestXml),
  };
  for (const p of pictures) files[p.name] = p.data;

  // Synchronous zip: the async worker-based API never settles in this environment
  // (headless Chrome), and decks are local/small enough that sync deflate is fine.
  const bytes = zipSync(files);
  return new Blob([bytes], { type: MIME });
}
