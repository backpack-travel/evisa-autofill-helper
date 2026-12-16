import { COUNTRY_CODES, ISO3_TO_ALPHA2 } from './mrz.js';
import {
  mapFieldsLocal,
  mapFieldsWithGemini,
  mapFieldsWithDeepSeek,
  mapFieldsWithBackpackProxy,
  DEFAULT_BACKPACK_PROXY_URL,
} from './mapper.js';
import { generateSpecimenPassportCanvas } from './specimen.js';
import { recognizePassportMultiStrategy, imageToCanvas, rotateCanvas } from './ocr-pipeline.js';
import { extractTextFromPdfFile, renderPdfPageToCanvas, parseBookingOrTicketText } from './pdf-booking.js';
import { parseFlightItineraryText, parseSchemaFlightReservations } from './flight-parser.js';
import { runPaddleOnCanvas } from './paddle-browser.js';
import {
  DEPARTURE_COUNTRIES,
  PORTALS_CATALOG,
  getPortalById,
  getFlagPath,
} from './portals-catalog.js';
import {
  detectExtensionLang,
  getCachedRemoteConfig,
  refreshRemoteConfig,
  getEffectivePortals,
  getEffectiveDepartureCountries,
  getEffectivePopularPortalIds,
  getEffectiveFooterLinks,
  getEffectiveBrandInfo,
} from './remote-config.js';
import { getUiStrings } from './i18n-ui.js';
const currentUiLang = detectExtensionLang();
const t = (lang, key) => {
  const dict = getUiStrings(lang || currentUiLang);
  return dict?.[key] || getUiStrings('en')?.[key] || '';
};
import {
  buildFillPlan,
  inspectVisibleFormFieldsInPage,
  applyFillPlanInPage,
  extractHotelFromAnyPageInTab,
} from './dom-engine.js';

const STORAGE_KEY = 'visa_autofill_session_profile_v1';
const STORAGE_PAX_KEY = 'visa_autofill_session_passengers_v2';
const STORAGE_FILES_KEY = 'visa_autofill_session_files_v1';
const STORAGE_PORTAL_KEY = 'bp_selected_portal_v1';
const STORAGE_CONFIG_KEY = 'bp_mapper_config_v1';
const MAX_PASSENGERS = 5;
const PAX_PERSONAL_KEYS = new Set([
  'surname', 'givenNames', 'fullName', 'passportNumber', 'nationality', 'issuingCountry',
  'sex', 'birthDate', 'expiryDate', 'issueDate', 'birthPlace', 'birthCountry',
  'maritalStatus', 'occupation', 'employerName', 'fatherName', 'motherName',
]);

const DEFAULT_PROFILE_SELECTS = {
  departureCountry: 'RUS',
  visaDuration: '30 days',
};

const el = {
  quickPortalFlags: document.getElementById('quickPortalFlags'),
  allCountriesCount: document.getElementById('allCountriesCount'),
  remoteConfigStatus: document.getElementById('remoteConfigStatus'),
  btnRefreshRemoteConfig: document.getElementById('btnRefreshRemoteConfig'),
  footerLinksNav: document.getElementById('footerLinksNav'),
  footerBrandBy: document.getElementById('footerBrandBy'),
  footerBrandLink: document.getElementById('footerBrandLink'),
  depFlagImg: document.getElementById('depFlagImg'),
  destFlagImg: document.getElementById('destFlagImg'),
  paxBar: document.getElementById('paxBar'),
  step1Dot: document.getElementById('step1Dot'),
  step2Dot: document.getElementById('step2Dot'),
  tripReadyBadge: document.getElementById('tripReadyBadge'),
  passportReadyCard: document.getElementById('passportReadyCard'),
  passportDropWrap: document.getElementById('passportDropWrap'),
  passportFieldsWrap: document.getElementById('passportFieldsWrap'),
  paxNatFlag: document.getElementById('paxNatFlag'),
  paxReadyName: document.getElementById('paxReadyName'),
  paxReadyMeta: document.getElementById('paxReadyMeta'),
  btnTogglePaxEdit: document.getElementById('btnTogglePaxEdit'),
  btnReplacePassport: document.getElementById('btnReplacePassport'),
  btnManualPassport: document.getElementById('btnManualPassport'),
  btnLaunchOnCurrentTab: document.getElementById('btnLaunchOnCurrentTab'),
  selDepartureCountry: document.getElementById('selDepartureCountry'),
  selDestPortal: document.getElementById('selDestPortal'),
  portalInfoBox: document.getElementById('portalInfoBox'),
  btnGoAndFill: document.getElementById('btnGoAndFill'),
  autoWatchBadge: document.getElementById('autoWatchBadge'),
  ocrEngineMode: document.getElementById('ocrEngineMode'),
  chkAutoAlign: document.getElementById('chkAutoAlign'),
  dropzone: document.getElementById('dropzone'),
  passportFile: document.getElementById('passportFile'),
  btnSpecimen: document.getElementById('btnSpecimen'),
  btnRotate: document.getElementById('btnRotate'),
  chkAutoFillAfterScan: document.getElementById('chkAutoFillAfterScan'),
  ocrEngineBadge: document.getElementById('ocrEngineBadge'),
  ocrProgressBox: document.getElementById('ocrProgressBox'),
  ocrStatusText: document.getElementById('ocrStatusText'),
  ocrProgressBar: document.getElementById('ocrProgressBar'),
  alignedCardWrap: document.getElementById('alignedCardWrap'),
  alignedCardLabel: document.getElementById('alignedCardLabel'),
  alignedCardCanvas: document.getElementById('alignedCardCanvas'),
  mrzPreviewWrap: document.getElementById('mrzPreviewWrap'),
  mrzCropCanvas: document.getElementById('mrzCropCanvas'),
  mrzChecks: document.getElementById('mrzChecks'),
  mrzRawOut: document.getElementById('mrzRawOut'),
  btnClearSession: document.getElementById('btnClearSession'),
  bookingDropzone: document.getElementById('bookingDropzone'),
  bookingFileInput: document.getElementById('bookingFileInput'),
  bookingQuickText: document.getElementById('bookingQuickText'),
  btnParseBookingText: document.getElementById('btnParseBookingText'),
  btnGrabHotelTab: document.getElementById('btnGrabHotelTab'),
  grabHotelStatus: document.getElementById('grabHotelStatus'),
  mapperEngine: document.getElementById('mapperEngine'),
  proxyUrlWrap: document.getElementById('proxyUrlWrap'),
  proxyApiUrl: document.getElementById('proxyApiUrl'),
  geminiKeyWrap: document.getElementById('geminiKeyWrap'),
  geminiApiKey: document.getElementById('geminiApiKey'),
  btnFillStep: document.getElementById('btnFillStep'),
  fillResultBox: document.getElementById('fillResultBox'),
  disclaimerConsentBox: document.getElementById('disclaimerConsentBox'),
  chkAcceptDisclaimer: document.getElementById('chkAcceptDisclaimer'),
  payloadInspectDetails: document.getElementById('payloadInspectDetails'),
  payloadInspectOut: document.getElementById('payloadInspectOut'),
  btnCopyDebug: document.getElementById('btnCopyDebug'),
};

const profileInputs = Array.from(document.querySelectorAll('[data-key]'));
let ocrbWorker = null;
let engWorker = null;
let ocrRunToken = 0;
let lastLoadedImageCanvas = null;
let lastLoadedImageDataUrl = null;
let lastLoadedImageName = 'passport-cropped-clean.jpg';
let lastBookingDocDataUrl = null;
let lastBookingDocName = 'booking-confirmation.pdf';

// ---------------- Session RAM Profile (Multi-Passenger 1..5) ----------------

let passengersState = [{}];
let activePaxIndex = 0;
let passengerPassportFiles = [null];

function renderPassengerBar() {
  if (!el.paxBar) return;
  const pills = passengersState.map((p, idx) => {
    const rawLabel = p?.surname
      ? `${idx + 1}. ${String(p.surname).slice(0, 12)}${p.givenNames ? ' ' + String(p.givenNames)[0] + '.' : ''}`
      : `Пассажир #${idx + 1}`;
    const label = escAttr(rawLabel);
    const delBtn = passengersState.length > 1
      ? `<span class="pax-del" data-del-pax="${idx}" title="Удалить пассажира">&times;</span>`
      : '';
    return `<button type="button" class="pax-pill ${idx === activePaxIndex ? 'active' : ''}" data-pax-idx="${idx}">${label}${delBtn}</button>`;
  });
  if (passengersState.length < MAX_PASSENGERS) {
    pills.push(`<button type="button" class="pax-add" id="btnAddPax">+ Пассажир</button>`);
  }
  el.paxBar.innerHTML = pills.join('');

  el.paxBar.querySelectorAll('[data-pax-idx]').forEach((btn) => {
    btn.addEventListener('click', async (ev) => {
      const delTarget = ev.target?.closest?.('[data-del-pax]');
      if (delTarget) {
        ev.stopPropagation();
        const delIdx = Number(delTarget.getAttribute('data-del-pax'));
        if (passengersState.length > 1) {
          passengersState.splice(delIdx, 1);
          passengerPassportFiles.splice(delIdx, 1);
          if (activePaxIndex >= passengersState.length) activePaxIndex = passengersState.length - 1;
          syncInputsFromActivePassenger();
          await persistPassengersState();
        }
        return;
      }
      const nextIdx = Number(btn.getAttribute('data-pax-idx'));
      if (nextIdx !== activePaxIndex) {
        await saveSessionProfile();
        activePaxIndex = nextIdx;
        syncInputsFromActivePassenger();
        await persistPassengersState();
      }
    });
  });

  const addBtn = el.paxBar.querySelector('#btnAddPax');
  addBtn?.addEventListener('click', async () => {
    if (passengersState.length >= MAX_PASSENGERS) return;
    await saveSessionProfile();
    const lead = passengersState[0] || {};
    // Inherit shared trip fields from Passenger #1, keep personal/passport fields blank
    const sharedCopy = {};
    for (const [k, v] of Object.entries(lead)) {
      if (!PAX_PERSONAL_KEYS.has(k)) sharedCopy[k] = v;
    }
    passengersState.push(sharedCopy);
    passengerPassportFiles.push(null);
    activePaxIndex = passengersState.length - 1;
    syncInputsFromActivePassenger();
    await persistPassengersState();
  });
}

