// Renders a creature from four angles (front, 3/4, side, rear), like a concept sheet.
// Usage: node tools/test/sheet.js scuttler,gnarl [outdir]
const { openGame } = require('./_page');
const kinds = (process.argv[2] || 'scuttler').split(','), dir = process.argv[3] || '.';
(async () => {
  const { browser, page, errors } = await openGame({ width: 1200, height: 420 });
  for (const kind of kinds) {
    const info = await page.evaluate((kind) => {
      let c = document.getElementById('pvc'); if (!c) { c = document.createElement('canvas'); c.id = 'pvc'; c.width = 1200; c.height = 420; c.style.cssText = 'position:fixed;inset:0;z-index:99999'; document.body.appendChild(c); window.__pvr = new THREE.WebGLRenderer({ canvas: c, antialias: true }); }
      const r = window.__pvr; r.setClearColor(0x1e2226);
      const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight(0xffe8d0, 0x302820, 0.95));
      const dl = new THREE.DirectionalLight(0xffffff, 0.75); dl.position.set(2, 4, 5); sc.add(dl);
      let info;
      const ms = [0, -0.8, -Math.PI / 2, Math.PI].map(a => { const m = __ed.makeUnit(kind); if (m.userData.carry) m.userData.carry.visible = false; if (!info) info = __ed.triCount(m); m.rotation.y = a; return m; });
      const bb = new THREE.Box3().setFromObject(ms[0]); const H = bb.max.y, Wd = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z), gap = Math.max(Wd * 1.05, H * 0.75);
      ms.forEach((m, i) => { m.position.set((i - 1.5) * gap, 0, 0); sc.add(m); });
      const t = Math.tan(11 * Math.PI / 180), cam = new THREE.PerspectiveCamera(22, 1200 / 420, 0.01, 50);
      cam.position.set(0, H * 0.62, Math.max(H / (2 * t) * 1.15, gap * 4.2 / (2 * t * 1200 / 420))); cam.lookAt(0, H * 0.48, 0);
      r.render(sc, cam); return info;
    }, kind);
    await page.screenshot({ path: dir + '/sheet_' + kind + '.png' });
    console.log(kind, JSON.stringify(info));
  }
  console.log(errors.join('\n') || 'no page errors'); await browser.close();
})();
