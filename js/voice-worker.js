// আলাদা থ্রেডে কথা চেনা, যাতে ক্যামেরার সতর্কতা না থামে। শব্দ ফোনেই থাকে।
'use strict';
importScripts('../vendor/ort/ort.wasm.min.js', 'asr-core.js');
ort.env.wasm.numThreads = 1; // GitHub Pages-এ একাধিক থ্রেডের অনুমতি (COOP/COEP) নেই
ort.env.wasm.wasmPaths = new URL('../vendor/ort/', self.location.href).href;

async function get(path) {
  const r = await fetch('../' + path);
  if (!r.ok) throw new Error(path + ' ' + r.status);
  return r;
}
// টুকরো করা ফাইল জোড়া দেওয়া
async function join(prefix, n) {
  const parts = await Promise.all(Array.from({ length: n }, (_, i) => get(prefix + i).then((r) => r.arrayBuffer())));
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

let ready = null;
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') {
      ready = ready || (async () => {
        const dir = 'models/voice-bn/';
        const bytes = async (f) => new Uint8Array(await (await get(dir + f)).arrayBuffer());
        const [wasm, encoder, decoder, joiner, tokens] = await Promise.all([
          join('vendor/ort/ort-wasm.part', 4), join(dir + 'encoder.part', 6), bytes('decoder.onnx'), bytes('joiner.onnx'),
          get(dir + 'tokens.txt').then((r) => r.text())]);
        ort.env.wasm.wasmBinary = wasm;
        return createRecognizer(ort, { encoder, decoder, joiner, tokens });
      })();
      await ready;
      self.postMessage({ type: 'ready' });
    } else if (data.type === 'run') {
      const r = await ready;
      self.postMessage({ type: 'text', id: data.id, ...(await r.transcribe(data.samples)) });
    }
  } catch (e) {
    ready = null;
    self.postMessage({ type: 'error', id: data.id, message: String((e && e.message) || e) });
  }
};