let forceShowDropzone = false;
let forceShowPassportFields = false;

function updateStepReadyUI() {
  const cur = passengersState[activePaxIndex] || {};
  const hasPassport = Boolean(cur.surname || cur.givenNames || cur.passportNumber);
  const hasTrip = Boolean(cur.email || cur.phone || cur.arrivalDate || cur.hotelName || cur.flightNumber);

  if (el.step1Dot) el.step1Dot.classList.toggle('done', hasPassport);
  if (el.step2Dot) el.step2Dot.classList.toggle('done', hasTrip);
  if (el.tripReadyBadge) el.tripReadyBadge.classList.toggle('hidden', !hasTrip);

  if (el.passportReadyCard && el.passportDropWrap) {
    if (hasPassport && !forceShowDropzone) {
      el.passportReadyCard.classList.remove('hidden');
      el.passportDropWrap.classList.add('hidden');
      if (el.btnManualPassport) el.btnManualPassport.classList.add('hidden');
      const alpha2 = ISO3_TO_ALPHA2[String(cur.nationality || cur.issuingCountry || '').toUpperCase()] || '';
      if (el.paxNatFlag) el.paxNatFlag.src = getFlagPath(alpha2);
      if (el.paxReadyName) el.paxReadyName.textContent = [cur.surname, cur.givenNames].filter(Boolean).join(' ') || 'Паспорт загружен';
      const metaParts = [
        cur.passportNumber ? `№ ${cur.passportNumber}` : '',
        cur.birthDate ? `ДР ${cur.birthDate}` : '',
        cur.expiryDate ? `до ${cur.expiryDate}` : '',
      ].filter(Boolean);
      if (el.paxReadyMeta) el.paxReadyMeta.textContent = metaParts.join(' • ') || 'Данные готовы к заполнению';
    } else {
      el.passportReadyCard.classList.add('hidden');
      el.passportDropWrap.classList.remove('hidden');
      if (el.btnManualPassport) el.btnManualPassport.classList.remove('hidden');
    }
  }
  if (el.passportFieldsWrap) {
    el.passportFieldsWrap.classList.toggle('hidden', !forceShowPassportFields);
  }
}

el.btnTogglePaxEdit?.addEventListener('click', () => {
  forceShowPassportFields = !forceShowPassportFields;
  if (el.btnTogglePaxEdit) el.btnTogglePaxEdit.textContent = forceShowPassportFields ? 'Скрыть поля' : 'Изменить поля';
  updateStepReadyUI();
});

el.btnReplacePassport?.addEventListener('click', () => {
  forceShowDropzone = true;
  updateStepReadyUI();
});

el.btnManualPassport?.addEventListener('click', () => {
  forceShowPassportFields = !forceShowPassportFields;
  updateStepReadyUI();
});

function syncInputsFromActivePassenger() {
  const cur = passengersState[activePaxIndex] || {};
  for (const input of profileInputs) {
    const key = input.dataset.key;
    if (input.type === 'checkbox') {
      input.checked = Boolean(cur[key]);
    } else {
      const val = cur[key] || DEFAULT_PROFILE_SELECTS[key] || '';
      input.value = val;
    }
  }
  const f = passengerPassportFiles[activePaxIndex];
  if (f?.dataUrl) {
    lastLoadedImageDataUrl = f.dataUrl;
    lastLoadedImageName = f.name || 'passport-cropped-clean.jpg';
  }
  forceShowDropzone = false;
  renderPassengerBar();
  updateStepReadyUI();
  updateDepartureFlag();
}

async function persistPassengersState({ includeFiles = false } = {}) {
  const activeProfile = passengersState[activePaxIndex] || {};
  const payload = {
    [STORAGE_KEY]: activeProfile,
    [STORAGE_PAX_KEY]: { passengers: passengersState, activeIndex: activePaxIndex },
  };
  if (includeFiles) {
    const filesPayload = {};
    if (lastLoadedImageDataUrl && lastLoadedImageDataUrl.length < 1800000) {
      filesPayload.passportDataUrl = lastLoadedImageDataUrl;
      filesPayload.passportFileName = lastLoadedImageName;
    }
    if (lastBookingDocDataUrl && lastBookingDocDataUrl.length < 1800000) {
      filesPayload.bookingDataUrl = lastBookingDocDataUrl;
      filesPayload.bookingFileName = lastBookingDocName;
    }
    payload[STORAGE_FILES_KEY] = filesPayload;
  }
  await chrome.storage.session.set(payload);
  try { chrome.runtime.sendMessage({ type: 'BP_NOTIFY_PROFILE_UPDATED' }); } catch {}
  renderPassengerBar();
  updateStepReadyUI();
}

async function loadSessionProfile() {
  const res = await chrome.storage.session.get([STORAGE_KEY, STORAGE_PAX_KEY, STORAGE_FILES_KEY, STORAGE_PORTAL_KEY, STORAGE_CONFIG_KEY]);
  const savedPax = res[STORAGE_PAX_KEY];
  if (savedPax && Array.isArray(savedPax.passengers) && savedPax.passengers.length > 0) {
    passengersState = savedPax.passengers.slice(0, MAX_PASSENGERS);
    activePaxIndex = Math.min(savedPax.activeIndex || 0, passengersState.length - 1);
  } else {
    passengersState = [res[STORAGE_KEY] || {}];
    activePaxIndex = 0;
  }
  const savedFiles = res[STORAGE_FILES_KEY] || {};
  if (savedFiles.passportDataUrl) {
    lastLoadedImageDataUrl = savedFiles.passportDataUrl;
    lastLoadedImageName = savedFiles.passportFileName || 'passport-cropped-clean.jpg';
  }
  if (savedFiles.bookingDataUrl) {
    lastBookingDocDataUrl = savedFiles.bookingDataUrl;
    lastBookingDocName = savedFiles.bookingFileName || 'booking-confirmation.pdf';
  }
  passengerPassportFiles = passengersState.map((_, idx) => (
    idx === activePaxIndex && lastLoadedImageDataUrl
      ? { dataUrl: lastLoadedImageDataUrl, name: lastLoadedImageName }
      : (passengerPassportFiles[idx] || null)
  ));
  if (res[STORAGE_PORTAL_KEY] && el.selDestPortal) {
    savedPortalIdPref = res[STORAGE_PORTAL_KEY];
    if ([...el.selDestPortal.options].some((o) => o.value === savedPortalIdPref)) {
      el.selDestPortal.value = savedPortalIdPref;
    }
  }
  const cfg = res[STORAGE_CONFIG_KEY];
  if (cfg) {
    if (cfg.engine && el.mapperEngine) el.mapperEngine.value = cfg.engine;
    if (cfg.proxyUrl && el.proxyApiUrl) el.proxyApiUrl.value = cfg.proxyUrl;
    if (cfg.apiKey && el.geminiApiKey) el.geminiApiKey.value = cfg.apiKey;
  }
  syncInputsFromActivePassenger();
  return passengersState[activePaxIndex] || {};
}

async function saveSessionProfile(partial = null, { includeFiles = false } = {}) {
  const profile = {};
  for (const input of profileInputs) {
    if (input.type === 'checkbox') {
      profile[input.dataset.key] = Boolean(input.checked);
    } else {
      profile[input.dataset.key] = input.value.trim();
    }
  }
  if (partial) {
    Object.assign(profile, partial);
    for (const input of profileInputs) {
      if (partial[input.dataset.key] !== undefined) {
        if (input.type === 'checkbox') input.checked = Boolean(partial[input.dataset.key]);
        else input.value = partial[input.dataset.key];
      }
    }
  }
  if (!profile.departureCountry) profile.departureCountry = 'RUS';
  if (!profile.visaDuration) profile.visaDuration = '30 days';
  profile.fullName = [profile.givenNames, profile.surname].filter(Boolean).join(' ');
  passengersState[activePaxIndex] = profile;

  // Propagate shared trip fields (flight, hotel, dates) to all passengers
  for (let i = 0; i < passengersState.length; i++) {
    if (i === activePaxIndex) continue;
    for (const [k, v] of Object.entries(profile)) {
      if (!PAX_PERSONAL_KEYS.has(k) && k !== 'email' && k !== 'phone') {
        passengersState[i][k] = v;
      }
    }
  }
  if (lastLoadedImageDataUrl) {
    passengerPassportFiles[activePaxIndex] = { dataUrl: lastLoadedImageDataUrl, name: lastLoadedImageName };
  }

  await persistPassengersState({ includeFiles });
  if (typeof renderPortalInfo === 'function') renderPortalInfo();
  return profile;
}

let inputSaveTimer = null;
for (const input of profileInputs) {
  input.addEventListener('input', () => {
    clearTimeout(inputSaveTimer);
    inputSaveTimer = setTimeout(() => saveSessionProfile(), 240);
  });
  input.addEventListener('change', () => {
    clearTimeout(inputSaveTimer);
    saveSessionProfile();
  });
}

