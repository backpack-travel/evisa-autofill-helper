// 100% Local In-Browser PDF Booking & Flight Ticket Parser + Booking URL Slug Parser
// Uses offline pdf.js (0 bytes sent to cloud). Handles Booking/Agoda/Ostrovok PDFs,
// Airline e-ticket PDFs, and hotel URLs without hitting third-party anti-bot walls.

import { normalizeGeoField } from './geo-normalizer.js';
import { translateOccupationToEn, translatePurposeToEn } from './dictionaries/service-dict.js';
import { parseFlightItineraryText } from './flight-parser.js';

let pdfjsPromise = null;

async function getPdfJs(vendorPdfBaseUrl) {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const base = vendorPdfBaseUrl.endsWith('/') ? vendorPdfBaseUrl : `${vendorPdfBaseUrl}/`;
      const mod = await import(`${base}pdf.min.mjs`);
      mod.GlobalWorkerOptions.workerSrc = `${base}pdf.worker.min.mjs`;
      return mod;
    })().catch((err) => {
      pdfjsPromise = null;
      throw err;
    });
  }
  return pdfjsPromise;
}

export async function extractTextFromPdfFile(file, vendorPdfBaseUrl) {
  const pdfjs = await getPdfJs(vendorPdfBaseUrl);
  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const pageTexts = [];
  const maxPages = Math.min(doc.numPages, 6);
  for (let p = 1; p <= maxPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    // Preserve approximate line breaks by tracking Y coordinate jumps
    let lastY = null;
    let line = '';
    const lines = [];
    for (const item of content.items) {
      const str = (item.str || '').trim();
      if (!str) continue;
      const y = item.transform ? Math.round(item.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (line.trim()) lines.push(line.trim());
        line = str;
      } else {
        line += (line ? ' ' : '') + str;
      }
      lastY = y;
    }
    if (line.trim()) lines.push(line.trim());
    pageTexts.push(lines.join('\n'));
  }
  return pageTexts.join('\n\n');
}

export async function renderPdfPageToCanvas(file, vendorPdfBaseUrl, pageNum = 1, maxWidth = 1400) {
  const pdfjs = await getPdfJs(vendorPdfBaseUrl);
  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const page = await doc.getPage(Math.min(pageNum, doc.numPages));
  const baseVp = page.getViewport({ scale: 1 });
  const scale = Math.min(2.2, Math.max(1.2, maxWidth / Math.max(1, baseVp.width)));
  const vp = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vp.width);
  canvas.height = Math.round(vp.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return canvas;
}

const MONTH_MAP = {
  jan: '01', january: '01', янв: '01', января: '01',
  feb: '02', february: '02', фев: '02', февраля: '02',
  mar: '03', march: '03', мар: '03', марта: '03',
  apr: '04', april: '04', апр: '04', апреля: '04',
  may: '05', май: '05', мая: '05',
  jun: '06', june: '06', июн: '06', июня: '06',
  jul: '07', july: '07', июл: '07', июля: '07',
  aug: '08', august: '08', авг: '08', августа: '08',
  sep: '09', sept: '09', september: '09', сен: '09', сентября: '09',
  oct: '10', october: '10', окт: '10', октября: '10',
  nov: '11', november: '11', ноя: '11', ноября: '11',
  dec: '12', december: '12', дек: '12', декабря: '12',
};

