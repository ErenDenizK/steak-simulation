import * as THREE from 'three';
import { Mutfak, pismeAdi } from './fizik.js';
import { sahneKur, TAVA_Y, TAHTA, TAHTA_Y } from './sahne.js';
import { EtGorunumu, EtDokulari, bicimDokusu, U } from './et3b.js';
import { buharYap, sicramaYap, tereyagiYap, kasikYap, bicakYap } from './etkiler.js';
import { Ses } from './ses.js';

const $ = (id) => document.getElementById(id), sakin = matchMedia('(prefers-reduced-motion: reduce)');
const sinirla = (a, b, x) => Math.min(b, Math.max(a, x)), yum = (x) => x * x * (3 - 2 * x), karis = (a, b, t) => a + (b - a) * t;
const S = sahneKur($('sahne')), { sc, cam, r } = S, ses = new Ses();
const HIZLAR = [1, 8, 20], ATES = [[4, 'Ateş kapalı'], [22, 'Çok kısık'], [38, 'Kısık'], [58, 'Orta'], [78, 'Orta harlı'], [101, 'Harlı']];

const s = { asama: 'hazirlik', hiz: 8, isi: .45, kal: .03, T0: 4, istek: false, kes: 0, aci: 0, yuk: 0, cevirAnim: null, tut: null, ucus: null, yerK: 0, cx: 0, kesAnim: 0, yaw: 0, pit: 0, kasik: 0, yagDus: 0, uz: 0 };
let m, dok;
const etG = new THREE.Group(), A = new EtGorunumu(), B = new EtGorunumu(), gA = new THREE.Group(), gB = new THREE.Group(); gA.add(A); gB.add(B); etG.add(gA, gB); sc.add(etG); gB.visible = false;
const vekil = new THREE.Mesh(new THREE.BoxGeometry(1.85, .5, 1.12), new THREE.MeshBasicMaterial({ visible: false })); etG.add(vekil);
const buhar = buharYap(), sic = sicramaYap(), tere = tereyagiYap(), kasik = kasikYap(), bicak = bicakYap(); S.tava.add(sic, tere); sc.add(buhar, kasik, bicak);

