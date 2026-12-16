// ICAO 9303 TD3 Passport MRZ Parser & Checksum Validator (100% local, zero deps)

export const COUNTRY_CODES = {
  UTO: { alpha2: 'UT', en: 'Utopia (Specimen)', ru: 'Утопия (Образец)', es: 'Utopía' },
  RUS: { alpha2: 'RU', en: 'Russia', ru: 'Россия', es: 'Rusia', alt: ['Russian Federation', 'Federación de Rusia', 'Federacion de Rusia'] },
  USA: { alpha2: 'US', en: 'United States', ru: 'США', es: 'Estados Unidos', alt: ['United States of America'] },
  GBR: { alpha2: 'GB', en: 'United Kingdom', ru: 'Великобритания', es: 'Reino Unido', alt: ['Great Britain'] },
  D: { alpha2: 'DE', en: 'Germany', ru: 'Германия', es: 'Alemania' },
  DEU: { alpha2: 'DE', en: 'Germany', ru: 'Германия', es: 'Alemania' },
  FRA: { alpha2: 'FR', en: 'France', ru: 'Франция', es: 'Francia' },
  ESP: { alpha2: 'ES', en: 'Spain', ru: 'Испания', es: 'España', alt: ['Espana'] },
  ITA: { alpha2: 'IT', en: 'Italy', ru: 'Италия', es: 'Italia' },
  KAZ: { alpha2: 'KZ', en: 'Kazakhstan', ru: 'Казахстан', es: 'Kazajistán', alt: ['Kazajistan'] },
  BLR: { alpha2: 'BY', en: 'Belarus', ru: 'Беларусь', es: 'Bielorrusia', alt: ['Belarús'] },
  UKR: { alpha2: 'UA', en: 'Ukraine', ru: 'Украина', es: 'Ucrania' },
  UZB: { alpha2: 'UZ', en: 'Uzbekistan', ru: 'Узбекистан', es: 'Uzbekistán', alt: ['Uzbekistan'] },
  GEO: { alpha2: 'GE', en: 'Georgia', ru: 'Грузия', es: 'Georgia' },
  ARM: { alpha2: 'AM', en: 'Armenia', ru: 'Армения', es: 'Armenia' },
  TUR: { alpha2: 'TR', en: 'Turkey', ru: 'Турция', es: 'Turquía', alt: ['Turkiye', 'Turquia'] },
  ARE: { alpha2: 'AE', en: 'United Arab Emirates', ru: 'ОАЭ', es: 'Emiratos Árabes Unidos', alt: ['UAE'] },
  THA: { alpha2: 'TH', en: 'Thailand', ru: 'Таиланд', es: 'Tailandia' },
  VNM: { alpha2: 'VN', en: 'Vietnam', ru: 'Вьетнам', es: 'Vietnam', alt: ['Viet Nam'] },
  IDN: { alpha2: 'ID', en: 'Indonesia', ru: 'Индонезия', es: 'Indonesia' },
  IND: { alpha2: 'IN', en: 'India', ru: 'Индия', es: 'India' },
  CHN: { alpha2: 'CN', en: 'China', ru: 'Китай', es: 'China' },
  JPN: { alpha2: 'JP', en: 'Japan', ru: 'Япония', es: 'Japón' },
  KOR: { alpha2: 'KR', en: 'South Korea', ru: 'Южная Корея', es: 'Corea del Sur', alt: ['Republic of Korea'] },
  CAN: { alpha2: 'CA', en: 'Canada', ru: 'Канада', es: 'Canadá' },
  AUS: { alpha2: 'AU', en: 'Australia', ru: 'Австралия', es: 'Australia' },
  NLD: { alpha2: 'NL', en: 'Netherlands', ru: 'Нидерланды', es: 'Países Bajos', alt: ['Holanda'] },
  POL: { alpha2: 'PL', en: 'Poland', ru: 'Польша', es: 'Polonia' },
  ISR: { alpha2: 'IL', en: 'Israel', ru: 'Израиль', es: 'Israel' },
  SRB: { alpha2: 'RS', en: 'Serbia', ru: 'Сербия', es: 'Serbia' },
  CYP: { alpha2: 'CY', en: 'Cyprus', ru: 'Кипр', es: 'Chipre' },
  PRT: { alpha2: 'PT', en: 'Portugal', ru: 'Португалия', es: 'Portugal' },
};

