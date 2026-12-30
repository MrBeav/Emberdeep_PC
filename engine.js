/* Emberdeep PC: loads current Three.js (ES modules, vendored in lib/three) and hands the
   game the global THREE it was written against, then starts game.js.
   Everything the game needs from the addons is put on THREE under its old name. */
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import * as BufferGeometryUtils from "three/addons/utils/BufferGeometryUtils.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";

const THREE = Object.assign({}, T, {
  GLTFLoader, SkeletonUtils, BufferGeometryUtils,
  EffectComposer, RenderPass, ShaderPass, UnrealBloomPass, OutputPass, GTAOPass, SMAAPass,
  REVISION_PC: T.REVISION
});

/* The game's colours, textures and lights were all tuned for r128's "legacy" pipeline: colours
   used as written, linear output, and r128 light units. Keep that colour pipeline (the new
   rendering is layered on top in game.js), so every authored colour still reads the same. */
T.ColorManagement.enabled = false;

/* r128 texture.encoding -> colorSpace. GLTFLoader marks colour maps sRGB; the game sets most of
   them back to linear through .encoding, exactly as it did on r128. */
THREE.LinearEncoding = 3000; THREE.sRGBEncoding = 3001;
Object.defineProperty(T.Texture.prototype, "encoding", {
  get() { return this.colorSpace === T.SRGBColorSpace ? 3001 : 3000; },
  set(v) { this.colorSpace = v === 3001 ? T.SRGBColorSpace : T.NoColorSpace; },
  configurable: true
});

/* r128's point and spot light falloff (pow(1 - d / cutoff, decay)), which every light in the
   game was tuned to. Physical inverse-square falloff with these ranges went black a tile out. */
/* Near-field softening: under per-pixel light a surface touching a candle or torch got its full strength and burned to
   white; r128 lit only vertices, which rarely sat that close. Half strength at 0.22 tiles, 95% at a tile. */
const NEAR = /[?&]nocap/.test(location.search) ? "" : " * ( lightDistance * lightDistance / ( lightDistance * lightDistance + 0.0484 ) )";
const LP = T.ShaderChunk.lights_pars_begin;
const legacyAtt = "float getDistanceAttenuation( const in float lightDistance, const in float cutoffDistance, const in float decayExponent ) {\n" +
  "\tif ( cutoffDistance > 0.0 && decayExponent > 0.0 ) return pow( saturate( - lightDistance / cutoffDistance + 1.0 ), decayExponent )" + NEAR + ";\n\treturn 1.0;\n}";
const re = /float getDistanceAttenuation\([\s\S]*?\n\}/;
if (re.test(LP)) T.ShaderChunk.lights_pars_begin = LP.replace(re, legacyAtt);
else console.warn("Emberdeep PC: light falloff chunk not found; lights will use physical falloff");
/* r128's legacy light units: every light's irradiance was multiplied by PI. Without this the
   whole dungeon draws about three times darker than the intensities it was tuned with. */
const LU = [
  ["vec3 irradiance = ambientLightColor;", "vec3 irradiance = ambientLightColor * PI;"],
  ["light.color = directionalLight.color;", "light.color = directionalLight.color * PI;"],
  ["light.color = pointLight.color;", "light.color = pointLight.color * PI;"],
  ["light.color = spotLight.color * spotAttenuation;", "light.color = spotLight.color * spotAttenuation * PI;"],
  ["vec3 irradiance = mix( hemiLight.groundColor, hemiLight.skyColor, hemiDiffuseWeight );", "vec3 irradiance = mix( hemiLight.groundColor, hemiLight.skyColor, hemiDiffuseWeight ) * PI;"]
];
let lp = T.ShaderChunk.lights_pars_begin;
LU.forEach(([a, b]) => { if (lp.indexOf(a) < 0) console.warn("Emberdeep PC: light unit patch missing: " + a); lp = lp.replace(a, b); });
T.ShaderChunk.lights_pars_begin = lp;

/* Albedo cap: few real surfaces reflect more than about 80% of light, and the game's pale colours (paper, wax,
   sandstone, bone) were picked for r128's dimmer vertex lighting. Under per-pixel light they burned to white next to
   candles, so every lit (Standard) surface's colour is held to a brightness of 0.8, keeping its hue. Unlit materials
   are untouched. */
if (!/[?&]nocap/.test(location.search)) T.ShaderChunk.color_fragment += "\n#ifdef STANDARD\n{ float aL = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)); diffuseColor.rgb *= min(1.0, 0.8 / max(aL, 1e-4)); }\n#endif\n";

/* PC: every material the game asks for as Lambert is a physically based MeshStandardMaterial
   (per-pixel light, specular, and room for normal and roughness maps). Rough and non-metal by
   default, so matte surfaces read as they did; game.js gives chosen surfaces gloss, metal and relief. */
class PCLitMaterial extends T.MeshStandardMaterial {
  constructor(p) {
    super();
    this.roughness = 0.92; this.metalness = 0;
    this.isPCLit = true;
    if (p) {
      const q = Object.assign({}, p);
      delete q.combine; delete q.reflectivity; delete q.refractionRatio; delete q.skinning; delete q.morphTargets;
      this.setValues(q);
    }
  }
}
/* Bounced light: a map of the dungeon (one texel a tile, game.js bounceTick fills it) with the light that has spread from
   fires, torches and lava over the open floor. Each lit surface reads it at its own place, a little way out along its
   normal, so walls take the light of the floor in front of them. The uniforms clone to themselves, so all materials share them. */
const bTex = new T.DataTexture(new Uint16Array(4), 1, 1, T.RGBAFormat, T.HalfFloatType), bK = new T.Vector3(1, 1, 0);
bTex.minFilter = bTex.magFilter = T.LinearFilter; bTex.needsUpdate = true; bTex.clone = function () { return this; }; bK.clone = function () { return this; };
THREE.BOUNCE = { tex: bTex, k: bK };
["standard", "physical"].forEach((n) => { T.ShaderLib[n].uniforms.bounceMap = { value: bTex }; T.ShaderLib[n].uniforms.bounceK = { value: bK }; });
T.ShaderChunk.lights_physical_pars_fragment = "uniform sampler2D bounceMap; uniform vec3 bounceK;\n" + T.ShaderChunk.lights_physical_pars_fragment;
T.ShaderChunk.lights_fragment_maps = `#if defined( STANDARD ) && defined( RE_IndirectDiffuse )
{ vec3 bP = ((vec4(geometryPosition, 1.0) - viewMatrix[3]) * viewMatrix).xyz, bN = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
  irradiance += texture2D(bounceMap, (bP.xz + bN.xz * 0.55) * bounceK.xy).rgb * bounceK.z * (1.0 - smoothstep(1.0, 1.5, bP.y)) * (0.8 - 0.2 * bN.y); }
#endif
` + T.ShaderChunk.lights_fragment_maps;

THREE.MeshLambertMaterial = PCLitMaterial;
THREE.MeshLambertMaterialOrig = T.MeshLambertMaterial;

window.THREE = THREE;
const s = document.createElement("script");
/* a fresh address every load, so an update shows at once instead of after the browser cache runs out */
s.src = "game.js?t=" + Date.now();
s.onerror = () => { const l = document.getElementById("loading"); if (l) { l.textContent = "The game script didn't load."; l.classList.add("err"); } };
document.body.appendChild(s);
