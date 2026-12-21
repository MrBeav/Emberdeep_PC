// Screenshots of the Sculta props in a real game: node tools/test/props.js [outdir]
// Shows both fires, the portal, Sun Altar, heroes' gate, gold and gem seams, traps and doors, the room props, and bridges
// (on a Waterways map). Prints the frame's draw calls and triangles, and exits 1 on page errors.
const { openGame, startSkirmish } = require('./_page');
async function shot(page, out, name, x, z, d) {
  await page.evaluate(([x, z, d]) => { __ed.focus(x, z, d); }, [x, z, d]);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/p_${name}.png` });
}
(async () => {
  const out = process.argv[2] || '.';
  const { browser, page, errors } = await openGame({ width: 900, height: 700 });
  await startSkirmish(page);
  await page.waitForTimeout(1500);
  const info = await page.evaluate(() => {
    __ed.rich(); __ed.unlockAll();
    const h = __ed.heart(), hx = Math.floor(h.x), hz = Math.floor(h.z), R = {};
    const rooms = { prison: 7, den: 2, shrine: 6, feastery: 3, training: 5, grave: 11, temple: 12, workshop: 8, library: 4 };
    const bx = Math.max(2, Math.min(54 - 3 * 7, hx - 10)), by = Math.max(2, Math.min(54 - 21, hz - 10));
    Object.keys(rooms).forEach((k, i) => { const x0 = bx + (i % 3) * 7, y0 = by + Math.floor(i / 3) * 7;
      __ed.paint(x0 - 1, y0 - 1, x0 + 5, y0 + 5, 0); __ed.paint(x0, y0, x0 + 4, y0 + 4, rooms[k]); R[k] = [x0 + 2.5, y0 + 2.5]; });
    // traps and doors in a corridor below the rooms
    const ty = Math.min(52, by + 22); __ed.paint(bx, ty - 1, bx + 8, ty + 1, 0); __ed.paint(bx + 4, ty - 2, bx + 4, ty + 2, 0);
    __ed.trapAt(1, bx + 1, ty); __ed.trapAt(2, bx + 2, ty); __ed.trapAt(3, bx + 3, ty); __ed.trapAt(3, bx + 4, ty - 1);
    __ed.run(0.5);
    return { R, traps: [bx + 2.5, ty + 0.5], heart: [h.x, h.z], portal: __ed.where('portal'), altar: __ed.where('altar'), gate: __ed.where('gate'),
      gold: __ed.where('gold'), gem: __ed.where('gem'), sc: __ed.sc() };
  });
  console.log('loaded models:', info.sc.length, info.sc.join(' '));
  await page.waitForTimeout(1500);
  for (const k of ['heart', 'portal', 'altar', 'gate', 'gold', 'gem', 'traps']) if (info[k]) await shot(page, out, k, info[k][0], info[k][1], 4.5);
  for (const k of Object.keys(info.R)) await shot(page, out, k, info.R[k][0], info.R[k][1], 5.5);
  console.log('frame:', JSON.stringify(await page.evaluate(() => { __ed.focus(__ed.heart().x, __ed.heart().z, 15); return new Promise(r => setTimeout(() => r(__ed.gfx()), 600)); })));
  // bridges need water
  await startSkirmish(page, { terrain: 'waterways' }); await page.waitForTimeout(1500);
  const br = await page.evaluate(() => { __ed.rich(); __ed.unlockAll(); const w = __ed.where('water'); if (!w) return null;
    const x = Math.floor(w[0]), z = Math.floor(w[1]);
    __ed.paint(x - 1, z, x - 1, z + 1, 0); /* a bridge has to start from your own floor */
    const a = __ed.bridge(9, x, z), b = __ed.bridge(9, x, z + 1), c = __ed.bridge(9, x + 1, z), d = __ed.bridge(9, x + 1, z + 1);
    __ed.run(0.3); return { w, a, b, c, d }; });
  console.log('bridges:', JSON.stringify(br));
  if (br) await shot(page, out, 'bridges', br.w[0] + 0.5, br.w[1] + 0.5, 4);
  // stone bridges are built over lava
  await startSkirmish(page, { terrain: 'lava' }); await page.waitForTimeout(1500);
  const sb = await page.evaluate(() => { __ed.rich(); __ed.unlockAll(); const w = __ed.where('lava'); if (!w) return null;
    const x = Math.floor(w[0]), z = Math.floor(w[1]); __ed.paint(x - 1, z, x - 1, z + 1, 0);
    const a = __ed.bridge(10, x, z), b = __ed.bridge(10, x, z + 1), c = __ed.bridge(10, x + 1, z), d = __ed.bridge(10, x + 1, z + 1);
    __ed.run(0.3); return { w, a, b, c, d }; });
  console.log('stone bridges:', JSON.stringify(sb));
  if (sb) await shot(page, out, 'sbridges', sb.w[0] + 0.5, sb.w[1] + 0.5, 4);
  console.log(errors.length ? errors.join('\n') : 'no page errors');
  await browser.close(); process.exit(errors.length ? 1 : 0);
})();
