/* Presses the PC controls in the Showcase and checks what each one does. Needs Playwright.
   GAME_URL="http://127.0.0.1:8766/index.html?hold" node tools/test/controls.js [outdir] */
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2], bad = []; let n = 0;
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  p.on('pageerror', e => bad.push('PAGE ' + e.message));
  const ok = (name, v) => { n++; if (!v) bad.push(name); console.log((v ? 'ok   ' : 'FAIL ') + name); };
  const ev = f => p.evaluate(f), txt = s => p.textContent(s), wait = t => p.waitForTimeout(t);
  await p.goto(process.env.GAME_URL || 'http://127.0.0.1:8766/index.html?hold', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__ed && document.querySelector('[data-act=showcaseMenu]'), null, { timeout: 120000 });
  await p.click('[data-act=showcaseMenu]'); await wait(300); await p.click('[data-act=showcase]'); await wait(4000);
  await p.waitForFunction(() => window.__ed && __ed.rooms && __ed.rooms().length > 3, null, { timeout: 120000 }); await wait(4000);
  if (await p.isVisible('#helpClose')) { ok('help lists keys', (await txt('#helpKeys')).includes('Creature list')); await p.click('#helpClose'); }
  const tool = () => ev(() => __ed.tool());
  await p.keyboard.press('t'); ok('T digs', await tool() === 'dig');
  await p.keyboard.press('Shift+Digit3'); ok('Shift+3 is the Feastery', await tool() === 'room:3');
  await p.keyboard.press('Shift+Digit0'); ok('Shift+0 is the Temple', await tool() === 'room:12');
  await p.keyboard.press('Alt+Digit4'); ok('Alt+4 is Ember Lash', await tool() === 'spell:lash');
  await p.keyboard.press('Alt+Digit9'); ok('Alt+9 is the Ember Mine', await tool() === 'trap:2');
  await p.keyboard.press('Digit1'); ok('1 is the first card of the tab', await tool() === 'trap:1');
  await p.keyboard.press('Escape'); ok('Escape is the hand', await tool() === 'hand');
  await p.keyboard.press('Shift+F2'); const c0 = await ev(() => __ed.camOf());
  await p.keyboard.down('d'); await wait(600); await p.keyboard.up('d'); const c1 = await ev(() => __ed.camOf()); ok('D moves the view', Math.hypot(c1.tx - c0.tx, c1.tz - c0.tz) > 0.5);
  await p.keyboard.press('F2'); await wait(100); const c2 = await ev(() => __ed.camOf()); ok('F2 returns to the saved view', Math.hypot(c2.tx - c0.tx, c2.tz - c0.tz) < 0.05);
  await p.keyboard.press('k'); await wait(700); ok('K opens the list', await p.isVisible('#crList')); ok('the list has every unit', await p.locator('#crListBody tr').count() === await ev(() => __ed.ents().filter(e => !e.dead && (e.side === 'cr' || e.side === 'imp')).length));
  await p.click('[data-sort=hp]'); await p.click('[data-sort=name]'); const names = await p.locator('#crListBody .cl-name').allTextContents(); ok('sorting by name', names.join() === names.slice().sort().join());
  if (out) await p.screenshot({ path: out + '/list.png' });
  await p.locator('#crListBody tr').nth(2).click(); await wait(300); ok('a row opens its card', await p.isVisible('#infoCard') && (await txt('#infoCard')).includes(names[2]));
  await p.keyboard.press('Escape'); ok('Escape closes the list', !(await p.isVisible('#crList')));
  await p.click('#infoCard .ic-x'); await p.keyboard.press('c'); await wait(200); ok('C finds a creature or says none needs you', await p.isVisible('#infoCard') || (await txt('#toasts')).includes('needs you')); if (await p.isVisible('#infoCard')) await p.click('#infoCard .ic-x');
  await p.click('.tab[data-tab=rooms]'); await p.hover('#strip .card >> nth=3'); await wait(700); ok('hovering a card shows help', await p.isVisible('#pcTip') && (await txt('#pcTip')).includes('Makes happy: Mothwitch'));
  if (out) await p.screenshot({ path: out + '/tip.png' });
  await ev(() => { const r = __ed.rooms().find(r => r.name.indexOf('Library') >= 0); __ed.focus(r.x, r.z, 12); }); await p.mouse.move(800, 340); await wait(800); ok('pointing at the world fills the panel', !!(await p.$('#pcSum .ps-prev')));
  if (out) await p.screenshot({ path: out + '/hover.png' });
  await p.mouse.move(800, 100); for (let i = 0; i < 14; i++) await p.mouse.wheel(0, -100); await wait(1800); const c3 = await ev(() => __ed.camOf()); ok('zooming right in drops the view', c3.dist < 5 && c3.pitch < 0.56);
  await p.keyboard.press('Escape'); await wait(200); await p.click('[data-act=options]'); await p.click('[data-act=optTab][data-arg=ctl]'); await wait(200); await p.click('[data-act=controls]');
  await p.click('[data-arg=dig]'); await p.keyboard.press('g'); ok('a key can be changed', (await p.textContent('[data-arg=dig]')) === 'G');
  await p.click('[data-arg=sell]'); await p.keyboard.press('g'); ok('a clash takes the key from the other', (await p.textContent('[data-arg=dig]')) === 'None' && (await txt('.kb-msg')).includes('Dig'));
  if (out) await p.screenshot({ path: out + '/keys.png' });
  await p.click('[data-act=kbreset]'); ok('defaults come back', (await p.textContent('[data-arg=dig]')) === 'T');
  await p.click('[data-act=kbdone]'); await p.click('[data-act=back]'); ok('Done returns to the pause menu', await p.isVisible('[data-act=options]'));
  console.log(bad.length ? bad.length + ' of ' + n + ' failed:\n' + bad.join('\n') : 'all ' + n + ' passed'); await b.close(); process.exit(bad.length ? 1 : 0);
})().catch(e => { console.error(e.message); process.exit(1); });
