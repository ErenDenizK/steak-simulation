// Etin biçimi: kontrfile dış çizgisi, yağ şeridi ve yüzey kabartısı.
// Hem ısı hesabı hem çizim aynı fonksiyonları kullanır. Uzunluklar metre.

export const YARI_X = 0.088;
export const YARI_Y = 0.050;

function hash(ix, iy, s) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(s, 2147483647 / 7 | 0);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
export function gurultu(x, y, s) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, s), b = hash(ix + 1, iy, s), c = hash(ix, iy + 1, s), d = hash(ix + 1, iy + 1, s);
  return (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy) * 2 - 1;
}
export function fbm(x, y, s, n = 4) {
  let a = 0.5, t = 0;
  for (let i = 0; i < n; i++) { t += a * gurultu(x, y, s + i * 17); x = x * 2.03 + 11.3; y = y * 2.03 + 5.1; a *= 0.5; }
  return t;
}
export const yumusak = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Elle çizilmiş kontrfile dilimi (mm): bir uçta geniş, öbür uca doğru incelen; düz kenarda yağ
const NOKTA = [[85, -15], [74, -29], [50, -39], [18, -44], [-16, -44], [-48, -39], [-73, -27], [-86, -6], [-84, 17], [-69, 36], [-44, 47], [-14, 47], [12, 38], [34, 27], [57, 21], [77, 11], [87, -2]];
const CIZGI = (() => {
  const p = NOKTA.map(([x, y]) => [Math.atan2(y, x), Math.hypot(x, y) / 1000]).sort((a, b) => a[0] - b[0]), n = p.length, N = 720, r = new Float64Array(N);
  const al = (i) => { const k = Math.floor(i / n), q = p[i - k * n]; return [q[0] + k * 2 * Math.PI, q[1]]; };
  for (let j = 0; j < N; j++) {
    const th = -Math.PI + j / N * 2 * Math.PI; let i = -1; while (al(i + 1)[0] <= th) i++;
    const [t0, r0] = al(i - 1), [t1, r1] = al(i), [t2, r2] = al(i + 1), [t3, r3] = al(i + 2), u = (th - t1) / (t2 - t1), w = t2 - t1;
    const m1 = (r2 - r0) / (t2 - t0) * w, m2 = (r3 - r1) / (t3 - t1) * w, u2 = u * u, u3 = u2 * u;
    r[j] = (2 * u3 - 3 * u2 + 1) * r1 + (u3 - 2 * u2 + u) * m1 + (3 * u2 - 2 * u3) * r2 + (u3 - u2) * m2;
  }
  return r;
})();
// Merkezden th yönündeki dış çizgi yarıçapı
export function yaricap(th) {
  const N = CIZGI.length, f = ((th / (2 * Math.PI) + 0.5) % 1 + 1) % 1 * N, i = Math.floor(f) % N, t = f - Math.floor(f);
  return CIZGI[i] * (1 - t) + CIZGI[(i + 1) % N] * t + 0.0011 * Math.sin(7 * th + 1) + 0.0007 * Math.sin(13 * th + 2);
}
// Dış çizgiye uzaklık (içeride artı) ve yağ oranı
export function kenar(x, y) {
  const r = Math.hypot(x, y), th = Math.atan2(y, x);
  return yaricap(th) - r;
}
export function yagOrani(x, y) {
  const th = Math.atan2(y, x), dy = y - yaricap(th) * Math.sin(th); // alt kenara düşey uzaklık
  const yan = yumusak(-2.95, -2.45, th) * (1 - yumusak(-0.75, -0.22, th));
  const kal = (0.0092 - 0.028 * x + 0.0034 * fbm(x * 42, 2.2, 5, 3)) * yan;
  const serit = 1 - yumusak(kal - 0.0014, kal + 0.0012, Math.abs(dy) + 0.0022 * fbm(x * 120, y * 120, 9, 3));
  return y < 0 ? serit * yumusak(0.0015, 0.0060, kal) : 0;
}
// Kabartı (m). yuz: 0 alt yüz, 1 üst yüz
export function kabarti(x, y, yuz) {
  const s = yuz ? 101 : 211;
  const yag = yagOrani(x, y);
  const lif = fbm(x * 95 + y * 40, y * 210 - x * 60, s + 3, 3) * 0.55;
  const iri = fbm(x * 34, y * 34, s, 3) * 1.25;
  const oluk = -0.9 * Math.exp(-Math.pow((yag - 0.5) / 0.28, 2));
  return (iri + lif * (1 - 0.7 * yag) + oluk + 0.35 * yag) * 0.85e-3;
}
// Yalnız çizimde kullanılan iri kabartı (m): kas demetleri, aralarındaki yarıklar, kalınlık dalgası
export function dalga(x, y, yuz) {
  const s = yuz ? 401 : 523, u = x + 0.006 * fbm(x * 60, y * 60, s + 1, 2), v = y + 0.006 * fbm(x * 60, y * 60, s + 2, 2);
  const yarik = Math.pow(1 - Math.min(1, Math.abs(gurultu(u * 62, v * 88, s + 5)) * 2.6), 2), ince = Math.pow(1 - Math.min(1, Math.abs(gurultu(u * 150, v * 190, s + 9)) * 2.4), 2);
  return (1.0 * gurultu(x * 21, y * 24, s) - 0.42 * yarik - 0.16 * ince) * 1e-3 * (1 - 0.6 * yagOrani(x, y));
}
// Tavaya değme çarpanı: çıkıntılar iyi değer, çukurlar ve yuvarlak kenar değmez
export function degme(x, y, yuz) {
  const d = kenar(x, y);
  if (d <= 0) return 0;
  const k = kabarti(x, y, yuz) * 1000;
  const t = 0.52 + 0.80 * yumusak(-1.25, 0.75, k);
  return t * (0.06 + 0.94 * yumusak(0.0015, 0.0075, d));
}
