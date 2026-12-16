// Declarative Remote Config Protocol v1 Client for eVisa Autofill Helper от backpack.travel
// Fetches ONLY pure declarative JSON data (countries catalog, fees, timings, field synonyms, UI hints)
// from https://backpack.travel/api/visa-autofill/config with ETag + local storage caching and instant offline fallback.
// NEVER downloads or executes remote code; all autofill logic and security guardrails live strictly inside the extension.

import { PORTALS_CATALOG, DEPARTURE_COUNTRIES } from './portals-catalog.js';

export const SUPPORTED_LANGS = ['ru', 'en', 'de', 'es', 'fr', 'it', 'pt', 'tr', 'ar', 'fa', 'hi', 'zh', 'ja', 'ko'];

export function detectExtensionLang() {
  let raw = '';
  try {
    if (typeof chrome !== 'undefined' && typeof chrome.i18n?.getUILanguage === 'function') {
      raw = chrome.i18n.getUILanguage() || '';
    }
  } catch {}
  if (!raw && typeof navigator !== 'undefined') {
    raw = navigator.language || '';
  }
  const base = String(raw || 'en').toLowerCase().replace('_', '-').split('-')[0];
  return SUPPORTED_LANGS.includes(base) ? base : 'en';
}

export function getDefaultRemoteConfigUrl(lang = detectExtensionLang()) {
  const safeLang = SUPPORTED_LANGS.includes(lang) ? lang : 'en';
  return `https://backpack.travel/api/visa-autofill/config?lang=${safeLang}`;
}

export const DEFAULT_REMOTE_CONFIG_URL = getDefaultRemoteConfigUrl();
export const STORAGE_REMOTE_CONFIG_KEY = 'bp_remote_config_v1';
export const STORAGE_REMOTE_CONFIG_URL_KEY = 'bp_remote_config_url_v1';

const DEFAULT_TTL_SEC = 21600; // 6 hours
const FETCH_TIMEOUT_MS = 4500;

export const DEFAULT_POPULAR_PORTAL_IDS = [
  'cn-arrival', 'th-tdac', 'id-allindonesia', 'in-evisa',
  'vn-prearrival', 'cu-dviajeros', 'lk-eta', 'sg-sgac',
];

export const DEFAULT_FOOTER_LINKS = [
  { label: 'Визы и безвиз', shortLabel: 'Визы', url: 'https://backpack.travel/ru/visa-free/' },
  { label: 'Правила въезда', shortLabel: 'Правила въезда', url: 'https://backpack.travel/ru/entry-rules/' },
  { label: 'Страны', shortLabel: 'Страны', url: 'https://backpack.travel/ru/countries/' },
  { label: 'Маршруты', shortLabel: 'Маршруты', url: 'https://backpack.travel/ru/routes/' },
];

const ALLOWED_PROFILE_KEYS = new Set([
  'surname', 'firstName', 'middleName', 'givenNames', 'fullName', 'salutation',
  'passportType', 'passportNumber', 'nationality', 'issuingCountry',
  'birthDate', 'sex', 'expiryDate', 'issueDate', 'birthCountry', 'birthPlace',
  'email', 'phoneCountryCode', 'phoneLocalNumber', 'phone', 'residenceAddress',
  'occupation', 'employerName', 'maritalStatus', 'fatherName', 'motherName',
  'arrivalDate', 'departureDate', 'lengthOfStayDays', 'purposeOfVisit', 'travelMode',
  'portOfEntry', 'arrivalCity', 'destinationCity', 'departureCity', 'departureCountry',
  'accommodationType', 'hotelName', 'hotelAddress', 'hotelCity', 'hotelProvince', 'hotelPostalCode', 'hotelPhone',
  'flightNumber', 'airlineName', 'emergencyName', 'emergencyPhone',
  'passportScanFile', 'bookingDocFile',
]);

