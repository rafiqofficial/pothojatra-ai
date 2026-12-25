// মাইক্রোফোনের শব্দ ১০২৪ নমুনার টুকরো করে মূল পাতায় পাঠায় (ছোট ছোট টুকরোয় পাতার কাজ বাড়ত)
class Mic extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1024); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      this.buf.set(ch, this.n); this.n += ch.length;
      if (this.n >= 1024) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }
    }
    return true;
  }
}
registerProcessor('mic', Mic);