function yeniEt() {
  dok?.sil(); const o = { kalinlik: s.kal, T0: s.T0, isi: s.isi }; if (!m) m = new Mutfak(o); else { m.yeniEt(o); m.tava.T.fill(215); m.tava.dE.fill(0); }
  dok = new EtDokulari(m.et, m.yuz); A.doku(dok); B.doku(dok); A.kalinlik(s.kal); B.kalinlik(s.kal);
  S.yagU.uBicim.value = bicimDokusu(); S.yagU.uB.value.set(m.et.bx * U, m.et.by * U);
  Object.assign(s, { istek: false, kes: 0, aci: 0, yuk: 0, cevirAnim: null, ucus: null, yerK: 0, kesAnim: 0, cx: 0, yaw: 0, pit: 0, kesildi: false }); A.kesitYok(); B.kesitYok(); gB.visible = false; gA.position.set(0, 0, 0); gB.position.set(0, 0, 0); gA.rotation.set(0, 0, 0); gB.rotation.set(0, 0, 0); A.position.x = B.position.x = 0; etG.scale.setScalar(1); tere.visible = false; S.yagU.uIz.value = 0;
}
// --- Aşamalar ---
function asama(a) { s.asama = a; document.body.dataset.asama = a; arayuz(); }
function tavayaKoy() { if (s.asama !== 'hazirlik' || s.ucus) return; s.ucus = { t: 0, yon: 1 }; asama('pisirme'); s.ipucuT = 0; }
function tavadanAl() { if (s.asama !== 'pisirme' || s.ucus || s.cevirAnim) return; birak(); s.istek = false; m.kaldir(true); s.ucus = { t: 0, yon: -1 }; asama('dinlenme'); }
function cevir(v = 4) { if (s.asama !== 'pisirme' || s.ucus || s.cevirAnim || !m || m.yer !== 'tava') return; if (!m.kaldirik) m.kaldir(true); s.cevirAnim = { t: 0, a0: s.aci, sure: sakin.matches ? .25 : sinirla(.46, .72, .78 - v * .03) }; }
function kes(cx) { if (s.asama !== 'dinlenme' || s.ucus || s.kesAnim) return; s.cx = sinirla(-.62, .62, cx); s.kesAnim = 1e-4; $('ana').disabled = true; }
function arayuz() {
  const a = s.asama, p = a === 'pisirme'; $('ayar').hidden = a !== 'hazirlik';
  $('yag').hidden = $('cevir').hidden = $('kesit').hidden = !p; $('kasik').hidden = !(p && m.yag); $('kesit').setAttribute('aria-pressed', s.istek);
  $('ana').textContent = { hazirlik: 'Tavaya koy', pisirme: 'Tavadan al', dinlenme: 'Kes', kesildi: 'Yeni et' }[a]; $('ana').disabled = false; $('yag').textContent = m.yag ? 'Biraz daha' : 'Tereyağı at';
  $('hiz').hidden = a === 'hazirlik' || a === 'kesildi'; $('hiz').textContent = s.hiz + '×'; $('hiz').setAttribute('aria-label', `Zaman ${s.hiz} kat hızlı`);
  $('kalY').textContent = (s.kal * 100).toLocaleString('tr', { minimumFractionDigits: 1 }) + ' cm'; document.querySelectorAll('.sec button').forEach(b => b.setAttribute('aria-checked', +b.dataset.t === s.T0));
  $('atesAd').textContent = ATES.find(x => s.isi * 100 < x[0])[1]; $('atesK').value = s.isi * 100;
}
const yaz = (id, t) => { const e = $(id); if (e.textContent !== t) e.textContent = t; };
const sure = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function metin() {
  const e = m.et; let b = 'Kontrfile', k = '', i = '';
  if (s.asama === 'hazirlik') { k = 'Kalınlığını seç, tavaya koy.'; }
  else if (s.asama === 'pisirme') {
    b = sure(m.tavaSuresi); k = `Tava ${Math.round(m.tava.ortalama(.06))}°`; if (s.istek) k += `, etin merkezi ${Math.round(e.merkez())}°`;
    const alt = m.yuz[e.cevrik ? 1 : 0], ab = alt.ortB(); let y = 0; for (let n = 0; n < alt.noktalar.length; n += 7) y += Math.min(1, alt.Y[alt.noktalar[n]]); y /= alt.noktalar.length / 7;
    if (m.kaldirik && s.tut) i = 'Bırakırsan döner. Aşağı çekersen geri koyarsın.';
    else if (m.yag && m.yag.B > 1.1) i = 'Tereyağı yanıyor. Ateşi kıs ya da taze yağ ekle.';
    else if (y > .28) i = 'Alt yüz yanmaya başladı.';
    else if (m.tava.ortalama(.06) < 135 && m.tavaSuresi > 20) i = 'Tava kızartacak kadar sıcak değil, et suyunu salıyor.';
    else if (ab > 1.5) i = m.cevirme ? 'Alt yüz de kızardı.' : 'Alt yüz kızardı. Çevirmek için eti yukarı savur.';
    else if (m.cevirme && !m.yag) i = 'Tereyağının tam sırası.';
    else if (m.yag && m.yag.erime > .8 && !s.dokuldu) i = 'Kaşık tuşunu basılı tut, köpüren yağ üste aksın.';
    else if (!m.cevirme && m.tavaSuresi > 6) i = 'Çevirmek için eti yukarı savur. Ateşi düğmeden ayarla.';
  } else if (s.asama === 'dinlenme') {
    b = sure(m.dinlenme); const c = e.merkez(); k = `Dinleniyor, etin merkezi ${Math.round(c)}°`; s.tepeC = Math.max(s.tepeC ?? 0, c);
    i = m.dinlenme < 1 ? '' : c > s.oncekiC + .002 ? 'Ocaktan indi ama merkezi hâlâ ısınıyor.' : 'Merkez artık ısınmıyor. Kesmek için parmağını etin üstünden geçir.'; if (m.dinlenme - (s.oT ?? 0) > 4 || m.dinlenme < (s.oT ?? 0)) { s.oncekiC = c; s.oT = m.dinlenme; }
  } else { b = s.sonuc.ad; k = s.sonuc.yazi; i = 'Kesiti kaydırmak için sağa sola sürükle.'; }
  yaz('buyuk', b); yaz('kucuk', k); yaz('ipucu', i);
}
function sonucHesapla() {
  const e = m.et, cx = s.cx / U, tp = e.profil(e.Tp, .009, cx); let en = 1e9, gri = 0; for (let k = 0; k < e.nz; k++) { en = Math.min(en, tp[k]); if (tp[k] > 68 && tp[k] < 100) gri += e.dz[k]; }
  const kay = Math.round(100 * (1 - e.kutle() / e.kutle0)); s.sonuc = { ad: pismeAdi(en), en, yazi: `Kesitin en serin yeri ${Math.round(en)}° gördü. Gri kuşak iki yüzde toplam ${(gri * 1000).toLocaleString('tr', { maximumFractionDigits: 0 })}\u00a0mm. Et ağırlığının %${kay}'${ek(kay)} kaybetti.` };
}
const ek = (n) => ({ 10: 'unu', 20: 'sini', 30: 'unu', 40: 'ını' }[n] ?? { 1: 'ini', 2: 'sini', 3: 'ünü', 4: 'ünü', 6: 'sını', 7: 'sini', 8: 'ini', 9: 'unu', 0: 'ini', 5: 'ini' }[n % 10]);

