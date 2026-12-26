((root, factory) => {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.Sahl = root.Sahl || {};
    root.Sahl.storage = api;
  }
})(typeof window !== 'undefined' ? window : null, (root) => {
  'use strict';

  const DB_NAME = 'sahl-documents-v2';
  const STORE_NAME = 'state';
  let db = null;
  let saveTimer = null;

  function openDB() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE_NAME)) {
          req.result.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => {
        db = req.result;
        resolve();
      };
      req.onerror = () => reject(req.error);
    });
  }

  function saveImmediate(payload, onError, onSaved) {
    if (!db) {
      if (onError) onError('التخزين المحلي غير متاح.');
      return;
    }
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.oncomplete = () => onSaved && onSaved();
      tx.onabort = () => {
        const errName = tx.error && tx.error.name;
        const msg = errName === 'QuotaExceededError'
          ? 'مساحة التخزين المحلي ممتلئة. احذف بعض الصور أو احفظ المشروع كملف (.sahl).'
          : 'تعذر الحفظ المحلي. تحقق من مساحة المتصفح.';
        if (onError) onError(msg);
      };
      tx.objectStore(STORE_NAME).put(payload, 'current');
    } catch (e) {
      if (onError) onError('تعذر الحفظ المحلي.');
    }
  }

  function scheduleSave(getPayload, onSaved, onError) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveImmediate(getPayload(), onError, onSaved);
    }, 260);
  }

  function loadState() {
    if (!db) return Promise.resolve(null);
    return new Promise(resolve => {
      try {
        const req = db.transaction(STORE_NAME).objectStore(STORE_NAME).get('current');
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
  }

  function validateProjectPayload(parsed) {
    if (!parsed || typeof parsed !== 'object' || !parsed.data || !Array.isArray(parsed.data.rows)) {
      throw new Error('صيغة ملف المشروع غير صالحة');
    }
    const d = parsed.data;
    const sanitizeSlot = slot => {
      if (!slot || typeof slot !== 'object' || typeof slot.src !== 'string' || !slot.src.startsWith('data:image/')) {
        return null;
      }
      return {
        src: slot.src,
        orig: typeof slot.orig === 'string' && slot.orig.startsWith('data:image/') ? slot.orig : slot.src,
        quad: Array.isArray(slot.quad) && slot.quad.length === 4 ? slot.quad.map(p => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 })) : undefined,
        review: !!slot.review,
        fullFrame: !!slot.fullFrame,
        portrait: !!slot.portrait,
        adjust: slot.adjust && typeof slot.adjust === 'object' ? { ...slot.adjust } : undefined
      };
    };

    const validModes = ['single', 'pack', 'duplex1', 'duplex2'];
    return {
      projectName: typeof d.projectName === 'string' ? d.projectName.slice(0, 80) : '',
      rows: d.rows.map((r, i) => ({
        id: typeof r.id === 'string' && r.id ? r.id : `r-imp-${i}-${Date.now()}`,
        type: typeof r.type === 'string' ? r.type : 'بطاقة وطنية',
        size: typeof r.size === 'string' ? r.size : 'standard',
        customW: r.customW ? Number(r.customW) : 85.6,
        customH: r.customH ? Number(r.customH) : 54,
        label: typeof r.label === 'string' ? r.label : '',
        copies: Math.max(1, Math.min(20, Math.floor(Number(r.copies) || 1))),
        front: sanitizeSlot(r.front),
        back: sanitizeSlot(r.back),
        check: !!r.check,
        pairPending: !!r.pairPending
      })),
      mode: validModes.includes(d.mode) ? d.mode : 'duplex1',
      duplexFlip: d.duplexFlip === 'short' ? 'short' : 'long',
      adjust: d.adjust && typeof d.adjust === 'object' ? { ...d.adjust } : { mode: 'none', brightness: 0, contrast: 0, sharpness: 0 },
      cutMarks: !!d.cutMarks,
      cardBorder: !!d.cardBorder,
      showLabels: !!d.showLabels,
      cardFit: d.cardFit === 'cover' ? 'cover' : 'contain',
      roundedCorners: !!d.roundedCorners,
      watermark: d.watermark && typeof d.watermark === 'object' ? {
        enabled: !!d.watermark.enabled,
        text: typeof d.watermark.text === 'string' ? d.watermark.text.slice(0, 60) : 'نسخة للمراجعة فقط',
        opacity: Math.max(0.05, Math.min(0.45, Number(d.watermark.opacity) || 0.18))
      } : { enabled: false, text: 'نسخة للمراجعة فقط', opacity: 0.18 },
      offsetX: Math.max(-8, Math.min(8, Number(d.offsetX) || 0)),
      offsetY: Math.max(-8, Math.min(8, Number(d.offsetY) || 0)),
      dpi: d.dpi === 300 ? 300 : 200
    };
  }

  function exportProjectFile(state) {
    const payload = {
      version: 3,
      app: 'sahl',
      exportedAt: new Date().toISOString(),
      data: {
        projectName: state.projectName || '',
        rows: state.rows,
        mode: state.mode,
        duplexFlip: state.duplexFlip || 'long',
        adjust: state.adjust,
        cutMarks: state.cutMarks,
        cardBorder: state.cardBorder,
        showLabels: state.showLabels,
        cardFit: state.cardFit || 'contain',
        roundedCorners: !!state.roundedCorners,
        watermark: state.watermark || { enabled: false, text: 'نسخة للمراجعة فقط', opacity: 0.18 },
        offsetX: state.offsetX,
        offsetY: state.offsetY,
        dpi: state.dpi || 200
      }
    };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const dateTag = new Date().toISOString().slice(0, 10);
    const base = root && root.Sahl && root.Sahl.layout && root.Sahl.layout.sanitizeFilename
      ? root.Sahl.layout.sanitizeFilename(state.projectName, `sahl-project-${dateTag}`)
      : `sahl-project-${dateTag}`;
    root.Sahl.layout.downloadBlob(blob, `${base}.sahl`);
  }

  async function importProjectFile(file) {
    const text = await file.text();
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      throw new Error('ملف المشروع تالف أو ليس بصيغة JSON صالحة');
    }
    return validateProjectPayload(parsed);
  }

  return {
    openDB,
    saveImmediate,
    scheduleSave,
    loadState,
    validateProjectPayload,
    exportProjectFile,
    importProjectFile
  };
});
