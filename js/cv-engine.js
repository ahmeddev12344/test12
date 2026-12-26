(()=>{
'use strict';
window.Sahl = window.Sahl || {};

const CARD_W = 1011;
const CARD_H = 638; // 85.6x54mm @ 300 DPI

let cvReady = null;
let cvLoaded = false;

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const toURL = (c, q = 0.93) => c.toDataURL('image/jpeg', q);

function setEngineStatus(mode, text) {
  const badge = document.getElementById('engineBadge');
  const txt = document.getElementById('engineBadgeText');
  if (!badge || !txt) return;
  badge.classList.remove('ready', 'offline');
  if (mode) badge.classList.add(mode);
  txt.textContent = text;
}

function loadCV() {
  if (cvLoaded) return Promise.resolve();
  if (cvReady) return cvReady;
  const script = document.getElementById('cvLibrary');
  if (!window.cv && ((script && script.dataset.failed) || !script || navigator.onLine === false)) {
    setEngineStatus('offline', 'وضع محلي (قص يدوي ومساعد)');
    return Promise.reject(new Error('opencv unavailable'));
  }
  cvReady = new Promise((resolve, reject) => {
    const t0 = Date.now();
    const wait = () => {
      if (!window.cv && ((script && script.dataset.failed) || navigator.onLine === false)) {
        cvReady = null;
        setEngineStatus('offline', 'وضع محلي (قص يدوي ومساعد)');
        return reject(new Error('opencv unavailable'));
      }
      if (window.cv && window.cv.Mat) {
        cvLoaded = true;
        setEngineStatus('ready', 'محرك القص التلقائي جاهز');
        return resolve();
      }
      if (window.cv && typeof window.cv.then === 'function' && !wait.hooked) {
        wait.hooked = true;
        window.cv.then(m => {
          delete m.then;
          window.cv = m;
        });
      }
      if (Date.now() - t0 > 20000) {
        cvReady = null;
        setEngineStatus('offline', 'وضع محلي (قص يدوي ومساعد)');
        return reject(new Error('opencv timeout'));
      }
      setTimeout(wait, 120);
    };
    wait();
  });
  return cvReady;
}

// Local detection remains available while the optional OpenCV library loads.
async function tryLoadCV() {
  await Promise.race([
    loadCV().catch(() => {}),
    new Promise(resolve => setTimeout(resolve, 1200))
  ]);
}

function orderQuad(p) {
  const c = {
    x: p.reduce((s, q) => s + q.x, 0) / 4,
    y: p.reduce((s, q) => s + q.y, 0) / 4
  };
  const s = [...p].sort((a, b) => Math.atan2(a.y - c.y, a.x - c.x) - Math.atan2(b.y - c.y, b.x - c.x));
  let k = 0;
  s.forEach((q, i) => {
    if (q.x + q.y < s[k].x + s[k].y) k = i;
  });
  return [0, 1, 2, 3].map(i => s[(k + i) % 4]);
}

function turn(canvas, deg) {
  const norm = ((deg % 360) + 360) % 360;
  if (norm === 0) return canvas;
  const swap = norm === 90 || norm === 270;
  const c = document.createElement('canvas');
  c.width = swap ? canvas.height : canvas.width;
  c.height = swap ? canvas.width : canvas.height;
  const ctx = c.getContext('2d');
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((norm * Math.PI) / 180);
  ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return c;
}

function sampleBorderColor(canvas) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  if (w < 4 || h < 4) return '#FFFFFF';
  const d = ctx.getImageData(0, 0, w, h).data;
  const pts = [
    [2, 2], [w - 3, 2], [2, h - 3], [w - 3, h - 3],
    [w >> 1, 2], [w >> 1, h - 3], [2, h >> 1], [w - 3, h >> 1]
  ];
  let r = 0, g = 0, b = 0;
  for (const [x, y] of pts) {
    const i = (y * w + x) * 4;
    r += d[i]; g += d[i + 1]; b += d[i + 2];
  }
  const n = pts.length;
  return `rgb(${Math.round(r / n)}, ${Math.round(g / n)}, ${Math.round(b / n)})`;
}

function rotateFine(canvas, deg) {
  if (!deg) return canvas;
  const rad = (deg * Math.PI) / 180;
  const c = document.createElement('canvas');
  c.width = canvas.width;
  c.height = canvas.height;
  const ctx = c.getContext('2d');
  ctx.fillStyle = sampleBorderColor(canvas);
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate(rad);
  ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return c;
}

function rotateQuad(quad, width, height, deg) {
  if (!Array.isArray(quad) || quad.length !== 4) return quad;
  const norm = ((deg % 360) + 360) % 360;
  if (norm === 0) return quad.map(p => ({ ...p }));
  const mapped = quad.map(p => {
    if (norm === 90) return { x: height - p.y, y: p.x };
    if (norm === 180) return { x: width - p.x, y: height - p.y };
    if (norm === 270) return { x: p.y, y: width - p.x };
    return { ...p };
  });
  return orderQuad(mapped);
}

function splitCanvas(canvas, direction = 'auto') {
  const w = canvas.width, h = canvas.height;
  const verticalSplit = direction === 'vertical' || (direction === 'auto' && w > h * 1.15);
  const makeSlice = (sx, sy, sw, sh) => {
    const out = document.createElement('canvas');
    out.width = Math.max(10, Math.round(sw));
    out.height = Math.max(10, Math.round(sh));
    out.getContext('2d').drawImage(canvas, sx, sy, sw, sh, 0, 0, out.width, out.height);
    return out;
  };
  if (verticalSplit) {
    // RTL reading order: right half is first (front), left half is second (back)
    const half = Math.floor(w / 2);
    return [makeSlice(half, 0, w - half, h), makeSlice(0, 0, half, h)];
  }
  const half = Math.floor(h / 2);
  return [makeSlice(0, 0, w, half), makeSlice(0, half, w, h - half)];
}

/* ===== حل معادلات التحويل المنظوري (Homography 3x3) للعمل حتى بدون إنترنت ===== */
function solveLinearSystem(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < n; i++) {
    let maxRow = i;
    for (let r = i + 1; r < n; r++) {
      if (Math.abs(M[r][i]) > Math.abs(M[maxRow][i])) maxRow = r;
    }
    [M[i], M[maxRow]] = [M[maxRow], M[i]];
    const pivot = M[i][i] || 1e-12;
    for (let j = i; j <= n; j++) M[i][j] /= pivot;
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = M[r][i];
      for (let j = i; j <= n; j++) M[r][j] -= f * M[i][j];
    }
  }
  return M.map(row => row[n]);
}

