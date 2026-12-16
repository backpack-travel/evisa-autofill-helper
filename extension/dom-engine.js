// Shared Cross-Platform Zero-PII DOM Autofill Engine
// Used identically by:
//   1. Chrome Extension MV3 (via chrome.scripting.executeScript)
//   2. Mobile App WebView (iOS WKWebView / Android WebView / Capacitor postMessage bridge)
//   3. Interactive Mobile Preview Simulator (390x844)
//
// IMPORTANT: inspectVisibleFormFieldsInPage, applyFillPlanInPage, and extractHotelFromAnyPageInTab
// MUST remain 100% self-contained (zero closures over module-scope variables) so
// chrome.scripting.executeScript({ func }) can serialize them cleanly into any web page.

import { COUNTRY_CODES, ISO3_TO_ALPHA2 } from './mrz.js';

// Exact 14 locales supported across backpack.travel
export const BACKPACK_LOCALES = ['en', 'ru', 'de', 'es', 'fr', 'it', 'pt', 'tr', 'ar', 'fa', 'hi', 'zh', 'ja', 'ko'];

const _regionDisplayCache = new Map();
function getRegionDisplayName(alpha2, locale) {
  if (!alpha2 || alpha2.length !== 2 || typeof Intl === 'undefined' || !Intl.DisplayNames) return '';
  try {
    let dn = _regionDisplayCache.get(locale);
    if (!dn) {
      dn = new Intl.DisplayNames([locale], { type: 'region' });
      _regionDisplayCache.set(locale, dn);
    }
    const name = dn.of(alpha2);
    return name && name !== alpha2 ? name : '';
  } catch {
    return '';
  }
}

const _monthNamesCache = new Map();
function getLocalizedMonthVariants(monthNum, extraLocale = '') {
  if (monthNum < 1 || monthNum > 12) return [];
  const key = `${monthNum}:${extraLocale}`;
  if (_monthNamesCache.has(key)) return _monthNamesCache.get(key);
  const locales = extraLocale && !BACKPACK_LOCALES.includes(extraLocale)
    ? [extraLocale, ...BACKPACK_LOCALES]
    : BACKPACK_LOCALES;
  const out = [];
  const sampleDate = new Date(Date.UTC(2026, monthNum - 1, 15));
  for (const loc of locales) {
    try {
      const longM = new Intl.DateTimeFormat(loc, { month: 'long', timeZone: 'UTC' }).format(sampleDate);
      const shortM = new Intl.DateTimeFormat(loc, { month: 'short', timeZone: 'UTC' }).format(sampleDate);
      if (longM) out.push(longM);
      if (shortM) out.push(shortM.replace(/\.$/, ''));
    } catch {}
  }
  const uniq = [...new Set(out.filter(Boolean))];
  _monthNamesCache.set(key, uniq);
  return uniq;
}

export function getAllCountryNamesForCode(rawCode, extraLocale = '') {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) return [];
  const info = COUNTRY_CODES[code];
  const alpha2 = info?.alpha2 || ISO3_TO_ALPHA2[code] || (code.length === 2 ? code : '');
  const locales = extraLocale && !BACKPACK_LOCALES.includes(extraLocale)
    ? [extraLocale, ...BACKPACK_LOCALES]
    : BACKPACK_LOCALES;
  const localized = [];
  if (alpha2 && alpha2 !== 'UT') {
    for (const loc of locales) {
      const n = getRegionDisplayName(alpha2, loc);
      if (n) localized.push(n);
    }
  }
  const base = info
    ? [info.en, info.es, ...(info.alt || []), code, alpha2, info.ru]
    : [code, alpha2];
  return [...new Set([...base, ...localized].filter(Boolean))];
}

export function formatDateByPattern(isoDate, format) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '';
  const [yyyy, mm, dd] = isoDate.split('-');
  switch (format) {
    case 'DD/MM/YYYY':
      return `${dd}/${mm}/${yyyy}`;
    case 'DD.MM.YYYY':
      return `${dd}.${mm}.${yyyy}`;
    case 'DD-MM-YYYY':
      return `${dd}-${mm}-${yyyy}`;
    case 'MM/DD/YYYY':
      return `${mm}/${dd}/${yyyy}`;
    default:
      return isoDate;
  }
}

