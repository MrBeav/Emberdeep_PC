// Plays a skirmish for a while with every creature on the map and reports any page errors.
// Usage: node tools/test/smoke.js [out.png]
const { openGame, startSkirmish } = require('./_page');
(async () => {
  const { browser, page, errors } = await openGame();
  await startSkirmish(page);
  await page.evaluate(() => { const ed = __ed; ed.setRaid(99999); ed.rich(); const h = ed.heart(), hx = Math.floor(h.x), hz = Math.floor(h.z);
    ed.paint(hx - 4, hz - 4, hx + 4, hz + 4, 0);
    ['scuttler', 'gnarl', 'cinderwisp', 'mothwitch', 'bonewarden', 'ashdrake', 'gravewight', 'cindermonk'].forEach((t, i) => ed.spawn(t, hx - 3.2 + i * 0.9, hz + 2.3));
    ed.focus(hx + 0.2, hz + 2.3); });
  await page.mouse.move(640, 400); await page.mouse.wheel(0, -1200); await page.waitForTimeout(2000);
  await page.screenshot({ path: process.argv[2] || 'smoke.png' });
  await page.evaluate(() => { __ed.setRaid(1); __ed.run(900); });
  await page.waitForTimeout(1000);
  console.log(errors.join('\n') || 'no page errors'); await browser.close();
  process.exit(errors.length ? 1 : 0);
})();
