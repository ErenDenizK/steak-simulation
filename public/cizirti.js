// Cızırtı: her kabarcık patlaması ayrı bir darbe. Saniyedeki darbe sayısı buharlaşma hızından gelir.
class Cizirti extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [{ name: 'buhar', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }, { name: 'kopuk', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }]; }
  constructor() { super(); this.e = 0; this.k = 0; this.a = [0, 0]; this.b = [0, 0]; this.c = [0, 0]; this.p = 0; this.d = 0; this.y = 0; }
  process(_, cikis, par) {
    const o = cikis[0], n = o[0].length, B = par.buhar[0], K = par.kopuk[0], sr = sampleRate;
    const la = (90 + 5200 * B * B + 500 * B) * (B > .002 ? 1 : 0) / sr, lb = (0.4 + 26 * B) * (B > .01 ? 1 : 0) / sr, lk = 420 * K / sr;
    const rez = (s, x, f, r) => { const w = 2 * Math.PI * f / sr; const y = x * (1 - r) + 2 * r * Math.cos(w) * s[0] - r * r * s[1]; s[1] = s[0]; s[0] = y; return y; };
    for (let i = 0; i < n; i++) {
      if (Math.random() < la) this.e += Math.pow(Math.random(), 3) * .9;       // küçük kabarcıklar
      if (Math.random() < lb) { this.p += .5 + Math.random(); }                 // tek tük çıtırtı
      if (Math.random() < lk) this.k += Math.random() * .5;                     // tereyağı köpüğü
      const g = Math.random() * 2 - 1; this.e *= .965; this.p *= .988; this.k *= .990;
      const h = rez(this.a, g * this.e, 5200, .72) + .8 * rez(this.b, g * this.e, 8600, .55), c = rez(this.c, g * this.p, 2300, .93) * 2.2, f = g * this.k * .10;
      this.d += .22 * (f - this.d); const x = h * .30 + c * .42 + this.d; this.y = Math.tanh(x * 1.1);
      for (const ch of o) ch[i] = this.y;
    } return true;
  }
}
registerProcessor('cizirti', Cizirti);