const MONTH_NAMES_EN = [
  '', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const MONTH_NAMES_ES = [
  '', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

export function buildValueCandidates(key, rawValue, dateFormat, datePart = null, pageLang = '') {
  if (!rawValue) return [];
  const normPageLang = String(pageLang || '').split('-')[0].toLowerCase();
  if (['birthDate', 'expiryDate', 'issueDate', 'arrivalDate', 'departureDate'].includes(key)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(rawValue)) {
      const [yyyy, mm, dd] = rawValue.split('-');
      const mNum = parseInt(mm, 10);
      const dNum = parseInt(dd, 10);
      const mName = MONTH_NAMES_EN[mNum] || '';
      const mNameEs = MONTH_NAMES_ES[mNum] || '';
      if (datePart === 'year') return [yyyy, `${yyyy}年`, `${yyyy}년`];
      if (datePart === 'month') {
        return [...new Set([
          mm,
          String(mNum),
          mName,
          mName.slice(0, 3),
          mName.toUpperCase(),
          `${mm} - ${mName}`,
          mNameEs,
          mNameEs.slice(0, 3),
          `${mNum}月`,
          `${mm}月`,
          `${mNum}월`,
          ...getLocalizedMonthVariants(mNum, normPageLang),
        ].filter(Boolean))];
      }
      if (datePart === 'day') return [...new Set([dd, String(dNum), `${dNum}日`, `${dNum}일`])];
      // Include human-readable radio labels like "14 DECEMBER 2026" (Singapore SGAC) alongside formatted date
      return [...new Set([
        formatDateByPattern(rawValue, dateFormat),
        `${dNum} ${mName.toUpperCase()} ${yyyy}`,
        `${dd} ${mName.toUpperCase()} ${yyyy}`,
        `${dd} ${mName.slice(0, 3)} ${yyyy}`,
      ].filter(Boolean))];
    }
    return [formatDateByPattern(rawValue, dateFormat)];
  }
  if (key === 'nationality' || key === 'issuingCountry' || key === 'departureCountry' || key === 'birthCountry') {
    const DEMONYMS = {
      FRA: 'FRENCH', RUS: 'RUSSIAN', DEU: 'GERMAN', ESP: 'SPANISH', ITA: 'ITALIAN',
      GBR: 'BRITISH', USA: 'AMERICAN', CHN: 'CHINESE', JPN: 'JAPANESE', KOR: 'KOREAN',
      IND: 'INDIAN', BRA: 'BRAZILIAN', TUR: 'TURKISH', THA: 'THAI', VNM: 'VIETNAMESE',
      IDN: 'INDONESIAN', KAZ: 'KAZAKH', UKR: 'UKRAINIAN', BLR: 'BELARUSIAN', UZB: 'UZBEK',
      SAU: 'SAUDI', IRN: 'IRANIAN', AUS: 'AUSTRALIAN', CAN: 'CANADIAN', NLD: 'DUTCH',
      POL: 'POLISH', CHE: 'SWISS', PRT: 'PORTUGUESE', MEX: 'MEXICAN', ARG: 'ARGENTINE',
      SGP: 'SINGAPOREAN', MYS: 'MALAYSIAN', PHL: 'FILIPINO', EGY: 'EGYPTIAN', ARE: 'EMIRATI',
    };
    const iso3 = String(rawValue || '').trim().toUpperCase();
    const names = getAllCountryNamesForCode(rawValue, normPageLang);
    const dem = key === 'nationality' ? DEMONYMS[iso3] : null;
    // Keep ISO3 code & demonym in top-3 so autocomplete comboboxes (e.g. TDAC "FRA : FRENCH") match immediately within .slice(0, 6)!
    const prioritized = [names[0], iso3.length === 3 ? iso3 : null, dem, ...names.slice(1)].filter(Boolean);
    const seen = new Set();
    const out = [];
    for (const v of prioritized) {
      const k = String(v).toLowerCase();
      if (!seen.has(k)) { seen.add(k); out.push(v); }
    }
    return out.length ? out : [rawValue];
  }
  if (key === 'destinationCity' || key === 'departureCity') {
    const iataMatch = rawValue.match(/\(([A-Z]{3})\)/) || rawValue.match(/^([A-Z]{3})(?:\s|-|$)/);
    const cityOnly = rawValue.split(/[—-]/)[0].replace(/\([A-Z]{3}\)/g, '').trim();
    const extras = [];
    if (key === 'destinationCity') {
      const hay = String(rawValue || '');
      const CITY_ALIASES = [
        [/cochin|kochi|коччи|кочин/i, ['COCHIN AIRPORT', 'COCHIN', 'KOCHI']],
        [/delhi|дели/i, ['DELHI AIRPORT', 'DELHI', 'NEW DELHI']],
        [/mumbai|bombay|мумбаи/i, ['MUMBAI AIRPORT', 'MUMBAI']],
        [/\bgoa\b|dabolim|mopa|гоа/i, ['GOA AIRPORT', 'GOA']],
        [/bengaluru|bangalore|бангалор/i, ['BENGALURU AIRPORT', 'BENGALURU', 'BANGALORE']],
        [/chennai|ченнаи/i, ['CHENNAI AIRPORT', 'CHENNAI']],
        [/kolkata|калькутта/i, ['KOLKATA AIRPORT', 'KOLKATA']],
        [/hyderabad|хайдарабад/i, ['HYDERABAD AIRPORT', 'HYDERABAD']],
        [/jaipur|джайпур/i, ['JAIPUR AIRPORT', 'JAIPUR']],
        [/ahmedabad|ахмедабад/i, ['AHMEDABAD AIRPORT', 'AHMEDABAD']],
        [/trivandrum|thiruvananthapuram|тривандрум/i, ['TRIVANDRUM AIRPORT', 'TRIVANDRUM']],
        [/beijing|пекин/i, ['Пекин', 'Beijing', 'PEK', 'PKX', 'Столичный аэропорт', 'Дасин']],
        [/shanghai|шанхай/i, ['Шанхай', 'Shanghai', 'PVG', 'SHA', 'Пудун']],
        [/guangzhou|гуанчжоу/i, ['Гуанчжоу', 'Guangzhou', 'CAN', 'Байюнь']],
        [/shenzhen|шэньчжэнь/i, ['Шэньчжэнь', 'Shenzhen', 'SZX']],
        [/chengdu|чэнду/i, ['Чэнду', 'Chengdu', 'TFU', 'CTU']],
        [/sanya|санья/i, ['Санья', 'Sanya', 'SYX']],
      ];
      for (const [re, vals] of CITY_ALIASES) {
        if (re.test(hay)) extras.push(...vals);
      }
    }
    return [...new Set([rawValue, iataMatch?.[1], cityOnly, ...extras].filter(Boolean))];
  }
  if (key === 'sex') {
    const s = rawValue.toUpperCase();
    if (s === 'F') {
      return [
        'Female', 'F', 'Woman',
        'Женский', 'Жен', 'Ж',
        'Weiblich', 'Frau',
        'Femenino', 'Mujer',
        'Féminin', 'Femme',
        'Femmina', 'Donna',
        'Feminino', 'Mulher',
        'Kadın', 'Bayan',
        'أنثى', 'زن', 'महिला',
        '女', '女性', '여성', '여',
      ];
    }
    if (s === 'M') {
      return [
        'Male', 'M', 'Man',
        'Мужской', 'Муж', 'М',
        'Männlich', 'Mann',
        'Masculino', 'Hombre', 'Varón',
        'Masculin', 'Homme',
        'Maschio', 'Uomo',
        'Erkek', 'Bay',
        'ذكر', 'مرد', 'पुरुष',
        '男', '男性', '남성', '남',
      ];
    }
    return [rawValue];
  }
  if (key === 'salutation') {
    const s = rawValue.toUpperCase();
    if (s === 'F') return ['MS', 'MRS', 'MISS', 'Ms', 'Mrs', 'Miss', 'Ms.', 'Mrs.', 'Г-жа', 'Госпожа', 'Frau', 'Sra', 'Sra.', 'Srta', 'Mme', 'Mlle', 'Sig.ra', 'Hanım', '女士', '小姐'];
    return ['MR', 'Mr', 'Mr.', 'Mister', 'Г-н', 'Господин', 'Herr', 'Sr', 'Sr.', 'M.', 'Sig.', 'Bey', '先生'];
  }
  if (key === 'passportType') {
    return [
      'ORDINARY PASSPORT', 'ORDINARY', 'P - Popular Passport', 'Popular Passport', 'International passport', 'Passport', 'NORMAL', 'REGULAR', 'P', rawValue,
      'Загранпаспорт', 'Заграничный паспорт', 'Заграничный паспорт РФ', 'Обычный паспорт', 'Общегражданский паспорт', 'Паспорт',
      'Reisepass', 'Normaler Reisepass', 'Gewöhnlicher Reisepass',
      'Pasaporte ordinario', 'Pasaporte común', 'Pasaporte normal', 'Pasaporte',
      'Passeport ordinaire', 'Passeport', 'Passaporto ordinario',
      'Passaporte comum', 'Passaporte ordinário',
      'Umuma Mahsus Pasaport', 'Bordo Pasaport',
      'جواز سفر عادي', 'گذرنامه عادی', 'साधारण पासपोर्ट',
      '普通护照', '护照', '一般旅券', '일반여권', '일반 여권',
    ];
  }
  if (key === 'purposeOfVisit') {
    if (/touris|turism|туризм|tourismus|tourisme|turizm|السياحة|گردشگری|पर्यटन|旅游|観光|관광|holiday|vacation|leisure|sightseeing/i.test(rawValue)) {
      const indiaPref = /5\s*year/i.test(rawValue)
        ? ['e-Tourist Visa 5 year (e-T1 V) - RECREATION/SIGHT-SEEING', '5 year']
        : /1\s*year/i.test(rawValue)
          ? ['e-Tourist Visa 1 year (e-T1 V) - RECREATION/SIGHT-SEEING', '1 year']
          : ['e-Tourist Visa 30 days (e-T1 V) - TOURISM,RECREATION,SIGHT-SEEING'];
      return [...new Set([
        'Tourism', 'Tourist', 'Holiday', 'Sightseeing or Holidaying', 'Sightseeing / Holiday',
        'Leisure', 'Vacation', rawValue,
        ...indiaPref,
        'Туризм / Отдых', 'Туризм', 'Отдых',
        'Tourismus', 'Urlaub', 'Freizeit',
        'Turismo', 'Turismo / Ocio', 'Vacaciones', 'Ocio',
        'Tourisme', 'Loisirs', 'Vacances',
        'Turismo / Vacanza', 'Vacanza',
        'Turismo / Lazer', 'Férias', 'Lazer',
        'Turizm', 'Tatil',
        'السياحة', 'سياحة', 'گردشگری', 'पर्यटन',
        '旅游', '观光', '観光', '관광', '여행',
        // Fallback for portals like Vietnam Pre-Arrival where tourism is labeled "Travel"
        'Travel', 'Путешествие', 'Reise', 'Viaje', 'Voyage', 'Viaggio', 'Viagem', 'Seyahat', '旅行',
      ])];
    }
    return [rawValue];
  }
  if (key === 'accommodationType') {
    if (/hotel|resort|отель|гостиниц|hôtel|otel|فندق|هتل|होटल|酒店|ホテル|호텔/i.test(rawValue)) {
      return [...new Set([
        rawValue, 'Hotel', 'Resort', 'Hotel / Resort',
        'Отель', 'Гостиница', 'Hôtel', 'Otel',
        'فندق', 'هتل', 'होटल',
        '酒店', '宾馆', '饭店', 'ホテル', '호텔',
      ])];
    }
    return [rawValue, 'Hotel'];
  }
  if (key === 'hotelName') {
    const stripped = String(rawValue).replace(/^(?:hotel|resort|hostel|villa|casa|grand\s+hotel)\s+/i, '').trim();
    return [...new Set([rawValue, stripped].filter(Boolean))];
  }
  if (key === 'phoneCountryCode') {
    const digits = String(rawValue || '').replace(/\D/g, '');
    return [...new Set([digits, digits ? `+${digits}` : '', rawValue].filter(Boolean))];
  }
  if (key === 'flightNumber') {
    const compact = String(rawValue).replace(/\s+/g, '');
    return [...new Set([rawValue, compact].filter(Boolean))];
  }
  if (key === 'travelMode') {
    return [...new Set([
      rawValue, 'AIR', 'Air', 'By Air', 'Flight', 'Commercial Flight', 'Plane', 'Aircraft',
      'Самолет', 'Самолёт', 'Авиа', 'Воздушный',
      'Aéreo', 'Avión', 'Vuelo', 'Flugzeug', 'Luftweg', 'Avion', 'Aereo',
      '航空', '飞机', '空路', '항공',
    ].filter(Boolean))];
  }
  if (key === 'phoneCountryCode') {
    const digits = String(rawValue).replace(/\D/g, '');
    return digits ? [`+${digits}`, digits] : [rawValue];
  }
  return [rawValue];
}

export function deriveTouristProfile(profile, mappings = []) {
  const hasMiddleNameField = mappings.some((m) => m.profileKey === 'middleName');
  const givenParts = String(profile.givenNames || '').trim().split(/\s+/).filter(Boolean);
  const phoneClean = String(profile.phone || '').trim();
  const phoneSplit = phoneClean.match(/^\+?(\d{1,3})[\s()-]+([\d\s()-]{6,})$/) || phoneClean.match(/^\+(\d)(\d{10})$/);
  let lengthOfStayDays = profile.lengthOfStayDays || '';
  if (!lengthOfStayDays && /^\d{4}-\d{2}-\d{2}$/.test(profile.arrivalDate || '') && /^\d{4}-\d{2}-\d{2}$/.test(profile.departureDate || '')) {
    const diff = Math.round((new Date(profile.departureDate) - new Date(profile.arrivalDate)) / 86400000);
    if (diff >= 1 && diff <= 365) lengthOfStayDays = String(diff);
  }
  return {
    ...profile,
    fullName: profile.fullName || [profile.givenNames, profile.surname].filter(Boolean).join(' '),
    firstName: hasMiddleNameField ? (givenParts[0] || '') : (profile.givenNames || ''),
    middleName: hasMiddleNameField ? givenParts.slice(1).join(' ') : '',
    salutation: profile.sex || '',
    passportType: profile.passportNumber ? 'ORDINARY PASSPORT' : '',
    purposeOfVisit: profile.purposeOfVisit
      ? (profile.visaDuration && /touris/i.test(profile.purposeOfVisit) ? `${profile.purposeOfVisit} (${profile.visaDuration})` : profile.purposeOfVisit)
      : (profile.visaDuration ? `Tourism (${profile.visaDuration})` : 'Tourism'),
    visaDuration: profile.visaDuration || '30 days',
    accommodationType: profile.accommodationType || 'Hotel',
    travelMode: profile.travelMode || 'AIR',
    lengthOfStayDays,
    birthCountry: profile.birthCountry || profile.issuingCountry || profile.nationality || '',
    hotelPostalCode: profile.hotelPostalCode || (String(profile.hotelAddress || '').match(/\b(\d{5,6})\b/)?.[1] || ''),
    phoneCountryCode: phoneSplit ? `+${phoneSplit[1]}` : '',
    phoneLocalNumber: phoneSplit ? phoneSplit[2].replace(/\D/g, '') : phoneClean.replace(/^\+\d{1,3}/, '').replace(/\D/g, ''),
  };
}

const PERSONAL_PASSENGER_KEYS = new Set([
  'surname', 'firstName', 'middleName', 'givenNames', 'fullName', 'salutation', 'sex',
  'birthDate', 'birthCountry', 'birthPlace', 'nationality', 'issuingCountry',
  'passportType', 'passportNumber', 'expiryDate', 'issueDate', 'passportScanFile',
]);

const SHARED_LEAD_FALLBACK_KEYS = new Set([
  'email', 'phone', 'phoneCountryCode', 'phoneLocalNumber',
  'arrivalDate', 'departureDate', 'lengthOfStayDays', 'purposeOfVisit',
  'accommodationType', 'hotelName', 'hotelAddress', 'hotelPhone',
  'flightNumber', 'airlineName', 'travelMode', 'destinationCity', 'departureCity', 'departureCountry',
]);

const REENTER_FIELD_RE = /(?:re[\s_-]?enter|reenter|confirm|repeat|повтор|подтверд|_re\b)/i;

export function buildFillPlan(anonymizedFields, mapResult, profileOrProfiles, localFiles = {}) {
  const fieldById = new Map(anonymizedFields.map((f) => [f.fieldId, f]));
  const rawProfiles = Array.isArray(profileOrProfiles)
    ? (profileOrProfiles.length > 0 ? profileOrProfiles : [{}])
    : [profileOrProfiles || {}];
  const derivedProfiles = rawProfiles.map((p) => deriveTouristProfile(p || {}, mapResult.mappings));
  const leadProfile = derivedProfiles[0] || {};
  const filesByPax = Array.isArray(localFiles.passengers) ? localFiles.passengers : null;

  // Resolve explicit passenger groups from DOM (e.g. passengers[0]/passengers[1], "Passenger 1"/"Passenger 2", "Взрослый 1"/"Взрослый 2")
  const explicitGroupOrder = [];
  for (const m of mapResult.mappings) {
    const fMeta = fieldById.get(m.fieldId);
    const grp = fMeta?.passengerGroup || '';
    if (grp && !explicitGroupOrder.includes(grp)) {
      explicitGroupOrder.push(grp);
    }
  }
  const hasMultiExplicitGroups = explicitGroupOrder.length > 1;
  const explicitGroupToSlot = new Map(explicitGroupOrder.map((g, idx) => [g, idx]));

  // Fallback occurrence-based passenger slot assignment when a form repeats identical passenger cards without indexed names/headings
  const keySlotCounter = new Map();

  return mapResult.mappings.map((m) => {
    const fMeta = fieldById.get(m.fieldId);
    if (m.confidence === 'blocked') {
      return { fieldId: m.fieldId, status: 'blocked', note: m.reason };
    }
    if (!m.profileKey) {
      return { fieldId: m.fieldId, status: 'review', note: m.reason };
    }

    let paxSlot = 0;
    if (hasMultiExplicitGroups && fMeta?.passengerGroup) {
      paxSlot = explicitGroupToSlot.get(fMeta.passengerGroup) ?? 0;
    } else if (!hasMultiExplicitGroups && derivedProfiles.length > 1 && PERSONAL_PASSENGER_KEYS.has(m.profileKey)) {
      const fieldSig = `${fMeta?.label || ''} ${fMeta?.name || ''} ${fMeta?.id || ''} ${fMeta?.placeholder || ''}`;
      if (!REENTER_FIELD_RE.test(fieldSig)) {
        const keyToken = `${m.profileKey}:${m.datePart || ''}`;
        paxSlot = keySlotCounter.get(keyToken) || 0;
        keySlotCounter.set(keyToken, paxSlot + 1);
      }
    }

    if (paxSlot >= derivedProfiles.length) {
      return {
        fieldId: m.fieldId,
        passengerIndex: paxSlot,
        status: 'review',
        note: `Добавьте Пассажира #${paxSlot + 1} в панель (профиль #1 не дублируем ради безопасности)`,
      };
    }

    const activeProfile = derivedProfiles[paxSlot];
    const paxFiles = filesByPax?.[paxSlot] || localFiles;

    if (m.profileKey === 'passportScanFile') {
      if (!paxFiles?.passportDataUrl) {
        return { fieldId: m.fieldId, passengerIndex: paxSlot, status: 'review', note: 'Сначала загрузите скан паспорта в блоке 1' };
      }
      return {
        fieldId: m.fieldId,
        passengerIndex: paxSlot,
        status: 'fill_file',
        profileKey: m.profileKey,
        fileDataUrl: paxFiles.passportDataUrl,
        fileName: paxFiles.passportFileName || 'passport-cropped-clean.jpg',
        note: m.reason,
      };
    }
    if (m.profileKey === 'bookingDocFile') {
      if (!localFiles.bookingDataUrl) {
        return { fieldId: m.fieldId, passengerIndex: paxSlot, status: 'review', note: 'Сначала загрузите PDF брони/билета в блоке 2' };
      }
      return {
        fieldId: m.fieldId,
        passengerIndex: paxSlot,
        status: 'fill_file',
        profileKey: m.profileKey,
        fileDataUrl: localFiles.bookingDataUrl,
        fileName: localFiles.bookingFileName || 'booking-confirmation.pdf',
        note: m.reason,
      };
    }
    let rawVal = activeProfile[m.profileKey];
    if (!rawVal && paxSlot > 0 && SHARED_LEAD_FALLBACK_KEYS.has(m.profileKey)) {
      rawVal = leadProfile[m.profileKey];
    }
    if (!rawVal) {
      return { fieldId: m.fieldId, passengerIndex: paxSlot, status: 'review', note: `В профиле #${paxSlot + 1} пусто поле "${m.profileKey}"` };
    }
    const baseCandidates = buildValueCandidates(m.profileKey, rawVal, m.dateFormat, m.datePart, fMeta?.pageLang || '');
    const remoteAliases = localFiles?.remoteRules?.valueAliases?.[m.profileKey];
    const isSelectLike = ['select', 'chosen-select', 'combobox', 'mat-select', 'cuppa-select', 'radio', 'aria-radio'].includes(fMeta?.type || '') || fMeta?.tag === 'select';
    let finalCandidates = baseCandidates;
    if (isSelectLike && Array.isArray(remoteAliases) && remoteAliases.length > 0) {
      const seenC = new Set();
      const merged = [];
      // For purposeOfVisit & passportType, remote aliases take top priority so portal-specific wording matches first
      const ordered = ['purposeOfVisit', 'passportType'].includes(m.profileKey)
        ? [...remoteAliases, ...baseCandidates]
        : [...baseCandidates, ...remoteAliases];
      for (const c of ordered) {
        const s = String(c || '').trim();
        const k = s.toLowerCase();
        if (!s || seenC.has(k)) continue;
        seenC.add(k);
        merged.push(s);
      }
      finalCandidates = merged;
    }
    return {
      fieldId: m.fieldId,
      passengerIndex: paxSlot,
      controlType: fMeta?.type || '',
      status: 'fill',
      profileKey: m.profileKey,
      candidates: finalCandidates,
      note: m.reason,
    };
  });
}

// ---------------- Self-Contained In-Page Functions (Desktop + Mobile 390x844 WebView) ----------------

export function inspectVisibleFormFieldsInPage() {
  // Always clear stale data-va-id attributes from previous steps / hidden panels / earlier cascade passes!
  document.querySelectorAll('[data-va-id]').forEach((n) => n.removeAttribute('data-va-id'));

  const isVisible = (node) => {
    if (!node) return false;
    const style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    const rect = node.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };

  const getLabelText = (node) => {
    const parts = [];
    const cleanTxt = (t) => String(t || '').replace(/^[\s*•:]+/, '').replace(/[\s*•:]+$/, '').replace(/\s+/g, ' ').trim();

    // Angular Material <mat-form-field> floating <mat-label> (e.g. Cambodia e-Arrival)
    const matField = node.closest?.('mat-form-field');
    if (matField) {
      const matLbl = matField.querySelector('mat-label, .mdc-floating-label');
      if (matLbl?.innerText) parts.push(cleanTxt(matLbl.innerText));
    }

    if (node.id) {
      const explicit = document.querySelector(`label[for="${CSS.escape(node.id)}"]`);
      if (explicit) parts.push(cleanTxt(explicit.innerText));
    }
    const parentLabel = node.closest('label');
    if (parentLabel) parts.push(cleanTxt(parentLabel.innerText));
    const aria = node.getAttribute('aria-label');
    if (aria) parts.push(cleanTxt(aria));
    const labelledBy = node.getAttribute('aria-labelledby');
    if (labelledBy) {
      for (const lid of labelledBy.split(/\s+/)) {
        const lNode = document.getElementById(lid);
        if (lNode?.innerText) parts.push(cleanTxt(lNode.innerText));
      }
    }
    const describedBy = node.getAttribute('aria-describedby');
    if (describedBy) {
      const d = document.getElementById(describedBy);
      if (d) parts.push(cleanTxt(d.innerText));
    }

    // Universal geometric visual label detection:
    // Pass 1: find direct label (preferring tightly-aligned label directly ABOVE in mobile/grid layouts over neighboring-column left labels).
    // Pass 2: if explicit or Pass-1 label is ONLY a generic sub-label ("Day"/"Month"/"Year"/"Text"/"Día"/"Mes"/"Año"),
    // ALSO prepend its parent group heading ("Fecha de nacimiento (*)", "Date of Birth", "Date Of Passport Expiry")!
    const GENERIC_SUB_RE = /^(day|month|year|dd|mm|yyyy|día|dia|mes|mês|año|ano|день|месяц|год|tag|monat|jahr|jour|mois|année|annee|giorno|mese|anno|gün|gun|ay|yıl|yil|اليوم|الشهر|السنة|روز|ماه|سال|दिन|महीना|साल|年|月|日|년|월|일|text|select|search|code|country code|mo\.\.\.|yea\.\.\.)$/i;
    const isAllGenericSub = (arr) => arr.length > 0 && arr.every((t) => GENERIC_SUB_RE.test(t));

    const findGeometricLabel = (skipGenericSub) => {
      const nRect = node.getBoundingClientRect();
      const nCenterY = (nRect.top + nRect.bottom) / 2;
      let outerForm = node.closest('form');
      while (outerForm?.parentElement?.closest('form')) {
        outerForm = outerForm.parentElement.closest('form');
      }
      const scope = outerForm || node.closest('main') || document.body;
      const leftCandidates = [];
      const aboveCandidates = [];
      const allEls = scope.querySelectorAll('label, legend, th, td, div, span, p, dt, b, strong, h2, h3, h4, h5, h6');

      for (const elNode of allEls) {
        if (elNode.contains(node) || node.contains(elNode)) continue;
        if (elNode.querySelector('input, select, textarea, button, form, table, mat-icon, .material-icons, .material-symbols-outlined')) continue;
        if (elNode.closest('button, [role="button"], [role="listbox"], [role="option"], mat-icon, .material-icons, .material-symbols-outlined, .mat-mdc-form-field-icon-suffix, .mat-mdc-form-field-icon-prefix, [aria-hidden="true"]')) continue;
        if (!isVisible(elNode)) continue;

        const t = cleanTxt(elNode.innerText);
        if (t.length < 2 || t.length > 90) continue;
        if (/^only letters|^enter\b|^please\b|^select\b|^yyyy$|^mm$|^dd$|^\*$|^[a-z0-9]+(?:_[a-z0-9]+)+$/i.test(t)) continue;
        if (skipGenericSub && GENERIC_SUB_RE.test(t)) continue;

        const r = elNode.getBoundingClientRect();
        if (r.height > 104 || r.width > 1200) continue;
        const cY = (r.top + r.bottom) / 2;

        // 1) Strictly to the LEFT on the same horizontal band (extended reach 620px so 2nd/3rd split date columns mm/dd still reach "Date of Birth")
        const gapLeft = nRect.left - r.right;
        const yAligned = Math.abs(cY - nCenterY) <= 38 || (r.bottom >= nRect.top - 4 && r.top <= nRect.bottom + 4);
        if (gapLeft >= -16 && gapLeft <= 620 && yAligned) {
          leftCandidates.push({
            text: t,
            dist: Math.max(0, gapLeft) + Math.abs(cY - nCenterY) * 2,
            isLabelTag: elNode.tagName === 'LABEL' ? 0 : 1,
            children: elNode.children.length,
          });
        }

        // 2) Directly ABOVE the input (a group heading starts to the left or aligned with the field, NEVER in the next column to the right!)
        const maxAbove = skipGenericSub ? 96 : 48;
        const gapAbove = nRect.top - r.bottom;
        const leftReach = skipGenericSub ? 640 : 240;
        const xOverlap = r.left <= nRect.right + 16 && r.right > nRect.left - leftReach;
        if (gapAbove >= -8 && gapAbove <= maxAbove && xOverlap) {
          aboveCandidates.push({
            text: t,
            gapAbove: Math.max(0, gapAbove),
            leftAlignDiff: Math.abs(r.left - nRect.left),
            dist: Math.max(0, gapAbove) + Math.abs(r.left - nRect.left) * 0.25,
            isLabelTag: elNode.tagName === 'LABEL' ? 0 : 1,
            children: elNode.children.length,
          });
        }
      }

      leftCandidates.sort((a, b) => a.dist - b.dist || a.isLabelTag - b.isLabelTag || a.children - b.children);
      aboveCandidates.sort((a, b) => a.dist - b.dist || a.isLabelTag - b.isLabelTag || a.children - b.children);

      const tightAbove = aboveCandidates.find((c) => c.gapAbove <= 22 && c.leftAlignDiff <= 36);
      if (skipGenericSub) {
        return aboveCandidates[0]?.text || leftCandidates[0]?.text || '';
      }
      if (tightAbove) return tightAbove.text;
      if (leftCandidates.length > 0) return leftCandidates[0].text;
      return aboveCandidates[0]?.text || '';
    };

    if (parts.filter(Boolean).length === 0) {
      const direct = findGeometricLabel(false);
      if (direct) parts.unshift(direct);
    }
    if (isAllGenericSub(parts.filter(Boolean))) {
      const parentHeading = findGeometricLabel(true);
      if (parentHeading) parts.unshift(parentHeading);
    }

    return [...new Set(parts.filter(Boolean))].join(' | ').slice(0, 140);
  };

  const pageLang = String(document.documentElement?.lang || '').trim().slice(0, 10);

  const getSectionHeading = (node) => {
    const container = node.closest('section, fieldset, form, .step, .card');
    const h = container?.querySelector('h1, h2, h3, legend');
    return h ? h.innerText.trim().slice(0, 80) : '';
  };

  // Detect multi-passenger slot markers on airline booking / check-in forms (Amadeus, Sabre, Navitaire, Trip.com, OneTwoTrip, Aeroflot, S7, Pobeda, Ryanair, Wizz)
  const PAX_ATTR_RE = /(?:passengers?|travelers?|travellers?|pax|adults?|adt|children|child|chd|infants?|inf)[\s._\-\[]*(\d+)/i;
  const PAX_HEADING_RE = /(?:passenger|adult|child|infant|traveler|traveller|пассажир|взрослый|реб[её]нок|младенец|passagier|erwachsener|kind|pasajero|adulto|ni[ñn]o|passager|passeggero|passageiro|yolcu|乘客|乗客|승객)\s*(?:№|#)?\s*(\d+)/i;
  const getPassengerGroup = (node) => {
    const attrSig = `${node.getAttribute('name') || ''} ${node.id || ''} ${node.getAttribute('formcontrolname') || ''} ${node.getAttribute('data-testid') || ''}`;
    const attrMatch = attrSig.match(PAX_ATTR_RE);
    if (attrMatch) {
      const prefix = attrMatch[0].replace(/\d+$/, '').replace(/[\s._\-\[]+$/, '').toLowerCase();
      return `attr:${prefix}:${attrMatch[1]}`;
    }
    let cur = node.parentElement;
    for (let depth = 0; depth < 8 && cur && cur !== document.body; depth++) {
      const curAttr = `${cur.id || ''} ${cur.getAttribute('data-testid') || ''} ${cur.getAttribute('data-passenger-index') || ''}`;
      const caMatch = curAttr.match(PAX_ATTR_RE);
      if (caMatch) {
        const prefix = caMatch[0].replace(/\d+$/, '').replace(/[\s._\-\[]+$/, '').toLowerCase();
        return `attr:${prefix}:${caMatch[1]}`;
      }
      const headingEl = cur.querySelector(':scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > legend, :scope > header, :scope > div[class*="title"], :scope > div[class*="header"], :scope > div[class*="heading"]');
      const hTxt = (headingEl?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      const hMatch = hTxt.match(PAX_HEADING_RE);
      if (hMatch) {
        const roleWord = hMatch[0].replace(/(?:№|#)?\s*\d+$/, '').trim().toLowerCase();
        return `head:${roleWord}:${hMatch[1]}`;
      }
      cur = cur.parentElement;
    }
    return '';
  };

  const fields = [];
  const seenRadioNames = new Set();
  const capturedNodes = new Set();
  let counter = 0;

  const isRadioVisible = (r) => {
    if (isVisible(r)) return true;
    const host = r.closest('label, [role="radio"], .radio, .form-check, .v-radio, .q-radio, mat-radio-button') || r.parentElement;
    return isVisible(host);
  };

  // Tailwind .sr-only / hidden <input type="file"> inside visible dropzones (e.g. Kenya eTA Step 3 passport upload)
  const isFileVisible = (f) => {
    if (isVisible(f)) return true;
    const host = f.closest('label, [role="button"], .dropzone, .upload, form') || f.parentElement;
    return isVisible(host);
  };

  // If a visible blocking modal with form controls is open on top (e.g. India Gatekeeper / Jamaica email modal),
  // scope scanning STRICTLY to that modal so we never fill dimmed background inputs behind the overlay!
  const modalCandidates = Array.from(
    document.querySelectorAll('#gatekeeper-popup, .ui-dialog, .modal.show, .modal.in, [role="dialog"][aria-modal="true"]'),
  ).filter((m) => {
    if (!isVisible(m)) return false;
    if (m.id === 'bp-visa-fill-root') return false;
    const modalControls = Array.from(m.querySelectorAll('input, select, textarea')).filter((c) => {
      if (c.disabled) return false;
      const t = (c.getAttribute('type') || '').toLowerCase();
      return !['hidden', 'submit', 'button', 'reset', 'image'].includes(t) && (t === 'radio' ? isRadioVisible(c) : isVisible(c));
    });
    return modalControls.length > 0;
  });
  const activeModalRoot = modalCandidates.length > 0 ? modalCandidates[modalCandidates.length - 1] : document;

  // 1) Native inputs, selects, textareas (including interactive readOnly datepickers & modal pickers!)
  const LANG_OPT_RE = /^(english|español|français|deutsch|русский|中文|日本語|한국어|العربية|português|italiano|bahasa|tiếng việt|ไทย|select language|language)$/i;
  const isUtilitySiteControl = (node, tag, type) => {
    if (type === 'search' || node.getAttribute('role') === 'searchbox') return true;
    const idName = `${node.name || ''} ${node.id || ''} ${node.getAttribute('aria-label') || ''}`.trim();
    if (/^(?:q|s|query|search|site[-_]?search|select[-_]?language|lang)$/i.test(idName)) return true;
    if (/srch\b|search[-_]?box|passportnumbersrch/i.test(idName)) return true;
    if (node.closest('[role="search"]')) return true;
    if (node.closest('header, nav')) {
      const f = node.closest('form');
      const fCount = f ? f.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]), select, textarea').length : 0;
      if (fCount < 3) return true;
    }
    if (tag === 'select' && node.options.length >= 2 && node.options.length <= 20) {
      const opts = Array.from(node.options).map((o) => o.text.trim()).filter(Boolean);
      if (opts.length >= 2 && opts.filter((t) => LANG_OPT_RE.test(t)).length >= Math.min(2, opts.length)) {
        return true;
      }
    }
    return false;
  };

  const controls = activeModalRoot.querySelectorAll('input, select, textarea');
  for (const node of controls) {
    if (node.disabled) continue;
    // Skip hidden search/checkbox controls nested inside angular2-multiselect (.cuppa-dropdown), Chosen.js (.chosen-drop), or Select2 (.select2-search)
    if (node.closest('.cuppa-dropdown .dropdown-list, .chosen-drop, .select2-search, .select2-drop')) continue;
    if (/^s2id_autogen/i.test(node.id || '') || node.classList.contains('select2-offscreen') || node.classList.contains('select2-focusser')) continue;

    const tag = node.tagName.toLowerCase();
    const type = (node.getAttribute('type') || (tag === 'select' ? 'select' : tag)).toLowerCase();
    if (['hidden', 'submit', 'button', 'reset', 'image', 'search'].includes(type)) continue;
    if (isUtilitySiteControl(node, tag, type)) continue;
    if (type === 'radio' ? !isRadioVisible(node) : type === 'file' ? !isFileVisible(node) : !isVisible(node)) continue;

    let isReadonlyDate = false;
    let isReadonlyPicker = false;
    if (node.readOnly) {
      const nameId = `${node.name || ''} ${node.id || ''}`;
      if (/remlen|count|char|total/i.test(nameId) || (/^\d+$/.test((node.value || '').trim()) && node.size && node.size <= 5)) {
        continue;
      }
      const onClickAttr = `${node.getAttribute('onclick') || ''} ${node.getAttribute('onfocus') || ''}`;
      const lblHint = getLabelText(node);
      if (
        node.classList.contains('hasDatepicker') ||
        /scwShow|datepicker|calendar/i.test(onClickAttr) ||
        /date|dob|dte|expir/i.test(nameId) ||
        /dd[./-]mm[./-]yyyy|mm[./-]dd[./-]yyyy|yyyy[./-]mm[./-]dd/i.test(node.placeholder || '') ||
        /date[\s_-]?of[\s_-]?(birth|expir|issue|arrival|depart)|birth[\s_-]?date|arrival[\s_-]?date/i.test(lblHint)
      ) {
        isReadonlyDate = true;
      } else {
        isReadonlyPicker = true;
      }
    }

    if (type === 'radio') {
      const groupKey = node.name || `__radio_group_${node.closest('fieldset, [role="radiogroup"], .form-group, .field')?.id || counter}`;
      if (seenRadioNames.has(groupKey)) continue;
      seenRadioNames.add(groupKey);
      const groupNodes = node.name
        ? Array.from(activeModalRoot.querySelectorAll(`input[type="radio"][name="${CSS.escape(node.name)}"]`)).filter(isRadioVisible)
        : Array.from((node.closest('fieldset, [role="radiogroup"], .form-group, .field') || node.parentElement.parentElement).querySelectorAll('input[type="radio"]')).filter(isRadioVisible);
      const fieldId = `va-${counter++}`;
      groupNodes.forEach((r) => {
        r.setAttribute('data-va-id', fieldId);
        capturedNodes.add(r);
      });
      const options = groupNodes.map((r) => ({
        value: r.value,
        text: (r.closest('label, [role="radio"], mat-radio-button, .q-radio, .v-radio')?.innerText || r.parentElement?.innerText || r.getAttribute('aria-label') || r.value || '').trim().slice(0, 60),
      }));
      const groupHost = node.closest('fieldset, mat-radio-group, [role="radiogroup"], .form-group, .field') || node.parentElement;
      fields.push({
        fieldId,
        tag: 'input',
        type: 'radio',
        name: node.name || '',
        id: node.id || '',
        formControlName: node.getAttribute('formcontrolname') || '',
        label: getLabelText(groupHost),
        placeholder: '',
        ariaLabel: groupHost?.getAttribute('aria-label') || node.getAttribute('aria-label') || '',
        title: node.getAttribute('title') || '',
        section: getSectionHeading(node),
        passengerGroup: getPassengerGroup(groupHost || node),
        pageLang,
        options,
      });
      continue;
    }

    const phRaw = node.getAttribute('placeholder') || '';
    const hasSiblingChevron = Boolean(
      tag === 'input' &&
      node.parentElement &&
      node.parentElement.querySelector('button, [role="button"], svg, i, [class*="arrow"], [class*="chevron"], [class*="caret"], [class*="dropdown"]'),
    );
    const isDropdownLikeInput =
      isReadonlyPicker ||
      (tag === 'input' &&
        (node.getAttribute('role') === 'combobox' ||
          node.getAttribute('aria-haspopup') === 'listbox' ||
          node.classList.contains('mat-mdc-autocomplete-trigger') ||
          /^(select\s+or\s+(enter|type)|select\b|choose\b)$/i.test(phRaw.trim()) ||
          (hasSiblingChevron && type === 'text' && (node.getAttribute('autocomplete') === 'off' || /select|enter|yyyy|mm|dd/i.test(phRaw)))));

    const fieldId = `va-${counter++}`;
    node.setAttribute('data-va-id', fieldId);
    capturedNodes.add(node);

    const labelTarget = (type === 'file' && node.getBoundingClientRect().width <= 2)
      ? (node.closest('label, [role="button"], .dropzone, .upload') || node.parentElement || node)
      : node;

    const item = {
      fieldId,
      tag,
      type: isDropdownLikeInput ? 'combobox' : (isReadonlyDate && type !== 'date' ? 'readonly-date' : type),
      name: node.name || '',
      id: node.id || '',
      dataTestId: node.getAttribute('data-testid') || node.closest?.('[data-testid]')?.getAttribute('data-testid') || '',
      formControlName: node.getAttribute('formcontrolname') || '',
      label: getLabelText(labelTarget),
      placeholder: phRaw,
      ariaLabel: node.getAttribute('aria-label') || '',
      title: node.getAttribute('title') || '',
      section: getSectionHeading(node),
      passengerGroup: getPassengerGroup(node),
      pageLang,
      domHint: [
        node.parentElement ? `${node.parentElement.tagName.toLowerCase()}.${String(node.parentElement.className || '').trim().split(/\s+/).slice(0, 2).join('.')}` : '',
        node.parentElement?.parentElement ? `${node.parentElement.parentElement.tagName.toLowerCase()}.${String(node.parentElement.parentElement.className || '').trim().split(/\s+/).slice(0, 2).join('.')}` : '',
      ].filter(Boolean).join(' < '),
    };

    if (tag === 'select') {
      item.options = Array.from(node.options).map((o) => ({
        value: o.value,
        text: o.text.trim().slice(0, 60),
      }));
    }
    fields.push(item);
  }

  // 2) Custom ARIA / Angular Material / PrimeNG / AntD / MUI / Cuba cuppa-dropdown / jQuery Chosen.js / Select2 triggers
  const customTriggers = activeModalRoot.querySelectorAll(
    '[role="combobox"]:not(input):not(select), [aria-haspopup="listbox"]:not(input):not(select), mat-select, angular2-multiselect, .cuppa-dropdown .c-btn, .ant-select-selector, .p-dropdown, .MuiSelect-select, .select2-selection, .chosen-container',
  );
  for (const node of customTriggers) {
    if (!isVisible(node)) continue;
    if (capturedNodes.has(node) || node.querySelector('[data-va-id]') || node.closest('[data-va-id]')) continue;
    const backedSelect = node.classList.contains('chosen-container') && node.previousElementSibling?.tagName === 'SELECT'
      ? node.previousElementSibling
      : null;
    const fieldId = `va-${counter++}`;
    node.setAttribute('data-va-id', fieldId);
    capturedNodes.add(node);
    const item = {
      fieldId,
      tag: node.tagName.toLowerCase(),
      type: 'combobox',
      name: node.getAttribute('name') || backedSelect?.name || '',
      id: node.id || backedSelect?.id || '',
      formControlName: node.getAttribute('formcontrolname') || '',
      label: getLabelText(node) || (backedSelect ? getLabelText(backedSelect) : ''),
      placeholder: (node.querySelector('.chosen-single')?.innerText || node.innerText || '').trim().slice(0, 50),
      ariaLabel: node.getAttribute('aria-label') || backedSelect?.getAttribute('aria-label') || '',
      title: node.getAttribute('title') || backedSelect?.getAttribute('title') || '',
      section: getSectionHeading(node),
      passengerGroup: getPassengerGroup(node),
      pageLang,
    };
    if (backedSelect && backedSelect.options?.length) {
      item.options = Array.from(backedSelect.options).slice(0, 80).map((o) => ({
        value: o.value,
        text: o.text.trim().slice(0, 80),
      }));
    }
    fields.push(item);
  }

  // 3) Custom non-input ARIA radio groups (e.g. Vue/Quasar/TDAC Gender radio buttons built with <div role="radio">)
  const ariaRadioGroups = activeModalRoot.querySelectorAll('[role="radiogroup"]');
  for (const grp of ariaRadioGroups) {
    if (!isVisible(grp)) continue;
    if (grp.querySelector('[data-va-id]')) continue;
    const radioItems = Array.from(grp.querySelectorAll('[role="radio"]')).filter(isVisible);
    if (radioItems.length === 0) continue;
    const fieldId = `va-${counter++}`;
    radioItems.forEach((r) => {
      r.setAttribute('data-va-id', fieldId);
      capturedNodes.add(r);
    });
    fields.push({
      fieldId,
      tag: grp.tagName.toLowerCase(),
      type: 'aria-radio',
      name: grp.getAttribute('name') || '',
      id: grp.id || '',
      formControlName: grp.getAttribute('formcontrolname') || '',
      label: getLabelText(grp),
      placeholder: '',
      ariaLabel: grp.getAttribute('aria-label') || '',
      title: grp.getAttribute('title') || '',
      section: getSectionHeading(grp),
      passengerGroup: getPassengerGroup(grp),
      pageLang,
      options: radioItems.map((r) => ({ value: r.getAttribute('aria-label') || r.innerText.trim(), text: r.innerText.trim().slice(0, 60) })),
    });
  }

  return fields;
}

export async function applyFillPlanInPage(planItems, opts = {}) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const centerNode = (node) => {
    try {
      node.scrollIntoView({ behavior: 'auto', block: 'center', inline: 'nearest' });
    } catch {}
  };

  const setNativeValue = (node, val) => {
    centerNode(node);
    const proto =
      node.tagName === 'TEXTAREA'
        ? HTMLTextAreaElement.prototype
        : node.tagName === 'SELECT'
          ? HTMLSelectElement.prototype
          : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(node, val);
    else node.value = val;
    node.dispatchEvent(new Event('focus', { bubbles: true }));
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
    node.dispatchEvent(new Event('blur', { bubbles: true }));
  };

  const humanClick = (elNode) => {
    const rect = elNode.getBoundingClientRect();
    const opts = {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    };
    elNode.dispatchEvent(new MouseEvent('pointerdown', opts));
    elNode.dispatchEvent(new MouseEvent('mousedown', opts));
    elNode.dispatchEvent(new MouseEvent('pointerup', opts));
    elNode.dispatchEvent(new MouseEvent('mouseup', opts));
    elNode.dispatchEvent(new MouseEvent('click', opts));
  };

  const isVisibleNode = (o) => {
    if (!o || o.nodeType !== 1) return false;
    const s = window.getComputedStyle(o);
    if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return false;
    const r = o.getBoundingClientRect();
    return r.width > 12 && r.height > 12;
  };

  const getVisibleOptions = (extraNodes = []) => {
    const sel = [
      '[role="option"]',
      'mat-option',
      '.mat-mdc-option',
      '.ant-select-item-option',
      '.p-dropdown-item',
      '.select2-results__option',
      '.select2-result-label',
      '.MuiMenuItem-root',
      '.v-list-item',
      '.q-item',
      '.el-select-dropdown__item',
      '.dropdown-item',
      '.ng-option',
      '.vs__dropdown-option',
      '.cuppa-dropdown li.pure-checkbox',
      '.lazyContainer li',
      'li[data-value]',
      'ul[role="listbox"] li',
      '[class*="dropdown"] li',
      '[class*="menu"] li',
      '[class*="list"] [class*="item"]',
      '[class*="option"]',
    ].join(', ');
    const found = new Set(Array.from(document.querySelectorAll(sel)).filter(isVisibleNode));
    for (const en of extraNodes) {
      if (!en || en.nodeType !== 1) continue;
      if (isVisibleNode(en)) {
        const leaves = en.querySelectorAll('li, mat-option, [role="option"], button, a, div');
        if (leaves.length === 0) {
          found.add(en);
        } else {
          for (const lf of leaves) {
            if (isVisibleNode(lf) && lf.children.length <= 2) {
              const txt = (lf.innerText || '').trim();
              if (txt.length >= 1 && txt.length <= 90) found.add(lf);
            }
          }
        }
      }
    }
    return Array.from(found);
  };

  // Mobile 390x844 widget cleanup: close Cuba .cuppa-dropdown if still open, and close Angular MatDialog if Escape didn't dismiss it
  const closeLingeringPopups = async (node) => {
    const cuppaHost = node.closest('angular2-multiselect, .cuppa-dropdown') || node;
    const cuppaList = cuppaHost?.querySelector?.('.dropdown-list');
    if (cuppaList && isVisibleNode(cuppaList)) {
      const toggleBtn = cuppaHost.querySelector('.c-btn');
      if (toggleBtn) {
        humanClick(toggleBtn);
        await sleep(60);
      }
    }
    const openDialog = document.querySelector('[role="dialog"], .mat-mdc-dialog-container');
    if (openDialog && isVisibleNode(openDialog)) {
      const closeBtn = openDialog.querySelector('button[mat-dialog-close], [aria-label*="close" i], .close, .close-btn, [class*="close"], button:has(svg), mat-icon');
      if (closeBtn) {
        humanClick(closeBtn);
        await sleep(80);
      }
    }
  };

  const fillCustomCombobox = async (node, candidates) => {
    centerNode(node);
    await sleep(70);

    const addedPopupNodes = [];
    const obs = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'childList') {
          for (const an of m.addedNodes) {
            if (an.nodeType === 1) addedPopupNodes.push(an);
          }
        } else if (m.type === 'attributes' && m.target?.nodeType === 1) {
          addedPopupNodes.push(m.target);
        }
      }
    });
    obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'hidden', 'aria-expanded'] });

    const stripFlagEmoji = (s) => s.replace(/^[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}\s]+/u, '').trim();
    const normAccents = (s) => stripFlagEmoji(String(s || ''))
      .replace(/\uFF08/g, '(')
      .replace(/\uFF09/g, ')')
      .replace(/\u0131/g, 'i')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

    const findMatchingOption = (opts, cands) => {
      const candsLower = cands.map((c) => normAccents(c)).filter(Boolean);
      // 1) Exact match in candidate priority order (so "Tourism" beats "Travel" when both exist)
      for (const c of candsLower) {
        const hit = opts.find((o) => {
          const txt = normAccents(o.innerText || o.textContent || '');
          const dv = normAccents(o.getAttribute('data-value') || '');
          return txt === c || (dv && dv === c);
        });
        if (hit) return hit;
      }
      // 2) Substring / boundary match in candidate priority order
      for (const c of candsLower) {
        const isCjkOrRtl = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af\u0600-\u06ff\u0900-\u097f]/.test(c);
        const re = (!isCjkOrRtl && c.length < 5)
          ? new RegExp(`(^|[\\s:\\-/()\\[\\],])${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[\\s:\\-/()\\[\\],])`)
          : null;
        const hit = opts.find((o) => {
          const txt = normAccents(o.innerText || o.textContent || '');
          if (!txt || txt.length > 220) return false;
          if (c.length >= 5) return txt.includes(c);
          if (c.length >= 2 && isCjkOrRtl) return txt.includes(c);
          return re ? re.test(txt) : false;
        });
        if (hit) return hit;
      }
      return null;
    };

    const cuppaHost = node.matches('angular2-multiselect, .cuppa-dropdown')
      ? node
      : node.closest('angular2-multiselect, .cuppa-dropdown');
    const chosenHost = node.matches('.chosen-container')
      ? node
      : node.closest('.chosen-container');

    const getScopedOptions = () => {
      if (chosenHost) {
        return Array.from(chosenHost.querySelectorAll('.chosen-results li.active-result, .chosen-results li')).filter((li) =>
          isVisibleNode(li) && !li.classList.contains('group-result') && !li.classList.contains('disabled-result'),
        );
      }
      if (cuppaHost) {
        return Array.from(cuppaHost.querySelectorAll('li.pure-checkbox, .lazyContainer li')).filter(isVisibleNode);
      }
      // On MUI Autocomplete / ARIA comboboxes, scope strictly to the popup referenced by aria-controls
      const controlledId = node.getAttribute('aria-controls') || node.getAttribute('aria-owns');
      if (controlledId) {
        const controlledEl = document.getElementById(controlledId);
        if (controlledEl && isVisibleNode(controlledEl)) {
          const scoped = Array.from(controlledEl.querySelectorAll('[role="option"], li')).filter(isVisibleNode);
          if (scoped.length > 0) return scoped;
        }
      }
      // On Angular Material CDK, skip snackbars/tooltips and prefer the topmost .cdk-overlay-pane containing real options!
      const cdkPanes = Array.from(document.querySelectorAll('.cdk-overlay-pane')).filter((p) =>
        isVisibleNode(p) && !p.querySelector('mat-snack-bar-container, .mat-mdc-snack-bar-container, mat-tooltip-component'),
      );
      for (let i = cdkPanes.length - 1; i >= 0; i--) {
        const optNodes = Array.from(cdkPanes[i].querySelectorAll('mat-option, .mat-mdc-option, [role="option"]')).filter(isVisibleNode);
        if (optNodes.length > 0) return optNodes;
      }
      for (let i = cdkPanes.length - 1; i >= 0; i--) {
        const listNodes = Array.from(cdkPanes[i].querySelectorAll('li, [role="menuitem"]')).filter(isVisibleNode);
        if (listNodes.length > 0) return listNodes;
      }
      return getVisibleOptions(addedPopupNodes);
    };

    try {
      // Handle jQuery Chosen.js (.chosen-container), Cuba angular2-multiselect (.c-btn), & Angular Material mat-select
      if (chosenHost) {
        const chSingle = chosenHost.querySelector('.chosen-single') || chosenHost;
        if (!chosenHost.classList.contains('chosen-with-drop')) {
          humanClick(chSingle);
          await sleep(220);
        }
      } else if (cuppaHost) {
        const cBtn = cuppaHost.querySelector('.c-btn') || node;
        const cList = cuppaHost.querySelector('.dropdown-list');
        if (!cList || !isVisibleNode(cList)) {
          humanClick(cBtn);
          await sleep(180);
        }
      } else if (node.tagName === 'MAT-SELECT' || node.matches('.mat-mdc-select')) {
        const matTrig = node.querySelector('.mat-mdc-select-trigger') || node;
        humanClick(matTrig);
        await sleep(220);
      } else {
        const triggerTarget =
          node.querySelector('.mat-mdc-select-trigger') ||
          node.closest('mat-form-field') ||
          node;
        humanClick(triggerTarget);
        if (triggerTarget !== node && triggerTarget.tagName === 'MAT-FORM-FIELD') humanClick(node);
        await sleep(180);
      }

      // Step 1: Check visible options IMMEDIATELY BEFORE typing (fixes TDAC month "SEP"/"09")
      let opts = getScopedOptions();
      if (opts.length === 0 && !cuppaHost) {
        const wrap = node.parentElement?.parentElement || node.parentElement;
        const arrow = wrap?.querySelector('button, [role="button"], [class*="arrow"], [class*="chevron"], [class*="caret"], [class*="icon"], svg');
        if (arrow && arrow !== node) {
          humanClick(arrow);
          await sleep(180);
          opts = getScopedOptions();
        }
      }

      const immediateMatch = findMatchingOption(opts, candidates);
      if (immediateMatch) {
        const clickTarget = immediateMatch.querySelector('a, label') || immediateMatch;
        humanClick(clickTarget);
        await sleep(220);
        await closeLingeringPopups(node);
        return true;
      }

      // Step 2: Type search candidates into scoped cuppa/dialog/combobox input (NEVER leak into another dropdown on the page!)
      const cuppaSearch = cuppaHost?.querySelector('.c-input, input[type="text"]:not([readonly])');
      const dialogSearch = !cuppaHost ? document.querySelector('[role="dialog"] input, .mat-mdc-dialog-container input') : null;
      const searchInput = (cuppaSearch && isVisibleNode(cuppaSearch))
        ? cuppaSearch
        : (dialogSearch && isVisibleNode(dialogSearch))
          ? dialogSearch
          : (node.tagName === 'INPUT' && !node.readOnly ? node : node.querySelector('input:not([readonly])'));

      const searchQueries = [...new Set(candidates.filter((c) => c && String(c).length >= 2))].slice(0, 6);
      if (searchInput && !searchInput.readOnly && searchQueries.length > 0) {
        const proto = HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        for (const q of searchQueries) {
          if (setter) setter.call(searchInput, q);
          else searchInput.value = q;
          searchInput.dispatchEvent(new Event('input', { bubbles: true }));
          searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
          searchInput.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', bubbles: true }));
          await sleep(220);

          for (let attempt = 0; attempt < 3; attempt++) {
            opts = getScopedOptions();
            const chosen = findMatchingOption(opts, candidates);
            if (chosen) {
              const clickTarget = chosen.querySelector('a, label') || chosen;
              humanClick(clickTarget);
              await sleep(110);
              await closeLingeringPopups(node);
              return true;
            }
            await sleep(110);
          }
        }
        if (setter) setter.call(searchInput, '');
        searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      }

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await closeLingeringPopups(node);
      return false;
    } finally {
      obs.disconnect();
    }
  };

  const highlight = (node, kind, title) => {
    const target = node.type === 'radio'
      ? (node.closest('.question-block, fieldset, [role="radiogroup"], .form-group, .field, tr') || node.parentElement?.parentElement || node)
      : node.type === 'checkbox'
        ? (node.closest('fieldset, .form-group, .field, label') || node)
        : node;
    if (kind === 'filled') {
      target.style.outline = '2px solid #10b981';
      target.style.outlineOffset = '1px';
    } else if (kind === 'review') {
      target.style.outline = '2px solid #f59e0b';
      target.style.outlineOffset = '1px';
    } else if (kind === 'blocked') {
      target.style.outline = '2px dashed #ef4444';
      target.style.outlineOffset = '2px';
    }
    if (title) target.title = title;
  };

  let filledCount = 0;
  let reviewCount = 0;
  let blockedCount = 0;
  let selectChanged = false;
  const fieldOutcomes = {};

  // Pre-fill: dismiss harmless language prompts / announcements / cookie banners blocking the form
  const dismissHarmlessModalsAndPickers = () => {
    try {
      if (document.activeElement && document.activeElement.tagName === 'INPUT') {
        document.activeElement.blur();
      }
      const dp = document.getElementById('ui-datepicker-div');
      if (dp && dp.style.display !== 'none') dp.style.display = 'none';
      const scw = document.getElementById('scw');
      if (scw && scw.style.visibility !== 'hidden') scw.style.visibility = 'hidden';
      document.querySelectorAll('.datepicker-dropdown, .ui-datepicker, .flatpickr-calendar.open').forEach((d) => {
        if (d.style.display !== 'none') d.style.display = 'none';
      });

      const NEVER_AUTO_CLICK_RE = /final\s+submit|confirm\s+payment|pay\s+now|proceed\s+to\s+pay|submit\s+application|delete\s+application|cancel\s+application|criminal|arrested|deported/i;
      const LANG_DIALOG_RE = /switch\s+website\s+language|device\s+language|choose\s+your\s+language|select\s+language/i;
      const INFO_DIALOG_RE = /nationality\s+selected|you\s+have\s+selected.*nationality|following\s+documents\s+are\s+required|important\s+notice|announcement|advisory|reminder|without\s+visa|visa[\s-]free|exempt\s+from\s+visa|note\s*:|notice\b|before\s+you\s+start|cookie|we\s+use\s+cookies|privacy\s+policy/i;

      const dlgNodes = document.querySelectorAll(
        '.ui-dialog, [role="dialog"], .modal.show, .modal.in, .modal.d-block, .mat-mdc-dialog-container, .swal2-popup, .ant-modal, .el-dialog, .q-dialog, .MuiDialog-paper, [class*="cookie-banner"], [id*="cookie"]',
      );
      for (const dlg of dlgNodes) {
        if (!isVisibleNode(dlg) || dlg.id === 'bp-visa-fill-root') continue;
        // Never dismiss a dialog that contains real form inputs (e.g. India Gatekeeper / login / email verification)!
        const formInputs = Array.from(dlg.querySelectorAll('input, select, textarea')).filter((c) => {
          const t = (c.type || '').toLowerCase();
          return !c.disabled && !['hidden', 'submit', 'button', 'reset', 'image'].includes(t) && isVisibleNode(c);
        });
        if (formInputs.length > 0) continue;

        const txt = (dlg.innerText || '').replace(/\s+/g, ' ').trim();
        if (!txt || NEVER_AUTO_CLICK_RE.test(txt)) continue;

        if (LANG_DIALOG_RE.test(txt)) {
          const btns = Array.from(dlg.querySelectorAll('button, a, [role="button"]')).filter(isVisibleNode);
          const pick =
            btns.find((b) => /continue\s+in\s+english|english/i.test((b.innerText || '').trim())) ||
            btns.find((b) => /русск|russian|ok|close/i.test((b.innerText || '').trim()));
          if (pick) pick.click();
          continue;
        }

        const remotePopupKws = Array.isArray(opts?.remoteRules?.harmlessPopupKeywords) ? opts.remoteRules.harmlessPopupKeywords : [];
        const txtLower = txt.toLowerCase();
        const isRemoteHarmlessPopup = remotePopupKws.some((kw) => kw && txtLower.includes(String(kw).toLowerCase()));
        if (INFO_DIALOG_RE.test(txt) || isRemoteHarmlessPopup) {
          const btns = Array.from(dlg.querySelectorAll('button, input[type="button"], a[role="button"], .close, .btn-close')).filter(isVisibleNode);
          const okBtn = btns.find((b) =>
            /^(ok|okay|close|got\s+it|i\s+understand|understand|dismiss|accept|accept\s+all|agree|continue|закрыть|понятно|принять|×|✕|x)$/i.test(
              (b.innerText || b.value || b.getAttribute('aria-label') || '').trim(),
            ),
          );
          if (okBtn) okBtn.click();
        }
      }
    } catch {}
  };
  dismissHarmlessModalsAndPickers();

  for (const item of planItems) {
    const nodes = Array.from(document.querySelectorAll(`[data-va-id="${CSS.escape(item.fieldId)}"]`));
    if (nodes.length === 0) {
      fieldOutcomes[item.fieldId] = 'not_found_in_dom';
      continue;
    }
    const node = nodes[0];

    // Respect user manual corrections: NEVER overwrite a field the traveler manually typed/selected!
    if (nodes.some((n) => n.getAttribute('data-bp-user-edited') === '1')) {
      fieldOutcomes[item.fieldId] = 'preserved_user_edit';
      filledCount++;
      continue;
    }

    if (item.status === 'blocked') {
      highlight(node, 'blocked', `Пропущено (требуется человек): ${item.note || ''}`);
      fieldOutcomes[item.fieldId] = 'blocked';
      blockedCount++;
      continue;
    }

    if (node.type === 'file') {
      if (item.status === 'fill_file' && item.fileDataUrl) {
        try {
          const [meta, b64] = item.fileDataUrl.split(',');
          let mime = (meta.match(/data:([^;]+);/) || [])[1] || 'image/jpeg';
          const acceptAttr = String(node.getAttribute('accept') || '').toLowerCase();
          const nearText = (node.closest('tr, .row, form, div')?.innerText || '').slice(0, 350);
          const wantsPdf = mime.startsWith('image/') && (
            (acceptAttr.includes('pdf') && !acceptAttr.includes('image')) ||
            /file\s+format\s*:?\s*pdf|pdf\s+only|only\s+pdf|в\s+формате\s+pdf/i.test(nearText)
          );

          let outBytes;
          let outName = item.fileName || 'passport-scan.jpg';

          if (wantsPdf) {
            const img = await new Promise((resolve, reject) => {
              const im = new Image();
              im.onload = () => resolve(im);
              im.onerror = reject;
              im.src = item.fileDataUrl;
            });
            const maxDim = 1400;
            const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
            const w = Math.max(1, Math.round((img.naturalWidth || 800) * scale));
            const h = Math.max(1, Math.round((img.naturalHeight || 600) * scale));
            const cv = document.createElement('canvas');
            cv.width = w;
            cv.height = h;
            const ctx2 = cv.getContext('2d');
            ctx2.fillStyle = '#ffffff';
            ctx2.fillRect(0, 0, w, h);
            ctx2.drawImage(img, 0, 0, w, h);

            let jpgBytes = null;
            for (const q of [0.82, 0.70, 0.56, 0.42]) {
              const jUrl = cv.toDataURL('image/jpeg', q);
              const jBin = atob(jUrl.split(',')[1]);
              const arr = new Uint8Array(jBin.length);
              for (let i = 0; i < jBin.length; i++) arr[i] = jBin.charCodeAt(i);
              jpgBytes = arr;
              if (arr.length <= 270000) break;
            }

            // Pure-JS PDF 1.4 wrapper embedding raw JPEG via /DCTDecode (0 bytes sent to server)
            const enc = new TextEncoder();
            const chunks = [];
            let offset = 0;
            const pushStr = (s) => { const u = enc.encode(s); chunks.push(u); offset += u.length; };
            const pushBin = (u) => { chunks.push(u); offset += u.length; };
            const offsets = [0];
            pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
            offsets.push(offset);
            pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
            offsets.push(offset);
            pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
            const ptW = 595;
            const ptH = Math.round((595 * h) / w);
            offsets.push(offset);
            pushStr(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`);
            offsets.push(offset);
            pushStr(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpgBytes.length} >>\nstream\n`);
            pushBin(jpgBytes);
            pushStr('\nendstream\nendobj\n');
            const contentStream = `q\n${ptW} 0 0 ${ptH} 0 0 cm\n/Im0 Do\nQ\n`;
            offsets.push(offset);
            pushStr(`5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`);
            const xrefPos = offset;
            pushStr(`xref\n0 6\n0000000000 65535 f \n`);
            for (let i = 1; i <= 5; i++) {
              pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
            }
            pushStr(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);
            outBytes = new Uint8Array(offset);
            let pos = 0;
            for (const c of chunks) { outBytes.set(c, pos); pos += c.length; }
            mime = 'application/pdf';
            outName = outName.replace(/\.[a-z0-9]+$/i, '') + '.pdf';
          } else {
            const bin = atob(b64);
            outBytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) outBytes[i] = bin.charCodeAt(i);
          }

          const file = new File([outBytes], outName, { type: mime });
          const dt = new DataTransfer();
          dt.items.add(file);
          node.files = dt.files;
          node.dispatchEvent(new Event('input', { bubbles: true }));
          node.dispatchEvent(new Event('change', { bubbles: true }));
          highlight(node, 'filled', `Прикреплён локальный файл (${file.name}, ${Math.round(outBytes.length / 1024)} КБ)`);
          fieldOutcomes[item.fieldId] = wantsPdf ? 'filled_file_auto_pdf' : 'filled_file';
          filledCount++;
        } catch (err) {
          highlight(node, 'review', `Не удалось прикрепить файл автоматически: ${err.message}`);
          fieldOutcomes[item.fieldId] = `file_err:${err.message}`;
          reviewCount++;
        }
      } else {
        highlight(node, 'review', `Загрузите файл вручную (${item.note || ''})`);
        fieldOutcomes[item.fieldId] = `review:${item.note || 'no_file'}`;
        reviewCount++;
      }
      continue;
    }

    if (item.status !== 'fill' || !item.candidates || item.candidates.length === 0) {
      highlight(node, 'review', `Не заполнено — проверьте вручную (${item.note || ''})`);
      fieldOutcomes[item.fieldId] = `review:${item.note || 'unmapped'}`;
      reviewCount++;
      continue;
    }

    const candidatesLower = item.candidates.map((c) => String(c).trim().toLowerCase());

    const isCustomCombo =
      item.controlType === 'combobox' ||
      node.getAttribute('role') === 'combobox' ||
      node.getAttribute('aria-haspopup') === 'listbox' ||
      node.matches('mat-select, angular2-multiselect, .cuppa-dropdown .c-btn, .ant-select-selector, .p-dropdown, .MuiSelect-select, .select2-selection');
    if (isCustomCombo && node.tagName !== 'SELECT') {
      const chosenSingleEl = node.classList.contains('chosen-container') ? node.querySelector('.chosen-single') : null;
      const isChosenUnselected = Boolean(chosenSingleEl && chosenSingleEl.classList.contains('chosen-default'));
      const currentVal = isChosenUnselected
        ? ''
        : (chosenSingleEl?.querySelector('span')?.innerText || node.querySelector?.('.c-btn')?.innerText || node.value || node.innerText || '').trim().toLowerCase();
      if (currentVal && !/^select\b|^choose\b|^--/.test(currentVal) && candidatesLower.some((c) => currentVal === c || (c.length >= 3 && currentVal.includes(c)))) {
        highlight(node, 'filled', `Уже заполнено (${item.profileKey})`);
        fieldOutcomes[item.fieldId] = 'filled_combo_cached';
        filledCount++;
        continue;
      }
      const ok = await fillCustomCombobox(node, item.candidates);
      if (ok) {
        selectChanged = true;
        highlight(node, 'filled', `Выбрано в кастомном списке из ${item.profileKey}`);
        fieldOutcomes[item.fieldId] = 'filled_combo';
        filledCount++;
      } else if (['residenceAddress', 'hotelAddress', 'hotelName'].includes(item.profileKey) && node.tagName === 'INPUT' && !node.readOnly) {
        // Free-text autocomplete (e.g. Google Places HomeAddressAutocomplete on Bermuda): keep typed address instead of leaving blank!
        setNativeValue(node, String(item.candidates[0] || ''));
        highlight(node, 'filled', `Адрес вписан из ${item.profileKey}`);
        fieldOutcomes[item.fieldId] = 'filled_input_autocomplete_fallback';
        filledCount++;
      } else {
        highlight(node, 'review', `Не удалось выбрать опцию "${item.candidates[0]}" в кастомном списке`);
        fieldOutcomes[item.fieldId] = 'combo_no_option_matched';
        reviewCount++;
      }
      continue;
    }

    if (node.tagName === 'SELECT') {
      const opts = Array.from(node.options);
      const normSel = (s) => String(s || '').replace(/\uFF08/g, '(').replace(/\uFF09/g, ')').replace(/\u0131/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
      const candsN = candidatesLower.map(normSel);
      // Pass 1: exact match on value, pipe-prefix value (e.g. Sri Lanka "RUS|RUSSIAN FEDARATION"), or text
      let matchedOpt = opts.find((o) => {
        const v = normSel(o.value);
        const vHead = v.split('|')[0].trim();
        const t = normSel(o.text);
        return candsN.includes(v) || (vHead && candsN.includes(vHead)) || candsN.includes(t);
      });
      // Pass 2: ordered by candidate priority (so "Sightseeing or Holidaying" beats "M.I.C.E Tourism") with strict boundary for short codes (blocks BELARUS/CYPRUS matching RUS)
      if (!matchedOpt) {
        for (const c of candsN) {
          if (!c) continue;
          const isShortAscii = c.length < 5 && !/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af\u0600-\u06ff\u0900-\u097f]/.test(c);
          const re = isShortAscii ? new RegExp(`(^|[\\s:\\-/|()\\[\\],])${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[\\s:\\-/|()\\[\\],])`) : null;
          matchedOpt = opts.find((o) => {
            const t = normSel(o.text);
            const v = normSel(o.value);
            return re ? (re.test(t) || re.test(v)) : (t.includes(c) || v.includes(c));
          });
          if (matchedOpt) break;
        }
      }
      if (matchedOpt) {
        const prev = node.value;
        setNativeValue(node, matchedOpt.value);
        // Sync & close jQuery Chosen / Select2 wrappers (e.g. India e-Visa 55-option dropdown) so they never obscure CAPTCHA
        if (typeof window.jQuery === 'function') {
          try {
            const $n = window.jQuery(node);
            if (node.nextElementSibling?.classList?.contains('chosen-container')) {
              $n.trigger('chosen:updated').trigger('chosen:close');
            } else if (node.classList.contains('select2-hidden-accessible') || node.classList.contains('select2-offscreen')) {
              $n.trigger('change.select2');
            }
          } catch {}
        }
        const chosenWrap = node.nextElementSibling?.classList?.contains('chosen-container') ? node.nextElementSibling : null;
        if (chosenWrap) {
          chosenWrap.classList.remove('chosen-with-drop', 'chosen-container-active');
          highlight(chosenWrap, 'filled', `Заполнено из ${item.profileKey}`);
        }
        if (prev !== matchedOpt.value) selectChanged = true;
        highlight(node, 'filled', `Заполнено из ${item.profileKey}`);
        fieldOutcomes[item.fieldId] = 'filled_select';
        filledCount++;
      } else {
        highlight(node, 'review', `Нет подходящей опции для "${item.candidates[0]}"`);
        fieldOutcomes[item.fieldId] = `select_no_match(${opts.length}_opts)`;
        reviewCount++;
      }
      continue;
    }

    if (node.type === 'radio' || item.controlType === 'aria-radio' || node.getAttribute('role') === 'radio') {
      const wordMatch = (hay, needle) => {
        if (!hay || !needle) return false;
        if (hay === needle) return true;
        const esc = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(?:^|[^a-zа-яё0-9])${esc}(?:$|[^a-zа-яё0-9])`, 'i').test(hay);
      };
      // Pass 1: exact match on value or label (prevents "female" ever matching "male"!)
      let matchedRadio = null;
      for (const r of nodes) {
        const lbl = (r.closest('label, [role="radio"], mat-radio-button, .q-radio, .v-radio')?.innerText || r.parentElement?.innerText || r.getAttribute('aria-label') || '').trim().toLowerCase();
        const val = (r.value || r.getAttribute('aria-label') || '').trim().toLowerCase();
        if (candidatesLower.includes(val) || candidatesLower.includes(lbl)) {
          matchedRadio = r;
          break;
        }
      }
      // Pass 2: strict whole-word boundary match
      if (!matchedRadio) {
        for (const r of nodes) {
          const lbl = (r.closest('label, [role="radio"], mat-radio-button, .q-radio, .v-radio')?.innerText || r.parentElement?.innerText || r.getAttribute('aria-label') || '').trim().toLowerCase();
          const val = (r.value || r.getAttribute('aria-label') || '').trim().toLowerCase();
          if (candidatesLower.some((c) => wordMatch(lbl, c) || wordMatch(val, c))) {
            matchedRadio = r;
            break;
          }
        }
      }
      if (matchedRadio) {
        centerNode(matchedRadio);
        const clickEl = matchedRadio.closest('label, [role="radio"], mat-radio-button, .q-radio, .v-radio') || matchedRadio;
        if (matchedRadio.type === 'radio') matchedRadio.checked = true;
        humanClick(clickEl);
        if (clickEl !== matchedRadio) humanClick(matchedRadio);
        highlight(clickEl, 'filled', `Выбрано из ${item.profileKey}`);
        fieldOutcomes[item.fieldId] = 'filled_radio';
        filledCount++;
      } else {
        highlight(node.parentElement || node, 'review', `Не удалось подобрать радиокнопку для "${item.candidates[0]}"`);
        fieldOutcomes[item.fieldId] = 'radio_no_match';
        reviewCount++;
      }
      continue;
    }

    if (node.type === 'checkbox') {
      highlight(node, 'review', 'Чекбокс требует проверки человеком');
      fieldOutcomes[item.fieldId] = 'review_checkbox';
      reviewCount++;
      continue;
    }

    // Handle readOnly datepicker inputs (Sri Lanka scwShow & India jQuery UI .hasDatepicker)
    if (item.controlType === 'readonly-date' || node.readOnly) {
      const wasReadOnly = node.readOnly;
      node.readOnly = false;
      setNativeValue(node, item.candidates[0]);
      if (typeof window.jQuery === 'function' && window.jQuery(node).datepicker) {
        try {
          window.jQuery(node).datepicker('setDate', item.candidates[0]);
          window.jQuery(node).datepicker('hide');
        } catch {}
      }
      const scwPopup = document.getElementById('scw');
      if (scwPopup && scwPopup.style.visibility !== 'hidden') {
        scwPopup.style.visibility = 'hidden';
      }
      node.readOnly = wasReadOnly;
      highlight(node, 'filled', `Дата заполнена (datepicker) из ${item.profileKey}`);
      fieldOutcomes[item.fieldId] = 'filled_readonly_date';
      filledCount++;
      continue;
    }

    let finalTextVal = String(item.candidates[0] ?? '');
    if (node.maxLength && node.maxLength > 0 && finalTextVal.length > node.maxLength) {
      finalTextVal = finalTextVal.slice(0, node.maxLength);
    }
    setNativeValue(node, finalTextVal);
    highlight(node, 'filled', `Заполнено из ${item.profileKey}`);
    fieldOutcomes[item.fieldId] = 'filled_input';
    filledCount++;
  }

  // Dismiss lingering jQuery UI / Bootstrap / Material datepickers & harmless info popups immediately + delayed
  dismissHarmlessModalsAndPickers();
  setTimeout(dismissHarmlessModalsAndPickers, 450);
  setTimeout(dismissHarmlessModalsAndPickers, 950);

  // Safety guard: detect dangerous security/criminal/deportation/health/Congo/quarantine radio questions across ALL 48 portals & 14 languages
  // Covers BOTH native <input type="radio"> AND custom ARIA [role="radiogroup"]/[role="radio"] (Angular/Vue/Quasar).
  // Auto-selects "No" ONLY when traveler explicitly checked the confirmation in eVisa Autofill Helper (opts.autoFlipDangerYes)
  // and NEVER overwrites a radio the user manually clicked (data-bp-user-edited="1").
  const DANGER_Q_RE = /(?:arrested|prosecuted|convicted|refused\s+entry|deported|visa\s+refused|denied\s+visa|overstay|blacklisted|human\s+trafficking|drug\s+trafficking|narcotics|child\s+abuse|financial\s+fraud|cyber\s+crime|terroris|sabotage|espionage|genocide|war\s+crime|political\s+killing|sought\s+asylum|criminal\s+offen|congo|yellow\s+fever|ebola|mpox|monkeypox|marburg|lassa|cholera|plague|21\s+days|14\s+days|affected\s+countr|quarantine|communicable\s+disease|infectious\s+disease|contagious|suffer\s+from.*disease|symptoms|fever|detenido|condenado|deportado|antecedentes\s+penales|fiebre|s[íi]ntomas|cuarentena|судим|арест|депорт|отказ.*въезд|террор|конго|лихорадк|эбол|симптом|карантин|инфекц|verurteilt|abgeschoben|condamn[ée]|expuls[ée]|犯罪|驱逐|发热|症状|埃博拉|黄热病)/i;
  const YES_RADIO_RE = /^(?:y|yes|да|si|sí|ja|oui|sì|sim|evet|是|はい|예)$/i;
  const NO_RADIO_RE = /^(?:n|no|нет|nein|non|não|nao|hayır|否|いいえ|아니오)$/i;
  const dangerousYesPrompts = [];
  let autoFlippedDangerYesCount = 0;
  const seenDangerGroups = new Set();

  const remoteDangerKws = Array.isArray(opts?.remoteRules?.dangerQuestionKeywords)
    ? opts.remoteRules.dangerQuestionKeywords.map((s) => String(s || '').toLowerCase()).filter(Boolean)
    : [];
  const isDangerQuestionText = (txt) => {
    if (DANGER_Q_RE.test(txt)) return true;
    if (remoteDangerKws.length === 0) return false;
    const low = txt.toLowerCase();
    return remoteDangerKws.some((kw) => low.includes(kw));
  };

  const handleDangerGroup = (groupKey, row, yesEl, noEl, isYesChecked, isNoChecked, isUserEdited, isAria) => {
    if (!row || !yesEl || !noEl || seenDangerGroups.has(groupKey)) return;
    if (isUserEdited) {
      seenDangerGroups.add(groupKey);
      return;
    }
    const txt = (row.innerText || '').replace(/\s+/g, ' ').trim();
    if (!isDangerQuestionText(txt)) return;
    seenDangerGroups.add(groupKey);

    if (isNoChecked) return;

    if (opts && opts.autoFlipDangerYes) {
      if (!isAria) noEl.checked = true;
      humanClick(isAria ? noEl : (noEl.closest('label') || noEl));
      noEl.dispatchEvent(new Event('input', { bubbles: true }));
      noEl.dispatchEvent(new Event('change', { bubbles: true }));
      row.style.outline = '2px solid #10b981';
      row.style.backgroundColor = '#ecfdf5';
      row.style.borderRadius = '4px';
      row.title = 'Выбрано «No» по вашему подтверждению (можно поправить вручную)';
      autoFlippedDangerYesCount++;
      return;
    }

    // Without opt-in: NEVER highlight the Yes button alone! Warn on the whole question row.
    row.style.outline = isYesChecked ? '3px solid #dc2626' : '2px solid #f59e0b';
    row.style.backgroundColor = isYesChecked ? '#fef2f2' : '#fffbeb';
    row.style.borderRadius = '4px';
    dangerousYesPrompts.push(txt.slice(0, 140));
  };

  // A) Native <input type="radio"> groups
  const allVisRadios = Array.from(document.querySelectorAll('input[type="radio"]')).filter(isVisibleNode);
  for (const r of allVisRadios) {
    const groupKey = r.name || `__grp_${r.closest('.question-block, tr, fieldset, .row, .form-group')?.id || ''}`;
    if (seenDangerGroups.has(groupKey)) continue;
    const group = r.name
      ? Array.from(document.querySelectorAll(`input[type="radio"][name="${CSS.escape(r.name)}"]`)).filter(isVisibleNode)
      : Array.from((r.closest('.question-block, tr, fieldset, .row, .form-group') || r.parentElement?.parentElement || document).querySelectorAll('input[type="radio"]')).filter(isVisibleNode);
    if (group.length < 2) continue;
    const yesRadio = group.find((cand) => YES_RADIO_RE.test((cand.value || '').trim()) || YES_RADIO_RE.test((cand.closest('label')?.innerText || cand.nextSibling?.textContent || '').trim()));
    const noRadio = group.find((cand) => NO_RADIO_RE.test((cand.value || '').trim()) || NO_RADIO_RE.test((cand.closest('label')?.innerText || cand.nextSibling?.textContent || '').trim()));
    const row = r.closest('.question-block, tr, .row, .form-group, fieldset, li') || r.parentElement?.parentElement || r.parentElement;
    handleDangerGroup(
      groupKey, row, yesRadio, noRadio,
      Boolean(yesRadio?.checked), Boolean(noRadio?.checked),
      group.some((g) => g.getAttribute('data-bp-user-edited') === '1'), false,
    );
  }

  // B) Custom ARIA [role="radiogroup"] (Angular Material / Vue / Quasar)
  for (const grp of Array.from(document.querySelectorAll('[role="radiogroup"]')).filter(isVisibleNode)) {
    const items = Array.from(grp.querySelectorAll('[role="radio"]')).filter(isVisibleNode);
    if (items.length < 2) continue;
    const yesEl = items.find((i) => YES_RADIO_RE.test((i.getAttribute('aria-label') || i.innerText || '').trim()));
    const noEl = items.find((i) => NO_RADIO_RE.test((i.getAttribute('aria-label') || i.innerText || '').trim()));
    const row = grp.closest('.question-block, tr, .row, .form-group, fieldset, li') || grp.parentElement || grp;
    const gKey = `aria_${grp.id || (row.innerText || '').slice(0, 40)}`;
    handleDangerGroup(
      gKey, row, yesEl, noEl,
      yesEl?.getAttribute('aria-checked') === 'true',
      noEl?.getAttribute('aria-checked') === 'true',
      items.some((i) => i.getAttribute('data-bp-user-edited') === '1'), true,
    );
  }

  const existingWarn = document.getElementById('__va_danger_yes_banner');
  if (dangerousYesPrompts.length > 0) {
    const warnBar = existingWarn || document.createElement('div');
    warnBar.id = '__va_danger_yes_banner';
    warnBar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#991b1b;color:#fff;font:700 14px/1.45 system-ui,sans-serif;padding:12px 18px;border-bottom:3px solid #fca5a5;box-shadow:0 6px 18px rgba(0,0,0,.4);';
    warnBar.textContent = `ОСТОРОЖНО — НЕ НАЖИМАЙТЕ «Yes»! На странице ${dangerousYesPrompts.length} опасных вопросов (Конго / карантин / болезни / судимость / депортация). Для обычного туриста нужно «No» — нажмите «Поставить везде No» в окне eVisa Autofill Helper!`;
    if (!existingWarn) document.body.prepend(warnBar);
  } else if (existingWarn) {
    existingWarn.remove();
  }

  // Branded floating status toast only when the full interactive content-overlay widget is NOT already mounted
  const existingToast = document.getElementById('__bp_travel_autofill_toast');
  if (!document.getElementById('bp-visa-fill-root') && (filledCount > 0 || dangerousYesPrompts.length > 0)) {
    const toast = existingToast || document.createElement('div');
    toast.id = '__bp_travel_autofill_toast';
    const isDanger = dangerousYesPrompts.length > 0;
    toast.style.cssText = [
      'position:fixed',
      `top:${isDanger ? '62px' : '14px'}`,
      'right:14px',
      'z-index:2147483646',
      'display:flex',
      'align-items:center',
      'gap:10px',
      `background:${isDanger ? '#7f1d1d' : '#082f49'}`,
      'color:#f8fafc',
      'padding:9px 12px',
      'border-radius:12px',
      `border:1.5px solid ${isDanger ? '#f87171' : '#38bdf8'}`,
      'box-shadow:0 10px 28px rgba(8,47,73,.38)',
      'font:500 12.5px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif',
      'max-width:340px',
    ].join(';');

    const paxSet = new Set(
      planItems.filter((p) => p.status === 'fill' && fieldOutcomes[p.fieldId] === 'filled').map((p) => (p.passengerIndex ?? 0) + 1),
    );
    const paxLabel = paxSet.size > 1 ? ` • ${paxSet.size} пасс.` : '';
    const subText = isDanger
      ? `Проверь ${dangerousYesPrompts.length} красных «Yes» вручную!`
      : `Заполнено ${filledCount} из ${planItems.length}${paxLabel}${blockedCount > 0 ? ` • защищено ${blockedCount}` : ''}`;

    toast.textContent = '';
    const iconBox = document.createElement('div');
    iconBox.style.cssText = 'width:28px;height:28px;border-radius:7px;background:linear-gradient(135deg,#0088D2,#052539);border:1px solid rgba(56,189,248,.45);display:flex;align-items:center;justify-content:center;flex-shrink:0;font-weight:900;font-size:13px;letter-spacing:-0.04em;color:#fff;';
    iconBox.append('e');
    const vSpan = document.createElement('span');
    vSpan.style.color = '#38bdf8';
    vSpan.textContent = 'V';
    iconBox.appendChild(vSpan);

    const textWrap = document.createElement('div');
    textWrap.style.cssText = 'flex:1;min-width:0;';
    const titleDiv = document.createElement('div');
    titleDiv.style.cssText = 'font-weight:700;font-size:12.5px;letter-spacing:-0.01em;color:#fff;';
    titleDiv.append('eVisa ');
    const helperSpan = document.createElement('span');
    helperSpan.style.color = '#38bdf8';
    helperSpan.textContent = 'Autofill Helper';
    const brandSpan = document.createElement('span');
    brandSpan.style.cssText = 'font-weight:500;font-size:10px;color:#94a3b8;';
    brandSpan.textContent = ' от backpack.travel';
    titleDiv.append(helperSpan, brandSpan);

    const subDiv = document.createElement('div');
    subDiv.style.cssText = 'font-size:11.5px;color:#cbd5e1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
    subDiv.textContent = subText;
    textWrap.append(titleDiv, subDiv);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.style.cssText = 'background:transparent;border:none;color:#94a3b8;font-size:16px;line-height:1;cursor:pointer;padding:2px 4px;';
    closeBtn.textContent = '\u00D7';
    closeBtn.onclick = () => toast.remove();

    toast.append(iconBox, textWrap, closeBtn);
    if (!existingToast) document.body.appendChild(toast);
  }

  return {
    filledCount,
    reviewCount,
    blockedCount,
    selectChanged,
    dangerousYesCount: dangerousYesPrompts.length,
    autoFlippedDangerYesCount,
    dangerousYesPrompts,
    fieldOutcomes,
  };
}

// Explicit 1-click user action: switch all pre-checked dangerous "Yes" traps (Congo / Yellow Fever / 21 days / criminal / deportation) to "No"
export function flipDangerYesToNoInPage(opts = {}) {
  const DANGER_Q_RE = /(?:arrested|prosecuted|convicted|refused\s+entry|deported|visa\s+refused|denied\s+visa|overstay|blacklisted|human\s+trafficking|drug\s+trafficking|narcotics|child\s+abuse|financial\s+fraud|cyber\s+crime|terroris|sabotage|espionage|genocide|war\s+crime|political\s+killing|sought\s+asylum|criminal\s+offen|congo|yellow\s+fever|ebola|mpox|monkeypox|marburg|lassa|cholera|plague|21\s+days|14\s+days|affected\s+countr|quarantine|communicable\s+disease|infectious\s+disease|contagious|suffer\s+from.*disease|symptoms|fever|detenido|condenado|deportado|antecedentes\s+penales|fiebre|s[íi]ntomas|cuarentena|судим|арест|депорт|отказ.*въезд|террор|конго|лихорадк|эбол|симптом|карантин|инфекц|verurteilt|abgeschoben|condamn[ée]|expuls[ée]|犯罪|驱逐|发热|症状|埃博拉|黄热病)/i;
  const remoteDangerKws = Array.isArray(opts?.remoteRules?.dangerQuestionKeywords)
    ? opts.remoteRules.dangerQuestionKeywords.map((s) => String(s || '').toLowerCase()).filter(Boolean)
    : [];
  const isDangerTxt = (txt) => DANGER_Q_RE.test(txt) || (remoteDangerKws.length > 0 && remoteDangerKws.some((kw) => txt.toLowerCase().includes(kw)));
  const YES_RADIO_RE = /^(?:y|yes|да|si|sí|ja|oui|sì|sim|evet|是|はい|예)$/i;
  const NO_RADIO_RE = /^(?:n|no|нет|nein|non|não|nao|hayır|否|いいえ|아니오)$/i;
  const isVis = (el) => {
    if (!el) return false;
    const st = window.getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  let flipped = 0;
  const seen = new Set();
  for (const r of Array.from(document.querySelectorAll('input[type="radio"]'))) {
    if (!isVis(r)) continue;
    const gKey = r.name || `__f_${r.closest('.question-block, tr, fieldset, .row, .form-group')?.id || ''}`;
    if (seen.has(gKey)) continue;
    const row = r.closest('.question-block, tr, .row, .form-group, fieldset, li') || r.parentElement?.parentElement || r.parentElement;
    if (!row) continue;
    const txt = (row.innerText || '').replace(/\s+/g, ' ').trim();
    if (!isDangerTxt(txt)) continue;
    seen.add(gKey);
    const group = r.name
      ? Array.from(document.querySelectorAll(`input[type="radio"][name="${CSS.escape(r.name)}"]`)).filter(isVis)
      : Array.from(row.querySelectorAll('input[type="radio"]')).filter(isVis);
    const noRadio = group.find((cand) => {
      if (cand.disabled) return false;
      const cVal = (cand.value || '').trim();
      const cLbl = (cand.closest('label')?.innerText || cand.nextSibling?.textContent || cand.parentElement?.innerText || '').trim();
      return NO_RADIO_RE.test(cVal) || NO_RADIO_RE.test(cLbl);
    });
    if (noRadio && !noRadio.checked) {
      noRadio.checked = true;
      (noRadio.closest('label') || noRadio).click();
      noRadio.dispatchEvent(new Event('input', { bubbles: true }));
      noRadio.dispatchEvent(new Event('change', { bubbles: true }));
      row.style.outline = '2px solid #10b981';
      row.style.backgroundColor = '#ecfdf5';
      row.style.borderRadius = '4px';
      flipped++;
    }
  }
  for (const grp of Array.from(document.querySelectorAll('[role="radiogroup"]')).filter(isVis)) {
    const items = Array.from(grp.querySelectorAll('[role="radio"]')).filter(isVis);
    if (items.length < 2) continue;
    const row = grp.closest('.question-block, tr, .row, .form-group, fieldset, li') || grp.parentElement || grp;
    const txt = (row.innerText || '').replace(/\s+/g, ' ').trim();
    if (!isDangerTxt(txt)) continue;
    const noEl = items.find((i) => NO_RADIO_RE.test((i.getAttribute('aria-label') || i.innerText || '').trim()));
    if (noEl && noEl.getAttribute('aria-checked') !== 'true') {
      noEl.click();
      row.style.outline = '2px solid #10b981';
      row.style.backgroundColor = '#ecfdf5';
      row.style.borderRadius = '4px';
      flipped++;
    }
  }
  const existingWarn = document.getElementById('__va_danger_yes_banner');
  if (existingWarn) existingWarn.remove();
  return { ok: true, flipped };
}

export function extractHotelFromAnyPageInTab() {
  const out = {
    hotelName: '',
    hotelAddress: '',
    hotelPhone: '',
    destinationCity: '',
    arrivalDate: '',
    departureDate: '',
    flightLdNodes: [],
    visibleTextSample: '',
    source: '',
  };

  const ldScripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
  const flatten = (obj, acc = []) => {
    if (!obj || typeof obj !== 'object') return acc;
    if (Array.isArray(obj)) obj.forEach((x) => flatten(x, acc));
    else {
      acc.push(obj);
      if (obj['@graph']) flatten(obj['@graph'], acc);
    }
    return acc;
  };
  for (const s of ldScripts) {
    try {
      const nodes = flatten(JSON.parse(s.textContent || 'null'));
      for (const n of nodes) {
        const types = [].concat(n['@type'] || []).map((t) => String(t).toLowerCase());
        if (types.some((t) => t.includes('flightreservation') || t === 'flight')) {
          out.flightLdNodes.push(n);
          continue;
        }
        const isLodging = types.some((t) => /hotel|lodging|resort|hostel|motel|bedandbreakfast|accommodation|localbusiness|place/.test(t));
        if (!isLodging && !n.address) continue;
        if (!out.hotelName && typeof n.name === 'string') out.hotelName = n.name.trim();
        if (!out.hotelPhone && typeof n.telephone === 'string') out.hotelPhone = n.telephone.trim();
        if (!out.hotelAddress && n.address) {
          if (typeof n.address === 'string') {
            out.hotelAddress = n.address.trim();
          } else if (typeof n.address === 'object') {
            const parts = [
              n.address.streetAddress,
              n.address.addressLocality,
              n.address.addressRegion,
              n.address.postalCode,
              typeof n.address.addressCountry === 'string' ? n.address.addressCountry : n.address.addressCountry?.name,
            ].filter(Boolean);
            out.hotelAddress = parts.join(', ').trim();
            if (!out.destinationCity && n.address.addressLocality) out.destinationCity = String(n.address.addressLocality).trim();
          }
        }
        if (out.hotelName && out.hotelAddress) {
          out.source = 'Schema.org JSON-LD';
        }
      }
    } catch {}
  }

  const bodyText = (document.body?.innerText || '').slice(0, 25000);
  out.visibleTextSample = bodyText;

  if (!out.hotelName && out.flightLdNodes.length === 0) {
    out.hotelName = (
      document.querySelector('[itemprop="name"]')?.textContent ||
      document.querySelector('meta[property="og:title"]')?.getAttribute('content') ||
      document.querySelector('h1')?.textContent ||
      document.title ||
      ''
    ).replace(/\s*[|\-–—]\s*(Booking\.com|Agoda|Trip\.com|Expedia|Hotels\.com|Ostrovok).*$/i, '').trim().slice(0, 90);
  }
  if (!out.hotelAddress) {
    out.hotelAddress = (
      document.querySelector('[itemprop="address"], [data-node_tt_id="location_score_tooltip"], address')?.textContent || ''
    ).replace(/\s+/g, ' ').trim().slice(0, 160);
  }
  if (!out.hotelPhone) {
    const telItem = document.querySelector('[itemprop="telephone"]');
    const telLink = document.querySelector('a[href^="tel:"]');
    if (telItem?.textContent?.trim()) {
      out.hotelPhone = telItem.textContent.replace(/\s+/g, ' ').trim();
    } else if (telLink) {
      out.hotelPhone = telLink.getAttribute('href').replace(/^tel:/i, '').trim();
    } else {
      const labeledMatch = bodyText.match(
        /(?:property\s+phone|hotel\s+phone|telephone|phone|tel\.?|reception|front\s+desk|телефон|тел\.?)\s*[:#]?\s*(\+?\d[\d\s().-]{7,18}\d)/i,
      );
      if (labeledMatch && !/^\d{4}-\d{2}-\d{2}/.test(labeledMatch[1].trim())) {
        out.hotelPhone = labeledMatch[1].replace(/\s+/g, ' ').trim();
      } else {
        const intlMatch = bodyText.match(/(?:^|[\s(,;:])(\+\d{1,3}[\s.-]?\(?\d{1,4}\)?[\s.-]?\d{2,4}[\s.-]?\d{2,4}(?:[\s.-]?\d{1,4})?)(?=[\s),;.]|$)/);
        if (intlMatch) {
          const digits = intlMatch[1].replace(/\D/g, '');
          if (digits.length >= 9 && digits.length <= 15) {
            out.hotelPhone = intlMatch[1].replace(/\s+/g, ' ').trim();
          }
        }
      }
    }
  }
  if (!out.source && (out.hotelName || out.hotelAddress || out.hotelPhone)) {
    out.source = 'DOM / Meta / tel:';
  }

  try {
    const u = new URL(window.location.href);
    const ci = u.searchParams.get('checkin') || u.searchParams.get('checkIn') || u.searchParams.get('from');
    const co = u.searchParams.get('checkout') || u.searchParams.get('checkOut') || u.searchParams.get('to');
    if (ci && /^\d{4}-\d{2}-\d{2}$/.test(ci)) out.arrivalDate = ci;
    if (co && /^\d{4}-\d{2}-\d{2}$/.test(co)) out.departureDate = co;
  } catch {}

  return out;
}
