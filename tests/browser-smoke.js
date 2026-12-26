// Loaded only by run-browser-smoke.js in an isolated test page.
document.addEventListener('DOMContentLoaded', async () => {
  const result = document.createElement('pre');
  result.id = 'smokeResult';
  document.body.appendChild(result);
  // Keep the headless page active while image decoding and canvas work finish.
  const heartbeat = setInterval(() => {}, 25);
  const assert = (condition, message) => { if (!condition) throw Error(message); };
  const waitFor = async predicate => {
    for (let i = 0; i < 150; i++) {
      if (predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw Error('Timed out waiting for the interface');
  };
  try {
    assert(document.documentElement.scrollWidth <= window.innerWidth + 1, `Horizontal overflow on start at ${window.innerWidth}px`);
    document.getElementById('demoBtn').click();
    await waitFor(() => document.querySelector('.row-card') && document.querySelector('.preview-paper'));
    assert(!document.getElementById('workspace').classList.contains('hidden'), 'Workspace not shown');
    assert(document.documentElement.scrollWidth <= window.innerWidth + 1, `Horizontal overflow at ${window.innerWidth}px`);
    const columnCount = selector => getComputedStyle(document.querySelector(selector)).gridTemplateColumns.trim().split(/\s+/).length;
    if (window.innerWidth <= 560) assert(columnCount('.row-slots') === 1, 'Phone layout should stack card sides');
    if (window.innerWidth > 1100) assert(columnCount('.work-grid') === 2, 'Desktop layout should show both work columns');
    else assert(columnCount('.work-grid') === 1, 'Compact layout should stack the sidebar');

    const makeImageFile = async name => {
      const canvas = document.createElement('canvas');
      canvas.width = 450; canvas.height = 630;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#f4f0dd'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg'));
      return new File([blob], name, { type: 'image/jpeg' });
    };
    const upload = file => {
      const transfer = new DataTransfer();
      transfer.items.add(file);
      const input = document.getElementById('fileInput');
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const rowsBeforePair = document.querySelectorAll('.row-card').length;
    upload(await makeImageFile('face.jpg'));
    await waitFor(() => document.querySelectorAll('.row-card').length === rowsBeforePair + 1 &&
      document.querySelector('.row-card:last-child')?.textContent.includes('بانتظار رفع الجهة الأخرى'));
    const pairedRow = document.querySelector('.row-card:last-child');
    assert(pairedRow.querySelector('.size-select').value === 'iraqiCivilStatus', 'Portrait ID did not use its print size');
    assert(pairedRow.textContent.includes('قص غير مؤكد — راجع قبل الطباعة'), 'Uncertain crop was not marked for review');
    upload(await makeImageFile('back.jpg'));
    await waitFor(() => {
      const currentRow = document.querySelector('.row-card:last-child');
      return currentRow?.querySelectorAll('.slot.filled').length === 2 &&
        !currentRow.textContent.includes('بانتظار رفع الجهة الأخرى');
    });
    assert(document.querySelector('.row-card:last-child').querySelectorAll('.slot.filled').length === 2,
      'Sequential upload did not pair the two sides');
    assert(document.documentElement.scrollWidth <= window.innerWidth + 1, `Horizontal overflow after import at ${window.innerWidth}px`);

    document.getElementById('modePack').click();
    await waitFor(() => document.getElementById('modePack').classList.contains('active'));
    document.getElementById('showLabels').checked = true;
    document.getElementById('showLabels').dispatchEvent(new Event('change'));
    await waitFor(() => document.querySelector('#preview [data-label-row]'));
    const input = document.querySelector('.row-label-input');
    input.focus();
    input.value = 'اختبار';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    assert(document.activeElement === input, 'Label input lost focus');
    assert(document.querySelector('#preview [data-label-row]').textContent === 'اختبار', 'Label preview not updated');
    document.getElementById('preflightBtn').click();
    await waitFor(() => document.getElementById('preflightDialog').open);
    document.getElementById('cancelPreflight').click();
    await waitFor(() => !document.getElementById('preflightDialog').open);
    const image = document.createElement('canvas');
    image.width = 1011; image.height = 638;
    image.getContext('2d').fillRect(0, 0, image.width, image.height);
    const src = image.toDataURL('image/jpeg');
    const state = { rows: [{ id: 'test', size: 'standard', front: { src }, back: { src } }],
      mode: 'duplex1', dpi: 200, adjust: { mode: 'none', brightness: 0, contrast: 0, sharpness: 0 } };
    const sheets = await window.Sahl.layout.buildPNGSheets(state);
    assert(sheets.length === 2 && sheets.every(s => s.blob.size > 0), 'PNG export failed');
    await window.Sahl.layout.printBuild(state);
    assert(document.querySelectorAll('#printRoot .print-sheet').length === 2, 'Print pages missing');
    result.dataset.status = 'pass';
    result.textContent = 'Browser smoke tests passed';
  } catch (error) {
    result.dataset.status = 'fail';
    result.textContent = error.stack || String(error);
  } finally {
    clearInterval(heartbeat);
  }
});
