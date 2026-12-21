const { NodeIO } = require('@gltf-transform/core'); const { ALL_EXTENSIONS } = require('@gltf-transform/extensions');
const { mergeDocuments, prune, dedup } = require('@gltf-transform/functions');
(async () => {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS); const [out, ...ks] = process.argv.slice(2); let base = null;
  for (const k of ks) {
    const d = await io.read('pk/' + k + '.glb'), r = d.getRoot();
    r.listNodes().forEach(n => { if (n.getMesh()) { n.setName(k); n.getMesh().setName(k); } });
    r.listMaterials().forEach(m => m.setName(k));
    if (!base) base = d; else { const map = mergeDocuments(base, d); const s2 = map.get(d.getRoot().listScenes()[0]); s2.listChildren().forEach(c => { s2.removeChild(c); base.getRoot().listScenes()[0].addChild(c); }); s2.dispose(); }
  }
  const b0 = base.getRoot().listBuffers()[0]; base.getRoot().listAccessors().forEach(a => a.setBuffer(b0)); base.getRoot().listBuffers().forEach(b => { if (b !== b0) b.dispose(); });
  await base.transform(prune(), dedup()); await io.write(out, base);
})();
