// Print readiness checks. Image dimensions are supplied by the caller.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.Sahl = root.Sahl || {};
    root.Sahl.printCheck = api;
  }
})(typeof window !== 'undefined' ? window : null, () => {
  'use strict';

  function resolveBox(row, sizes) {
    if (row && row.size === 'custom') {
      const w = Number(row.customW);
      const h = Number(row.customH);
      return {
        w: Number.isFinite(w) && w > 0 ? Math.max(25, Math.min(190, w)) : 85.6,
        h: Number.isFinite(h) && h > 0 ? Math.max(25, Math.min(265, h)) : 54
      };
    }
    return (sizes && row && sizes[row.size]) || (sizes && sizes.standard) || { w: 85.6, h: 54 };
  }

  function sourceDimensions(item, imageSize) {
    let { width, height } = imageSize;
    const q = item.quad;
    if (item.orig && Array.isArray(q) && q.length === 4 && q.every(p => p && Number.isFinite(p.x) && Number.isFinite(p.y))) {
      const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      const w = Math.min(distance(q[0], q[1]), distance(q[3], q[2]));
      const h = Math.min(distance(q[0], q[3]), distance(q[1], q[2]));
      if (w > 0 && h > 0) {
        [width, height] = [w, h];
        // A card may have been rotated after the original crop.
        if ((w > h) !== (imageSize.width > imageSize.height)) [width, height] = [height, width];
      }
    }
    return { width, height };
  }

  function effectiveDpi(item, imageSize, box) {
    if (!imageSize || imageSize.width <= 0 || imageSize.height <= 0) return null;
    const source = sourceDimensions(item, imageSize);
    const fit = Math.min(box.w / imageSize.width, box.h / imageSize.height);
    const dpi = Math.min(source.width / (imageSize.width * fit), source.height / (imageSize.height * fit)) * 25.4;
    return Number.isFinite(dpi) && dpi > 0 ? Math.round(dpi) : null;
  }

  function dpiGrade(dpi, targetDpi = 200) {
    if (!dpi) return { level: 'unknown', label: 'غير معروفة' };
    if (dpi >= Math.max(240, targetDpi)) return { level: 'high', label: 'ممتازة' };
    if (dpi >= targetDpi * 0.8) return { level: 'ok', label: 'جيدة' };
    return { level: 'low', label: 'منخفضة' };
  }

  async function analyze(state, sizes, getImageSize, pages) {
    const issues = [];
    const rows = state.rows || [];
    const duplex = state.mode === 'duplex1' || state.mode === 'duplex2';
    const threshold = (state.dpi === 300 ? 300 : 200) * 0.8;
    const dimensions = new Map();
    let images = 0;
    let lowResCount = 0;
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      const add = (side, message, severity = 'warn', extra = {}) =>
        issues.push({ rowId: row.id, side, severity, message: 'السطر ' + (index + 1) + ' · ' + message, ...extra });
      if (!row.front && !row.back) {
        add('front', 'سطر فارغ لن يظهر في الطباعة.', 'warn');
        continue;
      }
      if (duplex) {
        if (!row.front) add('front', 'صورة الوجه غير موجودة.', 'error');
        if (!row.back) add('back', 'صورة الظهر غير موجودة.', 'error');
      }
      if (row.check) add(null, 'راجع مطابقة الوجه والظهر.', 'warn');
      for (const side of ['front', 'back']) {
        const item = row[side];
        if (!item) continue;
        images++;
        if (item.review) add(side, 'راجع حدود القص.', 'warn');
        try {
          if (!dimensions.has(item.src)) dimensions.set(item.src, Promise.resolve().then(() => getImageSize(item.src)));
          const imageSize = await dimensions.get(item.src);
          const box = resolveBox(row, sizes);
          const dpi = effectiveDpi(item, imageSize, box);
          if (dpi === null) add(side, 'تعذر تقدير دقة الصورة.', 'warn');
          else if (dpi < threshold) {
            lowResCount++;
            add(side, 'الدقة الفعلية المقدرة ' + dpi + ' DPI. قد تظهر الصورة غير واضحة.', 'warn', { dpi });
          }
        } catch (e) {
          add(side, 'تعذر قراءة أبعاد الصورة.', 'error');
        }
      }
    }
    const outOfBounds = (pages || []).some(page => page.cards.some(c =>
      c.x < 0 || c.y < 0 || c.x + c.boxW > 210 || c.y + c.boxH > 297));
    if (outOfBounds) issues.push({ severity: 'error', message: 'يوجد عنصر خارج حدود ورقة A4.' });
    return { issues, images, lowResCount, pages: (pages || []).length };
  }

  return { sourceDimensions, effectiveDpi, dpiGrade, analyze };
});
