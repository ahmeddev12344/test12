(()=>{
'use strict';
window.Sahl = window.Sahl || {};

const { A4_W, A4_H, SIZE_PRESETS, getSizeMm, expandRows, computeLayout } = window.Sahl.printLayout;

function resolveCardAdjust(item, globalAdjust) {
  if (item && item.adjust && item.adjust.custom) {
    return item.adjust;
  }
  return globalAdjust;
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawWatermarkOnCanvas(ctx, x, y, w, h, watermark) {
  if (!watermark || !watermark.enabled) return;
  const text = String(watermark.text || 'نسخة للمراجعة فقط').trim();
  if (!text) return;
  const alpha = Math.max(0.05, Math.min(0.45, Number(watermark.opacity) || 0.16));
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(-0.42);
  ctx.fillStyle = `rgba(15, 23, 42, ${alpha})`;
  const fontSize = Math.max(12, Math.round(Math.min(w, h) * 0.13));
  ctx.font = `700 ${fontSize}px "IBM Plex Sans Arabic", Tahoma, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0, w * 1.15);
  ctx.restore();
}

async function exportImage(card, stateOrAdjust, dpi = 200) {
  const { canvasFromSrc, processCanvasEnhancement, toURL } = window.Sahl.cv;
  const isFullState = stateOrAdjust && 'adjust' in stateOrAdjust;
  const globalAdjust = isFullState ? stateOrAdjust.adjust : stateOrAdjust;
  const cardFit = isFullState && stateOrAdjust.cardFit === 'cover' ? 'cover' : 'contain';
  const rounded = !!(isFullState && stateOrAdjust.roundedCorners);
  const watermark = isFullState ? stateOrAdjust.watermark : null;

  const effectiveAdjust = resolveCardAdjust(card.item, globalAdjust);
  const w = card.boxW;
  const h = card.boxH;
  const width = Math.round(w * dpi / 25.4);
  const height = Math.round(h * dpi / 25.4);
  const source = await canvasFromSrc(card.item.src, Math.max(width, height));
  processCanvasEnhancement(source, effectiveAdjust);

  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  if (rounded) {
    drawRoundedRectPath(ctx, 0, 0, width, height, Math.round(3.18 * dpi / 25.4));
    ctx.clip();
  }
  const fit = cardFit === 'cover'
    ? Math.max(width / source.width, height / source.height)
    : Math.min(width / source.width, height / source.height);
  const iw = source.width * fit;
  const ih = source.height * fit;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, (width - iw) / 2, (height - ih) / 2, iw, ih);
  drawWatermarkOnCanvas(ctx, 0, 0, width, height, watermark);
  ctx.restore();

  return {
    url: toURL(c, 0.96),
    canvas: c,
    w,
    h,
    x: card.x,
    y: card.y
  };
}

// Outward crop marks with a 0.8mm clearance so marks never stain card corners.
function cutMarksHtml(x, y, w, h, unit = '%') {
  const gap = 0.8;
  const len = 3.2;
  const ux = v => (unit === '%' ? `${v / 2.1}%` : `${v}mm`);
  const uy = v => (unit === '%' ? `${v / 2.97}%` : `${v}mm`);
  const cls = unit === '%' ? 'preview-cutmark' : 'print-cut';
  const tick = (lx, ly, lw, lh, borders) =>
    `<span class="${cls}" style="left:${ux(lx)};top:${uy(ly)};width:${ux(lw)};height:${uy(lh)};${borders}"></span>`;
  return [
    // Top-left outward
    tick(x - gap - len, y, len, 0.3, 'border-top-width:1px'),
    tick(x, y - gap - len, 0.3, len, 'border-left-width:1px'),
    // Top-right outward
    tick(x + w + gap, y, len, 0.3, 'border-top-width:1px'),
    tick(x + w, y - gap - len, 0.3, len, 'border-left-width:1px'),
    // Bottom-left outward
    tick(x - gap - len, y + h, len, 0.3, 'border-top-width:1px'),
    tick(x, y + h + gap, 0.3, len, 'border-left-width:1px'),
    // Bottom-right outward
    tick(x + w + gap, y + h, len, 0.3, 'border-top-width:1px'),
    tick(x + w, y + h + gap, 0.3, len, 'border-left-width:1px')
  ].join('');
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

async function renderSheetPreviewHtml(page, state, resolvedUrls) {
  const wmEnabled = !!(state.watermark && state.watermark.enabled);
  const wmText = wmEnabled ? String(state.watermark.text || 'نسخة للمراجعة فقط').trim() : '';
  const wmAlpha = wmEnabled ? Math.max(0.05, Math.min(0.45, Number(state.watermark.opacity) || 0.16)) : 0;
  const coverCls = state.cardFit === 'cover' ? 'fit-cover' : '';
  const roundCls = state.roundedCorners ? 'rounded' : '';

  const items = page.cards.map(c => {
    const key = c.item.adjust && c.item.adjust.custom
      ? `${c.item.src}::${c.item.adjust.mode}|${c.item.adjust.brightness}|${c.item.adjust.contrast}|${c.item.adjust.sharpness}`
      : c.item.src;
    const src = resolvedUrls.get(key) || resolvedUrls.get(c.item.src) || c.item.src;
    const borderCls = state.cardBorder ? 'with-border' : '';
    const labelHtml = state.showLabels && c.label
      ? `<span class="preview-card-label" data-label-row="${escapeHtml(c.rowObj.id)}">${escapeHtml(c.label)}</span>`
      : '';
    const wmHtml = wmEnabled && wmText
      ? `<span class="preview-card-watermark" style="opacity:${Math.min(0.85, wmAlpha * 2.2)}">${escapeHtml(wmText)}</span>`
      : '';
    const marks = state.cutMarks ? cutMarksHtml(c.x, c.y, c.boxW, c.boxH, '%') : '';
    return `${marks}<div class="preview-card-box ${borderCls} ${coverCls} ${roundCls}" style="left:${c.x / 2.1}%;top:${c.y / 2.97}%;width:${c.boxW / 2.1}%;height:${c.boxH / 2.97}%"><img src="${src}" alt="">${wmHtml}${labelHtml}</div>`;
  }).join('');
  return `<div class="preview-paper">${items}</div>`;
}

async function printBuild(state) {
  const root = document.getElementById('printRoot');
  root.innerHTML = '';
  const pages = computeLayout(state);
  for (const p of pages) {
    const sheet = document.createElement('div');
    sheet.className = 'print-sheet';
    for (const c of p.cards) {
      const e = await exportImage(c, state, state.dpi);
      if (state.cutMarks) {
        sheet.insertAdjacentHTML('beforeend', cutMarksHtml(e.x, e.y, e.w, e.h, 'mm'));
      }
      const box = document.createElement('div');
      box.className = `print-card ${state.cardBorder ? 'with-border' : ''} ${state.roundedCorners ? 'rounded' : ''}`;
      box.style.cssText = `left:${e.x}mm;top:${e.y}mm;width:${e.w}mm;height:${e.h}mm`;
      const img = new Image();
      img.src = e.url;
      await img.decode();
      box.appendChild(img);
      if (state.showLabels && c.label) {
        const lbl = document.createElement('div');
        lbl.className = 'print-label';
        lbl.textContent = c.label;
        box.appendChild(lbl);
      }
      sheet.appendChild(box);
    }
    root.appendChild(sheet);
  }
}

/* ===== ورقة اختبار المعايرة الدقيقة للوجهين ===== */
function buildCalibrationSheetCanvases(dpi = 200) {
  const pxMm = dpi / 25.4;
  const W = Math.round(A4_W * pxMm);
  const H = Math.round(A4_H * pxMm);

  const makeSheet = (isBack) => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);

    const cx = (A4_W / 2) * pxMm;
    const cy = (A4_H / 2) * pxMm;
    const boxW = 85.6 * pxMm;
    const boxH = 54 * pxMm;
    const bx = cx - boxW / 2;
    const by = cy - boxH / 2;

    // Outer card box
    ctx.strokeStyle = isBack ? '#0D6E52' : '#0F172A';
    ctx.lineWidth = Math.max(1.5, 0.35 * pxMm);
    ctx.strokeRect(bx, by, boxW, boxH);

    // Center crosshairs
    ctx.strokeStyle = isBack ? '#0D6E52' : '#DC2626';
    ctx.lineWidth = Math.max(1, 0.25 * pxMm);
    ctx.beginPath();
    ctx.moveTo(cx - 18 * pxMm, cy);
    ctx.lineTo(cx + 18 * pxMm, cy);
    ctx.moveTo(cx, cy - 18 * pxMm);
    ctx.lineTo(cx, cy + 18 * pxMm);
    ctx.stroke();

    // Millimeter scale ticks (-8..+8 mm) on back or front
    ctx.font = `600 ${Math.round(2.6 * pxMm)}px Tahoma, Arial, sans-serif`;
    ctx.fillStyle = '#334155';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let mm = -8; mm <= 8; mm += 2) {
      if (mm === 0) continue;
      const tickX = cx + mm * pxMm;
      const tickY = cy + mm * pxMm;
      ctx.beginPath();
      ctx.moveTo(tickX, cy - 2 * pxMm);
      ctx.lineTo(tickX, cy + 2 * pxMm);
      ctx.moveTo(cx - 2 * pxMm, tickY);
      ctx.lineTo(cx + 2 * pxMm, tickY);
      ctx.stroke();
    }

    // Header & Instructions
    ctx.direction = 'rtl';
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 ${Math.round(4.6 * pxMm)}px "IBM Plex Sans Arabic", Tahoma, Arial, sans-serif`;
    ctx.fillText(
      isBack ? 'ورقة معايرة سهل PRO — صفحة الظهر (الوجه الثاني)' : 'ورقة معايرة سهل PRO — صفحة الوجه (الوجه الأول)',
      cx,
      24 * pxMm
    );

    ctx.fillStyle = '#475569';
    ctx.font = `500 ${Math.round(3.1 * pxMm)}px "IBM Plex Sans Arabic", Tahoma, Arial, sans-serif`;
    ctx.fillText(
      'اطبع الصفحتين على الوجهين (مقياس 100% — القلب على الحافة الطويلة) ثم قس الفرق بين الصليبتين أمام الضوء.',
      cx,
      33 * pxMm
    );
    ctx.fillText(
      'كل شرطة على المحاور تساوي 2 مليمتر. أدخل مقدار الإزاحة (X و Y) في تبويب المعايرة.',
      cx,
      40 * pxMm
    );

    // Corner orientation markers
    ctx.fillStyle = isBack ? '#0D6E52' : '#DC2626';
    ctx.font = `700 ${Math.round(3.4 * pxMm)}px Tahoma, Arial, sans-serif`;
    ctx.fillText(isBack ? 'BACK · L' : 'FRONT · R', bx + boxW / 2, by - 5 * pxMm);

    return c;
  };

  return [makeSheet(false), makeSheet(true)];
}

async function printCalibrationSheet() {
  const root = document.getElementById('printRoot');
  root.innerHTML = '';
  const canvases = buildCalibrationSheetCanvases(200);
  for (const canvas of canvases) {
    const sheet = document.createElement('div');
    sheet.className = 'print-sheet';
    const img = new Image();
    img.src = canvas.toDataURL('image/png');
    img.style.cssText = 'width:210mm;height:296mm;display:block;object-fit:contain';
    await img.decode();
    sheet.appendChild(img);
    root.appendChild(sheet);
  }
}

function renderLabelCanvas(text, maxWidthMm) {
  const c = document.createElement('canvas');
  c.width = Math.round(maxWidthMm * 8);
  c.height = 44;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.font = '600 22px "IBM Plex Sans Arabic", Tahoma, Arial, sans-serif';
  ctx.fillStyle = '#334155';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, c.width / 2, c.height / 2, c.width - 12);
  return c.toDataURL('image/png');
}

async function buildPDF(state, onProgress) {
  const { PDFDocument, rgb } = window.PDFLib;
  const pdf = await PDFDocument.create();
  if (state.projectName) pdf.setTitle(String(state.projectName));
  pdf.setCreator('Sahl PRO');
  const mm = v => (v * 72) / 25.4;
  const pages = computeLayout(state);

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const p = pages[pIdx];
    if (onProgress) onProgress(pIdx + 1, pages.length);
    const page = pdf.addPage([mm(A4_W), mm(A4_H)]);
    for (const c of p.cards) {
      const e = await exportImage(c, state, state.dpi);
      const jpg = await pdf.embedJpg(e.url);
      const px = mm(e.x);
      const py = mm(A4_H - e.y - e.h);
      const pw = mm(e.w);
      const ph = mm(e.h);

      page.drawImage(jpg, { x: px, y: py, width: pw, height: ph });

      if (state.cardBorder) {
        const corners = [
          { x: px, y: py }, { x: px + pw, y: py },
          { x: px + pw, y: py + ph }, { x: px, y: py + ph }
        ];
        for (let i = 0; i < 4; i++) {
          page.drawLine({
            start: corners[i],
            end: corners[(i + 1) % 4],
            color: rgb(0.75, 0.8, 0.84),
            thickness: 0.6
          });
        }
      }

      if (state.cutMarks) {
        const gap = mm(0.8);
        const len = mm(3.2);
        const col = rgb(0.3, 0.35, 0.4);
        const opts = { thickness: 0.6, color: col };
        // Outward crop marks at all 4 corners
        page.drawLine({ start: { x: px - gap - len, y: py }, end: { x: px - gap, y: py }, ...opts });
        page.drawLine({ start: { x: px, y: py - gap - len }, end: { x: px, y: py - gap }, ...opts });

        page.drawLine({ start: { x: px + pw + gap, y: py }, end: { x: px + pw + gap + len, y: py }, ...opts });
        page.drawLine({ start: { x: px + pw, y: py - gap - len }, end: { x: px + pw, y: py - gap }, ...opts });

        page.drawLine({ start: { x: px - gap - len, y: py + ph }, end: { x: px - gap, y: py + ph }, ...opts });
        page.drawLine({ start: { x: px, y: py + ph + gap }, end: { x: px, y: py + ph + gap + len }, ...opts });

        page.drawLine({ start: { x: px + pw + gap, y: py + ph }, end: { x: px + pw + gap + len, y: py + ph }, ...opts });
        page.drawLine({ start: { x: px + pw, y: py + ph + gap }, end: { x: px + pw, y: py + ph + gap + len }, ...opts });
      }

      if (state.showLabels && c.label) {
        const lblPng = await pdf.embedPng(renderLabelCanvas(c.label, e.w));
        const lw = pw;
        const lh = mm(4.2);
        page.drawImage(lblPng, { x: px, y: py - lh - mm(0.8), width: lw, height: lh });
      }
    }
  }
  return new Blob([await pdf.save()], { type: 'application/pdf' });
}