// --- Girdi ---
const isin = new THREE.Raycaster(), fare = new THREE.Vector2(); const vur = (e, o) => { fare.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); isin.setFromCamera(fare, cam); return isin.intersectObject(o)[0]; };
const cv = $('sahne'); const dugmeAci = (e) => { const p = S.dugme.position.clone().project(cam); return Math.atan2((e.clientX / innerWidth * 2 - 1 - p.x) * cam.aspect, -(1 - e.clientY / innerHeight * 2 - p.y) * -1); };
function hedef(e) { if (s.asama === 'pisirme' && vur(e, S.tutma)) return 'dugme'; if (vur(e, vekil)) return s.asama === 'pisirme' ? 'et' : s.asama === 'dinlenme' ? 'kes' : s.asama === 'hazirlik' ? 'koy' : 'kay'; if (s.asama === 'dinlenme' && vur(e, S.tahta)) return 'kes'; return s.asama === 'kesildi' ? 'kay' : 'bak'; }
cv.addEventListener('pointerdown', (e) => {
  ses.ac(); if (s.tut) return; const h = hedef(e); cv.setPointerCapture(e.pointerId); s.tut = { h, id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, a: h === 'dugme' ? dugmeAci(e) : 0, v: 0, t: e.timeStamp, isi: s.isi, cx: s.cx, aci0: s.aci }; cv.className = 'tutuyor';
});
cv.addEventListener('pointermove', (e) => {
  const q = s.tut; if (!q) { if (e.pointerType === 'mouse') cv.className = hedef(e) === 'bak' ? '' : 'tut'; return; } if (e.pointerId !== q.id) return;
  const dx = e.clientX - q.x, dy = e.clientY - q.y, dt = Math.max(1, e.timeStamp - q.t); q.x = e.clientX; q.y = e.clientY; q.t = e.timeStamp;
  if (q.h === 'dugme') { const a = dugmeAci(e); let d = a - q.a; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; q.a = a; const uz = Math.hypot(e.clientX - q.x0, e.clientY - q.y0); if (uz > 3) isiAyarla(s.isi + (Math.abs(d) < 1.2 ? d / 4.4 : 0)); }
  else if (q.h === 'et' && !s.cevirAnim && !s.ucus) { const top = q.y0 - e.clientY; q.v = .7 * q.v + .3 * (-dy / dt); if (top > 8 || m.kaldirik) { if (!m.kaldirik) m.kaldir(true); s.aciH = sinirla(0, 1.45, (top - 8) / (innerHeight * .22)); } }
  else if (q.h === 'koy') { if (e.clientX - q.x0 > 70) tavayaKoy(); }
  else if (q.h === 'kay' && s.asama === 'kesildi') { s.cx = sinirla(-.66, .66, s.cx + dx / innerWidth * 1.9); s.kayT = performance.now(); }
  else if (q.h === 'bak') { s.yaw = sinirla(-.75, .75, s.yaw - dx * .004); s.pit = sinirla(-.28, .42, s.pit + dy * .003); }
  if (q.h === 'kes' && Math.hypot(e.clientX - q.x0, e.clientY - q.y0) > 60) { const p = vur(e, vekil); if (p) q.nokta = p.point.x; else if (q.nokta != null) q.gecti = true; if (q.nokta != null && (q.gecti || Math.hypot(e.clientX - q.x0, e.clientY - q.y0) > innerHeight * .24)) { kes((q.nokta - etG.position.x) / etG.scale.x); } }
});
function birak() { const q = s.tut; if (!q) return; s.tut = null; cv.className = ''; if (q.h === 'et' && m.kaldirik && !s.cevirAnim && !s.ucus) { if (s.aci > .62 || (q.v > .55 && s.aci > .08)) cevir(q.v * 6); else s.aciH = 0; } if (q.h === 'kay' && s.asama === 'kesildi') { sonucHesapla(); } }
cv.addEventListener('pointerup', birak); cv.addEventListener('pointercancel', () => { if (s.tut) { s.tut.v = 0; if (s.tut.h === 'et') { s.aciH = 0; s.tut = null; } else birak(); } });
cv.addEventListener('wheel', (e) => { if (s.asama === 'pisirme' && vur(e, S.tutma)) { isiAyarla(s.isi - e.deltaY * .0006); e.preventDefault(); } }, { passive: false });
function isiAyarla(v) { s.isi = sinirla(0, 1, v); m.isi = s.isi; arayuz(); }
$('atesK').addEventListener('input', (e) => isiAyarla(e.target.value / 100));
$('kal').addEventListener('input', (e) => { s.kal = e.target.value / 100; A.kalinlik(s.kal); yaz('kalY', (s.kal * 100).toLocaleString('tr', { minimumFractionDigits: 1 }) + ' cm'); }); $('kal').addEventListener('change', () => { yeniEt(); arayuz(); });
document.querySelectorAll('.sec button').forEach(b => b.addEventListener('click', () => { s.T0 = +b.dataset.t; yeniEt(); arayuz(); }));
addEventListener('click', () => ses.ac(), true); addEventListener('keydown', () => ses.ac(), { once: true });
$('ana').addEventListener('click', () => ({ hazirlik: tavayaKoy, pisirme: tavadanAl, dinlenme: () => kes(0), kesildi: () => { yeniEt(); asama('hazirlik'); } })[s.asama]());
$('cevir').addEventListener('click', () => cevir()); $('kesit').addEventListener('click', () => { s.istek = !s.istek; arayuz(); });
$('yag').addEventListener('click', () => { if (m.yer !== 'tava') return; m.tereyagi(); s.yagDus = 1; tere.visible = true; arayuz(); });
const kb = $('kasik'), dok1 = (v) => { s.dokuyor = v; if (v) s.dokuldu = true; }; kb.addEventListener('pointerdown', (e) => { kb.setPointerCapture(e.pointerId); dok1(true); }); for (const x of ['pointerup', 'pointercancel', 'blur']) kb.addEventListener(x, () => dok1(false)); kb.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); dok1(true); } }); kb.addEventListener('keyup', () => dok1(false)); kb.addEventListener('contextmenu', e => e.preventDefault());
$('hiz').addEventListener('click', () => { s.hiz = HIZLAR[(HIZLAR.indexOf(s.hiz) + 1) % 3]; arayuz(); });
$('ses').addEventListener('click', () => { const v = !ses.kisik; ses.sustur(v); $('ses').setAttribute('aria-pressed', v); $('ses').setAttribute('aria-label', v ? 'Sesi aç' : 'Sesi kapat'); });