// Complete ISO 3166-1 alpha-3 (plus ICAO "D") -> alpha-2 map so Intl.DisplayNames
// resolves EVERY passport nationality into ALL 14 backpack.travel languages (0 KB dicts).
export const ISO3_TO_ALPHA2 = {
  D: 'DE',
  ABW: 'AW', AFG: 'AF', AGO: 'AO', AIA: 'AI', ALA: 'AX', ALB: 'AL', AND: 'AD', ARE: 'AE', ARG: 'AR', ARM: 'AM',
  ASM: 'AS', ATA: 'AQ', ATF: 'TF', ATG: 'AG', AUS: 'AU', AUT: 'AT', AZE: 'AZ', BDI: 'BI', BEL: 'BE', BEN: 'BJ',
  BES: 'BQ', BFA: 'BF', BGD: 'BD', BGR: 'BG', BHR: 'BH', BHS: 'BS', BIH: 'BA', BLM: 'BL', BLR: 'BY', BLZ: 'BZ',
  BMU: 'BM', BOL: 'BO', BRA: 'BR', BRB: 'BB', BRN: 'BN', BTN: 'BT', BVT: 'BV', BWA: 'BW', CAF: 'CF', CAN: 'CA',
  CCK: 'CC', CHE: 'CH', CHL: 'CL', CHN: 'CN', CIV: 'CI', CMR: 'CM', COD: 'CD', COG: 'CG', COK: 'CK', COL: 'CO',
  COM: 'KM', CPV: 'CV', CRI: 'CR', CUB: 'CU', CUW: 'CW', CXR: 'CX', CYM: 'KY', CYP: 'CY', CZE: 'CZ', DEU: 'DE',
  DJI: 'DJ', DMA: 'DM', DNK: 'DK', DOM: 'DO', DZA: 'DZ', ECU: 'EC', EGY: 'EG', ERI: 'ER', ESH: 'EH', ESP: 'ES',
  EST: 'EE', ETH: 'ET', FIN: 'FI', FJI: 'FJ', FLK: 'FK', FRA: 'FR', FRO: 'FO', FSM: 'FM', GAB: 'GA', GBR: 'GB',
  GEO: 'GE', GGY: 'GG', GHA: 'GH', GIB: 'GI', GIN: 'GN', GLP: 'GP', GMB: 'GM', GNB: 'GW', GNQ: 'GQ', GRC: 'GR',
  GRD: 'GD', GRL: 'GL', GTM: 'GT', GUF: 'GF', GUM: 'GU', GUY: 'GY', HKG: 'HK', HMD: 'HM', HND: 'HN', HRV: 'HR',
  HTI: 'HT', HUN: 'HU', IDN: 'ID', IMN: 'IM', IND: 'IN', IOT: 'IO', IRL: 'IE', IRN: 'IR', IRQ: 'IQ', ISL: 'IS',
  ISR: 'IL', ITA: 'IT', JAM: 'JM', JEY: 'JE', JOR: 'JO', JPN: 'JP', KAZ: 'KZ', KEN: 'KE', KGZ: 'KG', KHM: 'KH',
  KIR: 'KI', KNA: 'KN', KOR: 'KR', KWT: 'KW', LAO: 'LA', LBN: 'LB', LBR: 'LR', LBY: 'LY', LCA: 'LC', LIE: 'LI',
  LKA: 'LK', LSO: 'LS', LTU: 'LT', LUX: 'LU', LVA: 'LV', MAC: 'MO', MAF: 'MF', MAR: 'MA', MCO: 'MC', MDA: 'MD',
  MDG: 'MG', MDV: 'MV', MEX: 'MX', MHL: 'MH', MKD: 'MK', MLI: 'ML', MLT: 'MT', MMR: 'MM', MNE: 'ME', MNG: 'MN',
  MNP: 'MP', MOZ: 'MZ', MRT: 'MR', MSR: 'MS', MTQ: 'MQ', MUS: 'MU', MWI: 'MW', MYS: 'MY', MYT: 'YT', NAM: 'NA',
  NCL: 'NC', NER: 'NE', NFK: 'NF', NGA: 'NG', NIC: 'NI', NIU: 'NU', NLD: 'NL', NOR: 'NO', NPL: 'NP', NRU: 'NR',
  NZL: 'NZ', OMN: 'OM', PAK: 'PK', PAN: 'PA', PCN: 'PN', PER: 'PE', PHL: 'PH', PLW: 'PW', PNG: 'PG', POL: 'PL',
  PRI: 'PR', PRK: 'KP', PRT: 'PT', PRY: 'PY', PSE: 'PS', PYF: 'PF', QAT: 'QA', REU: 'RE', ROU: 'RO', RUS: 'RU',
  RWA: 'RW', SAU: 'SA', SDN: 'SD', SEN: 'SN', SGP: 'SG', SGS: 'GS', SHN: 'SH', SJM: 'SJ', SLB: 'SB', SLE: 'SL',
  SLV: 'SV', SMR: 'SM', SOM: 'SO', SPM: 'PM', SRB: 'RS', SSD: 'SS', STP: 'ST', SUR: 'SR', SVK: 'SK', SVN: 'SI',
  SWE: 'SE', SWZ: 'SZ', SXM: 'SX', SYC: 'SC', SYR: 'SY', TCA: 'TC', TCD: 'TD', TGO: 'TG', THA: 'TH', TJK: 'TJ',
  TKL: 'TK', TKM: 'TM', TLS: 'TL', TON: 'TO', TTO: 'TT', TUN: 'TN', TUR: 'TR', TUV: 'TV', TWN: 'TW', TZA: 'TZ',
  UGA: 'UG', UKR: 'UA', UMI: 'UM', URY: 'UY', USA: 'US', UZB: 'UZ', VAT: 'VA', VCT: 'VC', VEN: 'VE', VGB: 'VG',
  VIR: 'VI', VNM: 'VN', VUT: 'VU', WLF: 'WF', WSM: 'WS', XKX: 'XK', YEM: 'YE', ZAF: 'ZA', ZMB: 'ZM', ZWE: 'ZW',
};