const ALLOWED_DATE_FORMATS = new Set(['YYYY-MM-DD', 'DD/MM/YYYY', 'DD.MM.YYYY', 'DD-MM-YYYY', 'MM/DD/YYYY', 'YYYY/MM/DD']);
const ALLOWED_DATE_PARTS = new Set(['day', 'month', 'year']);

function cleanStr(v, max = 260) {
  return typeof v === 'string' ? v.replace(/[\r\n\t]+/g, ' ').trim().slice(0, max) : '';
}

function cleanStrList(arr, maxItems = 60, maxLen = 120) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  const seen = new Set();
  for (const x of arr) {
    const s = cleanStr(x, maxLen);
    const k = s.toLowerCase();
    if (!s || seen.has(k)) continue;
    seen.add(k);
    out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

function sanitizeFieldRules(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const r of arr.slice(0, 120)) {
    if (!r || typeof r !== 'object') continue;
    const profileKey = cleanStr(r.profileKey, 48);
    if (!ALLOWED_PROFILE_KEYS.has(profileKey)) continue;
    const idOrName = cleanStr(r.idOrName, 100);
    const labelContains = cleanStr(r.labelContains, 120);
    const placeholderContains = cleanStr(r.placeholderContains, 120);
    if (!idOrName && !labelContains && !placeholderContains) continue;
    const dateFormat = ALLOWED_DATE_FORMATS.has(r.dateFormat) ? r.dateFormat : null;
    const datePart = ALLOWED_DATE_PARTS.has(r.datePart) ? r.datePart : null;
    out.push({ idOrName, labelContains, placeholderContains, profileKey, dateFormat, datePart });
  }
  return out;
}

function sanitizeValueAliases(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!ALLOWED_PROFILE_KEYS.has(k)) continue;
    const list = cleanStrList(v, 80, 120);
    if (list.length > 0) out[k] = list;
  }
  return out;
}

function sanitizeRuleBlock(blk) {
  if (!blk || typeof blk !== 'object') return {};
  const out = {};
  const fieldRules = sanitizeFieldRules(blk.fieldRules);
  if (fieldRules.length) out.fieldRules = fieldRules;
  const valueAliases = sanitizeValueAliases(blk.valueAliases);
  if (Object.keys(valueAliases).length) out.valueAliases = valueAliases;
  const startButtonKeywords = cleanStrList(blk.startButtonKeywords, 100, 80);
  if (startButtonKeywords.length) out.startButtonKeywords = startButtonKeywords;
  const harmlessPopupKeywords = cleanStrList(blk.harmlessPopupKeywords, 100, 100);
  if (harmlessPopupKeywords.length) out.harmlessPopupKeywords = harmlessPopupKeywords;
  const dangerQuestionKeywords = cleanStrList(blk.dangerQuestionKeywords, 150, 100);
  if (dangerQuestionKeywords.length) out.dangerQuestionKeywords = dangerQuestionKeywords;
  const nextButtonKeywords = cleanStrList(blk.nextButtonKeywords, 80, 60);
  if (nextButtonKeywords.length) out.nextButtonKeywords = nextButtonKeywords;
  if (Array.isArray(blk.cascadeDelaysMs)) {
    const delays = blk.cascadeDelaysMs
      .map((n) => Number(n))
      .filter((n) => Number.isFinite(n) && n >= 200 && n <= 4000)
      .slice(0, 3);
    if (delays.length) out.cascadeDelaysMs = delays;
  }
  return out;
}

function isSafeHttpsUrl(raw, { allowLocalhost = false, onlyBackpack = false } = {}) {
  try {
    const u = new URL(String(raw || ''));
    if (onlyBackpack) {
      return u.protocol === 'https:' && u.hostname === 'backpack.travel';
    }
    if (u.protocol === 'https:') return Boolean(u.hostname && u.hostname.includes('.'));
    if (allowLocalhost && u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost')) {
      return true;
    }
  } catch {}
  return false;
}

