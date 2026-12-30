/* The loading screen: it finishes, keys can't reach the game behind it, and no shader program is linked after it (each one is a hitch).
   GAME_URL="http://127.0.0.1:8766/index.html?hold&load" node tools/test/loader.js   (a few minutes without a GPU) */
const { chromium } = require('playwright');
(async () => {
  const bad = []; let n = 0;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 480, height: 300 } }); p.setDefaultTimeout(200000);
  p.on('pageerror', e => bad.push('PAGE ' + e.message)); p.on('console', m => { if (/loading screen:/.test(m.text())) bad.push(m.text()); });
  const ok = (name, v) => { n++; if (!v) bad.push(name); console.log((v ? 'ok   ' : 'FAIL ') + name); };
  await p.addInitScript(() => { localStorage.setItem('emberdeep-pc-from', '1'); localStorage.setItem('emberdeep-pc-help-v1', '1'); const w = WebGL2RenderingContext.prototype, o = w.linkProgram; window.__links = 0; w.linkProgram = function () { window.__links++; return o.apply(this, arguments); }; });
  const loaded = async name => { const t = Date.now(); await p.waitForFunction(() => window.__ed && __ed.ld && __ed.ld().stage === 'done' && !__ed.ld().on && document.querySelector('#loading').hidden, null, { timeout: 300000 }); const l = await p.evaluate(() => __ed.ld()); ok(name + ' loads (' + Math.round((Date.now() - t) / 1000) + ' s, ' + l.programs + ' programs)', l.p === 1); };
  const none = async (name, f, a) => { const r = await p.evaluate(([f, a]) => { const k = __links; eval('(' + f + ')')(a); return __links - k; }, [f.toString(), a]); ok(name + ': nothing compiled' + (r ? ' (' + r + ' were)' : ''), !r); };
  await p.goto(process.env.GAME_URL || 'http://127.0.0.1:8766/index.html?hold&load'); await loaded('the first page');
  await none('menu', () => __ed.draw(4));
  await p.click('[data-act=skirmish]'); await p.evaluate(() => document.querySelector('[data-act=startsk]').click());
  await p.waitForFunction(() => __ed.ld().on); await p.keyboard.press('Escape'); ok('Escape does nothing while loading', await p.evaluate(() => __ed.ld().on && document.getElementById('menuOv').hidden));
  await loaded('a skirmish');
  await none('every unit fighting', () => { __ed.unlockAll(); const h = __ed.heart(); ['gnarl', 'cinderwisp', 'mothwitch', 'bonewarden', 'ashdrake', 'gravewight', 'cindermonk', 'lantern', 'sunblade', 'fletcher', 'chantress', 'paladin'].forEach((t, i) => __ed.spawn(t, h.x + Math.cos(i) * 2, h.z + Math.sin(i) * 2)); for (let k = 0; k < 20; k++) { __ed.run(.7); __ed.draw(1); } });
  await none('the altar falling', () => { __ed.killAltar(); for (let k = 0; k < 4; k++) { __ed.run(.3); __ed.draw(1); } });
  await p.goto(url0()); await loaded('the page again'); await p.click('[data-act=showcaseMenu]'); await p.evaluate(() => document.querySelector('[data-act=showcase]').click()); await p.waitForTimeout(3000); await loaded('the Showcase');
  await none('a tour of every room, near and far', () => { __ed.rooms().forEach((r, i) => [6, 20].forEach(d => { __ed.focus(r.x, r.z, d); __ed.run(.5); __ed.draw(1); })); });
  await b.close(); console.log(bad.length ? 'FAILED: ' + bad.join('; ') : 'all ' + n + ' passed'); process.exit(bad.length ? 1 : 0);
  function url0() { return process.env.GAME_URL || 'http://127.0.0.1:8766/index.html?hold&load'; }
})();