const WEIGHTS = [7, 3, 1];

export function charValue(ch) {
  if (ch === '<') return 0;
  const code = ch.charCodeAt(0);
  if (code >= 48 && code <= 57) return code - 48; // 0-9
  if (code >= 65 && code <= 90) return code - 55; // A-Z => 10-35
  return 0;
}

export function computeCheckDigit(str) {
  let sum = 0;
  for (let i = 0; i < str.length; i++) {
    sum += charValue(str[i]) * WEIGHTS[i % 3];
  }
  return String(sum % 10);
}

function fixNumeric(str) {
  const map = { O: '0', Q: '0', D: '0', I: '1', L: '1', Z: '2', S: '5', G: '6', B: '8' };
  return str.replace(/[A-Z]/g, (c) => map[c] || c);
}

function fixAlpha(str) {
  const map = { '0': 'O', '1': 'I', '2': 'Z', '5': 'S', '6': 'G', '8': 'B' };
  return str.replace(/[0-9]/g, (c) => map[c] || c);
}

function normalizeRawLine(line) {
  return line
    .toUpperCase()
    .replace(/[«‹({[\s]/g, (c) => (/\s/.test(c) ? '' : '<'))
    .replace(/[^A-Z0-9<]/g, '<');
}

function formatIsoDate(yymmdd, type) {
  if (!/^\d{6}$/.test(yymmdd)) return '';
  const yy = parseInt(yymmdd.slice(0, 2), 10);
  const mm = yymmdd.slice(2, 4);
  const dd = yymmdd.slice(4, 6);
  const nowYear = new Date().getFullYear() % 100;
  let fullYear;
  if (type === 'birth') {
    fullYear = yy > nowYear ? 1900 + yy : 2000 + yy;
  } else {
    // Expiry dates are usually within [-20, +30] years around today
    fullYear = yy <= nowYear + 30 ? 2000 + yy : 1900 + yy;
  }
  return `${fullYear}-${mm}-${dd}`;
}

export function extractMrzCandidates(rawText) {
  const lines = rawText
    .split(/\r?\n/)
    .map(normalizeRawLine)
    .filter((l) => l.length >= 28);

  if (lines.length < 2) return null;

  // Prefer pair where line 1 starts with P and contains '<<'
  for (let i = 0; i < lines.length - 1; i++) {
    const l1 = lines[i];
    const l2 = lines[i + 1];
    if ((l1.startsWith('P') || l1.includes('<<')) && l2.length >= 36) {
      return [pad44(l1), pad44(l2)];
    }
  }

  // Fallback: last 2 long lines
  const last2 = lines.slice(-2);
  return [pad44(last2[0]), pad44(last2[1])];
}

function pad44(line) {
  if (line.length === 44) return line;
  if (line.length > 44) return line.slice(0, 44);
  return line.padEnd(44, '<');
}

export function parseTd3Mrz(rawText) {
  const pair = extractMrzCandidates(rawText);
  if (!pair) {
    return {
      ok: false,
      error: 'Could not find a 2-line TD3 MRZ (44 chars per line).',
      rawLines: [],
    };
  }

  let [line1, line2] = pair;

  // Anchor-align line 2 if OCR dropped/inserted 1 char in passport number (index 0..9):
  // Standard TD3 line 2 has [NAT:3][DOB:6][DOB_CD:1][SEX:M|F|<][EXP:6][EXP_CD:1] starting at index 10.
  const anchor = line2.match(/([A-Z0-9]{3})([0-9OQDILZSGB]{7})([MFX<])([0-9OQDILZSGB]{7})/);
  if (anchor && anchor.index !== undefined && anchor.index !== 10 && anchor.index >= 8 && anchor.index <= 12) {
    const natCand = fixAlpha(anchor[1]);
    const dob7 = fixNumeric(anchor[2]);
    const exp7 = fixNumeric(anchor[4]);
    if (
      /^[A-Z]{3}$/.test(natCand) &&
      computeCheckDigit(dob7.slice(0, 6)) === dob7[6] &&
      computeCheckDigit(exp7.slice(0, 6)) === exp7[6]
    ) {
      const leftPart = line2.slice(0, anchor.index);
      const paddedLeft = leftPart.length < 10 ? leftPart.padEnd(10, '<') : leftPart.slice(0, 10);
      line2 = pad44(paddedLeft + line2.slice(anchor.index));
    }
  }

  // Line 2 parsed first so nationality can validate/assist line 1 issuingCountry
  let passportNumberRaw = line2.slice(0, 9);
  let passportNumberCd = fixNumeric(line2[9]);
  // Try repair if check digit mismatches
  if (computeCheckDigit(passportNumberRaw) !== passportNumberCd) {
    const numFixed = fixNumeric(passportNumberRaw);
    if (computeCheckDigit(numFixed) === passportNumberCd) {
      passportNumberRaw = numFixed;
    }
  }
  const passportNumberValid = computeCheckDigit(passportNumberRaw) === passportNumberCd;
  const passportNumber = passportNumberRaw.replace(/</g, '');

  const nationality = fixAlpha(line2.slice(10, 13)).replace(/</g, '');

  // Line 1: P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<
  const docType = line1.slice(0, 2).replace(/</g, '');
  let issuingCountry = fixAlpha(line1.slice(2, 5)).replace(/</g, '');
  let namesSliceStart = 5;
  let knownIssuing = Boolean(COUNTRY_CODES[issuingCountry]) || (issuingCountry && issuingCountry === nationality);

  // Anchor-align line 1 if OCR dropped or inserted 1 char in "P<RUS" prefix (e.g. "P<<RUS..." or "PRUS...")
  if (!knownIssuing && nationality && /^[A-Z]{3}$/.test(nationality)) {
    const headFixed = fixAlpha(line1.slice(0, 8));
    const natPos = headFixed.indexOf(nationality, 1);
    if (natPos >= 1 && natPos <= 4) {
      issuingCountry = nationality;
      namesSliceStart = natPos + 3;
      knownIssuing = true;
    }
  }

  if (!knownIssuing && line1.startsWith('P<') && !/[A-Z]{2,}<<[A-Z]{2,}/.test(line1.slice(5))) {
    // Handle non-standard web specimens missing the 3-letter country prefix on line 1
    namesSliceStart = 2;
    issuingCountry = nationality;
  } else if (!knownIssuing && nationality) {
    issuingCountry = nationality;
  }
  const namesPart = fixAlpha(line1.slice(namesSliceStart, 44)).replace(/K{3,}/g, (m) => '<'.repeat(m.length)).replace(/<+$/, '');
  let surname = '';
  let givenNames = '';
  if (/[A-Z]{2,}<<[A-Z]{2,}/.test(namesPart)) {
    const [surnameRaw, givenRaw = ''] = namesPart.split('<<');
    surname = (surnameRaw || '').replace(/</g, ' ').trim();
    givenNames = givenRaw.replace(/<+/g, ' ').trim();
  } else {
    const tokens = namesPart.split(/<+/).filter(Boolean);
    surname = tokens[0] || '';
    givenNames = tokens.slice(1).join(' ');
  }

  const birthRaw = fixNumeric(line2.slice(13, 19));
  const birthCd = fixNumeric(line2[19]);
  const birthValid = computeCheckDigit(birthRaw) === birthCd;
  const birthDate = formatIsoDate(birthRaw, 'birth');

  let sex = line2[20];
  if (sex === '<' || !['M', 'F', 'X'].includes(sex)) {
    sex = sex === 'M' || sex === 'F' ? sex : 'X';
  }

  const expiryRaw = fixNumeric(line2.slice(21, 27));
  const expiryCd = fixNumeric(line2[27]);
  const isInternalRf = docType === 'PN' && (issuingCountry === 'RUS' || nationality === 'RUS');
  const emptyExpiryCount = (line2.slice(21, 28).match(/</g) || []).length;
  const expiryValid = isInternalRf && emptyExpiryCount >= 5
    ? true
    : computeCheckDigit(expiryRaw) === expiryCd;
  const expiryDate = isInternalRf && emptyExpiryCount >= 5
    ? ''
    : formatIsoDate(expiryRaw, 'expiry');

  const optionalRaw = line2.slice(28, 42);
  const optionalCd = fixNumeric(line2[42]);
  const optionalValid =
    optionalRaw.replace(/</g, '') === ''
      ? optionalCd === '<' || optionalCd === '0'
      : computeCheckDigit(optionalRaw) === optionalCd;

  const compositeStr =
    passportNumberRaw +
    passportNumberCd +
    birthRaw +
    birthCd +
    line2.slice(21, 28) +
    optionalRaw +
    line2[42];
  const compositeCd = fixNumeric(line2[43]);
  const compositeValid = computeCheckDigit(compositeStr) === compositeCd;

  // For Russian internal passport (PNRUS), reconstruct full 10-digit series+number & issue date from optional data
  let finalPassportNumber = passportNumber;
  let internalIssueDate = '';
  if (isInternalRf && /^\d{9}$/.test(passportNumber) && /^\d{7}/.test(optionalRaw)) {
    // Series = digits[0..2] + optional[0], Number = digits[3..8], Issue date = optional[1..6] (YYMMDD)
    finalPassportNumber = `${passportNumber.slice(0, 3)}${optionalRaw[0]} ${passportNumber.slice(3, 9)}`;
    internalIssueDate = formatIsoDate(optionalRaw.slice(1, 7), 'birth');
  }

  const validCount = [passportNumberValid, birthValid, expiryValid, compositeValid].filter(Boolean).length;

  return {
    ok: validCount >= 2,
    isInternalRf,
    rawLines: [line1, line2],
    fields: {
      documentType: docType || 'P',
      issuingCountry,
      surname,
      givenNames,
      fullName: [givenNames, surname].filter(Boolean).join(' '),
      passportNumber: finalPassportNumber,
      nationality,
      birthDate,
      sex,
      expiryDate,
      ...(internalIssueDate ? { issueDate: internalIssueDate } : {}),
    },
    checks: {
      passportNumber: passportNumberValid,
      birthDate: birthValid,
      expiryDate: expiryValid,
      optionalData: optionalValid,
      composite: compositeValid,
      passed: validCount,
      total: 4,
    },
  };
}
