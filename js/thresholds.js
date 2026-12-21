// প্রতিটি বস্তুর নিশ্চয়তার সীমা (০–১): মডেলের score এর চেয়ে কম হলে বস্তুটি উপেক্ষা করা হয়।
// মূল সীমা নিচে; "ভুল ছিল" থেকে ফোনে শেখা বাড়তি অংশ পরে যোগ হয় (learn.js)।
'use strict';

const Thresholds = (() => {
  const MODEL_MIN = 0.25;            // মডেল থেকে এর চেয়ে কম কিছু নেওয়াই হয় না
  const BASE = {
    person: 0.5,
    car: 0.45, bus: 0.45, truck: 0.45, motorcycle: 0.45, bicycle: 0.45,
    // আসবাব/বড় জিনিস: মডেল এগুলোতে প্রায়ই কম নিশ্চিত থাকে (খাট ~০.৩–০.৫), তাই সীমা একটু নিচে
    bed: 0.4, couch: 0.4, chair: 0.4, 'dining table': 0.4, bench: 0.4, toilet: 0.4,
    tv: 0.4, refrigerator: 0.4, oven: 0.4, microwave: 0.4, sink: 0.4,
    'potted plant': 0.4, suitcase: 0.4, 'fire hydrant': 0.4, 'parking meter': 0.4,
  };
  const DEFAULT = 0.5;
  let extra = () => 0;               // learn.js এটা বদলায়
  return {
    MODEL_MIN,
    base: (cls) => BASE[cls] ?? DEFAULT,
    of: (cls) => Math.min(0.9, (BASE[cls] ?? DEFAULT) + extra(cls)),
    setExtra(fn) { extra = fn; },
  };
})();
