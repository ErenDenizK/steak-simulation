// Etin üç boyutlu görünüşü. Renkler doğrudan fizik dizilerinden gelen dokulardan okunur.
import * as THREE from 'three';
import { GURULTU, ET_ORTAK, ET_RENK } from './glsl.js';
import { yaricap, kenar, yagOrani, kabarti as ka, dalga } from './sekil.js';
const kabarti = (x, y, z) => ka(x, y, z) * 0.75 + dalga(x, y, z);
export const U = 10; // 1 metre = 10 sahne birimi

let bicimDoku = null, geo = null;
function bicimYap(bx, by) {
  const w = 512, h = 300, d = new Uint16Array(w * h * 4), H = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = ((i + .5) / w - .5) * bx, y = ((j + .5) / h - .5) * by, q = (j * w + i) * 4;
    d[q] = H(kabarti(x, y, 1) * U); d[q + 1] = H(kabarti(x, y, 0) * U); d[q + 2] = H(kenar(x, y) * U); d[q + 3] = H(yagOrani(x, y));
  }
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
function geometriYap() {
  const nt = 220, nr = 56, nw = 8, pos = [], ek = [], idx = [];
  const halka = (rho, yuz, w) => { for (let a = 0; a < nt; a++) { const th = a / nt * Math.PI * 2, R = yaricap(th), x = R * rho * Math.cos(th), y = R * rho * Math.sin(th); pos.push(x * U, yuz, -y * U); ek.push(kabarti(x, y, 1) * U, kabarti(x, y, 0) * U, kenar(x, y) * U, w); } };
  for (let i = 0; i <= nr; i++) halka(1 - Math.pow(1 - i / nr, 1.9), 1, 1);
  for (let i = 1; i < nw; i++) halka(1, 0, 1 - 2 * i / nw);
  for (let i = nr; i >= 0; i--) halka(1 - Math.pow(1 - i / nr, 1.9), -1, -1);
  const rows = pos.length / 3 / nt;
  for (let r = 0; r < rows - 1; r++) for (let a = 0; a < nt; a++) { const b = (a + 1) % nt, p = r * nt + a, q = r * nt + b, s = p + nt, t = q + nt; idx.push(p, s, q, q, s, t); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('ek', new THREE.Float32BufferAttribute(ek, 4)); g.setIndex(idx);
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(0).map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.3); return g;
}
const KONUM = /* glsl */`
  float r0=yr(); vec3 transformed=position; float yz=position.y;
  float yU=uT*.5-dus(ek.z)+ek.x, yA=-uT*.5+dus(ek.z)-ek.y;
  transformed.y = yz>.5?yU: yz<-.5?yA: mix(yA,yU,ek.w*.5+.5);
  { float g=yanG(vec3(position.x,transformed.y,position.z)); transformed.xz+=normalize(position.xz+1e-5)*g*(1.-smoothstep(0.,.16,ek.z)); }
  vL=transformed; vYz=ek.w;
`;

/** Fizikten dokulara köprü */
export class EtDokulari {
  constructor(et, yuz) {
    this.et = et; this.yuz = yuz;
    bicimDoku ??= bicimYap(et.bx, et.by);
    this.h = new Uint16Array(et.N * 4); this.hacim = new THREE.Data3DTexture(this.h, et.nx, et.ny, et.nz);
    this.hacim.format = THREE.RGBAFormat; this.hacim.type = THREE.HalfFloatType; this.hacim.minFilter = this.hacim.magFilter = THREE.LinearFilter;
    this.hacim.wrapS = this.hacim.wrapT = this.hacim.wrapR = THREE.ClampToEdgeWrapping;
    this.f = yuz.map(y => { const t = new THREE.DataTexture(new Uint8Array(y.fx * y.fy * 4), y.fx, y.fy); t.minFilter = t.magFilter = THREE.LinearFilter; return t; });
    this.katman = 0; this.hacimYaz(true); this.yuzYaz(0); this.yuzYaz(1);
  }
  hacimYaz() {
    const { et, h } = this, H = THREE.DataUtils.toHalfFloat, dol = this.yuz[0].doldur, bir = H(1);
    for (let k = 0, q = 0; k < et.nz; k++) for (let m = 0; m < et.M; m++, q += 4) { const s = dol[m], p = k * et.M + s; h[q] = H(et.T[p]); h[q + 1] = H(et.Tp[p]); h[q + 2] = H(et.w[p] / et.w0[s]); h[q + 3] = bir; }
    this.hacim.needsUpdate = true;
  }
  yuzYaz(i) {
    const y = this.yuz[i], d = this.f[i].image.data;
    for (const q of y.noktalar) { const o = q * 4; d[o] = 255 * y.B[q] / (y.B[q] + 3); d[o + 1] = 255 * y.kuru[q]; d[o + 2] = 255 * Math.min(1, y.Y[q]); d[o + 3] = 255 * y.kat[q]; }
    this.f[i].needsUpdate = true;
  }
  sil() { this.hacim.dispose(); this.f.forEach(t => t.dispose()); }
}