// --- Kamera ---
const K = { p: new THREE.Vector3(), t: new THREE.Vector3(), ilk: true }, P1 = new THREE.Vector3(), T1 = new THREE.Vector3(), V = new THREE.Vector3();
const POZ = { hazirlik: [TAHTA.x, .36, .06, 46, 5.7, 1.62], pisirme: [.10, .48, .12, 50, 7.4, 1.72], kesit: [0, .74, 0, 14, 3.35, 1.12], dinlenme: [TAHTA.x, .30, .06, 50, 5.9, 1.62], kesildi: [TAHTA.x, .30, .30, 25, 3.75, 1.16] };
function kamera(dt) {
  const ad = s.asama === 'pisirme' && s.istek ? 'kesit' : s.asama, z = POZ[ad]; const el = sinirla(.12, 1.35, z[3] * Math.PI / 180 + s.pit), dar = cam.aspect < 1; const d = Math.max(z[4], z[5] / (Math.tan(cam.fov * Math.PI / 360) * cam.aspect));
  T1.set(z[0], z[1], z[2]); P1.set(Math.sin(s.yaw) * Math.cos(el), Math.sin(el), Math.cos(s.yaw) * Math.cos(el)).multiplyScalar(d).add(T1);
  const k = K.ilk || sakin.matches ? 1 : 1 - Math.exp(-dt * 4.2); K.ilk = false; K.p.lerp(P1, k); K.t.lerp(T1, k); cam.position.copy(K.p); cam.lookAt(K.t); cam.updateMatrixWorld();
  const f = K.t.x; S.gun.target.position.set(f, .3, 0); S.gun.position.set(f - 5.2, 7.4, -4.6); S.on.target.position.set(f, .3, 0); S.on.position.set(f + 2.5, 4.2, 7.5);
  if (dar) S.dugme.position.set(1.0, 0, 2.02); else S.dugme.position.set(2.25, 0, 1.0);
}
function boyut() { const w = innerWidth, h = innerHeight; r.setPixelRatio(Math.min(devicePixelRatio, s.dpr ?? 2)); r.setSize(w, h, false); cam.aspect = w / h; if (w < h) cam.setViewOffset(w, h, 0, h * .10, w, h); else cam.setViewOffset(w, h, 0, h * .035, w, h); cam.updateProjectionMatrix(); sic.u.uP.value = r.getPixelRatio(); K.ilk = true; }
addEventListener('resize', boyut);

