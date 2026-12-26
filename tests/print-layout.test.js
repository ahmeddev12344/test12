const test = require('node:test');
const assert = require('node:assert/strict');
const layout = require('../js/print-layout.js');
const check = require('../js/print-check.js');

const row = (id, size = 'standard') => ({ id, size, front: { src: id + '-f' }, back: { src: id + '-b' } });
const close = (a, b) => Math.abs(a - b) < 0.00001;

test('standard duplex layouts preserve expected page capacity', () => {
  const rows = Array.from({ length: 9 }, (_, i) => row(String(i)));
  const one = layout.computeLayout({ rows, mode: 'duplex1' });
  const two = layout.computeLayout({ rows, mode: 'duplex2' });
  assert.deepEqual(one.map(p => p.cards.length), [4, 4, 4, 4, 1, 1]);
  assert.deepEqual(two.map(p => p.cards.length), [8, 8, 1, 1]);
});

test('mixed sizes and calibration stay on A4 without overlapping', () => {
  const rows = Array.from({ length: 23 }, (_, i) => row(String(i), ['standard', 'large', 'a7'][i % 3]));
  for (const mode of ['single', 'pack', 'duplex1', 'duplex2']) {
    for (const offsetX of [-8, 0, 8]) for (const offsetY of [-8, 0, 8]) {
      const pages = layout.computeLayout({ rows, mode, offsetX, offsetY, showLabels: true });
      for (const page of pages) {
        for (const c of page.cards) {
          assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.boxW <= 210 && c.y + c.boxH + 5 <= 297);
          assert.equal(c.boxW, layout.SIZE_PRESETS[c.rowObj.size].w);
        }
        for (let i = 0; i < page.cards.length; i++) for (let j = i + 1; j < page.cards.length; j++) {
          const a = page.cards[i], b = page.cards[j];
          assert.ok(a.x + a.boxW <= b.x + 0.00001 || b.x + b.boxW <= a.x + 0.00001 ||
            a.y + a.boxH <= b.y + 0.00001 || b.y + b.boxH <= a.y + 0.00001);
        }
      }
      if (mode.startsWith('duplex')) {
        for (let i = 0; i < pages.length; i += 2) {
          for (const front of pages[i].cards) {
            const back = pages[i + 1].cards.find(c => c.rowObj === front.rowObj);
            assert.ok(back && close(back.x, 210 - front.x - front.boxW + offsetX));
            assert.ok(close(back.y, front.y + offsetY));
          }
        }
      }
    }
  }
});

test('empty rows are omitted and copies are capped', () => {
  assert.equal(layout.expandRows([{ copies: 100 }, { copies: 0 }]).length, 21);
  assert.deepEqual(layout.computeLayout({ rows: [{ id: 'empty' }], mode: 'duplex1' }), []);
});

test('old Iraqi civil status card keeps 75×105 mm on both duplex sides', () => {
  const row = { id: 'iraqi-id', size: 'iraqiCivilStatus', front: { src: 'front' }, back: { src: 'back' } };
  const pages = layout.computeLayout({ rows: [row], mode: 'duplex1' });
  assert.deepEqual(layout.getSizeMm(row), {
    id: 'iraqiCivilStatus', label: 'هوية أحوال مدنية عراقية قديمة (75×105 مم)', w: 75, h: 105
  });
  assert.equal(pages[0].cards[0].boxW, 75);
  assert.equal(pages[0].cards[0].boxH, 105);
  assert.equal(pages[1].cards[0].boxW, 75);
  assert.equal(pages[1].cards[0].boxH, 105);
  assert.ok(close(pages[1].cards[0].x, 210 - pages[0].cards[0].x - 75));
});

test('resolution uses original crop pixels rather than upscaled output', () => {
  const item = { orig: 'original', quad: [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 250 }, { x: 0, y: 250 }] };
  const dpi = check.effectiveDpi(item, { width: 1011, height: 638 }, layout.SIZE_PRESETS.standard);
  assert.ok(dpi >= 117 && dpi <= 120);
  assert.deepEqual(check.sourceDimensions(item, { width: 638, height: 1011 }), { width: 250, height: 400 });
});

test('preflight reports missing sides, review flags and image failures', async () => {
  const rows = [{ id: 'a', front: { src: 'small', review: true }, check: true }, { id: 'b' }, { id: 'c', back: { src: 'broken' } }];
  const state = { rows, mode: 'duplex1', dpi: 300 };
  const result = await check.analyze(state, layout.SIZE_PRESETS, async src => {
    if (src === 'broken') throw Error('image');
    return { width: 100, height: 60 };
  }, layout.computeLayout(state));
  assert.equal(result.images, 2);
  assert.equal(result.issues.length, 7);
});

test('single-sided printing permits a front without a back', async () => {
  const state = { rows: [{ id: 'a', front: { src: 'good' } }], mode: 'single', dpi: 200 };
  const result = await check.analyze(state, layout.SIZE_PRESETS, async () => ({ width: 1200, height: 760 }), layout.computeLayout(state));
  assert.equal(result.issues.length, 0);
});
