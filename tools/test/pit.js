/* The Proving Pit: bouts, knockouts, XP to level 10, prisoners, raids, saving. Run with ?hold.
   GAME_URL="http://127.0.0.1:8766/index.html?hold" node tools/test/pit.js [outdir] */
const { openGame, startSkirmish } = require('./_page');
(async () => {
  const out = process.argv[2], bad = []; let n = 0;
  const { browser, page: p, errors } = await openGame({ width: 1400, height: 850 });
  const ok = (name, v, x) => { n++; if (!v) bad.push(name); console.log((v ? 'ok   ' : 'FAIL ') + name + (x !== undefined ? '  (' + x + ')' : '')); };
  await startSkirmish(p); await p.waitForTimeout(5000);
  await p.evaluate(() => {
    const ed = __ed, h = ed.heart(), x = Math.floor(h.x), z = Math.floor(h.z); ed.setRaid(99999); ed.rich(); ed.unlockAll();
    ed.paint(x - 3, z + 3, x + 3, z + 3, 0); ed.paint(x - 2, z + 4, x + 2, z + 8, 13); ed.paint(x - 7, z + 4, x - 4, z + 8, 2); ed.paint(x + 4, z + 4, x + 7, z + 7, 3); ed.paint(x + 4, z + 8, x + 5, z + 9, 7);
    ed.paint(x - 3, z + 4, x - 3, z + 8, 0); ed.paint(x + 3, z + 4, x + 3, z + 9, 0);
    window.P = { x, z, cr: () => ed.ents().filter(e => e.side === 'cr' && !e.dead) };
    window.mk = (t, l) => { ed.spawn(t, x + Math.random() * 2 - 1, z + 3.5); const e = ed.ents().slice(-1)[0]; e.level = l; e.reg = true; e.hunger = e.tired = 0; e.maxhp = Math.round(e.maxhp * (1 + .12 * (l - 1))); e.hp = e.maxhp; return e; };
  });
  let r = await p.evaluate(() => { const lo = mk('gnarl', 3); for (let i = 0; i < 10; i++) __ed.run(1); const seen = lo.st; lo.dead = true; return seen; });
  ok('a level 3 creature stays away', r !== 'watch' && r !== 'spar', r);
  r = await p.evaluate(() => { const a = mk('gnarl', 6), b = mk('bonewarden', 6), S = {}; let low = 1; for (let i = 0; i < 90; i++) { __ed.run(1); [a, b].forEach(e => { S[e.st] = 1; low = Math.min(low, e.hp / e.maxhp); }); } return { S: Object.keys(S), low, dead: a.dead || b.dead, xp: [a.xp, b.xp, a.level, b.level], bouts: __ed.pit().bouts }; });
  ok('two level 6 creatures take seats, fight, and one is knocked out', ['watch', 'spar', 'dazed'].every(k => r.S.includes(k)), r.S.join());
  ok('nobody dies, and nobody drops below the floor', !r.dead && r.low > 0.15, r.low.toFixed(2)); ok('both learn from it', r.xp[0] > 50 && r.xp[1] > 50, r.xp.map(Math.round).join());
  /* a raid stops the bout */
  r = await p.evaluate(() => { const [a, b] = P.cr(); [a, b].forEach(e => { e.st = 'idle'; e.dazeT = 0; e.hp = e.maxhp; e.tired = e.hunger = 0; e.pitCd = 0; }); let i = 0; while (i++ < 80 && !(a.st === 'spar' && a.bout && a.bout.go)) __ed.run(0.5); const was = a.st; __ed.spawn('lantern', P.x + .5, P.z + 3.5); const h = __ed.ents().slice(-1)[0]; h.noCapture = true; __ed.run(1.5); const now = [a.st, b.st, !!a.bout]; h.dead = true; h.hp = 0; return { was, now }; });
  ok('a hero nearby stops the bout', r.was === 'spar' && r.now[0] === 'fight' && !r.now[2], r.was + ' > ' + r.now.join());
  /* a creature knocked out stays out when moved */
  r = await p.evaluate(() => { const a = P.cr()[0]; __ed.run(3); a.st = 'dazed'; a.dazeT = 8; a.path = []; __ed.pickUp(a); __ed.dropAt(P.x, P.z + 3); __ed.run(2); const s = a.st; __ed.run(9); return [s, a.st]; });
  ok('picking up a knocked-out creature does not wake it', r[0] === 'dazed' && r[1] !== 'dazed', r.join());
  /* prisoners */
  r = await p.evaluate(() => { __ed.spawn('sunblade', P.x + 3.5, P.z + 8.5); const h = __ed.ents().slice(-1)[0]; window.H = h; h.level = 1; h.hp = 0; for (let i = 0; i < 60 && h.prison < 0; i++) __ed.run(1); const jailed = h.prison >= 0; h.hp = h.maxhp; const up = __ed.pickUp(h), out = __ed.dropAt(P.x, P.z + 3), held = h.held; const d = __ed.dropAt(P.x + 2, P.z + 8); return { jailed, up, out, held, d, st: h.st, glad: h.glad >= 0 }; });
  ok('a prisoner can be lifted, only into the pit or a cell', r.jailed && r.up && r.out === false && r.held && r.d && r.st === 'gwait' && r.glad, JSON.stringify(r));
  r = await p.evaluate(() => { __ed.run(3); return [H.ko, H.st, H.carriedBy, H.prison]; }); ok('Scuttlers leave it there', !r[2] && r[3] < 0, r.join());
  const sv = await p.evaluate(() => { const d = JSON.parse(JSON.stringify(__ed.pack())); return d.ents.filter(e => e.glad).length; }); ok('a prisoner in the pit is saved', sv === 1, sv);
  r = await p.evaluate(() => { const l = __ed.reload(); window.H = __ed.ents().find(e => e.ko); return [l, !!H, H && H.st, H && H.glad >= 0]; }); ok('and is still there after loading', r[1] && r[2] === 'gwait' && r[3], r.join());
  r = await p.evaluate(() => { P.cr().forEach(e => { e.st = 'idle'; e.dazeT = 0; e.hp = e.maxhp; e.tired = e.hunger = 0; e.pitCd = 0; }); let f = 0; for (let i = 0; i < 200 && !H.dead && H.side === 'hero'; i++) { __ed.run(1); if (H.st === 'spar') f = 1; } return [f, H.dead, H.side, H.pitWins]; });
  ok('it fights, and falls or wins its freedom', r[0] && (r[1] || r[2] === 'cr'), r.join());
  r = await p.evaluate(() => { P.cr().forEach(e => { e.hp = 1; e.st = 'dazed'; e.dazeT = 500; }); __ed.spawn('sunblade', P.x + 3.5, P.z + 8.5); const h = __ed.ents().slice(-1)[0]; h.hp = 0; for (let i = 0; i < 60 && h.prison < 0; i++) __ed.run(1); h.hp = h.maxhp; __ed.pickUp(h); __ed.dropAt(P.x + 2, P.z + 8); h.pitWins = 2; h.hp = h.maxhp = 5000; const a = P.cr()[0]; a.dazeT = 0; a.st = 'idle'; a.hp = a.maxhp; a.tired = a.hunger = 0; for (let i = 0; i < 120 && h.side === 'hero'; i++) __ed.run(1); return [h.side, h.ko, h.converted]; });
  ok('three wins bring a prisoner over', r[0] === 'cr' && !r[1] && r[2], r.join());
  /* how long it takes */
  r = await p.evaluate(() => { P.cr().forEach(e => { e.dead = true; }); __ed.run(1); const L = ['gnarl', 'gnarl', 'bonewarden', 'gravewight', 'ashdrake', 'gnarl'].map(t => mk(t, 6)), log = []; let d = 0, ten = 0; for (let m = 1; m <= 60 && !ten; m++) { for (let i = 0; i < 60; i++) { __ed.run(1); L.forEach(e => { if (e.st === 'dazed') d++; e.happy = Math.max(e.happy, .6); }); } if (m % 5 === 0) log.push(m + 'm:' + L.map(e => e.level).join('')); if (L.every(e => e.level >= 10)) ten = m; } return { log, dead: L.filter(e => e.dead).length, dazed: (d / L.length / 60).toFixed(1), top: Math.max(...L.map(e => e.level)), ten }; });
  ok('six creatures climb towards level 10', r.top >= 9 && !r.dead, JSON.stringify(r));
  if (out) { await p.evaluate(() => { __ed.focus(P.x + .5, P.z + 6.5, 7.5); __ed.draw(4); }); await p.screenshot({ path: out + '/pit.png', timeout: 200000 }); }
  errors.forEach(e => { bad.push(e); console.log(e); });
  console.log(bad.length ? bad.length + ' of ' + n + ' failed' : 'all ' + n + ' passed'); await browser.close(); process.exit(bad.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
