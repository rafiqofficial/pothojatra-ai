# ব্যবহৃত খোলা সফটওয়্যার, মডেল ও ফন্ট

| কী | কোথায় ব্যবহার | লাইসেন্স | উৎস |
|---|---|---|---|
| TensorFlow.js | ফোনেই মডেল চালানো | Apache-2.0 | github.com/tensorflow/tfjs |
| COCO-SSD (lite MobileNet v2) | মানুষ, গাড়ি, আসবাব চেনা | Apache-2.0 | github.com/tensorflow/tfjs-models |
| ONNX Runtime Web | মুখের প্রশ্ন চেনার মডেল চালানো | MIT | github.com/microsoft/onnxruntime |
| vosk-model-small-streaming-bn | বাংলা কথা চেনা, অফলাইন (আমরা int8-এ ছোট করেছি) | Apache-2.0 | huggingface.co/alphacep/vosk-model-small-streaming-bn |
| Coqui VITS bn "custom-female" (mobassir94) | AI কণ্ঠের ক্লিপ বানানো (অ্যাপের ভেতরে মডেল নেই, শুধু তৈরি অডিও) | মডেল তালিকায় Apache-2.0, উৎস রিপো MIT | github.com/mobassir94/comprehensive-bangla-tts |
| Google AI Studio, Gemini 3.8 Flash TTS, কণ্ঠ "Enzo" | AI কণ্ঠের ক্লিপ (টিম নিজে বানিয়েছে, অ্যাপে শুধু তৈরি অডিও) | Google-এর শর্ত অনুযায়ী তৈরি অডিও | aistudio.google.com |
| DeepLab v3 ADE20K | শুধু পরীক্ষার পেজে (seg-test.html) | Apache-2.0 | github.com/tensorflow/models |
| Galada | নামের ফন্ট | OFL-1.1 | fonts.google.com/specimen/Galada |
| Hind Siliguri | শিরোনাম ও বোতামের ফন্ট | OFL-1.1 | github.com/itfoundry/hind-siliguri |
| Noto Sans Bengali | লেখার ফন্ট | OFL-1.1 | github.com/notofonts/bengali |

## নিজেদের শেখানো মডেল (`models/street`, `models/taka`)

মডেলের গঠন আর শুরুর ওজন: YOLOX-nano (Apache-2.0, github.com/Megvii-BaseDetection/YOLOX)। শেখানোর কোড: `tools/street-model/`।
শেখানো ও পরীক্ষার ছবি নিচের খোলা ডেটাসেট থেকে, CC BY 4.0 (creativecommons.org/licenses/by/4.0); Open Images-এর ছবিগুলো CC BY 2.0। ছবি ছোট করা হয়েছে, শ্রেণির নাম মেলানো হয়েছে, আর ম্যানহোলের ছবিতে গর্তের বাক্স আমরা বসিয়েছি।

| ডেটাসেট | নির্মাতা | কোথায় ব্যবহার | DOI |
|---|---|---|---|
| Object Detection Dataset: Navigation Assistance for the Visually Impaired People using YOLOv11 | Md Ashikur Rahoman Ashik, Mehedi-Al Murteja, Md Shakil, Md. Rahmatullah Rony | রাস্তার মডেল | 10.17632/m68g3h7p87.1 |
| BanglaRoad: A Multi-Environment Road Scene Dataset from Bangladesh | Shoriful Islam, Tanvir Hossain | রাস্তার মডেল | 10.17632/k7bpz99284.1 |
| A Real-World Road Dataset For Manhole and Speed Breaker Detection in Bangladesh | Md Mijanur Rahman, Sadia Afroz Munni, Fahmia Marzana Mim, Umaia Islam Athay, Md Shoeb Akter Khan, Razin Hosssain Sagor | রাস্তার মডেল | 10.17632/7zzcmv2wz7.1 |
| Obstacles Avoidance Assistance for Visually Impaired | Yi Xian Wang | রাস্তার মডেল | 10.17632/xwhnp82rhk.1 |
| Open Images V7 (সিঁড়ির ৪,৬১৩টি ছবি; তালিকা `tools/street-model/oi-ids.txt`) | চিহ্ন: Google LLC (CC BY 4.0); ছবি: Flickr-এর আলাদা আলাদা আলোকচিত্রী (CC BY 2.0) | রাস্তার মডেল | storage.googleapis.com/openimages/web |
| BD-BANKNOTES: A Multi-Series Annotated Dataset of Bangladeshi Banknotes | S M Mahbub Uddin Ahmed Mahbub, Mehrin Ahmed Chowdhury, Tazul Islam Riyan | টাকার মডেল | 10.17632/33vjwcrpjj.1 |
| A Diverse Image Dataset for Bangladeshi Currency Recognition | Md Naimul Islam Nuhash, Sadia Akter, Mayen Uddin Mojumdar | টাকার মডেল | 10.17632/3cv2sypkkh.1 |
| Bangladeshi Banknote | Abu Bin Fahd | টাকার মডেলের বাড়তি পরীক্ষা | 10.17632/pw22dn2mmy.1 |

মানুষের কণ্ঠের রেকর্ডিং (`audio/*.mp3`): টিম CodeX Cartel।

AI কণ্ঠ যে ডেটায় শেখানো (IITM-এর বাংলা কণ্ঠ), তার আলাদা শর্ত উৎস রিপোতে লেখা নেই। বাণিজ্যিক ব্যবহারের আগে এটা যাচাই করতে হবে।
