/* Triplem VIP · Triplem's Jarvis microphone: turns the device's sound into 16 kHz, 16-bit mono pieces of 40 ms. */
class JarvisMic extends AudioWorkletProcessor {
  constructor() { super(); this.step = sampleRate / 16000; this.pos = 0; this.prev = 0; this.sum = 0; this.n = 0; this.out = new Int16Array(640); this.len = 0; this.energy = 0; }
  push(v) {
    this.energy += v * v; this.out[this.len++] = Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
    if (this.len === 640) { const b = this.out.buffer; this.port.postMessage({ pcm: b, level: Math.sqrt(this.energy / 640) }, [b]); this.out = new Int16Array(640); this.len = 0; this.energy = 0; }
  }
  process(inputs) {
    const x = inputs[0] && inputs[0][0]; if (!x) return true;
    // averaging over each output step is a simple low-pass filter, enough for speech
    for (let i = 0; i < x.length; i++) {
      this.sum += x[i]; this.n++; this.pos += 1;
      if (this.pos >= this.step) { this.pos -= this.step; this.push(this.sum / this.n); this.sum = 0; this.n = 0; }
    }
    return true;
  }
}
registerProcessor("jarvis-mic", JarvisMic);
