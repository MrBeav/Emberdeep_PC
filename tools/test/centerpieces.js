// Renders all eight Sculta room centerpieces: node tools/test/centerpieces.js [outdir] [great|grand]
// Paints a row of rooms near the fire at Great (3x3) or Grand (5x5) size and screenshots each one.
const { openGame, startSkirmish } = require('./_page');
(async () => {
  const out = process.argv[2] || '.', tier = process.argv[3] || 'grand', sz = tier === 'grand' ? 5 : 3; // roomTier: Great from 8 tiles, Grand from 16
  const { browser, page, errors } = await openGame({ width: 900, height: 700 });
  await startSkirmish(page);
  const rooms = { library: 4, treasury: 1, den: 2, feastery: 3, training: 5, workshop: 8, prison: 7, shrine: 6 };
  const info = await page.evaluate(([rooms, sz]) => {
    const h = __ed.heart(), hx = Math.floor(h.x), hz = Math.floor(h.z), res = {};
    Object.keys(rooms).forEach((k, i) => { const bx = Math.max(2, Math.min(54 - 4 * 8, hx - 16)), by = Math.max(2, Math.min(54 - 16, hz - 8)), x0 = bx + (i % 4) * 8, y0 = by + (i < 4 ? 0 : 9); __ed.paint(x0 - 1, y0 - 1, x0 + sz, y0 + sz, 0); __ed.paint(x0, y0, x0 + sz - 1, y0 + sz - 1, rooms[k]); res[k] = [x0 + sz / 2, y0 + sz / 2]; });
    __ed.run(0.5); return { res };
  }, [rooms, sz]);
  await page.waitForTimeout(1500);
  for (const k of Object.keys(info.res)) {
    await page.evaluate(([x, z]) => { __ed.focus(x, z, 4.5); }, info.res[k]);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${out}/cp_${tier}_${k}.png` });
  }
  console.log(errors.length ? errors.join('\n') : 'no page errors');
  await browser.close(); process.exit(errors.length ? 1 : 0);
})();
