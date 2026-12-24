// মাইক্রোফোনের শব্দ টুকরো টুকরো করে মূল পাতায় পাঠায়
class Mic extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor('mic', Mic);
