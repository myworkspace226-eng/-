const TASHKEEL_AND_TATWEEL_RE = /[\u0640\u064B-\u065F\u0670]/g;
const ALEF_VARIANTS_RE = /[أإآٱ]/g;
const MULTI_SPACE_RE = /\s+/g;

function normalizeArabicText(value: string): string {
  return value
    .replace(TASHKEEL_AND_TATWEEL_RE, '')
    .replace(ALEF_VARIANTS_RE, 'ا')
    .replace(MULTI_SPACE_RE, ' ')
    .trim();
}

/**
 * Approved Arabic/Egyptian/Coptic name dictionary (~300 distinct entries).
 * Keys are stored in normalized form (alef variants -> ا, no diacritics, single spaces).
 * Multi-word compounds are stored once with a single space and automatically matched
 * whether typed with or without a space (e.g. "عبد الله" or "عبدالله").
 * No transliteration or external lookups.
 */
const RAW_NAME_DICTIONARY: ReadonlyArray<readonly [string, string]> = [
  // Common Arabic / Egyptian Male Names
  ['محمد', 'Mohamed'],
  ['احمد', 'Ahmed'],
  ['محمود', 'Mahmoud'],
  ['مصطفى', 'Mostafa'],
  ['علي', 'Ali'],
  ['ابراهيم', 'Ibrahim'],
  ['اسماعيل', 'Ismail'],
  ['اسحاق', 'Ishaq'],
  ['يعقوب', 'Yacoub'],
  ['يوسف', 'Youssef'],
  ['عمر', 'Omar'],
  ['عمرو', 'Amr'],
  ['خالد', 'Khaled'],
  ['طارق', 'Tarek'],
  ['هشام', 'Hesham'],
  ['حسن', 'Hassan'],
  ['حسين', 'Hussein'],
  ['سعيد', 'Saeed'],
  ['سعد', 'Saad'],
  ['سيد', 'Sayed'],
  ['السيد', 'Elsayed'],
  ['صلاح', 'Salah'],
  ['عادل', 'Adel'],
  ['سمير', 'Samir'],
  ['منير', 'Mounir'],
  ['نبيل', 'Nabil'],
  ['كريم', 'Karim'],
  ['اكرم', 'Akram'],
  ['امجد', 'Amgad'],
  ['اشرف', 'Ashraf'],
  ['ايمن', 'Ayman'],
  ['ايهاب', 'Ehab'],
  ['تامر', 'Tamer'],
  ['وليد', 'Walid'],
  ['وائل', 'Wael'],
  ['ياسر', 'Yasser'],
  ['هاني', 'Hany'],
  ['شريف', 'Sherif'],
  ['رامي', 'Ramy'],
  ['سامي', 'Samy'],
  ['فادي', 'Fady'],
  ['هادي', 'Hady'],
  ['شادي', 'Shady'],
  ['ماجد', 'Maged'],
  ['امير', 'Amir'],
  ['نادر', 'Nader'],
  ['باهر', 'Baher'],
  ['ماهر', 'Maher'],
  ['حاتم', 'Hatem'],
  ['حازم', 'Hazem'],
  ['عاصم', 'Assem'],
  ['باسم', 'Bassem'],
  ['قاسم', 'Qasem'],
  ['سالم', 'Salem'],
  ['غانم', 'Ghanem'],
  ['سليم', 'Selim'],
  ['حليم', 'Halim'],
  ['نديم', 'Nadim'],
  ['وسيم', 'Wassim'],
  ['جمال', 'Gamal'],
  ['كمال', 'Kamal'],
  ['جلال', 'Galal'],
  ['بلال', 'Bilal'],
  ['هلال', 'Helal'],
  ['طلال', 'Talal'],
  ['علاء', 'Alaa'],
  ['بهاء', 'Bahaa'],
  ['ضياء', 'Diaa'],
  ['عصام', 'Essam'],
  ['حسام', 'Hossam'],
  ['وسام', 'Wessam'],
  ['بسام', 'Bassam'],
  ['زياد', 'Ziad'],
  ['اياد', 'Eyad'],
  ['عماد', 'Emad'],
  ['مراد', 'Mourad'],
  ['فؤاد', 'Fouad'],
  ['معاذ', 'Moaz'],
  ['معتز', 'Moataz'],
  ['مروان', 'Marwan'],
  ['صفوان', 'Safwan'],
  ['رضوان', 'Radwan'],
  ['حمدان', 'Hamdan'],
  ['رمضان', 'Ramadan'],
  ['شعبان', 'Shaaban'],
  ['سليمان', 'Soliman'],
  ['عثمان', 'Othman'],
  ['عدنان', 'Adnan'],
  ['سلمان', 'Salman'],
  ['عمران', 'Omran'],
  ['حمدي', 'Hamdy'],
  ['مجدي', 'Magdy'],
  ['وجدي', 'Wagdy'],
  ['صبري', 'Sabry'],
  ['فكري', 'Fekry'],
  ['شكري', 'Shokry'],
  ['يسري', 'Yousry'],
  ['فتحي', 'Fathy'],
  ['صبحي', 'Sobhy'],
  ['لطفي', 'Lotfy'],
  ['وصفي', 'Wasfy'],
  ['حسني', 'Hosny'],
  ['عزمي', 'Azmy'],
  ['رسمي', 'Rasmy'],
  ['فهمي', 'Fahmy'],
  ['رضا', 'Reda'],
  ['يحيى', 'Yehia'],
  ['زكريا', 'Zakaria'],
  ['عيسى', 'Issa'],
  ['موسى', 'Moussa'],
  ['طه', 'Taha'],
  ['ياسين', 'Yassin'],
  ['مالك', 'Malek'],
  ['آدم', 'Adam'],
  ['نوح', 'Nouh'],
  ['هارون', 'Haroun'],
  ['داود', 'Dawoud'],
  ['ادريس', 'Idris'],
  ['الياس', 'Elias'],
  ['انس', 'Anas'],
  ['حمزة', 'Hamza'],
  ['اسامة', 'Osama'],
  ['خليل', 'Khalil'],
  ['جميل', 'Gamil'],
  ['توفيق', 'Tawfik'],
  ['رفيق', 'Rafik'],
  ['شفيق', 'Shafik'],
  ['صديق', 'Seddik'],
  ['فاروق', 'Farouk'],
  ['مرزوق', 'Marzouk'],
  ['ممدوح', 'Mamdouh'],
  ['مصباح', 'Mesbah'],
  ['مسعود', 'Masoud'],
  ['محفوظ', 'Mahfouz'],
  ['منصور', 'Mansour'],
  ['ناصر', 'Nasser'],
  ['منذر', 'Monzer'],
  ['بشير', 'Bashir'],
  ['صابر', 'Saber'],
  ['جابر', 'Gaber'],
  ['شاكر', 'Shaker'],
  ['عامر', 'Amer'],
  ['يونس', 'Younes'],
  ['مؤمن', 'Momen'],
  ['محسن', 'Mohsen'],
  ['متولي', 'Metwally'],
  ['شحاتة', 'Shehata'],
  ['عطية', 'Atia'],
  ['حامد', 'Hamed'],
  ['راشد', 'Rashed'],
  ['خليفة', 'Khalifa'],
  ['فرج', 'Farag'],
  ['سراج', 'Serag'],
  ['بهجت', 'Bahgat'],
  ['طلعت', 'Talaat'],
  ['مدحت', 'Medhat'],
  ['عزت', 'Ezzat'],
  ['رفعت', 'Refaat'],
  ['نشأت', 'Nashaat'],
  ['رأفت', 'Raafat'],
  ['صفوت', 'Safwat'],
  ['ثروت', 'Tharwat'],
  ['انور', 'Anwar'],
  ['بدوي', 'Badawy'],
  ['مرسي', 'Morsy'],
  ['زكي', 'Zaky'],
  ['مختار', 'Mokhtar'],

  // Compound Names (stored once with a single space; matched spaced or joined)
  ['عبد الله', 'Abdallah'],
  ['عبد الرحمن', 'Abdelrahman'],
  ['عبد الحميد', 'Abdelhamid'],
  ['عبد العزيز', 'Abdelaziz'],
  ['عبد الفتاح', 'Abdelfattah'],
  ['عبد المجيد', 'Abdelmagid'],
  ['عبد الكريم', 'Abdelkarim'],
  ['عبد الرحيم', 'Abdelrahim'],
  ['عبد الرزاق', 'Abdelrazak'],
  ['عبد السلام', 'Abdelsalam'],
  ['عبد الوهاب', 'Abdelwahab'],
  ['عبد المنعم', 'Abdelmonem'],
  ['عبد الناصر', 'Abdelnasser'],
  ['عبد القادر', 'Abdelkader'],
  ['عبد العظيم', 'Abdelazim'],
  ['عبد الجليل', 'Abdelgalil'],
  ['عبد الرازق', 'Abdelrazek'],
  ['عبد الستار', 'Abdelsattar'],
  ['عبد المعطي', 'Abdelmoaty'],
  ['عبد التواب', 'Abdeltawab'],
  ['عبد الغني', 'Abdelghany'],
  ['عبد الباسط', 'Abdelbasset'],
  ['عبد اللطيف', 'Abdellatif'],
  ['عبد النور', 'Abdelnour'],
  ['عبد النبي', 'Abdelnaby'],
  ['عبد العال', 'Abdelaal'],
  ['عبد الهادي', 'Abdelhady'],
  ['عبد المسيح', 'Abdelmasih'],
  ['ابو بكر', 'Abubakr'],
  ['ابو الوفا', 'Aboulwafa'],
  ['ابو العلا', 'Aboulela'],
  ['ام كلثوم', 'Omkolthoum'],
  ['نور الدين', 'Noureldin'],
  ['سيف الدين', 'Seifeldin'],
  ['عز الدين', 'Ezzeldin'],
  ['صلاح الدين', 'Salaheldin'],
  ['حسام الدين', 'Hossameldin'],
  ['علاء الدين', 'Alaaeldin'],
  ['بهاء الدين', 'Bahaaeldin'],
  ['كمال الدين', 'Kamaleldin'],
  ['جمال الدين', 'Gamaleldin'],
  ['ضياء الدين', 'Diaaeldin'],
  ['عماد الدين', 'Emadeldin'],

  // Common Arabic / Egyptian Female Names
  ['فاطمة', 'Fatma'],
  ['مريم', 'Mariam'],
  ['عائشة', 'Aisha'],
  ['زينب', 'Zainab'],
  ['خديجة', 'Khadija'],
  ['سارة', 'Sara'],
  ['نور', 'Nour'],
  ['نورا', 'Nora'],
  ['نورهان', 'Nourhan'],
  ['سلمى', 'Salma'],
  ['اسماء', 'Asmaa'],
  ['دعاء', 'Doaa'],
  ['شيماء', 'Shaimaa'],
  ['صفاء', 'Safaa'],
  ['وفاء', 'Wafaa'],
  ['هناء', 'Hanaa'],
  ['سناء', 'Sanaa'],
  ['نجلاء', 'Naglaa'],
  ['رجاء', 'Ragaa'],
  ['اسراء', 'Esraa'],
  ['رنا', 'Rana'],
  ['منى', 'Mona'],
  ['هدى', 'Hoda'],
  ['ندى', 'Nada'],
  ['سها', 'Soha'],
  ['مها', 'Maha'],
  ['نهى', 'Noha'],
  ['هبة', 'Heba'],
  ['منة', 'Menna'],
  ['ياسمين', 'Yasmine'],
  ['نسرين', 'Nesreen'],
  ['شيرين', 'Sherine'],
  ['نرمين', 'Nermeen'],
  ['رانيا', 'Rania'],
  ['داليا', 'Dalia'],
  ['غادة', 'Ghada'],
  ['سمر', 'Samar'],
  ['عبير', 'Abeer'],
  ['اميرة', 'Amira'],
  ['سميرة', 'Samira'],
  ['منيرة', 'Mounira'],
  ['نبيلة', 'Nabila'],
  ['كريمة', 'Karima'],
  ['جميلة', 'Gamila'],
  ['فريدة', 'Farida'],
  ['عزيزة', 'Aziza'],
  ['حليمة', 'Halima'],
  ['نعيمة', 'Naima'],
  ['سعاد', 'Soad'],
  ['وداد', 'Wedad'],
  ['امل', 'Amal'],
  ['امال', 'Amal'],
  ['منال', 'Manal'],
  ['نوال', 'Nawal'],
  ['احلام', 'Ahlam'],
  ['الهام', 'Elham'],
  ['انعام', 'Enaam'],
  ['سهام', 'Seham'],
  ['ريهام', 'Reham'],
  ['ايمان', 'Eman'],
  ['حنان', 'Hanan'],
  ['ابتسام', 'Ebtisam'],
  ['حياة', 'Hayat'],
  ['نجاة', 'Nagat'],
  ['فوزية', 'Fawzia'],
  ['سامية', 'Samia'],
  ['نادية', 'Nadia'],
  ['شادية', 'Shadia'],
  ['صباح', 'Sabah'],
  ['سماح', 'Samah'],
  ['رحاب', 'Rehab'],
  ['رباب', 'Rabab'],
  ['مروة', 'Marwa'],
  ['نجوى', 'Nagwa'],
  ['سلوى', 'Salwa'],
  ['لبنى', 'Lobna'],
  ['هاجر', 'Hagar'],
  ['ملك', 'Malak'],
  ['جنى', 'Jana'],
  ['حبيبة', 'Habiba'],
  ['ميار', 'Mayar'],
  ['رضوى', 'Radwa'],
  ['ميادة', 'Mayada'],
  ['مي', 'Mai'],
  ['اية', 'Aya'],
  ['امنية', 'Omnia'],
  ['دنيا', 'Donia'],
  ['سمية', 'Somaya'],
  ['رقية', 'Roqaya'],
  ['بسنت', 'Basant'],
  ['شهد', 'Shahd'],
  ['رحمة', 'Rahma'],
  ['نسمة', 'Nesma'],
  ['بسمة', 'Basma'],
  ['شروق', 'Shorouk'],
  ['صابرين', 'Sabreen'],

  // Common Coptic Egyptian Names
  ['جرجس', 'Gerges'],
  ['مينا', 'Mina'],
  ['كيرلس', 'Kerolos'],
  ['بيشوي', 'Bishoy'],
  ['شنودة', 'Shenouda'],
  ['بولا', 'Paula'],
  ['صموئيل', 'Samuel'],
  ['دانيال', 'Daniel'],
  ['مكاريوس', 'Makarios'],
  ['يوحنا', 'Youhanna'],
  ['مرقس', 'Morkos'],
  ['متى', 'Matta'],
  ['لوقا', 'Loka'],
  ['بطرس', 'Botros'],
  ['بولس', 'Boulos'],
  ['اندراوس', 'Andrawos'],
  ['فيلوباتير', 'Philopateer'],
  ['ابانوب', 'Abanoub'],
  ['انطونيوس', 'Antonios'],
  ['انطون', 'Anton'],
  ['ميخائيل', 'Mikhail'],
  ['روفائيل', 'Rafael'],
  ['غبريال', 'Ghabrial'],
  ['جورج', 'George'],
  ['جوزيف', 'Joseph'],
  ['بيتر', 'Peter'],
  ['مارك', 'Mark'],
  ['مايكل', 'Michael'],
  ['ميشيل', 'Michel'],
  ['ديفيد', 'David'],
  ['ريمون', 'Raimon'],
  ['ميلاد', 'Milad'],
  ['عياد', 'Ayad'],
  ['صليب', 'Salib'],
  ['بقطر', 'Baktar'],
  ['حنا', 'Hanna'],
  ['وهبة', 'Wahba'],
  ['تادرس', 'Tadros'],
  ['مقار', 'Makar'],
  ['عازر', 'Azar'],
  ['غالي', 'Ghaly'],
  ['ارميا', 'Eremia'],
  ['مارينا', 'Marina'],
  ['دميانة', 'Demiana'],
  ['فيرينا', 'Verena'],
  ['مونيكا', 'Monica'],
  ['ايريني', 'Irene'],
  ['ماري', 'Mary'],
  ['مارتينا', 'Martina'],
  ['تريزا', 'Teresa'],
  ['مادونا', 'Madonna'],
  ['نانسي', 'Nancy'],
  ['سيلفيا', 'Sylvia'],
  ['كلارا', 'Clara'],
  ['جوليا', 'Julia'],
];

