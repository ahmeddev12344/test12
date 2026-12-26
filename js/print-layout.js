// Physical A4 layout. Coordinates and dimensions are expressed in millimetres.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.Sahl = root.Sahl || {};
    root.Sahl.printLayout = api;
  }
})(typeof window !== 'undefined' ? window : null, () => {
  'use strict';

  const A4_W = 210;
  const A4_H = 297;
  const MARGIN_X = 10;
  const TOP = 13;
  const BOTTOM = 12;
  const GAP_X = 8;
  const GAP_Y = 9;
  const SIZE_PRESETS = {
    standard: { id: 'standard', label: 'قياسي (85.6×54 مم)', w: 85.6, h: 54 },
    standardPortrait: { id: 'standardPortrait', label: 'قياسي عمودي (54×85.6 مم)', w: 54, h: 85.6 },
    large: { id: 'large', label: 'كبير / سكن (100×68 مم)', w: 100, h: 68 },
    a7: { id: 'a7', label: 'ربع صفحة A7 (105×74 مم)', w: 105, h: 74 },
    a7Portrait: { id: 'a7Portrait', label: 'ربع صفحة عمودي (74×105 مم)', w: 74, h: 105 },
    passport: { id: 'passport', label: 'جواز سفر مغلق (125×88 مم)', w: 125, h: 88 },
    passportOpen: { id: 'passportOpen', label: 'جواز سفر مفتوح (176×125 مم)', w: 176, h: 125 },
    a5: { id: 'a5', label: 'نصف صفحة A5 (148×105 مم)', w: 148, h: 105 },
    iraqiCivilStatus: { id: 'iraqiCivilStatus', label: 'هوية أحوال مدنية عراقية قديمة (75×105 مم)', w: 75, h: 105 },
    custom: { id: 'custom', label: 'مقاس مخصص (مم)', w: 85.6, h: 54 }
  };

  function clampDim(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return fallback;
    return Math.round(Math.max(min, Math.min(max, n)) * 10) / 10;
  }

  function getSizeMm(row) {
    if (row && row.size === 'custom') {
      const w = clampDim(row.customW, 25, 190, 85.6);
      const h = clampDim(row.customH, 25, 265, 54);
      return { id: 'custom', label: `مخصص (${w}×${h} مم)`, w, h };
    }
    return SIZE_PRESETS[row && row.size] || SIZE_PRESETS.standard;
  }

  function expandRows(rows) {
    return (rows || []).flatMap(row => {
      const copies = Math.max(1, Math.min(20, Math.floor(Number(row.copies) || 1)));
      return Array.from({ length: copies }, () => row);
    });
  }

  function buildRowLabel(row) {
    return String(row.label || '').trim() || String(row.type || '');
  }

  function entry(row, side) {
    const dim = getSizeMm(row);
    return { item: row[side], side, rowObj: row, boxW: dim.w, boxH: dim.h, label: buildRowLabel(row) };
  }

  // Keep a front/back pair together when possible. Wide cards get a centered row.
  function groupRows(entries, paired) {
    const groups = [];
    const available = A4_W - 2 * MARGIN_X;
    for (const current of entries) {
      const last = groups[groups.length - 1];
      if (paired && last && last.length === 1 && last[0].boxW + GAP_X + current.boxW <= available) {
        last.push(current);
      } else {
        groups.push([current]);
      }
    }
    return groups;
  }

  function computeLayout(state) {
    const mode = state.mode || 'duplex1';
    const duplex = mode === 'duplex1' || mode === 'duplex2';
    const shortFlip = state.duplexFlip === 'short';
    const pages = [];
    const expanded = expandRows(state.rows);
    const offsetX = Math.max(-8, Math.min(8, Number(state.offsetX) || 0));
    const offsetY = Math.max(-8, Math.min(8, Number(state.offsetY) || 0));

    // Each unit is a card pair for duplex, or one image for single-sided layouts.
    const units = duplex
      ? expanded.filter(row => row.front || row.back).map(row => ({
          rowObj: row, boxW: getSizeMm(row).w, boxH: getSizeMm(row).h,
          front: row.front ? entry(row, 'front') : null,
          back: row.back ? entry(row, 'back') : null
        }))
      : expanded.flatMap(row => ['front', 'back'].filter(side => row[side]).map(side => entry(row, side)));

    // Single mode keeps the two sides of each document on the same row.
    const groups = [];
    if (mode === 'single') {
      for (const row of expanded) {
        const pair = ['front', 'back'].filter(side => row[side]).map(side => entry(row, side));
        groups.push(...groupRows(pair, true));
      }
    } else {
      groups.push(...groupRows(units, mode === 'duplex2' || mode === 'pack'));
    }

    let frontCards = [];
    let backCards = [];
    let y = TOP;
    let rowIndex = 0;
    const flush = () => {
      if (!frontCards.length && !backCards.length) return;
      if (duplex) {
        pages.push({ kind: 'front', cards: frontCards }, { kind: 'back', cards: backCards });
      } else {
        pages.push({ kind: mode === 'pack' ? 'pack' : 'single', cards: frontCards });
      }
      frontCards = [];
      backCards = [];
      y = TOP;
      rowIndex = 0;
    };

    for (const group of groups) {
      const height = Math.max(...group.map(c => c.boxH));
      // Reserve room for labels and for the maximum positive/negative calibration.
      const labelSpace = state.showLabels ? 6 : 0;
      const calibrationY = duplex ? Math.abs(offsetY) : 0;
      if (rowIndex && (y + height + labelSpace + calibrationY > A4_H - BOTTOM)) flush();
      const rowY = y + (duplex ? Math.max(0, -offsetY) : 0);
      const totalW = group.reduce((sum, c) => sum + c.boxW, 0) + GAP_X * (group.length - 1);
      let x = (A4_W - totalW) / 2;
      group.forEach((unit, col) => {
        const cardY = rowY + (height - unit.boxH) / 2;
        if (duplex) {
          if (unit.front) frontCards.push({ ...unit.front, row: rowIndex, col, x, y: cardY });
          if (unit.back) {
            const backX = shortFlip ? (x + offsetX) : (A4_W - x - unit.boxW + offsetX);
            const backY = shortFlip ? (A4_H - cardY - unit.boxH + offsetY) : (cardY + offsetY);
            backCards.push({
              ...unit.back,
              row: rowIndex,
              col: shortFlip ? col : group.length - 1 - col,
              x: backX,
              y: backY
            });
          }
        } else {
          frontCards.push({ ...unit, row: rowIndex, col, x, y: cardY });
        }
        x += unit.boxW + GAP_X;
      });
      y = rowY + height + GAP_Y + labelSpace + calibrationY;
      rowIndex++;
    }
    flush();
    return pages;
  }

  return { A4_W, A4_H, SIZE_PRESETS, getSizeMm, expandRows, computeLayout };
});