// --- Kesitteki sıcaklık yazıları ---
const ET = [100, 70, 60, 50, 40].map(d => { const e = document.createElement('span'); e.textContent = d + '°'; $('etiketler').append(e); return { d, e }; });
function etiketle() {
  const g = s.kes > .97 && s.istek && !m.kaldirik, e = m.et, x = .60, mx = Math.round((x / U + e.bx / 2) / e.dx - .5), my = Math.floor(e.ny / 2), kol = my * e.nx + mx; const dolu = [];
  for (const { d, e: el } of ET) {
    let y = null; if (g) { const yon = e.cevrik; for (let n = 0; n < e.nz - 1; n++) { const a = yon ? e.nz - 1 - n : n, b = yon ? a - 1 : a + 1; const Ta = e.T[a * e.M + kol], Tb = e.T[b * e.M + kol]; if ((Ta - d) * (Tb - d) <= 0 && Ta !== Tb) { const t = (d - Ta) / (Tb - Ta); y = karis(e.zc[a], e.zc[b], t); if (yon) y = e.kal - y; break; } } }
    if (y == null) { el.style.opacity = 0; continue; } V.set(x + .02, TAVA_Y + y * U, 0).project(cam); const py = (1 - V.y) / 2 * innerHeight; let sut = 0; while (dolu.some(p => p[1] === sut && Math.abs(p[0] - py) < 16)) sut++; dolu.push([py, sut]); el.style.opacity = 1; el.style.transform = `translate(${(V.x + 1) / 2 * innerWidth - sut * 42}px,${py}px) translateY(-50%)`;
  }
}
// --- Döngü ---
const olcum = { kare: [], sim: [] }; let son = performance.now(), zaman = 0, dokT = 0, sira = 0, yaziT = 0;
function kare(simdi) {
  requestAnimationFrame(kare); const ham = simdi - son; son = simdi; const dt = Math.min(.05, ham / 1000); if (olcum.kare.length < 4000) olcum.kare.push(ham); ilerlet(dt); r.render(sc, cam);
}
function ilerlet(dt) {
  zaman += dt * (sakin.matches ? .35 : 1); const e = m.et;
  // tavaya gidiş, tahtaya dönüş
  if (s.ucus) { const u = s.ucus; u.t = Math.min(1, u.t + dt / (sakin.matches ? .3 : .85)); s.yerK = u.yon > 0 ? yum(u.t) : 1 - yum(u.t); s.uz = Math.sin(Math.PI * u.t) * 1.15; if (u.t >= 1) { s.uz = 0; if (u.yon > 0) { m.koy(); s.inis = 1; } else { m.al(); s.oncekiC = -1; s.oT = 0; s.tepeC = 0; } s.ucus = null; } }
  // çevirme
  if (s.cevirAnim) { const c = s.cevirAnim; c.t = Math.min(1, c.t + dt / c.sure); const w = c.t < .5 ? .5 * Math.pow(2 * c.t, 1.5) : 1 - .5 * Math.pow(2 - 2 * c.t, 1.35); s.aci = karis(c.a0, Math.PI, w); s.yuk = karis(Math.sin(c.a0) * .55, 0, c.t) + Math.sin(Math.PI * c.t) * .95; if (c.t >= 1) { s.cevirAnim = null; s.aci = 0; s.aciH = 0; s.yuk = 0; m.cevir(); m.kaldir(false); s.inis = 1; } }
  else if (m.kaldirik && m.yer === 'tava' && !s.ucus) { const h = s.aciH ?? 0; s.aci += (h - s.aci) * (1 - Math.exp(-dt * (s.tut ? 26 : 16))); s.yuk = Math.sin(s.aci) * .55 + Math.min(.05, s.aci); if (!s.tut && s.aci < .015) { s.aci = 0; s.yuk = 0; m.kaldir(false); s.inis = .5; } }
  s.inis = Math.max(0, (s.inis ?? 0) - dt * 1.6);
  // zaman
  const hareket = s.ucus || s.cevirAnim || m.kaldirik; const t0 = performance.now(); m.dokus = s.kasik > .6 && s.dokuyor ? 1 : 0; m.dokusX = .040 * Math.sin(zaman * 1.5); m.dokusY = .012 * Math.sin(zaman * 1.1) * (e.cevrik ? 1 : -1);
  if (!(s.asama === 'hazirlik' || s.asama === 'kesildi' || s.kesAnim || (s.ucus && s.ucus.yon > 0))) m.ilerle(dt * (hareket ? 1 : s.hiz)); if (olcum.sim.length < 4000) olcum.sim.push(performance.now() - t0);
  // doku yükleme
  dokT += dt; if (dokT > .055) { dokT = 0; sira = (sira + 1) % 3; if (s.asama !== 'hazirlik' && s.asama !== 'kesildi') { if (sira < 2) dok.yuzYaz(sira); else dok.hacimYaz(); } }
  // etin duruşu
  const cek = 1 - .045 * sinirla(0, 1, (1 - e.kutle0_oran) / .15 || 0); const by = karis(TAHTA_Y, TAVA_Y, s.yerK) + s.kal * U / 2 - .012;
  etG.position.set(karis(TAHTA.x, 0, s.yerK), by + s.uz + s.yuk, karis(TAHTA.z, 0, s.yerK)); etG.scale.set(cek, 1, cek);
  const taban = e.cevrik ? Math.PI : 0; A.rotation.x = B.rotation.x = taban - s.aci; if (s.ucus && !sakin.matches) A.rotation.z = Math.sin(Math.PI * s.ucus.t) * -.16 * s.ucus.yon; else A.rotation.z = 0; vekil.scale.y = Math.max(.6, s.kal * U / .5);
  // içini görme
  const ks = s.istek && s.asama === 'pisirme' && !m.kaldirik && !s.ucus ? 1 : 0; s.kes += sakin.matches ? ks - s.kes : sinirla(-dt * 2.6, dt * 1.5, ks - s.kes);
  if (s.asama !== 'kesildi' && !s.kesAnim) { if (s.kes > .001) { const c = karis(1.55, 0, yum(s.kes)), yn = e.cevrik ? -1 : 1; S.duzlem.constant = c + .0005; A.kesit('z', yn, c * yn); A.kes.visible = c < .62; const g = sinirla(0, 1, (s.kes - .75) * 4); A.u.uIsi.value = g; A.u.uHat.value = g; } else { S.duzlem.constant = 9; A.kesitYok(); } S.tavaKes.visible = s.kes > .985; }
  // dilimleme
  if (s.kesAnim) kesim(dt); else if (s.asama === 'kesildi') parcala(1);
  // tava, yağ, buhar
  const g = s.asama === 'pisirme' ? m.buhar * 1000 : 0, bn = sinirla(0, 1.3, g / .11) ; s.bn = karis(s.bn ?? 0, bn, 1 - Math.exp(-dt * 7)); const Y = S.yagU, y = m.yag; Y.uZ.value = zaman; Y.uBuhar.value = s.bn * (m.kaldirik ? .25 : 1) + s.inis * .4; Y.uEtVar.value = karis(Y.uEtVar.value, m.yer === 'tava' && !m.kaldirik ? 1 : 0, 1 - Math.exp(-dt * 14)); Y.uEtY.value = e.cevrik ? -1 : 1; if (m.yer === 'tava') Y.uIz.value = Math.min(.9, m.tavaSuresi / 260);
  Y.uTere.value = karis(Y.uTere.value, y ? sinirla(0, 1, y.erime * (y.m / .035)) : 0, 1 - Math.exp(-dt * 5)); s.kopuk = y && y.T > 90 ? sinirla(.12, 1, y.su / (y.m * .16) * 1.5 + .1) : 0; Y.uKopuk.value = karis(Y.uKopuk.value, s.kopuk, 1 - Math.exp(-dt * 3)); Y.uEsmer.value = y ? y.B : 0;
  if (tere.visible) { s.yagDus = Math.max(0, s.yagDus - dt * 3.2); const k = 1 - (y?.erime ?? 1); tere.scale.set(.75 + .4 * k + .25 * (1 - k), Math.max(.02, k), .75 + .4 * k + .25 * (1 - k)); tere.position.set(.62, .10 * k + s.yagDus * s.yagDus * 1.1, -.80); tere.rotation.y = .4 + (1 - k) * .3; if (k < .04 || !y) tere.visible = false; }
  const sk = sakin.matches ? .45 : 1; buhar.u.uZ.value = zaman; buhar.u.uG.value = sinirla(0, 1.15, (s.bn * .75 + s.inis * .5 + (s.dokuyor ? .25 : 0)) * sk) * (1 - .45 * s.kes); buhar.u.uYer.value.set(0, TAVA_Y, 0); buhar.visible = buhar.u.uG.value > .01;
  sic.u.uZ.value = zaman; sic.u.uG.value = s.bn > .15 ? s.bn * .42 * sk + s.inis * .4 : 0; sic.visible = s.asama === 'pisirme' && s.kes < .5 && m.yer === 'tava';
  // kaşık
  s.kasik += sinirla(-dt * 4, dt * 4, (s.dokuyor && s.asama === 'pisirme' && !hareket && y && y.erime > .3 ? 1 : 0) - s.kasik); kasik.visible = s.kasik > .01; if (kasik.visible) { const k = yum(s.kasik), ust = TAVA_Y + s.kal * U; kasik.position.set(m.dokusX * U + karis(1.8, .27, k), ust + karis(1.5, .62, k), karis(-.8, .02, k) + .12 * Math.sin(zaman * 1.1)); kasik.ak.visible = s.kasik > .85; kasik.akU.uZ.value = zaman; kasik.akU.uH.value = .60; }
  S.dugme.visible = cam.aspect >= 1 || s.kes < .4; S.alevU.uZ.value = zaman; S.alevU.uG.value = karis(.25, 1, s.isi); S.alev.visible = s.isi > .02; S.don.rotation.y = -karis(-2.2, 2.2, s.isi);
  ses.guncelle(s.asama === 'pisirme' ? (m.yer === 'tava' ? g + s.inis * .05 : 0) + (m.dokus ? .03 : 0) : 0, s.kopuk && s.asama === 'pisirme' ? s.kopuk * .7 : 0);
  kamera(dt); etiketle(); yaziT += dt; if (yaziT > .12) { yaziT = 0; e.kutle0_oran = e.kutle() / e.kutle0; metin(); }
  V.copy(S.dugme.position).add(P1.set(0, .1, cam.aspect < 1 ? -.70 : .66)).project(cam); $('ates').style.transform = `translate(${(V.x + 1) / 2 * innerWidth}px,${(1 - V.y) / 2 * innerHeight}px) translate(-50%,-50%)`; $('ates').style.opacity = s.asama !== 'pisirme' || s.kes > .3 && (Math.abs(V.x) > .95 || cam.aspect < 1) ? 0 : 1;
}
function kesim(dt) {
  s.kesAnim = Math.min(1, s.kesAnim + dt / (sakin.matches ? .4 : 1.35)); const k = s.kesAnim, in1 = sinirla(0, 1, k / .55), ust = TAHTA_Y + s.kal * U; bicak.visible = k < .72; bicak.rotation.set(0, Math.PI / 2, 0); bicak.position.set(etG.position.x + s.cx, karis(ust + .75, TAHTA_Y + .15, yum(in1)) + (k > .55 ? (k - .55) * 6 : 0), etG.position.z + .25 * Math.sin(in1 * Math.PI * 3) + .1);
  if (k >= .5) { if (!s.kesildi) { s.kesildi = true; dok.hacimYaz(); dok.yuzYaz(0); dok.yuzYaz(1); sonucHesapla(); asama('kesildi'); } parcala(yum(sinirla(0, 1, (k - .55) / .45))); } if (k >= 1) { s.kesAnim = 0; bicak.visible = false; }
}
function parcala(k) { // kitap gibi açılan iki yarım
  gB.visible = true; const c = s.cx; A.kesit('x', 1, c); B.kesit('x', -1, c); for (const q of [A, B]) { q.u.uIsi.value = 0; q.u.uHat.value = 0; q.position.x = -c; }
  const a = 1.36 * k; gA.rotation.y = -a; gB.rotation.y = a; gA.position.set(karis(c, -.53, k), 0, .46 * k); gB.position.set(karis(c, .53, k), 0, .46 * k);
}
yeniEt(); boyut(); asama('hazirlik'); $('ses').setAttribute('aria-pressed', 'false'); // Bütün parçaları bir kez görünmeden çiz: ilk buhar ya da ilk kesitte takılma olmasın
{ const g = [buhar, sic, tere, kasik, bicak, gB, A.kes, B.kes, S.tavaKes], o = g.map(x => x.visible); g.forEach(x => x.visible = true); kasik.ak.visible = true; kamera(.016); cam.position.set(-2, 10, 11); cam.lookAt(-2, 0, 0); r.render(sc, cam); K.ilk = true; g.forEach((x, i) => x.visible = o[i]); }
son = performance.now(); requestAnimationFrame(kare);
if (import.meta.env.DEV) window.etTavada = { s, get m() { return m; }, olcum, S, A, B, ses, cevir, tavayaKoy, tavadanAl, kes, atla(t) { for (let i = 0; i < t / .25; i++) m.adim(.25); dok.yuzYaz(0); dok.yuzYaz(1); dok.hacimYaz(); }, ilerlet, r, sc, cam };
