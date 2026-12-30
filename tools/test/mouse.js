/* The one-pointer mouse: digs, lifts, drops and slaps without swapping tools, shows the right picture, and first-person possession.
   GAME_URL="http://127.0.0.1:8766/index.html" node tools/test/mouse.js [outdir]   (runs the live loop on light settings) */
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2], bad = []; let n = 0;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1100, height: 760 } }); p.setDefaultTimeout(200000);
  p.on('pageerror', e => bad.push('PAGE ' + e.message)); p.on('console', m => { if (/portrait|loading screen:/.test(m.text())) bad.push(m.text()); });
  const ok = (name, v) => { n++; if (!v) bad.push(name); console.log((v ? 'ok   ' : 'FAIL ') + name); }, wait = t => p.waitForTimeout(t), ev = (f, a) => p.evaluate(f, a);
  await p.addInitScript(() => { localStorage.setItem('emberdeep-pc-from', '1'); localStorage.setItem('emberdeep-pc-help-v1', '1'); if (!localStorage.getItem('emberdeep-pc-opts')) localStorage.setItem('emberdeep-pc-opts', JSON.stringify({ pcp: 'custom', pc: { res: '0.75', aa: 'off', shadows: 'off', ao: 'off', bloom: 'off', haze: 'off', relief: 'on', grade: 'on', dof: 'off', water: 'off', shadowRes: '2048' } })); });
  const loaded = () => p.waitForFunction(() => window.__ed && __ed.ld().stage === 'done' && !__ed.ld().on, null, { timeout: 300000 });
  await p.goto((process.env.GAME_URL || 'http://127.0.0.1:8766/index.html').replace(/\?hold$/, '')); await loaded();
  await p.click('[data-act=skirmish]'); await p.click('[data-act=startsk]'); await wait(600); await loaded(); await p.keyboard.press('Space'); await wait(5000);
  ok('no Hand, Dig or Slap buttons, Sell on the map', await ev(() => [...document.querySelectorAll('.tool')].map(t => t.dataset.tool).join() === 'sell' && !!document.querySelector('#pcMap .tool')));
  await ev(() => { const h = __ed.heart(); ['gnarl', 'ashdrake', 'mothwitch'].forEach((t, i) => __ed.spawn(t, h.x - 1.6 + i * 1.5, h.z - 1.8)); }); await wait(3000);
  const move = async q => { await p.mouse.move(q[0] - 3, q[1]); await p.mouse.move(q[0], q[1]); await wait(1100); return ev(() => __ed.curNow()); }, click = async (o) => { await p.mouse.down(o); await p.mouse.up(o); await wait(300); };
  const R = { button: 'right' }, held = () => ev(() => document.querySelectorAll('.hf').length), hp = () => ev(() => __ed.ents().filter(e => e.side === 'cr').reduce((a, e) => a + e.hp, 0));
  const q = await ev(() => __ed.ptest());
  ok('a pickaxe over rock', await move(q.rock) === 'dig'); await p.mouse.down(); await p.mouse.move(q.rock2[0], q.rock2[1], { steps: 4 }); await wait(400); await p.mouse.up();
  ok('a drag marks rock to dig with the Hand', await ev(() => __ed.marks()) >= 2 && await ev(() => __ed.tool()) === 'hand');
  ok('a crossed pickaxe over a mark', await move(q.rock) === 'undig'); const m0 = await ev(() => __ed.marks()); await click(); ok('a click takes the mark off', await ev(() => __ed.marks()) === m0 - 1);
  let u = await ev(() => __ed.ptest().unit); ok('an open hand over a creature', await move(u) === 'hand'); await click(); ok('a click lifts it, shown by the pointer', await held() === 1);
  u = await ev(() => __ed.ptest().unit); await move(u); await click(); ok('a second one', await held() === 2);
  ok('its portrait is a picture', await ev(() => /data:image\/png/.test(document.querySelector('.hf-face').style.backgroundImage)));
  const f = await ev(() => __ed.ptest().floor); ok('a drop hand over your floor', await move(f) === 'drop'); if (out) await p.screenshot({ path: out + '/mouse.png' });
  const h0 = await hp(); await click(R); ok('right click drops one', await held() === 1); await click(R); await click(R); await click(R);
  ok('more right clicks empty the hand and slap nobody', await held() === 0 && await hp() === h0);
  await wait(1700); u = await ev(() => __ed.ptest().unit); await move(u); await click(R); ok('then a right click on a creature slaps it', await hp() < h0);
  await p.keyboard.press('v'); await move(q.rock); ok('Sell shows a coin', await ev(() => __ed.curNow()) === 'sell'); await click(R); ok('right click puts Sell away', await ev(() => __ed.tool()) === 'hand');
  /* possession */
  await ev(() => { const e = __ed.ents().find(e => e.type === 'gnarl'); __ed.possess(e.id); }); await wait(1500);
  ok('possession is first person', await ev(() => !document.getElementById('crosshair').hidden)); if (out) await p.screenshot({ path: out + '/first.png' });
  await p.keyboard.press('v'); await wait(1200); ok('V goes behind the creature', await ev(() => document.getElementById('crosshair').hidden)); await p.keyboard.press('v'); await wait(600);
  await p.keyboard.press('Escape'); await wait(1200); ok('Escape leaves', await ev(() => document.getElementById('possessHud').hidden && document.getElementById('crosshair').hidden));
  await p.keyboard.press('g'); await wait(800); ok('G opens gold over time', await ev(() => !document.getElementById('goldPanel').hidden && !!document.querySelector('#goldPanel .gp-l'))); await p.keyboard.press('Escape'); await wait(300);
  /* options and the benchmark */
  await p.keyboard.press('Escape'); await wait(500); await p.click('#menuSheet [data-act=options]'); await wait(300); ok('options are in four tabs', await p.locator('.opt-tabs button').count() === 4);
  const keep = await ev(() => localStorage.getItem('emberdeep-pc-opts')); await p.click('[data-act=bench]'); await p.waitForSelector('.bench-t', { timeout: 400000 }); if (out) await p.screenshot({ path: out + '/bench.png' });
  ok('the benchmark times three levels and changes nothing by itself', await p.locator('.bench-t tbody tr').count() === 3 && await ev(k => localStorage.getItem('emberdeep-pc-opts') === k, keep));
  await b.close(); console.log(bad.length ? 'FAILED: ' + bad.join('; ') : 'all ' + n + ' passed'); process.exit(bad.length ? 1 : 0);
})();