el.btnClearSession.addEventListener('click', async () => {
  ocrRunToken++; // Immediately cancel any in-flight OCR pass
  clearTimeout(inputSaveTimer);
  await chrome.storage.session.remove([STORAGE_KEY, STORAGE_PAX_KEY, STORAGE_FILES_KEY]);
  passengersState = [{ ...DEFAULT_PROFILE_SELECTS }];
  activePaxIndex = 0;
  passengerPassportFiles = [null];
  forceShowDropzone = false;
  forceShowPassportFields = false;
  if (el.btnTogglePaxEdit) el.btnTogglePaxEdit.textContent = 'Изменить поля';
  for (const input of profileInputs) {
    if (input.type === 'checkbox') input.checked = false;
    else input.value = DEFAULT_PROFILE_SELECTS[input.dataset.key] || '';
  }
  lastLoadedImageCanvas = null;
  lastLoadedImageDataUrl = null;
  lastBookingDocDataUrl = null;
  el.btnRotate.classList.add('hidden');
  el.alignedCardWrap.classList.add('hidden');
  el.ocrProgressBox.classList.add('hidden');
  el.ocrProgressBar.style.width = '0%';
  el.ocrStatusText.textContent = '';
  el.ocrEngineBadge.classList.add('hidden');
  el.ocrEngineBadge.textContent = '';
  el.btnSpecimen.disabled = false;
  el.btnRotate.disabled = false;
  renderPassengerBar();
  updateStepReadyUI();
  updateDepartureFlag();
  try { chrome.runtime.sendMessage({ type: 'BP_NOTIFY_PROFILE_UPDATED' }); } catch {}
  el.mrzPreviewWrap.classList.add('hidden');
  el.grabHotelStatus.classList.add('hidden');
  el.fillResultBox.classList.add('hidden');
  el.payloadInspectDetails.classList.add('hidden');
});

function saveMapperConfig() {
  chrome.storage.session.set({
    [STORAGE_CONFIG_KEY]: {
      engine: el.mapperEngine?.value || 'backpack-proxy',
      proxyUrl: (el.proxyApiUrl?.value || '').trim() || DEFAULT_BACKPACK_PROXY_URL,
      apiKey: (el.geminiApiKey?.value || '').trim(),
    },
  }).catch(() => {});
}

el.mapperEngine.addEventListener('change', () => {
  const isDirectLlm = el.mapperEngine.value === 'gemini' || el.mapperEngine.value === 'deepseek';
  const isProxy = el.mapperEngine.value === 'backpack-proxy';
  el.geminiKeyWrap.classList.toggle('hidden', !isDirectLlm);
  el.proxyUrlWrap?.classList.toggle('hidden', !isProxy);
  const lbl = document.getElementById('llmKeyLabel');
  if (lbl) {
    lbl.textContent = 'API-ключ (хранится только в памяти текущей сессии)';
  }
  saveMapperConfig();
});
el.proxyApiUrl?.addEventListener('change', saveMapperConfig);
el.geminiApiKey?.addEventListener('change', saveMapperConfig);

// ---------------- Local Neural + WASM OCR (100% offline in extension) ----------------

/**
 * Compresses a passport scan canvas to a clean JPEG under maxKb (default 280 KB)
 * so strict e-visa portals (300 KB / 500 KB upload limits) accept it automatically.
 */
function compressPassportCanvasToDataUrl(canvas, maxKb = 280) {
  const maxSide = 1400;
  let work = canvas;
  const longest = Math.max(canvas.width, canvas.height);
  if (longest > maxSide) {
    const scale = maxSide / longest;
    work = document.createElement('canvas');
    work.width = Math.round(canvas.width * scale);
    work.height = Math.round(canvas.height * scale);
    work.getContext('2d').drawImage(canvas, 0, 0, work.width, work.height);
  }
  for (const q of [0.86, 0.74, 0.62, 0.5]) {
    const url = work.toDataURL('image/jpeg', q);
    const approxKb = Math.round((url.length * 0.75) / 1024);
    if (approxKb <= maxKb || q === 0.5) {
      return { dataUrl: url, kb: approxKb };
    }
  }
  const fallback = work.toDataURL('image/jpeg', 0.5);
  return { dataUrl: fallback, kb: Math.round((fallback.length * 0.75) / 1024) };
}

function ddmmToIso(ddmm) {
  const m = String(ddmm || '').match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : ddmm || '';
}

async function loadTesseractLangArg(code) {
  const baseUrl = chrome.runtime.getURL(`vendor/lang-data/${code}.traineddata`);
  try {
    const r = await fetch(baseUrl);
    if (r.ok) return code;
  } catch {}
  const jr = await fetch(`${baseUrl}.json`);
  if (!jr.ok) return code;
  const { b64 } = await jr.json();
  const bin = atob(b64);
  const data = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
  return [{ code, data }];
}

async function getOcrbWorker() {
  if (ocrbWorker) return ocrbWorker;
  if (typeof window.Tesseract === 'undefined') {
    throw new Error('Модуль чтения паспорта не загружен');
  }
  el.ocrStatusText.textContent = currentUiLang === 'ru' ? 'Подготавливаем чтение паспорта...' : 'Preparing local passport reader...';
  const langArg = await loadTesseractLangArg('ocrb');
  ocrbWorker = await window.Tesseract.createWorker(langArg, 1, {
    workerPath: chrome.runtime.getURL('vendor/worker.min.js'),
    corePath: chrome.runtime.getURL('vendor/tesseract-core-simd-lstm.wasm.js'),
    langPath: chrome.runtime.getURL('vendor/lang-data'),
    gzip: false,
    workerBlobURL: false,
    cacheMethod: 'none',
  });
  await ocrbWorker.setParameters({
    tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<',
    tessedit_pageseg_mode: '6',
  });
  el.ocrEngineBadge.textContent = '';
  el.ocrEngineBadge.className = 'badge hidden';
  return ocrbWorker;
}

async function getEngWorker() {
  if (engWorker) return engWorker;
  if (typeof window.Tesseract === 'undefined') return null;
  const langArg = await loadTesseractLangArg('eng');
  engWorker = await window.Tesseract.createWorker(langArg, 1, {
    workerPath: chrome.runtime.getURL('vendor/worker.min.js'),
    corePath: chrome.runtime.getURL('vendor/tesseract-core-simd-lstm.wasm.js'),
    langPath: chrome.runtime.getURL('vendor/lang-data'),
    gzip: false,
    workerBlobURL: false,
    cacheMethod: 'none',
  });
  await engWorker.setParameters({ tessedit_pageseg_mode: '6' });
  return engWorker;
}

function renderMrzChecks(parsed) {
  el.mrzChecks.innerHTML = '';
  if (!parsed?.checks) {
    const span = document.createElement('span');
    span.className = 'badge err';
    span.textContent = parsed?.error || 'MRZ не найден';
    el.mrzChecks.appendChild(span);
    return;
  }

  const items = [
    ['Passport CD', parsed.checks.passportNumber],
    ['DOB CD', parsed.checks.birthDate],
    ['Expiry CD', parsed.checks.expiryDate],
    ['Composite CD', parsed.checks.composite],
  ];
  for (const [label, ok] of items) {
    const span = document.createElement('span');
    span.className = `badge ${ok ? '' : 'err'}`;
    span.textContent = `${label}: ${ok ? 'OK' : 'FAIL'}`;
    el.mrzChecks.appendChild(span);
  }
}

