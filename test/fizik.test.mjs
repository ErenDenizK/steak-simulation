import test from 'node:test';
import assert from 'node:assert/strict';
import { Et, Tava, Mutfak } from '../src/fizik.js';

const yaz = (...a) => console.log('   ', ...a);
const pisir = (o, plan, dinlen = 600) => {
  const m = new Mutfak({ isi: 0.45, ...o }); m.koy();
  for (const s of plan) { for (let t = 0; t < s - 1e-9; t += 0.25) m.adim(0.25); if (s !== plan.at(-1)) m.cevir(); }
  const cikis = m.et.merkez(); const kayipTava = 1 - m.et.kutle() / m.et.kutle0; m.al(); let tepe = cikis, tTepe = 0;
  for (let t = 0; t < dinlen; t += 0.25) { m.adim(0.25); const c = m.et.merkez(); if (c > tepe) { tepe = c; tTepe = t; } }
  return { m, cikis, tepe, tTepe, gri: m.et.griKusak() * 1000, kayip: kayipTava * 100 };
};
const esitPlan = (n, toplam) => Array.from({ length: n }, (_, i) => toplam / n + i * 1e-7);

test('analitik çözüm: iki yüzü aniden ısıtılan levha', () => {
  // Yüz sıcaklığı sabit (h çok büyük), Fourier serisiyle karşılaştırma
  const L = 0.03, k = 0.45, roc = 3.6e6, a = k / roc, Ts = 90, T0 = 5;
  const seri = (z, t) => { let s = 0; for (let n = 1; n < 400; n += 2) s += 4 / (n * Math.PI) * Math.sin(n * Math.PI * z / L) * Math.exp(-((n * Math.PI / L) ** 2) * a * t); return Ts + (T0 - Ts) * s; };
  const hata = (nz) => {
    const et = new Et({ duz: true, kalinlik: L, T0, k, roc, buharlasma: false, nz, esit: true, hTava: 1e9, hUst: 1e9 });
    const dt = 0.2 * (L / nz) ** 2 / a, N = Math.round(300 / dt);
    for (let i = 0; i < N; i++) et.adim(300 / N, { Tsabit: Ts, havaT: Ts });
    let e = 0; for (let q = 0; q < nz; q++) e = Math.max(e, Math.abs(et.T[q] - seri(et.zc[q], 300))); return e;
  };
  const h = [10, 20, 40].map(hata); yaz('en büyük hata °C, nz=10/20/40:', h.map(v => v.toFixed(4)).join(' / '), ' oranlar', (h[0] / h[1]).toFixed(2), (h[1] / h[2]).toFixed(2));
  assert.ok(h[2] < 0.05); assert.ok(h[0] / h[1] > 3 && h[1] / h[2] > 3, 'ikinci derece yakınsama');
});

test('yayımlanmış sonuç: Thiffeault köftesi (1 cm, 200 °C, h=900/60)', () => {
  const kos = (plan) => { // bütün noktalar en az bir kez 70 °C görene kadar süre
    const et = new Et({ duz: true, kalinlik: 0.01, T0: 25, k: 0.416, roc: 3.4533e6, buharlasma: false, nz: 60, esit: true, hTava: 900, hUst: 60 });
    let t = 0, i = 0, son = 0; const dt = 0.02;
    while (t < 600) { et.adim(dt, { Tsabit: 200, havaT: 25 }); t += dt; const yz = Et => Et.T[Et.nz - 1] + (25 - Et.T[Et.nz - 1]) * 60 / (60 + 2 * 0.416 / Et.dz[0]); // son ısınan nokta havaya bakan yüzeydir
      if (et.Tp.every(v => v >= 70) && (plan.length || yz(et) >= 70)) return t; if (i < plan.length && t - son >= plan[i]) { et.cevrik = !et.cevrik; son = t; i++; } }
    return Infinity;
  };
  const hic = kos([]); let tek = 1e9, an = 0; for (let f = 20; f < 60; f += 1) { const t = kos([f]); if (t < tek) { tek = t; an = f; } }
  let cok = 1e9; for (const son of [4, 5, 6, 7]) for (let p = 2.4; p < 3.6; p += 0.1) { const t = kos(Array(19).fill(p)); cok = Math.min(cok, t); }
  yaz(`çevirmeden ${hic.toFixed(1)} s (yayın 283), tek çevirme ${tek.toFixed(1)} s, ${an}. saniyede (yayın 80,5), 19 çevirme ${cok.toFixed(1)} s (yayın sınırı 63)`);
  assert.ok(Math.abs(hic - 283) < 4); assert.ok(Math.abs(tek - 80.5) < 1.5); assert.ok(cok > 62 && cok < 68);
});

