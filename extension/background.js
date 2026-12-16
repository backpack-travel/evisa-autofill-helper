// eVisa Autofill Helper от backpack.travel — Background Service Worker (MV3 ES Module)
// Coordinates session RAM profile, instant local-first mapping + optional proxy fallback, and the floating assistant overlay.
import {
  mapFieldsLocal,
  mapFieldsWithBackpackProxy,
  mapFieldsWithDeepSeek,
  mapFieldsWithGemini,
  DEFAULT_BACKPACK_PROXY_URL,
} from './mapper.js';
import {
  inspectVisibleFormFieldsInPage,
  buildFillPlan,
  applyFillPlanInPage,
  flipDangerYesToNoInPage,
} from './dom-engine.js';
import { getFlagPath } from './portals-catalog.js';
import {
  detectExtensionLang,
  getCachedRemoteConfig,
  refreshRemoteConfig,
  getEffectivePortals,
  getEffectiveFooterLinks,
  getEffectiveBrandInfo,
  getHostRules,
} from './remote-config.js';
import { getUiStrings } from './i18n-ui.js';

const STORAGE_KEY = 'visa_autofill_session_profile_v1';
const STORAGE_PAX_KEY = 'visa_autofill_session_passengers_v2';
const STORAGE_FILES_KEY = 'visa_autofill_session_files_v1';
const STORAGE_CONFIG_KEY = 'bp_mapper_config_v1';
const STORAGE_DISCLAIMER_KEY = 'bp_disclaimer_accepted_v1';
const DEFAULT_FEEDBACK_URL = 'https://backpack.travel/api/visa-autofill/feedback';

function scrubFeedbackComment(raw, activeProfile = null) {
  let s = String(raw || '').replace(/[\r\n\t]+/g, ' ').trim();
  if (!s) return '';
  s = s.replace(/P<[A-Z]{3}[A-Z0-9<]{5,}/g, '[MRZ]');
  s = s.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL]');
  s = s.replace(/\+\d[\d\s()-]{7,}/g, '[PHONE]');
  s = s.replace(/\b(?:\d[\s-]?){9,19}\b/g, '[NUM]');
  if (activeProfile && typeof activeProfile === 'object') {
    const tokens = [
      activeProfile.passportNumber,
      activeProfile.email,
      activeProfile.phone,
      activeProfile.surname,
      activeProfile.givenNames,
    ].map((v) => String(v || '').trim()).filter((v) => v.length >= 4);
    for (const tok of tokens) {
      const re = new RegExp(tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      s = s.replace(re, '[REDACTED]');
    }
  }
  return s.slice(0, 260);
}

async function isDisclaimerAccepted() {
  try {
    const box = await chrome.storage.local.get(STORAGE_DISCLAIMER_KEY);
    return Boolean(box?.[STORAGE_DISCLAIMER_KEY]);
  } catch {
    return false;
  }
}

const VISA_CAT_RU = {
  tourist_arrival_card: 'Карта въезда',
  tourist_evisa: 'Электронная виза',
  tourist_eta: 'Разрешение на въезд (eTA)',
  tourist_evoa: 'Виза по прилёту',
};

let blueprintsCache = null;

async function loadBlueprints() {
  if (blueprintsCache) return blueprintsCache;
  try {
    const res = await fetch(chrome.runtime.getURL('portal-blueprints.json'));
    const data = await res.json();
    blueprintsCache = data.portals || [];
  } catch {
    blueprintsCache = [];
  }
  return blueprintsCache;
}

