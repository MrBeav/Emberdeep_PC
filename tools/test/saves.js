/* Checks saving: slots, names, the Showcase leaving the autosave alone, Earlier games, and the copy from the old shared keys.
   GAME_URL="http://127.0.0.1:8766/index.html?hold" node tools/test/saves.js [outdir] */
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2], bad = [], url = process.env.GAME_URL || 'http://127.0.0.1:8766/index.html?hold'; let n = 0;
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  p.on('pageerror', e => bad.push('PAGE ' + e.message));
  const ok = (name, v) => { n++; if (!v) bad.push(name); console.log((v ? 'ok   ' : 'FAIL ') + name); };
  const wait = t => p.waitForTimeout(t), get = k => p.evaluate(k => JSON.parse(localStorage.getItem(k)), k), txt = s => p.textContent(s);
  const act = async (a, arg) => { await p.click(`#menuSheet [data-act="${a}"]` + (arg ? `[data-arg="${arg}"]` : '')); await wait(300); };
  const ready = async sel => { await p.waitForFunction(s => window.__ed && document.querySelector(s), sel || '[data-act=skirmish]', { timeout: 120000 }); await wait(800); };
  const inGame = async () => { await p.waitForFunction(() => window.__ed && __ed.cfgOf && document.getElementById('menuOv').hidden, null, { timeout: 120000 }); await wait(1500); if (await p.isVisible('#helpClose')) await p.click('#helpClose'); };
  const shot = f => out ? p.screenshot({ path: out + '/' + f }) : 0;
  const pause = async () => { await p.keyboard.press('Escape'); await wait(400); if (!await p.isVisible('#menuSheet [data-act=resume]')) { await p.keyboard.press('Escape'); await wait(400); } };
  const home = async () => { await p.goto(url, { waitUntil: 'domcontentloaded' }); await ready(); };
  const skirmish = async () => { await act('skirmish'); await act('startsk'); await inGame(); await p.evaluate(() => { __ed.run(60); __ed.save(); }); };

  await home(); await skirmish();
  const A = await get('emberdeep-pc-v3'), size = await p.evaluate(() => localStorage.getItem('emberdeep-pc-v3').length);
  ok('a skirmish autosaves (' + Math.round(size / 1024) + ' KB, ' + Math.round(A.elapsed) + ' s in)', A.gid && A.elapsed >= 30);
  await pause(); await act('slots', 'save'); ok('12 slots to save in', await p.locator('[data-act=saveSlot]').count() === 12);
  await p.click('#slotName'); await p.keyboard.type('rk t1 '); await wait(200); ok('typing a name sets off no shortcuts', await p.inputValue('#slotName') === 'rk t1 ' && await p.isVisible('#slotName') && await p.evaluate(() => __ed.tool()) === 'hand' && !await p.isVisible('#crList'));
  await p.fill('#slotName', 'My <b>"best"</b> one'); await act('saveSlot', '7'); await shot('save.png');
  const s7 = await get('emberdeep-pc-slot-7'); ok('saved with its name', s7 && s7.name === 'My <b>"best"</b> one' && s7.data.gid === A.gid);
  ok('the name is shown as text', (await txt('#menuSheet')).includes('My <b>"best"</b> one'));
  await act('saveSlot', '7'); ok('asks before overwriting', (await txt('[data-act=saveSlot][data-arg="7"]')) === 'Overwrite?');

  await act('saveSlot', '7'); ok('saving over keeps the name', (await get('emberdeep-pc-slot-7')).name === s7.name);

  await home(); await act('showcaseMenu'); await act("showcase"); await p.waitForFunction(() => window.__ed && __ed.rooms && __ed.rooms().length > 3, null, { timeout: 120000 }); await wait(2000);
  await pause(); await act('slots', 'save'); await act('saveSlot', '1'); console.log('     a Showcase slot is ' + await p.evaluate(() => Math.round(localStorage.getItem('emberdeep-pc-slot-1').length / 1024)) + ' KB');
  await p.evaluate(() => __ed.save()); ok('the Showcase leaves the autosave alone', (await get('emberdeep-pc-v3')).gid === A.gid);

  await home(); ok('Continue is still the skirmish', (await txt('[data-act=continue]')).includes('Skirmish'));
  await skirmish(); const B = await get('emberdeep-pc-v3'); ok('a new game has its own id', B.gid !== A.gid);
  let e1 = await get('emberdeep-pc-earlier-1'); ok('the old game moved to Earlier games', e1 && e1.data.gid === A.gid);

  await pause(); await act('slots', 'load'); await shot('load.png');
  await act('loadSlot', '7'); await inGame(); ok('slot 7 loads', (await get('emberdeep-pc-v3')).gid === A.gid);
  e1 = await get('emberdeep-pc-earlier-1'); ok('loading kept the game being played', e1 && e1.data.gid === B.gid);
  const same = await p.evaluate(() => { __ed.save(); return JSON.parse(localStorage.getItem('emberdeep-pc-v3')); });
  ok('the map came back the same', JSON.stringify(same.owner) === JSON.stringify(s7.data.owner) && JSON.stringify(same.explored) === JSON.stringify(s7.data.explored) && same.ents.length === s7.data.ents.length);

  await pause(); await act('leave'); await p.click('#cYes'); await wait(500);
  ok('leaving takes the autosave with it', !await get('emberdeep-pc-v3')); ok('and keeps the game in Earlier games', (await get('emberdeep-pc-earlier-1')).data.gid === A.gid);
  await act('slots', 'load'); await act('loadSlot', 'e2'); await inGame(); ok('an earlier game loads', (await get('emberdeep-pc-v3')).gid === B.gid);
  await pause(); await act('slots', 'load'); await act('delSlot', '7'); ok('delete asks first', !!await get('emberdeep-pc-slot-7')); await act('delSlot', '7'); ok('then deletes', !await get('emberdeep-pc-slot-7'));
  await p.keyboard.press('Escape'); await wait(300);

  /* a full store must say so */
  await p.evaluate(() => { const keep = localStorage.getItem('emberdeep-pc-v3'); localStorage.removeItem('emberdeep-pc-v3'); let s = 'x'.repeat(1 << 20), i = 0; for (; s.length > 50; ) { try { localStorage.setItem('fill' + i++, s); } catch (e) { s = s.slice(s.length >> 1); } } __ed.save(); window.__kept = keep; });
  ok('a full store is reported', (await p.evaluate(() => __ed.log())).some(m => /Couldn't save/.test(m)));

  await p.evaluate(() => { Object.keys(localStorage).filter(k => /^fill/.test(k)).forEach(k => localStorage.removeItem(k)); localStorage.setItem('emberdeep-pc-v3', window.__kept); });

  /* old shared keys, in the old unpacked format */
  const old = await p.evaluate(() => { const un = o => { const r = {}; for (const k in o) { const a = o[k]; if (a && a.rl) { r[k] = []; for (let i = 0; i < a.rl.length; i += 2) for (let j = 0; j < a.rl[i + 1]; j++) r[k].push(a.rl[i]); } else r[k] = a; } return r; };
    const d = un(JSON.parse(localStorage.getItem('emberdeep-pc-v3'))); if (d.k2) d.k2 = un(d.k2); delete d.gid; return JSON.stringify(d); });
  const q = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage(); q.on('pageerror', e => bad.push('PAGE2 ' + e.message));
  await q.addInitScript(o => { if (!localStorage.getItem('emberdeep-v3')) { localStorage.setItem('emberdeep-v3', o); localStorage.setItem('emberdeep-meta', '{"shards":77,"up":{},"runs":1,"best":2,"wins":0}'); localStorage.setItem('emberdeep-slot-2', JSON.stringify({ when: 1, label: 'Old', data: JSON.parse(o) })); } }, old);
  await q.goto(url, { waitUntil: 'domcontentloaded' }); await q.waitForFunction(() => window.__ed && document.querySelector('[data-act=continue]'), null, { timeout: 120000 }); await wait(500);
  const m = await q.evaluate(() => ({ same: localStorage.getItem('emberdeep-pc-v3') === localStorage.getItem('emberdeep-v3'), slot: !!localStorage.getItem('emberdeep-pc-slot-2'), meta: localStorage.getItem('emberdeep-pc-meta') }));
  ok('old save, slot and progress are copied', m.same && m.slot && m.meta.includes('77'));
  await q.click('[data-act=continue]'); await wait(2500); await q.evaluate(() => __ed.save());
  ok('an old save loads', await q.evaluate(() => document.getElementById('menuOv').hidden && /^old/.test(JSON.parse(localStorage.getItem('emberdeep-pc-v3')).gid)));
  ok('the phone version\'s save is untouched', await q.evaluate(o => localStorage.getItem('emberdeep-v3') === o, old));

  await b.close(); console.log(bad.length ? 'FAILED: ' + bad.join('; ') : 'all ' + n + ' passed'); process.exit(bad.length ? 1 : 0);
})();