function computeHomography(srcPts, dstPts) {
  // Maps dst -> src so we can sample cleanly per output pixel
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const x = dstPts[i].x, y = dstPts[i].y;
    const u = srcPts[i].x, v = srcPts[i].y;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solveLinearSystem(A, b);
  return [...h, 1];
}

function warpCardJS(canvas, q, outW, outH) {
  const dstPts = [
    { x: 0, y: 0 },
    { x: outW, y: 0 },
    { x: outW, y: outH },
    { x: 0, y: outH }
  ];
  const H = computeHomography(q, dstPts);
  const srcCtx = canvas.getContext('2d');
  const sw = canvas.width, sh = canvas.height;
  const srcData = srcCtx.getImageData(0, 0, sw, sh).data;
  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const outCtx = out.getContext('2d');
  const outImg = outCtx.createImageData(outW, outH);
  const dst = outImg.data;

  const h0 = H[0], h1 = H[1], h2 = H[2];
  const h3 = H[3], h4 = H[4], h5 = H[5];
  const h6 = H[6], h7 = H[7];

  for (let y = 0; y < outH; y++) {
    const rowOff = y * outW * 4;
    for (let x = 0; x < outW; x++) {
      const denom = h6 * x + h7 * y + 1;
      const sx = (h0 * x + h1 * y + h2) / denom;
      const sy = (h3 * x + h4 * y + h5) / denom;
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(sx)));
      const y0 = Math.max(0, Math.min(sh - 1, Math.floor(sy)));
      const x1 = Math.min(sw - 1, x0 + 1);
      const y1 = Math.min(sh - 1, y0 + 1);
      const fx = Math.max(0, Math.min(1, sx - x0));
      const fy = Math.max(0, Math.min(1, sy - y0));

      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const di = rowOff + x * 4;
      dst[di] = srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
      dst[di + 1] = srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11;
      dst[di + 2] = srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11;
      dst[di + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  return out;
}

function getTargetDims(quad, targetMm) {
  const topW = dist(quad[0], quad[1]);
  const botW = dist(quad[3], quad[2]);
  const leftH = dist(quad[0], quad[3]);
  const rightH = dist(quad[1], quad[2]);
  const avgW = (topW + botW) / 2;
  const avgH = (leftH + rightH) / 2;
  const isPortrait = avgH > avgW * 1.06;

  if (targetMm && targetMm.w && targetMm.h) {
    const pxPerMm = 300 / 25.4;
    const targetPortrait = targetMm.h > targetMm.w;
    let w = Math.round(targetMm.w * pxPerMm);
    let h = Math.round(targetMm.h * pxPerMm);
    if (isPortrait !== targetPortrait) {
      [w, h] = [h, w];
    }
    return { q: quad, w, h, isPortrait };
  }

  // Preserve natural portrait or landscape aspect ratio at high resolution
  const ratio = Math.max(0.45, Math.min(2.2, avgW / Math.max(1, avgH)));
  if (isPortrait) {
    const h = 1080;
    const w = Math.round(h * ratio);
    return { q: quad, w, h, isPortrait: true };
  }
  const w = CARD_W;
  const h = Math.round(w / ratio);
  return { q: quad, w, h: Math.max(420, Math.min(900, h)), isPortrait: false };
}

function warpCard(canvas, quad, targetMm = null) {
  const { q, w, h } = getTargetDims(quad, targetMm);
  if (cvLoaded && window.cv && window.cv.Mat) {
    const src = cv.imread(canvas);
    const dst = new cv.Mat();
    const a = cv.matFromArray(4, 1, cv.CV_32FC2, q.flatMap(p => [p.x, p.y]));
    const b = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, w, 0, w, h, 0, h]);
    const M = cv.getPerspectiveTransform(a, b);
    cv.warpPerspective(src, dst, M, new cv.Size(w, h), cv.INTER_CUBIC, cv.BORDER_REPLICATE);
    const out = document.createElement('canvas');
    cv.imshow(out, dst);
    [src, dst, a, b, M].forEach(m => m.delete());
    return out;
  }
  return warpCardJS(canvas, q, w, h);
}

