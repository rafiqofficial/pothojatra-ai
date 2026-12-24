// অফলাইন বাংলা কথা চেনা: Zipformer transducer (Vosk small streaming bn), ONNX Runtime Web দিয়ে।
// ব্রাউজারের worker আর Node (পরীক্ষা) দুই জায়গায় চলে। শব্দ ফোনের বাইরে যায় না।
'use strict';

// ---------- শব্দ → ৮০ ব্যান্ডের log-mel (Kaldi fbank-এর মতো: ২৫ms জানালা, ১০ms ধাপ, povey) ----------
const Fbank = (() => {
  const SR = 16000, WIN = 400, HOP = 160, NFFT = 512, BINS = 80, LOW = 20, HIGH = SR / 2 - 400, PRE = 0.97;
  const window_ = new Float32Array(WIN);
  for (let i = 0; i < WIN; i++) window_[i] = Math.pow(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1)), 0.85);
  const mel = (f) => 1127 * Math.log(1 + f / 700);
  const filters = [];
  {
    const lo = mel(LOW), hi = mel(HIGH), d = (hi - lo) / (BINS + 1), df = SR / NFFT;
    for (let b = 0; b < BINS; b++) {
      const l = lo + b * d, c = l + d, r = c + d, w = [];
      let start = -1;
      for (let k = 0; k < NFFT / 2; k++) {
        const m = mel(k * df);
        if (m > l && m < r) { if (start < 0) start = k; w.push(m <= c ? (m - l) / (c - l) : (r - m) / (r - c)); }
      }
      filters.push({ start, w: Float32Array.from(w) });
    }
  }
  const cos = new Float64Array(NFFT / 2), sin = new Float64Array(NFFT / 2);
  for (let i = 0; i < NFFT / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / NFFT); sin[i] = Math.sin((2 * Math.PI * i) / NFFT); }
  function fft(re, im) {
    for (let i = 1, j = 0; i < NFFT; i++) {
      let bit = NFFT >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= NFFT; len <<= 1) {
      const h = len >> 1, step = NFFT / len;
      for (let i = 0; i < NFFT; i += len) for (let k = 0; k < h; k++) {
        const c = cos[k * step], s = -sin[k * step], a = i + k, b = a + h;
        const tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
  // samples: −১..১, ১৬kHz। snip_edges=false (দুই প্রান্তে আয়নার মতো ভরা)।
  function compute(samples) {
    const n = samples.length, frames = Math.floor((n + HOP / 2) / HOP);
    const out = new Float32Array(frames * BINS);
    const re = new Float64Array(NFFT), im = new Float64Array(NFFT), fr = new Float64Array(WIN);
    const at = (i) => { while (i < 0 || i >= n) i = i < 0 ? -i - 1 : 2 * n - 1 - i; return samples[i]; };
    for (let f = 0; f < frames; f++) {
      const s0 = f * HOP + HOP / 2 - WIN / 2;
      let mean = 0;
      for (let i = 0; i < WIN; i++) { fr[i] = at(s0 + i); mean += fr[i]; }
      mean /= WIN;
      for (let i = 0; i < WIN; i++) fr[i] -= mean;
      re.fill(0); im.fill(0);
      for (let i = WIN - 1; i > 0; i--) re[i] = (fr[i] - PRE * fr[i - 1]) * window_[i];
      re[0] = (fr[0] - PRE * fr[0]) * window_[0];
      fft(re, im);
      for (let b = 0; b < BINS; b++) {
        const { start, w } = filters[b];
        let e = 0;
        for (let k = 0; k < w.length; k++) e += w[k] * (re[start + k] ** 2 + im[start + k] ** 2);
        out[f * BINS + b] = Math.log(Math.max(e, 1.1920929e-7));
      }
    }
    return { data: out, frames };
  }
  return { compute, BINS, SR };
})();

// ---------- মডেল ----------
// files: { encoder, decoder, joiner: ArrayBuffer/Uint8Array, tokens: string }
async function createRecognizer(ort, files) {
  const opt = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
  const enc = await ort.InferenceSession.create(files.encoder, opt);
  const dec = await ort.InferenceSession.create(files.decoder, opt);
  const joi = await ort.InferenceSession.create(files.joiner, opt);
  const vocab = [];
  for (const line of files.tokens.split('\n')) {
    const i = line.lastIndexOf(' ');
    if (i > 0) vocab[+line.slice(i + 1)] = line.slice(0, i);
  }
  const T = 77, SHIFT = 64;
  const LAYERS = { dims: [192, 256, 256, 256, 256, 256], left: [128, 64, 32, 16, 32, 64], heads: [4, 4, 4, 8, 4, 4], kernel: [31, 31, 15, 15, 15, 31] };
  function initStates() {
    const st = {};
    const f = (name, dims) => { st[name] = new ort.Tensor('float32', new Float32Array(dims.reduce((a, b) => a * b, 1)), dims); };
    let i = 0;
    for (let s = 0; s < 6; s++) for (let k = 0; k < 2; k++, i++) {
      const L = LAYERS.left[s], d = LAYERS.dims[s], h = LAYERS.heads[s], c = Math.floor(LAYERS.kernel[s] / 2);
      f(`cached_key_${i}`, [L, 1, 32 * h]);
      f(`cached_nonlin_attn_${i}`, [1, 1, L, (d * 3) / 4]);
      f(`cached_val1_${i}`, [L, 1, 12 * h]);
      f(`cached_val2_${i}`, [L, 1, 12 * h]);
      f(`cached_conv1_${i}`, [1, d, c]);
      f(`cached_conv2_${i}`, [1, d, c]);
    }
    f('embed_states', [1, 128, 3, 19]);
    st.processed_lens = new ort.Tensor('int64', new BigInt64Array(1), [1]);
    return st;
  }
  const decode = async (a, b) =>
    (await dec.run({ y: new ort.Tensor('int64', BigInt64Array.from([BigInt(a), BigInt(b)]), [1, 2]) })).decoder_out;

  // পুরো কথা একবারে (কথা শেষ হলে ডাকা হয়)। ফেরত: { text, ms }
  async function transcribe(samples) {
    const t0 = Date.now();
    const pad = new Float32Array(samples.length + 12800); // শেষে ০.৮ সেকেন্ড নীরবতা
    pad.set(samples);
    const { data, frames } = Fbank.compute(pad);
    let st = initStates();
    let hyp = [-1, 0], text = '';
    let dout = await decode(-1, 0);
    for (let p = 0; p + T <= frames + SHIFT - 1; p += SHIFT) {
      const x = new Float32Array(T * 80).fill(-15.9423847);
      x.set(data.subarray(p * 80, Math.min(frames, p + T) * 80));
      const out = await enc.run({ x: new ort.Tensor('float32', x, [1, T, 80]), ...st });
      const next = {};
      for (const k in st) next[k] = out['new_' + k];
      st = next;
      const eo = out.encoder_out, N = eo.dims[1], D = eo.dims[2];
      for (let t = 0; t < N; t++) {
        const { logit } = await joi.run({ encoder_out: new ort.Tensor('float32', eo.data.slice(t * D, (t + 1) * D), [1, D]), decoder_out: dout });
        let best = 0;
        for (let i = 1; i < logit.data.length; i++) if (logit.data[i] > logit.data[best]) best = i;
        if (best !== 0 && best !== 2) {
          hyp = [hyp[1], best];
          text += vocab[best];
          dout = await decode(hyp[0], hyp[1]);
        }
      }
    }
    return { text: text.replace(/▁/g, ' ').trim(), ms: Date.now() - t0 };
  }
  return { transcribe };
}

if (typeof module !== 'undefined') module.exports = { Fbank, createRecognizer };
