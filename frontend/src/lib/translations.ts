export type SupportedLanguage = "en" | "hi" | "te" | "ta" | "bn";

export interface TranslationDict {
  nav: {
    scan: string;
    history: string;
    guardian: string;
  };
  header: {
    subtitle: string;
    helpline: string;
  };
  hero: {
    title: string;
    desc: string;
  };
  steps: {
    uploadTitle: string;
    uploadDesc: string;
    verifyTitle: string;
    verifyDesc: string;
    actTitle: string;
    actDesc: string;
  };
  upload: {
    tabImage: string;
    tabAudio: string;
    tabApk: string;
    tabText: string;
    tabWhatsapp: string;
    chooseFile: string;
    dropImagePrompt: string;
    dropImageHint: string;
    dropAudioPrompt: string;
    dropAudioHint: string;
    dropApkPrompt: string;
    dropApkHint: string;
    apkPresetsLabel: string;
    apkPresetRto: string;
    apkPresetSbi: string;
    apkPresetKisan: string;
    apkPresetFedex: string;
    apkPresetSafe: string;
    pastePlaceholder: string;
    scanButton: string;
    scanningButton: string;
    changeFile: string;
    waTitle: string;
    waSubtitle: string;
    waPresetsLabel: string;
    waPresetKyc: string;
    waPresetElectricity: string;
    waPresetArrest: string;
    waPresetApk: string;
    waPlaceholder: string;
    waSendBtn: string;
    waAnalyzingBtn: string;
    waBlockedBadge: string;
    waBlockBtn: string;
    waBlockingBtn: string;
    waSafeBadge: string;
    waDangerBadge: string;
  };
  threat: {
    riskScoreLabel: string;
    downloadReport: string;
    listenAdvisory: string;
    playingAudio: string;
    verifySeal: string;
    newScan: string;
    resultBreadcrumb: string;
  };
  actions: {
    actionsHeading: string;
    emergencyHeading: string;
    emergencySub: string;
    dialHelpline: string;
    nationalPortal: string;
  };
  evidence: {
    evidenceHeading: string;
    noEvidence: string;
    detectedBrand: string;
    urlAnalysis: string;
    upiAnalysis: string;
    flags: string;
  };
  history: {
    heading: string;
    empty: string;
    clearAll: string;
    viewItem: string;
  };
  footer: {
    desc: string;
    legal: string;
  };
}