async function runLocalPassportOcr(sourceCanvasOrImg, extraDemoFields = null) {
  const myToken = ++ocrRunToken;
  const isStale = () => myToken !== ocrRunToken;

  const isRu = currentUiLang === 'ru';
  el.ocrProgressBox.classList.remove('hidden');
  el.ocrProgressBar.style.width = '12%';
  el.ocrStatusText.textContent = isRu ? 'Читаем паспорт...' : 'Scanning passport locally...';
  el.btnSpecimen.disabled = true;
  el.btnRotate.disabled = true;

  const t0 = performance.now();
  try {
    lastLoadedImageCanvas = imageToCanvas(sourceCanvasOrImg);
    el.btnRotate.classList.remove('hidden');

    const mode = el.ocrEngineMode?.value || 'hybrid';
    const useDocAligner = el.chkAutoAlign ? el.chkAutoAlign.checked : true;

    const applyPassportScanCanvas = (docAlignerInfo, orientedCanvas) => {
      const cleanCanvas = docAlignerInfo?.used && docAlignerInfo.flattenedCanvas
        ? docAlignerInfo.flattenedCanvas
        : (orientedCanvas || lastLoadedImageCanvas);
      const compressed = compressPassportCanvasToDataUrl(cleanCanvas, 280);
      lastLoadedImageDataUrl = compressed.dataUrl;
      lastLoadedImageName = docAlignerInfo?.used ? 'passport-cropped-clean.jpg' : 'passport-scan.jpg';

      if (docAlignerInfo?.used && docAlignerInfo.flattenedCanvas) {
        el.alignedCardWrap.classList.remove('hidden');
        el.alignedCardCanvas.width = docAlignerInfo.flattenedCanvas.width;
        el.alignedCardCanvas.height = docAlignerInfo.flattenedCanvas.height;
        el.alignedCardCanvas.getContext('2d').drawImage(docAlignerInfo.flattenedCanvas, 0, 0);
        el.alignedCardLabel.textContent = `Скан выровнен и готов для загрузки (${compressed.kb} КБ):`;
      } else {
        el.alignedCardWrap.classList.add('hidden');
      }
    };

    const out = await recognizePassportMultiStrategy(lastLoadedImageCanvas, {
      getOcrbWorker,
      getEngWorker,
      vendorPaddleBaseUrl: chrome.runtime.getURL('vendor/paddle/'),
      vendorDocAlignerBaseUrl: chrome.runtime.getURL('vendor/docaligner/'),
      useDocAligner,
      mode,
      includeViz: true,
      shouldCancel: isStale,
      onProgress: (msg, pct) => {
        if (isStale()) return;
        el.ocrStatusText.textContent = isRu ? msg : 'Reading passport locally...';
        if (typeof pct === 'number') el.ocrProgressBar.style.width = `${Math.min(96, Math.max(10, pct))}%`;
      },
      onMrzReady: async ({ parsed, docAlignerInfo, orientedCanvas }) => {
        if (isStale() || !parsed?.ok || !parsed.fields) return;
        applyPassportScanCanvas(docAlignerInfo, orientedCanvas);
        forceShowDropzone = false;
        await saveSessionProfile({ ...(extraDemoFields || {}), ...parsed.fields }, { includeFiles: true });
        el.ocrEngineBadge.textContent = t(currentUiLang, 'ovFilled');
        el.ocrEngineBadge.className = 'badge';
        el.ocrProgressBar.style.width = '84%';
      },
    });

    if (isStale() || out?.cancelled) return;

    applyPassportScanCanvas(out.docAlignerInfo, out.orientedCanvas);

    if (out.mrzCanvas) {
      el.mrzCropCanvas.width = out.mrzCanvas.width;
      el.mrzCropCanvas.height = out.mrzCanvas.height;
      el.mrzCropCanvas.getContext('2d').drawImage(out.mrzCanvas, 0, 0);
    }
    el.mrzPreviewWrap.classList.remove('hidden');
    el.mrzRawOut.textContent = [out.mrzRaw, out.vizRaw ? `\n--- Данные страницы ---\n${out.vizRaw}` : ''].filter(Boolean).join('\n') || '(пустой вывод)';
    renderMrzChecks(out.parsed);

    const elapsedSec = ((performance.now() - t0) / 1000).toFixed(1);
    if (out.parsed?.ok && out.parsed.fields) {
      const updates = {
        ...(extraDemoFields || {}),
        ...out.parsed.fields,
      };
      if (out.vizExtras?.issueDate) updates.issueDate = ddmmToIso(out.vizExtras.issueDate);
      if (out.vizExtras?.birthPlace) updates.birthPlace = out.vizExtras.birthPlace;
      forceShowDropzone = false;
      await saveSessionProfile(updates, { includeFiles: true });

      const rfWarn = out.parsed.fields.isInternalRf
        ? (isRu ? ' Внимание: это внутренний паспорт РФ, для визы нужен загранпаспорт!' : ' Warning: Russian domestic passport detected — use an international passport!')
        : '';
      el.ocrStatusText.textContent = isRu
        ? `Паспорт распознан за ${elapsedSec} с.${rfWarn}`
        : `Passport scanned in ${elapsedSec}s.${rfWarn}`;
      el.ocrEngineBadge.textContent = t(currentUiLang, 'ovFilled');
      el.ocrEngineBadge.className = 'badge';
    } else {
      el.ocrStatusText.textContent = isRu
        ? `Не удалось прочитать паспорт за ${elapsedSec} с — попробуйте повернуть фото на 90° или загрузить снимок почетче.`
        : `Could not read passport in ${elapsedSec}s — try rotating 90° or uploading a sharper photo.`;
      el.ocrEngineBadge.textContent = isRu ? 'Проверьте фото' : 'Check photo';
      el.ocrEngineBadge.className = 'badge warn';
      forceShowPassportFields = true;
      updateStepReadyUI();
    }
    el.ocrProgressBar.style.width = '100%';

    if (out.parsed?.ok && el.chkAutoFillAfterScan?.checked && !isStale()) {
      await fillActiveStep({ silentIfEmpty: true });
    }
  } catch (err) {
    if (isStale()) return;
    console.error(err);
    el.ocrStatusText.textContent = `Не удалось прочитать фото: ${err.message}`;
    el.ocrEngineBadge.textContent = 'Ошибка';
    el.ocrEngineBadge.className = 'badge err';
  } finally {
    if (!isStale()) {
      el.btnSpecimen.disabled = false;
      el.btnRotate.disabled = false;
    }
  }
}

function loadImageFileAndScan(file) {
  if (!file) return;
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    el.ocrProgressBox.classList.remove('hidden');
    el.ocrProgressBar.style.width = '0%';
    el.ocrStatusText.textContent = 'Для паспорта нужно фото (JPG/PNG). PDF билета или отеля загрузите в шаге 2 ниже.';
    el.ocrEngineBadge.textContent = 'Нужно фото';
    el.ocrEngineBadge.className = 'badge warn';
    return;
  }
  if (!file.type.startsWith('image/')) {
    el.ocrProgressBox.classList.remove('hidden');
    el.ocrProgressBar.style.width = '0%';
    el.ocrStatusText.textContent = 'Поддерживаются изображения JPG, PNG или WebP.';
    return;
  }
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = async () => {
    URL.revokeObjectURL(url);
    await runLocalPassportOcr(img);
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    el.ocrProgressBox.classList.remove('hidden');
    el.ocrProgressBar.style.width = '0%';
    el.ocrStatusText.textContent = 'Не удалось открыть файл изображения. Попробуйте сохранить фото в JPG или PNG.';
    el.ocrEngineBadge.textContent = 'Ошибка';
    el.ocrEngineBadge.className = 'badge err';
  };
  img.src = url;
}

el.passportFile.addEventListener('change', (ev) => {
  loadImageFileAndScan(ev.target.files?.[0]);
  ev.target.value = '';
});

el.dropzone.addEventListener('dragover', (ev) => {
  ev.preventDefault();
  el.dropzone.style.borderColor = '#2563eb';
  el.dropzone.style.background = '#eff6ff';
});
el.dropzone.addEventListener('dragleave', () => {
  el.dropzone.style.borderColor = '';
  el.dropzone.style.background = '';
});
el.dropzone.addEventListener('drop', (ev) => {
  ev.preventDefault();
  el.dropzone.style.borderColor = '';
  el.dropzone.style.background = '';
  loadImageFileAndScan(ev.dataTransfer?.files?.[0]);
});

window.addEventListener('paste', (ev) => {
  const items = ev.clipboardData?.items || [];
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      loadImageFileAndScan(item.getAsFile());
      break;
    }
  }
});

el.btnRotate.addEventListener('click', async () => {
  if (!lastLoadedImageCanvas) return;
  const rotated = rotateCanvas(lastLoadedImageCanvas, 90);
  await runLocalPassportOcr(rotated);
});

const EXTRA_SPECIMEN_PASSENGERS = [
  null,
  {
    surname: 'IVANOVA',
    givenNames: 'MARIA',
    passportNumber: '769876543',
    nationality: 'RUS',
    issuingCountry: 'RUS',
    sex: 'F',
    birthDate: '1990-08-22',
    expiryDate: '2033-05-15',
    issueDate: '2023-05-15',
    birthPlace: 'Moscow',
    birthCountry: 'RUS',
    email: 'maria.ivanova@example.test',
    phone: '+7 999 765 4321',
  },
  {
    surname: 'IVANOV',
    givenNames: 'MAXIM',
    passportNumber: '765554433',
    nationality: 'RUS',
    issuingCountry: 'RUS',
    sex: 'M',
    birthDate: '2016-04-10',
    expiryDate: '2031-04-10',
    issueDate: '2021-04-10',
    birthPlace: 'Moscow',
    birthCountry: 'RUS',
  },
];

el.btnSpecimen.addEventListener('click', async () => {
  if (activePaxIndex >= 1 && EXTRA_SPECIMEN_PASSENGERS[activePaxIndex]) {
    await saveSessionProfile(EXTRA_SPECIMEN_PASSENGERS[activePaxIndex]);
    if (el.chkAutoFillAfterScan?.checked) {
      await fillActiveStep({ silentIfEmpty: true });
    }
    return;
  }
  const canvas = generateSpecimenPassportCanvas();
  await runLocalPassportOcr(canvas, {
    issueDate: '2021-04-15',
    birthPlace: 'Utopia City',
    email: 'anna.eriksson@example.test',
    phone: '+1 555 010 9988',
    arrivalDate: '2026-12-20',
    departureDate: '2026-12-30',
    flightNumber: 'EK 372',
    airlineName: 'Emirates',
    purposeOfVisit: 'Tourism',
    destinationCity: 'New Utopia',
    hotelName: 'Grand Sandbox Hotel',
    hotelPhone: '+66 2 555 0199',
    hotelAddress: '100 Demo Ave, New Utopia',
    residenceAddress: '42 Sample Street, Utopia City',
    occupation: 'Software Engineer',
  });
});

