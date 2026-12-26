const test = require('node:test');
const assert = require('node:assert/strict');
const layout = require('../js/print-layout.js');
const check = require('../js/print-check.js');
const restore = require('../js/document-restore.js');
const storage = require('../js/storage.js');

const row = (id, size = 'standard', extra = {}) => ({
  id,
  size,
  front: { src: id + '-f' },
  back: { src: id + '-b' },
  ...extra
});

const close = (a, b) => Math.abs(a - b) < 0.00001;

test('custom size presets clamp safely and compute layout within A4 bounds', () => {
  const rows = [
    row('c1', 'custom', { customW: 500, customH: 10 }), // clamps to 190x25
    row('c2', 'passport'),
    row('c3', 'passportOpen'),
    row('c4', 'a5')
  ];
  assert.deepEqual(layout.getSizeMm(rows[0]), { id: 'custom', label: 'مخصص (190×25 مم)', w: 190, h: 25 });
  const pages = layout.computeLayout({ rows, mode: 'duplex1', showLabels: true });
  assert.ok(pages.length >= 2);
  for (const page of pages) {
    for (const c of page.cards) {
      assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.boxW <= 210 && c.y + c.boxH + 5 <= 297);
    }
  }
});

test('duplex short-edge flip mirrors Y coordinates instead of X', () => {
  const rows = [row('r1', 'standard'), row('r2', 'standard')];
  const pages = layout.computeLayout({
    rows,
    mode: 'duplex2',
    duplexFlip: 'short',
    offsetX: 1.5,
    offsetY: -2
  });
  assert.equal(pages.length, 2);
  for (const front of pages[0].cards) {
    const back = pages[1].cards.find(c => c.rowObj === front.rowObj);
    assert.ok(back);
    assert.ok(close(back.x, front.x + 1.5));
    assert.ok(close(back.y, layout.A4_H - front.y - front.boxH - 2));
  }
});

test('preflight evaluates custom sizes and dpiGrade levels accurately', async () => {
  assert.equal(check.dpiGrade(300, 300).level, 'high');
  assert.equal(check.dpiGrade(180, 200).level, 'ok');
  assert.equal(check.dpiGrade(110, 200).level, 'low');

  const state = {
    rows: [row('cust', 'custom', { customW: 120, customH: 80 })],
    mode: 'single',
    dpi: 200
  };
  const report = await check.analyze(
    state,
    layout.SIZE_PRESETS,
    async () => ({ width: 500, height: 333 }),
    layout.computeLayout(state)
  );
  // 500px over 120mm is ~106 DPI < 160 DPI threshold -> 2 low-res warnings (front & back)
  assert.equal(report.lowResCount, 2);
  assert.equal(report.issues.length, 2);
});

test('document-restore attenuates repeated horizontal scan lines without breaking data bounds', () => {
  const w = 40, h = 40;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const stripe = y % 2 === 0 ? 12 : -12;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const val = 180 + stripe;
      data[i] = data[i + 1] = data[i + 2] = val;
      data[i + 3] = 255;
    }
  }
  const beforeDiff = Math.abs(data[0] - data[w * 4]);
  restore.removeRepeatedLines(data, w, h);
  const afterDiff = Math.abs(data[0] - data[w * 4]);
  assert.ok(afterDiff < beforeDiff, 'Expected scan-line amplitude to decrease');
});

test('storage validateProjectPayload sanitizes valid projects and rejects malformed payloads', () => {
  assert.throws(() => storage.validateProjectPayload(null), /غير صالحة/);
  assert.throws(() => storage.validateProjectPayload({ data: {} }), /غير صالحة/);

  const sanitized = storage.validateProjectPayload({
    version: 3,
    data: {
      projectName: '  معاملة جواز  ',
      mode: 'unknown-mode',
      duplexFlip: 'short',
      dpi: 999,
      offsetX: 50,
      offsetY: -50,
      watermark: { enabled: true, text: 'للمراجعة', opacity: 5 },
      rows: [
        {
          id: 'r1',
          copies: 99,
          pairPending: true,
          front: { src: 'data:image/png;base64,AAAA' },
          back: { src: 'javascript:alert(1)' }
        }
      ]
    }
  });

  assert.equal(sanitized.mode, 'duplex1');
  assert.equal(sanitized.duplexFlip, 'short');
  assert.equal(sanitized.dpi, 200);
  assert.equal(sanitized.offsetX, 8);
  assert.equal(sanitized.offsetY, -8);
  assert.equal(sanitized.watermark.opacity, 0.45);
  assert.equal(sanitized.rows[0].copies, 20);
  assert.equal(sanitized.rows[0].pairPending, true);
  assert.ok(sanitized.rows[0].front);
  assert.equal(sanitized.rows[0].back, null);
});