test('enerji dengesi: et ve tava, buharlaşma açıkken', () => {
  const tava = new Tava(215), et = new Et({ kalinlik: 0.03, T0: 5 }); et.tavayaBagla(tava);
  const E0 = et.enerji(), P0 = tava.enerji(), M0 = et.kutle();
  for (let i = 0; i < 1200; i++) { if (i === 600) { et.cevrik = true; et.tavayaBagla(tava); } et.adim(0.25, { tava }); tava.adim(0.25, 850); }
  const s = et.sayac, giren = s.tavadan + s.yagdan, dE = et.enerji() - E0;
  const artik = Math.abs(dE - (s.tavadan + s.yagdan + s.hava + s.suyla)) / giren;
  const tArtik = Math.abs(tava.enerji() - P0 - (tava.girdi - tava.kayip - s.tavadan)) / tava.girdi;
  const mArtik = Math.abs(M0 - et.kutle() - s.buhar - s.damla) / M0;
  yaz(`tavadan ${(giren / 1000).toFixed(1)} kJ; ette kalan ${(dE / 1000).toFixed(1)}, suyla giden ${(-s.suyla / 1000).toFixed(1)}, havaya ${(-s.hava / 1000).toFixed(1)} kJ`);
  yaz(`bağıl artık: et ${artik.toExponential(1)}, tava ${tArtik.toExponential(1)}, kütle ${mArtik.toExponential(1)}`);
  assert.ok(artik < 1e-9 && tArtik < 1e-9 && mArtik < 1e-9);
});

test('ağ inceltme: tam model, kalınlık yönü', () => {
  const kos = (nz, ilk) => { const et = new Et({ duz: true, kalinlik: 0.03, T0: 5, nz, ilkHucre: ilk }); const dt = Math.min(0.1, et.dtEn * 0.8), n = Math.round(240 / dt);
    for (let f = 0; f < 2; f++) { for (let i = 0; i < n; i++) et.adim(240 / n, { Tsabit: 215 }); et.cevrik = !et.cevrik; } return { c: et.merkez(), g: et.griKusak() * 1000, m: et.sayac.buhar / (et.dx * et.dy) }; };
  const r = [[18, 6e-4], [26, 4e-4], [52, 2e-4], [104, 1e-4]].map(a => kos(...a));
  r.forEach((x, i) => yaz(`nz=${[18, 26, 52, 104][i]}: merkez ${x.c.toFixed(2)} °C, buhar ${x.m.toFixed(3)} kg/m²`));
  assert.ok(Math.abs(r[1].c - r[3].c) < 1.0, 'oyundaki ağ ince ağa 1 °C yakın'); assert.ok(Math.abs(r[2].c - r[3].c) <= Math.abs(r[0].c - r[3].c));
  assert.ok(Math.abs(r[1].m / r[3].m - 1) < 0.08);
});

test('yüzey su bitene kadar 100 °C\'yi aşmaz', () => {
  const et = new Et({ duz: true, kalinlik: 0.03, T0: 5 }); let ihlal = 0, kuruma = null, enFazlaIslak = 0;
  for (let i = 0; i < 3000; i++) { et.adim(0.1, { Tsabit: 230 }); for (let k = 0; k < et.nz; k++) { const islak = et.w[k] > et.w0[0] * 0.0401; if (islak) { enFazlaIslak = Math.max(enFazlaIslak, et.T[k]); if (et.T[k] > 100.0001) ihlal++; } } if (kuruma == null && et.w[0] < et.w0[0] * 0.05) kuruma = i * 0.1; }
  yaz(`ıslak hücrede en yüksek ${enFazlaIslak.toFixed(2)} °C, ilk 0,4 mm ${kuruma.toFixed(1)} s'de kurudu, sonra yüzey ${et.T[0].toFixed(0)} °C`);
  assert.equal(ihlal, 0); assert.ok(et.T[0] > 140);
});

