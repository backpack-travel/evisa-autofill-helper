// 100% Local Offline Multi-Segment Flight Ticket Parser (Zero-PII)
// Supports:
//  1) PDF / Text e-tickets & itineraries (EN/RU/DE/FR/ES/TR/ZH/JA, GDS Amadeus/Sabre, tabular pdf.js dumps, OCR screenshots)
//  2) IATA BCBP (Resolution 792) boarding pass barcode strings
//  3) Schema.org FlightReservation JSON-LD (from Gmail / Yandex Mail / Airline / OTA tabs)

import {
  IATA_AIRPORTS,
  IATA_AIRLINES,
  AMBIGUOUS_AIRLINE_CODES,
  AMBIGUOUS_AIRPORT_CODES,
} from './dictionaries/iata-data.js';

const MONTH_MAP = {
  // English
  jan: '01', january: '01', feb: '02', february: '02', mar: '03', march: '03',
  apr: '04', april: '04', may: '05', jun: '06', june: '06', jul: '07', july: '07',
  aug: '08', august: '08', sep: '09', sept: '09', september: '09',
  oct: '10', october: '10', nov: '11', november: '11', dec: '12', december: '12',
  // Russian
  янв: '01', январ: '01', января: '01', фев: '02', февр: '02', февраля: '02',
  мар: '03', март: '03', марта: '03', апр: '04', апреля: '04', май: '05', мая: '05',
  июн: '06', июня: '06', июл: '07', июля: '07', авг: '08', августа: '08',
  сен: '09', сент: '09', сентября: '09', окт: '10', октября: '10',
  ноя: '11', нояб: '11', ноября: '11', дек: '12', декабря: '12',
  // German
  jän: '01', januar: '01', februar: '02', mär: '03', maerz: '03', märz: '03',
  mai: '05', juni: '06', juli: '07', okt: '10', oktober: '10', dez: '12', dezember: '12',
  // French
  janv: '01', janvier: '01', févr: '02', fevr: '02', février: '02', fevrier: '02',
  mars: '03', avr: '04', avril: '04', juin: '06', juil: '07', juillet: '07',
  août: '08', aout: '08', déc: '12', decembre: '12', décembre: '12',
  // Spanish / Italian / Portuguese
  ene: '01', enero: '01', gen: '01', fev: '02', abr: '04', abril: '04',
  ago: '08', agosto: '08', set: '09', out: '10', dic: '12', diciembre: '12',
  // Turkish
  oca: '01', ocak: '01', şub: '02', sub: '02', şubat: '02', nis: '04', nisan: '04',
  haz: '06', haziran: '06', tem: '07', temmuz: '07', ağu: '08', agu: '08',
  eyl: '09', eylül: '09', eki: '10', ekim: '10', kas: '11', kasım: '11', ara: '12', aralık: '12',
};

const NON_TRAVEL_DATE_LINE_RE = /(?<![A-Za-zА-Яа-яЁё])(date\s+of\s+issue|issue\s+date|issued|date\s+booked|booking\s+date|date\s+of\s+birth|dob|passport|valid\s+until|book\s+by|sent\s*:|ausstellungsdatum|дата\s+оформления|дата\s+покупки|дата\s+выписки|дата\s+заказа|дата\s+рождения|паспорт\s+до)(?![A-Za-zА-Яа-яЁё])/i;

const PNR_BLACKLIST = new Set([
  'BOOKING', 'TICKET', 'FLIGHT', 'NUMBER', 'STATUS', 'ISSUED', 'RETURN', 'DEPART',
  'ARRIVE', 'CONFIRM', 'REFERE', 'ECONOM', 'BUSINE', 'CLASS', 'PASSEN', 'AIRLIN',
  'DIRECT', 'ORIGIN', 'ONLINE', 'ACTIVE', 'OPENED', 'CLOSED', 'CANCEL', 'CHANGE',
  'BAGGAG', 'WEIGHT', 'SEATNO', 'TRAVEL', 'AGENCY', 'OFFICE', 'MOBILE', 'SERIAL',
  'DETAIL', 'AMOUNT', 'TOTALS', 'MANUAL', 'SYSTEM', 'SERVER', 'CLIENT', 'VERIFY',
  'RECEIP', 'ITINER', 'RECORD', 'LOCATO',
]);

export function lookupAirport(iata) {
  const code = String(iata || '').trim().toUpperCase();
  const row = IATA_AIRPORTS[code];
  if (!row) return null;
  return {
    iata: code,
    city: row[0],
    country: row[1],
    name: row[2],
    display: `${row[0]} — ${row[2]} (${code})`,
  };
}

export function lookupAirline(code) {
  const c = String(code || '').trim().toUpperCase();
  return IATA_AIRLINES[c] || '';
}

function addDaysIso(isoDate, deltaDays) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function normalizeFlightNum(code, rawNum) {
  const cleanDigits = String(rawNum).replace(/[Oo]/g, '0').replace(/^0+/, '') || '0';
  return `${code.toUpperCase()} ${cleanDigits}`;
}

/**
 * Extracts ISO dates (YYYY-MM-DD) in order of appearance, supporting EN/RU/DE/FR/ES/TR/CJK/GDS formats.
 */