/* ===== الكشف التلقائي عن البطاقات (OpenCV + Fallback محلي) ===== */
function findCardsJS(canvas) {
  const scale = Math.min(1, 500 / Math.max(canvas.width, canvas.height));
  const W = Math.max(20, Math.round(canvas.width * scale));
  const H = Math.max(20, Math.round(canvas.height * scale));
  const small = document.createElement('canvas');
  small.width = W;
  small.height = H;
  const ctx = small.getContext('2d');
  ctx.drawImage(canvas, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;

  const edge = [[], [], []];
  for (let y = 0; y < H; y += 4) {
    for (let x = 0; x < W; x += 4) {
      if (x < 8 || y < 8 || x > W - 9 || y > H - 9) {
        const i = (y * W + x) * 4;
        edge[0].push(d[i]);
        edge[1].push(d[i + 1]);
        edge[2].push(d[i + 2]);
      }
    }
  }
  const bg = edge.map(a => a.sort((p, q) => p - q)[a.length >> 1] || 128);
  const fg = new Uint8Array(W * H);
  const rowHits = new Int32Array(H);
  for (let y = 2; y < H - 2; y++) {
    for (let x = 2; x < W - 2; x++) {
      const i = (y * W + x) * 4;
      const diff = Math.max(Math.abs(d[i] - bg[0]), Math.abs(d[i + 1] - bg[1]), Math.abs(d[i + 2] - bg[2]));
      if (diff > 28) {
        fg[y * W + x] = 1;
        rowHits[y]++;
      }
    }
  }

  function findBands(counts, minVal, minSpan) {
    const bands = [];
    let start = -1;
    for (let i = 0; i < counts.length; i++) {
      if (counts[i] >= minVal) {
        if (start < 0) start = i;
      } else if (start >= 0) {
        if (i - start >= minSpan) bands.push([start, i - 1]);
        start = -1;
      }
    }
    if (start >= 0 && counts.length - start >= minSpan) bands.push([start, counts.length - 1]);
    return bands;
  }

  const results = [];
  const yBands = findBands(rowHits, Math.max(12, W * 0.08), Math.max(16, H * 0.12));
  for (const [y0, y1] of yBands) {
    const colHits = new Int32Array(W);
    for (let y = y0; y <= y1; y++) {
      for (let x = 2; x < W - 2; x++) {
        if (fg[y * W + x]) colHits[x]++;
      }
    }
    const xBands = findBands(colHits, Math.max(10, (y1 - y0) * 0.12), Math.max(20, W * 0.15));
    for (const [x0, x1] of xBands) {
      const bw = x1 - x0, bh = y1 - y0;
      const areaRatio = (bw * bh) / (W * H);
      const ratio = Math.max(bw, bh) / Math.max(1, Math.min(bw, bh));
      if (areaRatio >= 0.05 && areaRatio <= 0.96 && ratio >= 1.2 && ratio <= 2.15) {
        results.push({
          quad: [
            { x: x0 / scale, y: y0 / scale },
            { x: x1 / scale, y: y0 / scale },
            { x: x1 / scale, y: y1 / scale },
            { x: x0 / scale, y: y1 / scale }
          ]
        });
      }
    }
  }
  return results;
}

function findCards(canvas) {
  if (!cvLoaded || !window.cv || !window.cv.Mat) {
    return findCardsJS(canvas);
  }
  const scale = Math.min(1, 1000 / Math.max(canvas.width, canvas.height));
  const small = document.createElement('canvas');
  small.width = Math.round(canvas.width * scale);
  small.height = Math.round(canvas.height * scale);
  small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
  const W = small.width, H = small.height, total = W * H, found = [];
  const src = cv.imread(small), rgb = new cv.Mat(), gray = new cv.Mat();
  cv.cvtColor(src, rgb, cv.COLOR_RGBA2RGB);
  cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
  cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);

  const masks = [];
  const k3 = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3));
  const k7 = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(7, 7));

  for (const [lo, hi] of [[20, 60], [60, 160]]) {
    const m = new cv.Mat();
    cv.Canny(gray, m, lo, hi);
    cv.dilate(m, m, k3);
    cv.morphologyEx(m, m, cv.MORPH_CLOSE, k7);
    masks.push(m);
  }

  const d = small.getContext('2d').getImageData(0, 0, W, H).data;
  const edge = [[], [], []];
  for (let y = 0; y < H; y += 4) {
    for (let x = 0; x < W; x += 4) {
      if (x < 12 || y < 12 || x > W - 13 || y > H - 13) {
        const i = (y * W + x) * 4;
        for (let c = 0; c < 3; c++) edge[c].push(d[i + c]);
      }
    }
  }
  const bg = edge.map(a => a.sort((p, q) => p - q)[a.length >> 1]);
  for (const th of [22, 45]) {
    const m = new cv.Mat(H, W, cv.CV_8UC1), out = m.data;
    for (let i = 0, j = 0; j < total; i += 4, j++) {
      out[j] = Math.max(Math.abs(d[i] - bg[0]), Math.abs(d[i + 1] - bg[1]), Math.abs(d[i + 2] - bg[2])) > th ? 255 : 0;
    }
    cv.morphologyEx(m, m, cv.MORPH_OPEN, k3);
    cv.morphologyEx(m, m, cv.MORPH_CLOSE, k7);
    masks.push(m);
  }

  for (const m of masks) {
    const contours = new cv.MatVector(), hier = new cv.Mat();
    cv.findContours(m, contours, hier, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
    for (let i = 0; i < contours.size(); i++) {
      const cnt = contours.get(i), hull = new cv.Mat();
      cv.convexHull(cnt, hull);
      const area = cv.contourArea(hull);
      if (area > total * 0.04 && area < total * 0.97) {
        const rr = cv.minAreaRect(hull);
        const long = Math.max(rr.size.width, rr.size.height);
        const short = Math.min(rr.size.width, rr.size.height);
        const ratio = long / short;
        const fill = area / (long * short);
        if (ratio > 1.22 && ratio < 2.0 && fill > 0.76) {
          const approx = new cv.Mat();
          cv.approxPolyDP(hull, approx, 0.02 * cv.arcLength(hull, true), true);
          let pts;
          if (approx.rows === 4) {
            pts = [0, 1, 2, 3].map(n => ({ x: approx.data32S[n * 2], y: approx.data32S[n * 2 + 1] }));
          } else {
            pts = cv.RotatedRect.points(rr);
          }
          approx.delete();
          const score = fill - Math.abs(ratio - 1.586) * 0.36;
          if (score > 0.58) {
            found.push({ quad: orderQuad(pts), area, score, box: cv.boundingRect(hull) });
          }
        }
      }
      hull.delete();
      cnt.delete();
    }
    contours.delete();
    hier.delete();
    m.delete();
  }
  [src, rgb, gray, k3, k7].forEach(m => m.delete());

  const inter = (a, b) =>
    Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  const boxA = b => b.width * b.height;

  const list = found.filter(c => {
    const inside = found.filter(o => o.area < c.area * 0.6 && o.area > c.area * 0.2 && inter(o.box, c.box) > boxA(o.box) * 0.9);
    return !inside.some(a => inside.some(b => inter(a.box, b.box) < Math.min(boxA(a.box), boxA(b.box)) * 0.1));
  });
  list.sort((a, b) => (b.score + (b.area / total) * 0.5) - (a.score + (a.area / total) * 0.5));
  const keep = [];
  for (const c of list) {
    if (!keep.some(k => inter(c.box, k.box) > Math.min(boxA(c.box), boxA(k.box)) * 0.4)) {
      keep.push(c);
    }
  }
  const max = Math.max(0, ...keep.map(c => c.area));
  return keep.filter(c => c.area > max * 0.4).map(c => ({
    quad: c.quad.map(p => ({ x: p.x / scale, y: p.y / scale }))
  }));
}