export const translations: Record<SupportedLanguage, TranslationDict> = {
  en: {
    nav: {
      scan: "Scan",
      history: "History",
      guardian: "Guardian",
    },
    header: {
      subtitle: "Multimodal Fraud & Scam Defense",
      helpline: "1930 Helpline",
    },
    hero: {
      title: "Check it before you pay, tap or reply.",
      desc: "Spot digital arrest, UPI and APK scams, and get an official-style cybercrime report.",
    },
    steps: {
      uploadTitle: "Upload",
      uploadDesc: "Add a screenshot, APK, QR code, call recording or message.",
      verifyTitle: "Verify",
      verifyDesc: "AI agents check registries and inspect the evidence.",
      actTitle: "Act",
      actDesc: "Get a risk score, next steps and a cybercrime report.",
    },
    upload: {
      tabImage: "Screenshot / QR",
      tabAudio: "Call recording",
      tabApk: "APK / File",
      tabText: "Message",
      tabWhatsapp: "WhatsApp bot",
      chooseFile: "Choose file",
      dropImagePrompt: "Drop a suspicious screenshot or payment QR",
      dropImageHint: "PNG, JPG or WEBP, up to 10 MB",
      dropAudioPrompt: "Drop a suspicious call recording or audio note",
      dropAudioHint: "MP3, WAV, M4A or OGG, up to 25 MB",
      dropApkPrompt: "Drop a suspicious Android .apk file",
      dropApkHint: "Safely unpacks manifest permissions without executing, up to 25 MB",
      apkPresetsLabel: "Quick Test APKs:",
      apkPresetRto: "RTO Challan APK",
      apkPresetSbi: "SBI KYC APK",
      apkPresetKisan: "PM-Kisan APK",
      apkPresetFedex: "FedEx Parcel APK",
      apkPresetSafe: "Safe Calculator APK",
      pastePlaceholder: "Paste suspicious SMS, WhatsApp message, email, or UPI request note here...",
      scanButton: "Scan and analyse",
      scanningButton: "Scanning...",
      changeFile: "Choose another file",
      waTitle: "WhatsApp Bot Scam Interceptor Simulator",
      waSubtitle: "Simulate incoming WhatsApp scam messages and auto-trigger safety actions.",
      waPresetsLabel: "Quick Test Presets:",
      waPresetKyc: "SBI KYC Scam",
      waPresetElectricity: "Electricity Disconnect",
      waPresetArrest: "Digital Arrest Threat",
      waPresetApk: "RTO / KYC APK",
      waPlaceholder: "Type or select a suspicious WhatsApp message...",
      waSendBtn: "Simulate message",
      waAnalyzingBtn: "Analysing...",
      waBlockedBadge: "Threat neutralized - Sender blocked",
      waBlockBtn: "1-Tap Block Fraudster",
      waBlockingBtn: "Blocking...",
      waSafeBadge: "Message Safe - No Extortion Detected",
      waDangerBadge: "High Danger Scam Detected",
    },
    threat: {
      riskScoreLabel: "Risk score out of 100",
      downloadReport: "Download cybercrime PDF",
      listenAdvisory: "Listen to advice",
      playingAudio: "Stop advice",
      verifySeal: "Verify 65B seal",
      newScan: "New scan",
      resultBreadcrumb: "Scan result",
    },
    actions: {
      actionsHeading: "Do this now",
      emergencyHeading: "Emergency Cyber Helpline",
      emergencySub: "If money or an OTP was shared:",
      dialHelpline: "Dial 1930",
      nationalPortal: "cybercrime.gov.in",
    },
    evidence: {
      evidenceHeading: "Evidence",
      noEvidence: "No forensic anomalies identified.",
      detectedBrand: "Impersonated Identity",
      urlAnalysis: "URL / Domain",
      upiAnalysis: "UPI VPA",
      flags: "Detected Threat Flags",
    },
    history: {
      heading: "Upload History",
      empty: "No uploads scanned yet. Your analysed screenshots, APKs, call recordings and messages will appear here.",
      clearAll: "Clear history",
      viewItem: "View",
    },
    footer: {
      desc: "Dedicated to protecting citizens against digital arrest, fake APK extortion, and UPI fraud.",
      legal: "National Cyber Crime Helpline: Dial 1930 or visit cybercrime.gov.in",
    },
  },
  hi: {
    nav: {
      scan: "स्कैन",
      history: "इतिहास",
      guardian: "गार्जियन",
    },
    header: {
      subtitle: "मल्टीमॉडल फ्रॉड एवं स्कैम सुरक्षा",
      helpline: "1930 हेल्पलाइन",
    },
    hero: {
      title: "भुगतान, टैप या जवाब देने से पहले जांचें।",
      desc: "डिजिटल अरेस्ट, UPI और APK स्कैम की तुरंत पहचान करें और आधिकारिक साइबर अपराध रिपोर्ट प्राप्त करें।",
    },
    steps: {
      uploadTitle: "अपलोड करें",
      uploadDesc: "संदिग्ध स्क्रीनशॉट, APK, QR कोड, कॉल रिकॉर्डिंग या संदेश जोड़ें।",
      verifyTitle: "सत्यापित करें",
      verifyDesc: "AI एजेंट तुरंत रजिस्ट्री की जांच और साक्ष्य का विश्लेषण करते हैं।",
      actTitle: "कार्रवाई करें",
      actDesc: "जोखिम स्कोर, अगले सुरक्षा कदम और साइबर अपराध रिपोर्ट प्राप्त करें।",
    },
    upload: {
      tabImage: "स्क्रीनशॉट / QR",
      tabAudio: "कॉल रिकॉर्डिंग",
      tabApk: "APK / फ़ाइल",
      tabText: "मैसेज",
      tabWhatsapp: "व्हाट्सएप बॉट",
      chooseFile: "फ़ाइल चुनें",
      dropImagePrompt: "संदिग्ध स्क्रीनशॉट या पेमेंट QR कोड यहाँ डालें",
      dropImageHint: "PNG, JPG या WEBP, अधिकतम 10 MB",
      dropAudioPrompt: "संदिग्ध कॉल रिकॉर्डिंग या ऑडियो नोट यहाँ डालें",
      dropAudioHint: "MP3, WAV, M4A या OGG, अधिकतम 25 MB",
      dropApkPrompt: "संदिग्ध Android .apk फ़ाइल यहाँ डालें",
      dropApkHint: "ऐप चलाए बिना सुरक्षित रूप से अनुमतियों की जांच करता है (अधिकतम 25 MB)",
      apkPresetsLabel: "त्वरित परीक्षण APK उदाहरण:",
      apkPresetRto: "RTO चालान APK",
      apkPresetSbi: "SBI KYC APK",
      apkPresetKisan: "PM-किसान APK",
      apkPresetFedex: "FedEx पार्सल APK",
      apkPresetSafe: "सुरक्षित कैलकुलेटर APK",
      pastePlaceholder: "संदिग्ध SMS, व्हाट्सएप मैसेज, ईमेल या UPI नोट यहाँ पेस्ट करें...",
      scanButton: "स्कैन और विश्लेषण करें",
      scanningButton: "जांच हो रही है...",
      changeFile: "फ़ाइल बदलें",
      waTitle: "व्हाट्सएप बॉट फ्रॉड सिम्युलेटर",
      waSubtitle: "आने वाले व्हाट्सएप फ्रॉड संदेशों का परीक्षण करें और सुरक्षा अलर्ट प्राप्त करें।",
      waPresetsLabel: "त्वरित परीक्षण उदाहरण:",
      waPresetKyc: "SBI KYC स्कैम",
      waPresetElectricity: "बिजली बिल डिस्कनेक्ट",
      waPresetArrest: "डिजिटल अरेस्ट धमकी",
      waPresetApk: "RTO / KYC APK स्कैम",
      waPlaceholder: "संदिग्ध व्हाट्सएप संदेश लिखें या चुनें...",
      waSendBtn: "मैसेज भेजें",
      waAnalyzingBtn: "जांच जारी है...",
      waBlockedBadge: "धमकी समाप्त - फ्रॉड नंबर ब्लॉक कर दिया गया",
      waBlockBtn: "1-क्लिक में फ्रॉडस्टर को ब्लॉक करें",
      waBlockingBtn: "ब्लॉक किया जा रहा है...",
      waSafeBadge: "संदेश सुरक्षित है - कोई जबरन वसूली नहीं",
      waDangerBadge: "गंभीर साइबर खतरा पाया गया",
    },
    threat: {
      riskScoreLabel: "100 में से जोखिम स्कोर",
      downloadReport: "साइबर अपराध PDF डाउनलोड करें",
      listenAdvisory: "सलाह सुनें",
      playingAudio: "ऑडियो रोकें",
      verifySeal: "65B सील सत्यापित करें",
      newScan: "नया स्कैन",
      resultBreadcrumb: "स्कैन परिणाम",
    },
    actions: {
      actionsHeading: "अभी यह कदम उठाएं",
      emergencyHeading: "आपातकालीन साइबर हेल्पलाइन",
      emergencySub: "यदि पैसे या OTP साझा किया गया है:",
      dialHelpline: "1930 डायल करें",
      nationalPortal: "cybercrime.gov.in",
    },
    evidence: {
      evidenceHeading: "साक्ष्य",
      noEvidence: "कोई असामान्य खतरा नहीं मिला।",
      detectedBrand: "नकली पहचान / ब्रांड",
      urlAnalysis: "URL / डोमेन",
      upiAnalysis: "UPI VPA",
      flags: "पहचाने गए खतरे",
    },
    history: {
      heading: "अपलोड इतिहास",
      empty: "अभी तक कोई अपलोड स्कैन नहीं हुआ है। आपके जांचे गए स्क्रीनशॉट, APK, कॉल और संदेश यहाँ दिखेंगे।",
      clearAll: "इतिहास साफ़ करें",
      viewItem: "देखें",
    },
    footer: {
      desc: "डिजिटल अरेस्ट, फर्जी APK और UPI फ्रॉड से नागरिकों की सुरक्षा के लिए समर्पित।",
      legal: "राष्ट्रीय साइबर अपराध हेल्पलाइन: 1930 डायल करें या cybercrime.gov.in पर जाएं",
    },
  },
  te: {
    nav: {
      scan: "స్కాన్",
      history: "చరిత్ర",
      guardian: "గార్డియన్",
    },
    header: {
      subtitle: "మల్టీమోడల్ సైబర్ మోసాల రక్షణ",
      helpline: "1930 హెల్ప్‌లైన్",
    },
    hero: {
      title: "చెల్లించే, ట్యాప్ చేసే లేదా రిప్లై ఇచ్చే ముందు తనిఖీ చేయండి.",
      desc: "డిజిటల్ అరెస్ట్, UPI మరియు APK మోసాలను గుర్తించి అధికారిక సైబర్‌క్రైమ్ నివేదికను పొందండి.",
    },
    steps: {
      uploadTitle: "అప్‌లోడ్",
      uploadDesc: "స్క్రీన్‌షాట్, APK, QR కోడ్, కాల్ రికార్డింగ్ లేదా సందేశాన్ని జోడించండి.",
      verifyTitle: "తనిఖీ",
      verifyDesc: "AI ఏజెంట్లు రిజిస్ట్రీలను తనిఖీ చేసి సాక్ష్యాలను పరిశీలిస్తాయి.",
      actTitle: "చర్య",
      actDesc: "రిస్క్ స్కోర్, తదుపరి భద్రతా చర్యలు మరియు సైబర్‌క్రైమ్ నివేదికను పొందండి.",
    },
    upload: {
      tabImage: "స్క్రీన్‌షాట్ / QR",
      tabAudio: "కాల్ రికార్డింగ్",
      tabApk: "APK / ఫైల్",
      tabText: "సందేశం",
      tabWhatsapp: "వాట్సాప్ బాట్",
      chooseFile: "ఫైల్ ఎంచుకోండి",
      dropImagePrompt: "అనుమానాస్పద స్క్రీన్‌షాట్ లేదా QR కోడ్‌ను ఉంచండి",
      dropImageHint: "PNG, JPG లేదా WEBP, గరిష్టంగా 10 MB",
      dropAudioPrompt: "బెదిరింపు కాల్ రికార్డింగ్ లేదా ఆడియోను ఉంచండి",
      dropAudioHint: "MP3, WAV, M4A లేదా OGG, గరిష్టంగా 25 MB",
      dropApkPrompt: "అనుమానాస్పద Android .apk ఫైల్‌ను ఉంచండి",
      dropApkHint: "యాప్ ఇన్‌స్టాల్ చేయకుండా సురక్షితంగా అనుమతులను పరిశీలిస్తుంది (25 MB వరకు)",
      apkPresetsLabel: "త్వరిత పరీక్ష APK నమూనాలు:",
      apkPresetRto: "RTO చలాన్ APK",
      apkPresetSbi: "SBI KYC APK",
      apkPresetKisan: "PM-కిసాన్ APK",
      apkPresetFedex: "FedEx పార్సెల్ APK",
      apkPresetSafe: "సురక్షిత కాలిక్యులేటర్ APK",
      pastePlaceholder: "అనుమానాస్పద SMS, వాట్సాప్ సందేశం లేదా UPI నోట్‌ను ఇక్కడ పేస్ట్ చేయండి...",
      scanButton: "స్కాన్ & విశ్లేషించండి",
      scanningButton: "పరిశీలిస్తోంది...",
      changeFile: "మరో ఫైల్ ఎంచుకోండి",
      waTitle: "వాట్సాప్ బాట్ మోసాల నిరోధక సిమ్యులేటర్",
      waSubtitle: "వాట్సాప్ మోసపూరిత సందేశాలను పరీక్షించి భద్రతా చర్యలను పొందండి.",
      waPresetsLabel: "త్వరిత నమూనాలు:",
      waPresetKyc: "SBI KYC మోసం",
      waPresetElectricity: "కరెంట్ బిల్లు డిస్‌కనెక్ట్",
      waPresetArrest: "డిజిటల్ అరెస్ట్ బెదిరింపు",
      waPresetApk: "RTO / KYC APK మోసం",
      waPlaceholder: "వాట్సాప్ సందేశాన్ని నమోదు చేయండి...",
      waSendBtn: "సందేశం పంపండి",
      waAnalyzingBtn: "పరిశీలిస్తోంది...",
      waBlockedBadge: "ముప్పు నివారించబడింది - నంబర్ బ్లాక్ చేయబడింది",
      waBlockBtn: "1-క్లిక్‌తో మోసగాడిని బ్లాక్ చేయండి",
      waBlockingBtn: "బ్లాక్ చేస్తోంది...",
      waSafeBadge: "సందేశం సురక్షితం - ఎటువంటి ముప్పు లేదు",
      waDangerBadge: "తీవ్రమైన సైబర్ మోసం గుర్తించబడింది",
    },
    threat: {
      riskScoreLabel: "100కి రిస్క్ స్కోర్",
      downloadReport: "సైబర్‌క్రైమ్ PDF డౌన్‌లోడ్ చేయండి",
      listenAdvisory: "సలహా వినండి",
      playingAudio: "ఆడియో ఆపండి",
      verifySeal: "65B సీల్ తనిఖీ",
      newScan: "కొత్త స్కాన్",
      resultBreadcrumb: "స్కాన్ ఫలితం",
    },
    actions: {
      actionsHeading: "ఇప్పుడే ఇలా చేయండి",
      emergencyHeading: "అత్యవసర సైబర్ హెల్ప్‌లైన్",
      emergencySub: "డబ్బు లేదా OTP షేర్ చేసి ఉంటే:",
      dialHelpline: "1930 కి కాల్ చేయండి",
      nationalPortal: "cybercrime.gov.in",
    },
    evidence: {
      evidenceHeading: "సాక్ష్యాలు",
      noEvidence: "ఎటువంటి అనుమానాస్పద అంశాలు లేవు.",
      detectedBrand: "నకిలీ గుర్తింపు",
      urlAnalysis: "URL / డొమైన్",
      upiAnalysis: "UPI VPA",
      flags: "గుర్తించిన ప్రమాద హెచ్చరికలు",
    },
    history: {
      heading: "అప్‌లోడ్ చరిత్ర",
      empty: "ఇంకా ఎటువంటి ఫైళ్లు స్కాన్ చేయబడలేదు. మీరు పరిశీలించిన స్క్రీన్‌షాట్‌లు, APKలు మరియు సందేశాలు ఇక్కడ కనిపిస్తాయి.",
      clearAll: "చరిత్రను క్లియర్ చేయండి",
      viewItem: "చూడండి",
    },
    footer: {
      desc: "డిజిటల్ అరెస్ట్, నకిలీ APK మరియు UPI మోసాల నుండి పౌరులను రక్షించడానికి రూపొందించబడింది.",
      legal: "జాతీయ సైబర్ క్రైమ్ హెల్ప్‌లైన్: 1930 డయల్ చేయండి లేదా cybercrime.gov.in సందర్శించండి",
    },
  },
  ta: {
    nav: {
      scan: "ஸ்கேன்",
      history: "வரலாறு",
      guardian: "கார்டியன்",
    },
    header: {
      subtitle: "மல்டிமாடல் மோசடி தடுப்பு",
      helpline: "1930 உதவி எண்",
    },
    hero: {
      title: "பணம் செலுத்தும், தட்டும் அல்லது பதிலளிக்கும் முன் சரிபார்க்கவும்.",
      desc: "டிஜிட்டல் கைது, UPI மற்றும் APK மோசடிகளைக் கண்டறிந்து அதிகாரப்பூர்வ சைபர்கிரைம் அறிக்கையைப் பெறுங்கள்.",
    },
    steps: {
      uploadTitle: "பதிவேற்றவும்",
      uploadDesc: "ஸ்கிரீன்ஷாட், APK, QR குறியீடு, அழைப்புப் பதிவு அல்லது செய்தியைச் சேர்க்கவும்.",
      verifyTitle: "சரிபார்க்கவும்",
      verifyDesc: "AI முகவர்கள் பதிவுகளைச் சரிபார்த்து சான்றுகளை ஆய்வு செய்கிறார்கள்.",
      actTitle: "நடவடிக்கை",
      actDesc: "ஆபத்து மதிப்பெண், அடுத்த படிகள் மற்றும் சைபர்கிரைம் அறிக்கையைப் பெறுங்கள்.",
    },
    upload: {
      tabImage: "ஸ்கிரீன்ஷாட் / QR",
      tabAudio: "அழைப்பு பதிவு",
      tabApk: "APK / கோப்பு",
      tabText: "செய்தி",
      tabWhatsapp: "வாட்ஸ்அப் பாட்",
      chooseFile: "கோப்பைத் தேர்ந்தெடுக்கவும்",
      dropImagePrompt: "சந்தேகத்திற்குரிய ஸ்கிரீன்ஷாட் அல்லது QR குறியீட்டை இடவும்",
      dropImageHint: "PNG, JPG அல்லது WEBP, அதிகபட்சம் 10 MB",
      dropAudioPrompt: "சந்தேகத்திற்குரிய அழைப்பு ஆடியோவை இடவும்",
      dropAudioHint: "MP3, WAV, M4A அல்லது OGG, அதிகபட்சம் 25 MB",
      dropApkPrompt: "சந்தேகத்திற்குரிய Android .apk கோப்பை இடவும்",
      dropApkHint: "செயலியை நிறுவாமல் பாதுகாப்பாக அனுமதிகளைச் சோதிக்கும் (25 MB வரை)",
      apkPresetsLabel: "விரைவு சோதனை APK மாதிரிகள்:",
      apkPresetRto: "RTO சலான் APK",
      apkPresetSbi: "SBI KYC APK",
      apkPresetKisan: "PM-கிசான் APK",
      apkPresetFedex: "FedEx பார்சல் APK",
      apkPresetSafe: "பாதுகாப்பான கால்குலேட்டர் APK",
      pastePlaceholder: "சந்தேகத்திற்குரிய SMS, வாட்ஸ்அப் செய்தி அல்லது UPI குறிப்பை இங்கே ஒட்டவும்...",
      scanButton: "ஸ்கேன் செய்து பகுப்பாய்வு செய்க",
      scanningButton: "ஆராய்கிறது...",
      changeFile: "கோப்பை மாற்றவும்",
      waTitle: "வாட்ஸ்அப் பாட் மோசடி தடுப்பு மாதிரி",
      waSubtitle: "வாட்ஸ்அப் மோசடி செய்திகளை உருவகப்படுத்தி பாதுகாப்பு நடவடிக்கைகளைத் தூண்டவும்.",
      waPresetsLabel: "விரைவு சோதனை மாதிரிகள்:",
      waPresetKyc: "SBI KYC மோசடி",
      waPresetElectricity: "மின் கட்டண துண்டிப்பு",
      waPresetArrest: "டிஜிட்டல் கைது மிரட்டல்",
      waPresetApk: "RTO / KYC APK மோசடி",
      waPlaceholder: "வாட்ஸ்அப் செய்தியை உள்ளிடவும்...",
      waSendBtn: "செய்தி அனுப்புக",
      waAnalyzingBtn: "ஆராய்கிறது...",
      waBlockedBadge: "அச்சுறுத்தல் நீக்கப்பட்டது - எண் தடுக்கப்பட்டது",
      waBlockBtn: "1-கிளிக்கில் மோசடிக்காரரை தடு",
      waBlockingBtn: "தடுக்கப்படுகிறது...",
      waSafeBadge: "செய்தி பாதுகாப்பானது - அச்சுறுத்தல் இல்லை",
      waDangerBadge: "ஆபத்தான சைபர் மோசடி கண்டறியப்பட்டது",
    },
    threat: {
      riskScoreLabel: "100க்கு ஆபத்து மதிப்பெண்",
      downloadReport: "சைபர்கிரைம் PDF பதிவிறக்குக",
      listenAdvisory: "ஆலோசனையைக் கேளுங்கள்",
      playingAudio: "ஆடியோ நிறுத்துக",
      verifySeal: "65B முத்திரை சரிபார்",
      newScan: "புதிய ஸ்கேன்",
      resultBreadcrumb: "ஸ்கேன் முடிவு",
    },
    actions: {
      actionsHeading: "இப்போது இதைச் செய்யுங்கள்",
      emergencyHeading: "அவசர சைபர் உதவி எண்",
      emergencySub: "பணம் அல்லது OTP பகிர்ந்திருந்தால்:",
      dialHelpline: "1930 அழைக்கவும்",
      nationalPortal: "cybercrime.gov.in",
    },
    evidence: {
      evidenceHeading: "சான்றுகள்",
      noEvidence: "சந்தேகத்திற்குரிய அச்சுறுத்தல்கள் இல்லை.",
      detectedBrand: "போலி அடையாளம்",
      urlAnalysis: "URL / டொமைன்",
      upiAnalysis: "UPI VPA",
      flags: "கண்டறியப்பட்ட எச்சரிக்கைகள்",
    },
    history: {
      heading: "பதிவேற்ற வரலாறு",
      empty: "இதுவரை எந்த கோப்பும் சோதிக்கப்படவில்லை. நீங்கள் பதிவேற்றிய ஸ்கிரீன்ஷாட்கள், APKகள் மற்றும் செய்திகள் இங்கே காண்பிக்கப்படும்.",
      clearAll: "வரலாற்றை அழி",
      viewItem: "பார்க்க",
    },
    footer: {
      desc: "டிஜிட்டல் கைது, போலி APK மற்றும் UPI மோசடிகளில் இருந்து பொதுமக்களைப் பாதுகாக்க உருவாக்கப்பட்டது.",
      legal: "தேசிய சைபர் கிரைம் உதவி: 1930 அல்லது cybercrime.gov.in பார்க்கவும்",
    },
  },
  bn: {
    nav: {
      scan: "স্ক্যান",
      history: "ইতিহাস",
      guardian: "গার্ডিয়ান",
    },
    header: {
      subtitle: "মাল্টিমোডাল প্রতারণা ও স্ক্যাম সুরক্ষা",
      helpline: "১৯৩০ হেল্পলাইন",
    },
    hero: {
      title: "টাকা পাঠানো, ট্যাপ বা উত্তর দেওয়ার আগে যাচাই করুন।",
      desc: "ডিজিটাল অ্যারেস্ট, UPI ও APK স্ক্যাম শনাক্ত করুন এবং অফিসিয়াল সাইবার ক্রাইম রিপোর্ট পান।",
    },
    steps: {
      uploadTitle: "আপলোড",
      uploadDesc: "একটি স্ক্রিনশট, APK, QR কোড, কল রেকর্ডিং বা মেসেজ যোগ করুন।",
      verifyTitle: "যাচাই",
      verifyDesc: "AI এজেন্ট রেজিস্ট্রি পরীক্ষা করে এবং প্রমাণ বিশ্লেষণ করে।",
      actTitle: "পদক্ষেপ",
      actDesc: "ঝুঁকি স্কোর, পরবর্তী করণীয় এবং সাইবার ক্রাইম রিপোর্ট পান।",
    },
    upload: {
      tabImage: "স্ক্রিনশট / QR",
      tabAudio: "কল রেকর্ডিং",
      tabApk: "APK / ফাইল",
      tabText: "মেসেজ",
      tabWhatsapp: "হোয়াটসঅ্যাপ বট",
      chooseFile: "ফাইল বাছুন",
      dropImagePrompt: "সন্দেহজনক স্ক্রিনশট বা পেমেন্ট QR এখানে রাখুন",
      dropImageHint: "PNG, JPG বা WEBP, সর্বোচ্চ 10 MB",
      dropAudioPrompt: "সন্দেহজনক কল রেকর্ডিং বা অডিও এখানে রাখুন",
      dropAudioHint: "MP3, WAV, M4A বা OGG, সর্বোচ্চ 25 MB",
      dropApkPrompt: "সন্দেহজনক Android .apk ফাইল এখানে রাখুন",
      dropApkHint: "অ্যাপ না চালিয়েই নিরাপদে পারমিশন পরীক্ষা করে (সর্বোচ্চ 25 MB)",
      apkPresetsLabel: "দ্রুত পরীক্ষার APK নমুনা:",
      apkPresetRto: "RTO চালান APK",
      apkPresetSbi: "SBI KYC APK",
      apkPresetKisan: "PM-কিষাণ APK",
      apkPresetFedex: "FedEx পার্সেল APK",
      apkPresetSafe: "নিরাপদ ক্যালকুলেটর APK",
      pastePlaceholder: "সন্দেহজনক SMS, হোয়াটসঅ্যাপ বার্তা বা UPI নোট এখানে পেস্ট করুন...",
      scanButton: "স্ক্যান ও বিশ্লেষণ করুন",
      scanningButton: "বিশ্লেষণ চলছে...",
      changeFile: "অন্য ফাইল বাছুন",
      waTitle: "হোয়াটসঅ্যাপ বট স্ক্যাম সিমুলেটর",
      waSubtitle: "হোয়াটসঅ্যাপের প্রতারণামূলক বার্তা পরীক্ষা করুন এবং তাৎক্ষণিক নিরাপত্তা সতর্কতা পান।",
      waPresetsLabel: "দ্রুত পরীক্ষার নমুনা:",
      waPresetKyc: "SBI KYC স্ক্যাম",
      waPresetElectricity: "বিদ্যুৎ বিল সংযোগ বিচ্ছিন্ন",
      waPresetArrest: "ডিজিটাল অ্যারেস্ট হুমকি",
      waPresetApk: "RTO / KYC APK স্ক্যাম",
      waPlaceholder: "হোয়াটসঅ্যাপ মেসেজ লিখুন বা নির্বাচন করুন...",
      waSendBtn: "বার্তা পাঠান",
      waAnalyzingBtn: "বিশ্লেষণ চলছে...",
      waBlockedBadge: "হুমকি নিষ্ক্রিয় - প্রেরককে ব্লক করা হয়েছে",
      waBlockBtn: "১-ক্লিকে প্রতারককে ব্লক করুন",
      waBlockingBtn: "ব্লক করা হচ্ছে...",
      waSafeBadge: "বার্তাটি নিরাপদ - কোনো তোলাবাজি নেই",
      waDangerBadge: "মারাত্মক সাইবার প্রতারণা চিহ্নিত",
    },
    threat: {
      riskScoreLabel: "১০০-এর মধ্যে ঝুঁকি স্কোর",
      downloadReport: "সাইবার ক্রাইম PDF ডাউনলোড করুন",
      listenAdvisory: "পরামর্শ শুনুন",
      playingAudio: "অডিও থামান",
      verifySeal: "65B সিল যাচাই করুন",
      newScan: "নতুন স্ক্যান",
      resultBreadcrumb: "স্ক্যান ফলাফল",
    },
    actions: {
      actionsHeading: "এখনই করণীয়",
      emergencyHeading: "জরুরি সাইবার হেল্পলাইন",
      emergencySub: "টাকা বা OTP শেয়ার করে থাকলে:",
      dialHelpline: "১৯৩০ ডায়াল করুন",
      nationalPortal: "cybercrime.gov.in",
    },
    evidence: {
      evidenceHeading: "প্রমাণ",
      noEvidence: "কোনো সন্দেহজনক উপাদান পাওয়া যায়নি।",
      detectedBrand: "ভুয়ো পরিচয়",
      urlAnalysis: "URL / ডোমেন",
      upiAnalysis: "UPI VPA",
      flags: "চিহ্নিত ঝুঁকির কারণ",
    },
    history: {
      heading: "আপলোড ইতিহাস",
      empty: "এখনও কোনো ফাইল স্ক্যান করা হয়নি। আপনার পরীক্ষিত স্ক্রিনশট, APK, কল রেকর্ডিং ও মেসেজ এখানে দেখা যাবে।",
      clearAll: "ইতিহাস মুছুন",
      viewItem: "দেখুন",
    },
    footer: {
      desc: "ডিজিটাল অ্যারেস্ট, ভুয়ো APK এবং UPI প্রতারণা থেকে নাগরিকদের রক্ষার জন্য তৈরি।",
      legal: "জাতীয় সাইবার ক্রাইম হেল্পলাইন: ১৯৩০ বা cybercrime.gov.in দেখুন",
    },
  },
};

export function getTranslation(lang: string): TranslationDict {
  const code = (lang as SupportedLanguage) in translations ? (lang as SupportedLanguage) : "en";
  return translations[code];
}
