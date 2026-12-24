// Mutfak: ışık, tezgâh, ocak, tava, tahta, ateş düğmesi
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GURULTU, ET_ORTAK } from './glsl.js';

export const TAVA_Y = 0.52, TAHTA = new THREE.Vector3(-4.1, 0, 0.15), TAHTA_Y = 0.24;

function cevre(renderer) {
  const s = new THREE.Scene(); const kutu = (w, h, r, x, y, z, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(r).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.background = new THREE.Color(0x2b3230);
  for (const a of [-1, 1]) for (const b of [-1, 1]) kutu(2.6, 2.6, 0xf3f7ff, -5 + a * 1.45, 6 + b * 1.45, -6, 7);  // dört gözlü pencere
  kutu(7, 3, 0xfff1df, 7, 4, 4, 1.5); kutu(14, 14, 0xffeede, 0, 11, 0, .30); kutu(7, 3.5, 0xffffff, -2, 4, 9, .9);
  kutu(30, 30, 0x54665c, 0, -4, 0, .5);
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, .02).texture; p.dispose(); return t;
}

let yamaNo = 0;
function yamala(mat, { ek = '', renk = '', puruz = '', normal = '' }) {
  const no = 'yama' + yamaNo++; mat.customProgramCacheKey = () => no;
  mat.onBeforeCompile = (s) => {
    if (mat.userData.u) Object.assign(s.uniforms, mat.userData.u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vD,vY;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vY=position; vD=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vD,vY;\n${GURULTU}${ek}`)
      .replace('#include <color_fragment>', renk).replace('#include <roughnessmap_fragment>', `float roughnessFactor=roughness; ${puruz}`).replace('#include <normal_fragment_maps>', normal ? `{ ${normal} }` : '');
  }; return mat;
}
const DUNYA = (g) => `vec3 wn=inverseTransformDirection(normal,viewMatrix); wn=normalize(wn+${g}); normal=normalize((viewMatrix*vec4(wn,0.)).xyz);`;

// Khronos Neutral'ın koyu tonlarda renk doyuran ayak kısmı çıkarılmış hali: tonu korur, yalnız parlakları yumuşatır
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }',
  'vec3 CustomToneMapping( vec3 color ) { color*=toneMappingExposure; float p=max(color.r,max(color.g,color.b)); const float s=.62; if(p<s) return color; float d=1.-s, n=1.-d*d/(p+d-s); color*=n/p; float g=1.-1./(.22*(p-n)+1.); return mix(color,vec3(n),g); }');
export function sahneKur(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  r.toneMapping = THREE.CustomToneMapping; r.toneMappingExposure = 1.02; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.localClippingEnabled = true;
  const sc = new THREE.Scene(); sc.environment = cevre(r); sc.environmentIntensity = .54; sc.background = new THREE.Color(0x1d3a30);
  const cam = new THREE.PerspectiveCamera(28, 1, .1, 60);
  const gun = new THREE.DirectionalLight(0xfff0da, 4.7); gun.position.set(-5.2, 7.4, -4.6); gun.castShadow = true; gun.shadow.mapSize.set(2048, 2048);
  Object.assign(gun.shadow.camera, { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, near: 2, far: 18 }); gun.shadow.radius = 5; gun.shadow.bias = -.0004; gun.shadow.normalBias = .012; sc.add(gun, gun.target);
  const on = new THREE.DirectionalLight(0xfff1e0, 1.15); on.position.set(2.5, 4.2, 7.5); sc.add(on, on.target);

  // Tezgâh: sırlı yeşil karo
  const karo = yamala(new THREE.MeshPhysicalMaterial({ roughness: .22, clearcoat: .35, clearcoatRoughness: .08, envMapIntensity: .6 }), {
    ek: `vec4 karo(vec2 p){ vec2 q=p/.86+.31; vec2 i=floor(q),f=abs(fract(q)-.5); f+=(n2(p*3.+i*5.)-.5)*.012; float k=max(f.x,f.y); return vec4(i,k,smoothstep(.478,.490,k)); }
         float yk(vec2 p){ vec4 k=karo(p); vec2 e=vec2(h21(k.xy),h21(k.xy+4.))-.5; return -.020*smoothstep(.44,.49,k.z)+n2(p*1.7+k.xy*7.)*.030+dot(e,p)*.022; }`,
    renk: `vec4 k=karo(vD.xz); float t=h21(k.xy+3.); vec3 a=mix(srgb(13.,58.,47.),srgb(25.,82.,64.),t*t); a*=.84+.32*f2(vD.xz*2.2+k.xy*5.); a=mix(a,a*1.35,smoothstep(.41,.47,k.z)*.5);
           diffuseColor.rgb=mix(a,srgb(96.,104.,92.)*(.7+.3*n2(vD.xz*40.)),k.w);`,
    puruz: 'roughnessFactor=mix(.16+.10*n2(vD.xz*4.),.9,k.w);',
    normal: `float e=.008; float y0=yk(vD.xz); vec3 g=vec3(y0-yk(vD.xz+vec2(e,0.)),0.,y0-yk(vD.xz+vec2(0.,e)))/e; ${DUNYA('g*.8')}`,
  });
  const duvar = new THREE.Mesh(new THREE.PlaneGeometry(40, 14), yamala(new THREE.MeshStandardMaterial({ roughness: .9 }), { renk: `float si=f2(vD.xy*vec2(1.1,1.6))*.5+n2(vD.xy*vec2(9.,14.))*.12; diffuseColor.rgb=srgb(58.,92.,80.)*(.82+.28*si);`, puruz: '', normal: `vec2 q=vD.xy*5.; float e=.02; vec3 g=vec3(f2(q)-f2(q+vec2(e*5.,0.)),f2(q)-f2(q+vec2(0.,e*5.)),0.)/e; ${DUNYA('g*.02')}` })); duvar.position.set(0, 7, -5.4); duvar.receiveShadow = true; sc.add(duvar);
  const tez = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), karo); tez.receiveShadow = true; sc.add(tez);

  // Ocak
  const demir = new THREE.MeshStandardMaterial({ color: 0x1b1c1c, roughness: .55, metalness: .5 }); const ocak = new THREE.Group(); sc.add(ocak);
  const ekle = (g, m, x, y, z, ry = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; ocak.add(o); return o; };
  const celik = new THREE.MeshStandardMaterial({ color: 0xb9bcb8, roughness: .32, metalness: 1 });
  ekle(new THREE.CylinderGeometry(1.24, 1.29, .045, 96), new THREE.MeshPhysicalMaterial({ color: 0x141817, roughness: .3, clearcoat: .8, clearcoatRoughness: .15 }), 0, .022, 0); ekle(new THREE.CylinderGeometry(.50, .56, .16, 48), demir, 0, .12, 0); ekle(new THREE.CylinderGeometry(.40, .47, .05, 48), demir, 0, .225, 0);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; const k = ekle(new RoundedBoxGeometry(.56, .07, .08, 3, .025), demir, Math.cos(a) * .92, TAVA_Y - .10, Math.sin(a) * .92, -a); ekle(new RoundedBoxGeometry(.08, .42, .08, 3, .025), demir, Math.cos(a) * 1.16, .235, Math.sin(a) * 1.16, -a); k.castShadow = true; }
  const alevU = { uZ: { value: 0 }, uG: { value: .5 } };
  const alevM = new THREE.ShaderMaterial({ uniforms: alevU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `uniform float uZ,uG; varying float vH; varying float vN; void main(){ vH=position.y; float id=float(gl_InstanceID); float f=.86+.14*sin(uZ*13.+id*2.4)*sin(uZ*7.3+id*1.7); vec3 p=position; p.y*=uG*f; p.x+=vH*vH*uG*.16; p.xz*=(1.-.25*vH); vec4 v=modelViewMatrix*instanceMatrix*vec4(p,1.); vN=abs(normalize(normalMatrix*mat3(instanceMatrix)*normal).z); gl_Position=projectionMatrix*v; }`,
    fragmentShader: `varying float vH,vN; void main(){ vec3 c=mix(vec3(.05,.16,.62),vec3(.20,.42,.80),vH); float a=(1.-vH)*smoothstep(.02,.34,vH)*(.35+.9*(1.-vN)); gl_FragColor=vec4(c*a*1.1,a);
#include <colorspace_fragment>
}` });
  const alev = new THREE.InstancedMesh(new THREE.ConeGeometry(.045, 1, 14, 8, true).translate(0, .5, 0), alevM, 30); const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
  for (let i = 0; i < 30; i++) { const a = i / 30 * Math.PI * 2; Q.setFromEuler(E.set(0, -a, 0)); const q2 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -.42); alev.setMatrixAt(i, M.compose(new THREE.Vector3(Math.cos(a) * .455, .235, Math.sin(a) * .455), Q.clone().multiply(q2), new THREE.Vector3(.8, .26, .8))); }
  alev.frustumCulled = false; ocak.add(alev);

  // Tava
  const duzlem = new THREE.Plane(new THREE.Vector3(0, 0, -1), 9);
  const P = [[0, 0], [1.20, 0], [1.29, .03], [1.42, .40], [1.47, .47], [1.51, .47], [1.50, .43], [1.345, -.01], [1.27, -.055], [0, -.055]].map(p => new THREE.Vector2(...p));
  const egri = []; for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < 4; k++) egri.push(P[i].clone().lerp(P[i + 1], k / 4)); egri.push(P.at(-1));
  const tavaU = { uSicak: { value: 0 } };
  const tm = new THREE.MeshPhysicalMaterial({ color: 0x232323, roughness: .5, metalness: .35, side: THREE.DoubleSide, clippingPlanes: [duzlem], clipShadows: true, clearcoat: .25, clearcoatRoughness: .4 });
  yamala(tm, { renk: `float hal=n3(vY*52.); float pt=f3(vY*5.); diffuseColor.rgb=mix(srgb(34.,33.,33.),srgb(58.,54.,50.),pt*.8)*(.88+.18*hal);`, puruz: 'roughnessFactor=.40+.22*pt+.10*hal;',
    normal: `float e=.004; vec3 q=vY*48.; float n0=n3(q); vec3 g=n0-vec3(n3(q+vec3(.2,0.,0.)),n3(q+vec3(0.,.2,0.)),n3(q+vec3(0.,0.,.2))); ${DUNYA('g*.42')}` });
  const tava = new THREE.Group(); tava.position.y = TAVA_Y; sc.add(tava);
  const govde = new THREE.Mesh(new THREE.LatheGeometry(egri, 128), tm); govde.castShadow = govde.receiveShadow = true; tava.add(govde);
  const sg = (() => { // elips kesitli, belden daralan döküm sap
    const pos = [], idx = [], n = 60, m = 28; for (let i = 0; i <= n; i++) { const t = i / n, x = t * 2.35, uc = Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (t - .90) / .10), 2))); const g = (.10 + .13 * Math.exp(-t * 7) + .045 * Math.pow(t, 1.5)) * uc, k = (.050 + .035 * Math.exp(-t * 6)) * Math.max(.25, uc), y = .26 * Math.sin(Math.min(1, t * 1.25) * Math.PI / 2);
      for (let j = 0; j < m; j++) { const a = j / m * Math.PI * 2, c = Math.cos(a), d = Math.sin(a); const ol = d > .3 && t > .22 && t < .86 ? -.35 * k * Math.exp(-Math.pow(c / .45, 2)) : 0; pos.push(x, y + k * Math.sign(d) * Math.pow(Math.abs(d), .8) + ol, g * Math.sign(c) * Math.pow(Math.abs(c), .8)); } }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m; idx.push(a, b, a + m, b, b + m, a + m); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g; })();
  const sapM = new THREE.Mesh(sg, new THREE.MeshPhysicalMaterial({ color: 0x272625, roughness: .46, metalness: .35, clearcoat: .25, clearcoatRoughness: .4, side: THREE.DoubleSide })); sapM.castShadow = sapM.receiveShadow = true;
  const sapG = new THREE.Group(); sapG.rotation.y = .62; sapM.position.set(1.42, .33, 0); sapG.add(sapM); tava.add(sapG);
  // Kesit görünümünde tavanın kesilen kenarı
  const ks = new THREE.Shape(P); const kg = new THREE.ShapeGeometry(ks), kg2 = kg.clone(); { const p = kg2.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, -p.getX(i)); const x = kg2.index; for (let i = 0; i < x.count; i += 3) { const a = x.getX(i); x.setX(i, x.getX(i + 1)); x.setX(i + 1, a); } } const kesM = new THREE.MeshStandardMaterial({ color: 0x8d8a85, roughness: .38, metalness: .7, side: THREE.DoubleSide });
  const tavaKes = new THREE.Group(); tavaKes.add(new THREE.Mesh(kg, kesM), new THREE.Mesh(kg2, kesM)); tavaKes.visible = false; tava.add(tavaKes);

  // Tavadaki yağ, köpük ve kabarcıklar
  const yagU = { uZ: { value: 0 }, uBuhar: { value: 0 }, uTere: { value: 0 }, uKopuk: { value: 0 }, uEsmer: { value: 0 }, uEtVar: { value: 0 }, uEtY: { value: 1 }, uBicim: { value: null }, uB: { value: new THREE.Vector2(1, 1) }, uIz: { value: 0 }, uTavaT: { value: 200 } };
  const ym = new THREE.MeshPhysicalMaterial({ transparent: true, depthWrite: false, roughness: .10, clearcoat: 1, clearcoatRoughness: .05, premultipliedAlpha: true, clippingPlanes: [duzlem], polygonOffset: true, polygonOffsetFactor: -2 }); ym.userData.u = yagU;
  yamala(ym, { ek: `uniform float uZ,uBuhar,uTere,uKopuk,uEsmer,uEtVar,uEtY,uIz,uTavaT; uniform sampler2D uBicim; uniform vec2 uB; float gYuk,gFilm,gKiyi;
      float etD(vec2 p){ vec2 uv=vec2(p.x/uB.x+.5,-p.y*uEtY/uB.y+.5); vec2 c=clamp(uv,0.005,.995); return texture2D(uBicim,c).z-length((uv-c)*uB); }
      vec3 kabarcik(vec2 p,float s,float hiz){ vec2 q=p*s; vec2 i=floor(q),f=fract(q); vec3 o=vec3(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 id=i+g; float fa=h21(id*1.7)+uZ*hiz*(.6+.8*h21(id)); float ya=fract(fa); vec2 r=h22(id+floor(fa)*3.1); float R=.18+.34*r.x; R*=smoothstep(0.,.35,ya); float d=length(g+r*.8+.1-f)/max(R,.01); if(d<1.&&ya<.94){ float z=sqrt(1.-d*d); if(z>o.x) o=vec3(z,d,1.); } } return o; }`,
    renk: `float rr=length(vY.xz); float d=uEtVar>.5?etD(vY.xz):-1.; float dis=max(0.,-d);
      // Birikinti: yükseklik alanı, eşiğin üstü yağ. Kenarı yuvarlak, ete yakın yerde toplanır
      float dal=f2(vY.xz*1.7+vec2(uZ*.012,3.))+.10*n2(vY.xz*6.); float yk=dal+.20*exp(-dis/.30)*uEtVar-.10*smoothstep(.75,1.2,rr); float es=.86-.38*uTere;
      float tere=smoothstep(es,es+.03,yk)*step(.01,uTere); float kalin=clamp((yk-es)*3.2,0.,1.)*tere; gKiyi=tere*(1.-smoothstep(es+.018,es+.075,yk));
      float yakin=exp(-dis*dis/.010)*uBuhar; float kopukY=clamp(uKopuk*tere*(exp(-dis/.16)*1.5*uEtVar+smoothstep(.56,.74,f2(vY.xz*3.6+uZ*.03))*.9),0.,1.);
      vec3 k1=kabarcik(vY.xz+n2(vY.xz*4.)*.05,17.,.9),k2=kabarcik(vY.xz+3.1,34.,1.5),k3=kabarcik(vY.xz+7.7,62.,2.);
      float yer1=step(.46,yakin*(.55+.8*n2(vY.xz*9.))+kopukY*.55), yer2=step(.28,yakin*(.5+n2(vY.xz*13.+4.))+kopukY*.8), yer3=step(.20,yakin+kopukY);
      float kk=max(k1.z*yer1,max(k2.z*yer2,k3.z*yer3)); float ky=max(k1.x*yer1,max(k2.x*yer2*.6,k3.x*yer3*.35)); gYuk=ky+gKiyi*.35; gFilm=max(tere,.16*smoothstep(.3,.6,dal));
      vec3 tr=mix(srgb(236.,158.,18.),srgb(186.,92.,10.),smoothstep(.10,.8,uEsmer)); tr=mix(tr,srgb(74.,34.,10.),smoothstep(.8,2.2,uEsmer));
      vec3 c=mix(srgb(96.,60.,20.),tr,tere); float a=mix(.06,.13+.24*kalin+.12*gKiyi+.20*uEsmer*tere,tere);
      float halka=k1.z*yer1*smoothstep(.74,.98,k1.y)+k2.z*yer2*smoothstep(.68,.98,k2.y)+k3.z*yer3*.22; vec3 kr=mix(srgb(206.,160.,92.),srgb(255.,234.,178.),tere); kr=mix(kr,srgb(178.,106.,40.),smoothstep(.12,.75,uEsmer)*.85);
      c=mix(c,kr,clamp(halka*.6+kopukY*(.40+.25*kk),0.,.95)); a=max(a,clamp(halka*.55+kopukY*.62,0.,.92));
      float iz=uIz*smoothstep(-.10,.05,uEtVar>.5?d:etD(vY.xz))*smoothstep(.38,.72,f2(vY.xz*17.)); c=mix(c,srgb(52.,27.,14.),iz*.7); a=max(a,iz*.6);
      float ao=uEtVar*exp(-dis/.10)*.75; c=mix(c,vec3(.006,.004,.003),ao*(1.-kk*.7)); a=max(a,ao);
      a*=1.-smoothstep(1.16,1.235,rr+.03*n2(vY.xz*6.)); gFilm=max(gFilm,kk); gFilm*=1.-smoothstep(1.16,1.235,rr); diffuseColor=vec4(c,a);`,
    puruz: 'roughnessFactor=mix(.13,.32,kopukY);',
    normal: `vec2 dg=vec2(dFdx(gYuk),dFdy(gYuk)); float e=.01; vec2 dp=vY.xz*3.+uZ*.05; vec3 g=vec3(n2(dp)-n2(dp+vec2(e,0.)),0.,n2(dp)-n2(dp+vec2(0.,e)))/e; ${DUNYA('g*.05')} normal=normalize(normal-vec3(dg,0.)*1.8);` });
  { const eski = ym.onBeforeCompile; ym.onBeforeCompile = (s) => { eski(s); // ince film: renk saydam karışır, yansıma tam kalır
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'gl_FragColor=vec4(totalDiffuse*diffuseColor.a+max(outgoingLight-totalDiffuse,0.)*gFilm*mix(.12,1.,smoothstep(.15,.6,dot(normalize(vViewPosition),normal))),diffuseColor.a);').replace('#include <premultiplied_alpha_fragment>', ''); }; }
  const yagDisk = new THREE.Mesh(new THREE.CircleGeometry(1.24, 96).rotateX(-Math.PI / 2), ym); yagDisk.position.y = .006; yagDisk.receiveShadow = true; yagDisk.renderOrder = 1; tava.add(yagDisk);

  // Kesme tahtası
  const ahsap = yamala(new THREE.MeshPhysicalMaterial({ roughness: .55, clearcoat: .12, clearcoatRoughness: .5 }), { ek: `vec3 tht(vec3 p){ float s=floor(p.z/.47+.5); vec2 m=vec2(-.9-1.5*h21(vec2(s,1.)),(h21(vec2(s,4.))-.5)*1.6); vec3 q=p; q.z-=s*.47; float r=length(q.yz-m)+.05*n3(vec3(p.x*.7+s*5.,q.y*2.,q.z*2.))+.012*n3(vec3(p.x*2.5,q.y*14.,q.z*14.)); return vec3(s,r,abs(p.z/.47+.5-floor(p.z/.47+.5)-.5)); }`,
    renk: `vec3 w=tht(vY); float hh=fract(w.y*17.); float cz=smoothstep(.1,.85,hh)*(1.-smoothstep(.90,1.,hh)); float lif=n3(vec3(vY.x*7.+w.x*8.,vY.y*85.,vY.z*85.)); vec3 a=mix(srgb(150.,98.,56.),srgb(116.,69.,36.),cz*.55); a*=mix(.84,1.10,h21(vec2(w.x,2.)))*(.88+.20*lif)*(.92+.14*n3(vY*vec3(1.2,3.,3.))); a*=1.-.35*smoothstep(.488,.498,w.z); diffuseColor.rgb=a;`,
    puruz: 'roughnessFactor=.50+.2*lif;', normal: `vec3 q=vec3(vY.x*7.,vY.y*85.,vY.z*85.); float n0=n3(q); vec3 g=vec3(0.,n0-n3(q+vec3(0.,.3,0.)),n0-n3(q+vec3(0.,0.,.3))); ${DUNYA('g*.10')}` });
  const tahta = new THREE.Mesh(new RoundedBoxGeometry(3.3, TAHTA_Y, 2.35, 6, .07), ahsap); tahta.position.copy(TAHTA).setY(TAHTA_Y / 2); tahta.castShadow = tahta.receiveShadow = true; sc.add(tahta);

  // Ateş düğmesi
  const dugme = new THREE.Group(); const porselen = new THREE.MeshPhysicalMaterial({ color: 0xefece4, roughness: .22, clearcoat: 1, clearcoatRoughness: .08 });
  const taban = new THREE.Mesh(new THREE.CylinderGeometry(.40, .42, .05, 64), celik); taban.position.y = .025; const don = new THREE.Group();
  const kf = [[0, .30], [.20, .30], [.255, .285], [.275, .24], [.29, .10], [.30, .05]].map(p => new THREE.Vector2(...p)).reverse(); const g1 = new THREE.Mesh(new THREE.LatheGeometry(kf, 64), porselen);
  const tut = new THREE.Mesh(new RoundedBoxGeometry(.105, .15, .50, 4, .04), porselen); tut.position.y = .345; const cz = new THREE.Mesh(new THREE.BoxGeometry(.022, .01, .17), new THREE.MeshStandardMaterial({ color: 0xb3261e, roughness: .5 })); cz.position.set(0, .421, -.145); don.add(g1, tut, cz);
  dugme.add(taban, don); for (let i = 0; i <= 10; i++) { const a = -(-2.2 + 4.4 * i / 10) - Math.PI / 2, u = .035 + .06 * i / 10; const t = new THREE.Mesh(new THREE.BoxGeometry(u, .012, .02), new THREE.MeshStandardMaterial({ color: 0xf0ede4, roughness: .6 })); t.position.set(Math.cos(a) * (.47 + u / 2), .008, Math.sin(a) * (.47 + u / 2)); t.rotation.y = -a; dugme.add(t); }
  const tutma = new THREE.Mesh(new THREE.SphereGeometry(.62, 12, 8), new THREE.MeshBasicMaterial({ visible: false })); tutma.position.y = .15; tutma.name = 'dugme'; dugme.add(tutma);
  dugme.traverse(o => { if (o.isMesh && o !== tutma) o.castShadow = o.receiveShadow = true; }); sc.add(dugme);

  return { r, sc, cam, gun, on, tava, govde, duzlem, tavaKes, kesM, yagU, yagDisk, alevU, alev, dugme, don, tutma, tahta, ocak };
}
