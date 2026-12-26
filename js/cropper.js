(()=>{
'use strict';
window.Sahl = window.Sahl || {};

const $ = id => document.getElementById(id);

let cropBaseImg = null;
let cropImg = null;
let cropQuad = [];
let cropK = 1;
let dragIndex = -1;
let activeCorner = 0;
let activeTarget = null;
let onApplyCallback = null;

function positionLoupe(pt) {
  const loupe = $('cropLoupe');
  if (!loupe || !cropImg) return;
  const onLeftSide = pt.x < cropImg.width * 0.45 && pt.y < cropImg.height * 0.45;
  loupe.classList.toggle('align-right', onLeftSide);
}

function drawLoupe(pt) {
  const loupe = $('cropLoupe');
  const lc = $('loupeCanvas');
  if (!loupe || !lc || !cropImg) return;
  positionLoupe(pt);
  loupe.classList.remove('hidden');
  const ctx = lc.getContext('2d');
  const zoom = 2.8;
  const viewSize = lc.width / zoom;
  ctx.fillStyle = '#0F1814';
  ctx.fillRect(0, 0, lc.width, lc.height);
  ctx.drawImage(
    cropImg,
    pt.x - viewSize / 2,
    pt.y - viewSize / 2,
    viewSize,
    viewSize,
    0,
    0,
    lc.width,
    lc.height
  );
}

function hideLoupe() {
  const loupe = $('cropLoupe');
  if (loupe) loupe.classList.add('hidden');
}

function updateCropMetrics() {
  const el = $('cropMeta');
  if (!el || !cropQuad || cropQuad.length !== 4 || !activeTarget) return;
  const { dist } = window.Sahl.cv;
  const topW = dist(cropQuad[0], cropQuad[1]);
  const botW = dist(cropQuad[3], cropQuad[2]);
  const leftH = dist(cropQuad[0], cropQuad[3]);
  const rightH = dist(cropQuad[1], cropQuad[2]);
  const wPx = Math.round((topW + botW) / 2);
  const hPx = Math.round((leftH + rightH) / 2);
  const mm = activeTarget.targetMm || { w: 85.6, h: 54 };
  const isPortrait = hPx > wPx * 1.06;
  const mmW = isPortrait ? Math.min(mm.w, mm.h) : Math.max(mm.w, mm.h);
  const mmH = isPortrait ? Math.max(mm.w, mm.h) : Math.min(mm.w, mm.h);
  const dpi = Math.round(Math.min((wPx / mmW) * 25.4, (hPx / mmH) * 25.4));
  const grade = dpi >= 240 ? 'ممتاز' : dpi >= 160 ? 'جيد' : 'منخفض';
  el.textContent = `منطقة القص: ${wPx} × ${hPx} بكسل · الدقة التقديرية: ~${dpi} DPI (${grade})`;
}

function drawCrop() {
  const c = $('cropCanvas');
  cropK = Math.min(1, 900 / cropImg.width, 620 / cropImg.height);
  c.width = Math.round(cropImg.width * cropK);
  c.height = Math.round(cropImg.height * cropK);
  const x = c.getContext('2d');
  x.drawImage(cropImg, 0, 0, c.width, c.height);

  // Darken outside polygon
  x.save();
  x.fillStyle = 'rgba(4, 15, 11, 0.52)';
  x.beginPath();
  x.rect(0, 0, c.width, c.height);
  cropQuad.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](p.x * cropK, p.y * cropK));
  x.closePath();
  x.fill('evenodd');
  x.restore();

  // Draw crisp boundary
  x.strokeStyle = '#10E8A4';
  x.lineWidth = 2.5;
  x.beginPath();
  cropQuad.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](p.x * cropK, p.y * cropK));
  x.closePath();
  x.stroke();

  // Subtle internal rule-of-thirds grid inside quad
  x.save();
  x.strokeStyle = 'rgba(255,255,255,0.28)';
  x.lineWidth = 1;
  const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  for (const t of [1 / 3, 2 / 3]) {
    const top = lerp(cropQuad[0], cropQuad[1], t);
    const bot = lerp(cropQuad[3], cropQuad[2], t);
    const left = lerp(cropQuad[0], cropQuad[3], t);
    const right = lerp(cropQuad[1], cropQuad[2], t);
    x.beginPath();
    x.moveTo(top.x * cropK, top.y * cropK);
    x.lineTo(bot.x * cropK, bot.y * cropK);
    x.moveTo(left.x * cropK, left.y * cropK);
    x.lineTo(right.x * cropK, right.y * cropK);
    x.stroke();
  }
  x.restore();

  // Corner handles (highlight dragging or keyboard-selected corner)
  cropQuad.forEach((p, idx) => {
    const cx = p.x * cropK, cy = p.y * cropK;
    const isDragging = idx === dragIndex;
    const isSelected = idx === activeCorner;
    x.beginPath();
    x.arc(cx, cy, isDragging ? 14 : isSelected ? 12 : 10, 0, Math.PI * 2);
    x.fillStyle = isDragging ? '#F59E0B' : isSelected ? '#34D399' : '#10E8A4';
    x.fill();
    x.lineWidth = isSelected ? 3 : 2.2;
    x.strokeStyle = isSelected ? '#FFFFFF' : '#06261C';
    x.stroke();
  });

  updateCropMetrics();
}

