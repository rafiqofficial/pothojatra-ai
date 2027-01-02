# ব্যবহৃত খোলা সফটওয়্যার, মডেল ও ফন্ট

| কী | কোথায় ব্যবহার | লাইসেন্স | উৎস |
|---|---|---|---|
| TensorFlow.js | ফোনেই মডেল চালানো | Apache-2.0 | github.com/tensorflow/tfjs |
| YOLOX-nano, COCO-তে শেখানো আসল ওজন | মানুষ, গাড়ি, আসবাব, পশু চেনা | Apache-2.0 | github.com/Megvii-BaseDetection/YOLOX |
| ONNX Runtime Web | মুখের প্রশ্ন চেনার মডেল চালানো | MIT | github.com/microsoft/onnxruntime |
| vosk-model-small-streaming-bn | বাংলা কথা চেনা, অফলাইন (আমরা int8-এ ছোট করেছি) | Apache-2.0 | huggingface.co/alphacep/vosk-model-small-streaming-bn |
| Google AI Studio, Gemini 3.8 Flash TTS, কণ্ঠ "Enzo" | AI কণ্ঠের ক্লিপ (টিম নিজে বানিয়েছে, অ্যাপে শুধু তৈরি অডিও) | Google-এর শর্ত অনুযায়ী তৈরি অডিও | aistudio.google.com |
| DeepLab v3 ADE20K | শুধু পরীক্ষার পেজে (seg-test.html) | Apache-2.0 | github.com/tensorflow/models |
| MobileNetV3-Small (ImageNet-এ শেখানো শুরুর ওজন, timm থেকে) | কাছ থেকে দ্বিতীয়বার দেখা: গাড়ির নাম আর টাকার নোট; আর ফুটপাতের ধাপ (`models/vehicle`, `models/note`, `models/step`), নিচের ছবি দিয়ে আমরা শেখিয়েছি | Apache-2.0 | github.com/huggingface/pytorch-image-models |
| Noto Serif Bengali (The Noto Project Authors) | সব লেখার ফন্ট; "পথযাত্রা" নামটাও এর অক্ষর থেকে আঁকা, শেষের আ-কার লম্বা করা | OFL-1.1 | github.com/notofonts/bengali |
| MakeHuman base mesh | শুরুর পর্দা ও আইকনের ছবিতে মানুষটার শরীরের মূল গড়ন; বাকি দৃশ্য আর পোশাক নিজেদের বানানো 3D | CC0 1.0 | github.com/makehumancommunity/makehuman |

## নিজেদের শেখানো মডেল (`models/street`, `models/taka`, `models/general`-এর বাড়তি অংশ)

মডেলের গঠন আর শুরুর ওজন: YOLOX-nano (Apache-2.0, github.com/Megvii-BaseDetection/YOLOX)। শেখানোর কোড: `tools/street-model/`।
শেখানো ও পরীক্ষার ছবি নিচের খোলা ডেটাসেট থেকে, CC BY 4.0 (creativecommons.org/licenses/by/4.0); Open Images-এর ছবিগুলো CC BY 2.0। ছবি ছোট করা হয়েছে, শ্রেণির নাম মেলানো হয়েছে, আর ম্যানহোলের ছবিতে গর্তের বাক্স আমরা বসিয়েছি।