function dataUrlToUint8(url) {
  const b64 = url.split(',')[1] || '';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

// Render all raster formats through the same physical sheet coordinates.
async function buildSheetCanvas(page, state) {
  const dpi = state.dpi === 300 ? 300 : 200;
  const pxMm = dpi / 25.4;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(A4_W * pxMm);
  canvas.height = Math.round(A4_H * pxMm);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (const card of page.cards) {
    const image = await exportImage(card, state, dpi);
    const x = image.x * pxMm, y = image.y * pxMm;
    const w = image.w * pxMm, h = image.h * pxMm;
    ctx.drawImage(image.canvas, x, y, w, h);
    if (state.cardBorder) {
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = Math.max(1, 0.25 * pxMm);
      if (state.roundedCorners) {
        drawRoundedRectPath(ctx, x, y, w, h, 3.18 * pxMm);
        ctx.stroke();
      } else {
        ctx.strokeRect(x, y, w, h);
      }
    }
    if (state.cutMarks) {
      const gap = 0.8 * pxMm;
      const len = 3.2 * pxMm;
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = Math.max(1, 0.28 * pxMm);
      ctx.beginPath();
      ctx.moveTo(x - gap - len, y); ctx.lineTo(x - gap, y);
      ctx.moveTo(x, y - gap - len); ctx.lineTo(x, y - gap);

      ctx.moveTo(x + w + gap, y); ctx.lineTo(x + w + gap + len, y);
      ctx.moveTo(x + w, y - gap - len); ctx.lineTo(x + w, y - gap);

      ctx.moveTo(x - gap - len, y + h); ctx.lineTo(x - gap, y + h);
      ctx.moveTo(x, y + h + gap); ctx.lineTo(x, y + h + gap + len);

      ctx.moveTo(x + w + gap, y + h); ctx.lineTo(x + w + gap + len, y + h);
      ctx.moveTo(x + w, y + h + gap); ctx.lineTo(x + w, y + h + gap + len);
      ctx.stroke();
    }
    if (state.showLabels && card.label) {
      ctx.font = '600 ' + Math.round(3.1 * pxMm) + 'px "IBM Plex Sans Arabic", Tahoma, Arial, sans-serif';
      ctx.fillStyle = '#334155';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.direction = 'rtl';
      ctx.fillText(card.label, x + w / 2, y + h + 1.2 * pxMm, w);
    }
  }
  return canvas;
}

// Word pages use a page-anchored image to preserve the same A4 placement.
async function buildWord(state, onProgress) {
  const { Document, Packer, Paragraph, ImageRun, HorizontalPositionRelativeFrom,
    VerticalPositionRelativeFrom, TextWrappingType } = window.docx;
  const pages = computeLayout(state);
  const sections = [];
  for (let i = 0; i < pages.length; i++) {
    if (onProgress) onProgress(i + 1, pages.length);
    const canvas = await buildSheetCanvas(pages[i], state);
    const data = dataUrlToUint8(canvas.toDataURL('image/png'));
    const image = new ImageRun({
      type: 'png', data,
      transformation: { width: 210 * 96 / 25.4, height: 297 * 96 / 25.4 },
      floating: {
        horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: 0 },
        verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: 0 },
        wrap: { type: TextWrappingType.NONE },
        behindDocument: true, allowOverlap: true
      }
    });
    sections.push({
      properties: { page: {
        size: { width: 11906, height: 16838 },
        margin: { top: 0, bottom: 0, left: 0, right: 0, header: 0, footer: 0, gutter: 0 }
      } },
      children: [new Paragraph({ spacing: { before: 0, after: 0, line: 20 }, children: [image] })]
    });
  }
  return Packer.toBlob(new Document({ sections }));
}