export class EtGorunumu extends THREE.Group {
  constructor() {
    super(); geo ??= geometriYap();
    this.u = { uBicim: { value: null }, uYuz0: { value: null }, uYuz1: { value: null }, uHacim: { value: null }, uT: { value: .3 }, uBeta: { value: 1.5 }, uB: { value: new THREE.Vector2() }, uKes: { value: new THREE.Vector4(0, 0, 1, 99) },
      uTip: { value: 0 }, uC: { value: 0 }, uIsi: { value: 0 }, uHat: { value: 0 }, uTers: { value: 1 } };
    const bagla = (s) => Object.assign(s.uniforms, this.u);
    const m = this.mat = new THREE.MeshPhysicalMaterial({ roughness: .5, clearcoat: .4, clearcoatRoughness: .28, envMapIntensity: .7 });
    m.onBeforeCompile = (s) => { bagla(s);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 ek; varying vec3 vL; varying float vYz;\n${GURULTU}${ET_ORTAK}${ET_RENK}`).replace('#include <begin_vertex>', KONUM);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vL; varying float vYz; uniform mat3 normalMatrix;\n${GURULTU}${ET_ORTAK}${ET_RENK}
        float sIslak,sB,sYag,sSu; float ince(vec2 p){ return f2(p*vec2(26.,34.))*.011+n2(p*95.)*.0035; }`)
      .replace('#include <clipping_planes_fragment>', `if(dot(uKes.xyz,vL)>uKes.w) discard;`)
      .replace('#include <color_fragment>', /* glsl */`
        vec2 uv=etUv(vL); vec4 bc=texture2D(uBicim,uv); bool ust=vYz>0.; vec4 yz=ust?texture2D(uYuz0*0>0?uYuz0:uYuz1,uv):texture2D(uYuz0,uv);
        float duvar=1.-smoothstep(.30,1.,abs(vYz)); float zz=clamp((vL.y+uT*.5)/uT,0.,1.);
        vec4 hv=hacim(clamp(uv,.02,.98),mix(ust?.985:.015,zz,duvar));
        float B=yz.r/(1.0001-yz.r)*3.;
        float benek=f3(vL*21.), iri=n3(vL*5.5+3.), kum=n3(vL*62.), kab=(ust?bc.x:bc.y)*10.;
        float tepe=smoothstep(-.9,1.1,kab+(kum-.5)*.9);
        B*=mix(.38,1.75,tepe)*(.35+1.3*benek)*(.55+.9*iri);
        vec2 uk=clamp(uv,.02,.98); hv.g=mix(hv.g,(hv.g*2.+hacim(uk,clamp(zz-.13,0.,1.)).g+hacim(uk,clamp(zz+.13,0.,1.)).g+hacim(uk,clamp(zz-.24,0.,1.)).g+hacim(uk,clamp(zz+.24,0.,1.)).g)/6.,duvar);
        float Ty=hv.g+(f3(vL*vec3(13.,8.,13.))-.5)*30.; float yanDar=smoothstep(88.,150.,Ty); B=mix(B,yanDar*yanDar*4.*(.3+1.4*benek),duvar);
        float dam=mermer(vL), yag=max(mix(bc.w,smoothstep(.25,.75,texture2D(uBicim,etUv(vL*vec3(.945,1.,.945))).w+(f3(vL*vec3(11.,16.,11.))-.5)*.7),duvar),dam*.85);
        vec2 huc=hucre(vL.xz*24.+n2(vL.xz*9.)); float grain=smoothstep(.0,.22,huc.y);
        float demY=n3(vL*vec3(17.,5.,17.)+n3(vL*9.)*1.5);
        vec3 et=etRengi(Ty*duvar+(1.-duvar)*(hv.g+(benek-.5)*7.)); et*=mix(.76,1.06,mix(grain,.35+.8*demY*(.6+.8*kum),duvar))*(.84+.32*iri);
        { float kuru=duvar*smoothstep(26.,44.,Ty); et=mix(et,mix(srgb(150.,84.,72.),srgb(156.,108.,78.),smoothstep(42.,62.,Ty))*(.62+.55*demY),kuru*.7); } et=kabukRengi(et,B); vec3 ya=yagRengi(Ty,B*.9)*(.78+.30*benek+.10*kum);
        vec3 renk=mix(et,ya,clamp(yag,0.,1.));
        renk=mix(renk,srgb(20.,11.,7.),clamp(yz.b*1.2*(.4+benek)*(1.-duvar),0.,.92));
        // tuz ve karabiber
        vec2 bp=vL.xz*17.; vec2 bi=floor(bp); vec2 bo=h22(bi)-.5; float bd=length(fract(bp)-.5-bo*.6); float br=h21(bi+5.);
        float biber=step(.80,br)*(1.-smoothstep(.10,.17,bd+.08*n2(vL.xz*120.)))*(1.-duvar);
        renk=mix(renk,srgb(28.,22.,19.),biber*.9);
        vec2 tp=vL.xz*23.+3.7; vec2 ti=floor(tp); float td=max(abs(fract(tp.x)-.5+(h21(ti)-.5)*.5),abs(fract(tp.y)-.5+(h21(ti+9.)-.5)*.5));
        float tuz=step(.90,h21(ti+2.))*(1.-smoothstep(.07,.10,td))*(1.-duvar)*(1.-.75*smoothstep(.0,1.5,B)); renk=mix(renk,srgb(240.,236.,228.),tuz*.8);
        float cuk=smoothstep(-2.2,.2,kab); renk*=mix(.42,1.05,mix(cuk,1.,duvar));
        diffuseColor.rgb=renk; sB=1.-exp(-B/2.); sIslak=max((1.-yz.g)*.8*(1.-.5*duvar),yz.a); sYag=clamp(smoothstep(.40,.72,n3(vL*8.5+11.)*.6+n3(vL*26.)*.4)*(.25+.75*sB)+yz.a*.8,0.,1.); sSu=yag;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=mix(mix(.60,.80,sB),.42,sIslak*.6)+(benek-.5)*.2;`)
      .replace('#include <normal_fragment_maps>', /* glsl */`{
        vec2 e=vec2(1.6/512.,1.6/300.); vec4 xa=texture2D(uBicim,uv+vec2(e.x,0.)),xb=texture2D(uBicim,uv-vec2(e.x,0.)),ya2=texture2D(uBicim,uv+vec2(0.,e.y)),yb=texture2D(uBicim,uv-vec2(0.,e.y));
        vec2 ad=vec2(2.*e.x*uB.x,-2.*e.y*uB.y); vec2 gd=vec2(xa.z-xb.z,ya2.z-yb.z)/ad; vec2 gr=(ust?vec2(xa.x-xb.x,ya2.x-yb.x):vec2(xa.y-xb.y,ya2.y-yb.y))/ad;
        float bE=.004; vec2 p=vL.xz; float i0=ince(p); vec2 gi=vec2(ince(p+vec2(bE,0.))-i0,ince(p+vec2(0.,bE))-i0)/bE; gr=gr*1.25+gi*mix(.22,.75,sB)*(1.-.5*bc.w);
        float r=yr(),q=clamp(bc.z,.0008,r); float ds=(r-q)/sqrt(max(1e-6,r*r-(r-q)*(r-q))); vec2 gH=gd*ds+gr;
        vec3 nT=normalize(vec3(-gH.x,1.,-gH.y)); if(!ust) nT.y=-nT.y; vec3 nD=normalize(vec3(-gd.x,0.,-gd.y)+vec3(n3(vL*vec3(30.,9.,30.))-.5,(n3(vL*vec3(12.,22.,12.))-.5),n3(vL*vec3(30.,9.,30.)+5.)-.5)*.5);
        normal=normalize(normalMatrix*mix(nT,nD,duvar)); }`)
      .replace('#include <clearcoat_normal_fragment_maps>', 'clearcoatNormal=normal;')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n material.clearcoat=clamp(.05+.50*sIslak+.62*sYag*sB,0.,1.)*(1.-biber); material.clearcoatRoughness=clamp(mix(.34-.16*sIslak,.20,sYag*sB)+(kum-.5)*.12,.07,1.);
        // Pürüzlü kabuk kendi içini gölgeler: alttaki geniş yansıma gökyüzünü griye boyamasın, parlaklık yağ filminden gelsin
        float kis=mix(1.,.10,sB)*mix(1.,.55,duvar); material.specularColor*=kis; material.specularColorBlended*=kis; material.specularF90*=kis; totalEmissiveRadiance+=renk*sSu*(.05+.05*duvar);`);
      s.fragmentShader = s.fragmentShader.replace('texture2D(uYuz0*0>0?uYuz0:uYuz1,uv)', 'texture2D(uYuz1,uv)');
    };
    const der = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    der.onBeforeCompile = (s) => { bagla(s);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 ek; varying vec3 vL; varying float vYz;\n${GURULTU}${ET_ORTAK}${ET_RENK}`).replace('#include <begin_vertex>', KONUM);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vL; uniform vec4 uKes;').replace('#include <clipping_planes_fragment>', 'if(dot(uKes.xyz,vL)>uKes.w) discard;'); };
    this.govde = new THREE.Mesh(geo, m); this.govde.customDepthMaterial = der; this.govde.castShadow = this.govde.receiveShadow = true; this.govde.frustumCulled = false; this.add(this.govde);