// ---------------- Local PDF Booking & 40-Format Flight Parser ----------------

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function applyParsedBookingToSession(parsed, elapsedMs = null) {
  const updates = {};
  if (parsed.email) updates.email = parsed.email;
  if (parsed.phone) updates.phone = parsed.phone;
  if (parsed.occupation) updates.occupation = parsed.occupation;
  if (parsed.homeAddress) updates.residenceAddress = parsed.homeAddress;
  if (parsed.arrivalDate) updates.arrivalDate = parsed.arrivalDate;
  if (parsed.departureDate) updates.departureDate = parsed.departureDate;
  if (parsed.flightNumber) updates.flightNumber = parsed.flightNumber;
  if (parsed.airlineName) updates.airlineName = parsed.airlineName;
  if (parsed.destinationCity || parsed.arrivalAirport) {
    updates.destinationCity = parsed.arrivalAirport || parsed.destinationCity;
  }
  if (parsed.departureCity) {
    updates.departureCity = parsed.departureCity;
  }
  if (parsed.destinationCountry) {
    const matchedPortal = mergedPortalsList.find((p) => p.countryIso2 === parsed.destinationCountry)
      || PORTALS_CATALOG.find((p) => p.countryIso2 === parsed.destinationCountry);
    if (matchedPortal && el.selDestPortal) {
      el.selDestPortal.value = matchedPortal.id;
      saveSelectedPortalPref(matchedPortal.id);
      renderPortalInfo();
    }
  }
  if (parsed.purpose) updates.purposeOfVisit = parsed.purpose;
  if (parsed.hotelName) updates.hotelName = parsed.hotelName;
  if (parsed.hotelAddress) updates.hotelAddress = parsed.hotelAddress;
  if (parsed.hotelPhone) updates.hotelPhone = parsed.hotelPhone;

  el.grabHotelStatus.classList.remove('hidden');
  if (Object.keys(updates).length === 0) {
    el.grabHotelStatus.textContent = 'Не удалось найти даты, рейс или отель в этом тексте. Попробуйте вставить письмо брони целиком или загрузить PDF.';
    return;
  }

  await saveSessionProfile(updates, { includeFiles: true });

  const bits = [];
  if (parsed.routeSummary) bits.push(`Маршрут: ${parsed.routeSummary}`);
  if (parsed.hotelName) bits.push(`Отель: ${parsed.hotelName}`);
  if (parsed.hotelPhone) bits.push(`Тел: ${parsed.hotelPhone}`);
  if (parsed.bookingRef) bits.push(`Бронь #${parsed.bookingRef}`);
  const warnOneWay = parsed.docKind?.startsWith('flight') && !parsed.isRoundTrip
    ? ' (Билет в одну сторону — проверьте, нужен ли обратный билет для этой страны)'
    : '';
  el.grabHotelStatus.textContent = `Данные подставлены: ${bits.join(' • ') || 'поля поездки обновлены'}${warnOneWay}`;
}

async function handleBookingFileUpload(file) {
  if (!file) return;
  el.grabHotelStatus.classList.remove('hidden');
  el.grabHotelStatus.textContent = 'Читаем файл брони в браузере...';
  const t0 = performance.now();
  try {
    let rawText = '';
    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      rawText = await extractTextFromPdfFile(file, chrome.runtime.getURL('vendor/pdfjs/'));
      // Fallback for scanned / image-only PDFs (0 embedded text layer): render page 1 to canvas & OCR locally!
      if (rawText.trim().length < 25) {
        el.grabHotelStatus.textContent = 'PDF без текстового слоя — распознаём страницу как изображение...';
        const pdfCanvas = await renderPdfPageToCanvas(file, chrome.runtime.getURL('vendor/pdfjs/'), 1, 1400);
        const pRes = await runPaddleOnCanvas(pdfCanvas, chrome.runtime.getURL('vendor/paddle/'), (m) => {
          el.grabHotelStatus.textContent = m;
        });
        rawText = pRes.rawText || '';
      }
      lastBookingDocDataUrl = await fileToDataUrl(file);
      lastBookingDocName = file.name;
    } else if (file.type.startsWith('image/')) {
      const url = URL.createObjectURL(file);
      const img = await new Promise((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = rej;
        i.src = url;
      });
      URL.revokeObjectURL(url);
      const pRes = await runPaddleOnCanvas(imageToCanvas(img), chrome.runtime.getURL('vendor/paddle/'), (m) => {
        el.grabHotelStatus.textContent = m;
      });
      rawText = pRes.rawText;
      lastBookingDocDataUrl = await fileToDataUrl(file);
      lastBookingDocName = file.name;
    } else {
      el.grabHotelStatus.textContent = 'Поддерживаются файлы PDF, JPG или PNG.';
      return;
    }
    const parsed = await parseBookingOrTicketText(rawText);
    await applyParsedBookingToSession(parsed, Math.round(performance.now() - t0));
  } catch (err) {
    console.error(err);
    el.grabHotelStatus.textContent = `Не удалось прочитать файл: ${err.message}`;
  }
}

el.bookingFileInput?.addEventListener('change', (ev) => {
  handleBookingFileUpload(ev.target.files?.[0]);
  ev.target.value = '';
});
el.bookingDropzone?.addEventListener('dragover', (ev) => {
  ev.preventDefault();
  el.bookingDropzone.style.borderColor = '#2563eb';
});
el.bookingDropzone?.addEventListener('dragleave', () => {
  el.bookingDropzone.style.borderColor = '';
});
el.bookingDropzone?.addEventListener('drop', (ev) => {
  ev.preventDefault();
  el.bookingDropzone.style.borderColor = '';
  handleBookingFileUpload(ev.dataTransfer?.files?.[0]);
});
el.btnParseBookingText?.addEventListener('click', async () => {
  const txt = (el.bookingQuickText?.value || '').trim();
  if (!txt) {
    el.grabHotelStatus.classList.remove('hidden');
    el.grabHotelStatus.textContent = 'Вставьте ссылку на отель или текст письма с бронью.';
    return;
  }
  const t0 = performance.now();
  const parsed = await parseBookingOrTicketText(txt);
  await applyParsedBookingToSession(parsed, Math.round(performance.now() - t0));
});

// ---------------- Fill Orchestrator ----------------

async function runSingleFillPass(tabId, profile, engine, apiKey, tabUrl = '') {
  const [{ result: anonymizedFields }] = await chrome.scripting.executeScript({
    target: { tabId },
    func: inspectVisibleFormFieldsInPage,
  });

  if (!anonymizedFields || anonymizedFields.length === 0) {
    return { empty: true };
  }

  let portalHost = 'unknown.gov';
  try { if (tabUrl) portalHost = new URL(tabUrl).hostname; } catch {}

  const fieldById = new Map(anonymizedFields.map((f) => [f.fieldId, f]));
  let mapResult;
  if (engine === 'backpack-proxy') {
    const proxyUrl = (el.proxyApiUrl?.value || '').trim() || DEFAULT_BACKPACK_PROXY_URL;
    try {
      mapResult = await mapFieldsWithBackpackProxy(anonymizedFields, portalHost, proxyUrl, anonymizedFields[0]?.pageLang || '', profile);
    } catch (proxyErr) {
      const fallback = mapFieldsLocal(anonymizedFields);
      mapResult = {
        ...fallback,
        engine: `local-heuristic (proxy fallback: ${proxyErr.message.slice(0, 70)})`,
      };
    }
  } else if (engine === 'deepseek') {
    mapResult = await mapFieldsWithDeepSeek(anonymizedFields, apiKey);
  } else if (engine === 'gemini') {
    mapResult = await mapFieldsWithGemini(anonymizedFields, apiKey);
  } else {
    mapResult = mapFieldsLocal(anonymizedFields);
  }

  const distinctPaxGroups = new Set(anonymizedFields.map((f) => f.passengerGroup).filter(Boolean));
  const nonReenterSurnameCount = mapResult.mappings.filter((m) => {
    if (!['surname', 'firstName', 'passportNumber'].includes(m.profileKey)) return false;
    const f = fieldById.get(m.fieldId);
    return !/(?:re[\s_-]?enter|reenter|confirm|repeat|повтор|_re\b)/i.test(`${f?.label || ''} ${f?.name || ''} ${f?.id || ''}`);
  }).reduce((acc, m) => {
    acc[m.profileKey] = (acc[m.profileKey] || 0) + 1;
    return acc;
  }, {});
  const isMultiPaxForm = distinctPaxGroups.size > 1 || Object.values(nonReenterSurnameCount).some((c) => c > 1);
  const profilesForPlan = isMultiPaxForm ? passengersState : [profile];

  const plan = buildFillPlan(anonymizedFields, mapResult, profilesForPlan, {
    passportDataUrl: lastLoadedImageDataUrl,
    passportFileName: lastLoadedImageName,
    bookingDataUrl: lastBookingDocDataUrl,
    bookingFileName: lastBookingDocName,
    passengers: passengerPassportFiles.map((f) => f ? { passportDataUrl: f.dataUrl, passportFileName: f.name } : null),
  });

  const [{ result: stats }] = await chrome.scripting.executeScript({
    target: { tabId },
    func: applyFillPlanInPage,
    args: [plan, { autoFlipDangerYes: Boolean(profile.confirmNoSecurityOrHealthRisks) }],
  });

  const filledByPax = new Map();
  for (const item of plan) {
    if (item.status === 'fill' && stats?.fieldOutcomes?.[item.fieldId] === 'filled') {
      const idx = item.passengerIndex || 0;
      filledByPax.set(idx, (filledByPax.get(idx) || 0) + 1);
    }
  }

  const diagnostic = mapResult.mappings.map((m) => {
    const f = fieldById.get(m.fieldId);
    const planItem = plan.find((p) => p.fieldId === m.fieldId);
    return {
      id: m.fieldId,
      pax: planItem?.passengerIndex !== undefined ? planItem.passengerIndex + 1 : undefined,
      type: f?.type,
      label: f?.label || '(ПУСТО)',
      ph: f?.placeholder || '',
      mappedTo: m.profileKey ? `${m.profileKey}${m.datePart ? `.${m.datePart}` : ''}` : null,
      outcome: stats?.fieldOutcomes?.[m.fieldId] || '?',
      dom: f?.domHint || '',
    };
  });

  return {
    empty: false,
    totalFields: anonymizedFields.length,
    engine: mapResult.engine,
    outboundPayload: mapResult.outboundPayload,
    diagnostic,
    stats,
    isMultiPaxForm,
    filledByPax: Object.fromEntries(filledByPax.entries()),
  };
}

