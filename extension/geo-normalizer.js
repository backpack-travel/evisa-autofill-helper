// Zero-PII Masked Address & City Normalizer
// Privacy guarantee:
// 1. House/apartment/flat numbers are stripped LOCALLY before any optional anonymous lookup.
// 2. Outbound query uses `credentials: 'omit'` (no cookies, no auth headers, no name/passport/DOB).
// 3. Exact house/apartment suffix is re-attached strictly LOCALLY inside the browser.

import { loadServiceDict, translateCityToEn } from './dictionaries/service-dict.js';

/**
 * Splits a residential address into:
 * - `publicQuery`: ONLY City + Street (safe public geo lookup, zero PII / apartment)
 * - `privateSuffix`: house/building/apartment numbers kept strictly in local browser RAM
 */
export function maskResidentialAddress(rawAddress) {
  const s = (rawAddress || '').trim();
  if (!s) return { publicQuery: '', privateSuffix: '' };

  const privateParts = [];
  let pub = s;

  // Extract apartment / flat / office / room numbers first
  pub = pub.replace(/(?:,|\s)+(?:кв\.?|квартира|apt\.?|apartment|flat|unit|suite|оф\.?|офис|#)\s*([0-9A-Za-zА-Яа-я/-]+)/gi, (_, val) => {
    privateParts.push(`apt. ${val}`);
    return '';
  });

  // Extract building / korpus / stroenie / house number
  pub = pub.replace(/(?:,|\s)+(?:корп\.?|корпус|стр\.?|строение|bldg\.?|building)\s*([0-9A-Za-zА-Яа-я/-]+)/gi, (_, val) => {
    privateParts.unshift(`bldg. ${val}`);
    return '';
  });

  pub = pub.replace(/(?:,|\s)+(?:д\.?|дом|house)\s*([0-9]+[A-Za-zА-Яа-я/-]*)/gi, (_, val) => {
    privateParts.unshift(val);
    return '';
  });

  // Also strip trailing bare house number like "ул. Тверская 12" or "Calle Mayor 12"
  pub = pub.replace(/(?:,|\s)+(\d+[A-Za-zА-Яа-я]?(?:\/\d+)?)\s*$/u, (_, val) => {
    // Don't strip 5-6 digit postal codes
    if (/^\d{5,6}$/.test(val)) return ` ${val}`;
    privateParts.unshift(val);
    return '';
  });

  return {
    publicQuery: pub.replace(/\s+/g, ' ').replace(/,\s*$/, '').trim(),
    privateSuffix: privateParts.join(', ').trim(),
  };
}

async function normalizeStreetAddressLocal(publicQuery) {
  const dict = await loadServiceDict();
  const outParts = [];
  for (const rawPart of publicQuery.split(',')) {
    const p = rawPart.trim();
    if (!p) continue;
    let suffix = '';
    let clean = p;
    for (const [enType, aliases] of Object.entries(dict.streetPrefixes || {})) {
      const re = new RegExp(`^(?:${aliases.map((a) => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\.?\\s+`, 'i');
      if (re.test(clean)) {
        clean = clean.replace(re, '');
        suffix = ` ${enType}`;
        break;
      }
    }
    const lat = await translateCityToEn(clean);
    if (lat) outParts.push(`${lat}${suffix}`);
  }
  return outParts.join(', ');
}

/**
 * Normalizes a city or masked street address into clean English/Latin for e-visa forms.
 * Optionally queries a public anonymous geocoder endpoint (e.g. Backmaps / Photon / Nominatim-compatible)
 * sending ONLY the masked public query with zero cookies/credentials.
 */
export async function normalizeGeoField(rawText, { isResidential = false, geocoderUrl = '' } = {}) {
  const raw = (rawText || '').trim();
  if (!raw) return { normalized: '', outboundQuery: null, source: 'empty' };

  const { publicQuery, privateSuffix } = isResidential
    ? maskResidentialAddress(raw)
    : { publicQuery: raw, privateSuffix: '' };

  let baseLatin = isResidential
    ? await normalizeStreetAddressLocal(publicQuery)
    : await translateCityToEn(publicQuery);
  let source = 'local-dict-translit';
  let outboundQuery = null;

  // Optional anonymous public lookup (zero cookies, zero PII, only masked city/street)
  if (geocoderUrl && publicQuery.length >= 3) {
    outboundQuery = publicQuery;
    try {
      const url = geocoderUrl.includes('{q}')
        ? geocoderUrl.replace('{q}', encodeURIComponent(publicQuery))
        : `${geocoderUrl}${geocoderUrl.includes('?') ? '&' : '?'}q=${encodeURIComponent(publicQuery)}&lang=en&limit=1`;

      const res = await fetch(url, {
        method: 'GET',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        headers: { Accept: 'application/json' },
      });

      if (res.ok) {
        const json = await res.json();
        // Support Photon GeoJSON ({ features: [{ properties }] }), Pelias, or generic array/object
        const feat = json?.features?.[0]?.properties || json?.results?.[0] || (Array.isArray(json) ? json[0] : null);
        if (feat) {
          const parts = [
            feat.name || feat.street || '',
            feat.city || feat.town || feat.locality || '',
            feat.state || feat.region || '',
            feat.postcode || '',
            feat.country || '',
          ].filter(Boolean);
          const dedup = [...new Set(parts.map((p) => String(p).trim()))];
          if (dedup.length > 0) {
            baseLatin = dedup.join(', ');
            source = 'anonymous-geo-api';
          }
        }
      }
    } catch {
      // Offline / CORS fallback -> seamlessly keep local transliteration
    }
  }

  const normalized = [baseLatin, privateSuffix].filter(Boolean).join(', ');
  return {
    normalized,
    outboundQuery,
    maskedSuffixKeptLocal: privateSuffix || null,
    source,
  };
}
