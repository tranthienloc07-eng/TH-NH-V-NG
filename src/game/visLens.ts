import * as THREE from 'three';
import type { GraphicsQualityTier } from './types';

export type VisualTier = GraphicsQualityTier | 'ultra';
export const LENS = {
  planningFov: 34, viewingFov: 29, nearCut: 16, fullEffect: 36,
  low:    { blur: 0, ao: 0 },
  medium: { blur: 0, ao: 0 },
  high:   { blur: 0.68, ao: 0.34 },
  ultra:  { blur: 1, ao: 0.48 },
} as const;

export function lensSettings(tier: VisualTier, viewing: boolean, heatmap: boolean,
  inspecting: boolean, distance: number, supported: boolean) {
  const active = viewing && !heatmap && inspecting;
  const fade = active && supported
    ? THREE.MathUtils.smoothstep(distance, LENS.nearCut, LENS.fullEffect) : 0;
  return {
    fov: active ? LENS.viewingFov : LENS.planningFov,
    blur: LENS[tier].blur * fade,
    ao: LENS[tier].ao * fade,
  };
}

const vertexShader = `
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }`;
const blurShader = `
  varying vec2 vUv;
  uniform sampler2D imageMap;
  uniform vec2 axis;
  void main(){
    vec3 c = texture2D(imageMap, vUv).rgb * 0.227027;
    c += (texture2D(imageMap,vUv+axis*1.384615).rgb +
          texture2D(imageMap,vUv-axis*1.384615).rgb) * 0.316216;
    c += (texture2D(imageMap,vUv+axis*3.230769).rgb +
          texture2D(imageMap,vUv-axis*3.230769).rgb) * 0.070270;
    gl_FragColor = vec4(c,1.);
  }`;

// Linear camera depth, in world units. Opposite taps cancel first-order
// slope on flat streets. Reject deep discontinuities to limit halos.
const compositeShader = `
  varying vec2 vUv;
  uniform sampler2D sharpMap, softMap, zMap;
  uniform vec2 clipPlanes, texel;
  uniform float focusDistance, strength, obscurance;
  float viewZ(vec2 at){
    float z = texture2D(zMap, at).r;
    return clipPlanes.x*clipPlanes.y / mix(clipPlanes.y,clipPlanes.x,z);
  }
  float horizon(vec2 offset, float z){
    float a = z - viewZ(vUv+offset);
    float b = z - viewZ(vUv-offset);
    return smoothstep(.025,.32,a+b) * (1.-smoothstep(.75,2.4,max(abs(a),abs(b))));
  }
  void main(){
    float z = viewZ(vUv);
    float radius = clamp(200. / max(z,1.), 2., 8.);
    vec2 stepUV = texel * radius;
    float ao = horizon(vec2(stepUV.x,0.),z) + horizon(vec2(0.,stepUV.y),z)
             + horizon(stepUV*.6,z) + horizon(stepUV*vec2(-.6,.6),z);
    float edge = abs(vUv.y-.5);
    float defocus = abs(z-focusDistance)/max(focusDistance,1.);
    float blend = strength * smoothstep(.10,.42,defocus+edge*.16)
                 * smoothstep(.04,.29,edge+defocus*.18);
    vec3 rgb = mix(texture2D(sharpMap,vUv).rgb,texture2D(softMap,vUv).rgb,blend);
    rgb *= 1.-obscurance*.25*ao*(1.-blend);
    gl_FragColor = vec4(rgb,1.);
    #include <tonemapping_fragment>
    float luma = dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722));
    vec3 graded = mix(vec3(luma),gl_FragColor.rgb,1.045);
    graded *= mix(vec3(.975,1.,1.035),vec3(1.035,1.,.96),luma);
    gl_FragColor.rgb = clamp((graded-.18)*1.025+.18,0.,1.);
    #include <colorspace_fragment>
  }`;

export function lensDimensions(w:number, h:number) {
  // Bound the offscreen working set on high-DPI displays.
  const scale = Math.min(1, 2560/Math.max(w,h), Math.sqrt(3600000/Math.max(1,w*h)));
  const width = Math.max(1, Math.round(w*scale));
  const height = Math.max(1, Math.round(h*scale));
  return { width, height, halfW: Math.ceil(width/2), halfH: Math.ceil(height/2) };
}

export class MiniatureLens {
  private color = new THREE.WebGLRenderTarget(1,1,{
    type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(1,1),
  });
  private x = new THREE.WebGLRenderTarget(1,1,{type: THREE.HalfFloatType,depthBuffer:false});
  private y = this.x.clone();
  private blur = new THREE.ShaderMaterial({
    uniforms: { imageMap:{value:this.color.texture}, axis:{value:new THREE.Vector2()} },
    vertexShader, fragmentShader: blurShader, depthTest:false, depthWrite:false, toneMapped:false,
  });
  private composite = new THREE.ShaderMaterial({
    uniforms: {
      sharpMap:{value:this.color.texture},softMap:{value:this.y.texture},
      zMap:{value:this.color.depthTexture},clipPlanes:{value:new THREE.Vector2()},
      texel:{value:new THREE.Vector2()}, focusDistance:{value:0}, strength:{value:0}, obscurance:{value:0},
    },
    vertexShader, fragmentShader: compositeShader, depthTest:false,depthWrite:false,
  });
  private plane = new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.blur);
  private ortho = new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  private size = new THREE.Vector2();
  constructor(){ this.plane.frustumCulled=false; }

  render(renderer:THREE.WebGLRenderer, scene:THREE.Scene, camera:THREE.PerspectiveCamera,
    distance:number, settings: ReturnType<typeof lensSettings>) {
    renderer.getDrawingBufferSize(this.size);
    const {width,height,halfW,halfH} = lensDimensions(this.size.x,this.size.y);
    this.color.setSize(width,height);
    this.x.setSize(halfW,halfH);
    this.y.setSize(halfW,halfH);
    const prev = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(this.color);
      renderer.render(scene,camera);
      this.plane.material=this.blur;
      const u=this.blur.uniforms;
      u.imageMap.value=this.color.texture;
      u.axis.value.set(1.35/halfW,0);
      renderer.setRenderTarget(this.x);
      renderer.render(this.plane,this.ortho);
      u.imageMap.value=this.x.texture;
      u.axis.value.set(0,1.35/halfH);
      renderer.setRenderTarget(this.y);
      renderer.render(this.plane,this.ortho);
      this.plane.material=this.composite;
      const c=this.composite.uniforms;
      c.clipPlanes.value.set(camera.near,camera.far);
      c.texel.value.set(1/width,1/height);
      c.focusDistance.value=distance;
      c.strength.value=settings.blur;
      c.obscurance.value=settings.ao;
      renderer.setRenderTarget(prev);
      renderer.render(this.plane,this.ortho);
    } finally { renderer.setRenderTarget(prev); }
  }
  dispose(){
    this.color.dispose();
    this.x.dispose();
    this.y.dispose();
    this.blur.dispose();
    this.composite.dispose();
    this.plane.geometry.dispose();
  }
}