function pointerPos(e) {
  const c = $('cropCanvas');
  const r = c.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(cropImg.width, ((e.clientX - r.left) * c.width) / r.width / cropK)),
    y: Math.max(0, Math.min(cropImg.height, ((e.clientY - r.top) * c.height) / r.height / cropK))
  };
}

function applyCropNow() {
  if (!activeTarget || !onApplyCallback) return;
  const { orderQuad, warpCard, toURL } = window.Sahl.cv;
  const q = orderQuad(cropQuad);
  const { row, side, targetMm } = activeTarget;
  const warped = warpCard(cropImg, q, targetMm);
  const fineDeg = parseFloat($('cropFineAngle').value) || 0;
  const origCanvas = fineDeg === 0 ? cropBaseImg : cropImg;
  const prevItem = row[side] || {};
  onApplyCallback(row, side, {
    ...prevItem,
    src: toURL(warped),
    orig: toURL(origCanvas),
    quad: q,
    review: false,
    fullFrame: false,
    portrait: warped.height > warped.width * 1.06
  });
  $('cropModal').classList.add('hidden');
}

function initCropper(applyCb) {
  onApplyCallback = applyCb;
  const canvas = $('cropCanvas');

  canvas.addEventListener('pointerdown', e => {
    const p = pointerPos(e);
    const { dist } = window.Sahl.cv;
    dragIndex = cropQuad.reduce((best, q, i) => (dist(p, q) < dist(p, cropQuad[best]) ? i : best), 0);
    activeCorner = dragIndex;
    e.target.setPointerCapture(e.pointerId);
    cropQuad[dragIndex] = p;
    drawCrop();
    drawLoupe(p);
  });

  canvas.addEventListener('pointermove', e => {
    if (dragIndex < 0) return;
    const p = pointerPos(e);
    cropQuad[dragIndex] = p;
    drawCrop();
    drawLoupe(p);
  });

  ['pointerup', 'pointercancel'].forEach(evt => {
    canvas.addEventListener(evt, () => {
      if (dragIndex >= 0) {
        dragIndex = -1;
        drawCrop();
      }
      hideLoupe();
    });
  });

  $('cropRotate').onclick = () => {
    const { turn, rotateFine, orderQuad } = window.Sahl.cv;
    const h = cropImg.height;
    cropBaseImg = turn(cropBaseImg, 90);
    const fineDeg = parseFloat($('cropFineAngle').value) || 0;
    cropImg = rotateFine(cropBaseImg, fineDeg);
    cropQuad = orderQuad(cropQuad.map(p => ({ x: h - p.y, y: p.x })));
    drawCrop();
  };

  $('cropRotLeft').onclick = () => {
    const { turn, rotateFine, orderQuad } = window.Sahl.cv;
    const w = cropImg.width;
    cropBaseImg = turn(cropBaseImg, -90);
    const fineDeg = parseFloat($('cropFineAngle').value) || 0;
    cropImg = rotateFine(cropBaseImg, fineDeg);
    cropQuad = orderQuad(cropQuad.map(p => ({ x: p.y, y: w - p.x })));
    drawCrop();
  };

  $('cropFineAngle').oninput = e => {
    const deg = parseFloat(e.target.value) || 0;
    $('cropFineAngleVal').textContent = `${deg}°`;
    cropImg = window.Sahl.cv.rotateFine(cropBaseImg, deg);
    drawCrop();
  };

  $('cropResetFull').onclick = () => {
    cropQuad = [
      { x: 0, y: 0 },
      { x: cropImg.width, y: 0 },
      { x: cropImg.width, y: cropImg.height },
      { x: 0, y: cropImg.height }
    ];
    drawCrop();
    $('cvStatus').textContent = 'تم تحديد كامل إطار الصورة.';
  };

  $('cropAuto').onclick = async () => {
    const { tryLoadCV, findCards, dist } = window.Sahl.cv;
    $('cvStatus').textContent = 'جارٍ البحث عن حدود البطاقة…';
    try {
      await tryLoadCV();
      const found = findCards(cropImg);
      if (!found.length) {
        $('cvStatus').textContent = 'لم يتم العثور على حدود واضحة تلقائياً، يمكنك سحب الزوايا يدوياً بدقة بالعدسة المكبّرة.';
        return;
      }
      const center = q => ({ x: q.reduce((s, p) => s + p.x, 0) / 4, y: q.reduce((s, p) => s + p.y, 0) / 4 });
      const now = center(cropQuad);
      cropQuad = found.sort((a, b) => dist(center(a.quad), now) - dist(center(b.quad), now))[0].quad;
      drawCrop();
      $('cvStatus').textContent = 'تم تحديد الحواف! راجع الزوايا الأربع ثم اضغط اعتماد القص.';
    } catch (e) {
      $('cvStatus').textContent = 'تعذر الاكتشاف التلقائي، استخدم السحب اليدوي.';
    }
  };

  $('cropApply').onclick = applyCropNow;
  $('closeCrop').onclick = () => $('cropModal').classList.add('hidden');

  // Keyboard precision nudging while crop modal is open
  document.addEventListener('keydown', e => {
    const modal = $('cropModal');
    if (!modal || modal.classList.contains('hidden') || !cropImg) return;
    if (document.activeElement && document.activeElement.tagName === 'INPUT') return;

    const step = e.shiftKey ? 8 : 2;
    if (e.key === 'ArrowLeft') { e.preventDefault(); cropQuad[activeCorner].x = Math.max(0, cropQuad[activeCorner].x - step); drawCrop(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); cropQuad[activeCorner].x = Math.min(cropImg.width, cropQuad[activeCorner].x + step); drawCrop(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); cropQuad[activeCorner].y = Math.max(0, cropQuad[activeCorner].y - step); drawCrop(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); cropQuad[activeCorner].y = Math.min(cropImg.height, cropQuad[activeCorner].y + step); drawCrop(); }
    else if (e.key === 'Tab' && !e.shiftKey && document.activeElement === $('cropModal')) {
      e.preventDefault();
      activeCorner = (activeCorner + 1) % 4;
      drawCrop();
    }
  });
}

async function openCrop(row, side, targetMm) {
  const { canvasFromSrc } = window.Sahl.cv;
  const it = row[side];
  if (!it) return;
  activeTarget = { row, side, targetMm };
  activeCorner = 0;
  $('cvStatus').textContent = '';
  $('cropFineAngle').value = 0;
  $('cropFineAngleVal').textContent = '0°';
  cropBaseImg = await canvasFromSrc(it.orig || it.src);
  cropImg = cropBaseImg;
  const q = it.quad || [
    { x: 0, y: 0 },
    { x: cropImg.width, y: 0 },
    { x: cropImg.width, y: cropImg.height },
    { x: 0, y: cropImg.height }
  ];
  cropQuad = q.map(p => ({ ...p }));
  $('cropModal').classList.remove('hidden');
  drawCrop();
}

window.Sahl.cropper = { initCropper, openCrop };
})();
