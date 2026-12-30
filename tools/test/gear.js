/* Checks every creature and hero model: the detailed file loads, and each held item sits at a hand (a bug once threw them 40 tiles away).
   GAME_URL="http://127.0.0.1:8766/index.html?hold" node tools/test/gear.js [outdir] */
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2], bad = [];
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 800, height: 900 } });
  p.on('pageerror', e => bad.push('PAGE ' + e.message)); p.on('requestfailed', r => bad.push('404 ' + r.url())); p.on('response', r => { if (r.status() >= 400 && /\.glb/.test(r.url())) bad.push(r.status() + ' ' + r.url()); });
  await p.goto(process.env.GAME_URL || 'http://127.0.0.1:8766/index.html?hold', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__ed && document.querySelector('[data-act=viewer]'), null, { timeout: 120000 }); await p.waitForTimeout(9000);
  await p.click('[data-act=viewer]'); const n = await p.locator('[data-vw=pick]').count();
  for (let i = 0; i < n; i++) {
    await p.evaluate(i => { document.querySelector(`[data-vw=pick][data-i="${i}"]`).click(); __ed.vwCam(0.4, undefined, 0.1); __ed.draw(4); }, i); await p.waitForTimeout(200);
    const r = await p.evaluate(() => { __ed.draw(1); const ud = __ed.vwObj().userData, w = new THREE.Vector3(); let maps = 0; ud.inner.traverse(o => { if (o.isSkinnedMesh && o.material.normalMap && o.material.metalnessMap) maps++; });
      return { type: ud.type, file: ud.src.cfg.file, maps, gear: (ud.gear || []).map(g => { g.o.getWorldPosition(w); return [g.it.g, +w.length().toFixed(2)]; }) }; });
    if (!r.maps) bad.push(r.type + ' has no detail maps'); r.gear.forEach(g => { if (g[1] > 1.6) bad.push(r.type + ' ' + g[0] + ' is ' + g[1] + ' away'); });
    console.log(r.type, r.file, JSON.stringify(r.gear)); if (out) await p.screenshot({ path: out + '/gear_' + r.type + '.png' });
  }
  await b.close(); console.log(bad.length ? 'FAILED: ' + bad.join('; ') : 'all ' + n + ' passed'); process.exit(bad.length ? 1 : 0);
})();
