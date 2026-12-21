// Tours the Showcase level and screenshots every room: node tools/test/rooms.js outdir [dist]
const { openGame } = require('./_page');
(async () => {
  const out = process.argv[2] || '.', dist = +(process.argv[3] || 6);
  const { browser, page, errors } = await openGame({ width: 1000, height: 700 });
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('emberdeep-help-v1', '1'); }); await page.reload(); await page.waitForTimeout(800);
  await page.click('[data-act=showcaseMenu]'); await page.waitForTimeout(400); await page.click('[data-act=showcase]'); await page.waitForTimeout(6000);
  const rooms = await page.evaluate(() => __ed.rooms());
  const seen = {};
  for (const r of rooms) {
    const key = r.name.replace(/\W+/g, '_') + '_' + r.tiles; if (seen[key]) continue; seen[key] = 1;
    console.log(key, 'tier', r.tier, 'at', r.x.toFixed(1), r.z.toFixed(1));
    await page.evaluate(([x, z, d]) => __ed.focus(x, z, d), [r.x, r.z, dist]); await page.waitForTimeout(700);
    await page.screenshot({ path: `${out}/room_${key}.png`, clip: { x: 0, y: 0, width: 1000, height: 560 } });
  }
  console.log(errors.length ? errors.join('\n') : 'no page errors');
  await browser.close();
})();
