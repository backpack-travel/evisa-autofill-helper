// Internal Service Dictionary Loader (14 backpack.travel locales -> canonical English for e-visa forms)
// STRICTLY INTERNAL TO VISA AUTOFILL — never rendered on backpack.travel public UI.

let dictPromise = null;

export async function loadServiceDict() {
  if (!dictPromise) {
    dictPromise = (async () => {
      if (typeof fetch !== 'undefined' && typeof window !== 'undefined') {
        const url = new URL('./visa-service-dict.json', import.meta.url).href;
        const res = await fetch(url);
        return res.json();
      }
      // Node.js fallback for tests
      const fs = await import('node:fs');
      const url = new URL('./visa-service-dict.json', import.meta.url);
      return JSON.parse(fs.readFileSync(url, 'utf8'));
    })();
  }
  return dictPromise;
}

const CYR_TO_LAT = {
  А: 'A', Б: 'B', В: 'V', Г: 'G', Д: 'D', Е: 'E', Ё: 'E', Ж: 'ZH', З: 'Z',
  И: 'I', Й: 'I', К: 'K', Л: 'L', М: 'M', Н: 'N', О: 'O', П: 'P', Р: 'R',
  С: 'S', Т: 'T', У: 'U', Ф: 'F', Х: 'KH', Ц: 'TS', Ч: 'CH', Ш: 'SH', Щ: 'SHCH',
  Ъ: '', Ы: 'Y', Ь: '', Э: 'E', Ю: 'IU', Я: 'IA',
};

export function transliterateToAsciiLatin(str) {
  if (!str) return '';
  let s = str
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/Ä/g, 'AE').replace(/Ö/g, 'OE').replace(/Ü/g, 'UE')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  let out = '';
  for (const ch of s.toUpperCase()) {
    out += CYR_TO_LAT[ch] !== undefined ? CYR_TO_LAT[ch] : ch;
  }
  return out.replace(/[^A-Z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function translateCityToEn(rawCity) {
  if (!rawCity) return '';
  const dict = await loadServiceDict();
  let s = rawCity
    .replace(/\s*\/\s*(USSR|RUSSIA|RUSSIAN FEDERATION|СССР|РФ)\b.*$/i, '')
    .replace(/^\s*(Г\.|ГОР\.|ПОС\.|С\.|Д\.|M\s*\.|G\s*\.)\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const up = s.toUpperCase();
  if (dict.cities[up]) return dict.cities[up];
  if (dict.cities[s]) return dict.cities[s];
  for (const [k, v] of Object.entries(dict.cities)) {
    if (k.length >= 4 && up.includes(k.toUpperCase())) return v;
  }
  return transliterateToAsciiLatin(s);
}

export async function translateOccupationToEn(rawText) {
  if (!rawText) return '';
  const dict = await loadServiceDict();
  const low = rawText.toLowerCase();
  for (const [enName, aliases] of Object.entries(dict.occupations)) {
    if (low.includes(enName.toLowerCase())) return enName;
    for (const a of aliases) {
      if (low.includes(a.toLowerCase())) return enName;
    }
  }
  return '';
}

export async function translatePurposeToEn(rawText) {
  if (!rawText) return '';
  const dict = await loadServiceDict();
  const low = rawText.toLowerCase();
  for (const [enName, aliases] of Object.entries(dict.purposes)) {
    if (low.includes(enName.toLowerCase())) return enName;
    for (const a of aliases) {
      if (low.includes(a.toLowerCase())) return enName;
    }
  }
  return '';
}

export async function getCountryCandidatesAllLocales(iso3) {
  const dict = await loadServiceDict();
  const code = (iso3 || '').toUpperCase();
  const entry = dict.countries[code];
  if (!entry) return [code].filter(Boolean);
  return [...new Set([code, entry.iso2, entry.en, ...Object.values(entry.names || {})].filter(Boolean))];
}