async function getTargetWebTab() {
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (active?.id && (!active.url || !active.url.startsWith('chrome-extension://'))) {
    return active;
  }
  const webTabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
  return webTabs.find((t) => t.active) || webTabs[webTabs.length - 1] || active;
}

async function ensureTabPermission(tab) {
  if (!tab?.url) return;
  try {
    const u = new URL(tab.url);
    if (u.protocol === 'https:') {
      const originPattern = `${u.origin}/*`;
      const has = await chrome.permissions.contains({ origins: [originPattern] });
      if (!has) {
        const granted = await chrome.permissions.request({ origins: [originPattern] });
        if (!granted) {
          throw new Error(`Нет доступа к ${u.origin}. Разрешите доступ к вкладке, чтобы заполнить форму.`);
        }
      }
    }
  } catch (e) {
    if (e.message?.startsWith('Нет доступа')) throw e;
  }
}

const STORAGE_DISCLAIMER_KEY = 'bp_disclaimer_accepted_v1';
let disclaimerAccepted = false;

function updateDisclaimerVisualState(accepted, highlightError = false) {
  disclaimerAccepted = Boolean(accepted);
  if (el.chkAcceptDisclaimer) el.chkAcceptDisclaimer.checked = disclaimerAccepted;
  if (el.disclaimerConsentBox) {
    if (highlightError && !disclaimerAccepted) {
      el.disclaimerConsentBox.style.background = '#fef2f2';
      el.disclaimerConsentBox.style.borderColor = '#dc2626';
      el.disclaimerConsentBox.style.color = '#7f1d1d';
    } else if (disclaimerAccepted) {
      el.disclaimerConsentBox.style.background = '#f0fdf4';
      el.disclaimerConsentBox.style.borderColor = '#86efac';
      el.disclaimerConsentBox.style.color = '#14532d';
    } else {
      el.disclaimerConsentBox.style.background = '#fffbeb';
      el.disclaimerConsentBox.style.borderColor = '#f59e0b';
      el.disclaimerConsentBox.style.color = '#78350f';
    }
  }
}

async function loadDisclaimerConsent() {
  try {
    const box = await chrome.storage.local.get(STORAGE_DISCLAIMER_KEY);
    updateDisclaimerVisualState(Boolean(box?.[STORAGE_DISCLAIMER_KEY]));
  } catch {
    updateDisclaimerVisualState(false);
  }
}

function ensureDisclaimerAcceptedOrWarn() {
  if (disclaimerAccepted && (!el.chkAcceptDisclaimer || el.chkAcceptDisclaimer.checked)) {
    return true;
  }
  updateDisclaimerVisualState(false, true);
  if (el.fillResultBox) {
    el.fillResultBox.classList.remove('hidden');
    el.fillResultBox.className = 'status-box warn';
    el.fillResultBox.textContent = t(currentUiLang, 'disclaimerNeedCheck');
  }
  try {
    el.disclaimerConsentBox?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.chkAcceptDisclaimer?.focus();
  } catch {}
  return false;
}

el.chkAcceptDisclaimer?.addEventListener('change', async () => {
  const checked = Boolean(el.chkAcceptDisclaimer.checked);
  updateDisclaimerVisualState(checked, false);
  try {
    await chrome.storage.local.set({
      [STORAGE_DISCLAIMER_KEY]: checked,
      bp_disclaimer_accepted_at: checked ? Date.now() : 0,
    });
    chrome.runtime.sendMessage({ type: 'BP_NOTIFY_PROFILE_UPDATED' }).catch(() => {});
  } catch {}
  if (checked && el.fillResultBox && !el.fillResultBox.classList.contains('hidden') && el.fillResultBox.classList.contains('warn')) {
    el.fillResultBox.classList.add('hidden');
  }
});

async function fillActiveStep({ silentIfEmpty = false } = {}) {
  if (!ensureDisclaimerAcceptedOrWarn()) return;
  el.btnFillStep.disabled = true;
  el.fillResultBox.classList.remove('hidden');
  el.fillResultBox.className = 'status-box';
  el.fillResultBox.textContent = 'Сканируем поля текущего шага (включая кастомные выпадашки)...';

  try {
    const profile = await saveSessionProfile();
    const hasAnyProfileData = Boolean(profile.passportNumber || profile.surname || profile.givenNames || profile.email || profile.flightNumber || profile.hotelName);
    if (!hasAnyProfileData && !silentIfEmpty) {
      el.fillResultBox.className = 'status-box warn';
      el.fillResultBox.textContent = 'Сначала загрузи фото паспорта или введи данные пассажира ниже.';
      return;
    }
    const engine = el.mapperEngine.value;
    const apiKey = el.geminiApiKey.value.trim();
    if ((engine === 'gemini' || engine === 'deepseek') && !apiKey) {
      throw new Error(`Укажите ${engine === 'deepseek' ? 'DeepSeek' : 'Gemini'} API Key или переключитесь на локальный офлайн-режим.`);
    }

    const tab = await getTargetWebTab();
    if (!tab?.id) throw new Error('Не найдена активная вкладка.');

    await ensureTabPermission(tab);

    let pass = await runSingleFillPass(tab.id, profile, engine, apiKey, tab.url || '');
    if (pass.empty) {
      if (silentIfEmpty) {
        el.fillResultBox.classList.add('hidden');
      } else {
        el.fillResultBox.className = 'status-box warn';
        el.fillResultBox.textContent = 'На активной странице не найдено видимых полей анкеты.';
      }
      return;
    }

    // Up to 3 cascade passes after 450ms when selects/comboboxes unlock dependent controls (preserve cumulative filledCount!)
    let bestFilled = pass.stats.filledCount || 0;
    let bestDanger = pass.stats.dangerousYesCount || 0;
    for (let cascade = 0; cascade < 2 && pass.stats.selectChanged; cascade++) {
      await new Promise((r) => setTimeout(r, 450));
      const nextPass = await runSingleFillPass(tab.id, profile, engine, apiKey, tab.url || '');
      if (nextPass.empty) break;
      pass = nextPass;
      bestFilled = Math.max(bestFilled, pass.stats.filledCount || 0);
      bestDanger = Math.max(bestDanger, pass.stats.dangerousYesCount || 0);
    }

    const { reviewCount, blockedCount } = pass.stats;
    const filledCount = bestFilled;
    const dangerousYesCount = bestDanger;
    el.fillResultBox.className = `status-box ${dangerousYesCount > 0 ? 'err' : filledCount > 0 ? 'ok' : 'warn'}`;
    const lines = [
      `<strong>Заполнено:</strong> ${filledCount} из ${pass.totalFields}`,
      `<strong>Проверить вручную (жёлтые):</strong> ${reviewCount}`,
      `<strong>Пропущено для безопасности (красные):</strong> ${blockedCount}`,
    ];
    if (pass.isMultiPaxForm && pass.filledByPax && Object.keys(pass.filledByPax).length > 0) {
      const paxSummary = Object.entries(pass.filledByPax)
        .map(([idxStr, cnt]) => {
          const i = Number(idxStr);
          const p = passengersState[i] || {};
          const who = escAttr(p.surname ? `${p.surname} ${p.givenNames || ''}`.trim() : `Пассажир #${i + 1}`);
          return `#${i + 1} (${who}): ${Number(cnt) || 0}`;
        })
        .join(' • ');
      lines.splice(1, 0, `<strong>Пассажиры:</strong> ${paxSummary}`);
    }
    if (dangerousYesCount > 0) {
      lines.unshift(`<div style="background:#fef2f2;border:1px solid #ef4444;color:#991b1b;padding:6px 8px;border-radius:6px;margin-bottom:6px;"><strong>ОПАСНАЯ ПОДСТАВА ПОРТАЛА:</strong> сайт по умолчанию отметил <strong>«Yes»</strong> в ${dangerousYesCount} вопросах о судимости/депортации! Обязательно проверь красные строки и переключи на <strong>No</strong> вручную, иначе будет отказ в визе.</div>`);
    }
    el.fillResultBox.innerHTML = lines.join('<br>');

    el.payloadInspectDetails.classList.remove('hidden');
    el.payloadInspectOut.textContent = pass.outboundPayload
      ? JSON.stringify(pass.outboundPayload, null, 2)
      : `Локальный режим (0 байт в сеть). Найденные поля DOM:\n${JSON.stringify(pass.diagnostic, null, 2)}`;
  } catch (err) {
    console.error(err);
    el.fillResultBox.className = 'status-box err';
    el.fillResultBox.textContent = `Ошибка: ${err.message}`;
  } finally {
    el.btnFillStep.disabled = false;
  }
}

el.btnFillStep.addEventListener('click', () => fillActiveStep());

el.btnCopyDebug?.addEventListener('click', async () => {
  const txt = el.payloadInspectOut?.textContent || '';
  if (!txt) return;
  try {
    await navigator.clipboard.writeText(txt);
    const prev = el.btnCopyDebug.textContent;
    el.btnCopyDebug.textContent = 'Скопировано в буфер!';
    setTimeout(() => { el.btnCopyDebug.textContent = prev; }, 1500);
  } catch {
    el.btnCopyDebug.textContent = 'Выдели и скопируй текст ниже';
  }
});

// ---------------- Universal Hotel & Flight Extractor from ANY Open Tab ----------------

