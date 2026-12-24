// Ses ilk dokunuşa kadar hiç açılmaz.
export class Ses {
  constructor() { this.kisik = false; this.ctx = null; }
  async ac() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; this.ctx = new C();
    this.cikis = this.ctx.createGain(); this.cikis.gain.value = this.kisik ? 0 : .8; this.cikis.connect(this.ctx.destination);
    try { await this.ctx.audioWorklet.addModule(import.meta.env.BASE_URL + 'cizirti.js'); this.d = new AudioWorkletNode(this.ctx, 'cizirti'); this.d.connect(this.cikis); } catch (e) { console.warn('Ses açılamadı', e); }
  }
  sustur(v) { this.kisik = v; if (this.ctx) this.cikis.gain.setTargetAtTime(v ? 0 : .8, this.ctx.currentTime, .05); }
  // buharlaşma g/s, köpük 0..1
  guncelle(gs, kopuk) { this.duzey = Math.min(1, Math.max(0, gs / .16)); if (!this.d) return; const t = this.ctx.currentTime; this.d.parameters.get('buhar').setTargetAtTime(this.duzey, t, .06); this.d.parameters.get('kopuk').setTargetAtTime(kopuk, t, .1); }
}