test('soğuk et değince tava soğur', () => {
  const m = new Mutfak({ kalinlik: 0.03, T0: 5, isi: 0.45 }); const once = m.tava.ortalama(0.05); m.koy(); let dip = once, an = 0;
  for (let i = 0; i < 480; i++) { m.adim(0.25); const t = m.tava.ortalama(0.05); if (t < dip) { dip = t; an = i / 4; } }
  yaz(`etin altı ${once.toFixed(0)} → ${dip.toFixed(0)} °C (${an.toFixed(0)}. saniye)`); assert.ok(once - dip > 20);
});

test('kalın ve ince', () => {
  const ince = pisir({ kalinlik: 0.02, T0: 5 }, [150, 150.001]), kalin = pisir({ kalinlik: 0.045, T0: 5 }, [150, 150.001]);
  yaz(`2 cm: tepe ${ince.tepe.toFixed(1)} °C, 4,5 cm: tepe ${kalin.tepe.toFixed(1)} °C (yüz başına 2,5 dk)`); assert.ok(ince.tepe > kalin.tepe + 20);
});

test('buzdolabından ve oda sıcaklığından', () => {
  const a = pisir({ kalinlik: 0.03, T0: 4 }, [300, 300.001]), b = pisir({ kalinlik: 0.03, T0: 20 }, [300, 300.001]);
  yaz(`4 °C: ${a.tepe.toFixed(1)}, 20 °C: ${b.tepe.toFixed(1)} °C (yüz başına 5 dk)`); assert.ok(b.tepe - a.tepe > 4 && b.tepe - a.tepe < 16);
});

test('sık çevirme: aynı merkez sıcaklığına daha kısa sürede, daha ince gri kuşakla', () => {
  const a = pisir({ kalinlik: 0.03, T0: 5 }, [300, 300.001], 480), b = pisir({ kalinlik: 0.03, T0: 5 }, esitPlan(20, 600), 480);
  yaz(`tek çevirme 10 dk: çıkışta ${a.cikis.toFixed(1)}, tepe ${a.tepe.toFixed(1)} °C, gri ${a.gri.toFixed(1)} mm`);
  yaz(`30 s'de bir 10 dk: çıkışta ${b.cikis.toFixed(1)}, tepe ${b.tepe.toFixed(1)} °C, gri ${b.gri.toFixed(1)} mm`);
  let c; for (const n of [14, 15, 16, 17, 18]) { c = pisir({ kalinlik: 0.03, T0: 5 }, esitPlan(n, n * 30), 480); if (c.tepe >= a.tepe - 0.7) { yaz(`30 s'de bir ${n / 2} dk: tepe ${c.tepe.toFixed(1)} °C, gri ${c.gri.toFixed(1)} mm`); break; } }
  assert.ok(b.cikis > a.cikis); assert.ok(c.gri < a.gri); assert.ok(Math.abs(c.tepe - a.tepe) < 4);
});

test('dinlenirken merkez ısınmayı sürdürür', () => {
  const a = pisir({ kalinlik: 0.03, T0: 5 }, [330, 330.001]), b = pisir({ kalinlik: 0.045, T0: 5, isi: 0.4 }, [480, 480.001], 900);
  yaz(`3 cm: ${a.cikis.toFixed(1)} → ${a.tepe.toFixed(1)} °C, ${(a.tTepe / 60).toFixed(1)} dk sonra`); yaz(`4,5 cm: ${b.cikis.toFixed(1)} → ${b.tepe.toFixed(1)} °C, ${(b.tTepe / 60).toFixed(1)} dk sonra`);
  assert.ok(a.tepe - a.cikis > 3); assert.ok(b.tepe > b.cikis);
});

test('ölçülmüş biftekle karşılaştırma: 19 mm, su kaybı (Moya vd. 2021)', () => {
  // yayın: merkez 30/44/57 °C iken su kaybı %4±2 / 8±1 / 11±2. Tava ayarları yayının özetinde yok.
  const m = new Mutfak({ kalinlik: 0.019, T0: 8, isi: 0.45 }); m.koy(); const h = [30, 44, 57], s = [];
  for (let t = 0; t < 900 && s.length < 3; t += 0.25) { m.adim(0.25); if (Math.abs(t - 120) < 0.1) m.cevir(); if (m.et.merkez() >= h[s.length]) s.push(100 * (1 - m.et.kutle() / m.et.kutle0)); }
  yaz('modelde su kaybı %:', s.map(v => v.toFixed(1)).join(' / '), '— ölçüm 4±2 / 8±1 / 11±2'); assert.equal(s.length, 3); assert.ok(s[0] < s[1] && s[1] < s[2]);
});