export function extractOrderedDatesIso(text, fallbackYear = null) {
  const hits = [];
  const addHit = (index, iso) => {
    if (!hits.some((h) => Math.abs(h.index - index) <= 2)) {
      hits.push({ index, iso });
    }
  };

  // 1) YYYY-MM-DD or YYYY/MM/DD
  for (const m of text.matchAll(/\b(20\d{2})[-/](0[1-9]|1[0-2])[-/](0[1-9]|[12]\d|3[01])\b/g)) {
    addHit(m.index, `${m[1]}-${m[2]}-${m[3]}`);
  }
  // 2) CJK: 2027年05月10日
  for (const m of text.matchAll(/(20\d{2})年(0?[1-9]|1[0-2])月(0?[1-9]|[12]\d|3[01])日/g)) {
    addHit(m.index, `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`);
  }
  // 3) DD.MM.YYYY or DD/MM/YYYY or DD-MM-YYYY
  for (const m of text.matchAll(/\b(0?[1-9]|[12]\d|3[01])[./-](0?[1-9]|1[0-2])[./-](20\d{2})\b/g)) {
    addHit(m.index, `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`);
  }
  // 4) DD.MM.YY or DD/MM/YY (2-digit year 24..39 -> 2024..2039)
  for (const m of text.matchAll(/\b(0?[1-9]|[12]\d|3[01])[./](0?[1-9]|1[0-2])[./](2[4-9]|3\d)\b/g)) {
    addHit(m.index, `20${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`);
  }
  // 5) GDS Amadeus/Sabre compact: 10FEB27 or 20DEC2026
  for (const m of text.matchAll(/\b(0?[1-9]|[12]\d|3[01])([A-Za-z]{3})(20\d{2}|2[4-9]|3\d)\b/g)) {
    const mm = MONTH_MAP[m[2].toLowerCase()];
    if (mm) {
      const yyyy = m[3].length === 2 ? `20${m[3]}` : m[3];
      addHit(m.index, `${yyyy}-${mm}-${m[1].padStart(2, '0')}`);
    }
  }
  // 6) DD-Mon-YYYY / DD. Mon YYYY / DD Mon YYYY (EN/RU/DE/FR/ES/TR)
  for (const m of text.matchAll(/\b(0?[1-9]|[12]\d|3[01])(?:\s*[.-]\s*|\s+)([A-Za-zА-Яа-яЁёäöüßéèêçşğüıİ]{3,10})\.?(?:\s*[-,.]\s*|\s+)(20\d{2})\b/g)) {
    const mm = MONTH_MAP[m[2].toLowerCase()];
    if (mm) addHit(m.index, `${m[3]}-${mm}-${m[1].padStart(2, '0')}`);
  }
  // 7) Mon DD, YYYY (US format)
  for (const m of text.matchAll(/\b([A-Za-z]{3,10})\.?\s+(0?[1-9]|[12]\d|3[01]),?\s+(20\d{2})\b/g)) {
    const mm = MONTH_MAP[m[1].toLowerCase()];
    if (mm) addHit(m.index, `${m[3]}-${mm}-${m[2].padStart(2, '0')}`);
  }

  // 8) Short DD Mon / DDMON (without year) anchored to fallbackYear or document year
  const inferredYear = fallbackYear || (hits[0]?.iso?.slice(0, 4)) || null;
  if (inferredYear) {
    for (const m of text.matchAll(/\b(0?[1-9]|[12]\d|3[01])(?:\s*[.-]?\s+)([A-Za-zА-Яа-яЁёäöüßéèêçşğüıİ]{3,10})\.?(?![A-Za-zА-Яа-яЁёäöüßéèêçşğüıİ])(?!\s*[-,]?\s*20\d{2})/g)) {
      const mm = MONTH_MAP[m[2].toLowerCase()];
      if (mm) addHit(m.index, `${inferredYear}-${mm}-${m[1].padStart(2, '0')}`);
    }
    for (const m of text.matchAll(/\b(0?[1-9]|[12]\d|3[01])([A-Za-z]{3})\b(?!\d)/g)) {
      const mm = MONTH_MAP[m[2].toLowerCase()];
      if (mm) addHit(m.index, `${inferredYear}-${mm}-${m[1].padStart(2, '0')}`);
    }
  }

  hits.sort((a, b) => a.index - b.index);
  return hits;
}

/**
 * Decodes an IATA Resolution 792 BCBP boarding pass barcode string (100% deterministic).
 * Layout: [0..1] M1 | [2..21] Name (20) | [22] E | [23..29] PNR (7) | [30..32] From (3) |
 *         [33..35] To (3) | [36..38] Carrier (3) | [39..43] FlightNo (5) | [44..46] JulianDay (3)
 */