function findMRZJS(card) {
  const W = 300, H = 189;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.drawImage(card, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  const xStart = Math.round(W * 0.12), xEnd = Math.round(W * 0.88);
  const spanW = xEnd - xStart;
  const rowDark = new Float32Array(H);
  for (let y = 0; y < H; y++) {
    let dark = 0;
    for (let x = xStart; x < xEnd; x++) {
      const i = (y * W + x) * 4;
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (lum < 115) dark++;
    }
    rowDark[y] = dark / spanW;
  }
  const countPeaks = (y0, y1) => {
    let peaks = 0, inBand = false;
    for (let y = y0; y < y1; y++) {
      if (rowDark[y] > 0.16 && rowDark[y] < 0.78) {
        if (!inBand) { peaks++; inBand = true; }
      } else {
        inBand = false;
      }
    }
    return peaks;
  };
  const top = countPeaks(Math.round(H * 0.05), Math.round(H * 0.35));
  const bottom = countPeaks(Math.round(H * 0.65), Math.round(H * 0.95));
  if (bottom >= 2 && bottom > top) return 'bottom';
  if (top >= 2 && top > bottom) return 'top';
  return null;
}

function findMRZ(card) {
  if (!cvLoaded || !window.cv || !window.cv.Mat) return findMRZJS(card);
  const c = document.createElement('canvas');
  c.width = 600;
  c.height = 378;
  c.getContext('2d').drawImage(card, 0, 0, 600, 378);
  const src = cv.imread(c), g = new cv.Mat(), bh = new cv.Mat(), th = new cv.Mat();
  const k1 = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(13, 13));
  const k2 = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(19, 1));
  cv.cvtColor(src, g, cv.COLOR_RGBA2GRAY);
  cv.morphologyEx(g, bh, cv.MORPH_BLACKHAT, k1);
  cv.threshold(bh, th, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
  cv.morphologyEx(th, th, cv.MORPH_CLOSE, k2);
  const contours = new cv.MatVector(), hier = new cv.Mat();
  cv.findContours(th, contours, hier, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
  let top = 0, bottom = 0;
  for (let i = 0; i < contours.size(); i++) {
    const cnt = contours.get(i), r = cv.boundingRect(cnt);
    if (r.width > 600 * 0.72 && r.height > 6 && r.height < 45) {
      const cy = (r.y + r.height / 2) / 378;
      if (cy > 0.6) bottom++;
      else if (cy < 0.4) top++;
    }
    cnt.delete();
  }
  [src, g, bh, th, k1, k2, contours, hier].forEach(m => m.delete());
  if (bottom >= 2 && bottom > top) return 'bottom';
  if (top >= 2 && top > bottom) return 'top';
  return null;
}

async function extractCards(canvas) {
  const orig = toURL(canvas), W = canvas.width, H = canvas.height;
  const whole = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }];
  const raw = (review = true) => [{
    src: orig, orig, quad: whole, back: false, review, fullFrame: true, portrait: H > W * 1.06
  }];

  await tryLoadCV();

  let found = findCards(canvas);
  if (!found.length) return raw();

  const coverage = found.map(item => {
    const q = item.quad;
    let area = 0;
    for (let i = 0; i < q.length; i++) {
      const a = q[i], b = q[(i + 1) % q.length];
      area += a.x * b.y - b.x * a.y;
    }
    return Math.abs(area) / (2 * W * H);
  });
  const smallest = Math.min(...coverage);
  const sizeRatio = Math.max(...coverage) / Math.max(0.001, smallest);
  if (smallest < 0.12 || (found.length > 1 && sizeRatio > 2.4)) return raw();

  const mid = c => ({
    x: c.quad.reduce((s, p) => s + p.x, 0) / 4,
    y: c.quad.reduce((s, p) => s + p.y, 0) / 4
  });
  found.sort((a, b) => {
    const A = mid(a), B = mid(b);
    return Math.abs(A.y - B.y) > H * 0.15 ? A.y - B.y : B.x - A.x;
  });

  return found.map(f => {
    let card = warpCard(canvas, f.quad);
    const mrz = findMRZ(card);
    if (mrz === 'top') card = turn(card, 180);
    return {
      src: toURL(card),
      orig,
      quad: f.quad,
      back: !!mrz,
      review: false,
      fullFrame: false,
      portrait: card.height > card.width * 1.06
    };
  });
}

