// Et, tava, su ve tereyağı için ısı hesabı. SI birimleri, sıcaklık °C.
// Çizimden bağımsızdır; testler doğrudan bu dosyayı çalıştırır.
import { YARI_X, YARI_Y, kenar, yagOrani, degme } from './sekil.js';

export const KAYNAKLI = {
  kDik: 0.404,        // W/mK lif yönüne dik          (AlShehadeh vd., Tablo)
  kLif: 0.500,        // W/mK lif yönünde: kesim lifleri dik kestiği için kalınlık yönü
  csKuru: 2008,       // J/kgK katı protein
  cSu: 4178,          // J/kgK su
  L: 2.257e6,         // J/kg buharlaşma ısısı
  hTava: 900,         // W/m²K et-tava temas katsayısı (Zorrilla ve Singh, Thiffeault aktarımı)
  EaEsmer: 65900,     // J/mol esmerleşme etkinleşme enerjisi (hamur işi ölçümü; ete uyarlandı)
};
export const AYARLI = {
  roKati: 300, roSu: 750, suKalinti: 0.04,
  kKuru: 0.24, kYag: 0.20, roYag: 930, cYag: 2300, suYag: 110,
  hTasinim: 11, yayma: 0.92, kEsmer150: 1 / 150, tauSizma: 800,
  havaT: 24, havaBuhar: 0.0100,
  ocakTepe: 1900,
};
const SIG = 5.67e-8, R = 8.314;
export const doymus = (T) => { // doymuş su buharı yoğunluğu kg/m³
  const t = Math.min(T, 100);
  return 610.94 * Math.exp(17.625 * t / (t + 243.04)) / (461.5 * (t + 273.15));
};
const isinim = (T, Ta) => { const a = T + 273.15, b = Ta + 273.15; return SIG * (a * a + b * b) * (a + b); };

export class Tava {
  constructor(T0 = 215, n = 30, boy = 0.28, yari = 0.132) {
    this.n = n; this.boy = boy; this.d = boy / n; this.yari = yari;
    this.kal = 0.0045; this.k = 52; this.roc = 7200 * 460; // dökme demir
    const N = n * n;
    this.T = new Float64Array(N).fill(T0); this.dE = new Float64Array(N);
    this.ic = new Uint8Array(N); this.ocak = new Float64Array(N); this.ortu = new Float64Array(N);
    let top = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i + .5) * this.d - boy / 2, y = (j + .5) * this.d - boy / 2, r = Math.hypot(x, y), q = j * n + i;
      if (r < yari + this.d * .3) { this.ic[q] = 1; this.ocak[q] = 0.35 + Math.exp(-Math.pow((r - 0.062) / 0.034, 2)); top += this.ocak[q]; }
    }
    for (let q = 0; q < N; q++) this.ocak[q] /= top;
    this.C = this.roc * this.kal * this.d * this.d;
    this.girdi = 0; this.kayip = 0;
  }
  at(x, y) {
    const i = Math.min(this.n - 1, Math.max(0, Math.floor((x + this.boy / 2) / this.d)));
    const j = Math.min(this.n - 1, Math.max(0, Math.floor((y + this.boy / 2) / this.d)));
    return j * this.n + i;
  }
  enerji() { let e = 0; for (let q = 0; q < this.T.length; q++) if (this.ic[q]) e += this.T[q] * this.C; return e; }
  ortalama(r0 = 1) { let s = 0, m = 0; for (let j = 0; j < this.n; j++) for (let i = 0; i < this.n; i++) { const q = j * this.n + i; if (!this.ic[q]) continue; if (Math.hypot(i + .5 - this.n / 2, j + .5 - this.n / 2) * this.d > r0) continue; s += this.T[q]; m++; } return s / m; }
  adim(dt, guc) { // guc W
    const { n, T, dE, ic, d, C } = this, g = this.k * this.kal, A = d * d, Ta = AYARLI.havaT;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const q = j * n + i; if (!ic[q]) continue;
      if (i + 1 < n && ic[q + 1]) { const f = g * (T[q] - T[q + 1]) * dt; dE[q] -= f; dE[q + 1] += f; }
      if (j + 1 < n && ic[q + n]) { const f = g * (T[q] - T[q + n]) * dt; dE[q] -= f; dE[q + n] += f; }
      const h = AYARLI.hTasinim + 0.9 * isinim(T[q], Ta);
      const ic4 = (i > 0 && ic[q - 1] ? 1 : 0) + (i + 1 < n && ic[q + 1] ? 1 : 0) + (j > 0 && ic[q - n] ? 1 : 0) + (j + 1 < n && ic[q + n] ? 1 : 0);
      const yuzey = (1 - this.ortu[q]) + 0.6 + (4 - ic4) * 2.2; // üst, alt ve yan duvar
      const kay = h * A * yuzey * (T[q] - Ta) * dt, gir = guc * this.ocak[q] * dt;
      dE[q] += gir - kay; this.girdi += gir; this.kayip += kay;
    }
    for (let q = 0; q < T.length; q++) if (ic[q]) { T[q] += dE[q] / C; dE[q] = 0; }
  }
}