| ডেটাসেট | নির্মাতা | কোথায় ব্যবহার | DOI |
|---|---|---|---|
| Object Detection Dataset: Navigation Assistance for the Visually Impaired People using YOLOv11 | Md Ashikur Rahoman Ashik, Mehedi-Al Murteja, Md Shakil, Md. Rahmatullah Rony | রাস্তার মডেল | 10.17632/m68g3h7p87.1 |
| BanglaRoad: A Multi-Environment Road Scene Dataset from Bangladesh | Shoriful Islam, Tanvir Hossain | রাস্তার মডেল | 10.17632/k7bpz99284.1 |
| A Real-World Road Dataset For Manhole and Speed Breaker Detection in Bangladesh | Md Mijanur Rahman, Sadia Afroz Munni, Fahmia Marzana Mim, Umaia Islam Athay, Md Shoeb Akter Khan, Razin Hosssain Sagor | রাস্তার মডেল | 10.17632/7zzcmv2wz7.1 |
| Obstacles Avoidance Assistance for Visually Impaired | Yi Xian Wang | রাস্তার মডেল | 10.17632/xwhnp82rhk.1 |
| Poribohon-BD | Shaira Tabassum, Md. Sabbir Ullah, Nakib Hossain Al-nur, Swakkhar Shatabda | রাস্তার মডেল: রিকশা, ভ্যান, সিএনজি, ইজিবাইক, বাস, ট্রাক; "পথ খোলা?" | 10.17632/pwyyg8zmk5.2 |
| Auto-RickshawImageBD: An Image Dataset for Auto-Rickshaw Detection | Diponker Roy, Sudipto Das, Nirjhar Singha, Fahim Shakil, Abdullah Ashik, Aniket Joarder, Muhammad Ibrahim | রাস্তার মডেল: ইজিবাইক, সিএনজি; "পথ খোলা?" | 10.17632/bg6wvvhsjh.1 |
| Multi-Class Vehicle Detection Dataset for Dense and Heterogeneous Urban Traffic in Bangladesh | Abidur Rahman, Sayed Munim Shahriar, Syed Ali Awsaf, Israt Jahan, Jannatul Ferdous, Md Jalal Uddin Chowdhury | রাস্তার মডেল: যানবাহন | 10.17632/tx6699m24b.2 |
| Bangladesh_Road_Scene_Dataset | Washifur Rahman | রাস্তার মডেল: যানবাহন | 10.17632/w68gccv27w.1 |
| Dataset of Dhaka Street Cleanliness | Md Mijanur Rahman, Bithy Akter Neela, Md. Tahsinul Haque, Raisa Sadia Haque, Kazi Rashadul Hasan | "পথ খোলা?": ঢাকার রাস্তা আর গলি, দিন ও রাত | 10.17632/23j6fftdyz.1 |
| Open Images V7 (সিঁড়ির ৪,৬১৩টি ছবি; তালিকা `tools/street-model/oi-ids.txt`) | চিহ্ন: Google LLC (CC BY 4.0); ছবি: Flickr-এর আলাদা আলাদা আলোকচিত্রী (CC BY 2.0) | রাস্তার মডেল | storage.googleapis.com/openimages/web |
| Open Images V7 (দেয়াল, গলি, শাটার, বেড়া, রাস্তা, স্তূপের ৮,০২৫টি ছবি; তালিকা `tools/street-model/oi-ids-v10.txt`) | চিহ্ন: Google LLC (CC BY 4.0); ছবি: Flickr-এর আলাদা আলাদা আলোকচিত্রী (CC BY 2.0) | "পথ খোলা?" আর খোলা মাটি, স্তূপ; পরীক্ষাও | storage.googleapis.com/openimages/web |
| Bangladesh Road Damage Detection Dataset | Tanvir Hasan Tanim, Md Rafiz Khan, Md. Monirul Islam Moni | মাটির বিপদ: ভাঙা রাস্তা | 10.17632/ktnx66vtmc.1 |
| BDRS2025: Road Surface Image and Video Datasets from Bangladesh | Meharaz Hossain, Asif Ruhani Asif, Mehedi Hasan, Shaikh Shafeen, Hasibul Hasan, Mamun Hasan | মাটির বিপদ: ভাঙা রাস্তা, জেব্রা ক্রসিং, ঢাকনা দেওয়া ম্যানহোল | 10.17632/n6cvjnx3b6.1 |
| VisText-Mosquito (খোলা ড্রেনের ছবি) | Md Faiyaz Abdullah Sayeedi Faiyaz, Md Adnanul Jisan | মাটির বিপদ: খোলা ড্রেন | 10.17632/rtsfh7jh7p.3 |
| Urban Civic Issues Image Dataset: Potholes and Garbage (QR4Change) | Yash Maske, Shubhankar Jakate, Chandrakant Thakare, Sakshi Lokhande | মাটির বিপদ: ময়লার স্তূপ, গর্ত | 10.17632/zndzygc3p3.2 |
| FPVCrosswalk2025 | Krešimir Romić, Hrvoje Leventić, Marija Habijan, Irena Galić | জেব্রা ক্রসিং | 10.17632/mcr2jwk5bp.1 |
| Staircase Dataset | Ashwini Gaikwad, Vinaya Gohokar, Rupali Kute | সিঁড়ি | 10.17632/7m97gp4yz9.2 |
| Gutter and Bollard Datasets | Muhammed Azeez, Ibrahim Adeyanju | নর্দমা, রাস্তার ছোট খুঁটি | 10.17632/3psr2g4s7r.2 |
| SANPO (Google Research; মাপা দূরত্বসহ হাঁটার ভিডিওর ছবি, CC BY 4.0) | Sagar M. Waghmare, Kimberly Wilber, Dave Hawkey ও অন্যরা | রাস্তার মডেলের "পথ খোলা?" অংশ, ফুটপাতের কিনারা আর ধাপ | arxiv.org/abs/2309.12172 |
| COCO 2017 (ঘরের আর সাধারণ ছবি, যাতে ঘরে রাস্তার জিনিসের নাম না বলে) | চিহ্ন: COCO Consortium (CC BY 4.0); ছবি: Flickr-এর আলোকচিত্রীরা | রাস্তার মডেল | cocodataset.org |
| BD-BANKNOTES: A Multi-Series Annotated Dataset of Bangladeshi Banknotes | S M Mahbub Uddin Ahmed Mahbub, Mehrin Ahmed Chowdhury, Tazul Islam Riyan | টাকার মডেল | 10.17632/33vjwcrpjj.1 |
| A Diverse Image Dataset for Bangladeshi Currency Recognition | Md Naimul Islam Nuhash, Sadia Akter, Mayen Uddin Mojumdar | টাকার মডেল | 10.17632/3cv2sypkkh.1 |
| Bangladeshi Banknote | Abu Bin Fahd | টাকার মডেলের বাড়তি পরীক্ষা | 10.17632/pw22dn2mmy.1 |