/* ===== محرك ترميم وتحسين المستمسكات الصعبة (إزالة الظلال، المواريه، وتقوية الحبر) ===== */
const PRESETS = {
  none: { brightness: 0, contrast: 0, sharpness: 0, sat: 1, shadowNorm: 0, denoise: 0, bw: false },
  auto: { brightness: 8, contrast: 20, sharpness: 28, sat: 0.9, shadowNorm: 0.35, denoise: 0, bw: false },
  scan: { brightness: 12, contrast: 26, sharpness: 45, sat: 0.85, shadowNorm: 0.82, denoise: 0.4, bw: false },
  restore: { brightness: 0, contrast: 14, sharpness: 28, sat: 0.95, shadowNorm: 0.15, denoise: 0.7, bw: false },
  vivid: { brightness: 6, contrast: 24, sharpness: 38, sat: 1.18, shadowNorm: 0.25, denoise: 0.15, bw: false },
  bw: { brightness: 8, contrast: 44, sharpness: 62, sat: 0, shadowNorm: 0.96, denoise: 0.65, bw: true }
};

function isAdjustDefault(adj) {
  return adj.mode === 'none' && adj.brightness === 0 && adj.contrast === 0 && adj.sharpness === 0;
}

/* تقدير خريطة الإضاءة والظلال الموضعية عبر التمدد المورفولوجي السريع + التنعيم */
function estimateBackgroundMap(d, W, H) {
  const scale = Math.min(1, 140 / Math.max(W, H));
  const bw = Math.max(16, Math.round(W * scale));
  const bh = Math.max(16, Math.round(H * scale));
  const size = bw * bh;
  const rMap = new Float32Array(size);
  const gMap = new Float32Array(size);
  const bMap = new Float32Array(size);

  // Sample local 85th-ish bright pixels into coarse grid
  for (let y = 0; y < bh; y++) {
    const sy = Math.min(H - 1, Math.floor((y + 0.5) / scale));
    for (let x = 0; x < bw; x++) {
      const sx = Math.min(W - 1, Math.floor((x + 0.5) / scale));
      const i = (sy * W + sx) * 4;
      const idx = y * bw + x;
      rMap[idx] = d[i];
      gMap[idx] = d[i + 1];
      bMap[idx] = d[i + 2];
    }
  }

  // Separable 1D dilation (max over local radius) to erase dark ink & stamps from background estimate
  const dilateSep = (arr, rad) => {
    const tmp = new Float32Array(size);
    const out = new Float32Array(size);
    for (let y = 0; y < bh; y++) {
      const row = y * bw;
      for (let x = 0; x < bw; x++) {
        let m = 0;
        const x0 = Math.max(0, x - rad), x1 = Math.min(bw - 1, x + rad);
        for (let k = x0; k <= x1; k++) {
          if (arr[row + k] > m) m = arr[row + k];
        }
        tmp[row + x] = m;
      }
    }
    for (let y = 0; y < bh; y++) {
      const y0 = Math.max(0, y - rad), y1 = Math.min(bh - 1, y + rad);
      for (let x = 0; x < bw; x++) {
        let m = 0;
        for (let k = y0; k <= y1; k++) {
          if (tmp[k * bw + x] > m) m = tmp[k * bw + x];
        }
        out[y * bw + x] = m;
      }
    }
    return out;
  };

  // Separable box blur for silky smooth illumination surface (zero halo artifacts)
  const blurSep = (arr, rad) => {
    const tmp = new Float32Array(size);
    const out = new Float32Array(size);
    for (let y = 0; y < bh; y++) {
      const row = y * bw;
      for (let x = 0; x < bw; x++) {
        let sum = 0, cnt = 0;
        const x0 = Math.max(0, x - rad), x1 = Math.min(bw - 1, x + rad);
        for (let k = x0; k <= x1; k++) { sum += arr[row + k]; cnt++; }
        tmp[row + x] = sum / cnt;
      }
    }
    for (let y = 0; y < bh; y++) {
      const y0 = Math.max(0, y - rad), y1 = Math.min(bh - 1, y + rad);
      for (let x = 0; x < bw; x++) {
        let sum = 0, cnt = 0;
        for (let k = y0; k <= y1; k++) { sum += tmp[k * bw + x]; cnt++; }
        out[y * bw + x] = sum / cnt;
      }
    }
    return out;
  };

  const rad = Math.max(4, Math.round(Math.min(bw, bh) * 0.065));
  return {
    bw,
    bh,
    r: blurSep(blurSep(dilateSep(rMap, rad), 4), 4),
    g: blurSep(blurSep(dilateSep(gMap, rad), 4), 4),
    b: blurSep(blurSep(dilateSep(bMap, rad), 4), 4)
  };
}

