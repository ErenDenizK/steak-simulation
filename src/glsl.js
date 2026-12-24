// Ortak gölgelendirici parçaları
export const GURULTU = /* glsl */`
float h31(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float f3(vec3 p){ return n3(p)*.55+n3(p*2.1+7.)*.29+n3(p*4.3+3.)*.16; }
float f2(vec2 p){ return n2(p)*.55+n2(p*2.1+7.)*.29+n2(p*4.3+3.)*.16; }
vec2 hucre(vec2 p){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); float d=length(g+h22(i+g)-f); if(d<a){b=a;a=d;}else if(d<b)b=d; } return vec2(a,b-a); }
vec3 srgb(float r,float g,float b){ return pow(vec3(r,g,b)/255.,vec3(2.2)); }
`;

export const ET_ORTAK = /* glsl */`
uniform sampler2D uBicim,uYuz0,uYuz1; uniform highp sampler3D uHacim;
uniform float uT,uBeta; uniform vec2 uB; uniform vec4 uKes;
vec2 etUv(vec3 p){ return vec2(p.x/uB.x+.5,-p.z/uB.y+.5); }
float yr(){ return min(.09,uT*.40); }
float dus(float d){ float r=yr(),q=clamp(d,0.,r); return r-sqrt(max(0.,r*r-(r-q)*(r-q))); }
float ustH(vec4 b){ return uT*.5-dus(b.z)+b.x; }
float altH(vec4 b){ return -uT*.5+dus(b.z)-b.y; }
float zU(float z){ float s=clamp(2.*z-1.,-.9999,.9999)*tanh(uBeta); return .5*(1.+atanh(s)/uBeta); }
vec4 hacim(vec2 uv,float z){ return texture(uHacim,vec3(uv,zU(z))); }
`;

export const ET_RENK = /* glsl */`
// Tepe sıcaklığından miyoglobin rengi. Duraklar kaynaklı aralığa oturur: 55 °C'de bozulma başlar, 75-80 °C'de biter.
vec3 etRengi(float T){
  vec3 c=srgb(134.,34.,42.);
  c=mix(c,srgb(172.,48.,54.),smoothstep(18.,44.,T));
  c=mix(c,srgb(204.,84.,82.),smoothstep(42.,55.,T));
  c=mix(c,srgb(212.,122.,108.),smoothstep(52.,62.,T));
  c=mix(c,srgb(196.,140.,114.),smoothstep(58.,70.,T));
  c=mix(c,srgb(170.,124.,94.),smoothstep(66.,82.,T));
  c=mix(c,srgb(140.,94.,62.),smoothstep(78.,99.,T));
  return c;
}
vec3 kabukRengi(vec3 c,float b){ // b: esmerleşme birikimi. Kehribar, maun, tepelerde siyaha yakın
  float e=1.-exp(-b/4.2);
  c=mix(c,srgb(190.,118.,54.),smoothstep(.02,.22,e));
  c=mix(c,srgb(152.,76.,26.),smoothstep(.18,.42,e));
  c=mix(c,srgb(100.,42.,14.),smoothstep(.40,.66,e));
  c=mix(c,srgb(58.,24.,10.),smoothstep(.62,.86,e));
  c=mix(c,srgb(27.,13.,8.),smoothstep(.84,1.,e));
  return c;
}
float damar(vec3 q,float w){ float e=.05,v=n3(q); vec3 g=vec3(n3(q+vec3(e,0.,0.))-v,n3(q+vec3(0.,e,0.))-v,n3(q+vec3(0.,0.,e))-v)/e; float L=length(g); float d=abs(v-.5)/max(L,.35); w*=1.25*smoothstep(.55,1.7,L); return (1.-smoothstep(w*.35,w+.004,d))*smoothstep(.004,.035,w); }
float mermer(vec3 p){ // yağ damarları: ince, uçları sivrilen, kopuk çizgiler
  vec3 k=vec3(n3(p*6.)-.5,0.,n3(p*6.+9.)-.5);
  float a=damar(p*vec3(3.4,1.5,6.2)+k*1.5,.105*smoothstep(.50,.80,n3(p*3.3+2.))), b=damar(p*vec3(8.,3.2,13.)+k*2.2+5.,.15*smoothstep(.52,.80,n3(p*5.2+8.)));
  float c=damar(p*vec3(19.,7.,27.)+k*3.,.17*smoothstep(.55,.82,n3(p*8.+3.)));
  return clamp(max(a,max(b*.85,c*.35)),0.,1.);
}
vec3 yagRengi(float T,float b){ vec3 c=mix(srgb(240.,218.,196.),srgb(232.,192.,140.),smoothstep(35.,80.,T)); c=mix(c,srgb(214.,152.,84.),smoothstep(78.,112.,T)); float e=1.-exp(-b/5.);
  c=mix(c,srgb(196.,116.,40.),smoothstep(.03,.30,e)); c=mix(c,srgb(132.,64.,20.),smoothstep(.30,.66,e)); return mix(c,srgb(60.,27.,11.),smoothstep(.66,1.,e)); }
// Yan yüzün yatay girinti çıkıntısı (sahne birimi); hem kabukta hem kesit sınırında aynı
float yanG(vec3 p){ vec2 u=normalize(p.xz+1e-5); return (n3(vec3(u*7.,p.y*7.))-.5)*.050+(n3(vec3(u*19.,p.y*13.+4.))-.5)*.022-.55*p.y*p.y; }
`;
