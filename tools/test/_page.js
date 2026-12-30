// Shared setup for the headless tests. Serve the repo first:  python3 -m http.server 8765
// If THREE_DIR points at a local three.js r128 checkout, the CDN scripts are served from it
// (useful when the machine has no internet); otherwise they load from the CDN as normal.
const fs = require('fs');
const { chromium } = require('playwright');
const V = process.env.THREE_DIR;
const URL = process.env.GAME_URL || 'http://127.0.0.1:8765/index.html';
async function openGame(viewport) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await (await browser.newContext({ viewport: viewport || { width: 1280, height: 800 } })).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERR ' + e.message + ' ' + (e.stack || '').split('\n')[1]));
  if (V && fs.existsSync(V)) {
    await page.route('**/three.min.js', r => r.fulfill({ path: V + '/build/three.min.js', contentType: 'application/javascript' }));
    await page.route('**/GLTFLoader.js', r => r.fulfill({ path: V + '/examples/js/loaders/GLTFLoader.js', contentType: 'application/javascript' }));
    await page.route('**/SkeletonUtils.js', r => r.fulfill({ path: V + '/examples/js/utils/SkeletonUtils.js', contentType: 'application/javascript' }));
    await page.route('**fonts.googleapis.com/**', r => r.abort());
  }
  await page.goto(URL); await page.waitForTimeout(1200);
  return { browser, page, errors };
}
// Start a skirmish with fixed settings (fog off) so results are repeatable.
async function startSkirmish(page, opts) {
  await page.evaluate((o) => { localStorage.clear(); localStorage.setItem('emberdeep-pc-from', '1'); localStorage.setItem('emberdeep-pc-help-v1', '1');
    localStorage.setItem('emberdeep-pc-opts', JSON.stringify({ sk: Object.assign({ diff: 'easy', gold: 'normal', map: 'normal', win: 'altar', seed: '4242', fog: 'off', terrain: 'caverns' }, o || {}) })); }, opts);
  await page.reload(); await page.waitForTimeout(800);
  await page.click('[data-act=skirmish]'); await page.click('[data-act=startsk]'); await page.waitForTimeout(3000);
}
module.exports = { openGame, startSkirmish };
