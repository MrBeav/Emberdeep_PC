const {NodeIO}=require('@gltf-transform/core');const {ALL_EXTENSIONS}=require('@gltf-transform/extensions');
const {textureCompress,resample,prune,dedup}=require('@gltf-transform/functions');const sharp=require('sharp');
(async()=>{const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);const [i,o]=process.argv.slice(2);const d=await io.read(i);
 for(const m of d.getRoot().listMaterials()){m.setNormalTexture(null);m.setMetallicRoughnessTexture(null);m.setOcclusionTexture(null);m.setEmissiveTexture(null);m.setMetallicFactor(0);m.setRoughnessFactor(0.85);}
 await d.transform(prune(),dedup(),resample(),textureCompress({encoder:sharp,targetFormat:'jpeg',resize:[1024,1024],quality:82}));
 await io.write(o,d);})();
