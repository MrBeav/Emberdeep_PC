// Emberdeep PC: keeps every map of a Meshy model. node tools/rig/meshy_pack_pc.js in.glb out.glb [colour size] [normal size]
// Colour and normal 2048, roughness/metal 1024, all JPEG. (meshy_pack.js is the phone version: one 1024 colour map.)
const {NodeIO}=require('@gltf-transform/core');const {ALL_EXTENSIONS}=require('@gltf-transform/extensions');
const {textureCompress,resample,prune,dedup}=require('@gltf-transform/functions');const sharp=require('sharp');
(async()=>{const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);const [i,o,c,n]=process.argv.slice(2);const d=await io.read(i);
 const C=+c||2048,N=+n||2048,sz=(slots,s,q)=>textureCompress({encoder:sharp,targetFormat:'jpeg',slots,resize:[s,s],quality:q});
 await d.transform(prune(),dedup(),resample(),sz(/^baseColorTexture$/,C,88),sz(/^normalTexture$/,N,88),sz(/^(metallicRoughnessTexture|occlusionTexture)$/,1024,85));
 await io.write(o,d);})();