    // Kesit yüzü
    const k = this.kesMat = new THREE.MeshPhysicalMaterial({ roughness: .45, clearcoat: .5, clearcoatRoughness: .3, side: THREE.DoubleSide, envMapIntensity: .9 });
    k.onBeforeCompile = (s) => { bagla(s);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vL; uniform float uTip,uC;\n${ET_ORTAK}`)
        .replace('#include <begin_vertex>', `float yy=position.y*(uT+.14); vec3 transformed=uTip<.5?vec3(position.x*uB.x,yy,uC):vec3(uC,yy,position.x*uB.y); vL=transformed;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vL; uniform mat3 normalMatrix; uniform float uTip,uIsi,uHat,uTers;\n${GURULTU}${ET_ORTAK}${ET_RENK}
        float sIslak; float sirt(float x){ return 1.-abs(x*2.-1.); }
        vec3 bukul(vec3 p){ return p+vec3(n3(p*8.)-.5,(n3(p*8.+5.)-.5)*.6,n3(p*8.+9.)-.5)*.034; }
        float lifler(vec3 p){ vec3 q=bukul(p); return n3(q*vec3(38.,15.,38.))*.40+sirt(n3(q*vec3(74.,30.,74.)+3.))*.30+n3(q*vec3(150.,75.,150.))*.30; }
        vec3 isiRengi(float T){ vec3 c=srgb(38.,44.,74.); c=mix(c,srgb(82.,66.,104.),smoothstep(5.,30.,T)); c=mix(c,srgb(158.,72.,84.),smoothstep(30.,50.,T)); c=mix(c,srgb(206.,104.,70.),smoothstep(50.,66.,T)); c=mix(c,srgb(228.,160.,96.),smoothstep(66.,88.,T)); return mix(c,srgb(248.,232.,204.),smoothstep(88.,130.,T)); }
        float hat(float T,float L){ float w=max(fwidth(T),.02); return 1.-smoothstep(.7,1.7,abs(T-L)/w); }`)
      .replace('#include <clipping_planes_fragment>', '')
      .replace('#include <color_fragment>', /* glsl */`
        vec2 uv=etUv(vL); vec4 bc=texture2D(uBicim,uv); float g=yanG(vL); bc.z+=g*(1.-smoothstep(0.,.16,bc.z)); float hU=ustH(bc),hA=altH(bc); if(bc.z<0.||vL.y>hU||vL.y<hA) discard;
        float zz=(vL.y-hA)/max(.001,hU-hA); vec4 hv=hacim(uv,zz); float de=min(min(hU-vL.y,vL.y-hA),bc.z); bool ust=zz>.5;
        vec4 yz=ust?texture2D(uYuz1,uv):texture2D(uYuz0,uv); float B=yz.r/(1.0001-yz.r)*3.;
        vec3 eg=vL+vec3(vL.y*.22,0.,vL.y*.15); float lif=lifler(eg), demet=n3(bukul(eg)*vec3(9.,4.5,9.)), nem=n3(eg*vec3(6.,6.,6.)+2.);
        float Tr=hv.g+(demet-.5)*9.+(n3(eg*vec3(3.,4.,3.)+8.)-.5)*8.+(lif-.5)*10.; vec3 et=etRengi(Tr); et*=(.70+.58*lif)*(.90+.20*demet);
        float yar=smoothstep(.90,.99,sirt(n3(bukul(eg)*vec3(9.,3.4,9.)+20.)))*smoothstep(.4,.6,nem); et=mix(et,et*.55,yar*.6);
        float ku=smoothstep(92.,118.,Tr); et=mix(et,mix(srgb(150.,88.,42.),srgb(70.,32.,12.),smoothstep(112.,165.,hv.g))*(.6+.7*lif),ku*.95);
        float dam=mermer(vL)*.8, yag=max(smoothstep(.2,.8,texture2D(uBicim,etUv(vL+(vec3(n3(vL*13.),0.,n3(vL*13.+7.))-.5)*.07+(vec3(n3(vL*40.),0.,n3(vL*40.+7.))-.5)*.025)).w),dam); vec3 ya=yagRengi(hv.g,ku*1.6)*(.9+.16*lif);
        vec3 renk=mix(et,ya,clamp(yag,0.,1.)); float dis=1.-smoothstep(.004,.016+.020*n3(vL*22.),de); renk=mix(renk,kabukRengi(renk,mix(B*1.3,smoothstep(80.,150.,hv.g)*3.,step(bc.z,.03))),dis);
        
        float sag=smoothstep(-.004,.004,vL.x)*uIsi; renk=mix(renk,isiRengi(hv.r)*1.02,sag);
        float ha=max(max(hat(hv.r,40.),hat(hv.r,50.)),max(max(hat(hv.r,60.),hat(hv.r,70.)),hat(hv.r,100.)));
        renk=mix(renk,vec3(.95,.92,.86),ha*uHat*mix(.30,.75,sag));
        renk=mix(renk,vec3(.95,.92,.86),uIsi*(1.-smoothstep(.0035,.006,abs(vL.x)))*.9);
        diffuseColor.rgb=renk; sIslak=clamp(hv.b*1.35-.45,0.,1.)*(1.-sag)*(1.-ku);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.74,.36,sIslak)+(lif-.5)*.2;')
      .replace('#include <normal_fragment_maps>', /* glsl */`{ float e=.005; vec3 T1=uTip<.5?vec3(1.,0.,0.):vec3(0.,0.,1.); float gx=(lifler(eg+T1*e)-lif)/e, gy=(lifler(eg+vec3(0.,e,0.))-lif)/e;
        vec3 no=uKes.xyz-(T1*gx+vec3(0.,gy,0.))*.0075*(1.-sag); normal=normalize(normalMatrix*no); }`)
      .replace('#include <clearcoat_normal_fragment_maps>', 'clearcoatNormal=normal;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n float isl=max(sIslak*(.35+.9*smoothstep(.3,.7,nem)),.35*yag*(1.-sag)); material.clearcoat=clamp(isl,0.,1.); material.clearcoatRoughness=.13+.12*demet; float kis=mix(.35,1.,sag)*(1.-.6*ku); material.specularColor*=kis; material.specularColorBlended*=kis; material.specularF90*=kis; totalEmissiveRadiance+=renk*(1.-sag)*(.05+.06*yag);');
    };
    this.kes = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), k); this.kes.receiveShadow = true; this.kes.frustumCulled = false; this.kes.visible = false; this.add(this.kes);
  }
  doku(d) { const u = this.u; u.uBicim.value = bicimDoku; u.uYuz0.value = d.f[0]; u.uYuz1.value = d.f[1]; u.uHacim.value = d.hacim; u.uBeta.value = Math.max(.01, d.et.beta); u.uB.value.set(d.et.bx * U, d.et.by * U); }
  kalinlik(t) { this.u.uT.value = t * U; }
  // eksen 'z' ya da 'x', yon: atılan taraf (+1/-1), c yerel konum
  kesit(eksen, yon, c) { const x = eksen === 'x'; this.u.uKes.value.set(x ? yon : 0, 0, x ? 0 : yon, c * yon); this.u.uTip.value = x ? 1 : 0; this.u.uC.value = c; this.kes.visible = true; }
  kesitYok() { this.u.uKes.value.set(0, 0, 1, 99); this.kes.visible = false; }
}
export const bicimDokusu = () => bicimDoku;