el.btnGrabHotelTab?.addEventListener('click', async () => {
  el.btnGrabHotelTab.disabled = true;
  el.grabHotelStatus.classList.remove('hidden');
  el.grabHotelStatus.textContent = 'Читаем данные отеля / билета с активной вкладки...';
  try {
    const tab = await getTargetWebTab();
    if (!tab?.id || !tab.url || !/^https?:\/\//i.test(tab.url)) {
      throw new Error('Сначала откройте страницу брони отеля или билета в браузере.');
    }
    await ensureTabPermission(tab);
    const [{ result: info }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractHotelFromAnyPageInTab,
    });
    const updates = {};

    const flightFromLd = info?.flightLdNodes?.length ? parseSchemaFlightReservations(info.flightLdNodes) : null;
    const flightParsed = flightFromLd || (info?.visibleTextSample ? parseFlightItineraryText(info.visibleTextSample) : null);
    if (flightParsed) {
      if (flightParsed.flightNumber) updates.flightNumber = flightParsed.flightNumber;
      if (flightParsed.airlineName) updates.airlineName = flightParsed.airlineName;
      if (flightParsed.arrivalAirport || flightParsed.destinationCity) {
        updates.destinationCity = flightParsed.arrivalAirport || flightParsed.destinationCity;
      }
      if (flightParsed.arrivalDate) updates.arrivalDate = flightParsed.arrivalDate;
      if (flightParsed.departureDate) updates.departureDate = flightParsed.departureDate;
    }

    if (info?.hotelAddress || info?.hotelPhone || (!flightParsed && info?.hotelName)) {
      if (info?.hotelName) updates.hotelName = info.hotelName;
      if (info?.hotelAddress) updates.hotelAddress = info.hotelAddress;
      if (info?.hotelPhone) updates.hotelPhone = info.hotelPhone;
      if (!updates.destinationCity && info?.destinationCity) updates.destinationCity = info.destinationCity;
      if (!updates.arrivalDate && info?.arrivalDate) updates.arrivalDate = info.arrivalDate;
      if (!updates.departureDate && info?.departureDate) updates.departureDate = info.departureDate;
    }

    if (Object.keys(updates).length === 0) {
      el.grabHotelStatus.textContent = 'Не нашли контакты отеля или рейсы на этой вкладке.';
    } else {
      await saveSessionProfile(updates);
      const summary = [
        flightParsed?.routeSummary ? `Рейс: ${flightParsed.routeSummary}` : '',
        updates.hotelName,
        updates.hotelPhone,
        updates.hotelAddress,
      ].filter(Boolean).join(' • ');
      el.grabHotelStatus.textContent = `Данные подставлены с вкладки: ${summary.slice(0, 160)}`;
    }
  } catch (err) {
    el.grabHotelStatus.textContent = `Ошибка: ${err.message}`;
  } finally {
    el.btnGrabHotelTab.disabled = false;
  }
});

// ---------------- Destination Wizard & Official Portal Launcher ----------------

let portalBlueprintsById = new Map();
let mergedPortalsList = [...PORTALS_CATALOG];
let activeDepartureCountries = [...DEPARTURE_COUNTRIES];
let activeRemoteConfig = null;
let savedPortalIdPref = '';

function saveSelectedPortalPref(pid) {
  savedPortalIdPref = pid;
  chrome.storage.session.set({ [STORAGE_PORTAL_KEY]: pid }).catch(() => {});
}

function getMergedPortalById(id) {
  return mergedPortalsList.find((p) => p.id === id) || getPortalById(id);
}

const VISA_CATEGORY_LABELS_RU = {
  tourist_arrival_card: 'Карта въезда',
  tourist_evisa: 'Электронная виза',
  tourist_eta: 'Разрешение на въезд (eTA)',
  tourist_evoa: 'Виза по прилёту (e-VOA)',
};

function cleanUserPortalNote(bp, isRu) {
  const notes = bp?.citizenshipPolicy?.notesByPassport || {};
  if (isRu && notes.RU) return notes.RU;
  if (notes.DEFAULT) return notes.DEFAULT;
  if (notes.EU) return notes.EU;
  return '';
}

function escAttr(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Portals whose direct step1Url cold-redirects to the landing page anyway — open their officialUrl cleanly
const COLD_REDIRECT_LANDING_IDS = new Set(['in-evisa', 'kh-arrival']);

function applyPanelI18n(lang = detectExtensionLang()) {
  const ui = getUiStrings(lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = ui.dir || 'ltr';
  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.getAttribute('data-i18n');
    if (key && ui[key]) node.textContent = ui[key];
  });
  document.querySelectorAll('[data-i18n-html]').forEach((node) => {
    const key = node.getAttribute('data-i18n-html');
    if (key && ui[key]) node.innerHTML = ui[key];
  });
}
applyPanelI18n();

const FALLBACK_SHORT_LABELS_RU = {
  'cn-arrival': 'Китай',
  'th-tdac': 'Таиланд',
  'id-allindonesia': 'Индонезия',
  'in-evisa': 'Индия',
  'vn-prearrival': 'Вьетнам',
  'cu-dviajeros': 'Куба',
  'lk-eta': 'Шри-Ланка',
  'sg-sgac': 'Сингапур',
};
const FALLBACK_SHORT_LABELS_EN = {
  'cn-arrival': 'China',
  'th-tdac': 'Thailand',
  'id-allindonesia': 'Indonesia',
  'in-evisa': 'India',
  'vn-prearrival': 'Vietnam',
  'cu-dviajeros': 'Cuba',
  'lk-eta': 'Sri Lanka',
  'sg-sgac': 'Singapore',
};

function rebuildPortalsFromSources(remoteCfg = activeRemoteConfig, sourceLabel = '') {
  const effectivePortals = getEffectivePortals(remoteCfg).filter((p) => p.id !== 'mock-utopia');
  const existingIds = new Set(effectivePortals.map((p) => p.id));

  mergedPortalsList = effectivePortals.map((p) => {
    const bp = portalBlueprintsById.get(p.id);
    const directUrl = (bp?.step1Url && !COLD_REDIRECT_LANDING_IDS.has(p.id) && p.officialUrl === bp.officialUrl)
      ? bp.step1Url
      : p.officialUrl;
    return { ...p, officialUrl: directUrl };
  });

  // Merge any extra local blueprints only if not yet provided by remote config
  if (!remoteCfg?.portals?.length) {
    for (const bp of portalBlueprintsById.values()) {
      if (!existingIds.has(bp.id)) {
        let host = '';
        try { host = new URL(bp.officialUrl).hostname; } catch {}
        mergedPortalsList.push({
          id: bp.id,
          countryIso2: bp.countryIso2,
          countryNameRu: `${bp.countryNameRu} — ${bp.portalName}`,
          countryShortName: bp.countryNameRu,
          docType: VISA_CATEGORY_LABELS_RU[bp.visaCategory] || 'Электронная виза',
          officialUrl: (bp.step1Url && !COLD_REDIRECT_LANDING_IDS.has(bp.id)) ? bp.step1Url : bp.officialUrl,
          officialDomain: host || bp.officialUrl,
          feeText: bp.officialFee || 'Уточнять на официальном сайте',
          timingText: bp.timing || 'Заранее до вылета',
          noteRu: cleanUserPortalNote(bp, false),
          ruPassportNote: cleanUserPortalNote(bp, true),
        });
      }
    }
  }

  activeDepartureCountries = getEffectiveDepartureCountries(remoteCfg);
  if (el.selDepartureCountry) {
    const prevDep = el.selDepartureCountry.value || 'RUS';
    el.selDepartureCountry.innerHTML = activeDepartureCountries.map(
      (c) => `<option value="${escAttr(c.iso3)}">${escAttr(c.label)}</option>`,
    ).join('');
    el.selDepartureCountry.value = activeDepartureCountries.some((c) => c.iso3 === prevDep) ? prevDep : 'RUS';
  }

  if (el.allCountriesCount) {
    el.allCountriesCount.textContent = String(mergedPortalsList.length);
  }

  if (el.selDestPortal) {
    const prev = savedPortalIdPref || el.selDestPortal.value || 'th-tdac';
    el.selDestPortal.innerHTML = mergedPortalsList.map(
      (p) => `<option value="${escAttr(p.id)}">${escAttr(p.countryNameRu)}</option>`,
    ).join('');
    el.selDestPortal.value = mergedPortalsList.some((p) => p.id === prev) ? prev : (mergedPortalsList[0]?.id || 'th-tdac');
  }

  const brand = getEffectiveBrandInfo(remoteCfg);
  if (el.footerBrandBy) el.footerBrandBy.textContent = brand.brandBy;
  if (el.footerBrandLink) el.footerBrandLink.href = brand.brandUrl;

  if (el.footerLinksNav) {
    const links = getEffectiveFooterLinks(remoteCfg);
    el.footerLinksNav.innerHTML = links.map((l) => (
      `<a href="${escAttr(l.url)}" target="_blank" rel="noopener noreferrer" style="color:#0284c7;text-decoration:none;font-weight:600;">${escAttr(l.label)}</a>`
    )).join('<span style="color:#cbd5e1;">&bull;</span>');
  }

  if (el.remoteConfigStatus && sourceLabel) {
    el.remoteConfigStatus.textContent = `${sourceLabel} (${mergedPortalsList.length} стран)`;
  }

  renderPortalInfo();
}

async function syncRemoteConfigInPanel(force = false) {
  if (el.btnRefreshRemoteConfig && force) {
    el.btnRefreshRemoteConfig.disabled = true;
    el.btnRefreshRemoteConfig.textContent = 'Обновляем базу с backpack.travel...';
  }
  try {
    // 1) Instant cached paint first
    if (!force) {
      const cached = await getCachedRemoteConfig();
      if (cached?.config) {
        activeRemoteConfig = cached.config;
        rebuildPortalsFromSources(activeRemoteConfig, 'База: backpack.travel (кеш)');
      }
    }
    // 2) Refresh from server (or via background so open tabs sync too)
    let resp = null;
    try {
      resp = await chrome.runtime.sendMessage({ type: 'BP_REFRESH_REMOTE_CONFIG', force });
    } catch {
      resp = await refreshRemoteConfig({ force });
    }
    if (resp?.config) {
      activeRemoteConfig = resp.config;
      const lbl = resp.source === 'server'
        ? 'База: обновлена с backpack.travel'
        : (resp.source === 'not-modified' || resp.source === 'cache')
          ? 'База: актуальна (backpack.travel)'
          : 'База: кеш backpack.travel';
      rebuildPortalsFromSources(activeRemoteConfig, lbl);
    } else {
      rebuildPortalsFromSources(null, 'База: встроенная (офлайн)');
    }
  } finally {
    if (el.btnRefreshRemoteConfig && force) {
      el.btnRefreshRemoteConfig.disabled = false;
      el.btnRefreshRemoteConfig.textContent = 'Обновить базу стран и правил с backpack.travel';
    }
  }
}