// Build single & compound lookup maps from unique normalized entries only.
const SINGLE_NAME_MAP = new Map<string, string>();
const COMPOUND_SPACED_MAP = new Map<string, string>();
const COMPOUND_JOINED_MAP = new Map<string, string>();

for (const [rawAr, en] of RAW_NAME_DICTIONARY) {
  const key = normalizeArabicText(rawAr);
  if (!key) continue;
  if (key.includes(' ')) {
    if (!COMPOUND_SPACED_MAP.has(key)) {
      COMPOUND_SPACED_MAP.set(key, en);
      const joined = key.replace(MULTI_SPACE_RE, '');
      if (!COMPOUND_JOINED_MAP.has(joined)) {
        COMPOUND_JOINED_MAP.set(joined, en);
      }
    }
  } else if (!SINGLE_NAME_MAP.has(key)) {
    SINGLE_NAME_MAP.set(key, en);
  }
}

/**
 * Suggests an English full name strictly from the approved dictionary.
 * Returns null if input is empty/whitespace or if any token is not found in the dictionary.
 */
export function suggestEnglishName(arabicFullName: string): string | null {
  const normalized = normalizeArabicText(arabicFullName);
  if (!normalized) return null;

  const tokens = normalized.split(' ');
  const parts: string[] = [];

  for (let i = 0; i < tokens.length; ) {
    if (i + 1 < tokens.length) {
      const twoWord = `${tokens[i]} ${tokens[i + 1]}`;
      const compoundMatch = COMPOUND_SPACED_MAP.get(twoWord);
      if (compoundMatch) {
        parts.push(compoundMatch);
        i += 2;
        continue;
      }
    }

    const token = tokens[i];
    const match = SINGLE_NAME_MAP.get(token) ?? COMPOUND_JOINED_MAP.get(token);
    if (!match) {
      return null;
    }
    parts.push(match);
    i += 1;
  }

  return parts.length > 0 ? parts.join(' ') : null;
}

/**
 * Pure helper deciding whether to auto-fill, clear, or preserve the English name field.
 * If currentEnglish is non-empty and was entered/edited manually (englishWasAuto = false),
 * it is never modified.
 */
export function resolveEnglishName(
  arabic: string,
  currentEnglish: string,
  englishWasAuto: boolean
): { english: string; wasAuto: boolean } {
  if (currentEnglish.trim() !== '' && !englishWasAuto) {
    return { english: currentEnglish, wasAuto: false };
  }

  const suggested = suggestEnglishName(arabic);
  return {
    english: suggested ?? '',
    wasAuto: suggested !== null,
  };
}