export function parseIataBcbp(raw, referenceYear = new Date().getUTCFullYear()) {
  const s = String(raw || '').trim();
  if (!/^M[1-9]/.test(s) || s.length < 56) return null;

  const legCount = Number(s[1]);
  const passengerName = s.slice(2, 22).trim();
  const pnr = s.slice(23, 30).trim();
  const fromIata = s.slice(30, 33).trim().toUpperCase();
  const toIata = s.slice(33, 36).trim().toUpperCase();
  const airlineCode = s.slice(36, 39).trim().toUpperCase();
  const rawFlightNum = s.slice(39, 44).trim().replace(/^0+/, '') || '0';
  const julianDay = Number(s.slice(44, 47).trim());

  if (!/^[A-Z]{3}$/.test(fromIata) || !/^[A-Z]{3}$/.test(toIata) || !/^[A-Z0-9]{2}$/.test(airlineCode) || !/[A-Z]/.test(airlineCode)) {
    return null;
  }

  let depDate = '';
  if (julianDay >= 1 && julianDay <= 366) {
    const dt = new Date(Date.UTC(referenceYear, 0, julianDay));
    depDate = dt.toISOString().slice(0, 10);
  }

  const fromInfo = lookupAirport(fromIata);
  const toInfo = lookupAirport(toIata);
  const segment = {
    flightNumber: `${airlineCode} ${rawFlightNum}`,
    airlineCode,
    airlineName: lookupAirline(airlineCode),
    fromIata,
    fromCity: fromInfo?.city || fromIata,
    fromCountry: fromInfo?.country || '',
    toIata,
    toCity: toInfo?.city || toIata,
    toCountry: toInfo?.country || '',
    depDate,
    arrDate: depDate,
  };

  return finalizeFlightParse([segment], {
    source: 'IATA BCBP',
    pnr: /^[A-Z0-9]{5,7}$/.test(pnr) ? pnr : '',
    passengerName,
    legCount,
  });
}

/**
 * Parses Schema.org FlightReservation JSON-LD objects (found in Gmail, Yandex Mail, airline portals).
 */
export function parseSchemaFlightReservations(ldNodes) {
  const segments = [];
  let pnr = '';

  const nodes = Array.isArray(ldNodes) ? ldNodes : [ldNodes];
  for (const n of nodes) {
    if (!n || typeof n !== 'object') continue;
    const types = [].concat(n['@type'] || []).map((t) => String(t).toLowerCase());
    if (!types.some((t) => t.includes('flightreservation') || t === 'flight')) continue;

    if (!pnr && typeof n.reservationNumber === 'string') {
      pnr = n.reservationNumber.trim().toUpperCase();
    }
    const flight = n.reservationFor || n;
    if (!flight || typeof flight !== 'object') continue;

    const rawFn = String(flight.flightNumber || '').trim().toUpperCase();
    const carrierCode = String(flight.airline?.iataCode || '').trim().toUpperCase();
    let flightNumber = rawFn;
    let airlineCode = carrierCode;

    // Require at least one letter in carrier prefix so numeric "372" doesn't split into "37 2"!
    const fnMatch = rawFn.match(/^([A-Z]{2}|[A-Z]\d|\d[A-Z])[\s-]?(\d{1,4})$/);
    if (fnMatch) {
      airlineCode = fnMatch[1];
      flightNumber = normalizeFlightNum(fnMatch[1], fnMatch[2]);
    } else if (carrierCode && /^\d{1,4}$/.test(rawFn)) {
      flightNumber = normalizeFlightNum(carrierCode, rawFn);
    }

    const fromIata = String(flight.departureAirport?.iataCode || '').trim().toUpperCase();
    const toIata = String(flight.arrivalAirport?.iataCode || '').trim().toUpperCase();
    if (!fromIata && !toIata && !flightNumber) continue;

    const depIso = String(flight.departureTime || '').match(/\d{4}-\d{2}-\d{2}/)?.[0] || '';
    const arrIso = String(flight.arrivalTime || '').match(/\d{4}-\d{2}-\d{2}/)?.[0] || depIso;
    const fromInfo = lookupAirport(fromIata);
    const toInfo = lookupAirport(toIata);

    segments.push({
      flightNumber,
      airlineCode,
      airlineName: flight.airline?.name || lookupAirline(airlineCode),
      fromIata,
      fromCity: fromInfo?.city || flight.departureAirport?.name || fromIata,
      fromCountry: fromInfo?.country || '',
      toIata,
      toCity: toInfo?.city || flight.arrivalAirport?.name || toIata,
      toCountry: toInfo?.country || '',
      depDate: depIso,
      arrDate: arrIso,
    });
  }

  if (segments.length === 0) return null;
  return finalizeFlightParse(segments, { source: 'Schema.org FlightReservation', pnr });
}

/**
 * Extracts a validated IATA flight number from a line or snippet.
 * Strips codeshare "(Operated by ...)" tail so marketing carrier is preferred cleanly.
 */