/* تنعيم انتقائي يحافظ على حدة الخطوط والحبر ويخفف تشويش الشبكة (Moiré) */
function selectiveDenoise(imgData, strength) {
  if (strength <= 0) return;
  const w = imgData.width, h = imgData.height, d = imgData.data;
  const src = new Uint8ClampedArray(d);
  const edgeThresh = 16 + strength * 16;
  const blend = 0.45 * strength;
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const i = (row + x) * 4;
      const cLum = 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
      const n1 = 0.299 * src[i - 4] + 0.587 * src[i - 3] + 0.114 * src[i - 2];
      const n2 = 0.299 * src[i + 4] + 0.587 * src[i + 5] + 0.114 * src[i + 6];
      const n3 = 0.299 * src[i - w * 4] + 0.587 * src[i - w * 4 + 1] + 0.114 * src[i - w * 4 + 2];
      const n4 = 0.299 * src[i + w * 4] + 0.587 * src[i + w * 4 + 1] + 0.114 * src[i + w * 4 + 2];
      const maxDiff = Math.max(Math.abs(cLum - n1), Math.abs(cLum - n2), Math.abs(cLum - n3), Math.abs(cLum - n4));
      if (maxDiff < edgeThresh) {
        const wSmooth = blend * (1 - maxDiff / edgeThresh);
        for (let c = 0; c < 3; c++) {
          const avg = (src[i - 4 + c] + src[i + 4 + c] + src[i - w * 4 + c] + src[i + w * 4 + c]) * 0.25;
          d[i + c] = src[i + c] + (avg - src[i + c]) * wSmooth;
        }
      }
    }
  }
}