/** Üç boyutlu et. secenek.duz: tek kolon, sabit özellikli doğrulama kipi. */
export class Et {
  constructor(o = {}) {
    this.kal = o.kalinlik ?? 0.03;
    this.T0 = o.T0 ?? 5;
    this.duz = !!o.duz;
    this.kuruma = o.buharlasma ?? true;
    this.sizma = o.sizma ?? this.kuruma;
    this.sabitK = o.k ?? null; this.sabitRoc = o.roc ?? null;
    this.hUst = o.hUst ?? null;                 // sabit üst katsayı (doğrulama)
    this.hTava = o.hTava ?? KAYNAKLI.hTava;
    this.nx = this.duz ? 1 : (o.nx ?? 58); this.ny = this.duz ? 1 : (o.ny ?? 34); this.nz = o.nz ?? 26;
    const { nx, ny, nz } = this;
    this.bx = this.duz ? 0.01 : 2 * YARI_X * 1.12; this.by = this.duz ? 0.01 : 2 * YARI_Y * 1.14;
    this.dx = this.bx / nx; this.dy = this.by / ny;
    // Yüzeye sıklaşan kalınlık ağı: ilk hücre yaklaşık ilkHucre
    const hedef = o.ilkHucre ?? 0.0004;
    this.beta = 0;
    if (!o.esit) { let a = 0.001, b = 6; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (this.zf(1 / nz, m) > hedef) a = m; else b = m; } this.beta = (a + b) / 2; }
    this.dz = new Float64Array(nz); this.zc = new Float64Array(nz);
    for (let k = 0; k < nz; k++) { const a = this.zf(k / nz), b = this.zf((k + 1) / nz); this.dz[k] = b - a; this.zc[k] = (a + b) / 2; }
    const N = nx * ny * nz, M = nx * ny;
    this.N = N; this.M = M;
    this.T = new Float64Array(N).fill(this.T0); this.Tp = new Float64Array(N).fill(this.T0);
    this.w = new Float64Array(N); this.w0 = new Float64Array(M); this.dE = new Float64Array(N);
    this.K = new Float64Array(N); this.Crho = new Float64Array(N);
    this.ic = new Uint8Array(M); this.yag = new Float64Array(M);
    this.temas = [new Float64Array(M), new Float64Array(M)]; // [alt yüz, üst yüz] değme çarpanı
    this.kaplama = new Float64Array(M);  // kaşıkla dökülen yağın o an örttüğü pay (üst yüz)
    this.sutunlar = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const m = j * nx + i;
      if (this.duz) { this.ic[m] = 1; this.temas[0][m] = this.temas[1][m] = 1; }
      else {
        let t0 = 0, t1 = 0, y = 0, c = 0;
        for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
          const x = (i + (a + .5) / 3) * this.dx - this.bx / 2, yy = (j + (b + .5) / 3) * this.dy - this.by / 2;
          if (kenar(x, yy) > 0) c++;
          t0 += degme(x, yy, 0); t1 += degme(x, yy, 1); y += yagOrani(x, yy);
        }
        this.ic[m] = c >= 5 ? 1 : 0; this.temas[0][m] = t0 / 9; this.temas[1][m] = t1 / 9; this.yag[m] = this.ic[m] ? y / 9 : 0;
      }
      this.w0[m] = AYARLI.roSu * (1 - this.yag[m]) + AYARLI.suYag * this.yag[m];
      for (let k = 0; k < nz; k++) this.w[k * M + m] = this.w0[m];
      if (this.ic[m]) this.sutunlar.push(m);
    }
    this.cevrik = false;        // true ise üst yüz tavada
    this.sayac = { tavadan: 0, yagdan: 0, hava: 0, suyla: 0, buhar: 0, damla: 0 };
    this.buharHizi = 0;         // kg/s, son adım
    this.damlaBirikim = 0;
    this.alan = this.sutunlar.length * this.dx * this.dy;
    this._ozellik();
    this.kutle0 = this.kutle();
    this.dtEn = this._kararli();
  }
  zf(u, b = this.beta) { return b < 1e-3 ? u * this.kal : this.kal * 0.5 * (1 + Math.tanh(b * (2 * u - 1)) / Math.tanh(b)); }
  _ozellik() {
    const { M, nz, K, Crho, w, w0, yag } = this;
    if (this.sabitK) { K.fill(this.sabitK); Crho.fill(this.sabitRoc); return; }
    for (const m of this.sutunlar) {
      const y = yag[m], kI = KAYNAKLI.kLif * (1 - y) + AYARLI.kYag * y;
      const ck = AYARLI.roKati * KAYNAKLI.csKuru * (1 - y) + AYARLI.roYag * AYARLI.cYag * y;
      for (let k = 0; k < nz; k++) { const q = k * M + m, s = w[q] / w0[m]; K[q] = AYARLI.kKuru + (kI - AYARLI.kKuru) * s; Crho[q] = ck + w[q] * KAYNAKLI.cSu; }
    }
  }
  _kararli() {
    let en = 1e9; const C = this.sabitRoc ?? 2.0e6, k = this.sabitK ?? 0.5;
    for (let a = 0; a < this.nz; a++) {
      const d = this.dz[a], u = a ? (d + this.dz[a - 1]) / 2 : 1e9, v = a < this.nz - 1 ? (d + this.dz[a + 1]) / 2 : 1e9;
      const h = (a === 0 || a === this.nz - 1) ? 1 / (1 / (this.hTava * 1.4) + d / 2 / k) : 0;
      en = Math.min(en, C / ((k / u + k / v + h) / d + 2 * k / this.dx ** 2 + 2 * k / this.dy ** 2));
    }
    return en * 0.8;
  }
  enerji() { let e = 0; const A = this.dx * this.dy; for (const m of this.sutunlar) for (let k = 0; k < this.nz; k++) { const q = k * this.M + m; e += this.T[q] * this.Crho[q] * this.dz[k] * A; } return e; }
  kutle() { let e = 0; const A = this.dx * this.dy; for (const m of this.sutunlar) { const ka = AYARLI.roKati * (1 - this.yag[m]) + AYARLI.roYag * this.yag[m]; for (let k = 0; k < this.nz; k++) e += (ka + this.w[k * this.M + m]) * this.dz[k] * A; } return e; }

  /**
   * dt saniye ilerlet. ortam: { tava, yagT, hYag, zemin:{h,T}, kaldirik }
   * tava verilirse alttaki yüz ona değer; Tsabit verilirse sabit sıcaklıklı levha.
   * Dönen: tavadan çekilen enerji hücre başına tavanın dE dizisine yazılır.
   */
  adim(dt, o = {}) {
    const { M, nz, dx, dy, dz, T, dE, K, Crho, w, w0, ic, nx } = this, A = dx * dy, s = this.sayac;
    this._ozellik();
    dE.fill(0);
    const oran = this.sabitK ? 1 : KAYNAKLI.kDik / KAYNAKLI.kLif;
    for (const m of this.sutunlar) {
      const sag = m + 1, alt = m + nx, xi = m % nx;
      const vx = xi + 1 < nx && ic[sag], vy = alt < M && ic[alt];
      for (let k = 0, q = m; k < nz; k++, q += M) {
        if (k + 1 < nz) { const p = q + M; const f = dt * A * (T[q] - T[p]) / (dz[k] / 2 / K[q] + dz[k + 1] / 2 / K[p]); dE[q] -= f; dE[p] += f; }
        if (vx) { const f = dt * oran * dy * dz[k] / dx * (T[q] - T[q + 1]) * 2 * K[q] * K[q + 1] / (K[q] + K[q + 1]); dE[q] -= f; dE[q + 1] += f; }
        if (vy) { const f = dt * oran * dx * dz[k] / dy * (T[q] - T[q + nx]) * 2 * K[q] * K[q + nx] / (K[q] + K[q + nx]); dE[q] -= f; dE[q + nx] += f; }
      }
    }
    const altK = this.cevrik ? nz - 1 : 0, ustK = nz - 1 - altK, tem = this.temas[this.cevrik ? 1 : 0];
    const tava = o.tava, Ta = o.havaT ?? AYARLI.havaT;
    let buhar = 0;
    const havaUcu = (q, k, alan, ort) => {   // havaya bakan hücre: taşınım, ışınım, buharlaşma
      const h = ort ?? (AYARLI.hTasinim + AYARLI.yayma * isinim(T[q], Ta));
      const Ts = T[q] + (Ta - T[q]) * h / (h + 2 * K[q] / dz[k]);
      const f = h * alan * (Ts - Ta) * dt; dE[q] -= f; s.hava -= f;
      if (this.kuruma && ort == null) {
        const m = q % M, a = w[q] / w0[m], km = AYARLI.hTasinim / (1.15 * 1006) * 1.1;
        let dm = km * Math.max(0, doymus(Ts) * Math.min(1, a * 1.3) - AYARLI.havaBuhar) * alan * dt;
        const V = A * dz[k]; dm = Math.min(dm, Math.max(0, w[q] - AYARLI.suKalinti * w0[m]) * V * 0.5);
        const e = dm * (KAYNAKLI.cSu * T[q] + KAYNAKLI.L); w[q] -= dm / V; dE[q] -= e; s.suyla -= e; buhar += dm;
      }
    };
    for (const m of this.sutunlar) {
      const qa = altK * M + m, qu = ustK * M + m;
      if (tava || o.Tsabit != null) {
        const p = tava ? this.tavaHucre[m] : 0, Tt = tava ? tava.T[p] : o.Tsabit;
        const h = this.hTava * tem[m] + (this.duz ? 0 : 25);  // değmeyen yerde ince buhar aralığı
        const f = dt * A * (Tt - T[qa]) / (1 / h + dz[altK] / 2 / K[qa]);
        dE[qa] += f; s.tavadan += f; if (tava) tava.dE[p] -= f;
      } else if (o.zemin) {
        const f = dt * A * (o.zemin.T - T[qa]) / (1 / o.zemin.h + dz[altK] / 2 / K[qa]); dE[qa] += f; s.hava += f;
      } else havaUcu(qa, altK, A, this.hUst);
      const c = this.kaplama[m];
      if (c > 0.001 && o.yagT != null) {
        const f = c * dt * A * (o.yagT - T[qu]) / (1 / (o.hYag ?? 380) + dz[ustK] / 2 / K[qu]); dE[qu] += f; s.yagdan += f;
      }
      havaUcu(qu, ustK, A * (1 - Math.min(1, c)), this.hUst);
      if (!this.duz) { // yan yüzler
        const xi = m % nx; let ac = 0;
        if (xi === 0 || !ic[m - 1]) ac += dy; if (xi === nx - 1 || !ic[m + 1]) ac += dy;
        if (m < nx || !ic[m - nx]) ac += dx; if (m + nx >= M || !ic[m + nx]) ac += dx;
        if (ac) for (let k = 0, q = m; k < nz; k++, q += M) { const h = 20, f = h * ac * 0.8 * dz[k] * (T[q] - (tava ? 55 : Ta)) * dt; dE[q] -= f; s.hava -= f; }
      }
    }
    // Enerjiyi sıcaklığa çevir; su varken 100 °C aşılmaz, fazlası buhar olur
    let damla = 0;
    for (const m of this.sutunlar) {
      const wk = w0[m] * AYARLI.suKalinti;
      const ck = this.sabitRoc ? 0 : AYARLI.roKati * KAYNAKLI.csKuru * (1 - this.yag[m]) + AYARLI.roYag * AYARLI.cYag * this.yag[m];
      for (let k = 0, q = m; k < nz; k++, q += M) {
        const V = A * dz[k];
        let e = T[q] * Crho[q] + dE[q] / V;           // J/m³
        if (this.sabitRoc) { T[q] = e / this.sabitRoc; }
        else {
          let C = ck + w[q] * KAYNAKLI.cSu, t = e / C;
          if (this.kuruma) {
            if (t > 100 && w[q] > wk) {
              const dm = Math.min(w[q] - wk, (e - 100 * C) / KAYNAKLI.L);
              const g = dm * (100 * KAYNAKLI.cSu + KAYNAKLI.L);
              e -= g; w[q] -= dm; buhar += dm * V; s.suyla -= g * V; C = ck + w[q] * KAYNAKLI.cSu; t = e / C;
            }
          }
          if (this.sizma && t > 45) {                 // ısınan protein suyu bırakır, su sızar
            const tut = w0[m] * (1 - 0.40 / (1 + Math.exp(-(t - 63) / 5.5)));
            if (w[q] > tut) { const dm = (w[q] - tut) * dt / AYARLI.tauSizma; w[q] -= dm; damla += dm * V; s.suyla -= dm * V * KAYNAKLI.cSu * t; }
          }
          T[q] = t; Crho[q] = ck + w[q] * KAYNAKLI.cSu;
        }
        if (T[q] > this.Tp[q]) this.Tp[q] = T[q];
      }
    }
    s.buhar += buhar; s.damla += damla; this.damlaBirikim += damla; this.buharHizi = buhar / dt;
  }
  tavayaBagla(tava, x = 0, y = 0) {
    this.tavaHucre = new Int32Array(this.M); tava.ortu.fill(0);
    for (const m of this.sutunlar) {
      const px = ((m % this.nx) + .5) * this.dx - this.bx / 2 + x;
      const py = (((m / this.nx) | 0) + .5) * this.dy - this.by / 2; const wy = (this.cevrik ? -py : py) + y;
      const h = tava.at(px, wy); this.tavaHucre[m] = h; tava.ortu[h] = Math.min(1, tava.ortu[h] + this.dx * this.dy / tava.d ** 2);
    }
  }
  tavadanAyir(tava) { tava.ortu.fill(0); }
  // Kalınlık boyunca okuma (orta bölgenin ortalaması)
  profil(dizi = this.T, yari = 0.012, cx = 0) {
    const p = new Float64Array(this.nz); let c = 0;
    for (const m of this.sutunlar) {
      const x = ((m % this.nx) + .5) * this.dx - this.bx / 2, y = (((m / this.nx) | 0) + .5) * this.dy - this.by / 2;
      if (!this.duz && Math.hypot(x - cx, y + 0.006) > yari) continue; c++;
      for (let k = 0; k < this.nz; k++) p[k] += dizi[k * this.M + m];
    }
    for (let k = 0; k < this.nz; k++) p[k] /= c; return p;
  }
  static oku(p, zc, z) { let k = 0; while (k < zc.length - 2 && zc[k + 1] < z) k++; const t = Math.min(1, Math.max(0, (z - zc[k]) / (zc[k + 1] - zc[k]))); return p[k] + (p[k + 1] - p[k]) * t; }
  merkez(dizi = this.T) { return Et.oku(this.profil(dizi), this.zc, this.kal / 2); }
  soguk(dizi = this.Tp) { let e = 1e9; for (const v of this.profil(dizi)) if (v < e) e = v; return e; }
  yuzey(alt = true) { const p = this.profil(this.T, 0.03); return p[(alt !== this.cevrik) ? 0 : this.nz - 1]; }
  // Gri kuşak: kabukla pembe arasında tepe sıcaklığı 68 °C'yi aşan payın kalınlığı (m, iki yüz toplamı)
  griKusak(esik = 68) { const p = this.profil(this.Tp); let t = 0; for (let k = 0; k < this.nz; k++) if (p[k] > esik) t += this.dz[k]; return t; }
}