function getBaseDomain(host) {
  const parts = String(host || '').toLowerCase().split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const sld = parts[parts.length - 2];
  if (['gov', 'go', 'gob', 'co', 'com', 'org', 'ac', 'mil', 'rop'].includes(sld) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return parts.slice(-2).join('.');
}

function scoreUrlMatch(tabHost, tabPath, tabBase, candidateUrl) {
  if (!candidateUrl) return 0;
  try {
    const u = new URL(candidateUrl);
    const cHost = u.hostname.toLowerCase();
    const cPath = u.pathname.toLowerCase().replace(/\/+$/, '');
    const cBase = getBaseDomain(cHost);
    let score = 0;
    if (tabHost === cHost) score = 100;
    else if (tabBase === cBase) score = 50;
    else return 0;
    // Path prefix bonus so indianvisaonline.gov.in/earrival/ beats indianvisaonline.gov.in/evisa/
    if (cPath && cPath !== '/' && (tabPath === cPath || tabPath.startsWith(`${cPath}/`))) {
      score += 50 + cPath.length;
    } else if (cPath && cPath !== '/' && !tabPath.startsWith(`${cPath}/`)) {
      // Exact same host, different sub-app path (e.g. /earrival vs /evisa): slight penalty so exact sub-app wins
      score -= 10;
    }
    return score;
  } catch {
    return 0;
  }
}

async function matchPortalForUrl(urlStr, remoteConfig = null) {
  if (!urlStr) return null;
  let host = '';
  let pathname = '';
  try {
    const u = new URL(urlStr);
    host = u.hostname.toLowerCase();
    pathname = u.pathname.toLowerCase().replace(/\/+$/, '');
  } catch {
    return null;
  }
  const base = getBaseDomain(host);
  const bps = await loadBlueprints();
  const portalsList = getEffectivePortals(remoteConfig);

  let bestScore = 0;
  let bestPortal = null;

  for (const bp of bps) {
    const s = Math.max(
      scoreUrlMatch(host, pathname, base, bp.officialUrl),
      scoreUrlMatch(host, pathname, base, bp.step1Url),
    );
    if (s > bestScore) {
      bestScore = s;
      const cat = portalsList.find((c) => c.id === bp.id);
      const notes = bp.citizenshipPolicy?.notesByPassport || {};
      bestPortal = {
        id: bp.id,
        countryIso2: bp.countryIso2,
        flagPath: getFlagPath(bp.countryIso2),
        title: cat?.countryNameRu || `${bp.countryNameRu} — ${bp.portalName}`,
        docType: VISA_CAT_RU[bp.visaCategory] || cat?.docType || 'Электронная виза',
        feeText: cat?.feeText || bp.officialFee || '',
        timingText: cat?.timingText || bp.timing || '',
        noteRu: cat?.ruPassportNote || notes.RU || notes.DEFAULT || '',
      };
    }
  }

  for (const p of portalsList) {
    if (p.id === 'mock-utopia') continue;
    const s = scoreUrlMatch(host, pathname, base, p.officialUrl);
    if (s > bestScore) {
      bestScore = s;
      bestPortal = {
        id: p.id,
        countryIso2: p.countryIso2,
        flagPath: getFlagPath(p.countryIso2),
        title: p.countryNameRu,
        docType: VISA_CAT_RU[p.docType] || p.docType,
        feeText: p.feeText,
        timingText: p.timingText,
        noteRu: p.ruPassportNote || p.noteRu,
      };
    }
  }

  if (bestPortal) return bestPortal;

  return {
    id: 'custom',
    countryIso2: '',
    flagPath: 'flags/_globe.svg',
    title: host,
    docType: 'Онлайн-анкета',
    feeText: '',
    timingText: '',
    noteRu: '',
  };
}

async function getSessionProfiles() {
  const res = await chrome.storage.session.get([STORAGE_KEY, STORAGE_PAX_KEY, STORAGE_FILES_KEY, STORAGE_CONFIG_KEY]);
  const savedPax = res[STORAGE_PAX_KEY];
  let passengers = [res[STORAGE_KEY] || {}];
  let activeIndex = 0;
  if (savedPax && Array.isArray(savedPax.passengers) && savedPax.passengers.length > 0) {
    passengers = savedPax.passengers;
    activeIndex = Math.min(savedPax.activeIndex || 0, passengers.length - 1);
  }
  const files = res[STORAGE_FILES_KEY] || {};
  const mapperCfg = res[STORAGE_CONFIG_KEY] || { engine: 'backpack-proxy', proxyUrl: DEFAULT_BACKPACK_PROXY_URL, apiKey: '' };
  return { passengers, activeIndex, activeProfile: passengers[activeIndex] || {}, files, mapperCfg };
}

function detectMultiPax(anonymizedFields, mapResult, fieldById) {
  const distinctPaxGroups = new Set(anonymizedFields.map((f) => f.passengerGroup).filter(Boolean));
  const surnameCounts = {};
  for (const m of mapResult.mappings) {
    if (!['surname', 'firstName', 'passportNumber'].includes(m.profileKey)) continue;
    const f = fieldById.get(m.fieldId);
    if (/(?:re[\s_-]?enter|reenter|confirm|repeat|повтор|_re\b|srch\b)/i.test(`${f?.label || ''} ${f?.name || ''} ${f?.id || ''}`)) continue;
    surnameCounts[m.profileKey] = (surnameCounts[m.profileKey] || 0) + 1;
  }
  return distinctPaxGroups.size > 1 || Object.values(surnameCounts).some((c) => c > 1);
}

async function runSingleTabFill(tabId, tabUrl) {
  const accepted = await isDisclaimerAccepted();
  if (!accepted) {
    const ui = getUiStrings(detectExtensionLang());
    return { ok: false, needDisclaimer: true, error: ui.disclaimerNeedCheck };
  }
  const { passengers, activeProfile, files, mapperCfg } = await getSessionProfiles();
  const hasAny = Boolean(activeProfile.passportNumber || activeProfile.surname || activeProfile.givenNames || activeProfile.email);
  if (!hasAny) {
    return { ok: false, needProfile: true, error: 'Сначала загрузите фото паспорта в панели.' };
  }

  let portalHost = 'unknown.gov';
  try { if (tabUrl) portalHost = new URL(tabUrl).hostname; } catch {}

  const cachedRemote = await getCachedRemoteConfig();
  const hostRules = getHostRules(cachedRemote?.config || null, portalHost);

  const fileOpts = {
    passportDataUrl: files.passportDataUrl || null,
    passportFileName: files.passportFileName || 'passport-cropped-clean.jpg',
    bookingDataUrl: files.bookingDataUrl || null,
    bookingFileName: files.bookingFileName || 'booking-confirmation.pdf',
    suppressToast: true,
    remoteRules: hostRules,
  };

  // Track cumulative outcomes across local-first + remote-proxy + cascade passes
  const filledSigSet = new Set();
  let lastTotalFields = 0;
  let lastReviewLabels = [];
  let lastBlockedLabels = [];
  let lastReviewCount = 0;
  let lastBlockedCount = 0;
  let lastDangerCount = 0;
  let totalAutoFlippedDanger = 0;

  const applyMapResult = async (anonymizedFields, mapResult) => {
    const fieldById = new Map(anonymizedFields.map((f) => [f.fieldId, f]));
    const isMultiPax = detectMultiPax(anonymizedFields, mapResult, fieldById);
    const profilesForPlan = isMultiPax ? passengers : [activeProfile];
    const plan = buildFillPlan(anonymizedFields, mapResult, profilesForPlan, fileOpts);

    const [{ result: stats }] = await chrome.scripting.executeScript({
      target: { tabId },
      func: applyFillPlanInPage,
      args: [plan, { autoFlipDangerYes: Boolean(activeProfile.confirmNoSecurityOrHealthRisks), remoteRules: hostRules }],
    });

    const reviewLabels = [];
    const blockedLabels = [];
    for (const item of plan) {
      const f = fieldById.get(item.fieldId);
      const sig = `${f?.tag || ''}:${f?.type || ''}:${f?.name || f?.id || f?.label || item.fieldId}`;
      const outcome = stats?.fieldOutcomes?.[item.fieldId] || '';
      if (outcome.startsWith('filled') || outcome === 'preserved_user_edit') {
        filledSigSet.add(sig);
      } else if (outcome === 'blocked') {
        const lbl = (f?.label || f?.placeholder || f?.name || '').replace(/\s+/g, ' ').trim().slice(0, 38);
        if (lbl && !blockedLabels.includes(lbl)) blockedLabels.push(lbl);
      } else if (outcome.startsWith('review') || outcome === 'combo_no_option_matched' || outcome === 'radio_no_match' || outcome === 'select_no_option_matched') {
        const lbl = (f?.label || f?.placeholder || f?.name || '').replace(/\s+/g, ' ').trim().slice(0, 38);
        if (lbl && !reviewLabels.includes(lbl)) reviewLabels.push(lbl);
      }
    }

    lastTotalFields = anonymizedFields.length;
    lastReviewLabels = reviewLabels.slice(0, 6);
    lastBlockedLabels = blockedLabels.slice(0, 5);
    lastReviewCount = stats?.reviewCount || 0;
    lastBlockedCount = stats?.blockedCount || 0;
    lastDangerCount = Math.max(lastDangerCount, stats?.dangerousYesCount || 0);
    totalAutoFlippedDanger += stats?.autoFlippedDangerYesCount || 0;

    return { stats, plan };
  };

  const executeOnce = async (allowRemoteAi) => {
    const [{ result: anonymizedFields }] = await chrome.scripting.executeScript({
      target: { tabId },
      func: inspectVisibleFormFieldsInPage,
    });
    if (!anonymizedFields || anonymizedFields.length === 0) {
      return { empty: true, selectChanged: false };
    }

    // STAGE 1: INSTANT LOCAL-FIRST FILL (<100ms — never leaves the user staring at a blank form!)
    const localMap = mapFieldsLocal(anonymizedFields, hostRules);
    const localApply = await applyMapResult(anonymizedFields, localMap);
    let selectChanged = Boolean(localApply.stats?.selectChanged);

    // STAGE 2: If unknown fields remain AND smart mapping is enabled, call remote proxy (with 5.5s timeout) for the gaps
    const unknowns = localMap.mappings.filter((m) => m.confidence === 'unknown' && !m.profileKey);
    const engine = mapperCfg?.engine || 'backpack-proxy';
    const isLocalhost = portalHost === '127.0.0.1' || portalHost === 'localhost';
    if (allowRemoteAi && !isLocalhost && unknowns.length > 0 && engine !== 'local') {
      try {
        let remoteMap = null;
        if (engine === 'backpack-proxy') {
          remoteMap = await mapFieldsWithBackpackProxy(
            anonymizedFields,
            portalHost,
            mapperCfg.proxyUrl || DEFAULT_BACKPACK_PROXY_URL,
            anonymizedFields[0]?.pageLang || '',
            activeProfile,
          );
        } else if (engine === 'deepseek' && mapperCfg.apiKey) {
          remoteMap = await mapFieldsWithDeepSeek(anonymizedFields, mapperCfg.apiKey);
        } else if (engine === 'gemini' && mapperCfg.apiKey) {
          remoteMap = await mapFieldsWithGemini(anonymizedFields, mapperCfg.apiKey);
        }
        // Only apply newly discovered mappings (don't re-touch already locally filled fields!)
        if (remoteMap?.mappings?.length) {
          const localMappedIds = new Set(localMap.mappings.filter((m) => m.profileKey).map((m) => m.fieldId));
          const newlyResolved = remoteMap.mappings.filter((m) => m.profileKey && !localMappedIds.has(m.fieldId));
          if (newlyResolved.length > 0) {
            const deltaApply = await applyMapResult(anonymizedFields, { ...remoteMap, mappings: newlyResolved });
            if (deltaApply.stats?.selectChanged) selectChanged = true;
          }
        }
      } catch {
        // Local-first already filled everything possible; silently ignore proxy timeout/offline
      }
    }

    return { empty: false, selectChanged };
  };

  let res = await executeOnce(true);
  if (res.empty) {
    return { ok: true, empty: true, totalFields: 0, filledCount: 0, reviewCount: 0, blockedCount: 0, dangerousYesCount: 0 };
  }

  const cascadeDelays = Array.isArray(hostRules.cascadeDelaysMs) && hostRules.cascadeDelaysMs.length > 0
    ? hostRules.cascadeDelaysMs
    : [700, 1450];
  let hadSelectChange = Boolean(res.selectChanged);
  for (let cascade = 0; cascade < cascadeDelays.length && hadSelectChange; cascade++) {
    await new Promise((r) => setTimeout(r, cascadeDelays[cascade]));
    res = await executeOnce(false);
    if (res.empty) break;
    // Keep going to the second delayed pass too on first cascade in case a slow gov AJAX reset a dropdown ~1s later!
    if (cascade > 0 && !res.selectChanged) break;
  }

  return {
    ok: true,
    empty: false,
    totalFields: lastTotalFields,
    filledCount: Math.min(lastTotalFields, filledSigSet.size),
    reviewCount: lastReviewCount,
    blockedCount: lastBlockedCount,
    dangerousYesCount: lastDangerCount,
    autoFlippedDangerYesCount: totalAutoFlippedDanger,
    reviewLabels: lastReviewLabels,
    blockedLabels: lastBlockedLabels,
  };
}

async function openSidePanelCrossBrowser(windowId = null) {
  if (windowId && chrome.sidePanel?.open) {
    try {
      await chrome.sidePanel.open({ windowId });
      return true;
    } catch {}
  }
  if (typeof browser !== 'undefined' && browser.sidebarAction?.open) {
    try {
      await browser.sidebarAction.open();
      return true;
    } catch {}
  }
  try {
    const url = chrome.runtime.getURL('sidepanel.html');
    const existing = await chrome.tabs.query({ url }).catch(() => []);
    if (existing?.[0]?.id) {
      await chrome.tabs.update(existing[0].id, { active: true });
      if (existing[0].windowId) {
        await chrome.windows.update(existing[0].windowId, { focused: true }).catch(() => {});
      }
    } else {
      await chrome.tabs.create({ url });
    }
    return true;
  } catch {
    return false;
  }
}

if (chrome.sidePanel?.setPanelBehavior) {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((err) => console.error('Side panel setup failed:', err));
} else if (chrome.action?.onClicked) {
  chrome.action.onClicked.addListener((tab) => {
    openSidePanelCrossBrowser(tab?.windowId || null);
  });
}

// Inject floating overlay into any already-open official visa tabs right after install/reload
// and warm up declarative remote config from backpack.travel in background
chrome.runtime.onInstalled.addListener(() => {
  refreshRemoteConfig({ force: false }).catch(() => {});
  const csMatches = chrome.runtime.getManifest().content_scripts?.[0]?.matches || [];
  if (!csMatches.length) return;
  chrome.tabs.query({ url: csMatches }, (tabs) => {
    for (const t of tabs || []) {
      if (t.id) {
        chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['content-overlay.js'] }).catch(() => {});
      }
    }
  });
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return;
  // Strict sender check: accept messages ONLY from this extension itself
  if (sender?.id !== chrome.runtime.id) return;
  const isFromExtensionPage = !sender.tab || String(sender.url || '').startsWith(`chrome-extension://${chrome.runtime.id}/`);

  if (msg.type === 'BP_REFRESH_REMOTE_CONFIG') {
    if (!isFromExtensionPage) {
      sendResponse({ ok: false, error: 'Forbidden' });
      return;
    }
    refreshRemoteConfig({ force: Boolean(msg.force), urlOverride: msg.urlOverride || '' })
      .then((res) => {
        if (res?.ok && res.source === 'server') {
          chrome.tabs.query({}, (tabs) => {
            for (const t of tabs || []) {
              if (t.id && t.url && /^https?:\/\//.test(t.url)) {
                chrome.tabs.sendMessage(t.id, { type: 'BP_REFRESH_OVERLAY' }).catch(() => {});
              }
            }
          });
        }
        sendResponse(res);
      })
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  if (msg.type === 'BP_GET_OVERLAY_STATE') {
    (async () => {
      const { passengers, activeIndex, activeProfile } = await getSessionProfiles();
      const cachedRemote = await getCachedRemoteConfig();
      const remoteCfg = cachedRemote?.config || null;
      // Background non-blocking refresh if TTL expired
      refreshRemoteConfig({ force: false }).catch(() => {});
      const tabUrl = sender.tab?.url || '';
      let tabHost = '';
      try { if (tabUrl) tabHost = new URL(tabUrl).hostname; } catch {}
      const portal = await matchPortalForUrl(tabUrl, remoteCfg);
      const hostRules = getHostRules(remoteCfg, tabHost);
      const hasProfile = Boolean(activeProfile.passportNumber || activeProfile.surname || activeProfile.givenNames || activeProfile.email);
      const disclaimerAccepted = await isDisclaimerAccepted();
      sendResponse({
        ok: true,
        hasProfile,
        disclaimerAccepted,
        paxCount: passengers.length,
        activeIndex,
        portal,
        remoteHints: {
          startButtonKeywords: hostRules.startButtonKeywords,
          harmlessPopupKeywords: hostRules.harmlessPopupKeywords,
          nextButtonKeywords: hostRules.nextButtonKeywords,
          footerLinks: getEffectiveFooterLinks(remoteCfg),
          brand: getEffectiveBrandInfo(remoteCfg),
          ui: getUiStrings(remoteCfg?.lang || detectExtensionLang()),
        },
        summary: {
          fullName: [activeProfile.surname, activeProfile.givenNames].filter(Boolean).join(' '),
          surname: activeProfile.surname || '',
          givenNames: activeProfile.givenNames || '',
          passportNumber: activeProfile.passportNumber || '',
          nationality: activeProfile.nationality || '',
          birthDate: activeProfile.birthDate || '',
          expiryDate: activeProfile.expiryDate || '',
          email: activeProfile.email || '',
          phone: activeProfile.phone || '',
          flightNumber: activeProfile.flightNumber || '',
          hotelName: activeProfile.hotelName || '',
          hotelAddress: activeProfile.hotelAddress || '',
          arrivalDate: activeProfile.arrivalDate || '',
          departureDate: activeProfile.departureDate || '',
        },
      });
    })();
    return true;
  }

  if (msg.type === 'BP_FILL_CURRENT_TAB') {
    // Content scripts may ONLY act on their own sender.tab — never on an arbitrary tabId
    const tabId = isFromExtensionPage ? (msg.tabId || sender.tab?.id) : sender.tab?.id;
    const tabUrl = isFromExtensionPage ? (msg.tabUrl || sender.tab?.url || '') : (sender.tab?.url || '');
    if (!tabId) {
      sendResponse({ ok: false, error: 'Не найдена вкладка' });
      return;
    }
    runSingleTabFill(tabId, tabUrl)
      .then((r) => sendResponse(r))
      .catch((err) => sendResponse({ ok: false, error: err?.message || 'Ошибка заполнения' }));
    return true;
  }

  if (msg.type === 'BP_FLIP_DANGER_YES_TO_NO') {
    const tabId = isFromExtensionPage ? (msg.tabId || sender.tab?.id) : sender.tab?.id;
    const tabUrl = isFromExtensionPage ? (msg.tabUrl || sender.tab?.url || '') : (sender.tab?.url || '');
    if (!tabId) {
      sendResponse({ ok: false, error: 'Не найдена вкладка' });
      return;
    }
    (async () => {
      let host = '';
      try { if (tabUrl) host = new URL(tabUrl).hostname; } catch {}
      const cachedRemote = await getCachedRemoteConfig();
      const hostRules = getHostRules(cachedRemote?.config || null, host);
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId },
        func: flipDangerYesToNoInPage,
        args: [{ remoteRules: hostRules }],
      });
      sendResponse(result || { ok: true, flipped: 0 });
    })().catch((err) => sendResponse({ ok: false, error: err?.message || 'Ошибка переключения' }));
    return true;
  }

  if (msg.type === 'BP_OPEN_SIDEPANEL') {
    openSidePanelCrossBrowser(sender.tab?.windowId || null)
      .then((ok) => sendResponse({ ok }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (msg.type === 'BP_ENSURE_OVERLAY') {
    if (!isFromExtensionPage) {
      sendResponse({ ok: false, error: 'Forbidden' });
      return;
    }
    (async () => {
      const tabId = msg.tabId;
      if (!tabId) {
        sendResponse({ ok: false, error: 'Не найдена активная вкладка.' });
        return;
      }
      try {
        const tab = await chrome.tabs.get(tabId);
        if (!tab?.url || !/^https?:\/\//i.test(tab.url)) {
          sendResponse({ ok: false, error: 'На служебных страницах браузера помощник не работает — сначала откройте сайт анкеты.' });
          return;
        }
        // Ping existing overlay first so we don't flash / double-inject
        try {
          const pong = await chrome.tabs.sendMessage(tabId, { type: 'BP_WAKE_OVERLAY' });
          if (pong?.ok) {
            sendResponse({ ok: true, reused: true });
            return;
          }
        } catch {}
        await chrome.scripting.executeScript({ target: { tabId }, files: ['content-overlay.js'] });
        sendResponse({ ok: true });
      } catch (e) {
        sendResponse({ ok: false, error: e?.message || 'Не удалось открыть помощник на этой странице.' });
      }
    })();
    return true;
  }

  if (msg.type === 'BP_SEND_PORTAL_FEEDBACK') {
    (async () => {
      const status = msg.status === 'broken' ? 'broken' : 'ok';
      let host = '';
      try {
        const rawUrl = sender.tab?.url || msg.portalUrl || '';
        if (rawUrl) host = new URL(rawUrl).hostname.toLowerCase();
      } catch {}
      if (!host && typeof msg.portalHost === 'string') {
        host = msg.portalHost.trim().toLowerCase().replace(/[^a-z0-9.-]/g, '').slice(0, 120);
      }
      if (!host || !host.includes('.')) {
        sendResponse({ ok: false, error: 'Invalid host' });
        return;
      }
      const { activeProfile } = await getSessionProfiles();
      const comment = scrubFeedbackComment(msg.comment || '', activeProfile);
      const payload = {
        portalId: String(msg.portalId || '').slice(0, 64),
        portalHost: host,
        status,
        filledCount: Number.isFinite(Number(msg.filledCount)) ? Math.max(0, Math.min(200, Number(msg.filledCount))) : null,
        totalFields: Number.isFinite(Number(msg.totalFields)) ? Math.max(0, Math.min(200, Number(msg.totalFields))) : null,
        lang: detectExtensionLang(),
        extVersion: chrome.runtime.getManifest()?.version || '1.0.0',
        comment: comment || undefined,
      };

      const ac = new AbortController();
      const tId = setTimeout(() => ac.abort(), 4500);
      try {
        const resp = await fetch(DEFAULT_FEEDBACK_URL, {
          method: 'POST',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(payload),
          signal: ac.signal,
        });
        clearTimeout(tId);
        sendResponse({ ok: resp.ok, statusCode: resp.status });
      } catch {
        clearTimeout(tId);
        // Never block UX if offline — gracefully acknowledge locally
        sendResponse({ ok: true, offline: true });
      }
    })();
    return true;
  }

  if (msg.type === 'BP_SET_DISCLAIMER_ACCEPTED') {
    const accepted = Boolean(msg.accepted);
    chrome.storage.local.set({
      [STORAGE_DISCLAIMER_KEY]: accepted,
      bp_disclaimer_accepted_at: accepted ? Date.now() : 0,
    }).then(() => {
      chrome.tabs.query({}, (tabs) => {
        for (const t of tabs || []) {
          if (t.id && t.url && /^https?:\/\//.test(t.url)) {
            chrome.tabs.sendMessage(t.id, { type: 'BP_REFRESH_OVERLAY' }).catch(() => {});
          }
        }
      });
      sendResponse({ ok: true, disclaimerAccepted: accepted });
    }).catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  if (msg.type === 'BP_NOTIFY_PROFILE_UPDATED') {
    if (!isFromExtensionPage) {
      sendResponse({ ok: false, error: 'Forbidden' });
      return;
    }
    chrome.tabs.query({}, (tabs) => {
      for (const t of tabs || []) {
        if (t.id && t.url && /^https?:\/\//.test(t.url)) {
          chrome.tabs.sendMessage(t.id, { type: 'BP_REFRESH_OVERLAY' }).catch(() => {});
        }
      }
    });
    sendResponse({ ok: true });
    return;
  }
});