function applyUnsharpMask(imgData, amount) {
  if (amount <= 0) return;
  const w = imgData.width, h = imgData.height, d = imgData.data;
  const src = new Uint8ClampedArray(d);
  const k = (amount / 100) * 1.05;
  const step = w > 720 ? 2 : 1;
  for (let y = step; y < h - step; y++) {
    const row = y * w;
    for (let x = step; x < w - step; x++) {
      const i = (row + x) * 4;
      for (let c = 0; c < 3; c++) {
        const center = src[i + c];
        const avg = (
          src[i - step * 4 + c] + src[i + step * 4 + c] +
          src[i - step * w * 4 + c] + src[i + step * w * 4 + c]
        ) * 0.25;
        d[i + c] = center + (center - avg) * k;
      }
    }
  }
}

function processCanvasEnhancement(canvas, adj) {
  if (isAdjustDefault(adj)) return canvas;
  const p = PRESETS[adj.mode] || PRESETS.none;
  const bright = adj.brightness;
  const cont = adj.contrast;
  const sharp = adj.sharpness;
  const W = canvas.width, H = canvas.height;
  const ctx = canvas.getContext('2d');
  const imgData = ctx.getImageData(0, 0, W, H);
  const d = imgData.data;

  // Reduce repeated camera-screen lines before the existing color restoration.
  if (adj.mode === 'restore' && window.Sahl && window.Sahl.restore) {
    window.Sahl.restore.removeRepeatedLines(d, W, H);
  }

  // Step 1: Softly denoise background grid / moire before sharpening
  if (p.denoise > 0) selectiveDenoise(imgData, p.denoise);

  // Step 2: Estimate local shadow / illumination surface if shadowNorm > 0
  const bgMap = p.shadowNorm > 0 ? estimateBackgroundMap(d, W, H) : null;
  const contrastFactor = Math.pow((100 + cont) / 100, 1.32);
  const brightShift = bright * 1.35;
  const sat = p.sat;
  const normStrength = p.shadowNorm;

  for (let y = 0; y < H; y++) {
    const fy = bgMap ? Math.min(bgMap.bh - 1.001, (y / Math.max(1, H - 1)) * (bgMap.bh - 1)) : 0;
    const y0 = Math.floor(fy), y1 = Math.min(bgMap ? bgMap.bh - 1 : 0, y0 + 1), ty = fy - y0;

    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      let r = d[i], g = d[i + 1], b = d[i + 2];

      if (bgMap) {
        const fx = Math.min(bgMap.bw - 1.001, (x / Math.max(1, W - 1)) * (bgMap.bw - 1));
        const x0 = Math.floor(fx), x1 = Math.min(bgMap.bw - 1, x0 + 1), tx = fx - x0;
        const i00 = y0 * bgMap.bw + x0, i10 = y0 * bgMap.bw + x1;
        const i01 = y1 * bgMap.bw + x0, i11 = y1 * bgMap.bw + x1;
        const samp = arr =>
          (arr[i00] * (1 - tx) + arr[i10] * tx) * (1 - ty) +
          (arr[i01] * (1 - tx) + arr[i11] * tx) * ty;

        const br = Math.max(38, samp(bgMap.r));
        const bg = Math.max(38, samp(bgMap.g));
        const bb = Math.max(38, samp(bgMap.b));

        const nr = Math.min(255, (r / br) * 246);
        const ng = Math.min(255, (g / bg) * 246);
        const nb = Math.min(255, (b / bb) * 246);

        r = r + (nr - r) * normStrength;
        g = g + (ng - g) * normStrength;
        b = b + (nb - b) * normStrength;

        // Gentle paper floor lift for very light background pixels in restore/scan
        if (normStrength >= 0.8) {
          const nLum = 0.299 * r + 0.587 * g + 0.114 * b;
          if (nLum > 218) {
            const lift = Math.min(1, (nLum - 218) / 28) * 0.65;
            r = r + (255 - r) * lift;
            g = g + (255 - g) * lift;
            b = b + (255 - b) * lift;
          }
        }
      }

      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (p.bw) {
        // Soft pivot around 155 so dark handwriting & faint printed labels stay bold while paper turns white
        let v = (lum - 150) * contrastFactor + 150 + brightShift;
        if (v > 236) v = 255;
        d[i] = d[i + 1] = d[i + 2] = v;
      } else {
        r = lum + (r - lum) * sat;
        g = lum + (g - lum) * sat;
        b = lum + (b - lum) * sat;
        const pivot = bgMap ? 148 : 128;
        d[i] = (r - pivot) * contrastFactor + pivot + brightShift;
        d[i + 1] = (g - pivot) * contrastFactor + pivot + brightShift;
        d[i + 2] = (b - pivot) * contrastFactor + pivot + brightShift;
      }
    }
  }

  if (sharp > 0) applyUnsharpMask(imgData, sharp);
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

