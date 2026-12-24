// Buhar, sıçrama, tereyağı parçası, kaşık ve bıçak
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GURULTU } from './glsl.js';

export function buharYap() {
  const n = 26, g = new THREE.InstancedBufferGeometry(); const p = new THREE.PlaneGeometry(1, 1); g.index = p.index; g.setAttribute('position', p.attributes.position); g.setAttribute('uv', p.attributes.uv);
  const t = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const a = i * 2.399963, r = .35 + .5 * ((i * .618) % 1); t.set([Math.cos(a) * r * 1.15, Math.sin(a) * r * .8, (i * .754877) % 1, (i * .569841) % 1], i * 4); } g.setAttribute('tohum', new THREE.InstancedBufferAttribute(t, 4)); g.instanceCount = n;
  const u = { uZ: { value: 0 }, uG: { value: 0 }, uYer: { value: new THREE.Vector3() }, uBoy: { value: 1 } };
  const m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 tohum; uniform float uZ,uBoy; uniform vec3 uYer; varying vec2 vU; varying float vA,vS; void main(){ float h=.16+.10*tohum.w; float o=fract(tohum.z+uZ*h); vU=uv; vS=tohum.w*31.; vA=smoothstep(0.,.18,o)*pow(1.-o,1.7);
      vec3 c=uYer+vec3(tohum.x*(1.-.25*o),.05+o*1.7*uBoy,tohum.y*(1.-.25*o)); c.x+=.16*sin(o*4.+tohum.w*20.+uZ*.35)+o*o*.22; vec4 v=viewMatrix*vec4(c,1.); float s=mix(.32,1.15,o); float a=tohum.w*6.+o*1.2; vec2 q=position.xy; q=mat2(cos(a),-sin(a),sin(a),cos(a))*q; v.xy+=q*s*vec2(.8,1.15); gl_Position=projectionMatrix*v; }`,
    fragmentShader: `uniform float uZ,uG; varying vec2 vU; varying float vA,vS; ${GURULTU} void main(){ vec2 p=vU-.5; float d=length(p)*2.; float k=f3(vec3(p*3.6+vS,uZ*.22+vS)); float a=(1.-smoothstep(.15,1.,d+(k-.5)*.9))*smoothstep(.34,.80,k)*vA*uG; gl_FragColor=vec4(vec3(.93,.95,.95),a*.78);
#include <tonemapping_fragment>

#include <colorspace_fragment>
}` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 5; o.u = u; return o;
}
export function sicramaYap() {
  const n = 46, g = new THREE.BufferGeometry(), t = new Float32Array(n * 4), pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) { t.set([(i * .61803) % 1, (i * .75488) % 1, (i * .56984) % 1, (i * .3247) % 1], i * 4); } g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('t', new THREE.BufferAttribute(t, 4));
  const u = { uZ: { value: 0 }, uG: { value: 0 }, uP: { value: 1 } };
  const m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 t; uniform float uZ,uG,uP; varying float vA; float r(float x){return fract(sin(x*91.7)*4375.5);} void main(){ float per=.45+.5*t.w; float f=uZ/per+t.x; float k=floor(f),o=fract(f); float a=r(k+t.y*50.)*6.283; vec2 b=vec2(cos(a)*.92,sin(a)*.60); float hiz=.25+.7*r(k*1.3+t.z*20.); vec3 p=vec3(b.x*(1.+.35*o*hiz),.03+4.*o*(1.-o)*.26*hiz,b.y*(1.+.35*o*hiz)); vA=step(r(k*2.1+t.w*9.),uG); vec4 v=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; gl_PointSize=uP*(2.2+2.*t.z)*8./-v.z; }`,
    fragmentShader: `varying float vA; void main(){ float d=length(gl_PointCoord-.5); if(d>.5||vA<.5) discard; gl_FragColor=vec4(vec3(.95,.80,.52)*(1.2-d),.75);
#include <colorspace_fragment>
}` });
  const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 4; o.u = u; return o;
}
export function tereyagiYap() {
  const m = new THREE.Mesh(new RoundedBoxGeometry(.40, .20, .30, 5, .035), new THREE.MeshPhysicalMaterial({ color: 0xf2cf6b, roughness: .38, clearcoat: .5, clearcoatRoughness: .25, sheen: .3 })); m.castShadow = m.receiveShadow = true; m.visible = false; return m;
}
export function kasikYap() {
  const g = new THREE.Group(), celik = new THREE.MeshStandardMaterial({ color: 0xd4d6d3, roughness: .2, metalness: 1, side: THREE.DoubleSide });
  const kase = new THREE.Mesh(new THREE.SphereGeometry(.27, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), celik); kase.scale.set(1.2, .42, .85);
  const yag = new THREE.Mesh(new THREE.CircleGeometry(.25, 32).rotateX(-Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0x8a5512, roughness: .08, clearcoat: 1 })); yag.scale.set(1.2, 1, .85); yag.position.y = -.025;
  const e = new THREE.CatmullRomCurve3([[.30, -.01, 0], [.5, .05, 0], [.95, .26, 0], [1.6, .46, 0], [2.0, .52, 0]].map(p => new THREE.Vector3(...p))); const sap = new THREE.Mesh(new THREE.TubeGeometry(e, 30, .045, 10), celik); sap.scale.z = 1.3; const uc = new THREE.Mesh(new THREE.SphereGeometry(.047, 16, 12), celik); uc.position.set(2.0, .52, 0); uc.scale.z = 1.3; g.add(uc);
  const akU = { uZ: { value: 0 }, uH: { value: .6 }, uR: { value: new THREE.Color(0xe0a63e) } };
  const ak = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 14, 14, true).translate(0, -.5, 0), new THREE.MeshPhysicalMaterial({ color: 0xd99a34, transparent: true, opacity: .82, roughness: .06, clearcoat: 1 }));
  ak.material.onBeforeCompile = (s) => { Object.assign(s.uniforms, akU); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uZ,uH;').replace('#include <begin_vertex>', 'vec3 transformed=position; float hh=-position.y; float ra=mix(.055,.026,smoothstep(0.,.5,hh))+.03*smoothstep(.88,1.,hh)+.006*sin(hh*16.-uZ*16.); transformed.xz*=ra; transformed.xz+=.012*vec2(sin(hh*7.-uZ*9.),cos(hh*6.-uZ*8.))*hh; transformed.y*=uH;'); };
  ak.position.set(-.30, -.02, 0); g.add(kase, yag, sap, ak); g.rotation.set(0, -.5, .16); g.traverse(o => { if (o.isMesh && o !== ak) o.castShadow = true; }); g.visible = false; g.ak = ak; g.akU = akU; g.yag = yag; return g;
}
export function bicakYap() {
  const g = new THREE.Group(); const s = new THREE.Shape(); s.moveTo(-1.5, .08); s.quadraticCurveTo(-1.2, -.10, -.6, -.14); s.lineTo(.9, -.14); s.lineTo(.9, .22); s.lineTo(-.7, .22); s.quadraticCurveTo(-1.2, .20, -1.5, .08);
  const a = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: .016, bevelEnabled: true, bevelSize: .012, bevelThickness: .006, bevelSegments: 2 }), new THREE.MeshStandardMaterial({ color: 0xd9dcda, roughness: .22, metalness: 1 })); a.position.z = -.008;
  const b = new THREE.Mesh(new RoundedBoxGeometry(1.15, .24, .13, 4, .05), new THREE.MeshPhysicalMaterial({ color: 0x20262a, roughness: .4, clearcoat: .4 })); b.position.set(1.42, .09, 0); g.add(a, b); g.traverse(o => { if (o.isMesh) o.castShadow = true; }); g.visible = false; return g;
}