function extractFlightNumberFromChunk(chunk, hasStrongContext = false) {
  const cleanChunk = String(chunk || '').replace(/\(\s*operated\s+by[^)]*\)/gi, '');

  // 1) Explicit "Flight EK 372" / "Flighl EK 372" (OCR typo) / "Рейс SU-270" / "Flight No: 6E 1421"
  const explicitRe = /(?:fligh[tl](?:\s+no\.?|\s+number)?|рейс(?:\s*№)?|carrier|выполняет)\s*[:#-]?\s*([A-Z]{2}|[A-Z]\d|\d[A-Z])[\s-]?([O0]?\d{1,4})\b/gi;
  for (const m of cleanChunk.matchAll(explicitRe)) {
    const code = m[1].toUpperCase();
    const num = m[2].replace(/[Oo]/g, '0');
    if (IATA_AIRLINES[code] && !/^20[23]\d$/.test(num)) {
      return { airlineCode: code, flightNumber: normalizeFlightNum(code, num), airlineName: IATA_AIRLINES[code] };
    }
  }

  // 2) Known IATA airline code + 2..4 digits (supports hyphens FZ-968, leading zeros TK0066, OCR O->0 like EK O372)
  const genericRe = /\b([A-Z]{2}|[A-Z]\d|\d[A-Z])[\s-]?([O0]?\d{2,4})\b/g;
  for (const m of cleanChunk.matchAll(genericRe)) {
    const code = m[1].toUpperCase();
    const num = m[2].replace(/[Oo]/g, '0');
    if (!IATA_AIRLINES[code]) continue;
    // Skip years like "IN 2026" / "ON 2027"
    if (/^20[1-3]\d$/.test(num)) continue;
    // Skip ambiguous 2-letter words (AT, AS, ON, BY, AM, AI, MU...) unless strong flight/route context
    if (AMBIGUOUS_AIRLINE_CODES.has(code) && !hasStrongContext) continue;
    // Skip if followed directly by ":" (clock time like "AT 14:00")
    const after = cleanChunk.slice(m.index + m[0].length, m.index + m[0].length + 2);
    if (after.startsWith(':')) continue;
    // Skip if this is inside a 13-digit ticket number like "176-2348910234" or price
    const before = cleanChunk.slice(Math.max(0, m.index - 2), m.index);
    if (/\d-?$/.test(before)) continue;
    return { airlineCode: code, flightNumber: normalizeFlightNum(code, num), airlineName: IATA_AIRLINES[code] };
  }
  return null;
}

/**
 * Extracts validated IATA airport pair from a single line.
 * Supports:
 *  - Explicit arrows: SVO -> DXB, DME -> ADD, LED -> SAW, SVO → BKK, (DXB)-(BKK)
 *  - Bare hyphen/to: VKO - IST, Dubai (DXB) to New Delhi (DEL), Иркутск (IKT) — Бангкок (BKK)
 *  - GDS space-separated: TK0414 10FEB27 VKO IST 1240 1715
 */
function extractRoutePairFromLine(line, lineHasFlightAndDate = false) {
  // Pattern A1: Explicit arrows (->, →, =>) — unambiguous even for ADD / SAW / SIN!
  for (const m of line.matchAll(/\b([A-Z]{3})\s*(?:->|→|=>)\s*([A-Z]{3})\b/g)) {
    const a = m[1].toUpperCase();
    const b = m[2].toUpperCase();
    if (a !== b && IATA_AIRPORTS[a] && IATA_AIRPORTS[b]) return { fromIata: a, toIata: b };
  }

  // Pattern A2: Parenthesized IATA codes on same line: "Moscow (SVO) — Bangkok (BKK)" or "Dubai(DXB)-Bangkok(BKK)" or "EWR to NRT"
  for (const m of line.matchAll(/\(([A-Z]{3})\)[^\n]{0,42}(?:->|→|=>|–|—|-|\bto\b|\bв\b)[^\n]{0,42}\(([A-Z]{3})\)/gi)) {
    const a = m[1].toUpperCase();
    const b = m[2].toUpperCase();
    if (a !== b && IATA_AIRPORTS[a] && IATA_AIRPORTS[b]) return { fromIata: a, toIata: b };
  }

  // Pattern A3: Bare hyphen / en-dash / "to" between non-ambiguous uppercase IATA codes: "VKO - IST", "HKT - VKO"
  for (const m of line.matchAll(/\b([A-Z]{3})\s*(?:–|—|-|\bto\b)\s*([A-Z]{3})\b/g)) {
    const a = m[1].toUpperCase();
    const b = m[2].toUpperCase();
    if (a !== b && IATA_AIRPORTS[a] && IATA_AIRPORTS[b]) {
      if (AMBIGUOUS_AIRPORT_CODES.has(a) || AMBIGUOUS_AIRPORT_CODES.has(b)) continue;
      return { fromIata: a, toIata: b };
    }
  }

  // Pattern A4: GDS space-separated pair on a line that already contains a flight number + date: "TK0414 10FEB27 VKO IST 1240 1715"
  if (lineHasFlightAndDate) {
    for (const m of line.matchAll(/\b([A-Z]{3})\s+([A-Z]{3})\b/g)) {
      const a = m[1].toUpperCase();
      const b = m[2].toUpperCase();
      if (a !== b && IATA_AIRPORTS[a] && IATA_AIRPORTS[b]) {
        if (AMBIGUOUS_AIRPORT_CODES.has(a) && AMBIGUOUS_AIRPORT_CODES.has(b)) continue;
        return { fromIata: a, toIata: b };
      }
    }
  }

  return null;
}

/**
 * Extracts a single IATA code from a line (parenthesized "(BKK)" or standalone non-ambiguous "BKK").
 */
function extractSingleAirportFromLine(line, allowAmbiguousIfExplicit = false) {
  for (const m of line.matchAll(/\(([A-Z]{3})\)/g)) {
    const code = m[1];
    if (IATA_AIRPORTS[code]) return code;
  }
  for (const m of line.matchAll(/\b([A-Z]{3})\b/g)) {
    const code = m[1];
    if (!IATA_AIRPORTS[code]) continue;
    if (AMBIGUOUS_AIRPORT_CODES.has(code) && !allowAmbiguousIfExplicit) continue;
    return code;
  }
  return null;
}