ঢাকার ছবিতে দূরত্বের আন্দাজ (শুধু শেখানোর সময়, অ্যাপে নেই): Depth Anything V2 Small, Apache-2.0, github.com/DepthAnything/Depth-Anything-V2।

"An Image Dataset for Illegal Dumping Detection in Urban Areas of Bangladesh" (Ruhul Amin ও অন্যরা, 10.17632/rkh7nz2rcp.2) CC BY-NC 4.0, তাই শেখানোয় ব্যবহার হয়নি, শুধু পরীক্ষায়।
মাটির বিপদের মাথা শেখাতে টিমের দেওয়া ১৮টা ছবিও (বেশির ভাগ AI দিয়ে বানানো, কয়েকটা আসল) ব্যবহার হয়েছে; পরীক্ষার হিসাবে সেগুলো নেই।

## মানচিত্র (`map/bd.bin`)

© OpenStreetMap contributors, Overture Maps Foundation। লাইসেন্স ODbL 1.0 (opendatacommons.org/licenses/odbl)। Overture Maps release 2026-12-16.0 থেকে ঢাকা আর
আরও কয়েকটা শহরের মোড়, গলি, পারাপার, সিগন্যাল ও ওভারব্রিজ; ফাইলটা একটা derived database, তাই এটাও ODbL 1.0। বানানোর কোড `tools/map/`, বিন্যাস `map/FORMAT.md`।
