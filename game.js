(function () {
"use strict";

function $(id) { return document.getElementById(id); }
var viewEl = $("view"), loadingEl = $("loading");
/* The loading screen (search LD): counts files from the start; while it is up no key reaches the game */
var LD = { on: false, seen: -1, n: 0, stage: "", p: 0, files: 0, total: 0, t0: 0, log: [] };
(function () { var M = THREE.DefaultLoadingManager; if (M) M.onStart = M.onProgress = function (u, a, b) { LD.files = a; LD.total = b; LD.t0 = performance.now(); }; })();
["keydown", "keyup"].forEach(function (k) { window.addEventListener(k, function (e) { if (LD.on && !/^F\d+$/.test(e.key)) { e.stopImmediatePropagation(); if (e.key === " " || e.key === "Tab" || e.key === "Escape") e.preventDefault(); } }, true); });
function fatal(msg) { loadingEl.textContent = msg; loadingEl.classList.add("err"); loadingEl.hidden = false; }
if (typeof THREE === "undefined") { fatal("The 3D engine didn't load. Check your connection, then reload the page."); return; }
var renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true }); }
catch (err) { fatal("This browser can't show 3D graphics. Try Chrome with hardware acceleration turned on."); return; }
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setClearColor(0x090605, 1);
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; /* the r128 pipeline the colours were tuned for */
var cv = renderer.domElement;
cv.id = "game"; cv.setAttribute("aria-label", "Dungeon view"); cv.tabIndex = 0;
viewEl.appendChild(cv);

/* =========================================================
   Constants and tables
   ========================================================= */
/* Map size. 72 x 72 for every normal game (56 x 56 before December 2026; older saves keep their size). A level that needs another size (the wide Showcase, later big multiplayer
   maps) asks for it with resizeTo(), which reloads the page at that size and then carries on with an "auto" action;
   every array, mesh pool and the fog texture are sized from W and H at start-up. Saves record their size. */
var MAP_KEY = "emberdeep-mapsize", AUTO_KEY = "emberdeep-auto", DEF_W = 72, DEF_H = 72; /* was 56 x 56 until December 2026 */
var MAPSZ = (function () {
  try { var v = sessionStorage.getItem(MAP_KEY), m = /^(\d+)x(\d+)$/.exec(v || ""); sessionStorage.removeItem(MAP_KEY); if (m) return [+m[1], +m[2]]; } catch (e) {}
  return [DEF_W, DEF_H];
})();
function resizeTo(w, h, auto) {
  if (w === W && h === H) return false;
  try { sessionStorage.setItem(MAP_KEY, w + "x" + h); sessionStorage.setItem(AUTO_KEY, auto || ""); } catch (e) { return false; }
  location.reload(); return true;
}
var W = MAPSZ[0], H = MAPSZ[1], N = W * H, DX = W - 40, DY = H - 40, AREA = (W * H) / 1600, WALL_H = 1.25, TAU = Math.PI * 2;
var T_BED = 0, T_ROCK = 1, T_GOLD = 2, T_GEM = 3, T_HWALL = 4, T_LAVA = 5, T_FLOOR = 6, T_WATER = 7;
function liquid(t) { return t === T_LAVA || t === T_WATER; }
var R_TREAS = 1, R_LAIR = 2, R_HATCH = 3, R_LIB = 4, R_TRAIN = 5, R_SHRINE = 6, R_PRISON = 7, R_WORK = 8, R_BRIDGE = 9, R_SBRIDGE = 10, R_GRAVE = 11, R_TEMPLE = 12, R_PIT = 13, rportalTile = -1;
function isBr(r) { return r === R_BRIDGE || r === R_SBRIDGE; }
var S_HEART = 1, S_PORTAL = 2, S_GATE = 3, S_ALTAR = 4, S_RHEART = 5, S_RPORTAL = 6;
var rheart = null, rv = null, occR = null, rmark = null, rres = null;
function doorBlocks(e, n) { if (!(doorHp[n] > 0) || trap[n] !== 3) return false; var tm = teamOf(e); return owner[n] === 3 ? tm !== "R" : tm !== "P"; }
function teamOf(o) { if (o.struct) return o.kind === "heart" ? "P" : o.kind === "altar" ? "H" : "R"; return o.side === "hero" ? "H" : (o.side === "rimp" || o.side === "rcr") ? "R" : "P"; }
function foreign(e) { return teamOf(e) !== MYTEAM; }
var DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
var DIG_TIME = [0, 1.6, 2.6, 3.4, 7, 0, 0];
var HEART_STORE = 1500, TILE_STORE = 400, RUN_KEY = "emberdeep-pc-run", META_KEY = "emberdeep-pc-meta", OPT_KEY = "emberdeep-pc-opts";
/* The phone version is served from the same address, so browser storage is shared between the two: this one's keys start
   "emberdeep-pc-". The first time it runs it copies what was there before (the phone version keeps its own). */
(function () {
  try {
    if (localStorage.getItem("emberdeep-pc-from")) return;
    var all = true;
    [["emberdeep-v3", "emberdeep-pc-v3"], ["emberdeep-run", "emberdeep-pc-run"], ["emberdeep-meta", "emberdeep-pc-meta"], ["emberdeep-opts", "emberdeep-pc-opts"], ["emberdeep-help-v1", "emberdeep-pc-help-v1"], ["emberdeep-mp-v1", "emberdeep-pc-mp-v1"],
      ["emberdeep-slot-1", "emberdeep-pc-slot-1"], ["emberdeep-slot-2", "emberdeep-pc-slot-2"], ["emberdeep-slot-3", "emberdeep-pc-slot-3"]].forEach(function (k) {
      var v = localStorage.getItem(k[0]); if (v === null || localStorage.getItem(k[1]) !== null) return;
      if (k[0] === "emberdeep-v3") { try { if (JSON.parse(v).cfg.showcase) return; } catch (e) {} } /* the Showcase no longer takes the save */
      try { localStorage.setItem(k[1], v); } catch (e) { all = false; }
    });
    if (all) localStorage.setItem("emberdeep-pc-from", "1");
  } catch (e) {}
})();
var SAVE_KEY = "emberdeep-pc-v3", HELP_KEY = "emberdeep-pc-help-v1", MP_KEY = "emberdeep-pc-mp-v1", mpGame = ""; /* mpGame: "vs" or "coop" while an online game is on this page; the host saves it to MP_KEY, apart from the solo save */
var sysReduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches), reduceMotion = sysReduce;

var ROOMS = [null,
  { id: 1, name: "Treasury", cost: 40, col: [0.80, 0.63, 0.30], text: "Stores 400 gold per tile.", icon: "treasury" },
  { id: 2, name: "Den", cost: 50, col: [0.56, 0.41, 0.46], text: "One bed per creature. Without beds, no creature will come.", icon: "lair" },
  { id: 3, name: "Feastery", cost: 60, col: [0.62, 0.55, 0.32], text: "Cave hens and piglets feed hungry creatures.", icon: "hatchery" },
  { id: 4, name: "Library", cost: 80, col: [0.42, 0.44, 0.66], text: "Creatures research new spells and rooms here.", icon: "library" },
  { id: 5, name: "Training Ground", cost: 90, col: [0.66, 0.47, 0.31], text: "Creatures train up to level 6, and the Proving Pit takes them further. Each trainee costs 1 gold every 3 seconds.", icon: "train", research: "train" },
  { id: 6, name: "Ember Shrine", cost: 120, col: [0.78, 0.31, 0.22], text: "More ember income and storage. Lanterns can't douse ember within 3 tiles.", icon: "shrine", research: "shrine" },
  { id: 7, name: "Prison", cost: 70, col: [0.46, 0.48, 0.52], text: "Each tile holds one hero. Heroes beaten on your ember are knocked out, dragged here by Scuttlers and turn to your side.", icon: "prison", research: "prison" },
  { id: 8, name: "Workshop", cost: 100, col: [0.55, 0.52, 0.36], text: "Lets you place traps and doors. Every tile supports 2 traps.", icon: "workshop", research: "workshop" },
  { id: 9, name: "Wooden Bridge", cost: 40, col: [0.55, 0.38, 0.22], text: "Build across water, starting from your ember floor. Doesn't need 4 tiles. Won't take lava.", icon: "bridge", research: "bridge", bridge: true },
  { id: 10, name: "Stone Bridge", cost: 90, col: [0.56, 0.54, 0.5], text: "Build across water or lava, starting from your ember floor. Doesn't need 4 tiles.", icon: "sbridge", research: "stonebridge", bridge: true, lava: true },
  { id: 11, name: "Graveyard", cost: 90, col: [0.36, 0.42, 0.36], text: "Heroes slain on your ember are buried here. Every 4 graves raises a Gravewight. A Graveyard of 6 also draws them through the portal.", icon: "grave", research: "grave" },
  { id: 12, name: "Temple", cost: 110, col: [0.78, 0.66, 0.42], text: "Unhappy creatures pray here and cheer up. A Temple of 6 draws Cindermonks.", icon: "temple", research: "temple" },
  { id: 13, name: "Proving Pit", cost: 130, col: [0.62, 0.34, 0.26], text: "Creatures of level 6 and up fight bouts here to reach level 10. The loser is knocked out for a while. Each bout costs 15 gold.", icon: "pit", research: "pit" }
];
var TRAPS = [null,
  { id: 1, name: "Flame Vent", cost: 80, icon: "vent", text: "Scorches heroes who step on it for 35. Recharges every 2.5 seconds. Only burns while its tile has ember." },
  { id: 2, name: "Ember Mine", cost: 120, icon: "mine", text: "Bursts once for 120 damage to every hero close by." },
  { id: 3, name: "Iron Door", cost: 100, icon: "door", text: "Your creatures walk through. Heroes have to batter it down." }
];
var RESEARCH_BASE = [
  { id: "lash", name: "Ember Lash", pts: 120 },
  { id: "prison", name: "Prison", pts: 170 },
  { id: "train", name: "Training Ground", pts: 200 },
  { id: "workshop", name: "Workshop", pts: 260 },
  { id: "mend", name: "Mend", pts: 300 },
  { id: "rekindle", name: "Rekindle", pts: 380 },
  { id: "temple", name: "Temple", pts: 420 },
  { id: "shrine", name: "Ember Shrine", pts: 500 },
  { id: "grave", name: "Graveyard", pts: 560 },
  { id: "quicken", name: "Quicken", pts: 650 },
  { id: "pit", name: "Proving Pit", pts: 720 }
];
var RESEARCH = RESEARCH_BASE.slice();
var mapWater = false, mapLava = false;
function scanLiquids() { mapWater = mapLava = false; for (var n = 0; n < N; n++) { var t = tiles[n] === T_FLOOR && under[n] ? under[n] : tiles[n]; if (t === T_WATER) mapWater = true; else if (t === T_LAVA) mapLava = true; } }
function buildResearch() {
  scanLiquids();
  var list = RESEARCH_BASE.slice();
  if (mapLava) list.splice(1, 0, { id: "stonebridge", name: "Stone Bridge", pts: 220 });
  RESEARCH = list;
  if (mapWater) unlocked.bridge = 1;
}
var SPELLS = {
  summon: { name: "Summon Scuttler", text: "A new digger crawls up onto your ember floor.", icon: "summon", cost: function () { return 60 + 20 * Math.max(0, countSide(IMP) - 4); } },
  possess: { name: "Possess", text: "Take direct control of one of your creatures. Costs 20 ember, then 1.5 ember a second.", icon: "possess", cost: function () { return 20; } },
  rally: { name: "War Horn", text: "Every creature marches to the banner and fights there for 90 seconds.", icon: "rally", cost: function () { return 40; } },
  lash: { name: "Ember Lash", text: "Strikes heroes in a small area for heavy damage.", icon: "lash", r: 1.6, research: "lash", cost: function () { return 120; } },
  mend: { name: "Mend", text: "Heals your creatures in an area.", icon: "mend", r: 2.5, research: "mend", cost: function () { return 100; } },
  rekindle: { name: "Rekindle", text: "Instantly re-embers doused floor in an area.", icon: "rekindle", r: 3, research: "rekindle", cost: function () { return 150; } },
  quicken: { name: "Quicken", text: "Creatures in an area move and strike faster for 20 seconds.", icon: "quicken", r: 2, research: "quicken", cost: function () { return 90; } }
};
var SPELL_ORDER = ["summon", "possess", "rally", "lash", "mend", "rekindle", "quicken"];

var roomCount = ROOMS.map(function () { return 0; });
var UT = {
  scuttler: { side: "imp", name: "Scuttler", hp: 40, dmg: 3, cd: 1.2, range: 0, speed: 3.3, col: "#c49ab8" },
  gnarl: { side: "cr", name: "Gnarl", hp: 110, dmg: 9, cd: 1.0, range: 0, speed: 2.5, wage: 40, research: 0.2, work: [R_TRAIN], weight: 5, col: "#9fb36f",
    req: function () { return roomCount[R_LAIR] >= 1; }, reqText: "Comes for any Den" },
  cinderwisp: { side: "cr", name: "Cinderwisp", hp: 60, dmg: 10, cd: 1.5, range: 4.5, proj: 0xff8a2a, speed: 3.0, wage: 60, research: 0.45, work: [R_TRAIN, R_LIB], weight: 3, col: "#ff9a4a", hover: true,
    req: function () { return roomCount[R_LAIR] >= 1 && roomCount[R_HATCH] >= 6; }, reqText: "Needs a Feastery of 6" },
  mothwitch: { side: "cr", name: "Mothwitch", hp: 52, dmg: 6, cd: 1.4, range: 4, proj: 0xc39bff, speed: 2.6, wage: 50, research: 1.2, work: [R_LIB, R_TRAIN], weight: 4, col: "#c3a4f0",
    req: function () { return roomCount[R_LAIR] >= 1 && roomCount[R_LIB] >= 6; }, reqText: "Needs a Library of 6" },
  bonewarden: { side: "cr", name: "Bonewarden", hp: 180, dmg: 13, cd: 1.3, range: 0, speed: 2.0, wage: 90, research: 0.1, work: [R_TRAIN], weight: 3, col: "#e6dfcc",
    req: function () { return roomCount[R_LAIR] >= 1 && roomCount[R_TRAIN] >= 9; }, reqText: "Needs a Training Ground of 9" },
  ashdrake: { side: "cr", name: "Ashdrake", hp: 250, dmg: 17, cd: 1.6, range: 2.6, proj: 0xff5a1a, speed: 2.7, wage: 150, research: 0.5, work: [R_TRAIN, R_LIB], weight: 2, col: "#e0553a", scale: 1.2,
    req: function () { return roomCount[R_LAIR] >= 16 && roomCount[R_TREAS] >= 12; }, reqText: "Needs a Den of 16 and Treasury of 12" },
  gravewight: { side: "cr", name: "Gravewight", hp: 140, dmg: 11, cd: 1.2, range: 0, speed: 2.4, wage: 80, research: 0.2, work: [R_TRAIN], weight: 3, col: "#9fe0b0", drain: 0.3, hover: true,
    req: function () { return roomCount[R_LAIR] >= 1 && roomCount[R_GRAVE] >= 6; }, reqText: "Needs a Graveyard of 6" },
  cindermonk: { side: "cr", name: "Cindermonk", hp: 85, dmg: 5, cd: 1.3, range: 3.5, proj: 0xffc060, speed: 2.4, wage: 70, research: 0.6, work: [R_LIB, R_TRAIN], weight: 3, col: "#f0b860", mends: true,
    req: function () { return roomCount[R_LAIR] >= 1 && roomCount[R_TEMPLE] >= 6; }, reqText: "Needs a Temple of 6" },
  lantern: { side: "hero", name: "Lanternbearer", hp: 75, dmg: 6, cd: 1.1, range: 0, speed: 2.0, douse: true },
  sunblade: { side: "hero", name: "Sunblade", hp: 150, dmg: 12, cd: 1.1, range: 0, speed: 1.9 },
  fletcher: { side: "hero", name: "Fletcher", hp: 65, dmg: 9, cd: 1.5, range: 5, proj: 0xeaf4ff, speed: 2.2 },
  chantress: { side: "hero", name: "Chantress", hp: 70, dmg: 4, cd: 1.2, range: 0, speed: 2.0, heals: true },
  paladin: { side: "hero", name: "Dawn Paladin", hp: 1100, dmg: 28, cd: 1.4, range: 0, speed: 1.8, douse: true, scale: 1.55 }
};
var CR_TYPES = ["gnarl", "cinderwisp", "mothwitch", "bonewarden", "ashdrake", "gravewight", "cindermonk"];
var MOOD = {
  gnarl: { likes: R_TRAIN, dislikes: "mothwitch" }, cinderwisp: { likes: R_SHRINE, dislikes: "bonewarden" }, mothwitch: { likes: R_LIB, dislikes: "cinderwisp" },
  bonewarden: { likes: R_GRAVE, dislikes: "cindermonk" }, ashdrake: { likes: R_TREAS, dislikes: "gnarl" }, gravewight: { likes: R_GRAVE, dislikes: "cindermonk" }, cindermonk: { likes: R_TEMPLE, dislikes: "gravewight" }
};
var graves = 0;
var PARTY = ["lantern", "sunblade", "fletcher", "sunblade", "chantress", "fletcher", "lantern", "sunblade", "chantress", "fletcher"];

/* =========================================================
   World state
   ========================================================= */
var tiles = new Uint8Array(N), owner = new Uint8Array(N), room = new Uint8Array(N), struct = new Uint8Array(N), mark = new Uint8Array(N);
var claimP = new Float32Array(N), digP = new Float32Array(N), tgold = new Float32Array(N), douseP = new Float32Array(N);
var reserved = new Int32Array(N), workRes = new Int32Array(N), bedOwner = new Int32Array(N);
var prevTier = new Uint8Array(N), tierInit = false, tut = null, looseGold = new Float32Array(N), POCKET = 220;
var occP = new Uint8Array(N), occH = new Uint8Array(N); occR = new Uint8Array(N); rmark = new Uint8Array(N); rres = new Int32Array(N); var rfortA = new Uint8Array(N);
var fort = new Uint8Array(N), trap = new Uint8Array(N), trapCd = new Float32Array(N), doorHp = new Float32Array(N), cellOwner = new Int32Array(N), occK = new Int32Array(N), trapTiles = [];
var roomComp = new Int32Array(N), compSize = [], compTiles = [], roomTotal = ROOMS.map(function () { return 0; }), MIN_ROOM = 4, under = new Uint8Array(N);
function live(n) { if (isBr(room[n])) return owner[n] === ME; return owner[n] === ME && room[n] > 0 && roomComp[n] >= 0 && compSize[roomComp[n]] >= MIN_ROOM; }
function roomTier(n) { if (!room[n] || isBr(room[n]) || roomComp[n] < 0) return 0; var z = compSize[roomComp[n]]; return z >= 16 ? 3 : z >= 8 ? 2 : z >= MIN_ROOM ? 1 : 0; }
function tierBonus(n) { var t = roomTier(n); return t === 3 ? 1.3 : t === 2 ? 1.15 : 1; }
var TIER_NAMES = ["", "", "Great ", "Grand "];
var TIER_PERKS = { 1: "Each tile holds more gold", 2: "Creatures sleep and heal faster", 3: "Creatures eat faster", 4: "Research is faster", 5: "Training is faster",
  6: "More ember income and storage", 7: "Prisoners turn faster", 8: "Supports more traps", 13: "More XP from every bout" };
function complete(n) { if (isBr(room[n])) return true; return room[n] > 0 && roomComp[n] >= 0 && compSize[roomComp[n]] >= MIN_ROOM; }
function buildComps() {
  roomComp.fill(-1); compSize.length = 0; compTiles.length = 0;
  for (var n = 0; n < N; n++) {
    if (roomComp[n] >= 0 || !room[n] || isBr(room[n]) || (owner[n] !== ME && owner[n] !== OTH) || tiles[n] !== T_FLOOR) continue;
    var id = compSize.length, r = room[n], ow = owner[n], stack = [n], list = [];
    roomComp[n] = id;
    while (stack.length) {
      var c = stack.pop(); list.push(c);
      var cx = c % W, cy = (c / W) | 0;
      for (var d = 0; d < 4; d++) {
        var nx = cx + DIRS[d][0], ny = cy + DIRS[d][1]; if (!inb(nx, ny)) continue;
        var m = ny * W + nx;
        if (roomComp[m] < 0 && room[m] === r && owner[m] === ow && tiles[m] === T_FLOOR) { roomComp[m] = id; stack.push(m); }
      }
    }
    compSize.push(list.length); compTiles.push(list);
  }
}
var explored = new Uint8Array(N), vis = new Uint8Array(N), visT = 0, toldAltar = false;
function seen(n) { return !cfg.fog || explored[n] === 1; }
function visNow(e) { return !cfg.fog || vis[ti(e)] === 1; }
function openT(t) { return t === T_FLOOR || liquid(t); }
var revQ = new Int32Array(N), revSeen = new Uint8Array(N);
function revealAround(x, y, r, arr) {
  if (!inb(x, y)) return;
  var s0 = y * W + x, qh = 0, qt = 0, rr = r * r + 1, touched = [];
  if (!openT(tiles[s0])) { arr[s0] = 1; return; }
  revQ[qt++] = s0; revSeen[s0] = 1; touched.push(s0);
  while (qh < qt) {
    var c = revQ[qh++], cx = c % W, cy = (c / W) | 0; arr[c] = 1;
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue; var nx = cx + dx, ny = cy + dy; if (!inb(nx, ny)) continue;
      var m = ny * W + nx;
      if (!openT(tiles[m])) { arr[m] = 1; continue; }
      if (revSeen[m] || (nx - x) * (nx - x) + (ny - y) * (ny - y) > rr) continue;
      if (dx && dy && !openT(tiles[cy * W + nx]) && !openT(tiles[ny * W + cx])) continue;
      revSeen[m] = 1; touched.push(m); revQ[qt++] = m;
    }
  }
  for (var i = 0; i < touched.length; i++) revSeen[touched[i]] = 0;
}
function updateVision() {
  vis.fill(0);
  for (var n = 0; n < N; n++) if (owner[n] === ME && tiles[n] === T_FLOOR) revealAround(n % W, (n / W) | 0, 2, vis);
  for (var i = 0; i < ents.length; i++) {
    var e = ents[i]; if (e.dead || e.held || foreign(e) || e.leaving) continue;
    revealAround(Math.floor(e.x), Math.floor(e.z), isPoss(e) ? 6 : e.side === IMP ? 3 : 4, vis);
  }
  var changed = false;
  for (n = 0; n < N; n++) if (vis[n] && !explored[n]) { explored[n] = 1; changed = true; }
  if (changed) {
    wallDirty = floorDirty = decorDirty = true;
    if (cfg.fog && !toldAltar && altar && explored[altar.tile] && NET.role !== "guest") { toldAltar = true; toast("You've found the heroes' fortress and its Sun Altar.", "good", altar.tile); }
  }
}
function rebuildTrapList() { trapTiles.length = 0; for (var n = 0; n < N; n++) if (trap[n]) trapTiles.push(n); }
var shrinePower = 0, workPower = 0;
function trapCap() { return Math.floor(workPower * 2); }

var seed = 1, heartGold = 0, mana = 0, maxMana = 500, ownedCount = 0, treasTiles = [];
var unlocked = {}, researchIdx = 0, researchPts = 0;
var waveNo = 0, raidT = 0, raidWarned = false, pending = [], spawnCd = 0;
var payT = 0, portalT = 0, hintLair = false, noStoreT = 0, impRescueT = 0;
var heart = null, altar = null, portalTile = 0, gateTile = 0;
var ents = [], entById = {}, nextId = 1, projs = [];
var rally = null, held = [];
/* the current keeper (see useK) */
var netJoining = false, VS = false, K = null, KI = 1, LOCALK = 1, ME = 1, OTH = 3, CR = "cr", IMP = "imp", OCR = "rcr", OIMP = "rimp", MYTEAM = "P", uiPend = {};
var gameOver = false, paused = false, speed = 1, elapsed = 0, kills = 0, peakCr = 0;
var mapDirty = true, wallDirty = true, floorDirty = true, decorDirty = true;
var tool = "hand", tab = "rooms", cfg = defaultCfg(), mode = "none", run = null;

/* =========================================================
   Helpers
   ========================================================= */
function mulberry(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function hash(x, y, k) {
  var h = (x * 374761393 + y * 668265263 + k * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function fmt(n) { return Math.floor(n).toLocaleString("en-GB"); }
function fmtTime(s) { s = Math.max(0, Math.ceil(s)); var m = Math.floor(s / 60), r = s % 60; return m + ":" + (r < 10 ? "0" : "") + r; }
function idx(x, y) { return y * W + x; }
function inb(x, y) { return x >= 0 && y >= 0 && x < W && y < H; }
function tcx(n) { return n % W + 0.5; }
function tcz(n) { return ((n / W) | 0) + 0.5; }
function ti(e) { return clamp(Math.floor(e.z), 0, H - 1) * W + clamp(Math.floor(e.x), 0, W - 1); }
function impDiggable(t) { return t === T_ROCK || t === T_GOLD || t === T_GEM || t === T_HWALL; }
function heroDiggable(t) { return t === T_ROCK || t === T_GOLD; }
function passable(n) { return tiles[n] === T_FLOOR && struct[n] !== S_HEART && struct[n] !== S_ALTAR && struct[n] !== S_RHEART; }
function wallH(n) { return WALL_H * (1 - 0.6 * Math.min(1, digP[n])); }
function adj4(a, b) {
  if (b < 0) return false;
  var ax = a % W, ay = (a / W) | 0, bx = b % W, by = (b / W) | 0;
  return Math.abs(ax - bx) + Math.abs(ay - by) === 1;
}
function adjOwned(n) {
  var x = n % W, y = (n / W) | 0;
  for (var d = 0; d < 4; d++) {
    var nx = x + DIRS[d][0], ny = y + DIRS[d][1];
    if (inb(nx, ny)) { var m = ny * W + nx; if (owner[m] === ME && tiles[m] === T_FLOOR) return true; }
  }
  return false;
}
function heroNear(n) {
  var cx = n % W, cy = (n / W) | 0;
  for (var y = cy - 2; y <= cy + 2; y++) for (var x = cx - 2; x <= cx + 2; x++) if (inb(x, y) && occH[y * W + x]) return true;
  return false;
}
function claimable(n) { return tiles[n] === T_FLOOR && owner[n] !== ME && struct[n] !== S_ALTAR && struct[n] !== S_HEART && struct[n] !== S_RHEART && adjOwned(n) && !heroNear(n); }
function lvlMul(L) { return 1 + 0.12 * (L - 1); }
function roomUnlocked(r) { return !ROOMS[r].research || !!unlocked[ROOMS[r].research]; }
function countSide(s) { var c = 0; for (var i = 0; i < ents.length; i++) if (!ents[i].dead && ents[i].side === s) c++; return c; }
function shrineProtected(n) {
  var cx = n % W, cy = (n / W) | 0;
  for (var y = cy - 3; y <= cy + 3; y++) for (var x = cx - 3; x <= cx + 3; x++) {
    if (!inb(x, y)) continue; var m = y * W + x;
    if (room[m] === R_SHRINE && live(m)) return true;
  }
  return false;
}

/* gold */
function recount() {
  if (K && !recount.busy) { var k0 = KI; recount.busy = true; useK(1); recount(); useK(2); recount(); useK(k0); recount.busy = false; return; }
  ownedCount = 0; for (var r = 0; r < ROOMS.length; r++) roomCount[r] = 0; treasTiles.length = 0;
  for (var n = 0; n < N; n++) {
    if (tiles[n] !== T_FLOOR || owner[n] !== ME) continue;
    ownedCount++;
  }
  buildComps();
  for (var ci = 0; ci < compTiles.length; ci++) {
    var lst = compTiles[ci], t0 = lst[0]; if (owner[t0] !== ME) continue;
    var nt = roomTier(t0), old = 0; lst.forEach(function (t) { if (prevTier[t] > old) old = prevTier[t]; });
    if (tierInit && nt > old && nt >= 1 && NET.role !== "guest") { /* the host sends the guest this message */ var rn = ROOMS[room[t0]].name; toast(old === 0 ? "New " + (nt > 1 ? TIER_NAMES[nt] : "") + rn + " finished (" + lst.length + " tiles)." : "Your " + rn + " has grown into a " + TIER_NAMES[nt].trim() + " " + rn + ".", "good", lst[lst.length >> 1]); }
  }
  prevTier.fill(0); for (ci = 0; ci < compTiles.length; ci++) { var l2 = compTiles[ci]; if (owner[l2[0]] !== ME) continue; var tr = roomTier(l2[0]); l2.forEach(function (t) { prevTier[t] = tr; }); }
  tierInit = true;
  for (r = 0; r < ROOMS.length; r++) roomTotal[r] = 0;
  for (n = 0; n < N; n++) {
    if (!room[n] || owner[n] !== ME || tiles[n] !== T_FLOOR) continue;
    roomTotal[room[n]]++;
    if (live(n)) { roomCount[room[n]]++; if (room[n] === R_TREAS) treasTiles.push(n); }
  }
  shrinePower = 0; workPower = 0;
  for (n = 0; n < N; n++) { if (room[n] === R_SHRINE && live(n)) shrinePower += tierBonus(n); else if (room[n] === R_WORK && live(n)) workPower += tierBonus(n); }
  maxMana = 500 + Math.round(150 * shrinePower);
  rebuildTrapList();
}
/* gold over time (G, or click the gold): a sample every 5 s of play as [seconds, held, in, wages, spent], the last three being totals so far */
var GH = { log: [], in: 0, wage: 0, spent: 0, pay: false };
function ghReset() { GH.log = []; GH.in = GH.wage = GH.spent = 0; GH.pay = false; }
function ghTick() {
  if (mode === "none" || NET.role === "guest") return; var L = GH.log, l = L[L.length - 1];
  if (l && elapsed - l[0] < 5) return; L.push([Math.round(elapsed), totalGold(), Math.round(GH.in), Math.round(GH.wage), Math.round(GH.spent)]);
  if (L.length > 480) GH.log = L.filter(function (a, i) { return i % 2 === 0 || i > L.length - 120; }); /* older history thins out, the last 10 minutes stay fine */
}
function totalGold() { var g = heartGold; for (var i = 0; i < treasTiles.length; i++) g += tgold[treasTiles[i]]; return Math.floor(g + 1e-6); }
function tileStore(n) { return Math.round(TILE_STORE * tierBonus(n)); }
function goldCap() { var c = HEART_STORE; for (var i = 0; i < treasTiles.length; i++) c += tileStore(treasTiles[i]); return c; }
function spendGold(a) {
  if (totalGold() < a) return false;
  if (!K || KI === LOCALK) GH[GH.pay ? "wage" : "spent"] += a;
  for (var i = 0; i < treasTiles.length && a > 0; i++) { var n = treasTiles[i], take = Math.min(tgold[n], a); tgold[n] -= take; a -= take; }
  if (a > 0) heartGold = Math.max(0, heartGold - a);
  decorDirty = true; return true;
}
function addGoldAny(a) {
  var got = 0;
  for (var i = 0; i < treasTiles.length && a > 0; i++) {
    var n = treasTiles[i], put = Math.min(tileStore(n) - tgold[n], a);
    if (put > 0) { tgold[n] += put; a -= put; got += put; }
  }
  var hp = Math.min(HEART_STORE - heartGold, a);
  if (hp > 0) { heartGold += hp; got += hp; }
  if (!K || KI === LOCALK) GH.in += got;
  decorDirty = true; return Math.floor(got);
}

/* =========================================================
   Pathfinding
   ========================================================= */
var bq = new Int32Array(N), bprev = new Int32Array(N), bdist = new Int16Array(N);
function bfsFrom(start, goal, maxD) {
  bprev.fill(-2); bprev[start] = -1; bdist[start] = 0;
  var h = 0, t = 0; bq[t++] = start;
  while (h < t) {
    var c = bq[h++];
    if (goal(c)) return c;
    if (maxD && bdist[c] >= maxD) continue;
    var cx = c % W, cy = (c / W) | 0;
    for (var d = 0; d < 4; d++) {
      var nx = cx + DIRS[d][0], ny = cy + DIRS[d][1];
      if (!inb(nx, ny)) continue;
      var n = ny * W + nx;
      if (bprev[n] !== -2 || !passable(n)) continue;
      bprev[n] = c; bdist[n] = bdist[c] + 1; bq[t++] = n;
    }
  }
  return -1;
}
function pathFrom(goal) { var p = []; for (var c = goal; c !== -1; c = bprev[c]) p.push(c); p.reverse(); p.shift(); return p; }

var dj = new Float32Array(N), dprev = new Int32Array(N), heapN = new Int32Array(N * 4), heapK = new Float32Array(N * 4);
function heroCost(n) {
  var t = tiles[n];
  if (t === T_FLOOR) return passable(n) ? (doorHp[n] > 0 ? 9 : 1) : -1;
  if (heroDiggable(t)) return rfort[n] ? 45 : fort[n] ? 22 : 7;
  return -1;
}
function dijkstra(start, goalFn) {
  dj.fill(1e9); dprev.fill(-1); dj[start] = 0;
  var hs = 0;
  function push(n, k) {
    var i = hs++; heapN[i] = n; heapK[i] = k;
    while (i > 0) { var p = (i - 1) >> 1; if (heapK[p] <= heapK[i]) break; var tn = heapN[p], tk = heapK[p]; heapN[p] = heapN[i]; heapK[p] = heapK[i]; heapN[i] = tn; heapK[i] = tk; i = p; }
  }
  function pop() {
    var top = heapN[0]; hs--;
    if (hs > 0) {
      heapN[0] = heapN[hs]; heapK[0] = heapK[hs];
      var i = 0;
      for (;;) {
        var l = i * 2 + 1, r = l + 1, m = i;
        if (l < hs && heapK[l] < heapK[m]) m = l;
        if (r < hs && heapK[r] < heapK[m]) m = r;
        if (m === i) break;
        var tn = heapN[m], tk = heapK[m]; heapN[m] = heapN[i]; heapK[m] = heapK[i]; heapN[i] = tn; heapK[i] = tk; i = m;
      }
    }
    return top;
  }
  push(start, 0);
  while (hs > 0 && hs < heapN.length - 8) {
    var kTop = heapK[0], c = pop();
    if (kTop > dj[c]) continue;
    if (goalFn(c)) return c;
    var cx = c % W, cy = (c / W) | 0;
    for (var d = 0; d < 4; d++) {
      var nx = cx + DIRS[d][0], ny = cy + DIRS[d][1];
      if (!inb(nx, ny)) continue;
      var n = ny * W + nx, cost = heroCost(n);
      if (cost < 0) continue;
      var nd = dj[c] + cost;
      if (nd < dj[n]) { dj[n] = nd; dprev[n] = c; push(n, nd); }
    }
  }
  return -1;
}
function pathFromD(goal) { var p = []; for (var c = goal; c !== -1; c = dprev[c]) p.push(c); p.reverse(); p.shift(); return p; }

/* =========================================================
   Map generation
   ========================================================= */
var mapSym = 0, mapLayout = "classic";
function fortX() { return cfg && cfg.vs ? Math.floor(W / 2) - 32 : DX; } /* the hero fortress's x offset: top right, or top middle in versus */
function symTile(x, y) { var a = x, b = y; if (mapSym & 4) { var t = a; a = b; b = t; } if (mapSym & 1) a = W - 1 - a; if (mapSym & 2) b = H - 1 - b; return b * W + a; }
/* Showcase level (main menu > Showcase): every room built at Grand size, every creature, and no enemies (no hero gate,
   Sun Altar, garrison, raids or rival). A 3 x 4 grid of walled 5x5 rooms (25 tiles; Grand needs 16, and the Ember Shrine
   round the fire is exactly 16), each opening on every side to the corridors, so room layouts are easy to compare. Legend: # rock, . floor, digits room ids 1-8, G Graveyard,
   T Temple, w water crossed by b (Wooden Bridge), l lava crossed by s (Stone Bridge), H the fire, h floor around it,
   P portal, p floor around it, D Iron Door, V Flame Vent, M Ember Mine, g gold, e gems. */
var SHOWCASE_MAP = [
  "###########ppppp#############",
  "###########ppPpp#############",
  "###########ppppp#############",
  ".............................",
  ".............................",
  "..##...##..##...##..##...##..",
  "..#GGGGG#..#TTTTT#..#77777#..",
  "...GGGGG....TTTTT....77777...",
  "...GGGGG....TTTTT....77777...",
  "...GGGGG....TTTTT....77777...",
  "..#GGGGG#..#TTTTT#..#77777#..",
  "..##...##..##...##..##...##..",
  ".............................",
  ".............................",
  "..##...##..##DDD##..##...##..",
  "..#44444#..#66666#..#88888#..",
  "V..44444...D6hhh6D...88888...",
  "...44444...D6hHh6D...88888...",
  "...44444...D6hhh6D...88888...",
  "..#44444#..#66666#..#88888#..",
  "..##...##..##DDD##..##...##..",
  ".............................",
  ".............................",
  "..e#...##..##...##..##...##..",
  "..g11111#..#22222#..#33333#..",
  "...11111....22222....33333..M",
  "...11111....22222....33333...",
  "...11111....22222....33333...",
  "..g11111#..#22222#..#33333#..",
  "..##...##..##...##..##...##..",
  ".............................",
  ".............................",
  "..##...##..###.###..###.###..",
  "..#55555#..#wwbww#..#llsll#..",
  "...55555...#wwbww#..#llsll#..",
  "...55555....bbbbb....sssss...",
  "...55555...#wwbww#..#llsll#..",
  "..#55555#..#wwbww#..#llsll#..",
  "..##...##..###.###..###.###..",
  ".............................",
  ".............................",
  "#########..##...##..#########",
  "#########..#AAAAA#..#########",
  "#########...AAAAA...#########",
  "#########...AAAAA...#########",
  "#########...AAAAA...#########",
  "#########..#AAAAA#..#########",
  "#########..##...##..#########",
  "#########...........#########",
  "#############################"
];
var SHOW_ROOM = { "1": 1, "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, G: R_GRAVE, T: R_TEMPLE, A: R_PIT };
/* three copies side by side, so there are 3 of every room; the fire and the portal are only in the middle one */
/* copies of the dungeon side by side (3 gives a 90 x 56 map); the fire and portal stay in the middle copy */
var SHOW_COPIES = 1, SHOW_PER = 2, SHOW_W = Math.max(56, SHOW_COPIES * 29 + 3), SHOW_H = 56; /* the Showcase keeps its own fixed size */
function showcaseOrigin() { return [(W - SHOWCASE_MAP[0].length * SHOW_COPIES) >> 1, (H - SHOWCASE_MAP.length) >> 1]; }
function showcaseChar(x, y) {
  var w = SHOWCASE_MAP[0].length, k = Math.floor(x / w), c = SHOWCASE_MAP[y][x % w];
  if (k !== SHOW_COPIES >> 1) { if (c === "H" || c === "h") c = "6"; else if (c === "P") c = "p"; }
  return c;
}
function showcaseMap() {
  var o = showcaseOrigin();
  for (var y = 0; y < SHOWCASE_MAP.length; y++) for (var x = 0; x < SHOWCASE_MAP[y].length * SHOW_COPIES; x++) {
    var c = showcaseChar(x, y), n = idx(o[0] + x, o[1] + y);
    if (c === "#") continue;
    if (c === "g") { tiles[n] = T_GOLD; continue; }
    if (c === "e") { tiles[n] = T_GEM; continue; }
    if (c === "l") { tiles[n] = T_LAVA; continue; }
    if (c === "w") { tiles[n] = T_WATER; continue; }
    tiles[n] = T_FLOOR; owner[n] = 1;
    if (SHOW_ROOM[c]) room[n] = SHOW_ROOM[c];
    else if (c === "b") { room[n] = R_BRIDGE; under[n] = T_WATER; }
    else if (c === "s") { room[n] = R_SBRIDGE; under[n] = T_LAVA; }
    else if (c === "H") struct[n] = S_HEART;
    else if (c === "P") struct[n] = S_PORTAL;
    else if (c === "D") { trap[n] = 3; doorHp[n] = 320; }
    else if (c === "V") trap[n] = 1;
    else if (c === "M") trap[n] = 2;
  }
  mapLayout = "showcase"; mapSym = 0;
}
function showcaseCfg() {
  var c = defaultCfg();
  c.showcase = true; c.label = "Showcase"; c.fog = false; c.startGold = 50000; c.heartHp = 5000; c.imps = 4 * (SHOW_COPIES + 1);
  c.firstRaid = c.raidInterval = 1e9;
  return c;
}
/* which room each creature starts in, so every room has someone in it */
var SHOW_HOME = { gnarl: "5", cinderwisp: "6", mothwitch: "4", gravewight: "G", cindermonk: "T", bonewarden: "7", ashdrake: "2", scuttler: "8" };
/* Showcase > AI duel: both keepers are bots (botTick) on a normal map with heroes, filmed with letterbox bars and a
   camera that cuts to the action. Fog shows what either keeper has seen. It never saves. */
function duelCfg(force) {
  var terr = force || ["caverns", "caverns", "water", "lava", "flooded"][Math.floor(Math.random() * 5)];
  var c = skirmishCfg({ diff: "normal", gold: "normal", map: "normal", win: "altar", fog: "on", terrain: terr, layout: "random", opp: "both" });
  c.duel = true; c.label = "AI duel"; c.firstRaid = Math.max(c.firstRaid, 420);
  return c;
}
function startDuel(terr) {
  mode = "skirmish"; run = null; freePlay = false; cfg = duelCfg(terr);
  hideMenu(); newGame(rand());
  focusOn(heart.x, heart.z - 2); cam.dist = cam.distT = 18;
  CINE.t = 6; CINE.user = 0; CINE.cap = 0; duelCaption("Two keepers wake in the deep. Each must dig, build and raise an army.");
}
var CINE = { t: 0, user: 0, cap: 0, tx: null, tz: null, pick: 0 };

/* ---------- PC layout: the strategy-game command bar (see the CSS block "PC layout") ---------- */
/* Emberdeep PC has only this layout (the phone and tablet layouts were removed in December 2026); only the AI duel turns it off. */
var PC = { on: false, homes: [], sumT: 0 };
function pcMove(el, to, before) { if (!el) return; var c = document.createComment("pc"); el.parentNode.insertBefore(c, el); PC.homes.push([el, c]); if (before) to.insertBefore(el, before); else to.appendChild(el); }
function pcLayout() {
  var want = !document.body.classList.contains("cine");
  if (want === PC.on) return;
  PC.on = want; document.body.classList.toggle("pc", want); $("pcBar").hidden = !want;
  if (want) {
    var mm = $("minimap"), rr = mm.parentNode.querySelector(".row:last-of-type");
    pcMove(mm, $("pcMap")); pcMove(rr, $("pcMap")); pcMove($("tools"), $("pcMap")); /* Sell sits on the map's top left corner */
    pcMove($("infoCard"), $("pcInfo"), $("pcSum"));
    pcMove($("dock"), $("pcDock"));
    pcMove($("btnPause"), $("pcSpeed")); pcMove($("btnSpeed"), $("pcSpeed"));
    setDock(true); pcSum(true);
  } else {
    while (PC.homes.length) { var h = PC.homes.pop(); h[1].parentNode.insertBefore(h[0], h[1]); h[1].remove(); }
  }
}
function pcSum(now) {
  if (!PC.on) return;
  var t = performance.now(); if (!now && t - PC.sumT < 500) return; PC.sumT = t;
  /* the creature, hero or room under the mouse shows here while nothing is kept open */
  if (infoEl.hidden && (hoverEnt || hoverRoom >= 0) && !possessed && !cfg.duel) {
    var pv = '<div class="ps-prev">' + (hoverEnt ? infoUnitHtml(hoverEnt).replace(/<div class="ic-acts">.*$/, "") : infoTileHtml(hoverRoom)) + "</div>", pe = $("pcSum"); if (pe._pv !== pv) { pe._pv = pv; pe.innerHTML = pv; } return;
  }
  $("pcSum")._pv = "";
  var rc = [], tiles = 0;
  for (var r = 1; r < ROOMS.length; r++) if (roomCount[r] > 0 && ROOMS[r] && !isBr(r)) { tiles += roomCount[r]; rc.push([roomCount[r], ROOMS[r].name]); }
  rc.sort(function (a, b) { return b[0] - a[0]; });
  var rs = researchIdx < RESEARCH.length ? RESEARCH[researchIdx] : null, rf = rs ? clamp(researchPts / rs.pts, 0, 1) : 1;
  var pt = Math.max(0, Math.ceil(payT)), h = '<h4>Your dungeon</h4><div class="ps-grid">' +
    "<span>Creatures <b>" + countSide(CR) + "</b></span><span>Scuttlers <b>" + countSide(IMP) + "</b></span>" +
    "<span>Room tiles <b>" + tiles + "</b></span><span>Payday in <b>" + Math.floor(pt / 60) + ":" + ("0" + pt % 60).slice(-2) + "</b></span></div>" +
    '<div class="ps-rooms">' + (rc.length ? rc.slice(0, 4).map(function (a) { return a[1] + " " + a[0]; }).join(" &middot; ") : "No rooms yet") + "</div>" +
    '<div class="ps-res"><span>Research</span><span class="meter"><i style="width:' + (rf * 100).toFixed(0) + '%"></i></span><span>' + (rs ? escH(rs.name) : "All done") + "</span></div>" +
    '<div class="ps-tip">Point at a creature, hero or room to see it here. Click a hero or room to keep it open.</div>';
  var el = $("pcSum"); if (el.innerHTML !== h) el.innerHTML = h;
}
function setCine(on) { document.body.classList.toggle("cine", !!on); pcLayout(); if (on) { setDock(false); if (possessed) stopPossess(); } }
function duelCaption(msg) { var el = $("cineCap"); if (!el) return; el.textContent = msg; el.classList.add("on"); CINE.cap = 6; }
/* the director: every few seconds, unless the viewer moved the camera, cut to a fight, a War Horn, or one of the dungeons */
function cineTick(dt) {
  if (!cfg.duel || !K) return;
  if (CINE.cap > 0 && (CINE.cap -= dt) <= 0) $("cineCap").classList.remove("on");
  CINE.user -= dt; CINE.t -= dt;
  if (CINE.tx !== null && CINE.user <= 0) { var k = Math.min(1, dt * 1.6); cam.tx += (CINE.tx - cam.tx) * k; cam.tz += (CINE.tz - cam.tz) * k; }
  if (CINE.t > 0 || CINE.user > 0) return;
  CINE.t = 9 + Math.random() * 5;
  var spots = [], i, e;
  for (i = 0; i < ents.length; i++) { e = ents[i]; if (!e.dead && !e.held && e.st === "fight") spots.push([e.x, e.z, 3]); }
  [K[1].rally, K[2].rally].forEach(function (r) { if (r && r.x !== undefined) spots.push([r.x, r.z, 4]); else if (r && typeof r.tile === "number") spots.push([tcx(r.tile), tcz(r.tile), 4]); });
  var pick;
  if (spots.length && Math.random() < 0.75) pick = spots[Math.floor(Math.random() * spots.length)];
  else {
    CINE.pick = (CINE.pick + 1) % 4; var kk = K[1 + (CINE.pick & 1)], h = kk.heart;
    if (CINE.pick < 2 || !h) pick = h ? [h.x, h.z - 2] : null;
    else { var own = [], o = kk.own; for (var n = 0; n < N; n += 3) if (owner[n] === o && room[n]) own.push(n); var t = own.length ? own[Math.floor(Math.random() * own.length)] : h.tile; pick = [tcx(t), tcz(t)]; }
  }
  if (!pick) return;
  CINE.tx = pick[0]; CINE.tz = pick[1];
  cam.distT = 12 + Math.random() * 8; cam.yawT += (Math.random() - 0.5) * 0.8;
}
function cineScore() {
  if (!cfg.duel || !K) return;
  var c1 = 0, c2 = 0; ents.forEach(function (e) { if (e.dead) return; if (e.side === "cr") c1++; else if (e.side === "rcr") c2++; });
  var g1 = Math.round(K[1].heart.hp / K[1].heart.maxhp * 100), g2 = Math.round(K[2].heart.hp / K[2].heart.maxhp * 100);
  $("cineScore").innerHTML = '<span class="ek"><b>Ember keeper</b><small>' + c1 + " creatures \u00b7 fire " + g1 + '%</small></span><span class="vs">' + fmtTime(elapsed) + '</span><span class="tk"><b>Teal keeper</b><small>' + c2 + " creatures \u00b7 fire " + g2 + "%</small></span>";
}
function startShowcase() {
  mode = "skirmish"; run = null; freePlay = false; cfg = showcaseCfg();
  hideMenu(); newGame(rand());
  RESEARCH.forEach(function (r) { unlocked[r.id] = 1; }); researchIdx = RESEARCH.length;
  mana = maxMana; explored.fill(1);
  var o = showcaseOrigin(), cw = SHOWCASE_MAP[0].length;
  /* SHOW_PER of every creature in each copy, in the room SHOW_HOME gives it */
  for (var k = 0; k < SHOW_COPIES; k++) for (var j = 0; j < SHOW_PER; j++) {
    var cells = {};
    for (var y = 0; y < SHOWCASE_MAP.length; y++) for (var x = k * cw; x < (k + 1) * cw; x++) { var ch = showcaseChar(x, y); (cells[ch] = cells[ch] || []).push(idx(o[0] + x, o[1] + y)); }
    Object.keys(UT).filter(function (t) { return UT[t].side === "cr"; }).forEach(function (t, i) {
      var home = cells[SHOW_HOME[t] || "6"] || cells["6"], n = home[(i * 7 + k * 5 + j * 11) % home.length];
      var e = spawnUnit(t, tcx(n) + (Math.random() - 0.5) * 0.3, tcz(n) + (Math.random() - 0.5) * 0.3, j % 2 ? 7 : 1 + k); /* one of each is ready for the Proving Pit, so it has bouts to show */
      e.hunger = 0; e.tired = 0; e.happy = 1; e.claimNest = true; /* so each one builds its nest in the Den */
    });
  }
  rebuildTrapList(); recount(); updateVision();
  for (var tn = 0; tn < N; tn++) if (room[tn] === R_TREAS && owner[tn] === 1) tgold[tn] = tileStore(tn); /* a full Treasury, so its hoard shows at full size */
  mapDirty = wallDirty = floorDirty = decorDirty = true;
  buildStrip(); updateTray(); save();
  toast("Showcase: every room is built and every creature is here. No enemies will come.", "good");
}
function genMap(s) {
  var r = mulberry(s), x, y, i;
  tiles.fill(T_ROCK); owner.fill(0); room.fill(0); struct.fill(0); mark.fill(0);
  claimP.fill(0); digP.fill(0); tgold.fill(0); douseP.fill(0); reserved.fill(0); workRes.fill(0); bedOwner.fill(0); under.fill(0);
  var TER = cfg.terrain || "caverns", PX = 8, PY = 20 + DY, OPP = cfg.opp || "heroes", RX = W - 12, RY = OPP === "rival" ? [12, Math.round(H / 2), H - 15][Math.floor(r() * 3)] : H - 12; /* the rival sits on the right, wherever the map edge is */
  rmark.fill(0); rres.fill(0); rbp = null; rfort.fill(0);
  if (TER === "flooded") { PX = 13; PY = 43 + DY - 16; }
  trap.fill(0); trapCd.fill(0); doorHp.fill(0); cellOwner.fill(0); fort.fill(0);
  for (x = 0; x < W; x++) { tiles[idx(x, 0)] = T_BED; tiles[idx(x, H - 1)] = T_BED; }
  for (y = 0; y < H; y++) { tiles[idx(0, y)] = T_BED; tiles[idx(W - 1, y)] = T_BED; }
  if (cfg.showcase) { showcaseMap(); return; }
  function free(x, y) {
    if (x < 2 || y < 2 || x > W - 3 || y > H - 3) return false;
    if (cfg.vs ? Math.abs(x - (W - 1) / 2) < 9 && y <= 17 : x >= 23 + DX && y <= 17) return false;
    if (Math.abs(x - 7) < 5 && Math.abs(y - 32 - DY) < 5) return false;
    if (Math.abs(x - PX) < 3 && Math.abs(y - PY) < 3) return false;
    if (OPP !== "heroes" && !cfg.vs && Math.abs(x - RX) < 11 && Math.abs(y - RY) < 11) return false;
    if (OPP === "rival" && Math.abs(x - (RX - 13)) < 4 && Math.abs(y - (RY - 6)) < 4) return false;
    if (OPP === "both" && !cfg.vs && Math.abs(x - (RX + 8)) < 4 && Math.abs(y - (RY - 12)) < 4) return false;
    return true;
  }
  function walk(x, y, len, type) {
    for (var k = 0; k < len; k++) {
      if (free(x, y) && tiles[idx(x, y)] === T_ROCK) tiles[idx(x, y)] = type;
      var d = DIRS[Math.floor(r() * 4)]; x += d[0]; y += d[1];
    }
  }
  var nLava = TER === "lava" ? 9 : 0, nWater = TER === "water" ? 13 : TER === "flooded" ? 6 : TER === "lava" ? 4 : 0;
  for (i = 0; i < Math.round(nLava * AREA); i++) walk(3 + Math.floor(r() * (W - 6)), 3 + Math.floor(r() * (H - 6)), 5 + Math.floor(r() * 6), T_LAVA);
  for (i = 0; i < Math.round(nWater * AREA); i++) walk(3 + Math.floor(r() * (W - 6)), 3 + Math.floor(r() * (H - 6)), 5 + Math.floor(r() * 6), T_WATER);
  for (i = 0; i < Math.round(cfg.goldVeins * AREA); i++) walk(2 + Math.floor(r() * (W - 4)), 2 + Math.floor(r() * (H - 4)), 3 + Math.floor(r() * 5), T_GOLD);
  walk(12, 27 + DY, 6, T_GOLD); walk(4, 26 + DY, 5, T_GOLD); walk(13, 22 + DY, 5, T_GOLD);
  var g1x = 13 + Math.floor(r() * 3), g1y = 31 + DY + Math.floor(r() * 4);
  tiles[idx(g1x, g1y)] = T_GEM; tiles[idx(g1x + 1, g1y)] = T_GEM;
  var g2x = 17 + (DX >> 1) + Math.floor(r() * 8), g2y = 18 + (DY >> 1) + Math.floor(r() * 10);
  tiles[idx(g2x, g2y)] = T_GEM; tiles[idx(g2x, g2y + 1)] = T_GEM;
  var g3x = W - 16 + Math.floor(r() * 8), g3y = H - 14 + Math.floor(r() * 6);
  tiles[idx(g3x, g3y)] = T_GEM; tiles[idx(g3x + 1, g3y)] = T_GEM;
  for (i = 0; i < Math.round(5 * AREA); i++) {
    var cx = 3 + Math.floor(r() * (W - 10)), cy = 4 + Math.floor(r() * (H - 10)), cw = 2 + Math.floor(r() * 2), ch = 2 + Math.floor(r() * 2);
    if (!free(cx, cy) || !free(cx + cw, cy + ch)) continue;
    for (y = cy; y < cy + ch; y++) for (x = cx; x < cx + cw; x++) { tiles[idx(x, y)] = T_FLOOR; owner[idx(x, y)] = 0; }
  }
  var LAY = cfg.layout && cfg.layout !== "random" ? cfg.layout : ["classic", "lake", "ridge", "tunnels", "goldrush"][Math.floor(r() * 5)];
  if (LAY === "lake" && (TER === "flooded" || TER === "lava")) LAY = "classic";
  mapLayout = LAY;
  var MX = W / 2, MY = H / 2;
  if (LAY === "lake") {
    for (y = 2; y < H - 2; y++) for (x = 2; x < W - 2; x++) {
      var ex = (x - MX) / (10 * W / 56), ey = (y - MY) / (8 * H / 56), d0 = ex * ex + ey * ey + (r() - 0.5) * 0.18;
      if (d0 > 1 || !free(x, y)) continue;
      if (Math.abs(x - y) <= 1 || Math.abs(x + y - W) <= 1) continue;
      tiles[idx(x, y)] = d0 < 0.08 ? T_GOLD : T_WATER;
    }
    tiles[idx(MX, MY)] = T_GEM;
  } else if (LAY === "ridge") {
    for (y = 2; y < H - 2; y++) for (x = 2; x < W - 2; x++) {
      var dd2 = x - y + (r() < 0.25 ? 1 : 0), t0 = (x + y) / (W + H);
      if (Math.abs(dd2) > 1 || !free(x, y)) continue;
      if (Math.abs(t0 - 0.3) < 0.035 || Math.abs(t0 - 0.5) < 0.035 || Math.abs(t0 - 0.7) < 0.035) continue;
      tiles[idx(x, y)] = T_BED;
    }
  } else if (LAY === "tunnels") {
    for (i = 0; i < Math.round(9 * AREA / 1.96); i++) {
      var tx2 = 4 + Math.floor(r() * (W - 8)), ty2 = 4 + Math.floor(r() * (H - 8)), dir = Math.floor(r() * 4);
      for (var st2 = 0; st2 < 26; st2++) {
        if (free(tx2, ty2) && tiles[idx(tx2, ty2)] !== T_GEM) { tiles[idx(tx2, ty2)] = T_FLOOR; owner[idx(tx2, ty2)] = 0; }
        if (r() < 0.25) dir = (dir + (r() < 0.5 ? 1 : 3)) % 4;
        tx2 = Math.max(3, Math.min(W - 4, tx2 + DIRS[dir][0])); ty2 = Math.max(3, Math.min(H - 4, ty2 + DIRS[dir][1]));
      }
      if (free(tx2, ty2)) tiles[idx(tx2, ty2)] = T_GOLD;
    }
  } else if (LAY === "goldrush") {
    for (y = MY - 7; y <= MY + 7; y++) for (x = MX - 7; x <= MX + 7; x++) {
      if (!free(x, y) || tiles[idx(x, y)] !== T_ROCK) continue;
      if (r() < 0.45) tiles[idx(x, y)] = T_GOLD;
    }
    tiles[idx(MX, MY)] = T_GEM; tiles[idx(MX - 1, MY)] = T_GEM; tiles[idx(MX, MY - 1)] = T_GEM;
  }
  if (OPP !== "rival" && !cfg.vs) {
  for (y = 2; y <= 14; y++) for (x = 25 + DX; x <= 37 + DX; x++) tiles[idx(x, y)] = T_HWALL;
  for (y = 3; y <= 13; y++) for (x = 26 + DX; x <= 36 + DX; x++) { tiles[idx(x, y)] = T_FLOOR; owner[idx(x, y)] = 2; }
  [[28, 5], [34, 5], [28, 11], [34, 11]].forEach(function (p) { tiles[idx(p[0] + DX, p[1])] = T_HWALL; owner[idx(p[0] + DX, p[1])] = 0; });
  for (y = 14; y <= 16; y++) { tiles[idx(31 + DX, y)] = T_FLOOR; owner[idx(31 + DX, y)] = 2; }
  struct[idx(31 + DX, 7)] = S_ALTAR; struct[idx(31 + DX, 12)] = S_GATE;
  }
  if (OPP !== "heroes" && !cfg.vs) {
    rfort.fill(0);
    var PXr = OPP === "rival" ? RX - 13 : RX + 8, PYr = OPP === "rival" ? RY - 6 : RY - 12;
    /* the rival's plan (see buildBlueprint): keep clear of the hero fortress, both portals and the edge */
    rbp = cfg.vs ? null : buildBlueprint(RX, RY, Math.floor(r() * 4294967295), function (x, y) {
      var n = idx(x, y);
      if (tiles[n] === T_BED || tiles[n] === T_HWALL || owner[n] === 2 || owner[n] === 1) return false;
      if (Math.max(Math.abs(x - PXr), Math.abs(y - PYr)) <= 2 || Math.max(Math.abs(x - PX), Math.abs(y - PY)) <= 2) return false;
      return true;
    });
    /* the bot keeper keeps the gold in its plan to mine, like the player's start; water, lava and gems in it become rock */
    if (rbp) { for (var bk in rbp) { var bn = +bk, bt = tiles[bn]; if (bt === T_BED || (cfg.bot && bt === T_GOLD)) continue; tiles[bn] = T_ROCK; owner[bn] = 0; } }
    else for (y = RY - 8; y <= RY + 8; y++) for (x = RX - 8; x <= RX + 8; x++) if (tiles[idx(x, y)] !== T_BED) tiles[idx(x, y)] = T_ROCK;
    var RB = cfg.vs || cfg.bot ? 2 : 1; /* versus and the bot keeper: the second keeper starts like the first, on 5x5 floor with no fortified ring */
    for (y = RY - RB; y <= RY + RB; y++) for (x = RX - RB; x <= RX + RB; x++) { tiles[idx(x, y)] = T_FLOOR; owner[idx(x, y)] = 3; }
    if (!cfg.bot) for (bk in rbp) { var bq2 = rbp[bk]; if (bq2.core && bq2.k === "W") { fort[+bk] = 1; rfort[+bk] = 1; } }
    struct[idx(RX, RY)] = S_RHEART;
    for (y = PYr - 1; y <= PYr + 1; y++) for (x = PXr - 1; x <= PXr + 1; x++) { tiles[idx(x, y)] = T_FLOOR; owner[idx(x, y)] = 0; }
    struct[idx(PXr, PYr)] = S_RPORTAL;
    /* the bot keeper gets the same starting gold and gem pair near its fire as the player, mirrored to face the
       middle of the map (the player's are 3 to 10 tiles up and right of the fire) */
    if (cfg.bot) {
      var gsx = -1, gsy = RY >= H / 2 ? 1 : -1;
      var rOk = function (x, y) {
        if (x < 2 || y < 2 || x > W - 3 || y > H - 3) return false;
        var n = idx(x, y); if (tiles[n] !== T_ROCK || struct[n] || owner[n]) return false;
        if (Math.max(Math.abs(x - RX), Math.abs(y - RY)) <= 3 || Math.max(Math.abs(x - PXr), Math.abs(y - PYr)) <= 2) return false;
        return true;
      };
      var rWalk = function (x, y, len) { for (var k = 0; k < len; k++) { if (rOk(x, y)) tiles[idx(x, y)] = T_GOLD; var d = DIRS[Math.floor(r() * 4)]; x += d[0]; y += d[1]; } };
      rWalk(RX + 5 * gsx, RY - 5 * gsy, 6); rWalk(RX - 3 * gsx, RY - 6 * gsy, 5); rWalk(RX + 6 * gsx, RY - 10 * gsy, 5);
      /* the gem pair goes off the plan, so it never blocks a room or corridor */
      var gBest = -1, gBd = 1e9, gc = RX + gsx * 7;
      for (var gy = RY - 12; gy <= RY + 12; gy++) for (var gx = RX - 12; gx <= RX + 12; gx++) {
        if (!rOk(gx, gy) || !rOk(gx + 1, gy) || rbp[idx(gx, gy)] || rbp[idx(gx + 1, gy)]) continue;
        if (Math.max(Math.abs(gx - RX), Math.abs(gy - RY)) < 5) continue;
        var gd = Math.hypot(gx - gc, gy - RY) + r() * 2; if (gd < gBd) { gBd = gd; gBest = idx(gx, gy); }
      }
      if (gBest >= 0) { tiles[gBest] = T_GEM; tiles[gBest + 1] = T_GEM; }
    }
  }
  for (y = 30 + DY; y <= 34 + DY; y++) for (x = 5; x <= 9; x++) { tiles[idx(x, y)] = T_FLOOR; owner[idx(x, y)] = 1; }
  struct[idx(7, 32 + DY)] = S_HEART;
  var HX = 7, HY = 32 + DY;
  if (TER === "flooded") {
    for (y = 1; y < H - 1; y++) for (x = 1; x < W - 1; x++) {
      var dd = Math.hypot(x - HX, y - HY), ang = Math.atan2(y - HY, x - HX);
      if (dd < 9 || dd > 11.6) continue;
      if (Math.abs(ang + Math.PI / 4) < 0.3) continue;
      var tt = tiles[idx(x, y)];
      if (tt === T_ROCK || tt === T_GOLD || tt === T_LAVA) tiles[idx(x, y)] = T_WATER;
    }
  }
  if (TER === "lava") {
    var fords = [W * 0.32 + H * 0.5, W * 0.68 + H * 0.5];
    for (y = 1; y < H - 1; y++) for (x = 1; x < W - 1; x++) {
      var u = x - y, sum = x + y;
      if (u < -2 || u > 1) continue;
      if (Math.abs(sum - fords[0]) < 1.5 || Math.abs(sum - fords[1]) < 1.5) continue;
      var tl = tiles[idx(x, y)];
      if (rbp && (rbp[idx(x, y)] || Math.max(Math.abs(x - RX), Math.abs(y - RY)) <= RV_REACH)) continue; /* the river parts round the rival's dungeon */
      if (tl === T_ROCK || tl === T_GOLD || tl === T_WATER) tiles[idx(x, y)] = T_LAVA;
    }
  }
  for (y = PY - 1; y <= PY + 1; y++) for (x = PX - 1; x <= PX + 1; x++) { tiles[idx(x, y)] = T_FLOOR; owner[idx(x, y)] = 0; }
  struct[idx(PX, PY)] = S_PORTAL;
  /* the AI duel: keeper 1 is a bot too, so it gets a plan round its fire like the rival's (gold stays to be mined; water,
     lava, gems and open patches in it become rock), and its gem pair moves off the plan */
  pbp = null;
  if (cfg.duel) {
    pbp = buildBlueprint(HX, HY, Math.floor(r() * 4294967295), function (x, y) {
      var n = idx(x, y);
      if (tiles[n] === T_BED || tiles[n] === T_HWALL || liquid(tiles[n]) || owner[n] === 2 || owner[n] === 3) return false;
      if (struct[n] && struct[n] !== S_HEART) return false;
      if (Math.max(Math.abs(x - PX), Math.abs(y - PY)) <= 2) return false;
      if (rbp && (rbp[n] || Math.max(Math.abs(x - RX), Math.abs(y - RY)) <= 14)) return false;
      return true;
    });
    var pGems = 0;
    for (var pk in pbp) { var pn = +pk, pt = tiles[pn]; if (owner[pn] === 1 || pt === T_BED) continue; if (pt === T_GEM) pGems++; if (pt !== T_GOLD) { tiles[pn] = T_ROCK; owner[pn] = 0; } }
    if (pGems) {
      var pBest = -1, pBd = 1e9;
      for (y = HY - 12; y <= HY + 12; y++) for (x = HX - 12; x <= HX + 12; x++) {
        if (x < 2 || y < 2 || x > W - 4 || y > H - 3) continue;
        var q0 = idx(x, y); if (pbp[q0] || pbp[q0 + 1] || tiles[q0] !== T_ROCK || tiles[q0 + 1] !== T_ROCK || owner[q0] || owner[q0 + 1]) continue;
        if (Math.max(Math.abs(x - HX), Math.abs(y - HY)) < 5) continue;
        var pd = Math.hypot(x - HX - 7, y - HY) + r() * 2; if (pd < pBd) { pBd = pd; pBest = q0; }
      }
      if (pBest >= 0) { tiles[pBest] = T_GEM; tiles[pBest + 1] = T_GEM; }
    }
  }
  if (cfg.vs) {
    /* versus: the right half is the left half mirrored, so keeper 2's fire, portal, gold and gems are keeper 1's turned
       round. The hero fortress sits in the middle at the top, 14 wide so it is even between them */
    for (y = 0; y < H; y++) for (x = 0; x < W / 2; x++) {
      var ms = idx(x, y), md = idx(W - 1 - x, y);
      tiles[md] = tiles[ms]; owner[md] = owner[ms] === 1 ? 3 : owner[ms];
      struct[md] = struct[ms] === S_HEART ? S_RHEART : struct[ms] === S_PORTAL ? S_RPORTAL : struct[ms];
    }
    var FX = fortX();
    for (y = 2; y <= 14; y++) for (x = 25 + FX; x <= 38 + FX; x++) tiles[idx(x, y)] = T_HWALL;
    for (y = 3; y <= 13; y++) for (x = 26 + FX; x <= 37 + FX; x++) { tiles[idx(x, y)] = T_FLOOR; owner[idx(x, y)] = 2; }
    [[28, 5], [35, 5], [28, 11], [35, 11]].forEach(function (p) { tiles[idx(p[0] + FX, p[1])] = T_HWALL; owner[idx(p[0] + FX, p[1])] = 0; });
    for (y = 14; y <= 16; y++) for (x = 31 + FX; x <= 32 + FX; x++) { tiles[idx(x, y)] = T_FLOOR; owner[idx(x, y)] = 2; }
    struct[idx(31 + FX, 7)] = S_ALTAR; struct[idx(31 + FX, 12)] = S_GATE;
  }
  var sym = mapSym = Math.floor(mulberry(s * 7 + 3)() * 8);
  if (sym) {
    if (W !== H) sym &= 3; /* a transpose only fits a square map */
    var map = function (x, y) { var a = x, b = y; if (sym & 4) { var tmp = a; a = b; b = tmp; } if (sym & 1) a = W - 1 - a; if (sym & 2) b = H - 1 - b; return b * W + a; };
    var dest = new Int32Array(N); for (y = 0; y < H; y++) for (x = 0; x < W; x++) dest[y * W + x] = map(x, y);
    [tiles, owner, room, struct, fort, rfort, mark, rmark].forEach(function (A) { var c = A.slice(); for (var k = 0; k < N; k++) A[dest[k]] = c[k]; });
    if (rbp) { var nb = {}; for (var k2 in rbp) nb[dest[+k2]] = rbp[k2]; rbp = nb; }
    if (pbp) { var nb2 = {}; for (var k3 in pbp) nb2[dest[+k3]] = pbp[k3]; pbp = nb2; }
  }
}
function findStructs() {
  altar = { struct: true, kind: "altar", side: "hero", tile: -1, x: -99, z: -99, hp: 0, maxhp: 1, flash: 0 }; rheart = null; rportalTile = -1; gateTile = -1;
  for (var n = 0; n < N; n++) {
    if (struct[n] === S_HEART) heart = { struct: true, kind: "heart", side: "player", tile: n, x: tcx(n), z: tcz(n), hp: cfg.heartHp, maxhp: cfg.heartHp, flash: 0 };
    else if (struct[n] === S_ALTAR) altar = { struct: true, kind: "altar", side: "hero", tile: n, x: tcx(n), z: tcz(n), hp: cfg.altarHp, maxhp: cfg.altarHp, flash: 0 };
    else if (struct[n] === S_PORTAL) portalTile = n;
    else if (struct[n] === S_RPORTAL) rportalTile = n;
    else if (struct[n] === S_GATE) gateTile = n;
    else if (struct[n] === S_RHEART) rheart = { struct: true, kind: "rheart", side: "rival", tile: n, x: tcx(n), z: tcz(n), hp: cfg.rvHeartHp || 2000, maxhp: cfg.rvHeartHp || 2000, flash: 0 };
  }
}

/* =========================================================
   Scene, textures, materials
   ========================================================= */
var scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x090605, 18, 50);
var camera = new THREE.PerspectiveCamera(45, 1, 0.3, 200);
var hemiLight = new THREE.HemisphereLight(0xd6bca2, 0x1a120e, 0.5); scene.add(hemiLight);
var sun = new THREE.DirectionalLight(0xffdcb4, 0.3); sun.position.set(-10, 22, 9); scene.add(sun);
var heartLight = new THREE.PointLight(0xff6a2a, 2.4, 12, 1.6); scene.add(heartLight);
/* Atmosphere: pooled flickering torch lights, glow sprites, drifting dust and rising embers. */
var torchPool = []; for (var tpi = 0; tpi < 8; tpi++) { var tl0 = new THREE.PointLight(0xff9a4a, 0, 4.4, 2); scene.add(tl0); torchPool.push(tl0); }
var glowTex = (function () { var c = document.createElement("canvas"); c.width = c.height = 64; var g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.25, "rgba(255,220,170,.55)"); gr.addColorStop(1, "rgba(255,160,80,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
var glowPool = []; for (var gpi = 0; gpi < 36; gpi++) { var sp0 = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffa050, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.6 })); sp0.visible = false; scene.add(sp0); glowPool.push(sp0); }
var heartGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff7a30, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 })); heartGlow.scale.set(3.2, 3.2, 1); scene.add(heartGlow);
var DUST_N = 220, dustGeo = new THREE.BufferGeometry(), dustPos = new Float32Array(DUST_N * 3), dustVel = new Float32Array(DUST_N * 3);
for (var di = 0; di < DUST_N; di++) { dustPos[di * 3] = (Math.random() - 0.5) * 20; dustPos[di * 3 + 1] = 0.2 + Math.random() * 2.2; dustPos[di * 3 + 2] = (Math.random() - 0.5) * 20; dustVel[di * 3] = (Math.random() - 0.5) * 0.08; dustVel[di * 3 + 1] = (Math.random() - 0.5) * 0.03; dustVel[di * 3 + 2] = (Math.random() - 0.5) * 0.08; }
dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
var dustPts = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xffdcb0, size: 0.045, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false })); dustPts.frustumCulled = false; scene.add(dustPts);
var EMB_N = 90, embGeo = new THREE.BufferGeometry(), embPos = new Float32Array(EMB_N * 3), embLife = new Float32Array(EMB_N);
embGeo.setAttribute("position", new THREE.BufferAttribute(embPos, 3));
var embPts = new THREE.Points(embGeo, new THREE.PointsMaterial({ color: 0xff8a3a, size: 0.06, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })); embPts.frustumCulled = false; scene.add(embPts);
var camShake = 0, nearFlames = [];
var portalLight = new THREE.PointLight(0xa070ff, 1.0, 7, 1.6); scene.add(portalLight);
/* PC: lava lights its surroundings. Lava is grouped into 3 x 3-tile blocks once a second (lavaScan); the 4 lights go to
   the blocks nearest the camera, stronger for blocks holding more lava, with a slow molten pulse. */
var lavaPool = [], LAVA = { blocks: [], t: 0 };
for (var lpi = 0; lpi < 4; lpi++) { var lp0 = new THREE.PointLight(0xff5a1a, 0, 5.5, 1.6); scene.add(lp0); lavaPool.push(lp0); }
var altarLight = new THREE.PointLight(0xfff0c0, 1.6, 10, 1.6); scene.add(altarLight);
var gateLight = new THREE.PointLight(0x9fd0ff, 1.0, 6, 1.6); scene.add(gateLight);

function mkTex(s, draw) {
  var c = document.createElement("canvas"); c.width = c.height = s;
  draw(c.getContext("2d"), s);
  var t = new THREE.CanvasTexture(c);
  try { t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); } catch (e) {}
  return t;
}
function blot(c, s, r, n, light, dark, min, max) {
  for (var i = 0; i < n; i++) {
    var br = s * (min + r() * (max - min));
    c.fillStyle = r() > 0.5 ? light : dark;
    c.beginPath(); c.ellipse(r() * s, r() * s, br, br * 0.75, r() * 3, 0, TAU); c.fill();
  }
}
var rockTex = mkTex(128, function (c, s) {
  var r = mulberry(11);
  c.fillStyle = "#cfc5ba"; c.fillRect(0, 0, s, s);
  blot(c, s, r, 30, "rgba(255,245,230,.10)", "rgba(40,25,15,.16)", 0.05, 0.16);
  c.strokeStyle = "rgba(40,25,15,.35)"; c.lineWidth = 2;
  for (var i = 0; i < 5; i++) { var x0 = r() * s, y0 = r() * s; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + (r() - .5) * 50, y0 + (r() - .5) * 50); c.lineTo(x0 + (r() - .5) * 70, y0 + (r() - .5) * 70); c.stroke(); }
  c.strokeStyle = "rgba(20,12,8,.5)"; c.lineWidth = 5; c.strokeRect(0, 0, s, s);
});
var brickTex = mkTex(128, function (c, s) {
  c.fillStyle = "#8f877a"; c.fillRect(0, 0, s, s);
  var rows = 6, bh = s / rows, r = mulberry(5);
  for (var y = 0; y < rows; y++) for (var x = -1; x < 4; x++) {
    var off = (y % 2) * (s / 8), bw = s / 4;
    var v = 215 + Math.floor(r() * 30);
    c.fillStyle = "rgb(" + v + "," + (v - 6) + "," + (v - 16) + ")";
    c.fillRect(x * bw + off + 2, y * bh + 2, bw - 4, bh - 4);
  }
});
var bedTex = mkTex(64, function (c, s) {
  var r = mulberry(7);
  c.fillStyle = "#1f1916"; c.fillRect(0, 0, s, s);
  c.strokeStyle = "#332a24"; c.lineWidth = 1.5;
  for (var i = 0; i < 5; i++) { c.beginPath(); c.moveTo(r() * s, 0); c.lineTo(r() * s, s); c.stroke(); }
});
var floorTex = mkTex(128, function (c, s) {
  var r = mulberry(21);
  c.fillStyle = "#5a5048"; c.fillRect(0, 0, s, s);
  var q = s / 2;
  for (var y = 0; y < 2; y++) for (var x = 0; x < 2; x++) {
    var v = 200 + Math.floor(r() * 30);
    c.fillStyle = "rgb(" + v + "," + (v - 6) + "," + (v - 14) + ")";
    c.fillRect(x * q + 3, y * q + 3, q - 6, q - 6);
  }
  blot(c, s, r, 24, "rgba(255,245,230,.09)", "rgba(30,20,12,.13)", 0.03, 0.09);
});
var emberTex = mkTex(128, function (c, s) {
  var r = mulberry(31);
  c.clearRect(0, 0, s, s);
  c.lineCap = "round";
  for (var i = 0; i < 6; i++) {
    var x = r() * s, y = r() * s;
    c.strokeStyle = "rgba(255," + (110 + Math.floor(r() * 70)) + ",40,0.9)";
    c.lineWidth = 1.5 + r() * 2;
    c.shadowColor = "rgba(255,110,30,1)"; c.shadowBlur = 8;
    c.beginPath(); c.moveTo(x, y);
    for (var k = 0; k < 4; k++) { x += (r() - .5) * 40; y += (r() - .5) * 40; c.lineTo(x, y); }
    c.stroke();
  }
  var g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s * 0.7);
  g.addColorStop(0, "rgba(255,120,40,0.10)"); g.addColorStop(1, "rgba(255,120,40,0)");
  c.shadowBlur = 0; c.fillStyle = g; c.fillRect(0, 0, s, s);
});
var lavaTex = mkTex(128, function (c, s) {
  var r = mulberry(41);
  c.fillStyle = "#c7360f"; c.fillRect(0, 0, s, s);
  blot(c, s, r, 40, "rgba(255,190,60,.55)", "rgba(110,15,5,.45)", 0.04, 0.16);
});
lavaTex.wrapS = lavaTex.wrapT = THREE.RepeatWrapping;
var waterTex = mkTex(128, function (c, s) {
  var r = mulberry(43);
  c.fillStyle = "#1d4f66"; c.fillRect(0, 0, s, s);
  blot(c, s, r, 34, "rgba(140,210,230,.22)", "rgba(5,25,40,.35)", 0.04, 0.16);
  c.strokeStyle = "rgba(190,235,245,.25)"; c.lineWidth = 2;
  for (var i = 0; i < 6; i++) { var y0 = r() * s; c.beginPath(); c.moveTo(0, y0); c.bezierCurveTo(s * 0.3, y0 - 6, s * 0.6, y0 + 6, s, y0); c.stroke(); }
});
waterTex.wrapS = waterTex.wrapT = THREE.RepeatWrapping;
var hatchTex = mkTex(64, function (c, s) {
  c.fillStyle = "rgba(255,170,70,.22)"; c.fillRect(0, 0, s, s);
  c.strokeStyle = "rgba(255,190,90,.85)"; c.lineWidth = 3.5;
  for (var k = 12; k < s * 2; k += 14) { c.beginPath(); c.moveTo(k, 0); c.lineTo(0, k); c.stroke(); }
  c.lineWidth = 6; c.strokeRect(3, 3, s - 6, s - 6);
});
var borderTex = mkTex(64, function (c, s) {
  c.clearRect(0, 0, s, s); c.strokeStyle = "#ffffff"; c.lineWidth = 6; c.strokeRect(4, 4, s - 8, s - 8);
  c.fillStyle = "rgba(255,255,255,.14)"; c.fillRect(7, 7, s - 14, s - 14);
});
var shadowTex = mkTex(64, function (c, s) {
  var g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, "rgba(0,0,0,.55)"); g.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = g; c.fillRect(0, 0, s, s);
});
var mothWingTex = mkTex(128, function (c, s) {
  function wing() { c.beginPath(); c.moveTo(s * 0.98, s * 0.03); c.bezierCurveTo(s * 0.62, s * 0.0, s * 0.16, s * 0.08, s * 0.04, s * 0.42);
    c.bezierCurveTo(s * 0.0, s * 0.62, s * 0.08, s * 0.8, s * 0.2, s * 0.86); c.quadraticCurveTo(s * 0.26, s * 0.99, s * 0.42, s * 0.96);
    c.quadraticCurveTo(s * 0.6, s * 0.95, s * 0.7, s * 0.78); c.bezierCurveTo(s * 0.8, s * 0.6, s * 0.92, s * 0.4, s * 0.98, s * 0.2); c.closePath(); }
  c.clearRect(0, 0, s, s); wing();
  var gr = c.createLinearGradient(s, 0, 0, s); gr.addColorStop(0, "#4a3628"); gr.addColorStop(0.45, "#9c7e5e"); gr.addColorStop(1, "#7a5c42"); c.fillStyle = gr; c.fill();
  c.save(); c.clip();
  c.lineCap = "round";
  for (var i = 0; i < 4; i++) { c.strokeStyle = i % 2 ? "rgba(214,186,146,0.45)" : "rgba(52,34,24,0.55)"; c.lineWidth = s * (i % 2 ? 0.025 : 0.05); c.beginPath(); c.arc(s * 0.98, s * 0.03, s * (0.32 + i * 0.17), Math.PI * 0.45, Math.PI * 1.02); c.stroke(); }
  c.strokeStyle = "rgba(40,26,18,0.55)"; c.lineWidth = 1.2;
  for (var v = 0; v < 7; v++) { var a = Math.PI * (0.5 + v * 0.085); c.beginPath(); c.moveTo(s * 0.96, s * 0.05); c.quadraticCurveTo(s * (0.98 + Math.cos(a) * 0.4), s * (0.03 + Math.sin(a) * 0.4), s * (0.98 + Math.cos(a) * 1.0), s * (0.03 + Math.sin(a) * 1.0)); c.stroke(); }
  c.fillStyle = "#2a1c18"; c.beginPath(); c.arc(s * 0.4, s * 0.56, s * 0.085, 0, TAU); c.fill();
  c.fillStyle = "#c8a878"; c.beginPath(); c.arc(s * 0.4, s * 0.56, s * 0.055, 0, TAU); c.fill();
  c.fillStyle = "#3a2a3a"; c.beginPath(); c.arc(s * 0.4, s * 0.56, s * 0.03, 0, TAU); c.fill();
  c.fillStyle = "#d9c3ff"; c.beginPath(); c.arc(s * 0.39, s * 0.55, s * 0.01, 0, TAU); c.fill();
  c.fillStyle = "rgba(230,210,170,0.5)"; for (var d = 0; d < 8; d++) { c.beginPath(); c.arc(s * (0.1 + d * 0.06), s * (0.62 + Math.sin(d) * 0.04 + d * 0.03), s * 0.012, 0, TAU); c.fill(); }
  c.restore(); wing(); c.lineWidth = 2.5; c.strokeStyle = "#3a2618"; c.stroke();
});
var drakeWingTex = mkTex(128, function (c, s) {
  var W = [s * 0.36, s * 0.06], tips = [[s * 0.03, s * 0.5], [s * 0.2, s * 0.84], [s * 0.5, s * 0.98], [s * 0.98, s * 0.78]];
  function wing() { c.beginPath(); c.moveTo(s * 0.99, s * 0.02); c.lineTo(s * 0.01, s * 0.05); c.lineTo(tips[0][0], tips[0][1]);
    for (var i = 1; i < tips.length; i++) { var p = tips[i - 1], q = tips[i]; c.quadraticCurveTo((p[0] + q[0]) / 2 + s * 0.05, (p[1] + q[1]) / 2 - s * 0.13, q[0], q[1]); }
    c.closePath(); }
  c.clearRect(0, 0, s, s); wing();
  var gr = c.createLinearGradient(0, 0, 0, s); gr.addColorStop(0, "#5a3328"); gr.addColorStop(1, "#7a4632"); c.fillStyle = gr; c.fill();
  c.save(); c.clip();
  c.strokeStyle = "rgba(40,18,12,0.35)"; c.lineWidth = 1;
  for (var v = 0; v < 14; v++) { c.beginPath(); c.moveTo(W[0] + (v - 7) * s * 0.04, W[1]); c.lineTo(W[0] + (v - 7) * s * 0.07, s); c.stroke(); }
  c.restore();
  c.strokeStyle = "#2a1610"; c.lineCap = "round";
  tips.forEach(function (t, i) { c.lineWidth = s * (0.035 - i * 0.004); c.beginPath(); c.moveTo(W[0], W[1]); c.lineTo(t[0], t[1]); c.stroke(); });
  c.lineWidth = s * 0.05; c.beginPath(); c.moveTo(s * 0.99, s * 0.03); c.lineTo(s * 0.01, s * 0.06); c.stroke();
  wing(); c.lineWidth = 2; c.strokeStyle = "#2a1610"; c.stroke();
});

var matCache = {};
function lam(c, e) {
  var k = "l" + c + "_" + (e || 0);
  return matCache[k] || (matCache[k] = new THREE.MeshLambertMaterial({ color: c, emissive: e || 0 }));
}
function bas(c, add) {
  var k = "b" + c + (add ? "a" : "");
  if (!matCache[k]) matCache[k] = new THREE.MeshBasicMaterial(add ? { color: c, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false } : { color: c });
  return matCache[k];
}
var rockMat = new THREE.MeshLambertMaterial({ map: rockTex });
var slabTex = (function () {
  var S = 512, cv = document.createElement("canvas"); cv.width = cv.height = S; var g = cv.getContext("2d"), r = mulberry(23);
  g.fillStyle = "#cbc1b5"; g.fillRect(0, 0, S, S);
  function wrap(fn) { for (var ox = -S; ox <= S; ox += S) for (var oy = -S; oy <= S; oy += S) fn(ox, oy); }
  for (var i = 0; i < 260; i++) { var x = r() * S, y = r() * S, rad = 6 + r() * 34, col = r() < 0.55 ? "rgba(60,38,22," + (0.05 + r() * 0.08) + ")" : "rgba(255,244,228," + (0.04 + r() * 0.07) + ")", a = r() * 3;
    wrap(function (ox, oy) { g.fillStyle = col; g.beginPath(); g.ellipse(x + ox, y + oy, rad * (0.8 + r() * 0.8), rad * (0.5 + r() * 0.5), a, 0, 7); g.fill(); }); }
  for (i = 0; i < 70; i++) { var x0 = r() * S, y0 = r() * S, pts = []; for (var k = 0; k < 4; k++) pts.push([(r() - 0.5) * 40, (r() - 0.5) * 40]);
    wrap(function (ox, oy) { g.strokeStyle = "rgba(38,24,14,.3)"; g.lineWidth = 1.2 + r(); g.beginPath(); g.moveTo(x0 + ox, y0 + oy); var cx = x0, cy = y0; pts.forEach(function (p) { cx += p[0]; cy += p[1]; g.lineTo(cx + ox, cy + oy); }); g.stroke(); }); }
  for (i = 0; i < 9000; i++) { g.fillStyle = r() < 0.5 ? "rgba(0,0,0,.09)" : "rgba(255,240,220,.07)"; g.fillRect(r() * S, r() * S, 2, 2); }
  var t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
})();
var fogData = new Uint8Array(W * H * 4).fill(255), fogTex = new THREE.DataTexture(fogData, W, H, THREE.RGBAFormat);
fogTex.magFilter = fogTex.minFilter = THREE.LinearFilter; fogTex.needsUpdate = true;
var rockWallMat = addWarp(new THREE.MeshLambertMaterial({ map: slabTex }), true);
var brickMat = new THREE.MeshLambertMaterial({ map: brickTex });
var fortTex = (function () {
  var c = document.createElement("canvas"); c.width = 256; c.height = 256; var g = c.getContext("2d");
  var rnd = (function (sd) { return function () { sd = (sd * 16807) % 2147483647; return sd / 2147483647; }; })(91);
  g.fillStyle = "#2a2620"; g.fillRect(0, 0, 256, 256);
  var rows = [44, 40, 40, 40, 44, 48], y = 0;
  rows.forEach(function (rh, ri) {
    var x = ri % 2 ? -32 : 0, ws = ri === 5 ? [64, 64, 64, 64] : [48, 80, 56, 72];
    var k = 0;
    while (x < 256) {
      var w = ws[k++ % ws.length];
      for (var rep = -1; rep <= 1; rep++) {
        var bx = x + rep * 256;
        var base = ri === 5 ? 62 : 92 + rnd() * 34, gr = g.createLinearGradient(0, y, 0, y + rh);
        gr.addColorStop(0, "rgb(" + (base + 22 | 0) + "," + (base + 18 | 0) + "," + (base + 4 | 0) + ")");
        gr.addColorStop(1, "rgb(" + (base - 10 | 0) + "," + (base - 14 | 0) + "," + (base - 24 | 0) + ")");
        g.fillStyle = gr; g.fillRect(bx + 3, y + 3, w - 6, rh - 6);
        g.fillStyle = "rgba(255,240,200,0.12)"; g.fillRect(bx + 3, y + 3, w - 6, 3);
        g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(bx + 3, y + rh - 6, w - 6, 3);
      }
      x += w;
    }
    y += rh;
  });
  for (var i = 0; i < 2600; i++) { var v = rnd(); g.fillStyle = v < 0.5 ? "rgba(0,0,0,0.12)" : "rgba(255,230,180,0.07)"; g.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
  for (i = 0; i < 18; i++) { g.strokeStyle = "rgba(20,16,10,0.45)"; g.lineWidth = 1; g.beginPath(); var sx = rnd() * 256, sy = rnd() * 220; g.moveTo(sx, sy); g.lineTo(sx + (rnd() - 0.5) * 14, sy + 6 + rnd() * 12); g.lineTo(sx + (rnd() - 0.5) * 18, sy + 14 + rnd() * 14); g.stroke(); }
  var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
})();
var fortMat = addWarp(new THREE.MeshLambertMaterial({ map: fortTex }));
/* Claimed and fortified walls: castle stone from the Emberdeep kit (Poly Haven CC0 castle_wall_slates, baked to one 512 JPEG
   with relief shading from its height map). Mapped in world space so courses run on across faces; the canvas bricks stay
   until it loads, or if it fails. */
/* PC: full photo-scanned material sets (Poly Haven, CC0), packed by tools/textures/pack_ph.py into
   assets/textures/<name>_col.jpg (colour), _nrm.jpg (normal) and _orm.jpg (red = ambient occlusion,
   green = roughness). Each is applied once all three maps have loaded; until then, or if one fails, the
   material keeps its old canvas texture. `wuv`/`wuvS` = world-space repeats per tile. */
var PC_TEX = {
  rock: { mat: function () { return rockWallMat; }, slab: 0.42 },
  fort: { mat: function () { return fortMat; }, wuv: 0.5 },
  floor: { mat: function () { return floorMat; }, flat: 0.42 },
  /* room floors made of a plain material; the Treasury, Ember Shrine and Temple floors are designs and keep their painted canvas */
  rf_den: { mat: function () { return roomFloorMeshes[R_LAIR].material; }, flat: 0.45 },
  rf_feast: { mat: function () { return roomFloorMeshes[R_HATCH].material; }, flat: 0.4 },
  rf_lib: { mat: function () { return roomFloorMeshes[R_LIB].material; }, flat: 0.5 },
  rf_train: { mat: function () { return roomFloorMeshes[R_TRAIN].material; }, flat: 0.35 },
  rf_prison: { mat: function () { return roomFloorMeshes[R_PRISON].material; }, flat: 0.45 },
  rf_work: { mat: function () { return roomFloorMeshes[R_WORK].material; }, flat: 0.4 },
  rf_grave: { mat: function () { return roomFloorMeshes[R_GRAVE].material; }, flat: 0.4 },
  rf_pit: { mat: function () { return roomFloorMeshes[R_PIT].material; }, flat: 0.35, like: "rf_train", col: [0.56, 0.46, 0.39] } /* the Training Ground's sand, darkened */
};
var WALL_STONE = { url: "assets/textures/wall_stone.jpg", rep: 0.55 };
function pcLoadTexSets() {
  var L = new THREE.TextureLoader();
  Object.keys(PC_TEX).forEach(function (k) {
    var q = PC_TEX[k], got = {}, left = 3; if (q.like) return; /* shares another set's textures */
    ["col", "nrm", "orm"].forEach(function (c) {
      L.load("assets/textures/" + k + "_" + c + ".jpg", function (t) {
        t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace;
        try { t.anisotropy = renderer.capabilities.getMaxAnisotropy(); } catch (e) {}
        got[c] = t; if (--left === 0) pcUseTexSet(k, got);
      }, undefined, function () { console.warn("texture set " + k + ": " + c + " did not load"); if (k === "fort") pcFortFallback(); });
    });
  });
}
function pcUseTexSet(k, t) {
  var q = PC_TEX[k], m = q.mat();
  m.map = t.col; m.userData.realNormal = t.nrm; m.roughnessMap = t.orm; m.aoMap = t.orm; m.aoMapIntensity = 1; m.roughness = 1;
  if (q.slab) m.userData.wuvS = q.slab;
  if (q.wuv) m.userData.wuv = q.wuv;
  if (q.flat && !m.userData.wuvFlat) { m.userData.wuvFlat = 1; addWorldUV(m, q.flat); }
  m.normalMap = opts.pc && opts.pc.relief === "off" ? null : t.nrm; m.normalScale = new THREE.Vector2(1, 1);
  if (q.col) m.color.setRGB(q.col[0], q.col[1], q.col[2]);
  m.needsUpdate = true; q.done = true;
  for (var o in PC_TEX) if (PC_TEX[o].like === k) pcUseTexSet(o, t);
}
function pcFortFallback() { /* the old single wall-stone texture, if the full set can't load */
  if (PC_TEX.fort.fell) return; PC_TEX.fort.fell = true;
  new THREE.TextureLoader().load(WALL_STONE.url, function (t) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    fortMat.map = t; fortMat.userData.wuv = WALL_STONE.rep; fortMat.needsUpdate = true;
  });
}
var bedMat = new THREE.MeshLambertMaterial({ map: bedTex });
var floorMat = new THREE.MeshLambertMaterial({ map: floorTex });
pcLoadTexSets();
var emberMat = new THREE.MeshBasicMaterial({ map: emberTex, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
/* Shared effect clock and GLSL value noise, used by the liquid, fire, gate, altar and portal shaders. */
var fxU = { uT: { value: 0 }, uPx: { value: 600 } };
var NOISE_GLSL = "float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n" +
  "float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hsh(i), hsh(i + vec2(1.0, 0.0)), f.x), mix(hsh(i + vec2(0.0, 1.0)), hsh(i + vec2(1.0, 1.0)), f.x), f.y); }\n" +
  "float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }\n";
/* Lava and water are drawn per tile (instanced), but sample world position so the flow runs seamlessly across tiles. */
var LIQ_VS = "#include <common>\n#include <fog_pars_vertex>\nvarying vec2 vW;\nvoid main(){ vec4 wp = vec4(position, 1.0);\n#ifdef USE_INSTANCING\nwp = instanceMatrix * wp;\n#endif\nwp = modelMatrix * wp; vW = wp.xz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}";
var LAVA_FS = "#include <common>\n#include <fog_pars_fragment>\nuniform float uT; varying vec2 vW;\n" + NOISE_GLSL +
  "void main(){ vec2 p = vW * 1.3; vec2 q = vec2(fbm(p + vec2(0.0, uT * 0.08)), fbm(p + vec2(5.2, -uT * 0.06)));\n" +
  " float n = fbm(p * 1.2 + q * 1.8 + vec2(uT * 0.05, uT * 0.03)); float crust = smoothstep(0.36, 0.5, n); float hot = pow(1.0 - smoothstep(0.2, 0.42, n), 2.0);\n" +
  " float pulse = 0.85 + 0.15 * sin(uT * 1.7 + n * 12.0); vec3 col = mix(vec3(0.85, 0.17, 0.02), vec3(1.0, 0.62, 0.16), hot) * pulse;\n" +
  " col = mix(col, vec3(0.13, 0.04, 0.02) + vec3(0.28, 0.06, 0.0) * fbm(p * 4.0), crust * 0.92); gl_FragColor = vec4(col, 1.0);\n#include <fog_fragment>\n}";
/* PC: liquids glint. liqU holds the 8 point lights nearest the camera (pcLiqTick; the lava's own lights are left out),
   shared by both materials; liqGlint adds each one's mirror highlight on the rippled surface. Water also marks its
   pixels with alpha 0.5 in the scene target, which is how the reflection pass (WATER_SSR) finds them. */
var LIQ_N = 8, liqU = { lP: { value: [] }, lC: { value: [] } };
for (var lqi = 0; lqi < LIQ_N; lqi++) { liqU.lP.value.push(new THREE.Vector4(0, 1, 0, 1)); liqU.lC.value.push(new THREE.Vector3()); }
/* the water's ripple: slope of a noise height field, also used by the reflection pass so both agree */
var RIPPLE_GLSL = "vec3 ripple(vec2 w, float t, float amp){ vec2 p = w * 2.6 + vec2(t * 0.16, t * 0.11), q = w * 5.3 - vec2(t * 0.13, -t * 0.21); float e = 0.12;\n" +
  " float h = vn(p) + 0.5 * vn(q); float hx = vn(p + vec2(e, 0.0)) + 0.5 * vn(q + vec2(e, 0.0)), hz = vn(p + vec2(0.0, e)) + 0.5 * vn(q + vec2(0.0, e));\n" +
  " return normalize(vec3(-(hx - h) / e * amp, 1.0, -(hz - h) / e * amp)); }\n";
var LIQ_GLINT = "uniform vec4 lP[" + LIQ_N + "]; uniform vec3 lC[" + LIQ_N + "];\n" +
  "vec3 liqGlint(vec3 wp, vec3 n, float shine){ vec3 v = normalize(cameraPosition - wp), sum = vec3(0.0);\n" +
  " for (int i = 0; i < " + LIQ_N + "; i++) { vec3 l = lP[i].xyz - wp; float d = length(l); l /= max(d, 1e-3); float at = clamp(1.0 - d / lP[i].w, 0.0, 1.0);\n" +
  "  sum += lC[i] * at * at * pow(max(dot(n, normalize(l + v)), 0.0), shine); }\n return sum; }\n";
var WATER_FS = "#include <common>\n#include <fog_pars_fragment>\nuniform float uT; varying vec2 vW;\n" + NOISE_GLSL + RIPPLE_GLSL + LIQ_GLINT +
  "void main(){ vec2 p = vW * 1.1; float a = fbm(p + vec2(uT * 0.06, uT * 0.04)); float b = fbm(p * 1.7 - vec2(uT * 0.05, -uT * 0.07) + a);\n" +
  " float caust = pow(1.0 - abs(b * 2.0 - 1.0), 6.0); vec3 col = mix(vec3(0.015, 0.075, 0.11), vec3(0.05, 0.2, 0.26), a) + vec3(0.4, 0.75, 0.8) * caust * 0.17;\n" +
  " col += pow(smoothstep(0.55, 0.95, b), 3.0) * 0.12; vec3 wp = vec3(vW.x, -0.05, vW.y);\n" +
  " col += min(liqGlint(wp, ripple(vW, uT, 0.16), 90.0) * 1.1, vec3(1.2)); gl_FragColor = vec4(col, 0.5);\n#include <fog_fragment>\n}";
LAVA_FS = LAVA_FS.replace("void main(){", RIPPLE_GLSL + LIQ_GLINT + "void main(){").replace("gl_FragColor = vec4(col, 1.0);",
  "col += min(liqGlint(vec3(vW.x, -0.02, vW.y), ripple(vW * 1.4, uT * 0.12, 0.22), 28.0) * crust * 0.4, vec3(0.6)); gl_FragColor = vec4(col, 1.0);"); /* cooled crust has a glassy sheen */
function liqMat(fs) { return new THREE.ShaderMaterial({ uniforms: Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), { uT: fxU.uT }, liqU), vertexShader: LIQ_VS, fragmentShader: fs, fog: true }); }
var lavaMat = liqMat(LAVA_FS), waterMat = liqMat(WATER_FS);
var markMat = new THREE.MeshBasicMaterial({ map: hatchTex, transparent: true, depthWrite: false });
var goldMat = new THREE.MeshLambertMaterial({ color: 0xf2b544, emissive: 0x5a3a00 });
var gemMat = new THREE.MeshLambertMaterial({ color: 0xb57cff, emissive: 0x3c1270 });
var shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
var mothWingMat = new THREE.MeshLambertMaterial({ map: mothWingTex, transparent: true, side: THREE.DoubleSide, alphaTest: 0.1 });
var drakeWingMat = new THREE.MeshLambertMaterial({ map: drakeWingTex, transparent: true, side: THREE.DoubleSide, alphaTest: 0.1 });
var capeMat = new THREE.MeshLambertMaterial({ color: 0xf4efe0, side: THREE.DoubleSide });

var gBox = new THREE.BoxGeometry(1, 1, 1); gBox.translate(0, 0.5, 0);
var gBoxW = new THREE.BoxGeometry(1, 1, 1, 6, 5, 6); gBoxW.translate(0, 0.5, 0);
/* only the top of a rock block, for blocks with solid rock on all four sides: their walls can never be seen, and they are
   most of a big map (72 instead of 384 triangles each) */
var gTopW = new THREE.PlaneGeometry(1, 1, 6, 6); gTopW.rotateX(-Math.PI / 2);
/* Wall warp: a smooth world-space field nudges wall vertices so faces are hand-cut and uneven,
   while any two walls sharing a point move it identically, so they still join cleanly. */
var WARP_AMP = 0.06;
function wallWarp(x, y, z) {
  var yy = y * 2.3;
  return [(Math.sin(z * 3.1 + yy) * 0.5 + Math.sin(z * 7.3 + x * 1.7 + yy * 1.3) * 0.3 + Math.sin(z * 1.3 - x * 0.7) * 0.4) * WARP_AMP,
          (Math.sin(x * 2.9 + yy * 0.8) * 0.5 + Math.sin(x * 6.7 - z * 1.9 + yy) * 0.3 + Math.sin(x * 1.1 + z * 0.9) * 0.4) * WARP_AMP];
}
var WARP_GLSL = "vec2 wallWarp(vec3 p){ float yy = p.y * 2.3; return vec2(sin(p.z*3.1+yy)*0.5 + sin(p.z*7.3+p.x*1.7+yy*1.3)*0.3 + sin(p.z*1.3-p.x*0.7)*0.4, sin(p.x*2.9+yy*0.8)*0.5 + sin(p.x*6.7-p.z*1.9+yy)*0.3 + sin(p.x*1.1+p.z*0.9)*0.4) * " + WARP_AMP.toFixed(3) + "; }\n";
/* Since r151 every map has its own UV varying (vMapUv, vNormalMapUv, ...), and vUv only exists for a
   few features, so world-space UVs have to be written to each map's varying. */
function worldUvGlsl(expr) {
  return "vec2 wuvC = " + expr + ";\n" + ["MAP:vMapUv", "NORMALMAP:vNormalMapUv", "ROUGHNESSMAP:vRoughnessMapUv", "AOMAP:vAoMapUv", "EMISSIVEMAP:vEmissiveMapUv", "UV:vUv"].map(function (q) {
    q = q.split(":"); return "#ifdef USE_" + q[0] + "\n" + q[1] + " = wuvC;\n#endif\n"; }).join("");
}
/* world-space UVs on a flat, unwarped instanced floor: the texture runs across tiles instead of repeating on each */
function addWorldUV(mat, scale) {
  mat.customProgramCacheKey = function () { return "wuvf-" + scale + "-" + mat.type; };
  mat.onBeforeCompile = function (sh) {
    sh.vertexShader = sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n{ vec4 wpos = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nwpos = instanceMatrix * wpos;\n#endif\nwpos = modelMatrix * wpos;\n" + worldUvGlsl("wpos.xz * " + scale.toFixed(3)) + "}");
  };
  return mat;
}
function addWarp(mat, slab) {
  mat.userData.warp = slab ? 2 : 1;
  mat.customProgramCacheKey = function () { return (slab ? "slab-" + (mat.userData.wuvS || 0.3) + "-" : mat.userData.wuv ? "warpw-" + mat.userData.wuv + "-" : "warp-") + mat.type; };
  mat.onBeforeCompile = function (sh) {
    sh.vertexShader = WARP_GLSL + (slab ? "varying vec3 vWp;\n" : "") + sh.vertexShader.replace("#include <project_vertex>",
      "vec4 wpos = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nwpos = instanceMatrix * wpos;\n#endif\nwpos = modelMatrix * wpos; wpos.xz += wallWarp(wpos.xyz);\n" +
      (slab ? "vWp = wpos.xyz;\n" + worldUvGlsl("abs(normal.y) > 0.5 ? wpos.xz * " + (mat.userData.wuvS || 0.3).toFixed(3) + " : vec2(wpos.x + wpos.z, wpos.y * 1.3) * " + (mat.userData.wuvS || 0.3).toFixed(3)) : "") +
      /* world-space UVs (userData.wuv = repeats per tile), so a texture runs on seamlessly from one wall face to the next */
      (!slab && mat.userData.wuv ? worldUvGlsl("abs(normal.y) > 0.5 ? wpos.xz * " + mat.userData.wuv.toFixed(3) + " : vec2(wpos.x + wpos.z, wpos.y) * " + mat.userData.wuv.toFixed(3)) : "") +
      "vec4 mvPosition = viewMatrix * wpos;\ngl_Position = projectionMatrix * mvPosition;")
      /* PC: shadows, AO and reflections use the warped position too, so a wall's shadow and its
         shading line up with the wall that is drawn */
      .replace("#include <worldpos_vertex>", "#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0\nvec4 worldPosition = wpos;\n#endif");
    if (slab) sh.uniforms.fogT = { value: fogTex };
    if (slab) sh.fragmentShader = "varying vec3 vWp;\nuniform sampler2D fogT;\n" + sh.fragmentShader.replace("#include <map_fragment>",
      "#include <map_fragment>\ndiffuseColor.rgb *= texture2D(fogT, vWp.xz / vec2(" + W + ".0, " + H + ".0)).r;\nfloat lf = sin(vWp.x * 0.37 + sin(vWp.z * 0.23) * 2.0) * sin(vWp.z * 0.41 + sin(vWp.x * 0.19) * 2.0) + 0.5 * sin(vWp.x * 1.1 - vWp.z * 0.9);\ndiffuseColor.rgb *= 0.9 + 0.1 * lf;");
  };
  return mat;
}
var gBoxC = new THREE.BoxGeometry(1, 1, 1);
var gPlane = new THREE.PlaneGeometry(1, 1); gPlane.rotateX(-Math.PI / 2);
var gQuad = new THREE.PlaneGeometry(1, 1);
var gSph = new THREE.SphereGeometry(1, 14, 10), gSphLo = new THREE.SphereGeometry(1, 8, 6);
var gCyl = new THREE.CylinderGeometry(1, 1, 1, 10), gCylB = new THREE.CylinderGeometry(1, 1, 1, 10); gCylB.translate(0, 0.5, 0);
var gCone = new THREE.ConeGeometry(1, 1, 10), gConeB = new THREE.ConeGeometry(1, 1, 6); gConeB.translate(0, 0.5, 0);
var gPile = new THREE.CylinderGeometry(0.45, 1, 1, 12); gPile.translate(0, 0.5, 0);
var gOct = new THREE.OctahedronGeometry(1, 0), gIco = new THREE.IcosahedronGeometry(1, 0);
var gTorus = new THREE.TorusGeometry(1, 0.12, 8, 28);
var gNest = new THREE.TorusGeometry(1, 0.38, 6, 14); gNest.rotateX(Math.PI / 2);
var gBow = new THREE.TorusGeometry(0.24, 0.016, 5, 14, Math.PI);
var gDisc = new THREE.CircleGeometry(1, 24);

var tmpC = new THREE.Color(), dummy = new THREE.Object3D();
function inst(geo, mat, cap, colored) {
  var m = new THREE.InstancedMesh(geo, mat, cap);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  if (colored) { tmpC.setRGB(1, 1, 1); m.setColorAt(0, tmpC); }
  m.count = 0; m.frustumCulled = false; scene.add(m); return m;
}
function put(m, i, x, y, z, sx, sy, sz, ry, rx) {
  dummy.position.set(x, y, z); dummy.scale.set(sx, sy, sz); dummy.rotation.set(rx || 0, ry || 0, 0);
  dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
}var TORCH_TIP = null;
var imCap = inst(gBox, lam(0x4a4440), N * 2, true), imOwn = inst(gBoxW, addWarp(new THREE.MeshBasicMaterial({ color: 0xffffff })), N * 4, true);

var fogMul = 1;
function tint(m, i, r, g, b) { tmpC.setRGB(r * fogMul, g * fogMul, b * fogMul); m.setColorAt(i, tmpC); }
function fin(m, c) { m.count = c; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; if (m.userData.chunked) chunkSplit(m); }

var imRubble = inst(gIco, rockMat, N * 3, true), imFort = inst(gBoxW, fortMat, N * 8, true), imNuggetDim = inst(gOct, lam(0x7a5a18), N * 3, false), imFog = inst(gBox, new THREE.MeshBasicMaterial({ color: 0xffffff }), N, true), imRock = inst(gBoxW, rockWallMat, N, true), imRockTop = inst(gTopW, rockWallMat, N, true), imBrick = inst(gBox, fortMat, N, true), imBed = inst(gBox, bedMat, N, false);
var roomFloorTex = mkTex(128, function (c, s) {
  var r = mulberry(61);
  c.fillStyle = "#d8cfc2"; c.fillRect(0, 0, s, s);
  blot(c, s, r, 40, "rgba(255,248,235,.10)", "rgba(40,28,18,.10)", 0.03, 0.12);
  c.strokeStyle = "rgba(60,40,25,.10)"; c.lineWidth = 1;
  for (var i = 0; i < 6; i++) { c.beginPath(); c.moveTo(r() * s, 0); c.lineTo(r() * s, s); c.stroke(); }
});
var imRoomFloor = inst(gPlane, new THREE.MeshLambertMaterial({ map: roomFloorTex }), N, true);
/* Per-room floor surfaces (one canvas per room type, tiles seamlessly per tile). */
function roomTexFor(r) {
  return mkTex(256, function (c, S) {
    var R = mulberry(100 + r), i, x, y;
    function noise(n, a1, a2, sz) { for (var k = 0; k < n; k++) { c.fillStyle = R() < 0.5 ? "rgba(0,0,0," + a1 + ")" : "rgba(255,240,220," + a2 + ")"; var q = 1 + R() * sz; c.fillRect(R() * S, R() * S, q, q); } }
    function stroke(col, w, pts) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(pts[0], pts[1]); for (var k = 2; k < pts.length; k += 2) c.lineTo(pts[k], pts[k + 1]); c.stroke(); }
    if (r === R_TREAS) {
      c.fillStyle = "#3a3128"; c.fillRect(0, 0, S, S);
      [[4, 4, 122, 122], [130, 4, 122, 122], [4, 130, 122, 122], [130, 130, 122, 122]].forEach(function (b) { var v = 70 + R() * 18; c.fillStyle = "rgb(" + (v + 12 | 0) + "," + (v + 4 | 0) + "," + (v - 8 | 0) + ")"; c.fillRect(b[0], b[1], b[2], b[3]); });
      blot(c, S, R, 30, "rgba(255,240,210,.06)", "rgba(0,0,0,.1)", 0.03, 0.1); noise(2500, 0.12, 0.06, 2);
      c.strokeStyle = "#c9a040"; c.lineWidth = 6; c.strokeRect(3, 3, S - 6, S - 6); c.strokeStyle = "rgba(255,220,120,.6)"; c.lineWidth = 2; c.strokeRect(6, 6, S - 12, S - 12);
      for (i = 0; i < 4; i++) { var cx = [12, S - 12, 12, S - 12][i], cy = [12, 12, S - 12, S - 12][i]; c.fillStyle = "#e8c060"; c.beginPath(); c.arc(cx, cy, 7, 0, 7); c.fill(); }
      c.fillStyle = "#d8b050"; c.beginPath(); c.arc(S / 2, S / 2, 10, 0, 7); c.fill();
      for (i = 0; i < 14; i++) { c.fillStyle = "rgba(240,200,90," + (0.5 + R() * 0.4) + ")"; c.beginPath(); c.ellipse(R() * S, R() * S, 4, 3, R() * 3, 0, 7); c.fill(); }
    } else if (r === R_LAIR || r === R_HATCH) {
      c.fillStyle = r === R_LAIR ? "#5a4532" : "#5e4a2c"; c.fillRect(0, 0, S, S);
      blot(c, S, R, 40, "rgba(255,230,190,.06)", "rgba(30,18,8,.14)", 0.03, 0.14); noise(4000, 0.14, 0.07, 3);
      for (i = 0; i < (r === R_HATCH ? 110 : 70); i++) { x = R() * S; y = R() * S; var a = R() * 7, l = 14 + R() * 26; stroke("rgba(" + (200 + R() * 40 | 0) + "," + (160 + R() * 40 | 0) + ",70,0.75)", 1.5 + R(), [x, y, x + Math.cos(a) * l, y + Math.sin(a) * l]); }
      if (r === R_HATCH) for (i = 0; i < 18; i++) { c.fillStyle = "rgba(245,240,230,.8)"; c.beginPath(); c.ellipse(R() * S, R() * S, 4, 1.6, R() * 3, 0, 7); c.fill(); }
      c.strokeStyle = "rgba(20,12,6,.35)"; c.lineWidth = 3; c.strokeRect(0, 0, S, S);
    } else if (r === R_LIB) {
      c.fillStyle = "#3b2416"; c.fillRect(0, 0, S, S);
      for (y = 0; y < S; y += 32) for (x = 0; x < S; x += 64) { var off = (y / 32) % 2 ? 32 : 0, v2 = 95 + R() * 30; c.fillStyle = "rgb(" + (v2 * 0.82 | 0) + "," + (v2 * 0.6 | 0) + "," + (v2 * 0.42 | 0) + ")"; c.fillRect(x + off - 64 + 2, y + 2, 60, 28); c.fillRect(x + off + 2, y + 2, 60, 28);
        for (var gl = 0; gl < 4; gl++) stroke("rgba(40,20,10,.25)", 1, [x + off + 4, y + 6 + gl * 6, x + off + 58, y + 7 + gl * 6 + R() * 2]); }
      noise(1500, 0.1, 0.05, 2);
    } else if (r === R_TRAIN) {
      c.fillStyle = "#a88a5c"; c.fillRect(0, 0, S, S);
      blot(c, S, R, 50, "rgba(255,240,200,.1)", "rgba(80,50,20,.12)", 0.02, 0.1); noise(6000, 0.1, 0.1, 2);
      for (i = 0; i < 8; i++) { x = R() * S; y = R() * S; var a2 = R() * 7; stroke("rgba(90,60,30,.25)", 3, [x, y, x + Math.cos(a2) * 40, y + Math.sin(a2) * 40]); }
      c.strokeStyle = "rgba(240,232,210,.45)"; c.lineWidth = 3; c.strokeRect(10, 10, S - 20, S - 20);
    } else if (r === R_PIT) { /* until the photo set loads: dark, trampled red earth */
      c.fillStyle = "#5e3a2c"; c.fillRect(0, 0, S, S); blot(c, S, R, 40, "rgba(190,120,80,.12)", "rgba(20,8,4,.2)", 0.03, 0.14); noise(5000, 0.14, 0.06, 2);
    } else if (r === R_SHRINE) {
      c.fillStyle = "#1c1416"; c.fillRect(0, 0, S, S);
      blot(c, S, R, 20, "rgba(120,60,40,.12)", "rgba(0,0,0,.2)", 0.05, 0.15); noise(2000, 0.2, 0.05, 2);
      c.strokeStyle = "rgba(255,110,40,.75)"; c.lineWidth = 3; c.beginPath(); c.arc(S / 2, S / 2, S * 0.36, 0, 7); c.stroke();
      c.lineWidth = 2; c.beginPath(); for (i = 0; i < 5; i++) { var aa = i / 5 * 7 * 2 - Math.PI / 2; c.lineTo(S / 2 + Math.cos(aa * 0.9) * S * 0.33, S / 2 + Math.sin(aa * 0.9) * S * 0.33); } c.stroke();
      for (i = 0; i < 6; i++) { var ra = i / 6 * 6.283; c.fillStyle = "rgba(255,150,60,.8)"; c.fillRect(S / 2 + Math.cos(ra) * S * 0.42 - 4, S / 2 + Math.sin(ra) * S * 0.42 - 4, 8, 8); }
    } else if (r === R_PRISON) {
      /* the Prison upgrade: worn, uneven flagstones with dark mortar, damp stains and loose straw (the old iron grid read as a cage floor) */
      c.fillStyle = "#16120f"; c.fillRect(0, 0, S, S);
      var rows = [[0, 0.52], [0.52, 1]], cuts = [[0, 0.38, 0.7, 1], [0, 0.22, 0.64, 1]];
      rows.forEach(function (rw, ri) {
        var cs = cuts[ri];
        for (var ci = 0; ci < cs.length - 1; ci++) {
          var x0 = cs[ci] * S + 4, x1 = cs[ci + 1] * S - 4, y0 = rw[0] * S + 4, y1 = rw[1] * S - 4, j = function () { return (R() - 0.5) * 7; };
          var v = 52 + R() * 16; c.fillStyle = "rgb(" + (v * 1.05 | 0) + "," + (v * 0.98 | 0) + "," + (v * 0.9 | 0) + ")";
          c.beginPath(); c.moveTo(x0 + j(), y0 + j()); c.lineTo((x0 + x1) / 2 + j(), y0 + j()); c.lineTo(x1 + j(), y0 + j()); c.lineTo(x1 + j(), (y0 + y1) / 2 + j()); c.lineTo(x1 + j(), y1 + j()); c.lineTo((x0 + x1) / 2 + j(), y1 + j()); c.lineTo(x0 + j(), y1 + j()); c.lineTo(x0 + j(), (y0 + y1) / 2 + j()); c.closePath(); c.fill();
          c.strokeStyle = "rgba(255,240,220,.07)"; c.lineWidth = 2; c.stroke();
        }
      });
      noise(2200, 0.18, 0.05, 3);
      blot(c, S, R, 7, "rgba(90,70,50,.10)", "rgba(0,0,0,.22)", 0.08, 0.2);
      for (i = 0; i < 3; i++) { c.fillStyle = "rgba(70,40,28,.22)"; c.beginPath(); c.ellipse(R() * S, R() * S, 10 + R() * 22, 6 + R() * 12, R() * 3, 0, 7); c.fill(); }
      c.lineWidth = 1.6; for (i = 0; i < 26; i++) { var sx0 = R() * S, sy0 = R() * S, sa = R() * 6.3, sl = 8 + R() * 16; c.strokeStyle = "rgba(200,168,96," + (0.25 + R() * 0.3) + ")"; c.beginPath(); c.moveTo(sx0, sy0); c.lineTo(sx0 + Math.cos(sa) * sl, sy0 + Math.sin(sa) * sl); c.stroke(); }
    } else if (r === R_WORK) {
      /* the Workshop upgrade: worn planks with staggered joints and nails, soot and scorch marks, sawdust and curls of metal shavings */
      c.fillStyle = "#2a1c12"; c.fillRect(0, 0, S, S);
      for (i = 0; i < 6; i++) {
        var py = i * 43 + 2, pj = (0.25 + R() * 0.5) * S;
        [[2, pj - 2], [pj + 2, S - 2]].forEach(function (seg) {
          var v3 = 96 + R() * 34; c.fillStyle = "rgb(" + (v3 * 0.86 | 0) + "," + (v3 * 0.66 | 0) + "," + (v3 * 0.46 | 0) + ")"; c.fillRect(seg[0], py, seg[1] - seg[0], 39);
          for (var g2 = 0; g2 < 4; g2++) stroke("rgba(40,20,10,.22)", 1, [seg[0] + 2, py + 6 + g2 * 8 + R() * 3, seg[1] - 2, py + 7 + g2 * 8 + R() * 3]);
          c.fillStyle = "#1e160f"; c.fillRect(seg[0] + 6, py + 17, 4, 4); c.fillRect(seg[1] - 10, py + 17, 4, 4);
        });
      }
      noise(1600, 0.12, 0.05, 2);
      blot(c, S, R, 6, "rgba(120,90,60,.08)", "rgba(8,6,4,.28)", 0.1, 0.24); /* soot */
      for (i = 0; i < 2; i++) { var scx = R() * S, scy = R() * S, scr = 14 + R() * 16, sg = c.createRadialGradient(scx, scy, 2, scx, scy, scr); sg.addColorStop(0, "rgba(10,6,4,.55)"); sg.addColorStop(1, "rgba(10,6,4,0)"); c.fillStyle = sg; c.beginPath(); c.arc(scx, scy, scr, 0, 7); c.fill(); }
      for (i = 0; i < 380; i++) { c.fillStyle = "rgba(230,200,140," + (0.25 + R() * 0.35) + ")"; c.fillRect(R() * S, R() * S, 2, 1); } /* sawdust */
      c.lineWidth = 1.4; for (i = 0; i < 14; i++) { var mx = R() * S, my = R() * S, mr = 3 + R() * 4; c.strokeStyle = "rgba(190,196,205," + (0.35 + R() * 0.3) + ")"; c.beginPath(); c.arc(mx, my, mr, R() * 6, R() * 6 + 3.5); c.stroke(); } /* metal shavings */
    } else if (r === R_GRAVE) {
      /* the Graveyard upgrade: dark turned earth with patches of sickly grass and moss, fallen leaves, and pebbles */
      c.fillStyle = "#2b241c"; c.fillRect(0, 0, S, S);
      blot(c, S, R, 18, "rgba(70,96,52,.32)", "rgba(14,10,8,.32)", 0.06, 0.2); noise(4200, 0.16, 0.05, 2);
      for (i = 0; i < 220; i++) { x = R() * S; y = R() * S; stroke("rgba(" + (70 + R() * 40 | 0) + "," + (96 + R() * 46 | 0) + ",50,.75)", 1, [x, y, x + (R() - 0.5) * 4, y - 4 - R() * 6]); }
      for (i = 0; i < 40; i++) { var lx0 = R() * S, ly0 = R() * S, lc = R() < 0.5 ? "rgba(120,78,40,.7)" : "rgba(92,70,36,.7)"; c.fillStyle = lc; c.beginPath(); c.ellipse(lx0, ly0, 3 + R() * 2, 1.5 + R(), R() * 3, 0, 7); c.fill(); }
      for (i = 0; i < 30; i++) { c.fillStyle = "rgba(150,146,136," + (0.4 + R() * 0.3) + ")"; c.beginPath(); c.arc(R() * S, R() * S, 1 + R() * 2.2, 0, 7); c.fill(); }
    } else if (r === R_TEMPLE) {
      /* the Temple upgrade: warm polished sandstone slabs with thin gold inlay, a red and gold mosaic star where four tiles meet, wear and fine cracks */
      c.fillStyle = "#8a7454"; c.fillRect(0, 0, S, S);
      [[0, 0], [128, 0], [0, 128], [128, 128]].forEach(function (b, k) { var v = 196 + R() * 18 - (k === 1 || k === 2 ? 14 : 0); c.fillStyle = "rgb(" + (v | 0) + "," + (v * 0.89 | 0) + "," + (v * 0.72 | 0) + ")"; c.fillRect(b[0] + 3, b[1] + 3, 122, 122); });
      noise(1800, 0.06, 0.06, 2);
      blot(c, S, R, 6, "rgba(255,240,210,.12)", "rgba(110,80,50,.12)", 0.1, 0.25);
      c.strokeStyle = "rgba(214,170,70,.85)"; c.lineWidth = 2; c.strokeRect(14, 14, 100, 100); c.strokeRect(142, 14, 100, 100); c.strokeRect(14, 142, 100, 100); c.strokeRect(142, 142, 100, 100);
      [[0, 0], [S, 0], [0, S], [S, S], [128, 128]].forEach(function (p) { /* a little mosaic star at each corner and in the middle, so tiles join into a pattern */
        c.fillStyle = "#9a2a1c"; c.beginPath(); c.moveTo(p[0], p[1] - 16); c.lineTo(p[0] + 16, p[1]); c.lineTo(p[0], p[1] + 16); c.lineTo(p[0] - 16, p[1]); c.closePath(); c.fill();
        c.fillStyle = "#d8a848"; c.beginPath(); c.moveTo(p[0], p[1] - 9); c.lineTo(p[0] + 9, p[1]); c.lineTo(p[0], p[1] + 9); c.lineTo(p[0] - 9, p[1]); c.closePath(); c.fill();
      });
      for (i = 0; i < 6; i++) { x = R() * S; y = R() * S; stroke("rgba(110,90,60,.35)", 1, [x, y, x + (R() - 0.5) * 40, y + (R() - 0.5) * 40, x + (R() - 0.5) * 60, y + (R() - 0.5) * 60]); }
    } else { c.fillStyle = "#777"; c.fillRect(0, 0, S, S); }
  });
}
var roomFloorMeshes = {};
[1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13].forEach(function (r) { roomFloorMeshes[r] = inst(gPlane, new THREE.MeshLambertMaterial({ map: roomTexFor(r) }), N, true); });

var imTrim = inst(gBox, lam(0xffffff), N * 4, true);
var imCenter = inst(gCylB, lam(0x2a2220), 64, false), imEmblem = inst(gOct, lam(0xffffff, 0x222222), 64, true);
var imFloor = inst(gPlane, floorMat, N, true), imEmber = inst(gPlane, emberMat, N, false), imLava = inst(gPlane, lavaMat, N, false);
var imShelf = inst(gBox, lam(0x4a301c), N * 2, false), imBooks = inst(gBox, lam(0xffffff), N * 24, true);
var imWater = inst(gPlane, waterMat, N, false), imDeck = inst(gBox, lam(0x7a5432), N, true), imDeckS = inst(gBox, lam(0x9a9088), N, true), imRail = inst(gBox, lam(0x5a3d22), N * 2, true);
var imMark = inst(gPlane, markMat, N, false), imNugget = inst(gOct, goldMat, N * 5, false), imGem = inst(gConeB, gemMat, N * 4, false);
var imCoin = inst(gPile, goldMat, N, false), imStraw = inst(gSphLo, lam(0xa68a4c), N, false), imNest = inst(gNest, lam(0x8a6a3a), N, false);
/* Sculta hens and piglets: one draw call each, shown once their models load (until then the sphere hens below) */
var imHenS = inst(gSphLo, new THREE.MeshLambertMaterial({ vertexColors: true }), N, false), imPigS = inst(gSphLo, new THREE.MeshLambertMaterial({ vertexColors: true }), N, false);
var imHen = inst(gSphLo, lam(0xefe8dc), N, false), imHenHead = inst(gSphLo, lam(0xefe8dc), N, false), imComb = inst(gBoxC, lam(0xd23a2a), N, false);
var imLectern = inst(gBox, lam(0x5a3d26), N, false), imBook = inst(gBox, lam(0xffffff), N, true);
/* PC flames: every candle, brazier and torch flame is a camera-facing quad (one InstancedMesh) drawn by a noise flame
   shader: two layers of rising noise, a hot core, soft edges, additive. Each flame's flicker is worked out on the GPU from
   its index (FLICK), and the torch light standing at a flame uses the same formula (flameFlick), so they pulse together. */
var FLICK = "0.85 + 0.15 * sin(T * 11.0 + S * 2.3) + 0.08 * sin(T * 23.0 + S)";
function flameFlick(t, i) { return 0.85 + 0.15 * Math.sin(t * 11 + i * 2.3) + 0.08 * Math.sin(t * 23 + i); }
var FLAME_CORE_GLSL = "vec2 flameShape(vec2 p, float t, float sd){ float x = (p.x - 0.5) * 2.0;\n" +
  " float n = fbm(vec2(x * 1.8 + sd, p.y * 2.6 - t * 3.0)), n2 = fbm(vec2(x * 3.6 - sd * 1.7, p.y * 5.2 - t * 4.6));\n" +
  " float w = pow(1.0 - p.y, 0.9) * 0.8 + 0.08, xd = abs(x + (n - 0.5) * 0.6 * p.y + (n2 - 0.5) * 0.12);\n" +
  " float sh = 1.0 - smoothstep(w * 0.3, w, xd);\n" +
  " sh *= smoothstep(0.0, 0.12, p.y) * (1.0 - smoothstep(0.42 + n * 0.38, 0.97, p.y)) * (0.72 + 0.55 * n2);\n" +
  " return vec2(sh, clamp(sh * (1.0 - smoothstep(0.0, 0.5, p.y + xd * 0.85)) * 1.4, 0.0, 1.0)); }\n" +
  "vec3 flameCol(vec2 p, float t, float sd, float fl){ vec2 f = flameShape(p, t, sd);\n" +
  " vec3 c = mix(vec3(0.85, 0.18, 0.02), vec3(1.0, 0.55, 0.14), smoothstep(0.0, 0.55, f.x));\n" +
  " c = mix(c, vec3(1.0, 0.88, 0.58), f.y); return c * f.x * fl; }\n";
function flameInstMat(sp) {
  return new THREE.ShaderMaterial({ uniforms: { uT: fxU.uT, uSP: { value: sp ? 1 : 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: "uniform float uT, uSP; varying vec2 vUv; varying float vSd, vFl;\n" +
      "void main(){ vUv = uv; mat4 im = instanceMatrix; float ms = length(modelMatrix[0].xyz), sx = length(im[0].xyz) * ms, sy = length(im[1].xyz) * ms;\n" +
      " vec3 c = (modelMatrix * vec4(im[3].xyz, 1.0)).xyz;\n" +
      " float S = float(gl_InstanceID) + uSP * floor(c.x * 3.1 + c.z * 1.7), T = uT; float fl = " + FLICK + "; vSd = fract(S * 0.618) * 9.0; vFl = fl;\n" +
      "  vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); r.y = 0.0; r = normalize(r + vec3(1e-5, 0.0, 0.0));\n" +
      " vec3 wp = c + r * position.x * sx * 2.4 + vec3(0.0, position.y * sy * 1.2 * (0.88 + 0.16 * fl) - sy * 0.08, 0.0);\n" +
      " gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); }",
    fragmentShader: "uniform float uT; varying vec2 vUv; varying float vSd, vFl;\n" + NOISE_GLSL + FLAME_CORE_GLSL +
      "void main(){ gl_FragColor = vec4(flameCol(vUv, uT + vSd * 7.13, vSd, vFl) * 1.15, 1.0); }" });
}
var imCandle = inst(gCylB, lam(0xeee0c0), N * 2, false), imFlame = inst(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), flameInstMat(), N * 2, false); imFlame.userData.noCast = true; imFlame.renderOrder = 5;
var imPost = inst(gCylB, lam(0x6b4a2b), N, false), imBar = inst(gBoxC, lam(0x6b4a2b), N, false), imDummyHead = inst(gSphLo, lam(0xb89a5a), N, false);
var imBrazier = inst(gCylB, lam(0x3a3230), N, false);
var imBars = inst(gCylB, lam(0x55595f), N * 4, false), imAnvil = inst(gBox, lam(0x2e2f33), N, false);
var imVent = inst(gCylB, lam(0x2a2422), N, false), imVentGlow = inst(gPlane, bas(0xff6a1a, true), N, false);
var imMine = inst(gIco, lam(0x5a2a1a, 0xa02a00), N, false), imDoor = inst(gBox, lam(0x5f646b), N, true);
imLava.renderOrder = 0;
imEmber.renderOrder = 2; imMark.renderOrder = 3;

/* =========================================================
   Models (KayKit, CC0). Primitives stay as the fallback.
   ========================================================= */
var PR = {}, MODELS = { chars: {}, hn: {}, kk: {}, loaded: 0, total: 0 };
var PROP_FILES = { coinL: "coin_stack_large", coinM: "coin_stack_medium", coinS: "coin_stack_small", bed: "bed_floor", table: "table_medium_decorated_A",
  candle: "candle_lit", crates: "crates_stacked", barrel: "barrel_small", rack: "sword_shield", barrier: "barrier_column", torch: "torch_mounted", keg: "keg",
  chestG: "chest_gold", trunk: "trunk_large_A", barrelL: "barrel_large", boxes: "box_stacked", candle3: "candle_triple", chair: "chair", tableS: "table_small", tableL: "table_long",
  stool: "stool", keys: "keyring_hanging", pillarD: "pillar_decorated", bannerY: "banner_thin_yellow", rubble: "rubble_large", shelfC: "shelf_small_candles", bottle: "bottle_A_green" };
/* Textured props made in Blender (tools/blender/ember_props.py): Poly Haven CC0 wood, iron and gold baked onto light meshes,
   one 512 JPEG each, sized like the KayKit models they stand in for. If one fails to load, the KayKit file above is used. */
var EMBER_PROPS = { chestG: "ember_chest_open", trunk: "ember_chest", coinL: "ember_gold_l", coinM: "ember_gold_m", coinS: "ember_gold_s",
  barrelL: "ember_barrel", boxes: "ember_boxes", crates: "ember_crates" };
var EMBER_LIT = 1.2; /* colour boost so the realistic textures hold up under the dungeon's dim light */
/* Great and Grand room centerpieces modelled in Sculta: the scripts are tools/sculta/*.sculta, exported to assets/models/sculta/cp_*.glb.
   Named groups in each model animate: spin and spinr turn about y, spinz about z, bob floats, flick and flick2 flicker. Anything under a
   "grand" node only shows in Grand rooms. CP_LIGHT is each room's light: [colour, Great power, Grand power, height]. Until a file
   loads (or if it fails), buildCenterpiece draws the built-in shapes. */
var CP_FILES = {}, CP_LIGHT = {};
CP_FILES[R_LIB] = "library"; CP_FILES[R_TREAS] = "treasury"; CP_FILES[R_LAIR] = "den"; CP_FILES[R_HATCH] = "feastery";
CP_FILES[R_TRAIN] = "training"; CP_FILES[R_WORK] = "workshop"; CP_FILES[R_PRISON] = "prison"; CP_FILES[R_SHRINE] = "shrine"; CP_FILES[R_GRAVE] = "graveyard"; CP_FILES[R_TEMPLE] = "temple"; CP_FILES[R_PIT] = "pit";
CP_LIGHT[R_LIB] = [0xb98cff, 1.1, 1.8, 1.4]; CP_LIGHT[R_TREAS] = [0xffc14a, 0, 1.4, 1.6]; CP_LIGHT[R_LAIR] = [0xff8a2a, 1.1, 1.6, 0.8];
CP_LIGHT[R_WORK] = [0xff7a2f, 1.0, 1.5, 0.6]; CP_LIGHT[R_PRISON] = [0xff5a2a, 0.7, 1.3, 0.35]; CP_LIGHT[R_SHRINE] = [0xff6a1a, 1.3, 2.0, 1.2]; CP_LIGHT[R_GRAVE] = [0x7fffa0, 0.8, 1.3, 0.7]; CP_LIGHT[R_PIT] = [0xff7a2f, 0.6, 0.85, 1.2]; CP_LIGHT[R_TEMPLE] = [0xffb060, 0.55, 0.85, 1.4]; /* pale sandstone washes out under a close light */
var cpComp = null, cpTiles = {}, cpNear = {}; /* cpNear: also the tiles round a Grand centerpiece, which spills onto them */ /* the tiles of the room whose centerpiece is being built */
var CP_ANIM = { sway: ["sway"], hoard: ["hoard"], spin: ["spiny", 0.8], spinr: ["spiny", -0.5], spinz: ["spinz", 1], bob: ["bob"], flick: ["flick", 0], flick2: ["flick", 1] };
var WEAPON_PARTS = ["1H_Sword_Offhand", "Badge_Shield", "Rectangle_Shield", "Round_Shield", "Spike_Shield", "1H_Sword", "2H_Sword", "Spellbook", "Spellbook_open", "1H_Wand", "2H_Staff",
  "Knife_Offhand", "1H_Crossbow", "2H_Crossbow", "Knife", "Throwable", "1H_Axe_Offhand", "Barbarian_Round_Shield", "1H_Axe", "2H_Axe", "Mug"];
var CHAR_FILES = {
  sunblade: { file: "Knight", keep: ["1H_Sword", "Round_Shield"], attack: "1H_Melee_Attack_Chop" },
  lantern: { file: "Rogue", keep: ["Knife"], attack: "1H_Melee_Attack_Stab", lantern: true },
  fletcher: { file: "Rogue_Hooded", keep: ["1H_Crossbow"], attack: "1H_Ranged_Shoot" },
  chantress: { file: "Mage", keep: ["2H_Staff"], attack: "Spellcast_Shoot" },
  paladin: { file: "Barbarian", keep: ["2H_Axe"], attack: "2H_Melee_Attack_Chop" }
};
/* Rigged and animated creature models (assets/models/creatures, about 4.5k triangles and one draw call each).
   s = the same metres-to-world scale the built-in BUILD model uses, sh = its shadow size.
   Clips: walk, attack, work (training), lie (sleep and knocked out: the end of Death), special (ABIL move).
   Options > Creature models > Classic switches back to the built-in BUILD models. */
var CREATURE_FILES = { /* the owner's Meshy-rigged models (December 2026), animated by tools/rig/meshy_anim.py. _pc: all 10k triangles with 2K colour, normal and roughness/metal maps; old: the phone version (6k, one 1K map), used if that fails to load */
  scuttler: { file: "Scuttler_pc", old: "Scuttler_v3", s: 0.396, sh: 0.5, walk: "Walk", special: null, dig: "Mine", claim: "Claim", fortify: "Fortify", carry: [0, 0.27, -0.12], lit: [1.2, 0x2a231c] },
  gnarl: { file: "Gnarl_pc", old: "Gnarl_v3", s: 0.458, sh: 0.85, walk: "Walk", special: "GroundSlam", lit: [1.2, 0x2a231c] },
  cinderwisp: { file: "Cinderwisp_pc", old: "Cinderwisp_v3", s: 0.433, sh: 0.45, walk: "Walk", special: "FireBurst", lit: [1.2, 0x2a231c] },
  mothwitch: { file: "Mothwitch_pc", old: "Mothwitch_v3", s: 0.466, sh: 0.55, walk: "Walk", special: "SleepDust", lit: [1.2, 0x2a231c] },
  gravewight: { file: "Gravewight_pc", old: "Gravewight_v3", s: 0.494, sh: 0.55, walk: "Walk", special: "SoulDrain", lit: [1.2, 0x2a231c] },
  cindermonk: { file: "Cindermonk_pc", old: "Cindermonk_v3", s: 0.469, sh: 0.5, walk: "Walk", special: "Kindle", lit: [1.2, 0x2a231c] },
  bonewarden: { file: "Bonewarden_pc", old: "Bonewarden_v3", s: 0.467, sh: 0.6, walk: "Walk", special: "BoneGuard", lit: [1.2, 0x2a231c] },
  ashdrake: { file: "Ashdrake_pc", old: "Ashdrake_v3", s: 0.3, sh: 0.9, walk: "Walk", special: "FireBreath", lit: [1.2, 0x2a231c] }
};
/* Rigged and animated hero models (assets/models/heroes, 3.2k-5.2k triangles, one draw call, made from the owner's hero sheets).
   h = the model's height in metres (scaled to 0.9 like the KayKit heroes). special plays now and then in a fight and when
   dousing; heal plays when the Chantress heals; extra = more clips for the Creature viewer (loop: those that repeat).
   Options > Hero models > KayKit switches back to the KayKit characters in CHAR_FILES. */
var HERO_FILES = {
  lantern: { file: "Lanternbearer_pc", old: "Lanternbearer_v2", h: 1.7, lit: [1.2, 0x2a231c], sh: 0.6, walk: "Walk", special: "DouseLantern", extra: ["ThrowFlask", "Dodge"] },
  sunblade: { file: "Sunblade_pc", old: "Sunblade_v2", h: 1.81, lit: [1.2, 0x2a231c], sh: 0.65, walk: "Walk", special: "SunStrike", extra: ["ShieldBash", "DefendStance", "Charge"], loop: ["Charge"] },
  fletcher: { file: "Fletcher_pc", old: "Fletcher_v2", h: 1.75, lit: [1.2, 0x2a231c], sh: 0.6, walk: "Walk", special: "PiercingBolt", extra: ["Reload", "SkirmishRoll", "DrawKnife"] },
  chantress: { file: "Chantress_pc", old: "Chantress_v2", h: 1.68, lit: [1.2, 0x2a231c], sh: 0.6, walk: "Walk", special: "DawnChant", heal: "HealCast", extra: ["SunWard", "PraiseLight"] },
  paladin: { file: "DawnPaladin_pc", old: "DawnPaladin_v2", h: 1.9, lit: [1.2, 0x2a231c], sh: 0.7, walk: "Walk", special: "DawnCleave", extra: ["AltarStance", "WarCry", "Whirlwind"], loop: ["Whirlwind"] }
};
function creatureModelsOn() { return opts.creatures !== "classic"; }
function heroModelsOn() { return opts.heroes !== "kaykit"; }
/* the hero set the option asks for, or the other set while that one is still loading */
function pickHeroModels() {
  var on = heroModelsOn();
  Object.keys(HERO_FILES).forEach(function (t) { var M = on ? MODELS.hn[t] || MODELS.kk[t] : MODELS.kk[t] || MODELS.hn[t]; if (M) MODELS.chars[t] = M; });
}
/* cheaper lit material for phones; r128 needs skinning: true on skinned materials */
var DETAIL = []; /* the materials of the models that came with their own normal maps: Surface relief switches those off and on */
function detailMat(m, old, metal) { /* carry over the photo-real maps of a _pc model */
  m.side = old.side; /* Meshy's models are two-sided: one-sided, the thin parts of the shield, axe and cloaks show holes */
  if (old.normalMap) { m.userData.realNormal = old.normalMap; m.normalScale.copy(old.normalScale); m.normalMap = opts.pc && opts.pc.relief === "off" ? null : old.normalMap; DETAIL.push(m); }
  if (old.roughnessMap) {
    m.roughnessMap = m.metalnessMap = old.roughnessMap; m.roughness = 1; m.metalness = metal;
    m.envMap = pcEnv(); m.envMapIntensity = 0.9; /* full metal with nothing but a cave to mirror reads as black, so metal stays partial */
  }
  return m;
}
function sculptMat(scene, lit) { /* lit: [colour boost, emissive] for a model whose texture is already bright */
  scene.traverse(function (o) {
    if (!o.isMesh) return;
    var old = o.material; if (lit && !old.normalMap) lit = [1.3, 0x302820]; /* the phone version, without relief, needs more light */
    /* the game renders with linear output and its colours are plain hex values, so read the texture the same
       way (no sRGB decode); otherwise these painted textures come out near-black under dungeon lighting */
    if (old.map) { old.map.encoding = THREE.LinearEncoding; old.map.needsUpdate = true; }
    o.material = new THREE.MeshLambertMaterial({ map: old.map || null, emissiveMap: old.map || null, emissive: lit ? lit[1] : 0x6a5e50 });
    o.material.color.setScalar(lit ? lit[0] : 1.8); /* a touch brighter, to sit with the flat-coloured units */
    detailMat(o.material, old, METAL);
    if (old.dispose) old.dispose();
  });
}
var METAL = 0.55;
/* load a model, or its older version if the first is missing */
function loadEither(loader, dir, C, ok, fail) { loader.load(dir + C.file + ".glb", ok, undefined, function () { if (C.old) loader.load(dir + C.old + ".glb", ok, undefined, fail); else fail(); }); }
var heroLoading = {};
function loadHeroModels(loader) {
  var kk = !heroModelsOn(), key = kk ? "kk" : "hn";
  if (heroLoading[key] || !THREE.GLTFLoader || !THREE.SkeletonUtils || location.protocol === "about:") return;
  heroLoading[key] = true;
  try { loader = loader || new THREE.GLTFLoader(); } catch (e) { return; }
  Object.keys(HERO_FILES).forEach(function (type) {
    var C = kk ? CHAR_FILES[type] : HERO_FILES[type]; MODELS.total++;
    loadEither(loader, MODEL_BASE + (kk ? "chars/" : "heroes/"), C, function (g) {
      try {
        if (kk) {
          var box = new THREE.Box3().setFromObject(g.scene), h = Math.max(0.5, box.max.y - Math.max(0, box.min.y));
          var hide = {}; WEAPON_PARTS.forEach(function (w) { if (C.keep.indexOf(w) < 0) hide[w] = 1; });
          MODELS.kk[type] = { scene: g.scene, anims: g.animations, scale: 0.9 / Math.min(h, 2.6), hide: hide, cfg: C };
        } else {
          sculptMat(g.scene, C.lit);
          MODELS.hn[type] = { scene: g.scene, anims: g.animations, scale: 0.9 / C.h, hide: {}, cfg: C, cr: true, hero: true, type: type };
        }
        pickHeroModels(); swapModels();
      } catch (e) {}
      MODELS.loaded++;
    }, function () { MODELS.loaded++; });
  });
}
var MODEL_BASE = "assets/models/";
function loadModels() {
  if (!THREE.GLTFLoader || location.protocol === "about:") return;
  var loader;
  try { loader = new THREE.GLTFLoader(); } catch (e) { return; }
  Object.keys(PROP_FILES).forEach(function (k) {
    MODELS.total++;
    var ember = !!EMBER_PROPS[k];
    function got(g) {
      try {
        var mesh = null; g.scene.updateMatrixWorld(true);
        g.scene.traverse(function (o) { if (o.isMesh && !mesh) mesh = o; });
        if (mesh && ember) { /* read the baked texture as authored colours, like the other models (no sRGB decode) */
          var em = mesh.material, map = em.map || null;
          if (map) { map.encoding = THREE.LinearEncoding; map.needsUpdate = true; }
          var gld = k.indexOf("coin") === 0; /* gold heaps glow a little, like the coin stacks they replace */
          mesh.material = new THREE.MeshLambertMaterial({ map: map, emissiveMap: gld ? map : null, emissive: gld ? 0x5a4020 : 0x000000 });
          mesh.material.color.setScalar(EMBER_LIT);
          if (em.dispose) em.dispose();
        }
        if (mesh) {
          var geo = mesh.geometry.clone(); geo.applyMatrix4(mesh.matrixWorld); geo.computeBoundingBox();
          var bb = geo.boundingBox; geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, k === "torch" ? 0 : -(bb.min.z + bb.max.z) / 2);
          if (k === "torch") { geo.computeBoundingBox(); var tb = geo.boundingBox, cut = tb.max.y - (tb.max.y - tb.min.y) * 0.18, pa = geo.attributes.position, sx = 0, sz = 0, sc = 0;
            for (var vi = 0; vi < pa.count; vi++) if (pa.getY(vi) >= cut) { sx += pa.getX(vi); sz += pa.getZ(vi); sc++; }
            TORCH_TIP = sc ? [sx / sc, tb.max.y, sz / sc] : [0, tb.max.y, (tb.min.z + tb.max.z) / 2]; }
          PR[k] = inst(geo, mesh.material, k === "barrier" ? N * 2 : N, false);
          decorDirty = true;
        }
      } catch (e) {}
      MODELS.loaded++;
    }
    function kaykit() { ember = false; loader.load(MODEL_BASE + "props/" + PROP_FILES[k] + ".glb", got, undefined, function () { MODELS.loaded++; }); }
    if (ember) loader.load(MODEL_BASE + "props/" + EMBER_PROPS[k] + ".glb", got, undefined, function () { console.warn("model " + EMBER_PROPS[k] + " failed, using KayKit"); kaykit(); });
    else kaykit();
  });
  loadCenterpieceModels(loader);
  loadScModels(loader);
  if (!THREE.SkeletonUtils) return;
  loadGear(loader);
  loadCreatureModels(loader);
  loadHeroModels(loader);
}
/* Sculta colours come out of the GLB as linear values; the game's colours are plain hex values, so turn them back into the
   authored ones. Emissive parts (flames, glows) become unlit like the built-in effects. Materials are shared by name. */
var cpMats = {};
/* PC prop detail: the flat-coloured props (Sculta and Blender models, centrepieces) get photo-scanned grain in the shader,
   laid on from three directions in world space (no UVs needed). What a surface is comes from its own colour: warm browns
   take wood grain, dark tones pitted iron, the rest stone. assets/textures/prop_detail.jpg holds the three grains
   (red wood, green stone, blue iron; tools/textures/pack_detail.py). The colour itself is kept; only its brightness varies. */
var PROP_DET = { tex: null, scale: 2.2, k: 1.0, mats: [] };
(function () { try { new THREE.TextureLoader().load("assets/textures/prop_detail.jpg", function (t) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; try { t.anisotropy = renderer.capabilities.getMaxAnisotropy(); } catch (e) {}
  PROP_DET.tex = t; PROP_DET.mats.forEach(function (m) { m.needsUpdate = true; });
}); } catch (e) {} })();
function propDetail(mat) {
  if (mat.userData.det) return mat; mat.userData.det = 1; PROP_DET.mats.push(mat);
  var prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey;
  mat.customProgramCacheKey = function () { return (prevKey ? prevKey.call(mat) : "") + "|det" + (PROP_DET.tex ? 1 : 0) + PROP_DET.k; };
  mat.onBeforeCompile = function (sh, r) {
    if (prev) prev.call(mat, sh, r);
    if (!PROP_DET.tex) return;
    sh.uniforms.uDet = { value: PROP_DET.tex };
    sh.vertexShader = "varying vec3 vPW, vPN;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n{ vec4 pw = vec4(transformed, 1.0); vec3 pn = objectNormal;\n#ifdef USE_INSTANCING\npw = instanceMatrix * pw; pn = mat3(instanceMatrix) * pn;\n#endif\npw = modelMatrix * pw; vPW = pw.xyz; vPN = normalize(mat3(modelMatrix) * pn); }");
    sh.fragmentShader = "uniform sampler2D uDet; varying vec3 vPW, vPN;\n" + sh.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n" +
      "{ vec3 w = pow(abs(normalize(vPN)), vec3(4.0)); w /= (w.x + w.y + w.z); vec3 p = vPW * " + PROP_DET.scale.toFixed(2) + ";\n" +
      "  vec3 d = texture2D(uDet, p.zy * vec2(1.0, 0.45)).rgb * w.x + texture2D(uDet, p.xz).rgb * w.y + texture2D(uDet, p.xy * vec2(1.0, 0.45)).rgb * w.z;\n" +
      "  vec3 c = diffuseColor.rgb; float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), sat = (mx - mn) / max(mx, 1e-3), lum = dot(c, vec3(0.2126, 0.7152, 0.0722));\n" +
      "  float wood = smoothstep(0.18, 0.38, sat) * step(c.b * 1.05, c.g) * step(c.g, c.r) * (1.0 - smoothstep(0.38, 0.55, lum));\n" +
      "  float iron = (1.0 - wood) * (1.0 - smoothstep(0.05, 0.14, lum)), stone = max(0.0, 1.0 - wood - iron);\n" +
      "  float g = d.r * wood + d.g * stone + d.b * iron; diffuseColor.rgb *= mix(1.0, g * 2.0, " + PROP_DET.k.toFixed(2) + "); }");
  };
  mat.needsUpdate = true; return mat;
}
/* PC: unlit glow parts (open books, crystals, sigils) are capped in brightness, keeping their hue, so near-white
   ones glow instead of burning to white under bloom (threshold 0.82). Saturated embers sit below the cap. */
var GLOW_CAP = 0.62;
function glowCap(mat) {
  mat.customProgramCacheKey = function () { return "glowcap-" + GLOW_CAP; };
  mat.onBeforeCompile = function (sh) {
    sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", "{ float gL = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)); outgoingLight *= min(1.0, " + GLOW_CAP.toFixed(3) + " / max(gL, 1e-4)); }\n#include <opaque_fragment>");
  };
  return mat;
}
function cpMat(m) {
  if (cpMats[m.name]) return cpMats[m.name];
  var glow = m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.01, c = (glow ? m.emissive : m.color).clone().convertLinearToSRGB();
  var out = glow ? glowCap(new THREE.MeshBasicMaterial({ color: c })) : propDetail(new THREE.MeshLambertMaterial({ color: c }));
  if (m.dispose) m.dispose();
  return (cpMats[m.name] = out);
}
function loadCenterpieceModels(loader) {
  MODELS.cp = MODELS.cp || {};
  Object.keys(CP_FILES).forEach(function (r) {
    MODELS.total++;
    loader.load(MODEL_BASE + "sculta/cp_" + CP_FILES[r] + ".glb", function (g) {
      try {
        g.scene.traverse(function (o) { if (o.isMesh) { o.material = cpMat(o.material); } });
        MODELS.cp[r] = cpBake(g.scene); try { cpFlames(MODELS.cp[r], CP_FILES[r]); } catch (e) { console.warn("cp flames " + r + ": " + e); } floorDirty = true;
      } catch (e) {}
      MODELS.loaded++;
    }, undefined, function () { MODELS.loaded++; });
  });
}
/* A Sculta model arrives as dozens of small meshes, one draw call each. Merge them, one mesh per material, under each node
   that has to move or hide on its own (the root, the CP_ANIM groups and "grand"), as bake() does for the creatures. */
function cpBake(root) {
  var anchors = [root];
  root.traverse(function (o) { if (o === root || o.isMesh) return; var nm = o.name.replace(/_\d+$/, ""); if (nm === "grand" || CP_ANIM[nm]) anchors.push(o); });
  root.updateMatrixWorld(true);
  anchors.forEach(function (R) {
    var inv = new THREE.Matrix4().copy(R.matrixWorld).invert(), B = {}, ids = [], rm = [];
    R.traverse(function (o) {
      if (!o.isMesh) return;
      var p = o.parent; while (p && anchors.indexOf(p) < 0) p = p.parent;
      if (p !== R) return;
      var id = o.material.uuid; if (!B[id]) { B[id] = { m: o.material, l: [] }; ids.push(id); }
      B[id].l.push(o); rm.push(o);
    });
    rm.forEach(function (o) { o.parent.remove(o); });
    ids.forEach(function (id) { R.add(new THREE.Mesh(mergeInto(B[id].l, inv), B[id].m)); });
  });
  (function prune(o) { for (var i = o.children.length - 1; i >= 0; i--) { var c = o.children[i]; prune(c); if (!c.isMesh && !c.children.length && anchors.indexOf(c) < 0) o.remove(c); } })(root);
  return root;
}
/* Other Sculta models (tools/sculta/*.sculta -> assets/models/sculta/*.glb). Each is merged into one geometry with its colours
   per vertex: "lit" parts and unlit "glow" parts. Three kinds of use (scApply):
   - instanced meshes (doors, traps, anvils, braziers, nests, lecterns, bridges, gold, gems): scInst swaps the geometry, fitted to the
     old shape's bounds so every put() call still works. Tints still multiply, so bridges and rails keep their wood/stone tint.
   - structures (both fires, the Sun Altar, the heroes' gate, portal stones): scStatic hides the old parts and adds the model.
   - room props (buildRoomExtras, rebuildRoomProps): scProp adds the model; bakeRoomProps merges them all into two draw calls.
   Until a file loads, the built-in shapes are used. */
var SC = {}, SC_FILES = ["nest_gnarl", "nest_cinderwisp", "nest_mothwitch", "nest_bonewarden", "nest_ashdrake", "nest_gravewight", "nest_cindermonk", "nest_straw",
  "firewood", "hide_rack", "coin_sack", "bar_stack", "door", "vent", "mine", "anvil", "brazier", "nest", "lectern", "deck", "deck_stone", "rail", "nugget", "gem",
  "hearth", "rhearth", "altar", "gate", "portal_stones", "trough", "dummy", "fence", "shackles", "hay", "bones", "obelisk", "shards",
  "grave_a", "grave_b", "grave_c", "crypt", "temple_altar", "temple_pillar", "hen", "piglet", "feed_sacks", "ham_rack",
  "bookcase_a", "bookcase_b", "bookcase_c", "book_pile", "reading_desk", "reading_stand", "candles", "bookcase_mid_a", "bookcase_mid_b", "globe", "scroll_basket",
  "dummy_pell", "dummy_target", "weapon_rack", "shield_pile", "weights",
  "rune_stone_a", "rune_stone_b", "ember_cluster", "ember_crack",
  "wall_chains", "straw_pallet", "bucket", "chain_post", "stocks", /* the Prison's are made by tools/blender/prison.py */
  "tool_rack", "parts_shelf", "lumber_pile", "workbench", "door_build", "grindstone", "gear_crate", "mine_casings", /* the Workshop's by tools/blender/workshop.py */
  "ossuary", "wall_tomb", "dead_tree", "headstone_round", "headstone_lean", "cross_stone", "tomb_slab", "grave_mound", "open_grave", "coffin", "soul_lantern", /* the Graveyard's by tools/blender/graveyard.py */
  "temple_banner", "shrine_niche", "candle_rack", "prayer_mat", "incense_burner", "offering_table", "temple_column", "gong", /* the Temple's by tools/blender/temple.py */
  "pit_bench", "pit_banner", "pit_trophies", "pit_brazier", "pit_drum"]; /* the Proving Pit's by tools/blender/pit.py */
var scLit = propDetail(new THREE.MeshLambertMaterial({ vertexColors: true })), scGlow = glowCap(new THREE.MeshBasicMaterial({ vertexColors: true }));
function scMerge(root) {
  var L = { lit: [], glow: [] }, out = {};
  root.updateMatrixWorld(true);
  root.traverse(function (o) {
    if (!o.isMesh) return;
    var m = o.material, glow = m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.01, c = (glow ? m.emissive : m.color).clone().convertLinearToSRGB();
    var g = o.geometry.clone(), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute("color", new THREE.BufferAttribute(a, 3));
    L[glow ? "glow" : "lit"].push({ geometry: g, matrixWorld: o.matrixWorld });
  });
  var I = new THREE.Matrix4();
  if (L.lit.length) out.lit = mergeInto(L.lit, I);
  if (L.glow.length) out.glow = mergeInto(L.glow, I);
  return out;
}
/* swap an instanced mesh's shape; keep = keep its material colour (the model's colours are greys to be tinted) */
function scInst(im, k, keep) {
  var S = SC[k]; if (!S || !S.lit || im.userData.sc) return;
  var g = S.lit.clone(); g.computeBoundingBox(); im.geometry.computeBoundingBox();
  var a = g.boundingBox, b = im.geometry.boundingBox, sa = new THREE.Vector3(), sb = new THREE.Vector3(), ca = new THREE.Vector3(), cb = new THREE.Vector3();
  a.getSize(sa); b.getSize(sb); a.getCenter(ca); b.getCenter(cb);
  g.translate(-ca.x, -ca.y, -ca.z); g.scale(sb.x / sa.x, sb.y / sa.y, sb.z / sa.z); g.translate(cb.x, cb.y, cb.z); g.computeBoundingSphere();
  var m = im.material.clone(); m.vertexColors = true; if (!keep) m.color.setRGB(1, 1, 1); m.needsUpdate = true;
  im.geometry = g; im.material = m; im.userData.sc = k;
}
function scAdd(g, S, mat) { if (S.lit) g.add(new THREE.Mesh(S.lit, mat || scLit)); if (S.glow) g.add(new THREE.Mesh(S.glow, scGlow)); }
function scStatic(g, k, olds, mat) {
  var S = SC[k]; if (!S || !olds || g.userData.sc) return;
  olds.forEach(function (o) { o.visible = false; }); scAdd(g, S, mat); g.userData.sc = k;
}
function scProp(g, k) { var S = SC[k]; if (!S) return false; scAdd(g, S); return true; }
function scPortal(o) { scStatic(o.g, "portal_stones", o.stones, new THREE.MeshLambertMaterial({ color: o.stoneCol, vertexColors: true })); }
function scApply(k) {
  var I = { door: imDoor, vent: imVent, mine: imMine, anvil: imAnvil, brazier: imBrazier, nest: imNest, lectern: imLectern, nugget: imNugget, gem: imGem }[k];
  if (I) scInst(I, k);
  if (k === "deck") scInst(imDeck, k, true);
  if (k === "deck_stone") scInst(imDeckS, k, true);
  if (k === "rail") scInst(imRail, k, true);
  if (k === "nugget") scInst(imNuggetDim, k, true);
  if (k === "hen") imHenS.geometry = SC.hen.lit;
  if (k === "piglet") imPigS.geometry = SC.piglet.lit;
  if (k === "mine") imMine.material.emissive.setHex(0x3a1000);
  if (k === "hearth") scStatic(heartG, k, heartG.userData.base);
  if (k === "rhearth") scStatic(rheartG, k, rheartG.userData.base);
  /* the altar's light sits right above it, so pale stone sides would go black: lift them a little */
  if (k === "altar") scStatic(altarG, k, altarG.userData.base, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x4a4436 }));
  if (k === "gate") scStatic(gateG, k, gateG.userData.base, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x2a2620 }));
  if (k === "portal_stones") portals.forEach(scPortal);
  if (k.indexOf("nest_") === 0) for (var nk in nests) { /* swap nests built before this model loaded */
    var ne = entById[nests[nk].id], og = nests[nk].g; if (!ne || og.userData.sc === (SC["nest_" + ne.type] ? "nest_" + ne.type : "nest_straw")) continue;
    var ng = buildNest(ne.type); ng.position.copy(og.position); ng.rotation.copy(og.rotation); ng.visible = og.visible; scene.remove(og); scene.add(ng); nests[nk].g = ng;
  }
  floorDirty = decorDirty = true;
}
function loadScModels(loader) {
  SC_FILES.forEach(function (k) {
    MODELS.total++;
    loader.load(MODEL_BASE + "sculta/" + k + ".glb", function (g) {
      try { SC[k] = scMerge(g.scene); scApply(k); } catch (e) { console.warn("model " + k + ": " + e.message); }
      MODELS.loaded++;
    }, undefined, function () { MODELS.loaded++; });
  });
}
/* PC: a centerpiece's modelled flame (a glowing, upright part under a flick node) becomes a shader flame. */
var cpFlameMat = null, CPF = [];
function cpFlames(root, key) {
  var bb = new THREE.Box3(), sz = new THREE.Vector3(), ce = new THREE.Vector3(), swap = [];
  root.traverse(function (o) {
    var a = CP_ANIM[o.name.replace(/_\d+$/, "")]; if (!a || a[0] !== "flick") return;
    o.children.forEach(function (c) {
      if (!c.isMesh || !c.material || !c.material.isMeshBasicMaterial) return;
      var col = c.material.color; if (col.r < 0.5 || col.r < col.b) return; /* flames are warm; green soul-light and teal stay as they are */
      c.geometry.computeBoundingBox(); bb.copy(c.geometry.boundingBox); bb.getSize(sz); bb.getCenter(ce);
      var w = Math.max(sz.x, sz.z), h = sz.y; /* the model is Y up here */
      CPF.push([key, o.name, +w.toFixed(3), +h.toFixed(3)]);
      if (h < 0.06 || h < w * 0.55) return; /* flat coals and embers keep their mesh */
      swap.push([o, c, ce.x, bb.min.y, ce.z, w, h]);
    });
  });
  swap.forEach(function (q) {
    var o = q[0], c = q[1]; c.visible = false;
    var f = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), cpFlameMat || (cpFlameMat = flameInstMat(true)), 1);
    var m4 = new THREE.Matrix4().compose(new THREE.Vector3(q[2], q[3], q[4]), new THREE.Quaternion(), new THREE.Vector3(q[5] * 0.62, q[6] * 0.95, q[5] * 0.62));
    f.setMatrixAt(0, m4); f.frustumCulled = false; f.userData.noCast = true; f.renderOrder = 5; o.add(f);
  });
}
function cpFromModel(g, M, r, tier, k) {
  var m = M.clone(true);
  m.scale.setScalar(k);
  m.traverse(function (o) {
    if (o === m) return;
    var nm = o.name.replace(/_\d+$/, ""); /* GLTFLoader renames repeated node names to name_1, name_2 ... */
    if (nm === "grand") o.visible = tier === 3;
    var a = CP_ANIM[nm];
    if (a && a[0] === "hoard") { centerAnims.push({ o: o, kind: "hoard", tiles: cpComp }); return; }
    if (a) centerAnims.push(a[0] === "bob" ? { o: o, kind: "bob", base: o.position.y } : a[0] === "flick" ? { o: o, kind: "flick", base: o.scale.y, ph: a[1] } : { o: o, kind: a[0], sp: a[1] });
  });
  g.add(m);
  var L = CP_LIGHT[r];
  if (L && L[tier === 3 ? 2 : 1]) cpLight(g.position.x, L[3] * k, g.position.z + (r === R_WORK ? 0.1 : 0), L[0], L[tier === 3 ? 2 : 1]);
}
var crLoading = false;
function loadCreatureModels(loader) {
  if (crLoading || !creatureModelsOn() || !THREE.GLTFLoader || !THREE.SkeletonUtils || location.protocol === "about:") return;
  crLoading = true;
  try { loader = loader || new THREE.GLTFLoader(); } catch (e) { return; }
  Object.keys(CREATURE_FILES).forEach(function (type) {
    var C = CREATURE_FILES[type]; MODELS.total++;
    loadEither(loader, MODEL_BASE + "creatures/", C, function (g) {
      try {
        sculptMat(g.scene, C.lit);
        MODELS.chars[type] = { scene: g.scene, anims: g.animations, scale: C.s, hide: {}, cfg: C, cr: true, type: type };
        swapModels();
      } catch (e) {}
      MODELS.loaded++;
    }, function () { MODELS.loaded++; });
  });
}
function buildCreatureModel(M) {
  var C = M.cfg, g = baseG(C.sh);
  var inner = THREE.SkeletonUtils.clone(M.scene);
  inner.scale.setScalar(M.scale);
  inner.traverse(function (o) { if (o.isMesh) o.frustumCulled = false; });
  g.add(inner);
  var still = !M.anims || !M.anims.length; /* an unrigged model: no mixer, so the game moves it like a classic model */
  var mixer = new THREE.AnimationMixer(inner), acts = {}, len = {};
  function add(key, name, once, copy) {
    var c = name && clipOf(M, name); if (!c) return;
    var a = mixer.clipAction(copy ? c.clone() : c);
    if (once) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    acts[key] = a; len[key] = c.duration;
  }
  add("idle", "Idle"); add("walk", C.walk);
  add("attack", "Attack", true); add("work", "Attack", false, true);
  add("lie", "Death", true); add("special", C.special, true);
  add("dig", C.dig); add("claim", C.claim); add("fortify", C.fortify); add("heal", C.heal, true);
  /* task loops (the owner's Meshy creatures): Training Ground, Library, Feastery, Temple and Den */
  add("train", "Train"); add("research", "Research"); add("eat", "Eat"); add("pray", "Pray"); add("sleep", "Sleep");
  (C.extra || []).forEach(function (n) { add("x_" + n, n, !(C.loop && C.loop.indexOf(n) >= 0)); });
  /* game attacks last about 0.35 s: speed the clip up so the blow lands inside that window */
  if (acts.attack) acts.attack.timeScale = Math.max(1, len.attack * 0.45 / 0.3);
  if (acts.special) acts.special.timeScale = Math.max(1, len.special / 1.2);
  if (C.carry) g.userData.carry = P(g, gSph, goldMat, 0.1, 0.09, 0.1, C.carry[0], C.carry[1], C.carry[2]);
  if (CR_GEAR[M.type]) inner.traverse(function (o) { if (o.isBone) o.userData.rest = [o.position.clone(), o.quaternion.clone(), o.scale.clone()]; }); /* the rest pose, for crGearAttach */
  g.userData.inner = inner; g.userData.type = M.type || ""; g.userData.model = true; g.userData.cr = true; g.userData.src = M; g.userData.mixer = still ? null : mixer; g.userData.acts = still ? null : acts; g.userData.len = len; g.userData.cur = "";
  if (!still && acts.idle) { acts.idle.play(); g.userData.cur = "idle"; }
  return g;
}
/* Held gear and task effects for the owner's Meshy creatures (December 2026). The owner asked for props that go with the
   animations and for effects such as the Ashdrake's fire breath.
   - Gear: KayKit's CC0 open spellbook, wand and sword (props/creature_gear.glb, pulled out of the chars/ GLBs by
     tools/rig/gear_extract.js, about 2.4k triangles in all), a code-built pickaxe, and while eating the Feastery's own hen or
     piglet (SC.hen / SC.piglet; the owner asked that they pick one up and eat that). CR_GEAR says which hand holds what and
     during which act (ud.cur). Each item hangs off a hand bone, turned so it sits right in the model's rest pose (r is
     the turn in the model's frame, facing +z), at the palm, s world units per native metre.
   - Effects: crFx emits particles from bones and gear tips at set points of the clips (drake fire, pick chips, embers...). Only
     near the camera, and fewer with Particles: Low. */
var GEAR = {}, gearLoading = false;
var CR_HANDS = { cinderwisp: ["Bone_023", "Bone_019"], gravewight: ["Bone_020", "Bone_025"], ashdrake: ["Bone_024", "Bone_024"] }; /* [right, left] for the numbered rigs */
var CR_GEAR = {
  scuttler: [{ g: "hpick", h: 0, on: ["dig"], s: 0.21, basis: [[0, -1, 0], [0, 0, 1]] }],
  gnarl: [{ g: "Spellbook_open", h: 1, on: ["research"], s: 0.42, r: [-1.1, 0, 0] }, { g: "food", h: 0, on: ["eat"], s: 1.1 }],
  cinderwisp: [{ g: "Spellbook_open", h: -1, on: ["research"], s: 0.34, at: [0, 0.42, 0.34], r: [-0.9, 0, 0], bob: 1 }, { g: "food", h: 0, on: ["eat"], s: 0.9 }],
  mothwitch: [{ g: "1H_Wand", h: 0, off: ["research", "eat", "pray", "sleep", "lie"], s: 0.4, r: [1.5708, 0, 0] }, { g: "Spellbook_open", h: 1, on: ["research"], s: 0.34, r: [-1.1, 0, 0] }, { g: "food", h: 0, on: ["eat"], s: 0.8 }],
  gravewight: [{ g: "Spellbook_open", h: -1, on: ["research"], s: 0.36, at: [0, 0.46, 0.38], r: [-0.9, 0, 0], bob: 1 }, { g: "food", h: 0, on: ["eat"], s: 0.9 }],
  cindermonk: [{ g: "Spellbook_open", h: 1, on: ["research"], s: 0.34, r: [-1.1, 0, 0] }, { g: "food", h: 0, on: ["eat"], s: 0.8 }],
  bonewarden: [{ g: "bsword", h: 0, off: ["sleep", "lie", "eat"], s: 0.34, r: [2.0, 0, 0] }, { g: "Spellbook_open", h: 1, on: ["research"], s: 0.36, r: [-1.1, 0, 0] }, { g: "food", h: 0, on: ["eat"], s: 0.9 }],
  /* heroes (the owner's Meshy heroes came without weapons): each aimed for its hold pose, forearm raised */
  lantern: [{ g: "hdagger", h: 0, off: ["lie"], s: 0.16, dir: [0, -1, 0.15] }, { g: "hlantern", h: 1, s: 0.13, r: [1.66, 0, 0] }], /* the owner: he always holds his lamp */
  sunblade: [{ g: "hsword", h: 0, off: ["lie"], s: 0.26, dir: [0, -1, 0.15] }, { g: "hshield", h: 1, off: ["lie"], s: 0.23, r: [1.5708, 1.5708, 0] }],
  fletcher: [{ g: "hcrossbow", h: 0, off: ["lie", "x_DrawKnife"], s: 0.21, r: [0, 0, -1.5708] }, { g: "hdagger", h: 0, on: ["x_DrawKnife"], s: 0.16, dir: [0, -1, 0.15] }],
  chantress: [{ g: "hstaff", h: 0, off: ["lie"], s: 0.5, r: [1.17, 0, 0] }],
  paladin: [{ g: "haxe", h: 0, off: ["lie"], s: 0.27, dir: [0.41, -0.24, 0.88] }],
  ashdrake: [{ g: "Spellbook_open", h: -1, on: ["research"], s: 0.5, at: [0, 0.03, 0.75], r: [0, 0, 0] }, { g: "food", h: 0, on: ["eat"], s: 1.3 }]
};
function gearPart(geo, col, x, y, z, rx, ry, rz, sx, sy, sz) {
  var g = geo.clone(), n = g.attributes.position.count, a = new Float32Array(n * 3), c = new THREE.Color(col);
  for (var i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return { geometry: g, matrixWorld: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(sx, sy, sz)) };
}
function pickaxeGeo() { /* grip at the origin, the haft up +y, the head across x with its point at +x */
  var W = 0x7a5232, Wd = 0x5a3a22, I = 0x9aa2ac, Id = 0x6a707a;
  return mergeInto([
    gearPart(gCylB, W, 0, -0.22, 0, 0, 0, 0, 0.04, 1.0, 0.04),
    gearPart(gCylB, Wd, 0, -0.26, 0, 0, 0, 0, 0.05, 0.12, 0.05),
    gearPart(gBoxC, Id, 0, 0.72, 0, 0, 0, 0, 0.13, 0.14, 0.11),
    gearPart(gConeB, I, 0.05, 0.72, 0, 0, 0, -1.45, 0.06, 0.5, 0.05),
    gearPart(gConeB, I, -0.05, 0.72, 0, 0, 0, 1.45, 0.06, 0.34, 0.05)
  ], new THREE.Matrix4());
}
function lanternGeo() { /* hangs from the grip at the origin: ring, cap, four posts, base; the glass is the glow part */
  var I = 0x3a3634, Id = 0x24201e, B = 0x8a6a3a;
  return { lit: mergeInto([
    gearPart(gTorus, I, 0, -0.02, 0, 0, 0, 0, 0.05, 0.05, 0.05),
    gearPart(gConeB, Id, 0, -0.14, 0, 0, 0, 0, 0.12, 0.08, 0.12),
    gearPart(gBoxC, I, 0.09, -0.27, 0.09, 0, 0, 0, 0.02, 0.22, 0.02), gearPart(gBoxC, I, -0.09, -0.27, 0.09, 0, 0, 0, 0.02, 0.22, 0.02),
    gearPart(gBoxC, I, 0.09, -0.27, -0.09, 0, 0, 0, 0.02, 0.22, 0.02), gearPart(gBoxC, I, -0.09, -0.27, -0.09, 0, 0, 0, 0.02, 0.22, 0.02),
    gearPart(gBoxC, B, 0, -0.4, 0, 0, 0, 0, 0.22, 0.04, 0.22)
  ], new THREE.Matrix4()), glow: mergeInto([gearPart(gBoxC, 0xfff0b0, 0, -0.27, 0, 0, 0, 0, 0.15, 0.2, 0.15)], new THREE.Matrix4()) };
}
function loadGear(loader) {
  if (gearLoading || !THREE.GLTFLoader || location.protocol === "about:") return;
  gearLoading = true;
  try { loader = loader || new THREE.GLTFLoader(); } catch (e) { return; }
  var halo = new THREE.SpriteMaterial({ map: glowTex, color: 0xffd890, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.7 });
  GEAR.pick = { geo: pickaxeGeo(), mat: scLit, tip: [0.5, 0.68, 0] };
  var lg = lanternGeo(); GEAR.lantern = { geo: lg.lit, glow: lg.glow, mat: scLit, tip: [0, -0.27, 0], halo: halo, hs: 0.9 };
  /* the owner's weapon models (props/hero_gear.glb, tools/rig/weapon_pack): each normalised to about 1.9 tall round its middle.
     HG gives the grip (moved to the origin), a turn so the business end points +y like the KayKit items, and the tip after that. */
  var HG = { pick: [[0, -0.6, 0], 0, [0.7, 1.4, 0]], axe: [[0, -0.55, 0], 0, [0, 1.35, 0]], staff: [[0, -0.15, 0], 0, [0, 1.0, 0]],
    sword: [[0, 0.62, 0], "z", [0, 1.5, 0]], dagger: [[0, 0.6, 0], "z", [0, 1.5, 0]], crossbow: [[0.45, -0.25, 0], "y", [1.4, 0.3, 0]],
    shield: [[0, 0, -0.1], 0, [0, 0, 0.25]], lantern: [[0, 0.9, 0], 0, [0, -0.9, 0]] };
  MODELS.total++;
  function takeGear(g) {
      g.scene.traverse(function (o) {
        var H = o.isMesh && HG[o.name]; if (!H || GEAR["h" + o.name]) return;
        var m = o.material; if (m.map) { m.map.encoding = THREE.LinearEncoding; m.map.needsUpdate = true; }
        var mat = new THREE.MeshLambertMaterial({ map: m.map || null, emissiveMap: m.map || null, emissive: o.name === "lantern" || o.name === "staff" ? 0x5a4a38 : 0x2a2420 }); detailMat(mat, m, 0.75);
        var geo = o.geometry.clone(); geo.translate(-H[0][0], -H[0][1], -H[0][2]);
        if (H[1] === "z") geo.rotateZ(Math.PI); else if (H[1] === "y") geo.rotateY(Math.PI);
        GEAR["h" + o.name] = { geo: geo, mat: mat, tip: H[2] };
        if (o.name === "lantern") { GEAR.hlantern.halo = halo; GEAR.hlantern.hs = 2.2; }
      });
  }
  /* the detailed sword, staff and dagger first (6k triangles, 1K maps); the older file fills in the rest */
  function base() { loader.load(MODEL_BASE + "props/hero_gear.glb", function (g) { try { takeGear(g); } catch (e) {} MODELS.loaded++; }, undefined, function () { /* no file: fall back to the built-in pickaxe and lantern and the KayKit weapons */
    GEAR.hpick = GEAR.pick; GEAR.hlantern = GEAR.lantern; MODELS.loaded++;
    ["2H_Axe:haxe", "2H_Staff:hstaff", "1H_Sword:hsword", "Knife:hdagger", "1H_Crossbow:hcrossbow", "Round_Shield:hshield"].forEach(function (p) { var q = p.split(":"); var t = setInterval(function () { if (GEAR[q[0]]) { GEAR[q[1]] = GEAR[q[0]]; clearInterval(t); } }, 500); });
  }); }
  loader.load(MODEL_BASE + "props/hero_gear_pc.glb", function (g) { try { takeGear(g); } catch (e) {} base(); }, undefined, base);
  /* the Bonewarden's own sword (tools/blender/bone_sword.py), its runes glowing; the KayKit sword stands in if it fails */
  MODELS.total++;
  loader.load(MODEL_BASE + "props/bone_sword.glb", function (g) {
    g.scene.traverse(function (o) {
      if (!o.isMesh) return; var m = o.material, mat;
      [m.map, m.emissiveMap].forEach(function (t) { if (t) { t.encoding = THREE.LinearEncoding; t.needsUpdate = true; } });
      mat = new THREE.MeshLambertMaterial({ map: m.map, emissiveMap: m.emissiveMap, emissive: 0xffffff }); mat.color.setScalar(1.15); detailMat(mat, m, 0.7);
      GEAR.bsword = { geo: o.geometry, mat: mat, tip: [0, 1.6, 0] };
    });
    MODELS.loaded++;
  }, undefined, function () { MODELS.loaded++; var t = setInterval(function () { if (GEAR["1H_Sword"]) { GEAR.bsword = GEAR["1H_Sword"]; clearInterval(t); } }, 500); });
  MODELS.total++;
  loader.load(MODEL_BASE + "props/creature_gear.glb", function (g) {
    try {
      var mats = {};
      g.scene.traverse(function (o) {
        if (!o.isMesh) return;
        var m = o.material, k = m.map ? m.map.uuid : m.uuid;
        if (m.map) { m.map.encoding = THREE.LinearEncoding; m.map.needsUpdate = true; } /* the authored palette colours, as for the other models */
        if (!mats[k]) { mats[k] = new THREE.MeshLambertMaterial({ map: m.map || null, emissiveMap: m.map || null, emissive: 0x1a1612 }); mats[k].color.setScalar(0.85); }
        GEAR[o.name] = { geo: o.geometry, mat: mats[k], tip: ({ "1H_Wand": [0, 0.7, 0], "1H_Sword": [0, 1.3, 0], "2H_Staff": [0, 1.15, 0], "2H_Axe": [0, 1.0, 0], "Knife": [0, 0.9, 0], "1H_Crossbow": [0.8, 0, 0], "Round_Shield": [0, 0, 0.3] })[o.name] || [0, 0.12, 0] };
      });
    } catch (e) {}
    MODELS.loaded++;
  }, undefined, function () { MODELS.loaded++; });
}
var _gv = new THREE.Vector3(), _gv2 = new THREE.Vector3(), _gq = new THREE.Quaternion(), _gq2 = new THREE.Quaternion(), _gs = new THREE.Vector3();
function crBone(inner, type, side) {
  var nm = CR_HANDS[type], want = nm ? nm[side] : null, re = side ? /LeftHand$/ : /RightHand$/, out = null;
  inner.traverse(function (o) { if (!out && o.isBone && (want ? o.name === want : re.test(o.name))) out = o; });
  return out;
}
/* the palm: between the hand bone and its fingers (or a little past the end of a numbered rig's last arm bone) */
function crPalm(b, out) {
  b.getWorldPosition(out);
  var n = 0, c = new THREE.Vector3();
  b.children.forEach(function (k) { if (k.isBone) { k.getWorldPosition(_gv2); c.add(_gv2); n++; } });
  if (n) return out.lerp(c.multiplyScalar(1 / n), 0.55);
  if (b.parent && b.parent.isBone) { b.parent.getWorldPosition(_gv2); out.add(_gv2.subVectors(out, _gv2).multiplyScalar(0.35)); }
  return out;
}
/* the middle of the skin the hand bone moves (weight 0.5 or more), in the rest pose: the hand bones of these rigs sit at the
   wrist with no finger bones under them, so this is the only good way to find the palm */
function crHandMid(inner, bone, out) {
  var n = 0, v = new THREE.Vector3(); out.set(0, 0, 0);
  inner.traverse(function (o) {
    if (!o.isSkinnedMesh) return;
    var bi = o.skeleton.bones.indexOf(bone); if (bi < 0) return;
    var g = o.geometry, P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
    for (var i = 0; i < P.count; i++) {
      var w = (SI.getX(i) === bi ? SW.getX(i) : 0) + (SI.getY(i) === bi ? SW.getY(i) : 0) + (SI.getZ(i) === bi ? SW.getZ(i) : 0) + (SI.getW(i) === bi ? SW.getW(i) : 0);
      if (w < 0.5) continue;
      o.getVertexPosition(i, v); o.localToWorld(v); /* r187: a SkinnedMesh already applies its bones in getVertexPosition; applying them again threw every held item 40 tiles away */ out.add(v); n++; /* skinned as the GPU does in the current (rest) pose */
    }
  });
  return n > 8 ? out.multiplyScalar(1 / n) : null;
}
function crGearAttach(ud, g) {
  var L = CR_GEAR[ud.type]; if (!L || !ud.inner) return false;
  for (var i = 0; i < L.length; i++) if (L[i].g !== "food" && !GEAR[L[i].g]) return false;
  /* measure in the rest pose, with the unit's group at the origin */
  var sv = g.scale.clone(), pv = g.position.clone(), rv = g.rotation.clone(), mx = ud.mixer;
  g.scale.set(1, 1, 1); g.position.set(0, 0, 0); g.rotation.set(0, 0, 0);
  if (mx) mx.stopAllAction();
  ud.inner.traverse(function (o) { var r = o.isBone && o.userData.rest; if (r) { o.position.copy(r[0]); o.quaternion.copy(r[1]); o.scale.copy(r[2]); } });
  g.updateMatrixWorld(true);
  ud.gear = [];
  L.forEach(function (it) {
    var holder = new THREE.Object3D(), bone = it.h >= 0 ? crBone(ud.inner, ud.type, it.h) : null;
    if (it.h >= 0 && !bone) return;
    var parent = bone || g;
    parent.updateMatrixWorld(true);
    if (bone) { if (!crHandMid(ud.inner, bone, _gv)) crPalm(bone, _gv); } else _gv.set(it.at[0], it.at[1], it.at[2]);
    parent.getWorldScale(_gs); parent.getWorldQuaternion(_gq);
    holder.position.copy(bone ? bone.worldToLocal(_gv.clone()) : _gv);
    if (it.basis) { var bx = new THREE.Vector3().fromArray(it.basis[0]).normalize(), by = new THREE.Vector3().fromArray(it.basis[1]).normalize(); _gq2.setFromRotationMatrix(new THREE.Matrix4().makeBasis(bx, by, new THREE.Vector3().crossVectors(bx, by))); }
    else if (it.dir) _gq2.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(it.dir[0], it.dir[1], it.dir[2]).normalize());
    else _gq2.setFromEuler(new THREE.Euler(it.r ? it.r[0] : 0, it.r ? it.r[1] : 0, it.r ? it.r[2] : 0));
    holder.quaternion.copy(_gq.clone().invert().multiply(_gq2));
    holder.scale.setScalar(it.s / _gs.x);
    holder.visible = false;
    parent.add(holder);
    var rec = { it: it, o: holder, mesh: null, k: "", y0: holder.position.y };
    if (it.g !== "food") {
      var G = GEAR[it.g]; rec.mesh = new THREE.Mesh(G.geo, G.mat); rec.mesh.frustumCulled = false; holder.add(rec.mesh); rec.tip = G.tip;
      if (G.glow) { var gm = new THREE.Mesh(G.glow, scGlow); gm.frustumCulled = false; holder.add(gm); }
      if (G.halo) { var sp = new THREE.Sprite(G.halo); sp.scale.set(G.hs, G.hs, 1); sp.position.set(G.tip[0], G.tip[1], G.tip[2]); holder.add(sp); }
    }
    ud.gear.push(rec);
  });
  g.scale.copy(sv); g.position.copy(pv); g.rotation.copy(rv);
  if (mx && ud.cur && ud.acts[ud.cur]) { ud.acts[ud.cur].reset().play(); mx.update(0); }
  return true;
}
function crGearTick(e, ud, m, t) {
  if (!ud.gear) { if (ud.gearTry > t || !CR_GEAR[ud.type]) return; ud.gearTry = t + 1; if (!crGearAttach(ud, m)) return; }
  for (var i = 0; i < ud.gear.length; i++) {
    var r = ud.gear[i], it = r.it, vis = it.on ? it.on.indexOf(ud.cur) >= 0 : !(it.off && it.off.indexOf(ud.cur) >= 0);
    if (vis && it.g === "food") { /* the hen or piglet it took from the Feastery */
      var k = e.food ? "piglet" : "hen", S = SC[k];
      if (!S || !S.lit) vis = false;
      else if (r.k !== k) { if (r.mesh) r.o.remove(r.mesh); r.mesh = new THREE.Mesh(S.lit, scLit); r.mesh.frustumCulled = false; r.mesh.rotation.set(-1.2, 0, 0.3); r.mesh.position.set(0, -0.1, 0.05); r.o.add(r.mesh); r.k = k; r.tip = [0, 0.15, 0.1]; }
    }
    r.o.visible = vis;
    if (vis && it.bob) r.o.position.y = r.y0 + Math.sin(t * 2 + e.id) * 0.03;
  }
}
function gearTip(ud, name, out) {
  if (!ud.gear) return null;
  for (var i = 0; i < ud.gear.length; i++) { var r = ud.gear[i]; if ((r.it.g === name || (name === "food" && r.it.g === "food")) && r.o.visible && r.mesh) { out.set(r.tip[0], r.tip[1], r.tip[2]); return r.o.localToWorld(out); } }
  return null;
}
/* a soft glowing particle with its own velocity (creature effects): grav < 0 rises, grow > 0 swells as it flies (fire); it fades
   out over its life. Its own pool of additive sprites, so fire reads as fire rather than the blocky debris of burst(). */
var sparkPool = [], sparks = [];
function spark(x, y, z, vx, vy, vz, color, life, size, grav, grow) {
  var m = sparkPool.pop();
  if (!m) { if (sparks.length >= 140) return; m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); scene.add(m); }
  m.material.color.setHex(color); m.material.opacity = 1; m.visible = true; m.position.set(x, y, z);
  var sz = size * 3.2; m.scale.set(sz, sz, 1);
  sparks.push({ m: m, vx: vx, vy: vy, vz: vz, life: life, l0: life, g: grav, gr: grow || 0, s: sz });
}
function updateSparks(dt) {
  for (var i = sparks.length - 1; i >= 0; i--) {
    var p = sparks[i];
    p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt; p.vy -= p.g * dt; p.life -= dt;
    if (p.gr) { p.s *= 1 + p.gr * dt; p.m.scale.set(p.s, p.s, 1); }
    p.m.material.opacity = Math.min(1, p.life / p.l0 * 2.2);
    if (p.life <= 0 || p.m.position.y < 0) { p.m.visible = false; sparkPool.push(p.m); sparks.splice(i, 1); }
  }
}
var _fx = new THREE.Vector3(), _fx2 = new THREE.Vector3();
function crBoneOf(ud, key) {
  ud.fxB = ud.fxB || {};
  if (ud.fxB[key] === undefined) {
    var b = null, re = key === "head" ? /Head$/ : key === "hips" ? /Hips$/ : null, nm = { ashdrake: { head: "Bone_024", hips: "Bone_000" }, cinderwisp: { head: "Bone_016", hips: "Bone_000" }, gravewight: { head: "Bone_017", hips: "Bone_000" } }[ud.type];
    if (key === "r" || key === "l") b = crBone(ud.inner, ud.type, key === "l" ? 1 : 0);
    else ud.inner.traverse(function (o) { if (!b && o.isBone && (nm ? o.name === nm[key] : re.test(o.name))) b = o; });
    ud.fxB[key] = b;
  }
  var bn = ud.fxB[key]; if (!bn) return null;
  return key === "r" || key === "l" ? crPalm(bn, _fx) : bn.getWorldPosition(_fx);
}
function crFx(e, ud, dt, t) {
  if (!ud.inner || paused || dt <= 0 || overlayOpen()) return;
  if (Math.hypot(e.x - cam.tx, e.z - cam.tz) > 15 || (foreign(e) && !visNow(e))) return;
  var a = ud.acts[ud.cur], ph = a ? (a.time / a.getClip().duration) % 1 : 0, prev = ud.fxPh === undefined ? ph : ud.fxPh, cur = ud.cur;
  if (ud.fxAct !== cur) prev = ph;
  ud.fxPh = ph; ud.fxAct = cur;
  function cross(f) { return prev < ph ? (prev < f && ph >= f) : (prev > ph && (prev < f || ph >= f)); }
  ud.fxT = (ud.fxT || 0) - dt;
  var tick = ud.fxT <= 0, lo = reduceMotion, hx = Math.sin(e.heading), hz = Math.cos(e.heading), p, i, sc = (UT[e.type].scale || 1);
  if (tick) ud.fxT = lo ? 0.12 : 0.05;
  switch (ud.type) {
    case "ashdrake":
      if ((cur === "special" && ph > 0.33 && ph < 0.86) || (cur === "attack" && ph > 0.25 && ph < 0.6)) {
        if ((p = crBoneOf(ud, "head"))) {
          var n = lo ? 1 : cur === "special" ? 4 : 1, sp = cur === "special" ? 4.6 : 2.6;
          for (i = 0; i < n; i++) {
            var jx = (Math.random() - 0.5) * 1.1, jz = (Math.random() - 0.5) * 1.1, r0 = Math.random();
            spark(p.x + hx * 0.2 * sc, p.y - 0.04, p.z + hz * 0.2 * sc, hx * sp + jx - hz * jx * 0.4, -0.5 + Math.random() * 0.9, hz * sp + jz + hx * jz * 0.4,
              r0 < 0.35 ? 0xffe08a : r0 < 0.7 ? 0xffa030 : 0xff4a10, 0.3 + Math.random() * 0.22, 0.025 + Math.random() * 0.03, -1.5, 3.6);
          }
        }
      } else if (cur === "idle" && tick && Math.random() < 0.06 && (p = crBoneOf(ud, "head"))) spark(p.x + hx * 0.12, p.y, p.z + hz * 0.12, hx * 0.2, 0.5, hz * 0.2, 0x6a5a50, 1.1, 0.035, -0.2, 1.2); /* a curl of smoke */
      if (cur === "eat" && tick && Math.random() < 0.2 && (p = crBoneOf(ud, "head"))) spark(p.x, p.y, p.z, (Math.random() - 0.5), 1.2, (Math.random() - 0.5), e.food ? 0xf0a8a0 : 0xf4f0e6, 0.5, 0.03, 5);
      break;
    case "scuttler":
      if (cur === "dig" && cross(0.7) && gearTip(ud, "hpick", _fx2)) { for (i = 0; i < (lo ? 2 : 6); i++) spark(_fx2.x, _fx2.y, _fx2.z, (Math.random() - 0.5) * 2.2, 0.8 + Math.random() * 1.6, (Math.random() - 0.5) * 2.2, i % 3 ? 0x8a7c6c : 0xffc060, 0.45, 0.03 + Math.random() * 0.02, 7); }
      if (cur === "fortify" && (cross(0.25) || cross(0.75)) && (p = crBoneOf(ud, cross(0.25) ? "r" : "l"))) burst(p.x, p.y, p.z, lo ? 1 : 3, 0xa89a88, 0.8);
      if (cur === "claim" && tick && Math.random() < 0.25 && (p = crBoneOf(ud, Math.random() < 0.5 ? "r" : "l"))) spark(p.x, p.y, p.z, 0, 0.6, 0, 0xff8a2a, 0.6, 0.025, -0.5);
      break;
    case "gnarl":
      if (cur === "special" && cross(0.62)) { shock(e.x + hx * 0.4, e.z + hz * 0.4, 0xb8a070, 1.6, 0.5); burst(e.x + hx * 0.4, 0.1, e.z + hz * 0.4, lo ? 4 : 14, 0x9a8a70, 2.2); }
      break;
    case "cinderwisp":
      if (tick && Math.random() < 0.35 && (p = crBoneOf(ud, "hips"))) spark(p.x + (Math.random() - 0.5) * 0.15, p.y - 0.05, p.z + (Math.random() - 0.5) * 0.15, 0, 0.5 + Math.random() * 0.4, 0, Math.random() < 0.5 ? 0xff8a2a : 0xffc04a, 0.6, 0.025, -0.4); /* embers trail off it */
      if ((cur === "special" && ph > 0.42 && ph < 0.8) || (cur === "attack" && ph > 0.3 && ph < 0.6)) for (var s2 = 0; s2 < 2; s2++) if ((p = crBoneOf(ud, s2 ? "l" : "r")) && (tick || cur === "special")) spark(p.x, p.y, p.z, hx * 2.4 + (Math.random() - 0.5), 0.4 + Math.random() * 0.6, hz * 2.4 + (Math.random() - 0.5), Math.random() < 0.5 ? 0xff8a2a : 0xffe08a, 0.3, 0.04, -1, 2.5);
      break;
    case "mothwitch":
      if ((cur === "special" || (cur === "attack" && ph > 0.3)) && tick) { if (gearTip(ud, "1H_Wand", _fx2) || (p = crBoneOf(ud, "r"))) { var q = ud.gear && _fx2.lengthSq() ? _fx2 : _fx; for (i = 0; i < 2; i++) spark(q.x, q.y, q.z, hx * 1.2 + (Math.random() - 0.5) * 1.4, 0.3 + Math.random() * 0.6, hz * 1.2 + (Math.random() - 0.5) * 1.4, Math.random() < 0.5 ? 0xc8a8ff : 0xf0e0ff, 0.7, 0.025, 0.4); } }
      else if (cur !== "sleep" && tick && Math.random() < 0.05 && gearTip(ud, "1H_Wand", _fx2)) spark(_fx2.x, _fx2.y, _fx2.z, 0, 0.3, 0, 0xe0d0ff, 0.6, 0.02, -0.1);
      break;
    case "gravewight":
      if (cur === "special" && ph > 0.28 && ph < 0.82 && tick) for (i = 0; i < 2; i++) { var fx = e.x + hx * (0.9 + Math.random() * 0.5) + (Math.random() - 0.5) * 0.5, fz = e.z + hz * (0.9 + Math.random() * 0.5) + (Math.random() - 0.5) * 0.5; spark(fx, 0.5 + Math.random() * 0.4, fz, -hx * 2.2, 0.2, -hz * 2.2, Math.random() < 0.5 ? 0x7fffa0 : 0xc0ffd0, 0.45, 0.035, -0.3); } /* souls pulled in */
      else if (tick && Math.random() < 0.08 && (p = crBoneOf(ud, Math.random() < 0.5 ? "r" : "l"))) spark(p.x, p.y, p.z, 0, -0.2, 0, 0x7fffa0, 0.8, 0.02, -0.3);
      break;
    case "cindermonk":
      if ((cur === "pray" || (cur === "special" && ph > 0.3 && ph < 0.82)) && tick && Math.random() < (cur === "pray" ? 0.45 : 1)) {
        var pr = crBoneOf(ud, "r"); if (pr) { _fx2.copy(pr); var pl = crBoneOf(ud, "l"); if (pl) _fx2.lerp(pl, 0.5); }
        if (pr) spark(_fx2.x + (Math.random() - 0.5) * 0.05, _fx2.y + 0.04, _fx2.z + (Math.random() - 0.5) * 0.05, (Math.random() - 0.5) * 0.3, 0.7 + Math.random() * 0.5, (Math.random() - 0.5) * 0.3, Math.random() < 0.5 ? 0xffc060 : 0xff7a2a, 0.45, 0.035, -0.6, 1.5);
      }
      break;
    case "lantern":
      if (cur === "special" && ph > 0.25 && ph < 0.8 && tick && gearTip(ud, "hlantern", _fx2)) spark(_fx2.x, _fx2.y, _fx2.z, (Math.random() - 0.5) * 0.4, 0.7, (Math.random() - 0.5) * 0.4, 0xd8d0c8, 0.9, 0.04, -0.3, 1.4); /* steam off the doused floor */
      break;
    case "sunblade":
      if ((cur === "special" && ph > 0.3 && ph < 0.62) && gearTip(ud, "hsword", _fx2)) spark(_fx2.x, _fx2.y, _fx2.z, 0, 0.2, 0, Math.random() < 0.5 ? 0xffe08a : 0xfff4c8, 0.35, 0.04, 0, 0.5);
      if (cur === "special" && cross(0.57)) { shock(e.x + hx * 0.5, e.z + hz * 0.5, 0xffd070, 1.3, 0.45); burst(e.x + hx * 0.5, 0.1, e.z + hz * 0.5, lo ? 3 : 8, 0xffe08a, 1.8); }
      if (cur === "x_ShieldBash" && cross(0.4) && gearTip(ud, "hshield", _fx2)) for (i = 0; i < (lo ? 2 : 6); i++) spark(_fx2.x, _fx2.y, _fx2.z, hx * 1.5 + (Math.random() - 0.5) * 2, Math.random() * 1.5, hz * 1.5 + (Math.random() - 0.5) * 2, 0xffd070, 0.3, 0.025, 5);
      break;
    case "chantress":
      if (((cur === "special" && ph > 0.3 && ph < 0.88) || cur === "x_PraiseLight") && tick && gearTip(ud, "hstaff", _fx2)) for (i = 0; i < 2; i++) spark(_fx2.x, _fx2.y, _fx2.z, (Math.random() - 0.5) * 0.8, 1 + Math.random(), (Math.random() - 0.5) * 0.8, Math.random() < 0.5 ? 0xffe08a : 0xfff4c8, 0.7, 0.035, 0, 0.6);
      else if (cur === "heal" && ph > 0.2 && ph < 0.82 && tick && (p = crBoneOf(ud, "l"))) spark(p.x, p.y, p.z, hx * 1.4 + (Math.random() - 0.5) * 0.5, 0.2, hz * 1.4 + (Math.random() - 0.5) * 0.5, 0xfff0a0, 0.6, 0.035, -0.2);
      else if (cur === "x_SunWard" && tick) { var aw = Math.random() * 6.283; spark(e.x + Math.sin(aw) * 0.7, 0.15, e.z + Math.cos(aw) * 0.7, 0, 0.9, 0, 0xffe08a, 0.8, 0.035, 0); }
      else if (tick && Math.random() < 0.06 && gearTip(ud, "hstaff", _fx2)) spark(_fx2.x, _fx2.y, _fx2.z, 0, 0.3, 0, 0xfff0b0, 0.6, 0.025, -0.1);
      break;
    case "paladin":
      if (cur === "x_Whirlwind" && tick && Math.random() < 0.6) { var aw2 = Math.random() * 6.283; spark(e.x + Math.sin(aw2) * 0.5, 0.06, e.z + Math.cos(aw2) * 0.5, Math.cos(aw2) * 1.5, 0.4, -Math.sin(aw2) * 1.5, 0xb8a888, 0.5, 0.04, 0.5, 1); }
      if (cur === "x_WarCry" && cross(0.3)) shock(e.x, e.z, 0xffd070, 2, 0.6);
      if (cur === "special" && ph > 0.38 && ph < 0.62 && gearTip(ud, "haxe", _fx2)) spark(_fx2.x, _fx2.y, _fx2.z, 0, 0.1, 0, Math.random() < 0.5 ? 0xffd070 : 0xfff4c8, 0.3, 0.05, 0, 0.6);
      break;
    case "bonewarden":
      if (cur === "special" && tick) { var an = t * 6 + e.id; spark(e.x + Math.sin(an) * 0.45, 0.25 + ph * 0.6, e.z + Math.cos(an) * 0.45, 0, 0.4, 0, 0xe6dfcc, 0.4, 0.03, -0.2); }
      break;
  }
  if (cur === "eat" && ud.type !== "ashdrake" && tick && Math.random() < 0.18 && gearTip(ud, "food", _fx2)) spark(_fx2.x, _fx2.y, _fx2.z, (Math.random() - 0.5) * 0.8, 0.6, (Math.random() - 0.5) * 0.8, e.food ? 0xf0a8a0 : 0xf4f0e6, 0.5, 0.025, 5); /* crumbs and feathers */
  if (cur === "research" && tick && Math.random() < 0.07 && gearTip(ud, "Spellbook_open", _fx2)) spark(_fx2.x + (Math.random() - 0.5) * 0.1, _fx2.y + 0.05, _fx2.z + (Math.random() - 0.5) * 0.1, 0, 0.35, 0, Math.random() < 0.5 ? 0xffd88a : 0xb98cff, 0.9, 0.02, -0.1); /* glinting letters */
}
function clipOf(M, name) { return THREE.AnimationClip.findByName(M.anims, name); }
function buildFromModel(type) {
  var M = MODELS.chars[type]; if (!M) return null;
  if (M.cr) { if (!M.hero && !creatureModelsOn()) return null; try { return buildCreatureModel(M); } catch (e) { return null; } }
  try {
    var g = new THREE.Group();
    P(g, gPlane, shadowMat, 0.7, 1, 0.7, 0, 0.014, 0);
    var inner = THREE.SkeletonUtils.clone(M.scene);
    inner.scale.setScalar(M.scale);
    inner.traverse(function (o) { if (o.isMesh || o.isSkinnedMesh) { o.frustumCulled = false; if (M.hide[o.name]) o.visible = false; } });
    g.add(inner);
    var mixer = new THREE.AnimationMixer(inner), acts = {};
    [["idle", "Idle"], ["walk", "Walking_A"], ["attack", M.cfg.attack], ["lie", "Lie_Idle"], ["work", "1H_Melee_Attack_Chop"]].forEach(function (a) {
      var c = clipOf(M, a[1]); if (c) acts[a[0]] = mixer.clipAction(c);
    });
    if (M.cfg.lantern) {
      var w = grp(g, 0.22, 0.3, 0.1);
      P(w, gCylB, lam(0x5a4632), 0.015, 0.8, 0.015);
      P(w, gBoxC, bas(0xdff4ff), 0.08, 0.1, 0.08, 0, 0.66, 0.04);
    }
    g.userData = { model: true, src: M, mixer: mixer, acts: acts, cur: "" };
    if (acts.idle) { acts.idle.play(); g.userData.cur = "idle"; }
    return g;
  } catch (e) { return null; }
}
function swapModels() {
  ents.forEach(function (e) {
    if (e.dead || !e.mesh) return;
    var M = MODELS.chars[e.type], has = !!e.mesh.userData.model, nm;
    if (M && M.cr && !M.hero && has && !creatureModelsOn()) nm = makeUnit(e.type); /* back to the built-in model */
    else if (!M || (has && e.mesh.userData.src === M)) return;
    else nm = buildFromModel(e.type);
    if (!nm) return;
    nm.scale.copy(e.mesh.scale);
    nm.position.copy(e.mesh.position); nm.rotation.y = e.mesh.rotation.y; nm.visible = e.mesh.visible;
    scene.remove(e.mesh); scene.add(nm); e.mesh = nm;
    if (e.converted) P(e.mesh, gTorus, bas(0xff7a2f, true), 0.32, 0.32, 0.32, 0, 0.04, 0, Math.PI / 2);
  });
}
/* Blend times: lying down and getting up take longest, a blow lands fast, everything else eases in. Loops start
   at a random point so a room full of the same creature doesn't move in step. */
var ACT_FADE = { attack: 0.1, special: 0.14, heal: 0.14, lie: 0.45, sleep: 0.7 };
function playAct(ud, name) {
  if (ud.cur === name || !ud.acts[name]) return;
  var next = ud.acts[name], prev = ud.acts[ud.cur], from = ud.cur;
  next.reset();
  if (next.loop !== THREE.LoopOnce) next.time = Math.random() * next.getClip().duration;
  next.play();
  if (prev) prev.crossFadeTo(next, ACT_FADE[name] || (from === "sleep" || from === "lie" ? 0.6 : from === "attack" || from === "special" ? 0.22 : 0.3), false);
  ud.cur = name;
}

/* walls */
var fogHalfMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.62, depthWrite: false });
var imFogHalf = inst(gBox, fogHalfMat, N, false);
var sightLv = new Uint8Array(N), fogB = new Float32Array(N), fogV = new Float32Array(N);
function computeSight() {
  sightLv.fill(0); fogB.fill(1); if (!cfg.fog) { fogData.fill(255); fogTex.needsUpdate = true; return; }
  var q = [], n, x, y, d;
  for (n = 0; n < N; n++) {
    if (tiles[n] === T_BED || openT(tiles[n]) || !explored[n]) continue;
    sightLv[n] = 2; q.push(n, fort[n] || tiles[n] === T_HWALL ? 3 : 1);
  }
  for (var i = 0; i < q.length; i += 2) {
    var c = q[i], b = q[i + 1]; x = c % W; y = (c / W) | 0;
    for (d = 0; d < 4; d++) {
      var nx = x + DIRS[d][0], ny = y + DIRS[d][1]; if (!inb(nx, ny)) continue; var m = ny * W + nx;
      if (openT(tiles[m]) || tiles[m] === T_BED) continue;
      var lv = b >= 2 ? 2 : 1, nb = b - 2;
      if (lv > sightLv[m]) { sightLv[m] = lv; if (nb > 0) q.push(m, nb); }
    }
  }
  for (n = 0; n < N; n++) { var tt = tiles[n]; fogV[n] = tt === T_BED ? 0.5 : openT(tt) ? (explored[n] ? 1 : 0) : sightLv[n] === 2 ? 1 : sightLv[n] === 1 ? 0.4 : 0; }
  for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
    n = y * W + x; var sum = fogV[n] * 4, w = 4;
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; var ax = x + dx, ay = y + dy; if (!inb(ax, ay)) continue; var wt = dx && dy ? 0.7 : 1; sum += fogV[ay * W + ax] * wt; w += wt; }
    fogB[n] = Math.min(fogV[n], Math.pow(sum / w, 1.3) * 1.08);
  }
  for (n = 0; n < N; n++) { var fv2 = openT(tiles[n]) ? fogB[n] : Math.min(1, fogV[n] * 0.85 + fogB[n] * 0.15); fogData[n * 4] = Math.round(Math.max(0, Math.min(1, fv2)) * 255); }
  fogTex.needsUpdate = true;
}
function rebuildWalls() {
  computeSight(); var cfh = 0;
  var cr = 0, crt = 0, cb = 0, cbed = 0, cn = 0, cg = 0, cm = 0, cfo = 0, cnd = 0, cfr = 0, crb = 0, ccap = 0, cown = 0, k;
  function wallCap(x, y, n, h, who, col) {
    put(imCap, ccap, x + 0.5, h, y + 0.5, 1, 0.07, 1); var cv = 0.92; if (mark[n]) tint(imCap, ccap, 1.6, 1.1, 0.6); else tint(imCap, ccap, cv, cv, cv); ccap++;
    for (var d = 0; d < 4; d++) {
      var nx = x + DIRS[d][0], ny = y + DIRS[d][1]; if (!inb(nx, ny)) continue;
      var m = ny * W + nx; if (tiles[m] !== T_FLOOR || owner[m] !== who) continue;
      var along = DIRS[d][1] !== 0;
      put(imOwn, cown, x + 0.5 + DIRS[d][0] * 0.47, h + 0.004, y + 0.5 + DIRS[d][1] * 0.47, along ? 1.0 : 0.07, 0.07, along ? 0.07 : 1.0);
      tint(imOwn, cown, col[0], col[1], col[2]); cown++;
    }
  }
  for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
    var n = y * W + x, t = tiles[n], cx = x + 0.5, cz = y + 0.5;
    fogMul = 1;
    var hidden = cfg.fog && t !== T_BED && (openT(t) ? !explored[n] : !sightLv[n]);
    if (hidden && (struct[n] === S_PORTAL || struct[n] === S_RPORTAL)) { put(imFogHalf, cfh++, cx, 0, cz, 1.004, WALL_H + 0.1, 1.004); hidden = false; }
    if (hidden) { if (mark[n] && impDiggable(t)) put(imMark, cm++, cx, WALL_H + 0.012, cz, 1, 1, 1); put(imFog, cfo, cx, 0, cz, 1.002, WALL_H + 0.01, 1.002); var fv = 0;
      if (t === T_GOLD || t === T_GEM) {
        tint(imFog, cfo, 0.035, 0.025, 0.01);
        for (k = 0; k < 3; k++) { var ds = 0.05 + hash(x, y, 80 + k) * 0.04; put(imNuggetDim, cnd++, cx + (hash(x, y, 60 + k) - 0.5) * 0.7, WALL_H, cz + (hash(x, y, 65 + k) - 0.5) * 0.7, ds, ds, ds, hash(x, y, 95 + k) * 3); }
      } else tint(imFog, cfo, fv, fv * 0.9, fv * 0.85);
      cfo++; continue; }
    fogMul = cfg.fog ? fogB[n] : 1;
    if (t === T_FLOOR || liquid(t)) continue;
    if (t === T_BED) { if (cfg.fog && fogB[n] < 0.35) { put(imFog, cfo, cx, 0, cz, 1.002, WALL_H + 0.31, 1.002); tint(imFog, cfo, 0, 0, 0); cfo++; } else put(imBed, cbed++, cx, 0, cz, 1, WALL_H + 0.3, 1); continue; }
    var h = wallH(n), mk = mark[n];
    var isH = t === T_HWALL;
    {
      if (fort[n] || isH) {
        for (var fd = 0; fd < 4; fd++) {
          var fnx = x + DIRS[fd][0], fny = y + DIRS[fd][1]; if (!inb(fnx, fny)) continue;
          var fm = fny * W + fnx; if (tiles[fm] !== T_FLOOR) continue;
          var fal = DIRS[fd][1] !== 0, fdx = DIRS[fd][0], fdz = DIRS[fd][1];
          put(imFort, cfr, cx + fdx * 0.55, 0, cz + fdz * 0.55, fal ? 1.12 : 0.06, h - 0.02, fal ? 0.06 : 1.12);
          if (mk) tint(imFort, cfr, 1, 0.7, 0.45); else if (isH) tint(imFort, cfr, 0.82, 0.9, 1.05); else tint(imFort, cfr, 1, 0.94, 0.86); cfr++;
          put(imFort, cfr, cx + fdx * 0.47, h - 0.04, cz + fdz * 0.47, fal ? 1.12 : 0.2, 0.08, fal ? 0.2 : 1.12);
          if (mk) tint(imFort, cfr, 1, 0.7, 0.45); else if (isH) tint(imFort, cfr, 0.5, 0.56, 0.66); else tint(imFort, cfr, 0.62, 0.58, 0.52); cfr++;
          if (isH && owner[fm] === 2) { put(imOwn, cown, cx + fdx * 0.53, h + 0.04, cz + fdz * 0.53, fal ? 1.12 : 0.07, 0.02, fal ? 0.07 : 1.12); tint(imOwn, cown, 0.62, 0.8, 1.0); cown++; }
          else if (owner[fm] === OTH) { put(imOwn, cown, cx + fdx * 0.53, h + 0.04, cz + fdz * 0.53, fal ? 1.12 : 0.07, 0.02, fal ? 0.07 : 1.12); tint(imOwn, cown, 0.23, 0.84, 0.78); cown++; }
          else if (owner[fm] === ME) { put(imOwn, cown, cx + fdx * 0.53, h + 0.04, cz + fdz * 0.53, fal ? 1.12 : 0.07, 0.02, fal ? 0.07 : 1.12); tint(imOwn, cown, 1.0, 0.48, 0.18); cown++; }
        }
      }
      var inner = digP[n] <= 0 && x > 0 && y > 0 && x < W - 1 && y < H - 1;
      for (var id = 0; id < 4 && inner; id++) { var im = n + [1, -1, W, -W][id], it = tiles[im]; if (it === T_FLOOR || liquid(it) || digP[im] > 0) inner = false; }
      var rM = inner ? imRockTop : imRock, rI = inner ? crt : cr;
      if (inner) put(imRockTop, crt, cx, h, cz, 1.06, 1, 1.06); else put(imRock, cr, cx, 0, cz, 1.06, h, 1.06);
      var w = 1, r0, g0, b0;
      if (t === T_GOLD) { r0 = 0.62 * w; g0 = 0.5 * w; b0 = 0.34 * w; }
      else if (t === T_GEM) { r0 = 0.46 * w; g0 = 0.38 * w; b0 = 0.6 * w; }
      else if (isH) { r0 = 0.38 * w; g0 = 0.37 * w; b0 = 0.4 * w; }
      else { r0 = 0.45 * w; g0 = 0.39 * w; b0 = 0.35 * w; }
      if (mk) { r0 = r0 * 0.6 + 0.42; g0 = g0 * 0.6 + 0.24; b0 = b0 * 0.6 + 0.08; }
      var fmS = fogMul; fogMul = 1; tint(rM, rI, r0, g0, b0); fogMul = fmS; if (inner) crt++; else cr++;
      for (var rb = 0; rb < 3; rb++) {
        if (hash(x, y, 120 + rb) < 0.25) continue;
        var rs = 0.12 + hash(x, y, 130 + rb) * 0.14;
        put(imRubble, crb, cx + (hash(x, y, 140 + rb) - 0.5) * 0.6, h - rs * 0.35, cz + (hash(x, y, 150 + rb) - 0.5) * 0.6, rs, rs * 0.7, rs, hash(x, y, 160 + rb) * 3, hash(x, y, 170 + rb));
        var rv = 0.85 + hash(x, y, 180 + rb) * 0.2; tint(imRubble, crb, r0 * rv, g0 * rv, b0 * rv); crb++;
      }
      if (t === T_GOLD) for (k = 0; k < 5; k++) {
        var s = 0.06 + hash(x, y, 80 + k) * 0.05, px, py, pz, side = Math.floor(hash(x, y, 70 + k) * 5);
        if (side === 4) { px = cx + (hash(x, y, 60 + k) - 0.5) * 0.7; pz = cz + (hash(x, y, 65 + k) - 0.5) * 0.7; py = h; }
        else { var o = (hash(x, y, 60 + k) - 0.5) * 0.7; py = h * (0.2 + hash(x, y, 90 + k) * 0.65); px = cx + (side === 0 ? 0.5 : side === 1 ? -0.5 : o); pz = cz + (side === 2 ? 0.5 : side === 3 ? -0.5 : o); }
        put(imNugget, cn++, px, py, pz, s, s, s, hash(x, y, 95 + k) * 3, hash(x, y, 99 + k) * 3);
      }
      if (t === T_GEM) for (k = 0; k < 4; k++) {
        var s2 = 0.07 + hash(x, y, 40 + k) * 0.06;
        put(imGem, cg++, cx + (hash(x, y, 50 + k) - 0.5) * 0.55, h - 0.02, cz + (hash(x, y, 55 + k) - 0.5) * 0.55, s2, s2 * 3.2, s2, hash(x, y, 58 + k) * 3, (hash(x, y, 59 + k) - 0.5) * 0.5);
      }
    }
    if (mk) put(imMark, cm++, cx, h + 0.012, cz, 1, 1, 1);
  }
  fin(imCap, ccap); fin(imOwn, cown); fogMul = 1; fin(imFog, cfo); fin(imFogHalf, cfh); fin(imNuggetDim, cnd); fin(imFort, cfr); fin(imRubble, crb); fin(imRock, cr); fin(imRockTop, crt); fin(imBrick, cb); fin(imBed, cbed); fin(imNugget, cn); fin(imGem, cg); fin(imMark, cm);
}
function rebuildFloors() {
  computeSight();
  var cf = 0, ce = 0, cl = 0, crf = 0, ctr = 0, cw = 0, cdk = 0, cdks = 0, crl = 0, rfCount = {};
  for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
    var n = y * W + x, t = tiles[n], cx = x + 0.5, cz = y + 0.5;
    if (!seen(n) && struct[n] !== S_PORTAL && struct[n] !== S_RPORTAL) continue;
    fogMul = cfg.fog ? Math.max(fogB[n], seen(n) ? 0.25 : 0.12) : 1;
    if (t === T_LAVA) { put(imLava, cl++, cx, -0.02, cz, 1, 1, 1); continue; }
    if (t === T_WATER) { put(imWater, cw++, cx, -0.05, cz, 1, 1, 1); continue; }
    if (t === T_FLOOR && isBr(room[n])) {
      if (under[n] === T_LAVA) put(imLava, cl++, cx, -0.02, cz, 1, 1, 1); else put(imWater, cw++, cx, -0.05, cz, 1, 1, 1);
      var stone = room[n] === R_SBRIDGE, dkc = stone ? [0.6, 0.58, 0.54] : [0.62, 0.44, 0.27], dk = owner[n] === ME ? 1 : 0.6;
      var dm = stone && imDeckS.userData.sc ? imDeckS : imDeck, di = dm === imDeckS ? cdks++ : cdk++;
      put(dm, di, cx, 0, cz, 1, 0.06, 1, stone ? 0 : (hash(x, y, 3) > 0.5 ? 0 : Math.PI / 2)); tint(dm, di, dkc[0] * dk, dkc[1] * dk, dkc[2] * dk);
      for (var bd2 = 0; bd2 < 4; bd2++) {
        var bx2 = x + DIRS[bd2][0], by2 = y + DIRS[bd2][1]; if (!inb(bx2, by2)) continue;
        if (!liquid(tiles[by2 * W + bx2])) continue;
        if (imRail.userData.sc) put(imRail, crl, cx + DIRS[bd2][0] * 0.46, 0.06, cz + DIRS[bd2][1] * 0.46, 1, 0.16, 0.07, DIRS[bd2][1] !== 0 ? 0 : Math.PI / 2);
        else put(imRail, crl, cx + DIRS[bd2][0] * 0.46, 0.06, cz + DIRS[bd2][1] * 0.46, DIRS[bd2][1] !== 0 ? 1 : 0.07, 0.16, DIRS[bd2][1] !== 0 ? 0.07 : 1);
        tint(imRail, crl, dkc[0] * 0.7, dkc[1] * 0.7, dkc[2] * 0.7); crl++;
      }
      if (owner[n] === ME) put(imEmber, ce++, cx, 0.07, cz, 1, 1, 1);
      continue;
    }
    if (t !== T_FLOOR) continue;
    var o = owner[n], r = room[n];
    if (r && complete(n)) {
      var rc = ROOMS[r].col, rfm = roomFloorMeshes[r];
      if (rfm) { var ri = rfCount[r] || 0; put(rfm, ri, cx, 0.002, cz, 1, 1, 1, Math.floor(hash(x, y, 19) * 4) * Math.PI / 2); if (o === 3) tint(rfm, ri, 0.6, 0.95, 0.92); else tint(rfm, ri, 1, 1, 1); rfCount[r] = ri + 1; }
      else { put(imRoomFloor, crf, cx, 0.001, cz, 1, 1, 1); tint(imRoomFloor, crf, rc[0], rc[1], rc[2]); crf++; }
      for (var d = 0; d < 4; d++) {
        var nx = x + DIRS[d][0], ny = y + DIRS[d][1], m = ny * W + nx;
        if (inb(nx, ny) && roomComp[m] === roomComp[n]) continue;
        var ex = cx + DIRS[d][0] * 0.46, ez = cz + DIRS[d][1] * 0.46, alongX = DIRS[d][1] !== 0;
        put(imTrim, ctr, ex, 0, ez, alongX ? 1 : 0.08, 0.07, alongX ? 0.08 : 1);
        tint(imTrim, ctr, rc[0] * 0.55, rc[1] * 0.55, rc[2] * 0.55); ctr++;
      }
      if (o === ME && (!r || !complete(n))) put(imEmber, ce++, cx, 0.008, cz, 1, 1, 1, Math.floor(hash(x, y, 7) * 4) * Math.PI / 2);
      continue;
    }
    put(imFloor, cf, cx, 0, cz, 1, 1, 1, Math.floor(hash(x, y, 5) * 4) * Math.PI / 2);
    if (r) { var c = ROOMS[r].col, k = o === ME || o === 3 ? 0.62 : 0.45; tint(imFloor, cf, c[0] * k, c[1] * k, c[2] * k); }
    else if (o === ME) tint(imFloor, cf, 0.52, 0.37, 0.29);
    else if (o === 2) tint(imFloor, cf, 0.88, 0.86, 0.8);
    else if (o === 3) tint(imFloor, cf, 0.27, 0.44, 0.42);
    else tint(imFloor, cf, 0.4, 0.35, 0.31);
    cf++;
    if (o === ME) put(imEmber, ce++, cx, 0.008, cz, 1, 1, 1, Math.floor(hash(x, y, 7) * 4) * Math.PI / 2);
  }
  fin(imFloor, cf); fin(imEmber, ce); fin(imLava, cl); fin(imWater, cw); fin(imDeck, cdk); fin(imDeckS, cdks); fin(imRail, crl); fin(imRoomFloor, crf); fin(imTrim, ctr); for (var rfk in roomFloorMeshes) fin(roomFloorMeshes[rfk], rfCount[rfk] || 0);
  fogMul = 1; var cc2 = 0;
  clearCenterpieces(); cpTiles = {}; cpNear = {};
  for (var i = 0; i < compTiles.length && cc2 < 64; i++) {
    var lst = compTiles[i]; if (lst.length < MIN_ROOM) continue;
    var sx = 0, sz = 0; lst.forEach(function (t) { sx += tcx(t); sz += tcz(t); });
    sx /= lst.length; sz /= lst.length;
    var best = lst[0], bd = 1e9; lst.forEach(function (t) { var dd = Math.hypot(tcx(t) - sx, tcz(t) - sz); if (dd < bd) { bd = dd; best = t; } });
    var col = ROOMS[room[best]].col, tier = roomTier(best);
    cpComp = lst;
    if (tier >= 2) { buildCenterpiece(room[best], tier, tcx(best), tcz(best)); cpTiles[best] = cpNear[best] = 1; if (tier === 3) for (var nd = 0; nd < 8; nd++) { var nx = best % W + [1, -1, 0, 0, 1, 1, -1, -1][nd], ny = ((best / W) | 0) + [0, 0, 1, -1, 1, -1, 1, -1][nd]; if (inb(nx, ny)) cpNear[ny * W + nx] = 1; } }
    /* smaller rooms used to get a marker post with a coloured diamond (imCenter, imEmblem); the owner asked for it to go */
  }
  fin(imCenter, cc2); fin(imEmblem, cc2);
  for (var nk in nests) nests[nk].g.visible = !cpTiles[nk]; /* a nest on a centerpiece's tile would sit inside it */
}
var centerG = new THREE.Group(), centerAnims = [], centerLights = [];
scene.add(centerG);
for (var cli = 0; cli < 4; cli++) { var cl0 = new THREE.PointLight(0xffffff, 0, 6, 1.6); scene.add(cl0); centerLights.push(cl0); }
function clearCenterpieces() {
  while (centerG.children.length) centerG.remove(centerG.children[0]);
  centerAnims.length = 0; centerLights.forEach(function (l) { l.intensity = 0; l.userData.base = 0; });
}
function cpLight(x, y, z, color, power) {
  for (var i = 0; i < centerLights.length; i++) {
    var l = centerLights[i];
    if (!l.userData.base) { l.color.setHex(color); l.position.set(x, y, z); l.userData.base = power; l.intensity = power; return; }
  }
}
function buildCenterpiece(r, tier, x, z) {
  var g = grp(centerG, x, 0, z), k = tier === 3 ? 1.45 : 1, i;
  if (MODELS.cp && MODELS.cp[r]) { cpFromModel(g, MODELS.cp[r], r, tier, k); return; }
  var stone = lam(0x6e6660), stoneD = lam(0x4a4440), wood = lam(0x5a3d22), gold = goldMat;
  if (r === R_LIB) {
    P(g, gCylB, stoneD, 0.3 * k, 0.12, 0.3 * k);
    P(g, gCylB, stone, 0.12 * k, 0.6 * k, 0.12 * k);
    var bookG = grp(g, 0, 0.62 * k + 0.12, 0);
    bookG.rotation.x = -0.35;
    P(bookG, gBoxC, lam(0x4a1f3a), 0.46 * k, 0.04, 0.32 * k);
    P(bookG, gBoxC, lam(0xefe4cc), 0.2 * k, 0.03, 0.28 * k, -0.11 * k, 0.03, 0, 0, 0, 0.12);
    P(bookG, gBoxC, lam(0xefe4cc), 0.2 * k, 0.03, 0.28 * k, 0.11 * k, 0.03, 0, 0, 0, -0.12);
    var orb = P(g, gSph, bas(0xc39bff, true), 0.08 * k, 0.08 * k, 0.08 * k, 0, 1.05 * k + 0.12, 0);
    centerAnims.push({ o: orb, kind: "bob", base: orb.position.y });
    var ring = P(g, gTorus, bas(0xb98cff, true), 0.3 * k, 0.3 * k, 0.3 * k, 0, 0.9 * k, 0, Math.PI / 2);
    centerAnims.push({ o: ring, kind: "spinz", sp: 0.6 });
    if (tier === 3) {
      var orbit = grp(g, 0, 1.0 * k, 0);
      for (i = 0; i < 4; i++) { var a = i / 4 * TAU; P(orbit, gBoxC, lam([0x8a2a2a, 0x2a4a8a, 0x2a6a3a, 0x8a6a2a][i]), 0.14, 0.04, 0.1, Math.cos(a) * 0.65, Math.sin(a * 2) * 0.08, Math.sin(a) * 0.65, 0.3, a, 0); }
      centerAnims.push({ o: orbit, kind: "spiny", sp: 0.5 });
      var ring2 = P(g, gTorus, bas(0xe0c8ff, true), 0.5, 0.5, 0.5, 0, 0.35, 0, Math.PI / 2);
      centerAnims.push({ o: ring2, kind: "spinz", sp: -0.35 });
    }
    cpLight(x, 1.4 * k, z, 0xb98cff, tier === 3 ? 1.8 : 1.1);
  } else if (r === R_TREAS) {
    P(g, gPile, gold, 0.5 * k, 0.35 * k, 0.5 * k);
    P(g, gBox, lam(0x6b3f1e), 0.36 * k, 0.24 * k, 0.24 * k, 0.32 * k, 0, 0.2 * k, 0, 0.4);
    P(g, gBox, gold, 0.38 * k, 0.04, 0.26 * k, 0.32 * k, 0.24 * k, 0.2 * k, 0, 0.4);
    if (tier === 3) {
      P(g, gBox, gold, 0.16, 1.2, 0.16, 0, 0.3, 0);
      var gem = P(g, gOct, lam(0xff5a1f, 0xa02a00), 0.14, 0.2, 0.14, 0, 1.75, 0);
      centerAnims.push({ o: gem, kind: "spiny", sp: 1.2 });
      cpLight(x, 1.6, z, 0xffc14a, 1.4);
    }
  } else if (r === R_LAIR) {
    for (i = 0; i < 8; i++) { var la = i / 8 * TAU; P(g, gSphLo, stoneD, 0.1 * k, 0.07, 0.1 * k, Math.cos(la) * 0.32 * k, 0.04, Math.sin(la) * 0.32 * k); }
    for (i = 0; i < 3; i++) { var fl = P(g, gConeB, bas(i ? 0xff8a2a : 0xffd36b, true), 0.12 * k, (0.45 - i * 0.1) * k, 0.12 * k, (i - 1) * 0.08, 0.02, (i % 2) * 0.06); centerAnims.push({ o: fl, kind: "flick", base: fl.scale.y, ph: i }); }
    if (tier === 3) { P(g, gCylB, lam(0xd9d2bf), 0.05, 1.3, 0.05, 0.55, 0, 0.55); P(g, gSphLo, lam(0xefe9d8), 0.12, 0.13, 0.12, 0.55, 1.35, 0.55); }
    cpLight(x, 0.8, z, 0xff8a2a, tier === 3 ? 1.6 : 1.1);
  } else if (r === R_HATCH) {
    P(g, gBox, wood, 0.6 * k, 0.4 * k, 0.5 * k);
    var roof = P(g, gCone, lam(0x8a3a24), 0.5 * k, 0.3 * k, 0.5 * k, 0, 0.55 * k, 0, 0, Math.PI / 4);
    P(g, gBoxC, lam(0x1a1210), 0.14 * k, 0.18 * k, 0.02, 0, 0.12 * k, 0.26 * k);
    if (tier === 3) { P(g, gBox, wood, 0.9, 0.1, 0.18, 0, 0, 0.6); P(g, gBox, lam(0xc9b27a), 0.84, 0.03, 0.12, 0, 0.1, 0.6); }
  } else if (r === R_TRAIN) {
    var rg = P(g, gTorus, lam(0x8a6a40), 0.75 * k, 0.75 * k, 0.75 * k, 0, 0.03, 0, Math.PI / 2);
    for (i = 0; i < 4; i++) { var ta = i / 4 * TAU + Math.PI / 4; P(g, gCylB, wood, 0.04, 0.55, 0.04, Math.cos(ta) * 0.75 * k, 0, Math.sin(ta) * 0.75 * k); }
    if (tier === 3) {
      P(g, gCylB, stone, 0.3, 0.2, 0.3);
      P(g, gSph, stone, 0.18, 0.24, 0.15, 0, 0.45, 0); P(g, gSph, stone, 0.12, 0.12, 0.12, 0, 0.78, 0);
      P(g, gBoxC, lam(0xb9c0c8), 0.05, 0.7, 0.02, 0.2, 0.75, 0.05, 0, 0, -0.3);
    }
  } else if (r === R_WORK) {
    P(g, gBox, stoneD, 0.6 * k, 0.5 * k, 0.5 * k);
    var mouth = P(g, gBoxC, bas(0xff6a1a, true), 0.3 * k, 0.18 * k, 0.02, 0, 0.18 * k, 0.26 * k);
    centerAnims.push({ o: mouth, kind: "pulse" });
    P(g, gCylB, stone, 0.08 * k, 0.6 * k, 0.08 * k, 0.18 * k, 0.5 * k, -0.12 * k);
    if (tier === 3) { var gear = P(g, gTorus, lam(0x7a7f88), 0.3, 0.3, 0.6, -0.55, 0.55, 0); centerAnims.push({ o: gear, kind: "spinz", sp: 1 }); P(g, gBox, lam(0x2e2f33), 0.4, 0.3, 0.22, 0.55, 0, 0.3); }
    cpLight(x, 0.6, z + 0.4, 0xff7a2f, tier === 3 ? 1.5 : 1.0);
  } else if (r === R_PRISON) {
    var cage = grp(g, 0, 0, 0);
    P(cage, gCylB, stoneD, 0.32 * k, 0.05, 0.32 * k);
    for (i = 0; i < 10; i++) { var ca = i / 10 * TAU; P(cage, gCylB, lam(0x55595f), 0.015, 0.85 * k, 0.015, Math.cos(ca) * 0.3 * k, 0, Math.sin(ca) * 0.3 * k); }
    P(cage, gCone, lam(0x45494f), 0.34 * k, 0.2, 0.34 * k, 0, 0.95 * k, 0);
    if (tier === 3) for (i = 0; i < 4; i++) { var ch = i / 4 * TAU; P(g, gTorus, lam(0x55595f), 0.06, 0.06, 0.06, Math.cos(ch) * 0.7, 0.05, Math.sin(ch) * 0.7, Math.PI / 2); }
  } else if (r === R_SHRINE) {
    P(g, gCylB, stoneD, 0.34 * k, 0.4 * k, 0.34 * k);
    for (i = 0; i < 3; i++) { var sf = P(g, gConeB, bas(i ? 0xff6a1a : 0xffc14a, true), 0.22 * k, (0.7 - i * 0.15) * k, 0.22 * k, 0, 0.4 * k, 0); centerAnims.push({ o: sf, kind: "flick", base: sf.scale.y, ph: i }); }
    if (tier === 3) { var cr = P(g, gOct, lam(0xff5a1f, 0xc83a0a), 0.18, 0.3, 0.18, 0, 1.6, 0); centerAnims.push({ o: cr, kind: "spiny", sp: 0.9 }); centerAnims.push({ o: cr, kind: "bob", base: 1.6 }); }
    cpLight(x, 1.2, z, 0xff6a1a, tier === 3 ? 2 : 1.3);
  }
}
function animateCenterpieces(t) {
  centerAnims.forEach(function (a, i) {
    if (a.kind === "bob") a.o.position.y = a.base + Math.sin(t * 1.6 + i) * 0.06;
    else if (a.kind === "spinz") a.o.rotation.z = t * a.sp;
    else if (a.kind === "sway") { a.o.rotation.x = Math.sin(t * 1.1 + i) * 0.07; a.o.rotation.z = Math.sin(t * 0.8 + i * 2) * 0.05; } /* the Prison's hanging cage */
    else if (a.kind === "spiny") a.o.rotation.y = t * a.sp;
    else if (a.kind === "flick") a.o.scale.y = a.base * (1 + 0.2 * Math.sin(t * 11 + a.ph * 2));
    else if (a.kind === "pulse") a.o.material.opacity = 0.6 + 0.3 * Math.sin(t * 4);
    else if (a.kind === "hoard") { /* the Treasury's hoard grows as the room fills with gold */
      var got = 0, cap = 0; for (var hi = 0; hi < a.tiles.length; hi++) { got += tgold[a.tiles[hi]]; cap += tileStore(a.tiles[hi]); }
      var hs = 0.3 + 0.7 * Math.min(1, cap > 0 ? got / cap : 0); a.o.scale.setScalar(a.o.scale.x + (hs - a.o.scale.x) * 0.05);
    }
  });
  centerLights.forEach(function (l, i) { if (l.userData.base) l.intensity = l.userData.base * (0.85 + 0.15 * Math.sin(t * 3 + i)); });
}
var henGone = {}, henPig = {}, henList = [], flameList = [], troughs = [], dummies = [], denBits = [], treasBits = [], shrineBits = [], prisonFence = [], prisonBits = [];
function buildRoomExtras() {
  var gH = MG.sph || (MG.sph = new THREE.SphereGeometry(1, 22, 16)), wood = lam(0x6a4a2c), woodD = lam(0x4a3420), straw = lam(0xd8b860), burlap = lam(0xa88a5a), grain = lam(0xc8a860), red = lam(0xa02a22), rope = lam(0x8a7050), white = lam(0xe8e0d0);
  treasBits.forEach(function (b) { /* Sculta-only props (the shared list): Treasury coin sacks and bar stacks, Feastery grain sacks and ham racks, Library bookcases and clutter */
    var g = new THREE.Group(); g.position.set(b[0], 0, b[1]); g.rotation.y = b[3];
    if (scProp(g, b[2])) roomPropG.add(g);
  });
  troughs.forEach(function (t) {
    var g = new THREE.Group(); g.position.set(t[0], 0, t[1]); g.rotation.y = (t[2] ? 0 : Math.PI / 2) + (t[3] || 0);
    if (scProp(g, "trough")) { roomPropG.add(g); return; }
    P(g, gBoxC, woodD, 0.62, 0.05, 0.18, 0, 0.1, 0); P(g, gBoxC, wood, 0.62, 0.12, 0.03, 0, 0.16, 0.08); P(g, gBoxC, wood, 0.62, 0.12, 0.03, 0, 0.16, -0.08);
    P(g, gBoxC, wood, 0.03, 0.12, 0.18, 0.3, 0.16, 0); P(g, gBoxC, wood, 0.03, 0.12, 0.18, -0.3, 0.16, 0); P(g, gBoxC, grain, 0.58, 0.04, 0.13, 0, 0.18, 0);
    P(g, gBoxC, woodD, 0.04, 0.12, 0.04, 0.26, 0.04, 0); P(g, gBoxC, woodD, 0.04, 0.12, 0.04, -0.26, 0.04, 0);
    roomPropG.add(g);
  });
  var hay = lam(0xc8a050), hayD = lam(0xa07c38), bone = lam(0xe6dfcc), iron = lam(0x3a3a3e), ironL = lam(0x5a5a60), obs = lam(0x221a1c), emb = bas(0xff7a2a), stoneS = lam(0x4a4244);
  denBits.forEach(function (b) {
    var g = new THREE.Group(); g.position.set(b[0], 0, b[1]); g.rotation.y = b[3];
    if (b[2] === 0 && scProp(g, b[4])) { roomPropG.add(g); return; } /* wall props: firewood or a hide rack */
    if (scProp(g, b[2] === 0 ? "hay" : "bones")) { roomPropG.add(g); return; }
    if (b[2] === 0) { P(g, gH, hay, 0.24, 0.1, 0.2, 0, 0.02, 0); P(g, gH, hayD, 0.16, 0.08, 0.14, 0.08, 0.06, 0.04); for (var k = 0; k < 6; k++) P(g, gCyl, hay, 0.006, 0.18, 0.006, (k - 2.5) * 0.06, 0.1, 0.1, 1.3, k, 0); }
    else { P(g, gCyl, bone, 0.015, 0.16, 0.015, 0, 0.015, 0, Math.PI / 2, 0.4, 0); P(g, gH, bone, 0.025, 0.02, 0.025, 0.07, 0.015, 0.03); P(g, gH, bone, 0.025, 0.02, 0.025, -0.07, 0.015, -0.03); }
    roomPropG.add(g);
  });
  shrineBits.forEach(function (b) {
    var g = new THREE.Group(); g.position.set(b[0], 0, b[1]); g.rotation.y = b[3];
    if (scProp(g, b[2] === 0 ? "obelisk" : "shards")) { roomPropG.add(g); return; }
    if (b[2] === 0) { P(g, gBoxC, stoneS, 0.16, 0.5, 0.1, 0, 0.25, 0, 0, 0, 0.05); P(g, gConeB, stoneS, 0.1, 0.1, 0.07, 0, 0.5, 0, 0, Math.PI / 4); P(g, gBoxC, emb, 0.05, 0.12, 0.005, 0, 0.3, 0.052); P(g, gBoxC, emb, 0.09, 0.012, 0.005, 0, 0.32, 0.052); }
    else { for (var k = 0; k < 3; k++) P(g, gOct, k ? obs : emb, 0.04 + k * 0.01, 0.1 + k * 0.03, 0.04, (k - 1) * 0.06, 0.04, (k % 2) * 0.05, 0.2 * (k - 1), 0, 0.25 * (k - 1)); }
    roomPropG.add(g);
  });
  prisonFence.forEach(function (f) {
    var g = new THREE.Group(); g.position.set(f[0], 0, f[1]); if (!f[2]) g.rotation.y = Math.PI / 2;
    if (scProp(g, "fence")) { roomPropG.add(g); return; }
    P(g, gBoxC, iron, 1.0, 0.04, 0.04, 0, 0.02, 0); P(g, gBoxC, iron, 1.0, 0.04, 0.04, 0, 0.78, 0);
    for (var k = 0; k < 7; k++) { P(g, gCylB, ironL, 0.014, 0.78, 0.014, -0.45 + k * 0.15, 0, 0); P(g, gCone, ironL, 0.02, 0.06, 0.02, -0.45 + k * 0.15, 0.82, 0); }
    roomPropG.add(g);
  });
  prisonBits.forEach(function (b) {
    var g = new THREE.Group(); g.position.set(b[0], 0, b[1]); g.rotation.y = b[2];
    if (scProp(g, "shackles")) { roomPropG.add(g); return; }
    P(g, gBoxC, iron, 0.08, 0.03, 0.08, 0.2, 0.015, -0.2);
    for (var k = 0; k < 5; k++) P(g, gTorus, ironL, 0.025, 0.025, 0.04, 0.2 - k * 0.05, 0.012, -0.2 + k * 0.035, Math.PI / 2, 0, k * 0.8);
    P(g, gTorus, ironL, 0.05, 0.05, 0.12, -0.06, 0.012, -0.03, Math.PI / 2);
    roomPropG.add(g);
  });
  dummies.forEach(function (d) {
    var g = new THREE.Group(); g.position.set(d[0], 0, d[1]); g.rotation.y = d[2];
    if (scProp(g, d[3] || "dummy") || scProp(g, "dummy")) { roomPropG.add(g); return; }
    P(g, gCylB, woodD, 0.09, 0.04, 0.09);
    P(g, gCylB, wood, 0.025, 0.72, 0.025);
    P(g, gCyl, burlap, 0.1, 0.3, 0.08, 0, 0.5, 0);
    P(g, gCyl, rope, 0.105, 0.03, 0.085, 0, 0.42, 0); P(g, gCyl, rope, 0.105, 0.03, 0.085, 0, 0.58, 0);
    P(g, gCyl, wood, 0.02, 0.42, 0.02, 0, 0.6, 0, 0, 0, Math.PI / 2);
    P(g, gH, burlap, 0.08, 0.09, 0.08, 0, 0.76, 0);
    P(g, gCyl, white, 0.06, 0.012, 0.06, 0, 0.52, 0.082, Math.PI / 2); P(g, gCyl, red, 0.035, 0.014, 0.035, 0, 0.52, 0.084, Math.PI / 2);
    for (var k = 0; k < 5; k++) P(g, gCone, straw, 0.012, 0.06, 0.012, (k - 2) * 0.03, 0.34, 0.05, Math.PI, 0, (k - 2) * 0.2);
    roomPropG.add(g);
  });
}
function edgeDirs(n) { var x = n % W, y = (n / W) | 0, out = []; for (var d = 0; d < 4; d++) { var nx = x + DIRS[d][0], ny = y + DIRS[d][1]; if (!inb(nx, ny) || roomComp[ny * W + nx] !== roomComp[n]) out.push(d); } return out; }
/* Library: free-standing two-sided bookcases in the middle of the room. If the room is big enough (7+ tiles long and 5+ wide),
   they stand in rows along its long side: every other line, with an aisle between rows and a gap every 4th tile to cut
   across, and never in the ring round the centerpiece. Smaller rooms get the odd one, turned a little, at random. */
var libBox = {};
function libRoom(n) { var c = roomComp[n], b = libBox[c]; if (!b) libMid(n, -1, -1, 0, 0); return libBox[c]; }
function libMid(n, x, y, cx, cz) {
  var c = roomComp[n], b = libBox[c];
  if (!b) {
    b = libBox[c] = { x0: W, x1: 0, y0: H, y1: 0 };
    compTiles[c].forEach(function (t) { var tx = t % W, ty = (t / W) | 0; b.x0 = Math.min(b.x0, tx); b.x1 = Math.max(b.x1, tx); b.y0 = Math.min(b.y0, ty); b.y1 = Math.max(b.y1, ty); });
    var sol = 0, opn = 0;
    compTiles[c].forEach(function (t) { var tx = t % W, ty = (t / W) | 0; for (var d = 0; d < 4; d++) { var ex = tx + DIRS[d][0], ey = ty + DIRS[d][1], e = ey * W + ex; if (inb(ex, ey) && roomComp[e] === c) continue; if (!inb(ex, ey) || tiles[e] <= T_HWALL) sol++; else opn++; } });
    b.walled = sol >= opn; /* mostly walled: its open edges are ways in, so keep them clear. Out in open floor, fill it all */
    b.alongX = b.x1 - b.x0 >= b.y1 - b.y0; b.rows = Math.max(b.x1 - b.x0, b.y1 - b.y0) >= 6 && Math.min(b.x1 - b.x0, b.y1 - b.y0) >= 4;
  }
  if (x < 0) return false;
  var near4 = false, near8 = false;
  for (var d = 0; d < 8; d++) { var m = (y + [0, 0, 1, -1, 1, -1, 1, -1][d]) * W + x + [1, -1, 0, 0, 1, 1, -1, -1][d]; if (cpTiles[m]) { near8 = true; if (d < 4) near4 = true; } }
  var k = hash(x, y, 52) < 0.5 ? "bookcase_mid_a" : "bookcase_mid_b", jr = hash(x, y, 53) - 0.5, ry, px = cx, pz = cz;
  if (b.rows) {
    var line = b.alongX ? (y - b.y0) % 2 === 0 : (x - b.x0) % 2 === 0, gap = b.alongX ? (x - b.x0) % 4 === 0 : (y - b.y0) % 4 === 0;
    if (!line || gap || near8 || hash(x, y, 54) < 0.06) return false;
    ry = (b.alongX ? 0 : Math.PI / 2) + (hash(x, y, 55) < 0.5 ? Math.PI : 0) + jr * 0.06;
    if (b.alongX) px += jr * 0.05; else pz += jr * 0.05;
  } else {
    if (near4 || (x + y) % 2 || hash(x, y, 56) > (b.walled ? 0.5 : 0.4)) return false; /* checkerboard: never two side by side */
    ry = (hash(x, y, 55) < 0.5 ? 0 : Math.PI / 2) + jr * 0.6; px += (hash(x, y, 57) - 0.5) * 0.16; pz += (hash(x, y, 58) - 0.5) * 0.16;
  }
  if (!SC[k]) return false;
  treasBits.push([px, pz, k, ry]);
  if (k === "bookcase_mid_a") scFlame(px, pz, ry, 0.3, 0.02, 0.865, 0.026);
  return true;
}
/* an animated flame at a point given in a Sculta model's own coordinates (x, y, z up; -y is the front), for a model
   placed at (px, pz) and turned by ry */
function scFlame(px, pz, ry, sx, sy, sz, size) { var c = Math.cos(ry), sn = Math.sin(ry), gz = -sy; flameList.push([px + sx * c + gz * sn, sz, pz - sx * sn + gz * c, size]); }
function faceIn(d) { return Math.atan2(-DIRS[d][0], -DIRS[d][1]); }
var roomPropG = new THREE.Group(); scene.add(roomPropG);
var roomPropMerged = [];
function bakeRoomProps() {
  roomPropMerged.forEach(function (m) { m.geometry.dispose(); }); roomPropMerged = [];
  roomPropG.updateMatrixWorld(true);
  var inv = new THREE.Matrix4().copy(roomPropG.matrixWorld).invert(), B = {}, ids = [];
  roomPropG.traverse(function (o) { if (!o.isMesh) return; var id = o.material.uuid; if (!B[id]) { B[id] = { m: o.material, l: [] }; ids.push(id); } B[id].l.push(o); });
  while (roomPropG.children.length) roomPropG.remove(roomPropG.children[0]);
  ids.forEach(function (id) { var m = new THREE.Mesh(mergeInto(B[id].l, inv), B[id].m); roomPropG.add(m); roomPropMerged.push(m); });
}
function rebuildRoomProps() {
  while (roomPropG.children.length) roomPropG.remove(roomPropG.children[0]);
  var gH = MG.sph || (MG.sph = new THREE.SphereGeometry(1, 22, 16)), stone = lam(0x7a7a72), stoneD = lam(0x55554e), dirt = lam(0x4a3a2a), moss = lam(0x4a6a3a), gold = lam(0xd8b050), cloth = lam(0x8a2a22), wax = lam(0xf0e6cc), flame = bas(0xffc050, true);
  for (var ci = 0; ci < compTiles.length; ci++) {
    var lst = compTiles[ci], t0 = lst[0], r = room[t0]; if (!complete(t0) || tiles[t0] !== T_FLOOR) continue;
    if ((r === R_TRAIN || r === R_HATCH) && lst.length >= 9 && roomTier(t0) < 2) {
      var ax = 0, az = 0; lst.forEach(function (t) { ax += tcx(t); az += tcz(t); }); ax /= lst.length; az /= lst.length;
      var mt = lst.reduce(function (b, t) { return Math.hypot(tcx(t) - ax, tcz(t) - az) < Math.hypot(tcx(b) - ax, tcz(b) - az) ? t : b; }, t0), g2 = new THREE.Group(); g2.position.set(tcx(mt), 0, tcz(mt));
      if (r === R_TRAIN) { var rp = lam(0x8a7050), pw = lam(0x5a3d22); for (var pk = 0; pk < 4; pk++) { var px = pk % 2 ? 0.42 : -0.42, pz = pk < 2 ? 0.42 : -0.42; P(g2, gCylB, pw, 0.03, 0.34, 0.03, px, 0, pz); } [[0, 0.42, 1], [0, -0.42, 1], [0.42, 0, 0], [-0.42, 0, 0]].forEach(function (e2) { for (var hh = 0; hh < 2; hh++) P(g2, gCyl, rp, 0.012, 0.84, 0.012, e2[0], 0.18 + hh * 0.12, e2[1], 0, e2[2] ? 0 : Math.PI / 2, Math.PI / 2); }); P(g2, gCylB, lam(0xb09868), 0.4, 0.01, 0.4); }
      else { var cw = lam(0x7a5434), cr2 = lam(0x8a3a22); P(g2, gBoxC, cw, 0.5, 0.36, 0.4, 0, 0.18, 0); P(g2, gConeB, cr2, 0.42, 0.26, 0.36, 0, 0.36, 0, 0, Math.PI / 4); P(g2, gBoxC, lam(0x1a1210), 0.12, 0.12, 0.02, 0, 0.12, 0.205); P(g2, gBoxC, cw, 0.06, 0.02, 0.24, 0, 0.04, 0.3, -0.5); }
      roomPropG.add(g2);
    }
    if (r !== R_GRAVE && r !== R_TEMPLE) continue;
    var sx = 0, sz = 0; lst.forEach(function (t) { sx += tcx(t); sz += tcz(t); }); sx /= lst.length; sz /= lst.length;
    var mid = lst.reduce(function (b, t) { return Math.hypot(tcx(t) - sx, tcz(t) - sz) < Math.hypot(tcx(b) - sx, tcz(b) - sz) ? t : b; }, t0);
    lst.forEach(function (t) {
      var x = t % W, y = (t / W) | 0, cx = x + 0.5, cz = y + 0.5, h = hash(x, y, 41), g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = Math.floor(h * 4) * Math.PI / 2;
      if (r === R_TEMPLE && SC.prayer_mat && SC.temple_banner) return; /* the Temple upgrade is laid out in rebuildDecor */
      if (r === R_GRAVE && SC.headstone_round && SC.ossuary) return; /* the Graveyard upgrade is laid out in rebuildDecor */
      if (r === R_GRAVE) {
        if (t === mid && lst.length >= 9 && scProp(g, "crypt")) { }
        else if (t === mid && lst.length >= 9) { P(g, gBoxC, stoneD, 0.5, 0.5, 0.4, 0, 0.25, 0); P(g, gConeB, stone, 0.32, 0.4, 0.28, 0, 0.5, 0, 0, Math.PI / 4); P(g, gSphLo, bas(0x7fffa0), 0.05, 0.05, 0.05, 0, 0.42, 0.21); }
        else if ((x + y * 2) % 3 !== 1 && scProp(g, ["grave_a", "grave_b", "grave_c"][Math.floor(hash(x, y, 43) * 3)])) { }
        else if ((x + y * 2) % 3 !== 1) {
          P(g, gH, dirt, 0.2, 0.05, 0.32, 0, 0.02, 0.05);
          var kind = Math.floor(hash(x, y, 43) * 3);
          if (kind === 0) { P(g, gBoxC, stone, 0.22, 0.32, 0.06, 0, 0.16, -0.25, 0.06 * (h - 0.5)); P(g, gCyl, stone, 0.11, 0.06, 0.11, 0, 0.32, -0.25, Math.PI / 2); }
          else if (kind === 1) { P(g, gBoxC, stoneD, 0.04, 0.34, 0.04, 0, 0.17, -0.25, 0, 0, 0.15 * (h - 0.5)); P(g, gBoxC, stoneD, 0.2, 0.04, 0.04, 0, 0.25, -0.25); }
          else { P(g, gBoxC, stone, 0.24, 0.22, 0.07, 0, 0.11, -0.24, -0.25); P(g, gH, moss, 0.1, 0.04, 0.05, 0.05, 0.2, -0.22); }
        } else if (h < 0.4) { P(g, gCylB, lam(0x3a2e24), 0.03, 0.5, 0.03, 0.2, 0, 0.2); P(g, gCyl, lam(0x3a2e24), 0.02, 0.22, 0.02, 0.28, 0.42, 0.2, 0, 0, 0.9); P(g, gSphLo, bas(0x9fffc0), 0.04, 0.04, 0.04, 0.36, 0.38, 0.2); }
      } else {
        if (t === mid && scProp(g, "temple_altar")) { }
        else if (t === mid) { P(g, gBoxC, stone, 0.6, 0.3, 0.4, 0, 0.15, 0); P(g, gBoxC, cloth, 0.62, 0.02, 0.2, 0, 0.31, 0); P(g, gCylB, gold, 0.08, 0.16, 0.08, 0, 0.32, 0); P(g, gCone, flame, 0.06, 0.14, 0.06, 0, 0.55, 0); for (var c = -1; c <= 1; c += 2) { P(g, gCylB, wax, 0.025, 0.12, 0.025, c * 0.22, 0.32, 0.08); P(g, gCone, flame, 0.02, 0.05, 0.02, c * 0.22, 0.47, 0.08); } }
        else if ((x + y) % 2 === 0) {
          var edge = lst.length > 4 && DIRS.some(function (dd) { var m = (y + dd[1]) * W + x + dd[0]; return roomComp[m] !== ci; });
          if (edge && h < 0.5 && PR.pillarD) { }
          else if (edge && h < 0.5 && scProp(g, "temple_pillar")) { }
          else if (edge && h < 0.5) { P(g, gCylB, stone, 0.1, 1.0, 0.1, 0, 0, 0); P(g, gBoxC, stoneD, 0.16, 0.06, 0.16, 0, 1.0, 0); P(g, gBoxC, stoneD, 0.16, 0.06, 0.16, 0, 0.03, 0); }
          else { P(g, gCylB, lam(0x8a6a3a), 0.16, 0.02, 0.16, 0, 0, 0); for (var cn = 0; cn < 3; cn++) { var ax = (hash(x, y, 50 + cn) - 0.5) * 0.3, az = (hash(x, y, 60 + cn) - 0.5) * 0.3, ch = 0.06 + hash(x, y, 70 + cn) * 0.1; P(g, gCylB, wax, 0.02, ch, 0.02, ax, 0.02, az); P(g, gCone, flame, 0.015, 0.04, 0.015, ax, 0.04 + ch, az); } }
        }
      }
      roomPropG.add(g);
    });
  }
}
function rebuildDecor() {
  rebuildRoomProps();
  var cc = 0, cs = 0, cn = 0, cle = 0, cbo = 0, cca = 0, cpo = 0, cba = 0, cdh = 0, cbr = 0, cbars = 0, can = 0, csh = 0, cbk = 0, pc = {};
  function pp(k, x, y, z, sc, ry) { if (!PR[k]) return false; var i = pc[k] || 0; put(PR[k], i, x, y, z, sc, sc, sc, ry || 0); pc[k] = i + 1; return true; }
  var tmids = {}; /* the Temple's prayer mats face their room's middle */
  henList.length = 0; henPig = {}; libBox = {}; flameList.length = 0; troughs = []; dummies = []; denBits = []; treasBits = []; shrineBits = []; prisonFence = []; prisonBits = [];
  for (var lg = 0; lg < N; lg++) if (looseGold[lg] > 0.5 && tiles[lg] === T_FLOOR && seen(lg)) {
    var lf = Math.min(1, looseGold[lg] / 400), lx = tcx(lg), lz = tcz(lg), lr = hash(lg % W, (lg / W) | 0, 13) * TAU;
    if (!pp(lf > 0.6 ? "coinM" : "coinS", lx, 0, lz, 0.26, lr)) put(imCoin, cc++, lx, 0, lz, 0.2 + 0.15 * lf, 0.05 + 0.3 * lf, 0.2 + 0.15 * lf);
  }
  for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
    var n = y * W + x; if (tiles[n] !== T_FLOOR || !room[n] || !complete(n)) continue;
    var cx = x + 0.5, cz = y + 0.5, rot = hash(x, y, 9) * TAU;
    switch (room[n]) {
      case R_TREAS:
        var ed = edgeDirs(n);
        if (ed.length >= 2 && hash(x, y, 71) < 0.7) { var d0 = ed[0]; pp("chestG", cx + DIRS[d0][0] * 0.22, 0, cz + DIRS[d0][1] * 0.22, 0.28, faceIn(d0)); break; }
        if (ed.length === 1 && (x + y) % 3 === 0) { var d1 = ed[0]; pp("trunk", cx + DIRS[d1][0] * 0.28, 0, cz + DIRS[d1][1] * 0.28, 0.22, faceIn(d1)); }
        else if (ed.length === 1 && (x + y) % 3 === 1) { var d3 = ed[0]; treasBits.push([cx + DIRS[d3][0] * 0.3, cz + DIRS[d3][1] * 0.3, hash(x, y, 82) < 0.5 ? "coin_sack" : "bar_stack", faceIn(d3)]); }
        if (tgold[n] > 0.5) { var f = tgold[n] / tileStore(n); if (!pp(f > 0.66 ? "coinL" : f > 0.33 ? "coinM" : "coinS", cx, 0, cz, 0.3, rot)) put(imCoin, cc++, cx, 0, cz, 0.22 + 0.16 * f, 0.05 + 0.4 * f, 0.22 + 0.16 * f, rot); }
        break;
      case R_GRAVE:
        if (!(SC.headstone_round && SC.ossuary)) break; /* until the models load, rebuildRoomProps draws the old graves */
        var ge = edgeDirs(n), gb = libRoom(n), gsol = ge.filter(function (d) { var ex = x + DIRS[d][0], ey = y + DIRS[d][1]; return !inb(ex, ey) || tiles[ey * W + ex] <= T_HWALL; });
        if (cpNear[n]) break;
        if (gsol.length < ge.length && gb.walled && gsol.length < 2) break; /* keep a walled room's ways in clear */
        if (gsol.length && hash(x, y, 53) < 0.4) { /* against the rock: bone niches, wall tombs, a dead tree */
          var gw = DIRS[gsol[0]], gsl = (hash(x, y, 54) - 0.5) * 0.3, gk = hash(x, y, 55);
          treasBits.push([cx + gw[0] * 0.36 - gw[1] * gsl, cz + gw[1] * 0.36 + gw[0] * gsl, gk < 0.4 ? "ossuary" : gk < 0.75 ? "wall_tomb" : "dead_tree", faceIn(gsol[0]) + (gk < 0.75 ? 0 : hash(x, y, 56) * TAU)]);
          break;
        }
        var gox = (hash(x, y, 57) - 0.5) * 0.18, goz = (hash(x, y, 58) - 0.5) * 0.12, gh = hash(x, y, 59), grot = (hash(x, y, 60) - 0.5) * 0.35;
        ge.forEach(function (d) { gox -= DIRS[d][0] * 0.08; goz -= DIRS[d][1] * 0.08; });
        if (y % 3 !== 2) { /* loose rows of graves, all facing the same way, a path every third row */
          var gkey = gh < 0.2 ? "headstone_round" : gh < 0.34 ? "headstone_lean" : gh < 0.45 ? "cross_stone" : gh < 0.58 ? "tomb_slab" : gh < 0.71 ? "grave_mound" : gh < 0.76 ? "open_grave" : gh < 0.81 ? "coffin" : gh < 0.96 ? ["grave_a", "grave_b", "grave_c"][Math.floor(hash(x, y, 61) * 3)] : "";
          if (gkey && SC[gkey]) treasBits.push([cx + gox, cz + goz, gkey, grot]);
        }
        else if (gh < 0.14 && (x + y) % 2 === 1) treasBits.push([cx + gox, cz + goz, "soul_lantern", rot]);
        else if (gh < 0.22) treasBits.push([cx + gox * 2, cz + goz * 2, "bones", rot]);
        break; /* the rows between stay as paths */
      case R_TEMPLE:
        var tpe = edgeDirs(n);
        if (SC.prayer_mat && SC.temple_banner) { /* the Temple upgrade (models: tools/blender/temple.py), with the Library's rules */
          var tb = libRoom(n), tsol = tpe.filter(function (d) { var ex = x + DIRS[d][0], ey = y + DIRS[d][1]; return !inb(ex, ey) || tiles[ey * W + ex] <= T_HWALL; });
          if (cpNear[n]) break;
          if (tsol.length < tpe.length && tb.walled && tsol.length < 2) break; /* keep a walled room's ways in clear */
          var tci = roomComp[n], tmid = tmids[tci];
          if (!tmid) { var tmx = 0, tmz = 0, tl = compTiles[tci] || [n]; tl.forEach(function (t) { tmx += tcx(t); tmz += tcz(t); }); tmid = tmids[tci] = [tmx / tl.length, tmz / tl.length, 0]; }
          if (tsol.length && hash(x, y, 33) < 0.55) { /* against the rock: banners, statue niches, candle racks */
            var tw = DIRS[tsol[0]], tsl = (hash(x, y, 34) - 0.5) * 0.25, tk = hash(x, y, 35);
            treasBits.push([cx + tw[0] * (tk < 0.35 ? 0.44 : 0.36) - tw[1] * tsl, cz + tw[1] * (tk < 0.35 ? 0.44 : 0.36) + tw[0] * tsl, tk < 0.35 ? "temple_banner" : tk < 0.65 ? "shrine_niche" : "candle_rack", faceIn(tsol[0])]);
            break;
          }
          if (tpe.length && (x + y) % 2 === 0 && hash(x, y, 36) < 0.6) { treasBits.push([cx + DIRS[tpe[0]][0] * 0.28, cz + DIRS[tpe[0]][1] * 0.28, "temple_column", 0]); break; } /* a colonnade round the edge */
          var th = hash(x, y, 37), tox = (hash(x, y, 38) - 0.5) * 0.12, toz = (hash(x, y, 39) - 0.5) * 0.12, tface = Math.atan2(-(tmid[0] - cx), -(tmid[1] - cz));
          if (th < 0.55) treasBits.push([cx + tox, cz + toz, "prayer_mat", tface + (hash(x, y, 40) - 0.5) * 0.2]); /* rows of mats, all facing the middle */
          else if (th < 0.66) treasBits.push([cx + tox * 2, cz + toz * 2, "incense_burner", rot]);
          else if (th < 0.74 && (x + y) % 2 === 1) treasBits.push([cx + tox, cz + toz, "offering_table", tface]);
          else if (th < 0.8) treasBits.push([cx + tox * 2, cz + toz * 2, "candles", rot]);
          else if (th < 0.83 && !tmid[2]) { tmid[2] = 1; treasBits.push([cx, cz, "gong", tface]); } /* one gong per Temple */
          break;
        }
        if (tpe.length && (x + y) % 2 === 0 && hash(x, y, 41) < 0.5) pp("pillarD", cx, 0, cz, 0.2, 0);
        else if (tpe.length === 1 && (x + y) % 2 === 1) pp("bannerY", cx + DIRS[tpe[0]][0] * 0.44, 0.15, cz + DIRS[tpe[0]][1] * 0.44, 0.22, faceIn(tpe[0]));
        break;
      case R_LAIR:
        var le = edgeDirs(n);
        if (le.length && (x * 2 + y) % 3 === 0) denBits.push([cx + DIRS[le[0]][0] * 0.3, cz + DIRS[le[0]][1] * 0.3, 0, faceIn(le[0]), hash(x, y, 84) < 0.5 ? "firewood" : "hide_rack"]);
        else if (!le.length && hash(x, y, 75) < 0.18) denBits.push([cx + (hash(x, y, 76) - 0.5) * 0.5, cz + (hash(x, y, 77) - 0.5) * 0.5, 1, rot]);
        break;
      case R_HATCH:
        if (cpNear[n]) break; /* no nests or hens inside the coop and pig pen */
        /* laid out loosely: nests, props and troughs sit at random spots and angles, so the room doesn't read as a grid */
        var he = edgeDirs(n), hj = function (k) { return hash(x, y, k) - 0.5; };
        henList.push(n); if (hash(x, y, 91) < 0.4) henPig[n] = 1; /* this tile's food is a piglet (once its model loads) */
        if (he.length >= 2) { /* corners: a barrel or a heap of grain sacks (no crates: too boxy) */
          var hd0 = he[hash(x, y, 74) < 0.5 ? 0 : 1], kx = cx + DIRS[hd0][0] * 0.22 + hj(75) * 0.12, kz = cz + DIRS[hd0][1] * 0.22 + hj(76) * 0.12;
          if (hash(x, y, 72) < 0.5 && SC.feed_sacks) treasBits.push([kx + DIRS[hd0][0] * 0.06, kz + DIRS[hd0][1] * 0.06, "feed_sacks", faceIn(hd0) + hj(73) * 0.9]);
          else pp("barrelL", kx, 0, kz, 0.2 + hash(x, y, 77) * 0.04, faceIn(hd0) + hj(73) * 0.9);
          break;
        }
        if (hash(x, y, 93) < 0.75) {
          var nox = hj(94) * 0.5, noz = hj(95) * 0.5, ns = 0.11 + hash(x, y, 96) * 0.06;
          if (he.length) { var wd = DIRS[he[0]], along = nox * wd[0] + noz * wd[1]; if (along > -0.08) { nox -= (along + 0.08) * wd[0]; noz -= (along + 0.08) * wd[1]; } } /* keep it off the wall prop */
          put(imNest, cn++, cx + nox, 0.04, cz + noz, ns, ns * (0.85 + hash(x, y, 97) * 0.3), ns, hash(x, y, 98) * TAU);
        }
        if (he.length === 1) {
          var hw = DIRS[he[0]], hk = hash(x, y, 99), sl = hj(100) * 0.3; /* sl slides it along the wall */
          if (hk < 0.32) treasBits.push([cx + hw[0] * 0.3 - hw[1] * sl, cz + hw[1] * 0.3 + hw[0] * sl, hash(x, y, 92) < 0.5 ? "feed_sacks" : "ham_rack", faceIn(he[0]) + hj(101) * 0.6]);
          else if (hk < 0.62) troughs.push([cx + hw[0] * 0.32 - hw[1] * sl * 0.5, cz + hw[1] * 0.32 + hw[0] * sl * 0.5, hw[1] !== 0, hj(102) * 0.35]);
        }
        break;
      case R_LIB:
        /* with the Sculta models: three bookcase variants (sometimes a gap with books heaped on the floor instead), each nudged
           and turned a touch, and the open floor scattered with desks, reading stands, book piles and candles at random spots */
        var shelves = 0, libSc = !!SC.bookcase_a, libWall = -1, libOpen = false;
        for (var sd = 0; sd < 4 && shelves < 2; sd++) {
          var sxn = x + DIRS[sd][0], syn = y + DIRS[sd][1], smn = syn * W + sxn;
          if (inb(sxn, syn) && roomComp[smn] === roomComp[n]) continue;
          if (inb(sxn, syn) && tiles[smn] > T_HWALL) { libOpen = true; continue; } /* a bookcase only stands against real wall, never on an open edge */
          if (libSc) {
            var bj = hash(x, y, 44 + sd) - 0.5, bd = DIRS[sd];
            if (hash(x, y, 40 + sd) < 0.1 && SC.book_pile) treasBits.push([cx + bd[0] * 0.26, cz + bd[1] * 0.26, "book_pile", faceIn(sd) + bj]);
            else treasBits.push([cx + bd[0] * (0.37 + bj * 0.03) - bd[1] * bj * 0.05, cz + bd[1] * (0.37 + bj * 0.03) + bd[0] * bj * 0.05, ["bookcase_a", "bookcase_b", "bookcase_c"][Math.floor(hash(x, y, 48 + sd) * 2.999)], faceIn(sd) + bj * 0.1]);
            shelves++; libWall = sd; continue;
          }
          var along = DIRS[sd][1] !== 0, sx2 = cx + DIRS[sd][0] * 0.36, sz2 = cz + DIRS[sd][1] * 0.36;
          put(imShelf, csh++, sx2, 0, sz2, along ? 0.92 : 0.22, 1.0, along ? 0.22 : 0.92);
          for (var row = 0; row < 3; row++) for (var bk = 0; bk < 4; bk++) {
            var off = -0.33 + bk * 0.22, hgt = 0.16 + hash(x * 7 + bk, y + row, sd) * 0.08, bw = 0.17;
            put(imBooks, cbk, sx2 + (along ? off : -DIRS[sd][0] * 0.08), 0.1 + row * 0.3, sz2 + (along ? -DIRS[sd][1] * 0.08 : off), along ? bw : 0.12, hgt, along ? 0.12 : bw);
            var bh = hash(x + bk * 3, y * 5 + row, sd + 7), pal = [[0.55, 0.16, 0.14], [0.18, 0.3, 0.55], [0.22, 0.42, 0.25], [0.55, 0.42, 0.18], [0.38, 0.2, 0.45]][Math.floor(bh * 5)];
            tint(imBooks, cbk, pal[0], pal[1], pal[2]); cbk++;
          }
          shelves++;
        }
        if (shelves && libWall >= 0 && !libOpen && !cpTiles[n] && hash(x, y, 49) < 0.3) { /* now and then a candle or a heap of books in front of the shelves */
          var fw = DIRS[libWall], fs = (hash(x, y, 50) - 0.5) * 0.4, fx = cx - fw[0] * 0.02 - fw[1] * fs, fz = cz - fw[1] * 0.02 + fw[0] * fs;
          if (hash(x, y, 51) < 0.5) treasBits.push([fx, fz, "book_pile", rot]);
          else { treasBits.push([fx, fz, "candles", rot]); scFlame(fx, fz, rot, 0.05, 0.03, 0.305, 0.032); scFlame(fx, fz, rot, -0.06, 0.04, 0.215, 0.03); scFlame(fx, fz, rot, 0, -0.07, 0.145, 0.028); }
        }
        if (shelves) break;
        var lb = libSc ? libRoom(n) : null, le4 = edgeDirs(n);
        if (libSc && !cpTiles[n] && (lb.walled ? !libOpen && !le4.length : true) && libMid(n, x, y, cx, cz)) break;
        if (libSc) {
          if (cpTiles[n] || (libOpen && lb.walled)) break; /* keep the centerpiece's own tile and a walled room's ways in clear */
          var lh = hash(x, y, 45) * (lb.walled ? 1 : 0.78), lox = (hash(x, y, 46) - 0.5) * 0.36, loz = (hash(x, y, 47) - 0.5) * 0.36; /* open rooms: fuller */
          le4.forEach(function (d) { lox -= DIRS[d][0] * 0.12; loz -= DIRS[d][1] * 0.12; }); /* nudge it in from an open edge */
          if (lh < 0.14) { treasBits.push([cx + lox * 0.4, cz + loz * 0.4, "reading_desk", rot]); scFlame(cx + lox * 0.4, cz + loz * 0.4, rot, 0.17, 0.07, 0.465, 0.03); }
          else if (lh < 0.26) treasBits.push([cx + lox, cz + loz, "reading_stand", rot]);
          else if (lh < 0.46) treasBits.push([cx + lox, cz + loz, "book_pile", rot]);
          else if (lh < 0.6) { treasBits.push([cx + lox, cz + loz, "candles", rot]); scFlame(cx + lox, cz + loz, rot, 0.05, 0.03, 0.305, 0.032); scFlame(cx + lox, cz + loz, rot, -0.06, 0.04, 0.215, 0.03); scFlame(cx + lox, cz + loz, rot, 0, -0.07, 0.145, 0.028); }
          else if (lh < 0.66) treasBits.push([cx + lox * 0.6, cz + loz * 0.6, "globe", rot]);
          else if (lh < 0.72) treasBits.push([cx + lox, cz + loz, "scroll_basket", rot]);
          break;
        }
        if ((x * 3 + y) % 4 === 0) {
          put(imLectern, cle++, cx, 0, cz, 0.24, 0.42, 0.18, rot);
          put(imBook, cbo, cx, 0.42, cz, 0.3, 0.04, 0.22, rot); tint(imBook, cbo, 0.36, 0.16, 0.32); cbo++;
          break;
        }
        if ((x + y * 2) % 5 === 0 && pp("tableS", cx, 0, cz, 0.2, rot)) { pp("candle3", cx + 0.05, 0.36, cz, 0.14, rot); pp("chair", cx + 0.28, 0, cz, 0.18, -Math.PI / 2); break; }
        if ((x + y * 2) % 3 === 0 && pp("candle3", cx + 0.15, 0, cz - 0.1, 0.18)) break;
        if (false) {
          put(imLectern, cle++, cx, 0, cz, 0.3, 0.42, 0.22, rot);
          put(imBook, cbo, cx, 0.42, cz, 0.26, 0.05, 0.2, rot);
          var hb = hash(x, y, 4); tint(imBook, cbo, hb < 0.33 ? 0.55 : hb < 0.66 ? 0.25 : 0.35, hb < 0.33 ? 0.2 : hb < 0.66 ? 0.35 : 0.25, hb < 0.33 ? 0.18 : hb < 0.66 ? 0.6 : 0.5);
          cbo++;
        } else {
          put(imCandle, cca++, cx + 0.15, 0, cz - 0.1, 0.035, 0.22, 0.035); flameList.push([cx + 0.15, 0.22, cz - 0.1, 0.05]);
          put(imCandle, cca++, cx - 0.12, 0, cz + 0.14, 0.03, 0.15, 0.03); flameList.push([cx - 0.12, 0.15, cz + 0.14, 0.04]);
        }
        break;
      case R_TRAIN:
        var te = edgeDirs(n);
        if (SC.weapon_rack && SC.dummy_pell) { /* Sculta layout: loose and scattered, as in the Library (libRoom works for any room) */
          if (cpNear[n]) break; /* the sparring ring spills onto the tiles round a Grand one */
          var tb = libRoom(n), tsol = te.filter(function (d) { var ex = x + DIRS[d][0], ey = y + DIRS[d][1]; return !inb(ex, ey) || tiles[ey * W + ex] <= T_HWALL; });
          if (tsol.length < te.length && tb.walled) break; /* keep a walled room's ways in clear */
          if (tsol.length >= 2 && hash(x, y, 61) < 0.6) { var tc = tsol[hash(x, y, 62) < 0.5 ? 0 : 1]; pp("barrelL", cx + DIRS[tc][0] * 0.22 + (hash(x, y, 63) - 0.5) * 0.12, 0, cz + DIRS[tc][1] * 0.22 + (hash(x, y, 64) - 0.5) * 0.12, 0.19 + hash(x, y, 65) * 0.05, rot); break; }
          if (tsol.length && hash(x, y, 66) < 0.4) { var tw = DIRS[tsol[0]], tsl = (hash(x, y, 67) - 0.5) * 0.3; treasBits.push([cx + tw[0] * 0.32 - tw[1] * tsl, cz + tw[1] * 0.32 + tw[0] * tsl, "weapon_rack", faceIn(tsol[0]) + (hash(x, y, 68) - 0.5) * 0.4]); break; }
          var th = hash(x, y, 69) * (tb.walled ? 1 : 0.8), tox = (hash(x, y, 70) - 0.5) * 0.3, toz = (hash(x, y, 71) - 0.5) * 0.3;
          te.forEach(function (d) { tox -= DIRS[d][0] * 0.12; toz -= DIRS[d][1] * 0.12; }); /* in from the edge */
          if (th < 0.36) { if ((x + y) % 2 === 0) { var dk = hash(x, y, 72); dummies.push([cx + tox, cz + toz, rot, dk < 0.45 ? "dummy" : dk < 0.75 ? "dummy_pell" : "dummy_target"]); } } /* never two dummies side by side; the rest is sparring space */
          else if (th < 0.44) treasBits.push([cx + tox, cz + toz, "shield_pile", rot]);
          else if (th < 0.52) treasBits.push([cx + tox, cz + toz, "weights", rot]);
          else if (th < 0.58 && SC.hay) treasBits.push([cx + tox, cz + toz, "hay", rot]);
          break;
        }
        if (te.length && (x + y) % 2 === 0) { var td = te[0]; pp("rack", cx + DIRS[td][0] * 0.3, 0, cz + DIRS[td][1] * 0.3, 0.3, faceIn(td)); break; }
        if (te.length >= 2) { pp("barrelL", cx + DIRS[te[0]][0] * 0.2, 0, cz + DIRS[te[0]][1] * 0.2, 0.2, rot); break; }
        if (!te.length && (x + y) % 2 === 0) dummies.push([cx, cz, rot]);
        break;
      case R_PIT:
        if (!SC.pit_bench || cpNear[n]) break;
        var pte = edgeDirs(n), ptb = libRoom(n), ptc = pitSpot(n), ptsol = pte.filter(function (d) { var ex = x + DIRS[d][0], ey = y + DIRS[d][1]; return !inb(ex, ey) || tiles[ey * W + ex] <= T_HWALL; });
        if (ptsol.length < pte.length && ptb.walled) break; /* keep a walled room's ways in clear */
        var pth = hash(x, y, 43), ptj = (hash(x, y, 44) - 0.5) * 0.24, ptf = Math.atan2(tcx(ptc) - cx, tcz(ptc) - cz); /* faces the ring */
        if (ptsol.length) { /* against the rock: banners, trophies and a war drum */
          var ptw = DIRS[ptsol[0]], ptk = pth < 0.3 ? "pit_banner" : pth < 0.52 ? "pit_trophies" : pth < 0.62 ? "pit_drum" : pth < 0.8 ? "weapon_rack" : "";
          if (ptsol.length >= 2) ptk = "pit_brazier";
          if (!ptk) break;
          var pto = ptk === "pit_banner" ? 0.44 : ptsol.length >= 2 ? 0.26 : 0.33;
          var ptx = cx + ptw[0] * pto - (ptsol.length >= 2 ? 0 : ptw[1] * ptj), ptz = cz + ptw[1] * pto + (ptsol.length >= 2 ? 0 : ptw[0] * ptj);
          if (ptsol.length >= 2) { ptx += DIRS[ptsol[1]][0] * 0.26; ptz += DIRS[ptsol[1]][1] * 0.26; }
          treasBits.push([ptx, ptz, ptk, faceIn(ptsol[0])]); if (ptk === "pit_brazier") flameList.push([ptx, 0.46, ptz, 0.13]);
          break;
        }
        if (n === ptc) break;
        if (pth < 0.5) treasBits.push([cx - Math.sin(ptf) * 0.3, cz - Math.cos(ptf) * 0.3, "pit_bench", ptf]); /* benches behind the seats */
        else if (pth < 0.6 && !ptb.walled) treasBits.push([cx + ptj, cz + ptj, "pit_brazier", rot]), flameList.push([cx + ptj, 0.46, cz + ptj, 0.13]);
        break;
      case R_SHRINE:
        var se = edgeDirs(n);
        if (SC.rune_stone_a && SC.ember_cluster) { /* Sculta layout: loose and scattered, with the Library's rules (libRoom works for any room) */
          if (cpNear[n]) break;
          var sb = libRoom(n), ssol = se.filter(function (d) { var ex = x + DIRS[d][0], ey = y + DIRS[d][1]; return !inb(ex, ey) || tiles[ey * W + ex] <= T_HWALL; });
          if (ssol.length < se.length && sb.walled) break; /* keep a walled room's ways in clear */
          if (ssol.length && hash(x, y, 85) < 0.45) { var sw = DIRS[ssol[0]], ssl = (hash(x, y, 86) - 0.5) * 0.35; treasBits.push([cx + sw[0] * 0.3 - sw[1] * ssl, cz + sw[1] * 0.3 + sw[0] * ssl, hash(x, y, 87) < 0.55 ? "rune_stone_a" : "rune_stone_b", faceIn(ssol[0]) + (hash(x, y, 88) - 0.5) * 0.7]); break; }
          var sh2 = hash(x, y, 89) * (sb.walled ? 1 : 0.8), sox = (hash(x, y, 90) - 0.5) * 0.34, soz = (hash(x, y, 91) - 0.5) * 0.34;
          se.forEach(function (d) { sox -= DIRS[d][0] * 0.12; soz -= DIRS[d][1] * 0.12; }); /* in from the edge */
          if (sh2 < 0.2) { if ((x + y) % 2 === 0) { var bs = 0.17 + hash(x, y, 92) * 0.06; put(imBrazier, cbr++, cx + sox, 0, cz + soz, bs, bs * 1.5, bs, rot); flameList.push([cx + sox, bs * 1.5, cz + soz, bs * 0.85]); } } /* never two side by side */
          else if (sh2 < 0.44) treasBits.push([cx + sox, cz + soz, "ember_cluster", rot]);
          else if (sh2 < 0.58) treasBits.push([cx + sox * 0.5, cz + soz * 0.5, "ember_crack", rot]);
          else if (sh2 < 0.66 && SC.candles) { treasBits.push([cx + sox, cz + soz, "candles", rot]); scFlame(cx + sox, cz + soz, rot, 0.05, 0.03, 0.305, 0.032); scFlame(cx + sox, cz + soz, rot, -0.06, 0.04, 0.215, 0.03); scFlame(cx + sox, cz + soz, rot, 0, -0.07, 0.145, 0.028); }
          break;
        }
        if ((x + y) % 3 === 0 && !se.length) { put(imBrazier, cbr++, cx, 0, cz, 0.2, 0.3, 0.2); flameList.push([cx, 0.3, cz, 0.17]); }
        else if (se.length && (x + y) % 2 === 0) shrineBits.push([cx + DIRS[se[0]][0] * 0.3, cz + DIRS[se[0]][1] * 0.3, 0, faceIn(se[0])]);
        else if (hash(x, y, 78) < 0.35) shrineBits.push([cx + (hash(x, y, 79) - 0.5) * 0.4, cz + (hash(x, y, 80) - 0.5) * 0.4, 1, rot]);
        break;
      case R_PRISON:
        var pe0 = edgeDirs(n);
        if (SC.wall_chains && SC.chain_post) { /* the Prison upgrade (models: tools/blender/prison.py): loose and scattered, with the Library's rules */
          var pb = libRoom(n), psol = pe0.filter(function (d) { var ex = x + DIRS[d][0], ey = y + DIRS[d][1]; return !inb(ex, ey) || tiles[ey * W + ex] <= T_HWALL; });
          pe0.forEach(function (dd) { if (psol.indexOf(dd) < 0) prisonFence.push([cx + DIRS[dd][0] * 0.46, cz + DIRS[dd][1] * 0.46, DIRS[dd][1] !== 0]); }); /* bars on the open sides only */
          if (cpNear[n]) break;
          if (psol.length < pe0.length && pb.walled && psol.length < 2) break; /* keep a walled room's ways in clear */
          if (psol.length && hash(x, y, 93) < 0.5) { /* against the rock: chains and manacles, a straw bed, or a bucket in a corner */
            var pw = DIRS[psol[0]], psl = (hash(x, y, 94) - 0.5) * 0.35, pk = hash(x, y, 95);
            if (pk < 0.55) treasBits.push([cx + pw[0] * 0.4 - pw[1] * psl, cz + pw[1] * 0.4 + pw[0] * psl, "wall_chains", faceIn(psol[0])]);
            else if (pk < 0.82) treasBits.push([cx + pw[0] * 0.2 - pw[1] * psl * 0.5, cz + pw[1] * 0.2 + pw[0] * psl * 0.5, "straw_pallet", faceIn(psol[0]) + Math.PI / 2 + (hash(x, y, 96) - 0.5) * 0.3]);
            else treasBits.push([cx + pw[0] * 0.3 - pw[1] * psl, cz + pw[1] * 0.3 + pw[0] * psl, "bucket", rot]);
            if (psol.length >= 2 && hash(x, y, 81) < 0.5) pp("keys", cx + DIRS[psol[1]][0] * 0.4, 0.55, cz + DIRS[psol[1]][1] * 0.4, 0.2, faceIn(psol[1]));
            break;
          }
          var ph = hash(x, y, 97) * (pb.walled ? 1 : 0.85), pox = (hash(x, y, 98) - 0.5) * 0.34, poz = (hash(x, y, 99) - 0.5) * 0.34;
          pe0.forEach(function (d) { pox -= DIRS[d][0] * 0.12; poz -= DIRS[d][1] * 0.12; }); /* in from the edge */
          if (ph < 0.24) prisonBits.push([cx + pox, cz + poz, rot]);
          else if (ph < 0.36) { if ((x + y) % 2 === 0) treasBits.push([cx + pox, cz + poz, "chain_post", rot]); } /* never two side by side */
          else if (ph < 0.45) treasBits.push([cx + pox, cz + poz, "bones", rot]);
          else if (ph < 0.52) treasBits.push([cx + pox * 0.6, cz + poz * 0.6, "straw_pallet", rot]);
          else if (ph < 0.57) treasBits.push([cx + pox, cz + poz, "bucket", rot]);
          else if (ph < 0.61 && (x + y) % 2 === 0) treasBits.push([cx + pox * 0.5, cz + poz * 0.5, "stocks", rot]);
          break; /* the rest stays bare, room for the prisoners */
        }
        pe0.forEach(function (dd) { prisonFence.push([cx + DIRS[dd][0] * 0.46, cz + DIRS[dd][1] * 0.46, DIRS[dd][1] !== 0]); });
        if ((x + y) % 2 === 0) prisonBits.push([cx, cz, rot]);
        var pe = edgeDirs(n); if (pe.length >= 2 && hash(x, y, 81) < 0.5) pp("keys", cx + DIRS[pe[0]][0] * 0.4, 0.55, cz + DIRS[pe[0]][1] * 0.4, 0.2, faceIn(pe[0]));
        /* no rubble piles: the owner found them reading as black blobs on the dark floor */
        break;
      case R_WORK:
        var we = edgeDirs(n);
        if (SC.workbench && SC.tool_rack) { /* the Workshop upgrade (models: tools/blender/workshop.py): loose and scattered, with the Library's rules */
          var wb = libRoom(n), wsol = we.filter(function (d) { var ex = x + DIRS[d][0], ey = y + DIRS[d][1]; return !inb(ex, ey) || tiles[ey * W + ex] <= T_HWALL; });
          if (cpNear[n]) break;
          if (wsol.length < we.length && wb.walled && wsol.length < 2) break; /* keep a walled room's ways in clear */
          if (wsol.length && hash(x, y, 63) < 0.6) { /* against the rock: tool racks, shelves of parts, lumber */
            var ww = DIRS[wsol[0]], wsl = (hash(x, y, 64) - 0.5) * 0.3, wk = hash(x, y, 65), wr = faceIn(wsol[0]) + (hash(x, y, 66) - 0.5) * 0.12;
            treasBits.push([cx + ww[0] * 0.38 - ww[1] * wsl, cz + ww[1] * 0.38 + ww[0] * wsl, wk < 0.4 ? "tool_rack" : wk < 0.75 ? "parts_shelf" : "lumber_pile", wr]);
            if (wsol.length >= 2 && hash(x, y, 67) < 0.5) pp(hash(x, y, 73) < 0.5 ? "boxes" : "barrelL", cx + DIRS[wsol[1]][0] * 0.25, 0, cz + DIRS[wsol[1]][1] * 0.25, 0.2, rot);
            break;
          }
          var wh = hash(x, y, 68) * (wb.walled ? 1 : 0.74), wox = (hash(x, y, 69) - 0.5) * 0.3, woz = (hash(x, y, 70) - 0.5) * 0.3;
          we.forEach(function (d) { wox -= DIRS[d][0] * 0.12; woz -= DIRS[d][1] * 0.12; }); /* in from the edge */
          if (wh < 0.2) { if ((x + y) % 2 === 0) treasBits.push([cx + wox * 0.5, cz + woz * 0.5, "workbench", rot]); else put(imAnvil, can++, cx + wox, 0, cz + woz, 0.32, 0.26, 0.18, rot); }
          else if (wh < 0.3) { if ((x + y) % 2 === 0) treasBits.push([cx + wox * 0.4, cz + woz * 0.4, "door_build", rot]); }
          else if (wh < 0.39) put(imAnvil, can++, cx + wox, 0, cz + woz, 0.32, 0.26, 0.18, rot);
          else if (wh < 0.47) treasBits.push([cx + wox, cz + woz, "grindstone", rot]);
          else if (wh < 0.56) treasBits.push([cx + wox, cz + woz, "gear_crate", rot]);
          else if (wh < 0.63) treasBits.push([cx + wox, cz + woz, "mine_casings", rot]);
          else if (wh < 0.69) { put(imBrazier, cbr++, cx + wox, 0, cz + woz, 0.16, 0.22, 0.16); flameList.push([cx + wox, 0.22, cz + woz, 0.12]); }
          break; /* the rest stays clear for the crafters */
        }
        if (we.length >= 2) { pp(hash(x, y, 73) < 0.5 ? "boxes" : "barrelL", cx + DIRS[we[0]][0] * 0.2, 0, cz + DIRS[we[0]][1] * 0.2, 0.22, rot); break; }
        if (!we.length && (x + y) % 2 === 0 && pp("tableL", cx, 0, cz, 0.22, (x % 2) * Math.PI / 2)) { pp("stool", cx + 0.3, 0, cz + 0.3, 0.2, rot); break; }
        if ((x + y) % 2 !== 0 && pp("crates", cx, 0, cz, 0.18, rot)) {}
        else if ((x + y) % 2 === 0) { put(imAnvil, can++, cx, 0, cz, 0.32, 0.26, 0.18, rot); }
        else { put(imBrazier, cbr++, cx, 0, cz, 0.16, 0.22, 0.16); flameList.push([cx, 0.22, cz, 0.12]); }
        break;
    }
  }
  buildRoomExtras(); bakeRoomProps(); roomSndDirty = true;
  var cv2 = 0, cm2 = 0, cd2 = 0;
  for (var i = 0; i < trapTiles.length; i++) {
    var tn = trapTiles[i], tx = tcx(tn), tz = tcz(tn), tt = trap[tn];
    if (tt === 1) { put(imVent, cv2, tx, 0, tz, 0.3, 0.04, 0.3); put(imVentGlow, cv2, tx, imVent.userData.sc ? 0.02 : 0.045, tz, imVent.userData.sc ? 0.24 : 0.4, 1, imVent.userData.sc ? 0.24 : 0.4, Math.PI / 4); cv2++; }
    else if (tt === 2) put(imMine, cm2++, tx, 0.1, tz, 0.13, 0.1, 0.13, hash(tn, 1, 3) * 3);
    else if (tt === 3) {
      var wx = !passable(tn - 1) || !passable(tn + 1);
      if (imDoor.userData.sc) put(imDoor, cd2, tx, 0, tz, 0.98, 1.1, 0.2, wx ? 0 : Math.PI / 2); /* the model is wide along x, so turn it */
      else put(imDoor, cd2, tx, 0, tz, wx ? 0.98 : 0.2, 1.1, wx ? 0.2 : 0.98);
      var dh = Math.max(0.35, doorHp[tn] / 320); tint(imDoor, cd2, dh, dh, dh); cd2++;
    }
  }
  if (PR.torch) {
    for (var ty2 = 1; ty2 < H - 1; ty2++) for (var tx2 = 1; tx2 < W - 1; tx2++) {
      var wn = ty2 * W + tx2, wt = tiles[wn];
      if ((wt !== T_ROCK && wt !== T_HWALL && wt !== T_GOLD) || !seen(wn) || hash(tx2, ty2, 21) > 0.22) continue;
      for (var d2 = 0; d2 < 4; d2++) {
        var fx2 = tx2 + DIRS[d2][0], fy2 = ty2 + DIRS[d2][1], fn = fy2 * W + fx2;
        if (tiles[fn] !== T_FLOOR || owner[fn] !== ME || room[fn] === R_LIB || trap[fn] || struct[fn]) continue;
        var fo = fort[(ty2 + DIRS[d2][1]) * W + tx2 + DIRS[d2][0]] ? 0.42 : 0.47, px2 = tx2 + 0.5 + DIRS[d2][0] * fo, pz2 = ty2 + 0.5 + DIRS[d2][1] * fo, ry2 = Math.atan2(DIRS[d2][0], DIRS[d2][1]);
        var ww = wallWarp(px2, 0.9, pz2); px2 += ww[0]; pz2 += ww[1];
        pp("torch", px2, 0.55, pz2, 0.4, ry2);
        if (TORCH_TIP) { var tcs = Math.cos(ry2), tsn = Math.sin(ry2), tlx = TORCH_TIP[0] * 0.4, tlz = TORCH_TIP[2] * 0.4;
          flameList.push([px2 + tlx * tcs + tlz * tsn, 0.55 + TORCH_TIP[1] * 0.4 + 0.03, pz2 - tlx * tsn + tlz * tcs, 0.08]); }
        else flameList.push([px2 + DIRS[d2][0] * 0.2, 0.86, pz2 + DIRS[d2][1] * 0.2, 0.08]);
        break;
      }
    }
  }
  Object.keys(PR).forEach(function (k) { fin(PR[k], pc[k] || 0); });
  fin(imVent, cv2); fin(imVentGlow, cv2); fin(imMine, cm2); fin(imDoor, cd2); fin(imBars, cbars); fin(imAnvil, can);
  fin(imShelf, csh); fin(imBooks, cbk);
  fin(imCoin, cc); fin(imStraw, cs); fin(imNest, cn); fin(imLectern, cle); fin(imBook, cbo); fin(imCandle, cca);
  fin(imPost, cpo); fin(imBar, cba); fin(imDummyHead, cdh); fin(imBrazier, cbr);
}

/* structures */
function P(parent, geo, mat, sx, sy, sz, x, y, z, rx, ry, rz) {
  var m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz); m.position.set(x || 0, y || 0, z || 0); m.rotation.set(rx || 0, ry || 0, rz || 0);
  parent.add(m); return m;
}
function grp(parent, x, y, z) { var g = new THREE.Group(); g.position.set(x || 0, y || 0, z || 0); parent.add(g); return g; }

var heartG = new THREE.Group(), heartCrystal, heartRingA, heartRingB;
P(heartG, gCylB, lam(0x2a1d1a), 0.48, 0.2, 0.48);
[[-0.38, -0.38], [0.38, -0.38], [-0.38, 0.38], [0.38, 0.38]].forEach(function (p) { P(heartG, gConeB, lam(0x3a2622), 0.07, 0.75, 0.07, p[0], 0, p[1]); });
heartCrystal = P(heartG, gIco, lam(0xff5a1f, 0xc8320a), 0.3, 0.42, 0.3, 0, 1.05, 0);
heartRingA = P(heartG, gTorus, bas(0xffa24a, true), 0.48, 0.48, 0.48, 0, 1.05, 0, Math.PI / 2);
heartRingB = P(heartG, gTorus, bas(0xff6a2a, true), 0.4, 0.4, 0.4, 0, 1.05, 0, 0.6);
heartG.userData.base = heartG.children.slice(0, 5);
scene.add(heartG);
var rheartG = new THREE.Group(), rheartCrystal, rheartRing;
P(rheartG, gCylB, lam(0x1a2a28), 0.48, 0.2, 0.48);
[[-0.38, -0.38], [0.38, -0.38], [-0.38, 0.38], [0.38, 0.38]].forEach(function (p) { P(rheartG, gConeB, lam(0x223634), 0.07, 0.75, 0.07, p[0], 0, p[1]); });
rheartCrystal = P(rheartG, gIco, lam(0x2ad6c0, 0x0a8a7a), 0.3, 0.42, 0.3, 0, 1.05, 0);
rheartRing = P(rheartG, gTorus, bas(0x6af0e0, true), 0.48, 0.48, 0.48, 0, 1.05, 0, Math.PI / 2);
rheartG.userData.base = rheartG.children.slice(0, 5);
rheartG.visible = false; scene.add(rheartG);
/* Portals: a swirling vortex pool, a column of light, spiralling motes and four rune stones.
   All motion runs in shaders (no per-frame CPU work), about 8 draw calls per portal at any quality.
   pulsePortal() flares one when something comes through. */
var FX_VS = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
var VORTEX_FS = "uniform float uT, uOpen, uPulse; uniform vec3 uA, uB; varying vec2 vUv;\n" +
  "void main(){ vec2 p = vUv * 2.0 - 1.0; float r = length(p); if (r > 1.0) discard; float a = atan(p.y, p.x);\n" +
  " float arms = 0.5 + 0.5 * sin(a * 3.0 + r * 9.0 - uT * (1.5 + uOpen * 2.5));\n" +
  " float fine = 0.5 + 0.5 * sin(a * 7.0 - r * 16.0 + uT * 3.0) * sin(r * 22.0 - uT * 6.0);\n" +
  " float rim = smoothstep(0.78, 0.95, r) * (1.0 - smoothstep(0.95, 1.0, r));\n" +
  " vec3 c = mix(uA, uB, arms * 0.7 + fine * 0.3) * (0.3 + arms) * smoothstep(1.0, 0.55, r);\n" +
  " c *= 1.0 - (1.0 - smoothstep(0.0, 0.28, r)) * 0.9; c += uB * rim * 1.4;\n" +
  " gl_FragColor = vec4(c * (0.22 + 0.78 * uOpen) * (1.0 + uPulse * 1.5), 1.0); }";
var COLUMN_FS = "uniform float uT, uOpen, uPulse; uniform vec3 uB; varying vec2 vUv;\n" +
  "void main(){ float st = 0.5 + 0.5 * sin((vUv.x * 7.0 + vUv.y * 2.0 - uT * 0.35) * 6.2832);\n" +
  " float st2 = 0.5 + 0.5 * sin((vUv.x * 13.0 - vUv.y * 1.3 + uT * 0.2) * 6.2832);\n" +
  " float fade = pow(1.0 - vUv.y, 2.2) * smoothstep(0.0, 0.06, vUv.y);\n" +
  " float a = fade * (0.25 + 0.5 * st * st2) * (uOpen * 0.85 + uPulse * 1.8);\n" +
  " gl_FragColor = vec4(uB * a, 1.0); }";
var MOTE_VS = "attribute vec3 aS; uniform float uT, uOpen, uPulse, uPx; varying float vA;\n" +
  "void main(){ float life = fract(aS.x + uT * (0.18 + 0.2 * aS.y) * (0.4 + 0.6 * uOpen));\n" +
  " float r = mix(0.62, 0.04, life) * (1.0 + uPulse * 0.5); float ang = aS.z * 6.2832 + life * 7.0 * (0.7 + aS.y);\n" +
  " vec3 p = vec3(cos(ang) * r, 0.1 + life * life * 1.7 * (0.5 + aS.y), sin(ang) * r);\n" +
  " vA = sin(life * 3.1416) * (0.15 + 0.85 * uOpen);\n" +
  " vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = (0.03 + aS.y * 0.04) * (1.0 + uPulse) * uPx / -mv.z;\n" +
  " gl_Position = projectionMatrix * mv; }";
var MOTE_FS = "uniform vec3 uB; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d) * vA; gl_FragColor = vec4(mix(uB, vec3(1.0), 0.35) * a, 1.0); }";
var portals = [];
function fxMat(vs, fs, u, side) { return new THREE.ShaderMaterial({ uniforms: u, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: side || THREE.FrontSide }); }
function makePortal(colA, colB, stone, glow) {
  var g = new THREE.Group();
  var u = { uT: fxU.uT, uPx: fxU.uPx, uOpen: { value: 0 }, uPulse: { value: 0 }, uA: { value: new THREE.Color(colA) }, uB: { value: new THREE.Color(colB) } };
  P(g, gCylB, lam(stone), 0.47, 0.07, 0.47);
  P(g, gTorus, lam(0x3a3044, glow), 0.46, 0.46, 0.6, 0, 0.075, 0, Math.PI / 2);
  var pool = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.88).rotateX(-Math.PI / 2), fxMat(FX_VS, VORTEX_FS, u)); pool.position.y = 0.08; pool.renderOrder = 3; g.add(pool);
  var colG = new THREE.CylinderGeometry(0.34, 0.26, 2.4, 20, 1, true); colG.translate(0, 1.28, 0);
  var col = new THREE.Mesh(colG, fxMat(FX_VS, COLUMN_FS, u, THREE.DoubleSide)); col.renderOrder = 4; g.add(col);
  var MN = 64, mg = new THREE.BufferGeometry(), ms = new Float32Array(MN * 3);
  for (var i = 0; i < MN * 3; i++) ms[i] = Math.random();
  mg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MN * 3), 3)); mg.setAttribute("aS", new THREE.BufferAttribute(ms, 3));
  var motes = new THREE.Points(mg, fxMat(MOTE_VS, MOTE_FS, u)); motes.frustumCulled = false; motes.renderOrder = 5; g.add(motes);
  var runes = [], stones = [];
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (d) {
    var x = d[0] * 0.36, z = d[1] * 0.36;
    stones.push(P(g, gConeB, lam(stone), 0.07, 0.5, 0.07, x, 0.05, z));
    runes.push(P(g, gOct, bas(colB, true), 0.045, 0.07, 0.045, x, 0.68, z));
  });
  scene.add(g);
  var o = { g: g, u: u, runes: runes, stones: stones, stoneCol: stone, open: 0 }; portals.push(o); scPortal(o); return o;
}
var portalFx = makePortal(0x5a2aa8, 0xb98cff, 0x2e2636, 0x2a1440), portalG = portalFx.g;
var rportalFx = makePortal(0x5a2aa8, 0xb98cff, 0x2e2636, 0x2a1440), rportalG = rportalFx.g; rportalG.visible = false;
function pulsePortal(o) { o.u.uPulse.value = 1; shock(o.g.position.x, o.g.position.z, 0xb98cff, 1.7, 0.8); }
function nearPortal(x, z) { for (var i = 0; i < portals.length; i++) { var g = portals[i].g; if (g.visible && Math.abs(g.position.x - x) < 0.9 && Math.abs(g.position.z - z) < 0.9) return portals[i]; } return null; }
function updatePortals(dt) {
  for (var i = 0; i < portals.length; i++) {
    var o = portals[i], target = o === portalFx ? (owner[portalTile] === ME ? 1 : 0) : (rportalTile >= 0 && owner[rportalTile] ? 1 : 0);
    o.open += (target - o.open) * Math.min(1, dt * 2); o.u.uOpen.value = o.open;
    o.u.uPulse.value = Math.max(0, o.u.uPulse.value - dt * 1.4);
    for (var k = 0; k < o.runes.length; k++) { var r = o.runes[k]; r.position.y = 0.68 + (reduceMotion ? 0 : Math.sin(fxU.uT.value * 1.8 + k * 1.6) * 0.04); r.rotation.y = fxU.uT.value * 1.2; var rs = 0.6 + 0.4 * o.open + o.u.uPulse.value * 0.8; r.scale.set(0.045 * rs, 0.07 * rs, 0.045 * rs); }
  }
}
/* Shockwave rings on the floor: arrivals, spells, level-ups. A pool of 8, one draw call each while active. */
var SHOCK_FS = "uniform float uP; uniform vec3 uC; varying vec2 vUv;\n" +
  "void main(){ float r = length(vUv * 2.0 - 1.0); float w = 0.12 + 0.1 * (1.0 - uP); float ring = smoothstep(uP - w, uP, r) * (1.0 - smoothstep(uP, uP + 0.03, r));\n" +
  " float fill = (1.0 - smoothstep(0.0, uP, r)) * 0.18; gl_FragColor = vec4(uC * (ring + fill) * (1.0 - uP) * 1.6, 1.0); }";
var shockPool = [], shocks = [];
for (var shi = 0; shi < 8; shi++) { var shm = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), fxMat(FX_VS, SHOCK_FS, { uP: { value: 0 }, uC: { value: new THREE.Color() } })); shm.visible = false; shm.renderOrder = 4; scene.add(shm); shockPool.push(shm); }
function shock(x, z, color, size, dur) {
  var m = shockPool.length ? shockPool.pop() : (shocks.length ? shocks.shift().m : null); if (!m) return;
  m.material.uniforms.uC.value.setHex(color); m.material.uniforms.uP.value = 0;
  m.position.set(x, 0.07, z); m.scale.set(size * 2, 1, size * 2); m.visible = true;
  shocks.push({ m: m, t: 0, d: dur || 0.7 });
}
function updateShocks(dt) {
  for (var i = shocks.length - 1; i >= 0; i--) {
    var s = shocks[i]; s.t += dt; var p = s.t / s.d;
    if (p >= 1) { s.m.visible = false; shockPool.push(s.m); shocks.splice(i, 1); continue; }
    s.m.material.uniforms.uP.value = 1 - (1 - p) * (1 - p);
  }
}
/* The fire: a billboard flame shader wrapped round the crystal. It burns brighter with the fire's health and flares when hit. */
var FLAME_FS = "uniform float uT, uI; uniform vec3 uC1, uC2; varying vec2 vUv;\n" + NOISE_GLSL + FLAME_CORE_GLSL +
  "void main(){ vec2 f = flameShape(vUv, uT * 0.8, 3.1), g = flameShape(vec2(vUv.x * 1.25 - 0.125, vUv.y * 1.15), uT * 1.1 + 4.0, 7.7);\n" +
  " float sh = max(f.x, g.x * 0.8), core = max(f.y, g.y * 0.7);\n" +
  " vec3 c = mix(uC1 * 0.75, uC1, smoothstep(0.0, 0.5, sh)); c = mix(c, uC2, core);\n" +
  " gl_FragColor = vec4(c * sh * uI, 1.0); }";
function makeFlame(parent, c1, c2) {
  var u = { uT: fxU.uT, uI: { value: 1 }, uC1: { value: new THREE.Color(c1) }, uC2: { value: new THREE.Color(c2) } };
  var m = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.7).translate(0, 0.85, 0), fxMat(FX_VS, FLAME_FS, u, THREE.DoubleSide));
  m.position.y = 0.55; m.renderOrder = 5; parent.add(m); return m;
}
var heartFlame = makeFlame(heartG, 0xe0400a, 0xffd27a), rheartFlame = makeFlame(rheartG, 0x0a9a8a, 0xb0fff0);
/* The heroes' gate: a shimmering veil that ripples harder as a raid gets close. */
var VEIL_FS = "uniform float uT, uW; varying vec2 vUv;\n" +
  "void main(){ vec2 p = vUv; float d = length((p - vec2(0.5, 0.45)) * vec2(1.0, 0.7));\n" +
  " float rip = 0.5 + 0.5 * sin(d * 40.0 - uT * (3.0 + uW * 5.0)); float bands = 0.5 + 0.5 * sin(p.x * 18.0 + sin(p.y * 6.0 + uT * 1.3) * 2.0 + uT * 0.8);\n" +
  " float edge = smoothstep(0.0, 0.12, p.x) * smoothstep(0.0, 0.12, 1.0 - p.x) * smoothstep(0.0, 0.08, p.y) * smoothstep(0.0, 0.1, 1.0 - p.y);\n" +
  " float a = edge * (0.16 + 0.22 * bands + 0.4 * rip * uW) * (0.7 + 0.7 * uW);\n" +
  " gl_FragColor = vec4(mix(vec3(0.6, 0.85, 1.0), vec3(1.0), rip * uW * 0.5) * a, 1.0); }";
var veilU = { uT: fxU.uT, uW: { value: 0 } };
/* The Sun Altar: slowly turning shafts of light, and a blast when it is destroyed. */
var RAYS_FS = "uniform float uT, uI; varying vec2 vUv;\n" +
  "void main(){ float b = pow(0.5 + 0.5 * sin((vUv.x * 9.0 + uT * 0.05) * 6.2832), 6.0) + 0.6 * pow(0.5 + 0.5 * sin((vUv.x * 5.0 - uT * 0.03) * 6.2832), 8.0);\n" +
  " float f = pow(1.0 - vUv.y, 1.6) * smoothstep(0.0, 0.08, vUv.y); gl_FragColor = vec4(vec3(1.0, 0.88, 0.55) * b * f * 0.5 * uI, 1.0); }";
var raysU = { uT: fxU.uT, uI: { value: 1 } }, altarAlive = false, altarBoom = 0;
function altarBlast(x, z) {
  altarBoom = 1; shock(x, z, 0xffd860, 3.6, 1.5); shock(x, z, 0xfff4d0, 1.8, 0.8);
  burst(x, 1, z, 40, 0xffd860, 4, 5); burst(x, 1, z, 20, 0xffffff, 3, 4);
  if (Math.hypot(x - cam.tx, z - cam.tz) < 16) camShake = 0.6;
}
var altarG = new THREE.Group(), altarSun;
P(altarG, gCylB, lam(0xe8e2d0), 0.45, 0.18, 0.45);
P(altarG, gCylB, lam(0xd8d0bc), 0.16, 0.8, 0.16);
altarG.userData.base = altarG.children.slice(0, 2);
altarSun = grp(altarG, 0, 1.05, 0);
P(altarSun, gCyl, bas(0xffd860), 0.3, 0.04, 0.3, 0, 0, 0, Math.PI / 2);
for (var ai = 0; ai < 10; ai++) { var aa = ai / 10 * TAU; P(altarSun, gCone, bas(0xffe9a0), 0.04, 0.16, 0.04, Math.cos(aa) * 0.4, Math.sin(aa) * 0.4, 0, 0, 0, aa - Math.PI / 2); }
var raysG = new THREE.CylinderGeometry(0.95, 0.24, 3.4, 24, 1, true); raysG.translate(0, 1.7 + 0.95, 0);
var altarRays = new THREE.Mesh(raysG, fxMat(FX_VS, RAYS_FS, raysU, THREE.DoubleSide)); altarRays.renderOrder = 4; altarG.add(altarRays);
scene.add(altarG);
var gateG = new THREE.Group(), gateVeil;
P(gateG, gBox, lam(0xd8d2c4), 0.14, 0.95, 0.16, -0.38, 0, 0);
P(gateG, gBox, lam(0xd8d2c4), 0.14, 0.95, 0.16, 0.38, 0, 0);
P(gateG, gBox, lam(0xe6e0d2), 0.94, 0.14, 0.2, 0, 0.92, 0);
gateG.userData.base = gateG.children.slice(0, 3);
gateVeil = P(gateG, gQuad, fxMat(FX_VS, VEIL_FS, veilU, THREE.DoubleSide), 0.62, 0.88, 1, 0, 0.46, 0); gateVeil.renderOrder = 4;
scene.add(gateG);
var rallyG = new THREE.Group();
P(rallyG, gCylB, lam(0x3a2a20), 0.025, 1.3, 0.025);
var rallyFlag = P(rallyG, gQuad, new THREE.MeshLambertMaterial({ color: 0xff5a2a, emissive: 0x5a1000, side: THREE.DoubleSide }), 0.5, 0.32, 1, 0.26, 1.12, 0);
rallyG.visible = false; scene.add(rallyG);
var hoverMat = new THREE.MeshBasicMaterial({ map: borderTex, transparent: true, depthWrite: false, color: 0xffb347 });
var hoverMesh = new THREE.Mesh(gPlane, hoverMat); hoverMesh.visible = false; hoverMesh.renderOrder = 4; scene.add(hoverMesh);
var ringMat = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.8, depthWrite: false });
var spellRing = new THREE.Mesh(gTorus, ringMat); spellRing.rotation.x = Math.PI / 2; spellRing.visible = false; scene.add(spellRing);
var selRing = new THREE.Mesh(gTorus, new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.9, depthWrite: false }));
selRing.rotation.x = Math.PI / 2; selRing.visible = false; scene.add(selRing);

function placeStructs() {
  heartG.position.set(heart.x, 0, heart.z); heartLight.position.set(heart.x, 1.8, heart.z);
  portalG.position.set(tcx(portalTile), 0, tcz(portalTile)); portalLight.position.set(tcx(portalTile), 1.2, tcz(portalTile));
  altarG.position.set(altar.x, 0, altar.z); altarLight.position.set(altar.x, 2, altar.z);
  gateG.position.set(tcx(gateTile), 0, tcz(gateTile)); gateLight.position.set(tcx(gateTile), 1.2, tcz(gateTile) + 0.4);
  var hasA = altar.tile >= 0; altarG.visible = hasA; gateG.visible = gateTile >= 0; altarLight.userData.off = !hasA; gateLight.userData.off = gateTile < 0; /* never .visible: a change in the number of lights rebuilds every material */
  if (rheart) rheartG.position.set(rheart.x, 0, rheart.z);
  if (rportalTile >= 0) rportalG.position.set(tcx(rportalTile), 0, tcz(rportalTile));
}

/* =========================================================
   Unit models (all original designs)
   ========================================================= */
var MG = {};
function baseG(sh) { var g = new THREE.Group(); P(g, gPlane, shadowMat, sh, 1, sh, 0, 0.014, 0); g.userData = {}; return g; }
/* ---- Creature modelling kit ----
   Creatures are modelled in metres inside a scaled group, then baked: every static part sharing a
   material is merged into one mesh (and each animated part likewise), so a creature costs a handful
   of draw calls. Each type is built once and cloned, so all units share the same geometry. */
function sym(f) { f(-1); f(1); }
function tapG(r) { r = Math.max(0, Math.round(r * 10) / 10); var k = "tp" + r; if (!MG[k]) { MG[k] = new THREE.CylinderGeometry(r, 1, 1, 8, 1); MG[k].translate(0, 0.5, 0); } return MG[k]; }
var gTip = new THREE.ConeGeometry(1, 1, 6); gTip.translate(0, 0.5, 0);
var gSphM = new THREE.SphereGeometry(1, 10, 8);
var _sv = new THREE.Vector3(), _sup = new THREE.Vector3(0, 1, 0);
function seg(par, mat, a, b, r0, r1, geo) {
  _sv.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); var L = _sv.length() || 1e-4;
  var m = new THREE.Mesh(geo || tapG((r1 == null ? r0 : r1) / r0), mat);
  m.scale.set(r0, L, r0); m.position.set(a[0], a[1], a[2]); m.quaternion.setFromUnitVectors(_sup, _sv.multiplyScalar(1 / L));
  par.add(m); return m;
}
function spk(par, mat, a, b, r) { return seg(par, mat, a, b, r, 0, gTip); }
function el(par, mat, rx, ry, rz, x, y, z, ax, ay, az) { return P(par, gSphM, mat, rx, ry, rz, x, y, z, ax, ay, az); }
function eo(par, mat, rx, ry, rz, x, y, z, ax, ay, az) { return P(par, gSphLo, mat, rx, ry, rz, x, y, z, ax, ay, az); }
function bx(par, mat, sx, sy, sz, x, y, z, ax, ay, az) { return P(par, gBoxC, mat, sx, sy, sz, x, y, z, ax, ay, az); }
function band(par, mat, y0, y1, rx, rz) { var m = seg(par, mat, [0, y0, 0], [0, y1, 0], rx); m.scale.z = rz; return m; }
/* lathe from [radius, y] pairs, bottom first; tatter pulls alternate hem points down into rags */
function latheG(key, prof, segs, tatter) {
  if (MG[key]) return MG[key];
  segs = segs || 14;
  var g = new THREE.LatheGeometry(prof.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), segs);
  if (tatter) {
    var pa = g.attributes.position, np = prof.length;
    for (var i = 0; i <= segs; i++) { var q = i % segs, d = q % 2 ? tatter * (0.7 + 0.3 * ((q * 5) % 3) / 2) : tatter * 0.12 * ((q * 7) % 3); pa.setY(i * np, pa.getY(i * np) - d); }
    g.computeVertexNormals();
  }
  return (MG[key] = g);
}
/* tapered tube along a smooth curve */
function tubeG(key, pts, r0, r1, n, rs) {
  if (MG[key]) return MG[key];
  var cv = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }));
  var g = new THREE.TubeGeometry(cv, n || 10, 1, rs || 6, false), pa = g.attributes.position, uv = g.attributes.uv, c = new THREE.Vector3();
  for (var v = 0; v < pa.count; v++) { var t = uv.getX(v), r = r0 + (r1 - r0) * t; cv.getPointAt(t, c); pa.setXYZ(v, c.x + (pa.getX(v) - c.x) * r, c.y + (pa.getY(v) - c.y) * r, c.z + (pa.getZ(v) - c.z) * r); }
  g.computeVertexNormals();
  return (MG[key] = g);
}
function tube(par, mat, key, pts, r0, r1, n, rs) { return P(par, tubeG(key, pts, r0, r1, n, rs), mat, 1, 1, 1); }
/* n spikes standing out of the axis a→b at fraction t */
function ringSpikes(par, mat, a, b, t, n, r0, len, rad, ph) {
  var A = new THREE.Vector3(a[0], a[1], a[2]), d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), c = A.clone().addScaledVector(new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), t);
  var e1 = new THREE.Vector3(0, 1, 0).cross(d); if (e1.lengthSq() < 1e-4) e1.set(1, 0, 0); e1.normalize(); var e2 = d.clone().cross(e1);
  for (var k = 0; k < n; k++) { var an = k / n * TAU + (ph || 0), o = e1.clone().multiplyScalar(Math.cos(an)).addScaledVector(e2, Math.sin(an));
    spk(par, mat, [c.x + o.x * r0, c.y + o.y * r0, c.z + o.z * r0], [c.x + o.x * (r0 + len), c.y + o.y * (r0 + len), c.z + o.z * (r0 + len)], rad); }
}
/* spike standing out of an ellipsoid surface in direction d */
function elSpike(par, mat, c, r, d, len, rad) {
  var l = Math.hypot(d[0], d[1], d[2]), x = d[0] / l, y = d[1] / l, z = d[2] / l, t = 0.92 / Math.sqrt(x * x / (r[0] * r[0]) + y * y / (r[1] * r[1]) + z * z / (r[2] * r[2]));
  return spk(par, mat, [c[0] + x * t, c[1] + y * t, c[2] + z * t], [c[0] + x * (t + len), c[1] + y * (t + len), c[2] + z * (t + len)], rad);
}
var gLink = new THREE.TorusGeometry(1, 0.2, 4, 8);
function chain(par, mat, a, b, n, s) {
  for (var k = 0; k <= n; k++) { var t = k / n; P(par, gLink, mat, s, s * 1.3, s, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, 0, k % 2 ? Math.PI / 2 : 0, 0); }
}
function flameG() { return latheG("flame2", [[0.001, -1], [0.5, -0.75], [0.85, -0.35], [0.88, 0], [0.66, 0.35], [0.36, 0.7], [0.001, 1]], 10); }

function mergeInto(list, inv) {
  var pos = [], nor = [], uvs = [], cols = [], idx = [], off = 0, hasUv = list.every(function (o) { return !!o.geometry.attributes.uv; }), hasCol = list.every(function (o) { return !!o.geometry.attributes.color; });
  var m4 = new THREE.Matrix4(), n3 = new THREE.Matrix3(), v = new THREE.Vector3();
  list.forEach(function (o) {
    var g = o.geometry, p = g.attributes.position, nm = g.attributes.normal, uv = g.attributes.uv;
    m4.multiplyMatrices(inv, o.matrixWorld); n3.getNormalMatrix(m4);
    var flip = m4.determinant() < 0;
    for (var i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m4); pos.push(v.x, v.y, v.z);
      if (nm) { v.fromBufferAttribute(nm, i).applyMatrix3(n3).normalize(); nor.push(v.x, v.y, v.z); } else nor.push(0, 1, 0);
      if (hasUv) uvs.push(uv.getX(i), uv.getY(i));
      if (hasCol) { var ca = g.attributes.color; cols.push(ca.getX(i), ca.getY(i), ca.getZ(i)); }
    }
    var ix = g.index ? g.index.array : null, cnt = ix ? ix.length : p.count;
    for (var k = 0; k < cnt; k += 3) { var a = ix ? ix[k] : k, b = ix ? ix[k + 1] : k + 1, c = ix ? ix[k + 2] : k + 2; if (flip) idx.push(off + a, off + c, off + b); else idx.push(off + a, off + b, off + c); }
    off += p.count;
  });
  var bg = new THREE.BufferGeometry();
  bg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  bg.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  if (hasUv) bg.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  if (hasCol) bg.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  bg.setIndex(idx); bg.computeBoundingSphere();
  return bg;
}
function bake(g) {
  var u = g.userData || {}, roots = [g], keep = [];
  for (var k in u) { var o = u[k]; if (o && o.isObject3D && o !== g) (o.isMesh ? keep : roots).push(o); }
  g.updateMatrixWorld(true);
  roots.forEach(function (R) {
    var inv = new THREE.Matrix4().copy(R.matrixWorld).invert(), B = {}, ids = [], rm = [];
    R.traverse(function (o) {
      if (!o.isMesh || keep.indexOf(o) >= 0) return;
      var p = o.parent; while (p && roots.indexOf(p) < 0) p = p.parent;
      if (p !== R) return;
      var id = o.material.uuid; if (!B[id]) { B[id] = { m: o.material, l: [] }; ids.push(id); }
      B[id].l.push(o); rm.push(o);
    });
    rm.forEach(function (o) { o.parent.remove(o); });
    ids.forEach(function (id) { R.add(new THREE.Mesh(mergeInto(B[id].l, inv), B[id].m)); });
  });
  (function prune(o) { for (var i = o.children.length - 1; i >= 0; i--) { var c = o.children[i]; prune(c); if (!c.isMesh && !c.children.length && roots.indexOf(c) < 0 && keep.indexOf(c) < 0) o.remove(c); } })(g);
  return g;
}
var TPL = {};
function makeUnit(type) {
  var T = TPL[type];
  if (!T) {
    var g = bake(BUILD[type]()), parts = {}, flags = {};
    for (var k in g.userData) { var o = g.userData[k]; if (o && o.isObject3D) { var p = [], q = o; while (q && q !== g) { p.unshift(q.parent.children.indexOf(q)); q = q.parent; } parts[k] = p; } else flags[k] = o; }
    g.userData = {}; T = TPL[type] = { g: g, parts: parts, flags: flags };
  }
  var c = T.g.clone(), u = {};
  for (var k2 in T.parts) { var o2 = c; T.parts[k2].forEach(function (i) { o2 = o2.children[i]; }); u[k2] = o2; }
  for (var k3 in T.flags) u[k3] = T.flags[k3];
  c.userData = u; return c;
}
function triCount(o) { var n = 0, d = 0; o.traverse(function (m) { if (m.isMesh) { d++; n += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; } }); return { tris: n, draws: d }; }
var BUILD = {
  scuttler: function () {
    var g = baseG(0.5), u = g.userData, b = grp(g); b.scale.setScalar(0.5);
    var sk = lam(0x8a4232), skD = lam(0x642c20), skL = lam(0xa45a42), lth = lam(0x6a4628), lthD = lam(0x4a301c), cloth = lam(0x7a5e3a), bone = lam(0xeadcbc),
      sack = lam(0xa88a58), wood = lam(0x7a5434), iron = lam(0x8c8a88), pinkE = lam(0xc87a6a), eye = bas(0xffc23a), dark = bas(0x1a0a06), brass = lam(0xb08a40);
    sym(function (s) {
      el(b, sk, 0.07, 0.1, 0.08, s * 0.1, 0.38, 0.0);
      seg(b, sk, [s * 0.1, 0.4, 0], [s * 0.13, 0.24, 0.07], 0.06, 0.042);
      seg(b, skD, [s * 0.13, 0.24, 0.07], [s * 0.125, 0.1, -0.03], 0.04, 0.028);
      seg(b, skD, [s * 0.125, 0.1, -0.03], [s * 0.125, 0.03, 0.03], 0.028, 0.024);
      el(b, sk, 0.045, 0.026, 0.07, s * 0.125, 0.025, 0.06);
      for (var c = -1; c <= 1; c++) spk(b, bone, [s * 0.125 + c * 0.022, 0.02, 0.11], [s * 0.125 + c * 0.03, 0.005, 0.16], 0.011);
    });
    el(b, sk, 0.13, 0.08, 0.1, 0, 0.45, 0);
    band(b, lth, 0.44, 0.49, 0.132, 0.108);
    bx(b, brass, 0.04, 0.035, 0.012, 0, 0.465, 0.11);
    bx(b, cloth, 0.13, 0.17, 0.015, 0, 0.37, 0.1, -0.15);
    bx(b, cloth, 0.14, 0.13, 0.015, 0, 0.38, -0.1, 0.15);
    bx(b, lthD, 0.055, 0.06, 0.04, 0.11, 0.42, 0.075, 0, 0.6);
    el(b, sk, 0.125, 0.11, 0.1, 0, 0.53, 0.02);
    el(b, skL, 0.09, 0.08, 0.06, 0, 0.53, 0.07);
    el(b, sk, 0.155, 0.13, 0.12, 0, 0.64, 0.0, 0.3);
    sym(function (s) { el(b, skL, 0.06, 0.045, 0.03, s * 0.06, 0.67, 0.095, 0.3); });
    for (var r = 0; r < 5; r++) el(b, skD, 0.105 - r * 0.012, 0.045, 0.065, 0, 0.73 - r * 0.06, -0.075 - r * 0.012, -0.35);
    bx(b, lth, 0.03, 0.36, 0.014, 0, 0.62, 0.11, 0.3, 0, 0.6);
    bx(b, lth, 0.03, 0.34, 0.014, 0, 0.62, -0.11, -0.3, 0, -0.6);
    tube(b, sk, "scTail", [[0, 0.44, -0.08], [0, 0.3, -0.2], [0.01, 0.14, -0.3], [0.04, 0.06, -0.42], [0.08, 0.05, -0.52]], 0.05, 0.01, 12, 6);
    for (var tp = 0; tp < 3; tp++) el(b, skD, 0.04 - tp * 0.008, 0.02, 0.035, 0.005 * tp, 0.37 - tp * 0.12, -0.18 - tp * 0.08, -0.6);
    var hd = grp(b, 0, 0.8, 0.1);
    el(hd, sk, 0.105, 0.095, 0.105, 0, 0, 0);
    el(hd, skD, 0.1, 0.035, 0.06, 0, 0.035, 0.06);
    el(hd, skL, 0.07, 0.05, 0.07, 0, -0.035, 0.085);
    el(hd, sk, 0.075, 0.035, 0.065, 0, -0.075, 0.06);
    bx(hd, dark, 0.085, 0.01, 0.03, 0, -0.058, 0.115);
    sym(function (s) {
      el(hd, eye, 0.022, 0.018, 0.012, s * 0.042, 0.008, 0.098);
      eo(hd, dark, 0.008, 0.012, 0.006, s * 0.042, 0.008, 0.109);
      P(hd, gCone, sk, 0.05, 0.19, 0.014, s * 0.155, 0.045, -0.02, 0, s * 0.25, -s * 1.2);
      P(hd, gCone, pinkE, 0.03, 0.13, 0.008, s * 0.15, 0.045, -0.008, 0, s * 0.25, -s * 1.2);
      spk(hd, bone, [s * 0.045, 0.08, 0.02], [s * 0.075, 0.155, -0.025], 0.018);
      spk(hd, bone, [s * 0.042, -0.07, 0.1], [s * 0.058, 0.0, 0.135], 0.013);
      eo(hd, skD, 0.012, 0.008, 0.008, s * 0.016, -0.02, 0.152);
    });
    /* left arm with the gold sack */
    el(b, sk, 0.055, 0.05, 0.055, 0.15, 0.7, 0.0);
    seg(b, sk, [0.16, 0.7, 0], [0.2, 0.56, 0.03], 0.042, 0.034);
    seg(b, sk, [0.2, 0.56, 0.03], [0.21, 0.42, 0.07], 0.034, 0.028);
    seg(b, lth, [0.203, 0.52, 0.042], [0.209, 0.45, 0.062], 0.04);
    el(b, skD, 0.035, 0.04, 0.035, 0.21, 0.39, 0.075);
    el(b, sack, 0.075, 0.085, 0.07, 0.23, 0.265, 0.08);
    seg(b, lthD, [0.23, 0.322, 0.08], [0.23, 0.338, 0.08], 0.05);
    for (var gc = 0; gc < 5; gc++) P(b, gCyl, goldMat, 0.022, 0.007, 0.022, 0.215 + (gc % 2) * 0.03, 0.343 + gc * 0.008, 0.07 + (gc % 3) * 0.012, 0.4, 0, 0.3 * gc);
    /* right arm and pickaxe swing together from the shoulder */
    el(b, sk, 0.055, 0.05, 0.055, -0.15, 0.7, 0);
    var w = u.weapon = grp(b, -0.16, 0.7, 0);
    seg(w, sk, [0, 0, 0], [-0.04, -0.14, 0.04], 0.042, 0.034);
    seg(w, sk, [-0.04, -0.14, 0.04], [-0.05, -0.25, 0.12], 0.034, 0.028);
    seg(w, lth, [-0.044, -0.18, 0.07], [-0.049, -0.23, 0.105], 0.04);
    el(w, skD, 0.038, 0.04, 0.036, -0.05, -0.28, 0.14);
    seg(w, wood, [-0.05, -0.4, 0.12], [-0.05, 0.02, 0.18], 0.017);
    seg(w, lthD, [-0.05, -0.36, 0.125], [-0.05, -0.31, 0.132], 0.021);
    seg(w, iron, [-0.05, -0.01, 0.175], [-0.05, 0.05, 0.185], 0.028);
    spk(w, iron, [-0.05, 0.02, 0.18], [-0.05, -0.05, 0.36], 0.026);
    spk(w, iron, [-0.05, 0.02, 0.18], [-0.05, -0.03, 0.04], 0.022);
    u.carry = P(g, gSph, goldMat, 0.1, 0.09, 0.1, 0, 0.36, -0.1);
    return g;
  },
  gnarl: function () {
    var g = baseG(0.85), u = g.userData, b = grp(g); b.scale.setScalar(0.36);
    var sk = lam(0x5e6e46), skD = lam(0x47563a), skL = lam(0x7c885c), moss = lam(0x6a7c3a), horn = lam(0xbcae94), lth = lam(0x5a3c24), lthD = lam(0x3e2a1a),
      iron = lam(0x6e6a64), cloth = lam(0x6e5638), stone = lam(0x6e665c), wood = lam(0x5a3e26), eye = bas(0xff8a2a), dark = bas(0x140c08);
    sym(function (s) {
      seg(b, sk, [s * 0.24, 1.08, 0], [s * 0.3, 0.62, 0.08], 0.18, 0.14);
      el(b, sk, 0.15, 0.13, 0.15, s * 0.3, 0.6, 0.08);
      seg(b, skD, [s * 0.3, 0.6, 0.08], [s * 0.3, 0.16, 0.02], 0.14, 0.1);
      el(b, skD, 0.14, 0.08, 0.2, s * 0.31, 0.08, 0.1);
      for (var c = -1; c <= 1; c++) spk(b, horn, [s * 0.31 + c * 0.07, 0.05, 0.26], [s * 0.31 + c * 0.08, 0.02, 0.35], 0.03);
      seg(b, lthD, [s * 0.3, 0.2, 0.02], [s * 0.3, 0.3, 0.035], 0.12);
    });
    el(b, sk, 0.34, 0.22, 0.26, 0, 1.1, 0);
    band(b, lth, 1.1, 1.25, 0.36, 0.29);
    P(b, gOct, iron, 0.15, 0.14, 0.04, 0, 1.15, 0.3);
    bx(b, iron, 0.3, 0.055, 0.03, 0, 1.21, 0.29);
    for (var st = -2; st <= 2; st++) if (st) eo(b, lam(0x9a968e), 0.018, 0.018, 0.012, st * 0.13, 1.18, 0.3 - Math.abs(st) * 0.02);
    bx(b, cloth, 0.3, 0.42, 0.03, 0, 0.88, 0.25, -0.12);
    P(b, gCone, cloth, 0.08, 0.12, 0.012, -0.08, 0.63, 0.28, Math.PI - 0.12); P(b, gCone, cloth, 0.07, 0.1, 0.012, 0.09, 0.64, 0.28, Math.PI - 0.12);
    bx(b, cloth, 0.34, 0.4, 0.03, 0, 0.9, -0.24, 0.12);
    el(b, sk, 0.26, 0.22, 0.18, 0, 1.36, 0.14);
    el(b, skL, 0.2, 0.18, 0.1, 0, 1.36, 0.24);
    el(b, sk, 0.46, 0.38, 0.34, 0, 1.68, 0.02, 0.35);
    sym(function (s) { el(b, skL, 0.17, 0.13, 0.09, s * 0.17, 1.72, 0.27, 0.3); });
    el(b, skD, 0.4, 0.3, 0.3, 0, 1.92, -0.14, 0.4);

    [-0.6, 0, 0.6].forEach(function (a) { [0.35, 0.8, 1.25].forEach(function (e) { elSpike(b, horn, [0, 1.92, -0.14], [0.4, 0.3, 0.3], [Math.sin(a) * 0.8, Math.cos(e), -Math.sin(e)], 0.17 - e * 0.04, 0.045); }); });
    var hd = grp(b, 0, 1.98, 0.32);
    el(hd, sk, 0.17, 0.16, 0.17, 0, 0, 0);
    el(hd, skD, 0.18, 0.06, 0.1, 0, 0.06, 0.11);
    el(hd, skL, 0.13, 0.1, 0.1, 0, -0.06, 0.15);
    el(hd, sk, 0.15, 0.07, 0.13, 0, -0.13, 0.08);
    bx(hd, dark, 0.16, 0.015, 0.03, 0, -0.1, 0.225);
    for (var bd = -1.5; bd <= 1.5; bd++) P(hd, gCone, skD, 0.04, 0.13, 0.04, bd * 0.05, -0.23, 0.1, Math.PI);
    sym(function (s) {
      el(hd, eye, 0.03, 0.022, 0.015, s * 0.065, 0.025, 0.17);
      eo(hd, dark, 0.016, 0.012, 0.01, s * 0.03, -0.04, 0.245);
      spk(hd, horn, [s * 0.06, -0.12, 0.18], [s * 0.075, -0.03, 0.22], 0.022);
      P(hd, gCone, sk, 0.05, 0.14, 0.02, s * 0.19, 0.02, -0.02, 0, s * 0.3, -s * 1.3);
      tube(hd, horn, "gnHorn" + s, [[0.1, 0.12, 0.0], [0.22, 0.2, -0.08], [0.34, 0.14, -0.12], [0.39, 0.0, -0.06], [0.35, -0.11, 0.05], [0.27, -0.09, 0.11], [0.24, -0.01, 0.09]].map(function (p) { return [s * p[0], p[1], p[2]]; }), 0.068, 0.02, 16, 7);
      el(b, sk, 0.2, 0.19, 0.2, s * 0.46, 1.84, 0.02);
      elSpike(b, horn, [s * 0.46, 1.84, 0.02], [0.2, 0.19, 0.2], [s * 0.3, 1, -0.1], 0.14, 0.045);
      elSpike(b, horn, [s * 0.46, 1.84, 0.02], [0.2, 0.19, 0.2], [s * 1, 0.7, -0.2], 0.12, 0.04);
      elSpike(b, horn, [s * 0.46, 1.84, 0.02], [0.2, 0.19, 0.2], [s * 0.5, 0.8, -0.8], 0.12, 0.04);
    });
    function armDown(par, x0, y0, z0, s) {
      seg(par, sk, [x0, y0, z0], [x0 + s * 0.08, y0 - 0.44, z0 + 0.06], 0.15, 0.12);
      el(par, sk, 0.12, 0.12, 0.12, x0 + s * 0.08, y0 - 0.46, z0 + 0.07);
      seg(par, sk, [x0 + s * 0.08, y0 - 0.46, z0 + 0.07], [x0 + s * 0.08, y0 - 0.86, z0 + 0.2], 0.13, 0.1);
      var a = [x0 + s * 0.08, y0 - 0.56, z0 + 0.1], c = [x0 + s * 0.08, y0 - 0.78, z0 + 0.17];
      seg(par, lth, a, c, 0.145, 0.125);
      ringSpikes(par, iron, a, c, 0.3, 6, 0.13, 0.06, 0.022, 0); ringSpikes(par, iron, a, c, 0.75, 6, 0.12, 0.05, 0.02, 0.5);
      el(par, skD, 0.12, 0.13, 0.12, x0 + s * 0.08, y0 - 0.94, z0 + 0.23);
      for (var f = -1; f <= 1; f++) spk(par, horn, [x0 + s * 0.08 + f * 0.05, y0 - 1.02, z0 + 0.28], [x0 + s * 0.08 + f * 0.06, y0 - 1.08, z0 + 0.32], 0.018);
    }
    armDown(b, 0.5, 1.78, 0.02, 1);
    var w = u.weapon = grp(b, -0.5, 1.78, 0.02);
    armDown(w, 0, 0, 0, -1);
    seg(w, wood, [-0.08, -0.88, 0.0], [-0.1, -1.12, 0.62], 0.05, 0.055);
    seg(w, lthD, [-0.08, -0.9, 0.12], [-0.09, -0.98, 0.32], 0.06);
    seg(w, stone, [-0.1, -1.06, 0.48], [-0.12, -1.26, 0.95], 0.1, 0.15);
    el(w, stone, 0.15, 0.15, 0.15, -0.12, -1.26, 0.95);
    var ca = [-0.1, -1.06, 0.48], cb = [-0.12, -1.26, 0.95];
    seg(w, iron, [-0.103, -1.09, 0.555], [-0.105, -1.11, 0.6], 0.12); seg(w, iron, [-0.113, -1.18, 0.77], [-0.115, -1.2, 0.81], 0.14);
    ringSpikes(w, iron, ca, cb, 0.48, 5, 0.12, 0.09, 0.03, 0); ringSpikes(w, iron, ca, cb, 0.85, 5, 0.14, 0.1, 0.032, 0.6);
    spk(w, iron, [-0.12, -1.29, 1.05], [-0.125, -1.33, 1.16], 0.035);
    return g;
  },
  cinderwisp: function () {
    var g = baseG(0.45), u = g.userData, b = grp(g); b.scale.setScalar(0.46);
    var fO = bas(0xff7a1a, true), fY = bas(0xffc850, true), fR = bas(0xff4a10, true), core = bas(0xffe6a0), plate = lam(0x34302e, 0x1a0800), plateL = lam(0x4c4642, 0x240c00), eye = bas(0xffd040), fl = flameG();
    for (var i = 0; i < 6; i++) { var t = i / 5; P(b, fl, i % 2 ? fO : fR, 0.2 - t * 0.15, 0.2, 0.2 - t * 0.15, Math.sin(i * 1.4) * 0.05, 0.82 - t * 0.66, -Math.cos(i * 1.1) * 0.03 - t * 0.04, Math.PI + Math.sin(i) * 0.25); }
    P(b, fl, fO, 0.25, 0.45, 0.19, 0, 1.1, 0, Math.PI);
    P(b, fl, fY, 0.15, 0.36, 0.11, 0, 1.12, 0.03, Math.PI);
    el(b, core, 0.07, 0.13, 0.05, 0, 1.14, 0.05);
    eo(b, plate, 0.17, 0.12, 0.08, 0, 1.24, 0.12, 0.2);
    P(b, gOct, plateL, 0.06, 0.09, 0.03, 0, 1.24, 0.2);
    P(b, gOct, plate, 0.08, 0.1, 0.04, 0, 1.03, 0.13);
    P(b, gOct, plate, 0.06, 0.08, 0.03, 0, 0.86, 0.1, 0.2);
    eo(b, plate, 0.15, 0.1, 0.08, 0, 1.24, -0.1, -0.2);
    sym(function (s) {
      eo(b, plate, 0.11, 0.08, 0.11, s * 0.23, 1.35, 0, 0, 0, s * 0.4);
      P(b, gOct, plateL, 0.08, 0.04, 0.09, s * 0.24, 1.4, 0, 0, 0, s * 0.4);
      spk(b, plateL, [s * 0.27, 1.39, 0], [s * 0.36, 1.52, -0.03], 0.04);
      P(b, gOct, plate, 0.05, 0.08, 0.03, s * 0.12, 1.07, 0.11, 0, s * 0.4, 0);
    });
    function arm(par, s) {
      seg(par, fO, [0, 0, 0], [s * 0.14, -0.2, 0.05], 0.06, 0.05);
      seg(par, fO, [s * 0.14, -0.2, 0.05], [s * 0.2, 0.0, 0.12], 0.05, 0.04);
      P(par, gOct, plate, 0.05, 0.09, 0.05, s * 0.17, -0.1, 0.085, 0.3, 0, -s * 0.5);
      el(par, fY, 0.045, 0.04, 0.045, s * 0.2, 0.02, 0.12);
      P(par, fl, fY, 0.06, 0.1, 0.06, s * 0.2, 0.12, 0.12);
      P(par, fl, fR, 0.09, 0.15, 0.09, s * 0.2, 0.14, 0.12);
      for (var c = -1; c <= 1; c++) spk(par, fY, [s * 0.2 + c * 0.025, 0.04, 0.14], [s * 0.21 + c * 0.04, 0.1, 0.17], 0.012);
    }
    arm(grp(b, 0.26, 1.3, 0), 1);
    var w = u.weapon = grp(b, -0.26, 1.3, 0); arm(w, -1);
    var hd = grp(b, 0, 1.52, 0.04);
    for (var h = 0; h < 7; h++) { var hx = (h - 3) * 0.035; P(hd, fl, h % 2 ? fO : fR, 0.06, 0.14 + (3 - Math.abs(h - 3)) * 0.035, 0.06, hx, 0.14 + (3 - Math.abs(h - 3)) * 0.03, -0.05, -0.25, 0, -hx * 2.5); }
    P(hd, fl, fY, 0.05, 0.16, 0.05, 0, 0.24, -0.02, -0.15);
    eo(hd, plate, 0.1, 0.12, 0.1, 0, 0, 0);
    P(hd, gOct, plateL, 0.085, 0.115, 0.06, 0, -0.025, 0.065);
    bx(hd, plate, 0.17, 0.03, 0.05, 0, 0.04, 0.085);
    spk(hd, plate, [0, 0.08, 0.03], [0, 0.19, 0.0], 0.025);
    sym(function (s) {
      bx(hd, eye, 0.045, 0.014, 0.01, s * 0.035, 0.012, 0.125, 0, 0, s * 0.35);
      tube(hd, plate, "wispHorn" + s, [[s * 0.07, 0.07, 0], [s * 0.13, 0.15, -0.01], [s * 0.15, 0.26, -0.04], [s * 0.13, 0.33, -0.07]], 0.035, 0.004, 8, 5);
    });
    u.orbit = grp(b, 0, 1.15, 0);
    for (var o = 0; o < 3; o++) { var a = o / 3 * TAU; P(u.orbit, fl, fO, 0.05, 0.09, 0.05, Math.cos(a) * 0.55, 0.1, Math.sin(a) * 0.55); eo(u.orbit, core, 0.02, 0.02, 0.02, Math.cos(a) * 0.55, 0.08, Math.sin(a) * 0.55); }
    return g;
  },
  mothwitch: function () {
    var g = baseG(0.55), u = g.userData, b = grp(g); b.scale.setScalar(0.44);
    var robe = lam(0x3e2c50), robeD = lam(0x2a1e38), robeL = lam(0x56426c), skin = lam(0xb4a4c4), hair = lam(0xc8c4cc), mask = lam(0xd4ac52, 0x2a1a00), feath = lam(0xa48c6c),
      lth = lam(0x6a4628), lthD = lam(0x4a301c), boot = lam(0x4a3224), wood = lam(0x7a5a38), scroll = lam(0xd8c8a0), glow = bas(0xffe4a8), halo = bas(0xffd080, true), eye = bas(0xc08aff), vial = bas(0xa070ff);
    sym(function (s) { seg(b, boot, [s * 0.08, 0.32, 0.02], [s * 0.085, 0.05, 0.04], 0.05, 0.045); el(b, boot, 0.05, 0.035, 0.085, s * 0.085, 0.03, 0.08); });
    P(b, latheG("mwRobe", [[0.3, 0.12], [0.27, 0.35], [0.22, 0.65], [0.17, 0.95], [0.18, 1.15], [0.19, 1.3], [0.13, 1.42], [0.06, 1.48]], 16, 0.12), robe, 1, 1, 0.85);
    bx(b, robeL, 0.12, 0.78, 0.02, 0, 0.56, 0.2, -0.13);
    band(b, lth, 0.92, 0.99, 0.185, 0.16);
    bx(b, lam(0xb08a40), 0.035, 0.04, 0.012, 0, 0.955, 0.16);
    bx(b, lthD, 0.08, 0.09, 0.05, -0.15, 0.87, 0.1, 0, -0.5);
    seg(b, scroll, [0.09, 0.9, 0.14], [0.21, 0.91, 0.07], 0.028); seg(b, scroll, [0.1, 0.85, 0.15], [0.21, 0.86, 0.09], 0.026);
    el(b, vial, 0.025, 0.035, 0.025, -0.06, 0.88, 0.16);
    P(b, latheG("mwShawl", [[0.25, 1.0], [0.23, 1.15], [0.2, 1.3], [0.12, 1.43]], 16, 0.1), robeD, 1, 1, 0.85);
    el(b, mask, 0.025, 0.025, 0.012, 0, 1.36, 0.13);
    var hd = grp(b, 0, 1.58, 0.02);
    el(hd, robeD, 0.13, 0.15, 0.13, 0, 0.02, -0.03);
    spk(hd, robeD, [0, 0.08, -0.1], [0, 0.04, -0.25], 0.06);
    el(hd, skin, 0.075, 0.09, 0.07, 0, -0.02, 0.05);
    el(hd, mask, 0.09, 0.035, 0.03, 0, 0.015, 0.1);
    P(hd, gOct, mask, 0.02, 0.04, 0.02, 0, -0.005, 0.125);
    sym(function (s) {
      seg(hd, hair, [s * 0.065, 0.02, 0.06], [s * 0.08, -0.17, 0.04], 0.025, 0.012);
      P(hd, gCone, mask, 0.035, 0.1, 0.012, s * 0.1, 0.045, 0.08, 0, 0, -s * 1.0);
      el(hd, eye, 0.018, 0.012, 0.01, s * 0.035, 0.015, 0.128);
      var an = grp(hd, s * 0.04, 0.05, 0.09); an.rotation.set(-0.15, 0, -s * 0.35);
      seg(an, feath, [0, 0, 0], [0, 0.32, 0], 0.008);
      el(an, feath, 0.045, 0.15, 0.01, 0, 0.18, 0);
    });
    u.wl = grp(b, -0.05, 1.33, -0.13); P(u.wl, gQuad, mothWingMat, 0.6, 0.85, 1, -0.28, -0.33, 0);
    u.wr = grp(b, 0.05, 1.33, -0.13); P(u.wr, gQuad, mothWingMat, 0.6, 0.85, 1, 0.28, -0.33, 0, 0, Math.PI);
    seg(b, robe, [0.19, 1.33, 0], [0.24, 1.06, 0.04], 0.055, 0.065);
    seg(b, robe, [0.24, 1.06, 0.04], [0.25, 0.86, 0.1], 0.065, 0.085);
    el(b, skin, 0.035, 0.045, 0.035, 0.25, 0.81, 0.11);
    var w = u.weapon = grp(b, -0.19, 1.33, 0);
    seg(w, robe, [0, 0, 0], [-0.05, -0.26, 0.05], 0.055, 0.065);
    seg(w, robe, [-0.05, -0.26, 0.05], [-0.06, -0.3, 0.2], 0.06, 0.08);
    el(w, skin, 0.035, 0.045, 0.035, -0.06, -0.31, 0.24);
    seg(w, wood, [-0.06, -1.3, 0.22], [-0.06, 0.5, 0.25], 0.022, 0.018);
    [-0.95, -0.55, -0.05, 0.3].forEach(function (y, i) { eo(w, wood, 0.03, 0.045, 0.03, -0.06 + (i % 2 ? 0.006 : -0.006), y, 0.23 + (y + 1.3) * 0.016); });
    for (var k = 0; k < 3; k++) { var a = k / 3 * TAU + 0.4, ca = Math.cos(a), sa = Math.sin(a);
      tube(w, wood, "mwClaw" + k, [[-0.06 + ca * 0.015, 0.48, 0.25 + sa * 0.015], [-0.06 + ca * 0.08, 0.6, 0.25 + sa * 0.08], [-0.06 + ca * 0.07, 0.76, 0.25 + sa * 0.07], [-0.06 + ca * 0.015, 0.86, 0.25 + sa * 0.015]], 0.02, 0.006, 8, 5); }
    el(w, glow, 0.05, 0.08, 0.05, -0.06, 0.67, 0.25);
    el(w, halo, 0.085, 0.12, 0.085, -0.06, 0.67, 0.25);
    return g;
  },
  gravewight: function () {
    var g = baseG(0.55), u = g.userData, b = grp(g); b.scale.setScalar(0.4);
    var clk = lam(0x2c3034), clkD = lam(0x1c1f22), bone = lam(0xc8dcd4, 0x0e2a28), boneH = lam(0xd8cdb0), iron = lam(0x484c50),
      glow = bas(0x7ff6e6), wisp = bas(0x40d8c8, true), wisp2 = bas(0x8afff0, true), dark = bas(0x05080a), blade = bas(0x6fe8dc), bladeH = bas(0x9ffff4, true);
    for (var i = 0; i < 7; i++) { var a = i / 7 * TAU; P(b, flameG(), i % 2 ? wisp : wisp2, 0.08, 0.36, 0.08, Math.cos(a) * 0.14, 0.44, Math.sin(a) * 0.12, Math.PI + Math.cos(a) * 0.25, 0, Math.sin(a) * 0.25); }
    P(b, flameG(), wisp, 0.17, 0.46, 0.15, 0, 0.5, 0, Math.PI);
    P(b, latheG("gwRobe", [[0.28, 0.66], [0.25, 0.85], [0.2, 1.05], [0.19, 1.25], [0.22, 1.45], [0.25, 1.6], [0.12, 1.72], [0.06, 1.76]], 16, 0.28), clk, 1, 1, 0.85);
    P(b, latheG("gwMantle", [[0.32, 1.2], [0.29, 1.4], [0.24, 1.6], [0.12, 1.74]], 16, 0.16), clkD, 1, 1, 0.9);
    for (var c = 0; c < 12; c++) { var cc = c / 12 * TAU; P(b, gLink, iron, 0.03, 0.038, 0.03, Math.cos(cc) * 0.205, 1.08 + Math.sin(cc * 2) * 0.02, Math.sin(cc) * 0.175, 0, -cc + (c % 2) * 1.57, 0); }
    chain(b, iron, [0.16, 1.05, 0.12], [0.21, 0.55, 0.19], 9, 0.022);
    chain(b, iron, [-0.18, 1.05, 0.1], [-0.26, 0.62, 0.13], 8, 0.022);
    var hd = grp(b, 0, 1.86, 0.03);
    el(hd, clkD, 0.16, 0.18, 0.17, 0, 0.01, -0.02);
    spk(hd, clkD, [0, 0.1, -0.08], [0, 0.2, -0.2], 0.07);
    P(hd, gTorus, clk, 0.11, 0.135, 0.3, 0, -0.01, 0.12);
    el(hd, dark, 0.11, 0.13, 0.05, 0, -0.01, 0.11);
    el(hd, bone, 0.085, 0.1, 0.08, 0, 0.0, 0.1);
    eo(hd, dark, 0.014, 0.02, 0.008, 0, -0.03, 0.178);
    bx(hd, bone, 0.085, 0.035, 0.04, 0, -0.08, 0.14);
    for (var tt = -2; tt <= 2; tt++) bx(hd, dark, 0.003, 0.03, 0.01, tt * 0.016, -0.075, 0.16);
    sym(function (s) { el(hd, dark, 0.03, 0.026, 0.012, s * 0.035, 0.015, 0.17); el(hd, glow, 0.02, 0.016, 0.01, s * 0.035, 0.015, 0.178); });
    sym(function (s) { seg(b, clk, [s * 0.24, 1.55, 0], [s * 0.3, 1.32, 0.06], 0.07, 0.09); });
    var w = u.weapon = grp(b, 0, 1.28, 0.12);
    seg(w, clk, [-0.3, 0.04, -0.06], [-0.2, -0.07, 0.1], 0.085, 0.11);
    P(w, gCone, clkD, 0.07, 0.16, 0.02, -0.22, -0.16, 0.08, Math.PI);
    el(w, bone, 0.035, 0.03, 0.04, -0.18, -0.1, 0.16);
    seg(w, clk, [0.3, 0.04, -0.06], [0.17, 0.1, 0.12], 0.085, 0.11);
    P(w, gCone, clkD, 0.07, 0.16, 0.02, 0.2, 0.0, 0.12, Math.PI);
    el(w, bone, 0.035, 0.03, 0.04, 0.14, 0.12, 0.17);
    seg(w, boneH, [-0.5, -0.32, 0.15], [0.6, 0.44, 0.18], 0.024);
    el(w, boneH, 0.04, 0.04, 0.04, -0.5, -0.32, 0.15); el(w, boneH, 0.035, 0.035, 0.035, -0.05, -0.01, 0.162); el(w, boneH, 0.035, 0.035, 0.035, 0.35, 0.27, 0.173);
    var bl = grp(w, 0.58, 0.43, 0.18); bl.scale.z = 0.3;
    tube(bl, blade, "gwBlade", [[0, 0, 0], [0.14, 0.13, 0], [0.3, 0.12, 0], [0.42, -0.04, 0], [0.42, -0.24, 0]], 0.065, 0.006, 14, 6);
    tube(bl, bladeH, "gwBladeH", [[0, 0, 0], [0.14, 0.13, 0], [0.3, 0.12, 0], [0.42, -0.04, 0], [0.42, -0.24, 0]], 0.09, 0.012, 14, 6);
    el(w, boneH, 0.05, 0.05, 0.05, 0.6, 0.44, 0.18);
    chain(w, iron, [0.12, 0.13, 0.19], [0.15, -0.35, 0.21], 8, 0.02);
    u.orbit = grp(b, 0, 1.0, 0);
    for (var wi = 0; wi < 3; wi++) { var wa = wi / 3 * TAU; eo(u.orbit, wisp2, 0.05, 0.05, 0.05, Math.cos(wa) * 0.6, Math.sin(wi * 2) * 0.2, Math.sin(wa) * 0.6); }
    return g;
  },
  cindermonk: function () {
    var g = baseG(0.5), u = g.userData, b = grp(g); b.scale.setScalar(0.42);
    var robe = lam(0x6a625a), robeD = lam(0x4c453f), tab = lam(0x8a3226), tabD = lam(0x642220), rope = lam(0xb49a6c), skin = lam(0xc8987a), skinD = lam(0xa87a5e),
      bead = lam(0x6a4a30), brass = lam(0xb88e44, 0x201200), iron = lam(0x3a3634), sole = lam(0x5a3a24), mark = bas(0xc0402a), flame = bas(0xffa030, true), flameY = bas(0xffd870, true), ember = bas(0xffc060), fl = flameG(), dark = bas(0x1a0c08);
    sym(function (s) { el(b, skin, 0.045, 0.03, 0.09, s * 0.1, 0.035, 0.12); bx(b, sole, 0.1, 0.015, 0.2, s * 0.1, 0.008, 0.12); bx(b, sole, 0.1, 0.012, 0.02, s * 0.1, 0.05, 0.13); });
    P(b, latheG("mkRobe", [[0.34, 0.06], [0.31, 0.35], [0.26, 0.7], [0.22, 1.0], [0.23, 1.2], [0.25, 1.38], [0.2, 1.5], [0.09, 1.58]], 16, 0.08), robe, 1, 1, 0.8);
    bx(b, tab, 0.2, 0.95, 0.02, 0, 0.62, 0.235, -0.1);
    sym(function (s) { P(b, gCone, tab, 0.05, 0.1, 0.01, s * 0.05, 0.12, 0.285, Math.PI - 0.1); });
    bx(b, tabD, 0.2, 0.7, 0.02, 0, 0.75, -0.215, 0.1);
    band(b, rope, 0.97, 1.03, 0.235, 0.195);
    el(b, rope, 0.035, 0.03, 0.03, 0.06, 0.98, 0.2);
    seg(b, rope, [0.06, 0.97, 0.2], [0.1, 0.62, 0.25], 0.015); seg(b, rope, [0.05, 0.97, 0.2], [0.03, 0.66, 0.25], 0.015);
    eo(b, rope, 0.025, 0.04, 0.025, 0.1, 0.6, 0.25); eo(b, rope, 0.025, 0.04, 0.025, 0.03, 0.64, 0.25);
    el(b, robeD, 0.2, 0.09, 0.17, 0, 1.5, -0.02);
    el(b, robeD, 0.15, 0.16, 0.09, 0, 1.58, -0.13);
    sym(function (s) { el(b, robe, 0.1, 0.08, 0.1, s * 0.22, 1.42, 0); });
    seg(b, skin, [0, 1.5, 0.02], [0, 1.64, 0.03], 0.05);
    for (var k = 0; k < 15; k++) { var t = k / 14; eo(b, bead, 0.022, 0.022, 0.022, 0.15 * Math.cos(Math.PI * t), 1.49 - 0.17 * Math.sin(Math.PI * t), 0.15 + 0.06 * Math.sin(Math.PI * t)); }
    P(b, gCyl, brass, 0.045, 0.012, 0.045, 0, 1.27, 0.215, Math.PI / 2 - 0.2); P(b, gCyl, tab, 0.022, 0.014, 0.022, 0, 1.27, 0.218, Math.PI / 2 - 0.2);
    for (var k2 = 0; k2 < 9; k2++) eo(b, bead, 0.02, 0.02, 0.02, 0.17 + k2 * 0.005, 0.96 - k2 * 0.04, 0.13 + k2 * 0.004);
    var hd = grp(b, 0, 1.72, 0.03);
    el(hd, skin, 0.095, 0.115, 0.105);
    el(hd, skin, 0.075, 0.05, 0.07, 0, -0.075, 0.03);
    P(hd, gOct, skinD, 0.018, 0.035, 0.03, 0, -0.02, 0.1);
    bx(hd, mark, 0.012, 0.04, 0.005, 0, 0.06, 0.1);
    sym(function (s) { bx(hd, lam(0x5a3a2a), 0.035, 0.008, 0.01, s * 0.035, 0.02, 0.095, 0, 0, s * 0.15); eo(hd, dark, 0.01, 0.007, 0.006, s * 0.035, 0.005, 0.1); el(hd, skinD, 0.018, 0.035, 0.015, s * 0.095, -0.01, 0); });
    bx(hd, skinD, 0.04, 0.006, 0.006, 0, -0.07, 0.098);
    /* raised right hand with the hanging censer */
    seg(b, robe, [-0.23, 1.42, 0], [-0.34, 1.16, 0.08], 0.065, 0.08);
    el(b, robe, 0.08, 0.08, 0.08, -0.34, 1.16, 0.08);
    seg(b, robe, [-0.34, 1.16, 0.08], [-0.33, 1.37, 0.13], 0.085, 0.12);
    seg(b, skin, [-0.33, 1.32, 0.12], [-0.32, 1.46, 0.15], 0.03, 0.028);
    el(b, skin, 0.045, 0.065, 0.02, -0.32, 1.5, 0.16);
    for (var fi = 0; fi < 4; fi++) seg(b, skin, [-0.35 + fi * 0.02, 1.54, 0.16], [-0.355 + fi * 0.022, 1.6 - Math.abs(fi - 1.5) * 0.01, 0.16], 0.009);
    seg(b, skin, [-0.28, 1.49, 0.16], [-0.26, 1.53, 0.17], 0.01);
    seg(b, iron, [-0.33, 1.42, 0.15], [-0.42, 0.72, 0.2], 0.006); seg(b, iron, [-0.33, 1.42, 0.15], [-0.4, 0.72, 0.17], 0.006);
    P(b, latheG("mkCen", [[0.001, -0.06], [0.05, -0.05], [0.07, 0.0], [0.06, 0.04], [0.04, 0.05]], 10), brass, 1, 1, 1, -0.41, 0.64, 0.19);
    P(b, gCone, brass, 0.05, 0.06, 0.05, -0.41, 0.72, 0.19);
    P(b, fl, flameY, 0.03, 0.05, 0.03, -0.41, 0.7, 0.19);
    /* left arm and brazier staff */
    var w = u.weapon = grp(b, 0.23, 1.42, 0);
    seg(w, robe, [0, 0, 0], [0.07, -0.25, 0.06], 0.065, 0.08);
    seg(w, robe, [0.07, -0.25, 0.06], [0.1, -0.32, 0.22], 0.08, 0.11);
    el(w, skin, 0.04, 0.045, 0.04, 0.11, -0.33, 0.27);
    seg(w, iron, [0.12, -1.4, 0.27], [0.12, 0.5, 0.27], 0.022);
    [-1.0, -0.5, 0.0, 0.42].forEach(function (y) { seg(w, brass, [0.12, y, 0.27], [0.12, y + 0.04, 0.27], 0.028); });
    seg(w, iron, [0.12, 0.48, 0.27], [0.12, 0.52, 0.27], 0.07); seg(w, iron, [0.12, 0.72, 0.27], [0.12, 0.75, 0.27], 0.09);
    for (var bb = 0; bb < 6; bb++) { var ba = bb / 6 * TAU, cs = Math.cos(ba), sn = Math.sin(ba);
      seg(w, iron, [0.12 + cs * 0.065, 0.5, 0.27 + sn * 0.065], [0.12 + cs * 0.085, 0.74, 0.27 + sn * 0.085], 0.009);
      spk(w, iron, [0.12 + cs * 0.085, 0.74, 0.27 + sn * 0.085], [0.12 + cs * 0.11, 0.84, 0.27 + sn * 0.11], 0.012); }
    P(w, fl, flame, 0.075, 0.14, 0.075, 0.12, 0.69, 0.27);
    P(w, fl, flameY, 0.045, 0.1, 0.045, 0.12, 0.66, 0.27);
    P(w, fl, flame, 0.035, 0.08, 0.035, 0.1, 0.83, 0.26, 0, 0, 0.3);
    eo(w, ember, 0.04, 0.035, 0.04, 0.12, 0.58, 0.27);
    u.orbit = grp(b, 0, 1.3, 0);
    eo(u.orbit, bas(0xffd890, true), 0.04, 0.04, 0.04, 0.6, 0.2, 0); eo(u.orbit, bas(0xffd890, true), 0.03, 0.03, 0.03, -0.6, 0.4, 0);
    return g;
  },
  bonewarden: function () {
    var g = baseG(0.6), u = g.userData, b = grp(g); b.scale.setScalar(0.4);
    var bone = lam(0xe2d8bc), boneD = lam(0xb8ac90), iron = lam(0x6a5a4c), ironD = lam(0x4a3e34), wood = lam(0x6a4a2c), mail = lam(0x5a5650), lth = lam(0x5a3e28), eye = bas(0x5fe8ff), dark = bas(0x0a0806);
    sym(function (s) {
      seg(b, bone, [s * 0.1, 0.95, 0], [s * 0.12, 0.55, 0.03], 0.035, 0.03);
      seg(b, bone, [s * 0.12, 0.5, 0.03], [s * 0.12, 0.12, 0.0], 0.03, 0.025);
      seg(b, ironD, [s * 0.12, 0.42, 0.03], [s * 0.12, 0.1, 0.01], 0.06, 0.055);
      el(b, iron, 0.065, 0.06, 0.06, s * 0.12, 0.53, 0.05);
      el(b, ironD, 0.06, 0.04, 0.11, s * 0.12, 0.04, 0.05);
    });
    P(b, latheG("bwSkirt", [[0.22, 0.62], [0.19, 0.85], [0.16, 1.0]], 12, 0.08), mail, 1, 1, 0.8);
    band(b, lth, 0.97, 1.04, 0.17, 0.14);
    bx(b, iron, 0.06, 0.05, 0.015, 0, 1.0, 0.14);
    seg(b, boneD, [0, 1.0, -0.04], [0, 1.4, -0.06], 0.03);
    for (var r = 0; r < 4; r++) { var y = 1.15 + r * 0.07, rw = 0.13 + Math.sin((r + 1) / 5 * Math.PI) * 0.03; P(b, gTorus, bone, rw, rw * 0.75, 0.3, 0, y, -0.01, Math.PI / 2); }
    bx(b, bone, 0.03, 0.22, 0.02, 0, 1.25, 0.11);
    sym(function (s) {
      el(b, iron, 0.12, 0.08, 0.12, s * 0.2, 1.47, 0, 0, 0, s * 0.3);
      elSpike(b, ironD, [s * 0.2, 1.47, 0], [0.12, 0.08, 0.12], [s * 0.5, 1, 0], 0.09, 0.025);
      elSpike(b, ironD, [s * 0.2, 1.47, 0], [0.12, 0.08, 0.12], [s * 1, 0.5, 0.2], 0.07, 0.022);
    });
    var hd = grp(b, 0, 1.65, 0.02);
    el(hd, bone, 0.09, 0.1, 0.1);
    bx(hd, bone, 0.08, 0.04, 0.06, 0, -0.09, 0.04);
    sym(function (s) { el(hd, dark, 0.025, 0.022, 0.01, s * 0.035, 0.0, 0.09); el(hd, eye, 0.014, 0.012, 0.008, s * 0.035, 0.0, 0.097); });
    el(hd, iron, 0.105, 0.075, 0.11, 0, 0.05, -0.01);
    sym(function (s) { tube(hd, bone, "bwHorn" + s, [[s * 0.09, 0.08, 0], [s * 0.15, 0.15, 0], [s * 0.15, 0.24, -0.02], [s * 0.11, 0.3, -0.03]], 0.03, 0.005, 8, 5); });
    spk(hd, ironD, [0, 0.11, 0], [0, 0.2, -0.02], 0.025);
    seg(b, bone, [0.22, 1.45, 0], [0.27, 1.12, 0.06], 0.028);
    seg(b, bone, [0.27, 1.12, 0.06], [0.28, 1.0, 0.2], 0.025);
    var sh = grp(b, 0.32, 1.05, 0.22); sh.rotation.y = 0.3;
    bx(sh, wood, 0.32, 0.46, 0.03, 0, 0, 0);
    seg(sh, bone, [-0.16, -0.23, 0.03], [-0.16, 0.25, 0.03], 0.022); seg(sh, bone, [0.16, -0.23, 0.03], [0.16, 0.25, 0.03], 0.022);
    seg(sh, bone, [-0.17, 0.23, 0.03], [0.17, 0.23, 0.03], 0.02); seg(sh, bone, [-0.17, -0.23, 0.03], [0.17, -0.23, 0.03], 0.02);
    seg(sh, bone, [0, -0.2, 0.035], [0, 0.2, 0.035], 0.02);
    sym(function (s) { el(sh, bone, 0.035, 0.035, 0.035, s * 0.16, 0.24, 0.03); el(sh, bone, 0.035, 0.035, 0.035, s * 0.16, -0.24, 0.03); });
    P(sh, gOct, iron, 0.05, 0.06, 0.03, 0, 0.02, 0.05);
    var w = u.weapon = grp(b, -0.22, 1.45, 0);
    seg(w, bone, [0, 0, 0], [-0.05, -0.33, 0.06], 0.028); seg(w, bone, [-0.05, -0.33, 0.06], [-0.06, -0.42, 0.22], 0.025);
    el(w, bone, 0.035, 0.035, 0.035, -0.06, -0.43, 0.24);
    seg(w, bone, [-0.06, -0.62, 0.2], [-0.06, -0.12, 0.3], 0.025);
    el(w, ironD, 0.07, 0.07, 0.07, -0.06, -0.1, 0.31);
    ringSpikes(w, iron, [-0.06, -0.62, 0.2], [-0.06, -0.1, 0.31], 1, 7, 0.06, 0.06, 0.018, 0);
    spk(w, iron, [-0.06, -0.06, 0.31], [-0.06, 0.04, 0.32], 0.018);
    return g;
  },
  ashdrake: function () {
    var g = baseG(0.9), u = g.userData, b = grp(g); b.scale.setScalar(0.42);
    var sc = lam(0x3c3836), scD = lam(0x2a2726), scL = lam(0x54504c), belly = lam(0xe86a24, 0x8a2806), throat = lam(0xff8a30, 0xb04210), horn = lam(0xa89c88), hornD = lam(0x6e6458),
      spikeM = lam(0x2e2a28), eye = bas(0xffb030), mouth = bas(0xff7a20), dark = bas(0x140808);
    el(b, sc, 0.32, 0.3, 0.52, 0, 0.68, -0.02);
    el(b, sc, 0.3, 0.33, 0.3, 0, 0.78, 0.32);
    [[0.5, 0.56], [0.38, 0.48], [0.24, 0.42], [0.1, 0.39], [-0.05, 0.38], [-0.2, 0.39], [-0.34, 0.43]].forEach(function (p, k) { el(b, belly, 0.2 - k * 0.014, 0.05, 0.075, 0, p[1], p[0], -0.3 + k * 0.1); });
    sym(function (s) {
      el(b, sc, 0.13, 0.17, 0.14, s * 0.26, 0.72, 0.36);
      seg(b, sc, [s * 0.27, 0.68, 0.38], [s * 0.3, 0.42, 0.44], 0.1, 0.08);
      spk(b, hornD, [s * 0.3, 0.42, 0.42], [s * 0.32, 0.4, 0.3], 0.03);
      seg(b, scD, [s * 0.3, 0.42, 0.44], [s * 0.29, 0.1, 0.48], 0.075, 0.06);
      el(b, scD, 0.08, 0.04, 0.1, s * 0.29, 0.04, 0.54);
      for (var c = -1; c <= 1; c++) spk(b, horn, [s * 0.29 + c * 0.04, 0.035, 0.62], [s * 0.29 + c * 0.05, 0.0, 0.7], 0.016);
      el(b, sc, 0.15, 0.22, 0.22, s * 0.28, 0.6, -0.3);
      seg(b, sc, [s * 0.29, 0.5, -0.34], [s * 0.31, 0.28, -0.44], 0.1, 0.07);
      seg(b, scD, [s * 0.31, 0.28, -0.44], [s * 0.31, 0.08, -0.32], 0.065, 0.055);
      el(b, scD, 0.08, 0.04, 0.1, s * 0.31, 0.04, -0.25);
      for (var c2 = -1; c2 <= 1; c2++) spk(b, horn, [s * 0.31 + c2 * 0.04, 0.035, -0.17], [s * 0.31 + c2 * 0.05, 0.0, -0.1], 0.016);
    });
    tube(b, sc, "dkNeck2", [[0, 0.82, 0.4], [0, 0.98, 0.56], [0, 1.12, 0.66], [0, 1.2, 0.72]], 0.17, 0.11, 10, 8);
    [[0.84, 0.54], [0.96, 0.64], [1.06, 0.72]].forEach(function (p) { el(b, throat, 0.08, 0.035, 0.06, 0, p[0], p[1] + 0.04, -0.8); });
    tube(b, sc, "dkTail2", [[0, 0.68, -0.45], [0.04, 0.55, -0.75], [0.12, 0.35, -1.0], [0.22, 0.2, -1.2], [0.3, 0.14, -1.4]], 0.17, 0.02, 16, 8);
    [[0, 1.06, 0.36], [0, 1.02, 0.18], [0, 1.0, 0.0], [0, 0.98, -0.18], [0, 0.92, -0.36], [0.02, 0.8, -0.6], [0.06, 0.64, -0.82], [0.13, 0.46, -1.04], [0.21, 0.32, -1.22]].forEach(function (p, k) {
      spk(b, spikeM, p, [p[0], p[1] + 0.14 - k * 0.008, p[2] - 0.06], 0.045 - k * 0.003); });
    [[0, 1.3, 0.6], [0, 1.18, 0.5]].forEach(function (p) { spk(b, spikeM, p, [p[0], p[1] + 0.1, p[2] - 0.08], 0.03); });
    sym(function (s) { spk(b, spikeM, [0.3 + s * 0.04, 0.16, -1.38], [0.33 + s * 0.12, 0.2, -1.5], 0.03); });
    spk(b, spikeM, [0.3, 0.14, -1.4], [0.36, 0.13, -1.56], 0.035);
    var w = u.weapon = grp(b, 0, 1.24, 0.76); u.drakeWings = true;
    el(w, sc, 0.13, 0.11, 0.15, 0, 0, 0);
    el(w, sc, 0.09, 0.065, 0.15, 0, -0.025, 0.16);
    el(w, scD, 0.085, 0.04, 0.14, 0, -0.09, 0.13);
    el(w, mouth, 0.07, 0.018, 0.12, 0, -0.06, 0.15);
    eo(w, dark, 0.012, 0.01, 0.01, 0.03, 0.0, 0.3); eo(w, dark, 0.012, 0.01, 0.01, -0.03, 0.0, 0.3);
    spk(w, hornD, [0, 0.03, 0.24], [0, 0.09, 0.22], 0.018);
    sym(function (s) {
      for (var k = 0; k < 4; k++) spk(w, horn, [s * 0.06, -0.05, 0.09 + k * 0.05], [s * 0.062, -0.088, 0.09 + k * 0.05], 0.01);
      el(w, scD, 0.05, 0.025, 0.07, s * 0.06, 0.05, 0.07, 0, 0, s * 0.3);
      el(w, eye, 0.025, 0.017, 0.02, s * 0.075, 0.02, 0.09);
      tube(w, horn, "dkHorn" + s, [[s * 0.06, 0.07, -0.04], [s * 0.1, 0.16, -0.12], [s * 0.13, 0.25, -0.24], [s * 0.12, 0.33, -0.34]], 0.045, 0.006, 8, 6);
      spk(w, hornD, [s * 0.1, 0.02, -0.06], [s * 0.2, 0.06, -0.17], 0.025);
      spk(w, hornD, [s * 0.1, -0.06, 0.0], [s * 0.19, -0.08, -0.07], 0.02);
    });
    sym(function (s) {
      var wg = grp(b, s * 0.2, 0.98, 0.2); if (s < 0) u.wl = wg; else u.wr = wg;
      var inn = grp(wg, 0, 0, 0); inn.rotation.set(0, s * 0.45, s * 0.85);
      P(inn, gQuad, drakeWingMat, 0.9, 0.8, 1, s * 0.45, -0.36, 0, 0, s > 0 ? Math.PI : 0);
      seg(inn, scD, [0, 0, 0.01], [s * 0.9, 0.0, 0.01], 0.035, 0.015);
      spk(inn, horn, [s * 0.88, 0, 0.01], [s * 0.98, 0.05, 0.01], 0.02);
      spk(inn, horn, [s * 0.3, 0.02, 0.01], [s * 0.33, 0.1, 0.01], 0.022);
    });
    return g;
  },
  lantern: function () {
    var g = baseG(0.6), u = g.userData;
    u.body = P(g, gCone, lam(0x6b5a44), 0.2, 0.55, 0.2, 0, 0.28, 0);
    P(g, gSph, lam(0x7a6850), 0.13, 0.14, 0.11, 0, 0.58, 0);
    P(g, gSph, lam(0xe0b898), 0.1, 0.1, 0.1, 0, 0.75, 0.01);
    P(g, gCone, lam(0x5a4a38), 0.13, 0.2, 0.13, 0, 0.86, -0.01);
    var w = u.weapon = grp(g, 0.18, 0.36, 0.08);
    P(w, gCylB, lam(0x5a4632), 0.015, 0.8, 0.015);
    P(w, gBoxC, bas(0xdff4ff), 0.08, 0.1, 0.08, 0, 0.66, 0.04);
    P(w, gConeB, lam(0x333333), 0.065, 0.06, 0.065, 0, 0.71, 0.04);
    return g;
  },
  sunblade: function () {
    var g = baseG(0.7), u = g.userData, steel = lam(0x9aaac0);
    P(g, gCyl, steel, 0.05, 0.22, 0.05, -0.08, 0.11, 0); P(g, gCyl, steel, 0.05, 0.22, 0.05, 0.08, 0.11, 0);
    u.body = P(g, gSph, lam(0x8b9cb3), 0.2, 0.24, 0.17, 0, 0.42, 0);
    P(g, gBoxC, lam(0xe8d9a8), 0.2, 0.22, 0.02, 0, 0.4, 0.16);
    P(g, gSph, lam(0xe0b898), 0.1, 0.1, 0.1, 0, 0.72, 0);
    P(g, gCyl, steel, 0.12, 0.09, 0.12, 0, 0.78, 0);
    P(g, gCone, lam(0xf2b544), 0.03, 0.14, 0.03, 0, 0.9, 0);
    P(g, gCyl, lam(0xf2b544), 0.17, 0.03, 0.17, -0.25, 0.44, 0.06, 0, 0, Math.PI / 2);
    P(g, gSphLo, lam(0xffe08a), 0.05, 0.05, 0.05, -0.27, 0.44, 0.06);
    var w = u.weapon = grp(g, 0.24, 0.42, 0.06);
    P(w, gBoxC, lam(0xd7dde6), 0.04, 0.44, 0.015, 0, 0.27, 0);
    P(w, gBoxC, lam(0x8d8174), 0.14, 0.03, 0.03, 0, 0.05, 0);
    return g;
  },
  fletcher: function () {
    var g = baseG(0.6), u = g.userData, cloak = lam(0x3c5a2e);
    P(g, gCyl, lam(0x4a3a2a), 0.045, 0.2, 0.045, -0.07, 0.1, 0); P(g, gCyl, lam(0x4a3a2a), 0.045, 0.2, 0.045, 0.07, 0.1, 0);
    P(g, gCone, cloak, 0.2, 0.5, 0.2, 0, 0.37, -0.02);
    u.body = P(g, gSph, lam(0x4c6b3a), 0.16, 0.2, 0.13, 0, 0.42, 0.02);
    P(g, gSph, lam(0xe0b898), 0.1, 0.1, 0.1, 0, 0.68, 0.01);
    P(g, gCone, cloak, 0.12, 0.22, 0.12, 0, 0.78, -0.01);
    P(g, gCylB, lam(0x6b4a2b), 0.05, 0.3, 0.05, 0.08, 0.4, -0.15, -0.3);
    var w = u.weapon = grp(g, 0.18, 0.46, 0.14);
    P(w, gBow, lam(0x7a5632), 1, 1, 1, 0, 0, 0, 0, Math.PI / 2, Math.PI / 2);
    P(w, gCyl, bas(0xf0f0e0), 0.004, 0.46, 0.004, 0, 0, 0);
    return g;
  },
  chantress: function () {
    var g = baseG(0.6), u = g.userData;
    u.body = P(g, gCone, lam(0xece6d8), 0.22, 0.6, 0.22, 0, 0.3, 0);
    P(g, gSph, lam(0xf4efe4), 0.12, 0.14, 0.1, 0, 0.62, 0);
    P(g, gSph, lam(0xb08850), 0.11, 0.11, 0.11, 0, 0.8, -0.03);
    P(g, gSph, lam(0xe0b898), 0.095, 0.1, 0.095, 0, 0.79, 0.02);
    P(g, gTorus, bas(0xf2c84b), 0.1, 0.1, 0.1, 0, 0.86, 0, Math.PI / 2);
    var w = u.weapon = grp(g, 0.18, 0.4, 0.08);
    P(w, gCylB, lam(0xd9c48a), 0.015, 0.62, 0.015);
    P(w, gSph, bas(0xfff2b0), 0.06, 0.06, 0.06, 0, 0.62, 0);
    P(w, gTorus, bas(0xf2c84b), 0.08, 0.08, 0.08, 0, 0.62, 0);
    return g;
  },
  paladin: function () {
    var g = baseG(0.75), u = g.userData, gold = lam(0xd4a93c, 0x2a1a00);
    P(g, gCyl, gold, 0.06, 0.24, 0.06, -0.09, 0.12, 0); P(g, gCyl, gold, 0.06, 0.24, 0.06, 0.09, 0.12, 0);
    u.body = P(g, gSph, gold, 0.24, 0.28, 0.2, 0, 0.46, 0);
    P(g, gSph, gold, 0.1, 0.1, 0.1, -0.24, 0.62, 0); P(g, gSph, gold, 0.1, 0.1, 0.1, 0.24, 0.62, 0);
    P(g, gQuad, capeMat, 0.42, 0.56, 1, 0, 0.44, -0.19);
    P(g, gSph, lam(0xe0b898), 0.1, 0.1, 0.1, 0, 0.78, 0);
    P(g, gCyl, gold, 0.125, 0.12, 0.125, 0, 0.83, 0);
    P(g, gCone, lam(0xffffff), 0.03, 0.16, 0.03, 0, 0.98, 0);
    P(g, gTorus, bas(0xfff0b0, true), 0.17, 0.17, 0.17, 0, 1.1, 0, Math.PI / 2);
    var w = u.weapon = grp(g, 0.3, 0.48, 0.05);
    P(w, gCylB, lam(0x6b4a2b), 0.02, 0.56, 0.02);
    P(w, gBoxC, lam(0xe8e2d0), 0.2, 0.12, 0.12, 0, 0.52, 0);
    return g;
  }
};
var barBgMat = new THREE.MeshBasicMaterial({ color: 0x120a08, depthTest: false, transparent: true });
var barMats = {
  hero: new THREE.MeshBasicMaterial({ color: 0xbfe3ff, depthTest: false, transparent: true }),
  imp: new THREE.MeshBasicMaterial({ color: 0xf2b544, depthTest: false, transparent: true }),
  cr: new THREE.MeshBasicMaterial({ color: 0x8fd16a, depthTest: false, transparent: true }),
  rimp: new THREE.MeshBasicMaterial({ color: 0x3ad6c8, depthTest: false, transparent: true }),
  rcr: new THREE.MeshBasicMaterial({ color: 0x3ad6c8, depthTest: false, transparent: true })
};
var gBarBg = new THREE.PlaneGeometry(0.62, 0.09), gBarFg = new THREE.PlaneGeometry(0.58, 0.06);
function makeBar(side) {
  var b = new THREE.Group();
  var bg = new THREE.Mesh(gBarBg, barBgMat); bg.renderOrder = 10; b.add(bg);
  var fg = new THREE.Mesh(gBarFg, barMats[side]); fg.position.z = 0.002; fg.renderOrder = 11; b.add(fg);
  b.userData.fg = fg; b.visible = false; scene.add(b); return b;
}

/* =========================================================
   Effects: particles, projectiles, floaters, beams
   ========================================================= */
var partPool = [], parts = [];
for (var pi = 0; pi < 260; pi++) { var pm = new THREE.Mesh(gBoxC, bas(0xffffff)); pm.visible = false; scene.add(pm); partPool.push(pm); }
function burst(x, y, z, n, color, up, grav) {
  if (reduceMotion) n = Math.ceil(n / 3);
  for (var k = 0; k < n && partPool.length; k++) {
    var m = partPool.pop(); m.material = bas(color); m.visible = true;
    m.position.set(x + (Math.random() - 0.5) * 0.4, y, z + (Math.random() - 0.5) * 0.4);
    var s = 0.045 + Math.random() * 0.04; m.scale.set(s, s, s);
    parts.push({ m: m, vx: (Math.random() - 0.5) * 2.2, vy: (up === undefined ? 1.6 : up) * (0.5 + Math.random()), vz: (Math.random() - 0.5) * 2.2, life: 0.5 + Math.random() * 0.4, g: grav === undefined ? 7 : grav });
  }
}
function updateParts(dt) {
  for (var i = parts.length - 1; i >= 0; i--) {
    var p = parts[i];
    p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt; p.vy -= p.g * dt; p.life -= dt;
    if (p.life <= 0 || p.m.position.y < 0) { p.m.visible = false; partPool.push(p.m); parts.splice(i, 1); }
  }
}
/* projectiles fly in straight lines and stop at walls: rock, gold, gems, fortified walls and doors block them, water and lava don't */
function shotOpen(n) { var t = tiles[n]; return (t === T_FLOOR || t === T_WATER || t === T_LAVA) && trap[n] !== 3; }
function clearShot(ax, az, bx, bz) {
  var dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), st = Math.max(1, Math.ceil(L / 0.2)), a = ti({ x: ax, z: az }), b = ti({ x: bx, z: bz });
  for (var k = 1; k < st; k++) { var x = ax + dx * k / st, z = az + dz * k / st; if (!inb(Math.floor(x), Math.floor(z))) return false; var n = Math.floor(z) * W + Math.floor(x); if (n !== a && n !== b && !shotOpen(n)) return false; }
  return true;
}
var projGeo = new THREE.SphereGeometry(1, 8, 6), PSTAT = { fired: 0, hit: 0, wall: 0 }; /* __ed.projStats() */
function spawnProj(src, f, dmg, color, kind) {
  var m = new THREE.Mesh(projGeo, bas(color, true)), s = kind === 2 ? 0.14 : kind === 1 ? 0.05 : 0.09;
  m.scale.set(s, s, kind === 1 ? s * 4 : s);
  m.position.set(src.x, 0.6, src.z); scene.add(m);
  snd(kind === 1 ? "shoot" : kind === 2 || color === 0xff8a2a ? "fire" : "magic", src.x, src.z);
  PSTAT.fired++;
  projs.push({ x: src.x, y: 0.6, z: src.z, t: f, dmg: dmg, src: src, m: m, sp: kind === 2 ? 7 : 10, color: color });
}
function updateProjs(dt) {
  for (var i = projs.length - 1; i >= 0; i--) {
    var p = projs[i], f = p.t;
    if (!f || f.dead || f.hp <= 0 || f.held || f.ko) { scene.remove(p.m); projs.splice(i, 1); continue; }
    var ty = f.struct ? 0.9 : 0.45, dx = f.x - p.x, dy = ty - p.y, dz = f.z - p.z, d = Math.hypot(dx, dy, dz), step = p.sp * dt;
    if (d <= step + 0.25) {
      PSTAT.hit++; hit(p.src, f, p.dmg); burst(f.x, ty, f.z, 4, p.color, 1.2);
      scene.remove(p.m); projs.splice(i, 1); continue;
    }
    var nx = p.x + dx / d * step, nz = p.z + dz / d * step, nt = Math.floor(nz) * W + Math.floor(nx);
    if (inb(Math.floor(nx), Math.floor(nz)) && nt !== ti(f) && !(f.struct && nt === f.tile) && !shotOpen(nt)) { /* it hit a wall or a door */
      PSTAT.wall++; burst(p.x, p.y, p.z, 5, p.color, 1.1); if (Math.random() < 0.5) snd("thud", p.x, p.z);
      scene.remove(p.m); projs.splice(i, 1); continue;
    }
    p.x = nx; p.y += dy / d * step; p.z = nz;
    p.m.position.set(p.x, p.y, p.z); p.m.rotation.y = Math.atan2(dx, dz);
  }
}
var beams = [], beamGeo = new THREE.CylinderGeometry(1, 1, 1, 10); beamGeo.translate(0, 0.5, 0);
function beam(x, z, color, r) {
  var m = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.position.set(x, 0, z); m.scale.set(r, 7, r); scene.add(m); beams.push({ m: m, life: 0.5 });
}
function updateBeams(dt) {
  for (var i = beams.length - 1; i >= 0; i--) {
    var b = beams[i]; b.life -= dt; b.m.material.opacity = Math.max(0, b.life / 0.5) * 0.9;
    if (b.life <= 0) { scene.remove(b.m); b.m.material.dispose && b.m.material.dispose(); beams.splice(i, 1); }
  }
}
var floatLayer = $("floaters"), floats = [];
function floater(x, y, z, text, color) {
  var el = document.createElement("div"); el.className = "float"; el.textContent = text; el.style.color = color || "#f1e5d5";
  floatLayer.appendChild(el); floats.push({ el: el, x: x, y: y, z: z, life: 1.4 });
  if (floats.length > 30) floats.shift().el.remove();
}
function updateFloats(dt) {
  for (var i = floats.length - 1; i >= 0; i--) {
    var f = floats[i]; f.life -= dt; f.y += dt * 0.7;
    if (f.life <= 0) { f.el.remove(); floats.splice(i, 1); continue; }
    var s = project(f.x, f.y, f.z);
    if (!s) { f.el.style.opacity = 0; continue; }
    f.el.style.transform = "translate3d(" + s[0].toFixed(1) + "px," + s[1].toFixed(1) + "px,0) translate(-50%,-50%)";
    f.el.style.opacity = Math.min(1, f.life * 1.6);
  }
}

/* =========================================================
   Audio: every sound and the music are synthesised here
   ========================================================= */
var AU = { ctx: null, master: null, sfx: null, music: null, noise: null, last: {}, tension: 0, tensionT: 0, next: 0, step: 0, drone: null };
function audioInit() {
  if (AU.ctx) { if (AU.ctx.state === "suspended") AU.ctx.resume(); return; }
  var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  try { AU.ctx = new AC(); } catch (e) { return; }
  var c = AU.ctx;
  AU.master = c.createGain(); AU.master.connect(c.destination);
  var comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(AU.master);
  AU.sfx = c.createGain(); AU.sfx.connect(comp);
  AU.music = c.createGain(); AU.music.connect(comp);
  var len = c.sampleRate * 1.5, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  AU.noise = buf;
  applyVolumes(); startMusic();
}
["pointerdown", "keydown", "touchstart"].forEach(function (ev) { window.addEventListener(ev, audioInit, { capture: true, passive: true }); });
function applyVolumes() {
  if (!AU.ctx) return;
  AU.master.gain.value = opts.vol; AU.sfx.gain.value = opts.sfxVol; AU.music.gain.value = opts.musVol * 0.55;
}
function env(g, t, a, peak, dur) {
  if (!isFinite(peak)) peak = 0; /* the audio API throws on a non-finite value */
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}
function outNode(vol, pan, dest) {
  var c = AU.ctx, g = c.createGain(), node = g;
  if (pan && isFinite(pan) && c.createStereoPanner) { var p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); p.connect(dest || AU.sfx); }
  else g.connect(dest || AU.sfx);
  return node;
}
function tone(f, dur, type, vol, o) {
  o = o || {}; if (!isFinite(f) || !isFinite(dur) || dur <= 0 || !isFinite(vol)) return; var c = AU.ctx, t = c.currentTime + (o.delay || 0);
  var osc = c.createOscillator(), g = outNode(vol, o.pan, o.dest);
  osc.type = type || "sine"; osc.frequency.setValueAtTime(f, t);
  if (o.to > 0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + dur);
  if (o.detune) osc.detune.value = o.detune;
  var last = osc;
  if (o.lp) { var fl = c.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.value = o.lp; osc.connect(fl); last = fl; }
  last.connect(g); env(g, t, o.a || 0.005, vol, dur);
  osc.start(t); osc.stop(t + dur + 0.05);
}
function noise(dur, vol, type, freq, o) {
  o = o || {}; if (!isFinite(dur) || dur <= 0 || !isFinite(vol)) return; var c = AU.ctx, t = c.currentTime + (o.delay || 0);
  var src = c.createBufferSource(); src.buffer = AU.noise; src.playbackRate.value = o.rate || 1;
  var fl = c.createBiquadFilter(); fl.type = type || "lowpass"; fl.frequency.setValueAtTime(freq || 1000, t); fl.Q.value = o.q || 1;
  if (o.to > 0) fl.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  var g = outNode(vol, o.pan, o.dest); src.connect(fl); fl.connect(g); env(g, t, o.a || 0.004, vol, dur);
  src.start(t, Math.random()); src.stop(t + dur + 0.05);
}
var SND_GAP = { drip: 0.4, cluck: 0.5, oink: 0.5, page: 0.5, thwack: 0.15, crackle: 0.4, anvil: 0.5, wind: 1.5, chime: 1, chain: 0.6, snore: 0.8, dig: 0.09, swing: 0.05, impact: 0.05, coin: 0.06, claim: 0.12, shoot: 0.06, fire: 0.08, death: 0.1, hurt: 0.08, door: 0.1, thud: 0.15, fortify: 0.2, build: 0.04 };
function snd(name, x, z) {
  if (!AU.ctx || AU.ctx.state !== "running" || opts.vol <= 0) return;
  if (mode === "none" && x !== undefined) return; /* the menu's backdrop dungeon stays quiet */
  var now = AU.ctx.currentTime, gap = SND_GAP[name] || 0.03;
  if (AU.last[name] && now - AU.last[name] < gap) return;
  var v = 1, pan = 0;
  if (x !== undefined) {
    var dd = Math.hypot(x - cam.tx, z - cam.tz);
    if (!(dd <= 22)) return; /* also skips a sound at a position that isn't a number */
    v = clamp(1.15 - dd / 20, 0.12, 1) * clamp(18 / cam.dist, 0.55, 1.1);
    var sp = project(x, 0.5, z); if (sp) pan = clamp((sp[0] / vw) * 2 - 1, -1, 1) * 0.7;
  }
  AU.last[name] = now;
  if (AMB_SND[name]) v *= ambMul;
  var o = { pan: pan };
  switch (name) {
    case "dig": noise(0.06, 0.08 * v, "bandpass", 1500 + Math.random() * 900, { q: 2, pan: pan }); tone(240 + Math.random() * 60, 0.03, "square", 0.012 * v, { to: 150, pan: pan }); break;
    case "rockbreak": noise(0.3, 0.22 * v, "lowpass", 1100, { to: 240, pan: pan }); tone(95, 0.22, "triangle", 0.12 * v, { to: 45, pan: pan }); break;
    case "claim": tone(520, 0.14, "sine", 0.07 * v, { to: 820, pan: pan }); tone(1040, 0.1, "sine", 0.03 * v, { delay: 0.05, pan: pan }); break;
    case "coin": break;
    case "build": tone(260, 0.06, "square", 0.06 * v, { to: 200, pan: pan }); noise(0.06, 0.12 * v, "highpass", 2500, o); break;
    case "sell": tone(700, 0.12, "triangle", 0.08 * v, { to: 330, pan: pan }); break;
    case "swing": noise(0.08, 0.25 * v, "bandpass", 2600, { q: 1.5, to: 900, pan: pan }); tone(170, 0.09, "sawtooth", 0.1 * v, { to: 80, lp: 900, pan: pan }); break;
    case "impact": noise(0.1, 0.25 * v, "lowpass", 2200, { to: 500, pan: pan }); tone(140, 0.08, "triangle", 0.12 * v, { to: 70, pan: pan }); break;
    case "hurt": tone(320, 0.12, "sawtooth", 0.06 * v, { to: 130, lp: 1500, pan: pan }); break;
    case "thud": tone(70, 0.35, "sine", 0.4 * v, { to: 40, pan: pan }); noise(0.2, 0.2 * v, "lowpass", 400, o); break;
    case "shoot": noise(0.09, 0.18 * v, "highpass", 3500, { to: 7000, pan: pan }); tone(900, 0.05, "triangle", 0.04 * v, { to: 500, pan: pan }); break;
    case "fire": noise(0.35, 0.22 * v, "lowpass", 350, { to: 1800, a: 0.04, pan: pan }); tone(160, 0.25, "sawtooth", 0.05 * v, { to: 90, lp: 700, pan: pan }); break;
    case "magic": tone(660, 0.25, "sine", 0.07 * v, { to: 1320, pan: pan }); tone(990, 0.3, "sine", 0.04 * v, { delay: 0.04, to: 1480, pan: pan }); break;
    case "lash": noise(0.45, 0.5 * v, "lowpass", 3000, { to: 300, pan: pan }); tone(70, 0.5, "sawtooth", 0.2 * v, { to: 35, lp: 600, pan: pan }); break;
    case "mend": [660, 880, 1100, 1320].forEach(function (f, i) { tone(f, 0.35, "sine", 0.06 * v, { delay: i * 0.06, pan: pan }); }); break;
    case "spell": tone(440, 0.3, "triangle", 0.07 * v, { to: 880, pan: pan }); noise(0.3, 0.1 * v, "bandpass", 2000, { to: 5000, q: 3, pan: pan }); break;
    case "summon": noise(0.4, 0.15 * v, "bandpass", 400, { to: 2400, q: 4, pan: pan }); tone(220, 0.4, "sine", 0.08 * v, { to: 440, pan: pan }); break;
    case "slap": noise(0.05, 0.45 * v, "highpass", 1600, o); tone(1000, 0.05, "square", 0.06 * v, { to: 400, pan: pan }); break;
    case "pick": tone(420, 0.09, "sine", 0.09, { to: 840 }); break;
    case "drop": tone(620, 0.1, "sine", 0.09, { to: 300 }); noise(0.08, 0.12, "lowpass", 600); break;
    case "horn":
      [147, 220.5].forEach(function (f, i) { tone(f, 1.6, "sawtooth", 0.13, { a: 0.25, lp: 900, detune: i ? 6 : -6 }); });
      tone(147, 1.6, "sawtooth", 0.08, { a: 0.25, lp: 600, delay: 1.7 }); tone(196, 1.2, "sawtooth", 0.1, { a: 0.2, lp: 800, delay: 1.7 }); break;
    case "portal": tone(330, 0.7, "sine", 0.1 * v, { to: 660, a: 0.1, pan: pan }); tone(495, 0.7, "sine", 0.06 * v, { to: 990, a: 0.15, delay: 0.1, pan: pan }); break;
    case "death": tone(220, 0.45, "sawtooth", 0.09 * v, { to: 55, lp: 1200, pan: pan }); noise(0.3, 0.14 * v, "lowpass", 800, { to: 200, pan: pan }); break;
    case "level": [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 0.18, "triangle", 0.07 * v, { delay: i * 0.07, pan: pan }); }); break;
    case "drip": tone(1400 + Math.random() * 900, 0.06, "sine", 0.05 * v, { to: 700, pan: pan }); tone(2400 + Math.random() * 500, 0.04, "sine", 0.02 * v, { delay: 0.05, to: 1500, pan: pan }); break;
    case "oink": tone(210 + Math.random() * 40, 0.16, "sawtooth", 0.05 * v, { to: 140, lp: 900, pan: pan }); tone(240, 0.1, "sawtooth", 0.035 * v, { delay: 0.18, to: 170, lp: 900, pan: pan }); break;
    case "cluck": for (var ck = 0; ck < 2 + Math.floor(Math.random() * 2); ck++) tone(620 + Math.random() * 120, 0.06, "square", 0.04 * v, { delay: ck * 0.09, to: 480, lp: 1800, pan: pan }); break;
    case "page": noise(0.18, 0.06 * v, "highpass", 3000, { a: 0.03, to: 5000, pan: pan }); break;
    case "thwack": noise(0.06, 0.22 * v, "bandpass", 900, { q: 1.2, pan: pan }); tone(160, 0.07, "triangle", 0.08 * v, { to: 90, pan: pan }); break;
    case "crackle": for (var cr2 = 0; cr2 < 5; cr2++) noise(0.02, 0.07 * v, "highpass", 2000 + Math.random() * 3000, { delay: Math.random() * 0.35, pan: pan }); break;
    case "anvil": tone(1240, 0.4, "triangle", 0.05 * v, { pan: pan }); tone(1860, 0.3, "sine", 0.03 * v, { pan: pan }); noise(0.03, 0.12 * v, "highpass", 3000, o); break;
    case "wind": noise(1.4, 0.05 * v, "bandpass", 400, { a: 0.5, to: 700, q: 3, pan: pan }); break;
    case "chime": [988, 1318, 1568].forEach(function (f, i) { tone(f, 0.9, "sine", 0.025 * v, { delay: i * 0.12, pan: pan }); }); break;
    case "chain": for (var ch2 = 0; ch2 < 3; ch2++) tone(2200 + Math.random() * 800, 0.05, "square", 0.02 * v, { delay: ch2 * 0.06, lp: 4000, pan: pan }); break;
    case "snore": noise(0.6, 0.05 * v, "lowpass", 300, { a: 0.3, to: 150, pan: pan }); break;
    case "door": noise(0.14, 0.3 * v, "lowpass", 700, o); tone(80, 0.15, "square", 0.08 * v, { to: 55, lp: 500, pan: pan }); break;
    case "vent": noise(0.5, 0.35 * v, "bandpass", 500, { to: 2200, q: 0.8, a: 0.03, pan: pan }); break;
    case "boom": noise(0.9, 0.6 * v, "lowpass", 900, { to: 120, pan: pan }); tone(60, 0.7, "sine", 0.45 * v, { to: 28, pan: pan }); break;
    case "clank": tone(1250, 0.12, "square", 0.05 * v, { lp: 3000, pan: pan }); tone(830, 0.18, "square", 0.04 * v, { delay: 0.06, lp: 2500, pan: pan }); break;
    case "fortify": tone(190, 0.08, "square", 0.05 * v, { lp: 1200, pan: pan }); tone(190, 0.08, "square", 0.05 * v, { lp: 1200, delay: 0.14, pan: pan }); break;
    case "ko": tone(400, 0.3, "triangle", 0.08 * v, { to: 150, pan: pan }); break;
    case "payday": [784, 988, 1175, 1568].forEach(function (f, i) { tone(f, 0.12, "triangle", 0.07, { delay: i * 0.05 }); }); break;
    case "click": tone(880, 0.035, "triangle", 0.05); break;
    case "win": [392, 494, 587, 784, 988].forEach(function (f, i) { tone(f, 0.5, "triangle", 0.09, { delay: i * 0.14 }); }); break;
    case "lose": [294, 262, 220, 147].forEach(function (f, i) { tone(f, 0.7, "sawtooth", 0.07, { delay: i * 0.3, lp: 900 }); }); break;
  }
}
/* adaptive music: a low drone, sparse dark notes, and drums when heroes are close */
var SCALE = [0, 3, 5, 7, 10, 12, 15, 17];
function startMusic() {
  var c = AU.ctx, g = c.createGain(); g.gain.value = 0.22; g.connect(AU.music);
  var lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 380; lp.connect(g);
  [36.71, 36.71 * 1.5, 73.42].forEach(function (f, i) {
    var o = c.createOscillator(); o.type = i === 2 ? "triangle" : "sawtooth"; o.frequency.value = f; o.detune.value = (i - 1) * 7;
    var og = c.createGain(); og.gain.value = i === 2 ? 0.25 : 0.4; o.connect(og); og.connect(lp); o.start();
  });
  var lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 140; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
  AU.drone = { lp: lp };
  AU.next = c.currentTime + 0.5;
  setInterval(musicTick, 120);
}
function musicTick() {
  var c = AU.ctx; if (!c || c.state !== "running") return;
  var tension = AU.tension, beat = tension > 0.5 ? 0.33 : 0.66;
  AU.drone.lp.frequency.setTargetAtTime(380 + tension * 500, c.currentTime, 2);
  while (AU.next < c.currentTime + 0.4) {
    var t = AU.next - c.currentTime, st = AU.step++;
    if (tension > 0.3 && st % 2 === 0) { tone(55, 0.3, "sine", 0.35 * tension, { to: 35, delay: t, dest: AU.music }); }
    if (tension > 0.6 && st % 2 === 1) noise(0.08, 0.12 * tension, "highpass", 5000, { delay: t, dest: AU.music });
    var chance = 0.18 + tension * 0.45;
    if (Math.random() < chance) {
      var deg = SCALE[Math.floor(Math.random() * SCALE.length)], oct = tension > 0.5 && Math.random() < 0.5 ? 2 : 1;
      var f = 146.83 * Math.pow(2, deg / 12) * oct;
      tone(f, 1.4, "triangle", 0.06 + tension * 0.03, { delay: t, a: 0.02, lp: 1800, dest: AU.music });
      if (Math.random() < 0.3) tone(f * 1.5, 1.6, "sine", 0.03, { delay: t + beat / 2, a: 0.05, dest: AU.music });
    }
    if (Math.random() < 0.025) tone(1800 + Math.random() * 1200, 0.18, "sine", 0.03, { delay: t, to: 900, dest: AU.music });
    AU.next += beat;
  }
}
function updateTension(dt) {
  AU.tensionT -= dt; if (AU.tensionT > 0 || !heart) return; AU.tensionT = 0.5;
  var near = 0, raid = 0;
  ents.forEach(function (e) {
    if (e.dead || e.side !== "hero" || e.ko || e.guard >= 0) return;
    raid++; if (Math.hypot(e.x - heart.x, e.z - heart.z) < 14 || (cfg.fog ? visNow(e) : false)) near++;
  });
  var target = mode === "none" ? 0 : near ? 0.9 : raid || pending.length ? 0.45 : raidT < 25 ? 0.3 : 0;
  AU.tension += (target - AU.tension) * 0.35;
}

/* =========================================================
   Entities
   ========================================================= */
function spawnUnit(type, x, z, level, guard) {
  var u = UT[type];
  var e = {
    id: nextId++, type: type, side: u.side === "cr" ? CR : u.side === "imp" ? IMP : u.side, x: x, z: z, level: level || 1, xp: 0, path: [], st: "idle", t: 0, cd: 0.5,
    think: Math.random() * 0.4, target: null, job: -1, carry: 0, heading: Math.random() * TAU, anim: Math.random() * 6, atkAnim: 0, flash: 0,
    slapT: 0, hasteT: 0, stunT: 0, held: false, hunger: Math.random() * 0.3, tired: Math.random() * 0.3, happy: 0.8, bed: -1, work: -1,
    guard: guard === undefined ? -1 : guard, leaving: false, lastHit: -99, ox: (Math.random() - 0.5) * 0.34, oz: (Math.random() - 0.5) * 0.34,
    healCd: 2, goal: null, pathT: 0, dead: false, mesh: null, bar: null,
    k: KI, ko: false, prison: -1, cell: -1, carriedBy: 0, claimBy: 0, carryHero: 0, grab: 0, koT: 0, convert: 0, noCapture: false, converted: false, glad: -1
  };
  e.maxhp = Math.round(u.hp * lvlMul(e.level) * (u.side === "cr" ? cfg.crHpMul : 1)); e.hp = e.maxhp;
  e.mesh = buildFromModel(type) || makeUnit(type); e.mesh.scale.setScalar(u.scale || 1); e.mesh.position.set(x, 0, z); scene.add(e.mesh);
  e.bar = makeBar(u.side);
  ents.push(e); entById[e.id] = e;
  if (e.side === CR) peakCr = Math.max(peakCr, countSide(CR));
  return e;
}
function releaseJob(e) { if (e.job >= 0 && reserved[e.job] === e.id) reserved[e.job] = 0; e.job = -1; }
function releaseWork(e) { if (e.work >= 0 && workRes[e.work] === e.id) workRes[e.work] = 0; e.work = -1; }
var nests = {};
function buildNest(type) {
  var sk = SC["nest_" + type] ? "nest_" + type : "nest_straw";
  if (SC[sk]) { var sg = new THREE.Group(); scAdd(sg, SC[sk]); sg.userData.sc = sk; return sg; } /* Sculta nests, one per creature type */
  var g = new THREE.Group(), gH = MG.sph || (MG.sph = new THREE.SphereGeometry(1, 22, 16)), stone = lam(0x6a625a), stoneD = lam(0x4a443e), bone = lam(0xe6dfcc), r = Math.random;
  if (type === "gnarl") {
    for (var i = 0; i < 9; i++) { var a = i / 9 * TAU; P(g, gH, i % 2 ? stone : stoneD, 0.09, 0.07, 0.08, Math.cos(a) * 0.34, 0.03, Math.sin(a) * 0.34, r(), a, 0); }
    P(g, gH, lam(0x7a5a3a), 0.3, 0.05, 0.26, 0, 0.03, 0);
    P(g, gH, lam(0x5a4028), 0.2, 0.04, 0.18, 0.04, 0.06, -0.03, 0, 0.6, 0);
    for (i = 0; i < 4; i++) P(g, gCyl, bone, 0.016, 0.16, 0.016, -0.2 + i * 0.05, 0.03, 0.22, Math.PI / 2, i * 0.7, 0);
    P(g, gH, bone, 0.045, 0.04, 0.05, 0.24, 0.04, 0.2);
  } else if (type === "cinderwisp") {
    P(g, gCylB, stoneD, 0.3, 0.12, 0.3);
    P(g, gTorus, stone, 0.3, 0.3, 0.25, 0, 0.12, 0, Math.PI / 2);
    P(g, gCylB, bas(0x3a1408), 0.25, 0.125, 0.25);
    for (var c = 0; c < 9; c++) { var ca = r() * TAU, cr = r() * 0.18; P(g, gH, bas(c % 3 ? 0xff6a1a : 0xffc04a), 0.05, 0.035, 0.05, Math.cos(ca) * cr, 0.13, Math.sin(ca) * cr, r(), r(), 0); }
    for (c = 0; c < 4; c++) { var sa = c / 4 * TAU + 0.4; P(g, gBoxC, stoneD, 0.08, 0.2, 0.08, Math.cos(sa) * 0.33, 0.1, Math.sin(sa) * 0.33, 0, sa, 0.1); }
  } else if (type === "mothwitch") {
    var silk = lam(0xe8e0f0), wood = lam(0x5a4632);
    P(g, gCylB, wood, 0.025, 0.7, 0.025, -0.33, 0, 0); P(g, gCylB, wood, 0.025, 0.7, 0.025, 0.33, 0, 0);
    P(g, gCyl, wood, 0.02, 0.7, 0.02, 0, 0.68, 0, 0, 0, Math.PI / 2);
    P(g, gH, silk, 0.12, 0.2, 0.12, 0, 0.42, 0);
    P(g, gCone, silk, 0.05, 0.12, 0.05, 0, 0.6, 0);
    for (c = 0; c < 5; c++) P(g, gTorus, lam(0xcfc4dc), 0.12 - Math.abs(c - 2) * 0.02, 0.12 - Math.abs(c - 2) * 0.02, 0.05, 0, 0.3 + c * 0.06, 0, Math.PI / 2);
    for (c = -1; c <= 1; c += 2) P(g, gCyl, silk, 0.004, 0.42, 0.004, c * 0.17, 0.55, 0, 0, 0, c * 1.0);
    P(g, gOct, bas(0x9effd0), 0.03, 0.05, 0.03, 0.33, 0.6, 0.05);
  } else if (type === "bonewarden") {
    P(g, gBoxC, stoneD, 0.36, 0.16, 0.66, 0, 0.08, 0);
    P(g, gBoxC, lam(0x2a2420), 0.28, 0.02, 0.56, 0, 0.165, 0);
    P(g, gBoxC, stone, 0.38, 0.06, 0.68, 0.24, 0.05, 0.08, 0, 0.35, 0.25);
    P(g, gH, bone, 0.07, 0.06, 0.07, 0.24, 0.12, -0.2);
    for (c = 0; c < 3; c++) P(g, gCyl, bone, 0.014, 0.14, 0.014, -0.28 + c * 0.04, 0.02, 0.32, Math.PI / 2, c, 0);
    P(g, gSphLo, bas(0x5fe0ff), 0.025, 0.025, 0.025, 0, 0.2, -0.27);
  } else if (type === "ashdrake") {
    for (var k = 0; k < 12; k++) { var ka = k / 12 * TAU; P(g, gH, k % 3 ? stoneD : lam(0x3a1c18), 0.12, 0.1 + r() * 0.05, 0.1, Math.cos(ka) * 0.38, 0.05, Math.sin(ka) * 0.38, r(), ka, 0); }
    P(g, gCylB, lam(0x5a524a), 0.36, 0.04, 0.36);
    P(g, gH, lam(0x8a8078), 0.3, 0.04, 0.3, 0, 0.04, 0);
    for (k = 0; k < 6; k++) P(g, gH, bas(0xff6a1a), 0.03, 0.02, 0.03, (r() - 0.5) * 0.4, 0.07, (r() - 0.5) * 0.4);
    P(g, gH, lam(0xd8c8a8), 0.07, 0.09, 0.07, 0.1, 0.1, 0.05); P(g, gH, lam(0xc8b090), 0.06, 0.08, 0.06, -0.06, 0.09, -0.08);
  } else if (type === "gravewight") {
    P(g, gBoxC, lam(0x2a221a), 0.36, 0.04, 0.6, 0, 0.0, 0);
    P(g, gBoxC, stoneD, 0.4, 0.05, 0.08, 0, 0.03, 0.32); P(g, gBoxC, stoneD, 0.4, 0.05, 0.08, 0, 0.03, -0.32); P(g, gBoxC, stoneD, 0.08, 0.05, 0.6, 0.2, 0.03, 0); P(g, gBoxC, stoneD, 0.08, 0.05, 0.6, -0.2, 0.03, 0);
    P(g, gBoxC, stone, 0.26, 0.4, 0.07, 0, 0.2, -0.38, -0.12); P(g, gH, lam(0x4a3a2a), 0.18, 0.08, 0.14, 0.3, 0.04, 0.2);
    P(g, gSphLo, bas(0x7fffa0), 0.03, 0.03, 0.03, 0, 0.3, -0.34);
  } else if (type === "cindermonk") {
    P(g, gCylB, lam(0x8a3a22), 0.32, 0.02, 0.32); P(g, gTorus, lam(0xd8b050), 0.3, 0.3, 0.1, 0, 0.02, 0, Math.PI / 2);
    for (var mc = 0; mc < 4; mc++) { var ma = mc / 4 * TAU + 0.4; P(g, gCylB, lam(0xf0e6cc), 0.025, 0.1, 0.025, Math.cos(ma) * 0.36, 0, Math.sin(ma) * 0.36); P(g, gCone, bas(0xffc050, true), 0.018, 0.05, 0.018, Math.cos(ma) * 0.36, 0.12, Math.sin(ma) * 0.36); }
    P(g, gH, lam(0xc9a040), 0.07, 0.05, 0.07, 0.2, 0.05, -0.2);
  } else {
    P(g, gH, lam(0xb89a5a), 0.3, 0.05, 0.25, 0, 0.03, 0);
  }
  return g;
}
function setNest(n, e) {
  var cur = nests[n];
  if (cur && (!e || cur.id !== e.id)) { scene.remove(cur.g); delete nests[n]; cur = null; }
  if (e && !cur) { var g = buildNest(e.type); g.position.set(tcx(n), 0, tcz(n)); g.rotation.y = Math.floor(hash(n, 3, 5) * 4) * Math.PI / 2; g.visible = !cpTiles[n]; scene.add(g); nests[n] = { id: e.id, g: g }; burst(tcx(n), 0.3, tcz(n), 6, 0xd8c8a0, 1); }
}
function syncNests() {
  for (var k in nests) { var n = +k, b = entById[nests[k].id]; if (!b || b.dead || b.bed !== n || bedOwner[n] !== b.id || room[n] !== R_LAIR) setNest(n, null); }
}
function releaseBed(e) { if (e.bed >= 0 && bedOwner[e.bed] === e.id) bedOwner[e.bed] = 0; e.bed = -1; }
function dropCaptive(e) {
  if (!e.carryHero) return;
  var h = entById[e.carryHero];
  if (h) { h.carriedBy = 0; h.claimBy = 0; if (h.cell >= 0 && cellOwner[h.cell] === h.id) cellOwner[h.cell] = 0; h.cell = -1; }
  e.carryHero = 0;
}
function removeEnt(e) {
  if (e === possessed) { stopPossess(); toast("Your possessed " + UT[e.type].name + " has fallen.", "warn"); }
  if (NET.gposs === e) { gStopPossess(); if (NET.fx.length < 140) NET.fx.push(["t", "Your possessed " + UT[e.type].name + " has fallen.", "warn"]); }
  e.dead = true; releaseJob(e); releaseWork(e); releaseBed(e); dropCaptive(e);
  if (e.prison >= 0 && cellOwner[e.prison] === e.id) cellOwner[e.prison] = 0;
  if (e.cell >= 0 && cellOwner[e.cell] === e.id) cellOwner[e.cell] = 0;
  if (e.mesh) scene.remove(e.mesh);
  if (e.bar) scene.remove(e.bar);
  delete entById[e.id];
  var hi = held.indexOf(e); if (hi >= 0) { held.splice(hi, 1); updateTray(); }
}
function clearEntities() {
  ents.forEach(function (e) { if (e.mesh) scene.remove(e.mesh); if (e.bar) scene.remove(e.bar); });
  projs.forEach(function (p) { scene.remove(p.m); });
  ents = []; entById = {}; projs = []; held = []; nextId = 1;
  parts.forEach(function (p) { p.m.visible = false; partPool.push(p.m); }); parts = [];
  floats.forEach(function (f) { f.el.remove(); }); floats = [];
}
function buildOcc() {
  occP.fill(0); occH.fill(0); occK.fill(0); occR.fill(0);
  for (var i = 0; i < ents.length; i++) {
    var e = ents[i]; if (e.dead || e.held) continue;
    var n = ti(e);
    if (e.ko) {
      var cl = e.claimBy && entById[e.claimBy];
      if (e.prison < 0 && !e.carriedBy && !(e.glad >= 0) && !(cl && cl.grab === e.id)) occK[n] = e.id;
    } else if (e.side === "hero") occH[n] = 1; else if (e.side === OIMP || e.side === OCR) occR[n] = 1; else if (!e.leaving) occP[n] = 1;
  }
}
function speedOf(e) {
  var s = UT[e.type].speed;
  if (e.hasteT > 0) s *= 1.6;
  if (e.side === CR) s *= cfg.crSpeedMul;
  if (!foreign(e)) { if (e.slapT > 0) s *= 1.25; if (owner[ti(e)] === ME) s *= 1.1; } else if (e.side === OCR && owner[ti(e)] === OTH) s *= 1.1;
  return s;
}
function moveAlong(e, dt, sp) {
  var rem = sp * dt;
  while (rem > 0 && e.path.length) {
    var n = e.path[0];
    if (!passable(n)) { e.path = []; return; }
    if (doorBlocks(e, n)) {
      e.heading = Math.atan2(tcx(n) - e.x, tcz(n) - e.z);
      if (e.cd <= 0) { var du = UT[e.type]; e.cd = du.cd; e.atkAnim = 0.35; snd("door", tcx(n), tcz(n)); doorHp[n] -= du.dmg * lvlMul(e.level); decorDirty = true; burst(tcx(n), 0.6, tcz(n), 3, 0x9aa0a8, 1.4);
        if (doorHp[n] <= 0) { doorHp[n] = 0; trap[n] = 0; rebuildTrapList(); toast(owner[n] === OTH ? "Your creatures broke down a rival door." : "Enemies smashed through an Iron Door.", owner[n] === OTH ? "good" : "warn", n); } }
      return;
    }
    var tx = n % W + 0.5, tz = ((n / W) | 0) + 0.5, dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz);
    if (d > 0.001) e.heading = Math.atan2(dx, dz);
    if (d <= rem) { e.x = tx; e.z = tz; e.path.shift(); rem -= d; }
    else { e.x += dx / d * rem; e.z += dz / d * rem; rem = 0; }
  }
}
function stepToward(e, x, z, dt, sp, stopAt) {
  var dx = x - e.x, dz = z - e.z, d = Math.hypot(dx, dz);
  if (d <= stopAt) return;
  var m = Math.min(sp * dt, d - stopAt), ox = e.x, oz = e.z;
  e.x += dx / d * m; e.z += dz / d * m; e.heading = Math.atan2(dx, dz);
  if (!passable(ti(e))) { e.x = ox; e.z = oz; }
}
function goTile(e, target, goal, maxD) {
  var g = bfsFrom(ti(e), function (c) { return c === target; }, maxD || 120);
  if (g < 0) return false;
  e.path = pathFrom(g); e.st = "walk"; e.goal = goal; return true;
}
function wanderOwned(e) {
  var x = Math.floor(e.x), y = Math.floor(e.z), opts = [];
  for (var d = 0; d < 4; d++) {
    var nx = x + DIRS[d][0], ny = y + DIRS[d][1];
    if (!inb(nx, ny)) continue; var n = ny * W + nx;
    if (passable(n)) { opts.push(n); if (owner[n] === ME) opts.push(n, n); }
  }
  if (!opts.length) return;
  e.path = [opts[Math.floor(Math.random() * opts.length)]]; e.st = "walk"; e.goal = "wander";
}
/* XP to go from level L to L+1. It grows faster than the level (it used to be 60 x L, and creatures reached level 4 within
   about a minute of training): 80, 260, 518, 847, 1244, 1683, 2186, 2742, 3350. Training stops at TRAIN_CAP; above that only
   fighting levels a creature: raids, or bouts in the Proving Pit. */
var TRAIN_CAP = 6, TRAIN_XP = 2.5;
function xpNeed(L) { return Math.round(80 * Math.pow(L, 1.7)); }
function gainXp(e, amt) {
  if (e.side === "hero" || e.struct) return;
  e.xp += amt;
  while (e.level < 10 && e.xp >= xpNeed(e.level)) {
    e.xp -= xpNeed(e.level); e.level++;
    var ratio = e.hp / e.maxhp; e.maxhp = Math.round(UT[e.type].hp * lvlMul(e.level) * cfg.crHpMul); e.hp = Math.max(1, e.maxhp * ratio);
    snd("level", e.x, e.z); floater(e.x, 1.1, e.z, "Level " + e.level, "#ffd36b"); burst(e.x, 0.6, e.z, 8, 0xffd36b, 2); shock(e.x, e.z, 0xffd36b, 0.9, 0.7);
  }
}
function isEnemy(a, b) { return teamOf(a) !== teamOf(b); }
function findFoe(e, radius) {
  var tm = teamOf(e), best = null, bd = radius, i, o;
  for (i = 0; i < ents.length; i++) {
    o = ents[i]; if (o.dead || o.held || o.hp <= 0 || o.leaving || o.ko) continue;
    if (teamOf(o) === tm) continue;
    var d = Math.hypot(o.x - e.x, o.z - e.z);
    if (d < bd) { bd = d; best = o; }
  }
  var st = null, sd = 1e9;
  [heart, altar, rheart].forEach(function (c) { if (!c || c.hp <= 0 || c.tile < 0 || teamOf(c) === tm) return; var dd = Math.hypot(c.x - e.x, c.z - e.z); if (dd < sd) { sd = dd; st = c; } });
  if (!best && sd > radius) return null;
  var oP = tm !== "P", oH = tm !== "H", oR = tm !== "R", stTile = sd <= radius ? st.tile : -1;
  var aP = K ? K[1].occP : occP, aR = K ? K[2].occP : occR; /* by team, whichever keeper is current */
  var g = bfsFrom(ti(e), function (c) { return (oP && aP[c] > 0) || (oH && occH[c] > 0) || (oR && aR[c] > 0) || (stTile >= 0 && adj4(c, stTile)); }, Math.ceil(radius * 1.8) + 1);
  if (g < 0) return null;
  if (aP[g] > 0 || occH[g] > 0 || aR[g] > 0) {
    var pick = null, pd = 1e9;
    for (i = 0; i < ents.length; i++) {
      o = ents[i]; if (o.dead || o.held || o.hp <= 0 || o.leaving || o.ko || !isEnemy(e, o) || ti(o) !== g) continue;
      var dd2 = Math.hypot(o.x - e.x, o.z - e.z); if (dd2 < pd) { pd = dd2; pick = o; }
    }
    if (pick) return pick;
  }
  return stTile >= 0 ? st : null;
}
/* hero moves: the extra clips in HERO_FILES, tied to moments in a fight. key = the clip (x_key on the model), dur = seconds
   it shows, cd = seconds before that move can come again. A running move is not cut off by a different one. */
function heroMove(e, key, dur, cd) {
  e.mvc = e.mvc || {};
  if ((e.mvc[key] || 0) > elapsed || (e.mvAnim > 0 && e.mvKey !== key)) return false;
  e.mvKey = key; e.mvAnim = dur; e.mvDur = dur; e.mvc[key] = elapsed + (cd || 0);
  return true;
}
function heroFight(e, f, d, u) {
  var dmg = u.dmg * lvlMul(e.level);
  if (e.type === "lantern" && !f.struct && d > 1.8 && d < 4.5 && clearShot(e.x, e.z, f.x, f.z) && heroMove(e, "ThrowFlask", 0.9, 9)) {
    e.heading = Math.atan2(f.x - e.x, f.z - e.z); spawnProj(e, f, dmg * 1.6, 0xffb050, 0);
  } else if (e.type === "sunblade" && d > 2.2) heroMove(e, "Charge", 0.3, 0);
  else if (e.type === "paladin" && !f.struct) {
    var near = foesNear(e, e.x, e.z, 1.8);
    if (near.length >= 2 && heroMove(e, "Whirlwind", 1.4, 10)) {
      near.forEach(function (o) { hit(e, o, dmg * 0.6); });
      burst(e.x, 0.5, e.z, 16, 0xfff2b0, 2.2); if (!foreign(e) || visNow(e)) floater(e.x, 1.8, e.z, "Whirlwind", "#ffe7a0");
    }
  } else if (e.type === "fletcher" && !f.struct && d < 1.1 && (e.mvc && (e.mvc.SkirmishRoll || 0) > elapsed)) heroMove(e, "DrawKnife", 0.8, 8);
}
function startFight(e, f) {
  releaseWork(e); if (e.side === IMP) releaseJob(e);
  e.dazeT = 0; e.st = "fight"; e.target = f; e.path = []; e.pathT = 0; e.goal = null; e.think = 1;
}
function doAttack(e, f) {
  var u = UT[e.type], dmg = u.dmg * lvlMul(e.level);
  if (!foreign(e) && owner[ti(e)] === ME) dmg *= 1.25; else if (e.side === OCR && owner[ti(e)] === OTH) dmg *= 1.15;
  if (e.hasteT > 0) dmg *= 1.1;
  if (isPoss(e)) dmg *= 1.2;
  e.atkAnim = 0.35; if (Math.random() < 0.3) voice(e, "attack");
  if (e.side === "hero" && !(e.abAnim > 0) && Math.random() < 0.2) e.abAnim = 1.2; /* a hero model's special move, now and then (looks only) */
  if (e.type === "sunblade" && !f.struct && Math.random() < 0.25 && heroMove(e, "ShieldBash", 0.6, 5)) f.stunT = Math.max(f.stunT || 0, 0.6);
  if (e.type === "fletcher") e.reloadT = 0.5;
  if (u.range > 0) spawnProj(e, f, dmg, u.proj, e.type === "ashdrake" ? 2 : e.type === "fletcher" ? 1 : 0);
  else hit(e, f, dmg);
}
/* "your fire is under attack", with a Go button, at most every 25 s per keeper */
var fireWarnT = [0, -99, -99];
function fireAlert(f) {
  if (NET.role === "guest" || cfg.duel) return;
  var k = !K ? 1 : f === heart ? KI : 3 - KI; if (elapsed - fireWarnT[k] < 25) return; fireWarnT[k] = elapsed;
  var k0 = KI; if (K && k !== KI) useK(k);
  toast("Your fire is under attack!", "warn", heart);
  if (K && KI !== k0) useK(k0);
}
function hitK(src, f, dmg) {
  if (!f || f.dead || f.hp <= 0 || f.ko) return;
  if (src && UT[src.type] && UT[src.type].drain && !src.dead) src.hp = Math.min(src.maxhp, src.hp + dmg * UT[src.type].drain);
  if (src && src.side === CR && src.happy > 0.75) dmg *= 1.1;
  if (f.guardT > 0 && f.guardT > elapsed - 1e9) { dmg *= 0.5; }
  if (f.type === "lantern" && src && !src.struct && Math.random() < 0.15 && heroMove(f, "Dodge", 0.6, 4)) { if (!foreign(f) || visNow(f)) floater(f.x, 1.2, f.z, "Dodged", "#cfe4ff"); return; }
  if (f.type === "sunblade" && dmg >= 15 && heroMove(f, "DefendStance", 0.9, 6)) f.guardT = Math.max(f.guardT || 0, 2);
  f.hp -= dmg; f.flash = 0.15;
  if (f.struct) snd("thud", f.x, f.z); else snd(src && !src.struct && UT[src.type].range > 0 ? "impact" : "swing", f.x, f.z);
  if (f.struct) { burst(f.x, 1, f.z, 6, f.kind === "heart" ? 0xff5a2a : 0xffe7a0, 2); if (Math.hypot(f.x - cam.tx, f.z - cam.tz) < 12) camShake = Math.min(0.25, camShake + 0.05); if (f === heart || (K && f === rheart)) fireAlert(f); return; }
  f.lastHit = elapsed;
  burst(f.x, 0.5, f.z, 3, f.side === "hero" ? 0xcfe4ff : 0xb3362f, 1.4); burst(f.x, 0.6, f.z, 4, 0xfff0c0, 2.6);
  if (dmg >= 18 && Math.hypot(f.x - cam.tx, f.z - cam.tz) < 10) camShake = Math.min(0.22, camShake + dmg * 0.004);
  if (Math.random() < 0.3) voice(f, "hurt");
  if (src && !src.struct && src.side !== "hero") gainXp(src, dmg * 0.6);
  if (src && !src.struct && !src.dead && f.side !== IMP && !f.held && !f.leaving) {
    if (f.st !== "fight" || (f.target && f.target.struct)) startFight(f, src);
  }
}
var abilUses = {};
var ABIL = {
  gnarl: { name: "Ground slam", cd: 9, col: 0xb8a070 },
  cinderwisp: { name: "Fire burst", cd: 10, col: 0xff8a2a },
  mothwitch: { name: "Sleep dust", cd: 14, col: 0xc8a8ff },
  bonewarden: { name: "Bone guard", cd: 16, col: 0xe6dfcc },
  ashdrake: { name: "Fire breath", cd: 12, col: 0xff5a1a },
  gravewight: { name: "Soul drain", cd: 11, col: 0x7fffa0 },
  cindermonk: { name: "Kindle", cd: 12, col: 0xffc060 }
};
function foesNear(e, x, z, r) { return ents.filter(function (o) { return !o.dead && !o.held && !o.ko && o.hp > 0 && isEnemy(e, o) && Math.hypot(o.x - x, o.z - z) <= r; }); }
function useAbility(e, f, d) {
  var A = ABIL[e.type]; if (!A || e.abCd > 0 || isPoss(e)) return false;
  var u = UT[e.type], dmg = u.dmg * lvlMul(e.level), hitL = [], i;
  if (e.type === "gnarl") { hitL = foesNear(e, e.x, e.z, 1.7); if (hitL.length < 2 && !(hitL.length && f.maxhp > 140)) return false; hitL.forEach(function (o) { hit(e, o, dmg * 0.9); o.stunT = Math.max(o.stunT || 0, 0.8); }); burst(e.x, 0.15, e.z, 18, A.col, 2.6); }
  else if (e.type === "cinderwisp") { if (f.struct || d > u.range) return false; hitL = foesNear(e, f.x, f.z, 1.9); if (hitL.length < 2 && f.hp < dmg * 2) return false; hitL.forEach(function (o) { hit(e, o, dmg * 1.3); }); beam(f.x, f.z, A.col, 1.2); burst(f.x, 0.5, f.z, 22, A.col, 3); }
  else if (e.type === "mothwitch") { if (f.struct) return false; hitL = foesNear(e, f.x, f.z, 2.1); if (!hitL.length) return false; hitL.forEach(function (o) { o.stunT = Math.max(o.stunT || 0, 2.6); o.flash = 0.2; floater(o.x, 1.1, o.z, "Zzz", "#d8c8ff"); }); burst(f.x, 0.9, f.z, 20, A.col, 1.2, -0.3); }
  else if (e.type === "bonewarden") { if (e.hp > e.maxhp * 0.7) return false; e.guardT = 5; burst(e.x, 0.8, e.z, 14, A.col, 1.6); }
  else if (e.type === "ashdrake") { if (f.struct || d > 3) return false; var hx = Math.sin(e.heading), hz = Math.cos(e.heading);
    hitL = ents.filter(function (o) { if (o.dead || o.held || o.ko || !isEnemy(e, o)) return false; var dx = o.x - e.x, dz = o.z - e.z, dl = Math.hypot(dx, dz); return dl <= 3.2 && dl > 0 && (dx * hx + dz * hz) / dl > 0.6; });
    if (!hitL.length) return false; hitL.forEach(function (o) { hit(e, o, dmg * 1.4); });
    for (i = 1; i <= 5; i++) burst(e.x + hx * i * 0.55, 0.5, e.z + hz * i * 0.55, 5, i % 2 ? A.col : 0xffc04a, 1.8); }
  else if (e.type === "gravewight") { if (f.struct || d > 1.6) return false; hit(e, f, dmg * 2); e.hp = Math.min(e.maxhp, e.hp + dmg * 1.4); beam(f.x, f.z, A.col, 0.8); burst(e.x, 0.8, e.z, 12, A.col, 1.4, -0.4); }
  else if (e.type === "cindermonk") { var al = ents.filter(function (o) { return !o.dead && !o.held && !isEnemy(e, o) && o.side !== IMP && o.side !== OIMP && o.hp < o.maxhp * 0.8 && Math.hypot(o.x - e.x, o.z - e.z) < 2.6; }); if (!al.length) return false; al.forEach(function (o) { o.hp = Math.min(o.maxhp, o.hp + 60); burst(o.x, 0.6, o.z, 6, A.col, 1, -0.6); }); burst(e.x, 0.3, e.z, 20, A.col, 2.4); }
  e.abCd = A.cd * (0.85 + Math.random() * 0.3); e.atkAnim = 0.45; e.abAnim = 1.2; voice(e, "attack"); if (Math.hypot(e.x - cam.tx, e.z - cam.tz) < 12) camShake = Math.min(0.2, camShake + 0.08); abilUses[e.type] = (abilUses[e.type] || 0) + 1;
  if (!foreign(e) || visNow(e)) floater(e.x, 1.4 * (u.scale || 1), e.z, A.name, foreign(e) ? "#7fe8dc" : "#ffcf8a");
  snd("impact", e.x, e.z);
  return true;
}
function tryRetreat(e) {
  if (e.side === "hero" || e.side === IMP || e.side === OIMP || isPoss(e) || e.struct) return false;
  if (e.hp > e.maxhp * 0.28 || (e.retreatCd || 0) > elapsed) return false;
  if (e.side === CR && rally) return false;
  e.retreatCd = elapsed + 25;
  if (e.side === CR) { e.target = null; e.st = "idle"; if (goSleep(e)) { floater(e.x, 1.1, e.z, "Retreating", "#ffcf8a"); return true; } return false; }
  if (e.side === OCR && e.bed >= 0) { e.raid = false; e.target = null; e.st = "idle"; if (goTile(e, e.bed, "rsleep", 120)) return true; }
  return false;
}
function fightUpdate(e, dt) {
  var f = e.target, u = UT[e.type];
  if (!f || f.dead || f.held || f.hp <= 0 || f.leaving || f.ko) { e.target = null; e.st = "idle"; e.think = 0; return; }
  e.abCd = (e.abCd || 0) - dt;
  if (tryRetreat(e)) return;
  if (e.guard >= 0 && Math.hypot(tcx(e.guard) - e.x, tcz(e.guard) - e.z) > 9) { e.target = null; e.st = "idle"; e.think = 0; return; }
  var range = u.range > 0 ? u.range : (f.struct ? 1.5 : 0.95);
  var d = Math.hypot(f.x - e.x, f.z - e.z);
  var sight = u.range > 0 ? clearShot(e.x, e.z, f.x, f.z) : true; /* a ranged unit needs a clear line to shoot */
  if (d <= range + 0.4 && sight && ABIL[e.type] && e.abCd <= 0) { e.heading = Math.atan2(f.x - e.x, f.z - e.z); useAbility(e, f, d); }
  if (e.side === "hero" && !isPoss(e)) heroFight(e, f, d, u);
  if (d <= range && sight) {
    e.path = []; e.heading = Math.atan2(f.x - e.x, f.z - e.z);
    if (u.range > 2 && !f.struct && d < 1.4 && !(UT[f.type].range > 0) && e !== possessed) {
      var ax = e.x - (f.x - e.x) / (d || 1), az = e.z - (f.z - e.z) / (d || 1), an = ti({ x: ax, z: az });
      /* a Fletcher rolls clear now and then, moving faster while it rolls */
      if (e.type === "fletcher") heroMove(e, "SkirmishRoll", 0.7, 6);
      if (passable(an)) stepToward(e, ax, az, dt, speedOf(e) * (e.mvKey === "SkirmishRoll" && e.mvAnim > 0 ? 2 : 0.8), 0.05);
    }
    if (e.cd <= 0) { e.cd = u.cd / (e.hasteT > 0 ? 1.4 : 1); doAttack(e, f); }
  } else {
    e.pathT -= dt;
    if (e.pathT <= 0 || !e.path.length) {
      e.pathT = 0.6;
      var tt = f.struct ? -1 : ti(f), st = f.struct ? f.tile : -1;
      var g = bfsFrom(ti(e), function (c) { return f.struct ? adj4(c, st) : c === tt; }, 40);
      if (g < 0) { e.target = null; e.st = "idle"; e.think = 0.5; return; }
      e.path = pathFrom(g);
    }
    if ((e.side === "hero" || e.raid) && e.path.length && doorBlocks(e, e.path[0])) { e.st = "hdoor"; e.job = e.path[0]; e.target = null; return; }
    var csp = speedOf(e) * (e.mvKey === "Charge" && e.mvAnim > 0 ? 1.25 : 1);
    if (e.path.length) moveAlong(e, dt, csp); else stepToward(e, f.x, f.z, dt, csp, range * 0.85);
  }
  e.think -= dt;
  if (e.think <= 0) {
    e.think = 1.2;
    var nf = findFoe(e, 2.5);
    if (nf && nf !== f && !nf.struct && Math.hypot(nf.x - e.x, nf.z - e.z) < d - 1) { e.target = nf; e.path = []; }
  }
}

/* ---------- Scuttlers ---------- */
function storageFor(c) {
  if (room[c] === R_TREAS && live(c) && tgold[c] < tileStore(c) - 0.5) return c;
  if (heartGold < HEART_STORE - 0.5 && adj4(c, heart.tile)) return -2;
  return -1;
}
function hasStorage() { if (heartGold < HEART_STORE - 0.5) return true; for (var n = 0; n < N; n++) if (room[n] === R_TREAS && live(n) && tgold[n] < tileStore(n) - 0.5) return true; return false; }
function findLoose(e) {
  if (!hasStorage()) return false;
  var g = bfsFrom(ti(e), function (c) { return looseGold[c] > 0.5 && (!reserved[c] || reserved[c] === e.id); }, 120);
  if (g < 0) return false;
  e.job = g; reserved[g] = e.id; e.path = pathFrom(g); e.st = "walk"; e.goal = "pickup"; return true;
}
function goDeliver(e) {
  var g = bfsFrom(ti(e), function (c) { return storageFor(c) !== -1; }, 120);
  if (g < 0) {
    if (elapsed - noStoreT > 25) { noStoreT = elapsed; toast("Your Scuttlers have nowhere to put gold. Build a Treasury.", "warn"); }
    return false;
  }
  e.path = pathFrom(g); e.st = "walk"; e.goal = "deliver"; return true;
}
function deposit(e) {
  var s = storageFor(ti(e)), amt = 0;
  if (s === -1) return;
  if (s === -2) { amt = Math.min(e.carry, HEART_STORE - heartGold); heartGold += amt; }
  else { amt = Math.min(e.carry, tileStore(s) - tgold[s]); tgold[s] += amt; decorDirty = true; }
  e.carry -= amt;
  if (amt >= 1) snd("coin", e.x, e.z);
  if (amt >= 1) floater(e.x, 0.9, e.z, "+" + Math.floor(amt), "#f2b544");
}
function findDig(e) {
  var job = -1, carrying = e.carry > 0;
  var g = bfsFrom(ti(e), function (c) {
    var cx = c % W, cy = (c / W) | 0;
    for (var d = 0; d < 4; d++) {
      var x = cx + DIRS[d][0], y = cy + DIRS[d][1];
      if (!inb(x, y)) continue;
      var m = y * W + x, t = tiles[m];
      if (!mark[m] || !impDiggable(t) || rfort[m]) continue;
      if (reserved[m] && reserved[m] !== e.id) continue;
      job = m; return true;
    }
    return false;
  }, 90);
  if (g < 0) return false;
  e.job = job; reserved[job] = e.id; e.path = pathFrom(g); e.st = "walk"; e.goal = "dig"; return true;
}
function findClaim(e) {
  var g = bfsFrom(ti(e), function (c) { return (reserved[c] === 0 || reserved[c] === e.id) && claimable(c); }, 90);
  if (g < 0) return false;
  e.job = g; reserved[g] = e.id; e.path = pathFrom(g); e.st = "walk"; e.goal = "claim"; return true;
}
function impFlee(e) {
  if (!heroNear(ti(e)) || adj4(ti(e), heart.tile)) return false;
  releaseJob(e);
  var g = bfsFrom(ti(e), function (c) { return adj4(c, heart.tile); }, 200);
  if (g < 0) return false;
  e.path = pathFrom(g); e.st = "walk"; e.goal = "flee"; e.think = 3; return true;
}
function freeCells() {
  var c = 0, n, i;
  for (n = 0; n < N; n++) if (room[n] === R_PRISON && live(n) && tiles[n] === T_FLOOR && !cellOwner[n]) c++;
  for (i = 0; i < ents.length; i++) { var e = ents[i]; if (e.ko && !e.dead && e.prison < 0 && e.cell < 0 && !e.held && !(e.glad >= 0)) c--; }
  return c;
}
function findCaptive(e) {
  if (!roomCount[R_PRISON]) return false;
  var g = bfsFrom(ti(e), function (c) { return occK[c] > 0; }, 90);
  if (g < 0) return false;
  var h = entById[occK[g]]; if (!h) return false;
  h.claimBy = e.id; e.grab = h.id; occK[g] = 0;
  e.path = pathFrom(g); e.st = "walk"; e.goal = "grab"; return true;
}
function goJail(e) {
  var h = entById[e.carryHero];
  if (!h || !h.ko) { e.carryHero = 0; return false; }
  if (h.cell < 0 || room[h.cell] !== R_PRISON || !live(h.cell)) {
    if (h.cell >= 0 && cellOwner[h.cell] === h.id) cellOwner[h.cell] = 0;
    var c = bfsFrom(ti(e), function (t) { return room[t] === R_PRISON && live(t) && !cellOwner[t]; }, 160);
    if (c < 0) { dropCaptive(e); return false; }
    h.cell = c; cellOwner[c] = h.id;
  }
  return goTile(e, h.cell, "jail", 160);
}
function fortifiable(m) { return tiles[m] === T_ROCK && !fort[m] && !mark[m] && seen(m) && (!reserved[m]); }
function findFortify(e) {
  var job = -1;
  var g = bfsFrom(ti(e), function (c) {
    if (owner[c] !== ME) return false;
    var cx = c % W, cy = (c / W) | 0;
    for (var d = 0; d < 4; d++) {
      var x = cx + DIRS[d][0], y = cy + DIRS[d][1]; if (!inb(x, y)) continue;
      var m = y * W + x; if (fortifiable(m)) { job = m; return true; }
    }
    return false;
  }, 60);
  if (g < 0) return false;
  e.job = job; reserved[job] = e.id; e.path = pathFrom(g); e.st = "walk"; e.goal = "fort"; return true;
}
function impThink(e) {
  if (impFlee(e)) return;
  if (e.carryHero) { if (goJail(e)) return; }
  else if (e.carry <= 0 && findCaptive(e)) return;
  if (e.carry > 0 && goDeliver(e)) return;
  if (e.carry < POCKET && findLoose(e)) return;
  var claimFirst = e.id % 3 === 0;
  if (claimFirst ? (findClaim(e) || findDig(e)) : (findDig(e) || findClaim(e))) return;
  if (findFortify(e)) return;
  wanderOwned(e); e.think = 0.8 + Math.random();
}
function impArrive(e) {
  var g = e.goal; e.goal = null;
  if (g === "dig") {
    var n = e.job;
    if (n >= 0 && mark[n] && impDiggable(tiles[n]) && adj4(ti(e), n)) { e.st = "dig"; e.heading = Math.atan2(tcx(n) - e.x, tcz(n) - e.z); e.t = 0; return; }
    releaseJob(e);
  } else if (g === "fort") {
    var fn = e.job;
    if (fn >= 0 && tiles[fn] === T_ROCK && !fort[fn] && !mark[fn] && adj4(ti(e), fn)) { e.st = "fortify"; e.t = 0; e.heading = Math.atan2(tcx(fn) - e.x, tcz(fn) - e.z); return; }
    releaseJob(e);
  } else if (g === "claim") {
    if (e.job === ti(e) && claimable(e.job)) { e.st = "claim"; e.t = 0; return; }
    releaseJob(e);
  } else if (g === "deliver") deposit(e);
  else if (g === "pickup") {
    var pn = ti(e);
    if (looseGold[pn] > 0.5) { var tk = Math.min(looseGold[pn], POCKET - e.carry); e.carry += tk; looseGold[pn] -= tk; if (looseGold[pn] < 0.5) looseGold[pn] = 0; decorDirty = true; snd("coin", e.x, e.z); }
    releaseJob(e);
  }
  else if (g === "grab") {
    var h = entById[e.grab]; e.grab = 0;
    if (h && h.ko && !h.carriedBy && h.prison < 0 && Math.hypot(h.x - e.x, h.z - e.z) < 1.2) {
      h.carriedBy = e.id; e.carryHero = h.id;
      if (goJail(e)) return;
    } else if (h) h.claimBy = 0;
  } else if (g === "jail") {
    var hj = entById[e.carryHero];
    if (hj && hj.ko && ti(e) === hj.cell && room[hj.cell] === R_PRISON && live(hj.cell)) {
      hj.prison = hj.cell; hj.carriedBy = 0; hj.claimBy = 0; hj.x = tcx(hj.cell); hj.z = tcz(hj.cell); e.carryHero = 0;
      snd("clank", hj.x, hj.z); floater(hj.x, 0.9, hj.z, "Jailed", "#c8ccd4");
    } else dropCaptive(e);
  }
  e.st = "idle"; e.think = g === "wander" ? e.think : 0.05;
}
function finishImpDig(e, n) {
  var t = tiles[n];
  snd("rockbreak", tcx(n), tcz(n));
  burst(tcx(n), 0.6, tcz(n), 10, t === T_GOLD ? 0xf2b544 : t === T_GEM ? 0xb57cff : 0x6b5a4b, 2);
  var gained = 0;
  if (t === T_GEM) { digP[n] = 0; gained = Math.round(25 * cfg.goldMul); }
  else {
    tiles[n] = T_FLOOR; owner[n] = 0; mark[n] = 0; digP[n] = 0; fort[n] = 0;
    if (t === T_GOLD) gained = Math.round((70 + Math.random() * 40) * cfg.goldMul);
    mapDirty = true;
  }
  if (gained) {
    var room2 = Math.max(0, POCKET - e.carry), take = Math.min(room2, gained);
    e.carry += take;
    if (gained > take) { var dropAt2 = t === T_GEM ? ti(e) : n; looseGold[dropAt2] += gained - take; decorDirty = true; }
  }
  releaseJob(e); e.st = "idle"; e.think = 0; wallDirty = true;
}
function updateImp(e, dt) {
  if (e.stunT > 0) { e.stunT -= dt; return; }
  var rate = (e.slapT > 0 ? 1.6 : 1) * (e.hasteT > 0 ? 1.4 : 1);
  switch (e.st) {
    case "idle":
      e.think -= dt;
      if (e.think <= 0) { e.think = 0.25 + Math.random() * 0.2; impThink(e); }
      break;
    case "walk":
      if (e.goal !== "flee") { e.think -= dt; if (e.think <= 0) { e.think = 0.5; if (impFlee(e)) break; } }
      moveAlong(e, dt, speedOf(e));
      if (!e.path.length) impArrive(e);
      break;
    case "dig":
      var n = e.job;
      if (n < 0 || !mark[n] || !impDiggable(tiles[n])) { releaseJob(e); e.st = "idle"; e.think = 0; break; }
      e.think -= dt; if (e.think <= 0) { e.think = 0.5; if (impFlee(e)) break; }
      digP[n] += dt * rate / (DIG_TIME[tiles[n]] * (fort[n] ? 2 : 1)); wallDirty = true;
      e.t -= dt; if (e.t <= 0) { e.t = 0.18; burst(tcx(n), 0.5, tcz(n), 1, 0x6b5a4b, 1.2); snd("dig", tcx(n), tcz(n)); }
      if (digP[n] >= 1) finishImpDig(e, n);
      break;
    case "claim":
      var c = e.job;
      if (c < 0 || !claimable(c)) { releaseJob(e); e.st = "idle"; e.think = 0.1; break; }
      claimP[c] += dt * rate * cfg.claimMul / (owner[c] === 2 ? 2.6 : 1.2);
      e.t -= dt; if (e.t <= 0) { e.t = 0.25; burst(e.x, 0.15, e.z, 1, 0xff8a3a, 1.5); }
      if (claimP[c] >= 1) {
        owner[c] = ME; claimP[c] = 0; mapDirty = true; snd("claim", tcx(c), tcz(c)); releaseJob(e); e.st = "idle"; e.think = 0;
        burst(tcx(c), 0.1, tcz(c), 6, 0xff7a2f, 1.8);
        if (c === portalTile) toast("The portal is yours. Creatures will come once you have a Den.", "good", portalTile);
      }
      break;
    case "fortify":
      var w = e.job;
      if (w < 0 || tiles[w] !== T_ROCK || fort[w] || mark[w]) { releaseJob(e); e.st = "idle"; e.think = 0.1; break; }
      e.think -= dt; if (e.think <= 0) { e.think = 0.5; if (impFlee(e)) break; }
      claimP[w] += dt * rate / 3;
      e.t -= dt; if (e.t <= 0) { e.t = 0.3; burst(tcx(w), 0.7, tcz(w), 1, 0xd8743a, 1.2); }
      if (claimP[w] >= 1) { claimP[w] = 0; fort[w] = 1; snd("fortify", tcx(w), tcz(w)); wallDirty = true; releaseJob(e); e.st = "idle"; e.think = 0; burst(tcx(w), 0.9, tcz(w), 6, 0xff8a3a, 1.6); }
      break;
    case "fight": e.st = "idle"; break;
  }
}

/* ---------- Creatures ---------- */
function workValid(e) {
  return e.work >= 0 && workRes[e.work] === e.id && live(e.work) && tiles[e.work] === T_FLOOR &&
    room[e.work] === (e.st === "research" || e.goal === "research" ? R_LIB : e.st === "watch" || e.goal === "pit" ? R_PIT : R_TRAIN);
}
function goSleep(e) {
  if (e.bed >= 0 && !(room[e.bed] === R_LAIR && live(e.bed) && bedOwner[e.bed] === e.id)) releaseBed(e);
  if (e.bed < 0) {
    var g = bfsFrom(ti(e), function (c) { return room[c] === R_LAIR && live(c) && !bedOwner[c]; }, 150);
    if (g < 0) return false;
    e.bed = g; bedOwner[g] = e.id;
  }
  return goTile(e, e.bed, "sleep", 150);
}
function goEat(e) {
  var g = bfsFrom(ti(e), function (c) { return room[c] === R_HATCH && live(c); }, 150);
  if (g < 0) return false;
  e.path = pathFrom(g); e.st = "walk"; e.goal = "eat"; return true;
}
function goWork(e, r) {
  var g = bfsFrom(ti(e), function (c) { return room[c] === r && live(c) && (workRes[c] === 0 || workRes[c] === e.id); }, 150);
  if (g < 0) return false;
  releaseWork(e); e.work = g; workRes[g] = e.id;
  e.path = pathFrom(g); e.st = "walk"; e.goal = r === R_LIB ? "research" : "train"; return true;
}
function goLeave(e) {
  if (goTile(e, portalTile, "leave", 200)) return;
  vanish(e);
}
function vanish(e) { burst(e.x, 0.5, e.z, 12, 0xa070ff, 2); var po = nearPortal(e.x, e.z); if (po) { po.u.uPulse.value = Math.max(po.u.uPulse.value, 0.6); shock(po.g.position.x, po.g.position.z, 0xb98cff, 1.1, 0.6); } removeEnt(e); }
function crThink(e) {
  var u = UT[e.type];
  if (e.leaving) { goLeave(e); return; }
  if (e.dazeT > 0) { e.st = "dazed"; e.path = []; return; } /* still out cold from the pit, wherever it was put down */
  var foe = findFoe(e, rally ? 8 : 6.5);
  if (foe) { startFight(e, foe); return; }
  if (rally) {
    if (Math.hypot(rally.x - e.x, rally.z - e.z) > 1.8) { if (goTile(e, rally.tile, "rally", 160)) return; }
    else { e.st = "idle"; e.think = 0.8; return; }
  }
  if (e.reg === false) {
    var hg = bfsFrom(ti(e), function (c) { return passable(c) && Math.hypot(tcx(c) - heart.x, tcz(c) - heart.z) < 2.2; }, 200);
    if (hg >= 0 && Math.hypot(e.x - heart.x, e.z - heart.z) > 2.4) { e.path = pathFrom(hg); e.st = "walk"; e.goal = "register"; return; }
    e.reg = true; e.claimNest = true; voice(e, "happy");
    burst(e.x, 0.8, e.z, 10, 0xff8a3a, 1.5); floater(e.x, 1.1, e.z, "Registered", "#ffb070");
  }
  if (e.claimNest && (e.bed < 0 || !nests[e.bed])) { if (goSleep(e)) { e.goal = "claim"; return; } }
  e.claimNest = false;
  if (e.toPit && !(e.toPit < elapsed)) { e.toPit = 0; if (pitWants(e) && goPit(e)) return; } /* dropped on the pit by hand */
  if (e.tired > 0.8 && goSleep(e)) return;
  if (e.hunger > 0.65 && goEat(e)) return;
  if (e.happy < 0.45 && roomCount[R_TEMPLE] >= MIN_ROOM && goPray(e)) return;
  if (e.happy < 0.3) { if (Math.random() < 0.12) floater(e.x, 1.2, e.z, "Sulking", "#c8b0a0"); wanderOwned(e); e.think = 2 + Math.random() * 2; return; }
  var wk = u.work || [R_TRAIN];
  for (var i = 0; i < wk.length; i++) {
    var r = wk[i];
    if (r === R_LIB && researchIdx >= RESEARCH.length) continue;
    if (r === R_TRAIN && pitWants(e)) { if (goPit(e)) return; continue; }
    if (r === R_TRAIN && (e.level >= TRAIN_CAP || totalGold() < 1)) continue;
    if (goWork(e, r)) return;
  }
  wanderOwned(e); e.think = 1 + Math.random() * 2;
}
function crArrive(e) {
  var g = e.goal, n = ti(e);
  if (g === "register") { e.goal = null; e.st = "idle"; e.think = 0; return; }
  if (g === "claim" && e.bed === n && room[n] === R_LAIR && live(n)) { setNest(n, e); e.claimNest = false; e.goal = null; e.st = "idle"; e.think = 0.6; return; }
  if (g === "sleep" && e.bed === n && room[n] === R_LAIR && live(n)) { setNest(n, e); e.goal = null; e.st = "sleep"; e.t = 9 / tierBonus(n); e.restMul = tierBonus(n); return; }
  if (g === "eat" && room[n] === R_HATCH && live(n)) { e.goal = null; e.st = "eat"; e.t = 3 / tierBonus(n); var pigM = henPig[n] && SC.piglet; e.food = pigM ? 1 : 0; henGone[n] = elapsed + 7; burst(e.x, 0.3, e.z, 10, pigM ? 0xf0a8a0 : 0xf4f0e6, 1.6, -0.1); if (cam.dist <= ZOOM_SND) { ambMul = clamp((ZOOM_SND - cam.dist) / 3, 0.3, 1.4); snd(pigM ? "oink" : "cluck", e.x, e.z); } voice(e, "happy"); return; }
  if (g === "pray" && room[n] === R_TEMPLE && live(n)) { e.goal = null; e.st = "pray"; e.t = 25; e.work = n; workRes[n] = e.id; return; }
  if ((g === "research" || g === "train") && e.work === n && workValid(e)) { e.st = g; e.goal = null; e.think = 0.8; e.t = 3; return; }
  if (g === "pit" && e.work === n && workValid(e)) { e.st = "watch"; e.goal = null; e.think = 0.8; e.t = 0; return; }
  if (g === "leave") { if (n === portalTile || adj4(n, portalTile)) { vanish(e); return; } }
  e.goal = null;
  if (g === "research" || g === "train" || g === "pit") releaseWork(e);
  e.st = "idle"; e.think = (g === "rally" || g === "wander") ? 0.6 + Math.random() * 1.4 : 0.1;
}
function crInterrupt(e) {
  var foe = findFoe(e, e.st === "sleep" ? 3 : 6.5);
  if (foe) { startFight(e, foe); return true; }
  if (e.st === "sleep") return false;
  if (rally || e.leaving || e.tired > 0.85 || e.hunger > 0.75) { releaseWork(e); e.st = "idle"; e.think = 0; return true; }
  return false;
}
function moodTick(e, dt, u) {
  var M = MOOD[e.type]; e.moodWhy = [];
  if (!M) return;
  if (M.likes && roomCount[M.likes] >= MIN_ROOM) { e.happy = Math.min(1, e.happy + dt * 0.0012); e.moodWhy.push("+Likes your " + ROOMS[M.likes].name); }
  else if (M.likes) e.moodWhy.push("Wishes you had " + (/^[AEIOU]/.test(ROOMS[M.likes].name) ? "an " : "a ") + ROOMS[M.likes].name);
  e.dislikeT = (e.dislikeT || 0) - dt;
  if (M.dislikes && e.dislikeT <= 0) {
    e.dislikeT = 1;
    var near = ents.some(function (o) { return o.type === M.dislikes && o.side === CR && !o.dead && !o.held && Math.hypot(o.x - e.x, o.z - e.z) < 3; });
    e.nearDis = near;
    if (near && Math.random() < 0.015 && e.st !== "sleep") floater(e.x, 1.2, e.z, "Grr", "#ff9a7a");
  }
  if (e.nearDis) { e.happy -= dt * 0.004; e.moodWhy.push("-Can't stand the " + UT[M.dislikes].name); }
  if (e.happy < 0.25 && !e.toldSad && !e.leaving) { e.toldSad = true; toast("Your " + u.name + " is very unhappy. " + (e.nearDis ? "It can't stand the " + UT[M.dislikes].name + "." : unmetText(e)) + (roomCount[R_TEMPLE] ? "" : " A Temple would help."), "warn", e); }
  if (e.happy > 0.5) e.toldSad = false;
}
function unmetText(e) { return e.hunger >= 1 ? "It's starving." : e.tired >= 1 ? "It has nowhere to sleep." : "It wants better pay and conditions."; }
function goPray(e) {
  var g = bfsFrom(ti(e), function (c) { return room[c] === R_TEMPLE && live(c) && !workRes[c]; }, 150);
  if (g < 0) return false;
  e.path = pathFrom(g); e.st = "walk"; e.goal = "pray"; return true;
}
function updateCreature(e, dt) {
  var u = UT[e.type];
  e.hunger = Math.min(1, e.hunger + dt / 170);
  e.tired = Math.min(1, e.tired + dt / 230);
  if (owner[ti(e)] === ME && elapsed - e.lastHit > 3) e.hp = Math.min(e.maxhp, e.hp + dt * 2);
  var unmet = (e.hunger >= 1 ? 1 : 0) + (e.tired >= 1 ? 1 : 0);
  if (unmet) e.happy -= dt * 0.004 * unmet; else e.happy = Math.min(1, e.happy + dt * 0.002);
  moodTick(e, dt, u);
  if (u.mends) { e.mendT = (e.mendT || 0) - dt; if (e.mendT <= 0) { e.mendT = 2; ents.forEach(function (o) { if (o.side === CR && !o.dead && !o.held && o !== e && o.hp < o.maxhp && Math.hypot(o.x - e.x, o.z - e.z) < 2.5) { o.hp = Math.min(o.maxhp, o.hp + 6 * lvlMul(e.level)); } }); } }
  if (e.happy <= 0 && !e.leaving) {
    e.leaving = true; releaseWork(e); releaseBed(e); e.st = "idle"; e.think = 0;
    toast("Your " + u.name + " is fed up and leaving the dungeon.", "warn", e);
  }
  if (e.stunT > 0) { e.stunT -= dt; return; }
  switch (e.st) {
    case "idle":
      e.think -= dt;
      if (e.think <= 0) { e.think = 0.5 + Math.random() * 0.4; crThink(e); }
      break;
    case "walk":
      e.think -= dt;
      if (e.think <= 0 && e.goal !== "leave") {
        e.think = 0.7; var f = findFoe(e, rally ? 8 : 6.5);
        if (f) { startFight(e, f); break; }
      }
      moveAlong(e, dt, speedOf(e));
      if (!e.path.length) crArrive(e);
      break;
    case "fight": fightUpdate(e, dt); break;
    case "sleep":
      e.t -= dt; e.tired = Math.max(0, e.tired - dt * (e.restMul || 1) / 6); e.hp = Math.min(e.maxhp, e.hp + dt * 6 * (e.restMul || 1));
      e.think -= dt; if (e.think <= 0) { e.think = 0.8; if (crInterrupt(e)) break; }
      if (e.t <= 0) { e.tired = 0; e.st = "idle"; e.think = 0.2; }
      break;
    case "pray":
      e.t -= dt; e.happy = Math.min(1, e.happy + dt * 0.035 * tierBonus(ti(e))); e.hp = Math.min(e.maxhp, e.hp + dt * 3);
      if (Math.random() < dt * 1.5) burst(e.x, 1.0, e.z, 1, 0xffd890, 0.6, -0.6);
      e.think -= dt; if (e.think <= 0) { e.think = 0.8; if (crInterrupt(e)) { releaseWork(e); break; } }
      if (e.t <= 0 || e.happy >= 0.92) { releaseWork(e); e.st = "idle"; e.think = 0.3; floater(e.x, 1.2, e.z, "Feels better", "#ffd890"); }
      break;
    case "eat":
      e.t -= dt;
      if (e.t <= 0) { e.hunger = 0; e.st = "idle"; e.think = 0.2; burst(e.x, 0.4, e.z, 5, 0xefe8dc, 1.4); }
      break;
    case "research":
      if (!workValid(e) || researchIdx >= RESEARCH.length) { releaseWork(e); e.st = "idle"; e.think = 0; break; }
      researchPts += (u.research || 0.15) * lvlMul(e.level) * dt * cfg.researchMul * tierBonus(e.work); gainXp(e, 0.4 * dt);
      e.t -= dt; if (e.t <= 0) { e.t = 1.2; burst(e.x, 0.9, e.z, 1, 0xc39bff, 0.6, -0.5); }
      e.think -= dt; if (e.think <= 0) { e.think = 0.8; crInterrupt(e); }
      break;
    case "train":
      if (!workValid(e) || e.level >= TRAIN_CAP) { releaseWork(e); e.st = "idle"; e.think = 0; break; }
      gainXp(e, TRAIN_XP * dt * tierBonus(e.work));
      e.thT = (e.thT || 0) - dt;
      if (e.thT <= 0) { e.thT = 0.8 + Math.random() * 0.5; var nd = null, ndd = 1.6; dummies.forEach(function (dm) { var d3 = Math.hypot(dm[0] - e.x, dm[1] - e.z); if (d3 < ndd) { ndd = d3; nd = dm; } }); if (nd) { e.heading = Math.atan2(nd[0] - e.x, nd[1] - e.z); burst(nd[0], 0.5, nd[1], 3, 0xd8b860, 1.2); } e.atkAnim = 0.35; if (cam.dist <= ZOOM_SND) { ambMul = clamp((ZOOM_SND - cam.dist) / 3, 0.3, 1.4); snd("thwack", e.x, e.z); } }
      e.t -= dt;
      if (e.t <= 0) { e.t = 3; if (!spendGold(1)) { releaseWork(e); e.st = "idle"; e.think = 1; break; } }
      e.think -= dt; if (e.think <= 0) { e.think = 0.8; crInterrupt(e); }
      break;
    case "watch": watchTick(e, dt); break;
    case "spar": sparTick(e, dt); break;
    case "dazed":
      e.dazeT -= dt; if (Math.random() < dt * 1.2) burst(e.x, 0.6, e.z, 1, 0xffe08a, 0.5, -0.3);
      if (!(e.dazeT > 0)) { e.dazeT = 0; e.st = "idle"; e.think = 0.2; }
      break;
    default: e.st = "idle";
  }
}

/* ---------- the Proving Pit (levels 7 to 10) ----------
   Creatures at the Training Ground's cap take a seat (goal "pit", state "watch") and are paired off into bouts, one at a time
   in each pit (state "spar"). Blows are real but nobody dies: a creature beaten down to PIT.floor of its health is knocked
   out (state "dazed") and lies there for PIT.daze seconds, then goes to sleep it off. The winner gets most of the XP.
   A captured hero can be lifted out of the Prison and dropped on the pit (e.glad = its tile; it stays e.ko, so nothing else
   fights it): losing kills it, and three wins in a row bring it over to your side.
   bouts[centre tile] = { c, a, b, t, go }; every creature steps its own half, as its own keeper. */
var PIT = { win: 260, lose: 120, watch: 0.6, purse: 15, daze: 20, floor: 0.2, wins: 3 }, bouts = {}, pitLonely = [0, -99, -99], pitStats = { bouts: 0, xp: 0 };
function pitOpen(n) { return n >= 0 && room[n] === R_PIT && live(n) && tiles[n] === T_FLOOR; }
/* the tile the bouts are fought on: the one its centerpiece stands on (rebuildFloors picks it the same way) */
function pitSpot(n) {
  var l = compTiles[roomComp[n]]; if (!l) return -1;
  if (l.pit === undefined) {
    var sx = 0, sz = 0, bd = 1e9; l.forEach(function (t) { sx += tcx(t); sz += tcz(t); }); sx /= l.length; sz /= l.length;
    l.forEach(function (t) { var d = Math.hypot(tcx(t) - sx, tcz(t) - sz); if (d < bd) { bd = d; l.pit = t; } });
  }
  return l.pit;
}
function pitSeat(n) { var c = pitSpot(n); return c >= 0 && Math.hypot(tcx(n) - tcx(c), tcz(n) - tcz(c)) >= (compTiles[roomComp[n]].length >= 16 ? 1.45 : 0.9); }
/* level 10 has nothing left to gain, so it only comes when someone is waiting there without an opponent */
function pitWants(e) { return roomCount[R_PIT] >= MIN_ROOM && e.level >= TRAIN_CAP && e.hp > e.maxhp * 0.7 && !((e.pitCd || 0) > elapsed) && (e.level < 10 || elapsed - pitLonely[K ? KI : 1] < 3); }
function goPit(e) {
  var g = bfsFrom(ti(e), function (c) { return pitOpen(c) && pitSeat(c) && (workRes[c] === 0 || workRes[c] === e.id); }, 150);
  if (g < 0) return false;
  releaseWork(e); e.work = g; workRes[g] = e.id;
  e.path = pathFrom(g); e.st = "walk"; e.goal = "pit"; return true;
}
function boutAt(c) {
  var b = bouts[c]; if (!b) return null;
  if (b.a.bout === b && b.b.bout === b && b.a.st === "spar" && b.b.st === "spar" && !b.a.dead && !b.b.dead && !b.a.held && !b.b.held && pitOpen(c)) return b;
  delete bouts[c]; return null;
}
function pitMatch(c) {
  var L = [], G = null, comp = roomComp[c], i, e;
  for (i = 0; i < ents.length; i++) {
    e = ents[i]; if (e.dead || e.held || roomComp[ti(e)] !== comp) continue;
    if (e.ko && e.glad >= 0 && e.st === "gwait") { if (!G) G = e; } else if (e.side === CR && e.st === "watch" && e.hp > e.maxhp * 0.6) L.push(e);
  }
  L.sort(function (p, q) { return (p.level >= 10) - (q.level >= 10) || q.t - p.t; });
  if (!L.length || L[0].level >= 10) return;
  if (!G && L.length < 2) { if (L[0].t > 5) pitLonely[K ? KI : 1] = elapsed; return; }
  if (!spendGold(PIT.purse)) { if (L[0].t % 12 < 1) floater(tcx(c), 1, tcz(c), "No gold for the purse", "#ffb7a0"); return; }
  var b = bouts[c] = { c: c, a: L[0], b: G || L[1], t: 0, go: false }; pitStats.bouts++;
  [b.a, b.b].forEach(function (o, k) { o.bout = b; o.st = "spar"; o.path = []; o.goal = null; o.ready = false; o.corner = k ? Math.PI : 0; o.cd = 0.4 + Math.random() * 0.6; o.think = 0.5; });
  if (cam.dist <= ZOOM_SND + 4) snd("clank", tcx(c), tcz(c));
}
function boutLeave(e) { e.bout = null; e.sparMv = false; if (e.glad >= 0) { e.st = "gwait"; e.path = []; } else { releaseWork(e); e.path = []; e.st = "idle"; e.think = 0.2; } }
function sparTick(e, dt) {
  var b = e.bout, u = UT[e.type];
  if (!b || boutAt(b.c) !== b) { boutLeave(e); return; }
  var f = b.a === e ? b.b : b.a, cx = tcx(b.c), cz = tcz(b.c);
  if (b.a === e) b.t += dt;
  if (!(e.glad >= 0)) { /* a raid or the War Horn stops the bout */
    e.think -= dt;
    if (e.think <= 0) { e.think = 0.6; var foe = findFoe(e, 6.5); if (foe) { e.bout = null; e.sparMv = false; startFight(e, foe); return; } if (rally || e.leaving) { boutLeave(e); return; } }
  }
  if (b.t > 60 || (!b.go && b.t > 14)) { e.pitCd = elapsed + 10; boutLeave(e); return; }
  if (ti(e) !== b.c && !e.ready) { /* in from its seat */
    if (!e.path.length) { var g = bfsFrom(ti(e), function (t) { return t === b.c; }, 60); if (g < 0) { boutLeave(e); return; } e.path = pathFrom(g); }
    moveAlong(e, dt, speedOf(e)); return;
  }
  e.path = [];
  /* the two circle each other slowly */
  var R = compTiles[roomComp[b.c]].length >= 16 ? 0.52 : 0.42, an = hash(b.c % W, (b.c / W) | 0, 3) * TAU + (b.go ? b.t * 0.3 : 0) + e.corner;
  var px = cx + Math.cos(an) * R - (e.ox || 0), pz = cz + Math.sin(an) * R - (e.oz || 0), pd = Math.hypot(px - e.x, pz - e.z);
  e.sparMv = pd > 0.2; if (pd > 0.02) stepToward(e, px, pz, dt, e.sparMv ? speedOf(e) : 0.5, 0);
  if (!e.sparMv) e.ready = true;
  if (!e.ready || !f.ready) return;
  if (!b.go) { b.go = true; b.t = 0; if (!foreign(b.a) || visNow(b.a)) floater(cx, 1.5, cz, "Fight!", "#ffcf8a"); }
  e.heading = Math.atan2(f.x + (f.ox || 0) - e.x - (e.ox || 0), f.z + (f.oz || 0) - e.z - (e.oz || 0));
  if (e.cd > 0 || e.stunT > 0) return;
  var big = Math.random() < 0.18, dmg = u.dmg * lvlMul(e.level) * (0.8 + Math.random() * 0.4) * (big ? 1.6 : 1);
  e.cd = u.cd * (0.9 + Math.random() * 0.3); if (big) e.abAnim = 1; e.atkAnim = 0.35;
  f.hp -= dmg; f.flash = 0.15; snd("swing", f.x, f.z); if (Math.random() < 0.25) voice(e, "attack"); else if (big) voice(f, "hurt");
  burst(f.x, 0.5, f.z, big ? 8 : 3, u.range > 0 ? u.proj : 0xfff0c0, big ? 2.6 : 1.8);
  if (f.hp <= f.maxhp * (f.glad >= 0 ? 0 : PIT.floor)) boutEnd(b, e, f);
}
function boutEnd(b, w, l) {
  delete bouts[b.c]; w.bout = l.bout = null; w.sparMv = l.sparMv = false;
  var tb = tierBonus(b.c), seen1 = !foreign(w.glad >= 0 ? l : w) || visNow(w);
  var worth = function (me, o) { return clamp(1 + 0.12 * (o.level - me.level), 0.6, 1.6) * (o.glad >= 0 ? 1.25 : 1) * tb; };
  if (!(w.glad >= 0)) {
    var gx = PIT.win * worth(w, l); pitStats.xp += gx; w.hp = Math.min(w.maxhp, w.hp + w.maxhp * 0.2); w.happy = Math.min(1, w.happy + 0.08); w.pitWins = (w.pitWins || 0) + 1;
    releaseWork(w); w.st = "idle"; w.think = 1.6; w.cheer = 1.4; voice(w, "happy"); if (seen1) floater(w.x, 1.3, w.z, "Victory", "#ffd36b"); gainXp(w, gx);
  }
  if (l.glad >= 0) { /* a beaten prisoner dies here: no second capture. It was counted as a kill when it was knocked out */
    l.glad = -1; l.ko = false; l.noCapture = true; l.hp = 0; kills--; if (seen1) floater(l.x, 1, l.z, "Slain in the pit", "#ffb7a0");
  } else {
    var lx = PIT.lose * worth(l, w); pitStats.xp += lx; releaseWork(l); l.hp = Math.max(1, l.maxhp * PIT.floor); l.dazeT = PIT.daze; l.st = "dazed"; l.path = []; l.tired = Math.max(l.tired, 0.85);
    snd("ko", l.x, l.z); if (seen1) floater(l.x, 1, l.z, "Knocked out", "#c8ccd4"); gainXp(l, lx);
  }
  if (w.glad >= 0) {
    w.pitWins = (w.pitWins || 0) + 1; w.st = "gwait"; w.hp = Math.min(w.maxhp, w.hp + w.maxhp * 0.35);
    if (w.pitWins >= PIT.wins) { w.glad = -1; w.pitWins = 0; convertHero(w); }
    else if (seen1) floater(w.x, 1.3, w.z, w.pitWins + " of " + PIT.wins + " wins", "#cfe4ff");
  }
  if (seen1) { shock(tcx(b.c), tcz(b.c), 0xff8a3a, 1.1, 0.6); burst(tcx(b.c), 0.2, tcz(b.c), 12, 0xd8b890, 2); }
  var comp = roomComp[b.c]; ents.forEach(function (o) { if (o.st === "watch" && !o.dead && roomComp[ti(o)] === comp) { o.cheer = 1 + Math.random() * 0.8; o.t = Math.max(o.t, 0); if (Math.random() < 0.5) voice(o, "happy"); } });
}
/* a creature in its seat: finds a bout, or watches one and learns a little */
function watchTick(e, dt) {
  if (!workValid(e) || !pitOpen(e.work)) { releaseWork(e); e.st = "idle"; e.think = 0; return; }
  var c = pitSpot(e.work), b = boutAt(c); e.t += dt;
  e.heading = Math.atan2(tcx(c) - e.x, tcz(c) - e.z);
  if (b) { if (b.go) { gainXp(e, PIT.watch * dt * tierBonus(e.work)); if (!(e.cheer > 0) && Math.random() < dt * 0.12) { e.cheer = 0.7; if (Math.random() < 0.4) voice(e, "happy"); } } }
  else pitMatch(c);
  if (e.st !== "watch") return;
  if (e.t > 45 && !b) { e.pitCd = elapsed + 25; releaseWork(e); e.st = "idle"; e.think = 0.2; return; } /* nobody to fight: do something else for a while */
  e.think -= dt; if (e.think <= 0) { e.think = 0.8; crInterrupt(e); }
}
/* a prisoner in the pit */
function gladTick(e, dt) {
  if (!pitOpen(ti(e))) { e.glad = -1; e.bout = null; escapePrison(e, "pit"); return; }
  if (e.st === "spar") { if (!(e.stunT > 0)) sparTick(e, dt); else e.stunT -= dt; return; }
  e.st = "gwait"; e.hp = Math.min(e.maxhp, e.hp + dt * 1.5);
  var c = pitSpot(ti(e)); if (c >= 0 && c !== ti(e)) e.heading = Math.atan2(tcx(c) - e.x, tcz(c) - e.z);
}
/* prisoners are the only heroes you can lift: into the pit, or back into a cell */
function liftable(e) { return !foreign(e) || (e.ko && !e.dead && !e.held && ((e.prison >= 0 && owner[e.prison] === ME) || (e.glad >= 0 && owner[ti(e)] === ME))); }
function dropPrisoner(e, n) {
  if (pitOpen(n)) { e.prison = e.cell = -1; e.glad = n; e.st = "gwait"; e.koT = 0; toast("The prisoner will fight in your Proving Pit. If it wins " + PIT.wins + " bouts, it joins you.", "good", n); return true; }
  if (room[n] === R_PRISON && live(n) && !cellOwner[n]) { e.prison = e.cell = n; cellOwner[n] = e.id; e.glad = -1; e.st = "ko"; return true; }
  toast("Drop a prisoner on a Proving Pit or in a free Prison cell."); return false;
}

/* ---------- Heroes ---------- */
function lanternNear(e) {
  for (var i = 0; i < ents.length; i++) {
    var o = ents[i]; if (o.dead || o.ko || o.side !== "hero" || !UT[o.type].douse) continue;
    if (Math.hypot(o.x - e.x, o.z - e.z) <= 3) return true;
  }
  return false;
}
function heroThink(e) {
  var foe = findFoe(e, e.guard >= 0 ? 6 : 5);
  if (foe) { startFight(e, foe); return; }
  if (e.guard >= 0) {
    if (ti(e) !== e.guard && goTile(e, e.guard, "post", 60)) return;
    e.st = "idle"; e.think = 1.2; return;
  }
  var g = dijkstra(ti(e), function (c) { return adj4(c, heart.tile); });
  if (g < 0) { wanderOwned(e); e.think = 2; return; }
  e.path = pathFromD(g); e.st = "walk"; e.goal = "raid"; e.pathT = 4;
}


/* Rival keep blueprint, laid out the way a keeper would dig it: a walled 5x5 fire chamber with a door on each side, corridors
   running out from the doors, and rooms 3 to 5 tiles a side set along the corridors, each with one way in and a wall of rock
   between neighbours. Entries: k "H" the fire, "F" floor (r is the room type, 0 for corridor and doorway), "D" a door spot,
   "W" a wall to fortify. core marks the chamber walls (fortified at the start), gate the corridor end facing the rest of the
   map, and order the build stage: the chamber and gate corridor first, then the other corridors, then one room per stage.
   ok(x, y) says whether a tile may be used (not the hero fortress, the portals or anyone else's ground). */
var rbp = null, rfort = rfortA;
var RV_ROOMS = [R_LAIR, R_HATCH, R_TREAS, R_TRAIN, R_LAIR, R_LIB, R_WORK, R_HATCH, R_PRISON, R_TRAIN, R_SHRINE, R_GRAVE, R_TEMPLE, R_LAIR, R_TREAS, R_LIB];
var RV_REACH = 13;
function buildBlueprint(cx, cy, seedN, ok) {
  var rnd = mulberry(seedN >>> 0), m = {}, x, y, d;
  var DS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  function inBox(x, y) { return x >= 2 && y >= 2 && x <= W - 3 && y <= H - 3 && Math.abs(x - cx) <= RV_REACH && Math.abs(y - cy) <= RV_REACH && ok(x, y); }
  function at(x, y) { return m[y * W + x]; }
  function isFloor(o) { return o && o.k !== "W"; }
  function put(x, y, o) { m[y * W + x] = o; }
  /* the fire chamber */
  for (y = -3; y <= 3; y++) for (x = -3; x <= 3; x++) {
    var ring = Math.max(Math.abs(x), Math.abs(y));
    put(cx + x, cy + y, ring === 3 ? { k: "W", core: 1, order: 0 } : { k: x || y ? "F" : "H", r: 0, order: 0 });
  }
  /* the gate faces the middle of the map */
  var mx = W / 2 - cx, my = H / 2 - cy, gateD = 0, bestDot = -1e9;
  DS.forEach(function (v, i) { var dt = v[0] * mx + v[1] * my + rnd() * 0.01; if (dt > bestDot) { bestDot = dt; gateD = i; } });
  var spines = [];
  for (d = 0; d < 4; d++) {
    var v = DS[d], len = 0, cells = [];
    for (var t = 4; t <= RV_REACH; t++) {
      var sx = cx + v[0] * t, sy = cy + v[1] * t;
      if (!inBox(sx, sy)) break;
      cells.push([sx, sy]); len++;
    }
    /* side corridors stop a little short, at random, so the outline is not a perfect cross */
    if (d !== gateD && len > 5) { var cut = Math.floor(rnd() * 3); cells.length -= cut; len -= cut; }
    var door = [cx + v[0] * 3, cy + v[1] * 3];
    if (len < 3) continue;
    put(door[0], door[1], { k: "D", r: 0, order: d === gateD ? 0 : 1 });
    cells.forEach(function (c, ci) { put(c[0], c[1], { k: ci === cells.length - 1 && d === gateD ? "D" : "F", r: 0, order: d === gateD ? 0 : 1, gate: ci === cells.length - 1 && d === gateD ? 1 : 0 }); });
    spines.push({ d: d, v: v, cells: cells });
  }
  /* branch corridors: each side corridor turns both ways at its end, so the keep spreads out and corridors can meet in loops */
  spines.slice().forEach(function (sp) {
    if (sp.d === gateD || sp.cells.length < 4) return;
    var end = sp.cells[sp.cells.length - 1], px = -sp.v[1], py = sp.v[0];
    [-1, 1].forEach(function (side) {
      var cells = [], bv = [px * side, py * side];
      for (var t2 = 1; t2 <= 8; t2++) {
        var nx = end[0] + bv[0] * t2, ny = end[1] + bv[1] * t2, o = at(nx, ny);
        if (o || !inBox(nx, ny)) break;
        if (t2 > 1 && (isFloor(at(nx + sp.v[0], ny + sp.v[1])) || isFloor(at(nx - sp.v[0], ny - sp.v[1])))) break;
        cells.push([nx, ny]);
      }
      if (cells.length < 3) return;
      cells.forEach(function (c) { put(c[0], c[1], { k: "F", r: 0, order: 1 }); });
      spines.push({ d: -1, v: bv, cells: cells });
    });
  });
  /* rooms along both sides of each corridor */
  var rooms = [];
  function fits(rx0, ry0, rw, rh) {
    for (var yy = ry0 - 1; yy <= ry0 + rh; yy++) for (var xx = rx0 - 1; xx <= rx0 + rw; xx++) {
      var inner = xx >= rx0 && xx < rx0 + rw && yy >= ry0 && yy < ry0 + rh;
      if (inner) { if (!inBox(xx, yy) || at(xx, yy)) return false; }
      else if (isFloor(at(xx, yy))) return false;
    }
    return true;
  }
  spines.forEach(function (sp) {
    var v = sp.v, px = -v[1], py = v[0];
    [-1, 1].forEach(function (side) {
      var i = rnd() < 0.5 ? 0 : 1;
      while (i < sp.cells.length - 1) {
        var placed = false;
        for (var tries = 0; tries < 6 && !placed; tries++) {
          var along = 3 + Math.floor(rnd() * 3), deep = 3 + Math.floor(rnd() * 3);
          if (i + along > sp.cells.length) along = sp.cells.length - i;
          if (along < 3) break;
          /* room cells: along the corridor from cell i, and out from it past a one-tile wall */
          var c0 = sp.cells[i], c1 = sp.cells[i + along - 1];
          var ax0 = Math.min(c0[0], c1[0]), ay0 = Math.min(c0[1], c1[1]), ax1 = Math.max(c0[0], c1[0]), ay1 = Math.max(c0[1], c1[1]);
          var ox = px * side, oy = py * side, rx0, ry0, rw, rh;
          if (ox) { rw = deep; rh = ay1 - ay0 + 1; rx0 = ox > 0 ? ax0 + 2 : ax0 - 1 - deep; ry0 = ay0; }
          else { rh = deep; rw = ax1 - ax0 + 1; ry0 = oy > 0 ? ay0 + 2 : ay0 - 1 - deep; rx0 = ax0; }
          if (!fits(rx0, ry0, rw, rh)) continue;
          var mid = sp.cells[i + Math.floor(along / 2)], dx2 = mid[0] + ox, dy2 = mid[1] + oy;
          if (at(dx2, dy2) || !inBox(dx2, dy2)) continue;
          var R = { x0: rx0, y0: ry0, w: rw, h: rh, door: [dx2, dy2], dist: Math.hypot(rx0 + rw / 2 - cx, ry0 + rh / 2 - cy) };
          rooms.push(R);
          for (var yy = ry0; yy < ry0 + rh; yy++) for (var xx = rx0; xx < rx0 + rw; xx++) put(xx, yy, { k: "F", r: -1, order: 99, room: R });
          put(dx2, dy2, { k: "F", r: 0, order: 99, room: R });
          placed = true; i += along + 1;
        }
        if (!placed) i++;
      }
    });
  });
  /* a room straight ahead at the end of each corridor, past one tile of wall */
  spines.forEach(function (sp) {
    if (sp.d === gateD) return;
    var end = sp.cells[sp.cells.length - 1], v = sp.v, dx3 = end[0] + v[0], dy3 = end[1] + v[1];
    if (at(dx3, dy3) || !inBox(dx3, dy3)) return;
    for (var tries = 0; tries < 8; tries++) {
      var deep = 3 + Math.floor(rnd() * 3), wide = 3 + Math.floor(rnd() * 3), off = Math.floor(rnd() * wide), rx0, ry0, rw, rh;
      if (v[0]) { rw = deep; rh = wide; rx0 = v[0] > 0 ? end[0] + 2 : end[0] - 1 - deep; ry0 = end[1] - off; }
      else { rh = deep; rw = wide; ry0 = v[1] > 0 ? end[1] + 2 : end[1] - 1 - deep; rx0 = end[0] - off; }
      if (!fits(rx0, ry0, rw, rh)) continue;
      var R = { x0: rx0, y0: ry0, w: rw, h: rh, dist: Math.hypot(rx0 + rw / 2 - cx, ry0 + rh / 2 - cy) };
      rooms.push(R);
      for (var yy = ry0; yy < ry0 + rh; yy++) for (var xx = rx0; xx < rx0 + rw; xx++) put(xx, yy, { k: "F", r: -1, order: 99, room: R });
      put(dx3, dy3, { k: "F", r: 0, order: 99, room: R });
      break;
    }
  });
  /* room types: nearest the fire first, in the order a keeper needs them */
  rooms.sort(function (a, b) { return a.dist - b.dist; });
  rooms.forEach(function (R, ri) { R.r = RV_ROOMS[ri % RV_ROOMS.length]; R.order = 2 + ri; });
  for (var k in m) { var o = m[k]; if (o.room) { if (o.r === -1) o.r = o.room.r; o.order = o.room.order; delete o.room; } }
  /* trim dead ends: corridor that leads to no room goes back to rock, and a chamber door with nothing behind it becomes wall */
  for (var pass = 0; pass < 40; pass++) {
    var cut = 0;
    for (k in m) {
      var o2 = m[k]; if (!isFloor(o2) || o2.k === "H" || o2.r > 0 || o2.gate) continue;
      var kx = k % W, ky = (k / W) | 0, nb = 0;
      if (Math.max(Math.abs(kx - cx), Math.abs(ky - cy)) <= 2) continue;
      for (d = 0; d < 4; d++) if (isFloor(at(kx + DS[d][0], ky + DS[d][1]))) nb++;
      if (nb <= 1) { if (o2.k === "D" && Math.max(Math.abs(kx - cx), Math.abs(ky - cy)) === 3) m[k] = { k: "W", core: 1, order: 0 }; else delete m[k]; cut++; }
    }
    if (!cut) break;
  }
  /* walls: every unplanned tile touching a floor tile */
  var walls = [];
  for (k in m) {
    if (!isFloor(m[k])) continue;
    var fx = k % W, fy = (k / W) | 0;
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
      var wx = fx + dx, wy = fy + dy;
      if (wx < 1 || wy < 1 || wx > W - 2 || wy > H - 2 || at(wx, wy) || !ok(wx, wy)) continue;
      walls.push([wx, wy, m[k].order]);
    }
  }
  walls.forEach(function (w) { var o = at(w[0], w[1]); if (!o) put(w[0], w[1], { k: "W", order: w[2] }); else if (o.k === "W" && w[2] < o.order) o.order = w[2]; });
  return m;
}
/* Save and restore the blueprint, so a continued game keeps the same plan. */
function packBp() { if (!rbp) return null; var a = []; for (var k in rbp) { var o = rbp[k]; a.push([+k, "HFDW".indexOf(o.k), o.r || 0, o.order || 0, (o.core ? 1 : 0) | (o.gate ? 2 : 0)]); } return a; }
function unpackBp(a) { if (!a || !a.length) return null; var m = {}; a.forEach(function (e) { m[e[0]] = { k: "HFDW".charAt(e[1]), r: e[2], order: e[3], core: e[4] & 1, gate: (e[4] & 2) >> 1 }; }); return m; }
/* At run time (an old save with no plan) the plan avoids ground that is already someone else's. */
function rivalBpLive() {
  var hx = rheart.tile % W, hy = (rheart.tile / W) | 0;
  return buildBlueprint(hx, hy, rheart.tile * 7919 + 17, function (x, y) {
    var n = y * W + x;
    if (tiles[n] === T_BED || tiles[n] === T_HWALL || owner[n] === 1 || owner[n] === 2) return false;
    if (struct[n] && struct[n] !== S_RHEART) return false;
    if (rportalTile >= 0 && Math.max(Math.abs(x - rportalTile % W), Math.abs(y - ((rportalTile / W) | 0))) <= 2) return false;
    return true;
  });
}
/* ---------- Rival keeper ---------- */
var rivalRingMat = new THREE.MeshBasicMaterial({ color: 0x3ad6c8, transparent: true, opacity: 0.75, depthWrite: false });
function spawnRival(type, x, z, lvl, side) {
  var e = spawnUnit(type, x, z, lvl);
  e.side = side; e.reg = true; e.raid = false;
  scene.remove(e.bar); e.bar = makeBar(side);
  if (side === "rcr") {
    for (var n = 0; n < N; n++) if (owner[n] === 3 && room[n] === R_LAIR && complete(n) && !bedOwner[n]) { bedOwner[n] = e.id; e.bed = n; break; }
  }
  return e;
}
function rivalSpot() {
  var hx = rheart.tile % W, hy = (rheart.tile / W) | 0, opts = [];
  for (var d = 0; d < 8; d++) { var dx = [1, -1, 0, 0, 1, 1, -1, -1][d], dy = [0, 0, 1, -1, 1, -1, 1, -1][d], m = (hy + dy) * W + hx + dx; if (passable(m)) opts.push(m); }
  return opts.length ? opts[Math.floor(Math.random() * opts.length)] : rheart.tile;
}
function rivalInit() {
  rv = null;
  if (!rheart) return;
  rv = { gold: cfg.rvGold || 1200, planT: 1, impT: 0, crT: 12, atkT: cfg.rvFirst || 420, warned: false, goldT: 10, age: 0, wave: 0, lost: 0 };
  for (var i = 0; i < 4; i++) { var c = rivalSpot(); spawnRival("scuttler", tcx(c), tcz(c), 1, "rimp"); }
}
function rivalCount(side, raid) { var c = 0; for (var i = 0; i < ents.length; i++) { var e = ents[i]; if (!e.dead && e.side === side && (raid === undefined || !!e.raid === raid)) c++; } return c; }
function rivalPlan() {
  if (!rbp) rbp = rivalBpLive();
  if (rv.stage === undefined) rv.stage = 1;
  var n, k, b, terr = 0, gate = -1, pend = 0, unbuilt = 0;
  for (n = 0; n < N; n++) if (owner[n] === 3 && tiles[n] === T_FLOOR) terr++;
  for (k in rbp) {
    n = +k; b = rbp[k];
    var due = (b.order || 0) <= rv.stage;
    if (due && (b.k === "F" || b.k === "D") && (tiles[n] === T_ROCK || tiles[n] === T_GOLD) && !fort[n]) { rmark[n] = 1; pend++; }
    if (due && (b.k === "F" || b.k === "D") && tiles[n] === T_FLOOR && owner[n] !== 3 && !occP[n] && !occH[n]) pend++;
    if (b.k === "D" && b.gate && tiles[n] === T_FLOOR) gate = n;
    if (b.k === "F" && b.r > 0 && owner[n] === 3 && tiles[n] === T_FLOOR && !room[n]) { if (rv.gold >= 60) { room[n] = b.r; rv.gold -= 10; mapDirty = true; } else unbuilt++; }
    if (b.k === "D" && owner[n] === 3 && tiles[n] === T_FLOOR && !trap[n] && rv.age > 90 && rv.gold >= 200 && !occP[n] && !occH[n]) {
      trap[n] = 3; doorHp[n] = 420; rv.gold -= 150; rebuildTrapList(); decorDirty = true; burst(tcx(n), 0.4, tcz(n), 8, 0x3ad6c8, 1.5);
    }
  }
  if (gate >= 0 && rportalTile >= 0 && owner[rportalTile] !== 3 && !rv.portalPath) {
    rv.portalPath = true;
    var hx0 = rheart.tile % W, hy0 = (rheart.tile / W) | 0, x0 = gate % W + Math.sign(gate % W - hx0), y0 = ((gate / W) | 0) + Math.sign(((gate / W) | 0) - hy0), px = rportalTile % W, py = (rportalTile / W) | 0, gd = 0;
    while ((x0 !== px || y0 !== py) && gd++ < 80) { n = y0 * W + x0; if (!rbp[n] && (tiles[n] === T_ROCK || tiles[n] === T_GOLD) && !fort[n]) rmark[n] = 1; if (y0 !== py && Math.abs(y0 - py) >= Math.abs(x0 - px)) y0 += y0 < py ? 1 : -1; else x0 += x0 < px ? 1 : -1; }
  }
  if (rportalTile >= 0 && owner[rportalTile] !== 3) rv.portalPath = rv.portalPath && rv.age % 60 > 3;
  /* the next stage (another corridor or room) once this one is dug out and claimed */
  if (!pend && rv.age > rv.stage * 15) rv.stage++;
  rv.unbuilt = unbuilt;
  rv.goldT -= 3;
  if (gate >= 0 && rv.goldT <= 0) {
    rv.goldT = 50;
    var hx = rheart.tile % W, hy = (rheart.tile / W) | 0, gx = gate % W, gy = (gate / W) | 0, ox = gx + Math.sign(gx - hx), oy = gy + Math.sign(gy - hy), best = -1, bd = 22;
    for (n = 0; n < N; n++) if (tiles[n] === T_GOLD && !rmark[n] && !rbp[n]) { var dd = Math.hypot(n % W - ox, ((n / W) | 0) - oy); if (dd < bd) { bd = dd; best = n; } }
    if (best >= 0) {
      var tx = best % W, ty = (best / W) | 0, x = ox, y = oy, guard = 0;
      while ((x !== tx || y !== ty) && guard++ < 80) { n = y * W + x; if (!rbp[n] && (tiles[n] === T_ROCK || tiles[n] === T_GOLD) && !fort[n]) rmark[n] = 1; if (x !== tx) x += x < tx ? 1 : -1; else y += y < ty ? 1 : -1; }
      if (!rbp[best]) rmark[best] = 1;
    }
  }
  return terr;
}
function rivalTick(dt) {
  rv.age += dt; rv.gold += dt * (cfg.rvIncome || 1.5);
  rv.planT -= dt;
  if (rv.planT <= 0) { rv.planT = 3; rv.terr = rivalPlan(); }
  rv.impT -= dt;
  if (rv.impT <= 0 && rv.gold >= 320 && rivalCount("rimp") < Math.min(7, 3 + Math.floor((rv.terr || 0) / 25))) { rv.impT = 20; rv.gold -= 120; var c = rivalSpot(); spawnRival("scuttler", tcx(c), tcz(c), 1, "rimp"); }
  rv.crT -= dt;
  if (rv.crT <= 0) {
    rv.crT = cfg.rvSpawn || 40;
    var free = 0; for (var n = 0; n < N; n++) if (owner[n] === 3 && room[n] === R_LAIR && complete(n) && !bedOwner[n]) free++;
    var rpOk = rportalTile >= 0 && owner[rportalTile] === 3;
    if (rportalTile >= 0 && !rpOk) free = 0;
    /* rooms come first: with room tiles still to furnish, it keeps enough back to do so */
    if (free > 0 && rv.gold >= (rv.unbuilt ? 100 + Math.min(200, rv.unbuilt * 10) : 100) && rivalCount("rcr") < (cfg.rvCap || 12)) {
      var pool = ["gnarl", "gnarl", "cinderwisp", "mothwitch", "bonewarden", "bonewarden", "cindermonk"]; if (rv.age > 300) pool.push("gravewight"); if (rv.age > 400) pool.push("ashdrake");
      var c2 = rpOk ? rportalTile : rivalSpot(), e = spawnRival(pool[Math.floor(Math.random() * pool.length)], tcx(c2), tcz(c2), (cfg.rvLvl || 1) + Math.floor(rv.age / 300), "rcr");
      rv.gold -= 100; burst(e.x, 0.6, e.z, 10, 0x3ad6c8, 2); if (rpOk) { e.reg = false; e.think = 0; if (seen(rportalTile)) pulsePortal(rportalFx); }
    }
  }
  var threat = false;
  for (var i = 0; i < ents.length; i++) { var o = ents[i]; if (!o.dead && teamOf(o) !== "R" && Math.hypot(o.x - rheart.x, o.z - rheart.z) < 6) { threat = true; break; } }
  if (!threat) rheart.hp = Math.min(rheart.maxhp, rheart.hp + 3 * dt);
  else {
    for (i = 0; i < ents.length; i++) { var d = ents[i]; if (d.side === "rcr" && d.raid && !d.dead && rivalCount("rcr", false) === 0) { d.raid = false; d.st = "idle"; d.think = 0; } }
  }
  rv.atkT -= dt;
  if (!rv.warned && rv.atkT <= 20) { rv.warned = true; if (rivalCount("rcr", false) >= 2) toast("The rival keeper is gathering an army.", "warn"); }
  if (rv.atkT <= 0) {
    rv.atkT = cfg.rvInterval || 260; rv.warned = false;
    var home = ents.filter(function (e) { return !e.dead && e.side === "rcr" && !e.raid && !e.held; });
    if (home.length >= 2) {
      var send = Math.min(home.length - (home.length >= 4 ? 1 : 0), 3 + rv.wave * 2);
      for (i = 0; i < send; i++) { var r = home[i]; r.raid = true; r.st = "idle"; r.think = 0; r.path = []; r.goal = null; }
      rv.wave++; snd("horn"); toast("The rival keeper sends " + send + " creatures against you!", "warn");
    }
  }
}
/* ---------- Rival keeper bot ----------
   In Rival and Both games the rival is a second keeper (K[2], owner 3) that plays by exactly the player's rules: gold only
   from what its Scuttlers mine into its fire and Treasury, rooms at their full price and only once researched, ember for
   spells, payday, creatures only through a claimed portal when it has beds and the rooms they want, Scuttlers only from
   Summon, and traps and doors only with a Workshop. botTick plays it the way a person would, one round of decisions every
   couple of seconds, using the player's own actions: dig marks, painting rooms (buildTile), placing traps and doors
   (placeTrap) and casting spells (castSpell). Its layout is the plan from buildBlueprint (rbp). It runs as keeper 2, so
   ME, CR, IMP, mark, heart (its fire), rheart (the player's fire), gold and research are all its own. */
var BOT = null, BOT1 = null, pbp = null, duelEx = null, duelVis = null; /* BOT1 and pbp: keeper 1's bot and plan, in the AI duel */
var BOT_MIN = {}; BOT_MIN[R_LAIR] = 9; BOT_MIN[R_HATCH] = 6; BOT_MIN[R_LIB] = 6; BOT_MIN[R_TRAIN] = 9; BOT_MIN[R_TREAS] = 4; BOT_MIN[R_WORK] = 4; BOT_MIN[R_PRISON] = 4; BOT_MIN[R_GRAVE] = 6; BOT_MIN[R_TEMPLE] = 6; BOT_MIN[R_SHRINE] = 4; BOT_MIN[R_PIT] = 9;
var BOT_WANT = {}; BOT_WANT[R_LAIR] = 12; BOT_WANT[R_HATCH] = 9; BOT_WANT[R_LIB] = 9; BOT_WANT[R_TREAS] = 9; BOT_WANT[R_TRAIN] = 9; BOT_WANT[R_WORK] = 6; BOT_WANT[R_PIT] = 9;
var BOT_RESEARCH = { 5: "train", 6: "shrine", 7: "prison", 8: "workshop", 11: "graveyard", 12: "temple", 13: "pit" };
/* a new game: hand the rival's base to keeper 2 with the player's starting rules, and start the bot */
function botStart() {
  var bp = rbp; kInit(); rbp = bp;
  var b = K[2];
  b.unlocked = {}; (cfg.botUnlock || []).forEach(function (id) { b.unlocked[id] = 1; }); /* its own research, not the player's upgrades */
  b.researchIdx = 0; while (b.researchIdx < RESEARCH.length && b.unlocked[RESEARCH[b.researchIdx].id]) b.researchIdx++;
  b.HEART_STORE = Math.max(1500, cfg.botGold || 1500); b.heartGold = cfg.botGold || 1500; b.mana = 250; b.maxMana = 500;
  rheart.maxhp = rheart.hp = defaultCfg().heartHp;
  botInit(); LOCALK = 1; useK(1); recount();
}
function botInit() {
  var sk = cfg.botSkill || 1;
  BOT = { skill: sk, t: 3, atkT: Math.round((cfg.duel ? 840 : 520) / sk), wave: 0, portalT: 0, goldT: 0, tunT: 0, types: {}, defT: 0 };
}
/* the plan's rooms, nearest the fire first; each has its tiles and its doorway */
function botSlots() {
  var done = {}, slots = [], hx = heart.tile % W, hy = (heart.tile / W) | 0, D4 = [1, -1, W, -W];
  for (var k in rbp) {
    var b = rbp[k]; if (b.k !== "F" || !(b.r > 0) || done[k]) continue;
    var q = [+k], tl = [], door = -1, dist = 1e9; done[k] = 1;
    while (q.length) {
      var n = q.pop(); tl.push(n); dist = Math.min(dist, Math.hypot(n % W - hx, ((n / W) | 0) - hy));
      for (var d = 0; d < 4; d++) { var m = n + D4[d], bm = rbp[m]; if (!bm) continue; if (bm.k === "F" && bm.r > 0) { if (!done[m]) { done[m] = 1; q.push(m); } } else if (bm.k === "F" || bm.k === "D") door = m; }
    }
    slots.push({ t: tl, door: door, dist: dist, key: Math.min.apply(null, tl) });
  }
  slots.sort(function (a, b) { return a.dist - b.dist; });
  return slots;
}
function botOwned(n) { return tiles[n] === T_FLOOR && owner[n] === ME; }
/* rock and gold it can dig through (a gem seam never runs out, so a tunnel cannot pass it) */
function botDiggable(n) { var t = tiles[n]; return (t === T_ROCK || t === T_GOLD) && !rfortA[n]; }
/* mark rock on a tunnel from its territory to the nearest goal tile: a breadth-first search through floor and diggable
   rock, the way a player drags the dig tool along a route */
var botPrev = new Int32Array(N), botQ = new Int32Array(N);
function botTunnel(goal, maxLen, avoidPlan) {
  botPrev.fill(-2); var h = 0, t = 0;
  for (var n = 0; n < N; n++) if (botOwned(n)) { botPrev[n] = -1; botQ[t++] = n; }
  while (h < t) {
    var c = botQ[h++];
    if (goal(c)) {
      var cnt = 0;
      for (var p = c; p >= 0 && botPrev[p] !== -1; p = botPrev[p]) if ((botDiggable(p) || (p === c && tiles[p] === T_GEM)) && !mark[p]) { mark[p] = 1; cnt++; }
      if (cnt) wallDirty = true; return c;
    }
    var cx = c % W, cy = (c / W) | 0;
    for (var d = 0; d < 4; d++) {
      var nx = cx + DIRS[d][0], ny = cy + DIRS[d][1]; if (nx < 1 || ny < 1 || nx > W - 2 || ny > H - 2) continue;
      var m = ny * W + nx; if (botPrev[m] !== -2) continue;
      var ok = (tiles[m] === T_FLOOR && !struct[m]) || botDiggable(m) || goal(m);
      if (!ok) continue;
      if (avoidPlan && rbp && rbp[m] && rbp[m].k !== "F" && rbp[m].k !== "D" && !goal(m) && !botWallOk(m)) continue; /* keep tunnels out of the planned walls */
      botPrev[m] = c; botQ[t++] = m;
    }
  }
  return -1;
}
/* a plan wall it may break through for a tunnel or a gold seam: not the fire chamber's, and not one that walls a room */
function botWallOk(m) {
  var b = rbp && rbp[m]; if (!b || b.k !== "W") return false; if (b.core) return false;
  for (var d = 0; d < 4; d++) { var q = rbp[m + [1, -1, W, -W][d]]; if (q && q.r > 0) return false; }
  return true;
}
function botFront(n) { for (var d = 0; d < 4; d++) { var m = n + [1, -1, W, -W][d]; if (tiles[m] === T_FLOOR) return true; } return false; }
function botMarkPlan(list) { var c = 0; list.forEach(function (n) { if (botDiggable(n) && !mark[n]) { mark[n] = 1; c++; } }); if (c) wallDirty = true; return c; }
/* the corridor from a room's doorway back to the fire chamber, through the plan's corridors */
function botCorridor(from) {
  var prev = {}, q = [from], h = 0, hx = heart.tile % W, hy = (heart.tile / W) | 0; prev[from] = -1;
  while (h < q.length) {
    var c = q[h++];
    if (Math.max(Math.abs(c % W - hx), Math.abs(((c / W) | 0) - hy)) <= 2) { var out = []; for (var p = c; p >= 0; p = prev[p]) out.push(p); return out; }
    [1, -1, W, -W].forEach(function (dd) { var m = c + dd, b = rbp[m]; if (prev[m] === undefined && b && (b.k === "D" || (b.k === "F" && !(b.r > 0)))) { prev[m] = c; q.push(m); } });
  }
  return [];
}
function botWages() { var w = 0; ents.forEach(function (c) { if (!c.dead && c.side === CR) w += wageOf(c); }); return w; }
function botTick(dt) {
  if (!BOT || !heart || heart.hp <= 0) return;
  BOT.atkT -= dt; BOT.t -= dt; BOT.defT -= dt;
  if (BOT.t > 0) return;
  BOT.t = 2.2 / BOT.skill;
  if (!rbp) rbp = rivalBpLive();
  if (!BOT.slots) {
    BOT.slots = botSlots();
    /* rooms already standing in a slot (a game carried over from the old rival) keep their type */
    BOT.slots.forEach(function (sl) { if (BOT.types[sl.key]) return; for (var j = 0; j < sl.t.length; j++) { var q = sl.t[j]; if (room[q] && owner[q] === ME) { BOT.types[sl.key] = room[q]; return; } } });
  }
  var t0 = tool, p0 = paint;
  tool = "hand"; paint = { on: false, last: -1, mode: 1, warned: true, built: 0 };
  try { botThink(); } finally { tool = t0; paint = p0; }
}
function botThink() {
  var gold = totalGold(), cap = goldCap(), reserve = botWages() + 60, crs = countSide(CR), imps = countSide(IMP);
  var hx = heart.tile % W, hy = (heart.tile / W) | 0, n, k, i;
  /* 1. defend: foes near the fire or on its floor get the War Horn (and Ember Lash once it has it) */
  var foe = null, fd = 1e9, foes = 0;
  for (i = 0; i < ents.length; i++) {
    var e = ents[i]; if (e.dead || e.ko || e.held || !foreign(e)) continue;
    var d0 = Math.hypot(e.x - heart.x, e.z - heart.z), on = owner[ti(e)] === ME;
    if (d0 < 9 || (on && d0 < 16)) { foes++; if (d0 < fd) { fd = d0; foe = e; } }
  }
  if (foe) {
    /* the banner is out on an attack but the fire is in danger: call the army home, as a player would */
    var away = rally && Math.hypot(rally.x - heart.x, rally.z - heart.z) > 10 && foes >= 2;
    if ((!rally || away) && crs > 0 && BOT.defT <= 0 && mana >= SPELLS.rally.cost() && passable(ti(foe))) {
      castSpell("rally", ti(foe)); BOT.defT = 30;
      if (away && cfg.duel) duelCaption((ME === 1 ? "The ember keeper" : "The teal keeper") + " calls its army home to defend its fire!");
    }
    else if (unlocked.lash && foes >= 2 && mana >= SPELLS.lash.cost() + 40 && passable(ti(foe))) castSpell("lash", ti(foe));
  }
  /* 2. more Scuttlers as the dungeon grows */
  var wantImps = clamp(4 + Math.floor(ownedCount / 35), 4, 10);
  if (imps < wantImps && mana >= SPELLS.summon.cost() + 20) {
    for (var tr = 0; tr < 12; tr++) { n = (hy + Math.floor(Math.random() * 5) - 2) * W + hx + Math.floor(Math.random() * 5) - 2; if (passable(n) && owner[n] === ME) { castSpell("summon", n); break; } }
  }
  /* 3. the fire chamber and the gate corridor first */
  if (!BOT.core) { var core = []; for (k in rbp) if (rbp[k].order === 0 && rbp[k].k !== "W" && rbp[k].k !== "H") core.push(+k); botMarkPlan(core); BOT.core = 1; }
  /* 4. a tunnel to the portal until it is claimed: no creatures come before that */
  BOT.portalT -= 1;
  if (portalTile >= 0 && owner[portalTile] !== ME && BOT.portalT <= 0) { BOT.portalT = 8; botTunnel(function (c) { return c === portalTile; }, 200, true); }
  var portalOpen = portalTile >= 0 && owner[portalTile] === ME;
  /* 5. rooms, one at a time: finish painting the room in hand, then dig out the next one it needs */
  var cur = null;
  for (i = 0; i < BOT.slots.length; i++) {
    var s = BOT.slots[i], ty = BOT.types[s.key]; if (!ty) continue;
    var left = 0, built = 0;
    for (var j = 0; j < s.t.length; j++) if (room[s.t[j]] === ty && owner[s.t[j]] === ME) built++;
    /* a room starts at a working size; the rest of its slot is only painted once gold is plentiful */
    var extra = built >= (BOT_WANT[ty] || 6), keep = reserve + (extra ? 600 : 0);
    for (j = 0; j < s.t.length; j++) {
      n = s.t[j];
      if (room[n] === ty && owner[n] === ME) continue;
      left++;
      if (botOwned(n) && !room[n] && !struct[n] && gold - roomCost(ty) >= keep && (!extra || built < s.t.length)) { buildTile(n, ty, false); gold = totalGold(); built++; extra = built >= (BOT_WANT[ty] || 6); keep = reserve + (extra ? 600 : 0); }
    }
    if (left) { if (!cur && !extra) cur = s; botMarkPlan(s.t.concat([s.door])); }
  }
  if (paint.built) { paint.built = 0; recount(); }
  if (!cur) {
    var need = botNextRoom(crs, gold, cap, portalOpen);
    if (need) {
      var best = null, big = null;
      BOT.slots.forEach(function (s) { if (BOT.types[s.key]) return; if (s.t.length >= (BOT_MIN[need] || 4) && !best) best = s; if (!big || s.t.length > big.t.length) big = s; });
      var pick = best || big;
      if (pick) { BOT.types[pick.key] = need; botMarkPlan(pick.t.concat([pick.door]).concat(botCorridor(pick.door))); }
      /* the plan is full: once its research is done and three of its creatures are past what training can teach, its Library has no more use, so it is sold and becomes its Proving Pit */
      else if (roomUnlocked(R_PIT) && researchIdx >= RESEARCH.length && !roomTotal[R_PIT] && gold > 1300 && ents.filter(function (e) { return e.side === CR && !e.dead && e.level >= TRAIN_CAP; }).length >= 3) {
        var spare = BOT.slots.filter(function (s) { return BOT.types[s.key] === R_LIB && s.t.length >= BOT_MIN[R_PIT]; })[0];
        if (spare) { spare.t.forEach(function (n) { if (room[n] && owner[n] === ME) sellTile(n, false); }); BOT.types[spare.key] = R_PIT; }
      }
    }
  }
  /* 6. gold: keep a few seam tiles marked while there is room to store it */
  BOT.goldT -= 1;
  if (gold < cap - 150 && BOT.goldT <= 0) {
    BOT.goldT = 2; var marked = 0;
    for (n = 0; n < N; n++) if (mark[n] && (tiles[n] === T_GOLD || tiles[n] === T_GEM) && botFront(n)) marked++;
    if (marked < 6) {
      var gOk = function (c) { return (tiles[c] === T_GOLD || tiles[c] === T_GEM) && !mark[c] && seen(c) && !rfortA[c] && (!(rbp[c] && rbp[c].k === "W") || botWallOk(c)); };
      var g = botTunnel(gOk, 120, true);
      /* no gold in sight: dig out into rock it has not seen yet, the way a player explores for seams */
      if (g < 0 && marked === 0 && (BOT.expT = (BOT.expT || 0) - 1) <= 0) { BOT.expT = 4; botTunnel(function (c) { return !seen(c) && botDiggable(c) && !(rbp[c] && rbp[c].k === "W" && !botWallOk(c)); }, 120, true); }
      if (g >= 0) { var seam = [g], qq = [g], h2 = 0; while (h2 < qq.length && seam.length < 8) { var c2 = qq[h2++]; [1, -1, W, -W].forEach(function (dd) { var m = c2 + dd; if (seam.length < 8 && gOk(m) && seam.indexOf(m) < 0) { seam.push(m); qq.push(m); } }); } botMarkPlan(seam); }
    }
  }
  /* 7. doors on the plan's door spots, then flame vents in its corridors, once a Workshop works */
  if (roomCount[R_WORK] && trapTiles.filter(function (t) { return owner[t] === ME; }).length < trapCap()) {
    var spot = -1, kind = 3;
    for (k in rbp) { n = +k; if (rbp[k].k === "D" && botOwned(n) && !trap[n] && !room[n] && !occR[n] && !occH[n]) { spot = n; break; } }
    if (spot < 0 && gold > reserve + 400) { kind = 1; for (k in rbp) { n = +k; var bb = rbp[k]; if (bb.k === "F" && !(bb.r > 0) && bb.order <= 1 && botOwned(n) && !trap[n] && !room[n] && Math.max(Math.abs(n % W - hx), Math.abs(((n / W) | 0) - hy)) >= 5 && hash(n % W, (n / W) | 0, 77) < 0.25) { spot = n; break; } } }
    if (spot >= 0 && gold - TRAPS[kind].cost >= reserve) placeTrap(spot, kind, false);
  }
  /* a beaten attack falls back: under 40% of the army it set out with, the War Horn calls the rest home */
  if (BOT.atkArmy && rally && Math.hypot(rally.x - heart.x, rally.z - heart.z) > 10) {
    var left2 = 0; ents.forEach(function (c) { if (!c.dead && c.side === CR && !c.held && c.hp > c.maxhp * 0.3) left2++; });
    if (left2 < BOT.atkArmy * 0.4 && mana >= SPELLS.rally.cost()) {
      var home = -1; for (var hd = 0; hd < 8 && home < 0; hd++) { var hc = heart.tile + [1, -1, W, -W, W + 1, W - 1, -W + 1, -W - 1][hd]; if (passable(hc)) home = hc; }
      if (home >= 0) { castSpell("rally", home); BOT.atkArmy = 0; if (cfg.duel) duelCaption((ME === 1 ? "The ember keeper" : "The teal keeper") + "'s attack is broken. It calls the survivors home."); }
    }
  } else if (!rally) BOT.atkArmy = 0;
  /* 8. attack: once it has an army, tunnel towards the player and sound the War Horn on their ground */
  if (BOT.atkT <= 0 && !rally && rheart && rheart.hp > 0) {
    var army = 0; ents.forEach(function (c) { if (!c.dead && c.side === CR && !c.held && c.hp > c.maxhp * 0.6) army++; });
    var needArmy = cfg.duel ? Math.min(16, 9 + 2 * BOT.wave) : Math.min(10, 4 + BOT.wave);
    if (army >= needArmy) {
      var start = -1; for (var dd2 = 0; dd2 < 24 && start < 0; dd2++) { var c3 = heart.tile + [1, -1, W, -W, W + 1, W - 1, -W + 1, -W - 1][dd2 % 8] * (1 + (dd2 >> 3)); if (passable(c3) && owner[c3] === ME) start = c3; }
      var tgt = start >= 0 ? bfsFrom(start, function (c) { return Math.hypot(tcx(c) - rheart.x, tcz(c) - rheart.z) < 2.6; }, 400) : -1;
      if (tgt < 0 && start >= 0) tgt = bfsFrom(start, function (c) { return owner[c] === OTH; }, 400);
      if (tgt >= 0 && mana >= SPELLS.rally.cost()) {
        castSpell("rally", tgt); BOT.wave++; BOT.atkT = Math.round(240 / BOT.skill); BOT.atkArmy = army;
        var k0 = KI; useK(1); snd("horn"); if (cfg.duel) duelCaption((k0 === 1 ? "The ember keeper" : "The teal keeper") + " sounds its War Horn and attacks!"); else toast("The rival keeper sounds its War Horn. Its creatures are coming for you!", "warn"); useK(k0);
      } else if (tgt < 0) {
        BOT.tunT -= 1; if (BOT.tunT <= 0) { BOT.tunT = 10; botTunnel(function (c) { return owner[c] === OTH && tiles[c] === T_FLOOR; }, 300, true); }
      }
    }
  }
}
/* the next room it wants, in the order a keeper needs them, and only rooms it has researched */
function botNextRoom(crs, gold, cap, portalOpen) {
  var big = {}; BOT.slots.forEach(function (sl) { big[sl.key] = sl.t.length; });
  var tot = function (r) { var c = 0; for (var key in BOT.types) if (BOT.types[key] === r && (big[key] || 0) >= (BOT_MIN[r] || 4)) c++; return c; }; /* a slot too small for the room does not count */
  var beds = roomTotal[R_LAIR] || 0;
  if (!tot(R_LAIR)) return R_LAIR;
  if (!tot(R_HATCH)) return R_HATCH;
  if (!tot(R_TREAS) && (gold > cap * 0.6 || elapsed > 240)) return R_TREAS;
  if (!tot(R_LIB) && !tot(R_PIT)) return R_LIB;
  if (portalOpen && crs >= beds - 1) return R_LAIR;
  if (roomUnlocked(R_WORK) && !tot(R_WORK)) return R_WORK;
  for (var r in BOT_RESEARCH) { r = +r; if (roomUnlocked(r) && !tot(r) && (r !== R_PRISON || crs >= 3) && (r !== R_PIT || crs >= 6)) return r; }
  if (gold > cap * 0.75) return R_TREAS;
  if (crs >= 8 && tot(R_HATCH) < 2) return R_HATCH;
  if (crs >= 6 && tot(R_TRAIN) < 2 && roomUnlocked(R_TRAIN)) return R_TRAIN;
  if (tot(R_LIB) < 2 && researchIdx < RESEARCH.length) return R_LIB;
  return 0;
}
function rivalDug(n) { return !(tiles[n] === T_ROCK || tiles[n] === T_GOLD) || fort[n]; }
function updateRImp(e, dt) {
  if (e.stunT > 0) { e.stunT -= dt; return; }
  var n, m;
  switch (e.st) {
    case "idle":
      e.think -= dt; if (e.think > 0) break; e.think = 0.4 + Math.random() * 0.3;
      if (e.rjob >= 0 && rres[e.rjob] === e.id) rres[e.rjob] = 0; e.rjob = -1;
      var tgt = -1;
      var g = bfsFrom(ti(e), function (c) {
        var cx = c % W, cy = (c / W) | 0;
        for (var d = 0; d < 4; d++) { var nx = cx + DIRS[d][0], ny = cy + DIRS[d][1]; if (!inb(nx, ny)) continue; var k = ny * W + nx; if (rmark[k] && !rivalDug(k) && (!rres[k] || rres[k] === e.id)) { tgt = k; return true; } }
        return false;
      }, 40);
      if (g >= 0) { e.rjob = tgt; rres[tgt] = e.id; e.path = pathFrom(g); e.st = "walk"; e.goal = "rdig"; break; }
      if (rbp) {
        g = bfsFrom(ti(e), function (c) {
          if (owner[c] !== 3) return false;
          var cx = c % W, cy = (c / W) | 0;
          for (var d = 0; d < 4; d++) { var nx = cx + DIRS[d][0], ny = cy + DIRS[d][1]; if (!inb(nx, ny)) continue; var k = ny * W + nx, bb = rbp[k]; if (bb && bb.k === "W" && (tiles[k] === T_ROCK || tiles[k] === T_GOLD) && !fort[k] && (!rres[k] || rres[k] === e.id)) { tgt = k; return true; } }
          return false;
        }, 40);
        if (g >= 0) { e.rjob = tgt; rres[tgt] = e.id; e.path = pathFrom(g); e.st = "walk"; e.goal = "rfort"; break; }
      }
      g = bfsFrom(ti(e), function (c) {
        if (owner[c] === 3 || owner[c] === 2 || (struct[c] && struct[c] !== S_RPORTAL) || occP[c] || occH[c] || (rres[c] && rres[c] !== e.id)) return false;
        var cx = c % W, cy = (c / W) | 0;
        for (var d = 0; d < 4; d++) { var nx = cx + DIRS[d][0], ny = cy + DIRS[d][1]; if (inb(nx, ny) && owner[ny * W + nx] === 3 && tiles[ny * W + nx] === T_FLOOR) return true; }
        return false;
      }, 40);
      if (g >= 0) { e.rjob = g; rres[g] = e.id; e.path = pathFrom(g); e.st = "walk"; e.goal = "rclaim"; break; }
      var x = Math.floor(e.x), y = Math.floor(e.z), opts = [];
      for (var d2 = 0; d2 < 4; d2++) { var k2 = (y + DIRS[d2][1]) * W + x + DIRS[d2][0]; if (inb(x + DIRS[d2][0], y + DIRS[d2][1]) && passable(k2) && owner[k2] === 3) opts.push(k2); }
      if (opts.length) { e.path = [opts[Math.floor(Math.random() * opts.length)]]; e.st = "walk"; e.goal = "rwander"; }
      e.think = 1 + Math.random();
      break;
    case "walk":
      moveAlong(e, dt, speedOf(e));
      if (!e.path.length) { e.st = e.goal === "rdig" ? "rdig" : e.goal === "rclaim" ? "rclaim" : e.goal === "rfort" ? "rfort" : "idle"; e.t = 0; e.goal = null; }
      break;
    case "rdig":
      m = e.rjob;
      if (m < 0 || rivalDug(m) || !adj4(ti(e), m)) { e.st = "idle"; e.think = 0; break; }
      e.heading = Math.atan2(tcx(m) - e.x, tcz(m) - e.z);
      digP[m] += dt / (tiles[m] === T_GOLD ? 3 : 2.2); wallDirty = true;
      e.t -= dt; if (e.t <= 0) { e.t = 0.35; e.atkAnim = 0.3; burst(tcx(m), 0.5, tcz(m), 1, 0x8a7a6a, 1.2); }
      if (digP[m] >= 1) {
        if (tiles[m] === T_GOLD) rv.gold += 120;
        tiles[m] = T_FLOOR; owner[m] = 0; mark[m] = 0; rmark[m] = 0; digP[m] = 0; rres[m] = 0; mapDirty = true;
        burst(tcx(m), 0.6, tcz(m), 8, 0x8a7a6a, 2); e.st = "idle"; e.think = 0;
      }
      break;
    case "rfort":
      m = e.rjob;
      if (m < 0 || fort[m] || !(tiles[m] === T_ROCK || tiles[m] === T_GOLD) || !adj4(ti(e), m)) { e.st = "idle"; e.think = 0; break; }
      e.heading = Math.atan2(tcx(m) - e.x, tcz(m) - e.z);
      e.t += dt; if (Math.random() < dt * 3) { e.atkAnim = 0.3; burst(tcx(m), 0.6, tcz(m), 1, 0x3ad6c8, 1); }
      if (e.t >= 2.5) { if (tiles[m] === T_GOLD) tiles[m] = T_ROCK; fort[m] = 1; rfort[m] = 1; rres[m] = 0; wallDirty = true; mapDirty = true; e.st = "idle"; e.think = 0; }
      break;
    case "rclaim":
      n = ti(e);
      if (n !== e.rjob || owner[n] === 3 || occP[n] || occH[n]) { e.st = "idle"; e.think = 0; break; }
      e.t += dt; e.atkAnim = Math.max(e.atkAnim, Math.sin(e.t * 8) > 0.9 ? 0.2 : 0);
      if (e.t >= (owner[n] === 1 ? 3.5 : 1.4)) {
        if (owner[n] === 1) { room[n] = 0; tgold[n] = 0; }
        owner[n] = 3; rres[n] = 0; mapDirty = true; burst(e.x, 0.1, e.z, 6, 0x3ad6c8, 0.8, -1); e.st = "idle"; e.think = 0;
      }
      break;
    case "fight": fightUpdate(e, dt); break;
    default: e.st = "idle";
  }
}
function updateRCr(e, dt) {
  if (e.raid) { updateHero(e, dt); return; }
  if (e.stunT > 0) { e.stunT -= dt; return; }
  var f;
  switch (e.st) {
    case "idle":
      e.think -= dt; if (e.think > 0) break; e.think = 0.8 + Math.random() * 1.2;
      f = findFoe(e, 6.5); if (f) { startFight(e, f); break; }
      if (e.reg === false) {
        if (Math.hypot(e.x - rheart.x, e.z - rheart.z) < 1.8) { e.reg = true; burst(e.x, 0.8, e.z, 8, 0x3ad6c8, 1.4); }
        else { var rg = bfsFrom(ti(e), function (c) { return adj4(c, rheart.tile) || (passable(c) && Math.hypot(tcx(c) - rheart.x, tcz(c) - rheart.z) < 1.6); }, 300); if (rg >= 0) { e.path = pathFrom(rg); e.st = "walk"; e.goal = "rreg"; break; } e.reg = true; }
      }
      if (e.bed >= 0 && !nests[e.bed] && goTile(e, e.bed, "rsleep", 80)) break;
      if (e.bed >= 0 && Math.random() < 0.3 && ti(e) !== e.bed && goTile(e, e.bed, "rsleep", 60)) break;
      if (e.bed >= 0 && ti(e) === e.bed && Math.random() < 0.4) { e.st = "sleep"; e.t = 6 + Math.random() * 6; setNest(e.bed, e); break; }
      var hx = rheart.tile % W, hy = (rheart.tile / W) | 0;
      for (var tries = 0; tries < 8; tries++) { var c = (hy + Math.floor(Math.random() * 11) - 5) * W + hx + Math.floor(Math.random() * 11) - 5; if (c >= 0 && c < N && passable(c) && owner[c] === 3 && goTile(e, c, "rwander", 30)) break; }
      break;
    case "walk":
      e.think -= dt;
      if (e.think <= 0) { e.think = 0.7; f = findFoe(e, 6.5); if (f) { startFight(e, f); break; } }
      moveAlong(e, dt, speedOf(e));
      if (!e.path.length) {
        if (e.goal === "rreg") { e.reg = true; burst(e.x, 0.8, e.z, 8, 0x3ad6c8, 1.4); e.st = "idle"; e.think = 0.2; }
        else if (e.goal === "rsleep" && ti(e) === e.bed) { setNest(e.bed, e); e.st = "sleep"; e.t = 8 + Math.random() * 6; }
        else { e.st = "idle"; e.think = 0.5; }
        e.goal = null;
      }
      break;
    case "fight":
      if (e.target && !e.target.struct && Math.hypot(e.x - rheart.x, e.z - rheart.z) > 14) { e.target = null; e.st = "idle"; e.think = 0; break; }
      fightUpdate(e, dt); break;
    case "sleep":
      e.t -= dt; e.hp = Math.min(e.maxhp, e.hp + dt * 5);
      e.think -= dt; if (e.think <= 0) { e.think = 0.8; f = findFoe(e, 3); if (f) { startFight(e, f); break; } }
      if (e.t <= 0) { e.st = "idle"; e.think = 0.5; }
      break;
    default: e.st = "idle";
  }
}
function updateHero(e, dt) {
  var u = UT[e.type], n = ti(e);
  if (e.mvAnim > 0) e.mvAnim -= dt;
  if (e.reloadT > 0 && (e.reloadT -= dt) <= 0) heroMove(e, "Reload", 0.8, 0);
  if (!e.cried && e.side === "hero") {
    e.cried = true;
    /* a Dawn Paladin's war cry on arrival quickens the heroes around him; a Chantress praises the light */
    if (e.type === "paladin" && heroMove(e, "WarCry", 1.4, 0)) {
      ents.forEach(function (o) { if (!o.dead && o.side === "hero" && Math.hypot(o.x - e.x, o.z - e.z) <= 4) o.hasteT = Math.max(o.hasteT || 0, 6); });
      burst(e.x, 1, e.z, 14, 0xfff2b0, 1.8); if (!foreign(e) || visNow(e)) floater(e.x, 1.8, e.z, "War cry", "#ffe7a0");
    } else if (e.type === "chantress") heroMove(e, "PraiseLight", 1.2, 0);
  }
  if (owner[n] === ME && e.side === "hero") {
    if (u.douse && struct[n] !== S_HEART && !shrineProtected(n)) {
      douseP[n] += dt;
      if (douseP[n] > 0.7) { if (!(e.abAnim > 0)) e.abAnim = 1.2; owner[n] = 0; douseP[n] = 0; claimP[n] = 0; mapDirty = true; burst(e.x, 0.1, e.z, 6, 0x9fb7c8, 0.8, -1); }
    } else if (!u.douse && !lanternNear(e)) {
      e.hp -= 2.5 * dt * cfg.burnMul;
      if (Math.random() < dt * 3) burst(e.x, 0.3, e.z, 1, 0xff7a2f, 1.2, -1);
    }
  }
  if (u.heals) {
    e.healCd -= dt;
    if (e.healCd <= 0) {
      e.healCd = 3; var healed = false;
      /* Sun ward: a badly hurt hero nearby takes half damage for a few seconds */
      var wd = null;
      for (var wi = 0; wi < ents.length; wi++) { var wo = ents[wi]; if (!wo.dead && !wo.ko && wo.side === "hero" && !(wo.guardT > 0) && wo.hp < wo.maxhp * 0.45 && Math.hypot(wo.x - e.x, wo.z - e.z) <= 3.2) { wd = wo; break; } }
      if (wd && heroMove(e, "SunWard", 1.2, 14)) { wd.guardT = 3; burst(wd.x, 0.8, wd.z, 8, 0xfff2b0, 1.2); }
      for (var i = 0; i < ents.length; i++) {
        var o = ents[i];
        if (o.dead || o.ko || o.side !== "hero" || o.hp >= o.maxhp) continue;
        if (Math.hypot(o.x - e.x, o.z - e.z) <= 3.2) { o.hp = Math.min(o.maxhp, o.hp + 18); burst(o.x, 0.8, o.z, 3, 0xfff2b0, 1, -1); healed = true; }
      }
      if (healed) { e.atkAnim = 0.35; e.hlAnim = 1.1; }
    }
  }
  if (e.stunT > 0) { e.stunT -= dt; return; }
  switch (e.st) {
    case "idle":
      e.think -= dt;
      if (e.think <= 0) { e.think = 0.5 + Math.random() * 0.3; heroThink(e); }
      break;
    case "walk":
      e.think -= dt;
      if (e.think <= 0) { e.think = 0.6; var f = findFoe(e, e.guard >= 0 ? 6 : 5); if (f) { startFight(e, f); break; } }
      if (e.goal === "raid") { e.pathT -= dt; if (e.pathT <= 0) { heroThink(e); break; } }
      if (e.path.length && doorBlocks(e, e.path[0])) { e.st = "hdoor"; e.job = e.path[0]; break; }
      var nx = e.path[0];
      if (nx !== undefined && !passable(nx)) {
        if (heroDiggable(tiles[nx])) { e.st = "hdig"; e.job = nx; e.t = 0; break; }
        e.path = [];
      }
      moveAlong(e, dt, speedOf(e));
      if (!e.path.length) {
        var g = e.goal; e.goal = null;
        if (g === "raid" && adj4(ti(e), heart.tile)) { startFight(e, heart); break; }
        e.st = "idle"; e.think = 0.2;
      }
      break;
    case "hdig":
      var m = e.job;
      if (passable(m)) { e.st = "walk"; break; }
      if (!heroDiggable(tiles[m])) { e.st = "idle"; e.think = 0; break; }
      e.heading = Math.atan2(tcx(m) - e.x, tcz(m) - e.z);
      digP[m] += dt / (fort[m] ? 16 : 3.2); wallDirty = true;
      if (fort[m] && !e.toldFort) { e.toldFort = true; if (owner[ti(e)] !== ME || Math.random() < 0.3) toast(e.side === "hero" ? "Heroes are battering at your fortified walls." : "The rival's army is battering at your fortified walls.", "warn", m); }
      e.t -= dt; if (e.t <= 0) { e.t = 0.25; e.atkAnim = 0.3; burst(tcx(m), 0.5, tcz(m), 1, 0x8a7a6a, 1.2); }
      e.think -= dt;
      if (e.think <= 0) { e.think = 0.6; var hf = findFoe(e, 4); if (hf) { startFight(e, hf); break; } }
      if (digP[m] >= 1) {
        if (tiles[m] === T_GOLD && e.side === OCR && rv) rv.gold += 60;
        tiles[m] = T_FLOOR; owner[m] = 0; mark[m] = 0; digP[m] = 0; fort[m] = 0; mapDirty = true;
        burst(tcx(m), 0.6, tcz(m), 8, 0x8a7a6a, 2);
        e.st = "walk";
      }
      break;
    case "hdoor":
      var dn = e.job;
      if (dn < 0 || doorHp[dn] <= 0) { e.st = "walk"; break; }
      e.heading = Math.atan2(tcx(dn) - e.x, tcz(dn) - e.z);
      e.think -= dt;
      if (e.think <= 0) { e.think = 0.6; var df = findFoe(e, 2.5); if (df) { startFight(e, df); break; } }
      if (e.cd <= 0) {
        e.cd = u.cd; e.atkAnim = 0.35; snd("door", tcx(dn), tcz(dn)); doorHp[dn] -= u.dmg * lvlMul(e.level); decorDirty = true; burst(tcx(dn), 0.6, tcz(dn), 3, 0x9aa0a8, 1.4);
        if (doorHp[dn] <= 0) { doorHp[dn] = 0; trap[dn] = 0; rebuildTrapList(); if (owner[dn] === ME) toast(e.side === "hero" ? "Heroes smashed through an Iron Door." : "The rival army smashed through an Iron Door.", "warn", dn); e.st = "walk"; }
      }
      break;
    case "fight": fightUpdate(e, dt); break;
    default: e.st = "idle";
  }
}

/* ---------- possession ---------- */
var possessed = null, pAttack = false, joyV = { x: 0, y: 0 }, joyPtr = null;
function isPoss(e) { return e === possessed || (NET.gposs && e === NET.gposs); } /* possessed by this page's keeper or, on the host, by the guest */
function startPossess(e) {
  if (!e || foreign(e) || e.held || e.dead || e.ko) return;
  if (mana < 20) { toast("Not enough ember to possess."); return; }
  if (NET.role === "guest") { netCmd({ k: "poss", id: e.netId }); return; } /* the host runs it and answers with a "poss" effect */
  if (e === NET.gposs) { toast("Your friend is possessing that one."); return; }
  if (possessed) stopPossess();
  mana -= 20; possessed = e; if (tut) tut.possessed = true;
  possTake(e); possUi(e);
}
/* the creature leaves its job and waits for its keeper's hands */
function possTake(e) { releaseJob(e); releaseWork(e); dropCaptive(e); e.path = []; e.st = "possessed"; e.target = null; e.goal = null; e.stunT = 0; }
function possUi(e) {
  cam.distT = 5.5; cam.pitchT = 0.62; setTool("hand");
  document.body.classList.add("possessing");
  cam.yaw = cam.yawT = Math.atan2(-Math.sin(e.heading || 0), -Math.cos(e.heading || 0)); fpLock();
  $("possessHud").hidden = false; $("phName").textContent = UT[e.type].name + " (level " + e.level + ")";
  $("phHelp").textContent = lastType === "touch" ? "Joystick to move, Attack to strike or dig, drag to look" : "WASD to move, mouse to look, click to strike or dig, V to change the view, Esc to leave";
  var touch = lastType === "touch"; $("joy").hidden = !touch; $("phAttack").hidden = !touch;
  snd("magic", e.x, e.z); burst(e.x, 0.8, e.z, 14, 0xb98cff, 2);
}
function stopPossess() {
  if (NET.gpu) { gStopPossess(); return; } /* host: running the guest's possession */
  if (!possessed) return;
  var e = possessed; possessed = null;
  if (NET.role === "guest") netCmd({ k: "unposs" });
  else if (!e.dead) { e.st = "idle"; e.think = 0; e.pmove = false; }
  possUiOff();
}
/* host: the guest's possession ends (they left it, it fell, the ember ran out or it was picked up) */
function gStopPossess() {
  var e = NET.gposs; if (!e) return;
  NET.gposs = null; NET.gin = null;
  if (!e.dead) { e.st = "idle"; e.think = 0; e.pmove = false; }
  if (NET.fx.length < 140) NET.fx.push(["po", 0]);
}
/* host: one step of the guest's possessed creature, with the guest's last input in place of this page's */
function gPossUpdate(e, dt) {
  var g = NET.gin || { x: 0, y: 0, yaw: cam.yaw, a: 0 }, k0 = keys, j0 = { x: joyV.x, y: joyV.y }, y0 = cam.yaw, a0 = pAttack, p0 = possessed;
  keys = {}; joyV.x = g.x; joyV.y = g.y; cam.yaw = g.yaw; pAttack = !!g.a; g.a = 0; possessed = e; NET.gpu = true;
  try { possessUpdate(e, dt); } finally { NET.gpu = false; possessed = p0; keys = k0; joyV.x = j0.x; joyV.y = j0.y; cam.yaw = y0; pAttack = a0; }
}
function possUiOff() { fpUnlock();
  cam.distT = 15; cam.pitchT = 0.92;
  document.body.classList.remove("possessing");
  $("possessHud").hidden = true; $("joy").hidden = true; $("phAttack").hidden = true;
  joyV.x = joyV.y = 0; joyPtr = null;
}
function possessUpdate(e, dt) {
  mana -= 1.5 * dt;
  if (mana <= 0) { mana = 0; stopPossess(); toast("Your ember ran out and the possession broke."); return; }
  var ix = 0, iy = 0;
  if (kbHeld("panUp") || keys.ArrowUp) iy += 1; if (kbHeld("panDown") || keys.ArrowDown) iy -= 1;
  if (kbHeld("panRight") || keys.ArrowRight) ix += 1; if (kbHeld("panLeft") || keys.ArrowLeft) ix -= 1;
  ix += joyV.x; iy += joyV.y;
  var len = Math.hypot(ix, iy); e.pmove = len > 0.15;
  if (e.pmove) {
    if (len > 1) { ix /= len; iy /= len; }
    var fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), rx = -fz, rz = fx;
    var vx = fx * iy + rx * ix, vz = fz * iy + rz * ix, sp = speedOf(e) * 1.1 * dt;
    e.heading = Math.atan2(vx, vz);
    var nx = e.x + vx * sp, nz = e.z + vz * sp, m = 0.22;
    function free(px, pz) { return inb(Math.floor(px), Math.floor(pz)) && passable(Math.floor(pz) * W + Math.floor(px)); }
    if (free(nx + Math.sign(vx) * m, e.z)) e.x = nx;
    if (free(e.x, nz + Math.sign(vz) * m)) e.z = nz;
  }
  if (e === possessed && !NET.gpu && fpOn()) e.heading = Math.atan2(-Math.sin(cam.yaw), -Math.cos(cam.yaw)); /* it faces where you look */
  if (pAttack) {
    pAttack = false;
    if (e.cd > 0) return;
    var u = UT[e.type], range = (u.range || 0) > 0 ? u.range : 1.25, best = null, bs = -1e9;
    var hx = Math.sin(e.heading), hz = Math.cos(e.heading);
    ents.forEach(function (o) {
      if (o.dead || o.ko || !foreign(o) || o.struct) return;
      var dx = o.x - e.x, dz = o.z - e.z, d = Math.hypot(dx, dz); if (d > range) return;
      var facing = d > 0.01 ? (dx * hx + dz * hz) / d : 1; if (facing < 0.2 && d > 0.7) return;
      var sc = facing * 2 - d; if (sc > bs) { bs = sc; best = o; }
    });
    if (!best && altar && altar.hp > 0 && Math.hypot(altar.x - e.x, altar.z - e.z) <= 1.6) best = altar;
    e.cd = u.cd * 0.85;
    if (best) { if (!best.struct) e.heading = Math.atan2(best.x - e.x, best.z - e.z); doAttack(e, best); return; }
    var tx = Math.floor(e.x + hx * 0.75), tz = Math.floor(e.z + hz * 0.75);
    e.atkAnim = 0.35; snd("swing", e.x, e.z);
    if (!inb(tx, tz)) return;
    var n = tz * W + tx, t = tiles[n];
    if (t === T_ROCK || t === T_GOLD) {
      digP[n] += fort[n] ? 0.12 : 0.34; wallDirty = true; snd("dig", tcx(n), tcz(n)); burst(tcx(n), 0.6, tcz(n), 4, 0x6b5a4b, 1.6);
      if (digP[n] >= 1) {
        tiles[n] = T_FLOOR; owner[n] = 0; mark[n] = 0; digP[n] = 0; fort[n] = 0; mapDirty = true; snd("rockbreak", tcx(n), tcz(n));
        if (t === T_GOLD) { var got = addGoldAny(Math.round(80 * cfg.goldMul)); if (got) floater(tcx(n), 0.9, tcz(n), "+" + got, "#f2b544"); }
      }
    }
  }
}

/* ---------- prisoners and traps ---------- */
var toldCapture = false;
function tryCapture(e) {
  if (e.side !== "hero" || e.ko || e.noCapture || e.type === "paladin") return false;
  if (owner[ti(e)] !== ME || freeCells() <= 0) return false;
  e.ko = true; e.hp = 1; e.koT = 0; e.st = "ko"; e.path = []; e.target = null; e.guard = -1; e.convert = 0; e.cell = -1; e.prison = -1;
  kills++; snd("ko", e.x, e.z); floater(e.x, 1, e.z, "Knocked out", "#c8ccd4");
  if (!toldCapture) { toldCapture = true; toast("A hero is down. Your Scuttlers will drag it to the Prison.", "good", e); }
  return true;
}
function escapePrison(e, from) {
  if (e.prison >= 0 && cellOwner[e.prison] === e.id) cellOwner[e.prison] = 0;
  e.prison = -1; e.cell = -1; e.ko = false; e.hp = e.maxhp * 0.3; e.st = "idle"; e.think = 0; e.noCapture = true;
  toast("A " + UT[e.type].name + " broke out of your " + (from === "pit" ? "Proving Pit" : "Prison") + ".", "warn", e);
}
function convertHero(e) {
  if (e.prison >= 0 && cellOwner[e.prison] === e.id) cellOwner[e.prison] = 0;
  e.prison = -1; e.cell = -1; e.ko = false; e.side = CR; e.converted = true; e.guard = -1;
  e.hp = e.maxhp * 0.6; e.happy = 0.75; e.hunger = 0.2; e.tired = 0.2; e.st = "idle"; e.think = 0.5;
  markConverted(e);
  burst(e.x, 0.6, e.z, 14, 0xff7a2f, 2);
  toast("A captured " + UT[e.type].name + " has turned to your side.", "good", e);
}
function markConverted(e) {
  if (e.bar) scene.remove(e.bar);
  e.bar = makeBar(CR);
  P(e.mesh, gTorus, bas(0xff7a2f, true), 0.32, 0.32, 0.32, 0, 0.04, 0, Math.PI / 2);
}
function updateKo(e, dt) {
  if (e.glad >= 0) { gladTick(e, dt); return; }
  if (e.carriedBy) {
    var c = entById[e.carriedBy];
    if (!c || c.dead || c.held || c.carryHero !== e.id) e.carriedBy = 0;
    else { e.x = c.x; e.z = c.z; return; }
  }
  if (e.prison >= 0) {
    var n = e.prison;
    if (room[n] !== R_PRISON || !live(n)) { escapePrison(e); return; }
    e.convert += dt * tierBonus(n) / 45; e.hp = Math.min(e.maxhp, e.hp + dt * 2);
    if (e.convert >= 1) convertHero(e);
    return;
  }
  e.koT += dt;
  if (e.koT > 40) { e.ko = false; e.noCapture = true; e.hp = 0; if (e.cell >= 0 && cellOwner[e.cell] === e.id) cellOwner[e.cell] = 0; e.cell = -1; kills--; }
}
function heroesNear(x, z, r) {
  return ents.filter(function (h) { return (K ? foreign(h) : h.side === "hero") && !h.dead && !h.ko && Math.hypot(h.x - x, h.z - z) <= r; });
}
function updateTraps(dt, noCd) {
  var i, n;
  if (!noCd) for (i = 0; i < trapTiles.length; i++) { n = trapTiles[i]; if (trapCd[n] > 0) trapCd[n] -= dt; }
  for (i = 0; i < ents.length; i++) {
    var h = ents[i]; if (h.dead || h.ko || (K ? !foreign(h) : h.side !== "hero")) continue;
    n = ti(h); var t = trap[n];
    if (K && owner[n] !== ME) continue; /* versus: a keeper's traps fire on that keeper's foes */
    if (t === 1 && trapCd[n] <= 0 && owner[n] === ME) {
      snd("vent", tcx(n), tcz(n)); trapCd[n] = 2.5; beam(tcx(n), tcz(n), 0xff7a2f, 0.32); burst(tcx(n), 0.2, tcz(n), 8, 0xffa040, 2.5);
      heroesNear(tcx(n), tcz(n), 0.9).forEach(function (o) { hit(null, o, 35); });
    } else if (t === 2) {
      trap[n] = 0; rebuildTrapList(); decorDirty = true; snd("boom", tcx(n), tcz(n));
      beam(tcx(n), tcz(n), 0xff5a1a, 1.0); burst(tcx(n), 0.3, tcz(n), 20, 0xff8a2a, 3.5);
      heroesNear(tcx(n), tcz(n), 1.6).forEach(function (o) { hit(null, o, 120); });
    }
  }
}
function placeTrap(n, k, first) {
  var T = TRAPS[k];
  if (!roomCount[R_WORK]) { if (first) toast("Build a Workshop first. Each Workshop tile supports 2 traps."); return; }
  if (tiles[n] !== T_FLOOR || owner[n] !== ME || room[n] || struct[n] || trap[n]) { if (first) toast("Traps go on open ember floor, away from rooms."); return; }
  if (trapTiles.filter(function (t) { return owner[t] === ME; }).length >= trapCap()) { if (first || !paint.warned) { paint.warned = true; toast("Your Workshop supports " + trapCap() + " traps. Build more Workshop tiles."); } return; }
  if (!spendGold(T.cost)) { if (!paint.warned) { paint.warned = true; toast("A " + T.name + " costs " + T.cost + " gold."); } return; }
  trap[n] = k; trapCd[n] = 0; if (k === 3) doorHp[n] = 320;
  rebuildTrapList(); decorDirty = true; burst(tcx(n), 0.2, tcz(n), 6, 0xf2b544, 1.5);
}

/* ---------- world events ---------- */
function launchRaid() {
  snd("horn");
  waveNo++; raidWarned = false; raidT = cfg.raidInterval;
  var n = clamp(2 + waveNo + cfg.raidSize, 1, 12), lvl = clamp(1 + Math.floor((waveNo - 1) / 2) + cfg.raidLvl, 1, 10);
  for (var i = 0; i < n; i++) { var ty = PARTY[i % PARTY.length]; if (cfg.partyLantern && i % 2 === 1) ty = "lantern"; pending.push({ type: ty, level: lvl }); }
  toast("Raid " + waveNo + ": " + n + " heroes march out of the gate.", "warn", gateTile);
}
function spawnGarrison() {
  var FX = fortX(), pt = symTile(31 + FX, 8);
  spawnUnit("paladin", tcx(pt), tcz(pt), Math.max(1, cfg.garrisonLvl - 2), pt);
  [[28, 4, "fletcher"], [34, 4, "fletcher"], [28, 10, "sunblade"], [34, 10, "sunblade"], [31, 11, "lantern"], [30, 9, "chantress"], [31, 13, "sunblade"]].forEach(function (p) {
    var t = symTile(p[0] + FX, p[1]); spawnUnit(p[2], tcx(t), tcz(t), Math.max(1, cfg.garrisonLvl), t);
  });
}
function attract() {
  if (cfg.showcase) return; /* the showcase keeps its set of creatures */
  if (owner[portalTile] !== ME) return;
  var crs = countSide(CR), cap = Math.min(roomCount[R_LAIR], 36);
  if (crs >= cap) {
    if (cap === 0 && !hintLair) { hintLair = true; toast("The portal is open. Build a Den so creatures have somewhere to sleep."); }
    return;
  }
  var pool = [], tw = 0;
  CR_TYPES.forEach(function (t) { if (UT[t].req()) { pool.push(t); tw += UT[t].weight; } });
  if (!pool.length) return;
  var r = Math.random() * tw, pick = pool[0];
  for (var i = 0; i < pool.length; i++) { r -= UT[pool[i]].weight; if (r <= 0) { pick = pool[i]; break; } }
  var ne = spawnUnit(pick, tcx(portalTile), tcz(portalTile), 1); if (ne) ne.reg = false;
  burst(tcx(portalTile), 0.6, tcz(portalTile), 14, 0xa070ff, 2); pulsePortal(KI === LOCALK ? portalFx : rportalFx);
  snd("portal", tcx(portalTile), tcz(portalTile));
  toast("A " + UT[pick].name + " has come through the portal.", "good", portalTile);
}
function payday() {
  var paid = 0, unpaid = 0; GH.pay = true;
  ents.forEach(function (c) {
    if (c.dead || c.side !== CR) return;
    var w = wageOf(c);
    if (spendGold(w)) { paid += w; c.happy = Math.min(1, c.happy + 0.08); } else { unpaid++; c.happy -= 0.3; }
  });
  GH.pay = false; if (paid) snd("payday");
  if (paid || unpaid) toast("Payday: " + fmt(paid) + " gold in wages." + (unpaid ? " " + unpaid + " went unpaid and are angry." : ""), unpaid ? "warn" : "");
}
function wageOf(c) { return Math.round((UT[c.type].wage || 70) * (1 + 0.1 * (c.level - 1)) * cfg.wageMul); }
function researchTick() {
  if (researchIdx >= RESEARCH.length) return;
  var r = RESEARCH[researchIdx];
  if (researchPts >= r.pts) {
    researchPts -= r.pts; unlocked[r.id] = 1; researchIdx++;
    toast("Research complete: " + r.name + ".", "good"); buildStrip();
  }
}
function die(e) {
  snd("death", e.x, e.z);
  if (e.side === OCR && rv) rv.lost++;
  burst(e.x, 0.5, e.z, 14, e.side === "hero" ? 0xdfefff : 0x8a2a22, 2.2);
  if ((e.side === "hero" || e.side === OCR) && owner[ti(e)] === ME && roomCount[R_GRAVE] >= MIN_ROOM) {
    graves++; floater(e.x, 1.5, e.z, "Buried", "#9fe0b0");
    if (graves >= 4 && countSide(CR) < Math.min(roomCount[R_LAIR], 36)) {
      graves -= 4;
      var gt = -1; for (var gn = 0; gn < N; gn++) if (room[gn] === R_GRAVE && live(gn)) { gt = gn; if (Math.random() < 0.2) break; }
      if (gt >= 0) { var gw = spawnUnit("gravewight", tcx(gt), tcz(gt), 1); gw.reg = true; burst(gw.x, 0.3, gw.z, 18, 0x7fffa0, 2, -0.6); toast("A Gravewight rises from your Graveyard.", "good"); }
    }
  }
  if (e.side === "hero") {
    kills++;
    var g = addGoldAny(20 + 6 * e.level + cfg.lanternGold);
    if (g > 0) floater(e.x, 1.2, e.z, "+" + g, "#f2b544");
    if (e.type === "paladin") toast("The Dawn Paladin has fallen. The altar is exposed.", "good");
  } else if (e.side === OCR) {
    kills++; var rg = addGoldAny(25 + 8 * e.level); if (rg > 0) floater(e.x, 1.2, e.z, "+" + rg, "#f2b544");
  } else if (e.side === CR) {
    if (cfg.gnarlBoom && e.type === "gnarl") {
      ents.forEach(function (h) { if (h.side === "hero" && !h.dead && Math.hypot(h.x - e.x, h.z - e.z) <= 1.8) { h.hp -= 60; h.flash = 0.2; } });
      beam(e.x, e.z, 0xff7a2f, 0.9); burst(e.x, 0.4, e.z, 16, 0xff8a2a, 3);
    }
    toast("Your " + UT[e.type].name + " has been slain.", "warn", e);
  }
  removeEnt(e);
}
function reap() {
  var any = false;
  for (var i = 0; i < ents.length; i++) { var e = ents[i]; if (e.dead) { any = true; continue; } if (e.hp <= 0) { if (!tryCapture(e)) { die(e); any = true; } } }
  if (any) ents = ents.filter(function (e) { return !e.dead; });
}
function simStep(dt) {
  if (K) { simStepVS(dt); return; }
  if (mapDirty) { recount(); floorDirty = wallDirty = decorDirty = true; mapDirty = false; }
  elapsed += dt;
  buildOcc();
  for (var i = 0; i < ents.length; i++) {
    var e = ents[i]; if (e.dead || e.held) continue;
    e.cd -= dt; e.flash -= dt; e.atkAnim -= dt;
    if (e.slapT > 0) e.slapT -= dt;
    if (e.hasteT > 0) e.hasteT -= dt;
    if (e.guardT > 0) { e.guardT -= dt; if (Math.random() < dt * 4) burst(e.x, 0.7, e.z, 1, 0xe6dfcc, 0.8, -1); }
    if (e.ko) { updateKo(e, dt); continue; }
    if (e === possessed) { possessUpdate(e, dt); continue; }
    if (NET.gposs === e) { gPossUpdate(e, dt); continue; }
    if (e.side === IMP) updateImp(e, dt); else if (e.side === CR) updateCreature(e, dt); else if (e.side === OIMP) updateRImp(e, dt); else if (e.side === OCR) updateRCr(e, dt); else updateHero(e, dt);
  }
  visT -= dt; if (visT <= 0) { visT = 0.4; updateVision(); }
  updateProjs(dt);
  updateTraps(dt);
  reap();
  heart.flash -= dt; altar.flash -= dt; if (rheart) rheart.flash -= dt;
  if (rv && rheart.hp > 0) rivalTick(dt);
  mana = Math.min(maxMana, mana + dt * cfg.manaMul * (0.03 * ownedCount + 0.4 * shrinePower));
  var threat = false;
  for (i = 0; i < ents.length; i++) if (foreign(ents[i]) && !ents[i].ko && !ents[i].dead && Math.hypot(ents[i].x - heart.x, ents[i].z - heart.z) < 6) { threat = true; break; }
  if (!threat && heart.hp > 0) heart.hp = Math.min(heart.maxhp, heart.hp + 4 * dt);
  researchTick();
  if (altar.hp > 0) {
    raidT -= dt;
    if (!raidWarned && raidT <= 20) { raidWarned = true; toast("The hero gate is stirring. A raid is coming.", "warn", gateTile); }
    if (raidT <= 0) launchRaid();
    if (pending.length) {
      spawnCd -= dt;
      if (spawnCd <= 0) {
        var p = pending.shift();
        var h = spawnUnit(p.type, tcx(gateTile) + (Math.random() - 0.5) * 0.4, tcz(gateTile) + (Math.random() - 0.5) * 0.4, p.level);
        h.think = 0; spawnCd = 1.4; burst(h.x, 0.6, h.z, 8, 0xbfe3ff, 2);
      }
    }
  }
  if (countSide(IMP) === 0) {
    impRescueT += dt;
    if (impRescueT > 20) { impRescueT = 0; spawnUnit("scuttler", heart.x, heart.z + 1, 1); toast("A Scuttler crawls out of the dungeon fire.", "", heart); }
  } else impRescueT = 0;
  payT -= dt; if (payT <= 0) { payT = 150; payday(); }
  portalT -= dt; if (portalT <= 0) { portalT = 26 * cfg.portalMul; attract(); }
  syncNests();
  if (rally) { rally.t -= dt; if (rally.t <= 0) { rally = null; toast("Your creatures stand down."); buildStrip(); } }
  if (heart.hp <= 0) endGame(false);
  else if (!freePlay && !cfg.showcase && (cfg.opp === "rival" || altar.hp <= 0) && (!rheart || rheart.hp <= 0) && !altarAlive && altarBoom < 0.2) endGame(true); /* waits about a second for the altar blast */
  else if (!freePlay && cfg.opp === "heroes" && cfg.surviveRaids && waveNo >= cfg.surviveRaids && !pending.length && !ents.some(function (h) { return h.side === "hero" && h.guard < 0 && !h.dead && !h.ko; })) endGame(true);
}

/* =========================================================
   Player actions
   ========================================================= */
function pickUp(e) {
  if (NET.role === "guest") return netCmd({ k: "pick", id: e.netId });
  if (held.length >= 8) { toast("Your hand is full. Drop a creature first."); return false; }
  if (e === possessed) stopPossess();
  if (NET.gposs === e) gStopPossess();
  releaseJob(e); releaseWork(e); dropCaptive(e);
  if (e.ko) { if (e.prison >= 0 && cellOwner[e.prison] === e.id) cellOwner[e.prison] = 0; e.prison = e.cell = -1; e.glad = -1; } /* a prisoner */
  e.held = true; e.st = "idle"; e.path = []; e.target = null; e.goal = null; e.bout = null;
  snd("pick"); e.mesh.visible = false; e.bar.visible = false; held.push(e); updateTray();
  return true;
}
function dropAt(n) {
  if (!held.length) return false;
  if (NET.role === "guest") return netCmd({ k: "drop", n: n });
  if (!passable(n) || owner[n] !== ME) { toast("Drop creatures onto your own ember floor."); return false; }
  if (held[held.length - 1].ko && !dropPrisoner(held[held.length - 1], n)) return false;
  var e = held.pop(); if (tut && e.side === CR) tut.dropped = true; e.held = false; e.x = tcx(n); e.z = tcz(n); e.stunT = 0.4; e.st = "idle"; e.think = 0.4;
  if (e.ko) { e.st = e.glad >= 0 ? "gwait" : "ko"; e.stunT = 0; }
  else if (e.side === CR && pitOpen(n)) { if (e.level < TRAIN_CAP) toast("The Proving Pit takes creatures of level " + TRAIN_CAP + " and up. Train this one first.", "", n); else { e.toPit = elapsed + 4; e.pitCd = 0; } }
  e.mesh.visible = true; snd("drop"); burst(e.x, 0.2, e.z, 6, 0xff8a3a, 1.5); updateTray();
  return true;
}
function slap(e) {
  if (foreign(e) || e.held) return;
  if (NET.role === "guest") { netCmd({ k: "slap", id: e.netId }); return; }
  if (tut) tut.slapped = true;
  e.slapT = 12; e.hp = Math.max(1, e.hp - e.maxhp * 0.04); e.flash = 0.25; e.stunT = 0.25;
  if (e.side === CR) e.happy -= 0.03;
  snd("slap", e.x, e.z); voice(e, "hurt"); camShake = Math.min(0.12, camShake + 0.06); floater(e.x, 0.9, e.z, "Slap!", "#ffb347"); burst(e.x, 0.5, e.z, 5, 0xffb347, 1.5);
}
function buildTile(n, r, first) {
  var R = ROOMS[r];
  if (!roomUnlocked(r)) { if (first) toast("Research the " + R.name + " in a Library first."); return; }
  if (R.bridge) {
    var tb = tiles[n];
    if (!(tb === T_WATER || (tb === T_LAVA && R.lava))) { if (first) toast(tb === T_LAVA ? "Wooden bridges would burn. Lava needs a Stone Bridge." : "Bridges go on water" + (R.lava ? " or lava." : ".")); return; }
    if (!adjOwned(n)) { if (first) toast("Start a bridge next to your ember floor and build outwards."); return; }
    if (!spendGold(roomCost(r))) { if (!paint.warned) { paint.warned = true; toast("A " + R.name + " tile costs " + roomCost(r) + " gold."); } return; }
    under[n] = tb; tiles[n] = T_FLOOR; owner[n] = ME; room[n] = r; explored[n] = 1; mapDirty = true; wallDirty = true;
    burst(tcx(n), 0.2, tcz(n), 6, R.lava ? 0x9a948a : 0x9a6a3a, 1.4); return;
  }
  if (tiles[n] !== T_FLOOR || owner[n] !== ME || struct[n]) { if (first) toast(owner[n] === ME && tiles[n] === T_FLOOR ? "A room can't go there." : "Build on your ember floor. Scuttlers claim dug floor for you."); return; }
  if (room[n] === r) return;
  if (room[n]) { if (first) toast("Sell this room tile first."); return; }
  if (!spendGold(roomCost(r))) { if (!paint.warned) { paint.warned = true; toast("A " + R.name + " tile costs " + roomCost(r) + " gold."); } return; }
  room[n] = r; mapDirty = true; paint.built = r; snd("build", tcx(n), tcz(n)); burst(tcx(n), 0.1, tcz(n), 4, 0xf2b544, 1.4);
}
function sellTile(n, first) {
  if (trap[n] && owner[n] !== ME) return;
  if (trap[n]) {
    var tk = trap[n]; trap[n] = 0; doorHp[n] = 0; rebuildTrapList(); decorDirty = true;
    var tb = addGoldAny(Math.floor(TRAPS[tk].cost / 2)); floater(tcx(n), 0.6, tcz(n), "+" + tb, "#f2b544"); return;
  }
  var r = room[n];
  if (!r) { if (first) toast("Pick a room tile to sell."); return; }
  if (owner[n] !== ME && !isBr(r)) { if (first) toast("Reclaim this tile before you sell it."); return; }
  if (isBr(r)) {
    if (occP[n] || occH[n]) { if (first) toast("Something is standing on that bridge."); return; }
    tiles[n] = under[n] || T_WATER; under[n] = 0; room[n] = 0; owner[n] = 0; recount(); mapDirty = true; wallDirty = true;
    var bb = addGoldAny(Math.floor(roomCost(r) / 2)); floater(tcx(n), 0.6, tcz(n), "+" + bb, "#f2b544"); return;
  }
  var g = tgold[n]; tgold[n] = 0; room[n] = 0;
  if (workRes[n]) { var w = entById[workRes[n]]; if (w) { w.work = -1; if (w.st === "research" || w.st === "train" || w.st === "watch") w.st = "idle"; } workRes[n] = 0; }
  if (bedOwner[n]) { var b = entById[bedOwner[n]]; if (b) b.bed = -1; bedOwner[n] = 0; }
  recount(); mapDirty = true;
  var back = addGoldAny(Math.floor(roomCost(r) / 2) + g);
  snd("sell", tcx(n), tcz(n)); floater(tcx(n), 0.6, tcz(n), "+" + back, "#f2b544");
}
function castSpell(id, n) {
  if (NET.role === "guest") { netCmd({ k: "spell", id: id, n: n }); if (id === "rally") setTool("hand"); return; }
  var S = SPELLS[id];
  if (S.research && !unlocked[S.research]) return;
  var cost = S.cost();
  if (mana < cost) { toast("Not enough ember for " + S.name + "."); return; }
  var cx = tcx(n), cz = tcz(n), i, e, count = 0;
  switch (id) {
    case "summon":
      if (!passable(n) || owner[n] !== ME) { toast("Summon Scuttlers onto your ember floor."); return; }
      spawnUnit("scuttler", cx, cz, 1); burst(cx, 0.4, cz, 12, 0xff8a3a, 2); break;
    case "rally":
      if (!passable(n)) { toast("Plant the banner on open floor."); return; }
      rally = { tile: n, x: cx, z: cz, t: 90 };
      ents.forEach(function (o) { if (o.side === CR && !o.held && o.st !== "fight") { releaseWork(o); o.st = "idle"; o.think = 0; } });
      toast("War Horn. Your creatures march to the banner."); if (NET.from !== "guest") setTool("hand"); buildStrip(); break;
    case "lash":
      for (i = 0; i < ents.length; i++) { e = ents[i]; if (foreign(e) && !e.dead && !e.ko && Math.hypot(e.x - cx, e.z - cz) <= S.r) { hit(null, e, 70); count++; } }
      beam(cx, cz, 0xff8a2a, 0.5); burst(cx, 0.3, cz, 16, 0xffb347, 3); break;
    case "mend":
      for (i = 0; i < ents.length; i++) { e = ents[i]; if (!foreign(e) && !e.dead && !e.held && Math.hypot(e.x - cx, e.z - cz) <= S.r) { e.hp = Math.min(e.maxhp, e.hp + 90); burst(e.x, 0.7, e.z, 4, 0x8fd16a, 1, -1); count++; } }
      beam(cx, cz, 0x8fd16a, S.r * 0.6); break;
    case "rekindle":
      var R = S.r, x0 = n % W, y0 = (n / W) | 0;
      for (var y = y0 - R; y <= y0 + R; y++) for (var x = x0 - R; x <= x0 + R; x++) {
        if (!inb(x, y) || (x - x0) * (x - x0) + (y - y0) * (y - y0) > R * R + 0.5) continue;
        var m = y * W + x;
        if (tiles[m] === T_FLOOR && owner[m] === 0 && !occH[m] && struct[m] !== S_ALTAR) { owner[m] = ME; count++; burst(x + 0.5, 0.1, y + 0.5, 2, 0xff7a2f, 1.5); }
      }
      if (!count) { toast("There's no doused floor to rekindle there."); return; }
      mapDirty = true; break;
    case "quicken":
      for (i = 0; i < ents.length; i++) { e = ents[i]; if (!foreign(e) && !e.dead && !e.held && Math.hypot(e.x - cx, e.z - cz) <= S.r) { e.hasteT = 20; count++; burst(e.x, 0.5, e.z, 4, 0x9fe0ff, 1.5); } }
      if (!count) { toast("No creatures there to quicken."); return; }
      break;
  }
  var SC = { summon: [0xff8a3a, 0.9], rally: [0xffb347, 1.4], lash: [0xff8a2a, S.r || 1.5], mend: [0x8fd16a, S.r || 2], rekindle: [0xff7a2f, S.r || 2], quicken: [0x9fe0ff, S.r || 2] }[id];
  if (SC) shock(cx, cz, SC[0], SC[1], 0.8);
  mana -= cost; snd(id === "lash" ? "lash" : id === "mend" ? "mend" : id === "summon" ? "summon" : "spell", cx, cz);
}
function endGame(win) {
  if (gameOver) return;
  snd(win ? "win" : "lose");
  gameOver = true; endWin = win;
  if (mpGame && mpGame !== "guest" && !NET.keep) removeKey(MP_KEY); /* the online game is over: nothing to resume */
  if (NET.role === "host") { netSend({ t: "end", win: cfg.vs ? !win : win }); netClose(true); showScreen("mpEnd", win); return; }
  if (cfg.vs) { showScreen("mpEnd", win); return; }
  if (cfg.duel) { showScreen("duelEnd", win); return; } /* a film: the player's own save is untouched */
  dropOwnSave();
  if (mode === "campaign" && run && freePlay) { showScreen("cleared"); return; }
  if (mode === "campaign" && run) { if (win) depthCleared(); else runOver(false); return; }
  showScreen("skEnd", win);
}

/* =========================================================
   Camera
   ========================================================= */
var cam = { tx: 7.5, tz: 30.5 + DY, yaw: 0, yawT: 0, pitch: 0.92, dist: 15, distT: 15 };
var camP = [0, 0, 0], camF = [0, 0, -1], camR = [1, 0, 0], camU = [0, 1, 0], tanH = Math.tan(22.5 * Math.PI / 180), aspect = 1, vw = 1, vh = 1;
function camBasis() {
  var cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  camP[0] = cam.tx + cam.dist * Math.sin(cam.yaw) * cp; camP[1] = cam.dist * sp; camP[2] = cam.tz + cam.dist * Math.cos(cam.yaw) * cp;
  var fx = cam.tx - camP[0], fy = -camP[1], fz = cam.tz - camP[2], fl = Math.hypot(fx, fy, fz);
  camF[0] = fx / fl; camF[1] = fy / fl; camF[2] = fz / fl;
  var rl = Math.hypot(camF[0], camF[2]);
  camR[0] = -camF[2] / rl; camR[1] = 0; camR[2] = camF[0] / rl;
  camU[0] = camR[1] * camF[2] - camR[2] * camF[1];
  camU[1] = camR[2] * camF[0] - camR[0] * camF[2];
  camU[2] = camR[0] * camF[1] - camR[1] * camF[0];
}
function rayDir(sx, sy) {
  var nx = sx / vw * 2 - 1, ny = 1 - sy / vh * 2;
  var dx = camF[0] + camR[0] * nx * tanH * aspect + camU[0] * ny * tanH;
  var dy = camF[1] + camR[1] * nx * tanH * aspect + camU[1] * ny * tanH;
  var dz = camF[2] + camR[2] * nx * tanH * aspect + camU[2] * ny * tanH;
  var l = Math.hypot(dx, dy, dz); return [dx / l, dy / l, dz / l];
}
function project(x, y, z) {
  var vx = x - camP[0], vy = y - camP[1], vz = z - camP[2];
  var zc = vx * camF[0] + vy * camF[1] + vz * camF[2];
  if (zc < 0.2) return null;
  var px = (vx * camR[0] + vy * camR[1] + vz * camR[2]) / (zc * tanH * aspect);
  var py = (vx * camU[0] + vy * camU[1] + vz * camU[2]) / (zc * tanH);
  return [(px + 1) / 2 * vw, (1 - py) / 2 * vh];
}
function groundAt(sx, sy) {
  var d = rayDir(sx, sy);
  if (d[1] > -0.02) d[1] = -0.02;
  var t = -camP[1] / d[1];
  return [camP[0] + d[0] * t, camP[2] + d[2] * t];
}
function pickTile(sx, sy) {
  var d = rayDir(sx, sy);
  for (var t = 0; t < 200; t += 0.05) {
    var px = camP[0] + d[0] * t, py = camP[1] + d[1] * t, pz = camP[2] + d[2] * t, X = Math.floor(px), Z = Math.floor(pz);
    if (inb(X, Z)) {
      var n = Z * W + X, tt = tiles[n];
      if ((tt !== T_FLOOR && !liquid(tt)) || !seen(n)) {
        var h = tt === T_BED ? WALL_H + 0.3 : wallH(n);
        if (py <= h) return n;
      }
    }
    if (py <= 0) return inb(X, Z) ? Z * W + X : -1;
  }
  return -1;
}
function clampCam() { cam.tx = clamp(cam.tx, 0, W); cam.tz = clamp(cam.tz, 0, H); cam.distT = clamp(cam.distT, CAM_MIN, 40); cam.dist = clamp(cam.dist, CAM_MIN, 40); }
/* PC: the view drops from the usual strategy angle (0.92) to a low one (0.5) as you zoom in from 10 tiles to CAM_MIN */
var CAM_MIN = 4.5;
function camPitch() { var p = cam.pitchT || 0.92; if (possessed || opts.lowcam === false) return p; var k = clamp((10 - cam.dist) / (10 - CAM_MIN), 0, 1); return p + (Math.min(p, 0.5) - p) * k * k * (3 - 2 * k); }
/* Possession on a PC: the mouse is locked to the game and turns the head. First person by default; V swaps to the view from behind. */
var FP = { p: 0, was: false, locked: false, kick: 0 };
function fpOn() { return !!possessed && opts.possView !== "third" && lastType === "mouse"; }
function fpLock() { if (!possessed || lastType !== "mouse" || document.pointerLockElement === cv || !cv.requestPointerLock) return; try { var r = cv.requestPointerLock(); if (r && r.catch) r.catch(function () {}); } catch (e) {} }
function fpUnlock() { FP.locked = false; if (document.pointerLockElement === cv && document.exitPointerLock) document.exitPointerLock(); }
document.addEventListener("pointerlockchange", function () {
  if (document.pointerLockElement === cv) { FP.locked = true; if (!possessed) fpUnlock(); return; }
  if (FP.locked && possessed && document.hasFocus() && !overlayOpen()) stopPossess(); /* Escape gives the mouse back, and the browser keeps the key press to itself */
  FP.locked = false;
});
document.addEventListener("mousemove", function (ev) {
  if (!possessed || document.pointerLockElement !== cv) return;
  var k = 0.0024 * (opts.look || 1); cam.yaw -= ev.movementX * k; cam.yawT = cam.yaw; FP.p = clamp(FP.p - ev.movementY * k, -1.1, 0.8);
});
function fpCamera() {
  var on = fpOn();
  if (on !== FP.was) { FP.was = on; if (on) FP.p = -0.12; camera.fov = on ? 72 : 45; camera.near = on ? 0.06 : 0.3; tanH = Math.tan(camera.fov * Math.PI / 360); camera.updateProjectionMatrix(); $("crosshair").hidden = !on; }
  if (!on) return false;
  var e = possessed, U = UT[e.type], eye = clamp(0.66 * (U.scale || 1), 0.4, 0.95) + (U.hover ? 0.1 : 0) + (e.pmove ? Math.abs(Math.sin(e.anim)) * 0.035 : 0), k = e.atkAnim > 0 ? Math.sin((1 - e.atkAnim / 0.35) * Math.PI) : 0, p = FP.p - k * 0.09, cp = Math.cos(p);
  camF[0] = -Math.sin(cam.yaw) * cp; camF[1] = Math.sin(p); camF[2] = -Math.cos(cam.yaw) * cp;
  camP[0] = e.x + camF[0] * 0.1 * k; camP[1] = eye; camP[2] = e.z + camF[2] * 0.1 * k;
  var rl = Math.hypot(camF[0], camF[2]); camR[0] = -camF[2] / rl; camR[1] = 0; camR[2] = camF[0] / rl;
  camU[0] = -camR[2] * camF[1]; camU[1] = camR[2] * camF[0] - camR[0] * camF[2]; camU[2] = camR[0] * camF[1];
  camera.position.set(camP[0], camP[1] + (camShake > 0 ? (Math.random() - 0.5) * camShake * 0.4 : 0), camP[2]); camera.lookAt(camP[0] + camF[0], camP[1] + camF[1], camP[2] + camF[2]);
  scene.fog.near = 5; scene.fog.far = 22; return true;
}
function updateCamera(dt) {
  var k = Math.min(1, dt * 9);
  if (possessed) { var kf = Math.min(1, dt * 10); cam.tx += (possessed.x - cam.tx) * kf; cam.tz += (possessed.z - cam.tz) * kf; cam.distT = clamp(cam.distT, 7, 10); }
  cam.pitch += (camPitch() - cam.pitch) * Math.min(1, dt * 5);
  cam.yaw += (cam.yawT - cam.yaw) * k;
  cam.dist += (cam.distT - cam.dist) * k;
  clampCam(); camBasis();
  var shx = camShake > 0 ? (Math.random() - 0.5) * camShake : 0, shz = camShake > 0 ? (Math.random() - 0.5) * camShake : 0; camShake = Math.max(0, camShake - dt * 1.5);
  camera.position.set(camP[0] + shx, camP[1] + shz * 0.5, camP[2] + shz);
  if (fpCamera()) return;
  camera.lookAt(cam.tx + shx * 0.3, 0, cam.tz + shz * 0.3);
  scene.fog.near = cam.dist * 0.9; scene.fog.far = cam.dist * 2.4 + 12;
}
function focusOn(x, z) { if (!isFinite(x) || !isFinite(z)) return; cam.tx = x; cam.tz = z; } /* a bad place would leave the camera lost and break the sound maths */
/* interface size (Options > Game): Automatic makes it bigger on 4K screens that Windows doesn't already scale */
var UIZ = 1;
function uiScale() { var v = opts && opts.uiscale; return +v || (innerHeight >= 1900 ? 1.6 : innerHeight >= 1500 ? 1.3 : 1); }
function resize() {
  UIZ = uiScale(); document.documentElement.style.setProperty("--ui", UIZ);
  vw = Math.max(1, cv.clientWidth); vh = Math.max(1, cv.clientHeight); aspect = vw / vh;
  renderer.setSize(vw, vh, false); camera.aspect = aspect; camera.updateProjectionMatrix();
  if (GFX.composer) { var pr0 = renderer.getPixelRatio(); GFX.composer.setPixelRatio(pr0); GFX.composer.setSize(vw, vh); GFX.sceneRT.setSize(Math.max(1, Math.round(vw * pr0)), Math.max(1, Math.round(vh * pr0))); pcHalfSize(Math.round(vw * pr0), Math.round(vh * pr0)); }
  if (VW) { VW.cam.aspect = aspect; VW.cam.updateProjectionMatrix(); }
  if (typeof pcLayout === "function") pcLayout();
}

/* =========================================================
   UI: icons, dock, cards, HUD
   ========================================================= */
function svg(d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>"; }
var IC = {
  grave: svg('<path d="M7 21V9a5 5 0 0 1 10 0v12"/><path d="M4 21h16M12 9v6M9.5 11.5h5"/>'),
  pit: svg('<ellipse cx="12" cy="17.500" rx="9" ry="3.700"/><path d="M6 3l9 10M18 3L9 13M7.500 14l3-3M16.500 14l-3-3"/>'),
  temple: svg('<path d="M3 9l9-5 9 5"/><path d="M5 9v10M9.5 9v10M14.5 9v10M19 9v10M3 21h18"/>'),
  hand: svg('<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10.5V4a1.5 1.5 0 0 1 3 0v6.5M14 10.5V5.5a1.5 1.5 0 0 1 3 0V12M17 9.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.6a6 6 0 0 1-4.6-2.2L4.5 14.7a1.6 1.6 0 0 1 2.4-2.1L8 13.6"/>'),
  slap: svg('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/>'),
  dig: svg('<path d="M3.5 10C6.5 4 15 3 20.5 8"/><path d="M12.2 5.6 6 20.5"/>'),
  sell: '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="17.500" rx="8" ry="3.600" fill="currentColor" opacity=".55"/><ellipse cx="12" cy="14.500" rx="8" ry="3.600" fill="currentColor" opacity=".8" stroke="#1a100a" stroke-width="1"/><circle cx="12" cy="8.500" r="6.300" fill="currentColor" stroke="#1a100a" stroke-width="1.200"/><path d="M12 5v7M9.300 9.500 12 12.200l2.700-2.700" fill="none" stroke="#3a2408" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  treasury: svg('<ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7"/><path d="M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>'),
  lair: svg('<path d="M3 19V6M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-8v6"/><circle cx="6.5" cy="11" r="1.6"/>'),
  hatchery: svg('<path d="M12 3c3.5 0 6.5 5.5 6.5 10a6.5 6.5 0 0 1-13 0C5.5 8.5 8.5 3 12 3z"/>'),
  library: svg('<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>'),
  train: svg('<path d="M4 4l10 10M20 4 10 14M13 15l5 5M11 15l-5 5M15 13l3 3M9 13l-3 3"/>'),
  shrine: svg('<path d="M5 14h14l-2 6H7z"/><path d="M12 3c2 2.5 3 4 3 6a3 3 0 0 1-6 0c0-1.5 1-2.6 3-6z"/>'),
  summon: svg('<path d="M12 3v5M12 16v5M3 12h5M16 12h5"/><circle cx="12" cy="12" r="2.2"/>'),
  rally: svg('<path d="M5 21V4"/><path d="M5 4h11l-2.5 4L16 12H5"/>'),
  lash: svg('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'),
  mend: svg('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>'),
  rekindle: svg('<path d="M12 3c3 3.5 5 6.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4.5 3-6 0 2 1 3 2 3 0-2.5-.5-4.5 0-7z"/>'),
  quicken: svg('<path d="M5 17l5-5-5-5M12 17l5-5-5-5"/>'),
  prison: svg('<path d="M4 4h16v16H4zM9 4v16M15 4v16"/>'),
  workshop: svg('<path d="M4 15h11l2-3h3v3l-3 2H8l-1 4H5l1-4H4z"/><path d="M9 11V5h4v6"/>'),
  vent: svg('<path d="M4 18h16M6 14h12"/><path d="M12 3c2 2.5 3 4 3 6a3 3 0 0 1-6 0c0-1.5 1-2.6 3-6z"/>'),
  mine: svg('<circle cx="12" cy="13" r="5"/><path d="M12 3v3M12 20v1M4 13H3M21 13h-1M6.3 7.3l1.5 1.5M17.7 7.3l-1.5 1.5"/>'),
  door: svg('<path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M4 21h16M9 3v18M15 3v18"/>'),
  bridge: svg('<path d="M3 15h18M5 15v4M19 15v4M3 11c4-4 14-4 18 0M8 9v6M12 8v7M16 9v6"/>'),
  sbridge: svg('<path d="M3 13h18v3H3zM5 16v4M19 16v4M7 13a5 5 0 0 1 10 0"/>'),
  possess: svg('<circle cx="12" cy="12" r="3"/><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z"/>'),
  research: svg('<path d="M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3"/>'),
  tabRooms: svg('<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>'),
  tabSpells: svg('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>'),
  tabTraps: svg('<path d="M3 20h18M5 20l2.5-8L10 20M10 20l2-10 2 10M14 20l2.5-8L19 20"/>'),
  tabCreatures: svg('<path d="M6 20c0-6 2-11 4-15M12 20c0-6 0-11 0-15M18 20c0-6-2-11-4-15"/>'),
  pay: svg('<circle cx="12" cy="12" r="8"/><path d="M12 8v8M9.5 10.5c0-1 1-1.5 2.5-1.5s2.5.6 2.5 1.6c0 2.4-5 1.4-5 3.8 0 1 1 1.6 2.5 1.6s2.5-.5 2.5-1.5"/>')
};
function dot(col, letter) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="' + col + '"/><text x="12" y="16.2" text-anchor="middle" font-size="11" font-weight="700" font-family="Barlow Semi Condensed, sans-serif" fill="#140c08">' + letter + "</text></svg>"; }

/* ---------- PC controls: rebindable keys (Options > Controls) ----------
   Every action has an id and a default key. A key is a KeyboardEvent.code with "S+" (Shift) and/or "A+" (Alt) in front.
   opts.keys holds only what the player changed ("" = no key). Fixed: arrows, Tab, Escape, F1, 1 to 9 (cards of the open tab). */
var KB = [
  ["panUp", "Move view up", "View", "KeyW"], ["panDown", "Move view down", "View", "KeyS"], ["panLeft", "Move view left", "View", "KeyA"], ["panRight", "Move view right", "View", "KeyD"],
  ["rotL", "Rotate left", "View", "KeyQ"], ["rotR", "Rotate right", "View", "KeyE"], ["zoomIn", "Zoom in", "View", "KeyZ"], ["zoomOut", "Zoom out", "View", "KeyX"],
  ["fire", "Go to your fire", "View", "KeyF"], ["view1", "Go to saved view 1", "View", "F2"], ["view2", "Go to saved view 2", "View", "F3"], ["view3", "Go to saved view 3", "View", "F4"],
  ["save1", "Save view 1", "View", "S+F2"], ["save2", "Save view 2", "View", "S+F3"], ["save3", "Save view 3", "View", "S+F4"],
  ["hand", "Hand", "Tools", "KeyH"], ["slap", "Slap", "Tools", "KeyB"], ["dig", "Dig", "Tools", "KeyT"], ["sell", "Sell", "Tools", "KeyV"],
  ["list", "Creature list", "Game", "KeyK"], ["next", "Next creature that needs you", "Game", "KeyC"], ["pin", "Keep details open", "Game", "KeyI"],
  ["pause", "Pause", "Game", "Space"], ["speed", "Game speed", "Game", "Period"], ["log", "Message log", "Game", "KeyL"], ["gold", "Gold over time", "Game", "KeyG"], ["mute", "Mute sound", "Game", "KeyM"]
];
[1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 9, 10].forEach(function (r, i) { KB.push(["room:" + r, ROOMS[r].name, "Rooms", "S+" + ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal"][i]]); });
KB.push(["room:13", ROOMS[13].name, "Rooms", "S+BracketLeft"]);
SPELL_ORDER.forEach(function (id, i) { KB.push(["spell:" + id, SPELLS[id].name, "Spells", "A+Digit" + (i + 1)]); });
[1, 2, 3].forEach(function (t) { KB.push(["trap:" + t, TRAPS[t].name, "Traps", "A+" + ["", "Digit8", "Digit9", "Digit0"][t]]); });
var KBD = {}, kbCap = null, kbMsg = ""; KB.forEach(function (a) { KBD[a[0]] = a; });
var KB_HOLD = /^(pan|rot|zoom)/;
function kb(id) { var o = opts && opts.keys; return o && o[id] !== undefined ? o[id] : KBD[id][3]; }
function kbHeld(id) { var c = kb(id); return !!(c && keys[c]); }
function kbFind(code) { if (code) for (var i = 0; i < KB.length; i++) if (kb(KB[i][0]) === code) return KB[i][0]; return null; }
function kbCode(ev) { return (ev.shiftKey ? "S+" : "") + (ev.altKey ? "A+" : "") + ev.code; }
function kbText(id) {
  var c = kb(id); if (!c) return "";
  var m = /^(S\+)?(A\+)?(.*)$/.exec(c), k = m[3].replace(/^Key|^Digit/, "").replace(/^Numpad/, "Num ").replace(/^Arrow/, "");
  k = { Period: ".", Comma: ",", Minus: "-", Equal: "=", Slash: "/", Backslash: "\\", Semicolon: ";", Quote: "'", BracketLeft: "[", BracketRight: "]", Backquote: "`" }[k] || k;
  return (m[1] ? "Shift+" : "") + (m[2] ? "Alt+" : "") + k;
}
/* while Options > Controls waits for a key, this takes it before anything else sees it */
window.addEventListener("keydown", function (ev) {
  if (!kbCap) return;
  ev.preventDefault(); ev.stopImmediatePropagation();
  if (/^(Shift|Alt|Control|Meta)/.test(ev.code) || /^(Shift|Alt|Control|Meta|AltGraph)$/.test(ev.key)) return;
  var id = kbCap, c = kbCode(ev); kbCap = null; kbMsg = "";
  if (ev.code === "Escape") { showControls(); return; }
  if (ev.ctrlKey || ev.metaKey || !ev.code) { kbMsg = "Ctrl can't be used: the browser keeps those keys."; showControls(); return; }
  if (ev.code === "Delete" || ev.code === "Backspace") c = "";
  else if (/^(S\+)?(A\+)?(Tab|F1|F5|F11|F12|Arrow\w+)$/.test(c) || /^(Digit|Numpad)[1-9]$/.test(c) || c === "A+F4") { kbMsg = "That key is already used by the game or the browser."; showControls(); return; }
  else if (KB_HOLD.test(id) && c.indexOf("+") >= 0) { kbMsg = "View keys are held down, so they can't use Shift or Alt."; showControls(); return; }
  opts.keys = opts.keys || {};
  var was = c ? kbFind(c) : null; if (was && was !== id) { opts.keys[was] = ""; kbMsg = KBD[was][1] + " no longer has a key."; }
  opts.keys[id] = c; if (c === KBD[id][3]) delete opts.keys[id];
  saveOpts(); keys = {}; kbRefresh(); showControls();
}, true);
function showControls() { var a = menuOv.scrollTop, b = menuSheet.scrollTop; showScreen("controls"); menuOv.scrollTop = a; menuSheet.scrollTop = b; }
function kbRefresh() { Array.prototype.forEach.call(toolsEl.children, function (b) { (b.querySelector("kbd") || {}).textContent = kbText(b.dataset.tool); }); buildStrip(); }
/* open a tab and use one of its cards, wherever the player is */
function useCard(t, id) {
  if (tab !== t) setTab(t); setDock(true);
  var o = cards.filter(function (x) { return x.id === id; })[0];
  if (!o) { toast(id === "room:9" ? "There's no water here to bridge." : id === "room:10" ? "There's no lava here to bridge." : "You can't use that now."); return; }
  o.act(); updateCards(); if (o.el.isConnected) o.el.scrollIntoView({ block: "nearest", inline: "nearest" });
}
var VIEWS = [];
function saveView(i) { VIEWS[i] = { h: heart, x: cam.tx, z: cam.tz, yaw: cam.yawT, d: cam.distT }; toast("View " + i + " saved. Press " + (kbText("view" + i) || "its key") + " to come back.", "good"); }
function goView(i) { var v = VIEWS[i]; if (!v || v.h !== heart) { toast("No saved view " + i + " yet." + (kbText("save" + i) ? " Press " + kbText("save" + i) + " to save this one." : "")); return; } infoFollow(null); focusOn(v.x, v.z); cam.yawT = v.yaw; cam.distT = v.d; clampCam(); }
/* the next of your creatures that needs something: worst first, then the idle ones; press again for the next */
var nextSeen = [];
function needRank(e) { return e.dead || e.held || e.side !== CR ? 0 : e.leaving ? 6 : e.ko ? 5 : e.happy < 0.35 ? 4 : e.hunger > 0.65 && e.st !== "eat" ? 3 : e.tired > 0.8 && e.st !== "sleep" ? 2 : e.st === "idle" ? 1 : 0; }
function nextNeedy() {
  var L = ents.filter(needRank).sort(function (a, b) { return needRank(b) - needRank(a) || a.id - b.id; });
  if (!L.length) { nextSeen = []; toast("None of your creatures needs you right now.", "good"); return; }
  var e = L.filter(function (x) { return nextSeen.indexOf(x.id) < 0; })[0]; if (!e) { nextSeen = []; e = L[0]; }
  nextSeen.push(e.id); infoFollow(null); focusOn(e.x, e.z); if (cam.distT > 14) cam.distT = 11; openInfo(e, -1);
}
function kbRun(id) {
  if (id === "gold") { toggleGold(); return; }
  if (id.indexOf("room:") === 0) useCard("rooms", id);
  else if (id.indexOf("spell:") === 0) useCard("spells", id);
  else if (id.indexOf("trap:") === 0) useCard("traps", id);
  else if (/^view\d/.test(id)) goView(+id.slice(4));
  else if (/^save\d/.test(id)) saveView(+id.slice(4));
  else if (id === "hand" || id === "slap" || id === "dig" || id === "sell") setTool(id);
  else if (id === "fire") focusOn(heart.x, heart.z - 2);
  else if (id === "list") toggleList();
  else if (id === "next") nextNeedy();
  else if (id === "pin") { if (hoverOn) openInfoAt([hoverX, hoverY], "mouse"); }
  else if (id === "pause") togglePause();
  else if (id === "speed") cycleSpeed();
  else if (id === "log") openLog();
  else if (id === "mute") { opts.vol = opts.vol > 0 ? 0 : 0.8; saveOpts(); applyVolumes(); toast(opts.vol ? "Sound on." : "Sound muted. Press " + (kbText("mute") || "the mute key") + " to turn it back on."); }
}
/* ---------- the creature list: every unit of yours, sortable ---------- */
var LIST = { key: "need", dir: -1, t: 0, h: "" }, listEl = $("crList"), listBody = $("crListBody");
var LIST_COLS = [["name", "Creature"], ["level", "Level"], ["hp", "Health"], ["happy", "Mood"], ["need", "Doing"], ["wage", "Wage"]];
$("crListHead").innerHTML = LIST_COLS.map(function (c) { return '<th scope="col"><button type="button" data-sort="' + c[0] + '">' + c[1] + "</button></th>"; }).join("");
function toggleList(on) { var open = on === undefined ? listEl.hidden : on; if (open === !listEl.hidden) return; listEl.hidden = !open; LIST.h = ""; snd("click"); if (open) { toggleGold(false); drawList(); } }
function listVal(e, k) { return k === "name" ? UT[e.type].name : k === "hp" ? e.hp / e.maxhp : k === "happy" ? (e.side === CR ? e.happy || 0 : 2) : k === "need" ? needRank(e) : k === "wage" ? (e.side === CR ? wageOf(e) : 0) : e.level; }
function drawList() {
  if (listEl.hidden) return;
  var tot = 0, n = 0, L = ents.filter(function (e) { if (e.dead || (e.side !== CR && e.side !== IMP)) return false; if (e.side === CR) { n++; tot += wageOf(e); } return true; });
  L.sort(function (a, b) { var x = listVal(a, LIST.key), y = listVal(b, LIST.key); return (x < y ? -1 : x > y ? 1 : 0) * LIST.dir || (a.side === b.side ? 0 : a.side === CR ? -1 : 1) || a.id - b.id; });
  var h = L.map(function (e) {
    var U = UT[e.type], cr = e.side === CR, hp = Math.round(100 * Math.max(0, e.hp) / e.maxhp), md = Math.round((e.happy || 0) * 100);
    return '<tr data-id="' + e.id + '"' + (INFO.e === e ? ' class="on"' : "") + '><td><button type="button" class="cl-name"><i style="background:' + U.col + '"></i>' + U.name + "</button></td><td>" + e.level + '</td><td class="' + (hp < 35 ? "bad" : "") + '">' + hp + '%</td><td class="' + (cr && md < 35 ? "bad" : "") + '">' + (cr ? moodName(md) : "") + '</td><td class="cl-do' + (needRank(e) > 1 ? " bad" : "") + '">' + escH(e.held ? "In your hand" : statusText(e)) + "</td><td>" + (cr ? wageOf(e) : "") + "</td></tr>";
  }).join("") || '<tr><td colspan="6">You have no creatures yet.</td></tr>';
  if (h !== LIST.h) { LIST.h = h; listBody.innerHTML = h; }
  setText($("crListFoot"), n + (n === 1 ? " creature" : " creatures") + " · " + fmt(tot) + " gold due in " + fmtTime(payT));
  Array.prototype.forEach.call(listEl.querySelectorAll("th"), function (t) { var on = t.firstChild.dataset.sort === LIST.key; t.setAttribute("aria-sort", on ? (LIST.dir > 0 ? "ascending" : "descending") : "none"); });
}
listEl.addEventListener("click", function (ev) {
  var b = ev.target.closest("button"); if (b && b.dataset.sort) { var k = b.dataset.sort; if (LIST.key === k) LIST.dir *= -1; else { LIST.key = k; LIST.dir = /name|hp|happy/.test(k) ? 1 : -1; } drawList(); }
  else if (b && b.id === "crListX") toggleList(false);
  else if (b && b.classList.contains("cl-name") && ev.detail === 0) listPick(b); /* keyboard */
});
/* on press, not click: the rows are redrawn twice a second and a redraw in mid-click would lose it */
function listPick(el) { var r = el.closest("tr[data-id]"), e = r && entById[+r.dataset.id]; if (!e || e.dead) return; infoFollow(null); if (!e.held) { focusOn(e.x, e.z); if (cam.distT > 16) cam.distT = 12; } openInfo(e, -1); drawList(); }
listBody.addEventListener("pointerdown", function (ev) { if (ev.button === 0) listPick(ev.target); });
/* ---------- hover help for the command bar ---------- */
var tipEl = $("pcTip"), TIP = { el: null, timer: 0 };
function tipHtml(el) {
  var key = function (id) { var k = kbText(id); return k ? ' <kbd>' + k + "</kbd>" : ""; }, dim = function (t) { return '<span class="dim">' + t + "</span>"; };
  if (el.classList.contains("card")) {
    var o = cards.filter(function (x) { return x.el === el; })[0]; if (!o || !o.id) return "";
    var id = o.id, v = id.slice(id.indexOf(":") + 1);
    if (id.indexOf("room:") === 0) {
      var r = +v, R = ROOMS[r], fans = CR_TYPES.filter(function (t) { return MOOD[t] && MOOD[t].likes === r; }).map(function (t) { return UT[t].name; });
      return "<b>" + R.name + "</b>" + key(id) + "<p>" + R.text + "</p>" + (R.bridge ? "" : "<p>" + dim("Needs " + MIN_ROOM + " joined tiles. Great from 8 (15% bonus), grand from 16 (30%)" + (TIER_PERKS[r] ? ": " + TIER_PERKS[r].charAt(0).toLowerCase() + TIER_PERKS[r].slice(1) : "") + ".") + "</p>") + (fans.length ? "<p>" + dim("Makes happy: " + fans.join(", ") + ".") + "</p>" : "") + (roomUnlocked(r) ? "" : '<p class="warn">Research it in a Library first.</p>');
    }
    if (id.indexOf("trap:") === 0) return "<b>" + TRAPS[+v].name + "</b>" + key(id) + "<p>" + TRAPS[+v].text + "</p>" + (roomCount[R_WORK] ? "" : '<p class="warn">Needs a Workshop.</p>');
    if (id.indexOf("spell:") === 0) { var S = SPELLS[v]; return "<b>" + S.name + "</b>" + key(id) + "<p>" + S.text + "</p>" + (S.research && !unlocked[S.research] ? '<p class="warn">Research it in a Library first.</p>' : mana < S.cost() ? '<p class="warn">Not enough ember yet.</p>' : ""); }
    var U = UT[v], M = MOOD[v];
    return "<b>" + U.name + "</b><p>" + dim(U.hp + " health · hits for " + U.dmg + " · " + (U.range > 0 ? "ranged" : "melee") + (U.wage ? " · " + U.wage + " wage" : "")) + "</p>" + (M ? "<p>" + (M.likes ? "Likes a " + ROOMS[M.likes].name + ". " : "") + (M.dislikes ? "Can't stand the " + UT[M.dislikes].name + "." : "") + "</p>" : "") + (U.reqText ? "<p>" + dim(U.reqText) + "</p>" : "") + "<p>" + dim("Click to pick one up.") + "</p>";
  }
  if (el.classList.contains("tool")) return "<b>" + el.querySelector(".tl").textContent + "</b>" + key(el.dataset.tool) + "<p>" + { hand: "Pick up your creatures and drop them on your ember.", slap: "Hurry a creature along. It works faster for a while, but resents it.", dig: "Mark rock, gold or gems for your Scuttlers to dig.", sell: "Take back half the price of rooms and traps." }[el.dataset.tool] + "</p>";
  if (el.id === "pGold") return "<b>Gold</b><p>" + fmt(totalGold()) + " held. Payday in " + fmtTime(payT) + ", when your creatures are owed " + fmt(ents.reduce(function (a, c) { return a + (!c.dead && c.side === CR ? wageOf(c) : 0); }, 0)) + ".</p><p>" + dim("Click for gold over time.") + "</p>";
  if (el.classList.contains("pill")) return el.dataset.tip ? "<b>" + el.dataset.tip + "</b>" : "";
  var kid = { btnPause: "pause", btnSpeed: "speed", btnLog: "log", btnHome: "fire", rotL: "rotL", rotR: "rotR" }[el.id], lb = el.getAttribute("aria-label"); return lb ? "<b>" + lb + "</b>" + (kid ? key(kid) : el.id === "btnHelp" ? " <kbd>F1</kbd>" : "") : "";
}
function tipHide() { clearTimeout(TIP.timer); TIP.el = null; tipEl.hidden = true; }
function tipShow() {
  var el = TIP.el; if (!el || !el.isConnected || mode === "none") { tipHide(); return; }
  var h = tipHtml(el); if (!h) { tipHide(); return; }
  tipEl.innerHTML = h; tipEl.hidden = false;
  var r = el.getBoundingClientRect(), tr0 = tipEl.getBoundingClientRect(), w = tr0.width, t = tr0.height, y = r.top - t - 10; if (y < 8) y = r.bottom + 10;
  tipEl.style.transform = "translate(" + Math.round(clamp(r.left + r.width / 2 - w / 2, 8, Math.max(8, innerWidth - w - 8)) / UIZ) + "px," + Math.round(y / UIZ) + "px)";
}
document.addEventListener("pointerover", function (ev) {
  if (ev.pointerType !== "mouse") return;
  var el = ev.target.closest ? ev.target.closest(".card, .tool, .pill, .rbtn") : null; if (el === TIP.el) return;
  var quick = !tipEl.hidden; tipHide(); if (!el) return; TIP.el = el; TIP.timer = setTimeout(tipShow, quick ? 60 : 350);
});
document.addEventListener("pointerdown", tipHide, true);
Array.prototype.forEach.call(document.querySelectorAll(".pill[title]"), function (e) { e.dataset.tip = e.title; e.removeAttribute("title"); });
/* ---------- edge scrolling (Options > Controls): the view moves when the mouse is at the window's edge ---------- */
var EDGE = { x: -1, y: -1, in: false };
window.addEventListener("pointermove", function (ev) { if (ev.pointerType === "mouse") { EDGE.x = ev.clientX; EDGE.y = ev.clientY; EDGE.in = true; } }, { passive: true });
document.documentElement.addEventListener("mouseleave", function () { EDGE.in = false; });
function edgeDir() {
  var m = opts.edge || "fs"; if (m === "off" || !EDGE.in || drag || paint.on || cfg.duel || !document.hasFocus()) return null;
  if (m === "fs" && !document.fullscreenElement && !(innerHeight >= screen.height && innerWidth >= screen.width)) return null;
  var x = EDGE.x <= 2 ? -1 : EDGE.x >= innerWidth - 3 ? 1 : 0, y = EDGE.y <= 2 ? 1 : EDGE.y >= innerHeight - 3 ? -1 : 0; return x || y ? [x, y] : null;
}
var TOOLS = [
  /* no Hand, Dig or Slap buttons (the owner's wish): the plain mouse does all three. Their keys still work. */
  { id: "sell", name: "Sell", key: "V", icon: IC.sell }
];
var toolsEl = $("tools"), stripEl = $("strip"), hintEl = $("hint"), tooltipEl = $("tooltip"), trayEl = $("handTray"), toastsEl = $("toasts");
TOOLS.forEach(function (t) {
  var b = document.createElement("button");
  b.className = "tool"; b.dataset.tool = t.id; b.setAttribute("aria-pressed", "false");
  b.innerHTML = t.icon + '<span class="tl">' + t.name + "</span><kbd>" + kbText(t.id) + "</kbd>";
  b.addEventListener("click", function () { setTool(tool === t.id ? "hand" : t.id); }); /* a second click puts it away */
  toolsEl.appendChild(b);
});
stripEl.addEventListener("wheel", function (ev) { if (stripEl.scrollWidth > stripEl.clientWidth && !ev.deltaX) { ev.preventDefault(); stripEl.scrollLeft += ev.deltaY; } }, { passive: false }); /* the wheel moves along the cards */
var TAB_IC = { rooms: "tabRooms", spells: "tabSpells", traps: "tabTraps", creatures: "tabCreatures" };
Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (b) {
  b.innerHTML = IC[TAB_IC[b.dataset.tab]] + "<span>" + b.textContent + "</span>";
  b.addEventListener("click", function () {
    if (dockOpen && tab === b.dataset.tab) { setDock(false); snd("click"); return; }
    setTab(b.dataset.tab); setDock(true);
  });
});
var dockEl = $("dock"), dockOpen = true;
function setDock(open) {
  dockOpen = !!open; dockEl.classList.toggle("closed", !dockOpen);
  Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (b) { b.setAttribute("aria-expanded", dockOpen && b.dataset.tab === tab ? "true" : "false"); });
  updateCurTool();
}
function toolTab(t) { return t.indexOf("room:") === 0 ? "rooms" : t.indexOf("trap:") === 0 ? "traps" : t.indexOf("spell:") === 0 ? "spells" : null; }
var ctEl = $("curTool"), ctIco = $("ctIco"), ctName = $("ctName"), ctCost = $("ctCost");
function updateCurTool() {
  var tt = toolTab(tool || "");
  if (!tt || dockOpen) { ctEl.hidden = true; return; }
  var ico, name, cost, poor;
  if (tt === "rooms") { var R = ROOMS[+tool.slice(5)], rc = roomCost(+tool.slice(5)); ico = IC[R.icon]; name = R.name; cost = '<span class="coin"></span>' + rc + " a tile"; poor = totalGold() < rc; }
  else if (tt === "traps") { var T = TRAPS[+tool.slice(5)]; ico = IC[T.icon]; name = T.name; cost = '<span class="coin"></span>' + T.cost + " each"; poor = totalGold() < T.cost; }
  else { var S = SPELLS[tool.slice(6)], sc = S.cost(); ico = IC[S.icon]; name = S.name; cost = sc + " ember"; poor = mana < sc; }
  setText(ctIco, ico); setText(ctName, name); setText(ctCost, cost);
  ctEl.classList.toggle("poor", poor); ctEl.hidden = false;
}
$("ctBody").addEventListener("click", function () { var tt = toolTab(tool || ""); if (tt) { snd("click"); setTab(tt); setDock(true); } });
$("ctX").addEventListener("click", function () { setTool("hand"); });
function setTab(t) {
  tab = t;
  Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (b) { b.setAttribute("aria-selected", b.dataset.tab === t ? "true" : "false"); });
  buildStrip();
}
var cards = [];
function addCard(o) {
  var b = document.createElement(o.act ? "button" : "div");
  b.className = "card";
  b.innerHTML = '<span class="card-ico">' + o.icon + '</span><span class="card-name"></span><span class="card-sub"></span><span class="card-meta"></span>' + (o.key ? "<kbd>" + (o.key <= 9 ? o.key : o.id && KBD[o.id] ? kbText(o.id) : "") + "</kbd>" : "");
  o.el = b; o.nameEl = b.querySelector(".card-name"); o.subEl = b.querySelector(".card-sub"); o.metaEl = b.querySelector(".card-meta");
  if (o.act) b.addEventListener("click", function () { snd("click"); o.act(); updateCards(); });
  stripEl.appendChild(b); cards.push(o); o.update();
}
function setText(el, html) { if (el._h !== html) { el._h = html; el.innerHTML = html; } }
function buildStrip() {
  if (!uiOk("strip")) return;
  stripEl.innerHTML = ""; cards = []; stripEl.dataset.tab = tab;
  var k = 1;
  if (tab === "rooms") {
    [1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 9, 10].filter(function (r) { return r === R_BRIDGE ? mapWater : r === R_SBRIDGE ? mapLava : true; }).forEach(function (r) { var key = k++; (function (r, key) {
      var R = ROOMS[r];
      addCard({ id: "room:" + r, icon: IC[R.icon], key: key, act: function () { if (!roomUnlocked(r)) { toast("Research the " + R.name + " in a Library first."); return; } setTool("room:" + r); },
        update: function () {
          var lock = !roomUnlocked(r);
          this.el.classList.toggle("locked", lock); this.el.classList.toggle("poor", !lock && totalGold() < roomCost(r));
          this.el.setAttribute("aria-pressed", tool === "room:" + r ? "true" : "false");
          setText(this.nameEl, R.name);
          setText(this.subEl, lock ? "Locked. Research it" : '<span class="coin"></span><span class="cost">' + roomCost(r) + "</span> a tile");
          var idle = roomTotal[r] - roomCount[r];
          setText(this.metaEl, roomCount[r] + (roomCount[r] === 1 ? " tile" : " tiles") + (idle ? " · " + idle + " unfinished" : ""));
        } });
    })(r, key); });
  } else if (tab === "traps") {
    for (var tk = 1; tk <= 3; tk++) (function (tk, key) {
      var T = TRAPS[tk];
      addCard({ id: "trap:" + tk, icon: IC[T.icon], key: key, act: function () { if (!roomCount[R_WORK]) { toast(unlocked.workshop ? "Build a Workshop first." : "Research the Workshop in a Library first."); return; } setTool("trap:" + tk); },
        update: function () {
          var lock = !roomCount[R_WORK], c = 0;
          trapTiles.forEach(function (n) { if (trap[n] === tk) c++; });
          this.el.classList.toggle("locked", lock); this.el.classList.toggle("poor", !lock && totalGold() < T.cost);
          this.el.setAttribute("aria-pressed", tool === "trap:" + tk ? "true" : "false");
          setText(this.nameEl, T.name);
          setText(this.subEl, lock ? "Needs a Workshop" : '<span class="coin"></span><span class="cost">' + T.cost + "</span> each");
          setText(this.metaEl, c + " placed");
        } });
    })(tk, k++);
    addCard({ icon: IC.workshop, update: function () {
      setText(this.nameEl, "Capacity");
      setText(this.subEl, roomCount[R_WORK] ? "2 traps per Workshop tile" : unlocked.workshop ? "Build a Workshop" : "Research the Workshop");
      setText(this.metaEl, trapTiles.length + " / " + trapCap() + " used");
    } });
  } else if (tab === "spells") {
    SPELL_ORDER.forEach(function (id) {
      var S = SPELLS[id], key = k++;
      addCard({ id: "spell:" + id, icon: IC[S.icon], key: key, act: function () {
          if (S.research && !unlocked[S.research]) { toast("Research " + S.name + " in a Library first."); return; }
          if (id === "rally" && rally) { rally = null; toast("War Horn cancelled."); buildStrip(); return; }
          setTool("spell:" + id);
        },
        update: function () {
          var lock = S.research && !unlocked[S.research], c = S.cost();
          this.el.classList.toggle("locked", !!lock); this.el.classList.toggle("poor", !lock && mana < c);
          this.el.setAttribute("aria-pressed", tool === "spell:" + id ? "true" : "false");
          setText(this.nameEl, S.name);
          setText(this.subEl, lock ? "Locked. Research it" : (id === "rally" && rally ? "Active. Tap to cancel" : '<span class="cost">' + c + "</span> ember"));
          setText(this.metaEl, id === "rally" && rally ? fmtTime(rally.t) + " left" : "");
        } });
    });
    addCard({ icon: IC.research, update: function () {
      setText(this.nameEl, "Research");
      if (researchIdx >= RESEARCH.length) { setText(this.subEl, "Everything is researched"); setText(this.metaEl, ""); return; }
      var R = RESEARCH[researchIdx], f = Math.min(1, researchPts / R.pts);
      setText(this.subEl, R.name);
      setText(this.metaEl, '<span class="prog"><i style="width:' + (f * 100).toFixed(0) + '%"></i></span>');
    } });
  } else {
    addCard({ icon: IC.tabCreatures, act: function () { toggleList(); }, update: function () { setText(this.nameEl, "Full list"); setText(this.subEl, "Sort and find them" + (kbText("list") ? " (" + kbText("list") + ")" : "")); setText(this.metaEl, ""); } });
    addCard({ id: "cr:scuttler", icon: dot(UT.scuttler.col, "S"), key: k++, act: function () { pickType("scuttler"); },
      update: function () {
        var c = countType("scuttler");
        setText(this.nameEl, "Scuttler"); setText(this.subEl, "Digs, claims, hauls");
        setText(this.metaEl, c.total + " · " + c.busy + " busy");
      } });
    CR_TYPES.forEach(function (t) {
      var U = UT[t], key = k++;
      addCard({ id: "cr:" + t, icon: FACES[t] ? crFace(t, "cr-ico") : dot(U.col, U.name.charAt(0)), key: key, act: function () { pickType(t); },
        update: function () {
          var c = countType(t);
          this.el.classList.toggle("locked", c.total === 0 && !U.req());
          setText(this.nameEl, U.name);
          setText(this.subEl, c.total ? '<span class="coin"></span>' + U.wage + " wage" : U.reqText);
          setText(this.metaEl, c.total ? c.total + " · " + c.fight + " fighting" : "None yet");
        } });
    });
    addCard({ icon: IC.pay, update: function () {
      var total = 0; ents.forEach(function (c) { if (!c.dead && c.side === CR) total += wageOf(c); });
      setText(this.nameEl, "Payday"); setText(this.subEl, "in " + fmtTime(payT));
      setText(this.metaEl, '<span class="coin" style="display:inline-block;vertical-align:-1px;width:9px;height:9px"></span> ' + fmt(total) + " due");
    } });
  }
}
function updateCards() { for (var i = 0; i < cards.length; i++) cards[i].update(); if (!ctEl.hidden || (!dockOpen && toolTab(tool || ""))) updateCurTool(); }
function countType(t) {
  var r = { total: 0, busy: 0, fight: 0 };
  ents.forEach(function (e) {
    if (e.dead || e.type !== t) return; r.total++;
    if (e.st === "fight") r.fight++;
    if (e.st !== "idle" && e.goal !== "wander") r.busy++;
  });
  return r;
}
function pickType(t) {
  var best = null, score = -1;
  ents.forEach(function (e) {
    if (e.dead || e.held || e.type !== t || e.leaving) return;
    var s = e.st === "idle" || e.goal === "wander" ? 3 : e.st === "walk" ? 2 : e.st === "fight" ? 0 : 1;
    if (s > score) { score = s; best = e; }
  });
  if (!best) { toast("You don't have a " + UT[t].name + " to pick up."); return; }
  if (tool !== "hand") setTool("hand");
  if (pickUp(best)) toast("Picked up a level " + best.level + " " + UT[t].name + ".");
}
function updateTray() {
  if (!uiOk("tray")) return;
  heldDraw();
  if (!held.length || lastType === "mouse") { trayEl.hidden = true; return; } /* with a mouse they hang beside the pointer */
  trayEl.hidden = false;
  trayEl.innerHTML = held.map(function (e) { var U = UT[e.type]; return '<span class="chip" style="background:' + U.col + '">' + U.name.charAt(0) + "</span>"; }).join("") +
    "<span>" + (lastType === "mouse" ? "Right-click your floor to drop" : "Tap your floor to drop") + "</span>";
}
var lastToast = "", lastToastT = 0;
var msgLog = [], logUnread = 0;
function toast(msg, kind, at) {
  if (mode === "none") return; /* the main menu's backdrop dungeon */
  var now = performance.now();
  if (msg === lastToast && now - lastToastT < 1500) return;
  at = toastAt(at);
  msgLog.push({ t: elapsed, msg: msg, kind: kind || "", at: at }); if (msgLog.length > 80) msgLog.shift();
  var lo = document.getElementById("logOv");
  if (lo && !lo.hidden) renderLog(); else { logUnread++; var bd = document.getElementById("logBadge"); if (bd) { bd.textContent = logUnread > 9 ? "9+" : logUnread; bd.hidden = false; } }
  lastToast = msg; lastToastT = now;
  var el = document.createElement("div"); el.className = "toast" + (kind ? " " + kind : "");
  if (at && !cfg.duel) { /* a place to go: the Go button moves the view there */
    el.classList.add("has-go"); var sp = document.createElement("span"); sp.textContent = msg; el.appendChild(sp);
    var gb = document.createElement("button"); gb.className = "tgo"; gb.type = "button"; gb.textContent = "Go"; gb.setAttribute("aria-label", "Go there");
    gb.addEventListener("click", function (ev) { ev.stopPropagation(); goTo(at); el.classList.add("out"); setTimeout(function () { el.remove(); }, 300); });
    el.appendChild(gb);
  } else el.textContent = msg;
  toastsEl.appendChild(el);
  while (toastsEl.children.length > 3) toastsEl.removeChild(toastsEl.firstChild);
  setTimeout(function () { el.classList.add("out"); setTimeout(function () { el.remove(); }, 450); }, at ? 6500 : kind === "warn" ? 4500 : 3200);
}
/* where a message happened: [x, z] in world units, a unit or a tile number */
function toastAt(at) {
  if (at == null || at === false) return null;
  if (typeof at === "number") return at >= 0 && at < W * H ? [tcx(at), tcz(at)] : null;
  if (at.length === 2) return [Math.round(at[0] * 10) / 10, Math.round(at[1] * 10) / 10];
  if (at.x != null) return [Math.round(at.x * 10) / 10, Math.round(at.z * 10) / 10];
  return null;
}
function goTo(at) { if (!at || possessed) return; snd("click"); infoFollow(null); focusOn(at[0], at[1]); clampCam(); if (cam.distT > 18) cam.distT = 14; }
function renderLog() {
  var el = document.getElementById("logList"); if (!el) return;
  if (!msgLog.length) { el.innerHTML = '<p style="opacity:.7">Nothing has happened yet. Raids, arrivals, finished rooms and other events will appear here.</p>'; return; }
  el.innerHTML = msgLog.slice().reverse().map(function (m, i) { return '<div class="logrow ' + m.kind + (m.at ? ' has-go" data-i="' + (msgLog.length - 1 - i) : "") + '"><time>' + fmtTime(m.t) + '</time><span>' + m.msg.replace(/&/g, "&amp;").replace(/</g, "&lt;") + "</span>" + (m.at ? '<button class="lgo" type="button" aria-label="Go there">Go</button>' : "") + "</div>"; }).join("");
}
function openLog() { renderLog(); logUnread = 0; var bd = document.getElementById("logBadge"); if (bd) bd.hidden = true; document.getElementById("logOv").hidden = false; if (!paused) { togglePause(); logPaused = true; } }
function closeLog() { document.getElementById("logOv").hidden = true; if (logPaused && paused) togglePause(); logPaused = false; }
var logPaused = false;
function setTool(t) {
  if (t !== tool) snd("click");
  tool = t; endPaint();
  Array.prototype.forEach.call(toolsEl.children, function (b) { b.setAttribute("aria-pressed", b.dataset.tool === t ? "true" : "false"); });
  updateCards(); updateHint(); updateCurTool();
}
function updateHint() {
  if (!uiOk("hint")) return;
  var m = lastType === "mouse", s;
  if (tool === "hand") s = m ? "Click or drag on rock to dig. Click a creature to lift it. Right-click to drop, or to slap. Right-drag moves the view." : "Tap a creature to lift it, then tap your ember floor to drop it. Drag to move the view.";
  else if (tool === "slap") s = (m ? "Click" : "Tap") + " your creatures to slap them. Slapped Scuttlers work faster, but creatures resent it.";
  else if (tool === "dig") s = (m ? "Click or drag" : "Tap or drag") + " over rock to mark it for digging. Start on a marked tile to unmark.";
  else if (tool === "sell") s = "Drag over room tiles or traps to sell them for half what they cost.";
  else if (tool.indexOf("trap:") === 0) { var TT = TRAPS[+tool.slice(5)]; s = (m ? "Click" : "Tap") + " your ember floor to place a " + TT.name + ". " + TT.text; }
  else if (tool.indexOf("room:") === 0) { var R = ROOMS[+tool.slice(5)]; s = "Drag over your ember floor to build a " + R.name + ". It works once " + MIN_ROOM + " or more tiles are joined. " + R.text; }
  else if (tool.indexOf("spell:") === 0) { var S = SPELLS[tool.slice(6)]; s = S.text + " " + (m ? "Right-click to put the spell away." : "Pick the Hand to put it away."); }
  hintEl.textContent = s || "";
  updateTray();
}
var goldEl = $("gold"), goldCapEl = $("goldCap"), manaEl = $("mana"), manaMaxEl = $("manaMax"), crEl = $("crCount"), heartFill = $("heartFill"), pHeart = $("pHeart");
var raidLbl = $("raidLbl"), raidTEl = $("raidT"), pRaid = $("pRaid"), objEl = $("objective");
function objectiveBase() {
  if (owner[portalTile] !== ME) return "Dig " + dirTo(tcx(portalTile), tcz(portalTile)) + " to the purple portal. Scuttlers claim floor next to your ember, and claiming the portal opens it.";
  if (roomCount[R_LAIR] === 0) return "Build a Den of at least 4 joined tiles on your ember floor. Each den tile is a bed for one creature.";
  if (roomCount[R_HATCH] === 0) return "Build a Feastery of at least 4 joined tiles so your creatures can eat.";
  if (roomCount[R_TREAS] === 0) return "Build a Treasury to store gold, then mark gold seams for your Scuttlers to mine.";
  if (roomCount[R_LIB] < 6) return "Build a Library of 6 tiles. Mothwitches come for it and research new spells.";
  if (cfg.terrain === "flooded" && !roomCount[R_BRIDGE]) return "Water surrounds your keep. Build a Wooden Bridge from your ember floor to reach the gold beyond.";
  if (mapLava && !unlocked.stonebridge) return "Lava blocks the way. Keep researching to unlock the Stone Bridge.";
  if (roomCount[R_PRISON] === 0 && unlocked.prison) return "Build a Prison of at least 4 tiles. Heroes beaten on your ember will be dragged there and turn to your side.";
  if (altar.tile >= 0 && waveNo === 0 && !countSide("hero_raid")) return "Get ready for the first raid. Lanternbearers douse your ember, and your creatures fight harder on it.";
  if (cfg.vs && rheart && rheart.hp > 0) return "Destroy the other keeper's teal fire to the " + dirTo(rheart.x, rheart.z) + ". Heroes raid you both, so keep your own fire safe.";
  if (rheart && rheart.hp > 0 && (cfg.opp === "rival" || altar.hp <= 0)) return "Destroy the rival keeper's teal fire to the " + dirTo(rheart.x, rheart.z) + ". Their creatures will raid you too, so build up, then cast War Horn near their fire.";
  if (rheart && rheart.hp > 0) return "Two enemies: burn the Sun Altar to the " + dirTo(altar.x, altar.z) + " and destroy the rival keeper's teal fire to the " + dirTo(rheart.x, rheart.z) + ".";
  return "Burn the Sun Altar in the fortress to the " + dirTo(altar.x, altar.z) + ". Claim a path to it, then cast War Horn near the altar.";
}
var TUT = [
  { t: "Welcome to Emberdeep. Point at rock and the mouse becomes a pickaxe. Drag across the rock between your ember and the purple portal. Your Scuttlers will dig it out.", done: function () { for (var n = 0; n < N; n++) if (mark[n]) return true; return owner[portalTile] === 1; }, at: function () { return [tcx(portalTile), tcz(portalTile)]; } },
  { t: "Scuttlers dig marked rock and claim floor next to your ember. Keep marking a tunnel until they claim the portal. Creatures come through it.", done: function () { return owner[portalTile] === 1; }, at: function () { return [tcx(portalTile), tcz(portalTile)]; } },
  { t: "Open Rooms, choose Den and paint at least 4 joined tiles on your ember floor. Each den tile is a sleeping spot, and each creature builds its own nest there.", done: function () { return roomCount[R_LAIR] >= 4; }, at: function () { return [heart.x, heart.z]; } },
  { t: "Creatures need food. Paint a Feastery of at least 4 joined tiles.", done: function () { return roomCount[R_HATCH] >= 4; }, at: function () { return [heart.x, heart.z]; } },
  { t: "Paint a Treasury, then click a yellow gold seam. Scuttlers mine it and carry the gold home.", done: function () { if (!roomCount[R_TREAS]) return false; for (var n = 0; n < N; n++) if (mark[n] && tiles[n] === T_GOLD) return true; return totalGold() > cfg.startGold + 150; }, at: function () { var b = -1, bd = 1e9; for (var n = 0; n < N; n++) if (tiles[n] === T_GOLD && seen(n)) { var d = Math.hypot(tcx(n) - heart.x, tcz(n) - heart.z); if (d < bd) { bd = d; b = n; } } return b >= 0 ? [tcx(b), tcz(b)] : [heart.x, heart.z]; } },
  { t: "Wait for a creature to arrive. It walks to your fire, then to its den spot. Then click it to pick it up, and click your ember floor to drop it.", done: function () { return tut.dropped; }, at: function () { return [tcx(portalTile), tcz(portalTile)]; } },
  { t: "Right-click one of your creatures or Scuttlers to slap it. Slapped units work faster for a while, but don't overdo it.", done: function () { return tut.slapped; } },
  { t: "Open Spells and cast Possess on a creature to control it directly. Move with the joystick or WASD, attack with the button or Space, and leave with the back arrow or Esc.", done: function () { return tut.possessed; } },
  { t: "Heroes march from their fortress across the map. Creatures fight harder on your ember, use special moves, and pull back to their nests when badly hurt. Cast War Horn to rally them. The first raid is on its way now.", done: function () { return waveNo >= 1 && !ents.some(function (h) { return h.side === "hero" && h.guard < 0 && !h.dead && !h.ko; }); }, start: function () { raidT = Math.min(raidT, 45); }, at: function () { return [tcx(gateTile), tcz(gateTile)]; } }
];
function tutStep() {
  if (!tut || tut.step >= TUT.length) return null;
  while (tut.step < TUT.length && TUT[tut.step].done()) { tut.step++; if (tut.step < TUT.length) { snd("click"); if (TUT[tut.step].start) TUT[tut.step].start(); } else { toast("Tutorial complete. Burn the Sun Altar to win, or try the campaign.", "good"); cfg.firstRaid = 330; } }
  return tut.step < TUT.length ? TUT[tut.step] : null;
}
function dirTo(x, z) { var dx = x - heart.x, dz = z - heart.z, a = Math.atan2(-dz, dx), i = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8; return ["east", "north-east", "north", "north-west", "west", "south-west", "south", "south-east"][i]; }
function objective() {
  var ts = tutStep(); if (ts) return "Tutorial " + (tut.step + 1) + " of " + TUT.length + ". " + ts.t + (ts.at ? " (Tap here to look.)" : "");
  if (cfg.showcase) return "Showcase: every room is built and every creature is here, with no enemies. Look around, or dig and build as you like.";
  var pre = mode === "campaign" && run ? "Depth " + run.depth + " of " + RUN_DEPTHS + ", " + cfg.label + ". " : "";
  var sv = cfg.surviveRaids ? " Or survive " + cfg.surviveRaids + " raids (" + Math.min(waveNo, cfg.surviveRaids) + " so far)." : "";
  return pre + objectiveBase() + sv;
}
/* the gold panel */
var goldPan = $("goldPanel");
function toggleGold(on) { var open = on === undefined ? goldPan.hidden : on; if (open === !goldPan.hidden) return; if (open && mode === "none") return; goldPan.hidden = !open; goldPan._h = ""; snd("click"); if (open) { toggleList(false); drawGold(); } }
function drawGold() {
  if (goldPan.hidden) return;
  var L = GH.log.concat([[elapsed, totalGold(), GH.in, GH.wage, GH.spent]]), t1 = elapsed, span = GOLD_SPAN[(GH.span === undefined ? 1 : GH.span)], t0 = Math.max(0, t1 - span), V = L.filter(function (a) { return a[0] >= t0; });
  if (V.length < 2 && L.length > 1) V = L.slice(-2);
  var X0 = 46, X1 = 548, Y0 = 14, Y1 = 178, cap = goldCap(), mx = Math.max(100, V.reduce(function (m, a) { return Math.max(m, a[1]); }, 0));
  var st = Math.pow(10, Math.floor(Math.log10(mx))); st = mx / st > 5 ? st * 2 : mx / st > 2 ? st : st / 2; var top = Math.ceil(mx * 1.05 / st) * st, w = Math.max(1, t1 - t0);
  var px = function (t) { return X0 + (X1 - X0) * (t - t0) / w; }, py = function (g) { return Y1 - (Y1 - Y0) * g / top; }, h = "", g;
  for (g = 0; g <= top + 1; g += st) h += '<path d="M' + X0 + " " + py(g).toFixed(1) + "H" + X1 + '" class="gp-g"/><text x="' + (X0 - 7) + '" y="' + (py(g) + 4).toFixed(1) + '" text-anchor="end">' + (g >= 1000 ? (g / 1000).toFixed(g % 1000 ? 1 : 0) + "k" : g) + "</text>";
  for (var q = 0; q <= 4; q++) { var tt = t0 + w * q / 4; h += '<text x="' + px(tt).toFixed(1) + '" y="' + (Y1 + 18) + '" text-anchor="' + (q === 0 ? "start" : q === 4 ? "end" : "middle") + '">' + (q === 4 ? "Now" : fmtTime(tt)) + "</text>"; }
  if (cap <= top) h += '<path d="M' + X0 + " " + py(cap).toFixed(1) + "H" + X1 + '" class="gp-cap"/><text x="' + X1 + '" y="' + (py(cap) - 5).toFixed(1) + '" text-anchor="end">Room for ' + fmt(cap) + "</text>";
  var pts = V.map(function (a) { return px(Math.max(t0, a[0])).toFixed(1) + " " + py(a[1]).toFixed(1); }); h += '<path d="M' + pts.join("L") + "L" + px(t1).toFixed(1) + " " + Y1 + "L" + px(Math.max(t0, V[0][0])).toFixed(1) + " " + Y1 + 'Z" class="gp-a"/><path d="M' + pts.join("L") + '" class="gp-l"/>';
  V.forEach(function (a, i) { if (i && a[3] > V[i - 1][3]) h += '<circle cx="' + px(a[0]).toFixed(1) + '" cy="' + py(a[1]).toFixed(1) + '" r="4" class="gp-p"/>'; });
  var f = V[0], z = V[V.length - 1], owed = ents.reduce(function (a, c) { return a + (!c.dead && c.side === CR ? wageOf(c) : 0); }, 0), short = owed > totalGold();
  var html = '<header><h4>Gold</h4><div class="seg">' + ["5 min", "15 min", "All"].map(function (n, i) { return '<button type="button" data-span="' + i + '" aria-pressed="' + (((GH.span === undefined ? 1 : GH.span)) === i) + '">' + n + "</button>"; }).join("") + '</div><button type="button" class="gp-x" aria-label="Close">&times;</button></header>' +
    '<svg viewBox="0 0 560 204" role="img" aria-label="Gold held over time, now ' + fmt(totalGold()) + '">' + h + "</svg>" +
    '<div class="gp-n"><span>Came in <b>' + fmt(Math.max(0, z[2] - f[2])) + "</b></span><span>Wages <b>" + fmt(Math.max(0, z[3] - f[3])) + "</b></span><span>Spent <b>" + fmt(Math.max(0, z[4] - f[4])) + '</b></span></div><p class="' + (short ? "warn" : "") + '">Next payday in ' + fmtTime(payT) + ": " + fmt(owed) + " gold owed" + (short ? ". You don't have enough, and unpaid creatures get angry." : ".") + ' <span class="gp-k"></span>Dots mark paydays.</p>';
  if (goldPan._h !== html) { goldPan._h = html; goldPan.innerHTML = html; }
}
var GOLD_SPAN = [300, 900, 1e9];
goldPan.addEventListener("pointerdown", function (ev) { var b = ev.target.closest("button"); if (!b) return; if (b.dataset.span) { GH.span = +b.dataset.span; goldPan._h = ""; snd("click"); drawGold(); } else toggleGold(false); });
$("pGold").addEventListener("click", function () { toggleGold(); });
function updateHud() {
  ghTick(); if (!goldPan.hidden) { if (mode === "none" || possessed) goldPan.hidden = true; else drawGold(); }
  pcSum();
  if (cfg.duel) cineScore();
  if (possessed) $("phHp").style.width = (Math.max(0, possessed.hp) / possessed.maxhp * 100).toFixed(1) + "%";
  goldEl.textContent = fmt(totalGold()); goldCapEl.textContent = "/ " + fmt(goldCap()); $("pGold").classList.toggle("full", totalGold() >= goldCap());
  manaEl.textContent = fmt(mana); manaMaxEl.textContent = "/ " + fmt(maxMana);
  crEl.textContent = countSide(CR) + " / " + roomCount[R_LAIR];
  heartFill.style.width = (Math.max(0, heart.hp) / heart.maxhp * 100).toFixed(1) + "%";
  pHeart.classList.toggle("alert", heart.hp < heart.maxhp * 0.5);
  var raiders = 0; ents.forEach(function (e) { if (e.side === "hero" && e.guard < 0 && !e.dead && !e.ko) raiders++; });
  var rvRaid = 0; ents.forEach(function (e) { if (e.side === OCR && e.raid && !e.dead) rvRaid++; });
  if (cfg.showcase) { raidLbl.textContent = "Enemies"; raidTEl.textContent = "None"; }
  else if (rv && rheart && rheart.hp > 0 && (altar.hp <= 0 || raidT > rv.atkT) && !raiders && !pending.length) {
    if (rvRaid) { raidLbl.textContent = "Rival army"; raidTEl.textContent = rvRaid; } else { raidLbl.textContent = "Rival attack"; raidTEl.textContent = fmtTime(rv.atkT); }
  }
  else if (cfg.bot && rheart && rheart.hp > 0 && altar.hp <= 0 && !raiders && !pending.length) { raidLbl.textContent = "Rival army"; raidTEl.textContent = countSide(OCR); }
  else if (altar.hp <= 0) { raidLbl.textContent = altar.tile >= 0 ? "Raids" : "Rival"; raidTEl.textContent = altar.tile >= 0 ? "Ended" : "Beaten"; }
  else if (raiders || pending.length) { raidLbl.textContent = "Raiders"; raidTEl.textContent = raiders + pending.length; }
  else if (raidT > 5000) { raidLbl.textContent = "Raids"; raidTEl.textContent = "Later"; }
  else { raidLbl.textContent = "Raid in"; raidTEl.textContent = fmtTime(raidT); }
  pRaid.classList.toggle("alert", raiders > 0 || pending.length > 0 || raidT < 20);
  var o = objective(); if (objEl.textContent !== o) { objEl.textContent = o; }
}
/* The objective banner: one line on small screens, the whole text when tapped. A new objective opens it for a few seconds. */
var objBox = $("objectiveBox"), objT = 0;
function setObjOpen(v) { objBox.classList.toggle("open", !!v); objBox.setAttribute("aria-expanded", v ? "true" : "false"); }

/* minimap */
var mm = $("minimap"), mctx = mm.getContext("2d"), MMS = mm.width / W;
function drawMinimap() {
  for (var n = 0; n < N; n++) {
    var t = tiles[n], c;
    if (!seen(n)) { mctx.fillStyle = t === T_GOLD ? "#3a2a0c" : "#000"; mctx.fillRect((n % W) * MMS, ((n / W) | 0) * MMS, MMS, MMS); continue; }
    if (t === T_BED) c = "#000";
    else if (t === T_ROCK) c = mark[n] ? "#9a6a3a" : fort[n] ? "#6e3a28" : "#3b322c";
    else if (t === T_GOLD) c = mark[n] ? "#c99a4a" : "#8a6d2a";
    else if (t === T_GEM) c = "#7d4fb3";
    else if (t === T_HWALL) c = "#8f897c";
    else if (t === T_LAVA) c = "#d4420f";
    else if (t === T_WATER) c = "#235a75";
    else {
      var o = owner[n];
      if (o === ME) c = room[n] ? ["", "#d9a640", "#9a6f7a", "#a99a50", "#6f74b8", "#b07a4a", "#d0503a", "#7c828c", "#949259", "#8a5a30", "#8f8b84"][room[n]] : "#b5552a";
      else if (o === 2) c = "#d8d4c8";
      else if (o === 3) c = room[n] ? "#2f7d76" : "#24524e";
      else c = room[n] ? "#5a4a40" : "#5c5048";
    }
    if (struct[n] === S_HEART) c = "#ff7a2f"; else if (struct[n] === S_PORTAL || struct[n] === S_RPORTAL) c = "#b080ff"; else if (struct[n] === S_ALTAR) c = "#fff0a0"; else if (struct[n] === S_GATE) c = "#bfe3ff"; else if (struct[n] === S_RHEART) c = "#5ff0e0";
    mctx.fillStyle = c; mctx.fillRect((n % W) * MMS, ((n / W) | 0) * MMS, MMS, MMS);
  }
  ents.forEach(function (e) {
    if (e.dead || e.held || (foreign(e) && !visNow(e))) return;
    mctx.fillStyle = e.side === "hero" ? "#ffffff" : (e.side === OIMP || e.side === OCR) ? "#3ad6c8" : e.side === IMP ? "#f2b544" : "#8fd16a";
    mctx.fillRect(e.x * MMS - 1.5, e.z * MMS - 1.5, 3, 3);
  });
  var cs = [[0, 0], [vw, 0], [vw, vh], [0, vh]].map(function (p) { return groundAt(p[0], p[1]); });
  mctx.strokeStyle = "rgba(255,255,255,.8)"; mctx.lineWidth = 1.2; mctx.beginPath();
  cs.forEach(function (g, i) { var x = clamp(g[0], -5, W + 5) * MMS, y = clamp(g[1], -5, H + 5) * MMS; if (i) mctx.lineTo(x, y); else mctx.moveTo(x, y); });
  mctx.closePath(); mctx.stroke();
}
function mmJump(ev) {
  var r = mm.getBoundingClientRect();
  if (cfg.duel) { CINE.user = 10; CINE.tx = null; }
  focusOn(clamp((ev.clientX - r.left) / r.width * W, 0, W), clamp((ev.clientY - r.top) / r.height * H, 0, H));
}
mm.addEventListener("pointerdown", function (ev) { ev.preventDefault(); ev.stopPropagation(); try { mm.setPointerCapture(ev.pointerId); } catch (e) {} mm._down = true; mmJump(ev); });
mm.addEventListener("pointermove", function (ev) { if (mm._down) mmJump(ev); });
mm.addEventListener("pointerup", function () { mm._down = false; });
mm.addEventListener("pointercancel", function () { mm._down = false; });

/* tooltip */
function statusText(e) {
  if (e.side === IMP && e.carryHero) return "Dragging a prisoner";
  if (e.side === IMP && e.st === "fortify") return "Fortifying a wall";
  if (e.side === IMP) return e.st === "dig" ? "Digging" : e.st === "claim" ? "Claiming ember" : e.carry > 0 ? "Hauling " + Math.floor(e.carry) + " gold" : e.st === "walk" ? "On the move" : "Idle";
  if (e.ko && (e.st === "gwait" || e.st === "spar")) return (e.st === "spar" ? "Fighting for its freedom" : "Waiting to fight") + ", " + (e.pitWins || 0) + " of " + PIT.wins + " wins";
  if (e.ko) return e.prison >= 0 ? "Imprisoned, " + Math.floor(e.convert * 100) + "% turned" : e.carriedBy ? "Being dragged to the Prison" : "Knocked out";
  if (e.side === "hero") return e.st === "fight" ? "Fighting" : e.st === "hdig" ? "Tunnelling" : e.guard >= 0 ? "Guarding" : "Raiding";
  var s = { fight: "Fighting", sleep: "Sleeping", eat: "Eating", research: "Researching", train: "Training", pray: "Praying", watch: "Watching the bouts", spar: "Fighting a bout", dazed: "Knocked out in the pit" }[e.st];
  if (!s) s = e.leaving ? "Leaving the dungeon" : e.goal === "rally" ? "Answering the call" : e.goal === "pit" ? "Heading for the Proving Pit" : e.st === "walk" ? "On the move" : "Idle";
  var needs = [];
  if (e.hunger > 0.65) needs.push("hungry"); if (e.tired > 0.8) needs.push("tired"); if (e.happy < 0.35) needs.push("unhappy");
  return s + (needs.length ? " · " + needs.join(", ") : "");
}
function tileText(n) {
  var t = tiles[n];
  if (t === T_FLOOR && looseGold[n] > 0.5 && seen(n)) return "<b>" + Math.floor(looseGold[n]) + " loose gold</b><br><span class='dim'>Scuttlers will carry it to a Treasury when there's room</span>";
  if (!seen(n) && t === T_GOLD) return "<b>Gold seam</b><br><span class='dim'>Unexplored. You can sense the gold through the rock</span>" + (mark[n] ? "<br><span class='dim'>Marked for digging</span>" : "");
  if (!seen(n) && t !== T_BED) return "<b>Unexplored</b><br><span class='dim'>Dig closer or send creatures nearby to see what's here</span>" + (mark[n] ? "<br><span class='dim'>Marked for digging</span>" : "");
  if (struct[n] === S_HEART) return "<b>Dungeon fire</b><br><span class='dim'>" + Math.ceil(heart.hp) + " / " + heart.maxhp + " · holds " + Math.floor(heartGold) + " gold</span>";
  if (struct[n] === S_ALTAR) return "<b>Sun Altar</b><br><span class='dim'>" + Math.max(0, Math.ceil(altar.hp)) + " / " + altar.maxhp + ". Destroy it to win</span>";
  if (struct[n] === S_RPORTAL) return "<b>Portal</b><br><span class='dim'>" + (owner[n] === OTH ? "The rival keeper's. Its creatures arrive here. Claim it to cut off their supply" : owner[n] === ME ? "Yours now. The rival can't recruit while you hold it" : "Unclaimed. The rival keeper wants it") + "</span>";
  if (struct[n] === S_PORTAL) return "<b>Portal</b><br><span class='dim'>" + (owner[n] === ME ? "Yours. Creatures arrive here" : "Claim it to open it") + "</span>";
  if (struct[n] === S_GATE) return "<b>Hero gate</b><br><span class='dim'>Raids march out of here</span>";
  if (t === T_BED) return "<b>Bedrock</b>";
  if (t === T_LAVA) return "<b>Lava</b><br><span class='dim'>Only a Stone Bridge can cross it</span>";
  if (t === T_WATER) return "<b>Water</b><br><span class='dim'>Build a bridge to cross it</span>";
  if (isBr(room[n])) return "<b>" + ROOMS[room[n]].name + "</b><br><span class='dim'>Over " + (under[n] === T_LAVA ? "lava" : "water") + "</span>";
  if (t === T_GOLD) return "<b>Gold seam</b>" + (mark[n] ? "<br><span class='dim'>Marked for digging</span>" : "");
  if (t === T_GEM) return "<b>Gem seam</b><br><span class='dim'>Never runs out" + (mark[n] ? ". Marked for mining" : "") + "</span>";
  if (t === T_ROCK && fort[n]) return "<b>Fortified wall</b><br><span class='dim'>Heroes take about five times longer to break through</span>" + (mark[n] ? "<br><span class='dim'>Marked for digging</span>" : "");
  if (t === T_ROCK) return "<b>Rock</b>" + (mark[n] ? "<br><span class='dim'>Marked for digging</span>" : "");
  if (t === T_HWALL) return "<b>Fortress wall</b><br><span class='dim'>Slow to dig</span>";
  var o = owner[n], r = room[n];
  if (r && !isBr(r) && o === ME && complete(n)) {
    var tr = roomTier(n), sz = compSize[roomComp[n]];
    return "<b>" + TIER_NAMES[tr] + ROOMS[r].name + "</b><br><span class='dim'>" + sz + " tiles" + (tr === 3 ? " · 30% bonus" : tr === 2 ? " · 15% bonus. Grows grand at 16 tiles" : " · grows great at 8 tiles") + (r === R_TREAS ? " · " + Math.floor(tgold[n]) + " / " + tileStore(n) + " gold here" : "") + (tr >= 2 ? "<br>" + TIER_PERKS[r] : "") + "</span>";
  }
  var base = r ? ROOMS[r].name : o === ME ? "Ember floor" : o === 2 ? "Hero ground" : "Cold floor";
  if (trap[n]) return "<b>" + TRAPS[trap[n]].name + "</b><br><span class='dim'>" + (trap[n] === 3 ? Math.ceil(doorHp[n]) + " / 320 strength" : trap[n] === 1 && owner[n] !== ME ? "Doused, so it won't fire" : "Armed") + "</span>";
  if (r && o === ME && !complete(n)) return "<b>" + ROOMS[r].name + " (unfinished)</b><br><span class='dim'>Join " + MIN_ROOM + " or more tiles together to make it work. This one has " + compSize[roomComp[n]] + "</span>";
  var extra = r === R_TREAS ? Math.floor(tgold[n]) + " / " + tileStore(n) + " gold" : (r && o !== 1) ? "Doused. Reclaim it to use it" : o === 0 ? "Scuttlers will claim it" : "";
  return "<b>" + base + "</b>" + (extra ? "<br><span class='dim'>" + extra + "</span>" : "");
}

/* =========================================================
   Input
   ========================================================= */
var ptrs = {}, gest = null, drag = null, lastType = (window.matchMedia && window.matchMedia("(hover: none)").matches) ? "touch" : "mouse", hoverOn = false, hoverX = 0, hoverY = 0, hoverEnt = null;
var paint = { on: false, mode: 1, last: -1, warned: false };
function isPaintTool(t) { return t === "dig" || t === "sell" || t.indexOf("room:") === 0 || t.indexOf("trap:") === 0; }
function local(ev) { var r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }
function curTool() { return tool; }
function applyTile(n, first) {
  var tool = paint.tool || curTool(); /* the hand digs without swapping to the Dig tool (paint.tool) */
  if (NET.role === "guest" && tool !== "dig") { netCmd({ k: "tile", tool: tool, n: n, first: first, mode: paint.mode }); return; }
  if (tool === "dig") {
    var t = tiles[n];
    if (paint.mode === 1) {
      if (impDiggable(t)) { if (!mark[n]) { mark[n] = 1; wallDirty = true; } }
      else if (first) toast(t === T_BED ? "Bedrock can't be dug." : t === T_LAVA ? "Lava can't be dug. Cross it with a Stone Bridge." : t === T_WATER ? "Water can't be dug. Cross it with a bridge." : "Mark rock to dig it out.");
    } else if (mark[n]) { mark[n] = 0; wallDirty = true; }
    if (NET.role === "guest") netCmd({ k: "tile", tool: tool, n: n, first: first, mode: paint.mode });
  } else if (tool === "sell") sellTile(n, first);
  else if (tool.indexOf("room:") === 0) buildTile(n, +tool.slice(5), first);
  else if (tool.indexOf("trap:") === 0) placeTrap(n, +tool.slice(5), first);
}
function startPaint(lp) {
  var n = pickTile(lp[0], lp[1]);
  paint.on = true; paint.last = n; paint.warned = false; paint.mode = 1;
  if (n < 0) return;
  if ((paint.tool || tool) === "dig") paint.mode = mark[n] ? 0 : 1;
  applyTile(n, !paint.tool); /* smart digging says nothing about tiles it can't dig: that would give away what the fog hides */
}
function paintTo(lp) {
  var n = pickTile(lp[0], lp[1]);
  if (n < 0 || n === paint.last) return;
  if (paint.last < 0) { applyTile(n, false); paint.last = n; return; }
  var x0 = paint.last % W, y0 = (paint.last / W) | 0, x1 = n % W, y1 = (n / W) | 0, steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (var i = 1; i <= steps; i++) applyTile(Math.round(y0 + (y1 - y0) * i / steps) * W + Math.round(x0 + (x1 - x0) * i / steps), false);
  paint.last = n;
}
function endPaint() {
  paint.tool = null;
  if (NET.role === "guest") { var was = paint.on; paint.on = false; paint.last = -1; paint.built = 0; if (was) netCmd({ k: "endpaint" }); return; }
  paint.on = false; paint.last = -1;
  if (paint.built) {
    var r = paint.built; paint.built = 0; recount();
    var small = false;
    for (var n = 0; n < N; n++) if (room[n] === r && owner[n] === ME && !complete(n)) { small = true; break; }
    if (small) toast("A " + ROOMS[r].name + " starts working once " + MIN_ROOM + " or more of its tiles are joined together.");
    mapDirty = true;
  }
}
function unitAt(lp, type, ownOnly, radius) {
  var best = null, bd = radius || (type === "touch" ? 38 : 26);
  for (var i = 0; i < ents.length; i++) {
    var e = ents[i]; if (e.held || e.dead) continue;
    if (ownOnly && !liftable(e)) continue;
    if (foreign(e) && !visNow(e)) continue;
    var s = project(e.x + e.ox, 0.4 * (UT[e.type].scale || 1), e.z + e.oz); if (!s) continue;
    var d = Math.hypot(s[0] - lp[0], s[1] - lp[1]);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}
/* The owner asked (December 2026) not to have to swap between Hand and Dig: with the Hand, a mouse over anything that can be
   dug digs on click or drag, over a creature it lifts, and the pointer shows which (mouseCursor). Dragging from floor still
   moves the view; right-drag moves it from anywhere. Fingers keep the separate tools. */
function digTarget(n) { return n >= 0 && (seen(n) ? impDiggable(tiles[n]) && !struct[n] : tiles[n] !== T_BED); }
function smartDig(lp) { return tool === "hand" && !possessed && !cfg.duel && !unitAt(lp, "mouse", false, held.length ? 12 : 0) && digTarget(pickTile(lp[0], lp[1])); }
function primaryAction(lp, type) {
  if (tool === "hand") {
    var e = unitAt(lp, type, true, held.length ? (type === "touch" ? 16 : 12) : 0);
    if (e) { pickUp(e); return; }
    if (held.length) { var n = pickTile(lp[0], lp[1]); if (n >= 0) { var e1 = held[held.length - 1]; if (dropAt(n) !== false) dropMark(e1); } return; }
    if (type === "touch") { var dt = pickTile(lp[0], lp[1]); if (digTarget(dt) && !unitAt(lp, type, false)) { paint.tool = "dig"; paint.mode = mark[dt] ? 0 : 1; applyTile(dt, false); paint.tool = null; return; } } /* a finger's tap digs too; there is no Dig button */
    /* nothing of yours to lift: keep the details of a hero, a rival's creature, a room or a landmark open; anything else closes them */
    var fe = unitAt(lp, type, false), tn = fe ? -1 : pickTile(lp[0], lp[1]);
    if (fe) openInfo(fe, -1); else if (tn >= 0 && seen(tn) && (struct[tn] || trap[tn] || (room[tn] && !isBr(room[tn])))) openInfo(null, tn); else if (!infoEl.hidden) closeInfo();
    return;
  }
  if (tool === "slap") { var s = unitAt(lp, type, true); if (s) slap(s); return; }
  if (tool === "spell:possess") { var pe = unitAt(lp, type, true); if (pe) startPossess(pe); else toast("Click or tap one of your creatures to possess it."); return; }
  if (tool.indexOf("spell:") === 0) { var t = pickTile(lp[0], lp[1]); if (t >= 0) castSpell(tool.slice(6), t); }
}
/* right click: drop what you hold; else put a tool away; else slap the creature under the pointer. Dropping comes first, and
   a run of quick clicks counts as one drop: nobody dropped in it can be slapped until the clicking stops for 1.5 s. */
var dropAtT = -1e9, dropRun = 0;
function dropMark(e) { var now = performance.now(); if (now - dropAtT > 1500) dropRun++; dropAtT = now; e.dropRun = dropRun; }
function secondaryAction(lp) {
  var n, e;
  if (held.length) { n = pickTile(lp[0], lp[1]); e = held[held.length - 1]; if (n >= 0 && dropAt(n) !== false) dropMark(e); return; }
  if (tool !== "hand") { setTool("hand"); return; }
  e = unitAt(lp, "mouse", true); if (!e) return;
  if (e.dropRun === dropRun && performance.now() - dropAtT < 1500) { dropAtT = performance.now(); return; }
  slap(e);
}
function panTo(g0, lp) { camBasis(); var g = groundAt(lp[0], lp[1]); cam.tx += g0[0] - g[0]; cam.tz += g0[1] - g[1]; clampCam(); camBasis(); }
function twoPts() { var ids = Object.keys(ptrs), r = cv.getBoundingClientRect(); return [[ptrs[ids[0]].x - r.left, ptrs[ids[0]].y - r.top], [ptrs[ids[1]].x - r.left, ptrs[ids[1]].y - r.top]]; }
function startGesture() {
  var p = twoPts(), cx = (p[0][0] + p[1][0]) / 2, cy = (p[0][1] + p[1][1]) / 2;
  camBasis();
  gest = { d: Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) || 1, ang: Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]), g: groundAt(cx, cy) };
}
function moveGesture() {
  if (Object.keys(ptrs).length < 2) return;
  var p = twoPts(), cx = (p[0][0] + p[1][0]) / 2, cy = (p[0][1] + p[1][1]) / 2;
  var d = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) || 1, ang = Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]);
  cam.dist = cam.distT = clamp(cam.dist * gest.d / d, CAM_MIN, 34); gest.d = d;
  var da = ang - gest.ang; da = Math.atan2(Math.sin(da), Math.cos(da));
  cam.yaw += da; cam.yawT = cam.yaw; gest.ang = ang;
  panTo(gest.g, [cx, cy]);
}
cv.addEventListener("pointerdown", function (ev) {
  ev.preventDefault();
  try { cv.focus({ preventScroll: true }); } catch (e) {}
  var type = ev.pointerType === "mouse" ? "mouse" : "touch";
  if (type !== lastType) { lastType = type; updateHint(); }
  try { cv.setPointerCapture(ev.pointerId); } catch (e) {}
  ptrs[ev.pointerId] = { x: ev.clientX, y: ev.clientY, sx: ev.clientX, sy: ev.clientY, moved: false, type: type, t0: performance.now() };
  var count = Object.keys(ptrs).length, lp = local(ev);
  if (type === "touch" && count === 2) { endPaint(); drag = null; startGesture(); if (cfg.duel) { CINE.user = 10; CINE.tx = null; } return; }
  if (count > 1) return;
  camBasis();
  if (possessed) {
    if (type === "mouse" && document.pointerLockElement !== cv && cv.requestPointerLock && !FP.noLock) { fpLock(); if (fpOn()) { if (ev.button === 0) pAttack = true; return; } }
    if (type === "mouse" && ev.button === 0) pAttack = true;
    drag = { kind: "rotate", x: lp[0] }; return;
  }
  if (type === "mouse" && ev.button === 1) { drag = { kind: "rotate", x: lp[0] }; return; }
  if (type === "mouse" && ev.button === 2) { drag = { kind: "rmb", g: groundAt(lp[0], lp[1]) }; return; }
  if (type === "mouse" && ev.button !== 0) return;
  if (type === "mouse" && ev.altKey) { drag = { kind: "rotate", x: lp[0] }; return; }
  if (cfg.duel) { CINE.user = 10; CINE.tx = null; drag = { kind: "tap", g: groundAt(lp[0], lp[1]) }; return; } /* the duel: the viewer only moves the camera */
  if (isPaintTool(tool)) { startPaint(lp); return; }
  if (type === "mouse" && smartDig(lp)) { paint.tool = "dig"; startPaint(lp); return; }
  drag = { kind: "tap", g: groundAt(lp[0], lp[1]) };
  /* press and hold without moving: the info card for what's under the finger */
  var hp = ptrs[ev.pointerId], hd = drag; clearTimeout(holdT);
  holdT = setTimeout(function () { if (drag === hd && hd.kind === "tap" && !hp.moved && ptrs[ev.pointerId] === hp && Object.keys(ptrs).length === 1) { drag = null; openInfoAt(lp, type); } }, 450);
});
var holdT = 0;
cv.addEventListener("pointermove", function (ev) {
  var lp = local(ev);
  if (ev.pointerType === "mouse") { hoverOn = true; hoverX = lp[0]; hoverY = lp[1]; }
  var p = ptrs[ev.pointerId]; if (!p) return;
  p.x = ev.clientX; p.y = ev.clientY;
  if (Math.hypot(p.x - p.sx, p.y - p.sy) > 8) p.moved = true;
  if (gest) { moveGesture(); return; }
  if (paint.on) { paintTo(lp); return; }
  if (!drag) return;
  if (drag.kind === "rotate") { cam.yaw -= (lp[0] - drag.x) * 0.008; cam.yawT = cam.yaw; drag.x = lp[0]; return; }
  if ((drag.kind === "tap" || drag.kind === "rmb") && p.moved) { drag.kind = drag.kind === "rmb" ? "rpan" : "pan"; if (INFO.follow) infoFollow(null); }
  if (drag.kind === "pan" || drag.kind === "rpan") panTo(drag.g, lp);
});
function onUp(ev) {
  var p = ptrs[ev.pointerId]; delete ptrs[ev.pointerId];
  if (gest) {
    if (Object.keys(ptrs).length < 2) { gest = null; drag = null; for (var k in ptrs) ptrs[k].moved = true; }
    return;
  }
  if (paint.on) { if (!Object.keys(ptrs).length) endPaint(); return; }
  var d = drag; drag = null;
  if (!d || !p || ev.type === "pointercancel") return;
  var lp = local(ev);
  if (possessed && d.kind === "rotate" && p.type === "touch" && !p.moved) { pAttack = true; return; }
  if (cfg.duel) return;
  clearTimeout(holdT);
  if (d.kind === "tap" && !p.moved && performance.now() - p.t0 >= 450) { openInfoAt(lp, p.type); return; } /* a held press whose timer was late */
  if (d.kind === "tap") primaryAction(lp, p.type);
  else if (d.kind === "rmb") secondaryAction(lp);
}
cv.addEventListener("pointerup", onUp);
cv.addEventListener("pointercancel", onUp);
cv.addEventListener("pointerleave", function (ev) { if (ev.pointerType === "mouse") hoverOn = false; });
cv.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
cv.addEventListener("wheel", function (ev) { ev.preventDefault(); if (cfg.duel) CINE.user = 10; cam.distT = clamp(cam.distT * (1 + Math.sign(ev.deltaY) * 0.12), CAM_MIN, 34); }, { passive: false });

var keys = {};
function overlayOpen() { return (VW && VW.open) || !$("logOv").hidden || !$("help").hidden || !$("confirm").hidden || !$("end").hidden || !$("menuOv").hidden; }
window.addEventListener("keydown", function (ev) {
  if (ev.ctrlKey || ev.metaKey) return;
  if (VW && VW.open) {
    if (ev.key === "Escape") vwClose(); else if (ev.key === "ArrowLeft") vwStep(-1); else if (ev.key === "ArrowRight") vwStep(1); else if (ev.key === " ") { VW.spin = !VW.spin; vwUi(); ev.preventDefault(); }
    return;
  }
  if (overlayOpen()) {
    if (ev.key === "Escape") { if (!$("logOv").hidden) closeLog(); else if (!$("help").hidden) closeHelp(); else if (!$("confirm").hidden) $("confirm").hidden = true; else if (screenName === "pause") hideMenu(); }
    return;
  }
  var c = ev.code;
  if (cfg.duel) { var did = kbFind(kbCode(ev)); if (!/^(Escape|Arrow|NumpadDecimal)/.test(c) && !(did && /^(pan|rot|pause|speed|mute)/.test(did))) return; /* the duel: camera, pause, speed and the menu only */
    if (/^Arrow/.test(c) || (did && /^(pan|rot)/.test(did))) { CINE.user = 10; CINE.tx = null; } }
  var plain = !ev.shiftKey && !ev.altKey, id = kbFind(kbCode(ev));
  if (plain || !id) keys[c] = true; /* Shift+1 and the like pick a tool, they don't move the view */
  if (c === "Tab") { ev.preventDefault(); var order = ["rooms", "spells", "traps", "creatures"]; setTab(order[(order.indexOf(tab) + (ev.shiftKey ? 3 : 1)) % 4]); setDock(true); return; }
  if (possessed && (c === "Space" || c === "Enter")) { ev.preventDefault(); pAttack = true; return; }
  if (possessed && c === "Escape") { stopPossess(); return; }
  if (possessed && c === "KeyV") { opts.possView = opts.possView === "third" ? "first" : "third"; saveOpts(); return; }
  if (c === "Escape" && !goldPan.hidden) { toggleGold(false); return; }
  if (c === "Escape" && !listEl.hidden) { toggleList(false); return; }
  if (c === "Escape" && tool === "hand" && !held.length && !possessed) { openPause(); return; }
  if (c === "Escape") { setTool("hand"); return; }
  if (id && !KB_HOLD.test(id)) {
    ev.preventDefault(); if (ev.repeat && id !== "next") return;
    if (possessed && !/^(speed|log|mute)$/.test(id)) return; /* the hands are busy: only sound, speed and the log */
    if (cfg.duel && !/^(pause|speed|mute)$/.test(id)) return;
    kbRun(id); return;
  }
  if (c === "NumpadDecimal") { cycleSpeed(); return; }
  if (ev.key === "?" || c === "F1") { ev.preventDefault(); openHelp(); return; }
  var m = /^(Digit|Numpad)([1-9])$/.exec(c);
  if (m) {
    var list = cards.filter(function (o) { return o.act && o.key; }), o = list[+m[2] - 1];
    if (o) { o.act(); updateCards(); }
    return;
  }
  if (c.indexOf("Arrow") === 0) ev.preventDefault();
});
window.addEventListener("keyup", function (ev) { keys[ev.code] = false; });
window.addEventListener("blur", function () { keys = {}; });
function handleKeys(dt) {
  if (overlayOpen()) return;
  if (possessed) { if (kbHeld("rotL")) cam.yawT += 1.8 * dt; if (kbHeld("rotR")) cam.yawT -= 1.8 * dt; return; }
  var fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), rx = -fz, rz = fx, mx = 0, mz = 0, s = cam.dist * 1.1 * dt;
  if (kbHeld("panUp") || keys.ArrowUp) { mx += fx; mz += fz; }
  if (kbHeld("panDown") || keys.ArrowDown) { mx -= fx; mz -= fz; }
  if (kbHeld("panRight") || keys.ArrowRight) { mx += rx; mz += rz; }
  if (kbHeld("panLeft") || keys.ArrowLeft) { mx -= rx; mz -= rz; }
  var ed = edgeDir(); if (ed && !mx && !mz) { mx = rx * ed[0] + fx * ed[1]; mz = rz * ed[0] + fz * ed[1]; }
  if ((mx || mz) && INFO.follow) infoFollow(null);
  if (mx || mz) { cam.tx += mx * s; cam.tz += mz * s; }
  if (kbHeld("rotL")) cam.yawT += 1.8 * dt;
  if (kbHeld("rotR")) cam.yawT -= 1.8 * dt;
  if (kbHeld("zoomIn")) cam.distT -= 16 * dt;
  if (kbHeld("zoomOut")) cam.distT += 16 * dt;
}

/* buttons */
var pauseBtn = $("btnPause"), speedBtn = $("btnSpeed"), pausedBadge = $("pausedBadge");
function togglePause() {
  if (NET.role === "guest") { snd("click"); NET.myPause = !NET.hostPaused; netCmd({ k: "pause" }); return; } /* the host pauses for both */
  snd("click"); paused = !paused; pauseBtn.setAttribute("aria-pressed", paused ? "true" : "false"); pausedBadge.hidden = !paused; }
function cycleSpeed() { if (NET.role === "guest") { NET.mySpeed = speed % 3 + 1; netCmd({ k: "speed" }); return; } speed = speed % 3 + 1; speedBtn.innerHTML = "&times;" + speed; }
/* full screen (Android Chrome and desktop; iPhone Safari has no full screen for pages, so the buttons hide there) */
function fsOk() { var d = document.documentElement; return !!(document.fullscreenEnabled || document.webkitFullscreenEnabled) && !!(d.requestFullscreen || d.webkitRequestFullscreen); }
function fsOn() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
function fsIcon() { return svg(fsOn() ? '<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/>' : '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'); }
function toggleFs() {
  var d = document.documentElement;
  try {
    if (fsOn()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    var r = (d.requestFullscreen || d.webkitRequestFullscreen).call(d, { navigationUI: "hide" });
    if (r && r.catch) r.catch(function () { toast("Full screen isn't available here."); });
  } catch (e) { toast("Full screen isn't available here."); }
}
function fsUi() {
  var on = fsOn(), b = $("btnFs");
  if (b) { b.hidden = !fsOk() || on; /* the owner asked: hidden while full screen, since the phone shows how to leave it */ b.innerHTML = fsIcon(); b.setAttribute("aria-label", on ? "Leave full screen" : "Full screen"); b.setAttribute("aria-pressed", on ? "true" : "false"); }
  var m = menuSheet && menuSheet.parentNode && menuOv.querySelector(".mm-fs"); if (m) { m.hidden = on; m.innerHTML = fsIcon(); m.setAttribute("aria-label", on ? "Leave full screen" : "Full screen"); }
  setTimeout(resize, 120);
}
document.addEventListener("fullscreenchange", fsUi); document.addEventListener("webkitfullscreenchange", fsUi);
$("btnFs").addEventListener("click", function () { snd("click"); toggleFs(); });
fsUi();
pauseBtn.addEventListener("click", togglePause);
speedBtn.addEventListener("click", cycleSpeed);
$("rotL").addEventListener("click", function () { cam.yawT += Math.PI / 4; });
$("rotR").addEventListener("click", function () { cam.yawT -= Math.PI / 4; });
$("phRelease").addEventListener("click", function () { stopPossess(); });
var joyEl = $("joy"), knob = $("joyKnob");
function joyMove(ev) {
  var r = joyEl.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, rad = r.width / 2;
  var dx = (ev.clientX - cx) / rad, dy = (ev.clientY - cy) / rad, l = Math.hypot(dx, dy);
  if (l > 1) { dx /= l; dy /= l; }
  joyV.x = dx; joyV.y = -dy;
  knob.style.transform = "translate(" + (dx * rad * 0.6).toFixed(1) + "px," + (dy * rad * 0.6).toFixed(1) + "px)";
}
joyEl.addEventListener("pointerdown", function (ev) { ev.preventDefault(); ev.stopPropagation(); joyPtr = ev.pointerId; try { joyEl.setPointerCapture(ev.pointerId); } catch (e) {} joyMove(ev); });
joyEl.addEventListener("pointermove", function (ev) { if (ev.pointerId === joyPtr) joyMove(ev); });
function joyEnd(ev) { if (ev.pointerId !== joyPtr) return; joyPtr = null; joyV.x = joyV.y = 0; knob.style.transform = ""; }
joyEl.addEventListener("pointerup", joyEnd); joyEl.addEventListener("pointercancel", joyEnd);
$("phAttack").addEventListener("pointerdown", function (ev) { ev.preventDefault(); ev.stopPropagation(); pAttack = true; });
$("btnHome").addEventListener("click", function () { focusOn(heart.x, heart.z - 2); });
var wasPaused = false;
function helpKeys() {
  var k = function () { return Array.prototype.map.call(arguments, kbText).filter(Boolean).join(", ") || "No key"; };
  $("helpKeys").innerHTML = [["Left click or drag", "On rock or gold: dig it. On a dig mark: take it off"], ["Left click", "Lift a creature, or keep a hero's or room's details open"], ["Right click", "Drop what you hold, slap a creature, or put a tool or spell away"], ["Right drag, arrows", "Move the view (also " + k("panUp", "panLeft", "panDown", "panRight") + ")"],
    ["Wheel", "Zoom. Right in, the view drops low (also " + k("zoomIn", "zoomOut") + ")"], ["Middle drag", "Rotate (also " + k("rotL", "rotR") + ")"], [k("sell"), "Sell, also the coin beside the map"],
    ["Tab, 1 to 9", "Switch tab, pick a card"], [k("room:1") + "...", "Pick a room from any tab"], [k("spell:summon") + "...", "Pick a spell or trap from any tab"], [k("list"), "Creature list"], [k("next"), "Next creature that needs you"],
    [k("pause", "speed", "fire"), "Pause, game speed, go to fire"], [k("save1", "view1"), "Save a view, go back to it"], ["Possess", "Mouse to look, move keys to walk, click or Space to strike, V to change the view, Escape to leave"], [k("gold"), "Gold over time"]
  ].map(function (r) { return "<dt>" + escH(r[0]) + "</dt><dd>" + escH(r[1]) + "</dd>"; }).join("");
}
function openHelp() { helpKeys(); wasPaused = paused; if (!paused) togglePause(); $("help").hidden = false; $("helpClose").focus(); }
function closeHelp() { $("help").hidden = true; try { localStorage.setItem(HELP_KEY, "1"); } catch (e) {} if (paused && !wasPaused) togglePause(); }
$("btnHelp").addEventListener("click", openHelp);
function objTap() {
  clearTimeout(objT);
  var ts = tut && tut.step < TUT.length ? TUT[tut.step] : null;
  if (ts && ts.at) { var p = ts.at(); focusOn(p[0], p[1]); setObjOpen(true); return; }
  setObjOpen(!objBox.classList.contains("open"));
}
$("objectiveBox").addEventListener("click", objTap);
$("objectiveBox").addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); objTap(); } });
$("btnLog").addEventListener("click", openLog); $("logClose").addEventListener("click", closeLog);
$("logList").addEventListener("click", function (ev) { var r = ev.target.closest ? ev.target.closest(".logrow.has-go") : null; if (!r) return; var m = msgLog[+r.dataset.i]; if (m && m.at) { closeLog(); goTo(m.at); } });
$("logOv").addEventListener("click", function (ev) { if (ev.target.id === "logOv") closeLog(); });

$("helpClose").addEventListener("click", closeHelp);
$("btnNew").addEventListener("click", function () { openPause(); });
$("cNo").addEventListener("click", function () { $("confirm").hidden = true; });
$("cYes").addEventListener("click", function () { leaveGame(); });
$("endNew").addEventListener("click", function () { $("end").hidden = true; ACTS.main(); });

/* =========================================================
   Per-frame visuals
   ========================================================= */
function animateWorld(t, dt) {
  animateCenterpieces(t);
  emberMat.opacity = 0.2 + 0.07 * Math.sin(t * 1.7);
  if (waterTex.offset) { waterTex.offset.x = (t * 0.012) % 1; waterTex.offset.y = (t * 0.02) % 1; }
  if (lavaTex.offset) { lavaTex.offset.x = (t * 0.03) % 1; lavaTex.offset.y = (t * 0.017) % 1; }
  var i, n;
  var useH = !!(SC.hen && SC.hen.lit), useP = !!(SC.piglet && SC.piglet.lit), nh = 0, np = 0;
  for (i = 0; i < henList.length; i++) {
    n = henList[i];
    var pig = useP && henPig[n], gone = henGone[n] > elapsed;
    /* each animal wanders its own looping path round its tile, speeding up and stopping now and then; it faces where it walks */
    var hs = hash(n, i, 7), sp = pig ? 0.22 + hs * 0.1 : 0.32 + hs * 0.18, ph = i * 1.93 + hs * 9, amp = pig ? 0.24 : 0.3;
    var pnow = t * sp + 1.8 * sp * Math.sin(t * 0.5 + ph), vel = 1 + 0.9 * Math.cos(t * 0.5 + ph); /* vel: speed as a share of sp, never below 0.1 */
    var wx = function (q) { return amp * (0.7 * Math.sin(q + ph) + 0.3 * Math.sin(q * 2.3 + ph * 3)); }, wz = function (q) { return amp * (0.65 * Math.cos(q * 0.8 + ph * 2) + 0.35 * Math.cos(q * 1.9 + ph)); };
    var cx = tcx(n) + wx(pnow), cz = tcz(n) + wz(pnow), hr = Math.atan2(wx(pnow + 0.05) - wx(pnow), wz(pnow + 0.05) - wz(pnow));
    var hy = vel > 0.35 ? Math.abs(Math.sin(t * (pig ? 9 : 11) + i)) * (pig ? 0.012 : 0.025) : 0;
    if (pig) {
      if (!gone) put(imPigS, np++, cx, hy, cz, 1, 1, 1, hr);
      if (!useH) { put(imHen, i, 0, -2, 0, 0.001, 0.001, 0.001); put(imHenHead, i, 0, -2, 0, 0.001, 0.001, 0.001); put(imComb, i, 0, -2, 0, 0.001, 0.001, 0.001); }
      continue;
    }
    if (useH) { if (!gone) put(imHenS, nh++, cx, hy, cz, 1, 1, 1, hr); continue; }
    if (gone) { put(imHen, i, cx, -2, cz, 0.001, 0.001, 0.001); put(imHenHead, i, cx, -2, cz, 0.001, 0.001, 0.001); put(imComb, i, cx, -2, cz, 0.001, 0.001, 0.001); continue; }
    put(imHen, i, cx, 0.1 + hy, cz, 0.1, 0.09, 0.13, hr);
    var fx = Math.sin(hr) * 0.11, fz = Math.cos(hr) * 0.11;
    put(imHenHead, i, cx + fx, 0.2 + hy, cz + fz, 0.055, 0.055, 0.055);
    put(imComb, i, cx + fx, 0.255 + hy, cz + fz, 0.02, 0.04, 0.05, hr);
  }
  var nOld = useH ? 0 : henList.length;
  fin(imHen, nOld); fin(imHenHead, nOld); fin(imComb, nOld); fin(imHenS, nh); fin(imPigS, np);
  for (i = 0; i < flameList.length; i++) {
    var f = flameList[i], s = f[3];
    put(imFlame, i, f[0], f[1], f[2], s * 0.55, s * 1.7, s * 0.55);
  }
  fin(imFlame, flameList.length);
  updateAtmos(t, rdtA);
  var hf = Math.max(0, heart.flash);
  heartCrystal.rotation.y = reduceMotion ? 0 : t * 0.7; rheartCrystal.rotation.y = reduceMotion ? 0 : -t * 0.7; rheartRing.rotation.z = t * 0.6;
  heartCrystal.position.y = 1.05 + (reduceMotion ? 0 : Math.sin(t * 1.4) * 0.06);
  var hs = 1 + hf * 1.5; heartCrystal.scale.set(0.3 * hs, 0.42 * hs, 0.3 * hs);
  heartRingA.rotation.z = t * 0.5; heartRingB.rotation.y = t * 0.8;
  heartLight.intensity = 1.6 + 0.5 * Math.sin(t * 2) + hf * 4;
  heartFlame.quaternion.copy(camera.quaternion); heartFlame.material.uniforms.uI.value = 0.55 + 0.6 * Math.max(0, heart.hp / (heart.maxhp || 1)) + hf * 2;
  if (rheart) { rheartFlame.quaternion.copy(camera.quaternion); rheartFlame.material.uniforms.uI.value = 0.55 + 0.6 * Math.max(0, rheart.hp / (rheart.maxhp || 1)) + Math.max(0, rheart.flash || 0) * 2; }
  var pOpen = owner[portalTile] === ME;
  fxU.uT.value += rdtA * (reduceMotion ? 0.35 : 1); fxU.uPx.value = vh * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360));
  updatePortals(rdtA); updateShocks(rdtA);
  portalLight.intensity = (pOpen ? 1.3 : 0.35) + portalFx.u.uPulse.value * 3.5;
  if (altar.hp > 0) altarAlive = true; else if (altarAlive) { altarAlive = false; if (altar.tile >= 0 && seen(altar.tile)) altarBlast(altar.x, altar.z); }
  altarBoom = Math.max(0, altarBoom - rdtA * 0.8); raysU.uI.value = 0.8 + 0.2 * Math.sin(t * 1.3) + Math.max(0, altar.flash) * 2;
  altarSun.rotation.y = t * 0.6; altarLight.intensity = altar.hp > 0 ? 1.5 + 0.3 * Math.sin(t * 1.3) + Math.max(0, altar.flash) * 3 : altarBoom * 8;
  altarG.visible = altar.hp > 0 && seen(altar.tile); altarLight.userData.off = altar.tile < 0; if (altar.tile < 0 || !seen(altar.tile)) altarLight.intensity = 0;
  gateG.visible = seen(gateTile); portalG.visible = true; rportalG.visible = rportalTile >= 0; rheartG.visible = !!rheart && seen(rheart.tile);
  var gw = raidT < 20 || pending.length ? 1 : 0;
  veilU.uW.value += (gw - veilU.uW.value) * Math.min(1, rdtA * 1.5); gateLight.intensity = seen(gateTile) ? 0.8 + gw * 1.4 : 0;
  if (!seen(portalTile)) portalLight.intensity = 0;
  if (rally) { rallyG.visible = true; rallyG.position.set(rally.x, 0, rally.z); rallyFlag.rotation.y = Math.sin(t * 3) * 0.3; }
  else rallyG.visible = false;
}
var AMB_SND = { drip: 1, cluck: 1, page: 1, thwack: 1, crackle: 1, anvil: 1, wind: 1, chime: 1, chain: 1, snore: 1 }, ambMul = 1, ZOOM_SND = 11;
var rdtA = 0.016, ambT = 1, roomSndTiles = [], roomSndDirty = true;
var BNC = { t: 0, src: new Float32Array(N * 3), a: new Float32Array(N * 3), b: new Float32Array(N * 3), cur: new Float32Array(N * 3), px: new Uint16Array(N * 4), on: false };
/* what a floor adds to the light it throws back */
var BNC_TINT = {}; BNC_TINT[R_TREAS] = [1.25, 1.05, 0.55]; BNC_TINT[R_GRAVE] = [0.8, 1, 0.8]; BNC_TINT[R_TEMPLE] = [1.15, 1.05, 0.9]; BNC_TINT[R_LIB] = [1.05, 0.95, 0.85]; BNC_TINT[R_TRAIN] = [1.1, 1.05, 0.9]; BNC_TINT[R_PRISON] = [0.8, 0.85, 0.9]; BNC_TINT[R_PIT] = [1.15, 0.9, 0.75];
function bounceTick(dt) {
  var B = THREE.BOUNCE; if (!B) return;
  B.k.z = opts.pc.bounce === "off" ? 0 : 3.8; /* 1.2 in the game's light units: every light here is times PI */ if (!B.k.z) return;
  BNC.t -= dt; if (BNC.t > 0) return; BNC.t = 0.12;
  var S = BNC.src, A = BNC.a, O = BNC.b, i, n, k, x, y; S.fill(0);
  function put(px, pz, r, g, b) { var X = Math.floor(px), Y = Math.floor(pz); if (!inb(X, Y)) return; var m = Y * W + X; if (cfg.fog && !explored[m]) return; m *= 3; S[m] += r; S[m + 1] += g; S[m + 2] += b; }
  if (heart) { var hp = 0.4 + 0.6 * heart.hp / heart.maxhp; put(heart.x, heart.z, 3.2 * hp, 1.35 * hp, 0.45 * hp); }
  if (rheart && rheart.hp > 0) put(rheart.x, rheart.z, 0.5, 2.1, 1.9);
  if (altar && altar.hp > 0 && altar.tile >= 0) put(altar.x, altar.z, 2, 1.8, 1.2);
  if (portalTile >= 0 && owner[portalTile] === ME) put(tcx(portalTile), tcz(portalTile), 0.9, 0.55, 1.5);
  for (i = 0; i < flameList.length; i++) { var f = flameList[i], q = 0.16 + Math.min(0.2, f[3]) * 2.6; put(f[0], f[2], q, q * 0.52, q * 0.2); }
  for (n = 0; n < N; n++) if ((tiles[n] === T_LAVA || (tiles[n] === T_FLOOR && under[n] === T_LAVA)) && (!cfg.fog || explored[n])) { S[n * 3] += 0.42; S[n * 3 + 1] += 0.13; S[n * 3 + 2] += 0.03; }
  A.set(S);
  for (k = 0; k < 9; k++) { /* each pass hands light on to the open tiles beside it; walls stop it */
    for (y = 1; y < H - 1; y++) for (x = 1; x < W - 1; x++) {
      n = y * W + x; if (tiles[n] !== T_FLOOR && !liquid(tiles[n])) continue;
      var m = n * 3, u = m - W * 3, d = m + W * 3, tn = BNC_TINT[room[n]];
      for (i = 0; i < 3; i++) O[m + i] = S[m + i] + 0.215 * (A[m - 3 + i] + A[m + 3 + i] + A[u + i] + A[d + i]) * (tn ? Math.min(1.12, tn[i]) : 1);
    }
    var sw = A; A = O; O = sw;
  }
  var C = BNC.cur, P = BNC.px, hf = THREE.DataUtils.toHalfFloat;
  for (n = 0; n < N; n++) { var op = tiles[n] === T_FLOOR || liquid(tiles[n]), pk = op ? Math.max(A[n * 3], A[n * 3 + 1], A[n * 3 + 2]) : 0, sq = pk > 0 ? Math.min(1.15, 0.8 * Math.sqrt(pk)) / pk : 0; /* the square root carries a little of it far down the halls */ for (i = 0; i < 3; i++) { m = n * 3 + i; C[m] += (A[m] * sq - C[m]) * (BNC.on ? 0.3 : 1); P[n * 4 + i] = hf(C[m]); } P[n * 4 + 3] = 15360; }
  if (!BNC.on) { BNC.on = true; B.tex.dispose(); B.tex.image = { data: P, width: W, height: H }; B.k.x = 1 / W; B.k.y = 1 / H; }
  B.tex.needsUpdate = true;
}
function lavaScan() {
  var B = {}, out = [];
  for (var n = 0; n < N; n++) { var t0 = tiles[n] === T_FLOOR && under[n] ? under[n] : tiles[n]; if (t0 !== T_LAVA) continue;
    var x = n % W, y = (n / W) | 0, k = ((y / 3) | 0) * 1000 + ((x / 3) | 0), b = B[k] || (B[k] = [0, 0, 0]); b[0] += tcx(n); b[1] += tcz(n); b[2]++; }
  for (var k in B) { var b = B[k]; out.push([b[0] / b[2], b[1] / b[2], b[2]]); }
  LAVA.blocks = out;
}
function lavaTick(t, dt) {
  bounceTick(dt);
  LAVA.t -= dt; if (LAVA.t <= 0) { LAVA.t = 1; lavaScan(); }
  var L = LAVA.blocks, near = [];
  for (var i = 0; i < L.length; i++) { var d = (L[i][0] - cam.tx) * (L[i][0] - cam.tx) + (L[i][1] - cam.tz) * (L[i][1] - cam.tz); if (d < 400 && (!cfg.fog || seen(ti({ x: L[i][0], z: L[i][1] })))) near.push([d, L[i], i]); }
  near.sort(function (a, b) { return a[0] - b[0]; });
  for (i = 0; i < lavaPool.length; i++) {
    var lp = lavaPool[i]; if (i >= near.length) { lp.intensity = 0; continue; }
    var bl = near[i][1], sd = near[i][2]; lp.position.set(bl[0], 0.55, bl[1]);
    lp.intensity = (0.55 + 0.11 * bl[2]) * (0.88 + 0.12 * Math.sin(t * 1.3 + sd * 1.7) + 0.05 * Math.sin(t * 3.1 + sd));
  }
}
function updateAtmos(t, dt) {
  lavaTick(t, dt);
  var tx = cam.tx, tz = cam.tz, i, f;
  nearFlames.length = 0;
  for (i = 0; i < flameList.length; i++) { f = flameList[i]; var d = (f[0] - tx) * (f[0] - tx) + (f[2] - tz) * (f[2] - tz); if (d < 420 && (!cfg.fog || seen(ti({ x: f[0], z: f[2] })))) nearFlames.push([d, f, i]); }
  nearFlames.sort(function (a, b) { return a[0] - b[0]; });
  var li = 0;
  for (i = 0; i < nearFlames.length && li < torchPool.length; i++) { f = nearFlames[i][1]; if (f[3] < 0.07) continue; var L = torchPool[li++], fl = flameFlick(fxU.uT.value, nearFlames[i][2]);
    if (!paused && nearFlames[i][0] < 196 && Math.random() < 0.9 * dt * Math.min(1, f[3] * 8)) spark(f[0] + (Math.random() - 0.5) * f[3] * 0.6, f[1] + f[3] * 1.6, f[2] + (Math.random() - 0.5) * f[3] * 0.6, (Math.random() - 0.5) * 0.12, 0.35 + Math.random() * 0.4, (Math.random() - 0.5) * 0.12, Math.random() < 0.5 ? 0xff7a2a : 0xffb050, 0.9 + Math.random() * 0.8, 0.012 + f[3] * 0.08, -0.05); L.position.set(f[0], f[1] + 0.2, f[2]); L.intensity = (f[3] > 0.1 ? 1.5 : 1.05) * fl; L.distance = f[3] > 0.1 ? 5.2 : 4.2; }
  for (; li < torchPool.length; li++) torchPool[li].intensity = 0;
  for (i = 0; i < glowPool.length; i++) {
    var sp = glowPool[i]; if (i >= nearFlames.length) { sp.visible = false; continue; }
    f = nearFlames[i][1]; var k = 0.85 + 0.15 * Math.sin(t * 9 + nearFlames[i][2]); sp.visible = true; sp.position.set(f[0], f[1] + f[3] * 0.6, f[2]); var gs = f[3] * 7 * k; sp.scale.set(gs, gs, 1); sp.material.opacity = 0.55 * k;
  }
  heartGlow.position.set(heart.x, 1.05, heart.z); var hg = 3.0 + Math.sin(t * 1.4) * 0.25; heartGlow.scale.set(hg, hg, 1); heartLight.intensity = 2.2 + Math.sin(t * 1.4) * 0.3 + Math.sin(t * 7.1) * 0.1;
  var dp = dustGeo.attributes.position.array;
  for (i = 0; i < DUST_N; i++) {
    var ix = i * 3; dp[ix] += dustVel[ix] * dt; dp[ix + 1] += dustVel[ix + 1] * dt + Math.sin(t * 0.7 + i) * 0.002; dp[ix + 2] += dustVel[ix + 2] * dt;
    if (dp[ix] < tx - 10) dp[ix] += 20; else if (dp[ix] > tx + 10) dp[ix] -= 20;
    if (dp[ix + 2] < tz - 10) dp[ix + 2] += 20; else if (dp[ix + 2] > tz + 10) dp[ix + 2] -= 20;
    if (dp[ix + 1] < 0.15) dp[ix + 1] = 2.3; else if (dp[ix + 1] > 2.4) dp[ix + 1] = 0.2;
  }
  dustGeo.attributes.position.needsUpdate = true;
  var ep = embGeo.attributes.position.array;
  for (i = 0; i < EMB_N; i++) {
    embLife[i] -= dt;
    if (embLife[i] <= 0) {
      var src = nearFlames.length && Math.random() < 0.75 ? nearFlames[Math.floor(Math.random() * Math.min(10, nearFlames.length))][1] : null;
      if (src && src[3] >= 0.1) { ep[i * 3] = src[0] + (Math.random() - 0.5) * 0.2; ep[i * 3 + 1] = src[1] + 0.1; ep[i * 3 + 2] = src[2] + (Math.random() - 0.5) * 0.2; }
      else { ep[i * 3] = heart.x + (Math.random() - 0.5) * 0.8; ep[i * 3 + 1] = 0.6; ep[i * 3 + 2] = heart.z + (Math.random() - 0.5) * 0.8; }
      embLife[i] = 1 + Math.random() * 2;
    } else { ep[i * 3 + 1] += dt * (0.5 + (i % 5) * 0.08); ep[i * 3] += Math.sin(t * 3 + i) * dt * 0.15; ep[i * 3 + 2] += Math.cos(t * 2.6 + i) * dt * 0.15; }
  }
  embGeo.attributes.position.needsUpdate = true;
  sparkleTick(t, dt);
  ambientTick(dt);
}
function sparkleTick(t, dt) {
  if (Math.random() > dt * 6) return;
  var n = Math.floor(Math.random() * N); var tries = 0;
  while (tries++ < 40) { n = Math.floor(Math.random() * N); if (((room[n] === R_TREAS && tgold[n] > 1) || looseGold[n] > 1) && seen(n) && Math.hypot(tcx(n) - cam.tx, tcz(n) - cam.tz) < 12) { burst(tcx(n) + (Math.random() - 0.5) * 0.5, 0.3, tcz(n) + (Math.random() - 0.5) * 0.5, 1, 0xfff0a0, 0.3, -0.2); return; } }
}
function ambientTick(dt) {
  ambT -= dt; if (ambT > 0 || paused || !AU.ctx) return;
  ambT = 0.7 + Math.random() * 1.3;
  if (cam.dist > ZOOM_SND) return;
  ambMul = clamp((ZOOM_SND - cam.dist) / 3, 0.3, 1.4);
  if (roomSndDirty) { roomSndDirty = false; roomSndTiles = []; for (var n = 0; n < N; n++) if (room[n] && owner[n] === ME && tiles[n] === T_FLOOR && complete(n)) roomSndTiles.push(n); }
  var near = roomSndTiles.filter(function (n) { return Math.hypot(tcx(n) - cam.tx, tcz(n) - cam.tz) < 13; });
  if (Math.random() < 0.22) { var rx = cam.tx + (Math.random() - 0.5) * 16, rz = cam.tz + (Math.random() - 0.5) * 16; snd("drip", rx, rz); return; }
  if (!near.length) return;
  var t0 = near[Math.floor(Math.random() * near.length)], r = room[t0], x = tcx(t0), z = tcz(t0);
  var map = {}; map[R_HATCH] = "cluck"; map[R_LIB] = "page"; map[R_TRAIN] = "thwack"; map[R_SHRINE] = "crackle"; map[R_WORK] = "anvil"; map[R_GRAVE] = "wind"; map[R_TEMPLE] = "chime"; map[R_PRISON] = "chain"; map[R_LAIR] = "snore"; map[R_PIT] = "crackle";
  if (map[r]) snd(map[r], x, z);
}
function voice(e, kind) {
  if (!AU.ctx || AU.ctx.state !== "running" || opts.vol <= 0 || !e) return;
  var now = AU.ctx.currentTime; e.vT = e.vT || 0; if (now - e.vT < 1.2) return; e.vT = now;
  if (cam.dist > ZOOM_SND && e !== possessed) return;
  var dd = Math.hypot(e.x - cam.tx, e.z - cam.tz); if (dd > 12) return;
  var v = clamp(1.1 - dd / 12, 0.1, 1) * clamp((ZOOM_SND + 1 - cam.dist) / 3, 0.3, 1.3), P0 = { gnarl: [90, "sawtooth"], cinderwisp: [520, "triangle"], mothwitch: [880, "triangle"], bonewarden: [180, "square"], ashdrake: [70, "sawtooth"], gravewight: [140, "sine"], cindermonk: [200, "sine"], scuttler: [700, "square"] }[e.type] || [300, "triangle"];
  var f = P0[0] * (kind === "hurt" ? 1.25 : kind === "happy" ? 1.15 : 1) * (0.92 + Math.random() * 0.16), d = kind === "attack" ? 0.22 : 0.3;
  if (e.type === "bonewarden") { for (var k = 0; k < 4; k++) tone(900 + Math.random() * 600, 0.03, "square", 0.03 * v, { delay: k * 0.045 }); return; }
  if (e.type === "cinderwisp") noise(0.25, 0.12 * v, "bandpass", 3000, { q: 2, to: 6000 });
  tone(f, d, P0[1], 0.07 * v, { to: f * (kind === "hurt" ? 0.6 : kind === "attack" ? 0.8 : 1.3), lp: 1600 });
  if (e.type === "gnarl" || e.type === "ashdrake") noise(d, 0.08 * v, "lowpass", 500, { to: 200 });
}
var VIEWF = new THREE.Frustum(), VIEWM = new THREE.Matrix4(), VIEWS = new THREE.Sphere(new THREE.Vector3(), 2.4);
/* a unit well out of the picture is neither drawn nor animated: with a full dungeon that was most of the cost of a frame */
function outOfView(x, z) { VIEWS.center.set(x, 0.6, z); return !VIEWF.intersectsSphere(VIEWS); }
function updateEntityMeshes(dt, t) {
  camera.updateMatrixWorld(); VIEWF.setFromProjectionMatrix(VIEWM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  for (var i = 0; i < ents.length; i++) {
    var e = ents[i], m = e.mesh, ud = m.userData, U = UT[e.type];
    if (e.held || e.dead || (foreign(e) && !visNow(e))) { m.visible = false; e.bar.visible = false; continue; }
    m.visible = true;
    var wantRing = e.side === OCR || e.side === OIMP; /* the other keeper's units wear a teal ring, from this page's point of view */
    if (wantRing !== !!(e.ring && e.ring.parent === m)) {
      if (e.ring && e.ring.parent) e.ring.parent.remove(e.ring);
      if (wantRing) { if (!e.ring) { e.ring = new THREE.Mesh(gTorus, rivalRingMat); e.ring.rotation.x = Math.PI / 2; e.ring.position.y = 0.03; e.ring.scale.set(0.32, 0.32, 0.3); } m.add(e.ring); }
    }
    var bk = e.side === CR ? "cr" : e.side === IMP ? "imp" : e.side === OCR ? "rcr" : e.side === OIMP ? "rimp" : e.side, bm = barMats[bk] || barMats[e.side];
    if (bm && e.bar.userData.fg.material !== bm) e.bar.userData.fg.material = bm;
    var moving = (e.path.length > 0 && (e.st === "walk" || e.st === "fight" || e.st === "spar")) || (e.st === "spar" && e.sparMv) || (isPoss(e) && e.pmove);
    var down = e.ko ? e.st !== "spar" && e.st !== "gwait" : e.st === "dazed"; /* a prisoner in the pit is on its feet */
    e.anim += dt * (moving ? 11 : 3);
    var lift = U.hover ? 0.1 + Math.sin(t * 3 + e.id) * 0.05 : moving ? Math.abs(Math.sin(e.anim)) * 0.06 : 0;
    if (e.cheer > 0) { if (!paused) e.cheer -= dt * Math.min(speed, 2); lift += Math.abs(Math.sin(e.cheer * 9)) * 0.16; }
    if (e.carriedBy) lift = 0.5;
    m.position.set(e.x + e.ox, lift, e.z + e.oz);
    if (outOfView(e.x, e.z) || (e === possessed && fpOn())) { m.visible = false; e.bar.visible = false; m.rotation.y = e.heading; continue; }
    var da = e.heading - m.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da));
    m.rotation.y += da * Math.min(1, dt * 12);
    m.rotation.z = e.st === "sleep" || down ? 1.25 : 0;
    var sc = (U.scale || 1) * (1 + Math.max(0, e.flash) * 1.1), sy = 1, sxz = 1;
    m.rotation.x = 0;
    if (!ud.mixer && !reduceMotion) {
      if (moving) { m.rotation.x = 0.1; sy = 1 + Math.sin(e.anim * 2) * 0.045; sxz = 1 - Math.sin(e.anim * 2) * 0.025; }
      else if (e.st === "eat") m.rotation.x = 0.25 + Math.max(0, Math.sin(e.anim * 4)) * 0.35;
      else if (e.st === "research") m.rotation.x = 0.15 + Math.sin(t * 1.3 + e.id) * 0.05;
      else if (e.st === "pray") { m.rotation.x = 0.3; sy = 0.85; }
      else if (e.st !== "sleep") { sy = 1 + Math.sin(t * 2.2 + e.id) * 0.02; }
      if (e.atkAnim > 0) { var la = Math.sin((1 - e.atkAnim / 0.35) * Math.PI); m.rotation.x += la * 0.25; sy *= 1 - la * 0.06; sxz *= 1 + la * 0.05; }
    }
    if (e.st === "sleep" && !paused) { e.zT = (e.zT || 0) - dt; if (e.zT <= 0) { e.zT = 2.4 + Math.random(); if (Math.hypot(e.x - cam.tx, e.z - cam.tz) < 12 && (!foreign(e) || visNow(e))) floater(e.x, 0.8, e.z, "z", "#c8d8ff"); } }
    m.scale.set(sc * sxz, sc * sy, sc * sxz);
    if (ud.mixer) {
      m.rotation.z = 0;
      if (ud.cr) {
        if (e.abAnim > 0 && !paused) e.abAnim -= dt * Math.min(speed, 2);
        if (e.hlAnim > 0 && !paused) e.hlAnim -= dt * Math.min(speed, 2);
        var job = !moving && ud.acts[e.st] && (e.st === "dig" || e.st === "claim" || e.st === "fortify") ? e.st : "";
        var mk = e.mvAnim > 0 && ud.acts["x_" + e.mvKey] ? "x_" + e.mvKey : "";
        var task = !moving && ud.acts[e.st] && (e.st === "train" || e.st === "research" || e.st === "eat" || e.st === "pray") ? e.st : "";
        if (mk && ud.cur !== mk && ud.acts[mk].loop === THREE.LoopOnce) ud.acts[mk].timeScale = Math.max(1, ud.len[mk] / e.mvDur);
        playAct(ud, down ? "lie" : e.st === "sleep" ? (ud.acts.sleep ? "sleep" : "lie") : job ? job : mk ? mk : e.hlAnim > 0 && ud.acts.heal ? "heal" : e.abAnim > 0 && ud.acts.special ? "special" : task ? task : e.atkAnim > 0 ? "attack" : (e.st === "train" || e.st === "hdig" || e.st === "hdoor") ? "work" : moving ? "walk" : "idle");
      } else
      playAct(ud, (down || e.st === "sleep") ? "lie" : e.atkAnim > 0 ? "attack" : (e.st === "hdig" || e.st === "hdoor" || e.st === "train") ? "work" : moving ? "walk" : "idle");
      ud.mixer.update(paused || overlayOpen() ? 0 : dt * Math.min(speed, 2));
      if (ud.cr && ud.inner) { crGearTick(e, ud, m, t); crFx(e, ud, dt * Math.min(speed, 2), t); }
    }
    if (ud.weapon) {
      if (e.atkAnim > 0) { var a = 1 - e.atkAnim / 0.35; ud.weapon.rotation.x = (U.drakeWings || ud.drakeWings) ? -Math.sin(a * Math.PI) * 0.5 : Math.sin(a * Math.PI) * 1.3; }
      else if (e.st === "dig" || e.st === "hdig" || e.st === "train") ud.weapon.rotation.x = 0.4 + Math.sin(e.anim * 2.2) * 0.9;
      else if (e.st === "claim") ud.weapon.rotation.x = 0.2 + Math.abs(Math.sin(e.anim * 2.5)) * 0.5;
      else ud.weapon.rotation.x = (U.drakeWings || ud.drakeWings) ? 0 : 0.15 + (moving ? Math.sin(e.anim) * 0.2 : 0);
    }
    if (ud.carry) { ud.carry.visible = e.carry > 0; if (e.carry > 0) { var cs2 = 0.6 + Math.min(1, e.carry / POCKET) * 0.7; ud.carry.scale.set(0.1 * cs2, 0.09 * cs2, 0.1 * cs2); } }
    if (ud.orbit) ud.orbit.rotation.y = t * 3 + e.id;
    if (ud.wl) {
      var flap = (U.drakeWings || ud.drakeWings) ? Math.sin(t * (moving ? 9 : 3) + e.id) * 0.5 : Math.sin(t * (moving ? 14 : 4) + e.id) * 0.5;
      if ((U.drakeWings || ud.drakeWings)) { ud.wl.rotation.z = 0.2 + flap; ud.wr.rotation.z = -0.2 - flap; }
      else { ud.wl.rotation.y = -0.4 - flap; ud.wr.rotation.y = 0.4 + flap; }
    }
    var showBar = !down && (e.st === "spar" || e.hp < e.maxhp - 0.5 || e === hoverEnt || foreign(e) || e === possessed);
    e.bar.visible = showBar;
    if (showBar) {
      var fr = clamp(e.hp / e.maxhp, 0.001, 1), fg = e.bar.userData.fg;
      fg.scale.x = fr; fg.position.x = -0.29 * (1 - fr);
      e.bar.position.set(e.x + e.ox, (U.scale || 1) * 1.15 + lift, e.z + e.oz);
      e.bar.quaternion.copy(camera.quaternion);
    }
  }
}
/* ---------- the mouse pointer: a picture for what a click would do, and the creatures in your hand beside it ---------- */
var CURS = (function () {
  var O = 'stroke="#140a05" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"', S = "#cfc6b8", WD = "#9a6a3c", SK = "#e9b98c";
  var hand = '<path d="M11 20V9.5a2.2 2.2 0 0 1 4.4 0V7.200a2.200 2.200 0 0 1 4.400 0v1.500a2.200 2.200 0 0 1 4.400 0v2.300a2.100 2.100 0 0 1 4.200 0V22c0 6-3.600 9.500-9 9.500-4.500 0-6.600-1.900-8.600-5.300L6.600 20.600c-1.300-2.400 1.600-4.300 3.300-2.200z" fill="' + SK + '" ' + O + '/><path d="M15.400 10v7M19.800 9v8M24.200 11v6.500" fill="none" stroke="#8a5a38" stroke-width="1.500" stroke-linecap="round"/>';
  var fist = '<path d="M9 14.500a2.700 2.700 0 0 1 5-1.500 2.600 2.600 0 0 1 4.800-.4 2.600 2.600 0 0 1 4.800.6 2.500 2.500 0 0 1 4.400 1.900V22c0 5.500-3.600 9-9 9-6 0-10-3.600-10-9z" fill="' + SK + '" ' + O + '/><path d="M14 14v5M18.800 13.500v5.500M23.600 14v5" fill="none" stroke="#8a5a38" stroke-width="1.500" stroke-linecap="round"/><path d="M9.500 21c3-1.800 6-1.600 8 .6" fill="none" stroke="#8a5a38" stroke-width="1.600" stroke-linecap="round"/>';
  var pick = '<path d="M12 10 31 33.500" stroke="#140a05" stroke-width="7" stroke-linecap="round"/><path d="M12 10 31 33.500" stroke="' + WD + '" stroke-width="3.600" stroke-linecap="round"/><path d="M3 21C2.500 11 9.500 3.500 22 3c-4 2.200-6.200 4-8 6.200S6.200 15 3 21z" fill="' + S + '" ' + O + '/><path d="M5.500 14.500C8 9 12 6 17 4.800" fill="none" stroke="#fff6e6" stroke-width="1.300" stroke-linecap="round" opacity=".8"/>';
  var L = {
    arrow: ['<path d="M4 3l19 9.500-8 2.500-3.500 8z" fill="#ffb35c" ' + O + '/>', 4, 3],
    hand: [hand, 17, 12], fist: [fist, 17, 16],
    drop: [fist + '<path d="M18 33v4M14.500 35l3.500 3.500 3.500-3.500" fill="none" stroke="#ffb35c" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>', 17, 30],
    nodrop: [fist + '<circle cx="30" cy="31" r="6.500" fill="#c43a28" ' + O + '/><path d="M27 31h6" stroke="#fff" stroke-width="2.400" stroke-linecap="round"/>', 17, 30],
    dig: [pick, 4, 20],
    undig: [pick + '<path d="M25 5l9 9M34 5l-9 9" stroke="#140a05" stroke-width="5.500" stroke-linecap="round"/><path d="M25 5l9 9M34 5l-9 9" stroke="#ff6a50" stroke-width="2.800" stroke-linecap="round"/>', 4, 20],
    look: ['<circle cx="15" cy="15" r="10" fill="rgba(160,205,240,.35)" stroke="#140a05" stroke-width="6"/><circle cx="15" cy="15" r="10" fill="none" stroke="#e0b060" stroke-width="2.800"/><path d="M23 23l10 10" stroke="#140a05" stroke-width="7" stroke-linecap="round"/><path d="M23 23l10 10" stroke="' + WD + '" stroke-width="3.600" stroke-linecap="round"/>', 15, 15],
    slap: ['<g transform="rotate(-28 18 20)">' + hand + '</g><path d="M29 6l3-3M32 12l4-1M25 4l1-4" stroke="#ffb35c" stroke-width="2.400" stroke-linecap="round"/>', 13, 12],
    sell: ['<circle cx="17" cy="18" r="12" fill="#f0b93a" ' + O + '/><circle cx="17" cy="18" r="8" fill="none" stroke="#a87414" stroke-width="1.800"/><path d="M17 13v10M13.500 19.500 17 23l3.500-3.500" fill="none" stroke="#6a4408" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>', 17, 18],
    build: ['<path d="M15 14 31 33" stroke="#140a05" stroke-width="7" stroke-linecap="round"/><path d="M15 14 31 33" stroke="' + WD + '" stroke-width="3.600" stroke-linecap="round"/><path d="M3 14 14 4l9 9-4 4-3-1-7 6z" fill="' + S + '" ' + O + '/>', 5, 17],
    spell: ['<path d="M18 2l3.500 11.500L33 17l-11.500 3.500L18 32l-3.500-11.500L3 17l11.500-3.500z" fill="#c59bff" ' + O + '/><circle cx="18" cy="17" r="3" fill="#fff"/>', 18, 17]
  }, C = {};
  for (var k in L) C[k] = 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">' + L[k][0] + "</svg>") + '") ' + L[k][1] + " " + L[k][2] + ", auto";
  return C;
})();
var curNow = "";
function setCursor(k) { if (k === curNow) return; curNow = k; cv.style.cursor = CURS[k] || k || CURS.arrow; }
function mouseCursor(e, n, t) {
  var own = e && liftable(e);
  setCursor(possessed ? "crosshair" : t === "dig" ? (paint.on ? (paint.mode ? "dig" : "undig") : n >= 0 && digTarget(n) ? (mark[n] ? "undig" : "dig") : held.length ? "nodrop" : "dig")
    : t === "sell" ? "sell" : t === "slap" ? "slap" : isPaintTool(t) ? "build" : t.indexOf("spell:") === 0 ? "spell"
    : own ? (held.length ? "fist" : "hand") : held.length ? (n >= 0 && passable(n) && owner[n] === ME ? "drop" : "nodrop") : e ? "look"
    : n >= 0 && seen(n) && (struct[n] || trap[n] || (room[n] && !isBr(room[n]))) ? "look" : "arrow");
}
/* small portraits of every unit, painted once behind the loading screen (letters stand in until then) */
var FACES = {};
function crFace(t, cls) { var U = UT[t]; return FACES[t] ? '<span class="' + (cls || "ic-chip") + ' face" style="background-color:' + U.col + ';background-image:url(' + FACES[t] + ')"></span>' : '<span class="' + (cls || "ic-chip") + '" style="background:' + U.col + '">' + U.name.charAt(0) + "</span>"; }
function paintFaces() {
  var Z = 112, rt = new THREE.WebGLRenderTarget(Z, Z, { samples: 4 }), sc = new THREE.Scene(), cm = new THREE.PerspectiveCamera(24, 1, 0.01, 50), px = new Uint8Array(Z * Z * 4), rt0 = renderer.getRenderTarget(), cc = new THREE.Color(), ca = renderer.getClearAlpha(); renderer.getClearColor(cc);
  sc.add(new THREE.HemisphereLight(0xffe8d0, 0x3a2a20, 0.9)); var dl = new THREE.DirectionalLight(0xfff0dc, 1); dl.position.set(-1.5, 2, 3); sc.add(dl);
  var c2 = document.createElement("canvas"); c2.width = c2.height = Z; var g2 = c2.getContext("2d"), v = new THREE.Vector3();
  Object.keys(UT).forEach(function (t) {
    if (FACES[t]) return;
    try {
      var u = buildFromModel(t) || makeUnit(t), ud = u.userData, lo = 1e9, hi = -1e9, hd = null, w = CR_HEADS[t]; if (ud.mixer) ud.mixer.update(0.4);
      u.updateMatrixWorld(true); u.traverse(function (o) { if (o.isBone) { o.getWorldPosition(v); lo = Math.min(lo, v.y); hi = Math.max(hi, v.y); if (w ? o.name === w : /Head$/.test(o.name)) hd = v.clone(); } });
      if (!hd) { var bx = new THREE.Box3().setFromObject(u); lo = bx.min.y; hi = bx.max.y; hd = new THREE.Vector3(0, lo + (hi - lo) * 0.8, 0); }
      var size = (hi - lo) * (t === "ashdrake" ? 0.85 : 0.5), dist = size / 2 / Math.tan(12 * Math.PI / 180), a = 0.45;
      u.children.forEach(function (o) { if (o.geometry === gPlane || o.geometry === gDisc) o.visible = false; });
      hd.y += size * 0.09; cm.position.set(hd.x + Math.sin(a) * dist, hd.y + size * 0.15, hd.z + Math.cos(a) * dist); cm.lookAt(hd); sc.add(u);
      renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(sc, cm); renderer.readRenderTargetPixels(rt, 0, 0, Z, Z, px); sc.remove(u);
      var im = g2.createImageData(Z, Z); for (var y = 0; y < Z; y++) im.data.set(px.subarray((Z - 1 - y) * Z * 4, (Z - y) * Z * 4), y * Z * 4); g2.putImageData(im, 0, 0); FACES[t] = c2.toDataURL("image/png");
    } catch (e) { console.warn("portrait " + t + ": " + e); }
  });
  renderer.setRenderTarget(rt0); renderer.setClearColor(cc, ca); rt.dispose();
}
var CR_HEADS = { gravewight: "Bone_017", cinderwisp: "Bone_016", ashdrake: "Bone_024" }; /* the numbered rigs */
/* what you hold hangs beside the pointer: the one that drops next is first and largest */
var heldEl = document.createElement("div"); heldEl.id = "heldFan"; heldEl.hidden = true; heldEl.setAttribute("aria-hidden", "true"); document.body.appendChild(heldEl);
var heldAt = [0, 0];
function heldMove() { heldEl.style.transform = "translate3d(" + Math.round(Math.min(heldAt[0] + 22, innerWidth - heldEl.offsetWidth - 6)) + "px," + Math.round(Math.min(heldAt[1] + 14, innerHeight - heldEl.offsetHeight - 6)) + "px,0)"; }
window.addEventListener("pointermove", function (ev) { if (ev.pointerType !== "mouse") return; heldAt = [ev.clientX, ev.clientY]; if (!heldEl.hidden) heldMove(); }, { passive: true });
function heldDraw() {
  var on = held.length > 0 && lastType === "mouse" && !possessed; heldEl.hidden = !on; if (!on) { if (heldEl._h) heldEl.innerHTML = heldEl._h = ""; return; }
  var h = held.slice().reverse().map(function (e, i) { return '<div class="hf' + (i ? "" : " next") + '">' + crFace(e.type, "hf-face") + "<b>" + e.level + '</b><i style="width:' + Math.round(clamp(e.hp / e.maxhp, 0, 1) * 100) + '%"></i></div>'; }).join("");
  if (heldEl._h !== h) { heldEl._h = h; heldEl.innerHTML = h; } heldMove();
}
function updateHover() {
  var hw = hoverEnt, hr = hoverRoom; updateHover2(); if (hoverEnt !== hw || hoverRoom !== hr) pcSum(true);
}
var hoverRoom = -1;
function updateHover2() {
  hoverEnt = null; hoverRoom = -1; hoverMesh.visible = false; spellRing.visible = false; selRing.visible = false;
  if (drag && /pan|rotate/.test(drag.kind)) setCursor("grabbing"); else if (cfg.duel || overlayOpen()) setCursor("");
  if (!hoverOn || lastType !== "mouse" || gest || (drag && (drag.kind === "pan" || drag.kind === "rpan" || drag.kind === "rotate"))) { tooltipEl.hidden = true; return; }
  var lp = [hoverX, hoverY], e = paint.on ? null : unitAt(lp, "mouse", false, held.length ? 12 : 0), n = pickTile(hoverX, hoverY), tool = paint.tool || curTool();
  if (tool === "hand" && !e && digTarget(n) && !possessed && !cfg.duel) tool = "dig";
  mouseCursor(e, n, tool);
  hoverEnt = e; if (!e && n >= 0 && seen(n) && room[n] && !isBr(room[n]) && !isPaintTool(tool) && !held.length) hoverRoom = n;
  if (e) { selRing.visible = true; selRing.position.set(e.x + e.ox, 0.03, e.z + e.oz); var rs = 0.3 * (UT[e.type].scale || 1); selRing.scale.set(rs, rs, rs); }
  if (n >= 0 && (isPaintTool(tool) || tool.indexOf("spell:") === 0 || (tool === "hand" && held.length))) {
    var t = tiles[n], y = (t === T_FLOOR || liquid(t)) ? 0.02 : (t === T_BED ? WALL_H + 0.32 : wallH(n) + 0.02), ok = true;
    if (tool === "dig") ok = impDiggable(t);
    else if (tool === "sell") ok = (room[n] > 0 && owner[n] === ME) || trap[n] > 0;
    else if (tool.indexOf("trap:") === 0) ok = t === T_FLOOR && owner[n] === ME && !room[n] && !struct[n] && !trap[n] && roomCount[R_WORK] > 0;
    else if (tool.indexOf("room:") === 0) { var RR = ROOMS[+tool.slice(5)]; ok = RR.bridge ? ((t === T_WATER || (t === T_LAVA && RR.lava)) && adjOwned(n)) : (t === T_FLOOR && owner[n] === ME && !room[n] && !struct[n]); }
    else if (tool === "hand" || tool === "spell:summon") ok = passable(n) && owner[n] === ME;
    hoverMesh.visible = true; hoverMesh.position.set(tcx(n), y, tcz(n));
    hoverMat.color.setHex(ok ? 0xffb347 : 0xff5a4a);
    if (tool.indexOf("spell:") === 0 && SPELLS[tool.slice(6)].r) {
      var r = SPELLS[tool.slice(6)].r; spellRing.visible = true; spellRing.position.set(tcx(n), 0.05, tcz(n)); spellRing.scale.set(r, r, r);
    }
  }
  var html = "";
  if (e) {
    var U = UT[e.type];
    html = "<b>" + U.name + "</b> <span class='dim'>Level " + e.level + "</span><br>" + Math.ceil(e.hp) + " / " + e.maxhp + " health<br><span class='dim'>" + statusText(e) + "</span>";
    if (e.side === CR) { var hp2 = Math.round((e.happy || 0) * 100); html += "<br>Mood: " + (hp2 >= 75 ? "Happy" : hp2 >= 45 ? "Content" : hp2 >= 25 ? "Unhappy" : "Furious") + " <span class='dim'>(" + hp2 + "%)</span>"; (e.moodWhy || []).forEach(function (w) { html += "<br><span class='dim'>" + (w[0] === "+" ? "+ " + w.slice(1) : w[0] === "-" ? "− " + w.slice(1) : w) + "</span>"; }); }
  } else if (n >= 0 && !paint.on && !held.length) html = tileText(n);
  if (!html) { tooltipEl.hidden = true; return; }
  if (tooltipEl._h !== html) { tooltipEl._h = html; tooltipEl.innerHTML = html; }
  tooltipEl.hidden = false;
  var tr1 = tooltipEl.getBoundingClientRect(), tw = tr1.width, th = tr1.height, x = hoverX + 26, y2 = hoverY + 26 + (held.length ? heldEl.offsetHeight : 0);
  if (x + tw > vw - 8) x = hoverX - tw - 12;
  if (y2 + th > vh - 8) y2 = hoverY - th - 12;
  tooltipEl.style.transform = "translate(" + Math.round(x / UIZ) + "px," + Math.round(y2 / UIZ) + "px)";
}

/* ---------- info cards: press and hold a creature, hero or tile (UI Phase 3) ---------- */
var INFO = { e: null, n: -1, follow: null, t: 0, h: "" }, infoEl = $("infoCard");
function moodName(p) { return p >= 75 ? "Happy" : p >= 45 ? "Content" : p >= 25 ? "Unhappy" : "Furious"; }
function escH(t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }
function openInfoAt(lp, type) {
  var e = unitAt(lp, type, false);
  if (e) return openInfo(e, -1);
  var n = pickTile(lp[0], lp[1]); if (n >= 0) openInfo(null, n);
}
function openInfo(e, n) {
  INFO.e = e; INFO.n = e ? -1 : n; INFO.h = ""; if (INFO.follow && INFO.follow !== e) INFO.follow = null;
  if (navigator.vibrate) try { navigator.vibrate(12); } catch (x) {}
  snd("click");
  renderInfo(); infoEl.hidden = false;
}
function closeInfo() { infoEl.hidden = true; INFO.e = null; INFO.n = -1; INFO.follow = null; INFO.h = ""; }
function infoFollow(e) { INFO.follow = e; INFO.h = ""; if (!infoEl.hidden) renderInfo(); }
function bar(label, cls, v, max, txt) { var f = max > 0 ? clamp(v / max, 0, 1) : 0; return '<div class="ic-bar"><b>' + label + '</b><span class="meter ' + cls + '"><i style="width:' + (f * 100).toFixed(0) + '%"></i></span><span>' + txt + "</span></div>"; }
function infoUnitHtml(e) {
  var U = UT[e.type], mine = !foreign(e) && e.side !== "hero", h = "";
  h += '<div class="ic-head">' + crFace(e.type) + '<div><div class="ic-name">' + U.name + '</div><div class="ic-sub">Level ' + e.level + " · " + (e.side === "hero" ? "Hero" : mine ? (e.side === IMP ? "Your worker" : "Your creature") : "The rival keeper's") + "</div></div></div>";
  h += '<div class="ic-bars">' + bar("Health", "hp", e.hp, e.maxhp, Math.ceil(Math.max(0, e.hp)) + " / " + e.maxhp);
  if (e.side !== "hero" && e.xp != null) h += e.level >= 10 ? bar("XP", "xp", 1, 1, "Top level") : bar("XP", "xp", e.xp, xpNeed(e.level), Math.floor(e.xp) + " / " + xpNeed(e.level));
  if (mine && e.side === CR) { var hp2 = Math.round((e.happy || 0) * 100); h += bar("Mood", "md", hp2, 100, moodName(hp2)); }
  h += '</div><div class="ic-stat">' + escH(statusText(e)) + "</div>";
  if (mine && e.side === CR && e.moodWhy && e.moodWhy.length) h += '<ul class="ic-why">' + e.moodWhy.map(function (w) { return w[0] === "+" ? '<li class="p">+ ' + escH(w.slice(1)) + "</li>" : w[0] === "-" ? '<li class="m">− ' + escH(w.slice(1)) + "</li>" : "<li>" + escH(w) + "</li>"; }).join("") + "</ul>";
  var dmg = Math.round(U.dmg * lvlMul(e.level));
  h += '<div class="ic-nums"><span>Hits <b>' + dmg + "</b></span><span><b>" + (U.range > 0 ? "Ranged" : "Melee") + "</b></span><span>Speed <b>" + U.speed + "</b></span>" + (mine && e.side === CR ? "<span>Wage <b>" + wageOf(e) + "</b> gold</span>" : "") + "</div>";
  if (!mine && liftable(e) && !cfg.duel) h += '<div class="ic-acts"><button type="button" data-a="pick">Pick up</button><button type="button" data-a="follow" aria-pressed="' + (INFO.follow === e) + '">Follow</button></div>';
  else if (mine && !e.ko && !cfg.duel) h += '<div class="ic-acts"><button type="button" data-a="pick">Pick up</button><button type="button" data-a="follow" aria-pressed="' + (INFO.follow === e) + '">Follow</button><button type="button" data-a="poss">Possess</button></div>';
  else if (!cfg.duel) h += '<div class="ic-acts"><button type="button" data-a="follow" aria-pressed="' + (INFO.follow === e) + '">Follow</button></div>';
  return h;
}
function infoTileHtml(n) {
  var t = tileText(n), m = /^<b>([^<]*)<\/b>(?:<br>)?([\s\S]*)$/.exec(t), title = m ? m[1] : "Here", rest = m ? m[2] : t;
  var h = '<div class="ic-head"><div><div class="ic-name">' + title + "</div></div></div>";
  var r = room[n];
  if (r === R_TREAS) rest = rest.replace(/ · \d+ \/ \d+ gold here/, "");
  if (rest) h += '<div class="ic-body">' + rest + "</div>";
  if (r && !isBr(r) && owner[n] === ME && complete(n)) {
    var c = roomComp[n], cnt = {}, tot = 0, gold = 0, cap = 0;
    if (r === R_TREAS) for (var i = 0; i < N; i++) if (roomComp[i] === c && room[i] === r) { gold += tgold[i]; cap += tileStore(i); }
    ents.forEach(function (o) { if (o.dead || o.held || foreign(o) || o.side === "hero") return; var k = ti(o); if (room[k] === r && roomComp[k] === c) { cnt[o.type] = (cnt[o.type] || 0) + 1; tot++; } });
    if (r === R_TREAS) h += '<div class="ic-bars">' + bar("Gold", "xp", gold, cap, fmt(Math.floor(gold)) + " / " + fmt(cap)) + "</div>";
    h += '<div class="ic-nums">' + (tot ? "<span>Here now:</span>" + Object.keys(cnt).map(function (k) { return "<span><b>" + cnt[k] + "</b> " + UT[k].name + "</span>"; }).join("") : "<span>Nobody is here right now</span>") + "</div>";
  }
  return h;
}
function renderInfo() {
  var e = INFO.e, h;
  if (e) { if (e.dead) { closeInfo(); return; } h = infoUnitHtml(e); }
  else if (INFO.n >= 0) h = infoTileHtml(INFO.n);
  else { closeInfo(); return; }
  h = '<button class="ic-x" type="button" data-a="x" aria-label="Close">&times;</button>' + h;
  if (h !== INFO.h) { INFO.h = h; infoEl.innerHTML = h; }
}
infoEl.addEventListener("click", function (ev) {
  var b = ev.target.closest ? ev.target.closest("button[data-a]") : null; if (!b) return;
  var a = b.dataset.a, e = INFO.e;
  if (a === "x") { snd("click"); closeInfo(); return; }
  if (!e || e.dead) { closeInfo(); return; }
  if (a === "pick") { if (setTool) setTool("hand"); var ok = pickUp(e); if (ok !== false) closeInfo(); }
  else if (a === "follow") { snd("click"); infoFollow(INFO.follow === e ? null : e); if (INFO.follow) { focusOn(e.x, e.z); if (cam.distT > 16) cam.distT = 12; } }
  else if (a === "poss") { closeInfo(); startPossess(e); }
});
/* each frame: the card's ring, following, and a refresh four times a second */
function infoTick(rdt) {
  var f = INFO.follow;
  if (f && (f.dead || f.held || possessed)) { INFO.follow = null; INFO.h = ""; f = null; }
  if (f) { var k = Math.min(1, rdt * 6); cam.tx += (f.x + (f.ox || 0) - cam.tx) * k; cam.tz += (f.z + (f.oz || 0) - cam.tz) * k; }
  if (!listEl.hidden) { if (mode === "none" || cfg.duel) toggleList(false); LIST.t -= rdt; if (LIST.t <= 0) { LIST.t = 0.5; drawList(); } }
  if (infoEl.hidden) return;
  if (possessed || mode === "none") { closeInfo(); return; }
  var e = INFO.e;
  if (e && !e.dead && !e.held && !selRing.visible) { selRing.visible = true; selRing.position.set(e.x + (e.ox || 0), 0.03, e.z + (e.oz || 0)); var rs = 0.3 * (UT[e.type].scale || 1); selRing.scale.set(rs, rs, rs); }
  INFO.t -= rdt; if (INFO.t <= 0) { INFO.t = 0.25; renderInfo(); }
}


/* =========================================================
   Modes: campaign, skirmish, multiplayer, options
   ========================================================= */
function defaultCfg() {
  return { startGold: 1500, heartHp: 1500, altarHp: 2200, imps: 4, firstRaid: 330, raidInterval: 200, raidSize: 0, raidLvl: 0, garrisonLvl: 3,
    goldVeins: 18, manaMul: 1, portalMul: 1, wageMul: 1, roomMul: 1, researchMul: 1, claimMul: 1, goldMul: 1, crHpMul: 1, crSpeedMul: 1,
    burnMul: 1, lanternGold: 0, gnarlBoom: false, surviveRaids: 0, partyLantern: false, unlock: [], label: "", fog: true, terrain: "caverns", opp: "heroes", rvGold: 1200, rvIncome: 1.5, rvFirst: 420, rvInterval: 260, rvSpawn: 55, rvCap: 12, rvLvl: 1, rvHeartHp: 2000 };
}
function roomCost(r) { return Math.round(ROOMS[r].cost * cfg.roomMul); }
var RUN_DEPTHS = 10, endWin = false, freePlay = false, DEPTH_OPP = ["heroes", "heroes", "rival", "heroes", "rival", "both", "heroes", "rival", "both", "heroes"];
function depthTerrain(d) { return d <= 4 ? "caverns" : d <= 6 ? "water" : d === 7 ? "flooded" : "lava"; }
var TERRAIN_NAMES = { caverns: "Caverns", water: "Waterways", flooded: "Flooded keep", lava: "Lava fields" };
var UPGRADES = [
  { id: "coffers", name: "Deep Coffers", text: "Start every depth with 300 more gold per rank.", max: 5, cost: [15, 25, 40, 60, 85] },
  { id: "heart", name: "Kindled Fire", text: "Your dungeon fire has 250 more health per rank.", max: 4, cost: [15, 30, 50, 75] },
  { id: "swarm", name: "Scuttler Swarm", text: "One more starting Scuttler per rank.", max: 3, cost: [20, 40, 70] },
  { id: "well", name: "Ember Well", text: "15% more ember income per rank.", max: 4, cost: [20, 35, 55, 80] },
  { id: "veteran", name: "Veteran Pact", text: "Carry one more creature between depths per rank.", max: 3, cost: [30, 60, 100] },
  { id: "lore", name: "Old Lore", text: "Start each depth with Ember Lash, then Training Ground, then Mend already researched.", max: 3, cost: [25, 50, 90] },
  { id: "lure", name: "Portal Lure", text: "Creatures arrive 10% faster per rank.", max: 3, cost: [20, 40, 65] }
];
var BARGAINS = [
  { id: "wildfire", name: "Wildfire", text: "Scuttlers claim ember twice as fast.", apply: function (c) { c.claimMul *= 2; } },
  { id: "gilded", name: "Gilded Veins", text: "Gold and gem seams yield 50% more.", apply: function (c) { c.goldMul *= 1.5; } },
  { id: "pyre", name: "Pyre Ground", text: "Heroes burn twice as fast on your ember.", apply: function (c) { c.burnMul *= 2; } },
  { id: "hide", name: "Thick Hides", text: "Your creatures have 20% more health.", apply: function (c) { c.crHpMul *= 1.2; } },
  { id: "cheap", name: "Cheap Labour", text: "Wages cost 30% less.", apply: function (c) { c.wageMul *= 0.7; } },
  { id: "thieves", name: "Lantern Thieves", text: "Every hero you kill drops 40 more gold.", apply: function (c) { c.lanternGold += 40; } },
  { id: "hungry", name: "Hungry Portal", text: "Creatures arrive 30% faster.", apply: function (c) { c.portalMul *= 0.7; } },
  { id: "font", name: "Ember Font", text: "Ember income is 50% higher.", apply: function (c) { c.manaMul *= 1.5; } },
  { id: "boom", name: "Volatile Gnarls", text: "Gnarls burst when they die, dealing 60 damage to nearby heroes.", apply: function (c) { c.gnarlBoom = true; } },
  { id: "swift", name: "Swift Claws", text: "Your creatures move 15% faster.", apply: function (c) { c.crSpeedMul *= 1.15; } },
  { id: "mason", name: "Mason's Pact", text: "Rooms cost 25% less.", apply: function (c) { c.roomMul *= 0.75; } },
  { id: "ink", name: "Scholar's Ink", text: "Research is 40% faster.", apply: function (c) { c.researchMul *= 1.4; } },
  { id: "hoard", name: "Hidden Hoard", text: "Start every depth with 800 more gold.", apply: function (c) { c.startGold += 800; } },
  { id: "stone", name: "Stoked Fire", text: "Your fire has 500 more health.", apply: function (c) { c.heartHp += 500; } }
];
var NODES = {
  cavern: { name: "Cavern", text: "A standard depth.", shards: 1, mod: function () {} },
  rich: { name: "Gilded Depth", text: "Rich gold seams, but every raid brings an extra hero.", shards: 1, mod: function (c) { c.goldVeins += 12; c.raidSize += 1; } },
  stronghold: { name: "Stronghold", text: "Tougher raids and garrison, a sturdier altar. 50% more embershards.", shards: 1.5, mod: function (c) { c.raidLvl += 1; c.garrisonLvl += 1; c.altarHp += 600; } },
  lantern: { name: "Lantern Wastes", text: "Raids are full of Lanternbearers, but heroes burn faster on ember. 25% more embershards.", shards: 1.25, mod: function (c) { c.partyLantern = true; c.burnMul *= 1.5; } },
  quiet: { name: "Quiet Depth", text: "Raids come slower. 25% fewer embershards.", shards: 0.75, mod: function (c) { c.raidInterval += 60; c.firstRaid += 90; } }
};
var DIFF = {
  easy: { firstRaid: 420, raidInterval: 240, raidLvl: -1, raidSize: -1, garrisonLvl: 2, altarHp: 1800 },
  normal: {},
  hard: { firstRaid: 260, raidInterval: 170, raidLvl: 1, raidSize: 1, garrisonLvl: 4, altarHp: 2600 },
  brutal: { firstRaid: 200, raidInterval: 140, raidLvl: 2, raidSize: 2, garrisonLvl: 5, altarHp: 3200 }
};
function readJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
/* Saves hold about 20 arrays with one number per tile, mostly long runs of the same value: written as [value, count, ...]
   they shrink a lot, so many slots fit in the browser's storage. */
function packSave(d) {
  function pk(o) { var r = {}; for (var k in o) { var a = o[k]; if (Array.isArray(a) && a.length > 200 && a.every(function (v) { return typeof v === "number"; })) { var q = [], i = 0; while (i < a.length) { var j = i + 1; while (j < a.length && a[j] === a[i]) j++; q.push(a[i], j - i); i = j; } r[k] = q.length < a.length ? { rl: q } : a; } else r[k] = a; } return r; }
  var out = pk(d); if (d.k2) out.k2 = pk(d.k2); return out;
}
function unpackSave(d) {
  function un(o) { var r = {}; for (var k in o) { var a = o[k]; if (a && a.rl) { var q = []; for (var i = 0; i < a.rl.length; i += 2) for (var j = 0; j < a.rl[i + 1]; j++) q.push(a.rl[i]); r[k] = q; } else r[k] = a; } return r; }
  if (!d) return d; var out = un(d); if (d.k2) out.k2 = un(d.k2); return out;
}
/* Each game has an id, so a save is never written over a different game without keeping that one: it moves to the last
   EARLIER_N "earlier games" in the Load menu. */
var gid = "", EARLIER_KEY = "emberdeep-pc-earlier-", EARLIER_N = 5, saveFailed = false;
function gidOf(d) { return d.gid || "old" + d.seed; }
function saveInfo(d, name) { return { when: Date.now(), name: name || "", label: saveLabel(d), cr: d.ents.filter(function (e) { return e.side === "cr"; }).length, data: packSave(d) }; }
function stashSave() {
  var d = unpackSave(readJSON(SAVE_KEY)); if (!d || !d.tiles || !d.cfg || d.cfg.showcase || d.cfg.tutorial || !(d.elapsed >= 30)) return;
  var L = []; for (var i = 1; i <= EARLIER_N; i++) { var o = readJSON(EARLIER_KEY + i); if (o && o.data && !(gidOf(o.data) === gidOf(d) && o.data.elapsed <= d.elapsed)) L.push(o); }
  L.unshift(saveInfo(d)); L.length = Math.min(L.length, EARLIER_N);
  for (i = EARLIER_N; i >= 1; i--) if (L[i - 1]) { try { localStorage.setItem(EARLIER_KEY + i, JSON.stringify(L[i - 1])); } catch (e) { toast("This browser's storage is full, so an earlier game couldn't be kept. Delete some saves in Load game.", "warn"); return; } } else removeKey(EARLIER_KEY + i);
}
/* a finished or abandoned game takes its own autosave with it, never another game's */
function dropOwnSave() { var d = readJSON(SAVE_KEY); if (d && gidOf(d) === gid) removeKey(SAVE_KEY); }
function removeKey(k) { try { localStorage.removeItem(k); } catch (e) {} }
function freshMeta() { return { shards: 0, up: {}, runs: 0, best: 0, wins: 0 }; }
var meta = Object.assign(freshMeta(), readJSON(META_KEY) || {});
function saveMeta() { writeJSON(META_KEY, meta); }
function upLvl(id) { return meta.up[id] || 0; }
var opts = Object.assign({ creatures: "sculpted", heroes: "sculpted", quality: "high", particles: "full", hints: true, speed: 1, sk: null, vol: 0.8, sfxVol: 0.85, musVol: 0.6 }, readJSON(OPT_KEY) || {});
opts.sk = Object.assign({ diff: "normal", gold: "normal", map: "normal", win: "altar", seed: "" }, opts.sk || {});
function saveOpts() { writeJSON(OPT_KEY, opts); }
function applyOpts() {
  if (typeof pcApply === "function") pcApply();
  resize();
  reduceMotion = sysReduce || opts.particles === "low";
  hintEl.hidden = !opts.hints;
}
/* ---- terrain chunks ----
   The terrain's instanced meshes (rock, walls, floors, fog, rubble, gold...) each held every tile of
   the 72 x 72 map, so all of it was drawn every frame, and again into every face of every point-light
   shadow. Each one is still filled exactly as before; after it is filled (fin), chunkSplit copies its
   instances into one InstancedMesh per 16 x 16-tile block with real bounds, so the camera and each
   light's shadow only draw the blocks they can see. The full mesh stays as the source of truth but is
   on no layer, so it is never drawn. pcChunkSync keeps each block's geometry, material and shadow
   flags the same as its source's (models swap geometries in later, and gfxScan sets shadow flags). */
var CHUNK = 16, CHUNKED = [imCap, imOwn, imRubble, imFort, imNuggetDim, imFog, imRock, imRockTop, imBrick, imBed, imRoomFloor, imTrim, imFloor, imEmber, imLava, imWater, imMark, imNugget, imGem, imFogHalf];
CHUNKED.forEach(function (m) { m.userData.chunked = true; m.userData.chunks = []; m.layers.disableAll(); if (m.count) chunkSplit(m); });
function chunkSplit(m) {
  var nx = Math.ceil(W / CHUNK), nz = Math.ceil(H / CHUNK), nC = nx * nz, ch = m.userData.chunks;
  var a = m.instanceMatrix.array, col = m.instanceColor ? m.instanceColor.array : null, n = m.count, i, k;
  var cnt = new Int32Array(nC), idx = new Int32Array(n);
  for (i = 0; i < n; i++) {
    var cx = Math.min(nx - 1, Math.max(0, Math.floor(a[i * 16 + 12] / CHUNK))), cz = Math.min(nz - 1, Math.max(0, Math.floor(a[i * 16 + 14] / CHUNK)));
    k = cz * nx + cx; idx[i] = k; cnt[k]++;
  }
  for (k = 0; k < nC; k++) {
    var c = ch[k];
    if (cnt[k] === 0) { if (c) c.count = 0; continue; }
    if (!c || c.instanceMatrix.count < cnt[k]) {
      if (c) { scene.remove(c); c.dispose(); }
      var cap = Math.max(64, Math.ceil(cnt[k] * 1.5));
      c = ch[k] = new THREE.InstancedMesh(m.geometry, m.material, cap);
      if (col) c.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      var bx = (k % nx), bz = Math.floor(k / nx);
      c.boundingSphere = new THREE.Sphere(new THREE.Vector3((bx + 0.5) * CHUNK, 1, (bz + 0.5) * CHUNK), CHUNK * 0.75 + 3);
      c.frustumCulled = true; c.userData.chunkOf = m; scene.add(c); chunkCopy(m, c);
    }
    c.count = 0;
  }
  for (i = 0; i < n; i++) {
    c = ch[idx[i]]; var j = c.count++;
    c.instanceMatrix.array.set(a.subarray(i * 16, i * 16 + 16), j * 16);
    if (col) c.instanceColor.array.set(col.subarray(i * 3, i * 3 + 3), j * 3);
  }
  for (k = 0; k < nC; k++) if (ch[k] && cnt[k]) { ch[k].instanceMatrix.needsUpdate = true; if (col) ch[k].instanceColor.needsUpdate = true; }
}
var CHUNK_ON = true;
function chunkCopy(m, c) {
  c.geometry = m.geometry; c.material = m.material; c.visible = m.visible && CHUNK_ON; c.renderOrder = m.renderOrder;
  c.castShadow = m.castShadow && !m.userData.noCast; c.receiveShadow = m.receiveShadow;
  c.customDepthMaterial = m.customDepthMaterial; c.customDistanceMaterial = m.customDistanceMaterial;
}
function pcChunkSync() { CHUNKED.forEach(function (m) { if (CHUNK_ON) m.layers.disableAll(); else m.layers.enableAll(); m.userData.chunks.forEach(function (c) { if (c) chunkCopy(m, c); }); }); }

/* =========================================================
   PC graphics (Emberdeep PC). Every frame goes through one HDR pipeline:
     scene (half-float, MSAA, depth texture)
     -> ambient occlusion (GTAO from the scene's own depth, so warped walls match)
     -> light haze (single scattering round the fire, torches, portal and other lights)
     -> bloom -> colour grade (soft highlight shoulder that keeps the ember orange, vignette, grain)
     -> SMAA.
   Shadows: the key light always follows the camera; the fire and the nearest torches can cast
   point shadows, updated round-robin so the cost stays at about one cube map a frame.
   Surfaces: all "Lambert" materials are MeshStandardMaterial (engine.js). Dungeon surfaces get
   normal maps made from their own textures (relief), metals get a warm environment to reflect.
   Presets: High, Ultra, Max (default) or Custom (any single setting changed).
   ========================================================= */
var PC_PRESETS = {
  high: { res: "1", aa: "msaa4", shadows: "sun", shadowRes: "2048", ao: "on", bloom: "soft", haze: "off", relief: "on", grade: "on", water: "on", dof: "off", bounce: "on" },
  ultra: { res: "native", aa: "msaa4s", shadows: "fire", shadowRes: "4096", ao: "on", bloom: "soft", haze: "on", relief: "on", grade: "on", water: "on", dof: "on", bounce: "on" },
  max: { res: "native", aa: "msaa8s", shadows: "torches", shadowRes: "4096", ao: "high", bloom: "strong", haze: "on", relief: "on", grade: "on", water: "on", dof: "on", bounce: "on" }
};
if (!opts.pcp || (opts.pcp !== "custom" && !PC_PRESETS[opts.pcp])) opts.pcp = "max";
opts.pc = Object.assign({}, PC_PRESETS.max, opts.pcp === "custom" ? opts.pc || {} : PC_PRESETS[opts.pcp]);
function pcRatio() { var d = window.devicePixelRatio || 1, r = opts.pc.res; return r === "0.75" ? 0.75 : r === "1" ? 1 : r === "ss" ? Math.min(3, d * 1.5) : Math.min(3, d); }
var GFX = { composer: null, key: "", stamp: 1, scanT: 0, passes: {}, lights: [], rr: 0, env: null, shadowKey: "", fps: { t: 0, n: 0, v: 0 } };
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.type = THREE.PCFShadowMap;

/* ---- surfaces ---- */
var MAX_ANISO = renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 4;
/* A normal map from a colour texture's own brightness (dark mortar and cracks read as recessed). */
function reliefOf(tex, str) {
  if (!tex || !tex.image) return null;
  var ud = tex.userData; if (ud.relief !== undefined && ud.reliefStr === str) return ud.relief;
  var img = tex.image, w0 = img.videoWidth || img.naturalWidth || img.width, h0 = img.videoHeight || img.naturalHeight || img.height;
  if (!w0 || !h0) return null;
  var k = Math.min(1, 1024 / Math.max(w0, h0)), w = Math.max(4, Math.round(w0 * k)), h = Math.max(4, Math.round(h0 * k));
  var cvs = document.createElement("canvas"); cvs.width = w; cvs.height = h; var g = cvs.getContext("2d");
  try { g.drawImage(img, 0, 0, w, h); var px = g.getImageData(0, 0, w, h); } catch (e) { ud.relief = null; return null; }
  var d = px.data, hgt = new Float32Array(w * h), i, x, y;
  for (i = 0; i < w * h; i++) hgt[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.55 + d[i * 4 + 2] * 0.15) / 255;
  /* soften the height a little so pixel noise doesn't turn into glitter */
  var hb = new Float32Array(w * h);
  for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
    var s = 0; for (var oy = -1; oy <= 1; oy++) for (var ox = -1; ox <= 1; ox++) s += hgt[((y + oy + h) % h) * w + (x + ox + w) % w] * (ox || oy ? (ox && oy ? 1 : 2) : 4);
    hb[y * w + x] = s / 16;
  }
  var sc = str * Math.max(w, h) / 256;
  for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
    var hl = hb[y * w + (x - 1 + w) % w], hr = hb[y * w + (x + 1) % w], hu = hb[((y - 1 + h) % h) * w + x], hd = hb[((y + 1) % h) * w + x];
    var nx = -(hr - hl) * sc, ny = -(hu - hd) * sc, nz = 1, l = Math.sqrt(nx * nx + ny * ny + 1);
    i = (y * w + x) * 4; d[i] = (nx / l * 0.5 + 0.5) * 255; d[i + 1] = (ny / l * 0.5 + 0.5) * 255; d[i + 2] = (nz / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(px, 0, 0);
  var t = new THREE.CanvasTexture(cvs); t.wrapS = tex.wrapS; t.wrapT = tex.wrapT; t.flipY = tex.flipY; t.repeat.copy(tex.repeat); t.offset.copy(tex.offset);
  t.colorSpace = THREE.NoColorSpace; t.anisotropy = MAX_ANISO;
  ud.relief = t; ud.reliefStr = str; return t;
}
/* the dungeon's own surfaces: [material, relief strength, roughness, metalness] */
function pcSurfaces() {
  var L = [[rockMat, 2.2, 0.95, 0], [rockWallMat, 1.6, 0.93, 0], [fortMat, 2.6, 0.86, 0], [brickMat, 2.4, 0.88, 0], [floorMat, 1.8, 0.7, 0], [bedMat, 1.5, 0.95, 0], [imRoomFloor.material, 1.6, 0.85, 0]];
  for (var r in roomFloorMeshes) if (roomFloorMeshes[r] && roomFloorMeshes[r].material) L.push([roomFloorMeshes[r].material, r == R_TEMPLE ? 1.2 : 1.8, r == R_TEMPLE ? 0.45 : r == R_TREAS ? 0.6 : 0.82, 0]);
  return L;
}
function pcEnv() { /* a warm, dark cave for metals to reflect: firelight low, a dim vault above */
  if (GFX.env) return GFX.env;
  var es = new THREE.Scene(), sg = new THREE.SphereGeometry(10, 32, 16);
  es.add(new THREE.Mesh(sg, new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false,
    vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
    fragmentShader: "varying vec3 vP; void main(){ float y = normalize(vP).y; vec3 c = mix(vec3(0.32,0.12,0.04), vec3(0.05,0.04,0.035), smoothstep(-0.4, 0.5, y)); gl_FragColor = vec4(c, 1.); }" })));
  [[3, -1, 4, 0xff8a3a, 1.3], [-5, 0.5, -2, 0xffb060, 0.8], [1, 6, -4, 0x9fb8ff, 0.5], [-2, -2, -5, 0xff6a20, 0.9]].forEach(function (b) {
    var m = new THREE.Mesh(new THREE.SphereGeometry(b[4], 16, 8), new THREE.MeshBasicMaterial({ color: b[3] })); m.position.set(b[0], b[1], b[2]); es.add(m);
  });
  var pm = new THREE.PMREMGenerator(renderer); GFX.env = pm.fromScene(es, 0.03).texture; pm.dispose();
  return GFX.env;
}
function pcMetal(m, rough, metal, envI) {
  if (!m || !m.isPCLit || m.userData.pcMetal) return; m.userData.pcMetal = 1;
  m.metalness = metal; m.roughness = rough; m.envMap = pcEnv(); m.envMapIntensity = envI || 1; m.needsUpdate = true;
}
function pcApplySurfaces() {
  var on = opts.pc.relief === "on";
  pcSurfaces().forEach(function (q) {
    var m = q[0]; if (!m || !m.isPCLit) return;
    if (m.userData.realNormal) m.roughness = 1; else { m.roughness = q[2]; m.metalness = q[3]; }
    if (m.userData.realNormal) { var rn = on ? m.userData.realNormal : null; if (m.normalMap !== rn) { m.normalMap = rn; m.needsUpdate = true; } return; } /* a full texture set has its own normal map and roughness */
    var want = on && m.map ? reliefOf(m.map, q[1]) : null;
    if (m.normalMap !== want) { m.normalMap = want; m.normalScale = new THREE.Vector2(1, 1); m.needsUpdate = true; }
  });
  DETAIL.forEach(function (m) { var rn = on ? m.userData.realNormal : null; if (m.normalMap !== rn) { m.normalMap = rn; m.needsUpdate = true; } });
  pcMetal(goldMat, 0.32, 1, 1.4); pcMetal(gemMat, 0.12, 0.1, 1.6);
}

/* ---- shadows ---- */
var warpDepthMat = addWarp(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })), warpDistMat = addWarp(new THREE.MeshDistanceMaterial());
var slabDepthMat = addWarp(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })), slabDistMat = addWarp(new THREE.MeshDistanceMaterial());
function pcShadowLights() { var c = opts.pc.shadows; return { sun: c !== "off", fire: c === "fire" || c === "torches", torches: c === "torches" ? 3 : 0 }; }
function pcApplyShadows() {
  var c = opts.pc, s = pcShadowLights(), res = +c.shadowRes || 2048, key = c.shadows + res;
  if (key === GFX.shadowKey) return; GFX.shadowKey = key;
  renderer.shadowMap.enabled = s.sun;
  function setL(l, on, size, near, far, bias, nb, rad) {
    l.castShadow = on; if (!on) return;
    l.shadow.mapSize.set(size, size); l.shadow.bias = bias; l.shadow.normalBias = nb; l.shadow.radius = rad;
    l.shadow.camera.near = near; l.shadow.camera.far = far; l.shadow.camera.updateProjectionMatrix();
    if (l.shadow.map) { l.shadow.map.dispose(); l.shadow.map = null; }
  }
  setL(sun, s.sun, res, 1, 80, -0.0005, 0.03, 2.5);
  sun.intensity = s.sun ? 0.5 : 0.3;
  var ps = res >= 4096 ? 1024 : 512;
  setL(heartLight, s.fire, ps, 0.15, 12, -0.004, 0.03, 3);
  heartLight.shadow.autoUpdate = false;
  torchPool.forEach(function (l, i) { setL(l, i < s.torches, ps, 0.1, 4.6, -0.006, 0.03, 3); l.shadow.autoUpdate = false; l.userData.sp = null; });
}
/* point shadows: one cube map a frame, round-robin over the fire and the shadowed torches; a torch
   that moved to a new flame gets its map redrawn straight away */
function pcShadowTick() {
  if (!renderer.shadowMap.enabled) return;
  var r = cam.dist * 0.9 + 6, sc = sun.shadow.camera;
  sun.position.set(cam.tx - 10, 22, cam.tz + 9); sun.target.position.set(cam.tx, 0, cam.tz); sun.target.updateMatrixWorld();
  if (sc.right !== r) { sc.left = sc.bottom = -r; sc.right = sc.top = r; sc.updateProjectionMatrix(); }
  var pl = [];
  if (heartLight.castShadow) pl.push(heartLight);
  torchPool.forEach(function (l) {
    if (!l.castShadow) return;
    var p = l.position, q = l.userData.sp;
    if (!q || Math.abs(q.x - p.x) + Math.abs(q.y - p.y) + Math.abs(q.z - p.z) > 0.01) { l.shadow.needsUpdate = true; l.userData.sp = p.clone(); }
    else pl.push(l);
  });
  /* at most one cube map a frame, and each light at most every other frame (with the fire alone, its
     cube was redrawn every frame, which made Ultra cost more than Max) */
  GFX.fno = (GFX.fno || 0) + 1;
  for (var t = 0; t < pl.length; t++) {
    var l = pl[GFX.rr++ % pl.length];
    if (GFX.fno - (l.userData.shF || 0) < 2 || (l.intensity <= 0 && l !== heartLight)) continue;
    l.shadow.needsUpdate = true; l.userData.shF = GFX.fno; break;
  }
}

/* ---- post-processing shaders ---- */
var HAZE_N = 14;
/* Light haze runs at half resolution (it is soft, and it was the costliest pass after the shadows):
   HAZE_GEN writes the in-scattered light plus the ray's length into a half-size target, and HAZE_MIX
   adds it back at full size, weighting the four nearest half-size samples by how close their ray
   length is to this pixel's, so the glow doesn't bleed across the edge of a wall. */
var HAZE_RAY = [
  "vec3 hzRay(vec2 uv, float d, out float L) {",
  "  vec4 vp = projInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); vp.xyz /= vp.w;",
  "  vec3 wp = (camWorld * vec4(vp.xyz, 1.0)).xyz; vec3 rd = wp - camPos; L = length(rd); return rd / max(L, 1e-4); }"].join("\n");
var HAZE_GEN = {
  uniforms: { tDepth: { value: null }, projInv: { value: new THREE.Matrix4() }, camWorld: { value: new THREE.Matrix4() }, camPos: { value: new THREE.Vector3() },
    lPos: { value: [] }, lCol: { value: [] }, lN: { value: 0 }, density: { value: 0.011 }, uT: fxU.uT },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
  fragmentShader: [
    "#define HN " + HAZE_N,
    "uniform sampler2D tDepth; uniform mat4 projInv; uniform mat4 camWorld; uniform vec3 camPos;",
    "uniform vec3 lPos[HN]; uniform vec4 lCol[HN]; uniform int lN; uniform float density; uniform float uT; varying vec2 vUv;",
    NOISE_GLSL, HAZE_RAY,
    "void main(){",
    "  float L; vec3 rd = hzRay(vUv, texture2D(tDepth, vUv).x, L); float Lc = min(L, 70.0);",
    "  vec3 acc = vec3(0.0);",
    "  for (int i = 0; i < HN; i++) { if (i >= lN) break;",
    "    vec3 q = lPos[i] - camPos; float b = dot(q, rd); float h = sqrt(max(dot(q, q) - b * b, 0.0)); h = max(h, 0.35);",
    "    float I = (atan((Lc - b) / h) - atan(-b / h)) / h;",
    "    float win = clamp(1.0 - h / lCol[i].w, 0.0, 1.0);",
    "    vec3 mid = camPos + rd * clamp(b, 0.0, Lc);",
    "    float dust = 0.7 + 0.6 * vn(mid.xz * 0.7 + vec2(uT * 0.12, mid.y * 1.3 - uT * 0.05));",
    "    acc += lCol[i].rgb * I * win * win * win * dust; }",
    "  gl_FragColor = vec4(acc * density, L); }"].join("\n")
};
var HAZE_MIX = {
  uniforms: { tDiffuse: { value: null }, tHaze: { value: null }, tDepth: { value: null }, hRes: { value: new THREE.Vector2(1, 1) },
    projInv: { value: new THREE.Matrix4() }, camWorld: { value: new THREE.Matrix4() }, camPos: { value: new THREE.Vector3() } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: [
    "uniform sampler2D tDiffuse; uniform sampler2D tHaze; uniform sampler2D tDepth; uniform vec2 hRes; uniform mat4 projInv; uniform mat4 camWorld; uniform vec3 camPos; varying vec2 vUv;",
    HAZE_RAY,
    "void main(){",
    "  vec4 c = texture2D(tDiffuse, vUv); float L; hzRay(vUv, texture2D(tDepth, vUv).x, L);",
    "  vec2 hp = vUv * hRes - 0.5; vec2 f = fract(hp); vec2 b = (floor(hp) + 0.5) / hRes; vec2 t = 1.0 / hRes;",
    "  vec3 sum = vec3(0.0); float ws = 0.0; float tol = 0.03 * L + 0.08;",
    "  for (int j = 0; j < 4; j++) { vec2 o = vec2(float(j - (j / 2) * 2), float(j / 2));",
    "    vec4 s = texture2D(tHaze, b + o * t); float wb = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y);",
    "    float w = wb * exp(-abs(s.a - L) / tol) + 1e-5 * wb; sum += s.rgb * w; ws += w; }",
    "  c.rgb += sum / ws;",
    "  gl_FragColor = c; }"].join("\n")
};
var GRADE_SHADER = {
  uniforms: { tDiffuse: { value: null }, uT: fxU.uT, aspect: { value: 1 }, vig: { value: 0.32 }, grain: { value: 0.014 }, sat: { value: 1.08 }, shoulder: { value: 0.78 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: [
    "uniform sampler2D tDiffuse; uniform float uT; uniform float aspect; uniform float vig; uniform float grain; uniform float sat; uniform float shoulder; varying vec2 vUv;",
    "float hsh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }",
    "void main(){",
    "  vec3 c = max(texture2D(tDiffuse, vUv).rgb, 0.0);",
    /* per channel, like the old clamp, so stacked fire glows still run hot towards yellow-white, but roll off softly */
    "  float k = 1.0 - shoulder; vec3 over = max(c - shoulder, 0.0); c = min(c, vec3(shoulder)) + k * (1.0 - exp(-over / k));",
    "  float l = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(vec3(l), c, sat);",
    "  c += pow(1.0 - clamp(l, 0.0, 1.0), 6.0) * vec3(0.010, 0.006, 0.004);",
    "  vec2 q = vUv - 0.5; q.x *= aspect; c *= mix(1.0 - vig, 1.0, smoothstep(0.95, 0.28, length(q)));",
    "  c += (hsh(vUv * 1931.0 + fract(uT * 7.13)) - 0.5) * grain;",
    "  gl_FragColor = vec4(c, 1.0); }"].join("\n")
};

/* ---- GPU timings (frame meter): one timer query per stage of the frame, read back a few frames later ---- */
var GT = { gl: renderer.getContext(), ext: null, pend: [], ms: {}, order: [] };
GT.ext = GT.gl.getExtension("EXT_disjoint_timer_query_webgl2");
function gtOn() { return !!(GT.ext && opts.fps); }
function gtWrap(name, fn) {
  if (!gtOn()) return fn();
  var gl = GT.gl, q = gl.createQuery(); gl.beginQuery(GT.ext.TIME_ELAPSED_EXT, q);
  try { return fn(); } finally { gl.endQuery(GT.ext.TIME_ELAPSED_EXT); GT.pend.push([name, q]); if (GT.order.indexOf(name) < 0) GT.order.push(name); }
}
function gtPoll() {
  if (!GT.ext) return; var gl = GT.gl, dis = gl.getParameter(GT.ext.GPU_DISJOINT_EXT);
  GT.pend = GT.pend.filter(function (p) {
    if (!gl.getQueryParameter(p[1], gl.QUERY_RESULT_AVAILABLE)) return true;
    if (!dis) { var v = gl.getQueryParameter(p[1], gl.QUERY_RESULT) / 1e6; GT.ms[p[0]] = GT.ms[p[0]] == null ? v : GT.ms[p[0]] * 0.9 + v * 0.1; }
    gl.deleteQuery(p[1]); return false;
  });
  if (GT.pend.length > 200) GT.pend.splice(0, GT.pend.length - 200);
}
function gtText() {
  if (!GT.ext) return " · GPU timings not available in this browser";
  var tot = 0, parts = GT.order.map(function (k) { var v = GT.ms[k] || 0; tot += v; return k + " " + v.toFixed(1); });
  return "\nGPU " + tot.toFixed(1) + " ms: " + parts.join(" · ");
}
/* ---- water reflections: for each water pixel (alpha 0.5 in the scene), march the mirrored view ray through the depth
   buffer and mix in whatever the picture already shows there (walls, torches, bridges, creatures). It can only reflect what is on
   screen; a ray that finds nothing keeps the water's own colour. Only on while water is near the view. ---- */
var WATER_SSR = {
  uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, vp: { value: new THREE.Matrix4() }, projInv: { value: new THREE.Matrix4() }, camWorld: { value: new THREE.Matrix4() }, camPos: { value: new THREE.Vector3() }, uT: { value: 0 } },
  vertexShader: HAZE_MIX.vertexShader,
  fragmentShader: "uniform sampler2D tDiffuse; uniform sampler2D tDepth; uniform mat4 vp; uniform mat4 projInv; uniform mat4 camWorld; uniform vec3 camPos; uniform float uT; varying vec2 vUv;\n" +
    NOISE_GLSL + RIPPLE_GLSL + HAZE_RAY + "\nvoid main(){ vec4 c = texture2D(tDiffuse, vUv); float mask = smoothstep(0.95, 0.6, c.a) * step(0.25, c.a);\n" +
    " if (mask > 0.0) { float L; vec3 rd = hzRay(vUv, texture2D(tDepth, vUv).x, L); vec3 wp = camPos + rd * L;\n" +
    "  vec3 n = ripple(wp.xz, uT, 0.05), r = reflect(rd, n); r.y = max(r.y, 0.05); vec3 hit = vec3(0.0); float got = 0.0, st = 0.07, t = 0.05 + st * hsh(gl_FragCoord.xy), pt = 0.0;\n" +
    "  for (int i = 0; i < 30; i++) { vec3 q = wp + r * t; vec4 s = vp * vec4(q, 1.0); if (s.w <= 0.0) break; vec2 u = s.xy / s.w * 0.5 + 0.5; if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) break;\n" +
    "   float Ls; hzRay(u, texture2D(tDepth, u).x, Ls); float dl = distance(q, camPos) - Ls;\n" +
    "   if (dl > 0.0 && dl < 0.25 + (t - pt) * 2.0) { float a = pt, b = t; for (int j = 0; j < 4; j++) { float m = 0.5 * (a + b); vec4 sm = vp * vec4(wp + r * m, 1.0); vec2 um = sm.xy / sm.w * 0.5 + 0.5; float Lm; hzRay(um, texture2D(tDepth, um).x, Lm); if (distance(wp + r * m, camPos) > Lm) { b = m; u = um; } else a = m; }\n" +
    "    vec4 hc = texture2D(tDiffuse, u); if (hc.a > 0.95 || hc.a < 0.25) { vec2 ed = smoothstep(vec2(0.0), vec2(0.08), u) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - u); hit = min(hc.rgb, vec3(1.6)); got = ed.x * ed.y * (1.0 - smoothstep(2.5, 5.0, t)); } break; }\n" +
    "   pt = t; t += st; st *= 1.1; }\n" +
    "  float F = 0.45 + 0.5 * pow(1.0 - max(dot(-rd, n), 0.0), 2.0); c.rgb = mix(c.rgb, c.rgb * 0.45 + hit * 1.15, F * got * mask); }\n" +
    " c.a = 1.0; gl_FragColor = c; }"
};
/* ---- depth of field: when zoomed right in, things nearer or further than the point the camera looks at go softly out of focus ---- */
var DOF_SHADER = {
  uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, near: { value: 0.3 }, far: { value: 200 }, focus: { value: 10 }, amt: { value: 0 }, res: { value: new THREE.Vector2(1, 1) } },
  vertexShader: HAZE_MIX.vertexShader,
  fragmentShader: "uniform sampler2D tDiffuse; uniform sampler2D tDepth; uniform float near, far, focus, amt; uniform vec2 res; varying vec2 vUv;\n" +
    "float vz(vec2 u){ return near * far / (far - texture2D(tDepth, u).x * (far - near)); }\n" +
    "float coc(float z){ return smoothstep(0.14, 0.75, abs(z - focus) / min(z, focus)); }\n" +
    "void main(){ float z = vz(vUv), c0 = coc(z), R = amt * res.y * 0.0085; vec3 sum = texture2D(tDiffuse, vUv).rgb; float ws = 1.0;\n" +
    " for (int i = 1; i <= 28; i++) { float fi = float(i), a = fi * 2.39996, r = sqrt(fi / 28.0); vec2 u = vUv + vec2(cos(a), sin(a)) * r * R / res;\n" +
    "  float zs = vz(u), cs = coc(zs); float w = zs < z - 0.05 ? cs : min(c0, max(cs, c0 * 0.6)); w = smoothstep(r - 0.12, r + 0.12, w); sum += min(texture2D(tDiffuse, u).rgb, vec3(6.0)) * w; ws += w; }\n" +
    " gl_FragColor = vec4(sum / ws, 1.0); }"
};
/* the lights the liquids mirror, whether water is near enough to need its pass, and how strong the close-up blur is */
var LIQ = { t: 0, near: false };
function pcLiqTick(dt) {
  var P = GFX.passes, L = GFX.lights.filter(function (l) { return !l.userData.off && l.intensity > 0.02 && l.distance > 0 && lavaPool.indexOf(l) < 0; });
  L.sort(function (a, b) { return (Math.pow(a.position.x - cam.tx, 2) + Math.pow(a.position.z - cam.tz, 2)) - (Math.pow(b.position.x - cam.tx, 2) + Math.pow(b.position.z - cam.tz, 2)); });
  for (var i = 0; i < LIQ_N; i++) { var l = L[i], p = liqU.lP.value[i], c = liqU.lC.value[i]; if (!l) { c.set(0, 0, 0); continue; } l.getWorldPosition(hzV); p.set(hzV.x, hzV.y, hzV.z, l.distance * 1.3); c.set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.intensity); }
  LIQ.t -= dt; if (LIQ.t <= 0) { LIQ.t = 0.5; LIQ.near = false; var R = Math.ceil(cam.dist * 1.6 + 4), x0 = Math.max(0, Math.floor(cam.tx - R)), x1 = Math.min(W - 1, Math.floor(cam.tx + R)), y0 = Math.max(0, Math.floor(cam.tz - R)), y1 = Math.min(H - 1, Math.floor(cam.tz + R));
    for (var y = y0; y <= y1 && !LIQ.near; y++) for (var x = x0; x <= x1; x++) { var n = y * W + x; if ((tiles[n] === T_WATER || under[n] === T_WATER) && seen(n)) { LIQ.near = true; break; } } }
  camera.updateMatrixWorld();
  if (P.water) { P.water.enabled = LIQ.near; var u = P.water.uniforms; u.vp.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); u.projInv.value.copy(camera.projectionMatrixInverse); u.camWorld.value.copy(camera.matrixWorld); u.camPos.value.setFromMatrixPosition(camera.matrixWorld); }
  if (P.dof) {
    var a = possessed || isPaintTool(tool) || mode === "none" ? 0 : clamp((9.5 - cam.dist) / 4.5, 0, 1), d = P.dof.uniforms;
    d.amt.value += (a - d.amt.value) * Math.min(1, dt * 6); if (d.amt.value < 0.02 && a === 0) d.amt.value = 0;
    P.dof.enabled = d.amt.value > 0; d.focus.value = cam.dist; d.near.value = camera.near; d.far.value = camera.far; d.res.value.set(GFX.sceneRT.width, GFX.sceneRT.height);
  }
}
/* ---- composer ---- */
function pcKey() { var c = opts.pc; return [c.aa, c.ao, c.bloom, c.haze, c.grade, c.water, c.dof].join("|"); }
function buildComposer() {
  var c = opts.pc, key = pcKey();
  if (GFX.composer && GFX.key === key) return;
  if (GFX.composer) { try { Object.keys(GFX.passes).forEach(function (k) { if (GFX.passes[k].dispose) GFX.passes[k].dispose(); }); GFX.composer.dispose(); GFX.sceneRT.dispose(); if (GFX.sceneRT.depthTexture) GFX.sceneRT.depthTexture.dispose(); } catch (e) {} }
  GFX.key = key; GFX.passes = {};
  var pr = renderer.getPixelRatio(), w = Math.max(1, Math.round(vw * pr)), h = Math.max(1, Math.round(vh * pr));
  var ms = c.aa.indexOf("msaa8") === 0 ? 8 : c.aa.indexOf("msaa4") === 0 ? 4 : 0;
  /* the scene draws into its own target (MSAA, depth texture); the composer's two targets have no
     depth, so no pass can ever draw into the depth it reads, whichever way the composer has swapped */
  var dt = new THREE.DepthTexture(w, h); dt.type = THREE.UnsignedIntType;
  var rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: ms, depthTexture: dt });
  var comp = new THREE.EffectComposer(renderer, new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false })), P = GFX.passes;
  comp.setPixelRatio(pr);
  P.scene = new THREE.ShaderPass({ uniforms: { tScene: { value: null } }, vertexShader: HAZE_MIX.vertexShader,
    fragmentShader: "uniform sampler2D tScene; varying vec2 vUv; void main(){ vec4 c = texture2D(tScene, vUv); bvec4 bad = bvec4(isnan(c.r) || isinf(c.r), isnan(c.g) || isinf(c.g), isnan(c.b) || isinf(c.b), isnan(c.a) || isinf(c.a)); gl_FragColor = any(bad) ? vec4(0.0, 0.0, 0.0, 1.0) : clamp(c, 0.0, 64.0); }" }, "tNone");
  /* the copy also drops NaN and infinite pixels and caps the rest: on an RTX 4070 (Direct3D 11) 8x MSAA
     left a few NaN pixels in the scene, and bloom smeared them into big black boxes */
  P.scene.uniforms.tScene.value = rt.texture; /* ShaderPass clones its uniforms, so textures and the shared clock are linked after */
  comp.addPass(P.scene);
  if (c.water === "on") { P.water = new THREE.ShaderPass(WATER_SSR); P.water.uniforms.tDepth.value = dt; P.water.uniforms.uT = fxU.uT; comp.addPass(P.water); }
  if (c.ao !== "off") {
    P.ao = new THREE.GTAOPass(scene, camera, w, h, { depthTexture: dt });
    P.ao.output = THREE.GTAOPass.OUTPUT.Default; P.ao.blendIntensity = c.ao === "high" ? 0.9 : 0.75;
    P.ao.updateGtaoMaterial({ radius: c.ao === "high" ? 0.55 : 0.4, distanceExponent: 1.6, thickness: 0.8, scale: 1.1, samples: c.ao === "high" ? 16 : 10, distanceFallOff: 1, screenSpaceRadius: false });
    P.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: c.ao === "high" ? 6 : 4, radiusExponent: 1, rings: 2, samples: c.ao === "high" ? 16 : 10 });
    /* half resolution: its own targets and shader run at half size, the blend that applies it stays full size */
    P.ao.setSize = (function (f) { return function (w, h) { f.call(this, Math.max(1, Math.ceil(w / 2)), Math.max(1, Math.ceil(h / 2))); }; })(P.ao.setSize);
    comp.addPass(P.ao);
  }
  if (c.haze === "on") {
    var hz = GFX.hz || (GFX.hz = { scene: new THREE.Scene(), cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) });
    if (hz.mesh) { hz.scene.remove(hz.mesh); hz.mesh.material.dispose(); }
    var gm = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(HAZE_GEN.uniforms), vertexShader: HAZE_GEN.vertexShader, fragmentShader: HAZE_GEN.fragmentShader, depthTest: false, depthWrite: false });
    gm.uniforms.uT = fxU.uT; gm.uniforms.tDepth.value = dt;
    hz.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), gm); hz.mesh.frustumCulled = false; hz.scene.add(hz.mesh);
    if (hz.rt) hz.rt.dispose();
    hz.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    P.hazeGen = gm;
    P.haze = new THREE.ShaderPass(HAZE_MIX); P.haze.uniforms.tDepth.value = dt; P.haze.uniforms.tHaze.value = hz.rt.texture; comp.addPass(P.haze);
  }
  if (c.dof === "on") { P.dof = new THREE.ShaderPass(DOF_SHADER); P.dof.uniforms.tDepth.value = dt; comp.addPass(P.dof); }
  if (c.bloom !== "off") {
    P.bloom = c.bloom === "strong" ? new THREE.UnrealBloomPass(new THREE.Vector2(w, h), 0.52, 0.55, 0.82) : new THREE.UnrealBloomPass(new THREE.Vector2(w, h), 0.4, 0.45, 0.86);
    comp.addPass(P.bloom);
  }
  if (c.grade === "on") { P.grade = new THREE.ShaderPass(GRADE_SHADER); P.grade.uniforms.uT = fxU.uT; comp.addPass(P.grade); }
  if (/s$/.test(c.aa) || c.aa === "smaa") { P.smaa = new THREE.SMAAPass(); comp.addPass(P.smaa); }
  Object.keys(P).forEach(function (k) { var ps = P[k]; if (!ps || typeof ps.render !== "function") return; var f = ps.render, nm = k === "scene" ? "copy" : k === "haze" ? "haze (mix)" : k; ps.render = function () { var a = arguments, me = this; return gtWrap(nm, function () { return f.apply(me, a); }); }; });
  GFX.composer = comp; GFX.sceneRT = rt;
  comp.setSize(vw, vh); rt.setSize(w, h); pcHalfSize(w, h);
}
function pcHalfSize(w, h) {
  var hz = GFX.hz; if (!hz || !hz.rt || !GFX.passes.haze) return;
  var hw = Math.max(1, Math.ceil(w / 2)), hh = Math.max(1, Math.ceil(h / 2));
  hz.rt.setSize(hw, hh); GFX.passes.haze.uniforms.hRes.value.set(hw, hh);
}
/* the lights that light the haze: nearest to where the camera looks */
var hzV = new THREE.Vector3();
function pcHazeTick() {
  var P = GFX.passes; if (!P.haze) return;
  var u = P.hazeGen.uniforms, um = P.haze.uniforms, tx = cam.tx, tz = cam.tz;
  var L = GFX.lights.filter(function (l) { return !l.userData.off && l.intensity > 0.02 && l.distance > 0; });
  L.sort(function (a, b) { return (Math.pow(a.position.x - tx, 2) + Math.pow(a.position.z - tz, 2)) - (Math.pow(b.position.x - tx, 2) + Math.pow(b.position.z - tz, 2)); });
  var n = Math.min(HAZE_N, L.length);
  while (u.lPos.value.length < HAZE_N) { u.lPos.value.push(new THREE.Vector3()); u.lCol.value.push(new THREE.Vector4()); }
  for (var i = 0; i < n; i++) { var l = L[i]; l.getWorldPosition(hzV); u.lPos.value[i].copy(hzV); u.lCol.value[i].set(l.color.r * l.intensity, l.color.g * l.intensity, l.color.b * l.intensity, l.distance * 1.15); }
  u.lN.value = n;
  u.density.value = 0.011;
  camera.updateMatrixWorld();
  u.projInv.value.copy(camera.projectionMatrixInverse); u.camWorld.value.copy(camera.matrixWorld); u.camPos.value.setFromMatrixPosition(camera.matrixWorld);
  um.projInv.value.copy(u.projInv.value); um.camWorld.value.copy(u.camWorld.value); um.camPos.value.copy(u.camPos.value);
}

/* Materials only rebuild their shader when flagged, so flag each one once per mode change.
   This also runs every second, to catch meshes and materials created after the switch. */
/* PC: shaders are compiled ahead of use. Three.js compiles a material's program the first time something drawn with it
   comes into view, and on Direct3D 11 (ANGLE) that took whole seconds: the owner's RTX 4070 fell to 10 fps for a few
   seconds whenever the camera reached a new room, the fire or lava. Once a second (from gfxScan) this counts the
   materials in the scene; when new ones have appeared it asks compileAsync, which uses the driver's parallel compile,
   to build every program in the background. */
var WARM = { n: 0, busy: false };
function pcWarm() {
  if (!renderer.compileAsync || WARM.busy) return;
  var seen = new Set(); scene.traverse(function (o) { var m = o.material; if (!m) return; if (Array.isArray(m)) m.forEach(function (x) { seen.add(x); }); else seen.add(m); });
  if (seen.size === WARM.n) return;
  WARM.n = seen.size; WARM.busy = true;
  var c0 = camera.layers.mask; camera.layers.enableAll();
  var p, rt0 = renderer.getRenderTarget(); if (GFX.sceneRT) renderer.setRenderTarget(GFX.sceneRT);
  try { p = renderer.compileAsync(scene, camera); } catch (e) { p = null; }
  renderer.setRenderTarget(rt0);
  camera.layers.mask = c0;
  if (p && p.then) p.then(function () { WARM.busy = false; }, function () { WARM.busy = false; }); else WARM.busy = false;
}
function gfxScan() {
  var sh = renderer.shadowMap.enabled, lights = [];
  /* the fire's light sits inside its own crystal and stand, and torch lights sit on their brackets:
     those would only throw a star of hard shadows round themselves */
  [heartG, rheartG].forEach(function (g) { g.traverse(function (o) { o.userData.noCast = 1; }); });
  if (PR.torch) PR.torch.userData.noCast = 1;
  imRockTop.userData.noCast = 1; /* solid rock tops only ever shade other rock tops at the same height */
  scene.traverse(function (o) {
    if (o.isPointLight) lights.push(o);
    if (!o.material) return;
    var ms = Array.isArray(o.material) ? o.material : [o.material];
    for (var i = 0; i < ms.length; i++) {
      var m = ms[i]; if (m.userData.gfx !== GFX.stamp) { m.userData.gfx = GFX.stamp; m.needsUpdate = true; }
      if (!m.userData.aniso) { m.userData.aniso = 1; ["map", "emissiveMap", "normalMap"].forEach(function (k) { if (m[k] && m[k].anisotropy < MAX_ANISO) { m[k].anisotropy = MAX_ANISO; m[k].needsUpdate = true; } }); }
    }
    if (!o.isMesh || o.userData.chunkOf) return;
    var m0 = ms[0], lit = !m0.isMeshBasicMaterial && !m0.isShaderMaterial && !m0.transparent && m0.blending === THREE.NormalBlending;
    o.receiveShadow = sh && lit;
    o.castShadow = sh && lit && !o.userData.noCast && o.geometry !== gPlane && o.geometry !== gDisc && o.geometry !== gQuad;
    if (m0.userData.warp && !o.customDepthMaterial) { o.customDepthMaterial = m0.userData.warp === 2 ? slabDepthMat : warpDepthMat; o.customDistanceMaterial = m0.userData.warp === 2 ? slabDistMat : warpDistMat; }
  });
  GFX.lights = lights;
  pcWarm();
  /* the wall stone and prop textures load later: pick up their relief once they are in */
  if (opts.pc.relief === "on" && !fortMat.userData.realNormal && fortMat.map && fortMat.map.image && fortMat.normalMap !== reliefOf(fortMat.map, 2.6)) pcApplySurfaces();
}
function pcApply() {
  renderer.setPixelRatio(pcRatio());
  pcApplyShadows(); pcApplySurfaces();
  GFX.stamp++; gfxScan();
  buildComposer();
  fpsEl.hidden = !opts.fps;
}
/* tests (no GPU): ?hold stops drawing until __ed.draw() asks for frames */
GFX.hold = /[?&]hold\b/.test(location.search);
function gfxRender(dt) {
  if ((GFX.hold || GFX.bench) && !GFX.once) return; GFX.once = false;
  renderer.info.autoReset = false; renderer.info.reset(); /* counted over every pass of the frame */
  if (VW && VW.open) { vwTick(dt); renderer.render(VW.scene, VW.cam); return; }
  GFX.scanT -= dt; if (GFX.scanT <= 0) { GFX.scanT = 1; gfxScan(); }
  if (!GFX.composer) buildComposer();
  pcChunkSync(); pcShadowTick(); pcHazeTick(); pcLiqTick(dt);
  var P = GFX.passes;
  gtPoll();
  /* per-pixel light puts a light's full strength right under it, so the pale hero floors burned
     to white round the Sun Altar: draw those two lights a little weaker */
  PC_LIGHTS.forEach(function (q) { q[0].userData.i0 = q[0].intensity; q[0].intensity *= q[0].userData.off ? 0 : q[1]; });
  renderer.setRenderTarget(GFX.sceneRT); gtWrap("scene+shadows", function () { renderer.render(scene, camera); });
  PC_LIGHTS.forEach(function (q) { q[0].intensity = q[0].userData.i0; });
  if (P.haze) { renderer.setRenderTarget(GFX.hz.rt); gtWrap("haze (half)", function () { renderer.render(GFX.hz.scene, GFX.hz.cam); }); }
  renderer.setRenderTarget(null);
  if (P.grade) P.grade.uniforms.aspect.value = vw / vh;
  GFX.composer.render(dt);
  var F = GFX.fps; F.n++; F.t += dt; if (F.t >= 0.5) { F.v = F.n / F.t; F.n = 0; F.t = 0; if (opts.fps) { var ri = renderer.info.render; fpsEl.textContent = Math.round(F.v) + " fps · " + ri.calls + " draws · " + (ri.triangles / 1e6).toFixed(2) + "M tris" + gtText(); } }
}
var PC_LIGHTS = [[altarLight, 0.45], [gateLight, 0.75]];
var fpsEl = document.createElement("div"); fpsEl.id = "fpsMeter"; fpsEl.hidden = true; document.body.appendChild(fpsEl);
function rand() { return Math.floor(Math.random() * 2147483647); }
function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; } }
function saveRun() { writeJSON(RUN_KEY, run); }
function maybeHelp() { var seen = false; try { seen = !!localStorage.getItem(HELP_KEY); } catch (e) {} if (!seen) openHelp(); }
var ATTRACT = null;
function toAttract() {
  mode = "none"; run = null; cfg = defaultCfg(); cfg.fog = false; cfg.firstRaid = 1e9; cfg.label = "Menu";
  newGame(rand()); attractDungeon();
}
/* the main menu's backdrop (UI Phase 4): a small working dungeon round the fire, with no enemies, that runs behind the menu */
function attractDungeon() {
  var hx = heart.tile % W, hy = (heart.tile / W) | 0, x, y, n;
  function ok(x0, y0, x1, y1) { for (y = y0 - 1; y <= y1 + 1; y++) for (x = x0 - 1; x <= x1 + 1; x++) { if (x < 2 || y < 2 || x > W - 3 || y > H - 3) return false; n = idx(x, y); if (struct[n] || tiles[n] === T_BED || room[n]) return false; } return true; }
  function floor(n, r) { if (struct[n] || tiles[n] === T_BED) return; tiles[n] = T_FLOOR; under[n] = 0; owner[n] = 1; mark[n] = 0; if (r !== undefined) room[n] = r; }
  function hall(x0, y0, x1, y1) { var sx = x1 > x0 ? 1 : -1, sy = y1 > y0 ? 1 : -1; for (x = x0; x !== x1; x += sx) floor(idx(x, y0)); for (y = y0; y !== y1 + sy; y += sy) floor(idx(x1, y)); }
  var want = [R_LAIR, R_HATCH, R_TREAS, R_LIB, R_TRAIN], spots = [], k = 0, cx = heart.x, cz = heart.z;
  [-14, -8, -2, 4, 10].forEach(function (ox) { [-14, -8, -2, 4, 10].forEach(function (oy) { if (ox !== -2 || oy !== -2) spots.push([ox, oy]); }); });
  spots.sort(function (a, b) { return Math.hypot(a[0] + 2, a[1] + 2) - Math.hypot(b[0] + 2, b[1] + 2); });
  for (var i = 0; i < spots.length && k < want.length; i++) {
    var x0 = hx + spots[i][0], y0 = hy + spots[i][1], x1 = x0 + 4, y1 = y0 + 4; if (!ok(x0, y0, x1, y1)) continue;
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) floor(idx(x, y), want[k]);
    hall(hx, hy, x0 + 2, y0 + 2); k++; cx += x0 + 2.5; cz += y0 + 2.5;
  }
  ATTRACT = { x: cx / (k + 1), z: cz / (k + 1) };
  HEART_STORE = Math.max(HEART_STORE, 60000); heartGold = 40000; explored.fill(1);
  recount(); updateVision();
  for (n = 0; n < N; n++) if (room[n] === R_TREAS && owner[n] === 1) tgold[n] = tileStore(n) * 0.7;
  ["gnarl", "gnarl", "cinderwisp", "mothwitch", "bonewarden", "cindermonk", "ashdrake", "gravewight"].forEach(function (t, j) {
    var a = j * 0.8, e = spawnUnit(t, heart.x + Math.cos(a) * 2.4, heart.z + Math.sin(a) * 2.4, 1 + (j % 4));
    if (e) { e.hunger = 0.1; e.tired = 0.1 + j * 0.08; e.happy = 1; e.claimNest = true; e.reg = true; }
  });
  mapDirty = wallDirty = floorDirty = decorDirty = true;
  cam.tx = heart.x; cam.tz = heart.z; cam.dist = cam.distT = 21; cam.yaw = cam.yawT = 0.6;
}
function skirmishCfg(k) {
  var c = defaultCfg(); Object.assign(c, DIFF[k.diff] || {});
  c.startGold = { low: 1000, normal: 1500, high: 3000 }[k.gold] || 1500;
  c.goldVeins = { sparse: 10, normal: 18, rich: 28 }[k.map] || 18; c.layout = k.layout || "random";
  c.surviveRaids = k.win === "survive" ? 6 : 0; c.label = "Skirmish"; c.opp = k.opp || "heroes";
  var rd = { easy: 0.7, normal: 1, hard: 1.3, brutal: 1.6 }[k.diff] || 1; c.botSkill = rd; c.botGold = c.startGold; c.rvIncome = 1.5 * rd; c.rvFirst = Math.round(460 / rd); c.rvInterval = Math.round(270 / rd); c.rvHeartHp = Math.round(2000 * rd); c.rvLvl = rd > 1.2 ? 2 : 1; c.fog = k.fog !== "off"; c.terrain = k.terrain || "caverns";
  return c;
}
function versusCfg() {
  var c = skirmishCfg(opts.sk); c.opp = "both"; c.vs = true; c.coop = false; c.label = "Versus"; c.rvHeartHp = c.heartHp; c.surviveRaids = 0;
  c.firstRaid = Math.max(c.firstRaid, 420); /* a little longer before the first raid, as both keepers race to dig in */
  return c;
}
function startVersus(sd) {
  mode = "skirmish"; run = null; cfg = versusCfg();
  hideMenu(); newGame(sd); VS = true; kInit(); LOCALK = 1; useK(1);
  buildStrip(); updateTray(); mapDirty = true;
}
function startSkirmish() {
  if (resizeTo(DEF_W, DEF_H, "skirmish")) return;
  var k = opts.sk, sd = parseInt(k.seed, 10);
  mode = "skirmish"; run = null; cfg = skirmishCfg(k);
  hideMenu(); newGame(isNaN(sd) ? rand() : sd); maybeHelp();
}
function campaignCfg() {
  var c = defaultCfg(), d = run.depth;
  c.startGold = 1500 + 300 * upLvl("coffers"); c.heartHp = 1500 + 250 * upLvl("heart"); c.imps = 4 + upLvl("swarm");
  c.manaMul = 1 + 0.15 * upLvl("well"); c.portalMul = 1 - 0.1 * upLvl("lure");
  c.unlock = ["lash", "train", "mend"].slice(0, upLvl("lore"));
  c.terrain = depthTerrain(d);
  c.raidLvl = Math.floor((d - 1) * 0.7); c.garrisonLvl = 2 + Math.ceil(d / 3); c.firstRaid = Math.max(200, 330 - 20 * (d - 1)); c.raidInterval = Math.max(140, 200 - 12 * (d - 1));
  c.altarHp = 1600 + 200 * d; c.surviveRaids = 4;
  c.opp = DEPTH_OPP[d - 1] || "heroes";
  c.botSkill = 0.8 + 0.08 * d; c.rvIncome = 1.1 + 0.12 * d; c.rvFirst = Math.max(300, 500 - 18 * d); c.rvInterval = Math.max(170, 280 - 10 * d); c.rvHeartHp = 1500 + 180 * d; c.rvLvl = 1 + Math.floor(d / 3); c.rvCap = 8 + d;
  if (d >= RUN_DEPTHS) { c.altarHp = 3600; c.garrisonLvl += 1; c.surviveRaids = 0; c.label = "The Grand Cathedral"; }
  else { NODES[run.node].mod(c); c.label = NODES[run.node].name + (c.opp === "rival" ? " (rival keeper)" : c.opp === "both" ? " (rival and heroes)" : ""); }
  run.bargains.forEach(function (id) { var b = BARGAINS.filter(function (x) { return x.id === id; })[0]; if (b) b.apply(c); });
  c.startGold += run.gold;
  return c;
}
function startRun() {
  if (resizeTo(DEF_W, DEF_H, "newrun")) return;
  stashSave(); removeKey(SAVE_KEY);
  run = { depth: 1, node: "cavern", bargains: [], carry: [], gold: 0, shards: 0, kills: 0, stage: null };
  meta.runs++; saveMeta(); removeKey(RUN_KEY); beginDepth();
}
function beginDepth() {
  if (W !== DEF_W || H !== DEF_H) { writeJSON(RUN_KEY, run); resizeTo(DEF_W, DEF_H, "depth"); return; }
  mode = "campaign"; run.stage = null; cfg = campaignCfg();
  hideMenu(); newGame(rand(), run.carry);
  toast("Depth " + run.depth + ": " + cfg.label + ".", "good"); maybeHelp();
}
function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
function depthCleared() {
  var finalDepth = run.depth >= RUN_DEPTHS, mul = finalDepth ? 2 : NODES[run.node].shards;
  var earned = Math.round((10 + 5 * run.depth + Math.floor(kills / 2)) * mul);
  meta.shards += earned; run.shards += earned; run.kills += kills; meta.best = Math.max(meta.best, run.depth); saveMeta();
  var keep = 3 + upLvl("veteran");
  run.carry = ents.filter(function (e) { return !e.dead && e.side === CR && !e.leaving; })
    .sort(function (a, b) { return b.level - a.level || b.xp - a.xp; }).slice(0, keep).map(function (e) { return { type: e.type, level: e.level }; });
  run.gold = Math.floor(totalGold() * 0.3);
  if (finalDepth) { runOver(true); return; }
  run.offer = shuffle(BARGAINS.filter(function (b) { return run.bargains.indexOf(b.id) < 0; }).map(function (b) { return b.id; })).slice(0, 3);
  run.stage = "bargain"; run.lastEarned = earned; saveRun();
  showScreen("cleared");
}
function runOver(win) {
  if (win) meta.wins++;
  meta.best = Math.max(meta.best, win ? RUN_DEPTHS : run.depth - 1); saveMeta();
  var a = { win: win, depth: run.depth, shards: run.shards, kills: run.kills + (win ? 0 : kills), bargains: run.bargains.length };
  removeKey(RUN_KEY); dropOwnSave(); gameOver = true;
  showScreen("runOver", a);
}
function leaveGame() {
  $("confirm").hidden = true;
  if (NET.role) { netClose(); gameOver = true; ACTS.main(); return; }
  if (mode !== "campaign" && !cfg.showcase && !cfg.duel) { save(); stashSave(); } /* it can still be picked up from Load game */
  gameOver = true; dropOwnSave();
  if (mode === "campaign" && run) runOver(false); else ACTS.main();
}
function openPause() { if (mode === "none" || gameOver) return; showScreen("pause"); }

var menuOv = $("menuOv"), menuSheet = $("menuSheet"), screenName = "", optsBack = "main", pendingReset = false;
function shardsHtml(n) { return '<span class="shards"><span class="shard"></span>' + fmt(n) + "</span>"; }
function bargainName(id) { var b = BARGAINS.filter(function (x) { return x.id === id; })[0]; return b ? b.name : id; }
function continueLabel() {
  var d = readJSON(SAVE_KEY);
  if (d) return d.mode === "campaign" && d.run ? "Campaign, depth " + d.run.depth : d.cfg && d.cfg.showcase ? "Showcase" : "Skirmish";
  var r = readJSON(RUN_KEY);
  return r ? "Campaign, between depths" : "";
}
function trail(next) {
  var h = '<div class="trail" aria-label="Run progress">';
  for (var i = 1; i <= RUN_DEPTHS; i++) h += (i > 1 ? "<b></b>" : "") + '<i class="' + (i < next ? "done" : i === next ? "now" : "") + '">' + (i === RUN_DEPTHS ? "&#10022;" : i) + "</i>";
  return h + "</div>";
}
function segHtml(group, cur, items, act) {
  return '<div class="seg" role="group">' + items.map(function (it) {
    return '<button data-act="' + act + '" data-arg="' + group + ":" + it[0] + '" aria-pressed="' + (String(cur) === String(it[0])) + '">' + it[1] + "</button>";
  }).join("") + "</div>";
}
function field(label, html) { return '<div class="field"><span>' + label + "</span>" + html + "</div>"; }
/* end screens (UI Phase 4): a carved emblem over the title, a burning sun for a win, a guttered fire for a loss */
function endEmblem(win, tone) {
  var d = win ? '<circle cx="32" cy="34" r="11" fill="currentColor" opacity=".9"/><path d="M32 8v8M32 52v8M6 34h8M50 34h8M13.6 15.6l5.7 5.7M44.7 46.7l5.7 5.7M13.6 52.4l5.7-5.7M44.7 21.3l5.7-5.7"/>'
    : '<path d="M32 12c4 8 12 12 12 24a12 12 0 0 1-24 0c0-6 3-9 5-12 1 4 3 6 5 6-2-7 0-13 2-18z" opacity=".45"/><path d="M16 56h32"/><path d="M24 48h16"/>';
  return '<div class="end-emb' + (win ? " win" : " lose") + (tone ? " " + tone : "") + '"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true">' + d + "</svg></div>";
}
/* the keeper's best creature this game: the highest level one still alive */
function bestCrHtml() {
  var b = null; ents.forEach(function (e) { if (e.dead || e.side !== CR || foreign(e)) return; if (!b || e.level > b.level || (e.level === b.level && e.xp > b.xp)) b = e; });
  if (!b) return "";
  var U = UT[b.type];
  return '<div class="best-cr">' + crFace(b.type) + "<div><small>Your best creature</small><b>" + U.name + "</b> <span>level " + b.level + "</span></div></div>";
}
function statsHtml(list) { return '<dl class="stats">' + list.map(function (s) { return "<div><dt>" + s[0] + "</dt><dd>" + s[1] + "</dd></div>"; }).join("") + "</dl>"; }
/* =========================================================
   Creature viewer (main menu). Shows every unit with the new (GLB) or built-in model,
   plays each animation, and lists triangle and draw-call counts. Drag to turn, pinch or
   wheel to zoom, double-tap to reset. It draws its own small scene with the main renderer,
   so it adds no second WebGL context.
   ========================================================= */
var VW = { open: false, list: [], i: 0, style: "model", act: "idle", spin: true, obj: null, yaw: 0.5, pitch: 0.18, dist: 3, distT: 3, fit: 1, cy: 0.5, hold: 0, ptrs: {}, pinch: 0, lastTap: 0, fallback: false };
VW.scene = new THREE.Scene(); VW.scene.background = new THREE.Color(0x0d0907);
VW.cam = new THREE.PerspectiveCamera(35, 1, 0.02, 60);
VW.scene.add(new THREE.HemisphereLight(0xe6d2bc, 0x1a120e, 0.75));
(function () {
  var key = new THREE.DirectionalLight(0xffe2c0, 0.95); key.position.set(-2, 3, 2.5); VW.scene.add(key);
  var rim = new THREE.DirectionalLight(0x9fc8ff, 0.55); rim.position.set(2, 2, -3); VW.scene.add(rim);
  var fire = new THREE.PointLight(0xff7a2f, 0.8, 4, 1.6); fire.position.set(0.8, 0.4, 1); VW.scene.add(fire);
  var ft = mkTex(256, function (c, s) { var g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); g.addColorStop(0, "#5a3a26"); g.addColorStop(0.6, "#2a1a12"); g.addColorStop(1, "rgba(13,9,7,1)"); c.fillStyle = g; c.fillRect(0, 0, s, s); });
  var floor = VW.floor = new THREE.Mesh(new THREE.CircleGeometry(1.6, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ft })); VW.scene.add(floor);
  var ring = VW.ring = new THREE.Mesh(gTorus, bas(0xff7a2f, true)); ring.rotation.x = Math.PI / 2; ring.scale.set(0.62, 0.62, 0.2); ring.position.y = 0.005; VW.scene.add(ring);
})();
var VW_ACTS = [["idle", "Idle"], ["walk", "Walk"], ["attack", "Attack"], ["special", "Special"], ["train", "Train"], ["research", "Research"], ["eat", "Eat"], ["pray", "Pray"], ["sleep", "Sleep"], ["work", "Work"], ["dig", "Dig"], ["claim", "Claim"], ["fortify", "Fortify"], ["heal", "Heal"], ["lie", "Death"]];
var VW_ONCE = { attack: 1, special: 1, lie: 1, heal: 1 };
function vwTypes() { var a = []; for (var k in UT) a.push(k); return a; }
function vwHasModel(t) { return !!MODELS.chars[t]; }
function vwBuild() {
  var t = VW.list[VW.i], M = MODELS.chars[t], g = null;
  VW.fallback = false;
  if (VW.style === "model") {
    if (M) { try { g = M.cr ? buildCreatureModel(M) : buildFromModel(t); } catch (e) { g = null; } }
    if (!g) VW.fallback = true;
  }
  if (!g) g = makeUnit(t);
  g.scale.setScalar(UT[t].scale || 1);
  if (g.userData.carry) g.userData.carry.visible = false;
  if (VW.obj) VW.scene.remove(VW.obj);
  VW.obj = g; VW.scene.add(g); g.rotation.y = 0;
  /* frame it: height from the bounding box, ignoring the flat shadow disc */
  g.updateMatrixWorld(true);
  var box = new THREE.Box3().setFromObject(g);
  /* a skinned model's box comes from its unposed data (centimetres in some rigs), so measure its bones instead */
  var sk = null; g.traverse(function (o) { if (o.isSkinnedMesh && !sk) sk = o.skeleton; });
  if (sk) {
    box.makeEmpty(); var v = new THREE.Vector3();
    sk.bones.forEach(function (b) { box.expandByPoint(b.getWorldPosition(v)); });
    var pad = (box.max.y - box.min.y) * 0.12; box.expandByScalar(pad); box.min.y = 0;
  }
  var h = Math.max(0.2, box.max.y), w = Math.max(box.max.x - box.min.x, box.max.z - box.min.z, 0.2);
  VW.fit = Math.max(h, w * 0.8); VW.cy = h * 0.5; VW.distT = VW.dist = vwFitDist();
  var rs = Math.max(0.35, w * 0.75); VW.ring.scale.set(rs, rs, 0.2 * VW.fit); VW.floor.scale.setScalar(rs * 2);
  if (g.userData.acts && !g.userData.acts[VW.act]) VW.act = "idle";
  if (!g.userData.acts && ["idle", "walk", "attack", "work"].indexOf(VW.act) < 0) VW.act = "idle";
  VW.hold = 0; vwPlay(); vwUi();
}
/* pull back on narrow (portrait phone) screens so the model fits the width as well */
function vwFitDist() { return VW.fit * 3.4 * Math.max(1, 0.95 / (VW.cam.aspect || 1)); }
function vwPlay() { var ud = VW.obj && VW.obj.userData; if (ud && ud.acts) { ud.cur = ""; for (var k in ud.acts) ud.acts[k].stop(); playAct(ud, VW.act); } VW.hold = 0; VW.t = 0; }
function vwUi() {
  var t = VW.list[VW.i], U = UT[t], ud = VW.obj ? VW.obj.userData : {}, tc = VW.obj ? triCount(VW.obj) : { tris: 0, draws: 0 };
  $("vwName").textContent = U.name;
  var role = U.side === "hero" ? "Hero" : U.side === "imp" ? "Worker" : "Creature";
  $("vwInfo").textContent = role + " · " + U.hp + " health · " + U.dmg + " damage · speed " + U.speed + (U.range ? " · range " + U.range : "");
  var src = VW.style !== "classic" && !VW.fallback && MODELS.chars[t] ? (MODELS.chars[t].cfg.file + ".glb, new" + (ud.acts ? "" : ", not rigged yet")) : "Built-in classic model" + (VW.fallback ? (MODELS.loaded < MODELS.total ? " (new model still loading)" : " (no new model)") : "");
  $("vwTech").textContent = src + " · " + Math.round(tc.tris).toLocaleString() + " triangles · " + tc.draws + " draw calls";
  $("vwList").innerHTML = VW.list.map(function (k, i) { return '<button class="vw-chip' + (UT[k].side === "hero" ? " hero" : "") + '" data-vw="pick" data-i="' + i + '" aria-pressed="' + (i === VW.i) + '">' + UT[k].name + "</button>"; }).join("");
  $("vwOpts").innerHTML = '<span class="vw-lbl">Model</span>' +
    '<button class="vw-chip" data-vw="style" data-v="model" aria-pressed="' + (VW.style === "model") + '"' + (vwHasModel(t) ? "" : " disabled") + '>New</button>' +
    '<button class="vw-chip" data-vw="style" data-v="classic" aria-pressed="' + (VW.style === "classic") + '">Classic</button>' +
    '<span class="vw-sep"></span>' +
    '<button class="vw-chip" data-vw="spin" aria-pressed="' + VW.spin + '">Auto-turn</button>' +
    '<button class="vw-chip" data-vw="reset" aria-pressed="false">Reset view</button>';
  var acts = ud.acts ? VW_ACTS.filter(function (a) { return ud.acts[a[0]]; }).concat(Object.keys(ud.acts).filter(function (k) { return k.indexOf("x_") === 0; }).map(function (k) { return [k, k.slice(2).replace(/([a-z])([A-Z])/g, "$1 $2")]; })) : VW_ACTS.filter(function (a) { return ["idle", "walk", "attack", "work"].indexOf(a[0]) >= 0; });
  $("vwActs").innerHTML = '<span class="vw-lbl">Animation</span>' + acts.map(function (a) {
    var lbl = a[0] === "special" && MODELS.chars[t] && MODELS.chars[t].cfg.special ? MODELS.chars[t].cfg.special.replace(/([a-z])([A-Z])/g, "$1 $2") : a[1];
    return '<button class="vw-chip" data-vw="act" data-v="' + a[0] + '" aria-pressed="' + (VW.act === a[0]) + '">' + lbl + "</button>";
  }).join("");
  var on = $("vwList").querySelector('[aria-pressed="true"]'); if (on && on.scrollIntoView) try { on.scrollIntoView({ block: "nearest", inline: "nearest" }); } catch (e) {}
}
function vwStep(d) { VW.i = (VW.i + d + VW.list.length) % VW.list.length; vwBuild(); }
function vwOpen() {
  VW.list = vwTypes(); VW.open = true; $("viewer").hidden = false; tooltipEl.hidden = true;
  resize(); vwBuild();
  try { $("vwClose").focus({ preventScroll: true }); } catch (e) {}
}
function vwClose() { VW.open = false; $("viewer").hidden = true; if (VW.obj) { VW.scene.remove(VW.obj); VW.obj = null; } showScreen("main"); }
function vwTick(dt) {
  var g = VW.obj; if (!g) return;
  /* a sculpted model that finished loading after the viewer opened replaces the fallback */
  if (VW.fallback && VW.style === "model" && vwHasModel(VW.list[VW.i])) { vwBuild(); g = VW.obj; }
  VW.t = (VW.t || 0) + dt;
  var ud = g.userData;
  if (VW.spin && !Object.keys(VW.ptrs).length) g.rotation.y += dt * 0.5;
  if (ud.mixer) {
    ud.mixer.update(dt);
    if (ud.cr && ud.inner) crGearTick(VW.fx || (VW.fx = { id: 0, food: 0 }), ud, g, VW.t);
    var a = ud.acts[VW.act];
    if (a && (VW_ONCE[VW.act] || a.loop === THREE.LoopOnce) && !a.isRunning()) { VW.hold += dt; if (VW.hold > 0.9) vwPlay(); }
  } else {
    /* classic models: the same procedural motion the game uses */
    var tt = VW.t, mv = VW.act === "walk", dr = ud.drakeWings;
    g.position.y = mv ? Math.abs(Math.sin(tt * 8)) * 0.03 : 0;
    if (ud.weapon) ud.weapon.rotation.x = VW.act === "attack" ? (dr ? -Math.sin((tt * 1.6 % 1) * Math.PI) * 0.5 : Math.sin((tt * 1.6 % 1) * Math.PI) * 1.3) : VW.act === "work" ? 0.4 + Math.sin(tt * 4.4) * 0.9 : dr ? 0 : 0.15 + (mv ? Math.sin(tt * 8) * 0.2 : 0);
    if (ud.orbit) ud.orbit.rotation.y = tt * 3;
    if (ud.wl) { var fl = dr ? Math.sin(tt * (mv ? 9 : 3)) * 0.5 : Math.sin(tt * (mv ? 14 : 4)) * 0.5; if (dr) { ud.wl.rotation.z = 0.2 + fl; ud.wr.rotation.z = -0.2 - fl; } else { ud.wl.rotation.y = -0.4 - fl; ud.wr.rotation.y = 0.4 + fl; } }
  }
  VW.dist += (VW.distT - VW.dist) * Math.min(1, dt * 10);
  var cp = Math.cos(VW.pitch), c = VW.cam;
  c.position.set(Math.sin(VW.yaw) * cp * VW.dist, VW.cy + Math.sin(VW.pitch) * VW.dist, Math.cos(VW.yaw) * cp * VW.dist);
  c.lookAt(0, VW.cy - VW.fit * 0.22, 0);
}
(function () {
  var st = $("vwStage");
  function pts() { var a = []; for (var k in VW.ptrs) a.push(VW.ptrs[k]); return a; }
  st.addEventListener("pointerdown", function (e) {
    try { st.setPointerCapture(e.pointerId); } catch (er) {}
    VW.ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
    var p = pts(); if (p.length === 2) VW.pinch = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
    var now = performance.now(); if (p.length === 1 && now - VW.lastTap < 300) { VW.yaw = 0.5; VW.pitch = 0.18; VW.distT = vwFitDist(); if (VW.obj) VW.obj.rotation.y = 0; } VW.lastTap = now;
  });
  st.addEventListener("pointermove", function (e) {
    var o = VW.ptrs[e.pointerId]; if (!o) return;
    var p = pts();
    if (p.length === 1) { VW.yaw -= (e.clientX - o.x) * 0.008; VW.pitch = clamp(VW.pitch + (e.clientY - o.y) * 0.006, -0.25, 1.3); }
    o.x = e.clientX; o.y = e.clientY;
    if (p.length === 2) { var d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y); if (VW.pinch > 0) VW.distT = clamp(VW.distT * VW.pinch / d, VW.fit * 1.2, VW.fit * 8); VW.pinch = d; }
  });
  function up(e) { delete VW.ptrs[e.pointerId]; if (pts().length < 2) VW.pinch = 0; }
  st.addEventListener("pointerup", up); st.addEventListener("pointercancel", up);
  st.addEventListener("wheel", function (e) { e.preventDefault(); VW.distT = clamp(VW.distT * (e.deltaY > 0 ? 1.12 : 0.89), VW.fit * 1.2, VW.fit * 8); }, { passive: false });
  $("vwClose").addEventListener("click", vwClose);
  $("vwPrev").addEventListener("click", function () { vwStep(-1); });
  $("vwNext").addEventListener("click", function () { vwStep(1); });
  $("viewer").addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-vw]"); if (!b || b.disabled) return;
    var k = b.getAttribute("data-vw"), v = b.getAttribute("data-v");
    if (k === "pick") { VW.i = +b.getAttribute("data-i"); vwBuild(); }
    else if (k === "style") { VW.style = v; vwBuild(); }
    else if (k === "act") { VW.act = v; vwPlay(); vwUi(); }
    else if (k === "spin") { VW.spin = !VW.spin; vwUi(); }
    else if (k === "reset") { VW.yaw = 0.5; VW.pitch = 0.18; VW.distT = vwFitDist(); if (VW.obj) VW.obj.rotation.y = 0; }
  });
})();
var SCREENS = {
  main: function () {
    var cl = continueLabel();
    function tile(act, label, ic, arg) { return '<button class="mtile" data-act="' + act + '"' + (arg ? ' data-arg="' + arg + '"' : "") + ">" + svg(ic) + "<span>" + label + "</span></button>"; }
    return (fsOk() && !fsOn() ? '<button class="rbtn fsbtn mm-fs" data-act="fullscreen" aria-label="' + (fsOn() ? "Leave full screen" : "Full screen") + '">' + fsIcon() + "</button>" : "") + '<div class="mm-top"><h1 class="menu-title">Emberdeep</h1><p class="menu-sub">Dig deep, burn bright, and keep the lanterns out.</p></div>' +
      '<div class="mm-panel"><div class="menu-list">' +
      (cl ? '<button class="mbtn primary" data-act="continue">Continue<small>' + cl + "</small></button>" : "") +
      '<button class="mbtn' + (cl ? "" : " primary") + '" data-act="campaign">Campaign<small>Roguelite runs</small></button>' +
      '<button class="mbtn" data-act="skirmish">Skirmish<small>One dungeon, your rules</small></button>' +
      '<button class="mbtn" data-act="multiplayer">Multiplayer<small>Versus or co-op online</small></button></div>' +
      '<div class="mm-grid">' +
      tile("tutorial", "Tutorial", '<path d="M4 5.5C6.5 4 9.5 4 12 6c2.5-2 5.5-2 8-.5V19c-2.5-1.5-5.5-1.5-8 .5-2.5-2-5.5-2-8-.5z"/><path d="M12 6v13.5"/>') +
      tile("showcaseMenu", "Showcase", '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>') +
      tile("viewer", "Creatures", '<circle cx="12" cy="7" r="3.2"/><path d="M5 21c.6-4.6 3.3-7 7-7s6.4 2.4 7 7"/><path d="M8.5 5 6.5 2.5M15.5 5l2-2.5"/>') +
      (anySlots() ? tile("slots", "Load game", '<path d="M3 7h6l2 2h10v10H3z"/><path d="M12 12v5M9.5 14.5 12 17l2.5-2.5"/>', "load") : "") +
      tile("options", "Options", '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9 7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>') +
      tile("help", "How to play", '<circle cx="12" cy="12" r="9.5"/><path d="M9.3 9.2a2.8 2.8 0 1 1 3.8 2.6c-.8.3-1.1.9-1.1 1.7v.6"/><circle cx="12" cy="17.2" r=".6" fill="currentColor"/>') +
      '</div><p class="menu-foot">' + shardsHtml(meta.shards) + " embershards</p></div>";
  },
  showcaseMenu: function () {
    return '<h2>Showcase</h2><p class="dim-p">Look around a finished dungeon, or sit back and watch.</p><div class="menu-list">' +
      '<button class="mbtn primary" data-act="showcase">All rooms<small>Every room at Grand size and every creature, no enemies</small></button>' +
      '<button class="mbtn" data-act="duel">AI duel<small>Two AI keepers play a whole game while you watch, like a film</small></button></div>' +
      '<div class="sheet-actions"><button class="btn-sec" data-act="main">Back</button></div>';
  },
  duelEnd: function (win) {
    return endEmblem(true, win ? "" : "teal") + "<h2>" + (win ? "The ember keeper wins" : "The teal keeper wins") + "</h2><p>" + (win ? "The teal fire is out. The ember keeper rules the deep." : "The ember fire is out. The teal keeper rules the deep.") + "</p>" +
      statsHtml([["Time", fmtTime(elapsed)], ["Ember creatures at most", !K || KI === 1 ? peakCr : K[1].peakCr], ["Teal creatures at most", K ? (KI === 2 ? peakCr : K[2].peakCr) : 0]]) +
      '<div class="sheet-actions"><button class="btn-sec" data-act="main">Main menu</button><button class="btn-main" data-act="duel">Watch another</button></div>';
  },
  pause: function () {
    if (cfg.duel) return '<h2>Paused</h2><p class="dim-p">AI duel. Two AI keepers play by the same rules as you.</p><div class="menu-list">' +
      '<button class="mbtn primary" data-act="resume">Resume</button><button class="mbtn" data-act="duel">Watch another duel<small>A new map</small></button>' +
      '<button class="mbtn" data-act="options">Options</button><button class="mbtn" data-act="main">Leave the duel</button></div>';
    return '<h2>Paused</h2><p class="dim-p">' + (NET.role ? (NET.role === "host" ? "Co-op, you're the host. The game keeps running for your friend." : "Co-op, playing in your friend's dungeon. The game keeps running.") : mode === "campaign" && run ? "Campaign, depth " + run.depth + " of " + RUN_DEPTHS + ": " + cfg.label : "Skirmish") + '</p><div class="menu-list">' +
      '<button class="mbtn primary" data-act="resume">Resume</button>' +
      (freePlay ? '<button class="mbtn" data-act="' + (mode === "campaign" ? "nextdepth" : "nextmap") + '">' + (mode === "campaign" ? "Next depth" : "Next map") + '<small>You already won this one</small></button>' : "") +
      (NET.role ? "" : '<button class="mbtn" data-act="slots" data-arg="save">Save game</button><button class="mbtn" data-act="slots" data-arg="load">Load game</button>') +
      '<button class="mbtn" data-act="options">Options</button>' +
      '<button class="mbtn" data-act="help">How to play</button><button class="mbtn" data-act="leave">' + (NET.role ? "Leave co-op game" : mode === "campaign" ? "Abandon run" : "Leave skirmish") + "</button></div>";
  },
  campaign: function () {
    var inRun = !!readJSON(RUN_KEY) || (function () { var d = readJSON(SAVE_KEY); return !!(d && d.mode === "campaign"); })();
    var h = '<div class="sheet-head"><div><h2>Campaign</h2><p>A run is ' + RUN_DEPTHS + " depths. Depths 1 to 4 are open caverns. From depth 5 water cuts through the rock, depth 7 is a keep surrounded by water, and the last depths are lava fields. Research bridges to cross them. Clear each depth by burning its Sun Altar or surviving 4 raids. Then pick a bargain and choose your next depth. Your best creatures and some gold come with you. The last depth is the Grand Cathedral, and only burning its altar will do.</p></div>" + shardsHtml(meta.shards) + "</div>";
    h += '<div class="menu-list wide">' + (inRun ? '<button class="mbtn primary" data-act="continue" data-arg="run">Continue run</button>' : "") +
      '<button class="mbtn' + (inRun ? "" : " primary") + '" data-act="newrun">' + (inRun ? "Abandon it and start a new run" : "Start a run") + "</button></div>";
    h += '<h3>Keeper upgrades</h3><p class="dim-p">These last forever. You earn embershards for every depth you clear, even when the run ends badly.</p><div class="ups">';
    UPGRADES.forEach(function (u) {
      var l = upLvl(u.id), maxed = l >= u.max, c = maxed ? 0 : u.cost[l], pips = "";
      for (var i = 0; i < u.max; i++) pips += '<i class="' + (i < l ? "on" : "") + '"></i>';
      h += '<div class="up"><div><b>' + u.name + "</b><span>" + u.text + '</span><div class="pips">' + pips + '</div></div><button data-act="buy" data-arg="' + u.id + '"' + (maxed || meta.shards < c ? " disabled" : "") + ' aria-label="Buy ' + u.name + '">' + (maxed ? "Maxed" : '<span class="shard"></span>' + c) + "</button></div>";
    });
    return h + '</div><p class="dim-p">Runs ' + meta.runs + " · Victories " + meta.wins + " · Deepest depth cleared " + meta.best + '</p><div class="sheet-actions"><button class="btn-sec" data-act="main">Back</button></div>';
  },
  skirmish: function () {
    var k = opts.sk;
    return "<h2>Skirmish</h2><p>One dungeon against the heroes, set up the way you like.</p>" +
      '<section class="grp"><h3>The match</h3>' +
      field("Difficulty", segHtml("diff", k.diff, [["easy", "Easy"], ["normal", "Normal"], ["hard", "Hard"], ["brutal", "Brutal"]], "sk")) +
      field("Opponents", segHtml("opp", k.opp || "heroes", [["heroes", "Heroes"], ["rival", "Rival keeper"], ["both", "Both"]], "sk")) +
      field("Victory", segHtml("win", k.win, [["altar", "Burn the altar"], ["survive", "Altar or survive 6 raids"]], "sk")) +
      field("Starting gold", segHtml("gold", k.gold, [["low", "1,000"], ["normal", "1,500"], ["high", "3,000"]], "sk")) +
      '</section><section class="grp"><h3>The map</h3>' +
      field("Gold seams", segHtml("map", k.map, [["sparse", "Sparse"], ["normal", "Normal"], ["rich", "Rich"]], "sk")) +
      field("Layout", segHtml("layout", k.layout || "random", [["random", "Random"], ["classic", "Classic"], ["lake", "Lake"], ["ridge", "Ridge"], ["tunnels", "Tunnels"], ["goldrush", "Gold rush"]], "sk")) +
      field("Terrain", segHtml("terrain", k.terrain || "caverns", [["caverns", "Caverns"], ["water", "Waterways"], ["flooded", "Flooded keep"], ["lava", "Lava fields"]], "sk")) +
      field("Fog of war", segHtml("fog", k.fog || "on", [["on", "On"], ["off", "Off"]], "sk")) +
      '<div class="field"><label for="skSeed">Map seed</label><input id="skSeed" inputmode="numeric" autocomplete="off" placeholder="Random" value="' + (k.seed || "") + '"></div></section>' +
      (skFromMp ? '<div class="sheet-actions"><button class="btn-sec" data-act="multiplayer">Back</button><button class="btn-main" data-act="multiplayer">Confirm settings</button></div>'
        : '<div class="sheet-actions"><button class="btn-sec" data-act="main">Back</button><button class="btn-main" data-act="startsk">Start skirmish</button></div>');
  },
  multiplayer: function () {
    var modes = [["Race to the altar", "Same seed, separate dungeons. The first keeper to burn their Sun Altar wins."], ["Up to 4 keepers", "Bigger maps for three or four players."]];
    return "<h2>Multiplayer</h2><p>Play with a friend, each on your own device. One of you hosts and the other joins with the host's code. The game uses the host's Skirmish settings.</p>" +
      "<p><b>Versus:</b> you each have your own keeper, fire and portal on one map, and the heroes raid you both. Put out the other keeper's teal fire to win.<br><b>Co-op:</b> you share one dungeon and one fire against the heroes.</p>" +
      mpResumeHtml() +
      '<div class="menu-list wide"><button class="mbtn primary" data-act="mpHost" data-arg="vs">Host versus<small>Your keeper against theirs</small></button><button class="mbtn" data-act="mpHost" data-arg="coop">Host co-op<small>Share one dungeon</small></button></div>' +
      '<div class="field"><label for="mpCode">Join with a code</label><div class="mp-join"><input id="mpCode" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="5" placeholder="ABCDE"><button class="btn-main" data-act="mpJoin">Join</button></div></div>' +
      '<p id="mpStatus" class="dim-p" aria-live="polite">' + (NET.status || "Keep this page open on both devices while you play. If the host's screen turns off, the game pauses.") + "</p>" +
      "<h3>Coming later</h3>" +
      '<div class="choice-grid">' + modes.map(function (m) { return '<div class="choice"><em>Planned</em><b>' + m[0] + "</b><span>" + m[1] + "</span></div>"; }).join("") +
      '</div><div class="sheet-actions"><button class="btn-sec" data-act="skirmish" data-arg="mp">Skirmish settings</button><button class="btn-sec" data-act="main">Back</button></div>';
  },
  mpHost: function () {
    return "<h2>" + (NET.resume ? "Resume your " : "Host a ") + (NET.mode === "coop" ? "co-op" : "versus") + " game</h2>" + (NET.code && NET.peer && NET.peer.open ? '<p>Your game code is</p><p class="mp-code">' + NET.code + "</p><p>Ask your friend to open Emberdeep, choose Multiplayer, type this code and press Join. The game starts as soon as they join.</p>" : "") +
      '<p id="mpStatus" class="dim-p" aria-live="polite">' + NET.status + "</p>" +
      '<div class="sheet-actions"><button class="btn-sec" data-act="mpBack">Cancel</button></div>';
  },
  mpEnd: function (win) {
    var vs = cfg.vs;
    if (NET.keep) return "<h2>The other keeper left</h2><p>The game is saved. Choose Multiplayer, then Resume, and your friend can join with the new code to carry on where you stopped.</p>" +
      statsHtml([["Time", fmtTime(elapsed)], ["Raids survived", waveNo], ["Heroes slain", kills]]) +
      '<div class="sheet-actions"><button class="btn-main" data-act="multiplayer">Multiplayer</button><button class="btn-sec" data-act="main">Main menu</button></div>';
    return endEmblem(win) + "<h2>" + (win ? (vs ? "The other keeper falls" : "Victory in the deep") : "Your fire has been extinguished") + "</h2><p>" + (win ? (vs ? "Their teal fire is shattered. The deep is yours." : "Together you broke the enemies of the deep. The dungeon is yours.") : (vs ? "The other keeper put out your fire and the ember goes cold." : "The fire you shared has gone out and the ember goes cold.")) + "</p>" +
      statsHtml([["Time", fmtTime(elapsed)], ["Raids survived", waveNo], ["Heroes slain", kills]]) +
      '<div class="sheet-actions"><button class="btn-main" data-act="main">Main menu</button></div>';
  },
  controls: function () {
    var g = [], h = "<h2>Controls</h2><p>Pick a key to change it, then press the new one. Escape keeps the old key and Delete removes it.</p>" + '<p class="dim-p kb-msg" aria-live="polite">' + (kbMsg || "Arrows also move the view. 1 to 9 pick a card from the open tab, Tab switches tabs.") + "</p>";
    KB.forEach(function (a) { if (g.indexOf(a[2]) < 0) g.push(a[2]); });
    return h + g.map(function (n) { return '<section class="grp"><h3>' + n + '</h3><div class="kb-grid">' + KB.filter(function (a) { return a[2] === n; }).map(function (a) {
      return '<div class="kb-row"><span>' + a[1] + '</span><button type="button" class="kb-key' + (kbCap === a[0] ? " wait" : "") + '" data-act="kbset" data-arg="' + a[0] + '" aria-label="' + a[1] + ": " + (kbText(a[0]) || "no key") + '">' + (kbCap === a[0] ? "Press a key" : kbText(a[0]) || "None") + "</button></div>"; }).join("") + "</div></section>"; }).join("") +
      '<div class="sheet-actions"><button class="btn-main" data-act="kbdone">Done</button><button class="btn-sec" data-act="kbreset">Use the default keys</button></div>';
  },
  options: function () {
    var T = optTab, sec = function (id, html) { return T === id ? '<section class="grp">' + html + "</section>" : ""; };
    return '<h2>Options</h2><div class="opt-tabs" role="tablist">' + [["gfx", "Graphics"], ["snd", "Sound"], ["ctl", "Controls"], ["game", "Game"]].map(function (q) { return '<button role="tab" data-act="optTab" data-arg="' + q[0] + '" aria-selected="' + (T === q[0]) + '">' + q[1] + "</button>"; }).join("") + "</div>" +
      sec("snd",
      field("Volume", segHtml("vol", opts.vol, [[0, "Off"], [0.4, "Low"], [0.8, "Medium"], [1, "High"]], "opt")) +
      field("Music", segHtml("musVol", opts.musVol, [[0, "Off"], [0.3, "Low"], [0.6, "Medium"], [1, "High"]], "opt")) +
      field("Sound effects", segHtml("sfxVol", opts.sfxVol, [[0, "Off"], [0.4, "Low"], [0.85, "Medium"], [1, "High"]], "opt"))) +
      sec("gfx", field("Best for this PC", '<div><button class="btn-sec" data-act="bench">Run the benchmark</button></div>') +
      field("Preset", segHtml("pcp", opts.pcp, [["high", "High"], ["ultra", "Ultra"], ["max", "Max"], ["custom", "Custom"]], "opt")) +
      field("Resolution", segHtml("pc_res", opts.pc.res, [["0.75", "75%"], ["1", "100%"], ["native", "Native"], ["ss", "Supersample"]], "opt")) +
      field("Anti-aliasing", segHtml("pc_aa", opts.pc.aa, [["off", "Off"], ["msaa4", "MSAA 4x"], ["msaa4s", "4x + SMAA"], ["msaa8s", "8x + SMAA"]], "opt")) +
      field("Shadows", segHtml("pc_shadows", opts.pc.shadows, [["off", "Off"], ["sun", "Key light"], ["fire", "+ Fire"], ["torches", "+ Torches"]], "opt")) +
      field("Shadow detail", segHtml("pc_shadowRes", opts.pc.shadowRes, [["2048", "High"], ["4096", "Ultra"], ["8192", "Max"]], "opt")) +
      field("Ambient occlusion", segHtml("pc_ao", opts.pc.ao, [["off", "Off"], ["on", "On"], ["high", "High"]], "opt")) +
      field("Bloom", segHtml("pc_bloom", opts.pc.bloom, [["off", "Off"], ["soft", "Soft"], ["strong", "Strong"]], "opt")) +
      field("Light haze", segHtml("pc_haze", opts.pc.haze, [["off", "Off"], ["on", "On"]], "opt")) +
      field("Water reflections", segHtml("pc_water", opts.pc.water, [["off", "Off"], ["on", "On"]], "opt")) +
      field("Close-up blur", segHtml("pc_dof", opts.pc.dof, [["off", "Off"], ["on", "On"]], "opt")) +
      field("Bounced light", segHtml("pc_bounce", opts.pc.bounce, [["off", "Off"], ["on", "On"]], "opt")) +
      field("Surface relief", segHtml("pc_relief", opts.pc.relief, [["off", "Off"], ["on", "On"]], "opt")) +
      field("Colour grade", segHtml("pc_grade", opts.pc.grade, [["off", "Off"], ["on", "On"]], "opt")) +
      field("Frame rate", segHtml("fps", opts.fps ? "on" : "off", [["off", "Hidden"], ["on", "Shown"]], "opt")) +
      field("Creature models", segHtml("creatures", opts.creatures, [["sculpted", "New"], ["classic", "Classic"]], "opt")) +
      field("Hero models", segHtml("heroes", opts.heroes, [["sculpted", "New"], ["kaykit", "KayKit"]], "opt")) +
      field("Particles", segHtml("particles", opts.particles, [["full", "Full"], ["low", "Reduced"]], "opt"))) +
      sec("ctl",
      field("Keys", '<div><button class="btn-sec" data-act="controls">See and change keys</button></div>') +
      field("Edge scrolling", segHtml("edge", opts.edge || "fs", [["off", "Off"], ["fs", "In full screen"], ["on", "Always"]], "opt")) +
      field("Possession view", segHtml("possView", opts.possView || "first", [["first", "First person"], ["third", "From behind"]], "opt")) +
      field("Mouse look speed", segHtml("look", opts.look || 1, [[0.6, "Slow"], [1, "Normal"], [1.6, "Fast"]], "opt"))) +
      sec("game", field("Interface size", segHtml("uiscale", opts.uiscale || "auto", [["auto", "Automatic"], ["1", "100%"], ["1.25", "125%"], ["1.5", "150%"], ["1.75", "175%"], ["2", "200%"]], "opt")) +
      field("Close-up camera", segHtml("lowcam", opts.lowcam === false ? "off" : "on", [["on", "Low angle"], ["off", "Fixed angle"]], "opt")) +
      field("Control hints", segHtml("hints", opts.hints ? "on" : "off", [["on", "Shown"], ["off", "Hidden"]], "opt")) +
      field("Starting speed", segHtml("speed", opts.speed, [[1, "&times;1"], [2, "&times;2"], [3, "&times;3"]], "opt")) +
      field("Campaign progress", '<div><button class="btn-sec danger" data-act="reset">' + (pendingReset ? "Press again to erase all embershards and upgrades" : "Reset embershards and upgrades") + "</button></div>")) + '<div class="sheet-actions"><button class="btn-main" data-act="back">Done</button></div>';
  },
  bench: function (a) {
    if (!a) return '<h2>Benchmark</h2><p id="benchMsg">Drawing the dungeon at each quality level. The picture will freeze now and then for about half a minute.</p><div class="bench" id="benchRows"></div>';
    return "<h2>Benchmark</h2><p>" + a.text + '</p><table class="bench-t"><thead><tr><th>Quality</th><th>Time a frame</th><th>Frames a second</th></tr></thead><tbody>' + a.rows.map(function (r) { return "<tr" + (r[0] === a.pick ? ' class="on"' : "") + "><td>" + r[1] + "</td><td>" + r[2].toFixed(1) + " ms</td><td>" + Math.round(1000 / r[2]) + "</td></tr>"; }).join("") +
      '</tbody></table><p class="dim-p">Measured at ' + a.size + ' in the dungeon you are in. Big fights and full dungeons cost more.</p><div class="sheet-actions"><button class="btn-sec" data-act="optTab" data-arg="gfx">Keep my settings</button><button class="btn-main" data-act="benchUse" data-arg="' + a.pick + '">Use ' + a.name + "</button></div>";
  },
  cleared: function () {
    var h = endEmblem(true) + "<h2>Depth " + run.depth + " cleared</h2>" + trail(run.depth + 1) +
      "<p>" + (run.lastEarned ? "You earned " + shardsHtml(run.lastEarned) + " embershards. " : "") +
      (run.carry.length ? "Coming with you: " + run.carry.map(function (c) { return UT[c.type].name + " (level " + c.level + ")"; }).join(", ") + ". " : "None of your creatures survived to follow you. ") +
      "You carry " + fmt(run.gold) + " gold forward.</p><h3>Choose a bargain</h3>" +
      '<div class="choice-grid">' + run.offer.map(function (id) {
        var b = BARGAINS.filter(function (x) { return x.id === id; })[0];
        return '<button class="choice" data-act="bargain" data-arg="' + id + '"><em>Bargain</em><b>' + b.name + "</b><span>" + b.text + "</span></button>";
      }).join("") + "</div>";
    if (run.bargains.length) h += '<p class="dim-p">Already struck:</p><div class="tags">' + run.bargains.map(function (id) { return "<span>" + bargainName(id) + "</span>"; }).join("") + "</div>";
    if (heart && heart.hp > 0 && gameOver) h += '<div class="sheet-actions"><button class="btn-sec" data-act="keepplay">Keep playing this depth</button><span class="dim-p" style="align-self:center">Pick a bargain to go to the next depth.</span></div>';
    return h;
  },
  map: function () {
    var next = run.depth + 1, h = "<h2>Choose your next depth</h2>" + trail(next);
    if (next >= RUN_DEPTHS) {
      return h + '<p>Only one way remains.</p><div class="choice-grid"><button class="choice" data-act="go" data-arg="cathedral"><em>Final depth</em><b>The Grand Cathedral</b><span>The heroes\' greatest altar, guarded by their strongest garrison. Burn it to win the run. Embershards are doubled.</span></button></div>';
    }
    return h + '<div class="choice-grid">' + run.paths.map(function (id) {
      return '<button class="choice" data-act="go" data-arg="' + id + '"><em>Depth ' + next + " · " + TERRAIN_NAMES[depthTerrain(next)] + "</em><b>" + NODES[id].name + "</b><span>" + NODES[id].text + "</span></button>";
    }).join("") + "</div>";
  },
  runOver: function (a) {
    return endEmblem(a.win) + "<h2>" + (a.win ? "The Cathedral burns" : "The run is over") + "</h2><p>" +
      (a.win ? "You broke the heroes in the deepest dark. " : "Your keeper fell on depth " + a.depth + ". ") +
      "This run earned " + shardsHtml(a.shards) + " embershards.</p>" +
      statsHtml([["Depth reached", a.depth], ["Heroes slain", a.kills], ["Bargains struck", a.bargains], ["Embershards", fmt(meta.shards)]]) +
      '<div class="sheet-actions"><button class="btn-sec" data-act="main">Main menu</button><button class="btn-main" data-act="campaign">Spend embershards</button></div>';
  },
  slots: function (kind) {
    var esc = function (t) { return escH(t).replace(/"/g, "&quot;"); };
    function row(id, title, sl) {
      var info = sl ? (sl.name ? sl.label + " · " : "") + (sl.cr != null ? sl.cr + (sl.cr === 1 ? " creature · " : " creatures · ") : "") + new Date(sl.when).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
      var main = kind === "save"
        ? '<button data-act="saveSlot" data-arg="' + id + '" aria-label="Save to slot ' + id + '">' + (pendingSlot === id ? "Overwrite?" : sl ? "Save over" : "Save") + "</button>"
        : '<button data-act="loadSlot" data-arg="' + id + '"' + (sl ? "" : " disabled") + ' aria-label="Load ' + esc(title) + '">Load</button>';
      return '<div class="up' + (sl ? "" : " empty") + '"><div><b>' + title + "</b>" + (info ? "<span>" + escH(info) + "</span>" : "") + "</div>" +
        (sl ? '<button class="del" data-act="delSlot" data-arg="' + id + '" aria-label="Delete ' + esc(title) + '">' + (pendingDel === id ? "Sure?" : "Delete") + "</button>" : "") + main + "</div>";
    }
    var h = "<h2>" + (kind === "save" ? "Save game" : "Load game") + "</h2><p>" + (kind === "save" ? "Pick a slot. Saves are kept in this browser on this PC." : "Pick a save to carry on from." + (hasSave() ? " The game you're in now moves to Earlier games, so you don't lose it." : "")) + "</p>" +
      (kind === "save" ? '<div class="field"><label for="slotName">Name (optional)</label><input id="slotName" maxlength="40" autocomplete="off" value="' + esc(slotName) + '"></div>' : ""), any = false;
    h += '<div class="ups slots">';
    for (var i = 1; i <= SLOTS; i++) { var sl = readJSON(SLOT_KEY + i); if (kind === "load" && !sl) continue; any = true; h += row(String(i), i + ". " + escH(sl ? sl.name || sl.label : "Empty slot"), sl); }
    h += "</div>" + (any ? "" : '<p class="dim-p">No saves yet. Open the menu while you play and choose Save game.</p>');
    if (kind === "load") {
      var e = ""; for (i = 1; i <= EARLIER_N; i++) { var o = readJSON(EARLIER_KEY + i); if (o) e += row("e" + i, escH(o.label), o); }
      if (e) h += '<h3>Earlier games</h3><p class="dim-p">Kept by themselves when you start or load another game, or leave one. The oldest goes when there are more than ' + EARLIER_N + '.</p><div class="ups slots">' + e + "</div>";
    }
    return h + '<div class="sheet-actions"><button class="btn-sec" data-act="slotsBack">Back</button></div>';
  },
  skEnd: function (win) {
    return endEmblem(win) + "<h2>" + (win ? (cfg.opp === "rival" ? "The rival falls" : cfg.opp === "both" ? "Victory in the deep" : "The altar burns") : "Your fire has been extinguished") + "</h2><p>" +
      (win ? (cfg.opp === "rival" ? "The rival keeper's fire is shattered. The deep is yours." : cfg.opp === "both" ? "The heroes and the rival keeper are broken. The dungeon is yours." : "The heroes' light goes out of the deep. The dungeon is yours.") : (cfg.opp === "rival" ? "The rival keeper's army extinguished your fire and the ember goes cold." : "Your fire has been extinguished and the ember goes cold.")) + "</p>" +
      statsHtml([["Time", fmtTime(elapsed)], ["Raids survived", waveNo], ["Heroes slain", kills], ["Most creatures", peakCr]]) + bestCrHtml() +
      '<div class="sheet-actions"><button class="btn-sec" data-act="main">Main menu</button><button class="btn-sec" data-act="skirmish">Change settings</button>' +
      (win ? '<button class="btn-sec" data-act="keepplay">Keep playing</button>' : '<button class="btn-sec" data-act="startsk">Retry map</button>') +
      '<button class="btn-main" data-act="nextmap">Next map</button></div>';
  }
};
/* Skirmish settings opened from the Multiplayer lobby confirm and go back there instead of starting a solo game. */
var skFromMp = false;
function showScreen(name, arg) {
  if (name === "options" && screenName !== "options" && screenName !== "controls") optsBack = screenName === "pause" ? "pause" : "main";
  if (name !== "options") pendingReset = false; if (name !== "controls") kbCap = null;
  screenName = name; menuSheet.innerHTML = SCREENS[name](arg);
  menuSheet.classList.toggle("small", name === "pause");
  menuSheet.classList.toggle("mainmenu", name === "main");
  menuSheet.classList.toggle("long", /^(skirmish|options|bench|controls|multiplayer|campaign|slots|cleared)$/.test(name));
  menuOv.classList.toggle("live", name === "main" && mode === "none");
  menuOv.hidden = false; tooltipEl.hidden = true; menuOv.scrollTop = 0;
  if (lastType === "mouse") { var f = menuSheet.querySelector("button:not([disabled])"); if (f) try { f.focus({ preventScroll: true }); } catch (e) {} }
}
function hideMenu() { menuOv.hidden = true; screenName = ""; try { cv.focus({ preventScroll: true }); } catch (e) {} }
var SLOTS = 12, SLOT_KEY = "emberdeep-pc-slot-", pendingSlot = "", pendingDel = "", slotKind = "load", slotName = "";
function slotKey(id) { return String(id).charAt(0) === "e" ? EARLIER_KEY + String(id).slice(1) : SLOT_KEY + id; }
function reSlots() { var a = menuOv.scrollTop, b = menuSheet.scrollTop; showScreen("slots", slotKind); menuOv.scrollTop = a; menuSheet.scrollTop = b; }
function anySlots() { return slotCount() > 0; }
function slotCount() { var c = 0; try { for (var i = 1; i <= SLOTS; i++) if (localStorage.getItem(SLOT_KEY + i)) c++; for (i = 1; i <= EARLIER_N; i++) if (localStorage.getItem(EARLIER_KEY + i)) c++; } catch (e) {} return c; }
function saveLabel(d) {
  var c = d.cfg || {};
  return (d.mode === "campaign" && d.run ? "Campaign, depth " + d.run.depth + " of " + RUN_DEPTHS + (c.label ? " (" + c.label + ")" : "") : c.showcase ? "Showcase" : c.tutorial ? "Tutorial" : "Skirmish" + (TERRAIN_NAMES[c.terrain] ? ", " + TERRAIN_NAMES[c.terrain] : "")) + ", " + fmtTime(d.elapsed || 0) + " in";
}
var optTab = "gfx";
/* times whole frames at each preset with the graphics card finished before the clock stops, then picks the best one that keeps up with the screen */
function benchRun() {
  var keep = [opts.pcp, Object.assign({}, opts.pc)], P = [["high", "High"], ["ultra", "Ultra"], ["max", "Max"]], rows = [], i = 0, gl = renderer.getContext(), px = new Uint8Array(4), hz = 60, was = paused, tick = [], hold = GFX.hold; GFX.bench = true;
  function fin() { gl.finish(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
  function frameT(t) { tick.push(t); if (tick.length < 32) return requestAnimationFrame(frameT); var d = []; for (var k = 6; k < tick.length; k++) d.push(tick[k] - tick[k - 1]); d.sort(function (a, b) { return a - b; }); hz = Math.min(120, Math.max(60, Math.round(1000 / d[4]))); setTimeout(next, 50); }
  function stop() { return screenName !== "bench"; }
  function next() {
    if (stop()) return done(true); if (i >= P.length) return done();
    var el = $("benchMsg"); if (el) el.textContent = "Testing " + P[i][1] + " (" + (i + 1) + " of " + P.length + "). The picture may freeze for a few seconds.";
    setTimeout(function () {
      opts.pcp = P[i][0]; opts.pc = Object.assign({}, PC_PRESETS[P[i][0]]); applyOpts();
      var n = 0; (function warm() { GFX.once = true; gfxRender(1 / 60); fin(); if (++n < 14) return setTimeout(warm, 10); /* shaders, shadows and buffers settle first */
        for (var k = 0, t0 = performance.now(); k < 24; k++) { GFX.once = true; gfxRender(1 / 60); fin(); } rows.push([P[i][0], P[i][1], (performance.now() - t0) / 24]); i++; setTimeout(next, 30); })();
    }, 60);
  }
  function done(quit) {
    GFX.bench = false; opts.pcp = keep[0]; opts.pc = keep[1]; applyOpts(); last = performance.now(); if (quit) return;
    var ok = rows.filter(function (r) { return r[2] * 1.25 <= 1000 / hz; }), pick = ok.length ? ok[ok.length - 1] : rows[0]; /* a quarter in hand for fights */
    showScreen("bench", { rows: rows, pick: pick[0], name: pick[1], size: Math.round(vw * renderer.getPixelRatio()) + " x " + Math.round(vh * renderer.getPixelRatio()), text: ok.length ? pick[1] + " is the best fit: it keeps up with " + hz + " frames a second with room to spare." : "High is the best fit. This PC can't quite hold " + hz + " frames a second at this size, so try Resolution 75% too." });
  }
  requestAnimationFrame(frameT);
}
var ACTS = {
  slots: function (kind) { slotKind = kind; pendingSlot = pendingDel = ""; slotName = ""; showScreen("slots", kind); },
  slotsBack: function () { showScreen(mode !== "none" && !gameOver ? "pause" : "main"); },
  saveSlot: function (id) {
    var nm = $("slotName"); slotName = nm ? nm.value.trim() : ""; pendingDel = "";
    var was = readJSON(slotKey(id));
    if (was && pendingSlot !== id) { pendingSlot = id; reSlots(); return; }
    pendingSlot = "";
    try { localStorage.setItem(slotKey(id), JSON.stringify(saveInfo(serialize(), slotName || (was && was.name)))); toast("Saved to slot " + id + ".", "good"); slotName = ""; }
    catch (e) { toast("Couldn't save. This browser's storage may be full or turned off.", "warn"); }
    reSlots();
  },
  loadSlot: function (id) {
    var sl = readJSON(slotKey(id)); if (!sl || !sl.data) { toast("That save couldn't be loaded.", "warn"); return; }
    save(); /* bring the game being played up to date before it moves to Earlier games */
    if (resizeTo(sl.data.w || 56, sl.data.h || 56, "slot:" + id)) return;
    var cur = readJSON(SAVE_KEY); if (cur && !(gidOf(cur) === gidOf(sl.data) && cur.elapsed <= sl.data.elapsed)) stashSave();
    if (!load(sl.data)) { toast("That save couldn't be loaded.", "warn"); return; }
    gameOver = false; savedGid = gid; save(); hideMenu(); toast("Loaded " + (sl.name || sl.label) + ".", "good");
  },
  delSlot: function (id) {
    var nm = $("slotName"); if (nm) slotName = nm.value; pendingSlot = "";
    if (pendingDel !== id) { pendingDel = id; reSlots(); return; }
    pendingDel = ""; removeKey(slotKey(id)); reSlots();
  },
  fullscreen: function () { toggleFs(); },
  main: function () { if (NET.role || NET.peer) netClose(); if (mode !== "none") toAttract(); showScreen("main"); },
  campaign: function () { showScreen("campaign"); },
  skirmish: function (arg) { skFromMp = arg === "mp"; showScreen("skirmish"); },
  tutorial: function () {
    if (resizeTo(DEF_W, DEF_H, "tutorial")) return;
    mode = "skirmish"; run = null;
    cfg = skirmishCfg({ diff: "easy", gold: "normal", map: "normal", win: "altar", fog: "off", terrain: "caverns", opp: "heroes" });
    cfg.tutorial = true; cfg.firstRaid = 99999; cfg.label = "Tutorial";
    hideMenu(); newGame(777); toast("Follow the steps in the objective box. Tap it to move the view to where you need to look.", "good");
  },
  multiplayer: function () { showScreen("multiplayer"); },
  mpHost: function (a) { NET.mode = a === "coop" ? "coop" : "vs"; NET.resume = false; try { sessionStorage.setItem("emberdeep-mpmode", NET.mode); } catch (e) {} netHost(); },
  mpResume: function () { if (!mpResumeMode(true)) return; /* netHost reloads at the saved size if this page is another */ try { sessionStorage.setItem("emberdeep-mpmode", "resume"); } catch (e) {} netHost(); },
  mpJoin: function () { var el = $("mpCode"); netJoin(el ? el.value : ""); },
  mpBack: function () { netClose(); showScreen("multiplayer"); },
  viewer: function () { hideMenu(); vwOpen(); },
  showcase: function () { if (resizeTo(SHOW_W, SHOW_H, "showcase")) return; startShowcase(); },
  showcaseMenu: function () { showScreen("showcaseMenu"); },
  duel: function () { if (resizeTo(DEF_W, DEF_H, "duel")) return; startDuel(); },
  options: function () { showScreen("options"); },
  controls: function () { kbCap = null; kbMsg = ""; showScreen("controls"); },
  kbset: function (id) { kbCap = id; kbMsg = ""; showControls(); var b = menuSheet.querySelector(".kb-key.wait"); if (b) b.focus({ preventScroll: true }); },
  kbreset: function () { kbCap = null; delete opts.keys; saveOpts(); kbRefresh(); kbMsg = "All keys are back to their defaults."; showControls(); },
  kbdone: function () { kbCap = null; showScreen("options"); },
  help: function () { openHelp(); },
  resume: function () { hideMenu(); },
  back: function () { showScreen(optsBack === "pause" && mode !== "none" && !gameOver ? "pause" : "main"); },
  leave: function () {
    $("confirmTitle").textContent = NET.role ? "Leave this co-op game?" : mode === "campaign" ? "Abandon this run?" : "Leave this skirmish?";
    $("confirmText").textContent = NET.role === "host" ? "The game ends for your friend too." : NET.role ? "You'll leave the host's game." : mode === "campaign" ? "The run ends here. You keep the embershards you've already earned." : cfg.showcase || cfg.tutorial ? "This dungeon isn't kept unless you save it to a slot first." : "It moves to Earlier games in the Load game menu.";
    $("cYes").textContent = mode === "campaign" ? "Abandon run" : "Leave";
    $("confirm").hidden = false; $("cNo").focus();
  },
  continue: function (a) {
    var d = readJSON(SAVE_KEY); if (a === "run" && d && d.mode !== "campaign") d = null; /* a skirmish was played between depths */
    if (d && d.tiles && resizeTo(d.w || 56, d.h || 56, "continue")) return;
    if (d && load(d)) { hideMenu(); return; }
    var r = readJSON(RUN_KEY);
    if (r) { run = r; mode = "campaign"; gameOver = true; showScreen(r.stage === "map" ? "map" : "cleared"); return; }
    showScreen("main");
  },
  newrun: function () { startRun(); },
  buy: function (id) {
    var u = UPGRADES.filter(function (x) { return x.id === id; })[0], l = upLvl(id);
    if (!u || l >= u.max || meta.shards < u.cost[l]) return;
    meta.shards -= u.cost[l]; meta.up[id] = l + 1; saveMeta(); showScreen("campaign");
  },
  sk: function (arg) { var p = arg.split(":"); opts.sk[p[0]] = p[1]; saveOpts(); showScreen("skirmish"); },
  startsk: function () { startSkirmish(); },
  keepplay: function () { freePlay = true; gameOver = false; hideMenu(); $("end").hidden = true; if (paused) togglePause(); toast("Keep playing as long as you like. Open the menu and choose Next when you're ready.", "good"); },
  nextmap: function () { var k = opts.sk, old = k.seed; k.seed = ""; startSkirmish(); k.seed = old; },
  nextdepth: function () { freePlay = false; gameOver = true; showScreen("cleared"); },
  optTab: function (t) { optTab = t; pendingReset = false; showScreen("options"); },
  bench: function () { showScreen("bench"); benchRun(); },
  benchUse: function (p) { optTab = "gfx"; ACTS.opt("pcp:" + p); },
  opt: function (arg) {
    var p = arg.split(":"), k = p[0], v = p[1];
    if (k === "pcp") { opts.pcp = v; if (PC_PRESETS[v]) opts.pc = Object.assign({}, PC_PRESETS[v]); }
    else if (k.indexOf("pc_") === 0) { opts.pc[k.slice(3)] = v; opts.pcp = "custom"; }
    else opts[k] = (k === "hints" || k === "fps" || k === "lowcam") ? v === "on" : (k === "speed" || k === "look" || /vol$|Vol$/.test(k)) ? +v : v;
    applyVolumes();
    saveOpts(); applyOpts(); showScreen("options");
    if (k === "creatures") { loadCreatureModels(); swapModels(); }
    if (k === "heroes") { loadHeroModels(); pickHeroModels(); swapModels(); }
  },
  reset: function () {
    if (!pendingReset) { pendingReset = true; showScreen("options"); pendingReset = true; return; }
    meta = freshMeta(); saveMeta(); removeKey(RUN_KEY); pendingReset = false; showScreen("options"); toast("Campaign progress erased.");
  },
  bargain: function (id) {
    if (!run || run.bargains.indexOf(id) >= 0) return;
    run.bargains.push(id); run.stage = "map";
    run.paths = shuffle(Object.keys(NODES)).slice(0, 3);
    saveRun(); showScreen("map");
  },
  go: function (id) {
    if (!run) return;
    run.depth++; run.node = id === "cathedral" ? "cavern" : id;
    removeKey(RUN_KEY); beginDepth();
  }
};
menuOv.addEventListener("click", function (ev) {
  var b = ev.target.closest ? ev.target.closest("[data-act]") : null;
  if (!b || b.disabled) return;
  audioInit(); snd("click");
  var f = ACTS[b.dataset.act]; if (f) f(b.dataset.arg, b);
});
menuOv.addEventListener("input", function (ev) {
  if (ev.target.id === "mpCode") { var v = ev.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5); if (v !== ev.target.value) ev.target.value = v; }
  if (ev.target.id === "skSeed") { ev.target.value = ev.target.value.replace(/\D/g, "").slice(0, 9); opts.sk.seed = ev.target.value; saveOpts(); }
});

/* =========================================================
   Game lifecycle, saving
   ========================================================= */
function resetState() { LD.n++; ghReset();
  kDone(); NET.gposs = null; NET.gin = null; NET.keep = false; mpGame = "";
  stopPossess();
  clearEntities();
  heartGold = 1500; mana = 250; researchIdx = 0; researchPts = 0; unlocked = {};
  waveNo = 0; raidT = 330; raidWarned = false; pending = []; spawnCd = 0;
  payT = 150; portalT = 20; hintLair = false; noStoreT = -99;
  rally = null; gameOver = false; elapsed = 0; kills = 0; peakCr = 0; freePlay = false;
  bouts = {}; pitLonely = [0, -99, -99]; graves = 0; looseGold.fill(0); msgLog = []; logUnread = 0; if ($("logBadge")) $("logBadge").hidden = true; prevTier.fill(0); tierInit = false;
  tut = cfg.tutorial ? { step: 0, dropped: false, slapped: false, possessed: false, goldMarked: false } : null;
}
function newGame(s, carry) {
  /* with a rival, it is a second keeper played by botTick under the player's rules (old saves keep the old rival AI) */
  cfg.bot = !cfg.vs && !cfg.showcase && (cfg.opp === "rival" || cfg.opp === "both");
  resetState(); gid = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); seed = s; genMap(s); findStructs(); recount(); placeStructs();
  HEART_STORE = Math.max(1500, cfg.startGold); heartGold = cfg.startGold;
  raidT = cfg.firstRaid;
  buildResearch();
  (cfg.unlock || []).forEach(function (id) { unlocked[id] = 1; });
  while (researchIdx < RESEARCH.length && unlocked[RESEARCH[researchIdx].id]) researchIdx++;
  for (var i = 0; i < cfg.imps; i++) { var sp = heart.tile + (i % 3 - 1) + (i % 2 ? 1 : -1) * W; if (!passable(sp)) sp = heart.tile + W; spawnUnit("scuttler", tcx(sp) + (Math.random() - 0.5) * 0.4, tcz(sp) + (Math.random() - 0.5) * 0.4, 1); }
  (carry || []).forEach(function (c, i) { var e = spawnUnit(c.type, 5.5 + (i % 5), 30.5 + DY + Math.floor(i / 5), c.level); e.hunger = 0; e.tired = 0; e.happy = 0.9; });
  if (altar.tile >= 0) spawnGarrison();
  rivalInit();
  if (cfg.bot && rheart) botStart();
  BOT1 = null; if (cfg.duel && cfg.bot) { var b2n = BOT; botInit(); BOT1 = BOT; BOT = b2n; } /* the AI duel: keeper 1 gets a bot of its own */
  setCine(cfg.duel);
  explored.fill(0); toldAltar = false;
  revealAround(heart.tile % W, (heart.tile / W) | 0, 5, explored);
  revealAround(portalTile % W, (portalTile / W) | 0, 1, explored);
  updateVision();
  mapDirty = wallDirty = floorDirty = decorDirty = true;
  cam.tx = heart.x; cam.tz = heart.z - 3; cam.yaw = cam.yawT = 0; cam.dist = cam.distT = 15;
  $("end").hidden = true;
  if (paused) togglePause();
  speed = opts.speed || 1; speedBtn.innerHTML = "&times;" + speed;
  setTool("hand"); buildStrip(); updateTray(); save();
}
function serialize() {
  var arr = function (a) { return Array.prototype.slice.call(a); };
  return {
    v: 1, gh: [GH.log, GH.in, GH.wage, GH.spent], gid: gid, w: W, h: H, mode: mode, cfg: cfg, run: run, seed: seed, tiles: arr(tiles), owner: arr(owner), room: arr(room), struct: arr(struct), mark: arr(mark),
    tgold: arr(tgold).map(function (v) { return Math.round(v); }), explored: arr(explored), fort: arr(fort), under: arr(under), trap: arr(trap), doorHp: arr(doorHp).map(function (v) { return Math.round(v); }), digP: arr(digP).map(function (v) { return Math.round(v * 100) / 100; }),
    heartGold: Math.round(heartGold), mana: Math.round(mana), researchIdx: researchIdx, researchPts: researchPts, unlocked: unlocked,
    graves: graves, loose: arr(looseGold).map(function (v) { return Math.round(v); }), waveNo: waveNo, raidT: raidT, payT: payT, portalT: portalT, kills: kills, peakCr: peakCr, elapsed: elapsed,
    heartHp: heart.hp, altarHp: altar.hp, rally: rally, rv: rv, rheartHp: rheart ? rheart.hp : 0, rmark: arr(rmark), rfort: arr(rfort), rbp: packBp(), bot: BOT ? { skill: BOT.skill, atkT: BOT.atkT, wave: BOT.wave, types: BOT.types, core: BOT.core } : null, cam: { tx: cam.tx, tz: cam.tz, yaw: cam.yawT, dist: cam.distT },
    k2: K ? kPack(K[2]) : null, net: mpGame || "",
    ents: ents.filter(function (e) { return !e.dead; }).map(function (e) {
      return { k: e.k || 0, raid: !!e.raid, type: e.type, x: e.x, z: e.z, hp: e.hp, level: e.level, xp: e.xp, carry: e.carry, hunger: e.hunger, tired: e.tired, happy: e.happy, guard: e.guard, held: e.held, leaving: e.leaving, side: e.side, converted: e.converted, ko: e.ko, prison: e.prison, convert: e.convert, koT: e.koT, glad: e.glad >= 0 ? 1 : 0, wins: e.pitWins || 0 };
    })
  };
}
function load(d) {
  d = unpackSave(d);
  if (!d || d.v !== 1 || !d.tiles || d.tiles.length !== N) return false;
  resetState();
  mode = d.mode || "skirmish"; cfg = Object.assign(defaultCfg(), d.cfg || {}); run = d.run || null;
  if (mode === "campaign" && !run) mode = "skirmish";
  HEART_STORE = Math.max(1500, cfg.startGold);
  seed = d.seed; gid = gidOf(d); if (d.gh) { GH.log = d.gh[0] || []; GH.in = d.gh[1] || 0; GH.wage = d.gh[2] || 0; GH.spent = d.gh[3] || 0; }
  for (var n = 0; n < N; n++) {
    tiles[n] = d.tiles[n]; owner[n] = d.owner[n]; room[n] = d.room[n]; struct[n] = d.struct[n]; mark[n] = d.mark[n];
    tgold[n] = d.tgold[n] || 0; digP[n] = (d.digP && d.digP[n]) || 0;
    explored[n] = d.explored ? d.explored[n] : 1; fort[n] = (d.fort && d.fort[n]) || 0; under[n] = (d.under && d.under[n]) || 0;
    trap[n] = (d.trap && d.trap[n]) || 0; doorHp[n] = (d.doorHp && d.doorHp[n]) || 0; cellOwner[n] = 0;
  }
  findStructs();
  if (!heart || !altar) return false;
  recount(); placeStructs();
  heartGold = d.heartGold || 0; mana = d.mana || 0; researchIdx = d.researchIdx || 0; researchPts = d.researchPts || 0; unlocked = d.unlocked || {};
  buildResearch(); researchIdx = 0; while (researchIdx < RESEARCH.length && unlocked[RESEARCH[researchIdx].id]) researchIdx++;
  graves = d.graves || 0; if (d.loose) for (var lgi = 0; lgi < N; lgi++) looseGold[lgi] = d.loose[lgi] || 0; waveNo = d.waveNo || 0; raidT = d.raidT || 200; payT = d.payT || 150; portalT = d.portalT || 20; kills = d.kills || 0; peakCr = d.peakCr || 0; elapsed = d.elapsed || 0;
  heart.hp = d.heartHp > 0 ? d.heartHp : heart.maxhp; altar.hp = typeof d.altarHp === "number" ? d.altarHp : altar.maxhp;
  rally = d.rally || null; hintLair = true;
  if (d.rmark) for (n = 0; n < N; n++) rmark[n] = d.rmark[n] || 0;
  rfort.fill(0); if (d.rfort) for (n = 0; n < N; n++) rfort[n] = d.rfort[n] || 0; rbp = unpackBp(d.rbp);
  /* a game saved with the old rival AI carries on with the bot keeper, so every mode has the same rival */
  var oldRv = !!(cfg.bot === undefined && rheart && !cfg.vs && !cfg.showcase && (cfg.opp === "rival" || cfg.opp === "both"));
  if (oldRv) { cfg.bot = true; cfg.botSkill = mode === "campaign" && run ? 0.8 + 0.08 * run.depth : clamp((cfg.rvIncome || 1.5) / 1.5, 0.7, 1.6); cfg.botGold = cfg.startGold; }
  rv = null; BOT = null; if (rheart) { rv = cfg.bot ? null : d.rv || null; if (!rv && !cfg.vs && !cfg.bot) rivalInit(); rheart.hp = d.rheartHp > 0 ? d.rheartHp : rheart.maxhp; }
  placeStructs();
  (d.ents || []).forEach(function (s) {
    if (!UT[s.type]) return;
    var x = s.x, z = s.z;
    if (s.held || !passable(ti({ x: x, z: z }))) { x = heart.x + 1; z = heart.z + 1; }
    var e = spawnUnit(s.type, x, z, s.level || 1, typeof s.guard === "number" ? s.guard : -1);
    e.hp = Math.max(1, Math.min(e.maxhp, s.hp || e.maxhp)); e.xp = s.xp || 0; e.carry = s.carry || 0;
    e.hunger = s.hunger || 0; e.tired = s.tired || 0; e.happy = typeof s.happy === "number" ? s.happy : 0.8; e.leaving = !!s.leaving; if (s.k) e.k = s.k;
    if (s.side === "rimp" || s.side === "rcr") { e.mesh.parent && scene.remove(e.mesh); scene.remove(e.bar); ents.splice(ents.indexOf(e), 1); e = spawnRival(s.type, x, z, s.level || 1, s.side); e.hp = Math.max(1, Math.min(e.maxhp, s.hp || e.maxhp)); e.raid = !!s.raid; return; }
    if (s.converted) { e.side = "cr"; e.converted = true; e.guard = -1; markConverted(e); }
    if (s.ko && typeof s.prison === "number" && s.prison >= 0 && room[s.prison] === R_PRISON) {
      e.ko = true; e.guard = -1; e.prison = e.cell = s.prison; cellOwner[s.prison] = e.id; e.x = tcx(s.prison); e.z = tcz(s.prison); e.convert = s.convert || 0; e.st = "ko";
    } else if (s.ko && s.glad && room[ti(e)] === R_PIT) { e.ko = true; e.guard = -1; e.glad = ti(e); e.st = "gwait"; e.pitWins = s.wins || 0;
    } else if (s.ko) { e.ko = true; e.guard = -1; e.koT = s.koT || 0; e.st = "ko"; e.hp = 1; }
  });
  if (d.cam) { cam.tx = d.cam.tx; cam.tz = d.cam.tz; cam.yaw = cam.yawT = d.cam.yaw || 0; cam.dist = cam.distT = d.cam.dist || 15; }
  if (cfg.bot && rheart && !cfg.vs && !netJoining) {
    var hp2 = rheart.hp, bp2 = rbp, g2 = oldRv && d.rv ? Math.round(d.rv.gold || 0) : 0;
    kInit(); rbp = bp2 || rivalBpLive();
    if (oldRv) rfort.fill(0); /* the old rival's walls become plain fortified walls, like any keeper's, so its own Scuttlers can dig out of them */
    if (d.k2) kRestore(d.k2);
    else { var b2 = K[2]; b2.unlocked = {}; b2.researchIdx = 0; b2.researchPts = 0; b2.HEART_STORE = 1500; b2.heartGold = Math.min(1500, g2); b2.mana = 250; b2.maxMana = 500; b2.raidT = raidT; } /* the old rival's gold carries over, up to what its fire holds */
    rheart.maxhp = defaultCfg().heartHp; rheart.hp = Math.min(hp2, rheart.maxhp); botInit(); if (d.bot) Object.assign(BOT, d.bot); LOCALK = 1; useK(1); recount();
  }
  mapDirty = wallDirty = floorDirty = decorDirty = true;
  setTool("hand"); buildStrip(); updateTray();
  return true;
}
function save() {
  if (mpGame) { if (mpGame !== "guest" && !gameOver && mode !== "none") writeJSON(MP_KEY, serialize()); return; } /* an online game: the host keeps it apart */
  if (NET.role || (K && !cfg.bot) || cfg.duel || cfg.showcase || gameOver || mode === "none") return;
  var old = savedGid === gid ? null : readJSON(SAVE_KEY); if (old && gidOf(old) !== gid) stashSave();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(packSave(serialize()))); savedGid = gid; saveFailed = false; }
  catch (e) { if (!saveFailed) { saveFailed = true; toast("Couldn't save. This browser's storage may be full or turned off.", "warn"); } }
}
var savedGid = "";
function readSave() { try { var s = localStorage.getItem(SAVE_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; } }

/* =========================================================
   Online co-op (PeerJS). The host's page runs the whole game; the guest's page
   only draws what the host sends (about 10 times a second) and sends its
   actions to the host, which carries them out on the shared dungeon.
   ========================================================= */
var NET_V = 3, NET_RATE = 0.1, NET_PREFIX = "emberdeep-coop-", PEER_SRC = "https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js";
var NET = { role: "", peer: null, conn: null, code: "", status: "", sendT: 0, inSim: false, from: "", fx: [], shadow: null, gheld: [], gpaint: { on: false, mode: 1, last: -1, warned: false },
  map: {}, projs: [], visT: 0, lastU: "", lastP: false, hostPaused: false, gposs: null, gin: null, gpu: false };
function netArrs() {
  if (VS) return [tiles, owner, room, struct, K[1].mark, trap, under, fort, K[2].explored, K[2].mark, looseGold, tgold, doorHp]; /* versus: fixed per keeper, whichever keeper is current */
  return [tiles, owner, room, struct, mark, trap, under, fort, explored, rmark, looseGold, tgold, doorHp];
}
/* what the guest must rebuild when an array changes: 1 map, 2 walls, 3 traps and decor, 4 decor */
var NET_DIRTY = [1, 1, 1, 1, 2, 3, 1, 1, 2, 2, 4, 4, 0];
function netShadow() { return netArrs().map(function (a) { var c = new Float32Array(a.length); for (var i = 0; i < a.length; i++) c[i] = Math.round(a[i]); return c; }); }
function netStatus(s) { NET.status = s; var el = document.getElementById("mpStatus"); if (el) el.textContent = s; }
function netSend(m) { try { if (NET.conn && NET.conn.open) NET.conn.send(m); } catch (e) {} }
function loadPeer(cb) {
  if (window.Peer) { cb(); return; }
  var s = document.createElement("script"); s.src = PEER_SRC;
  s.onload = function () { cb(); };
  s.onerror = function () { netStatus("Couldn't load the multiplayer library. Check your connection and try again."); };
  document.head.appendChild(s);
}
function peerOpts() {
  var q = null; try { q = new URLSearchParams(location.search).get("peer"); } catch (e) {}
  if (!q) return { debug: 0 };
  var p = q.split(":"); return { host: p[0], port: +(p[1] || 9000), path: "/", secure: false, debug: 0 }; /* ?peer=host:port, a local PeerJS server for testing */
}
function netCodeGen() { var a = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", s = ""; for (var i = 0; i < 5; i++) s += a.charAt(Math.floor(Math.random() * a.length)); return s; }
function netReset() {
  var c = NET.conn, p = NET.peer;
  NET.role = ""; NET.rxT = 0; NET.conn = null; NET.peer = null; NET.code = ""; NET.fx = []; NET.shadow = null; NET.map = {}; NET.gheld = []; NET.hostPaused = false;
  NET.projs.forEach(function (q) { scene.remove(q.m); }); NET.projs = [];
  try { if (c) c.close(); } catch (e) {}
  try { if (p) p.destroy(); } catch (e) {}
}
function netClose(quiet) { if (!quiet) netSend({ t: "bye" }); var c = NET.conn; setTimeout(function () { try { if (c) c.close(); } catch (e) {} }, 300); NET.conn = null; netReset(); }
function netHost() {
  if (resizeTo(DEF_W, DEF_H, "mphost")) return;
  netReset(); NET.code = netCodeGen(); netStatus("Setting up your game...");
  showScreen("mpHost");
  loadPeer(function () {
    if (screenName !== "mpHost") return;
    var peer = NET.peer = new Peer(NET_PREFIX + NET.code.toLowerCase(), peerOpts());
    peer.on("open", function () { if (NET.peer !== peer) return; showScreen("mpHost"); netStatus("Waiting for your friend to join..."); });
    peer.on("error", function (e) {
      if (NET.peer !== peer) return;
      if (e.type === "unavailable-id") { netHost(); return; }
      netStatus(e.type === "network" || e.type === "server-error" || e.type === "socket-error" ? "Couldn't reach the multiplayer server. Check your connection and try again." : "Something went wrong (" + e.type + "). Try again.");
    });
    peer.on("connection", function (conn) {
      if (NET.conn || NET.peer !== peer) { conn.on("open", function () { conn.send({ t: "full" }); setTimeout(function () { conn.close(); }, 300); }); return; }
      NET.conn = conn;
      conn.on("open", function () { netStatus("Your friend joined. Starting..."); netHostStart(); });
      conn.on("data", netOnData); conn.on("error", function (e) { try { console.warn("co-op link", e && (e.type || e.message)); } catch (er) {} });
      conn.on("close", function () { if (NET.conn === conn) netLost(); });
    });
  });
}
function netJoin(code) {
  code = (code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== 5) { netStatus("Type the 5-letter code your friend sees."); return; }
  if (resizeTo(DEF_W, DEF_H, "multiplayer")) return;
  netReset(); netStatus("Connecting...");
  loadPeer(function () {
    if (screenName !== "multiplayer") return;
    var peer = NET.peer = new Peer(peerOpts());
    peer.on("open", function () {
      if (NET.peer !== peer) return;
      var conn = NET.conn = peer.connect(NET_PREFIX + code.toLowerCase(), { serialization: "binary", reliable: true });
      conn.on("open", function () { netStatus("Connected. Waiting for the host to start..."); conn.send({ t: "hello", v: NET_V }); });
      conn.on("data", netOnData); conn.on("error", function (e) { try { console.warn("co-op link", e && (e.type || e.message)); } catch (er) {} });
      conn.on("close", function () { if (NET.conn === conn) netLost(); });
    });
    peer.on("error", function (e) {
      if (NET.peer !== peer) return;
      netStatus(e.type === "peer-unavailable" ? "There's no game with the code " + code + ". Check it and try again." : e.type === "network" || e.type === "server-error" || e.type === "socket-error" ? "Couldn't reach the multiplayer server. Check your connection and try again." : "Something went wrong (" + e.type + "). Try again.");
    });
  });
}
function netLost() {
  var was = NET.role;
  if (was === "guest") { netReset(); if (cfg.vs && !gameOver) { gameOver = true; showScreen("mpEnd", true); toast("The other keeper left the game.", "warn"); return; } toast("Lost the connection to the host.", "warn"); ACTS.main(); return; }
  if (was === "host" && cfg.vs) { netReset(); if (!gameOver) { save(); NET.keep = true; toast("The other keeper left the game.", "warn"); endGame(true); } return; } /* kept: host it again to play on */
  if (was === "host") {
    gStopPossess();
    NET.gheld.forEach(function (e) { if (e.dead) return; e.held = false; e.x = heart.x + (Math.random() - 0.5); e.z = heart.z + 1; e.st = "idle"; e.think = 0.4; e.mesh.visible = true; });
    netReset(); toast("Your friend left. You can keep playing on your own.", "warn"); return;
  }
  netReset(); if (/^mp/.test(screenName) || screenName === "multiplayer") showScreen("multiplayer");
  netStatus("The connection closed.");
}
function netOnData(m) {
  if (!m || !m.t) return;
  NET.rxT = Date.now();
  if (NET.role === "host") {
    if (m.t === "c") netExec(m);
    else if (m.t === "bye") { NET.conn = null; netLost(); }
    return;
  }
  if (m.t === "hello") { if (m.v !== NET_V) netStatus("Your friend has a different version of the game. Both of you reload the page."); return; }
  if (m.t === "full") { netStatus("That game already has two players."); return; }
  if (m.t === "init") { if (m.v !== NET_V) { netStatus("The host has a different version of the game. Both of you reload the page."); return; } netGuestStart(m.d); return; }
  if (NET.role !== "guest") return;
  if (m.t === "s") netApply(m);
  else if (m.t === "end") { gameOver = true; netClose(true); showScreen("mpEnd", m.win); }
  else if (m.t === "bye") { NET.conn = null; netReset(); if (cfg.vs && !gameOver) { gameOver = true; showScreen("mpEnd", true); toast("The other keeper left the game.", "warn"); return; } toast("The host left the game.", "warn"); ACTS.main(); }
}

/* ---- host ---- */
function netHostStart() {
  if (resizeTo(DEF_W, DEF_H, "")) return;
  NET.role = "host"; NET.gheld = []; NET.fx = []; NET.rxT = Date.now();
  var sd = parseInt(opts.sk.seed, 10); sd = isNaN(sd) ? rand() : sd;
  var sv = NET.resume ? readJSON(MP_KEY) : null; NET.resume = false;
  if (sv && mpLoad(sv)) NET.mode = cfg.vs ? "vs" : "coop";
  else if (NET.mode === "vs") startVersus(sd);
  else { mode = "skirmish"; run = null; cfg = skirmishCfg(opts.sk); cfg.coop = true; cfg.label = "Co-op"; hideMenu(); newGame(sd); }
  mpGame = NET.mode; save();
  var d = serialize(); d.ents = [];
  NET.shadow = netShadow(); NET.sendT = 0;
  if (VS) NET.shadow[8].fill(-1); /* the guest's fog starts empty: send all of it */
  netSend({ t: "init", v: NET_V, d: d });
  toast(sv ? "Your saved game carries on. Your friend is back in." : VS ? "Versus started. Your friend is the teal keeper. Put out their fire before they put out yours." : "Co-op game started. Your friend shares this dungeon.", "good");
}
function netEnt(e) {
  var moving = (e.path.length > 0 && (e.st === "walk" || e.st === "fight")) || (isPoss(e) && e.pmove);
  var r = function (v) { return Math.round(v * 100) / 100; };
  return [e.id, e.type, e.side, r(e.x), r(e.z), r(e.heading), e.st, (moving ? 1 : 0) | (e.held ? 2 : 0) | (e.ko ? 4 : 0) | (e.carriedBy ? 8 : 0) | (e.converted ? 16 : 0) | (e.leaving ? 32 : 0),
    Math.round(e.hp), e.maxhp, e.level, Math.round(e.carry), r(Math.max(0, e.atkAnim)), r(Math.max(0, e.abAnim || 0)), r(Math.max(0, e.hlAnim || 0)), e.mvKey || "", r(Math.max(0, e.mvAnim || 0)), r(e.mvDur || 0), r(Math.max(0, e.flash)), Math.round(e.happy * 100) / 100, typeof e.guard === "number" ? e.guard : -1, e.raid ? 1 : 0];
}
function netHostTick(dt) {
  if (!NET.conn || !NET.conn.open) return;
  NET.sendT -= dt; if (NET.sendT > 0) return; NET.sendT = NET_RATE;
  var dc = NET.conn.dataChannel; if (dc && dc.bufferedAmount > 262144) return; /* the link is backed up: skip a beat */
  var A = netArrs(), d = [];
  for (var k = 0; k < A.length; k++) { var a = A[k], s = NET.shadow[k]; for (var n = 0; n < a.length; n++) { var v = Math.round(a[n]); if (v !== s[n]) { s[n] = v; d.push(k, n, v); } } }
  var es = []; for (var i = 0; i < ents.length; i++) if (!ents[i].dead) es.push(netEnt(ents[i]));
  var g = VS ? K[2] : { heartGold: heartGold, mana: mana, researchIdx: researchIdx, researchPts: researchPts, unlocked: unlocked, raidT: raidT, waveNo: waveNo, kills: kills, rally: rally, held: NET.gheld };
  var h1 = VS ? K[1].heart : heart, h2 = VS ? K[2].heart : rheart;
  netSend({ t: "s", e: es, d: d, g: Math.round(g.heartGold), m: Math.round(g.mana), hp: [Math.round(h1.hp), Math.round(altar.hp), h2 ? Math.round(h2.hp) : 0], ri: g.researchIdx, rp: Math.round(g.researchPts),
    u: g.unlocked, el: Math.round(elapsed * 10) / 10, rt: Math.round(g.raidT), wv: g.waveNo, k: g.kills, gh: g.held.filter(function (e) { return !e.dead; }).map(function (e) { return e.id; }),
    p: paused || gameOver, sp: speed, ra: g.rally ? [g.rally.tile, g.rally.t] : null, fx: NET.fx });
  NET.sent = (NET.sent || 0) + 1;
  NET.fx = [];
}
/* a guest's action, carried out on the host as if it were the host's own, with the guest's hand and paint state */
function netExec(c) {
  if (gameOver) return;
  if (VS) useK(2); /* versus: the guest is keeper 2, with its own hand */
  var h0 = held, p0 = paint, t0 = tool;
  NET.from = "guest"; if (!VS) held = NET.gheld; paint = NET.gpaint;
  try {
    if (c.k === "tile") {
      tool = c.tool; paint.mode = c.mode; if (c.first) paint.warned = false;
      applyTile(c.n, c.first);
      if (c.tool === "dig") NET.shadow[VS ? 9 : 4][c.n] = -1; /* the guest marked it already: send the real value back */
    } else if (c.k === "endpaint") endPaint();
    else if (c.k === "pick") { var e = entById[c.id]; if (e && !e.dead && !e.held && liftable(e)) pickUp(e); }
    else if (c.k === "drop") dropAt(c.n);
    else if (c.k === "slap") { var s = entById[c.id]; if (s && !s.dead) slap(s); }
    else if (c.k === "spell" && SPELLS[c.id] && c.id !== "possess") castSpell(c.id, c.n);
    else if (c.k === "poss") {
      var pe = entById[c.id];
      if (pe && !pe.dead && !pe.held && !pe.ko && !foreign(pe) && pe !== possessed && pe !== NET.gposs && mana >= 20) {
        if (NET.gposs) gStopPossess();
        mana -= 20; NET.gposs = pe; NET.gin = null; possTake(pe); NET.fx.push(["po", pe.id]);
      } else if (pe === possessed) NET.fx.push(["t", "The host is possessing that one.", ""]);
    } else if (c.k === "unposs") gStopPossess();
    else if (c.k === "pin") { if (NET.gposs) { var a1 = NET.gin && NET.gin.a; NET.gin = { x: clamp(+c.x || 0, -1, 1), y: clamp(+c.y || 0, -1, 1), yaw: +c.yaw || 0, a: a1 || c.a ? 1 : 0 }; } }
    else if (c.k === "pause") { NET.note = paused ? "resumed" : "paused"; NET.from = ""; togglePause(); }
    else if (c.k === "speed") { NET.from = ""; cycleSpeed(); NET.note = "speed"; }
  } catch (er) {}
  if (!VS) held = h0; paint = p0; tool = t0; NET.from = "";
  if (VS) useK(1);
  if (NET.note) { var who = VS ? "The other keeper" : "Your friend"; toast(NET.note === "speed" ? who + " set the speed to \u00d7" + speed + "." : who + " " + NET.note + " the game."); NET.note = ""; }
  updateTray();
}
/* effects made by the simulation or by the guest's actions are sent to the guest to play too */
function netFx(kind, args) { if (NET.role === "host" && (NET.inSim || NET.from === "guest") && NET.fx.length < 80) NET.fx.push([kind].concat(args)); }
function netWrapFx() {
  ["burst", "shock", "beam", "floater", "snd"].forEach(function (name, i) {
    var f = { burst: burst, shock: shock, beam: beam, floater: floater, snd: snd }[name], key = "bsafn"[i];
    var w = function () {
      var a = Array.prototype.slice.call(arguments);
      netFx(key, a);
      if (NET.from === "guest" && key === "n") return; /* the guest's own click sounds play on the guest only */
      return f.apply(null, a);
    };
    if (name === "burst") burst = w; else if (name === "shock") shock = w; else if (name === "beam") beam = w; else if (name === "floater") floater = w; else snd = w;
  });
  var t0 = toast;
  toast = function (msg, kind, at) {
    at = toastAt(at);
    if (NET.gpu) { if (NET.fx.length < 140) NET.fx.push(["t", msg, kind || "", at]); return; } /* about the guest's possession */
    if (K) { if (KI === LOCALK) return t0(msg, kind, at); if (VS && NET.role === "host" && NET.fx.length < 140) NET.fx.push(["t", msg, kind || "", at]); return; } /* versus: only the keeper it's about sees it */
    if (NET.role === "host" && (NET.inSim || NET.from === "guest") && NET.fx.length < 80) NET.fx.push(["t", msg, kind || "", at]); if (NET.from === "guest") return; return t0(msg, kind, at); };
  var p0 = spawnProj;
  spawnProj = function (src, f, dmg, color, kind) { if (NET.role === "host" && NET.fx.length < 80) NET.fx.push(["p", Math.round(src.x * 100) / 100, Math.round(src.z * 100) / 100, f.struct ? -1 : f.id, Math.round(f.x * 100) / 100, Math.round(f.z * 100) / 100, color, kind || 0]); return p0(src, f, dmg, color, kind); };
}

/* ---- guest ---- */
function netGuestStart(d) {
  if (!d || d.w !== W || d.h !== H) { netStatus("The host's map is a different size. Ask them to start a normal co-op game."); return; }
  netJoining = true; var okL = load(d); netJoining = false; if (!okL) { netStatus("Couldn't read the host's game."); return; }
  if (paused) togglePause();
  mpGame = "guest"; /* the host keeps the save */
  if (d.cfg && d.cfg.vs) { VS = true; kInit(); kRestore(d.k2); LOCALK = 2; useK(2); placeStructs(); mapDirty = wallDirty = floorDirty = decorDirty = true; buildStrip(); updateTray(); } /* versus: this page is keeper 2 */
  NET.role = "guest"; NET.rxT = Date.now(); NET.map = {}; NET.visT = 0; NET.lastU = ""; gameOver = false;
  hideMenu(); $("end").hidden = true;
  cam.tx = heart.x; cam.tz = heart.z - 3; cam.dist = cam.distT = 15;
  toast(VS ? "Versus: you are the keeper here. Put out the other keeper's teal fire before they put out yours." : "You joined the co-op game. This dungeon is shared with the host.", "good");
}
function netApply(m) {
  var A = netArrs(), dirty = 0, d = m.d, i, k;
  for (i = 0; i < d.length; i += 3) {
    k = d[i]; A[k][d[i + 1]] = d[i + 2];
    var f = NET_DIRTY[k];
    if (f === 1) mapDirty = true; else if (f === 2) wallDirty = true; else if (f === 3) { dirty |= 1; decorDirty = true; } else if (f === 4) decorDirty = true;
  }
  if (dirty & 1) rebuildTrapList();
  heartGold = m.g; mana = m.m;
  var h1 = VS ? K[1].heart : heart, h2 = VS ? K[2].heart : rheart;
  if (m.hp[0] < h1.hp) h1.flash = 0.25; h1.hp = m.hp[0];
  if (m.hp[1] < altar.hp) altar.flash = 0.25; altar.hp = m.hp[1];
  if (h2) { if (m.hp[2] < h2.hp) h2.flash = 0.25; h2.hp = m.hp[2]; }
  researchIdx = m.ri; researchPts = m.rp; elapsed = m.el; raidT = m.rt; waveNo = m.wv; kills = m.k;
  var u = JSON.stringify(m.u); if (u !== NET.lastU) { NET.lastU = u; unlocked = m.u; buildStrip(); }
  rally = m.ra ? { tile: m.ra[0], x: tcx(m.ra[0]), z: tcz(m.ra[0]), t: m.ra[1] } : null;
  if (m.p !== NET.hostPaused) {
    NET.hostPaused = m.p; pausedBadge.hidden = !m.p; pauseBtn.setAttribute("aria-pressed", m.p ? "true" : "false");
    if (!gameOver && NET.myPause !== m.p) toast((VS ? "The other keeper " : "The host ") + (m.p ? "paused" : "resumed") + " the game.");
    NET.myPause = null;
  }
  if (m.sp && m.sp !== speed) { speed = m.sp; speedBtn.innerHTML = "&times;" + speed; if (NET.mySpeed !== m.sp) toast((VS ? "The other keeper" : "The host") + " set the speed to \u00d7" + speed + "."); NET.mySpeed = 0; }
  var seenIds = {};
  m.e.forEach(function (a) {
    var id = a[0], e = NET.map[id];
    if (e && e.type !== a[1]) { removeEnt(e); delete NET.map[id]; e = null; }
    if (!e) {
      e = (a[2] === "rimp" || a[2] === "rcr") ? spawnRival(a[1], a[3], a[4], a[10], a[2]) : spawnUnit(a[1], a[3], a[4], a[10]);
      e.netId = id; NET.map[id] = e; e.mesh.rotation.y = e.heading = a[5];
    }
    seenIds[id] = 1;
    if (a[2] !== e.side) e.side = a[2];
    if ((a[7] & 16) && !e.converted) { e.converted = true; markConverted(e); }
    e.tx = a[3]; e.tz = a[4]; if (Math.hypot(e.tx - e.x, e.tz - e.z) > 3) { e.x = e.tx; e.z = e.tz; }
    e.heading = a[5]; e.st = a[6];
    var mv = !!(a[7] & 1); e.path = mv ? [0] : []; if (mv && e.st !== "walk" && e.st !== "fight") e.st = "walk";
    e.held = !!(a[7] & 2); e.ko = !!(a[7] & 4); e.carriedBy = a[7] & 8 ? 1 : 0; e.leaving = !!(a[7] & 32);
    e.hp = a[8]; e.maxhp = a[9]; e.level = a[10]; e.carry = a[11];
    if (a[12] > e.atkAnim) e.atkAnim = a[12];
    if (a[13] > (e.abAnim || 0)) e.abAnim = a[13];
    if (a[14] > (e.hlAnim || 0)) e.hlAnim = a[14];
    if (a[16] > (e.mvAnim || 0)) { e.mvKey = a[15]; e.mvAnim = a[16]; e.mvDur = a[17]; }
    if (a[18] > e.flash) e.flash = a[18];
    e.happy = a[19]; e.guard = a[20]; e.raid = !!a[21];
  });
  var gone = false;
  ents.forEach(function (e) { if (!seenIds[e.netId]) { removeEnt(e); delete NET.map[e.netId]; gone = true; } });
  if (gone) ents = ents.filter(function (e) { return !e.dead; });
  var nh = m.gh.map(function (id) { return NET.map[id]; }).filter(Boolean);
  if (nh.length !== held.length || nh.some(function (e, j) { return held[j] !== e; })) { held = nh; updateTray(); }
  m.fx.forEach(netPlayFx);
}
function netPlayFx(f) {
  var a = f.slice(1);
  switch (f[0]) {
    case "b": burst.apply(null, a); break;
    case "s": shock.apply(null, a); break;
    case "a": beam.apply(null, a); break;
    case "f": floater.apply(null, a); break;
    case "n": snd.apply(null, a); break;
    case "t": toast(a[0], a[1] || undefined, a[2] || null); break;
    case "po": { /* the host started or ended this guest's possession */
      var pe = a[0] ? NET.map[a[0]] : null;
      if (pe) { possessed = pe; possUi(pe); } else if (possessed) { possessed = null; possUiOff(); }
      break;
    }
    case "p": {
      var kind = a[6], s = kind === 2 ? 0.14 : kind === 1 ? 0.05 : 0.09, pm = new THREE.Mesh(projGeo, bas(a[5], true));
      pm.scale.set(s, s, kind === 1 ? s * 4 : s); pm.position.set(a[0], 0.6, a[1]); scene.add(pm);
      snd(kind === 1 ? "shoot" : kind === 2 || a[5] === 0xff8a2a ? "fire" : "magic", a[0], a[1]);
      NET.projs.push({ m: pm, x: a[0], y: 0.6, z: a[1], id: a[2], fx: a[3], fz: a[4], sp: kind === 2 ? 7 : 10, color: a[5], life: 4 });
      break;
    }
  }
}
function netGuestFrame(dt) {
  var k = Math.min(1, dt * 10);
  for (var i = 0; i < ents.length; i++) {
    var e = ents[i]; if (e.dead || e.tx === undefined) continue;
    e.x += (e.tx - e.x) * k; e.z += (e.tz - e.z) * k;
    e.atkAnim -= dt; e.flash -= dt; if (e.mvAnim > 0) e.mvAnim -= dt;
  }
  heart.flash -= dt; altar.flash -= dt; if (rheart) rheart.flash -= dt;
  for (i = NET.projs.length - 1; i >= 0; i--) {
    var p = NET.projs[i], t = p.id >= 0 ? NET.map[p.id] : null, tx = t ? t.x : p.fx, tz = t ? t.z : p.fz, ty = p.id < 0 ? 0.9 : 0.45;
    var dx = tx - p.x, dy = ty - p.y, dz = tz - p.z, dd = Math.hypot(dx, dy, dz), step = p.sp * dt; p.life -= dt;
    if (dd <= step + 0.25 || p.life <= 0) { burst(tx, ty, tz, 4, p.color, 1.2); scene.remove(p.m); NET.projs.splice(i, 1); continue; }
    var gx = Math.floor(p.x + (tx - p.x) / dd * step), gz = Math.floor(p.z + (tz - p.z) / dd * step), gn = gz * W + gx;
    if (inb(gx, gz) && gn !== ti({ x: tx, z: tz }) && !shotOpen(gn)) { burst(p.x, p.y, p.z, 5, p.color, 1.1); scene.remove(p.m); NET.projs.splice(i, 1); continue; } /* the host's shot stopped at this wall */
    p.x += dx / dd * step; p.y += dy / dd * step; p.z += dz / dd * step; p.m.position.set(p.x, p.y, p.z); p.m.rotation.y = Math.atan2(dx, dz);
  }
  NET.visT -= dt; if (NET.visT <= 0) { NET.visT = 0.4; updateVision(); }
  if (possessed) {
    if (possessed.dead) { possessed = null; possUiOff(); }
    else {
      var ix = joyV.x, iy = joyV.y;
      if (kbHeld("panUp") || keys.ArrowUp) iy += 1; if (kbHeld("panDown") || keys.ArrowDown) iy -= 1;
      if (kbHeld("panRight") || keys.ArrowRight) ix += 1; if (kbHeld("panLeft") || keys.ArrowLeft) ix -= 1;
      ix = clamp(ix, -1, 1); iy = clamp(iy, -1, 1);
      NET.pinT = (NET.pinT || 0) - dt;
      var ch = !NET.pin || Math.abs(ix - NET.pin[0]) > 0.05 || Math.abs(iy - NET.pin[1]) > 0.05 || Math.abs(cam.yaw - NET.pin[2]) > 0.05;
      if (pAttack || (ch && NET.pinT <= 0) || NET.pinT < -0.5) {
        NET.pinT = 0.066; NET.pin = [ix, iy, cam.yaw];
        netCmd({ k: "pin", x: Math.round(ix * 100) / 100, y: Math.round(iy * 100) / 100, yaw: Math.round(cam.yaw * 1000) / 1000, a: pAttack ? 1 : 0 }); pAttack = false;
      }
    }
  }
  updateParts(dt); updateSparks(dt); updateBeams(dt); updateFloats(dt);
}
/* the guest's actions: sent to the host instead of carried out here */
function netCmd(c) { c.t = "c"; netSend(c); return false; }
netWrapFx();
/* the link's heartbeat: PeerJS doesn't always see the other page close, so both pages ping every 2 seconds and give up
   on a link that has been silent for 20. A page that is closing says goodbye */
setInterval(function () {
  if (!NET.role || !NET.conn) return;
  if (NET.rxT && Date.now() - NET.rxT > 20000) { var c = NET.conn; NET.conn = null; try { c.close(); } catch (e) {} netLost(); return; }
  if (NET.conn.open) netSend({ t: "ping" });
}, 2000);
window.addEventListener("pagehide", function () { if (NET.role && NET.conn && NET.conn.open) { save(); try { NET.conn.send({ t: "bye" }); } catch (e) {} } });


/* =========================================================
   Keepers. Versus has two keepers: K[1] is owner 1 (sides imp and cr) and K[2] is owner 3
   (sides rimp and rcr, the rival's slot). The game code reads one set of globals for "the
   current keeper" (ME, CR, IMP, heartGold, mark, heart...) and for "the other keeper"
   (OTH, OCR, OIMP, rheart, rmark...); useK(k) swaps them. Outside versus K is null and the
   current keeper is always player 1, so nothing changes. Each page draws from its own
   keeper's view (LOCALK): every player sees their own dungeon in ember and the other in teal.
   ========================================================= */
function kSave(o) { o.prevTier = prevTier; o.tierInit = tierInit; o.heartGold = heartGold; o.mana = mana; o.maxMana = maxMana; o.HEART_STORE = HEART_STORE; o.ownedCount = ownedCount; o.treasTiles = treasTiles; o.unlocked = unlocked; o.researchIdx = researchIdx; o.researchPts = researchPts; o.waveNo = waveNo; o.raidT = raidT; o.raidWarned = raidWarned; o.pending = pending; o.spawnCd = spawnCd; o.payT = payT; o.portalT = portalT; o.hintLair = hintLair; o.noStoreT = noStoreT; o.impRescueT = impRescueT; o.heart = heart; o.portalTile = portalTile; o.rally = rally; o.held = held; o.kills = kills; o.peakCr = peakCr; o.graves = graves; o.roomCount = roomCount; o.roomTotal = roomTotal; o.shrinePower = shrinePower; o.workPower = workPower; o.explored = explored; o.vis = vis; o.toldAltar = toldAltar; o.mark = mark; o.reserved = reserved; o.occP = occP; }
function kLoad(o) { prevTier = o.prevTier; tierInit = o.tierInit; heartGold = o.heartGold; mana = o.mana; maxMana = o.maxMana; HEART_STORE = o.HEART_STORE; ownedCount = o.ownedCount; treasTiles = o.treasTiles; unlocked = o.unlocked; researchIdx = o.researchIdx; researchPts = o.researchPts; waveNo = o.waveNo; raidT = o.raidT; raidWarned = o.raidWarned; pending = o.pending; spawnCd = o.spawnCd; payT = o.payT; portalT = o.portalT; hintLair = o.hintLair; noStoreT = o.noStoreT; impRescueT = o.impRescueT; heart = o.heart; portalTile = o.portalTile; rally = o.rally; held = o.held; kills = o.kills; peakCr = o.peakCr; graves = o.graves; roomCount = o.roomCount; roomTotal = o.roomTotal; shrinePower = o.shrinePower; workPower = o.workPower; explored = o.explored; vis = o.vis; toldAltar = o.toldAltar; mark = o.mark; reserved = o.reserved; occP = o.occP; }
function useK(k) {
  if (!K || k === KI) return;
  kSave(K[KI]); KI = k; var a = K[k], b = K[3 - k]; kLoad(a);
  ME = a.own; OTH = b.own; CR = a.cr; IMP = a.imp; OCR = b.cr; OIMP = b.imp; MYTEAM = a.team;
  rheart = b.heart; rportalTile = b.portalTile; rmark = b.mark; rres = b.reserved; occR = b.occP;
}
function kOf(e) { var s = e.side; return s === "imp" || s === "cr" ? 1 : s === "rimp" || s === "rcr" ? 2 : e.k === 2 ? 2 : 1; }
/* versus: after newGame has built a map with a rival base, give that base to keeper 2 */
function kInit() {
  K = [null, { own: 1, cr: "cr", imp: "imp", team: "P" }, { own: 3, cr: "rcr", imp: "rimp", team: "R" }]; KI = 1;
  kSave(K[1]);
  var b = K[2];
  b.heartGold = cfg.startGold; b.mana = mana; b.maxMana = 500; b.HEART_STORE = HEART_STORE; b.ownedCount = 0; b.treasTiles = [];
  b.unlocked = JSON.parse(JSON.stringify(unlocked)); b.researchIdx = researchIdx; b.researchPts = 0;
  b.waveNo = 0; b.raidT = cfg.firstRaid; b.raidWarned = false; b.pending = []; b.spawnCd = 0; b.payT = 150; b.portalT = 20; b.hintLair = false; b.noStoreT = -99; b.impRescueT = 0;
  b.heart = rheart; b.portalTile = rportalTile; b.rally = null; b.held = []; b.kills = 0; b.peakCr = 0; b.graves = 0;
  b.roomCount = roomCount.map(function () { return 0; }); b.roomTotal = roomTotal.map(function () { return 0; }); b.shrinePower = 0; b.workPower = 0;
  b.prevTier = new Uint8Array(N); b.tierInit = false; /* its own record of finished rooms, for the "room finished" messages */
  b.explored = new Uint8Array(N); b.vis = new Uint8Array(N); b.toldAltar = false; b.mark = rmark; b.reserved = rres; b.occP = occR;
  rv = null; rbp = null;
  if (rheart) { rheart.maxhp = rheart.hp = cfg.heartHp; }
  ents.forEach(function (e) { if (e.side === "rimp") { e.reg = false; e.st = "idle"; e.think = 0.4; } });
  useK(2); revealAround(heart.tile % W, (heart.tile / W) | 0, 5, explored); revealAround(portalTile % W, (portalTile / W) | 0, 1, explored); updateVision(); useK(1);
  recount();
}
function kDone() { if (K) { useK(1); K = null; } VS = false; LOCALK = 1; }
/* versus saves: keeper 2's own state (keeper 1's is the usual save) */
/* the saved online game, if any: sets NET.mode and NET.resume for hosting it again */
function mpResumeMode(anySize) { var d = readJSON(MP_KEY); if (!d || (!anySize && (d.w !== W || d.h !== H))) return false; NET.mode = d.cfg && d.cfg.vs ? "vs" : "coop"; NET.resume = true; return d; }
function mpResumeHtml() {
  var d = readJSON(MP_KEY); if (!d || !d.cfg) return "";
  var vs = d.cfg.vs;
  return '<div class="menu-list wide"><button class="mbtn primary" data-act="mpResume">Resume ' + (vs ? "versus" : "co-op") + '<small>Your saved game, ' + fmtTime(d.elapsed || 0) + " in. Your friend joins with a new code</small></button></div>";
}
function kPack(b) {
  var o = {}; ["heartGold", "mana", "maxMana", "HEART_STORE", "unlocked", "researchIdx", "researchPts", "waveNo", "raidT", "payT", "portalT", "kills", "peakCr", "graves", "rally"].forEach(function (f) { o[f] = b[f]; });
  o.heartGold = Math.round(o.heartGold); o.mana = Math.round(o.mana); o.heartHp = b.heart ? b.heart.hp : 0; o.explored = Array.prototype.slice.call(b.explored);
  return o;
}
function kRestore(o) {
  if (!K || !o) return;
  var b = K[2];
  for (var f in o) if (f !== "explored" && f !== "heartHp") b[f] = o[f];
  if (o.explored) for (var n = 0; n < N; n++) b.explored[n] = o.explored[n] || 0;
  b.researchIdx = 0; while (b.researchIdx < RESEARCH.length && b.unlocked[RESEARCH[b.researchIdx].id]) b.researchIdx++;
  if (b.heart && o.heartHp > 0) b.heart.hp = o.heartHp;
}
/* host: carry on a saved online game */
function mpLoad(d) {
  if (!d || !load(d)) return false;
  if (d.cfg && d.cfg.vs) { VS = true; kInit(); kRestore(d.k2); LOCALK = 1; useK(1); recount(); buildStrip(); updateTray(); }
  hideMenu(); gameOver = false; if (paused) togglePause();
  return true;
}
/* screen code must not draw the other keeper's state on this page: put it off until we're back */
function uiOk(k) { if (K && KI !== LOCALK) { uiPend[k] = 1; return false; } return true; }
function uiFlush() { if (uiPend.strip) { uiPend.strip = 0; buildStrip(); } if (uiPend.tray) { uiPend.tray = 0; updateTray(); } if (uiPend.hint) { uiPend.hint = 0; updateHint(); } }
function hit(src, f, dmg) {
  if (!K) return hitK(src, f, dmg);
  var k0 = KI; if (src && !src.struct) useK(kOf(src));
  var r = hitK(src, f, dmg);
  if (src && !src.struct && f && !f.struct && f.hp <= 0 && !f.killK) f.killK = kOf(src);
  useK(k0); return r;
}
/* one simulation step in versus: each entity runs as its own keeper, then each keeper's own timers */
function simStepVS(dt) {
  useK(1);
  if (mapDirty) { recount(); floorDirty = wallDirty = decorDirty = true; mapDirty = false; }
  elapsed += dt;
  buildOcc();
  for (var i = 0; i < ents.length; i++) {
    var e = ents[i]; if (e.dead || e.held) continue;
    useK(kOf(e));
    e.cd -= dt; e.flash -= dt; e.atkAnim -= dt;
    if (e.slapT > 0) e.slapT -= dt;
    if (e.hasteT > 0) e.hasteT -= dt;
    if (e.guardT > 0) { e.guardT -= dt; if (Math.random() < dt * 4) burst(e.x, 0.7, e.z, 1, 0xe6dfcc, 0.8, -1); }
    if (e.ko) { updateKo(e, dt); continue; }
    if (e === possessed) { possessUpdate(e, dt); continue; }
    if (NET.gposs === e) { gPossUpdate(e, dt); continue; }
    if (e.side === IMP) updateImp(e, dt); else if (e.side === CR) updateCreature(e, dt); else updateHero(e, dt);
  }
  useK(1);
  visT -= dt; if (visT <= 0) { visT = 0.4; useK(2); updateVision(); useK(1); updateVision(); }
  updateProjs(dt);
  updateTraps(dt); useK(2); updateTraps(dt, true); useK(1);
  var any = false;
  for (i = 0; i < ents.length; i++) {
    var d = ents[i]; if (d.dead) { any = true; continue; }
    if (d.hp > 0) continue;
    var vk = kOf(d), kk = d.killK || vk; useK(kk);
    if (tryCapture(d)) { useK(1); continue; }
    var mine = d.side === "imp" || d.side === "cr" || d.side === "rimp" || d.side === "rcr";
    die(d); any = true;
    if (mine && kk !== vk) { useK(vk); toast("Your " + UT[d.type].name + " has been slain.", "warn", d); }
    useK(1);
  }
  if (any) ents = ents.filter(function (o) { return !o.dead; });
  altar.flash -= dt;
  for (var k = 1; k <= 2; k++) {
    useK(k);
    heart.flash -= dt;
    mana = Math.min(maxMana, mana + dt * cfg.manaMul * (0.03 * ownedCount + 0.4 * shrinePower));
    var threat = false;
    for (i = 0; i < ents.length; i++) if (foreign(ents[i]) && !ents[i].ko && !ents[i].dead && Math.hypot(ents[i].x - heart.x, ents[i].z - heart.z) < 6) { threat = true; break; }
    if (!threat && heart.hp > 0) heart.hp = Math.min(heart.maxhp, heart.hp + 4 * dt);
    researchTick();
    if (altar.hp > 0 && heart.hp > 0) {
      raidT -= dt;
      if (!raidWarned && raidT <= 20) { raidWarned = true; toast("The hero gate is stirring. A raid is coming for you.", "warn", gateTile); }
      if (raidT <= 0) launchRaid();
      if (pending.length) {
        spawnCd -= dt;
        if (spawnCd <= 0) { var p = pending.shift(), h = spawnUnit(p.type, tcx(gateTile) + (Math.random() - 0.5) * 0.4, tcz(gateTile) + (Math.random() - 0.5) * 0.4, p.level); h.think = 0; spawnCd = 1.4; burst(h.x, 0.6, h.z, 8, 0xbfe3ff, 2); }
      }
    }
    if (countSide(IMP) === 0) { impRescueT += dt; if (impRescueT > 20) { impRescueT = 0; spawnUnit("scuttler", heart.x, heart.z + 1, 1); toast("A Scuttler crawls out of the dungeon fire.", "", heart); } } else impRescueT = 0;
    payT -= dt; if (payT <= 0) { payT = 150; payday(); }
    portalT -= dt; if (portalT <= 0) { portalT = 26 * cfg.portalMul; attract(); }
    if (rally) { rally.t -= dt; if (rally.t <= 0) { rally = null; toast("Your creatures stand down."); buildStrip(); } }
  }
  if (cfg.bot) { useK(2); botTick(dt); }
  useK(1);
  if (cfg.duel && BOT1) { var b2s = BOT, p2s = rbp; BOT = BOT1; rbp = pbp; try { botTick(dt); } finally { BOT = b2s; rbp = p2s; } } /* keeper 1 is a bot too */
  syncNests();
  if (cfg.duel) { if (K[1].heart.hp <= 0 || K[2].heart.hp <= 0) endGame(K[2].heart.hp <= 0); }
  else if (K[1].heart.hp <= 0) endGame(false);
  else if (cfg.bot) { if (!freePlay && (cfg.opp === "rival" || altar.hp <= 0) && K[2].heart.hp <= 0 && !altarAlive && altarBoom < 0.2) endGame(true); }
  else if (K[2].heart.hp <= 0) endGame(true);
}

/* =========================================================
   Main loop
   ========================================================= */
var last = 0, hudT = 0, mmT = 0, saveT = 0, firstFrame = true;
var hudEl = $("hud"), pcBarEl = $("pcBar");
function rebuildDirty() {
  if (mapDirty) { recount(); floorDirty = wallDirty = decorDirty = true; mapDirty = false; }
  if (wallDirty) { rebuildWalls(); wallDirty = false; }
  if (floorDirty) { rebuildFloors(); floorDirty = false; decorDirty = true; }
  if (decorDirty) { rebuildDecor(); decorDirty = false; }
}
/* ---- The loading screen ----
   The owner asked for it (December 2026): the game waits until everything is in, so it loads once and then runs smoothly.
   It shows on the first page load and at every new or loaded game (not online). Stages: files (all models and textures),
   build (the map's meshes, plus one of every creature, hero, projectile and effect, and every material compiled in the
   background), draw (each different mesh drawn once, a few a frame, so its buffers, textures and shadow shaders reach the
   graphics card), settle (whole frames until they come quickly). No simulation runs meanwhile. ?hold skips it for the
   tests; ?hold&load keeps it. */
var LD_USE = !GFX.hold || /[?&]load\b/.test(location.search);
var LD_TIPS = ["Right-click one of your creatures to give it a slap.", "A room becomes Great at 8 joined tiles and Grand at 16.", "Training stops at level 6. After that, only fighting makes a creature stronger.", "Press K for a list of all your creatures.", "Hold Shift with F2, F3 or F4 to save a view, then press the key to jump back to it.",
  "Gems never run out, so a seam of them is worth a long tunnel.", "Unhappy creatures leave. The creature list shows which ones need something.", "Doors and traps need a Workshop.", "Shots stop at walls and doors, so corners protect your creatures.", "You can change every key in Options, under Controls."];
function ldStart(first) {
  LD.on = true; LD.first = first; LD.stage = "files"; LD.p = 0; LD.wait = 0; LD.t0 = LD.begin = performance.now(); LD.shown = 0;
  document.body.appendChild(loadingEl); /* above every panel, the PC bar included */
  loadingEl.classList.remove("done"); loadingEl.hidden = false;
  $("ldTip").textContent = LD_TIPS[Math.floor(Math.random() * LD_TIPS.length)]; ldShow(0, "Loading");
}
function ldShow(p, msg) { LD.p = Math.max(LD.p, Math.min(1, p)); $("ldFill").style.transform = "scaleX(" + LD.p.toFixed(3) + ")"; $("ldBar").setAttribute("aria-valuenow", Math.round(LD.p * 100)); if (msg && LD.msg !== msg) { LD.msg = msg; $("ldMsg").textContent = msg; } $("ldPct").textContent = Math.round(LD.p * 100) + "%"; }
function ldTo(stage, now) { LD.log.push([LD.stage, Math.round(now - (LD.sT || LD.begin))]); LD.stage = stage; LD.sT = now; LD.t0 = now; LD.wait = 0; }
/* one of everything that can turn up later in a game, kept for good so its programs are never thrown away */
function ldKit() {
  if (LD.kit) return LD.kit;
  var g = LD.kit = new THREE.Group(); g.position.set(heart.x, 0, heart.z);
  Object.keys(UT).forEach(function (t, i) { try { var u = buildFromModel(t) || makeUnit(t); u.position.set(i % 5 - 2, 0, i / 5 | 0); if (u.userData.cr) crGearAttach(u.userData, u); g.add(u); } catch (e) {} });
  [0xff8a2a, 0xc090ff].forEach(function (c) { g.add(new THREE.Mesh(projGeo, bas(c, true))); g.add(new THREE.Mesh(projGeo, bas(c))); });
  g.add(new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })));
  Object.keys(GEAR).forEach(function (k) { if (GEAR[k] && GEAR[k].geo) g.add(new THREE.Mesh(GEAR[k].geo, GEAR[k].mat)); });
  Object.keys(MODELS.cp || {}).forEach(function (r) { g.add(MODELS.cp[r].clone(true)); });
  Object.keys(SC).forEach(function (k) { try { scProp(g, k); } catch (e) {} });
  return g;
}
function ldFrame(now) {
  if (LD.stage === "files") {
    var t = LD.total + MODELS.total, n = LD.files + MODELS.loaded, share = LD.first ? 0.6 : 0.1;
    ldShow(t ? share * n / t : 0, LD.first ? "Loading models and textures" : "Digging out the dungeon");
    if (n >= t) { if (!LD.wait) LD.wait = now; } else LD.wait = 0;
    if ((LD.wait && now - LD.wait > (LD.first ? 300 : 60)) || now - LD.t0 > 25000) { ldTo("build", now); LD.base = LD.p; }
    return;
  }
  if (LD.stage === "build") {
    if (!LD.wait) { /* a frame for the message to show, then the heavy part */
      ldShow(LD.base, LD.first ? "Building materials" : "Digging out the dungeon"); LD.wait = 1; return;
    }
    if (LD.wait === 1) {
      LD.wait = 2; if (K) useK(LOCALK);
      rebuildDirty(); updateCamera(0.001); updateEntityMeshes(0.001, now / 1000); animateWorld(now / 1000, 0.001);
      paintFaces(); buildStrip(); scene.add(ldKit()); ldKit().visible = true; if (!GFX.composer) buildComposer();
      WARM.n = -1; WARM.busy = false; GFX.scanT = 1; gfxScan(); pcChunkSync(); return;
    }
    var P = renderer.info.programs, rd = 0; P.forEach(function (q) { if (!q.isReady || q.isReady()) rd++; });
    ldShow(LD.base + 0.2 * (P.length ? rd / P.length : 1));
    if (!WARM.busy || now - LD.t0 > 40000) { ldTo("draw", now); LD.base = LD.p; ldList(); }
    return;
  }
  if (LD.stage === "draw") {
    var L = LD.list, t1 = performance.now();
    do {
      var from = LD.at, to = Math.min(L.length, from + 6), i;
      for (i = from; i < to; i++) L[i].visible = true;
      heartLight.shadow.needsUpdate = true; torchPool.forEach(function (l) { l.shadow.needsUpdate = true; });
      renderer.setRenderTarget(GFX.sceneRT); renderer.render(scene, camera); renderer.setRenderTarget(null);
      for (i = from; i < to; i++) L[i].visible = false;
      LD.at = to;
    } while (LD.at < L.length && performance.now() - t1 < 24);
    ldShow(LD.base + (0.97 - LD.base) * (L.length ? LD.at / L.length : 1), "Lighting the torches");
    if (LD.at >= L.length) { ldRestore(); scene.remove(LD.kit); ldTo("settle", now); LD.good = 0; LD.lastF = 0; }
    return;
  }
  /* settle: the real picture, until four frames in a row come quickly (or three seconds) */
  GFX.once = true; animateWorld(now / 1000, 0.016); gfxRender(1 / 60);
  if (!LD.lastF) GFX.composer.passes.forEach(function (q) { if (!q.enabled && q.render) try { q.render(renderer, GFX.composer.writeBuffer, GFX.composer.readBuffer, 0.016, false); } catch (e) {} }); /* effects that are off just now (close-up blur, water reflections) */
  if (LD.lastF && now - LD.lastF < 40) LD.good++; else LD.good = 0; LD.lastF = now;
  ldShow(1);
  if (LD.good >= 4 || now - LD.t0 > 3000) ldEnd();
}
/* the drawing list: one mesh for each different pair of geometry and material */
function ldList() {
  LD.keep = []; LD.list = []; LD.at = 0; var had = LD.had = LD.had || {}; /* what the graphics card already has from an earlier load is not drawn again */
  scene.traverse(function (o) {
    if (o.isLight) return;
    LD.keep.push([o, o.visible, o.frustumCulled, o.isInstancedMesh ? o.count : -1]);
    if (!o.material || !o.geometry) { o.visible = true; return; }
    var k = o.geometry.uuid + "|" + (Array.isArray(o.material) ? o.material[0].uuid : o.material.uuid) + (o.isInstancedMesh ? "i" : o.isSkinnedMesh ? "s" : "") + (o.castShadow ? "c" : "") + (o.receiveShadow ? "r" : "");
    /* a mesh with children keeps them reachable by staying on; everything else starts hidden */
    if (o.children.length) { o.visible = true; o.frustumCulled = false; return; }
    o.visible = false; if (had[k] || !o.layers.mask) return; had[k] = 1;
    o.frustumCulled = false; if (o.isInstancedMesh && !o.count && o.instanceMatrix.count) o.count = 1;
    LD.list.push(o);
  });
}
function ldRestore() { (LD.keep || []).forEach(function (q) { q[0].visible = q[1]; q[0].frustumCulled = q[2]; if (q[3] >= 0) q[0].count = q[3]; }); LD.keep = null; }
function ldEnd() {
  if (LD.keep) ldRestore(); if (LD.kit) scene.remove(LD.kit);
  ldTo("done", performance.now()); LD.on = false; LD.sT = 0; last = performance.now();
  loadingEl.classList.add("done"); setTimeout(function () { if (!LD.on) loadingEl.hidden = true; }, 380);
}
function frame(now) {
  var rdt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
  if (LD.seen !== LD.n) { var firstLoad = LD.seen < 0; LD.seen = LD.n; if (LD_USE && !LD.on && (firstLoad || (mode !== "none" && !NET.role))) ldStart(firstLoad); } /* a new map: load it in behind the loading screen */
  if (LD.on) { try { ldFrame(now); } catch (e) { console.warn("loading screen: " + (e && e.stack || e)); ldEnd(); } requestAnimationFrame(frame); return; }
  handleKeys(rdt);
  if (mode === "none") {
    cam.yawT += rdt * 0.06;
    /* the menu's dungeon: circle its middle, held in the top half of a phone screen above the menu panel */
    /* portrait: the panel is at the bottom, so pull the target towards the camera; landscape: the panel is on the left, so slide it left and the dungeon shows on the right */
    if (ATTRACT) { var ad = vh > vw ? 6 : 0, as = vh > vw ? 0 : 6; cam.tx = ATTRACT.x + Math.sin(cam.yaw) * ad - Math.cos(cam.yaw) * as; cam.tz = ATTRACT.z + Math.cos(cam.yaw) * ad + Math.sin(cam.yaw) * as; }
  }
  updateTension(rdt);
  var hudVis = mode === "none" ? "hidden" : ""; if (hudEl.style.visibility !== hudVis) hudEl.style.visibility = hudVis;
  if (pcBarEl.style.visibility !== hudVis) pcBarEl.style.visibility = hudVis; /* the PC command bar sits outside #hud, so hide it with the menu too */
  updateCamera(rdt);
  if (NET.role === "guest") netGuestFrame(rdt);
  else if (!paused && !gameOver && (NET.role === "host" || !overlayOpen() || (mode === "none" && !(VW && VW.open)))) { /* the main menu's dungeon lives behind it */ /* a co-op host's menus don't stop the game for the guest */
    var sim = rdt * speed, steps = Math.max(1, Math.ceil(sim / 0.05)), sd = sim / steps;
    NET.inSim = true;
    for (var i = 0; i < steps && !gameOver; i++) simStep(sd);
    NET.inSim = false;
    updateParts(rdt); updateSparks(rdt); updateBeams(rdt); updateFloats(rdt);
  } else updateFloats(0);
  /* the duel shows what either keeper has seen: the drawing below uses the union of both keepers' fog, put back at the end of the frame */
  var exSv = null, visSv = null;
  if (cfg.duel && K && KI === 1 && cfg.fog) {
    exSv = explored; visSv = vis; var e1 = K[2].explored, v1 = K[2].vis;
    if (!duelEx || duelEx.length !== N) { duelEx = new Uint8Array(N); duelVis = new Uint8Array(N); }
    var fogCh = false;
    for (var fi = 0; fi < N; fi++) { var ue = explored[fi] | e1[fi]; if (ue !== duelEx[fi]) { duelEx[fi] = ue; fogCh = true; } duelVis[fi] = vis[fi] | v1[fi]; }
    if (fogCh) wallDirty = floorDirty = decorDirty = true;
    explored = duelEx; vis = duelVis;
  }
  cineTick(rdt);
  rebuildDirty();
  if (NET.role === "host") netHostTick(rdt);
  if (K) { useK(LOCALK); uiFlush(); }
  var t = now / 1000;
  rdtA = rdt; animateWorld(t, rdt);
  updateEntityMeshes(rdt, t);
  updateHover(); infoTick(rdt);
  gfxRender(rdt);
  hudT -= rdt; if (hudT <= 0) { hudT = 0.25; updateHud(); updateCards(); }
  mmT -= rdt; if (mmT <= 0) { mmT = 0.4; drawMinimap(); }
  if (exSv) { explored = exSv; vis = visSv; }
  saveT -= rdt; if (saveT <= 0) { saveT = 15; save(); }
  if (firstFrame) { firstFrame = false; if (!LD_USE) loadingEl.hidden = true; }
  requestAnimationFrame(frame);
}

var booted = false;
function boot(data) {
  if (booted) return; booted = true;
  var resumed = !!(data && data.tiles && load(data));
  if (!resumed) toAttract();
  setTab("rooms"); setDock(true); updateHint();
  resize(); applyOpts();
  loadModels();
  if (!resumed) showScreen("main");
  var auto = ""; try { auto = sessionStorage.getItem(AUTO_KEY) || ""; sessionStorage.removeItem(AUTO_KEY); } catch (e) {}
  if (auto === "showcase") startShowcase();
  else if (auto === "duel") startDuel();
  else if (auto === "skirmish") startSkirmish();
  else if (auto === "newrun") startRun();
  else if (auto === "tutorial") ACTS.tutorial();
  else if (auto === "continue") ACTS.continue();
  else if (auto === "mphost") { try { NET.mode = sessionStorage.getItem("emberdeep-mpmode") || "vs"; } catch (e) {} if (NET.mode === "resume") { NET.mode = "vs"; mpResumeMode(); } netHost(); }
  else if (auto === "multiplayer") showScreen("multiplayer");
  else if (auto === "depth") { run = readJSON(RUN_KEY); if (run) { removeKey(RUN_KEY); beginDepth(); } }
  else if (auto.indexOf("slot:") === 0) ACTS.loadSlot(auto.slice(5));
  if (window.ResizeObserver) new ResizeObserver(resize).observe(viewEl); else window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", function () { if (document.hidden) save(); });
  last = performance.now();
  requestAnimationFrame(frame);
}
window.__ed = { bounceDbg: function () { BNC.t = 0; try { bounceTick(1); return JSON.stringify({ on: BNC.on, cur: Array.prototype.slice.call(BNC.cur, heart.tile * 3, heart.tile * 3 + 3), flames: flameList.length, t: BNC.t }); } catch (e) { return String(e.stack); } }, curNow: function () { return curNow; }, marks: function () { var c = 0; for (var n = 0; n < N; n++) c += mark[n] ? 1 : 0; return c; }, ptest: function () { /* screen points of something to dig, a unit and a floor tile, for the mouse test */
    var o = {}, hx = heart.x, hz = heart.z, seenN = {};
    for (var y = 60; y < vh - 220; y += 12) for (var x = 60; x < vw - 60; x += 12) { if (unitAt([x, y], "mouse", false, 40)) continue; var n = pickTile(x, y); if (n < 0) continue; if (digTarget(n) && seen(n) && !mark[n]) { if (!o.rock) { o.rock = [x, y]; seenN.a = n; } else if (!o.rock2 && n === seenN.a + 1) o.rock2 = [x, y]; } else if (!o.floor && passable(n) && owner[n] === ME && !struct[n]) o.floor = [x, y]; }
    var u = ents.filter(function (e) { return !foreign(e) && !e.held && e.side === CR; })[0], s = u && project(u.x + u.ox, 0.4 * (UT[u.type].scale || 1), u.z + u.oz); if (s) o.unit = [s[0], s[1]]; return o;
  }, ld: function () { return { on: LD.on, stage: LD.stage, p: LD.p, log: LD.log.slice(), files: LD.files, programs: renderer.info.programs.length }; }, handDbg: function () { var ud = VW.obj.userData, out = []; [0, 1].forEach(function (sd) { var b = crBone(ud.inner, ud.type, sd), a = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3(); b.getWorldPosition(a); b.parent.getWorldPosition(p); var r = crHandMid(ud.inner, b, c); out.push(b.name + " bone " + a.toArray().map(function (x) { return x.toFixed(3); }) + " mid " + (r ? c.toArray().map(function (x) { return x.toFixed(3); }) : "none") + " forearm " + a.distanceTo(p).toFixed(3) + " gear " + (ud.gear ? ud.gear.map(function (g) { var q = new THREE.Vector3(); g.o.getWorldPosition(q); return g.it.g + ":" + q.toArray().map(function (x) { return x.toFixed(3); }); }).join(" ") : "")); }); return out.join("\n"); }, vwCam: function (yaw, dist, pitch) { VW.spin = false; VW.yaw = yaw; if (dist) VW.dist = VW.distT = dist; if (pitch !== undefined) VW.pitch = pitch; }, vwObj: function () { return VW.obj; }, gearCfg: function () { return CR_GEAR; }, vwRebuild: function () { vwBuild(); vwPlay(); }, gearDbg: function (ud, side) { var b = crBone(ud.inner, ud.type, side || 0), v = new THREE.Vector3(), out = [ud.type, b && b.name]; if (b) { b.getWorldScale(v); out.push(v.x.toFixed(4)); var p = b; while (p) { out.push(p.name + ":" + p.scale.x.toFixed(3)); p = p.parent; } } return out.join(" "); }, duel: function (terr) { startDuel(terr); return cfg.terrain; }, goldNear: function (who) { /* gold and gem tiles within 12 tiles of a fire: who 1 = player, 2 = rival */
    var f = who === 2 ? (K ? K[2].heart : rheart) : (K ? K[1].heart : heart); if (!f) return null; var g = 0, gm = 0, fx = f.tile % W, fy = (f.tile / W) | 0;
    for (var n = 0; n < N; n++) { var x = n % W, y = (n / W) | 0; if (Math.max(Math.abs(x - fx), Math.abs(y - fy)) > 12) continue; if (tiles[n] === T_GOLD) g++; else if (tiles[n] === T_GEM) gm++; }
    return { gold: g, gems: gm };
  }, heavy: function () { /* the meshes that draw the most triangles, for tuning */
    var o = []; scene.traverse(function (m) { if (!m.isMesh || !m.visible) return; var t = (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, c = m.isInstancedMesh ? m.count : 1; o.push([m.name || m.geometry.type, Math.round(t), c, Math.round(t * c)]); });
    return o.sort(function (a, b) { return b[3] - a[3]; }).slice(0, 15);
  }, cfgOf: function () { return { mode: mode, opp: cfg.opp, vs: !!cfg.vs, bot: !!cfg.bot, skill: cfg.botSkill }; }, over: function () { return gameOver ? (endWin ? "win" : "lose") + " at " + Math.round(elapsed) : ""; }, bot: function () {
    if (!K || !cfg.bot) return "no bot";
    var k0 = KI; useK(2);
    var rc = {}; for (var r = 1; r < ROOMS.length; r++) if (roomTotal[r]) rc[ROOMS[r].name] = roomTotal[r] + (roomCount[r] !== roomTotal[r] ? "(" + roomCount[r] + " live)" : "");
    var o = { gold: totalGold(), cap: goldCap(), mana: Math.round(mana), owned: ownedCount, imps: countSide(IMP), creatures: countSide(CR), portal: owner[portalTile] === ME, rooms: rc,
      research: researchIdx < RESEARCH.length ? RESEARCH[researchIdx].name + " " + Math.round(researchPts) + "/" + RESEARCH[researchIdx].pts : "done", unlocked: Object.keys(unlocked).join(","),
      traps: trapTiles.filter(function (t) { return owner[t] === ME; }).length, wave: BOT && BOT.wave, atkT: BOT && Math.round(BOT.atkT), hp: Math.round(heart.hp), raids: waveNo };
    useK(k0); return o;
  }, rvBp: function () { var a = packBp(); return a ? a.length + ":" + a.reduce(function (h, e) { return (h * 31 + e[0] * 7 + e[1] * 3 + e[2] + e[3] * 11) % 1000000007; }, 7) : "none"; }, saveNow: function () { save(); }, rvPend: function () { var o = []; for (var k in rbp) { var n = +k, b = rbp[k]; if ((b.order || 0) > rv.stage || (b.k !== "F" && b.k !== "D")) continue; if (tiles[n] === T_ROCK || tiles[n] === T_GOLD || (tiles[n] === T_FLOOR && owner[n] !== 3)) o.push([n % W, (n / W) | 0, tiles[n], owner[n], fort[n], b.k, b.order]); } return { stage: rv.stage, gold: Math.round(rv.gold), pend: o.slice(0, 10), n: o.length }; }, rvMap: function () {
    /* text map of the rival's area: # rock, % fortified, . claimed floor, , unclaimed floor, + door, H fire, letters rooms, : planned but not dug */
    if (!rheart) return "no rival";
    var hx = rheart.tile % W, hy = (rheart.tile / W) | 0, L = "", RL = " TDFLRSPWbsGM";
    for (var y = Math.max(0, hy - RV_REACH - 1); y <= Math.min(H - 1, hy + RV_REACH + 1); y++) {
      for (var x = Math.max(0, hx - RV_REACH - 1); x <= Math.min(W - 1, hx + RV_REACH + 1); x++) {
        var n = y * W + x, t = tiles[n], c;
        if (n === rheart.tile) c = "H";
        else if (t === T_FLOOR) c = trap[n] === 3 ? "+" : room[n] ? RL.charAt(room[n]) : owner[n] === 3 ? "." : ",";
        else if (t === T_ROCK || t === T_GOLD) c = fort[n] ? "%" : rbp && rbp[n] && rbp[n].k !== "W" ? ":" : t === T_GOLD ? "$" : "#";
        else c = t === T_WATER ? "~" : t === T_LAVA ? "^" : t === T_BED ? "@" : "?";
        L += c;
      }
      L += "\n";
    }
    return L;
  }, makeUnit: makeUnit, triCount: triCount, creatureModels: function (v) { if (v) { opts.creatures = v; loadCreatureModels(); swapModels(); } return opts.creatures; }, heroModels: function (v) { if (v) { opts.heroes = v; loadHeroModels(); pickHeroModels(); swapModels(); } return opts.heroes; }, loose: function () { var t = 0, c = 0; for (var n = 0; n < N; n++) if (looseGold[n] > 0) { t += looseGold[n]; c++; } return Math.round(t) + " on " + c + " tiles"; }, totalGold: function () { return Math.round(totalGold()); }, rdbg: function () { var a = []; for (var n = 0; n < N; n++) if (rmark[n]) a.push((n % W) + "," + ((n / W) | 0) + ":" + tiles[n] + (fort[n] ? "f" : "")); return { pp: rv && rv.portalPath, marks: a.slice(0, 30), tile441: tiles[3 * W + 44], tile442: tiles[2 * W + 44], own442: owner[2 * W + 44] }; }, rport: function () { return rportalTile >= 0 ? { owner: owner[rportalTile], x: tcx(rportalTile), z: tcz(rportalTile) } : null; }, win: function () { altar.hp = 0; if (rheart) rheart.hp = 0; }, keepPath: function () { var hx = rheart.tile % W, hy = (rheart.tile / W) | 0, gate = (hy - 8) * W + hx; if (cfg.opp !== "rival") gate = hy * W + hx + 8; var g = bfsFrom(gate, function (c) { return adj4(c, rheart.tile); }, 400); var len = 0; while (g >= 0 && bprev[g] >= 0) { len++; g = bprev[g]; } return { gateFloor: tiles[gate] === T_FLOOR, door: trap[gate] === 3, steps: len }; }, abil: function () { return abilUses; }, rv: function () { return rv && { gold: Math.round(rv.gold), terr: rv.terr, atk: Math.round(rv.atkT), hp: Math.round(rheart.hp), x: rheart.x, z: rheart.z, forts: (function () { var a = 0; for (var n = 0; n < N; n++) if (rfort[n]) a++; return a; })(), doors: (function () { var a = 0; for (var n = 0; n < N; n++) if (trap[n] === 3 && owner[n] === 3) a++; return a; })(), lair: (function () { var a = 0, b = 0; for (var n = 0; n < N; n++) if (owner[n] === 3 && room[n] === R_LAIR) { a++; if (complete(n)) b++; } return a + '/' + b; })() }; }, BUILD: BUILD, THREE: THREE, portalFx: function (open) { if (open) { owner[portalTile] = 1; mapDirty = true; } pulsePortal(portalFx); return [tcx(portalTile), tcz(portalTile)]; }, shock: shock, killAltar: function () { altar.hp = 0; }, where: function (k, rx, rz) { if (rx === undefined) { rx = heart.x; rz = heart.z; } if (k === "portal") return [tcx(portalTile), tcz(portalTile)]; if (k === "lava" || k === "water" || k === "gold" || k === "gem") { var tt = { lava: T_LAVA, water: T_WATER, gold: T_GOLD, gem: T_GEM }[k], best = -1, bd = 1e9; for (var n = 0; n < N; n++) if (tiles[n] === tt) { var d = Math.hypot(tcx(n) - rx, tcz(n) - rz); if (d < bd) { bd = d; best = n; } } return best < 0 ? null : [tcx(best), tcz(best)]; } return k === "altar" ? [altar.x, altar.z] : k === "gate" ? [tcx(gateTile), tcz(gateTile)] : [heart.x, heart.z]; }, sc: function () { return Object.keys(SC); },
  shot: function (ax, az, bx, bz) { return clearShot(ax, az, bx, bz); }, xpNeed: xpNeed, projStats: function () { return PSTAT; }, shootAt: function (a, b) { spawnProj(entById[a], entById[b], 1, 0xffffff, 0); }, /* clear line for a projectile; XP per level */
  bits: function () { var c = {}; treasBits.forEach(function (b) { c[b[2]] = (c[b[2]] || 0) + 1; }); return c; }, /* counts of the shared room props, by model */
  pit: function () { return pitStats; }, slots: function () { return BOT && BOT.slots ? BOT.slots.map(function (q) { return [q.key, q.t.length, BOT.types[q.key] || 0]; }) : []; }, pack: function () { return serialize(); }, reload: function () { return load(serialize()); },
  rooms: function () { return compTiles.filter(function (l) { return l.length && room[l[0]]; }).map(function (l) { var x = 0, z = 0; l.forEach(function (t) { x += tcx(t); z += tcz(t); }); return { r: room[l[0]], name: ROOMS[room[l[0]]].name, tiles: l.length, tier: roomTier(l[0]), x: x / l.length, z: z / l.length }; }); },
  gpu: function () { return { ext: !!GT.ext, ms: GT.ms }; },
  chunking: function (on) { CHUNK_ON = !!on; return CHUNK_ON; },
  glowCap: function (v) { GLOW_CAP = v; scene.traverse(function (o) { var m = o.material; if (m && m.customProgramCacheKey && String(m.customProgramCacheKey()).indexOf("glowcap") === 0) m.needsUpdate = true; }); scGlow.needsUpdate = true; return GLOW_CAP; },
  chunks: function () { /* terrain blocks: per source mesh, its instances, its blocks and how many of those the camera sees */
    var fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    return CHUNKED.map(function (m) { var ch = m.userData.chunks.filter(Boolean), inV = ch.filter(function (c) { return c.count && fr.intersectsObject(c); });
      return [m.geometry.type + ":" + (m.material.type || ""), m.count, m.layers.mask, ch.length, ch.reduce(function (a, c) { return a + c.count; }, 0), inV.length]; });
  },
  nanCheck: function () { /* counts NaN / infinite pixels in the scene target (half floats) */
    var rt = GFX.sceneRT, w = rt.width, h = rt.height, buf = new Uint16Array(w * h * 4), bad = 0, big = 0;
    renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf); renderer.setRenderTarget(null);
    for (var i = 0; i < buf.length; i++) { var e = (buf[i] >> 10) & 31; if (e === 31) bad++; else if (e >= 22) big++; }
    return { w: w, h: h, samples: rt.samples, nanOrInf: bad, over64: big };
  },
  hold: function (on) { GFX.hold = !!on; }, draw: function (n) { for (var i = 0; i < (n || 1); i++) { GFX.once = true; gfxRender(1 / 60); } var ri = renderer.info.render; return { calls: ri.calls, tris: ri.triangles }; },
  gfx: function (q, set) { if (q) { if (PC_PRESETS[q]) { opts.pcp = q; opts.pc = Object.assign({}, PC_PRESETS[q]); } if (set) { opts.pcp = "custom"; Object.assign(opts.pc, set); } saveOpts(); applyOpts(); } GFX.once = true; gfxRender(1 / 60); var ri = renderer.info.render; return { preset: opts.pcp, pc: opts.pc, ratio: renderer.getPixelRatio(), passes: Object.keys(GFX.passes), calls: ri.calls, tris: ri.triangles, programs: renderer.info.programs.length, shadows: renderer.shadowMap.enabled }; }, nests: function () { return Object.keys(nests).length; }, buildNest: buildNest,
  run: function (sec) { var steps = Math.round(sec / 0.05); for (var i = 0; i < steps && !gameOver; i++) simStep(0.05); },
  markRect: function (x0, y0, x1, y1) { for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) if (impDiggable(tiles[idx(x, y)])) mark[idx(x, y)] = 1; wallDirty = true; },
  buildRect: function (r, x0, y0, x1, y1) { var c = 0; for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) { var n = idx(x, y); if (tiles[n] === T_FLOOR && owner[n] === 1 && !room[n] && !struct[n] && spendGold(ROOMS[r].cost)) { room[n] = r; c++; } } mapDirty = true; recount(); return c; },
  cast: function (id, x, y) { mana = 9999; castSpell(id, idx(x, y)); },
  state: function () {
    var c = {}; ents.forEach(function (e) { c[e.type] = (c[e.type] || 0) + 1; });
    return { size: W + "x" + H, t: Math.round(elapsed), gold: totalGold(), mana: Math.round(mana), owned: ownedCount, rooms: roomCount.slice(1), heart: Math.round(heart.hp), altar: Math.round(altar.hp), wave: waveNo, raidT: Math.round(raidT), research: researchIdx + ":" + Math.round(researchPts), units: c, portal: owner[portalTile] === 1, over: gameOver };
  },
  trapAt: function (k, x, y) { var t0 = tool; tool = "trap:" + k; paint.warned = false; placeTrap(idx(x, y), k, true); tool = t0; return trap[idx(x, y)]; },
  bridge: function (r, x, y) { paint.warned = false; buildTile(idx(x, y), r, true); recount(); return { t: tiles[idx(x, y)], r: room[idx(x, y)], o: owner[idx(x, y)] }; },
  audio: function () { return { state: AU.ctx && AU.ctx.state, played: Object.keys(AU.last), tension: Math.round(AU.tension * 100) / 100 }; },
  possess: function (id) { startPossess(entById[id]); return !!possessed; }, keys: function (k, v) { keys[k] = v; }, attack: function () { pAttack = true; },
  spawn: function (t, x, z) { return spawnUnit(t, x, z, 1).id; },
  versus: function (sd) { startVersus(sd || 1234); }, keeper: function (k) { if (K) useK(k); return { KI: KI, ME: ME, gold: totalGold(), mana: Math.round(mana), owned: ownedCount, rooms: roomCount.slice(1), heart: heart && Math.round(heart.hp), held: held.length, research: researchIdx }; },
  net: function () { return { role: NET.role, code: NET.code, status: NET.status, ents: ents.length, held: held.length, gheld: NET.gheld.length, open: !!(NET.conn && NET.conn.open) }; }, /* co-op tests */
  applyTile: function (x, y) { paint.warned = false; applyTile(idx(x, y), true); }, endPaint: function () { paint.on = true; endPaint(); }, pickUp: function (e) { return pickUp(e); }, dropAt: function (x, y) { return dropAt(idx(x, y)); }, castAt: function (id, x, y) { castSpell(id, idx(x, y)); },
  rich: function () { HEART_STORE = 1e7; heartGold = 1e7; },
  log: function () { return msgLog.map(function (m) { return m.msg; }); }, save: function () { save(); }, mpSaved: function () { var d = readJSON(MP_KEY); return d ? { net: d.net, vs: !!d.cfg.vs, t: Math.round(d.elapsed), k2: d.k2 && { gold: d.k2.heartGold, hp: Math.round(d.k2.heartHp) }, ents: d.ents.length } : null; },
  unlockAll: function () { RESEARCH.forEach(function (r) { unlocked[r.id] = true; }); researchIdx = RESEARCH.length; },
  rock: function (x, y) { var n = idx(x, y); if (struct[n]) return; tiles[n] = T_ROCK; owner[n] = 0; room[n] = 0; mapDirty = wallDirty = floorDirty = decorDirty = true; recount(); }, /* turns a tile back into rock (for tests) */
  paint: function (x0, y0, x1, y1, r) { for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) { var n = idx(x, y); if (struct[n] || tiles[n] === T_BED) continue; tiles[n] = T_FLOOR; owner[n] = 1; room[n] = r || 0; explored[n] = 1; } mapDirty = wallDirty = floorDirty = decorDirty = true; recount(); },
  tile: function (x, y) { var n = idx(x, y); return { t: tiles[n], o: owner[n], r: room[n], s: struct[n], m: mark[n] }; },
  giveGold: function (a) { return addGoldAny(a); },
  setRaid: function (t) { raidT = t; },
  ents: function () { return ents; }, tool: function () { return tool; }, camOf: function () { return { tx: cam.tx, tz: cam.tz, dist: cam.dist, distT: cam.distT, pitch: cam.pitch }; },
  propDetail: function (k, sc) { if (k != null) PROP_DET.k = k; if (sc != null) PROP_DET.scale = sc; PROP_DET.mats.forEach(function (m) { m.needsUpdate = true; }); return PROP_DET.mats.length; },
  cpFlames: function () { return CPF; },
  probe: function (px, py) { /* what is drawn at a screen pixel: object name, material type and colour */
    var rc = new THREE.Raycaster(), v = new THREE.Vector2(px / innerWidth * 2 - 1, -py / innerHeight * 2 + 1); rc.setFromCamera(v, camera);
    return rc.intersectObjects(scene.children, true).slice(0, 4).map(function (h) { var m = h.object.material; return { name: h.object.name, parent: h.object.parent && h.object.parent.name, type: m && m.type, col: m && m.color && m.color.getHexString(), vc: !!(m && m.vertexColors), d: +h.distance.toFixed(2), glowcap: !!(m && m.customProgramCacheKey && String(m.customProgramCacheKey()).indexOf("glowcap") === 0), layer: h.object.layers.mask }; });
  },
  info: function (e, n) { if (e || n >= 0) openInfo(e || null, e ? -1 : n); return { open: !infoEl.hidden, e: INFO.e && INFO.e.type, n: INFO.n, follow: INFO.follow && INFO.follow.type, drag: drag && drag.kind, tool: tool }; },
  heart: function () { return heart; }, fortAll: function () { var c = 0; for (var n = 0; n < N; n++) { if (tiles[n] !== T_ROCK && tiles[n] !== T_GOLD) continue; var x = n % W, y = (n / W) | 0; if (DIRS.some(function (d) { var m = (y + d[1]) * W + x + d[0]; return inb(x + d[0], y + d[1]) && tiles[m] === T_FLOOR; })) { fort[n] = 1; c++; } } wallDirty = true; return c; },
  win: function () { endGame(true); }, lose: function () { heart.hp = 0; }, mode: function () { return { mode: mode, run: run, cfg: cfg, meta: meta, screen: screenName }; }, acts: ACTS,
  pick: pickTile, project: project, setTool: setTool, focus: function (x, z, d) { focusOn(x, z); cam.dist = cam.distT = d || 12; }, unlockAll: function () { RESEARCH.forEach(function (r) { unlocked[r.id] = 1; }); researchIdx = RESEARCH.length; buildStrip(); }
};
try { if (window.claude && window.claude.hot && window.claude.hot.snapshot) window.claude.hot.snapshot(serialize); } catch (e) {}
try {
  if (window.claude && window.claude.hot && window.claude.hot.ready) window.claude.hot.ready(boot);
  else boot(window.claude && window.claude.hot ? window.claude.hot.data : null);
} catch (e) { boot(null); }
})();