export function extractAllDatesIso(text) {
  const found = [];
  // YYYY-MM-DD
  for (const m of text.matchAll(/\b(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/g)) {
    found.push(`${m[1]}-${m[2]}-${m[3]}`);
  }
  // DD.MM.YYYY or DD/MM/YYYY
  for (const m of text.matchAll(/\b(0?[1-9]|[12]\d|3[01])[./](0?[1-9]|1[0-2])[./](20\d{2})\b/g)) {
    found.push(`${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`);
  }
  // DD Mon YYYY (e.g. 20 Dec 2026 / 20 декабря 2026)
  for (const m of text.matchAll(/\b(0?[1-9]|[12]\d|3[01])\s+([A-Za-zА-Яа-яЁё]{3,10})\.?,?\s+(20\d{2})\b/g)) {
    const mm = MONTH_MAP[m[2].toLowerCase()];
    if (mm) found.push(`${m[3]}-${mm}-${m[1].padStart(2, '0')}`);
  }
  // Mon DD, YYYY (e.g. December 20, 2026)
  for (const m of text.matchAll(/\b([A-Za-z]{3,10})\s+(0?[1-9]|[12]\d|3[01]),?\s+(20\d{2})\b/g)) {
    const mm = MONTH_MAP[m[1].toLowerCase()];
    if (mm) found.push(`${m[3]}-${mm}-${m[2].padStart(2, '0')}`);
  }
  return [...new Set(found)].sort();
}

/**
 * Parses a hotel URL (Booking.com / Agoda / Trip.com) purely from the URL string —
 * ZERO scraping / ZERO anti-bot requests!
 */
export function parseHotelUrlString(urlStr) {
  try {
    const u = new URL(urlStr.trim());
    const host = u.hostname.toLowerCase();
    const out = { hotelName: '', countryIso2: '', arrivalDate: '', departureDate: '' };

    // Booking.com: /hotel/th/centara-grand-at-centralworld.html?checkin=2026-12-20&checkout=2026-12-30
    const bookingMatch = u.pathname.match(/\/hotel\/([a-z]{2})\/([^/.?#]+)/i);
    if (host.includes('booking.') && bookingMatch) {
      out.countryIso2 = bookingMatch[1].toUpperCase();
      out.hotelName = bookingMatch[2]
        .replace(/[-_]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase())
        .trim();
    } else if (host.includes('agoda.')) {
      const m = u.pathname.match(/^\/([^/]+)\/hotel\//i);
      if (m) {
        out.hotelName = m[1].replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).trim();
      }
    }

    const ci = u.searchParams.get('checkin') || u.searchParams.get('checkIn');
    const co = u.searchParams.get('checkout') || u.searchParams.get('checkOut');
    if (ci && /^\d{4}-\d{2}-\d{2}$/.test(ci)) out.arrivalDate = ci;
    if (co && /^\d{4}-\d{2}-\d{2}$/.test(co)) out.departureDate = co;
    return out;
  } catch {
    return null;
  }
}

/**
 * Extracts structured hotel, flight, and contact fields from any booking/ticket text (PDF or paste).
 */
export async function parseBookingOrTicketText(rawText, options = {}) {
  const text = (rawText || '').trim();
  const res = {
    docKind: 'text',
    email: '',
    phone: '',
    hotelName: '',
    hotelAddress: '',
    hotelPhone: '',
    arrivalDate: '',
    departureDate: '',
    flightNumber: '',
    departureFlightNumber: '',
    airlineName: '',
    arrivalIata: '',
    arrivalAirport: '',
    departureIata: '',
    departureCity: '',
    destinationCity: '',
    destinationCountry: '',
    routeSummary: '',
    isRoundTrip: false,
    isConnection: false,
    segments: [],
    bookingRef: '',
    purpose: '',
    occupation: '',
    homeAddress: '',
    maskedSuffixKeptLocal: null,
  };
  if (!text) return res;

  // Check if user pasted a Booking/Agoda URL directly
  const urlMatch = text.match(/https?:\/\/[^\s]+/i);
  if (urlMatch) {
    const uInfo = parseHotelUrlString(urlMatch[0]);
    if (uInfo?.hotelName) {
      res.docKind = 'hotel-url';
      res.hotelName = uInfo.hotelName;
      if (uInfo.arrivalDate) res.arrivalDate = uInfo.arrivalDate;
      if (uInfo.departureDate) res.departureDate = uInfo.departureDate;
    }
  }

  const isHotelUrl = res.docKind === 'hotel-url';
  const flightInfo = !isHotelUrl ? parseFlightItineraryText(text, options) : null;
  const isFlight = Boolean(flightInfo) || (!isHotelUrl && /(?<![A-Za-zА-Яа-яЁё])(flight|boarding|e-?ticket|pnr|itinerary|маршрутная\s+квитанция|рейс|вылет|прил[её]т)(?![A-Za-zА-Яа-яЁё])/i.test(text));
  const isHotel = !isHotelUrl && /(?<![A-Za-zА-Яа-яЁё])(check-?in|check-?out|hotel|property|accommodation|booking\s+confirmation|заезд|выезд|отель|бронирование)(?![A-Za-zА-Яа-яЁё])/i.test(text);
  if (isFlight && !isHotel) res.docKind = flightInfo?.source === 'IATA BCBP' ? 'flight-bcbp' : 'flight-pdf';
  else if (isHotel) res.docKind = 'hotel-pdf';

  // Email
  res.email = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || '';

  // Apply structured multi-segment IATA flight parse first (handles layovers & round-trips!)
  if (flightInfo) {
    res.flightNumber = flightInfo.flightNumber || '';
    res.departureFlightNumber = flightInfo.departureFlightNumber || '';
    res.airlineName = flightInfo.airlineName || '';
    res.arrivalIata = flightInfo.arrivalIata || '';
    res.arrivalAirport = flightInfo.arrivalAirport || '';
    res.departureIata = flightInfo.departureIata || '';
    res.departureCity = flightInfo.departureCity || '';
    res.destinationCity = flightInfo.destinationCity || '';
    res.destinationCountry = flightInfo.destinationCountry || '';
    res.routeSummary = flightInfo.routeSummary || '';
    res.isRoundTrip = Boolean(flightInfo.isRoundTrip);
    res.isConnection = Boolean(flightInfo.isConnection);
    res.segments = flightInfo.segments || [];
    if (flightInfo.pnr) res.bookingRef = flightInfo.pnr;
    if (flightInfo.arrivalDate) res.arrivalDate = flightInfo.arrivalDate;
    if (flightInfo.departureDate) res.departureDate = flightInfo.departureDate;
  }

  // Booking / PNR reference (fallback for hotels)
  if (!res.bookingRef) {
    const refMatch = text.match(/(?:confirmation(?:\s+number)?|booking(?:\s+id|\s+ref(?:erence)?|\s+number)?|pnr|номер брони|код брони)(?:\s*\([^)]*\))?\s*[:#]\s*([A-Z0-9.-]{5,18})/i);
    if (refMatch && /\d/.test(refMatch[1])) res.bookingRef = refMatch[1];
  }

  // Dates fallback (only if not already accurately extracted from flight segments or hotel URL)
  const dates = extractAllDatesIso(text);
  if (!res.arrivalDate && dates.length >= 1) res.arrivalDate = dates[0];
  if (!res.departureDate && dates.length >= 2 && (!isFlight || res.isRoundTrip)) {
    res.departureDate = dates[dates.length - 1];
  }

  // Specific Check-in / Check-out line overrides (skip for single-line URLs already parsed via query params)
  if (!isHotelUrl) {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const next = lines[i + 1] || '';

      if (!res.hotelName && /^(?:hotel(?:\s+name)?|property(?:\s+name)?|accommodation(?:\s+name)?|отель|название\s+отеля)\s*[:\-]\s*(.+)/i.test(l)) {
        res.hotelName = l.replace(/^(?:hotel(?:\s+name)?|property(?:\s+name)?|accommodation(?:\s+name)?|отель|название\s+отеля)\s*[:\-]\s*/i, '').trim();
      }
      if (!res.hotelAddress && /^(?:hotel\s+address|property\s+address|address|адрес\s+отеля|адрес)\s*[:\-]\s*(.+)/i.test(l)) {
        const rawAddr = l.replace(/^(?:hotel\s+address|property\s+address|address|адрес\s+отеля|адрес)\s*[:\-]\s*/i, '').trim();
        res.hotelAddress = (await normalizeGeoField(rawAddr, { isResidential: false })).normalized;
      }
      if (isHotel && !res.destinationCity && /^(?:city|город)\s*[:\-]\s*(.+)/i.test(l)) {
        res.destinationCity = l.replace(/^(?:city|город)\s*[:\-]\s*/i, '').trim();
      }
      if (isHotel && !res.hotelPhone && !/guest\s+phone|passenger\s+phone|телефон\s+гостя/i.test(l) && /(?:hotel\s+phone|property\s+phone|phone|tel|telephone|телефон\s+отеля)\s*[:\-]?\s*(\+?\d[\d\s()-]{7,18}\d)/i.test(l)) {
        const m = l.match(/(\+?\d[\d\s()-]{7,18}\d)/);
        if (m && !/^\d{4}-\d{2}-\d{2}$/.test(m[1].trim())) res.hotelPhone = m[1].trim();
      }
      if (!res.phone && /^(?:guest\s+phone|passenger\s+phone|contact\s+phone|phone|mobile|телефон(?:\s+гостя)?)\s*[:\-]\s*(\+?\d[\d\s()-]{7,18}\d)/i.test(l)) {
        const m = l.match(/(\+?\d[\d\s()-]{7,18}\d)/);
        if (m && m[1].trim() !== res.hotelPhone) res.phone = m[1].trim();
      }
      if (isHotel && /check-?in|заезд/i.test(l)) {
        const d = extractAllDatesIso(`${l} ${next}`);
        if (d[0]) res.arrivalDate = d[0];
      }
      if (isHotel && /check-?out|выезд/i.test(l)) {
        const d = extractAllDatesIso(`${l} ${next}`);
        if (d[0]) res.departureDate = d[0];
      }
    }
  }

  // Fallback hotel name pattern (only if not purely a flight itinerary)
  if (!res.hotelName && !isFlight) {
    const hm = text.match(/([A-Z][A-Za-z0-9\s&'-]{2,36}\s+(?:Hotel|Resort|Suites|Hostel|Inn|Villa|Apartments))/);
    if (hm) res.hotelName = hm[1].trim();
  }

  // General phone (exclude ISO dates & booking confirmation numbers!)
  const allPhones = [...text.matchAll(/\+?\d[\d\s()-]{8,18}\d/g)]
    .map((m) => m[0].trim())
    .filter((p) => (
      !/^\d{4}-\d{2}-\d{2}$/.test(p) &&
      !/^\d{2}[./-]\d{2}[./-]\d{4}$/.test(p) &&
      p !== res.bookingRef &&
      (p.startsWith('+') || /[\s()-]/.test(p))
    ));
  if (!res.phone) {
    if (!isHotel && !isHotelUrl && allPhones[0]) res.phone = allPhones[0];
    else if (isHotel && allPhones.length >= 2) res.phone = allPhones.find((p) => p !== res.hotelPhone) || '';
  }

  // Purpose & occupation via our 14-language internal service dictionary
  res.purpose = await translatePurposeToEn(text);
  res.occupation = await translateOccupationToEn(text);

  // Residential address (masked locally!) if free-text block contains one
  if (!isHotel && !isFlight) {
    const addrLines = text
      .split(/[\n;]/)
      .map((s) => s.trim())
      .filter((s) => /\b(st\.?|street|ave\.?|avenue|calle|blvd|road|rd\.?|ул\.?|улица|пр\.?|проспект|пер\.?|дом|д\.|кв\.)\b/i.test(s));
    if (addrLines[0]) {
      const homeNorm = await normalizeGeoField(addrLines[0], { isResidential: true });
      res.homeAddress = homeNorm.normalized;
      res.maskedSuffixKeptLocal = homeNorm.maskedSuffixKeptLocal;
    }
    if (addrLines[1] && !res.hotelAddress) {
      res.hotelAddress = (await normalizeGeoField(addrLines[1], { isResidential: false })).normalized;
    }
  }

  return res;
}