function extractPnrFromText(text) {
  const re = /(?:booking\s+(?:reference|ref\b|code|id|number)|reservation\s+(?:code|number|id)|record\s+locator|confirmation(?:\s+code|\s+number)?|\bpnr\b|buchungscode|r[ée]f[ée]rence\s+de\s+r[ée]servation|c[óo]digo\s+de\s+reserva|код\s+брон(?:ирования|и)(?:\s+авиакомпании)?|номер\s+брон(?:ирования|и))(?:\s*\([^)]*\))?(?:\s*[:#-]\s*|\s+)([A-Z0-9]{5,8})\b/gi;
  for (const m of text.matchAll(re)) {
    const cand = m[1].toUpperCase();
    if (PNR_BLACKLIST.has(cand) || cand === 'ERENCE') continue;
    const label = m[0].toLowerCase();
    if (/\d/.test(cand) || (cand.length === 6 && /pnr|locator|код брон|booking ref|buchungscode|r[ée]f[ée]rence|c[óo]digo/.test(label))) {
      return cand;
    }
  }
  return '';
}

/**
 * Given an ordered list of flight segments, identifies:
 *  - outbound legs vs return legs
 *  - destination country & international entry/exit segments (handles connections + domestic legs inside destination!)
 */
function finalizeFlightParse(rawSegments, meta = {}) {
  const segments = [];
  for (const seg of rawSegments) {
    const prev = segments[segments.length - 1];
    if (
      prev &&
      prev.fromIata === seg.fromIata &&
      prev.toIata === seg.toIata &&
      prev.flightNumber === seg.flightNumber &&
      prev.depDate === seg.depDate
    ) {
      continue;
    }
    segments.push(seg);
  }

  if (segments.length === 0) return null;

  const targetCountry = (meta.targetCountryIso2 || '').toUpperCase();
  const originCountry = segments[0].fromCountry || '';
  const originIata = segments[0].fromIata || '';

  let isRoundTrip = false;
  let splitIndex = segments.length;

  if (segments.length >= 2) {
    const lastSeg = segments[segments.length - 1];
    const returnsHome =
      (originIata && lastSeg.toIata === originIata) ||
      (originCountry && lastSeg.toCountry === originCountry && segments.some((s) => s.toCountry && s.toCountry !== originCountry));

    if (returnsHome) {
      isRoundTrip = true;
      let bestIdx = Math.ceil(segments.length / 2);
      let bestScore = -1;
      for (let i = 1; i < segments.length; i++) {
        const prev = segments[i - 1];
        const curr = segments[i];
        const sameSpot =
          (prev.toIata && curr.fromIata && prev.toIata === curr.fromIata) ||
          (prev.toCountry && curr.fromCountry && prev.toCountry === curr.fromCountry);
        if (!sameSpot) continue;
        if (prev.toCountry && prev.toCountry === originCountry) continue;
        // Prefer an international exit over an internal domestic hop when splitting outbound vs return
        const isLeavingDest = curr.toCountry && curr.fromCountry && curr.toCountry !== curr.fromCountry;

        let gapDays = 0;
        if (prev.arrDate && curr.depDate) {
          gapDays = Math.round((Date.parse(curr.depDate) - Date.parse(prev.arrDate)) / 86400000);
        }
        const score = gapDays * 10 + (isLeavingDest ? 15 : 0) + (i === Math.floor(segments.length / 2) ? 2 : 0);
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
      splitIndex = bestIdx;
    }
  }

  const outbound = segments.slice(0, splitIndex);
  const inbound = segments.slice(splitIndex);

  let arrivalSegment = outbound[outbound.length - 1] || segments[0];
  let departureSegment = inbound[0] || null;

  // Determine destination country: explicit hint OR turnaround country of the trip
  const destCountry = targetCountry || arrivalSegment.toCountry || '';
  if (destCountry) {
    // CRITICAL FOR OPEN-JAW / DOMESTIC HOPS (e.g. SVO->AUH->BKK + domestic BKK->HKT + HKT->AUH->SVO):
    // Entry into destination = FIRST segment crossing INTO destCountry (fromCountry !== destCountry)
    // Exit from destination = LAST segment crossing OUT OF destCountry (toCountry !== destCountry)
    const enterLeg = segments.find((s) => s.toCountry === destCountry && s.fromCountry !== destCountry);
    const exitLegs = segments.filter((s) => s.fromCountry === destCountry && s.toCountry !== destCountry);
    if (enterLeg) arrivalSegment = enterLeg;
    if (exitLegs.length > 0) departureSegment = exitLegs[exitLegs.length - 1];
  }

  const destAirport = lookupAirport(arrivalSegment.toIata);
  const summaryParts = [];
  if (outbound.length) {
    summaryParts.push(
      outbound.map((s) => `${s.fromIata || '?'}→${s.toIata || '?'}${s.flightNumber ? ` (${s.flightNumber})` : ''}`).join(' + '),
    );
  }
  if (inbound.length) {
    summaryParts.push(
      'Обратно: ' + inbound.map((s) => `${s.fromIata || '?'}→${s.toIata || '?'}${s.flightNumber ? ` (${s.flightNumber})` : ''}`).join(' + '),
    );
  }

  return {
    source: meta.source || 'Local IATA Segment Parser',
    pnr: meta.pnr || '',
    passengerName: meta.passengerName || '',
    isRoundTrip,
    isConnection: outbound.length > 1 || inbound.length > 1,
    flightNumber: arrivalSegment.flightNumber || '',
    airlineCode: arrivalSegment.airlineCode || '',
    airlineName: arrivalSegment.airlineName || '',
    departureFlightNumber: departureSegment?.flightNumber || '',
    departureAirlineName: departureSegment?.airlineName || '',
    arrivalIata: arrivalSegment.toIata || '',
    arrivalAirport: destAirport?.display || arrivalSegment.toIata || '',
    departureIata: outbound[0]?.fromIata || '',
    departureCity: outbound[0]?.fromCity || '',
    destinationCity: destAirport?.city || arrivalSegment.toCity || '',
    destinationCountry: destAirport?.country || arrivalSegment.toCountry || '',
    arrivalDate: arrivalSegment.arrDate || arrivalSegment.depDate || '',
    departureDate: departureSegment?.depDate || '',
    segments,
    outbound,
    inbound,
    routeSummary: summaryParts.join(' | '),
  };
}

/**
 * Main entry point: parses any flight e-ticket text (PDF text, pasted email, OCR screenshot, BCBP string).
 */
export function parseFlightItineraryText(rawText, options = {}) {
  const text = String(rawText || '').trim();
  if (!text) return null;

  // 1) Check if the text contains an IATA BCBP boarding pass barcode string
  // M1 (2) + Name (20) + E (1) + PNR (7) + FromTo (6) + Carrier (3) + FltNo (5) + Julian (3) + ...
  const bcbpMatch = text.match(/M[1-9][A-Z/\s]{20}[A-Z0-9\s]{8}[A-Z]{6}[A-Z0-9\s]{3}[0-9\s]{5}[0-9]{3}[^\n]{6,}/);
  if (bcbpMatch) {
    const bcbpParsed = parseIataBcbp(bcbpMatch[0]);
    if (bcbpParsed) return bcbpParsed;
  }

  const hasFlightKeywords = /(?<![A-Za-zА-Яа-яЁё])(fligh[tl]|boarding|e-?ticket|itinerary|pnr|airline|departure|arrival|terminal|buchungsbestätigung|mémo\s+voyage|billete\s+electrónico|电子客票|рейс|вылет|прил[её]т|маршрутная\s+квитанция|авиабилет|посадочн|терминал|обратный\s+рейс)(?![A-Za-zА-Яа-яЁё])/i.test(text);

  // Extract document year safely (prefer travel lines over DOB/issue lines, fallback to standalone header year like "(2027)")
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const travelLinesText = lines.filter((l) => !NON_TRAVEL_DATE_LINE_RE.test(l)).join('\n');
  const travelDates = extractOrderedDatesIso(travelLinesText);
  const allDates = travelDates.length ? travelDates : extractOrderedDatesIso(text);
  const headerYearMatch = text.match(/\b(202[4-9]|203\d)\b/);
  const docYear = travelDates[0]?.iso?.slice(0, 4) || headerYearMatch?.[1] || allDates[0]?.iso?.slice(0, 4) || null;
  const pnr = extractPnrFromText(text);

  const segments = [];

  let pendingFrom = null;
  let pendingFlight = null;
  let pendingDepDate = '';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (NON_TRAVEL_DATE_LINE_RE.test(line)) continue;

    const nextLine = lines[i + 1] || '';
    const next2Line = lines[i + 2] || '';
    const lineDates = extractOrderedDatesIso(line, docYear).map((d) => d.iso);
    const flOnLineStrong = extractFlightNumberFromChunk(line, true);
    const flOnLine = extractFlightNumberFromChunk(line, hasFlightKeywords);

    const routePair = extractRoutePairFromLine(line, Boolean(flOnLineStrong && lineDates.length > 0));

    // Case A: Single line contains a route pair ("SVO -> DXB", "TK0414 10FEB27 VKO IST", "Dubai(DXB)-Bangkok(BKK)")
    if (routePair) {
      const nextIsAnotherSegment = Boolean(
        extractRoutePairFromLine(nextLine) ||
        extractFlightNumberFromChunk(nextLine, hasFlightKeywords),
      );
      // Inside a confirmed route line, carrier codes like MU / AI / AT are unambiguous!
      const flBlock = nextIsAnotherSegment ? `${lines[i - 1] || ''}\n${line}` : `${lines[i - 1] || ''}\n${line}\n${nextLine}`;
      const fl = flOnLineStrong || extractFlightNumberFromChunk(flBlock, true) || pendingFlight;

      let depDate = lineDates[0] || '';
      let arrDate = lineDates.length >= 2 ? lineDates[lineDates.length - 1] : depDate;
      let plusOneScope = line;

      // If route line itself has NO dates, look ahead 1–2 lines for "Departure: 14 Feb 2027" / "Arrival: 15 Feb 2027" (without crossing into another flight!)
      if (!depDate && !nextIsAnotherSegment) {
        const aheadLines = [];
        for (let k = 1; k <= 2 && i + k < lines.length; k++) {
          const al = lines[i + k];
          if (NON_TRAVEL_DATE_LINE_RE.test(al)) continue;
          if (extractRoutePairFromLine(al) || extractFlightNumberFromChunk(al, hasFlightKeywords)) break;
          aheadLines.push(al);
        }
        const aheadText = aheadLines.join('\n');
        const aheadDates = extractOrderedDatesIso(aheadText, docYear).map((d) => d.iso);
        if (aheadDates.length >= 1) {
          depDate = aheadDates[0];
          arrDate = aheadDates[aheadDates.length - 1];
          plusOneScope = `${line} ${aheadText}`;
          // Advance past consumed date-only lines so they don't trigger Case B
          i += aheadLines.length;
        }
      }

      if (!depDate && pendingDepDate) {
        depDate = pendingDepDate;
        arrDate = pendingDepDate;
      }

      const hasPlusOne = /(?:\d{2,4}|\s)\+\s*1\b|next\s+day|следующий\s+день/i.test(plusOneScope);
      if (arrDate === depDate && depDate && hasPlusOne) {
        arrDate = addDaysIso(depDate, 1);
      }

      const fromInfo = lookupAirport(routePair.fromIata);
      const toInfo = lookupAirport(routePair.toIata);
      segments.push({
        flightNumber: fl?.flightNumber || '',
        airlineCode: fl?.airlineCode || '',
        airlineName: fl?.airlineName || '',
        fromIata: routePair.fromIata,
        fromCity: fromInfo?.city || routePair.fromIata,
        fromCountry: fromInfo?.country || '',
        toIata: routePair.toIata,
        toCity: toInfo?.city || routePair.toIata,
        toCountry: toInfo?.country || '',
        depDate,
        arrDate,
      });
      pendingFrom = null;
      pendingFlight = null;
      pendingDepDate = '';
      continue;
    }

    // Case B: Separate Departure / From line followed later by Arrival / To line
    if (/^(?:from|departure|depart|dep|вылет|откуда)(?![A-Za-zА-Яа-яЁё])/i.test(line)) {
      const code = extractSingleAirportFromLine(line, true) || extractSingleAirportFromLine(nextLine, true);
      if (code) {
        pendingFrom = code;
        const d = lineDates[0] || extractOrderedDatesIso(nextLine, docYear)[0]?.iso || '';
        if (d) pendingDepDate = d;
        if (flOnLineStrong) pendingFlight = flOnLineStrong;
      }
      continue;
    }

    if (/^(?:to|arrival|arrive|arr|destination|прил[её]т|куда)(?![A-Za-zА-Яа-яЁё])/i.test(line)) {
      const toCode = extractSingleAirportFromLine(line, true) || extractSingleAirportFromLine(nextLine, true);
      if (toCode) {
        const arrDates = lineDates.length ? lineDates : extractOrderedDatesIso(nextLine, docYear).map((d) => d.iso);
        let depDate = pendingDepDate || arrDates[0] || '';
        let arrDate = arrDates[0] || depDate;
        const hasPlusOne = /(?:\d{2,4}|\s)\+\s*1\b|next\s+day|следующий\s+день/i.test(`${line} ${nextLine}`);
        if (arrDate === depDate && depDate && hasPlusOne) {
          arrDate = addDaysIso(depDate, 1);
        }
        const fl = flOnLineStrong || pendingFlight || extractFlightNumberFromChunk(`${lines[i - 2] || ''} ${lines[i - 1] || ''} ${line} ${next2Line}`, true);
        const fromInfo = pendingFrom ? lookupAirport(pendingFrom) : null;
        const toInfo = lookupAirport(toCode);
        segments.push({
          flightNumber: fl?.flightNumber || '',
          airlineCode: fl?.airlineCode || '',
          airlineName: fl?.airlineName || '',
          fromIata: pendingFrom || '',
          fromCity: fromInfo?.city || pendingFrom || '',
          fromCountry: fromInfo?.country || '',
          toIata: toCode,
          toCity: toInfo?.city || toCode,
          toCountry: toInfo?.country || '',
          depDate,
          arrDate,
        });
        pendingFrom = null;
        pendingFlight = null;
        pendingDepDate = '';
      }
      continue;
    }

    // Case C: Tabular PDF / mobile-app dump starting with a Flight Number ("SU 270" / "AK 880" / "FR 1234")
    // followed by vertical lines containing origin airport, date, destination airport, date (no arrows!)
    if (flOnLine) {
      pendingFlight = flOnLine;
      // Only run tabular lookahead if upcoming lines don't use explicit Route Arrows or From:/To: labels
      const nextUsesExplicit =
        Boolean(extractRoutePairFromLine(nextLine)) ||
        /^(?:from|departure|depart|dep|вылет|откуда)(?![A-Za-zА-Яа-яЁё])/i.test(nextLine);
      if (!nextUsesExplicit) {
        const foundAirports = [];
        const foundDates = [...lineDates];
        let consumed = 0;
        let sawPlusOne = /(?:\d{2,4}|\s)\+\s*1\b|next\s+day|следующий\s+день/i.test(line);

        for (let k = 1; k <= 8 && i + k < lines.length; k++) {
          const lk = lines[i + k];
          if (NON_TRAVEL_DATE_LINE_RE.test(lk)) continue;
          // Stop if another flight number or explicit route starts
          if (extractFlightNumberFromChunk(lk, hasFlightKeywords) || extractRoutePairFromLine(lk)) break;
          if (/^(?:from|departure|вылет|откуда)(?![A-Za-zА-Яа-яЁё])/i.test(lk)) break;

          const code = extractSingleAirportFromLine(lk, false);
          if (code && foundAirports[foundAirports.length - 1] !== code) {
            foundAirports.push(code);
          }
          const ds = extractOrderedDatesIso(lk, docYear).map((d) => d.iso);
          for (const d of ds) foundDates.push(d);
          if (/(?:\d{2,4}|\s)\+\s*1\b|next\s+day|следующий\s+день/i.test(lk)) sawPlusOne = true;
          consumed = k;
          // Stop cleanly once we have both airports and at least one date after the second airport
          if (foundAirports.length >= 2 && foundDates.length >= 2) break;
        }

        if (foundAirports.length >= 2) {
          const fromIata = foundAirports[0];
          const toIata = foundAirports[1];
          const depDate = foundDates[0] || pendingDepDate || '';
          let arrDate = foundDates.length >= 2 ? foundDates[foundDates.length - 1] : depDate;
          if (arrDate === depDate && depDate && sawPlusOne) arrDate = addDaysIso(depDate, 1);

          const fromInfo = lookupAirport(fromIata);
          const toInfo = lookupAirport(toIata);
          segments.push({
            flightNumber: flOnLine.flightNumber,
            airlineCode: flOnLine.airlineCode,
            airlineName: flOnLine.airlineName,
            fromIata,
            fromCity: fromInfo?.city || fromIata,
            fromCountry: fromInfo?.country || '',
            toIata,
            toCity: toInfo?.city || toIata,
            toCountry: toInfo?.country || '',
            depDate,
            arrDate,
          });
          pendingFlight = null;
          pendingDepDate = '';
          i += consumed;
          continue;
        }
      }
    }

    // Track a standalone travel date line directly preceding a route block
    if (lineDates[0] && !pendingDepDate) {
      pendingDepDate = lineDates[0];
    }
  }

  // Pass 2: Fallback if text clearly has flight keywords + flight number, but weird layout prevented segment pairing
  if (segments.length === 0 && hasFlightKeywords) {
    const fl = extractFlightNumberFromChunk(travelLinesText, true);
    const parenCodes = [];
    for (const m of travelLinesText.matchAll(/\(([A-Z]{3})\)/g)) {
      if (IATA_AIRPORTS[m[1]] && parenCodes[parenCodes.length - 1] !== m[1]) {
        parenCodes.push(m[1]);
      }
    }
    if (fl || parenCodes.length >= 2) {
      const fromIata = parenCodes.length >= 2 ? parenCodes[0] : '';
      const toIata = parenCodes.length >= 2 ? parenCodes[1] : (parenCodes[0] || '');
      const fromInfo = fromIata ? lookupAirport(fromIata) : null;
      const toInfo = toIata ? lookupAirport(toIata) : null;
      segments.push({
        flightNumber: fl?.flightNumber || '',
        airlineCode: fl?.airlineCode || '',
        airlineName: fl?.airlineName || '',
        fromIata,
        fromCity: fromInfo?.city || fromIata,
        fromCountry: fromInfo?.country || '',
        toIata,
        toCity: toInfo?.city || toIata,
        toCountry: toInfo?.country || '',
        depDate: travelDates[0]?.iso || '',
        arrDate: travelDates[0]?.iso || '',
      });
    }
  }

  if (segments.length === 0) return null;

  if (segments.length === 1 && !segments[0].arrDate && travelDates[0]) {
    segments[0].depDate = travelDates[0].iso;
    segments[0].arrDate = travelDates[0].iso;
  }

  const parsed = finalizeFlightParse(segments, {
    source: 'Local IATA Segment Parser',
    pnr,
    targetCountryIso2: options.targetCountryIso2,
  });

  // If a single-leg summary explicitly prints "Return Date: 30 Dec 2026" / "Дата возвращения: ...", capture it
  if (parsed && !parsed.departureDate) {
    const retLine = lines.find((l) => /(?<![A-Za-zА-Яа-яЁё])(return\s+date|date\s+of\s+return|дата\s+возвращ|обратная\s+дата)(?![A-Za-zА-Яа-яЁё])/i.test(l));
    const retDate = retLine ? extractOrderedDatesIso(retLine, docYear)[0]?.iso : '';
    if (retDate && (!parsed.arrivalDate || retDate >= parsed.arrivalDate)) {
      parsed.departureDate = retDate;
      parsed.isRoundTrip = true;
    } else if (parsed.isRoundTrip && travelDates.length >= 2) {
      const uniq = [...new Set(travelDates.map((d) => d.iso))].sort();
      if (uniq.length >= 2 && uniq[uniq.length - 1] > parsed.arrivalDate) {
        parsed.departureDate = uniq[uniq.length - 1];
      }
    }
  }

  return parsed;
}