export function sanitizeRemoteConfig(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (Number(raw.protocolVersion) !== 1) return null;

  const portals = [];
  if (Array.isArray(raw.portals)) {
    for (const p of raw.portals.slice(0, 200)) {
      if (!p || typeof p !== 'object') continue;
      const id = cleanStr(p.id, 64);
      const officialUrl = cleanStr(p.officialUrl, 300);
      if (!id || !isSafeHttpsUrl(officialUrl, { allowLocalhost: true })) continue;
      let domain = cleanStr(p.officialDomain, 120).toLowerCase();
      if (!domain) {
        try { domain = new URL(officialUrl).hostname.replace(/^www\./i, '').toLowerCase(); } catch {}
      }
      portals.push({
        id,
        countryIso2: cleanStr(p.countryIso2, 4).toUpperCase(),
        countryNameRu: cleanStr(p.countryNameRu, 140),
        countryShortName: cleanStr(p.countryShortName, 80),
        docType: cleanStr(p.docType, 80) || 'Онлайн-анкета',
        officialUrl,
        officialDomain: domain,
        feeText: cleanStr(p.feeText, 120),
        timingText: cleanStr(p.timingText, 140),
        noteRu: cleanStr(p.noteRu, 400),
        ruPassportNote: cleanStr(p.ruPassportNote, 400),
      });
    }
  }

  const departureCountries = [];
  if (Array.isArray(raw.departureCountries)) {
    for (const c of raw.departureCountries.slice(0, 120)) {
      if (!c || typeof c !== 'object') continue;
      const iso3 = cleanStr(c.iso3, 4).toUpperCase();
      const iso2 = cleanStr(c.iso2, 4).toUpperCase();
      const label = cleanStr(c.label, 80);
      if (iso3 && iso2 && label) departureCountries.push({ iso3, iso2, label });
    }
  }

  const footerLinks = [];
  if (Array.isArray(raw.footerLinks)) {
    for (const l of raw.footerLinks.slice(0, 8)) {
      if (!l || typeof l !== 'object') continue;
      const url = cleanStr(l.url, 200);
      const label = cleanStr(l.label, 40);
      const shortLabel = cleanStr(l.shortLabel, 30) || label;
      if (isSafeHttpsUrl(url, { onlyBackpack: true }) && label) {
        footerLinks.push({ label, shortLabel, url });
      }
    }
  }

  const portalOverrides = {};
  if (raw.portalOverrides && typeof raw.portalOverrides === 'object' && !Array.isArray(raw.portalOverrides)) {
    for (const [host, blk] of Object.entries(raw.portalOverrides).slice(0, 150)) {
      const cleanHost = cleanStr(host, 120).toLowerCase().replace(/^www\./, '');
      if (!cleanHost) continue;
      const sanitized = sanitizeRuleBlock(blk);
      if (Object.keys(sanitized).length) portalOverrides[cleanHost] = sanitized;
    }
  }

  const ttlRaw = Number(raw.ttlSeconds);
  const ttlSeconds = Number.isFinite(ttlRaw) && ttlRaw >= 300 && ttlRaw <= 86400 * 7 ? ttlRaw : DEFAULT_TTL_SEC;

  const lang = SUPPORTED_LANGS.includes(cleanStr(raw.lang, 8).toLowerCase())
    ? cleanStr(raw.lang, 8).toLowerCase()
    : detectExtensionLang();
  const brandUrlRaw = cleanStr(raw.brandUrl, 120);
  const brandUrl = isSafeHttpsUrl(brandUrlRaw, { onlyBackpack: true }) ? brandUrlRaw : `https://backpack.travel/${lang}/`;
  const brandBy = cleanStr(raw.brandBy, 24) || (lang === 'ru' ? 'от' : 'by');

  return {
    protocolVersion: 1,
    catalogVersion: cleanStr(raw.catalogVersion, 32) || '1.0.0',
    updatedAt: cleanStr(raw.updatedAt, 48),
    ttlSeconds,
    lang,
    brandUrl,
    brandBy,
    popularPortalIds: cleanStrList(raw.popularPortalIds, 16, 64),
    departureCountries,
    footerLinks,
    portals,
    globalRules: sanitizeRuleBlock(raw.globalRules),
    portalOverrides,
  };
}

