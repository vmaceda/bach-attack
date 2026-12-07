// Post chain: HDR render (4× MSAA) → GTAO ambient occlusion → soft bloom → colour grade (warm summer split-tone,
// contrast, saturation, vignette, fine grain) → OutputPass (AgX tonemap + sRGB).
// Quality: ?q=low|med|high (default high). An auto-governor drops AO, then resolution, if frames run slow.
import { WebGLRenderTarget, HalfFloatType, Vector2 } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVignette: { value: 0.24 }, uSat: { value: 1.34 }, uContrast: { value: 1.16 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uVignette, uSat, uContrast; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float mx = max(col.r, max(col.g, col.b)), mn = min(col.r, min(col.g, col.b));
      float vib = mix(uSat, 1.0 + (uSat - 1.0) * 0.45, clamp(mx - mn, 0.0, 1.0));
      col = mix(vec3(l), col, vib);                                   // selective anime vibrance
      col = mix(col, col * vec3(1.07, 1.03, 0.92), smoothstep(0.22, 1.45, l)); // crisp sunlit highlights
      col = mix(col, col * vec3(0.88, 0.96, 1.12), 1.0 - smoothstep(0.0, 0.28, l)); // clean cool-blue anime shadows
      col = pow(max(col, 0.0) / 0.5, vec3(uContrast)) * 0.5;           // punchy contrast around mid-grey
      vec2 d = vUv - 0.5; col *= 1.0 - uVignette * dot(d, d) * 2.2;     // light lens vignette
      col += (h(vUv * 1000.0 + uTime) - 0.5) * 0.006 * (0.4 + l);       // fine film grain
      gl_FragColor = vec4(col, c.a);
    }`,
};

export function createPost(renderer, scene, camera, params) {
  const isMobile = typeof window !== 'undefined' && (navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches);
  const tier = params.get('q') || (isMobile ? 'med' : 'high');
  if (tier === 'low') return { render: () => renderer.render(scene, camera), resize() {}, update() {}, tier, ao: false };
  const size = renderer.getDrawingBufferSize(new Vector2());
  const rt = new WebGLRenderTarget(size.x, size.y, { type: HalfFloatType, samples: isMobile ? 0 : 2 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  let gtao = null;
  if (tier === 'high') {
    gtao = new GTAOPass(scene, camera, size.x, size.y);
    gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 8 });
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 8 });
    gtao.blendIntensity = 0.9;
    composer.addPass(gtao);
  }
  const bloom = new UnrealBloomPass(new Vector2(size.x, size.y), 0.28, 0.55, 0.86);
  composer.addPass(bloom);
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  composer.addPass(new OutputPass());

  // auto-governor: if the average frame is slow for ~0.6 s, drop AO -> pixel ratio -> bloom -> 0.8x res
  let acc = 0, frames = 0, stage = 0;
  function update(dt) {
    grade.uniforms.uTime.value = (grade.uniforms.uTime.value + dt * 60) % 1000;
    acc += dt; frames++;
    if (acc > 0.6) {
      const avg = acc / frames; acc = 0; frames = 0;
      if (avg > 1 / 50 && stage === 0 && gtao) { gtao.enabled = false; stage = 1; }
      else if (avg > 1 / 45 && stage <= 1 && renderer.getPixelRatio() > 1) { renderer.setPixelRatio(1); resize(); stage = 2; }
      else if (avg > 1 / 38 && stage <= 2 && bloom.enabled) { bloom.enabled = false; stage = 3; }
      else if (avg > 1 / 30 && stage <= 3 && renderer.getPixelRatio() > 0.8) { renderer.setPixelRatio(0.8); resize(); stage = 4; }
    }
  }
  function resize() {
    const s = renderer.getDrawingBufferSize(new Vector2());
    composer.setSize(s.x / renderer.getPixelRatio(), s.y / renderer.getPixelRatio());
    composer.setPixelRatio(renderer.getPixelRatio());
  }
  window.addEventListener('resize', () => setTimeout(resize, 0));
  return { render: () => composer.render(), resize, update, tier, get ao() { return !!(gtao && gtao.enabled); } };
}
