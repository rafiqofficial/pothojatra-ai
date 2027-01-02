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
    // রাস্তার মডেল (js/street.js): আলাদা রাখা ছবিতে মেপে বসানো, যাতে ভুল ডাক কম থাকে
    rickshaw: 0.4, cng: 0.4, van: 0.3, auto: 0.3, pole: 0.4, pillar: 0.4, hole: 0.25, stairs: 0.3, footpath: 0.4,
    step: 0.1, step_up: 0.1, step_down: 0.1, // stepBox-এর নিজের সীমা আছে (STEP_CFG)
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
