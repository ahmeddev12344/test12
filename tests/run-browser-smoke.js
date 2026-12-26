// Set CHROME_PATH to a Chromium browser executable if the default is unavailable.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const browser = process.env.CHROME_PATH || (fs.existsSync(edge) ? edge : 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const windowSize = process.argv[2] || '1280,900';
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'sahl-smoke-'));
const htmlPath = path.join(root, '.smoke-' + path.basename(temp) + '.html');
try {
  let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  html = html.replace(/<script\b[^>]*\bsrc="https?:[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<link\b[^>]*\bhref="https?:[^>]*>/gi, '')
    .replace('</body>', '<script defer src="tests/browser-smoke.js"></script></body>');
  fs.writeFileSync(htmlPath, html, { flag: 'wx' });
  const result = spawnSync(browser, ['--headless', '--disable-gpu', '--no-first-run', `--window-size=${windowSize}`,
    '--no-default-browser-check', '--user-data-dir=' + path.join(temp, 'profile'),
    '--virtual-time-budget=60000', '--dump-dom', pathToFileURL(htmlPath).href],
  { encoding: 'utf8', timeout: 60000, maxBuffer: 20 * 1024 * 1024 });
  if (result.error) throw result.error;
  const match = (result.stdout || '').match(/<pre id="smokeResult"[^>]*>[\s\S]*?<\/pre>/);
  if (result.status !== 0 || !match || !match[0].includes('data-status="pass"')) {
    throw Error(match ? match[0] : (result.stderr || 'Browser produced no test result').slice(-2000));
  }
  process.stdout.write('Browser smoke tests passed\n');
} finally {
  if (fs.existsSync(htmlPath)) fs.unlinkSync(htmlPath);
  // Only remove the temporary directory created above, after checking its location.
  if (path.dirname(path.resolve(temp)) === path.resolve(os.tmpdir()) && path.basename(temp).startsWith('sahl-smoke-')) {
    try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { /* Browser may still be releasing files. */ }
  }
}
