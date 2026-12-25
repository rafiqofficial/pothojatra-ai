# ব্যবহৃত খোলা সফটওয়্যার, মডেল ও ফন্ট

| কী | কোথায় ব্যবহার | লাইসেন্স | উৎস |
|---|---|---|---|
| TensorFlow.js | ফোনেই মডেল চালানো | Apache-2.0 | github.com/tensorflow/tfjs |
| YOLOX-nano, COCO-তে শেখানো আসল ওজন | মানুষ, গাড়ি, আসবাব, পশু চেনা | Apache-2.0 | github.com/Megvii-BaseDetection/YOLOX |
| ONNX Runtime Web | মুখের প্রশ্ন চেনার মডেল চালানো | MIT | github.com/microsoft/onnxruntime |
| vosk-model-small-streaming-bn | বাংলা কথা চেনা, অফলাইন (আমরা int8-এ ছোট করেছি) | Apache-2.0 | huggingface.co/alphacep/vosk-model-small-streaming-bn |
| Google AI Studio, Gemini 3.8 Flash TTS, কণ্ঠ "Enzo" | AI কণ্ঠের ক্লিপ (টিম নিজে বানিয়েছে, অ্যাপে শুধু তৈরি অডিও) | Google-এর শর্ত অনুযায়ী তৈরি অডিও | aistudio.google.com |
| DeepLab v3 ADE20K | শুধু পরীক্ষার পেজে (seg-test.html) | Apache-2.0 | github.com/tensorflow/models |
| Galada | নামের ফন্ট | OFL-1.1 | fonts.google.com/specimen/Galada |
| Hind Siliguri | শিরোনাম ও বোতামের ফন্ট | OFL-1.1 | github.com/itfoundry/hind-siliguri |
| Noto Sans Bengali | লেখার ফন্ট | OFL-1.1 | github.com/notofonts/bengali |

## নিজেদের শেখানো মডেল (`models/street`, `models/taka`, `models/general`-এর বাড়তি অংশ)

মডেলের গঠন আর শুরুর ওজন: YOLOX-nano (Apache-2.0, github.com/Megvii-BaseDetection/YOLOX)। শেখানোর কোড: `tools/street-model/`।
শেখানো ও পরীক্ষার ছবি নিচের খোলা ডেটাসেট থেকে, CC BY 4.0 (creativecommons.org/licenses/by/4.0); Open Images-এর ছবিগুলো CC BY 2.0। ছবি ছোট করা হয়েছে, শ্রেণির নাম মেলানো হয়েছে, আর ম্যানহোলের ছবিতে গর্তের বাক্স আমরা বসিয়েছি।

| ডেটাসেট | নির্মাতা | কোথায় ব্যবহার | DOI |
|---|---|---|---|
| Object Detection Dataset: Navigation Assistance for the Visually Impaired People using YOLOv11 | Md Ashikur Rahoman Ashik, Mehedi-Al Murteja, Md Shakil, Md. Rahmatullah Rony | রাস্তার মডেল | 10.17632/m68g3h7p87.1 |
| BanglaRoad: A Multi-Environment Road Scene Dataset from Bangladesh | Shoriful Islam, Tanvir Hossain | রাস্তার মডেল | 10.17632/k7bpz99284.1 |
| A Real-World Road Dataset For Manhole and Speed Breaker Detection in Bangladesh | Md Mijanur Rahman, Sadia Afroz Munni, Fahmia Marzana Mim, Umaia Islam Athay, Md Shoeb Akter Khan, Razin Hosssain Sagor | রাস্তার মডেল | 10.17632/7zzcmv2wz7.1 |
| Obstacles Avoidance Assistance for Visually Impaired | Yi Xian Wang | রাস্তার মডেল | 10.17632/xwhnp82rhk.1 |
| Open Images V7 (সিঁড়ির ৪,৬১৩টি ছবি; তালিকা `tools/street-model/oi-ids.txt`) | চিহ্ন: Google LLC (CC BY 4.0); ছবি: Flickr-এর আলাদা আলাদা আলোকচিত্রী (CC BY 2.0) | রাস্তার মডেল | storage.googleapis.com/openimages/web |
| SANPO (Google Research; মাপা দূরত্বসহ হাঁটার ভিডিওর ছবি, CC BY 4.0) | Sagar M. Waghmare, Kimberly Wilber, Dave Hawkey ও অন্যরা | রাস্তার মডেলের "পথ খোলা?" অংশ | arxiv.org/abs/2309.12172 |
| COCO 2017 (ঘরের আর সাধারণ ছবি, যাতে ঘরে রাস্তার জিনিসের নাম না বলে) | চিহ্ন: COCO Consortium (CC BY 4.0); ছবি: Flickr-এর আলোকচিত্রীরা | রাস্তার মডেল | cocodataset.org |
| BD-BANKNOTES: A Multi-Series Annotated Dataset of Bangladeshi Banknotes | S M Mahbub Uddin Ahmed Mahbub, Mehrin Ahmed Chowdhury, Tazul Islam Riyan | টাকার মডেল | 10.17632/33vjwcrpjj.1 |
| A Diverse Image Dataset for Bangladeshi Currency Recognition | Md Naimul Islam Nuhash, Sadia Akter, Mayen Uddin Mojumdar | টাকার মডেল | 10.17632/3cv2sypkkh.1 |
| Bangladeshi Banknote | Abu Bin Fahd | টাকার মডেলের বাড়তি পরীক্ষা | 10.17632/pw22dn2mmy.1 |

ঢাকার ছবিতে দূরত্বের আন্দাজ (শুধু শেখানোর সময়, অ্যাপে নেই): Depth Anything V2 Small, Apache-2.0, github.com/DepthAnything/Depth-Anything-V2।
