/* Pull the held gear (books, mug, weapons) out of the CC0 KayKit character GLBs into one small file:
   node tools/rig/gear_extract.js assets/models/chars assets/models/props/creature_gear.glb
   Each item is baked relative to its hand slot, so in the game its origin is the grip. Needs @gltf-transform/core,
   extensions and functions (v4). */
const { NodeIO } = require('@gltf-transform/core');
const { ALL_EXTENSIONS } = require('@gltf-transform/extensions');
const { mergeDocuments, transformMesh, prune, dedup } = require('@gltf-transform/functions');
const path = require('path');
const PICK = { Mage: ["Spellbook_open", "Spellbook", "1H_Wand", "2H_Staff"], Barbarian: ["Mug", "1H_Axe", "2H_Axe"], Knight: ["1H_Sword", "Round_Shield"], Rogue: ["Knife", "1H_Crossbow"] };
(async () => {
  const [dir, out] = process.argv.slice(2);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  let base = null;
  for (const f of Object.keys(PICK)) {
    const d = await io.read(path.join(dir, f + ".glb")), r = d.getRoot(), scene = r.listScenes()[0];
    const keep = r.listNodes().filter(n => PICK[f].includes(n.getName()));
    keep.forEach(n => {
      transformMesh(n.getMesh(), n.getMatrix());
      n.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]);
      r.listNodes().forEach(p => { if (p.listChildren().includes(n)) p.removeChild(n); });
      scene.listChildren().forEach(c => scene.removeChild(c));
    });
    r.listNodes().forEach(n => { if (!keep.includes(n)) n.dispose(); });
    r.listSkins().forEach(s => s.dispose()); r.listAnimations().forEach(a => { a.listChannels().forEach(c => c.dispose()); a.listSamplers().forEach(s => { s.getInput() && s.getInput().dispose(); s.getOutput() && s.getOutput().dispose(); s.dispose(); }); a.dispose(); });
    keep.forEach(n => scene.addChild(n));
    await d.transform(prune());
    if (!base) base = d; else { const map = mergeDocuments(base, d); const s2 = map.get(d.getRoot().listScenes()[0]); s2.listChildren().forEach(c => { s2.removeChild(c); base.getRoot().listScenes()[0].addChild(c); }); s2.dispose(); }
  }
  const buf0 = base.getRoot().listBuffers()[0];
  base.getRoot().listAccessors().forEach(a => a.setBuffer(buf0));
  base.getRoot().listBuffers().forEach(b => { if (b !== buf0) b.dispose(); });
  await base.transform(prune(), dedup());
  await io.write(out, base);
})();