function sanitizeFilename(name, fallback = 'sahl-documents') {
  const clean = String(name || '').trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-');
  return clean || fallback;
}

async function buildPNGSheets(state, onProgress) {
  const blobs = [];
  const cleanState = {
    ...state,
    cutMarks: false,
    cardBorder: false,
    showLabels: false,
    watermark: { ...(state.watermark || {}), enabled: false }
  };
  const pages = computeLayout(cleanState);
  const base = sanitizeFilename(state.projectName, 'sahl-a4');
  for (let i = 0; i < pages.length; i++) {
    if (onProgress) onProgress(i + 1, pages.length);
    const canvas = await buildSheetCanvas(pages[i], cleanState);
    const blob = await new Promise((resolve, reject) => canvas.toBlob(
      result => result ? resolve(result) : reject(new Error('PNG export failed')), 'image/png'));
    blobs.push({ name: `${base}-page-${i + 1}.png`, blob });
  }
  return blobs;
}

function downloadBlob(blob, name) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function downloadSingleCard(item, globalAdjust, filename) {
  const { canvasFromSrc, processCanvasEnhancement } = window.Sahl.cv;
  const adj = resolveCardAdjust(item, globalAdjust);
  const c = await canvasFromSrc(item.src, 2400);
  processCanvasEnhancement(c, adj);
  const blob = await new Promise(res => c.toBlob(res, 'image/png'));
  downloadBlob(blob, filename);
}

window.Sahl.layout = {
  SIZE_PRESETS,
  getSizeMm,
  computeLayout,
  expandRows,
  resolveCardAdjust,
  renderSheetPreviewHtml,
  printBuild,
  printCalibrationSheet,
  buildPDF,
  buildWord,
  buildPNGSheets,
  downloadSingleCard,
  downloadBlob,
  sanitizeFilename
};
})();