export const esmerHizi = (T) => AYARLI.kEsmer150 * Math.exp(-KAYNAKLI.EaEsmer / R * (1 / (T + 273.15) - 1 / 423.15));
export const yanmaHizi = (T) => (1 / 260) * Math.exp(-150000 / R * (1 / (T + 273.15) - 1 / 503.15));

/** Yüzeylerin ince (yaklaşık 1 mm) esmerleşme haritası. Isı hesabına geri etki etmez. */
export class YuzHaritasi {
  constructor(et, yuz, fx = 176, fy = 104) {
    Object.assign(this, { et, yuz, fx, fy });
    const F = fx * fy; this.B = new Float32Array(F); this.Y = new Float32Array(F); this.kuru = new Float32Array(F); this.kat = new Float32Array(F);
    this.c = new Float32Array(F); this.noktalar = []; this.i0 = new Int32Array(F); this.ax = new Float32Array(F); this.ay = new Float32Array(F);
    for (let j = 0; j < fy; j++) for (let i = 0; i < fx; i++) {
      const q = j * fx + i, x = ((i + .5) / fx - .5) * et.bx, y = ((j + .5) / fy - .5) * et.by;
      if (kenar(x, y) < -0.002) continue;
      this.c[q] = degme(x, y, yuz); this.noktalar.push(q);
      const gx = Math.min(et.nx - 1.001, Math.max(0, (x + et.bx / 2) / et.dx - .5)), gy = Math.min(et.ny - 1.001, Math.max(0, (y + et.by / 2) / et.dy - .5));
      this.i0[q] = (gy | 0) * et.nx + (gx | 0); this.ax[q] = gx - (gx | 0); this.ay[q] = gy - (gy | 0);
    }
    this.noktalar = Int32Array.from(this.noktalar);
    this.doldur = new Int32Array(et.M);  // dış hücreler en yakın iç hücreyi okur
    for (let m = 0; m < et.M; m++) {
      if (et.ic[m]) { this.doldur[m] = m; continue; }
      let en = 1e9, b = 0; const mx = m % et.nx, my = (m / et.nx) | 0;
      for (const s of et.sutunlar) { const d = (s % et.nx - mx) ** 2 + (((s / et.nx) | 0) - my) ** 2; if (d < en) { en = d; b = s; } }
      this.doldur[m] = b;
    }
    this.gT = new Float32Array(et.M); this.gW = new Float32Array(et.M); this.gP = new Float32Array(et.M);
  }
  adim(dt, tava, yagT) { // tava yalnız bu yüz alttayken verilir
    const { et, gT, gW, gP } = this, k = this.yuz ? et.nz - 1 : 0, o = k * et.M, dz2 = et.dz[k] / 2;
    for (let m = 0; m < et.M; m++) { const s = this.doldur[m], q = o + s; gT[m] = et.T[q]; gW[m] = et.w[q] / et.w0[s]; if (tava) gP[m] = tava.T[et.tavaHucre[s]]; }
    const nx = et.nx, bil = (g, q) => { const a = this.i0[q], x = this.ax[q], y = this.ay[q]; return (g[a] * (1 - x) + g[a + 1] * x) * (1 - y) + (g[a + nx] * (1 - x) + g[a + nx + 1] * x) * y; };
    let ts = 0;
    for (const q of this.noktalar) {
      const w = bil(gW, q); let T = bil(gT, q); const kuru = 1 - yum(0.05, 0.45, w);
      if (tava) {
        const h = et.hTava * this.c[q] + 25, g = (AYARLI.kKuru + (KAYNAKLI.kLif - AYARLI.kKuru) * w) / dz2;
        const Ts = (h * bil(gP, q) + g * T) / (h + g); T = Math.min(Ts, 100) * (1 - kuru) + Ts * kuru;
      } else if (yagT != null) { const m = this.doldur[this.i0[q]], c = et.kaplama[m]; if (c > 0.01) { this.kat[q] = Math.min(1, this.kat[q] + c * dt * 0.10); const g = AYARLI.kKuru / dz2; T += (yagT - T) * c * 380 / (380 + g) * kuru; } }
      this.kuru[q] = kuru; ts += T;
      if (T > 60) { this.B[q] += dt * esmerHizi(T) * (0.02 + 0.98 * kuru); if (T > 170) this.Y[q] += dt * yanmaHizi(T) * kuru; }
    }
    this.ortT = ts / this.noktalar.length;
  }
  ortB() { let s = 0; for (const q of this.noktalar) s += this.B[q]; return s / this.noktalar.length; }
}
const yum = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Mutfak: tava + et + tereyağı + sızan su. Arayüz bunu sürer. */
export class Mutfak {
  constructor(o = {}) {
    this.tava = new Tava(o.tavaT ?? 215, o.tavaN); this.isi = o.isi ?? 0.55;
    this.yeniEt(o);
  }
  yeniEt(o = {}) {
    this.et = new Et(o); this.yuz = [new YuzHaritasi(this.et, 0), new YuzHaritasi(this.et, 1)];
    this.yer = 'tahta'; this.t = 0; this.tavaSuresi = 0; this.dinlenme = 0; this.kaldirik = false;
    this.su = 0; this.yag = null; this.buhar = 0; this.dokus = 0; this.dokusX = 0; this.dokusY = 0; this.cevirme = 0;
    this.gir = 0; this.artan = 0;
  }
  koy() { this.yer = 'tava'; this.et.tavayaBagla(this.tava); }
  cevir() { this.et.cevrik = !this.et.cevrik; this.cevirme++; if (this.yer === 'tava') this.et.tavayaBagla(this.tava); }
  kaldir(v) { this.kaldirik = v; if (this.yer !== 'tava') return; if (v) this.et.tavadanAyir(this.tava); else this.et.tavayaBagla(this.tava); }
  al() { this.et.tavadanAyir(this.tava); this.yer = 'dinlenme'; this.dokus = 0; this.kaldirik = false; }
  tereyagi() { const y = this.yag; if (!y) this.yag = { m: 0.035, T: 12, su: 0.035 * 0.16, B: 0, erime: 0 }; else { const k = 0.02, C1 = y.m * 2300, C2 = k * 2300; y.T = (y.T * C1 + 12 * C2) / (C1 + C2); y.m += k; y.su += k * 0.16; y.erime *= 0.5; y.B *= 0.65; } }
  ilerle(sure) {
    this.artan += sure; const dt = Math.min(this.et.dtEn, 0.25); let n = 0;
    while (this.artan >= dt && n < 40) { this.adim(dt); this.artan -= dt; n++; }
    if (n === 40) this.artan = 0; return n;
  }
  adim(dt) {
    const { tava, et } = this, tavada = this.yer === 'tava' && !this.kaldirik;
    this.t += dt; let buhar = 0;
    // kaşık: yağın düştüğü bölge
    if (this.dokus > 0 && this.yag && this.yag.erime > 0.3 && this.yer === 'tava') {
      for (const m of et.sutunlar) { const x = ((m % et.nx) + .5) * et.dx - et.bx / 2, y = (((m / et.nx) | 0) + .5) * et.dy - et.by / 2; const r2 = (x - this.dokusX) ** 2 + (y - this.dokusY) ** 2; et.kaplama[m] += (Math.exp(-r2 / 0.00075) * this.dokus - et.kaplama[m]) * Math.min(1, dt * 1.6); }
    } else for (const m of et.sutunlar) et.kaplama[m] *= Math.exp(-dt * 0.35);
    const yagT = this.yag ? this.yag.T : null, once = et.sayac.yagdan;
    if (this.yer === 'tava') et.adim(dt, tavada ? { tava, yagT } : { yagT });
    else if (this.yer === 'dinlenme') et.adim(dt, { zemin: { h: 14, T: AYARLI.havaT } });
    const dolu = this.yer !== 'tahta';
    if (dolu) {
      const altYuz = et.cevrik ? 1 : 0;
      const ust = this.yuz[1 - altYuz], alt = this.yuz[altYuz];
      if (tavada) alt.adim(dt, tava, null); else this.bekAlt = (this.bekAlt ?? 0) + dt;
      this.bekUst = (this.bekUst ?? 0) + dt;  // havaya bakan yüz yavaş değişir, dört adımda bir yeter
      if (this.bekUst > 0.9 || this.dokus > 0) { ust.adim(this.bekUst, null, this.yer === 'tava' ? yagT : null); this.bekUst = 0; }
      if (this.bekAlt > 0.9) { alt.adim(this.bekAlt, null, null); this.bekAlt = 0; }
      if (tavada) buhar += et.buharHizi;
    }
    if (this.yer === 'tava') { this.su += et.damlaBirikim; this.tavaSuresi += dt; }
    else if (this.yer === 'dinlenme') { this.dinlenme += dt; }
    et.damlaBirikim = 0;
    // Tavaya sızan su
    if (this.su > 1e-7) {
      const Tt = tava.ortalama(0.09), g = Math.min(this.su, Math.max(0, Tt - 100) * 1500 * Math.min(0.02, this.su / 0.25) / KAYNAKLI.L * dt);
      this.su -= g; buhar += g / dt; this._tavadanCek(g * KAYNAKLI.L);
    }
    // Tereyağı
    if (this.yag) {
      const y = this.yag; const Tt = tava.ortalama(0.09); let e = (Tt - y.T) * 11 * dt; this._tavadanCek(e);
      e -= et.sayac.yagdan - once; const C = y.m * 2300; let T = y.T + e / C;
      if (y.erime < 1) { const er = Math.min(1 - y.erime, Math.max(0, T - 32) * C / (y.m * 80000)); y.erime += er; T -= er * y.m * 80000 / C; }
      if (T > 102 && y.su > 0) { const g = Math.min(y.su, (T - 102) * C / KAYNAKLI.L * 0.022); y.su -= g; T -= g * KAYNAKLI.L / C; buhar += g / dt; }
      y.T = T; y.B += dt * 0.24 * Math.exp(-90000 / R * (1 / (T + 273.15) - 1 / 423.15)) / 60;
    }
    tava.adim(dt, this.guc());
    this.buhar = buhar; this.tavaya = tavada;
  }
  guc() { return AYARLI.ocakTepe * this.isi; }
  _tavadanCek(J) { const t = this.tava; if (!this._ic) { this._ic = []; for (let j = 0; j < t.n; j++) for (let i = 0; i < t.n; i++) { const q = j * t.n + i; if (t.ic[q] && Math.hypot(i + .5 - t.n / 2, j + .5 - t.n / 2) * t.d < 0.1) this._ic.push(q); } } for (const q of this._ic) t.dE[q] -= J / this._ic.length; }
}

export function pismeAdi(T) { // tepe merkez sıcaklığı → ad
  if (T < 46) return 'Çiğe yakın'; if (T < 55) return 'Az pişmiş'; if (T < 60) return 'Orta az pişmiş';
  if (T < 65) return 'Orta pişmiş'; if (T < 71) return 'Orta iyi pişmiş'; return 'İyi pişmiş';
}