el.btnRefreshRemoteConfig?.addEventListener('click', () => {
  syncRemoteConfigInPanel(true);
});

fetch(new URL('./portal-blueprints.json', import.meta.url))
  .then((r) => r.json())
  .then((data) => {
    for (const bp of data.portals || []) {
      portalBlueprintsById.set(bp.id, bp);
    }
    rebuildPortalsFromSources(activeRemoteConfig, activeRemoteConfig ? '' : 'База: встроенная');
  })
  .catch(() => {})
  .finally(() => {
    syncRemoteConfigInPanel(false);
  });

function renderQuickFlagChips() {
  if (!el.quickPortalFlags) return;
  const curId = el.selDestPortal?.value || '';
  const popularIds = getEffectivePopularPortalIds(activeRemoteConfig);
  const chips = popularIds
    .map((id) => {
      const p = mergedPortalsList.find((x) => x.id === id);
      if (!p) return null;
      const fallbackMap = currentUiLang === 'ru' ? FALLBACK_SHORT_LABELS_RU : FALLBACK_SHORT_LABELS_EN;
      const shortLbl = p.countryShortName || fallbackMap[id] || String(p.countryNameRu || '').split(/\s+[—-]\s+/)[0];
      return { id: p.id, iso2: p.countryIso2, label: shortLbl };
    })
    .filter(Boolean);

  el.quickPortalFlags.innerHTML = chips.map((q) => (
    `<button type="button" class="flag-chip ${q.id === curId ? 'active' : ''}" data-quick-portal="${escAttr(q.id)}">` +
      `<img class="flag-img" src="${getFlagPath(q.iso2)}" alt="" />` +
      `<span>${escAttr(q.label)}</span>` +
    `</button>`
  )).join('');
  el.quickPortalFlags.querySelectorAll('[data-quick-portal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pid = btn.getAttribute('data-quick-portal');
      if (el.selDestPortal && [...el.selDestPortal.options].some((o) => o.value === pid)) {
        el.selDestPortal.value = pid;
        saveSelectedPortalPref(pid);
        renderPortalInfo();
      }
    });
  });
}

function updateDepartureFlag() {
  if (!el.depFlagImg || !el.selDepartureCountry) return;
  const dep = activeDepartureCountries.find((c) => c.iso3 === el.selDepartureCountry.value);
  el.depFlagImg.src = getFlagPath(dep?.iso2 || 'RU');
}

function renderPortalInfo() {
  if (!el.selDestPortal || !el.portalInfoBox) return;
  const portal = getMergedPortalById(el.selDestPortal.value);
  const bp = portalBlueprintsById.get(portal.id);
  const flagSrc = getFlagPath(portal.countryIso2 || bp?.countryIso2);
  if (el.destFlagImg) el.destFlagImg.src = flagSrc;
  updateDepartureFlag();
  renderQuickFlagChips();

  const natInput = document.querySelector('[data-key="nationality"]');
  const nat = (natInput?.value || '').trim().toUpperCase();
  const isRu = nat === 'RUS' || !nat;
  const extraNote = (isRu ? portal.ruPassportNote : portal.noteRu) || cleanUserPortalNote(bp, isRu) || portal.noteRu || '';
  const docLabel = VISA_CATEGORY_LABELS_RU[portal.docType] || portal.docType || 'Электронная виза';

  el.portalInfoBox.className = 'portal-card';
  el.portalInfoBox.innerHTML =
    `<div class="portal-card-head">` +
      `<img class="flag-img-lg" src="${escAttr(flagSrc)}" alt="" />` +
      `<div style="min-width:0;flex:1;">` +
        `<div class="portal-card-title">${escAttr(portal.countryNameRu)}</div>` +
        `<div class="portal-card-meta">` +
          `<span class="meta-pill">${escAttr(docLabel)}</span>` +
          `<span class="meta-pill fee">${escAttr(portal.feeText)}</span>` +
          `<span class="meta-pill domain">${escAttr(portal.officialDomain)}</span>` +
        `</div>` +
      `</div>` +
    `</div>` +
    `<div style="color:#334155;font-size:11.5px;"><strong>Срок:</strong> ${escAttr(portal.timingText)}.${extraNote ? ' ' + escAttr(extraNote) : ''}</div>`;
}

function initWizardSelects() {
  rebuildPortalsFromSources(activeRemoteConfig);
}

el.selDestPortal?.addEventListener('change', () => {
  saveSelectedPortalPref(el.selDestPortal.value);
  renderPortalInfo();
});

el.selDepartureCountry?.addEventListener('change', () => {
  updateDepartureFlag();
});

async function waitForTabLoad(tabId, timeoutMs = 12000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (tab.status === 'complete') return tab;
    } catch {
      break;
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return null;
}

el.btnGoAndFill?.addEventListener('click', async () => {
  if (!ensureDisclaimerAcceptedOrWarn()) return;
  const portal = getMergedPortalById(el.selDestPortal?.value);
  el.btnGoAndFill.disabled = true;
  el.fillResultBox.classList.remove('hidden');
  el.fillResultBox.className = 'status-box';
  el.fillResultBox.textContent = `Открываем официальный сайт ${portal.officialDomain}...`;

  try {
    await saveSessionProfile();
    const targetUrl = new URL(portal.officialUrl);

    // 1) Request host permission inside the direct user click gesture (required by Chrome MV3)
    if (targetUrl.protocol === 'https:') {
      const originPattern = `${targetUrl.origin}/*`;
      const has = await chrome.permissions.contains({ origins: [originPattern] });
      if (!has) {
        const granted = await chrome.permissions.request({ origins: [originPattern] });
        if (!granted) {
          throw new Error(`Нужно разрешить доступ к ${targetUrl.origin}, чтобы расширение могло заполнять анкету.`);
        }
      }
    }

    // 2) Navigate current active tab (or open a new tab) to the verified official portal
    let tab = await getTargetWebTab();
    if (tab?.id && tab.url && /^https?:\/\//i.test(tab.url)) {
      await chrome.tabs.update(tab.id, { url: portal.officialUrl });
    } else {
      tab = await chrome.tabs.create({ url: portal.officialUrl });
    }

    el.fillResultBox.textContent = `Ждём загрузки ${portal.officialDomain}...`;
    await waitForTabLoad(tab.id, 12000);
    await new Promise((r) => setTimeout(r, 700)); // let SPA hydrate

    // 3) Wake or mount the floating eVisa Autofill Helper assistant (no duplicate injection)
    const ensureResp = await chrome.runtime.sendMessage({ type: 'BP_ENSURE_OVERLAY', tabId: tab.id }).catch(() => null);
    if (ensureResp && !ensureResp.ok) {
      throw new Error(ensureResp.error || 'Не удалось запустить помощник на открытой странице.');
    }
    el.fillResultBox.className = 'status-box ok';
    el.fillResultBox.textContent = `Сайт ${portal.officialDomain} открыт. Окно eVisa Autofill Helper уже работает поверх страницы — поля заполнятся автоматически.`;
  } catch (err) {
    console.error(err);
    el.fillResultBox.className = 'status-box err';
    el.fillResultBox.textContent = `Ошибка открытия: ${err.message}`;
  } finally {
    el.btnGoAndFill.disabled = false;
  }
});

el.btnLaunchOnCurrentTab?.addEventListener('click', async () => {
  if (!ensureDisclaimerAcceptedOrWarn()) return;
  try {
    await saveSessionProfile();
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!active?.id || !active.url || !/^https?:\/\//i.test(active.url)) {
      throw new Error('Откройте сайт визовой анкеты — на служебных страницах браузера помощник не запускается.');
    }
    await ensureTabPermission(active);
    const resp = await chrome.runtime.sendMessage({ type: 'BP_ENSURE_OVERLAY', tabId: active.id });
    if (!resp?.ok) {
      throw new Error(resp?.error || 'Не удалось открыть помощник на этой странице.');
    }
    el.fillResultBox.classList.remove('hidden');
    el.fillResultBox.className = 'status-box ok';
    el.fillResultBox.textContent = 'Окно eVisa Autofill Helper открыто поверх текущей страницы.';
  } catch (err) {
    el.fillResultBox.classList.remove('hidden');
    el.fillResultBox.className = 'status-box err';
    el.fillResultBox.textContent = `Ошибка: ${err.message}`;
  }
});

// Sync consent checkbox in real time if user checks it inside the floating overlay
chrome.storage.onChanged?.addListener((changes, area) => {
  if (area === 'local' && changes[STORAGE_DISCLAIMER_KEY]) {
    updateDisclaimerVisualState(Boolean(changes[STORAGE_DISCLAIMER_KEY].newValue), false);
  }
});

// Init
loadDisclaimerConsent();
initWizardSelects();
loadSessionProfile().then((p) => {
  if (!p?.departureCountry && el.selDepartureCountry) {
    el.selDepartureCountry.value = 'RUS';
  }
  renderPortalInfo();
});
