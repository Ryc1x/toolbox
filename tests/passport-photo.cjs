// Run with Node 18+, Playwright and Chromium: node tests/passport-photo.cjs
// Optional: CHROMIUM_PATH=/usr/bin/chromium, CROPPER_DIR=<local 1.6.2 assets>,
// SITE_ROOT=<checkout to test>, REPRO_ONLY=1 (only the duplicate-ID regression),
// OFFLINE_HTML=<single-file build to test without a network>.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const root = path.resolve(process.env.SITE_ROOT || path.join(__dirname, '..'));
const vendor = process.env.CROPPER_DIR;
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
const server = http.createServer(async (req, res) => {
  let file = path.resolve(root, '.' + new URL(req.url, 'http://localhost').pathname);
  if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  if (new URL(req.url, 'http://localhost').pathname.endsWith('/')) file = path.join(file, 'index.html');
  try {
    const data = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }).end(data);
  } catch {
    res.writeHead(404).end();
  }
});

async function setupPage(browser, viewport) {
  const offlineFile = process.env.OFFLINE_HTML;
  const page = await browser.newPage({
    viewport, acceptDownloads: true, reducedMotion: 'reduce', offline: Boolean(offlineFile),
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('https://fonts.*/**', route => route.fulfill({ status: 200, body: '' }));
  if (vendor) {
    await page.route('https://cdnjs.cloudflare.com/ajax/libs/cropperjs/1.6.2/*', async route => {
      const file = path.join(vendor, new URL(route.request().url()).pathname.split('/').pop());
      await route.fulfill({ path: file, contentType: MIME[path.extname(file)] });
    });
  }
  await page.goto(offlineFile ? pathToFileURL(path.resolve(offlineFile)).href
    : `http://127.0.0.1:${server.address().port}/tools/passport-photo/`);
  return { page, errors };
}

async function upload(page, color) {
  const data = await page.evaluate(color => {
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 1100;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png').split(',')[1];
  }, color);
  await page.locator('#file-input').setInputFiles({
    name: `${color}.png`, mimeType: 'image/png', buffer: Buffer.from(data, 'base64'),
  });
  await page.locator('#btn-to-crop').click();
  await page.locator('.cropper-container').waitFor();
  await page.waitForFunction(() => state.cropper?.ready === true);
}

function qty(page) {
  return page.locator('.qty-value').allTextContents().then(items => items.map(Number));
}

async function addSecondFromCrop(page) {
  await page.locator('#btn-back-crop').click();
  await page.locator('#btn-add-another').click();
  await upload(page, 'blue');
  await page.locator('#btn-add-photo').click();
  await page.locator('#btn-to-print').click();
}

async function reportIndependentCounts(page) {
  const before = await qty(page);
  assert.equal(before.length, 2, 'both people have a quantity row');
  await page.locator('.qty-plus').nth(1).click();
  const after = await qty(page);
  assert.deepEqual(after, [before[0], before[1] + 1],
    `plus on person 2 must change person 2 only (before ${before}, after ${after})`);
}

async function downloadBytes(page) {
  const pending = page.waitForEvent('download');
  await page.locator('#btn-download').click();
  const dl = await pending;
  assert.equal(await dl.failure(), null);
  return { name: dl.suggestedFilename(), bytes: await fs.readFile(await dl.path()) };
}

function pngDensity(bytes) {
  assert.equal(bytes.readUInt32BE(0), 0x89504e47);
  const density = [];
  let at = 8;
  while (at < bytes.length) {
    const n = bytes.readUInt32BE(at);
    if (bytes.toString('ascii', at + 4, at + 8) === 'pHYs') {
      density.push([bytes.readUInt32BE(at + 8), bytes.readUInt32BE(at + 12), bytes[at + 16]]);
    }
    at += n + 12;
  }
  return density;
}

async function mobileAndRemoval(browser) {
  const { page, errors } = await setupPage(browser, { width: 375, height: 800 });
  await upload(page, 'red');
  await page.locator('#btn-add-photo').click();
  await page.locator('#btn-add-another').click();
  await upload(page, 'blue');
  // Continue automatically includes the new photo, no separate Add click required.
  await page.locator('#btn-to-print').click();
  assert.deepEqual(await qty(page), [1, 1]);
  const ids = await page.locator('.qty-row').evaluateAll(rows => rows.map(row => row.dataset.id));
  assert.equal(new Set(ids).size, 2);
  await reportIndependentCounts(page);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375);

  await page.locator('#btn-back-crop').click();
  const name = page.locator('#photo-bank input').nth(0);
  await name.fill('<Friends & Family>');
  await name.press('Tab');
  await page.locator('#btn-add-photo').click(); // Recrop without creating a duplicate.
  assert.equal(await page.locator('#photo-bank .photo-bank-item').count(), 2);
  await page.locator('.photo-bank-remove').nth(1).click();
  await page.locator('#btn-to-print').click(); // Removed photo is not silently re-added.
  assert.deepEqual(await qty(page), [1]);
  assert.equal(await page.locator('.qty-label').textContent(), '<Friends & Family>');

  await page.locator('#btn-add-from-print').click();
  assert.equal(await page.locator('.standard-option').first().isDisabled(), true);
  await page.locator('#btn-cancel-add').click();
  assert.deepEqual(await qty(page), [1]);
  await page.locator('.qty-minus').first().click();
  assert.equal(await page.locator('#btn-download').isDisabled(), true);
  assert.match(await page.locator('#layout-info').textContent(), /No copies/);
  assert.deepEqual(errors, []);
  await page.close();
}

async function checkImageAndPaperErrors(browser) {
  const { page, errors } = await setupPage(browser, { width: 1200, height: 850 });
  await page.locator('#file-input').setInputFiles({
    name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not an image'),
  });
  await page.locator('#tool-status.error').waitFor();
  assert.match(await page.locator('#tool-status').textContent(), /could not be opened/);
  assert.equal(await page.locator('#btn-to-crop').isDisabled(), true);
  await page.locator('.standard-option[data-id="custom"]').click();
  await page.locator('#custom-w').fill('200');
  await page.locator('#custom-w').press('Tab');
  await page.locator('#custom-h').fill('200');
  await page.locator('#custom-h').press('Tab');
  await upload(page, 'red');
  await page.locator('#btn-to-print').click();
  assert.match(await page.locator('#layout-info').textContent(), /does not fit/);
  assert.equal(await page.locator('#btn-download').isDisabled(), true);
  await page.locator('#paper-select').selectOption('a4');
  assert.match(await page.locator('#layout-info').textContent(), /1 of 1 slots/);
  assert.equal(await page.locator('#btn-download').isEnabled(), true);
  assert.deepEqual(errors, []);
  await page.close();
}

async function main() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  });
  try {
    const { page, errors } = await setupPage(browser, { width: 1280, height: 960 });
    await upload(page, 'red');
    await page.locator('#btn-to-print').click();
    if (!process.env.REPRO_ONLY) assert.deepEqual(await qty(page), [6]);
    await addSecondFromCrop(page);
    await reportIndependentCounts(page);
    if (process.env.REPRO_ONLY) return;
    assert.deepEqual(await qty(page), [1, 2]);

    // Explicit quantities are not changed on paper size or crop navigation.
    await page.locator('.qty-plus').first().click();
    await page.locator('#paper-select').selectOption('a4');
    await page.locator('#paper-select').selectOption('4x6');
    await page.locator('#btn-back-crop').click();
    await page.waitForFunction(() => state.cropper?.ready === true);
    await page.locator('#btn-to-print').click();
    assert.deepEqual(await qty(page), [2, 2]);
    for (let i = 0; i < 3; i++) await page.locator('.qty-plus').nth(1).click();
    assert.deepEqual(await qty(page), [2, 5]);
    assert.equal(await page.locator('#page-number').textContent(), 'Sheet 1 of 2');
    const samples = () => page.locator('#print-canvas').evaluate(canvas => {
      const ctx = canvas.getContext('2d');
      return [300, 900, 1500].map(x => [...ctx.getImageData(x, 300, 1, 1).data]);
    });
    assert.deepEqual(await samples(), [[255, 0, 0, 255], [255, 0, 0, 255], [0, 0, 255, 255]]);
    await page.locator('#btn-next-page').click();
    assert.equal(await page.locator('#page-number').textContent(), 'Sheet 2 of 2');
    assert.deepEqual((await samples()).slice(0, 2), [[0, 0, 255, 255], [255, 255, 255, 255]]);
    await page.locator('#format-select').selectOption('png');
    const png = await downloadBytes(page);
    assert.match(png.name, /-sheet-2\.png$/);
    assert.deepEqual([png.bytes.readUInt32BE(16), png.bytes.readUInt32BE(20)], [1800, 1200]);
    assert.deepEqual(pngDensity(png.bytes), [[11811, 11811, 1]]);
    await page.locator('#format-select').selectOption('jpeg');
    const jpeg = await downloadBytes(page);
    assert.match(jpeg.name, /-sheet-2\.jpg$/);
    assert.equal(jpeg.bytes.toString('ascii', 6, 11), 'JFIF\0');
    assert.equal(jpeg.bytes[13], 1);
    assert.deepEqual([jpeg.bytes.readUInt16BE(14), jpeg.bytes.readUInt16BE(16)], [300, 300]);
    assert.deepEqual(errors, []);
    if (process.env.SCREENSHOT_PATH) {
      await page.screenshot({ path: process.env.SCREENSHOT_PATH, fullPage: true });
    }
    await page.close();
    await mobileAndRemoval(browser);
    await checkImageAndPaperErrors(browser);
    console.log('Passed: two-person isolation, single-person autofill, automatic add, recrop/remove, paper changes, pagination, PNG/JPEG density, mobile width, invalid images and photos too large for paper.');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => server.close());