const previewCache = new Map();
function adjustKey(adj) {
  return `${adj.mode}|${adj.brightness}|${adj.contrast}|${adj.sharpness}`;
}

async function getEnhancedDataUrl(src, adj, maxDim = 900) {
  if (isAdjustDefault(adj)) return src;
  const key = `${src.slice(-48)}:${src.length}:${maxDim}:${adjustKey(adj)}`;
  if (previewCache.has(key)) return previewCache.get(key);
  const c = await canvasFromSrc(src, maxDim);
  processCanvasEnhancement(c, adj);
  const url = toURL(c, 0.91);
  if (previewCache.size > 80) {
    const firstKey = previewCache.keys().next().value;
    previewCache.delete(firstKey);
  }
  previewCache.set(key, url);
  return url;
}

const loadImage = src => new Promise((res, rej) => {
  const im = new Image();
  im.onload = () => res(im);
  im.onerror = rej;
  im.src = src;
});

async function canvasFromSrc(src, max = 3200) {
  const im = await loadImage(src);
  const s = Math.min(1, max / Math.max(im.width, im.height));
  const c = document.createElement('canvas');
  c.width = Math.round(im.width * s);
  c.height = Math.round(im.height * s);
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  return c;
}

async function canvasFromFile(file) {
  const url = URL.createObjectURL(file);
  try {
    return await canvasFromSrc(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

window.Sahl.cv = {
  CARD_W,
  CARD_H,
  PRESETS,
  dist,
  toURL,
  orderQuad,
  rotateQuad,
  splitCanvas,
  turn,
  rotateFine,
  loadCV,
  tryLoadCV,
  findCards,
  warpCard,
  findMRZ,
  extractCards,
  isAdjustDefault,
  processCanvasEnhancement,
  getEnhancedDataUrl,
  loadImage,
  canvasFromSrc,
  canvasFromFile,
  isCvLoaded: () => cvLoaded,
  setEngineStatus
};
})();