function hasChromeStorage() {
  return typeof chrome !== 'undefined' && Boolean(chrome?.storage?.local);
}

export async function getCachedRemoteConfig() {
  if (!hasChromeStorage()) return null;
  try {
    const box = await chrome.storage.local.get(STORAGE_REMOTE_CONFIG_KEY);
    const entry = box?.[STORAGE_REMOTE_CONFIG_KEY];
    if (entry && entry.config && Number(entry.config.protocolVersion) === 1) {
      return entry;
    }
  } catch {}
  return null;
}

export async function getConfiguredRemoteUrl() {
  if (!hasChromeStorage()) return getDefaultRemoteConfigUrl();
  try {
    const box = await chrome.storage.local.get(STORAGE_REMOTE_CONFIG_URL_KEY);
    const custom = cleanStr(box?.[STORAGE_REMOTE_CONFIG_URL_KEY], 240);
    if (custom && (isSafeHttpsUrl(custom, { onlyBackpack: true }) || isSafeHttpsUrl(custom, { allowLocalhost: true }) && custom.startsWith('http://127.0.0.1'))) {
      return custom;
    }
  } catch {}
  return getDefaultRemoteConfigUrl();
}

export async function refreshRemoteConfig({ force = false, urlOverride = '' } = {}) {
  const cached = await getCachedRemoteConfig();
  const now = Date.now();
  const ttlMs = ((cached?.config?.ttlSeconds || DEFAULT_TTL_SEC) * 1000);
  const url = cleanStr(urlOverride, 240) || await getConfiguredRemoteUrl();
  const sameUrl = !cached?.url || cached.url === url;

  if (!force && sameUrl && cached?.config && cached.fetchedAt && (now - cached.fetchedAt) < ttlMs) {
    return { ok: true, source: 'cache', config: cached.config, etag: cached.etag || '', fetchedAt: cached.fetchedAt };
  }

  const headers = { Accept: 'application/json' };
  if (cached?.etag && sameUrl && !force) {
    headers['If-None-Match'] = cached.etag;
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const resp = await fetch(url, { method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer', headers, signal: ctrl.signal, cache: 'no-store' });
    clearTimeout(timer);

    if (resp.status === 304 && cached?.config) {
      const refreshed = { ...cached, fetchedAt: now };
      if (hasChromeStorage()) {
        await chrome.storage.local.set({ [STORAGE_REMOTE_CONFIG_KEY]: refreshed }).catch(() => {});
      }
      return { ok: true, source: 'not-modified', config: cached.config, etag: cached.etag || '', fetchedAt: now };
    }

    if (!resp.ok) {
      return {
        ok: false,
        source: cached?.config ? 'cache-fallback' : 'builtin',
        config: cached?.config || null,
        error: `HTTP ${resp.status}`,
      };
    }

    const raw = await resp.json();
    const sanitized = sanitizeRemoteConfig(raw);
    if (!sanitized) {
      return {
        ok: false,
        source: cached?.config ? 'cache-fallback' : 'builtin',
        config: cached?.config || null,
        error: 'Invalid remote config payload',
      };
    }

    const etag = cleanStr(resp.headers.get('ETag') || '', 80);
    const entry = { config: sanitized, etag, fetchedAt: now, url };
    if (hasChromeStorage()) {
      await chrome.storage.local.set({ [STORAGE_REMOTE_CONFIG_KEY]: entry }).catch(() => {});
    }
    return { ok: true, source: 'server', config: sanitized, etag, fetchedAt: now };
  } catch (err) {
    clearTimeout(timer);
    return {
      ok: false,
      source: cached?.config ? 'cache-fallback' : 'builtin',
      config: cached?.config || null,
      error: err?.name === 'AbortError' ? 'Timeout' : String(err?.message || err),
    };
  }
}

export function getEffectivePortals(cfg) {
  const remoteList = Array.isArray(cfg?.portals) && cfg.portals.length >= 1 ? cfg.portals : null;
  if (!remoteList) return PORTALS_CATALOG;

  // Preserve dev mock-utopia portal only when present in built-in dev catalog
  const mockBuiltIn = PORTALS_CATALOG.find((p) => p.id === 'mock-utopia');
  const hasMockInRemote = remoteList.some((p) => p.id === 'mock-utopia');
  return mockBuiltIn && !hasMockInRemote ? [mockBuiltIn, ...remoteList] : remoteList;
}

export function getEffectiveDepartureCountries(cfg) {
  return Array.isArray(cfg?.departureCountries) && cfg.departureCountries.length >= 3
    ? cfg.departureCountries
    : DEPARTURE_COUNTRIES;
}

export function getEffectivePopularPortalIds(cfg) {
  return Array.isArray(cfg?.popularPortalIds) && cfg.popularPortalIds.length >= 3
    ? cfg.popularPortalIds
    : DEFAULT_POPULAR_PORTAL_IDS;
}

export function getEffectiveFooterLinks(cfg) {
  if (Array.isArray(cfg?.footerLinks) && cfg.footerLinks.length >= 1) {
    return cfg.footerLinks;
  }
  const lang = detectExtensionLang();
  if (lang === 'ru') return DEFAULT_FOOTER_LINKS;
  const base = `https://backpack.travel/${lang}`;
  return [
    { label: 'Visas & Visa-Free', shortLabel: 'Visas', url: `${base}/visa-free/` },
    { label: 'Entry Rules', shortLabel: 'Entry Rules', url: `${base}/entry-rules/` },
    { label: 'Countries', shortLabel: 'Countries', url: `${base}/countries/` },
    { label: 'Routes', shortLabel: 'Routes', url: `${base}/routes/` },
  ];
}

export function getEffectiveBrandInfo(cfg) {
  const lang = cfg?.lang || detectExtensionLang();
  return {
    lang,
    brandUrl: cfg?.brandUrl || `https://backpack.travel/${lang}/`,
    brandBy: cfg?.brandBy || (lang === 'ru' ? 'от' : 'by'),
  };
}

export function getHostRules(cfg, hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^www\./, '');
  const global = cfg?.globalRules || {};
  const overrides = cfg?.portalOverrides || {};

  // Match exact host or parent domain (e.g. sub.indianvisaonline.gov.in -> indianvisaonline.gov.in)
  let hostBlock = overrides[host] || null;
  if (!hostBlock && host) {
    for (const [k, blk] of Object.entries(overrides)) {
      if (host === k || host.endsWith('.' + k)) {
        hostBlock = blk;
        break;
      }
    }
  }
  hostBlock = hostBlock || {};

  const mergeLists = (a, b) => {
    const out = [];
    const seen = new Set();
    for (const s of [...(a || []), ...(b || [])]) {
      const k = String(s).toLowerCase();
      if (!k || seen.has(k)) continue;
      seen.add(k);
      out.push(s);
    }
    return out;
  };

  const mergedAliases = {};
  const allKeys = new Set([
    ...Object.keys(hostBlock.valueAliases || {}),
    ...Object.keys(global.valueAliases || {}),
  ]);
  for (const k of allKeys) {
    mergedAliases[k] = mergeLists(hostBlock.valueAliases?.[k], global.valueAliases?.[k]);
  }

  return {
    fieldRules: [...(hostBlock.fieldRules || []), ...(global.fieldRules || [])],
    valueAliases: mergedAliases,
    startButtonKeywords: mergeLists(hostBlock.startButtonKeywords, global.startButtonKeywords),
    harmlessPopupKeywords: mergeLists(hostBlock.harmlessPopupKeywords, global.harmlessPopupKeywords),
    dangerQuestionKeywords: mergeLists(hostBlock.dangerQuestionKeywords, global.dangerQuestionKeywords),
    nextButtonKeywords: mergeLists(hostBlock.nextButtonKeywords, global.nextButtonKeywords),
    cascadeDelaysMs: hostBlock.cascadeDelaysMs || global.cascadeDelaysMs || null,
  };
}
