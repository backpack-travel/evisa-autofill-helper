// eVisa Autofill Helper от backpack.travel — In-Page Floating Assistant Overlay (Closed Shadow DOM)
// Appears cleanly on top of official visa/arrival portals, draggable, collapsible, step-aware,
// auto-dismisses harmless popups/datepickers, and strictly preserves manual user edits.
(() => {
  // Cleanly tear down any previous instance (prevents duplicate listeners / MutationObservers)
  if (typeof window.__BP_VISA_FILL_CLEANUP__ === 'function') {
    try { window.__BP_VISA_FILL_CLEANUP__(); } catch {}
  }
  const prevRoot = document.getElementById('bp-visa-fill-root');
  if (prevRoot) prevRoot.remove();
  window.__BP_VISA_FILL_OVERLAY_MOUNTED__ = true;

  const host = document.createElement('div');
  host.id = 'bp-visa-fill-root';
  host.style.cssText = 'all:initial;position:fixed;top:16px;right:16px;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Inter,sans-serif;';
  const shadow = host.attachShadow({ mode: 'closed' });

  const LOGO_URL = chrome.runtime.getURL('icons/logo-evisa.svg');
  const BP_LOGO_URL = chrome.runtime.getURL('icons/backpack-logo-dark.svg');
  const ICON_URL = chrome.runtime.getURL('icons/icon48.png');

  const style = document.createElement('style');
  style.textContent = `
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Inter, sans-serif; }
    .card {
      width: min(308px, calc(100vw - 24px));
      max-height: calc(100vh - 32px);
      background: #ffffff;
      border-radius: 14px;
      border: 1px solid #cbd5e1;
      box-shadow: 0 18px 44px rgba(5, 37, 57, 0.26), 0 2px 8px rgba(15, 23, 42, 0.08);
      overflow: hidden;
      display: flex;
      flex-direction: column;
      color: #0f172a;
      font-size: 13px;
      line-height: 1.4;
    }
    .head {
      background: linear-gradient(135deg, #052539 0%, #082f49 58%, #0c4a6e 100%);
      padding: 10px 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      cursor: move;
      user-select: none;
      border-bottom: 2px solid #0284c7;
      flex-shrink: 0;
    }
    .head img.logo {
      height: 28px;
      width: auto;
      display: block;
      pointer-events: none;
    }
    .head-actions {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .icon-btn {
      width: 24px;
      height: 24px;
      border-radius: 6px;
      border: 1px solid rgba(255,255,255,0.18);
      background: rgba(255,255,255,0.08);
      color: #e2e8f0;
      font-size: 14px;
      line-height: 1;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
    }
    .icon-btn:hover { background: rgba(255,255,255,0.2); color: #fff; }
    .body {
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 9px;
      overflow-y: auto;
    }
    .site-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding-bottom: 8px;
      border-bottom: 1px solid #f1f5f9;
    }
    .flag {
      width: 24px;
      height: 17px;
      border-radius: 3px;
      object-fit: cover;
      box-shadow: 0 1px 2px rgba(15,23,42,0.18);
      flex-shrink: 0;
    }
    .site-title {
      font-weight: 700;
      font-size: 12.5px;
      color: #082f49;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .site-sub { font-size: 11px; color: #64748b; }
    .pax-box {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 9px;
      background: #f0fdf4;
      border: 1px solid #bbf7d0;
    }
    .pax-box.empty {
      background: #fffbeb;
      border-color: #fde68a;
    }
    .pax-name { font-weight: 700; font-size: 12.5px; color: #065f46; }
    .pax-box.empty .pax-name { color: #92400e; }
    .pax-meta { font-size: 11px; color: #334155; }
    .link-btn {
      border: none;
      background: transparent;
      color: #0284c7;
      font-size: 11.5px;
      font-weight: 700;
      cursor: pointer;
      padding: 3px 5px;
      border-radius: 5px;
      white-space: nowrap;
    }
    .link-btn:hover { background: rgba(2,132,199,0.1); }
    .cta {
      width: 100%;
      border: none;
      border-radius: 10px;
      padding: 10px 14px;
      background: linear-gradient(180deg, #0284c7 0%, #0369a1 100%);
      color: #ffffff;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      box-shadow: 0 3px 10px rgba(2,132,199,0.28);
    }
    .cta:hover:not(:disabled) { background: linear-gradient(180deg, #0369a1 0%, #075985 100%); }
    .cta:disabled { opacity: 0.6; cursor: wait; }
    .cta.secondary {
      background: #082f49;
      box-shadow: none;
    }
    .hint-box {
      padding: 8px 10px;
      border-radius: 9px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      font-size: 12px;
      color: #334155;
    }
    .result-box {
      padding: 9px 10px;
      border-radius: 9px;
      font-size: 12px;
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      color: #065f46;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .result-box.warn { background: #fffbeb; border-color: #fde68a; color: #92400e; }
    .result-box.danger { background: #fef2f2; border-color: #ef4444; color: #991b1b; }
    .tags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 2px; }
    .tag {
      font-size: 10.5px;
      padding: 2px 6px;
      border-radius: 5px;
      background: rgba(15,23,42,0.06);
      color: #1e293b;
    }
    .copy-wrap { border-top: 1px solid #f1f5f9; padding-top: 8px; }
    .copy-toggle {
      width: 100%;
      background: transparent;
      border: none;
      padding: 2px 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 11.5px;
      font-weight: 600;
      color: #475569;
      cursor: pointer;
    }
    .copy-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 5px;
      margin-top: 7px;
    }
    .copy-chip {
      border: 1px solid #e2e8f0;
      background: #f8fafc;
      border-radius: 7px;
      padding: 5px 7px;
      text-align: left;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .copy-chip:hover { border-color: #0284c7; background: #f0f9ff; }
    .copy-chip small { font-size: 9.5px; color: #64748b; }
    .copy-chip span {
      font-size: 11px;
      font-weight: 700;
      color: #0f172a;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .fab {
      width: 52px;
      height: 52px;
      border-radius: 16px;
      border: 2px solid #38bdf8;
      background: #082f49;
      box-shadow: 0 10px 26px rgba(5, 37, 57, 0.38);
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
      padding: 0;
    }
    .fab img { width: 34px; height: 34px; border-radius: 8px; display: block; }
    .fab-badge {
      position: absolute;
      top: -6px;
      left: -6px;
      min-width: 20px;
      height: 20px;
      border-radius: 999px;
      background: #10b981;
      color: #fff;
      font-size: 11px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0 5px;
      border: 2px solid #fff;
    }
    .disclaimer {
      display: flex;
      align-items: flex-start;
      gap: 6px;
      padding: 7px 11px;
      background: #fffbeb;
      border-top: 1px solid #fde68a;
      font-size: 10.5px;
      line-height: 1.35;
      color: #78350f;
      flex-shrink: 0;
    }
    .disclaimer svg { flex-shrink: 0; margin-top: 1px; }
    .disclaimer strong { color: #92400e; }
    .foot {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: 7px 10px 8px;
      background: #f8fafc;
      border-top: 1px solid #e2e8f0;
      font-size: 11px;
      color: #64748b;
      flex-shrink: 0;
    }
    .foot-brand {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
    }
    .foot-brand a {
      display: inline-flex;
      align-items: baseline;
      gap: 1px;
      text-decoration: none;
      color: #0088D2;
      font-weight: 700;
      letter-spacing: -0.01em;
    }
    .foot-brand a:hover { opacity: 0.85; }
    .foot-brand img { height: 15px; width: auto; display: block; transform: translateY(2px); }
    .foot-brand .tld { font-size: 11.5px; color: #0088D2; font-weight: 700; }
    .foot-links {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 4px 6px;
      font-size: 10.5px;
    }
    .foot-links a {
      color: #0284c7;
      text-decoration: none;
      font-weight: 600;
    }
    .foot-links a:hover { text-decoration: underline; }
    .foot-links .sep { color: #cbd5e1; }
    .consent-box {
      display: flex;
      align-items: flex-start;
      gap: 7px;
      padding: 8px 9px;
      border-radius: 9px;
      background: #fffbeb;
      border: 1.5px solid #f59e0b;
      color: #78350f;
      font-size: 11px;
      line-height: 1.38;
      cursor: pointer;
    }
    .consent-box input {
      margin-top: 2px;
      width: 14px;
      height: 14px;
      flex-shrink: 0;
      accent-color: #0284c7;
      cursor: pointer;
    }
    .fb-box {
      padding: 8px 9px;
      border-radius: 9px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .fb-head {
      font-size: 11.5px;
      font-weight: 700;
      color: #0f172a;
      line-height: 1.3;
    }
    .fb-hint {
      font-size: 10.5px;
      font-weight: 400;
      color: #64748b;
      display: block;
      margin-top: 1px;
    }
    .fb-actions {
      display: flex;
      gap: 6px;
    }
    .fb-btn {
      flex: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      padding: 5px 8px;
      border-radius: 7px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      border: 1px solid #cbd5e1;
      background: #fff;
      color: #0f172a;
    }
    .fb-btn.yes:hover { background: #f0fdf4; border-color: #86efac; color: #166534; }
    .fb-btn.no:hover { background: #fef2f2; border-color: #fca5a5; color: #991b1b; }
    .fb-btn.no.active { background: #fef2f2; border-color: #ef4444; color: #991b1b; }
    .fb-form {
      display: flex;
      gap: 5px;
    }
    .fb-input {
      flex: 1;
      min-width: 0;
      padding: 5px 7px;
      border-radius: 7px;
      border: 1px solid #cbd5e1;
      font-size: 11px;
      color: #0f172a;
      background: #fff;
      outline: none;
    }
    .fb-input:focus { border-color: #0284c7; }
    .fb-send {
      padding: 5px 9px;
      border-radius: 7px;
      border: none;
      background: #0284c7;
      color: #fff;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }
    .fb-send:disabled { opacity: 0.6; cursor: wait; }
    .fb-done {
      font-size: 11px;
      font-weight: 600;
      color: #065f46;
      background: #f0fdf4;
      border: 1px solid #bbf7d0;
      border-radius: 8px;
      padding: 6px 9px;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .hidden { display: none !important; }
  `;
  shadow.appendChild(style);

  const rootEl = document.createElement('div');
  shadow.appendChild(rootEl);

  let isDestroyed = false;
  let state = {
    collapsed: false,
    copyOpen: false,
    autoFillOn: true,
    busy: false,
    hasProfile: false,
    disclaimerAccepted: false,
    feedbackState: '', // '', 'ask_comment', 'sending', 'sent_ok', 'sent_broken'
    feedbackComment: '',
    paxCount: 1,
    summary: {},
    profileHash: '',
    portal: null,
    remoteHints: null,
    visibleFieldCount: 0,
    lastResult: null,
    lastFilledFingerprint: '',
    copiedKey: '',
  };

  function isNodeVis(el) {
    if (!el) return false;
    const st = window.getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  // Mark any field edited by a real human (ev.isTrusted === true) so auto-fill NEVER overwrites manual edits
  const onHumanEdit = (ev) => {
    if (!ev.isTrusted) return;
    const t = ev.target;
    if (!t || !t.tagName) return;
    const tag = t.tagName.toUpperCase();
    if (!['INPUT', 'SELECT', 'TEXTAREA'].includes(tag)) return;
    if (t.closest?.('#bp-visa-fill-root')) return;
    t.setAttribute('data-bp-user-edited', '1');
    if (t.type === 'radio' && t.name) {
      document.querySelectorAll(`input[type="radio"][name="${CSS.escape(t.name)}"]`).forEach((r) => {
        r.setAttribute('data-bp-user-edited', '1');
      });
    }
  };
  document.addEventListener('input', onHumanEdit, true);
  document.addEventListener('change', onHumanEdit, true);

  // Auto-dismiss harmless informational dialogs, language prompts, cookie banners, and stuck datepickers
  // NEVER touches dialogs with form inputs (Gatekeeper/Login) or final Submit/Payment confirmations!
  function dismissHarmlessPagePopups() {
    if (isDestroyed) return false;
    let dismissed = false;
    try {
      const dp = document.getElementById('ui-datepicker-div');
      if (dp && dp.style.display !== 'none' && (!document.activeElement || !document.activeElement.classList?.contains('hasDatepicker'))) {
        dp.style.display = 'none';
      }
      const NEVER_RE = /final\s+submit|confirm\s+payment|pay\s+now|proceed\s+to\s+pay|submit\s+application|delete\s+application|cancel\s+application|criminal|arrested|deported/i;
      const LANG_RE = /switch\s+website\s+language|device\s+language|choose\s+your\s+language|select\s+language/i;
      const INFO_RE = /nationality\s+selected|you\s+have\s+selected.*nationality|following\s+documents\s+are\s+required|important\s+notice|announcement|advisory|reminder|without\s+visa|visa[\s-]free|exempt\s+from\s+visa|note\s*:|notice\b|before\s+you\s+start|cookie|we\s+use\s+cookies|privacy\s+policy/i;

      const dlgs = document.querySelectorAll(
        '.ui-dialog, [role="dialog"], .modal.show, .modal.in, .modal.d-block, .mat-mdc-dialog-container, .swal2-popup, .ant-modal, .el-dialog, .q-dialog, .MuiDialog-paper, [class*="cookie-banner"], [id*="cookie"]',
      );
      for (const dlg of dlgs) {
        if (!isNodeVis(dlg) || dlg.id === 'bp-visa-fill-root') continue;
        // Skip any dialog that actually contains visible form inputs (e.g. India Gatekeeper or email code dialog)
        const formInputs = [...dlg.querySelectorAll('input, select, textarea')].filter((c) => {
          const t = (c.type || '').toLowerCase();
          return !c.disabled && !['hidden', 'submit', 'button', 'reset', 'image'].includes(t) && isNodeVis(c);
        });
        if (formInputs.length > 0) continue;

        const txt = (dlg.innerText || '').replace(/\s+/g, ' ').trim();
        if (!txt || NEVER_RE.test(txt)) continue;

        if (LANG_RE.test(txt)) {
          const btns = [...dlg.querySelectorAll('button, a, [role="button"]')].filter(isNodeVis);
          const pick =
            btns.find((b) => /continue\s+in\s+english|english/i.test((b.innerText || '').trim())) ||
            btns.find((b) => /русск|russian|ok|close/i.test((b.innerText || '').trim()));
          if (pick) { pick.click(); dismissed = true; }
          continue;
        }

        const remotePopupKws = Array.isArray(state.remoteHints?.harmlessPopupKeywords) ? state.remoteHints.harmlessPopupKeywords : [];
        const txtLower = txt.toLowerCase();
        const isRemoteInfo = remotePopupKws.some((kw) => kw && txtLower.includes(String(kw).toLowerCase()));
        if (INFO_RE.test(txt) || isRemoteInfo) {
          const btns = [...dlg.querySelectorAll('button, input[type="button"], a[role="button"], .close, .btn-close')].filter(isNodeVis);
          const okBtn = btns.find((b) =>
            /^(ok|okay|close|got\s+it|i\s+understand|understand|dismiss|accept|accept\s+all|agree|continue|закрыть|понятно|принять|×|✕|x)$/i.test(
              (b.innerText || b.value || b.getAttribute('aria-label') || '').trim(),
            ),
          );
          if (okBtn) { okBtn.click(); dismissed = true; }
        }
      }
    } catch {}
    return dismissed;
  }

  const LANG_OPT_RE = /^(english|español|français|deutsch|русский|中文|日本語|한국어|العربية|português|italiano|bahasa|tiếng việt|ไทย|select language|language)$/i;
  function isUtilitySiteControl(n) {
    const tag = (n.tagName || '').toUpperCase();
    const t = (n.type || '').toLowerCase();
    if (t === 'search' || n.getAttribute('role') === 'searchbox') return true;
    const idName = `${n.name || ''} ${n.id || ''} ${n.getAttribute('aria-label') || ''}`.trim();
    if (/^(?:q|s|query|search|site[-_]?search|select[-_]?language|lang)$/i.test(idName)) return true;
    if (/srch\b|search[-_]?box|passportnumbersrch/i.test(idName)) return true;
    if (n.closest('[role="search"]')) return true;
    if (n.closest('header, nav')) {
      const f = n.closest('form');
      const fCount = f ? f.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]), select, textarea').length : 0;
      if (fCount < 3) return true;
    }
    if (tag === 'SELECT' && n.options && n.options.length >= 2 && n.options.length <= 20) {
      const opts = [...n.options].map((o) => o.text.trim()).filter(Boolean);
      if (opts.length >= 2 && opts.filter((o) => LANG_OPT_RE.test(o)).length >= Math.min(2, opts.length)) {
        return true;
      }
    }
    return false;
  }

  function getActiveScope() {
    const modals = [...document.querySelectorAll('#gatekeeper-popup, .ui-dialog, .modal.show, .modal.in, .modal.d-block, [role="dialog"][aria-modal="true"]')].filter((m) => {
      if (!isNodeVis(m) || m.id === 'bp-visa-fill-root') return false;
      const controls = [...m.querySelectorAll('input, select, textarea')].filter((c) => {
        if (c.disabled) return false;
        const t = (c.type || '').toLowerCase();
        return !['hidden', 'submit', 'button', 'reset', 'image', 'search'].includes(t) && !isUtilitySiteControl(c) && isNodeVis(c);
      });
      return controls.length > 0;
    });
    return modals.length > 0 ? modals[modals.length - 1] : document;
  }

  function getActiveFormSnapshot() {
    const scope = getActiveScope();
    const nodes = scope.querySelectorAll('input, select, textarea, [role="combobox"], mat-select, angular2-multiselect, .chosen-container');
    const sigs = [];
    for (const n of nodes) {
      if (n.disabled) continue;
      if (n.closest('.chosen-drop, .cuppa-dropdown .dropdown-list')) continue;
      if (n.tagName === 'INPUT' && ['hidden', 'submit', 'button', 'reset', 'image', 'search'].includes((n.type || '').toLowerCase())) continue;
      if (isUtilitySiteControl(n)) continue;
      if (!isNodeVis(n)) continue;
      sigs.push(`${n.tagName}:${n.type || ''}:${n.name || n.id || n.placeholder || ''}`);
    }
    const scopeTag = scope === document ? 'doc' : (scope.id || scope.className || 'modal').toString().slice(0, 24);
    return {
      count: sigs.length,
      fingerprint: sigs.length ? `${location.pathname}|${scopeTag}|${sigs.join('|')}` : '',
      scope,
    };
  }

  function countVisibleFormFields() {
    return getActiveFormSnapshot().count;
  }

  function findSafeNextButton(scope) {
    const root = scope || getActiveScope();
    const BAD = /pay|submit|confirm|exit|cancel|back|modify|edit|reset|delete|clear|re-?upload/i;
    const NEXT = /^(?:continue|next(?:\s+step)?|save\s+and\s+(?:continue|next)|save\s*&\s*(?:continue|next)|proceed(?:\s+to\s+next)?|далее|продолжить|siguiente|weiter|suivant|avanti|avan[çc]ar|devam|下一步|次へ|다음)\s*[→>›»]?$/i;
    const remoteNextKws = Array.isArray(state.remoteHints?.nextButtonKeywords) ? state.remoteHints.nextButtonKeywords : [];
    const btns = [...root.querySelectorAll('button, input[type="submit"], input[type="button"], a[role="button"]')].filter(isNodeVis);
    return btns.find((b) => {
      const t = (b.innerText || b.value || '').replace(/\s+/g, ' ').trim();
      if (!t || BAD.test(t)) return false;
      if (NEXT.test(t)) return true;
      const tl = t.toLowerCase();
      return remoteNextKws.some((kw) => kw && tl === String(kw).toLowerCase());
    }) || null;
  }

  let pendingStepRescan = false;

  function triggerFillStep() {
    if (isDestroyed || state.busy || !state.hasProfile) {
      if (state.busy && !isDestroyed) pendingStepRescan = true;
      return;
    }
    dismissHarmlessPagePopups();
    const snap = getActiveFormSnapshot();
    if (snap.count === 0) return;
    const startFp = snap.fingerprint;
    const startScope = snap.scope;
    const startCount = snap.count;
    const startUrl = location.href;
    state.busy = true;
    pendingStepRescan = false;
    state.lastFilledFingerprint = startFp;
    render();
    chrome.runtime.sendMessage({ type: 'BP_FILL_CURRENT_TAB' }, (resp) => {
      if (isDestroyed) return;
      state.busy = false;
      state.lastResult = resp || { ok: false, error: 'Нет ответа от расширения' };
      const afterSnap = getActiveFormSnapshot();
      state.visibleFieldCount = afterSnap.count;

      // Did closing a modal (e.g. India Gatekeeper Congo Q-1 -> Step 1) or user navigation reveal a brand-new form?
      const scopeChanged = afterSnap.scope !== startScope;
      const majorNewForm = afterSnap.count >= startCount + 3;
      const movedToNewStep = location.href !== startUrl || (
        (pendingStepRescan || scopeChanged || majorNewForm) &&
        afterSnap.fingerprint &&
        afterSnap.fingerprint !== startFp &&
        afterSnap.count > 0
      );
      if (movedToNewStep) {
        pendingStepRescan = false;
        state.lastResult = null;
        render();
        setTimeout(() => maybeAutoFillNewStep(), 250);
        return;
      }

      // Sync fingerprint after cascade/conditional changes so MutationObserver doesn't loop
      if (afterSnap.fingerprint) {
        state.lastFilledFingerprint = afterSnap.fingerprint;
      }
      if (resp?.ok && resp.filledCount > 0 && resp.reviewCount === 0 && resp.blockedCount === 0 && !resp.dangerousYesCount) {
        const nextBtn = findSafeNextButton(afterSnap.scope);
        if (nextBtn) {
          nextBtn.style.outline = '3px solid #0284c7';
          nextBtn.style.outlineOffset = '2px';
          state.lastResult.nextBtnLabel = (nextBtn.innerText || nextBtn.value || 'Continue').trim();
        }
      }
      render();
    });
  }

  // Smartly locate the entry "Apply / Start / Arrival Card" button on ALL 48 official visa & arrival portals
  function findPortalStartControl() {
    const host = location.hostname.toLowerCase();
    const isVis = (el) => {
      if (!el) return false;
      const st = window.getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
      const r = el.getBoundingClientRect();
      return r.width > 24 && r.height > 16;
    };
    const normTxt = (el) => (el.innerText || el.value || el.getAttribute('aria-label') || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim();

    if (host.includes('indianvisaonline.gov.in')) {
      const hit = [...document.querySelectorAll('a, button, input[type="button"], input[type="submit"]')].find(
        (el) => isVis(el) && (/apply\s+here\s+for\s+e-?visa/i.test(normTxt(el)) || /\/evisa\/Registration/i.test(el.getAttribute('href') || '')),
      );
      if (hit) return { el: hit, label: normTxt(hit).slice(0, 42) || 'Apply here for e-Visa' };
    }

    if (host.includes('s.nia.gov.cn')) {
      const hit = [...document.querySelectorAll('div, button, a, span')].find((el) => {
        if (!isVis(el)) return false;
        const r = el.getBoundingClientRect();
        const t = normTxt(el);
        return r.width > 120 && r.width < 560 && r.height > 40 && r.height < 260 &&
          /arrival\s+card\s+filling|заполнение\s+(?:карты|въездной)|декларация\s+о\s+въезде|принято\s+к\s+сведению|i\s+have\s+read|declaraci[óo]n\s+de\s+entrada|入境卡填报|已阅读/i.test(t) &&
          !/border|fronteriz|пригранич|resident/i.test(t);
      });
      if (hit) return { el: hit, label: normTxt(hit).slice(0, 42) };
    }

    if (host.includes('eservices.ica.gov.sg')) {
      // Singapore SGAC has TWO "Fill in Manually" buttons: left card is "I am a Resident", right card is "I am a Visitor"!
      const visitorCard = [...document.querySelectorAll('div, section, article')].find((el) => {
        if (!isVis(el)) return false;
        const t = normTxt(el);
        return /i\s+am\s+a\s+visitor/i.test(t) && !/i\s+am\s+a\s+resident/i.test(t) && /fill\s+in\s+manually/i.test(t);
      });
      if (visitorCard) {
        const vBtn = [...visitorCard.querySelectorAll('a, button, [role="button"]')].find(
          (el) => isVis(el) && /fill\s+in\s+manually/i.test(normTxt(el)),
        );
        if (vBtn) return { el: vBtn, label: 'I am a Visitor → Fill in Manually' };
      }
      const hit = [...document.querySelectorAll('a, button, [role="button"]')].find(
        (el) => isVis(el) && /continue\s+in\s+english|foreign\s+visitors|individual\s+submission/i.test(normTxt(el)),
      );
      if (hit) return { el: hit, label: normTxt(hit).slice(0, 42) };
    }

    if (host.includes('prearrival.immigration.gov.vn')) {
      const hit = [...document.querySelectorAll('a, button, [role="button"]')].find(
        (el) => isVis(el) && /create\s*&\s*submit|skip\s+scan|skip\b/i.test(normTxt(el)),
      );
      if (hit) return { el: hit, label: normTxt(hit).slice(0, 42) };
    }

    if (host.includes('allindonesia.imigrasi.go.id') || host.includes('evisa.imigrasi.go.id')) {
      const hit = [...document.querySelectorAll('a, button, [role="button"]')].find(
        (el) => isVis(el) && /foreign\s+visitor|apply\b|start\b/i.test(normTxt(el)),
      );
      if (hit) return { el: hit, label: normTxt(hit).slice(0, 42) };
    }

    const BAD_RE = /\bpay\b|status|check\s+status|verify|print|sample|instruction|faq|login|sign\s+in(?!\s+as\s+guest)|border\s+resident|fronteriz|cancel|\bback\b|\bhome\b|privacy|cookie|contact|about|edit\s+existing|update\s+e-?arrival/i;
    const PRIORITY_PATTERNS = [
      /apply\s+here\s+for\s+e-?visa/i,
      /no,?\s*this\s+is\s+my\s+first\s+time/i,
      /apply\s+for\s+(?:an\s+)?individual/i,
      /apply\s+for\s+unsponsored/i,
      /create\s+new\s+application/i,
      /individual\s+application/i,
      /create\s*&\s*submit/i,
      /submit\s+e-?arrival/i,
      /submit\s+arrival\s+card/i,
      /sign\s+in\s+as\s+guest/i,
      /e-?visa\s+for\s+foreigners/i,
      /e-?ticket\s+application|solicitud\s+de\s+e-?ticket/i,
      /start\s+your\s+declaration|complete\s+your\s+declaration/i,
      /start\s+new\s+form/i,
      /let'?s\s+start/i,
      /new\s+registration/i,
      /tourist\s+e-?visa/i,
      /travel\s+authorization/i,
      /crear\s+formulario|nueva\s+solicitud|заполнить\s+анкету|подать\s+заявку/i,
      /foreign\s+visitor/i,
      /start\s+(?:a\s+)?(?:new\s+)?(?:application|declaration|form)/i,
      /new\s+application/i,
      /^arrival\s+card$/i,
      /fill\s+(?:out|in)\s+(?:form|declaration|card)/i,
      /^register$/i,
      /^apply\s+(?:now|online|here)$/i,
      /^start(?:\s+now)?$/i,
      /^apply$/i,
      /^my\s+device$/i,
    ];
    const candidates = [...document.querySelectorAll('a, button, [role="button"], input[type="button"], input[type="submit"]')].filter((el) => {
      if (!isVis(el)) return false;
      const t = normTxt(el);
      return t.length >= 4 && t.length <= 72 && !BAD_RE.test(t);
    });
    // Server-provided declarative start button keywords (checked first so portal text updates work instantly!)
    const remoteStartKws = Array.isArray(state.remoteHints?.startButtonKeywords) ? state.remoteHints.startButtonKeywords : [];
    for (const kw of remoteStartKws) {
      const lowKw = String(kw || '').trim().toLowerCase();
      if (!lowKw) continue;
      const hit = candidates.find((el) => normTxt(el).toLowerCase().includes(lowKw));
      if (hit) return { el: hit, label: normTxt(hit).slice(0, 42) };
    }
    for (const re of PRIORITY_PATTERNS) {
      const hit = candidates.find((el) => re.test(normTxt(el)));
      if (hit) return { el: hit, label: normTxt(hit).slice(0, 42) };
    }
    return null;
  }

  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function safeBackpackUrl(raw, fallback = 'https://backpack.travel/') {
    try {
      const u = new URL(String(raw || ''));
      if (u.protocol === 'https:' && u.hostname === 'backpack.travel') return u.href;
    } catch {}
    return fallback;
  }

  async function copyTextReliable(text) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {}
    try {
      // Mount fallback textarea strictly inside the CLOSED Shadow DOM so page MutationObservers cannot read copied PII
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
      shadow.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return Boolean(ok);
    } catch {
      return false;
    }
  }

  function clampHostPosition() {
    if (!host.style.left || host.style.left === 'auto') return;
    const curL = parseFloat(host.style.left) || 16;
    const curT = parseFloat(host.style.top) || 16;
    const maxL = Math.max(8, window.innerWidth - (state.collapsed ? 64 : 120));
    const maxT = Math.max(8, window.innerHeight - 64);
    host.style.left = `${Math.max(6, Math.min(maxL, curL))}px`;
    host.style.top = `${Math.max(6, Math.min(maxT, curT))}px`;
  }
  window.addEventListener('resize', clampHostPosition);

  function render() {
    if (isDestroyed) return;
    if (state.collapsed) {
      rootEl.innerHTML = `
        <button class="fab" id="btnExpand" title="Открыть eVisa Autofill Helper">
          <img src="${ICON_URL}" alt="eVisa Autofill Helper" />
          ${state.visibleFieldCount > 0 ? `<span class="fab-badge">${state.visibleFieldCount}</span>` : ''}
        </button>
      `;
      rootEl.querySelector('#btnExpand')?.addEventListener('click', () => {
        state.collapsed = false;
        clampHostPosition();
        render();
      });
      return;
    }

    const p = state.portal || { title: location.hostname, docType: 'Online Form', flagPath: 'flags/_globe.svg' };
    const flagUrl = chrome.runtime.getURL(p.flagPath || 'flags/_globe.svg');
    const s = state.summary || {};
    const ui = state.remoteHints?.ui || {};
    const t = (k, fb) => ui[k] || fb;

    const paxHtml = state.hasProfile
      ? `<div class="pax-box">
          <div style="min-width:0;flex:1;">
            <div class="pax-name">${esc(s.fullName || 'Passport')}${state.paxCount > 1 ? ` (+${state.paxCount - 1})` : ''}</div>
            <div class="pax-meta">${esc([s.passportNumber, s.nationality, s.birthDate].filter(Boolean).join(' • '))}</div>
          </div>
          <button type="button" class="link-btn" id="btnOpenSetup">${esc(t('ovEdit', 'Изменить'))}</button>
        </div>`
      : `<div class="pax-box empty">
          <div>
            <div class="pax-name">${esc(t('ovNoPassport', 'Паспорт ещё не загружен'))}</div>
            <div class="pax-meta">${esc(t('ovNoPassportSub', 'Загрузите фото паспорта один раз'))}</div>
          </div>
          <button type="button" class="link-btn" id="btnOpenSetup">${esc(t('ovUpload', 'Загрузить'))}</button>
        </div>`;

    let consentHtml = '';
    if (!state.disclaimerAccepted) {
      consentHtml = `<label class="consent-box">
        <input type="checkbox" id="chkOvAcceptDisclaimer" />
        <span>${esc(t('disclaimerAcceptLabel', 'Понимаю и согласен: это всего лишь помощник. За все заполненные поля и отправку анкеты я несу ответственность сам, backpack.travel не несёт ответственности.'))}</span>
      </label>`;
    }

    let actionHtml = '';
    const startCtrl = state.visibleFieldCount === 0 ? findPortalStartControl() : null;
    const isStepDoneClean = Boolean(
      state.lastResult?.ok &&
      state.lastResult.filledCount > 0 &&
      state.lastResult.reviewCount === 0 &&
      state.lastResult.blockedCount === 0 &&
      !state.lastResult.dangerousYesCount,
    );
    if (!state.hasProfile) {
      actionHtml = `<button type="button" class="cta secondary" id="btnOpenSetupMain">${esc(t('ovUploadMain', 'Загрузить паспорт и данные'))}</button>`;
    } else if (!state.disclaimerAccepted) {
      actionHtml = `<button type="button" class="cta" id="btnFillNow" disabled>
        ${esc(t('ovFillStep', 'Заполнить этот шаг'))}${state.visibleFieldCount > 0 ? ` (${state.visibleFieldCount})` : ''}
      </button>`;
    } else if (state.visibleFieldCount === 0 && startCtrl) {
      actionHtml = `<button type="button" class="cta" id="btnAutoStartPortal">${esc(t('ovStartPortal', 'Открыть анкету (Шаг 1)'))} &rarr;</button>
        <div class="hint-box" style="font-size:11px;padding:6px 9px;">${esc(t('ovFoundBtn', 'Нашли кнопку на странице:'))} <strong>«${esc(startCtrl.label)}»</strong></div>`;
    } else if (state.visibleFieldCount === 0) {
      actionHtml = `<div class="hint-box">${esc(t('ovNoFieldsHint', 'Пролистайте страницу и нажмите кнопку начала анкеты — как появятся поля, заполним их автоматически.'))}</div>`;
    } else if (isStepDoneClean) {
      const nextLbl = state.lastResult.nextBtnLabel || 'Continue';
      actionHtml = `<div style="display:flex;gap:6px;align-items:center;">
        <div style="flex:1;padding:9px 10px;border-radius:9px;background:#065f46;color:#fff;font-weight:700;font-size:12.5px;text-align:center;">
          ${esc(t('ovFilled', 'Заполнено'))} ${state.lastResult.filledCount} ${esc(t('ovOf', 'из'))} ${state.lastResult.totalFields} &rarr; ${esc(t('ovPressNext', 'жмите'))} «${esc(nextLbl)}»
        </div>
        <button type="button" class="link-btn" id="btnFillNow">${esc(t('ovRetry', 'Повторить'))}</button>
      </div>`;
    } else {
      actionHtml = `<button type="button" class="cta" id="btnFillNow" ${state.busy ? 'disabled' : ''}>
        ${state.busy ? esc(t('ovFilling', 'Заполняем поля...')) : `${esc(t('ovFillStep', 'Заполнить этот шаг'))} (${state.visibleFieldCount})`}
      </button>`;
    }

    let resultHtml = '';
    if (state.lastResult && !isStepDoneClean) {
      const r = state.lastResult;
      if (!r.ok) {
        resultHtml = `<div class="result-box danger"><strong>Error:</strong> ${esc(r.error || 'Try again')}</div>`;
      } else if (r.dangerousYesCount > 0) {
        resultHtml = `<div class="result-box danger">
          <strong>${esc(t('ovDangerTitle', 'ОСТОРОЖНО — НЕ НАЖИМАЙТЕ «Yes»!'))}</strong>
          <span>${esc(t('ovDangerText', 'На странице опасные вопросы (Конго / карантин / болезни / судимость / депортация). Для обычного туриста везде нужно «No».'))}</span>
          <button type="button" class="cta" id="btnFlipDangerNo" style="margin-top:6px;background:#059669;box-shadow:none;padding:8px 10px;font-size:12px;">
            ${esc(t('ovDangerBtn', 'Поставить везде «No» (подтверждаю)'))}
          </button>
        </div>`;
      } else if (r.filledCount === 0 && r.blockedCount > 0 && r.reviewCount === 0) {
        resultHtml = `<div class="result-box ${r.autoFlippedDangerYesCount > 0 ? '' : 'warn'}">
          <strong>${esc(t('ovBlockedManual', 'Заполните вручную (капча / подтверждение / оплата):'))} ${r.blockedCount}</strong>
          <div style="font-size:11px;opacity:0.9;">${esc(t('ovVerifyHint', 'Проверьте все поля вручную перед отправкой — ваши правки мы не перезапишем.'))}</div>
        </div>`;
      } else {
        const cls = r.filledCount > 0 ? 'result-box' : 'result-box warn';
        const reviewTags = (r.reviewLabels || []).length
          ? `<div style="margin-top:3px;font-size:11px;"><strong>${esc(t('ovReviewManual', 'Проверьте вручную:'))}</strong><div class="tags">${r.reviewLabels.map((l) => `<span class="tag">${esc(l)}</span>`).join('')}</div></div>`
          : '';
        const blockedNote = r.blockedCount > 0
          ? `<div style="font-size:11px;opacity:0.9;">${esc(t('ovBlockedManual', 'Заполните вручную (капча / подтверждение / оплата):'))} ${r.blockedCount}</div>`
          : '';
        resultHtml = `<div class="${cls}">
          <strong>${esc(t('ovFilled', 'Заполнено'))} ${r.filledCount} ${esc(t('ovOf', 'из'))} ${r.totalFields} ${esc(t('ovFields', 'полей'))}</strong>
          ${reviewTags}
          ${blockedNote}
          <div style="font-size:11px;opacity:0.85;margin-top:2px;">${esc(t('ovVerifyHint', 'Проверьте все поля вручную перед отправкой — ваши правки мы не перезапишем.'))}</div>
        </div>`;
      }
    }

    const copyPairs = [
      ['Паспорт', s.passportNumber],
      ['Фамилия', s.surname],
      ['Имя', s.givenNames],
      ['Дата рожд.', s.birthDate],
      ['Email', s.email],
      ['Телефон', s.phone],
      ['Рейс', s.flightNumber],
      ['Отель', s.hotelName],
    ].filter(([, v]) => Boolean(v));

    const copyHtml = state.hasProfile && copyPairs.length > 0
      ? `<div class="copy-wrap">
          <button type="button" class="copy-toggle" id="btnToggleCopy">
            <span>${esc(t('ovCopyToggle', 'Скопировать поле вручную'))}</span>
            <span>${state.copyOpen ? '▲' : '▼'}</span>
          </button>
          <div class="copy-grid ${state.copyOpen ? '' : 'hidden'}">
            ${copyPairs.map(([k, v]) => `
              <button type="button" class="copy-chip" data-copy-val="${esc(v)}" data-copy-key="${esc(k)}">
                <small>${esc(state.copiedKey === k ? t('ovCopied', 'Скопировано!') : k)}</small>
                <span>${esc(v)}</span>
              </button>`).join('')}
          </div>
        </div>`
      : '';

    let feedbackHtml = '';
    if (state.disclaimerAccepted && state.lastResult && state.lastResult.ok && state.lastResult.totalFields > 0) {
      if (state.feedbackState === 'sent_ok' || state.feedbackState === 'sent_broken') {
        const thanksTxt = state.feedbackState === 'sent_broken'
          ? t('fbThanksBroken', 'Спасибо! Проверим эту страницу.')
          : t('fbThanksOk', 'Спасибо! Учли.');
        feedbackHtml = `<div class="fb-done">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#059669" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
          <span>${esc(thanksTxt)}</span>
        </div>`;
      } else {
        const showComment = state.feedbackState === 'ask_comment' || state.feedbackState === 'sending';
        const isSending = state.feedbackState === 'sending';
        feedbackHtml = `<div class="fb-box">
          <div class="fb-head">
            ${esc(t('fbPrompt', 'Удалось заполнить анкету?'))}
            <span class="fb-hint">${esc(t('fbHint', '(помогает нам проверить, если что-то поменяли на визовой странице)'))}</span>
          </div>
          <div class="fb-actions">
            <button type="button" class="fb-btn yes" id="btnFbYes" ${isSending ? 'disabled' : ''}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#16a34a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
              ${esc(t('fbYes', 'Да'))}
            </button>
            <button type="button" class="fb-btn no ${showComment ? 'active' : ''}" id="btnFbNo" ${isSending ? 'disabled' : ''}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#dc2626" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
              ${esc(t('fbNo', 'Нет, проблема'))}
            </button>
          </div>
          ${showComment ? `
            <div class="fb-form">
              <input type="text" class="fb-input" id="inpFbComment" maxlength="240" value="${esc(state.feedbackComment)}" placeholder="${esc(t('fbCommentPlaceholder', 'Что не заполнилось? (необязательно, без личных данных)'))}" />
              <button type="button" class="fb-send" id="btnFbSend" ${isSending ? 'disabled' : ''}>${esc(t('fbSend', 'Отправить'))}</button>
            </div>` : ''}
        </div>`;
      }
    }

    rootEl.innerHTML = `
      <div class="card" dir="${esc(ui.dir || 'ltr')}">
        <div class="head" id="dragHandle" title="Drag">
          <img class="logo" src="${LOGO_URL}" alt="eVisa Autofill Helper" />
          <div class="head-actions">
            <button type="button" class="icon-btn" id="btnCollapse" title="Minimize">&minus;</button>
            <button type="button" class="icon-btn" id="btnClose" title="Close">&times;</button>
          </div>
        </div>
        <div class="body">
          <div class="site-row">
            <img class="flag" src="${flagUrl}" alt="" />
            <div style="min-width:0;flex:1;">
              <div class="site-title">${esc(p.title)}</div>
              <div class="site-sub">${esc([p.docType, p.feeText].filter(Boolean).join(' • '))}</div>
            </div>
          </div>
          ${paxHtml}
          ${consentHtml}
          ${actionHtml}
          ${resultHtml}
          ${feedbackHtml}
          ${copyHtml}
        </div>
        <div class="disclaimer">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#d97706" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
            <line x1="12" y1="9" x2="12" y2="13"/>
            <line x1="12" y1="17" x2="12.01" y2="17"/>
          </svg>
          <span><strong>${esc(t('ovDisclaimerStrong', 'Помощник от рутины.'))}</strong> ${esc(t('ovDisclaimerBody', 'Анкету заполняете и проверяете вы сами — мы не несём ответственности за ошибки заполнения.'))}</span>
        </div>
        <div class="foot">
          <div class="foot-brand">
            <span>${esc(state.remoteHints?.brand?.brandBy || 'от')}</span>
            <a href="${esc(safeBackpackUrl(state.remoteHints?.brand?.brandUrl, 'https://backpack.travel/'))}" target="_blank" rel="noopener noreferrer" title="backpack.travel">
              <img src="${BP_LOGO_URL}" alt="backpack.travel" /><span class="tld">.travel</span>
            </a>
          </div>
          <div class="foot-links">
            ${(Array.isArray(state.remoteHints?.footerLinks) && state.remoteHints.footerLinks.length > 0
              ? state.remoteHints.footerLinks
              : [
                  { shortLabel: 'Визы', url: 'https://backpack.travel/ru/visa-free/' },
                  { shortLabel: 'Правила въезда', url: 'https://backpack.travel/ru/entry-rules/' },
                  { shortLabel: 'Страны', url: 'https://backpack.travel/ru/countries/' },
                  { shortLabel: 'Маршруты', url: 'https://backpack.travel/ru/routes/' },
                ]
            ).map((l) => `<a href="${esc(safeBackpackUrl(l.url, 'https://backpack.travel/'))}" target="_blank" rel="noopener noreferrer">${esc(l.shortLabel || l.label)}</a>`).join('<span class="sep">&bull;</span>')}
          </div>
        </div>
      </div>
    `;

    rootEl.querySelector('#btnCollapse')?.addEventListener('click', () => {
      state.collapsed = true;
      render();
    });
    rootEl.querySelector('#btnClose')?.addEventListener('click', () => {
      cleanupOverlay();
    });
    const openSetup = () => chrome.runtime.sendMessage({ type: 'BP_OPEN_SIDEPANEL' });
    rootEl.querySelector('#btnOpenSetup')?.addEventListener('click', openSetup);
    rootEl.querySelector('#btnOpenSetupMain')?.addEventListener('click', openSetup);

    rootEl.querySelector('#btnAutoStartPortal')?.addEventListener('click', () => {
      const hit = findPortalStartControl();
      if (!hit?.el) return;
      try {
        hit.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        hit.el.style.outline = '3px solid #0284c7';
        hit.el.style.outlineOffset = '3px';
      } catch {}
      setTimeout(() => {
        hit.el.click();
        setTimeout(() => {
          dismissHarmlessPagePopups();
          state.visibleFieldCount = countVisibleFormFields();
          render();
          maybeAutoFillNewStep();
        }, 900);
      }, 150);
    });

    rootEl.querySelector('#chkOvAcceptDisclaimer')?.addEventListener('change', (ev) => {
      const checked = Boolean(ev.target?.checked);
      if (!checked) return;
      chrome.runtime.sendMessage({ type: 'BP_SET_DISCLAIMER_ACCEPTED', accepted: true }, (resp) => {
        if (isDestroyed) return;
        if (resp?.ok) {
          state.disclaimerAccepted = true;
          render();
          maybeAutoFillNewStep();
        }
      });
    });

    rootEl.querySelector('#btnFillNow')?.addEventListener('click', () => {
      if (!state.disclaimerAccepted) return;
      triggerFillStep();
    });

    rootEl.querySelector('#btnFlipDangerNo')?.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'BP_FLIP_DANGER_YES_TO_NO' }, (resp) => {
        if (isDestroyed) return;
        if (resp?.ok) {
          state.lastResult = {
            ...(state.lastResult || { ok: true, totalFields: state.visibleFieldCount, filledCount: 0, reviewCount: 0, blockedCount: 0 }),
            dangerousYesCount: 0,
            autoFlippedDangerYesCount: resp.flipped || 0,
          };
          render();
        }
      });
    });

    const sendPortalFeedback = (status, comment = '') => {
      state.feedbackState = 'sending';
      render();
      chrome.runtime.sendMessage({
        type: 'BP_SEND_PORTAL_FEEDBACK',
        portalId: state.portal?.id || '',
        portalHost: location.hostname,
        status,
        filledCount: state.lastResult?.filledCount ?? 0,
        totalFields: state.lastResult?.totalFields ?? 0,
        comment,
      }, () => {
        if (isDestroyed) return;
        state.feedbackState = status === 'broken' ? 'sent_broken' : 'sent_ok';
        state.feedbackComment = '';
        render();
      });
    };

    rootEl.querySelector('#btnFbYes')?.addEventListener('click', () => {
      sendPortalFeedback('ok', '');
    });
    rootEl.querySelector('#btnFbNo')?.addEventListener('click', () => {
      state.feedbackState = 'ask_comment';
      render();
      rootEl.querySelector('#inpFbComment')?.focus();
    });
    rootEl.querySelector('#inpFbComment')?.addEventListener('input', (ev) => {
      state.feedbackComment = String(ev.target?.value || '').slice(0, 240);
    });
    rootEl.querySelector('#inpFbComment')?.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        sendPortalFeedback('broken', state.feedbackComment);
      }
    });
    rootEl.querySelector('#btnFbSend')?.addEventListener('click', () => {
      sendPortalFeedback('broken', state.feedbackComment);
    });

    rootEl.querySelector('#btnToggleCopy')?.addEventListener('click', () => {
      state.copyOpen = !state.copyOpen;
      render();
    });

    rootEl.querySelectorAll('[data-copy-val]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const v = btn.getAttribute('data-copy-val') || '';
        const k = btn.getAttribute('data-copy-key') || '';
        const ok = await copyTextReliable(v);
        if (!ok) return;
        state.copiedKey = k;
        render();
        setTimeout(() => {
          if (state.copiedKey === k) {
            state.copiedKey = '';
            render();
          }
        }, 1200);
      });
    });

    const dragHandle = rootEl.querySelector('#dragHandle');
    if (dragHandle) {
      dragHandle.addEventListener('mousedown', (ev) => {
        if (ev.target?.closest?.('button')) return;
        ev.preventDefault();
        const rect = host.getBoundingClientRect();
        const startX = ev.clientX;
        const startY = ev.clientY;
        const startLeft = rect.left;
        const startTop = rect.top;
        host.style.right = 'auto';
        host.style.left = `${startLeft}px`;
        host.style.top = `${startTop}px`;
        const onMove = (e) => {
          const nx = Math.max(6, Math.min(window.innerWidth - 80, startLeft + (e.clientX - startX)));
          const ny = Math.max(6, Math.min(window.innerHeight - 60, startTop + (e.clientY - startY)));
          host.style.left = `${nx}px`;
          host.style.top = `${ny}px`;
        };
        const onUp = () => {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });
    }
  }

  function maybeAutoFillNewStep() {
    if (isDestroyed || !state.autoFillOn || !state.hasProfile || !state.disclaimerAccepted) return;
    const snap = getActiveFormSnapshot();
    if (snap.count > 0 && snap.fingerprint && snap.fingerprint !== state.lastFilledFingerprint) {
      if (state.busy) {
        pendingStepRescan = true;
        return;
      }
      triggerFillStep();
    }
  }

  function refreshState() {
    if (isDestroyed) return;
    dismissHarmlessPagePopups();
    const snap = getActiveFormSnapshot();
    state.visibleFieldCount = snap.count;
    chrome.runtime.sendMessage({ type: 'BP_GET_OVERLAY_STATE' }, (resp) => {
      if (isDestroyed) return;
      if (chrome.runtime.lastError || !resp?.ok) {
        render();
        return;
      }
      const nextHash = JSON.stringify(resp.summary || {});
      const profileChanged = state.profileHash && nextHash !== state.profileHash;
      state.hasProfile = resp.hasProfile;
      state.disclaimerAccepted = Boolean(resp.disclaimerAccepted);
      state.paxCount = resp.paxCount || 1;
      state.summary = resp.summary || {};
      state.profileHash = nextHash;
      state.portal = resp.portal || null;
      state.remoteHints = resp.remoteHints || null;
      if (profileChanged) {
        // User updated hotel/flight/email/passport in Side Panel -> re-fill any remaining empty fields cleanly
        state.lastFilledFingerprint = '';
      }
      render();
      maybeAutoFillNewStep();
    });
  }

  // Watch SPA step transitions, modals, and display/class toggles — auto-dismiss popups & auto-fill new steps!
  let lastUrl = location.href;
  let lastFp = '';
  let scanTimer = null;
  const scheduleScan = (mutations) => {
    if (isDestroyed) return;
    if (Array.isArray(mutations) && mutations.every((m) => m.target === host || host.contains(m.target))) {
      return;
    }
    clearTimeout(scanTimer);
    scanTimer = setTimeout(() => {
      if (isDestroyed) return;
      dismissHarmlessPagePopups();
      const snap = getActiveFormSnapshot();
      const urlChanged = location.href !== lastUrl;
      const fpChanged = snap.fingerprint !== lastFp;
      if (urlChanged || fpChanged) {
        lastUrl = location.href;
        lastFp = snap.fingerprint;
        state.visibleFieldCount = snap.count;
        if (snap.fingerprint !== state.lastFilledFingerprint) {
          state.lastResult = null;
        }
        render();
        maybeAutoFillNewStep();
      }
    }, 520);
  };

  const mo = new MutationObserver(scheduleScan);
  const startObserve = () => {
    if (isDestroyed || !document.body) return;
    document.body.appendChild(host);
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'hidden', 'aria-hidden'],
    });
    refreshState();
    setTimeout(dismissHarmlessPagePopups, 1100);
  };

  if (document.body) {
    startObserve();
  } else {
    document.addEventListener('DOMContentLoaded', startObserve, { once: true });
  }

  const onRuntimeMessage = (msg, _sender, sendResponse) => {
    if (isDestroyed) return;
    if (msg?.type === 'BP_REFRESH_OVERLAY') {
      refreshState();
    } else if (msg?.type === 'BP_WAKE_OVERLAY') {
      state.collapsed = false;
      clampHostPosition();
      refreshState();
      sendResponse?.({ ok: true });
    }
  };
  chrome.runtime.onMessage.addListener(onRuntimeMessage);

  function cleanupOverlay() {
    isDestroyed = true;
    clearTimeout(scanTimer);
    mo.disconnect();
    window.removeEventListener('resize', clampHostPosition);
    document.removeEventListener('input', onHumanEdit, true);
    document.removeEventListener('change', onHumanEdit, true);
    try { chrome.runtime.onMessage.removeListener(onRuntimeMessage); } catch {}
    host.remove();
    window.__BP_VISA_FILL_OVERLAY_MOUNTED__ = false;
  }
  window.__BP_VISA_FILL_CLEANUP__ = cleanupOverlay;
})();
