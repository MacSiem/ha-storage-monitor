/* HA Tools split — ha-storage-monitor v5.4.7 (2026-12-24) — single-tool standalone repo */
(function() {
'use strict';

const _esc = ((s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]));

/**
 * HA Storage Monitor - storage overview for Home Assistant
 * Shows host disk usage, Supervisor backup and add-on sizes, Recorder database and
 * integration overview, optional recorded storage history and cleanup review prompts.
 */
/* ===== HA Tools split — inline shared infrastructure ===== */
// Bento Design System CSS (inline copy — keeps tool standalone)
const HA_STORAGE_MONITOR_BENTO_CSS = `
/* ═══════════════════════════════════════════════
   HA Tools — Bento Design System v2.0 (Premium)
   ═══════════════════════════════════════════════ */

/* keyboard a11y */
:focus-visible { outline: 2px solid var(--bento-primary, #6366f1); outline-offset: 2px; border-radius: 3px; }

:host {
  /* Brand palette — diamond top, gradient-friendly */
  --bento-primary: #6366f1;
  --bento-primary-2: #8b5cf6;
  --bento-primary-3: #ec4899;
  --bento-primary-hover: #4f46e5;
  --bento-primary-light: rgba(99, 102, 241, 0.08);
  --bento-primary-glow: rgba(99, 102, 241, 0.35);
  --bento-success: #10B981;
  --bento-success-light: rgba(16, 185, 129, 0.10);
  --bento-success-border: rgba(16, 185, 129, 0.25);
  --bento-error: #EF4444;
  --bento-error-light: rgba(239, 68, 68, 0.10);
  --bento-error-border: rgba(239, 68, 68, 0.25);
  --bento-warning: #F59E0B;
  --bento-warning-light: rgba(245, 158, 11, 0.10);
  --bento-warning-border: rgba(245, 158, 11, 0.25);
  --bento-info: #06b6d4;
  --bento-info-light: rgba(6, 182, 212, 0.10);
  --bento-info-border: rgba(6, 182, 212, 0.25);
  /* Text needs 4.5:1 on the light tints; the fills and borders keep the bright colours. */
  --primary-text: color-mix(in srgb, var(--primary-color, #2563eb) 60%, var(--primary-text-color, #0c0a09));
  --success-text: #047857;
  --warning-text: #92400e;
  --error-text: #b91c1c;
  --note-text: color-mix(in srgb, var(--bento-text-secondary) 80%, var(--bento-text));

  /* Theme */
  --bento-bg:     var(--primary-background-color, #fafaf9);
  --bento-bg-2:   var(--card-background-color, #f5f5f4);
  --bento-card:   var(--card-background-color, #ffffff);
  --bento-glass:  rgba(255, 255, 255, 0.7);
  --bento-border: var(--divider-color, #e7e5e4);
  --bento-border-strong: rgba(0, 0, 0, 0.08);
  --bento-text:           var(--primary-text-color,   #0c0a09);
  --bento-text-secondary: var(--secondary-text-color, #57534e);
  --bento-text-muted:     var(--disabled-text-color,  #a8a29e);

  /* Radii */
  --bento-radius-xs: 8px;
  --bento-radius-sm: 12px;
  --bento-radius-md: 18px;
  --bento-radius-lg: 24px;
  --bento-radius-pill: 999px;

  /* Shadows — modern, layered */
  --bento-shadow-sm: 0 1px 2px rgba(0,0,0,0.04), 0 1px 3px rgba(0,0,0,0.02);
  --bento-shadow-md: 0 4px 12px rgba(0,0,0,0.05), 0 2px 6px rgba(0,0,0,0.03);
  --bento-shadow-lg: 0 24px 48px -12px rgba(0,0,0,0.10), 0 12px 24px -8px rgba(0,0,0,0.05);
  --bento-shadow-glow: 0 0 0 1px rgba(99,102,241,0.15), 0 8px 32px -8px rgba(99,102,241,0.25);

  /* Gradients */
  --bento-grad-primary: linear-gradient(135deg, #6366f1, #8b5cf6);
  --bento-grad-rainbow: linear-gradient(135deg, #6366f1 0%, #8b5cf6 50%, #ec4899 100%);
  --bento-grad-success: linear-gradient(135deg, #10b981, #34d399);
  --bento-grad-error:   linear-gradient(135deg, #ef4444, #f87171);
  --bento-grad-warning: linear-gradient(135deg, #f59e0b, #fbbf24);

  /* Motion */
  --bento-trans-fast: 0.15s cubic-bezier(0.4, 0, 0.2, 1);
  --bento-trans:      0.25s cubic-bezier(0.4, 0, 0.2, 1);
  --bento-trans-slow: 0.4s cubic-bezier(0.4, 0, 0.2, 1);

  /* Typography */
  font-family: "Inter", -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", system-ui, sans-serif;
  font-feature-settings: "cv11" 1, "ss01" 1;
  letter-spacing: -0.01em;
  display: block;
  color: var(--bento-text);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

/* ── Dark mode ───────────────────────────────── */
:host(.bento-dark) {
    --bento-bg:     var(--primary-background-color, #0a0a0f);
    --bento-bg-2:   var(--card-background-color,    #111119);
    --bento-card:   var(--card-background-color,    #16161f);
    --bento-glass:  rgba(22, 22, 31, 0.7);
    --bento-border: var(--divider-color,            #27272f);
    --bento-border-strong: rgba(255, 255, 255, 0.08);
    --bento-text:           var(--primary-text-color,   #fafaf9);
    --bento-text-secondary: var(--secondary-text-color, #d6d3d1);
    --bento-text-muted:     var(--disabled-text-color,  #78716c);
    --bento-primary:        #818cf8;
    --bento-primary-2:      #a78bfa;
    --bento-primary-3:      #f472b6;
    --bento-primary-light:  rgba(129, 140, 248, 0.12);
    --bento-primary-glow:   rgba(129, 140, 248, 0.45);
    --bento-success: #34d399;
    --bento-success-light:  rgba(52, 211, 153, 0.12);
    --bento-success-border: rgba(52, 211, 153, 0.30);
    --bento-error:   #f87171;
    --bento-error-light:    rgba(248, 113, 113, 0.12);
    --bento-error-border:   rgba(248, 113, 113, 0.30);
    --bento-warning: #fbbf24;
    --bento-warning-light:  rgba(251, 191, 36, 0.12);
    --bento-warning-border: rgba(251, 191, 36, 0.30);
    --bento-info:    #22d3ee;
    --bento-info-light:     rgba(34, 211, 238, 0.12);
    --bento-info-border:    rgba(34, 211, 238, 0.30);
    --primary-text: color-mix(in srgb, var(--primary-color, #818cf8) 60%, var(--primary-text-color, #fafaf9));
    --success-text: var(--bento-success);
    --warning-text: var(--bento-warning);
    --error-text: var(--bento-error);
    --bento-shadow-sm: 0 1px 2px rgba(0,0,0,0.4);
    --bento-shadow-md: 0 4px 12px rgba(0,0,0,0.4), 0 2px 6px rgba(0,0,0,0.2);
    --bento-shadow-lg: 0 24px 48px -12px rgba(0,0,0,0.6), 0 12px 24px -8px rgba(0,0,0,0.3);
    --bento-shadow-glow: 0 0 0 1px rgba(129,140,248,0.2), 0 8px 32px -8px rgba(129,140,248,0.5);
    --bento-grad-primary: linear-gradient(135deg, #818cf8, #a78bfa);
    --bento-grad-rainbow: linear-gradient(135deg, #818cf8, #a78bfa 50%, #f472b6);
    color-scheme: dark !important;
  }
:host(.bento-dark) .card {
    background: var(--bento-card) !important; color: var(--bento-text) !important; border-color: var(--bento-border) !important;
  }
:host(.bento-dark) input, :host(.bento-dark) select, :host(.bento-dark) textarea { background: var(--bento-bg-2); color: var(--bento-text); border-color: var(--bento-border); }
:host(.bento-dark) table th { background: var(--bento-bg-2); color: var(--bento-text-secondary); border-color: var(--bento-border); }
:host(.bento-dark) table td { color: var(--bento-text); border-color: var(--bento-border); }
:host(.bento-dark) pre, :host(.bento-dark) code { background: #1e1e2e !important; color: #e2e8f0 !important; }

/* ── Reset & motion preferences ──────────────── */
* { box-sizing: border-box; }
@media (prefers-reduced-motion: reduce) { * { animation-duration: 0s !important; transition-duration: 0s !important; } }

/* ── Main Card Wrapper ───────────────────────── */
.card {
  background: var(--bento-card);
  border: 1px solid var(--bento-border);
  border-radius: var(--bento-radius-md);
  box-shadow: var(--bento-shadow-md);
  color: var(--bento-text);
  font-family: "Inter", -apple-system, BlinkMacSystemFont, sans-serif;
  position: relative;
  container-type: inline-size;
  transition: box-shadow var(--bento-trans), border-color var(--bento-trans);
}

/* ── Header ──────────────────────────────────── */
.header {
  padding: 20px 24px 0;
  display: flex; align-items: center; gap: 12px;
}

.content { padding: 20px 24px 24px; }

.tabs {
  display: flex !important; gap: 4px !important;
  padding: 4px !important;
  background: var(--bento-bg-2) !important;
  border-radius: var(--bento-radius-pill) !important;
  margin-bottom: 20px !important;
  overflow: visible !important;
  -webkit-overflow-scrolling: touch !important;
  flex-wrap: wrap !important; border-bottom: 0 !important;
  width: 100%; max-width: 100%; box-sizing: border-box;
}
.tab, .tab-button {
  padding: 8px 16px !important;
  border: none !important; background: transparent !important; cursor: pointer !important;
  font-size: 13px !important; font-weight: 600 !important;
  font-family: "Inter", -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, system-ui, sans-serif !important;
  color: var(--bento-text-secondary) !important;
  border-radius: var(--bento-radius-pill) !important;
  margin-bottom: 0 !important;
  transition: all var(--bento-trans) !important;
  white-space: nowrap !important; flex: 1 1 auto !important; text-align: center !important; min-height: 40px !important;
  letter-spacing: -0.005em !important;
}
.tab:hover, .tab-button:hover {
  color: var(--bento-text) !important;
  background: var(--bento-card) !important;
}
.tab.active, .tab-button.active {
  background: var(--bento-card) !important;
  color: var(--bento-primary) !important;
  box-shadow: var(--bento-shadow-sm) !important;
  font-weight: 700 !important;
}

@keyframes bentoFadeIn {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: translateY(0); }
}

@keyframes bentoLoad { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }

.empty-state {
  text-align: center; color: var(--bento-text-secondary);
  padding: 40px 20px; font-size: 14px;
  background: var(--bento-bg-2); border-radius: var(--bento-radius-md);
  border: 1px dashed var(--bento-border);
}

/* ── Buttons (premium) ───────────────────────── */
.refresh-btn {
  background: color-mix(in srgb, var(--primary-color, #4e9ce6) 16%, var(--card-background-color, #fff)); border: 1px solid var(--primary-color, #4e9ce6);
  border-radius: var(--bento-radius-pill); padding: 6px 14px;
  font-size: 12px; color: var(--primary-text-color, #222);
  cursor: pointer; font-weight: 600; transition: all var(--bento-trans);
  font-family: "Inter", -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, system-ui, sans-serif;
}
.refresh-btn:hover {
  background: var(--bento-card); color: var(--bento-primary);
  border-color: var(--bento-primary); transform: translateY(-1px);
  box-shadow: var(--bento-shadow-sm);
}
/* Background refresh indicator: rotation only, so no layout shift. */
.refresh-btn .refresh-icon { display: inline-block; }
.refresh-btn.is-refreshing { cursor: progress; }
.refresh-btn.is-refreshing .refresh-icon { animation: bentoSpin 1s linear infinite; }
@media (prefers-reduced-motion: reduce) { .refresh-btn.is-refreshing .refresh-icon { opacity: 0.5; } }

.tag {
  padding: 4px 12px; border-radius: var(--bento-radius-pill);
  font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; gap: 5px;
  letter-spacing: 0.04em; text-transform: uppercase;
  border: 1px solid;
}

/* ── Tables (modern) ─────────────────────────── */
table { width: 100%; border-collapse: separate; border-spacing: 0; }
th {
  background: var(--bento-bg-2); color: var(--bento-text-secondary);
  font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em;
  padding: 12px 16px; text-align: left;
  border-bottom: 1px solid var(--bento-border);
}
th:first-child { border-top-left-radius: var(--bento-radius-sm); }
th:last-child  { border-top-right-radius: var(--bento-radius-sm); }
td {
  padding: 14px 16px; border-bottom: 1px solid var(--bento-border);
  color: var(--bento-text); font-size: 13px;
}
tr { transition: background var(--bento-trans-fast); }
tr:hover td { background: var(--bento-primary-light); }
tr:last-child td { border-bottom: 0; }

/* ── Forms / Inputs ──────────────────────────── */
input, select, textarea {
  padding: 10px 14px; border: 1.5px solid var(--bento-border);
  border-radius: var(--bento-radius-xs);
  background: var(--bento-card); color: var(--bento-text);
  font-size: 14px; font-family: "Inter", -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, system-ui, sans-serif;
  transition: all var(--bento-trans); outline: none;
  letter-spacing: -0.005em;
}
input:focus, select:focus, textarea:focus {
  border-color: var(--bento-primary);
  box-shadow: 0 0 0 4px var(--bento-primary-light);
}
input::placeholder, textarea::placeholder { color: var(--bento-text-muted); }

/* ── Code blocks ─────────────────────────────── */
code {
  background: var(--bento-bg-2); padding: 2px 6px;
  border-radius: 4px; font-size: 12px;
  font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, monospace;
  border: 1px solid var(--bento-border);
}
pre {
  background: #1e1e2e; color: #e2e8f0;
  padding: 16px; border-radius: var(--bento-radius-sm);
  font-size: 12.5px; overflow-x: auto; line-height: 1.65;
  white-space: pre-wrap; word-break: break-word;
  font-family: "JetBrains Mono", ui-monospace, monospace;
  box-shadow: var(--bento-shadow-md);
}

/* ── Scrollbar ───────────────────────────────── */
::-webkit-scrollbar { width: 8px; height: 8px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: var(--bento-border); border-radius: var(--bento-radius-pill); border: 2px solid transparent; background-clip: content-box; }
::-webkit-scrollbar-thumb:hover { background: var(--bento-text-muted); background-clip: content-box; }

/* ── Animations ──────────────────────────────── */
@keyframes bentoSpin  { to { transform: rotate(360deg); } }
@keyframes bentoPulse { 0%,100% { opacity: 1; } 50% { opacity: .5; } }
@keyframes bentoSlideIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
@keyframes bentoStaggerIn { from { opacity: 0; transform: translateY(12px) scale(0.98); } to { opacity: 1; transform: translateY(0) scale(1); } }

/* Container queries follow the card width: a narrow card in Sections on a wide
   screen gets the compact tab strip and grids too. */
@container (max-width: 768px) {
  .content { padding: 16px; }
  .header { padding: 16px 16px 0; }
  .tabs { gap: 2px !important; padding: 3px !important; }
  .tab, .tab-button { padding: 6px 12px !important; font-size: 12px !important; }

  pre { padding: 12px; font-size: 11.5px; }
  h2 { font-size: 18px; }
  h3 { font-size: 15px; }
  table { font-size: 12.5px; }
  th, td { padding: 10px 12px; }
}
@container (max-width: 480px) {
  .tabs { gap: 1px !important; padding: 2px !important; }
  .tab, .tab-button { padding: 5px 10px !important; font-size: 11px !important; }

}
`;
/* Donate content is rendered inside this card's own shadow root. */
const STORAGE_MONITOR_SUPPORT_KEY = 'ha-storage-monitor-support-dismissed';
const storageMonitorSupportDismissed = () => { try { return localStorage.getItem(STORAGE_MONITOR_SUPPORT_KEY) === '1'; } catch (_) { return false; } };
// Card-only: Home Assistant reports its components and Storage Monitor's integration is not among them.
// The card works the same either way; only measurements the integration makes are missing.
function smonCardOnly(hass) {
  const components = hass?.config?.components;
  return Array.isArray(components) && !components.includes('ha_storage_monitor');
}
const STORAGE_MONITOR_DONATE_HTML = '<div class="donate-section" data-source="own-card" style="margin:8px 0 0;padding:4px 0;background:none;border:0;box-shadow:none;min-height:0;display:flex;gap:8px;align-items:center;flex-wrap:wrap;flex-direction:row;justify-content:flex-start;text-align:left"><a href="https://buymeacoffee.com/macsiem" target="_blank" rel="noopener noreferrer" style="font-size:11px;color:var(--secondary-text-color,#64748b);font-weight:400;text-decoration:underline">Optional support for HA Tools</a><button type="button" class="support-dismiss" aria-label="Dismiss support link" style="margin-left:auto;padding:2px 6px;min-height:0;line-height:1;border:0;background:none;color:var(--secondary-text-color,#64748b);cursor:pointer">×</button></div>';

// Pinned Energy bdc90f34d868e314fd7fb86480e0ca207afe1cdd; canonical sources in shared/.
// Runtime copies stay in this product closure; there is no shared Core dependency.
// BEGIN shared/ha-tools-format.js
// Localized presentation; raw values remain available to callers for details/export.
function createFormatUi(language = 'en', timeZone = 'UTC', preferences = {}) {
  const hourCycle = preferences.hourCycle || 'h23';
  const dateLanguage = preferences.dateLanguage || language;
  const clockLanguage = preferences.clockLanguage || language;
  const stamp = value => typeof value === 'number' ? (Number.isFinite(value) ? value : NaN) : typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) ? Date.parse(value) : NaN;
  const made = {}; // a new formatter costs far more than using one
  const localized = (value, options, locale = language) => {
    const time = stamp(value);
    if (!Number.isFinite(time)) return null;
    try { return (made[locale + JSON.stringify(options)] ||= new Intl.DateTimeFormat(locale, {timeZone, ...options})).format(time); } catch (_) { return null; }
  };
  const clock = (value, withOffset = false) => localized(value, {hour:'2-digit', minute:'2-digit', hourCycle, ...(withOffset ? {timeZoneName:'shortOffset'} : {})}, clockLanguage);
  const date = (value, short = false) => localized(value, {day:'numeric', month:'short', ...(short ? {} : {year:'numeric'})}, dateLanguage);
  // A calendar date has no instant or display zone. Use the selected date
  // locale but preserve its literal day, including historical tariff validity.
  const calendarDate = (value, short = false) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const instant = new Date(value + 'T00:00:00Z');
    if (!Number.isFinite(instant.getTime()) || instant.toISOString().slice(0, 10) !== value) return null;
    try { return new Intl.DateTimeFormat(dateLanguage, {timeZone:'UTC', day:'numeric', month:'short', ...(short ? {} : {year:'numeric'})}).format(instant); }
    catch (_) { return null; }
  };
  const pointLabel = value => localized(value, {year:'numeric', month:'short', day:'numeric', hour:'2-digit', minute:'2-digit', hourCycle, timeZoneName:'shortOffset'}, dateLanguage);
  const chartLabels = (values, resolution = 'hour') => {
    const showDate = resolution === 'day' || values.length > 1 && stamp(values.at(-1)) - stamp(values[0]) >= 86400000;
    const labels = values.map(value => resolution === 'day' ? date(value, true) : `${showDate ? date(value, true) + ' ' : ''}${clock(value)}`);
    const counts = new Map();
    for (const label of labels) counts.set(label, (counts.get(label) || 0) + 1);
    return labels.map((label, index) => counts.get(label) < 2 ? label : resolution === 'day' ? pointLabel(values[index])
      : `${showDate ? date(values[index], true) + ' ' : ''}${clock(values[index], true)}`);
  };
  // Compact 24-hour axis notation follows the display zone; full point labels
  // keep the user's clock/date preferences. Never move or discard measurements.
  const chartTicks = (values, resolution = 'hour') => {
    const labels = chartLabels(values, resolution);
    const shortHourly = resolution === 'hour' && values.length > 1 && stamp(values.at(-1)) - stamp(values[0]) <= 26 * 3600000;
    if (!shortHourly) return [...new Set([0, Math.floor((values.length-1)/2), values.length-1])]
      .filter(index => index >= 0 && index < values.length).map(index => ({index, label:labels[index]}));
    const parts = new Intl.DateTimeFormat('en-GB-u-nu-latn', {timeZone, hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
    const ticks = [];
    values.forEach((value, index) => {
      const time = stamp(value);
      if (!Number.isFinite(time)) return;
      const fields = Object.fromEntries(parts.formatToParts(time).map(part => [part.type, part.value]));
      if (Number(fields.hour) % 3 !== 0) return;
      const label = localized(value, {hour:'2-digit', ...(fields.minute === '00' ? {} : {minute:'2-digit'}), hourCycle:'h23'});
      ticks.push({index, label});
    });
    if (!ticks.length) return values.length ? [{index:0, label:labels[0]}] : [];
    const counts = new Map();
    for (const tick of ticks) counts.set(tick.label, (counts.get(tick.label) || 0) + 1);
    return ticks.map(tick => counts.get(tick.label) === 1 ? tick : {...tick, label:clock(values[tick.index], true)});
  };
  const key = JSON.stringify([language, timeZone, hourCycle, dateLanguage, clockLanguage]);
  const numbers = new Intl.NumberFormat(language);
  // Producer Decimal strings carry exact measurement/pricing precision. Keep
  // that precision in Data/details instead of Intl's default three places.
  // Explicit display options and older numeric projections retain their rules.
  const decimals = new Intl.NumberFormat(language, {maximumFractionDigits:100});
  const plurals = new Intl.PluralRules(language);
  const count = (value, forms) => `${numbers.format(value)} ${forms[plurals.select(value)] || forms.other}`;
  // Build1 R12 display roles. The ordinary number() remains exact for Data/history.
  const reportNumber=(value,places=1,signed=false)=>{
    if (typeof value==='boolean' || value===null || !['string','number'].includes(typeof value) || typeof value==='string'&&!value.trim() || !Number.isInteger(places) || places<0 || places>6) return null;
    const parsed=Number(value);if(!Number.isFinite(parsed))return null;
    const normalized=Number(parsed.toFixed(6)),n=Object.is(normalized,-0)?0:normalized;
    const text=new Intl.NumberFormat(language,{minimumFractionDigits:places,maximumFractionDigits:places,roundingMode:'halfExpand',useGrouping:'always'}).format(Math.abs(n));
    const zero=new Intl.NumberFormat(language,{minimumFractionDigits:places,maximumFractionDigits:places,useGrouping:'always'}).format(0);
    return (text===zero?signed?'±':'':n<0?'−':signed?'+':'')+text;
  };
  const reportUnknown=()=>String(language).startsWith('pl')?'Brak danych':'No data';
  const reportEnergy=(value,{role='tile',period='day'}={})=>{const n=reportNumber(value,role==='table'&&period==='day'?2:1);return n===null?reportUnknown():n+' kWh';};
  const reportMoney=(value,currency)=>{const n=reportNumber(value,2),unit=String(language).startsWith('pl')&&currency==='PLN'?'zł':currency;return n===null||typeof unit!=='string'||!unit?reportUnknown():n+' '+unit;};
  const reportRate=(value,currency)=>{const n=reportMoney(value,currency);return n===reportUnknown()?n:n+'/kWh';};
  const reportPercent=(value,{role='share'}={})=>{const n=reportNumber(value,role==='change'?1:0,role==='change');return n===null?reportUnknown():n+'%';};
  const reportPlural=(value,forms)=>{const n=Math.abs(Number(value)),key=String(language).startsWith('pl')&&Number.isFinite(n)&&!Number.isInteger(n)?'few':plurals.select(n);return forms[key]||forms.other||forms.many;};
  const dateTime = value => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return null;
    const time = Date.parse(value);
    if (!Number.isFinite(time)) return null;
    try { return new Intl.DateTimeFormat(dateLanguage, {timeZone, dateStyle:'medium', timeStyle:'short', hourCycle}).format(new Date(time)); }
    catch (_) { return null; }
  };
  const range = (from, to) => {
    const first = Date.parse(from), last = Date.parse(to);
    if (!Number.isFinite(first) || !Number.isFinite(last) || last < first) return null;
    try {
      const day = new Intl.DateTimeFormat(dateLanguage, {timeZone, dateStyle:'medium'});
      const clock = new Intl.DateTimeFormat(clockLanguage, {timeZone, hour:'2-digit', minute:'2-digit', hourCycle});
      return day.format(first) === day.format(last)
        ? `${day.format(first)} (${clock.format(first)}–${clock.format(last)})`
        : `${dateTime(from)} – ${dateTime(to)}`;
    } catch (_) { return null; }
  };
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const periodMarkup = ({start, end, label, source, measured, expected, unit, details = '', sourceTimeZone = ''}) => {
    const local = range(start, end);
    if (!local) return '';
    const coverage = typeof measured === 'number' && Number.isFinite(measured) && typeof expected === 'number' && Number.isFinite(expected)
      ? `${numbers.format(measured)}/${numbers.format(expected)} ${unit}` : '';
    const pl = String(language).startsWith('pl');
    return `<div class="energy-period-v4" style="overflow-wrap:anywhere"><p data-energy-period-summary>${[source, label, local, coverage, timeZone].filter(Boolean).map(escape).join(' · ')}</p><details data-energy-period-details data-energy-period-key="${escape(start + '|' + end)}"><summary style="min-height:44px;box-sizing:border-box;padding:12px 0;display:list-item;list-style-position:inside;cursor:pointer">${pl ? 'Źródło i szczegóły czasu' : 'Source and time details'}</summary><p>${escape(details)}</p>${sourceTimeZone && sourceTimeZone !== timeZone ? `<p>${escape(pl ? 'Strefa pomiarów i granic okresu' : 'Measurement calendar time zone')}: ${escape(sourceTimeZone)}</p>` : ''}<p>UTC: ${escape(start)} — ${escape(end)}</p></details></div>`;
  };
  const capturePeriods = (root, previous, current) => {
    if (!previous || ['epoch','connection','user'].some(key => previous[key] !== current[key])) return [];
    return [...root.querySelectorAll('[data-energy-period-key]')].map(element => ({
      key:element.dataset.energyPeriodKey, open:element.open, focused:root.activeElement === element.querySelector('summary')
    }));
  };
  const restorePeriods = (root, records) => {
    for (const element of root.querySelectorAll('[data-energy-period-key]')) {
      const record = records.find(row => row.key === element.dataset.energyPeriodKey);
      if (!record) continue;
      element.open = record.open;
      if (record.focused) element.querySelector('summary')?.focus({preventScroll:true});
    }
  };
  return {reportNumber, reportEnergy, reportMoney, reportRate, reportPercent, reportPlural, language, dateLanguage, clockLanguage, hourCycle, timeZone, key, clock, date, calendarDate, pointLabel, chartLabels, chartTicks, number:(value, options)=>options ? new Intl.NumberFormat(language, options).format(value) : (typeof value === 'string' ? decimals : numbers).format(value), count, dateTime, range, periodMarkup, capturePeriods, restorePeriods};
}
// Presentation follows the HA profile; measurement and tariff calendars remain separate.
createFormatUi.forHass = hass => {
  const locale = hass?.locale || {};
  const systemLanguage = typeof navigator !== 'undefined' ? navigator.language : undefined;
  const language = locale.language || hass?.language || systemLanguage || 'en';
  const validZone = value => {
    if (typeof value !== 'string' || !(value === 'UTC' || value.includes('/')) || /^[+-]/.test(value)) return null;
    try { new Intl.DateTimeFormat('en', {timeZone:value}).format(0); return value; } catch (_) { return null; }
  };
  let systemZone, systemLocale;
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions();
    systemZone = validZone(resolved.timeZone);
    // Device region can differ from navigator's preferred content language.
    systemLocale = resolved.locale;
  } catch (_) {}
  const systemRegion = systemLocale || systemLanguage || language;
  const serverZone = validZone(hass?.config?.time_zone);
  const timeZone = (locale.time_zone === 'server' ? serverZone : systemZone) || serverZone || 'UTC';
  const clockLanguage = locale.time_format === 'system' ? systemRegion : language;
  const hourCycle = locale.time_format === '12' ? 'h12' : locale.time_format === '24' ? 'h23'
    : new Intl.DateTimeFormat(clockLanguage, {hour:'numeric'}).resolvedOptions().hourCycle;
  return createFormatUi(language, timeZone, {hourCycle, clockLanguage, dateLanguage:locale.date_format === 'system' ? systemRegion : language});
};
// Node tests use the canonical factory; vendored cards keep it local.
// END shared/ha-tools-format.js
// BEGIN shared/ha-tools-ui.js
// HA Tools v3: vendored inside each consumer's own closure, never a window API.
function createUiV3({ language = 'en' } = {}) {
  const pl = String(language).startsWith('pl');
  const states = {
    success: ['Success', 'Sukces', '✓'],
    partial: ['Partial', 'Częściowo', '½'],
    unconfirmed: ['Unconfirmed', 'Niepotwierdzony', '?'],
    error: ['Error', 'Błąd', '✕'],
    not_checked: ['Not checked', 'Nie sprawdzono', '–'],
    no_data: ['No data', 'Brak danych', '∅'],
  };
  const status = (value) => {
    const code = typeof value === 'string' && Object.hasOwn(states, value) ? value : 'not_checked';
    const row = states[code];
    return { code, label: row[pl ? 1 : 0], icon: row[2], countsAsSuccess: code === 'success' };
  };
  const statusHtml = (value) => {
    const result = status(value);
    return `<span class="ht-result-state ht-result-state--${result.code}" data-result-state="${result.code}"><span aria-hidden="true">${result.icon}</span> ${result.label}</span>`;
  };
  const parseColor = value => {
    const text = typeof value === 'string' ? value.trim() : '';
    const hex = /^#([a-f0-9]{3}|[a-f0-9]{6})$/i.exec(text);
    if (hex) return (hex[1].length === 3 ? [...hex[1]].map(c=>c+c).join('') : hex[1]).match(/../g).map(c=>parseInt(c,16));
    const rgb = /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*1(?:\.0+)?)?\s*\)$/i.exec(text);
    return rgb ? rgb.slice(1,4).map(c=>Math.min(255,Math.round(Number(c)))) : null;
  };
  const hexColor = rgb => '#' + rgb.map(c=>c.toString(16).padStart(2,'0')).join('');
  const luminance = rgb => rgb.map(c=>c/255).map(c=>c <= .04045 ? c/12.92 : ((c+.055)/1.055)**2.4)
    .reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i],0);
  const ratio = (a,b) => (Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
  const primaryColors = (value, {dark = false} = {}) => {
    const original = parseColor(value) || parseColor(dark ? '#818cf8' : '#2563eb');
    const white = [255,255,255], ink = [15,23,42];
    const foreground = ratio(original,white) >= ratio(original,ink) ? white : ink;
    const target = foreground === white ? 0 : 255;
    let fill = original;
    // The nearest 5% step keeps a supplied theme color when it is readable.
    for (let step=1; ratio(fill,foreground)<4.5 && step<=20; step++)
      fill = original.map(c=>Math.round(c+(target-c)*step*.05));
    return {fill:hexColor(fill),foreground:hexColor(foreground),contrast:ratio(fill,foreground)};
  };
  const applyTheme = host => {
    const view = host?.ownerDocument?.defaultView;
    if (!host?.isConnected || !view?.getComputedStyle) return null;
    const raw = view.getComputedStyle(host).getPropertyValue('--primary-color').trim();
    let resolved = raw;
    // Resolve ordinary named colors through the browser without a persistent node.
    if (raw && !parseColor(raw) && !raw.includes('var(') && raw !== 'transparent' && view.CSS?.supports?.('color',raw)) {
      const probe = host.ownerDocument.createElement('span');
      probe.style.display = 'none'; probe.style.color = raw;
      host.append(probe);
      try { resolved = view.getComputedStyle(probe).color; } finally { probe.remove(); }
    }
    const result = primaryColors(resolved,{dark:host.classList.contains('bento-dark') || host.classList.contains('hat-dark')});
    for (const [key,value] of [['--hat-primary-fill-computed',result.fill],['--hat-on-primary-computed',result.foreground]])
      if (host.style.getPropertyValue(key) !== value) host.style.setProperty(key,value);
    return result;
  };
  // v5.3: public tokens stay inheritable; private defaults follow the HA dark flag.
  const css = `
:host, .hat {
  color-scheme: light;
  /* powierzchnie i tekst — z motywu HA, w nawiasie wartość domyślna */
  --_hat-bg:       var(--primary-background-color, #f3f4f6);
  --_hat-card:     var(--ha-card-background, var(--card-background-color, #ffffff));
  --_hat-chip:     var(--secondary-background-color, #f3f4f6);
  --_hat-border:   var(--ha-card-border-color, var(--divider-color, #e5e7eb));
  --_hat-text:     var(--primary-text-color, #111827);
  --_hat-text-2:   var(--secondary-text-color, #4b5563);
  --_hat-text-3:   var(--hat-text-3-theme, #6b7280);   /* tylko na tle karty; ≥ 12 px */
  --_hat-grid:     color-mix(in srgb, var(--hat-text, var(--_hat-text)) 6%, var(--hat-card, var(--_hat-card)));
  --_hat-radius:   var(--ha-card-border-radius, 12px);

  /* Computed values supplied by the host when available; literals are explicit fallback colors, not dynamic contrast. */
  --_hat-primary:      var(--primary-color, #2563eb);
  --_hat-primary-fill: var(--hat-primary-fill-computed, #2563eb);
  --_hat-on-primary:   var(--hat-on-primary-computed, #ffffff);

  /* stany: wypełnienie (≥ 3:1) i tekst (≥ 4,5:1) */
  --_hat-good: #0ca30c;  --_hat-good-text: #15803d;
  --_hat-warn: #fab219;  --_hat-warn-text: #a16207;  --_hat-warn-readout: #9a5b05;
  --_hat-crit: #d03b3b;  --_hat-crit-text: #b91c1c;

  /* serie (W23) */
  --_hat-s1: #2a78d6; --_hat-s2: #eb6834; --_hat-s3: #1baf7a; --_hat-s4: #eda100; --_hat-s5: #e87ba4;
  --_hat-zone-cheap: #1baf7a; --_hat-zone-exp: #2a78d6;
  --_hat-d1: #eb6834; --_hat-d2: #6250d6; --_hat-d3: #e87ba4; --_hat-d4: #eda100;
  --_hat-unmeasured: #9ca3af;

  /* typografia (W16: treść ≥ 14, metadane ≥ 12, wersaliki ≥ 11) */
  --_hat-font: var(--ha-font-family-body, Roboto, Inter, system-ui, sans-serif);
  --_hat-fs-display: 28px;  --_hat-fs-number2: 20px;  --_hat-fs-title: 16px;
  --_hat-fs-body: 14px;     --_hat-fs-meta: 12px;     --_hat-fs-caps: 11px;
  --_hat-fw-regular: 400;   --_hat-fw-medium: 500;    --_hat-fw-bold: 600;

  /* odstępy (siatka 4 px) i rozmiary */
  --_hat-space-1: 4px; --_hat-space-2: 8px; --_hat-space-3: 12px; --_hat-space-4: 16px; --_hat-space-5: 24px;
  --_hat-icon-lg: 36px; --_hat-icon-lg-glyph: 20px;   /* nagłówek, kafelek */
  --_hat-icon-md: 28px; --_hat-icon-md-glyph: 16px;   /* wiersz, launcher */
  --_hat-icon-sm: 24px; --_hat-icon-sm-glyph: 14px;   /* odznaka */
  --_hat-tint: 18%;                                   /* tło ikony = akcent 18 % */
  --_hat-pill-h: 32px;  --_hat-pill-h-mini: 28px;  --_hat-target: 44px;
  --_hat-row-h: 56px;   --_hat-gap: 8px;           /* siatka Sections HA */
  --_hat-motion: 150ms ease;
  font-family: var(--hat-font, var(--_hat-font));
  color: var(--hat-text, var(--_hat-text));
}

/* ---------- 2. Tokeny: ciemny (hass.themes.darkMode → klasa .hat-dark) ---------- */
:host(.hat-dark), :host(.bento-dark), .hat.hat-dark {
  --_hat-bg:     var(--primary-background-color, #111214);
  --_hat-card:   var(--ha-card-background, var(--card-background-color, #1c1c1e));
  --_hat-chip:   var(--secondary-background-color, #26272b);
  --_hat-border: var(--ha-card-border-color, var(--divider-color, #2e2f33));
  --_hat-text:   var(--primary-text-color, #e5e7eb);
  --_hat-text-2: var(--secondary-text-color, #a1a1aa);
  --_hat-text-3: var(--hat-text-3-theme, #8b8b93);
  --_hat-primary-fill: var(--hat-primary-fill-computed, #818cf8);
  --_hat-on-primary:   var(--hat-on-primary-computed, #0f172a);
  --_hat-good: #22c55e;  --_hat-good-text: #22c55e;
  --_hat-warn: #fab219;  --_hat-warn-text: #fab219;  --_hat-warn-readout: #fab219;
  --_hat-crit: #e05252;  --_hat-crit-text: #f87171;
  --_hat-s1: #3987e5; --_hat-s2: #d95926; --_hat-s3: #199e70; --_hat-s4: #c98500; --_hat-s5: #d55181;
  --_hat-zone-cheap: #199e70; --_hat-zone-exp: #3987e5;
  --_hat-d1: #d95926; --_hat-d2: #9085e9; --_hat-d3: #d55181; --_hat-d4: #c98500;
  --_hat-unmeasured: #6b7280;
  color-scheme: dark;
}



.ht-result-state { display:inline-flex;align-items:center;gap:var(--hat-space-1,4px);min-height:24px;padding:0 10px;border:1px solid currentColor;border-radius:999px;font-size:var(--hat-fs-meta,12px);font-weight:600;line-height:16px;white-space:normal;background:transparent; }
.ht-result-state--success { color:var(--hat-good-text, var(--_hat-good-text)); }
.ht-result-state--partial,.ht-result-state--unconfirmed { color:var(--hat-warn-text, var(--_hat-warn-text)); }
.ht-result-state--error { color:var(--hat-crit-text, var(--_hat-crit-text)); }
.ht-result-state--not_checked,.ht-result-state--no_data { color:var(--hat-text-2, var(--_hat-text-2)); }
.ht-result-state--no_data { border-style:dashed; }
`;
  return { status, statusHtml, css, primaryColors, applyTheme };
}
// Node tests use the canonical factory; this line is excluded from runtime copies.
// END shared/ha-tools-ui.js

// BEGIN STORAGE_PRESENTATION_TEXT
const STORAGE_PRESENTATION_TEXT = {
  "en": {
    "helpTitle": "Where do these numbers come from?",
    "selectedHelp": "This view shows the selected filesystem. Used space and capacity come from two confirmed sensors for the same disk.",
    "freeHelp": "Free space is calculated as capacity minus used space. It is not a separate measurement.",
    "supervisorHelp": "These measurements describe the Supervisor data filesystem. Categories show only the sizes exposed by Supervisor.",
    "noCulprit": "No measurements identify what occupies the remaining space. Check the available categories and history.",
    "invalidPair": "The selected sensors are not providing valid data. Check their states and confirm that they measure the same disk.",
    "noSource": "No capacity source was found. Enable suitable System Monitor sensors or select an existing pair in the card settings.",
    "integrationRequired": "This Home Assistant has no Supervisor. Disk measurements here come from the Storage Monitor integration or a used/capacity sensor pair selected in the card settings.",
    "admin": "This view requires administrator permissions.",
    "noData": "No measurement",
    "sourcePartial": "Two source states, separate measurement times",
    "supervisorPartial": "Supervisor read, category coverage incomplete",
    "timeUnknown": "Measurement time unavailable",
    "offline": "Offline, refresh after reconnecting",
    "loading": "Reading the selected source",
    "used": "Used",
    "capacity": "Capacity",
    "free": "Free",
    "freeComputed": "Free (calculated)",
    "openFull": "Open full view",
    "close": "Close",
    "sourceDetails": "Source and measurement details",
    "selectedFilesystem": "Selected filesystem",
    "scopeConfirmed": "Scope confirmed by administrator",
    "refresh": "Refresh",
    "cleanup": "Review cleanup options",
    "cleanupHelp": "These suggestions do not delete anything. Open the relevant Home Assistant screen and choose the next action yourself.",
    "cleanupMoved": "The saved Cleanup tab is now the Review cleanup options action above.",
    "resources": "Resources and folders",
    "topConsumers": "Largest measured resources",
    "rankingScope": "Supervisor inventory has a different scope from the selected filesystem. It is not a complete disk breakdown.",
    "historyTitle": "Used-space history",
    "historyHelp": "Chart and Data show the same recorded events. Zero is a measurement; missing values are marked separately.",
    "retention": "Available data depends on Recorder history. Coverage and retention remain unknown. A successful read does not confirm complete coverage of the period.",
    "continuity": "Recorder stores state updates, not proof of continuous physical measurement. Grey intervals are unknown. With this source, points remain unconnected, including before the first and after the last event. No gap threshold is assumed.",
    "staircase": "Steps show the last recorded state between real records. They do not prove continuous measurement; silence in Recorder cannot identify downtime. Explicit missing states and source changes break the line.",
    "limits": "Client limits: 12,000 inspected records, 2,400 events, 50 rows per Data page. Daily queries have no server row limit. Coverage and retention remain unknown.",
    "noForecast": "A fill-date forecast is not available.",
    "unknownIntervals": "Grey intervals: measurement continuity unknown",
    "gaps": "Missing values",
    "capacityChanged": "Capacity changed. These segments are not combined into one trend.",
    "sourceChanged": "Source metadata or units changed",
    "ambiguous": "Conflicting records at the same time",
    "comparison": "Measured change within the selected range",
    "comparisonMissing": "At least three comparable, simultaneous used and capacity measurements are required. Missing data is not a zero change.",
    "comparisonSource": "Sources or the confirmed filesystem scope differ. Refresh history for the selected pair.",
    "comparisonOrder": "Malformed records or incorrect time order prevent an honest comparison.",
    "comparisonPartial": "Available fragment only; this is not a complete measurement of the selected 7 or 30 days.",
    "comparisonRule": "The comparison uses the latest comparable sequence in the returned records of at least three paired records with exactly matching timestamps, unchanged source metadata, units and capacity. Asynchronous states are not paired by carrying forward an old capacity. Unknown, unavailable and changed sources split the sequence. The delta compares endpoints and does not describe what happened between them. Updates explicitly marked with an older last_changed timestamp are not counted as new measurements. The filesystem relationship is the administrator's confirmation; Recorder cannot detect a reused sensor if its identity metadata is unchanged.",
    "comparisonPoints": "Comparable pairs",
    "from": "From",
    "to": "To",
    "change": "Change",
    "details": "Details",
    "variant": "Variant",
    "defaultTab": "Default full-view tab",
    "defaultTabHelp": "An explicit default overrides the saved tab when the card is created. Existing YAML without variant keeps Full. The picker creates Compact.",
    "variantUnknown": "Unsupported value preserved",
    "legacyFull": "Full (legacy default)",
    "savedDefault": "Saved tab or Overview",
    "measurementDetails": "Measurement details",
    "rawBytes": "Raw bytes",
    "time": "Time",
    "series": "Series",
    "source": "Source",
    "value": "Value",
    "records": "Recorded events",
    "serverRead": "Read time, not an independent sensor measurement",
    "critical": "Low free space",
    "warning": "Usage at least 80%",
    "accessDenied": "Home Assistant denied access to this source.",
    "sourceError": "Source unavailable. Refresh to retry.",
    "noAccess": "No access",
    "offlineShort": "Offline",
    "attributeUpdate": "Attribute update, not a new measured value"
  },
  "pl": {
    "helpTitle": "Skąd pochodzą te liczby?",
    "selectedHelp": "Ten widok pokazuje wybrany system plików. Zajęte miejsce i pojemność pochodzą z dwóch potwierdzonych czujników tego samego dysku.",
    "freeHelp": "Wolne miejsce obliczono jako pojemność minus zajęte miejsce. To nie jest osobny pomiar.",
    "supervisorHelp": "Te pomiary opisują system plików danych Supervisor. Kategorie pokazują tylko rozmiary udostępnione przez Supervisor.",
    "noCulprit": "Nie ma pomiarów, które wskazują, co zajmuje pozostałe miejsce. Sprawdź dostępne kategorie i historię.",
    "invalidPair": "Wybrane czujniki nie dostarczają teraz poprawnych danych. Sprawdź ich stan i przypisanie do tego samego dysku.",
    "noSource": "Nie znaleziono źródła pojemności. Włącz odpowiednie czujniki System Monitor lub wybierz istniejącą parę w ustawieniach karty.",
    "integrationRequired": "Ta instalacja Home Assistant nie ma Supervisora. Pomiar dysku zapewnia tu integracja Storage Monitor albo para czujników zajętości i pojemności wybrana w ustawieniach karty.",
    "admin": "Ten widok wymaga uprawnień administratora.",
    "noData": "Brak pomiaru",
    "sourcePartial": "Dwa stany źródeł, osobne czasy pomiarów",
    "supervisorPartial": "Odczyt Supervisor, niepełne dane kategorii",
    "timeUnknown": "Czas pomiaru niedostępny",
    "offline": "Brak połączenia, odśwież po jego przywróceniu",
    "loading": "Odczyt wybranego źródła",
    "used": "Zajęte",
    "capacity": "Pojemność",
    "free": "Wolne",
    "freeComputed": "Wolne (obliczone)",
    "openFull": "Otwórz pełny widok",
    "close": "Zamknij",
    "sourceDetails": "Źródło i szczegóły pomiarów",
    "selectedFilesystem": "Wybrany system plików",
    "scopeConfirmed": "Zakres potwierdzony przez administratora",
    "refresh": "Odśwież",
    "cleanup": "Sprawdź możliwości porządkowania",
    "cleanupHelp": "Te wskazówki niczego nie usuwają. Otwórz właściwy ekran Home Assistant i samodzielnie wybierz dalsze działanie.",
    "cleanupMoved": "Zapisana zakładka Porządki jest teraz akcją Sprawdź możliwości porządkowania u góry.",
    "resources": "Zasoby i katalogi",
    "topConsumers": "Największe zmierzone zasoby",
    "rankingScope": "Inwentarz Supervisor ma inny zakres niż wybrany system plików. Nie stanowi pełnego bilansu dysku.",
    "historyTitle": "Historia zajętości",
    "historyHelp": "Wykres i Dane pokazują te same zapisane zdarzenia. Zero jest pomiarem, a brak wartości jest oznaczony osobno.",
    "retention": "Dostępne dane zależą od historii Recordera. Kompletność i retencja nieznane. Udany odczyt nie potwierdza kompletnego pokrycia całego okresu.",
    "continuity": "Recorder zapisuje aktualizacje stanu, a nie dowód ciągłego pomiaru fizycznego. Szare odcinki są nieznane. Dla tego źródła punkty pozostają niepołączone, także przed pierwszym i po ostatnim zdarzeniu. Nie przyjmujemy progu długości luki.",
    "staircase": "Schodki pokazują ostatni zapisany stan między rzeczywistymi rekordami. Nie dowodzą ciągłego pomiaru; cisza w Recorderze nie pozwala wykryć przestoju. Jawne braki i zmiany źródła przerywają linię.",
    "limits": "Limity klienta: 12 000 sprawdzonych rekordów, 2400 zdarzeń, 50 wierszy na stronę Danych. Zapytania dobowe nie mają serwerowego limitu wierszy. Kompletność i retencja pozostają nieznane.",
    "noForecast": "Prognoza daty zapełnienia jest niedostępna.",
    "unknownIntervals": "Szare odcinki: ciągłość pomiaru nieznana",
    "gaps": "Braki wartości",
    "capacityChanged": "Pojemność zmieniła się. Tych segmentów nie łączymy w jeden trend.",
    "sourceChanged": "Zmieniły się metadane źródła lub jednostki",
    "ambiguous": "Sprzeczne rekordy w tym samym czasie",
    "comparison": "Zmierzona zmiana w wybranym zakresie",
    "comparisonMissing": "Wymagane są co najmniej trzy porównywalne, jednoczesne pomiary użycia i pojemności. Brak danych nie oznacza zerowej zmiany.",
    "comparisonSource": "Źródła lub potwierdzony zakres systemu plików są inne. Odśwież historię wybranej pary.",
    "comparisonOrder": "Błędne rekordy lub nieprawidłowa kolejność czasu uniemożliwiają uczciwe porównanie.",
    "comparisonPartial": "Tylko dostępny fragment; to nie jest pełny pomiar wybranych 7 lub 30 dni.",
    "comparisonRule": "Porównanie wykorzystuje ostatnią porównywalną sekwencję zwróconych rekordów co najmniej trzech par rekordów z dokładnie zgodnymi czasami, niezmiennymi metadanymi źródeł, jednostkami i pojemnością. Stanów asynchronicznych nie łączymy przez przeniesienie starej pojemności. Stany unknown i unavailable oraz zmiana źródła dzielą sekwencję. Różnica porównuje punkty końcowe i nie opisuje przebiegu między nimi. Aktualizacje z jawnym starszym czasem last_changed nie liczą się jako nowe pomiary. Powiązanie systemu plików jest potwierdzeniem administratora; Recorder nie wykryje ponownego użycia sensora bez zmiany jego metadanych tożsamości.",
    "comparisonPoints": "Porównywalne pary",
    "from": "Od",
    "to": "Do",
    "change": "Zmiana",
    "details": "Szczegóły",
    "variant": "Wariant",
    "defaultTab": "Domyślna zakładka pełnego widoku",
    "defaultTabHelp": "Jawna wartość domyślna zastępuje zapisaną zakładkę przy tworzeniu karty. Dotychczasowy YAML bez variant zachowuje wariant full. Karta dodana z listy kart dostaje wariant compact.",
    "variantUnknown": "Zachowano nieobsługiwaną wartość",
    "legacyFull": "Full (dotychczasowa wartość domyślna)",
    "savedDefault": "Zapisana zakładka lub Przegląd",
    "measurementDetails": "Szczegóły pomiaru",
    "rawBytes": "Surowe bajty",
    "time": "Czas",
    "series": "Seria",
    "source": "Źródło",
    "value": "Wartość",
    "records": "Zapisane zdarzenia",
    "serverRead": "Czas odczytu, nie osobny pomiar sensora",
    "critical": "Mało wolnego miejsca",
    "warning": "Zajętość co najmniej 80%",
    "accessDenied": "Home Assistant odmówił dostępu do tego źródła.",
    "sourceError": "Źródło niedostępne. Odśwież, aby ponowić.",
    "noAccess": "Brak dostępu",
    "offlineShort": "Brak połączenia",
    "attributeUpdate": "Aktualizacja atrybutów, nie nowa zmierzona wartość"
  }
};
// END STORAGE_PRESENTATION_TEXT

const STORAGE_HISTORY_UNITS = Object.freeze({B:1,kB:1000,KB:1000,MB:1e6,GB:1e9,TB:1e12,KiB:1024,MiB:2**20,GiB:2**30,TiB:2**40});
function _storageSourceIdentity(attrs) {
  const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value;
  return JSON.stringify(stable(Object.fromEntries(Object.entries(attrs || {})
    .filter(([key]) => !['friendly_name', 'icon', 'unit_of_measurement', 'device_class'].includes(key)))));
}
function _storageBytes(state, attrs) {
  const unit = attrs?.unit_of_measurement || '';
  if (typeof state !== 'string' || attrs?.device_class !== 'data_size' ||
      !Object.hasOwn(STORAGE_HISTORY_UNITS, unit) ||
      !/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(state.trim())) return null;
  const value = Number(state), bytes = value * STORAGE_HISTORY_UNITS[unit];
  return Number.isFinite(value) && value >= 0 && Number.isFinite(bytes) ? bytes : null;
}

const STORAGE_HISTORY_CSS = `
/* Storage history: measured events, one local SVG owner, HA theme tokens. */
.storage-history { min-width:0; color:var(--primary-text-color,#222); }
.storage-history p,.storage-history small,.trend-dates { color:var(--secondary-text-color,#555); font-size:13px; line-height:1.5; overflow-wrap:anywhere; }
.storage-history h3 { margin:12px 0; }
.trend-controls,.category-controls { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin:12px 0; }
.trend-controls label { display:flex; flex-direction:column; gap:4px; }
.trend-controls button,.trend-controls select,.category-controls button,.trend-data button { min-height:44px; min-width:44px; padding:10px 12px; border:1px solid var(--divider-color,#aaa); border-radius:8px; color:var(--primary-text-color,#222); background:var(--card-background-color,#fff); font:inherit; }
.storage-history button[aria-pressed="true"],.category-controls button[aria-pressed="true"] { outline:2px solid var(--primary-color,#4263b3); outline-offset:1px; }
.storage-history :focus-visible,.category-controls :focus-visible { outline:3px solid var(--primary-color,#4263b3); outline-offset:3px; }
.trend-status { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.trend-figure { margin:12px 0; min-width:0; }
.trend-figure figcaption { font-size:14px; line-height:1.6; }
.trend-figure small { display:block; }
.trend-plot { position:relative; height:220px; margin:38px 22px 86px; color:var(--divider-color,#aaa); }
.trend-plot svg { height:100%; width:100%; overflow:visible; }
.trend-axis-top,.trend-axis-bottom { position:absolute; left:0; font-size:12px; color:var(--secondary-text-color,#555); }
.trend-axis-top { top:-28px; }.trend-axis-bottom { bottom:-24px; }
.trend-gap-label { position:absolute; top:calc(100% + 66px); left:0; font-size:11px; color:var(--secondary-text-color,#555); overflow-wrap:anywhere; }
.trend-mark { position:absolute; transform:translate(-50%,-50%); width:44px; height:44px; min-width:44px; min-height:44px; border:0; padding:0; border-radius:50%; background:transparent; font-size:18px; color:var(--primary-color,#4263b3); }
.trend-capacity { color:var(--primary-text-color,#222); font-weight:700; }
.trend-plot-complete { margin-bottom:40px; }
/* A small ring for the selected measurement; the 44 px around it stays the touch target. */
.trend-mark[aria-pressed="true"],.trend-mark:focus-visible { z-index:2; }
.storage-history .trend-mark[aria-pressed="true"] { outline:0; }
.trend-mark[aria-pressed="true"]::after { content:""; position:absolute; left:13px; top:13px; width:18px; height:18px; box-sizing:border-box; border:2px solid var(--primary-color,#4263b3); border-radius:50%; }
.storage-history .trend-mark:focus-visible { outline:2px solid var(--primary-color,#4263b3); outline-offset:-10px; }
.trend-dates { display:flex; justify-content:space-between; gap:12px; font-size:11px; }
.trend-dates span { max-width:48%; }
.trend-detail { padding:12px; border:1px solid var(--divider-color,#ddd); border-radius:8px; font-size:13px; line-height:1.6; overflow-wrap:anywhere; }
.trend-data { padding:0; margin:12px 0; list-style:none; display:grid; gap:6px; }
.trend-data button { width:100%; text-align:start; font-size:13px; overflow-wrap:anywhere; }
.category-data { display:grid; gap:8px; }.category-data-row { display:grid; gap:5px; padding:12px; border:1px solid var(--divider-color,#ddd); border-radius:8px; overflow-wrap:anywhere; font-size:13px; }
.category-data-row small { color:var(--secondary-text-color,#555); }
:host { container-type:inline-size; }
`;

const FAMILY_NAV='.tabs',FAMILY_ATTR='data-tab',FAMILY_ACTIVE='active';
// Noun forms for counts (see _plural).
const SMON_PLURAL = Object.freeze({
  days: {en: ['day', 'days'], pl: {one: 'dzień', few: 'dni', many: 'dni', other: 'dnia'}},
  integrationsDetected: {en: ['integration detected', 'integrations detected'],
    pl: {one: 'wykryta integracja', few: 'wykryte integracje', many: 'wykrytych integracji', other: 'wykrytej integracji'}},
  addons: {en: ['addon', 'addons'], pl: {one: 'dodatek', few: 'dodatki', many: 'dodatków', other: 'dodatku'}},
});
// The box of the card's inline notes (padding, tint, radius, space below).
const SMON_NOTE_STYLE = 'padding:8px 12px;background:rgba(59,130,246,0.06);border-radius:8px;margin:0 0 12px;line-height:1.45;color:var(--note-text);';
// The Integration's sample interval (runtime.SAMPLE_SECONDS).
const SMON_SAMPLE_MS = 30 * 60 * 1000;
const STORAGE_EDITOR_INPUT_DEBOUNCE_MS = 400;
// Card content elements whose scroll position, open state or focus survive a repaint.
const STORAGE_CONTENT_STATE_SELECTOR = '.table-container, .category-data, pre, details, summary, button, select, input, textarea, a[href], [tabindex]';

// Adapted from Config/YAML family15: options come only from current native buttons.
// Observe the actual navigation parent's content box, not the global viewport.
function _rememberFamilyFocus(card) {
  const active = card.shadowRoot?.activeElement;
  const nav = card.shadowRoot?.querySelector(FAMILY_NAV);
  if (active?.id === 'ha-tools-tab-picker') return { picker:true };
  if (nav?.contains(active)) return { tab:active.getAttribute(FAMILY_ATTR) };
  return null;
}
function _disconnectFamilyNavigation(card) {
  card._familyNavObserver?.disconnect();card._familyNavObserver=null;card._familyNavTarget=null;
}
function _bindFamilyNavigation(card, restoreFocus=null) {
  const root=card.shadowRoot, nav=root?.querySelector(FAMILY_NAV);
  if (!nav) { _disconnectFamilyNavigation(card);return; }
  let label=root.querySelector('.ht-tab-picker');
  if (!label) {
    label=card.ownerDocument.createElement('div');label.className='ht-tab-picker';
    const text=card.ownerDocument.createElement('label');text.htmlFor='ha-tools-tab-picker';label.append(text);
    const select=card.ownerDocument.createElement('select');select.id='ha-tools-tab-picker';label.append(select);nav.before(label);
    select.addEventListener('change',()=>{
      const button=Array.from(root.querySelectorAll(FAMILY_NAV+' button['+FAMILY_ATTR+']')).find(item=>item.getAttribute(FAMILY_ATTR)===select.value&&!item.disabled&&!item.hidden);
      if(button)button.click(); // The original handler owns navigation, history and guards.
      _bindFamilyNavigation(card);
    });
  }
  label.firstElementChild.textContent=card._lang==='pl'?'Zakładka':'Tab';
  const select=label.querySelector('select');
  const buttons=Array.from(nav.querySelectorAll('button['+FAMILY_ATTR+']')).filter(button=>!button.hidden&&!button.disabled);
  const options=Array.from(select.options);
  if(options.length!==buttons.length||buttons.some((button,index)=>options[index]?.value!==button.getAttribute(FAMILY_ATTR))) {
    select.replaceChildren(...buttons.map(button=>{const option=card.ownerDocument.createElement('option');option.value=button.getAttribute(FAMILY_ATTR);return option;}));
  }
  buttons.forEach((button,index)=>{select.options[index].textContent=button.getAttribute('aria-label')||button.textContent.trim();});
  const selected=buttons.find(button=>button.classList.contains(FAMILY_ACTIVE));select.value=selected?.getAttribute(FAMILY_ATTR)||'';
  const target=nav.parentElement;
  const applyWidth=width=>{
    const currentNav=root.querySelector(FAMILY_NAV),currentLabel=root.querySelector('.ht-tab-picker');if(!currentNav||!currentLabel)return;
    const input=currentLabel.querySelector('select'),active=root.activeElement;
    const style=getComputedStyle(currentNav);
    const available=width-(parseFloat(style.paddingLeft)||0)-(parseFloat(style.paddingRight)||0)-(parseFloat(style.borderLeftWidth)||0)-(parseFloat(style.borderRightWidth)||0);
    const narrow=available>0&&available<400,fromTab=currentNav.contains(active),fromPicker=active===input;
    currentNav.hidden=narrow;currentLabel.hidden=!narrow;
    if(narrow&&fromTab)input.focus({preventScroll:true});
    else if(!narrow&&fromPicker)currentNav.querySelector('button.'+FAMILY_ACTIVE)?.focus({preventScroll:true});
  };
  if(card._familyNavTarget!==target) {
    _disconnectFamilyNavigation(card);
    const style=getComputedStyle(target);
    const measured=target.getBoundingClientRect().width-(parseFloat(style.paddingLeft)||0)-(parseFloat(style.paddingRight)||0)-(parseFloat(style.borderLeftWidth)||0)-(parseFloat(style.borderRightWidth)||0);
    if(measured>0)card._familyNavWidth=measured;
    if(typeof ResizeObserver==='function'&&card.isConnected) {
      card._familyNavTarget=target;
      const observer=new ResizeObserver(entries=>{
        if(!card.isConnected||card._familyNavObserver!==observer||card._familyNavTarget!==target)return;
        const entry=entries.find(item=>item.target===target);if(!entry)return;
        card._familyNavWidth=entry.contentRect.width;applyWidth(card._familyNavWidth);
      });
      card._familyNavObserver=observer;
      observer.observe(target);
    }
  }
  // Use the actual container width when available, even without ResizeObserver.
  // An unknown width never enables a narrow-only picker.
  applyWidth(card._familyNavWidth || 900);
  if(restoreFocus) {
    const button=buttons.find(item=>item.getAttribute(FAMILY_ATTR)===restoreFocus.tab)||selected;
    if(nav.hidden||(restoreFocus.picker&&!label.hidden))select.focus({preventScroll:true});else button?.focus({preventScroll:true});
  }
}

const _FAMILY_CONTROL_CSS = `
/* Family15: native touch targets; checkbox indicators remain small inside labels. */
:host button,:host summary,:host a[href],:host [role=button],
:host input:not([type=checkbox]):not([type=radio]),:host select,:host textarea {
  box-sizing:border-box;min-height:44px !important;min-width:44px !important;max-width:100%;flex-shrink:0;
}
:host button,:host summary,:host a[href] { white-space:normal !important;overflow-wrap:anywhere; }
:host a[href] { display:inline-flex;align-items:center; }
:host label:has(input[type=checkbox]) { min-height:44px !important;min-width:44px;display:flex;align-items:center;gap:8px;cursor:pointer; }
:host input[type=checkbox] { width:18px !important;height:18px !important;min-width:18px !important;min-height:18px !important;flex:none; }
:host button:focus-visible,:host summary:focus-visible,:host a:focus-visible,:host input:focus-visible,:host select:focus-visible,:host textarea:focus-visible,:host [role=button]:focus-visible {
  outline:3px solid var(--primary-color,#1769aa) !important;outline-offset:2px;
}
.intro-banner { padding-right:64px !important; }
.ht-tab-picker { min-width:0;display:flex;flex-direction:column;gap:6px;padding:8px;margin:0 0 8px; }
.ht-tab-picker select { width:100%;font:inherit;color:var(--primary-text-color,inherit);background:var(--card-background-color,#fff);padding:8px;border:1px solid var(--divider-color,#aaa);border-radius:8px; }
.ht-tab-picker[hidden],.tabs[hidden],.det-tabs[hidden] { display:none !important; }
.tabs,.det-tabs { display:flex;box-sizing:border-box;flex-wrap:wrap !important;overflow:visible !important;min-width:0;max-width:100%; }
:host .tabs button,:host .det-tabs button { min-height:44px !important;min-width:44px !important;white-space:normal !important;overflow-wrap:anywhere;flex:1 1 auto; }
`;

// Values remain owned by the existing input/config handlers; retain only focus/caret.
function _rememberFamilyEditorFocus(editor) {
  const field=editor.shadowRoot.activeElement;
  return field?.id ? {id:field.id,start:field.selectionStart,end:field.selectionEnd,direction:field.selectionDirection} : null;
}
function _restoreFamilyEditorFocus(editor, saved) {
  const field=saved&&editor.shadowRoot.getElementById(saved.id);if(!field||field.disabled)return;
  field.focus({preventScroll:true});
  if(typeof saved.start==='number'&&typeof field.setSelectionRange==='function')field.setSelectionRange(saved.start,saved.end,saved.direction||'none');
}

const STORAGE_PRESENTATION_CSS = `
:host {
  --bento-bg:var(--hat-card,var(--_hat-card));--bento-card:var(--hat-card,var(--_hat-card));
  --bento-text:var(--hat-text,var(--_hat-text));--bento-text-secondary:var(--hat-text-2,var(--_hat-text-2));
  --bento-border:var(--hat-border,var(--_hat-border));--bento-primary:var(--hat-s4,var(--primary-color,#2563eb));
  --bento-radius:var(--ha-card-border-radius,12px);
  display:block;min-width:0;font-family:var(--primary-font-family,Roboto,Arial,sans-serif);font-size:14px;
  color:var(--primary-text-color,var(--_hat-text));
}
:host(.bento-dark) {
  --bento-bg:var(--hat-card,var(--_hat-card));--bento-card:var(--hat-card,var(--_hat-card));
  --bento-text:var(--hat-text,var(--_hat-text));--bento-text-secondary:var(--hat-text-2,var(--_hat-text-2));
  --bento-border:var(--hat-border,var(--_hat-border));--bento-primary:var(--hat-s4,var(--primary-color,#818cf8));
}
.card,ha-card {display:block;background:var(--ha-card-background,var(--card-background-color,var(--_hat-card)));
  color:var(--primary-text-color,var(--_hat-text));border-radius:var(--ha-card-border-radius,12px);box-sizing:border-box;}
.card {font-family:inherit;overflow:hidden;border:var(--ha-card-border-width,1px) solid var(--divider-color,var(--_hat-border));box-shadow:var(--ha-card-box-shadow,none);}
.card-header {display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 16px;}
.card-header h2 {flex:1 1 140px;font-size:18px;line-height:1.35;margin:0;overflow-wrap:anywhere;}
ha-icon {--mdc-icon-size:22px;color:var(--hat-s4,var(--primary-color,#2563eb));}
.card-header button,.storage-secondary,.trend-load {border:1px solid var(--divider-color,var(--_hat-border))!important;
  background:transparent!important;color:var(--primary-text-color,var(--_hat-text))!important;box-shadow:none!important;font:inherit;}
:host button,:host select,:host input {font:inherit!important;}
:host select,:host option,:host input {background:var(--ha-card-background,var(--card-background-color,var(--_hat-card)))!important;
  color:var(--primary-text-color,var(--_hat-text))!important;}
.tabs {flex-wrap:wrap!important;overflow:visible!important;padding:0 8px!important;border-radius:0!important;background:transparent!important;margin-bottom:0!important;gap:0!important;}
:host .tabs button {flex:0 1 auto!important;max-width:100%;white-space:normal!important;overflow-wrap:normal;padding:10px 14px!important;font-size:14px!important;font-family:inherit!important;border-radius:0!important;box-shadow:none!important;}
:host .tabs button[aria-selected=true] {color:var(--primary-text)!important;border-bottom:3px solid var(--primary-color,var(--_hat-primary))!important;}
#content {padding:16px;}
.storage-help {border-top:1px solid var(--divider-color,var(--_hat-border));margin-top:12px;padding-top:4px;}
.storage-help summary,[data-resources] summary {cursor:pointer;padding:12px 0;overflow-wrap:anywhere;}
.storage-help p,.storage-history p {line-height:1.5;overflow-wrap:anywhere;font-size:14px;}
.storage-action-heading {display:flex;align-items:center;gap:12px;justify-content:space-between;}
.storage-action-heading h3 {margin:0;}
.storage-history h3 {font-size:18px;margin:0 0 12px;}
.storage-history h4 {font-size:14px;margin:0 0 8px;}
.trend-comparison {padding:12px;border:1px solid var(--divider-color,var(--_hat-border));border-radius:8px;margin:12px 0;}
.trend-comparison p {margin:8px 0;}
.trend-unknown {fill:var(--secondary-text-color,var(--_hat-text-2));fill-opacity:.10;}
.trend-step-used {stroke:var(--hat-s4,var(--primary-color,#2563eb));stroke-width:2;}
.trend-recorded-note {font-size:13px;line-height:1.5;color:var(--secondary-text-color,var(--_hat-text-2));}
.trend-step-total {stroke:var(--secondary-text-color,var(--_hat-text-2));stroke-width:1;}
.trend-axis-top,.trend-axis-bottom,.trend-gap-label,.trend-dates,.trend-figure small {font-size:12px!important;}
.trend-data {overflow:auto;max-width:100%;padding:4px;display:block;box-sizing:border-box;}
.trend-data table {width:100%;border-collapse:collapse;font-size:14px;}
.trend-data caption {text-align:left;padding:8px 0;}
.trend-data th,.trend-data td {padding:8px;text-align:left;vertical-align:top;border-bottom:1px solid var(--divider-color,var(--_hat-border));}
:host .trend-data button {display:block;width:100%;white-space:nowrap!important;overflow-wrap:normal;font:inherit;text-align:left;background:transparent;color:inherit;border:1px solid var(--divider-color,var(--_hat-border));border-radius:6px;}
.trend-data button[aria-pressed=true] {outline:2px solid var(--primary-color,var(--_hat-primary));}
.trend-data code {overflow-wrap:anywhere;font-size:12px;}
.category-data small,.cat-size,.note-box {font-size:12px!important;}
[hidden] {display:none!important;}
.card-header {font-size:14px!important;font-weight:400!important;}
.card-header h2 {font-weight:700!important;}
:host .card-header button {font-size:14px!important;font-weight:500!important;line-height:1.3!important;}
[data-storage-native-surface] {display:grid;grid-template-columns:minmax(0,1fr);gap:8px;padding:0 16px 12px;font-size:13px;line-height:1.45;color:var(--secondary-text-color,var(--_hat-text-2));}
[data-storage-native-surface] p {margin:0;overflow-wrap:anywhere;}
[data-storage-native-surface] label {display:flex;flex-wrap:wrap;align-items:center;gap:8px;color:var(--primary-text-color,var(--_hat-text));}
.table-container > .entity-table {margin-bottom:0!important;}
.entity-table tbody tr:last-child > td {border-bottom:0!important;}
@container (max-width: 480px) {
  .entity-table tbody tr:last-child {border-bottom:0;}
  .table-container {overflow-x:visible!important;}
  .table-container:not(:has(tbody tr)) {display:none;}
  .entity-table thead {display:none;}
  .entity-table,.entity-table tbody,.entity-table tr,.entity-table td {display:block;width:auto;}
  .entity-table tr {padding:10px 12px;border-bottom:1px solid var(--divider-color,var(--_hat-border));}
  .entity-table td {padding:2px 0!important;border:0!important;overflow-wrap:anywhere;white-space:normal!important;}
  .entity-table td:empty {display:none;}
  .entity-table td:first-child {font-weight:600;}
  .entity-table td[data-label]:not(:first-child)::before {content:attr(data-label) ": ";font-size:12px;color:var(--note-text);}
}
.storage-compact {padding:12px 16px;max-height:248px;overflow:auto;}
.storage-compact header {display:flex;align-items:center;gap:8px;min-width:0;}
.storage-compact header strong {flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.compact-pct {font-size:22px;font-weight:600;white-space:nowrap;}
.compact-capacity {height:6px;border-radius:3px;margin:10px 0;background:var(--divider-color,var(--_hat-border));overflow:hidden;}
.compact-capacity span {display:block;height:100%;background:var(--hat-s4,var(--primary-color,#2563eb));}
.compact-values {display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;font-size:14px;}
.compact-source {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--secondary-text-color,var(--_hat-text-2));margin-top:6px;}
.compact-quality {font-size:12px;line-height:1.35;margin:4px 0 8px;color:var(--secondary-text-color,var(--_hat-text-2));}
.compact-actions {display:flex;gap:8px;flex-wrap:wrap;}
.compact-actions button {padding:8px 12px;border:1px solid var(--divider-color,var(--_hat-border));border-radius:8px;
  background:var(--hat-primary-fill,var(--_hat-primary-fill));color:var(--hat-on-primary,var(--_hat-on-primary));font:inherit;}
.storage-tile {height:56px;overflow:hidden;}
:host .storage-tile-button {display:flex;flex-direction:column;justify-content:center;gap:0;width:100%;height:56px;padding:3px 8px;text-align:left;
  border:0;border-radius:var(--ha-card-border-radius,12px);background:transparent;color:inherit;line-height:1.15;}
.tile-title {display:flex;align-items:center;gap:4px;width:100%;font-size:14px;}
.tile-title ha-icon {--mdc-icon-size:16px;}
.tile-title span {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;}
.tile-title strong {white-space:nowrap;}
.tile-free,.tile-quality {font-size:12px;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis;}
.tile-quality {color:var(--secondary-text-color,var(--_hat-text-2));}
[data-severity=warning] {color:var(--warning-color,#b26a00);}
[data-severity=critical] {color:var(--error-color,#db4437);}
.compact-capacity [data-severity=warning] {background:var(--warning-color,#b26a00);}
.compact-capacity [data-severity=critical] {background:var(--error-color,#db4437);}
button:disabled {opacity:.6;cursor:default;}
.history-editor label {font-size:14px!important;}
.history-editor p {font-size:14px!important;}
`;

// BEGIN STORAGE_BACKEND_ADAPTER (canonical source in shared/)
// HA's clock may run ahead of the browser's; as in the backend adapter, server
// times up to 300 s ahead count as now (an age below zero is shown as zero).
const SMON_CLOCK_SKEW_MS = 300000;
const _StorageBackend = (() => {
  'use strict';
  const own = (v, k) => Object.prototype.hasOwnProperty.call(v, k);
  const fail = reason => { throw new Error('storage_backend:' + reason); };
  const object = (v, name) => { if (!v || typeof v !== 'object' || Array.isArray(v)) fail(name); return v; };
  const number = (v, name) => { if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) fail(name); return v; };
  const integer = (v, name) => { number(v, name); if (!Number.isSafeInteger(v)) fail(name); return v; };
  const text = (v, name) => { if (typeof v !== 'string' || !v.trim() || v.length > 512) fail(name); return v; };
  const bool = (v, name) => { if (typeof v !== 'boolean') fail(name); return v; };
  const array = (v, name) => { if (!Array.isArray(v)) fail(name); return v; };
  const stamp = (v, name) => { number(v, name); if (!Number.isFinite(v * 1000) || v * 1000 > 8640000000000000) fail(name); return v; };
  // HA's clock may run ahead of the browser's. Server times up to this far
  // ahead of `now` are normal clock skew and count as now; times further ahead
  // are rejected. Server times are compared with each other strictly.
  const CLOCK_SKEW_SECONDS = 300;
  const clone = v => {
    if (Array.isArray(v)) return v.map(clone);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)]));
    return v;
  };
  const freeze = v => { if (v && typeof v === 'object') { Object.values(v).forEach(freeze); Object.freeze(v); } return v; };
  const reason = v => v === null ? null : text(v, 'reason');
  function optionalIdentity(dto, key, expected) {
    if (expected !== undefined) text(expected, key + '_expected');
    if (own(dto, key)) {
      text(dto[key], key);
      if (expected !== undefined && dto[key] !== expected) fail(key + '_mismatch');
      return expected === undefined ? 'provided_unbound' : 'matched';
    }
    return 'absent';
  }
  function tuple(v) {
    object(v, 'tuple');
    for (const key of ['used_bytes', 'total_bytes', 'free_bytes', 'reserved_bytes']) number(v[key], key);
    if (v.total_bytes <= 0) fail('total_bytes');
    const sum = v.used_bytes + v.free_bytes + v.reserved_bytes;
    const tolerance = Math.max(1e-6, Math.max(sum, v.total_bytes) * 1e-12);
    if (!Number.isFinite(sum) || Math.abs(sum - v.total_bytes) > tolerance || v.used_bytes > v.total_bytes) fail('unbalanced_tuple');
    stamp(v.measured_at, 'measured_at');
    return v;
  }
  function forecastView(item, {nowMs} = {}) {
    const now = stamp(number(nowMs, 'nowMs') / 1000, 'now');
    object(item, 'item'); const source = object(item.source, 'source');
    text(source.source_uuid, 'source_uuid');
    const f = object(item.forecast, 'forecast');
    stamp(f.calculated_at, 'calculated_at');
    if (f.method !== 'ols_used_bytes_actual_elapsed_days' || f.physical_continuity !== 'unknown' ||
        array(f.confirmed_intervals, 'forecast_intervals').length) fail('forecast_semantics');
    if (f.measured_at !== null) stamp(f.measured_at, 'forecast_measured_at');
    if (f.source_uuid !== null && f.source_uuid !== source.source_uuid) fail('forecast_source_mismatch');
    if (!['unknown', 'limited_estimate'].includes(f.quality)) fail('forecast_quality');
    reason(f.reason); integer(f.sample_count, 'sample_count');
    if (f.full_in_days !== null) number(f.full_in_days, 'full_in_days');
    if (f.growth_bytes_per_day !== null && (typeof f.growth_bytes_per_day !== 'number' || !Number.isFinite(f.growth_bytes_per_day))) fail('growth');
    let why = reason(item.error) || f.reason;
    if (f.calculated_at > now + CLOCK_SKEW_SECONDS || (f.measured_at !== null && f.measured_at > now + CLOCK_SKEW_SECONDS)) why = 'future_clock';
    else if (now - f.calculated_at > 3600 || (f.measured_at !== null && now - f.measured_at > 3600)) why = 'stale';
    if (f.full_in_days !== null && (f.quality !== 'limited_estimate' || f.reason !== null ||
        !(f.growth_bytes_per_day > 0) || f.measured_at === null || f.source_uuid !== source.source_uuid)) fail('invalid_estimate');
    if (f.full_in_days !== null && !why) {
      const c = tuple(item.current), w = object(f.window, 'forecast_window');
      stamp(w.start, 'forecast_window_start'); stamp(w.end, 'forecast_window_end');
      number(w.observed_seconds, 'forecast_observed_seconds');
      const coverage = object(f.coverage, 'forecast_coverage');
      if (f.sample_count < 3 || f.sample_count > 4096 || w.start === null ||
          w.maximum_seconds !== 604800 ||
          w.observed_seconds !== w.end - w.start || w.observed_seconds < 86400 ||
          w.observed_seconds > 604800 || w.end !== f.measured_at ||
          w.start < f.calculated_at - 604800 || c.measured_at !== f.measured_at ||
          c.free_semantics !== 'available_to_process' || c.free_computed !== false) fail('estimate_evidence');
      integer(coverage.successful_slots, 'forecast_successful_slots');
      integer(coverage.expected_slots, 'forecast_expected_slots');
      number(coverage.ratio, 'forecast_coverage_ratio');
      number(coverage.longest_gap_seconds, 'forecast_longest_gap');
      const expectedSlots = Math.floor(w.observed_seconds / 1800) + 1;
      if (coverage.schedule_seconds !== 1800 || coverage.expected_slots !== expectedSlots ||
          coverage.successful_slots > coverage.expected_slots || coverage.successful_slots > f.sample_count ||
          Math.abs(coverage.ratio - coverage.successful_slots / expectedSlots) > 1e-12 ||
          coverage.ratio < 0.8 || coverage.longest_gap_seconds > 5400) fail('estimate_evidence');
      const expectedDays = c.free_bytes / f.growth_bytes_per_day;
      if (!Number.isFinite(expectedDays) ||
          (c.free_bytes === 0) !== (f.full_in_days === 0) ||
          Math.abs(f.full_in_days - expectedDays) > Math.max(1e-12, expectedDays * 1e-10)) fail('estimate_current_mismatch');
    }
    if (f.quality === 'limited_estimate' && f.full_in_days === null) fail('missing_estimate');
    if (f.full_in_days === null && !why) fail('unknown_without_reason');
    return freeze({fullInDays: why ? null : f.full_in_days, growthBytesPerDay: f.growth_bytes_per_day,
      quality: why ? 'unknown' : f.quality, reason: why, calculatedAt: f.calculated_at * 1000,
      measuredAt: f.measured_at === null ? null : f.measured_at * 1000, sourceUuid: source.source_uuid,
      sampleCount: f.sample_count, raw: clone(f)});
  }
  function validateStatus(dto, {entryId, nowMs} = {}) {
    object(dto, 'status'); if (dto.schema_version !== 1) fail('schema_version');
    const now = stamp(number(nowMs, 'nowMs') / 1000, 'now'); stamp(dto.read_at, 'read_at');
    if (dto.read_at > now + CLOCK_SKEW_SECONDS) fail('future_read');
    const entryIdentity = optionalIdentity(dto, 'entry_id', entryId);
    if (object(dto.permissions, 'permissions').admin_only !== true) fail('permissions');
    const ids = new Set(); const sources = array(dto.sources, 'sources');
    if (sources.length > 32) fail('source_limit');
    const validated = sources.map(item => {
      object(item, 'item'); const s = object(item.source, 'source');
      text(s.source_uuid, 'source_uuid'); text(s.binding_revision, 'binding_revision'); text(s.label, 'label');
      if (s.kind !== 'local_fs_samples' || s.scope !== 'ha_process_filesystem' || s.identity_quality !== 'process_mount_namespace') fail('source_semantics');
      if (ids.has(s.source_uuid)) fail('duplicate_source'); ids.add(s.source_uuid);
      reason(item.error); const copy = clone(item);
      if (item.current !== null) {
        tuple(item.current);
        if (item.current.free_computed !== false || item.current.free_semantics !== 'available_to_process') fail('free_semantics');
        if (item.error !== null) fail('current_with_error');
        if (item.current.measured_at > dto.read_at || item.current.measured_at > now + CLOCK_SKEW_SECONDS) { copy.current = null; copy.error = 'future_clock'; }
        else if (now - item.current.measured_at > 3600 || now - dto.read_at > 3600) { copy.current = null; copy.error = 'stale'; }
      } else if (item.error === null) fail('missing_current_reason');
      forecastView(copy, {nowMs});
      return copy;
    });
    return freeze({schemaVersion: 1, entryId: dto.entry_id || null, requestedEntryId: entryId || null,
      entryIdentity, readAt: dto.read_at * 1000, sources: validated});
  }
  function selectSource(validated, {sourceUuid} = {}) {
    const sources = array(object(validated, 'validated').sources, 'sources');
    if (sourceUuid !== undefined) {
      text(sourceUuid, 'sourceUuid');
      const found = sources.find(item => item.source.source_uuid === sourceUuid);
      if (!found) fail('selected_source_missing'); return found;
    }
    if (sources.length !== 1) fail(sources.length ? 'source_selection_required' : 'no_sources');
    return sources[0];
  }
  function capacitySnapshot(item, {readAt} = {}) {
    object(item, 'item'); const s = object(item.source, 'source');
    if (s.kind !== 'local_fs_samples' || s.scope !== 'ha_process_filesystem') fail('source_semantics');
    text(s.source_uuid, 'source_uuid'); text(s.binding_revision, 'binding_revision');
    number(readAt, 'readAt'); stamp(readAt / 1000, 'readAt');
    reason(item.error); const c = item.current === null ? null : tuple(item.current);
    if (c && (c.free_computed !== false || c.free_semantics !== 'available_to_process')) fail('free_semantics');
    const valid = c !== null && item.error === null && c.measured_at * 1000 <= readAt && readAt - c.measured_at * 1000 <= 3600000;
    const categories = [
      ['Backups', '#9c27b0', '💾'], ['Database (Recorder)', '#ff9800', '🗄️'],
      ['Add-ons', '#4caf50', '🧩'], ['Integrations', '#2196f3', '🔌'], ['System & Other', '#607d8b', '🖥']
    ].map(([name, color, icon]) => ({name, color, icon, size: 0, measured: false, sourceUnavailable: true}));
    return freeze({source: 'local_fs_samples', scope: 'ha_process_filesystem', sourceUuid: s.source_uuid,
      bindingRevision: s.binding_revision, sourceEntityIds: [], backendSampleIds: [], unit: 'GB', sourceUnits: ['B'],
      sourceMeasuredAt: c ? [c.measured_at * 1000] : [], measuredAt: c ? c.measured_at * 1000 : null,
      readAt, freeComputed: false, freeSemantics: 'available_to_process',
      diskTotal: valid ? c.total_bytes / 1e9 : null, diskUsed: valid ? c.used_bytes / 1e9 : null,
      diskFree: valid ? c.free_bytes / 1e9 : null, diskReserved: valid ? c.reserved_bytes / 1e9 : null,
      usedPercent: valid ? Math.floor(c.used_bytes / c.total_bytes * 1000 + 1e-9) / 10 : null, categories,
      addons: [], backups: [], integrations: [], addonsAvailable: false, backupsAvailable: false,
      integrationsAvailable: false, dbSizeMB: 0, totalAddonsMB: 0, totalBackupsMB: 0,
      addonCount: null, intCount: null, hostname: s.label, osVersion: 'N/A',
      availabilityReason: valid ? null : item.error || (c && c.measured_at * 1000 > readAt ? 'future_clock' : c ? 'stale' : 'no_sample')});
  }
  function window(v, name) {
    object(v, name); number(v.seconds, name + '_seconds');
    if (v.start === null || v.end === null) {
      if (v.start !== null || v.end !== null || v.seconds !== 0) fail(name); return v;
    }
    stamp(v.start, name + '_start'); stamp(v.end, name + '_end');
    if (v.end < v.start || v.seconds !== v.end - v.start) fail(name); return v;
  }
  function projectHistory(dto, {entryId, sourceUuid, bindingRevision, sourceKey} = {}) {
    object(dto, 'history'); text(sourceUuid, 'sourceUuid'); text(bindingRevision, 'bindingRevision'); text(sourceKey, 'sourceKey');
    if (own(dto, 'schema_version') && dto.schema_version !== 1) fail('schema_version');
    const entryIdentity = optionalIdentity(dto, 'entry_id', entryId);
    const revisionIdentity = optionalIdentity(dto, 'binding_revision', bindingRevision);
    if (dto.source_uuid !== sourceUuid) fail('source_uuid_mismatch');
    const requested = window(dto.requested_window, 'requested_window');
    if (![7 * 86400, 30 * 86400].includes(requested.seconds) || requested.start === null) fail('requested_range');
    const observed = window(dto.observed_window, 'observed_window');
    if (observed.start !== null && (observed.start < requested.start || observed.end > requested.end)) fail('observed_range');
    bool(dto.capped, 'capped');
    if (dto.physical_continuity !== 'unknown' || array(dto.confirmed_intervals, 'confirmed_intervals').length) fail('continuity_claim');
    const coverage = object(dto.coverage, 'coverage');
    integer(coverage.successful_slots, 'successful_slots'); integer(coverage.expected_slots, 'expected_slots');
    if (coverage.successful_slots > coverage.expected_slots || coverage.schedule_seconds !== 1800) fail('coverage');
    if (coverage.ratio !== null && (number(coverage.ratio, 'ratio') > 1 || coverage.expected_slots === 0 ||
        Math.abs(coverage.ratio - coverage.successful_slots / coverage.expected_slots) > 1e-12)) fail('coverage');
    if (coverage.ratio === null && coverage.expected_slots !== 0) fail('coverage');
    if (coverage.longest_gap_seconds !== null) number(coverage.longest_gap_seconds, 'longest_gap');
    for (const s of array(dto.segments, 'segments')) {
      object(s, 'segment'); text(s.segment_id, 'segment_id'); text(s.binding_revision, 'segment_binding');
      stamp(s.start, 'segment_start'); stamp(s.end, 'segment_end'); integer(s.sample_count, 'segment_count');
      if (s.end < s.start || s.start < requested.start || s.end > requested.end || s.sample_count < 1) fail('segment');
    }
    for (const gap of array(dto.gaps, 'gaps')) {
      object(gap, 'gap'); stamp(gap.start, 'gap_start'); stamp(gap.end, 'gap_end'); number(gap.seconds, 'gap_seconds');
      if (gap.seconds !== gap.end - gap.start || gap.seconds <= 1800 || gap.start < requested.start || gap.end > requested.end) fail('gap');
    }
    if (dto.last_success !== null) { stamp(dto.last_success, 'last_success'); if (dto.last_success > requested.end) fail('future_last_success'); }
    const samples = array(dto.rows, 'rows'); if (samples.length > 4096) fail('row_limit');
    const ids = new Set(); let previous = -Infinity;
    for (const row of samples) {
      tuple(row); text(row.sample_id, 'sample_id'); text(row.segment_id, 'segment_id');
      if (row.source_uuid !== sourceUuid) fail('row_source_mismatch');
      if (row.binding_revision !== bindingRevision) fail('row_revision_mismatch');
      if (!['strong', 'limited'].includes(row.identity_quality)) fail('identity_quality');
      if (ids.has(row.sample_id)) fail('duplicate_sample'); ids.add(row.sample_id);
      if (row.measured_at <= previous) fail('out_of_order'); previous = row.measured_at;
      if (row.measured_at < requested.start || row.measured_at > requested.end || observed.start === null ||
          row.measured_at < observed.start || row.measured_at > observed.end) fail('row_range');
    }
    const paged = ['page_offset', 'total_rows', 'next_offset'].some(k => own(dto, k));
    if (paged) {
      integer(dto.page_offset, 'page_offset'); integer(dto.total_rows, 'total_rows');
      if (dto.total_rows > 4096 || dto.page_offset > dto.total_rows || dto.page_offset + samples.length > dto.total_rows) fail('pagination');
      if (dto.next_offset !== null) integer(dto.next_offset, 'next_offset');
      const end = dto.page_offset + samples.length;
      if (dto.next_offset === null ? end !== dto.total_rows : dto.next_offset !== end || end >= dto.total_rows || !samples.length) fail('pagination');
    }
    if ((!paged || dto.total_rows === samples.length) && (samples.length ? observed.start !== samples[0].measured_at ||
        observed.end !== samples[samples.length - 1].measured_at : observed.start !== null)) fail('observed_rows');
    const selected = samples.slice(-1200), rows = []; let prev = null;
    for (const sample of selected) {
      const identity = JSON.stringify([sample.source_uuid, sample.binding_revision, sample.segment_id, sample.identity_quality,
        sample.total_bytes, sample.reserved_bytes]);
      const changed = !!prev && identity !== prev.identity;
      for (const kind of ['used', 'total']) rows.push({id: JSON.stringify([sample.source_uuid, sample.sample_id, kind]),
        backendSampleId: sample.sample_id, backendSourceUuid: sourceUuid, bindingRevision, segmentId: sample.segment_id,
        entityId: null, sourceIdentity: identity, sourceKey, time: sample.measured_at * 1000,
        recordedSeconds: sample.measured_at, utc: new Date(sample.measured_at * 1000).toISOString(), kind,
        state: sample[kind + '_bytes'], unit: 'B', bytes: sample[kind + '_bytes'], capacityBytes: sample.total_bytes,
        lastChangedSeconds: sample.measured_at, attributeOnly: false, ambiguous: false,
        sourceChanged: changed, capacityChanged: !!prev && sample.total_bytes !== prev.sample.total_bytes,
        unitChanged: false, breakBefore: changed});
      prev = {identity, sample};
    }
    const start = requested.start * 1000, end = requested.end * 1000;
    const boundaries = [...new Set([start, ...selected.map(s => s.measured_at * 1000), end])].sort((a, b) => a - b);
    const series = ['used', 'total'].map(kind => ({kind,
      segments: rows.filter(r => r.kind === kind).map(row => ({continuity: 'unknown', points: [row]})),
      gaps: boundaries.slice(1).map((to, i) => ({from: boundaries[i], to, reason: 'unconfirmed_interval'}))}));
    // Display stored-state holds, separate from physical coverage.
    // The 30-minute sampler may run late; a missing observation (>45 minutes)
    // or any source/capacity boundary starts a new visual run. No edge holding.
    const recordedStateMaxGapMs = coverage.schedule_seconds * 1500;
    const recordedStateSeries = ['used', 'total'].map(kind => {
      const segments = [];
      for (const row of rows.filter(row => row.kind === kind)) {
        const previous = segments.at(-1)?.points.at(-1);
        if (!previous || row.breakBefore || row.sourceIdentity !== previous.sourceIdentity ||
            row.time - previous.time > recordedStateMaxGapMs) {
          segments.push({semantics: 'last_recorded_state', points: []});
        }
        segments.at(-1).points.push(row);
      }
      const gaps = [];
      let cursor = start;
      for (const segment of segments) {
        const first = segment.points[0].time, last = segment.points.at(-1).time;
        if (first > cursor) gaps.push({from: cursor, to: first, reason: 'no_recorded_state'});
        cursor = last;
      }
      if (end > cursor) gaps.push({from: cursor, to: end, reason: 'no_recorded_state'});
      return {kind, segments, gaps};
    });
    return freeze({rows, entityIds: [], backendSampleIds: selected.map(s => s.sample_id), sourceKey, series, recordedStateSeries, recordedStateMaxGapMs, missing: [],
      start, end, invalid: 0, inspected: samples.length, orderIssues: 0,
      capped: dto.capped || samples.length > 1200 || (paged && samples.length < dto.total_rows),
      renderSubset: {policy: 'newest_1200_samples_from_supplied_page', suppliedSamples: samples.length, renderedSamples: selected.length},
      coverage: 'unknown', retention: 'unknown', continuity: 'unknown', physicalContinuity: 'unknown', confirmedIntervals: [],
      entryIdentity, revisionIdentity, rawSamples: clone(samples), requestedWindow: clone(requested), observedWindow: clone(observed),
      observationCoverage: clone(coverage), backendSegments: clone(dto.segments), observationGaps: clone(dto.gaps),
      lastSuccess: dto.last_success, pagination: paged ? {pageOffset: dto.page_offset, totalRows: dto.total_rows, nextOffset: dto.next_offset} : null});
  }
  return Object.freeze({validateStatus, selectSource, capacitySnapshot, projectHistory, forecastView});
})();
// END STORAGE_BACKEND_ADAPTER

// Provenance: ha-tools-shared shared/ha-tools-card-layout.js 1.0.4 SHA256 d20f816edec8c73720bcc5c4726f1997be417d1387d1d00f165248f4156010bd
// HA_CARD_LAYOUT_START
// HA Tools card layout DB1 1.0.4 (ha-tools-shared shared/ha-tools-card-layout.js):
// variants, sections grid, appearance, tap/hold/double actions, small-card
// summary rendering, full-card dialog, ha-form editor schema and guarded
// registration. Vendored inside each consumer's closure, never a window API.
//
// Contract for consumers (one card):
//   const L = createCardLayoutV1();
//   setConfig(raw)      { this._raw = raw; this._layout = L.normalizeCardLayoutConfig(raw, SPEC); }
//   getGridOptions()    { return L.cardGridOptions(this._layout, SPEC); }
//   getCardSize()       { return L.cardSize(this._layout, SPEC); }
//   render small        root.innerHTML = `<style>${L.layoutCss}</style>` +
//                         L.renderSummary(this._layout, SPEC.summary(hass, this._layout), esc);
//                       L.bindCardActions(root.querySelector('[data-hat-open]'), {
//                         tap: () => L.fireTapAction(this, L.tapAction(this._layout), {tagName, config: L.fullConfigFor(this._raw), hass}),
//                         hold: ..., doubleTap: ... });
//   full card         reads showTitle(config): false inside the full-card dialog, where
//                       only the card's own title text is hidden (actions, status stay).
//   `variant` absent (normalized.variant === null) means the tool's own legacy
//   rendering and SPEC.fullGrid: existing YAML must render exactly as before.
//   Persist the raw config; the normalized object is runtime-only.
//
// State colours (1.0.4, one rule for the portfolio): ok and idle colour only
// the icon. warn and error also tint the card background with the theme's
// --warning-color / --error-color at STATE_TINT % over the card background
// (a translucent layer, so `flat` tints whatever is behind it the same way);
// text on a tinted card keeps >= 4.5:1 in HA's light and dark themes.
// accent: theme opts out (theme colour instead of state colour). Themes and
// card-mod override the layer with --ha-tools-warn-tint / --ha-tools-error-tint.
// Tools must not add their own state background on top of it.
// Compact (1.0.4): its height does not depend on width or the user's role.
// Every line is one line with an ellipsis and its full text in `title`;
// action buttons never wrap; when quick actions are configured but none is
// offered to this user (e.g. administrator-only actions for a household
// member) the empty action row keeps its height. The one exception is a
// notice (summary.notice, e.g. a missing entity): it wraps below the lines,
// because a warning cut by an ellipsis hides what to do.
// Missing entities (1.0.4): entityRefs / missingEntities / missingEntityNotice
// name an entity of the card's own YAML that no longer exists, with the
// editor's label of its field (never the raw key such as `tap_entity`).
function createCardLayoutV1() {
  // Not named VERSION: frontend publish checks take a plugin's own version from
  // a version constant of that name in the asset, and this module is vendored into plugins.
  const LAYOUT_VERSION = '1.0.4';
  const VARIANTS = ['button', 'tile', 'compact', 'full'];
  const TAP_KINDS = ['full', 'more-info', 'navigate'];
  const GESTURE_KINDS = ['none', 'full', 'more-info', 'navigate'];
  const APPEARANCES = ['card', 'flat', 'pill'];
  const ACCENTS = ['state', 'theme'];
  const STATES = ['ok', 'warn', 'error', 'idle'];
  const BOOLEANS = ['show_header', 'show_help', 'show_support', 'show_icon', 'show_name', 'show_state'];
  const MAX_QUICK_ACTIONS = 3;
  const BASE_DEFAULTS = {show_header:true, show_help:true, show_support:true, show_icon:true, show_name:true,
    show_state:true, appearance:'card', accent:'state', tap_target:'full', hold_action:'none', double_tap_action:'none'};
  const GRID = {
    button: {columns:6, rows:1, min_columns:3, min_rows:1, max_rows:1},
    tile: {columns:6, rows:1, min_columns:3, min_rows:1, max_rows:2},
    compact: {columns:12, rows:'auto', min_rows:2, min_columns:6},
  };
  const DEFAULT_FULL_GRID = {columns:12, min_rows:3, min_columns:6};
  // Shared by layoutCss and estimateRows: every text line is nowrap+ellipsis
  // and actions never wrap, so heights do not depend on the card width.
  const METRICS = {row:56, gap:8, pad:8, icon:36, line:20, small:16, action:36, lineGap:4};
  // Button and tile wider than 140 px follow Bubble Card's button (measured on
  // a live dashboard): 42 px icon circle, 24 px glyph, 10 px to the text, 13/18
  // name, 12/18 state at 70 % opacity, 16 px after the text.
  const BUTTON = {icon:42, glyph:24, textGap:10, name:13, state:12, line:18, end:16, stateOpacity:0.7};
  // Background tint of warn and error cards, in % of the state colour.
  const STATE_TINT = 16;
  const ENTITY_ID = /^[a-z0-9_]+\.[a-z0-9_]+$/;
  const ICON = /^[a-z0-9-]+:[a-z0-9-]+$/;
  const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const copy = value => Array.isArray(value) ? value.map(copy) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, copy(v)])) : value;
  const label = (value, language) => {
    if (value && typeof value === 'object') return String(String(language).startsWith('pl') ? value.pl ?? value.en ?? '' : value.en ?? value.pl ?? '');
    return value == null ? '' : String(value);
  };
  const validPath = value => typeof value === 'string' && value.length <= 512 && /^\/(?!\/)[^\s\\\u0000-\u001f\u007f]*$/.test(value);

  // ---- spec ---------------------------------------------------------------
  function checkSpec(spec = {}) {
    if (!spec || typeof spec !== 'object') throw new TypeError('card layout spec must be an object');
    const tabs = spec.tabs || [];
    if (!Array.isArray(tabs) || new Set(tabs).size !== tabs.length || tabs.some(id => typeof id !== 'string' || !id)) throw new TypeError('spec.tabs must be unique tab ids');
    if (spec.defaultTab !== undefined && !tabs.includes(spec.defaultTab)) throw new TypeError('spec.defaultTab must be one of spec.tabs');
    const variants = spec.variants || VARIANTS;
    if (!Array.isArray(variants) || !variants.length || variants.some(v => !VARIANTS.includes(v))) throw new TypeError('spec.variants must be a subset of ' + VARIANTS.join(', '));
    const quick = spec.quickActions || [];
    if (!Array.isArray(quick) || new Set(quick.map(a => a?.id)).size !== quick.length || quick.some(a => typeof a?.id !== 'string' || !a.id)) throw new TypeError('spec.quickActions must have unique ids');
    for (const [key, scope] of Object.entries(spec.scope || {})) {
      if (!['entity', 'area', 'select', 'text'].includes(scope?.selector)) throw new TypeError(`spec.scope.${key}.selector must be entity / area / select / text`);
      if (scope.selector === 'select' && !Array.isArray(scope.options)) throw new TypeError(`spec.scope.${key}.options must be a list`);
    }
    return {tabs, variants, quick, defaults:{...BASE_DEFAULTS, ...(spec.defaults || {})}, lenient:new Set(spec.lenientKeys || [])};
  }
  const defaultQuickActions = s => s.quick.filter(a => a.default === true).map(a => a.id).slice(0, MAX_QUICK_ACTIONS);
  const defaultTabFor = (spec, visible) => spec.defaultTab !== undefined && visible.includes(spec.defaultTab) ? spec.defaultTab : visible[0];

  // ---- normalization ------------------------------------------------------
  // Throws only for keys this module introduces. Keys listed in
  // spec.lenientKeys existed in the tool before DB1: an invalid value falls
  // back to the default exactly as the tool tolerated it. `title` never throws.
  function normalizeCardLayoutConfig(config, spec = {}) {
    if (config === undefined) config = {};
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('Invalid configuration: expected an object');
    const s = checkSpec(spec);
    const out = {...config};
    const fail = (key, message) => { if (!s.lenient.has(key)) throw new Error(`${key}: ${message}`); return undefined; };
    const given = key => own(config, key) && config[key] !== undefined;

    // Variant. compact:true is the legacy flag; spec.legacyCompact keeps the
    // tool's old compact rendering (variant stays null, config.compact passes through).
    let variant = null;
    if (given('variant')) {
      variant = s.variants.includes(config.variant) ? config.variant : fail('variant', `expected one of ${s.variants.join(' / ')}`) ?? null;
    } else if (config.compact === true && !spec.legacyCompact && s.variants.includes('compact')) variant = 'compact';
    out.variant = variant;

    for (const key of BOOLEANS) out[key] = given(key) ? (typeof config[key] === 'boolean' ? config[key] : fail(key, 'expected true or false') ?? s.defaults[key]) : s.defaults[key];
    out.appearance = given('appearance') ? (APPEARANCES.includes(config.appearance) ? config.appearance : fail('appearance', 'expected card / flat / pill') ?? s.defaults.appearance) : s.defaults.appearance;
    out.accent = given('accent') ? (ACCENTS.includes(config.accent) ? config.accent : fail('accent', 'expected state / theme') ?? s.defaults.accent) : s.defaults.accent;
    if (given('icon') && !(typeof config.icon === 'string' && ICON.test(config.icon))) { fail('icon', 'expected an icon such as mdi:shield'); delete out.icon; }
    if (given('name') && typeof config.name !== 'string') { fail('name', 'expected text'); delete out.name; }
    if (given('title') && typeof config.title !== 'string' && typeof config.title !== 'number') delete out.title;

    // Entity and path used by tap/hold/double. spec.entityKey names a legacy
    // key (EO: `entity`) read when tap_entity is absent.
    const entity = given('tap_entity') ? config.tap_entity : spec.entityKey && given(spec.entityKey) ? config[spec.entityKey] : undefined;
    out.tap_entity = null;
    if (entity !== undefined) {
      if (typeof entity === 'string' && ENTITY_ID.test(entity)) out.tap_entity = entity;
      else if (given('tap_entity')) fail('tap_entity', 'expected an entity id such as sensor.example');
    }
    out.navigation_path = null;
    if (given('navigation_path')) {
      if (validPath(config.navigation_path)) out.navigation_path = config.navigation_path;
      else fail('navigation_path', 'expected a Home Assistant path starting with a single /');
    }
    const gesture = (key, kinds) => {
      if (!given(key)) return s.defaults[key];
      let value = config[key];
      if (typeof value === 'string' && value.startsWith('/') && kinds === TAP_KINDS) {
        // DH/Baby shipped `tap_target: /panel` before DB1.
        return validPath(value) ? {action:'navigate', navigation_path:value} : fail(key, 'path must start with a single /') ?? s.defaults[key];
      }
      if (typeof value === 'string' && spec.tapAliases && own(spec.tapAliases, value)) value = spec.tapAliases[value];
      if (typeof value === 'string') return kinds.includes(value) ? value : fail(key, `expected one of ${kinds.join(' / ')}`) ?? s.defaults[key];
      if (value && typeof value === 'object' && !Array.isArray(value) && kinds.includes(value.action)) {
        if (value.entity !== undefined && !(typeof value.entity === 'string' && ENTITY_ID.test(value.entity))) return fail(key, 'entity must be an entity id') ?? s.defaults[key];
        if (value.navigation_path !== undefined && !validPath(value.navigation_path)) return fail(key, 'navigation_path must start with a single /') ?? s.defaults[key];
        return {...value};
      }
      return fail(key, `expected one of ${kinds.join(' / ')}`) ?? s.defaults[key];
    };
    out.tap_target = gesture('tap_target', TAP_KINDS);
    out.hold_action = gesture('hold_action', GESTURE_KINDS);
    out.double_tap_action = gesture('double_tap_action', GESTURE_KINDS);
    for (const key of ['tap_target', 'hold_action', 'double_tap_action']) {
      const kind = typeof out[key] === 'string' ? out[key] : out[key].action;
      if (kind === 'more-info' && !(out[key].entity || out.tap_entity)) fail(key, 'more-info needs tap_entity');
      if (kind === 'navigate' && !(out[key].navigation_path || out.navigation_path)) fail(key, 'navigate needs navigation_path');
    }

    // Tabs exist only for tools that declare them; otherwise the keys pass through.
    if (s.tabs.length) {
      let visible = s.tabs;
      if (given('tabs')) {
        const tabs = config.tabs;
        if (Array.isArray(tabs) && tabs.length && new Set(tabs).size === tabs.length && tabs.every(id => s.tabs.includes(id))) visible = [...tabs];
        else fail('tabs', `expected a non-empty list of unique tabs from ${s.tabs.join(', ')}`);
      }
      out.tabs = visible;
      out.default_tab = defaultTabFor(spec, visible);
      if (given('default_tab')) {
        if (visible.includes(config.default_tab)) out.default_tab = config.default_tab;
        else fail('default_tab', `must be one of the visible tabs (${visible.join(', ')})`);
      }
    }

    if (s.quick.length) {
      out.quick_actions = defaultQuickActions(s);
      if (given('quick_actions')) {
        const ids = config.quick_actions, known = s.quick.map(a => a.id);
        if (Array.isArray(ids) && ids.length <= MAX_QUICK_ACTIONS && new Set(ids).size === ids.length && ids.every(id => known.includes(id))) out.quick_actions = [...ids];
        else fail('quick_actions', `expected up to ${MAX_QUICK_ACTIONS} unique actions from ${known.join(', ')}`);
      }
    }

    for (const [key, scope] of Object.entries(spec.scope || {})) {
      if (!given(key)) continue;
      const value = config[key], list = Array.isArray(value) ? value : [value];
      const ok = (scope.multiple ? Array.isArray(value) : !Array.isArray(value)) && list.every(item =>
        scope.selector === 'entity' ? typeof item === 'string' && ENTITY_ID.test(item) && (!scope.domain || item.startsWith(scope.domain + '.'))
          : scope.selector === 'select' ? scope.options.some(option => (option?.value ?? option) === item)
            : typeof item === 'string' && item.length > 0);
      // A lenient (pre-DB1) scope key keeps the tool's own handling of its value.
      if (!ok) fail(key, `invalid ${scope.selector}${scope.multiple ? ' list' : ''}`);
    }
    return out;
  }

  // ---- grid ---------------------------------------------------------------
  function cardGridOptions(normalized, spec = {}, state = {}) {
    const variant = normalized?.variant ?? null;
    if (state.expanded !== true && GRID[variant]) return {...GRID[variant]};
    if (variant === null && normalized?.compact === true && spec.legacyCompact?.grid) return {...spec.legacyCompact.grid};
    return {...(spec.fullGrid || DEFAULT_FULL_GRID)};
  }
  function cardSize(normalized, spec = {}, state = {}) {
    const variant = normalized?.variant ?? null;
    if (state.expanded !== true && (variant === 'button' || variant === 'tile')) return 1;
    if (state.expanded !== true && variant === 'compact') return spec.compactCardSize ?? 3;
    if (variant === null && normalized?.compact === true && spec.legacyCompact?.cardSize) return spec.legacyCompact.cardSize;
    return spec.fullCardSize ?? 6;
  }
  // Rows the small variant needs in a sections grid (56 px rows, 8 px gaps).
  function estimateRows(variant, shape = {}) {
    const m = METRICS;
    let height;
    if (variant === 'button' || variant === 'tile') height = m.row;
    else if (variant === 'compact') {
      height = m.pad * 2 + m.icon;
      if (shape.secondary) height += m.lineGap + m.line;
      if (Math.min(shape.actions || 0, MAX_QUICK_ACTIONS) > 0) height += m.lineGap + m.action;
    } else return null;
    return Math.max(1, Math.ceil((height + m.gap) / (m.row + m.gap)));
  }

  // ---- actions ------------------------------------------------------------
  // Descriptor: {kind:'open-full'|'more-info'|'navigate'|'none', entityId?, path?}
  function tapAction(normalized, which = 'tap') {
    const key = which === 'hold' ? 'hold_action' : which === 'double_tap' ? 'double_tap_action' : 'tap_target';
    const value = normalized?.[key] ?? (key === 'tap_target' ? 'full' : 'none');
    const kind = typeof value === 'string' ? value : value?.action;
    if (kind === 'more-info') {
      const entityId = value?.entity || normalized.tap_entity;
      return entityId ? {kind:'more-info', entityId} : {kind:'none'};
    }
    if (kind === 'navigate') {
      const path = value?.navigation_path || normalized.navigation_path;
      return validPath(path) ? {kind:'navigate', path} : {kind:'none'};
    }
    if (kind === 'full') return {kind:'open-full'};
    return {kind:'none'};
  }
  // Dispatches HA's own frontend events; never calls services. Returns true
  // when handled. 'open-full' needs fullCard = {tagName, config, hass?, title?, language?};
  // the dialog title is the small card's name, title or tool name (displayNameFor).
  function fireTapAction(host, descriptor, fullCard) {
    const win = host?.ownerDocument?.defaultView || (typeof window !== 'undefined' ? window : null);
    if (!win || !descriptor) return false;
    const Custom = win.CustomEvent || (typeof CustomEvent !== 'undefined' ? CustomEvent : null);
    if (descriptor.kind === 'more-info' && typeof descriptor.entityId === 'string' && ENTITY_ID.test(descriptor.entityId)) {
      host.dispatchEvent(new Custom('hass-more-info', {detail:{entityId:descriptor.entityId}, bubbles:true, composed:true}));
      return true;
    }
    if (descriptor.kind === 'navigate' && validPath(descriptor.path)) {
      win.history.pushState(null, '', descriptor.path);
      win.dispatchEvent(new Custom('location-changed', {detail:{replace:false}}));
      return true;
    }
    if (descriptor.kind === 'open-full' && fullCard?.tagName) return !!openFullCardDialog(host, fullCard.tagName, fullCard.config, fullCard);
    return false;
  }
  // Pointer, click and keyboard (Enter/Space) on the [data-hat-open] element.
  // Without a doubleTap handler a tap fires immediately.
  function bindCardActions(element, handlers = {}, options = {}) {
    const holdMs = options.holdMs ?? 500, doubleMs = options.doubleMs ?? 250;
    let holdTimer = null, tapTimer = null, held = false;
    const clearHold = () => { if (holdTimer !== null) clearTimeout(holdTimer); holdTimer = null; };
    const tap = () => {
      if (!handlers.doubleTap) { handlers.tap?.(); return; }
      if (tapTimer !== null) { clearTimeout(tapTimer); tapTimer = null; handlers.doubleTap(); return; }
      tapTimer = setTimeout(() => { tapTimer = null; handlers.tap?.(); }, doubleMs);
    };
    const down = event => {
      if (!handlers.hold || (event.button !== undefined && event.button !== 0)) return;
      held = false; clearHold();
      holdTimer = setTimeout(() => { holdTimer = null; held = true; handlers.hold(); }, holdMs);
    };
    const click = event => { clearHold(); if (held) { held = false; event.preventDefault?.(); return; } tap(); };
    const key = event => {
      if (event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
      event.preventDefault?.(); handlers.tap?.();
    };
    const menu = event => { if (handlers.hold) event.preventDefault?.(); };
    const listeners = [['pointerdown', down], ['pointerup', clearHold], ['pointercancel', clearHold], ['pointerleave', clearHold], ['click', click], ['keydown', key], ['contextmenu', menu]];
    for (const [type, fn] of listeners) element.addEventListener(type, fn);
    return () => { clearHold(); if (tapTimer !== null) clearTimeout(tapTimer); tapTimer = null; for (const [type, fn] of listeners) element.removeEventListener(type, fn); };
  }
  // The config given to the full card inside the dialog: same tool settings,
  // full layout, no small-card keys (prevents a dialog opening a dialog).
  // The dialog header already shows the title, so show_title: false asks the
  // card to hide only its own title text; its header actions and status stay.
  // show_header is never set here: an explicit value in the YAML passes through.
  // A card that ignores show_title shows the title twice, which is harmless.
  function fullConfigFor(config = {}) {
    const out = copy(config);
    for (const key of ['compact', 'tap_target', 'tap_entity', 'navigation_path', 'hold_action', 'double_tap_action', 'appearance', 'accent', 'show_icon', 'show_name', 'show_state', 'icon', 'name', 'quick_actions']) delete out[key];
    out.variant = 'full';
    out.show_title = config?.show_title === true;
    return out;
  }
  // Whether a card shows its own title text (false only for show_title: false).
  const showTitle = config => config?.show_title !== false;
  // The full-card dialog title of a small card: its `name`, then its `title`,
  // then the tool's name, as renderSummary writes it on the [data-hat-open]
  // element; '' when absent.
  function displayNameFor(host) {
    const el = host?.shadowRoot?.querySelector?.('[data-hat-open][data-hat-name]');
    return el ? el.getAttribute('data-hat-name') || '' : '';
  }

  // ---- full card dialog ---------------------------------------------------
  const DIALOG_TAG = 'ha-tools-full-card-dialog-v1';
  // Behaviour revision of the dialog element. A window defines the element
  // once; when an older bundle defined it first, this copy uses its own tag
  // (DIALOG_TAG-r<revision>) instead of the older behaviour.
  const DIALOG_REVISION = 2;
  const DIALOG_CSS = `:host{position:fixed;inset:0;z-index:8;pointer-events:none}
dialog{pointer-events:auto;box-sizing:border-box;inline-size:min(calc(100vw - 32px),960px);max-inline-size:none;max-block-size:calc(100dvh - 32px);padding:0;border:var(--ha-card-border-width,1px) solid var(--ha-card-border-color,var(--divider-color,#e0e0e0));border-radius:var(--ha-dialog-border-radius,var(--ha-card-border-radius,12px));background:var(--ha-dialog-surface-background,var(--card-background-color,#fff));color:var(--primary-text-color,#212121);overflow:hidden;display:flex;flex-direction:column}
dialog:not([open]){display:none}
dialog::backdrop{background:var(--ha-dialog-scrim-color,var(--dialog-backdrop-color,rgba(0,0,0,.32)))}
header{display:flex;align-items:center;gap:8px;padding:8px 8px 8px 16px;border-block-end:1px solid var(--divider-color,#e0e0e0)}
h2{flex:1;min-inline-size:0;margin:0;font-size:18px;line-height:24px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
button{display:grid;place-items:center;inline-size:44px;block-size:44px;padding:0;border:0;border-radius:50%;background:transparent;color:inherit;font:inherit;cursor:pointer}
button:focus-visible{outline:2px solid var(--primary-color,#03a9f4);outline-offset:2px}
.body{overflow:auto;overscroll-behavior:contain;padding:8px;min-block-size:0}
[data-hat-guard]{position:absolute;inline-size:1px;block-size:1px;overflow:hidden;opacity:0}
@media (max-width:599px){dialog{inline-size:100vw;block-size:100dvh;max-block-size:100dvh;margin:0;border:0;border-radius:0}}`;
  // Sequential focus order of a subtree, across open shadow roots and slots
  // (flat tree order). Hidden, disabled and inert elements are skipped.
  function tabbableElements(root) {
    const out = [];
    const visible = el => typeof el.checkVisibility === 'function' ? el.checkVisibility({visibilityProperty:true, checkVisibilityCSS:true}) : el.getClientRects?.().length > 0;
    const tabbable = el => el.tabIndex >= 0 && el.disabled !== true && !el.matches?.(':disabled') && !el.inert && !el.hasAttribute?.('data-hat-guard') && visible(el);
    const children = node => {
      if (node.shadowRoot) return [...node.shadowRoot.children];
      if (node.localName === 'slot' && typeof node.assignedElements === 'function') {
        const assigned = node.assignedElements({flatten:true});
        if (assigned.length) return assigned;
      }
      return [...(node.children || [])];
    };
    const visit = node => { for (const el of children(node)) { if (el.inert) continue; if (tabbable(el)) out.push(el); visit(el); } };
    visit(root);
    return out;
  }
  // Where Tab / Shift+Tab must move focus so it never leaves the modal dialog;
  // null lets the browser move it. `inside` = focus is in the dialog,
  // `active` = the deepest focused element, `list` = tabbableElements(dialog).
  function tabTrapTarget({shift = false, inside = true, active = null, list = []} = {}) {
    if (!list.length) return null;
    const first = list[0], last = list[list.length - 1];
    if (!inside) return shift ? last : first;
    if (!shift && active === last) return first;
    if (shift && active === first) return last;
    return null;
  }
  // Where focus goes when the dialog closes: the opener while it is still in
  // the page; after the small card re-rendered (opener replaced), the
  // [data-hat-open] element of the same card, then the card itself.
  function returnTarget(opener, host) {
    if (opener?.isConnected) return opener;
    if (!host?.isConnected) return null;
    const open = host.shadowRoot?.querySelector?.('[data-hat-open]');
    return open?.isConnected ? open : host;
  }
  // Focused elements from the document down through open shadow roots.
  function activeChain(doc) {
    const chain = [];
    for (let a = doc.activeElement; a; a = a.shadowRoot?.activeElement) chain.push(a);
    return chain;
  }
  // True when `el` sits inside an open modal <dialog> other than `own`.
  function inOtherModal(el, own) {
    for (let n = el; n; n = n.parentNode || n.host) if (n !== own && n.localName === 'dialog' && n.matches?.(':modal')) return true;
    return false;
  }
  // Defined once per window, whichever bundle loads first.
  function defineFullCardDialog(win) {
    const existing = win.customElements.get(DIALOG_TAG);
    if (existing && (existing.haToolsRevision || 0) >= DIALOG_REVISION) return DIALOG_TAG;
    const tag = existing ? `${DIALOG_TAG}-r${DIALOG_REVISION}` : DIALOG_TAG;
    if (win.customElements.get(tag)) return tag;
    win.customElements.define(tag, class extends win.HTMLElement {
      static get haToolsRevision() { return DIALOG_REVISION; }
      open({tagName, config, hass, title, language, opener, host}) {
        const doc = this.ownerDocument, view = doc.defaultView, pl = String(language || '').startsWith('pl');
        const root = this.shadowRoot || this.attachShadow({mode:'open'});
        root.innerHTML = `<style>${DIALOG_CSS}</style><dialog aria-labelledby="t" aria-modal="true"><header><h2 id="t"></h2><button type="button" data-close autofocus><ha-icon icon="mdi:close" aria-hidden="true"></ha-icon></button></header><div class="body"></div><span data-hat-guard tabindex="0" aria-hidden="true"></span></dialog>`;
        root.querySelector('h2').textContent = title ? String(title) : '';
        const close = root.querySelector('[data-close]');
        close.setAttribute('aria-label', pl ? 'Zamknij' : 'Close');
        const card = doc.createElement(tagName);
        card.setConfig(copy(config || {}));
        if (hass) card.hass = hass;
        root.querySelector('.body').append(card);
        this._card = card; this._opener = opener || null; this._host = host || null;
        this._id = Math.random().toString(36).slice(2);
        this._popstate = () => { if (view.history.state?.haToolsFullCard !== this._id) this.close(true); };
        const dialog = root.querySelector('dialog');
        dialog.addEventListener('cancel', event => { event.preventDefault(); this.close(); });
        close.addEventListener('click', () => this.close());
        // Focus trap: Tab after the last control and Shift+Tab before the close
        // button wrap around, so focus never reaches the page or browser chrome.
        // A dialog Home Assistant opens on top (more-info from a row in the
        // full card) keeps its own focus; ours resumes when it closes.
        this._keydown = event => {
          if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
          const chain = activeChain(doc), active = chain[chain.length - 1] || null, inside = chain.includes(this);
          if (!inside && inOtherModal(active, dialog)) return;
          const target = tabTrapTarget({shift:event.shiftKey, inside, active, list:tabbableElements(dialog)});
          if (target) { event.preventDefault(); target.focus(); }
        };
        this._lastFocus = null;
        dialog.addEventListener('focusin', event => { this._lastFocus = event.composedPath()[0] || null; });
        this._dialogClosed = () => setTimeout(() => {
          if (!this._id) return;
          const chain = activeChain(doc), active = chain[chain.length - 1] || null;
          if (chain.includes(this) || inOtherModal(active, dialog)) return;
          (this._lastFocus?.isConnected ? this._lastFocus : close).focus({preventScroll:true});
        }, 0);
        // Navigation from inside the full card leaves the dialog behind.
        this._href = view.location.href;
        this._location = () => { if (view.location.href !== this._href) this.close(true); };
        root.querySelector('[data-hat-guard]').addEventListener('focus', () => close.focus());
        doc.addEventListener('keydown', this._keydown, true);
        view.history.pushState({...(view.history.state || {}), haToolsFullCard:this._id}, '', view.location.href);
        view.addEventListener('popstate', this._popstate);
        view.addEventListener('location-changed', this._location);
        view.addEventListener('dialog-closed', this._dialogClosed);
        dialog.showModal();
        this._setBackground(true);
        if (root.activeElement !== close) close.focus();
        return this;
      }
      // The page behind the modal is inert and hidden from assistive technology
      // while it is open; only what this dialog changed is restored. Mounted in
      // Home Assistant's root, that is the branch holding the page and the
      // opener plus the other body children; HA's own dialogs mounted beside
      // it stay usable, so more-info opened from the full card works.
      _backgroundTargets() {
        const doc = this.ownerDocument, mount = this.parentNode;
        const skip = el => el === this || el.inert || ['script', 'style', 'link', 'template', 'meta'].includes(el.localName);
        if (!mount || mount === doc.body) return [...doc.body.children].filter(el => !skip(el));
        let branch = null;
        for (let n = this._opener; n; n = n.parentNode || n.host) if (n.parentNode === mount) { branch = n; break; }
        return [...[...mount.children].filter(el => !skip(el) && (el === branch || el.localName === 'home-assistant-main')),
          ...[...doc.body.children].filter(el => el !== mount.host && !skip(el))];
      }
      _setBackground(hidden) {
        if (hidden) {
          this._background = [];
          for (const el of this._backgroundTargets()) {
            this._background.push([el, el.getAttribute('aria-hidden')]);
            el.inert = true; el.setAttribute('aria-hidden', 'true');
          }
          return;
        }
        for (const [el, aria] of this._background || []) {
          el.inert = false;
          if (aria === null) el.removeAttribute('aria-hidden'); else el.setAttribute('aria-hidden', aria);
        }
        this._background = [];
      }
      set hass(value) { if (this._card) this._card.hass = value; }
      get card() { return this._card || null; }
      disconnectedCallback() { if (this._id) this.close(true); }
      close(fromHistory = false) {
        if (!this._id) return;
        const doc = this.ownerDocument, view = doc.defaultView, id = this._id;
        this._id = null;
        view.removeEventListener('popstate', this._popstate);
        view.removeEventListener('location-changed', this._location);
        view.removeEventListener('dialog-closed', this._dialogClosed);
        doc.removeEventListener('keydown', this._keydown, true);
        this._setBackground(false);
        this.shadowRoot?.querySelector('dialog')?.close();
        if (!fromHistory && view.history.state?.haToolsFullCard === id) view.history.back();
        this.remove();
        returnTarget(this._opener, this._host)?.focus({preventScroll:true});
        this.dispatchEvent(new view.CustomEvent('closed'));
      }
    });
    return tag;
  }
  const openDialogs = new WeakMap();
  // Native <dialog>.showModal() plus a focus trap and an inert page behind it:
  // Tab wraps inside, Esc and browser back close it, focus returns to the
  // opener, full-screen sheet below 600 px. Forward hass with handle.hass = hass.
  // Mounted where Home Assistant mounts its own dialogs (the home-assistant
  // shadow root; document.body elsewhere), so the frontend events of the full
  // card (hass-more-info, hass-action, show-dialog, hass-notification,
  // context-request ...) reach HA's root listeners on their normal path.
  // The title is the small card's name, then its title, then the tool's name
  // (displayNameFor), then options.title, then the config's title.
  function openFullCardDialog(host, tagName, fullConfig, options = {}) {
    const doc = host.ownerDocument, win = doc.defaultView;
    const current = openDialogs.get(host);
    if (current?.isConnected) return current;
    const element = doc.createElement(defineFullCardDialog(win));
    const ha = doc.querySelector('home-assistant');
    (ha?.shadowRoot || doc.body).append(element);
    const opener = options.opener || host.shadowRoot?.activeElement || host;
    try {
      element.open({tagName, config:fullConfig, hass:options.hass ?? host.hass ?? host._hass,
        title:displayNameFor(host) || options.title || fullConfig?.title, language:options.language ?? (host.hass ?? host._hass)?.language, opener, host});
    } catch (error) { element.remove(); throw error; }
    openDialogs.set(host, element);
    element.addEventListener('closed', () => { if (openDialogs.get(host) === element) openDialogs.delete(host); });
    return element;
  }

  // ---- appearance and small-card rendering --------------------------------
  // Inline custom properties for the .hat-l root. Theme and card-mod users
  // override --ha-tools-* on the card host; defaults produce no overrides.
  function appearanceVars(normalized = {}) {
    const vars = {};
    if (normalized.appearance === 'pill') vars['--hat-l-radius'] = 'var(--ha-tools-card-radius,999px)';
    if (normalized.appearance === 'flat') {
      vars['--hat-l-bg'] = 'var(--ha-tools-card-background,transparent)';
      vars['--hat-l-border'] = 'var(--ha-tools-card-border,none)';
      vars['--hat-l-shadow'] = 'var(--ha-tools-card-box-shadow,none)';
    }
    if (normalized.accent === 'theme') {
      vars['--hat-l-accent'] = 'var(--ha-tools-accent,var(--primary-color,#03a9f4))';
      vars['--hat-l-glyph'] = 'var(--hat-l-accent)';
      vars['--hat-l-tint'] = 'transparent';
    }
    return vars;
  }
  const styleAttr = vars => Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(';');
  const m = METRICS, b = BUTTON;
  const layoutCss = `.hat-l{container-type:inline-size;box-sizing:border-box;min-inline-size:0;block-size:100%;overflow:hidden;font:inherit;color:var(--primary-text-color,#212121);
--hat-l-state:var(--secondary-text-color,#727272);
--hat-l-bg:var(--ha-tools-card-background,var(--ha-card-background,var(--card-background-color,#fff)));
--hat-l-border:var(--ha-tools-card-border,var(--ha-card-border-width,1px) solid var(--ha-card-border-color,var(--divider-color,#e0e0e0)));
--hat-l-radius:var(--ha-tools-card-radius,var(--ha-card-border-radius,12px));
--hat-l-shadow:var(--ha-tools-card-box-shadow,var(--bubble-button-box-shadow,var(--bubble-box-shadow,var(--ha-card-box-shadow,none))));
--hat-l-pill-h:var(--ha-tools-pill-height,${m.row}px);
--hat-l-accent:var(--ha-tools-accent,var(--hat-l-state));
--hat-l-icon-bg:var(--ha-tools-icon-background,var(--bubble-button-icon-background-color,var(--bubble-icon-background-color,var(--secondary-background-color,#e5e5e5))));
--hat-l-glyph:var(--ha-tools-icon-color,var(--bubble-icon-color,var(--primary-text-color,#212121)));
background:var(--hat-l-bg);border:var(--hat-l-border);border-radius:var(--hat-l-radius);box-shadow:var(--hat-l-shadow);display:flex;align-items:center;gap:8px;padding:0 ${m.pad}px}
.hat-l[data-state=ok]{--hat-l-state:var(--success-color,#43a047)}
.hat-l[data-state=warn]{--hat-l-state:var(--warning-color,#ffa600)}
.hat-l[data-state=error]{--hat-l-state:var(--error-color,#db4437)}
.hat-l[data-state=idle]{--hat-l-state:var(--disabled-text-color,var(--secondary-text-color,#727272))}
.hat-l[data-state=warn],.hat-l[data-state=error]{--hat-l-glyph:var(--hat-l-accent)}
.hat-l[data-state=warn]{--hat-l-tint:var(--ha-tools-warn-tint,color-mix(in srgb,var(--hat-l-state) ${STATE_TINT}%,transparent))}
.hat-l[data-state=error]{--hat-l-tint:var(--ha-tools-error-tint,color-mix(in srgb,var(--hat-l-state) ${STATE_TINT}%,transparent))}
.hat-l[data-state=warn],.hat-l[data-state=error]{background:linear-gradient(var(--hat-l-tint),var(--hat-l-tint)),var(--hat-l-bg)}
.hat-l[data-variant=compact][data-state=warn] .hat-l-line,.hat-l[data-variant=compact][data-state=error] .hat-l-line,.hat-l[data-state=warn] .hat-l-summary,.hat-l[data-state=error] .hat-l-summary{color:color-mix(in srgb,var(--primary-text-color,#212121) 80%,transparent)}
.hat-l[data-variant=button]{block-size:var(--hat-l-pill-h)}
.hat-l-main{flex:1 1 auto;min-inline-size:0;display:flex;align-items:center;gap:${b.textGap}px;align-self:stretch;cursor:pointer;border-radius:inherit;outline:none;-webkit-tap-highlight-color:transparent;user-select:none}
.hat-l-main:focus-visible,.hat-l button:focus-visible{outline:2px solid var(--primary-color,#03a9f4);outline-offset:-2px}
.hat-l-icon{flex:none;display:grid;place-items:center;inline-size:${m.icon}px;block-size:${m.icon}px;border-radius:50%;color:var(--hat-l-accent);background:color-mix(in srgb,var(--hat-l-accent) 18%,transparent);--mdc-icon-size:22px}
.hat-l-text{flex:1 1 auto;min-inline-size:0;display:grid}
.hat-l-name,.hat-l-line,.hat-l-secondary{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-inline-size:0}
.hat-l-name{font-size:14px;line-height:${m.line}px;font-weight:500}
.hat-l-line{font-size:12px;line-height:${m.small}px;color:var(--secondary-text-color,#727272)}
.hat-l-value{font-weight:600;color:var(--primary-text-color,#212121)}
.hat-l[data-variant=button] .hat-l-icon,.hat-l[data-variant=tile] .hat-l-icon{inline-size:${b.icon}px;block-size:${b.icon}px;--mdc-icon-size:${b.glyph}px;color:var(--hat-l-glyph);background:var(--hat-l-icon-bg)}
.hat-l[data-variant=button] .hat-l-text,.hat-l[data-variant=tile] .hat-l-text{padding-inline-end:${b.end - m.pad}px}
.hat-l[data-variant=button] .hat-l-name,.hat-l[data-variant=tile] .hat-l-name{font-size:${b.name}px;line-height:${b.line}px;font-weight:600}
.hat-l[data-variant=button] .hat-l-line,.hat-l[data-variant=tile] .hat-l-line{font-size:${b.state}px;line-height:${b.line}px;color:var(--primary-text-color,#212121);opacity:${b.stateOpacity}}
.hat-l[data-variant=button] .hat-l-value,.hat-l[data-variant=tile] .hat-l-value{font-weight:400;color:inherit}
.hat-l-line .hat-l-secondary::before{content:" · "}
.hat-l-actions{flex:none;display:flex;flex-wrap:nowrap;gap:4px;min-inline-size:0}
.hat-l-actions button{display:inline-flex;align-items:center;justify-content:center;gap:6px;block-size:${m.action}px;min-inline-size:${m.action}px;padding:0 8px;border:0;border-radius:var(--ha-tools-action-radius,999px);background:color-mix(in srgb,var(--hat-l-accent) 14%,transparent);color:var(--primary-text-color,#212121);font:inherit;font-size:13px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;--mdc-icon-size:20px}
.hat-l-actions button:disabled{opacity:.5;cursor:default}
.hat-l[data-variant=button] .hat-l-actions button{padding:0;inline-size:${m.action}px;border-radius:50%}
.hat-l[data-variant=button] .hat-l-action-label{display:none}
.hat-l[data-variant=compact]{display:grid;grid-template-columns:minmax(0,1fr);align-content:start;gap:${m.lineGap}px;padding:${m.pad}px}
.hat-l[data-variant=compact] .hat-l-main{align-self:auto;block-size:${m.icon}px}
.hat-l[data-variant=compact] .hat-l-text{grid-template-columns:minmax(0,1fr) auto;column-gap:8px;align-items:baseline}
.hat-l[data-variant=compact] .hat-l-line{font-size:14px;line-height:${m.line}px;text-align:end}
.hat-l-summary{font-size:13px;line-height:${m.line}px;color:var(--secondary-text-color,#727272);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hat-l-notice{margin:0;font-size:13px;line-height:${m.line}px;color:var(--primary-text-color,#212121);white-space:normal;overflow-wrap:anywhere;min-inline-size:0}
.hat-l[data-variant=compact] .hat-l-actions button{flex:1 1 0;min-inline-size:0}
.hat-l[data-variant=compact] .hat-l-actions[data-hat-reserved]{block-size:${m.action}px}
@container (max-width:239px){.hat-l[data-variant=button] .hat-l-actions,.hat-l[data-variant=tile] .hat-l-actions,.hat-l[data-variant=button] .hat-l-line .hat-l-secondary,.hat-l[data-variant=tile] .hat-l-line .hat-l-secondary{display:none}.hat-l-action-label{display:none}}
@container (max-width:140px){.hat-l-name,.hat-l-line .hat-l-secondary,.hat-l[data-variant=button] .hat-l-actions,.hat-l[data-variant=tile] .hat-l-actions{display:none}.hat-l-main{gap:6px}.hat-l[data-variant=button] .hat-l-icon,.hat-l[data-variant=tile] .hat-l-icon{inline-size:${m.icon}px;block-size:${m.icon}px;--mdc-icon-size:22px}.hat-l[data-variant=button] .hat-l-text,.hat-l[data-variant=tile] .hat-l-text{padding-inline-end:0}.hat-l[data-variant=button] .hat-l-line,.hat-l[data-variant=tile] .hat-l-line{line-height:${m.small}px}}
@container (max-width:90px){.hat-l-icon{display:none}}`;

  function sanitizeSummary(summary = {}) {
    const text = value => value == null ? '' : typeof value === 'string' ? value : typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
    return {
      icon: typeof summary.icon === 'string' && ICON.test(summary.icon) ? summary.icon : 'mdi:information-outline',
      name: text(summary.name), value: text(summary.value), secondary: text(summary.secondary), notice: text(summary.notice),
      state: STATES.includes(summary.state) ? summary.state : 'idle',
      actions: (Array.isArray(summary.actions) ? summary.actions : []).filter(a => a && typeof a.id === 'string' && a.id)
        .map(a => ({id:a.id, label:text(a.label) || a.id, icon:typeof a.icon === 'string' && ICON.test(a.icon) ? a.icon : '', disabled:a.disabled === true})),
    };
  }
  // Renders the button / tile / compact surface from one tool summary.
  // `esc` must escape & < > " ' (the tool's own HTML escaper). The
  // [data-hat-open] element is role=button tabindex=0: the consumer binds
  // bindCardActions() (click, hold, double tap, Enter and Space) to it, and
  // delegated clicks on [data-hat-action] buttons run quick actions.
  function renderSummary(normalized, summary, esc) {
    if (typeof esc !== 'function') throw new TypeError('renderSummary needs an HTML escape function');
    const n = normalized || {}, s = sanitizeSummary(summary);
    const variant = ['button', 'tile', 'compact'].includes(n.variant) ? n.variant : 'tile';
    const icon = typeof n.icon === 'string' && ICON.test(n.icon) ? n.icon : s.icon;
    const name = typeof n.name === 'string' && n.name ? n.name : s.name;
    // Dialog title: the card's name, then its title, then the tool's name.
    const title = (typeof n.title === 'string' || typeof n.title === 'number') ? String(n.title) : '';
    const dialogName = typeof n.name === 'string' && n.name ? n.name : title || s.name;
    const showIcon = n.show_icon !== false, showName = n.show_name !== false, showState = n.show_state !== false;
    const limit = variant === 'tile' ? 1 : MAX_QUICK_ACTIONS;
    const allowed = Array.isArray(n.quick_actions) ? n.quick_actions : null;
    const actions = (allowed ? allowed.map(id => s.actions.find(a => a.id === id)).filter(Boolean) : s.actions).slice(0, limit);
    const spoken = [name, s.value, s.secondary].filter(Boolean).join(', ');
    const style = styleAttr(appearanceVars(n));
    const compact = variant === 'compact', tip = text => compact && text ? ` title="${esc(text)}"` : '';
    const line = showState && (s.value || s.secondary) ? `<span class="hat-l-line"${tip(s.value)}>${s.value ? `<span class="hat-l-value">${esc(s.value)}</span>` : ''}${s.secondary && variant !== 'compact' ? `<span class="hat-l-secondary">${esc(s.secondary)}</span>` : ''}</span>` : '';
    const main = `<div class="hat-l-main" role="button" tabindex="0" data-hat-open data-hat-name="${esc(dialogName)}" aria-label="${esc(spoken || name || icon)}">`
      + (showIcon ? `<span class="hat-l-icon" aria-hidden="true"><ha-icon icon="${esc(icon)}"></ha-icon></span>` : '')
      + `<span class="hat-l-text">${showName && name ? `<span class="hat-l-name" title="${esc(name)}">${esc(name)}</span>` : ''}${line}</span></div>`;
    const summaryRow = variant === 'compact' && showState && s.secondary ? `<div class="hat-l-summary"${tip(s.secondary)}>${esc(s.secondary)}</div>` : '';
    // Compact only: the notice wraps (whole text visible); button and tile keep it in the tool's tooltip.
    const noticeRow = compact && s.notice ? `<p class="hat-l-notice" role="status">${esc(s.notice)}</p>` : '';
    const buttons = actions.length ? `<div class="hat-l-actions">${actions.map(a => `<button type="button" data-hat-action="${esc(a.id)}" aria-label="${esc(a.label)}"${variant === 'button' || compact ? ` title="${esc(a.label)}"` : ''}${a.disabled ? ' disabled' : ''}>${a.icon ? `<ha-icon icon="${esc(a.icon)}" aria-hidden="true"></ha-icon>` : ''}<span class="hat-l-action-label">${esc(a.label)}</span></button>`).join('')}</div>`
      : compact && Array.isArray(n.quick_actions) && n.quick_actions.length ? '<div class="hat-l-actions" data-hat-reserved aria-hidden="true"></div>' : '';
    return `<div class="hat-l" data-variant="${variant}" data-appearance="${esc(APPEARANCES.includes(n.appearance) ? n.appearance : 'card')}" data-state="${s.state}"${style ? ` style="${esc(style)}"` : ''}>${main}${summaryRow}${noticeRow}${buttons}</div>`;
  }
  // The original DB1 tile API: one value, one secondary line, one action.
  function tileMarkup({icon, name, value, secondary, state, actionLabel} = {}, esc) {
    return renderSummary({variant:'tile'}, {icon, name, value, secondary, state, actions:actionLabel ? [{id:'primary', label:actionLabel}] : []}, esc);
  }
  // Calls spec.summary(hass, normalized) and renders it; a throwing summary
  // renders an idle surface instead of breaking the dashboard.
  function renderCardSummary(spec, hass, normalized, esc) {
    let summary;
    try { summary = typeof spec?.summary === 'function' ? spec.summary(hass, normalized) : null; } catch (_) { summary = null; }
    return renderSummary(normalized, summary || {state:'idle'}, esc);
  }

  // ---- editor ---------------------------------------------------------------
  const LABELS = {
    title:['Title', 'Tytuł'], variant:['Card size', 'Rozmiar karty'], appearance_group:['Appearance', 'Wygląd'],
    interactions_group:['Interactions', 'Interakcje'], content_group:['Content', 'Zawartość'],
    appearance:['Style', 'Styl'], accent:['Colour', 'Kolor'], icon:['Icon', 'Ikona'], name:['Name', 'Nazwa'],
    show_icon:['Show icon', 'Pokaż ikonę'], show_name:['Show name', 'Pokaż nazwę'], show_state:['Show state', 'Pokaż stan'],
    show_header:['Show header', 'Pokaż nagłówek'], show_help:['Show help', 'Pokaż pomoc'], show_support:['Show support (administrator)', 'Pokaż wsparcie (administrator)'],
    tap_target:['Tap action', 'Akcja dotknięcia'], hold_action:['Hold action', 'Akcja przytrzymania'], double_tap_action:['Double tap action', 'Akcja podwójnego dotknięcia'],
    tap_entity:['Entity for details', 'Encja do szczegółów'], navigation_path:['Navigation path', 'Ścieżka widoku'],
    tabs:['Visible tabs', 'Widoczne zakładki'], default_tab:['First tab', 'Pierwsza zakładka'], quick_actions:['Quick actions (max 3)', 'Szybkie akcje (maks. 3)'],
  };
  const OPTION_LABELS = {
    button:['Button', 'Przycisk'], tile:['Tile', 'Kafelek'], compact:['Compact', 'Kompaktowa'], full:['Full', 'Pełna'],
    card:['Card', 'Karta'], flat:['Flat (no background)', 'Płaska (bez tła)'], pill:['Pill', 'Pigułka'],
    state:['By state', 'Według stanu'], theme:['Theme colour', 'Kolor motywu'],
    none:['Nothing', 'Nic'], 'more-info':['Entity details', 'Szczegóły encji'], navigate:['Open view', 'Otwórz widok'],
  };
  const OPTION_LABEL_FULL_ACTION = ['Open full card', 'Otwórz pełną kartę'];
  function editorLabels(language = 'en') {
    const i = String(language).startsWith('pl') ? 1 : 0;
    return Object.fromEntries(Object.entries(LABELS).map(([k, v]) => [k, v[i]]));
  }
  // ha-form schema. Pass {config} to hide fields that do not apply (entity
  // only for more-info, path only for navigate); omit it for the full list.
  function editorSchema(spec = {}, options = {}) {
    const s = checkSpec(spec), language = options.language || 'en', i = String(language).startsWith('pl') ? 1 : 0;
    const config = options.config, opt = id => ({value:id, label:OPTION_LABELS[id][i]});
    const action = id => id === 'full' ? {value:'full', label:OPTION_LABEL_FULL_ACTION[i]} : opt(id);
    const select = (ids, make = opt, extra = {}) => ({select:{mode:'dropdown', options:ids.map(make), ...extra}});
    const kinds = config ? ['tap_target', 'hold_action', 'double_tap_action'].map(k => typeof config[k] === 'string' ? config[k] : config[k]?.action) : null;
    const content = [{name:'title', selector:{text:{}}}];
    if (s.tabs.length) {
      const tabOptions = s.tabs.map(id => ({value:id, label:label(spec.tabLabels?.[id] ?? id, language)}));
      const visible = config && Array.isArray(config.tabs) && config.tabs.length ? tabOptions.filter(o => config.tabs.includes(o.value)) : tabOptions;
      content.push({name:'tabs', selector:{select:{multiple:true, mode:'list', options:tabOptions}}}, {name:'default_tab', selector:{select:{mode:'dropdown', options:visible}}});
    }
    for (const [key, scope] of Object.entries(spec.scope || {})) {
      const selector = scope.selector === 'entity' ? {entity:{multiple:!!scope.multiple, ...(scope.domain ? {filter:{domain:scope.domain}} : {})}}
        : scope.selector === 'area' ? {area:{multiple:!!scope.multiple}}
          : scope.selector === 'select' ? {select:{multiple:!!scope.multiple, mode:'dropdown', options:scope.options.map(o => typeof o === 'object' ? {value:o.value, label:label(o.label ?? o.value, language)} : {value:o, label:String(o)})}}
            : {text:{}};
      content.push({name:key, selector});
    }
    if (s.quick.length) content.push({name:'quick_actions', selector:{select:{multiple:true, mode:'list', options:s.quick.map(a => ({value:a.id, label:label(a.label ?? a.id, language)}))}}});
    content.push({name:'show_header', selector:{boolean:{}}}, {name:'show_help', selector:{boolean:{}}}, {name:'show_support', selector:{boolean:{}}});
    const appearance = [
      {name:'appearance', selector:select(APPEARANCES)}, {name:'accent', selector:select(ACCENTS)},
      {name:'icon', selector:{icon:{}}}, {name:'name', selector:{text:{}}},
      {name:'show_icon', selector:{boolean:{}}}, {name:'show_name', selector:{boolean:{}}}, {name:'show_state', selector:{boolean:{}}},
    ];
    const interactions = [
      {name:'tap_target', selector:select(TAP_KINDS, action)},
      {name:'hold_action', selector:select(GESTURE_KINDS, action)},
      {name:'double_tap_action', selector:select(GESTURE_KINDS, action)},
    ];
    if (!kinds || kinds.includes('more-info')) interactions.push({name:'tap_entity', selector:{entity:{}}});
    if (!kinds || kinds.includes('navigate')) interactions.push({name:'navigation_path', selector:{navigation:{}}});
    return [
      {name:'variant', selector:select(s.variants)},
      {name:'content_group', type:'expandable', flatten:true, schema:content},
      {name:'appearance_group', type:'expandable', flatten:true, schema:appearance},
      {name:'interactions_group', type:'expandable', flatten:true, schema:interactions},
    ];
  }
  const fieldNames = schema => schema.flatMap(item => item.type === 'expandable' ? fieldNames(item.schema) : [item.name]);
  // HA getConfigForm() result (HA 2025.2+): {schema, computeLabel, assertConfig}.
  function configForm(spec = {}, options = {}) {
    const labels = editorLabels(options.language);
    return {schema:editorSchema(spec, options), computeLabel:item => labels[item.name] ?? item.name,
      assertConfig:config => { normalizeCardLayoutConfig(config, spec); }};
  }
  // Applies an ha-form value-changed value to the stored config and removes
  // every DB1 key that equals its default, so YAML stays minimal. Keys the
  // form does not own (type, tool options, unknown legacy keys) are kept.
  function mergeEditorValue(config = {}, value = {}, spec = {}) {
    const s = checkSpec(spec), out = {...config}, owned = fieldNames(editorSchema(spec));
    for (const key of owned) {
      if (own(value, key) && value[key] !== undefined && value[key] !== null && value[key] !== '') out[key] = copy(value[key]);
      else delete out[key];
    }
    for (const [key, item] of Object.entries(value)) if (!owned.includes(key) && item !== undefined) out[key] = copy(item);
    // A chosen size wins over legacy compact:true at render time, so compact is kept:
    // clearing the size brings the card back to its earlier layout. Only a pure
    // alias (variant compact on a tool without legacy compact rendering) is dropped.
    if (out.variant === 'compact' && !spec.legacyCompact) delete out.compact;
    for (const key of [...BOOLEANS, 'appearance', 'accent', 'tap_target', 'hold_action', 'double_tap_action']) if (own(out, key) && out[key] === s.defaults[key]) delete out[key];
    const kinds = ['tap_target', 'hold_action', 'double_tap_action'].map(k => typeof out[k] === 'string' ? out[k] : out[k]?.action ?? (k === 'tap_target' ? 'full' : 'none'));
    if (!kinds.includes('more-info')) delete out.tap_entity;
    if (!kinds.includes('navigate')) delete out.navigation_path;
    if (s.tabs.length) {
      const visible = Array.isArray(out.tabs) && out.tabs.length ? out.tabs : s.tabs;
      if (Array.isArray(out.tabs) && (!out.tabs.length || (out.tabs.length === s.tabs.length && out.tabs.every((id, n) => id === s.tabs[n])))) delete out.tabs;
      if (own(out, 'default_tab') && (out.default_tab === defaultTabFor(spec, visible) || !visible.includes(out.default_tab))) delete out.default_tab;
    }
    if (Array.isArray(out.quick_actions)) {
      const fallback = defaultQuickActions(s);
      if (out.quick_actions.length === fallback.length && out.quick_actions.every((id, n) => id === fallback[n])) delete out.quick_actions;
    }
    for (const key of Object.keys(spec.scope || {})) if (Array.isArray(out[key]) && !out[key].length) delete out[key];
    return out;
  }

  // ---- missing entities -----------------------------------------------------
  // Entities named in the card's own YAML: tap_entity and the entity of a
  // more-info tap, hold or double tap. Statistic ids and tool options are the
  // tool's business. Keys are config paths ('tap_entity', 'hold_action.entity').
  const ENTITY_REF_LABEL = {tap_entity:'tap_entity', 'tap_target.entity':'tap_target', 'hold_action.entity':'hold_action', 'double_tap_action.entity':'double_tap_action'};
  function entityRefs(raw) {
    const out = [], c = raw && typeof raw === 'object' ? raw : {};
    const add = (key, id) => { id = typeof id === 'string' ? id.trim() : ''; if (ENTITY_ID.test(id) && !out.some(ref => ref.id === id)) out.push({key, id}); };
    add('tap_entity', c.tap_entity);
    for (const key of ['tap_target', 'hold_action', 'double_tap_action']) if (c[key] && typeof c[key] === 'object' && !Array.isArray(c[key])) add(`${key}.entity`, c[key].entity);
    return out;
  }
  // Nothing is reported before Home Assistant has sent its states.
  function missingEntities(raw, hass) {
    const states = hass?.states;
    if (!states || typeof states !== 'object') return [];
    let loaded = false; for (const _ in states) { loaded = true; break; }
    return loaded ? entityRefs(raw).filter(ref => !own(states, ref.id)) : [];
  }
  // {short, line, long}: short heading, line for a button or tile, long text for
  // the tooltip, the spoken label, Compact's notice and the full card. Each id is
  // followed by the editor's label of its field in the user's language.
  function missingEntityNotice(missing, options = {}) {
    const list = Array.isArray(missing) ? missing.filter(ref => ref && typeof ref.id === 'string') : [];
    const i = String(options.language || 'en').startsWith('pl') ? 1 : 0, t = (en, pl) => i ? pl : en;
    const many = list.length > 1;
    const short = many ? t('Entities not found', 'Nie znaleziono encji') : t('Entity not found', 'Nie znaleziono encji');
    const line = many ? t('Missing entities', 'Brak encji') : t('Missing entity', 'Brak encji');
    const field = key => { const text = LABELS[ENTITY_REF_LABEL[key]]?.[i]; return text ? text.charAt(0).toLocaleLowerCase(i ? 'pl' : 'en') + text.slice(1) : ''; };
    const names = list.map(ref => field(ref.key) ? `${ref.id} (${field(ref.key)})` : ref.id).join(', ');
    const help = options.admin === true
      ? t('Edit this card and choose an existing entity in the visual editor, or correct the entity id in YAML.', 'Edytuj tę kartę i wybierz istniejącą encję w edytorze wizualnym albo popraw identyfikator encji w YAML.')
      : t('Ask an administrator to update this card.', 'Poproś administratora o aktualizację tej karty.');
    return {short, line, long:`${short}: ${names}. ${many ? t('They may have been renamed or removed.', 'Mogły zostać przemianowane lub usunięte.') : t('It may have been renamed or removed.', 'Mogła zostać przemianowana lub usunięta.')} ${help}`};
  }

  // ---- registration -------------------------------------------------------
  // A resource loaded twice (HACS + manual, two dashboards) must not throw.
  function registerCardOnce(win, tag, ctor, customCardEntry) {
    let defined = false, listed = false;
    if (!win.customElements.get(tag)) { win.customElements.define(tag, ctor); defined = true; }
    if (customCardEntry) {
      if (!Array.isArray(win.customCards)) win.customCards = [];
      if (!win.customCards.some(card => card && card.type === customCardEntry.type)) { win.customCards.push({...customCardEntry}); listed = true; }
    }
    return {defined, listed};
  }

  return {
    VERSION:LAYOUT_VERSION, VARIANTS, METRICS, BUTTON_METRICS:copy(BUTTON), GRID:copy(GRID), DIALOG_TAG, DIALOG_REVISION, layoutCss, tileCss:layoutCss,
    normalizeCardLayoutConfig, cardGridOptions, cardSize, estimateRows,
    tapAction, fireTapAction, bindCardActions, fullConfigFor, showTitle, displayNameFor, defineFullCardDialog, openFullCardDialog, tabbableElements, tabTrapTarget, returnTarget,
    appearanceVars, renderSummary, renderCardSummary, tileMarkup,
    editorSchema, editorLabels, configForm, mergeEditorValue, registerCardOnce,
    entityRefs, missingEntities, missingEntityNotice,
  };
}
// HA_CARD_LAYOUT_END

// BEGIN STORAGE_DASHBOARD_PLACEMENT (canonical sources in shared/)
'use strict';

// One wire fence for the card-owned host and settings editor. A public timeout
// is uncertainty, never permission to dispatch another raw operation.
function createTariffGuardV3({ getHass, getContext = () => null, browser = typeof window === 'object' ? window : null, timeoutMs = 15000 }) {
  const canonical = value => JSON.stringify(value, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
  let epoch = 0, association, connection, connectionOffline = false, browserOffline = browser?.navigator?.onLine === false;
  let raw = null, reservation = null, suspended = false;
  const listeners = new Set(), wireListeners = new Set();
  const notify = () => { epoch++; for (const listener of [...listeners]) listener(); };
  const connectionEvent = event => {
    if (event.type === 'disconnected' || event.type === 'reconnect-error') connectionOffline = true;
    else if (event.type === 'ready') connectionOffline = false;
    notify();
  };
  const types = ['disconnected', 'ready', 'reconnect-error'];
  const bind = next => {
    if (connection === next) return;
    for (const type of types) connection?.removeEventListener?.(type, connectionEvent);
    connection = next; connectionOffline = next?.connected === false;
    if (!suspended) for (const type of types) connection?.addEventListener?.(type, connectionEvent);
  };
  const browserEvent = event => { browserOffline = event.type === 'offline'; notify(); };
  browser?.addEventListener?.('offline', browserEvent);
  browser?.addEventListener?.('online', browserEvent);
  const read = h => {
    bind(h?.connection);
    return { user: h?.user?.id, admin: h?.user?.is_admin === true, owner: h?.user?.is_owner === true,
      active: h?.user?.is_active !== false, groups: canonical(h?.user?.groups || []), groupIds: canonical(h?.user?.group_ids || []),
      connection: h?.connection, callWS: h?.callWS,
      connected: h?.connection?.connected !== false && !connectionOffline,
      online: !suspended && !browserOffline && browser?.navigator?.onLine !== false,
      haConfig: canonical(h?.config || {}), context: canonical(getContext()) };
  };
  const equal = (a, b) => a && b && Object.keys(b).every(k => a[k] === b[k]);
  const observe = (...prospectiveHass) => {
    const now = read(prospectiveHass.length ? prospectiveHass[0] : getHass()), changed = association && !equal(association, now);
    association = now;
    if (changed) notify();
    return { ...now, epoch };
  };
  const available = a => !!a?.user && a.active && !!a.connection && a.connected && a.online && typeof a.callWS === 'function';
  const snapshot = () => observe();
  const current = (token, admin = false) => {
    const now = observe();
    return token?.epoch === now.epoch && equal(token, Object.fromEntries(Object.entries(now).filter(([k]) => k !== 'epoch'))) && available(now) && (!admin || now.admin);
  };
  const reserve = token => {
    if (!current(token)) throw { code: 'authority_changed' };
    if (raw || reservation) throw { code: 'wire_occupied' };
    const owner = { release: () => {
      if (reservation !== owner) return;
      reservation = null;
      if (!raw) for (const listener of [...wireListeners]) listener();
    } };
    reservation = owner; return owner;
  };
  const call = (token, payload, admin = false, owner = null) => {
    if (!current(token, admin)) return Promise.reject({ code: 'authority_changed' });
    if (raw || reservation && reservation !== owner) return Promise.reject({ code: 'wire_occupied' });
    let resolvePublic, rejectPublic, finished = false;
    const result = new Promise((resolve, reject) => { resolvePublic = resolve; rejectPublic = reject; });
    const slot = {}; raw = slot;
    const timer = setTimeout(() => { finished = true; rejectPublic({ code: 'timeout' }); }, timeoutMs);
    let request;
    try { request = Promise.resolve(token.callWS.call(getHass(), payload)); }
    catch (error) { request = Promise.reject(error); }
    // Both branches handle late settlement; no floating rejected finally promise.
    const settled = () => {
      clearTimeout(timer); if (raw === slot) raw = null;
    };
    const notifySettled = () => { for (const listener of [...wireListeners]) listener(); };
    request.then(value => {
      settled();
      if (!finished) { finished = true; current(token, admin) ? resolvePublic(value) : rejectPublic({ code: 'authority_changed' }); }
      notifySettled();
    }, error => { settled(); if (!finished) { finished = true; rejectPublic(error); } notifySettled(); });
    return result;
  };
  const suspend = () => {
    if (suspended) return;
    suspended = true;
    for (const type of types) connection?.removeEventListener?.(type, connectionEvent);
    browser?.removeEventListener?.('offline', browserEvent); browser?.removeEventListener?.('online', browserEvent);
    notify();
  };
  const resume = () => {
    if (!suspended) return;
    suspended = false; browserOffline = browser?.navigator?.onLine === false;
    for (const type of types) connection?.addEventListener?.(type, connectionEvent);
    browser?.addEventListener?.('offline', browserEvent); browser?.addEventListener?.('online', browserEvent);
    notify(); observe();
  };
  const dispose = () => {
    for (const type of types) connection?.removeEventListener?.(type, connectionEvent);
    browser?.removeEventListener?.('offline', browserEvent); browser?.removeEventListener?.('online', browserEvent);
    notify(); listeners.clear(); wireListeners.clear(); // Raw occupancy intentionally survives disposal.
  };
  observe(); // Observe typed edges before the card/editor is ever mounted.
  return { snapshot, observe, current, available, call, reserve, occupied: () => raw !== null || reservation !== null,
    subscribeWire: listener => { wireListeners.add(listener); return () => wireListeners.delete(listener); },
    subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener); }, invalidate: notify, suspend, resume, dispose };
}


// Storage adaptation from Smart ae7b379: Energy a1d333dc3fef54e8a1fb430202d275699b65b016. Distinct tag and Storage-only allowlists.
// Native HA dialog-manager (frontend 20260826.7) owns this transient session.
// Its provideHass subscription supplies current identity after Lovelace replaces
// the initiating card. Neither an old card nor a cached hass authorizes Undo.
function createNativeDashboardPlacementV53(options) {
  const {host, getHass, getCardConfig, getSourceKey, createGuard} = options;
  let ancestor = host;
  while (ancestor && ancestor.localName !== 'home-assistant')
    ancestor = ancestor.parentElement || ancestor.getRootNode?.().host;
  if (!ancestor || typeof ancestor.provideHass !== 'function') return null;
  const doc = host.ownerDocument, win = doc.defaultView;
  const tag = 'ha-tools-storage-dashboard-placement-dialog-v53';
  const copy = value => JSON.parse(JSON.stringify(value));
  const route = () => win.location.pathname + win.location.search + win.location.hash;
  if (!win.customElements.get(tag)) {
    win.customElements.define(tag, class extends win.HTMLElement {
      set hass(value) {
        this._hass = value;
        this._guard?.observe(value);
        if (this._request && !this._sourceCurrent()) this.closeDialog();
        this._controller?.update();
      }
      get hass() { return this._hass; }
      _sourceCurrent() {
        const request = this._request;
        if (!request || request.cancelled || route() !== request.route) return false;
        return request.transferred || request.sourceCurrent();
      }
      showDialog(request) {
        this.closeDialog();
        if (request.cancelled) return;
        this._request = request; request.owner = this;
        // HA calls showDialog before appending the native element.
        win.queueMicrotask(() => this._start());
      }
      connectedCallback() { this._start(); }
      disconnectedCallback() { this.closeDialog(); }
      _start() {
        const request = this._request;
        if (!request || this._guard || !this.isConnected) return;
        if (!this._sourceCurrent() || this._hass?.connection !== request.connection ||
            this._hass?.user?.id !== request.user) { this.closeDialog(); return; }
        const guard = createGuard({getHass:() => this._hass,
          getContext:() => ({card:request.card,route:route()}),browser:win});
        this._guard = guard; this._token = guard.snapshot();
        if (!guard.current(this._token,true)) { this.closeDialog(); return; }
        this._unsubscribe = guard.subscribe(() => this.closeDialog());
        this._routeChanged = () => { if (!this._sourceCurrent()) this.closeDialog(); };
        for (const event of ['location-changed','popstate','hashchange']) win.addEventListener(event,this._routeChanged);
        this._findOpener = request.findOpener;
        this._controller ||= createDashboardPlacementV53({host:this,nativeOwned:true,findOpener:() => this._findOpener?.(),
          getHass:() => this._sourceCurrent() && this._guard?.current(this._token,true) ? this._hass : null,
          getCardConfig:() => this._request?.card,
          getSourceKey:() => this._token?.epoch,
          onClose:() => { if (this._request) this.closeDialog(); }});
        if (!this._controller.open()) this.closeDialog();
      }
      transfer(request) {
        // Only a transaction already sent by the user's Add/Undo may outlive
        // a real source disconnect. A preview or unrelated teardown closes.
        if (this._request !== request || request.cancelled || route() !== request.route ||
            !this.isConnected || !this._guard?.current(this._token,true)) return false;
        // The source is already disconnected when its lifecycle callback runs.
        // Validate the sent transaction using the live native owner, rather
        // than requiring that detached source to remain connected.
        request.transferred = true;
        if (!this._controller?.acceptsOwnRemount()) { request.transferred = false; return false; }
        request.sourceCurrent = null; // Release all references to the old source.
        return true;
      }
      closeDialog() {
        const request = this._request;
        if (!request) return true;
        this._request = null; request.cancelled = true; request.owner = null;
        request.sourceCurrent = null; request.card = null; request.connection = null; request.user = null;
        this._unsubscribe?.(); this._unsubscribe = null;
        for (const event of ['location-changed','popstate','hashchange']) win.removeEventListener(event,this._routeChanged);
        this._routeChanged = null;
        const guard = this._guard; this._guard = null; this._token = null;
        this._controller?.close(); // Retain the raw lane until actual settlement.
        guard?.dispose();
        this.dispatchEvent(new win.CustomEvent('dialog-closed',{detail:{dialog:tag},bubbles:true,composed:true}));
        return true;
      }
    });
  }
  let request = null;
  function close() {
    if (!request) return;
    request.cancelled = true;
    if (request.owner?._request === request) request.owner.closeDialog();
    request.sourceCurrent = null; request.card = null; request = null;
  }
  return {
    open() {
      if (request && !request.cancelled) return true;
      const hass = getHass();
      if (!hass || !host.isConnected) return false;
      const card = copy(getCardConfig());
      const known = ['custom:ha-storage-monitor'];
      if (!known.includes(card?.type) || !options.cardTypes.includes(card.type)) return false;
      const source = JSON.stringify(getSourceKey()), signature = JSON.stringify(card);
      const next = {card,route:route(),connection:hass.connection,user:hass.user.id,cancelled:false,transferred:false,owner:null,findOpener:options.findOpener,
        sourceCurrent:() => {
          const live = getHass();
          return host.isConnected && live?.connection === next.connection && live?.user?.id === next.user &&
            JSON.stringify(getCardConfig()) === signature && JSON.stringify(getSourceKey()) === source;
        }};
      request = next;
      host.dispatchEvent(new win.CustomEvent('show-dialog',{bubbles:true,composed:true,detail:{
        dialogTag:tag,dialogImport:() => Promise.resolve(),dialogParams:next,addHistory:false}}));
      return true;
    },
    close,destroy:close,
    update() {
      if (!request || request.cancelled) return;
      if (!request.transferred && !request.sourceCurrent()) close();
      else request.owner?._controller?.update();
    },
    sourceDisconnected() {
      if (request?.owner?.transfer(request)) return true;
      close(); return false;
    }
  };
}
// One press is one decision. A held Enter repeats its keydown, and the second tap of
// a double tap comes up to about 600 ms later, often on what has just appeared or
// closed under the finger. watch(root) ignores the repeats on controls inside root;
// arm() ignores a second pointer click near the last one, wherever it lands.
// The space bar presses a button when it is released: a press that began inside a
// watched root must not press another button, such as Close in the window it opened.
const HA_TOOLS_SECOND_TAP_MS = 700;
const haToolsPressGuards = new WeakMap();
function createPressGuardV1(win) {
  if (haToolsPressGuards.has(win)) return haToolsPressGuards.get(win);
  let last = null, armed = null, space = null;
  const control = target => target?.closest?.('button,a,summary,[role=button]');
  const elsewhere = event => event.key === ' ' && space && event.composedPath()[0] !== space && control(event.composedPath()[0]);
  win.addEventListener('keydown', event => { if (!event.repeat) space = null; else if (elsewhere(event)) event.preventDefault(); }, true);
  win.addEventListener('keyup', event => { if (elsewhere(event)) event.preventDefault(); if (event.key === ' ') space = null; }, true);
  win.addEventListener('click', event => {
    if (!(event.detail > 0)) return; // the keyboard and scripts have no second tap
    const at = win.performance.now(), x = event.clientX, y = event.clientY;
    if (armed && at - armed.at < HA_TOOLS_SECOND_TAP_MS && Math.hypot(x - armed.x, y - armed.y) <= 32) {
      event.preventDefault(); event.stopImmediatePropagation(); return;
    }
    last = {at, x, y}; armed = null;
  }, true);
  const repeated = event => {
    if (event.key === ' ' && !event.repeat) space = event.composedPath()[0];
    if (!event.repeat || event.key !== 'Enter') return;
    if (control(event.composedPath()[0])) { event.preventDefault(); event.stopPropagation(); }
  };
  const guard = {arm() { armed = last; }, watch(root) { root.addEventListener('keydown', repeated, true); }};
  haToolsPressGuards.set(win, guard);
  return guard;
}
// Lovelace save has no CAS: compare-before-save reduces, but cannot eliminate,
// the race with another editor between the final read and the native save.
function createDashboardPlacementV53({host, getHass, getCardConfig,
  cardTypes = ['custom:ha-storage-monitor'],
  getSourceKey = () => null, createGuard, nativeOwned = false, onClose = () => {}, findOpener = () => null}) {
  if (!nativeOwned) {
    const native = createNativeDashboardPlacementV53({host,getHass,getCardConfig,getSourceKey,cardTypes,createGuard,findOpener});
    if (native) return native;
  }
  const known = ['custom:ha-storage-monitor'];
  const allowed = known.filter(type => cardTypes.includes(type));
  const clone = value => JSON.parse(JSON.stringify(value));
  const key = value => JSON.stringify(value);
  const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const pathOK = path => path === null || typeof path === 'string' && /^[a-z0-9][a-z0-9_-]*$/.test(path);
  const titleId = 'ha-tools-placement-' + Math.random().toString(36).slice(2);
  let session = null, dialog = null, destroyed = false, running = false, queued = null, returnFocus = null;
  let cancelledWrite = false;
  const press = createPressGuardV1(host.ownerDocument.defaultView);
  const text = (en, pl) => String(getHass()?.locale?.language || getHass()?.language || 'en').startsWith('pl') ? pl : en;
  function identity() {
    const hass = getHass();
    if (!host.isConnected || hass?.connected === false || !hass?.connection || hass.connection.connected === false ||
        typeof hass.callWS !== 'function' || typeof hass.user?.id !== 'string' || !hass.user.id ||
        hass.user.is_admin !== true || hass.user.is_active === false) return null;
    const card = clone(getCardConfig());
    if (!object(card) || !allowed.includes(card.type)) return null;
    return {connection:hass.connection, user:hass.user.id, card, signature:key(card), source:key(getSourceKey())};
  }
  function current(s, intent = s?.intent) {
    if (!s || session !== s || destroyed || s.intent !== intent) return false;
    if (!dialog?.isConnected) { close(); return false; }
    let live;
    try { live = identity(); } catch (_) { live = null; }
    if (!live || live.connection !== s.connection || live.user !== s.user || live.signature !== s.signature || live.source !== s.source) {
      close(); // Purge private snapshots and detached previews on identity/source revocation.
      return false;
    }
    return true;
  }
  // Single raw operation lane, including reads. Replacement intent never starts
  // another operation while a previous promise is unsettled, even after close().
  function enqueue(task) { queued = task; pump(); }
  async function pump() {
    if (running || !queued || destroyed) return;
    const task = queued; queued = null; running = true; paint();
    try { await task(); } catch (_) { /* Tasks expose localized states, never raw backend/private errors. */ }
    finally { running = false; paint(); pump(); }
  }
  async function call(s, intent, type, extra = {}) {
    if (!current(s, intent)) throw Error('cancelled');
    const message = {type, ...extra};
    if (type !== 'lovelace/dashboards/list' && s.target !== null) message.url_path = s.target;
    // Native HA performs fresh require_admin authorization independently.
    let value;
    try { value = await getHass().callWS(message); }
    catch (error) {
      if (['unauthorized','not_allowed','forbidden'].includes(error?.code) && session === s) close();
      throw error;
    }
    if (!current(s, intent)) throw Error('cancelled');
    return value;
  }
  function read(s, intent) { return call(s, intent, 'lovelace/config', {force:true}); }
  function validateConfig(config) {
    if (!object(config) || !Array.isArray(config.views) && !object(config.strategy)) throw Error('invalid_config');
    return clone(config);
  }
  function destination(s) {
    const config = s.baseline, view = config?.views?.[s.view];
    if (!object(config) || config.strategy || !object(view) || view.strategy) return null;
    const type = view.type || (view.panel === true ? 'panel' : 'masonry');
    if (type === 'sections') {
      const section = view.sections?.[s.section];
      return object(section) && !section.strategy && section.type === 'grid' &&
        (section.cards === undefined || Array.isArray(section.cards)) ? ['views',s.view,'sections',s.section,'cards'] : null;
    }
    if (type !== 'masonry' && type !== 'panel' || view.cards !== undefined && !Array.isArray(view.cards)) return null;
    if (type === 'panel' && view.cards?.length) return null;
    return ['views',s.view,'cards'];
  }
  function candidate(s) {
    const path = destination(s);
    if (!path) throw Error('readonly');
    const result = clone(s.baseline);
    let parent = result;
    for (const segment of path.slice(0,-1)) parent = parent[segment];
    parent.cards = [...(parent.cards || []), clone(s.card)];
    return result;
  }
  function clearTarget(s) {
    s.baseline = null; s.tx = null; s.previewReady = false; s.blocked = false;
    s.view = 0; s.section = 0; s.status = 'select';
    dialog?.querySelector('[data-preview]')?.replaceChildren();
  }
  function selectDashboard(value) {
    const s = session;
    if (!current(s) || s.writing) return;
    s.intent++; clearTarget(s);
    const choice = s.dashboards[Number(value)];
    if (value === '' || !choice) { s.target = undefined; paint(); return; }
    s.target = choice.url_path;
    if (choice.mode !== 'storage') { s.status = 'readonly'; paint(); return; }
    const intent = s.intent; s.status = 'loading'; paint();
    enqueue(async () => {
      if (!current(s, intent)) return;
      try {
        const config = validateConfig(await read(s, intent));
        if (!current(s, intent)) return;
        s.baseline = config; s.status = 'ready'; chooseView(0);
      } catch (_) { if (current(s, intent)) { s.status = 'error'; paint(); } }
    });
  }
  function chooseView(value) {
    const s = session;
    if (!current(s) || s.writing || !s.baseline) return;
    s.intent++; s.view = Number(value); s.tx = null; s.blocked = false; s.status = 'ready';
    const sections = s.baseline.views?.[s.view]?.sections;
    s.section = Array.isArray(sections) ? sections.findIndex(section => section?.type === 'grid' && !section.strategy) : -1;
    preview(); paint();
  }
  function chooseSection(value) {
    const s = session;
    if (!current(s) || s.writing) return;
    s.intent++; s.section = Number(value); s.tx = null; s.blocked = false; s.status = 'ready'; preview(); paint();
  }
  function preview() {
    const s = session, area = dialog?.querySelector('[data-preview]');
    if (!current(s) || !area) return;
    area.replaceChildren(); s.previewReady = false;
    if (!destination(s)) { s.status = 'readonly'; return; }
    // The allowlist is intersected with the concrete Storage type. No user HTML,
    // YAML forms, guessed dialog imports, or arbitrary custom-element names.
    const name = s.card.type.slice(7);
    if (!host.ownerDocument.defaultView.customElements.get(name)) { s.status = 'previewerror'; return; }
    try {
      const card = host.ownerDocument.createElement(name);
      // Prevent interactions in the visual preview from invoking card actions.
      card.preview = true; card.inert = true; card.setAttribute('inert',''); card.setConfig(clone(s.card)); card.hass = getHass();
      area.append(card); s.previewReady = true;
    } catch (_) { area.replaceChildren(); s.status = 'previewerror'; }
  }
  async function confirm(s, intent) {
    const value = validateConfig(await read(s, intent));
    if (!current(s, intent)) return;
    const tx = s.tx;
    if (key(value) === key(tx.expected)) {
      s.baseline = clone(value); s.blocked = true;
      if (tx.undoing) { s.tx = null; s.status = 'undone'; }
      else { tx.confirmed = clone(value); s.status = 'confirmed'; }
    } else { s.status = 'unconfirmed'; s.blocked = true; }
  }
  function write(undoing) {
    const s = session;
    if (!current(s) || running || s.writing || !s.baseline || s.target === undefined) return;
    if (undoing ? !s.tx?.confirmed : s.blocked || !s.previewReady || !destination(s)) return;
    const intent = s.intent, expectedCurrent = clone(undoing ? s.tx.confirmed : s.baseline);
    const expected = clone(undoing ? s.tx.before : candidate(s));
    const before = clone(undoing ? s.tx.before : s.baseline);
    s.writing = true; s.status = 'saving'; paint();
    enqueue(async () => {
      try {
        const latest = validateConfig(await read(s, intent));
        if (!current(s, intent)) return;
        if (key(latest) !== key(expectedCurrent)) { s.blocked = true; s.tx = null; s.status = 'conflict'; return; }
        // Private backup is detached and bound to this session's user,
        // connection and target. No persistent storage or exports.
        s.tx = {before, expected, confirmed:null, undoing}; s.blocked = true;
        // Deliberate compare-before-save, NOT atomic compare-and-swap.
        // Call exactly once, even if the response is lost or rejected.
        try { await call(s, intent, 'lovelace/config/save', {config:clone(expected)}); }
        catch (_) { if (!current(s, intent)) return; }
        if (!current(s, intent)) return;
        s.status = 'unconfirmed';
        await confirm(s, intent); // Reconcile an uncertain ACK using a read only.
      } catch (_) { if (current(s, intent)) { s.blocked = true; s.status = s.tx ? 'unconfirmed' : 'error'; } }
      finally { if (current(s, intent)) { s.writing = false; paint(); } }
    });
  }
  function reconcile() {
    const s = session;
    if (!current(s) || running || s.writing || !s.tx || s.tx.confirmed) return;
    const intent = s.intent; s.status = 'loading';
    enqueue(async () => {
      try { await confirm(s, intent); }
      catch (_) { if (current(s, intent)) s.status = 'unconfirmed'; }
    });
  }
  const messages = {
    select: ['Choose an existing dashboard.', 'Wybierz istniejący pulpit.'],
    loading: ['Loading…', 'Wczytywanie…'],
    ready: ['Preview only. Add saves this card to the selected place.', 'To podgląd. Dodaj zapisze kartę w wybranym miejscu.'],
    saving: ['Saving once and checking the result…', 'Jednorazowy zapis i sprawdzanie wyniku…'],
    confirmed: ['Save confirmed. Undo is available while nobody changes this dashboard.', 'Zapis potwierdzony. Cofnij jest dostępne, dopóki nikt nie zmieni tego pulpitu.'],
    undone: ['Original configuration restored and confirmed.', 'Przywrócenie pierwotnej konfiguracji potwierdzone.'],
    conflict: ['Dashboard changed. Nothing was overwritten. Reopen to review the current version.', 'Pulpit zmienił się. Niczego nie nadpisano. Otwórz ponownie, aby sprawdzić bieżącą wersję.'],
    unconfirmed: ['Save unconfirmed. Do not repeat Add. Check the result using read only.', 'Zapis niepotwierdzony. Nie powtarzaj Dodaj. Sprawdź wynik przez sam odczyt.'],
    error: ['Cannot load or compare the dashboard. Reopen to review it.', 'Nie można wczytać lub porównać pulpitu. Otwórz ponownie, aby go sprawdzić.'],
    readonly: ['Read-only here: YAML, strategy, occupied Panel or unsupported layout. Use the native HA editor.', 'Tutaj tylko odczyt: YAML, strategia, zajęty Panel lub nieobsługiwany układ. Użyj natywnego edytora HA.'],
    previewerror: ['Card preview unavailable. Add is disabled.', 'Podgląd karty jest niedostępny. Dodaj jest wyłączone.']
  };
  function options(select, choices, value) {
    // Preserve focused native select nodes and avoid rebuilding their options on busy changes.
    const signature = key(choices);
    if (select._choices !== signature) {
      select.replaceChildren();
      for (const [id, label] of choices) {
        const option = host.ownerDocument.createElement('option'); option.value = id; option.textContent = label; select.append(option);
      }
      select._choices = signature;
    }
    select.value = String(value);
  }
  function paint() {
    const s = session;
    if (!s || !dialog || !current(s)) return;
    const q = selector => dialog.querySelector(selector);
    const focused = dialog.getRootNode().activeElement, pressed = focused?.localName === 'button' && dialog.contains(focused) ? focused : null;
    q('h2').textContent = text('Add to dashboard', 'Dodaj do pulpitu');
    q('[data-label-dashboard]').textContent = text('Dashboard', 'Pulpit');
    q('[data-label-view]').textContent = text('View', 'Widok'); q('[data-label-section]').textContent = text('Section', 'Sekcja');
    q('[data-preview-label]').textContent = text('Card preview (destination layout may resize it)', 'Podgląd karty (układ miejsca docelowego może zmienić rozmiar)');
    q('[data-limit]').textContent = (cancelledWrite ? text('A previous save was cancelled while pending and may have completed. Inspect the dashboard in HA before another Add. ', 'Poprzedni zapis anulowano w trakcie i mógł się zakończyć. Przed kolejnym Dodaj sprawdź pulpit w HA. ') : '') + text('You can undo this addition until this window closes.', 'Możesz cofnąć dodanie karty do zamknięcia tego okna.');
    q('[role=status]').textContent = text(...messages[s.status]);
    const selected = s.dashboards.findIndex(d => d.url_path === s.target);
    options(q('[data-dashboard]'), [['',text('Choose…','Wybierz…')],...s.dashboards.map((d,i)=>[String(i),d.title])], selected < 0 ? '' : selected);
    options(q('[data-view]'), (s.baseline?.views || []).map((v,i)=>[String(i),v.title || v.path || text(`View ${i+1}`,`Widok ${i+1}`)]), s.view);
    const sections = s.baseline?.views?.[s.view]?.sections;
    options(q('[data-section]'), Array.isArray(sections) ? sections.flatMap((v,i)=>v?.type === 'grid' && !v.strategy ? [[String(i),v.title || text(`Section ${i+1}`,`Sekcja ${i+1}`)]] : []) : [], s.section);
    q('[data-section-label]').hidden = !Array.isArray(sections);
    q('[data-dashboard]').disabled = s.writing || !s.dashboards.length;
    q('[data-view]').disabled = s.writing || !s.baseline;
    q('[data-section]').disabled = s.writing || !s.baseline;
    q('[data-add]').textContent = text('Add','Dodaj');
    q('[data-add]').disabled = running || s.writing || s.blocked || !s.previewReady || !destination(s);
    q('[data-undo]').textContent = text('Undo','Cofnij'); q('[data-undo]').disabled = running || s.writing || !s.tx?.confirmed;
    q('[data-reconcile]').textContent = text('Check result (read only)','Sprawdź wynik (tylko odczyt)');
    q('[data-reconcile]').hidden = !s.tx || !!s.tx.confirmed; q('[data-reconcile]').disabled = running || s.writing;
    q('[data-cancel]').textContent = text('Cancel','Anuluj');
    const native = q('[data-native]'); native.textContent = text('Open dashboard in Home Assistant','Otwórz pulpit w Home Assistant');
    native.hidden = s.target === undefined;
    native.setAttribute('href', s.target === undefined ? '/lovelace' : `/${s.target || 'lovelace'}`);
    // The pressed button is switched off while saving: stay in the window, on the result.
    if (pressed && (pressed.disabled || pressed.hidden)) q('[role=status]').focus({preventScroll:true});
  }
  function mount() {
    dialog = host.ownerDocument.createElement('dialog');
    dialog.setAttribute('data-ha-tools-placement','');
    dialog.setAttribute('aria-labelledby',titleId);
    dialog.setAttribute('aria-describedby',titleId+'-limit');
    dialog.innerHTML = `<style>
dialog[data-ha-tools-placement]{box-sizing:border-box;width:min(640px,calc(100vw - 24px));max-height:calc(100dvh - 32px);overflow:auto;padding:20px;border:1px solid var(--divider-color,#888);border-radius:var(--ha-card-border-radius,12px);background:var(--card-background-color,#fff);color:var(--primary-text-color,#202124);font:14px/1.5 var(--paper-font-body1_-_font-family,system-ui)}dialog[data-ha-tools-placement]::backdrop{background:rgba(0,0,0,.45)}dialog[data-ha-tools-placement] h2{font-size:20px;margin:0 0 16px}dialog[data-ha-tools-placement] label{display:block;margin:12px 0}dialog[data-ha-tools-placement] select,dialog[data-ha-tools-placement] button,dialog[data-ha-tools-placement] a{box-sizing:border-box;min-height:44px;font:inherit}dialog[data-ha-tools-placement] select{width:100%;padding:8px;background:var(--secondary-background-color,#eee);color:inherit;border:1px solid var(--divider-color,#888);border-radius:8px}dialog[data-ha-tools-placement] button{padding:10px 16px;background:var(--secondary-background-color,#eee);color:inherit;border:1px solid var(--divider-color,#888);border-radius:8px;cursor:pointer}dialog[data-ha-tools-placement] button:disabled{opacity:.55;cursor:default}dialog[data-ha-tools-placement] [data-add]{background:color-mix(in srgb,var(--primary-color,#1565c0) 60%,var(--primary-text-color,#202124));color:var(--card-background-color,#fff)}dialog[data-ha-tools-placement] button:focus-visible,dialog[data-ha-tools-placement] select:focus-visible,dialog[data-ha-tools-placement] a:focus-visible{outline:3px solid var(--primary-color,#1565c0);outline-offset:2px}dialog[data-ha-tools-placement] [data-actions]{display:flex;gap:8px;flex-wrap:wrap}dialog[data-ha-tools-placement] [data-preview]{max-width:100%;overflow:hidden}dialog[data-ha-tools-placement] [data-meta]{font-size:12px;color:var(--secondary-text-color,#555)}dialog[data-ha-tools-placement] a{display:inline-flex;align-items:center;color:color-mix(in srgb,var(--primary-color,#1565c0) 60%,var(--primary-text-color,#202124))}dialog[data-ha-tools-placement] [hidden]{display:none!important}dialog[data-ha-tools-placement] [role=status]:focus{outline:none}
      </style><h2 id="${titleId}"></h2>
      <label><span data-label-dashboard></span><select data-dashboard></select></label>
      <label><span data-label-view></span><select data-view></select></label>
      <label data-section-label hidden><span data-label-section></span><select data-section></select></label>
      <p data-preview-label></p><div data-preview></div><p role="status" aria-live="polite" tabindex="-1"></p>
      <p data-meta data-limit id="${titleId}-limit"></p><a data-native hidden></a>
      <div data-actions><button type="button" data-add></button><button type="button" data-undo></button><button type="button" data-reconcile hidden></button><button type="button" data-cancel></button></div>`;
    dialog.querySelector('[data-dashboard]').addEventListener('change', e => selectDashboard(e.target.value));
    dialog.querySelector('[data-view]').addEventListener('change', e => chooseView(e.target.value));
    dialog.querySelector('[data-section]').addEventListener('change', e => chooseSection(e.target.value));
    press.watch(dialog);
    dialog.querySelector('[data-actions]').addEventListener('click', () => press.arm(), true);
    dialog.querySelector('[data-add]').addEventListener('click', () => write(false));
    dialog.querySelector('[data-undo]').addEventListener('click', () => write(true));
    dialog.querySelector('[data-reconcile]').addEventListener('click', reconcile);
    dialog.querySelector('[data-cancel]').addEventListener('click', close);
    dialog.addEventListener('cancel', e => {e.preventDefault(); close();});
    dialog.addEventListener('close', () => { if (dialog && !dialog.open) close(); });
    host.append(dialog);
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.open = true;
  }
  function open() {
    if (destroyed) return false;
    if (session && current(session)) { dialog.querySelector('[data-dashboard]').focus(); return true; }
    let token;
    try { token = identity(); } catch (_) { return false; }
    if (!token) return false;
    returnFocus = host.ownerDocument.activeElement;
    while (returnFocus?.shadowRoot?.activeElement) returnFocus = returnFocus.shadowRoot.activeElement;
    press.arm();
    const s = {...token,intent:0,dashboards:[],target:undefined,baseline:null,tx:null,view:0,section:0,writing:false,blocked:false,previewReady:false,status:'loading'};
    session = s; mount(); paint();
    dialog.querySelector('[data-cancel]').focus();
    enqueue(async () => {
      if (!current(s)) return;
      const intent = s.intent;
      try {
        const result = await call(s, intent, 'lovelace/dashboards/list');
        if (!current(s, intent)) return;
        if (!Array.isArray(result)) throw Error('invalid_dashboards');
        const mode = getHass()?.panels?.lovelace?.config?.mode;
        const list = mode === 'storage' || mode === 'yaml' ? [{url_path:null,title:text('Default dashboard','Domyślny pulpit'),mode}] : [];
        for (const d of result) if (object(d) && typeof d.url_path === 'string' && pathOK(d.url_path) && !list.some(v=>v.url_path===d.url_path)) {
          list.push({url_path:d.url_path,title:typeof d.title === 'string' ? d.title : d.url_path,mode:d.mode});
        }
        s.dashboards = list; s.status = list.length ? 'select' : 'readonly';
      } catch (_) { if (current(s, intent)) s.status = 'error'; }
    });
    return true;
  }
  function close() {
    const old = session; session = null; queued = null;
    // In-flight promise cannot be cancelled at HA. The lane remains occupied
    // until it settles; its continuation cannot render, read or write again.
    if (old) { if (old.writing && old.tx) cancelledWrite = true; old.intent++; old.baseline = null; old.tx = null; old.card = null; old.dashboards = []; }
    const node = dialog; dialog = null; node?.remove();
    if (old) {
      // Home Assistant builds the dashboard again after a save: then the button of the new card gets the focus.
      (returnFocus?.isConnected ? returnFocus : findOpener())?.focus({preventScroll:true});
    }
    returnFocus = null;
    if (old) onClose();
  }
  function update() {
    if (!session || !current(session)) return;
    const card = dialog.querySelector('[data-preview]')?.firstElementChild;
    if (card) card.hass = getHass();
    paint();
  }
  function destroy() { close(); destroyed = true; }
  return {open,close,destroy,update,acceptsOwnRemount:() => !!session?.tx && current(session)};
}

// END STORAGE_DASHBOARD_PLACEMENT

// Read-only values from the Storage Monitor integration's own entities. Every
// signed-in user can read entity states, so these work without the
// administrator-only WebSocket commands. Entities are found in the entity
// registry by platform and translation key (renamed entity IDs keep working);
// without a registry the default entity IDs are used.
const SMON_DOMAIN = 'ha_storage_monitor';
const SMON_DEFAULT_IDS = {database_size: 'sensor.storage_monitor_database_size', last_backup: 'sensor.storage_monitor_last_backup',
  problem: 'binary_sensor.storage_monitor_problem', refresh: 'button.storage_monitor_refresh'};
const _smonEntityIndex = new WeakMap();
function smonEntityIds(hass) {
  const registry = hass?.entities;
  if (!registry || typeof registry !== 'object') {
    const states = Object.keys(hass?.states || {});
    const pick = suffix => states.filter(id => id.startsWith('sensor.storage_monitor_') && id.endsWith('_' + suffix)).sort();
    return {used_percent: pick('used_percent'), full_in_days: pick('full_in_days'),
      ...Object.fromEntries(Object.entries(SMON_DEFAULT_IDS).map(([key, id]) => [key, hass?.states?.[id] ? id : null]))};
  }
  let index = _smonEntityIndex.get(registry);
  if (!index) {
    const own = Object.values(registry).filter(item => item && item.platform === SMON_DOMAIN && typeof item.entity_id === 'string');
    const all = (key, domain) => own.filter(item => item.translation_key === key && item.entity_id.startsWith(domain + '.')).map(item => item.entity_id).sort();
    index = {used_percent: all('used_percent', 'sensor'), full_in_days: all('full_in_days', 'sensor'),
      database_size: all('database_size', 'sensor')[0] || null, last_backup: all('last_backup', 'sensor')[0] || null,
      problem: all('problem', 'binary_sensor')[0] || null, refresh: all('refresh', 'button')[0] || null};
    _smonEntityIndex.set(registry, index);
  }
  return index;
}
// 5.4.6: the name of an Integration entity in the user's language. HA names the
// entity in the server's language (en or pl, the only translations shipped); a
// name that still matches one of them is replaced by the card's own label, any
// other name was set by the user and is kept. Mount names come from the entity name.
const SMON_ENTITY_LABELS = {used_percent: [/^(?:Storage Monitor )?(.+) (?:used|zajęte)$/, '{fs} — used', '{fs} — zajęte'],
  full_in_days: [/^(?:Storage Monitor )?(.+) (?:days until full|dni do zapełnienia)$/, '{fs} — days until full', '{fs} — dni do zapełnienia'],
  database_size: [/^(?:Storage Monitor )?(?:Database size|Rozmiar bazy danych)$/, 'Database size', 'Rozmiar bazy danych'],
  last_backup: [/^(?:Storage Monitor )?(?:Last automatic backup|Ostatnia automatyczna kopia)$/, 'Last automatic backup', 'Ostatnia automatyczna kopia'],
  problem: [/^(?:Storage Monitor )?(?:Storage problem|Problem z miejscem)$/, 'Storage problem', 'Problem z miejscem']};
function smonEntityLabel(hass, id, key, pl) {
  const registered = hass?.entities?.[id]?.name, device = hass?.devices?.[hass?.entities?.[id]?.device_id];
  const prefix = device?.name_by_user || device?.name || '', full = String(hass?.states?.[id]?.attributes?.friendly_name || '');
  const name = typeof registered === 'string' && registered ? registered
    : prefix && full.startsWith(prefix + ' ') && full.length > prefix.length + 1 ? full.slice(prefix.length + 1) : full;
  const own = SMON_ENTITY_LABELS[key], match = own && name.match(own[0]);
  return match ? own[pl ? 2 : 1].replace('{fs}', match[1]) : name || id;
}
// 5.4.7: one decimal, rounded down like the integration's sensors, so a shown
// value never reaches a limit (80 %, 90 %) that the measured one has not reached.
const smonRoundDown = value => Math.floor(value * 10 + 1e-9) / 10;
// Home Assistant marks the entities of an integration that is not loaded as
// restored; a disk that cannot be read is only unavailable.
// 'none' (Home Assistant has none of them), 'restored' or 'live' (at least one is provided now).
function smonEntitiesState(hass) {
  const ids = smonEntityIds(hass), own = [...ids.used_percent, ...ids.full_in_days, ids.database_size, ids.last_backup, ids.problem, ids.refresh]
    .filter(Boolean).map(id => hass?.states?.[id]).filter(Boolean);
  return !own.length ? 'none' : own.every(state => state.state === 'unavailable' && state.attributes?.restored === true) ? 'restored' : 'live';
}
const smonNotLoaded = hass => smonEntitiesState(hass) === 'restored';
// Integrations are still being set up: a missing one is not a fault yet.
const smonStarting = hass => ['NOT_RUNNING', 'STARTING'].includes(hass?.config?.state);
const smonStartingText = pl => pl ? 'Home Assistant się uruchamia' : 'Home Assistant is starting';
// Why the integration gives nothing: 'starting', 'disabled', 'absent' (not set up), 'not_loaded',
// or for household members 'offline' and 'unanswered' (Home Assistant did not say which it is).
function smonStateText(hass, state, pl) {
  const admin = hass?.user?.is_admin === true && hass.user.is_active !== false;
  if (state === 'starting') return smonStartingText(pl);
  if (state === 'offline') return pl ? 'Brak połączenia z Home Assistant. Dane wrócą same po ponownym połączeniu.'
    : 'No connection to Home Assistant. The data comes back by itself after reconnecting.';
  if (state === 'unanswered') return pl ? 'Home Assistant nie odpowiedział, czy Storage Monitor działa. Karta sama zapyta ponownie.'
    : 'Home Assistant did not answer whether Storage Monitor is running. The card asks again by itself.';
  if (state === 'disabled') return admin
    ? (pl ? 'Storage Monitor jest wyłączony. W menu Ustawienia → Urządzenia oraz usługi włącz integrację „Storage Monitor”.'
      : 'Storage Monitor is disabled. In Settings → Devices & services, enable “Storage Monitor”.')
    : (pl ? 'Storage Monitor jest wyłączony. Poproś administratora o włączenie integracji.' : 'Storage Monitor is disabled. Ask an administrator to enable the integration.');
  if (state === 'absent') return admin
    ? (pl ? 'Storage Monitor nie jest skonfigurowany. W menu Ustawienia → Urządzenia oraz usługi dodaj integrację „Storage Monitor”.'
      : 'Storage Monitor is not set up. In Settings → Devices & services, add “Storage Monitor”.')
    : (pl ? 'Storage Monitor nie jest skonfigurowany. Poproś administratora o dodanie integracji.' : 'Storage Monitor is not set up. Ask an administrator to add the integration.');
  if (admin) return pl
    ? 'Storage Monitor nie jest załadowany. W menu Ustawienia → Urządzenia oraz usługi znajdź integrację „Storage Monitor” i dodaj ją, włącz albo wybierz „Wczytaj ponownie”.'
    : 'Storage Monitor is not loaded. In Settings → Devices & services, find “Storage Monitor” and add, enable or reload it.';
  return pl ? 'Storage Monitor nie jest załadowany. Poproś administratora o sprawdzenie integracji.'
    : 'Storage Monitor is not loaded. Ask an administrator to check the integration.';
}
const smonNotLoadedText = (hass, pl) => smonStateText(hass, smonStarting(hass) ? 'starting' : 'not_loaded', pl);
// The integration's error keys (exceptions in its translations) in the user's language.
const SMON_BACKEND_ERRORS = {
  admin_required: ['Only an administrator can read this data.', 'Te dane może odczytać tylko administrator.'],
  history_unavailable: ['The saved disk history cannot be used. Settings → System → Repairs says why and what to do.',
    'Zapisanej historii dysku nie da się użyć. Przyczynę i co zrobić znajdziesz w menu Ustawienia → System → Problemy.'],
  source_replaced: ['Another disk is in this place now, so measuring has stopped and the two histories are not mixed. To measure the new disk, open Settings → Devices & services → Storage Monitor → Configure, leave this place selected and choose Submit; the new disk gets its own history. If you connect the previous disk again, its measurements go on by themselves.',
    'W tym miejscu jest teraz inny dysk, dlatego pomiary stanęły i dwie historie się nie mieszają. Aby mierzyć nowy dysk, otwórz Ustawienia → Urządzenia oraz usługi → Storage Monitor → Konfiguruj, zostaw to miejsce zaznaczone i wybierz Zatwierdź; nowy dysk dostanie własną historię. Po ponownym podłączeniu poprzedniego dysku jego pomiary ruszą same.'],
  source_unavailable: ['This disk or network share cannot be read now. Connect or mount it again, and measuring goes on by itself; if Home Assistant runs in a container, restart it after that. If it will not come back, open Settings → Devices & services → Storage Monitor → Configure, unselect it (if it is the only place selected, select another one first) and choose Submit; to measure what is in its place now, select it once more after that.',
    'Tego dysku albo udziału sieciowego nie da się teraz odczytać. Podłącz go lub zamontuj ponownie, a pomiary ruszą same; jeśli Home Assistant działa w kontenerze, potem uruchom go ponownie. Jeśli dysk nie wróci, otwórz Ustawienia → Urządzenia oraz usługi → Storage Monitor → Konfiguruj, odznacz go (jeśli to jedyne zaznaczone miejsce, najpierw zaznacz inne) i wybierz Zatwierdź; aby mierzyć to, co jest teraz w jego miejscu, zaznacz je potem jeszcze raz.'],
  read_failed: ['The disk or its history could not be read. Try again in a moment.', 'Nie udało się odczytać dysku albo jego historii. Spróbuj ponownie za chwilę.'],
  changed_during_read: ['Storage Monitor was reloaded during this read. Try again.', 'Storage Monitor został przeładowany w trakcie odczytu. Spróbuj ponownie.'],
};
const smonBackendErrorKey = error => error?.translation_key === 'not_loaded' ? 'not_loaded' :
  Object.hasOwn(SMON_BACKEND_ERRORS, error?.translation_key || '') ? error.translation_key : null;
// Reads from the integration with the entry id the card knows. After the
// integration was removed and added again that id is gone; when Home Assistant
// has exactly one entry of it, that one is read instead.
const smonAskBackend = async (hass, ask, type, entryId) => {
  const read = async id => ({raw: await ask({type, ...(id ? {entry_id: id} : {})}), entryId: id});
  try { return await read(entryId); }
  catch (error) {
    if (!entryId || smonStarting(hass) || smonBackendErrorKey(error) !== 'not_loaded') throw error;
    const list = await ask({type: 'config_entries/get', domain: SMON_DOMAIN}).catch(() => null);
    const own = Array.isArray(list) ? list.filter(item => item?.domain === SMON_DOMAIN && item.source !== 'ignore') : [];
    if (own.length !== 1 || typeof own[0].entry_id !== 'string' || !own[0].entry_id || own[0].entry_id === entryId) throw error;
    return read(own[0].entry_id);
  }
};
const smonBackendErrorText = (hass, key, pl) => key === 'not_loaded' ? smonNotLoadedText(hass, pl) : SMON_BACKEND_ERRORS[key]?.[pl ? 1 : 0] || '';
// Every time Home Assistant gives is on its own clock, and the phone's may be off
// or be corrected while the card is open. So there is one "now" for every age:
// smonNow(hass), Home Assistant's clock as far as its answers and states tell.
const SMON_CLOCK_JUMP_MS = 60000;
const _smonClocks = new WeakMap(), _smonNoConnection = {};
function smonClock(hass) {
  const owner = hass?.connection && typeof hass.connection === 'object' ? hass.connection : _smonNoConnection;
  if (!_smonClocks.has(owner)) _smonClocks.set(owner, {skew: 0, answered: false, jumps: 0, probe: null, base: Date.now() - performance.now(), states: null, newest: '', seenAt: 0});
  return _smonClocks.get(owner);
}
const smonNow = hass => Date.now() + smonClock(hass).skew;
// The integration dated its answer: the most exact source.
function smonLearnClock(hass, readAt) {
  if (Number.isFinite(readAt)) Object.assign(smonClock(hass), {skew: smonClockSkew(hass, readAt), answered: true});
}
// With every `hass`. Date.now() and performance.now() go together, except when:
// - the phone slept: iOS and Android stop performance.now(), the time really passed;
// - the phone's clock was set, forward or back.
// Sleep and a clock set forward look the same, so time is never taken back then: an age may
// be too long until the next answer, never too short. `jumps` grows, so the card asks at once.
function smonWatchClock(hass) {
  const clock = smonClock(hass), at = performance.now(), base = Date.now() - at, moved = base - clock.base;
  clock.base = base;
  if (Math.abs(moved) > SMON_CLOCK_JUMP_MS) {
    if (moved < 0) clock.skew -= moved;
    // What comes first after the pause may be older than the pause.
    clock.jumps++; clock.seenAt = -Infinity; clock.probe = null;
  }
  if (hass?.connection?.connected === false) clock.probe = null;
  const states = hass?.states;
  if (!states || states === clock.states) return clock;
  let newest = clock.newest;
  for (const id in states) { const updated = states[id]?.last_updated; if (typeof updated === 'string' && updated > newest) newest = updated; }
  if (newest > clock.newest) {
    const skew = Date.parse(newest) - Date.now();
    // Home Assistant's clock is at least at its newest change. It is not much later when
    // that change has just come, which is known only while the card follows the changes.
    let live = clock.newest && at - clock.seenAt < SMON_CLOCK_JUMP_MS, lower = skew;
    // Changes that come rarely: a change never comes before it happened, so the highest
    // difference since the pause or the connection is right once a later change confirms it.
    if (clock.newest) {
      if (!clock.probe) clock.probe = {at, skew};
      clock.probe.skew = Math.max(clock.probe.skew, skew);
      if (!live && at - clock.probe.at >= SMON_CLOCK_JUMP_MS) { live = true; lower = clock.probe.skew; }
    }
    if (skew > clock.skew + SMON_CLOCK_SKEW_MS) clock.skew = skew;
    else if (live && !clock.answered && lower < clock.skew - SMON_CLOCK_SKEW_MS) clock.skew = lower;
    clock.newest = newest;
  }
  clock.states = states; clock.seenAt = at;
  return clock;
}
function smonClockSkew(hass, readAt) {
  const now = Date.now(), skew = readAt * 1000 - now;
  if (!Number.isFinite(skew)) return 0;
  if (skew <= SMON_CLOCK_SKEW_MS) return skew;
  // An answer from the future: the phone is behind only if Home Assistant's states say so too.
  return Object.values(hass?.states || {}).some(state => Date.parse(state?.last_updated) > now + SMON_CLOCK_SKEW_MS) ? skew : 0;
}
// Intl objects are costly, the profile rarely changes and `hass` does with every state.
let _smonFormat = null;
function smonFormatFor(hass) {
  const locale = hass?.locale || {};
  const key = JSON.stringify([locale.language, hass?.language, locale.time_format, locale.date_format, locale.number_format, locale.time_zone, hass?.config?.time_zone]);
  if (_smonFormat?.key !== key) _smonFormat = {key, format: createFormatUi.forHass(hass)};
  return _smonFormat.format;
}
const _smonLive = state => state && !['unavailable', 'unknown', ''].includes(state.state) ? state : null;
// Recorder database size in MiB, or null when the integration has not measured it.
function smonDatabaseSize(hass) {
  const id = smonEntityIds(hass).database_size, state = _smonLive(id && hass?.states?.[id]);
  const bytes = state ? _storageBytes(state.state, state.attributes) : null;
  if (bytes === null || bytes <= 0) return null;
  const engine = typeof state.attributes?.engine === 'string' && /^[a-z]+$/.test(state.attributes.engine) ? state.attributes.engine : null;
  return {mib: bytes / 2 ** 20, engine};
}

// Sizes of add-on data: what the Supervisor measures for Settings → System → Storage
// (/host/disks/default/usage; max_depth 2 gives the folder of every add-on, named by its slug,
// without the empty ones). It walks the whole data disk and may take minutes, so it is read only
// when an administrator opens the add-on list, once for all cards, and kept until Refresh.
const SMON_SIZES_TIMEOUT_S = 900;
const _smonSizes = new WeakMap(), _smonCards = new Set();
function smonAddonSizes(hass) {
  const connection = hass?.connection && typeof hass.connection === 'object' ? hass.connection : _smonNoConnection, user = hass?.user?.id;
  if (!_smonSizes.has(connection) || _smonSizes.get(connection).user !== user) _smonSizes.set(connection, {user, reading: null, error: null, bytes: null, at: null, old: false});
  return _smonSizes.get(connection);
}
// {slug: bytes} of the add-ons that have data, or null when the answer has no folder of each add-on.
function smonParseAddonSizes(raw) {
  const size = value => Number.isSafeInteger(value) && value >= 0;
  const data = Array.isArray(raw?.children) ? raw.children.find(item => item?.id === 'addons_data') : null;
  if (!data || !size(data.used_bytes)) return null;
  if (!Array.isArray(data.children)) return data.used_bytes === 0 ? new Map() : null;
  if (!data.children.every(item => typeof item?.id === 'string' && size(item.used_bytes))) return null;
  return new Map(data.children.map(item => [item.id, item.used_bytes]));
}
function smonSizesError(error) {
  const text = typeof error?.message === 'string' ? error.message : '';
  // Home Assistant before 2026.1 does not pass max_depth on and refuses the message.
  if (error?.code === 'invalid_format') return 'core';
  if (/\b404\b|not found/i.test(text)) return 'missing';
  return error?.code === 'timeout' || (error?.code === 'unknown_error' && !text) ? 'timeout' : 'failed';
}
async function smonReadAddonSizes(hass, addons) {
  // An empty folder is left out of the answer, and so is an add-on installed later: remember who was there.
  const state = smonAddonSizes(hass), listed = new Set(addons.map(addon => addon.slug));
  if (state.reading) return;
  const run = state.reading = {};
  const paint = () => { for (const card of _smonCards) if (card._hass?.connection === hass.connection) card._updateContent(); };
  paint();
  let timer, bytes = null, error = null;
  try {
    // Home Assistant's own limit is 10 seconds, so the card gives a longer one; its own is for a lost answer.
    const limit = new Promise((_, reject) => { timer = setTimeout(() => reject({code: 'timeout'}), (SMON_SIZES_TIMEOUT_S + 15) * 1000); });
    bytes = smonParseAddonSizes(await Promise.race([limit, hass.callWS({type: 'supervisor/api', endpoint: '/host/disks/default/usage',
      method: 'get', timeout: SMON_SIZES_TIMEOUT_S, params: {max_depth: 2}})]));
    if (!bytes) error = 'failed';
  } catch (reason) { error = smonSizesError(reason); }
  clearTimeout(timer);
  if (state.reading !== run) return;
  Object.assign(state, bytes ? {bytes, listed, at: smonNow(hass)} : {});
  // Also after a failure: the next try is started by a button, not by opening the list again.
  Object.assign(state, {reading: null, error, old: false});
  paint();
}

// Polish words for the codes of add-ons, integrations and backups.
const SMON_CODE_WORDS = {
  unknown: 'nieznany', started: 'uruchomiony', stopped: 'zatrzymany', startup: 'uruchamia się', error: 'błąd',
  loaded: 'wczytana', not_loaded: 'niewczytana', setup_error: 'błąd konfiguracji', setup_retry: 'ponawia konfigurację',
  setup_in_progress: 'trwa konfiguracja', migration_error: 'błąd migracji', failed_unload: 'błąd wyłączania', unload_in_progress: 'trwa wyłączanie',
  full: 'pełna', partial: 'częściowa',
  user: 'dodana ręcznie', import: 'z konfiguracji YAML', onboarding: 'przy pierwszym uruchomieniu', system: 'systemowa', ignore: 'pominięta',
  zeroconf: 'wykryta w sieci', ssdp: 'wykryta w sieci', dhcp: 'wykryta w sieci', homekit: 'wykryta w sieci', mqtt: 'wykryta przez MQTT',
  bluetooth: 'wykryta przez Bluetooth', usb: 'wykryta na USB', hassio: 'z dodatku', discovery: 'wykryta automatycznie',
  integration_discovery: 'wykryta automatycznie',
};

// Card sizes (button / tile / compact / full) from the shared layout module.
// No `variant` keeps the 5.3 full card byte for byte.
const SMON_L = createCardLayoutV1();
const SMON_TAG = 'ha-storage-monitor';
const SMON_SMALL = ['button', 'tile', 'compact'];
const SMON_TABS = ['overview', 'addons', 'backups', 'files', 'trend'];
const SMON_LAYOUT = {
  tabs: SMON_TABS, defaultTab: 'overview',
  tabLabels: {overview:{en:'Overview', pl:'Przegląd'}, addons:{en:'Add-ons and integrations', pl:'Dodatki (aplikacje) i integracje'},
    backups:{en:'Backups', pl:'Kopie zapasowe'}, files:{en:'Resources', pl:'Zasoby'}, trend:{en:'Measured history', pl:'Zmierzona historia'}},
  quickActions: [{id:'refresh', label:{en:'Refresh now', pl:'Odśwież teraz'}, default:true}],
  // Keys read before 5.4 never start throwing; the card keeps its own handling.
  lenientKeys: ['title', 'variant', 'default_tab', 'show_support', 'data_source', 'backend_entry_id', 'backend_source', 'measured_history'],
  fullGrid: {columns:12, min_columns:6}, fullCardSize:6, compactCardSize:3,
  summary: (hass, config) => smonSummary(hass, config, null),
};
const SMON_SMALL_CSS = `:host{display:block;block-size:100%;font-family:var(--ha-font-family-body,var(--paper-font-body1_-_font-family,inherit))}
#storage-small-surface{block-size:100%}
.hat-l[data-variant=tile] .hat-l-name{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-height:16px;white-space:normal;overflow-wrap:anywhere}
@container (max-width:239px){[data-smon-missing] .hat-l .hat-l-line .hat-l-value{display:none}[data-smon-missing] .hat-l[data-variant] .hat-l-line .hat-l-secondary{display:inline}[data-smon-missing] .hat-l .hat-l-line .hat-l-secondary::before{content:none}}`;
let _smonPendingSource = null;

// Household view (and an administrator's card before its first read): the
// fullest bound filesystem and the shortest forecast from the entities. The
// integration keeps these across restarts, so the last known values show.
// A disk chosen for the card (its id) limits this to the entities of that disk.
function smonEntitySnapshot(hass, disk) {
  let ids = smonEntityIds(hass); const states = hass?.states || {}, disks = ids.used_percent.length;
  if (disk) {
    const own = list => list.filter(id => states[id]?.attributes?.source_uuid === disk);
    ids = {...ids, used_percent: own(ids.used_percent), full_in_days: own(ids.full_in_days)};
  }
  const values = list => list.map(id => [id, _smonLive(states[id])]).filter(([, state]) => state)
    .map(([id, state]) => [id, Number(state.state)]).filter(([, value]) => Number.isFinite(value));
  const used = values(ids.used_percent), days = values(ids.full_in_days);
  const fullest = used.reduce((best, item) => !best || item[1] > best[1] ? item : best, null);
  const problem = _smonLive(ids.problem && states[ids.problem]);
  const reasons = Array.isArray(problem?.attributes?.reasons) ? problem.attributes.reasons : [], named = problem?.attributes?.disk_critical_sources;
  // Live entities without any disk id: Home Assistant still runs the integration from before the update.
  const shown = smonEntityIds(hass).used_percent.map(id => _smonLive(states[id])).filter(Boolean);
  return {disks, missing: !!disk && !ids.used_percent.length, outdated: !!disk && shown.length > 0 && shown.every(state => !state.attributes?.source_uuid), integration: disks > 0 || !!ids.problem, notLoaded: smonNotLoaded(hass), pct: fullest ? smonRoundDown(fullest[1]) : null,
    forecastDays: days.length ? Math.min(...days.map(([, value]) => value)) : null,
    critical: problem?.state === 'on' && reasons.includes('disk_critical') &&
      (!disk || (Array.isArray(named) ? named.includes(disk) : disks === 1)), entityId: fullest?.[0] || ids.used_percent[0] || ids.problem || null};
}
// Automatic backups from the integration: null without the backup integration.
function smonBackup(hass) {
  const ids = smonEntityIds(hass), states = hass?.states || {};
  const state = ids.last_backup ? states[ids.last_backup] : null;
  if (!state || state.state === 'unavailable') return null;
  const problem = _smonLive(ids.problem && states[ids.problem]);
  const failed = state.attributes?.last_attempt_failed === true ||
    (problem?.state === 'on' && Array.isArray(problem.attributes?.reasons) && problem.attributes.reasons.includes('backup_failed'));
  const last = typeof state.state === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(state.state) && Number.isFinite(Date.parse(state.state)) ? state.state : null;
  return {failed, last};
}
// 5.4.6: an Integration entity without a value says why and what to do,
// never a bare dash. key is the translation key (used_percent, full_in_days,
// database_size, last_backup, problem); returns {value, why} or null when the
// entity has a value. Household members get no administrator's instructions.
const SMON_FIRST_ESTIMATE_MS = 24 * 3600000;
function smonExplainUnknown(hass, key, state, now = smonNow(hass)) {
  const pl = String(hass?.locale?.language || hass?.language || '').startsWith('pl');
  const t = (en, polish) => pl ? polish : en;
  const missing = !state || state.state === 'unavailable';
  const unknown = missing || ['unknown', ''].includes(state.state);
  const admin = hass?.user?.is_admin === true && hass.user.is_active !== false;
  const ask = t('Ask an administrator to check it.', 'Poproś administratora o sprawdzenie.');
  const reason = typeof state?.attributes?.reason === 'string' ? state.attributes.reason : null;
  const notRunning = {value: t('Not available', 'Niedostępne'), why: smonNotLoaded(hass) ? smonNotLoadedText(hass, pl) :
    t('Storage Monitor has no current data. ', 'Storage Monitor nie ma aktualnych danych. ') + (admin ? t('See Settings → System → Repairs.', 'Sprawdź w menu Ustawienia → System → Problemy.') : ask)};
  if (key === 'used_percent') {
    if (!unknown) return null;
    return {value: t('Not measured yet', 'Jeszcze nie zmierzono'), why: t('Home Assistant has not read this filesystem yet or cannot read it now. It is read every 30 minutes; if this stays, ask an administrator to check Storage Monitor.',
      'Home Assistant jeszcze nie odczytał tego systemu plików albo nie może go teraz odczytać. Odczyt jest co 30 minut; jeśli to się utrzymuje, poproś administratora o sprawdzenie Storage Monitora.')};
  }
  if (key === 'full_in_days') {
    if (!unknown) return null;
    if (missing) return {value: t('Unknown', 'Nieznana'), why: t('There is no current reading of this filesystem, so there is no forecast. It comes back after the next reading (every 30 minutes).',
      'Nie ma aktualnego odczytu tego systemu plików, więc nie ma prognozy. Wróci po następnym odczycie (co 30 minut).')};
    if (['insufficient_samples', 'insufficient_span', 'no_samples', 'awaiting_sample'].includes(reason) || !reason) {
      const since = Number(state.attributes?.collecting_since);
      const format = smonFormatFor(hass);
      const at = ms => format.date(new Date(ms).toISOString(), true) + ' ' + format.clock(new Date(ms).toISOString());
      if (Number.isFinite(since) && since > 0) {
        const ready = since * 1000 + SMON_FIRST_ESTIMATE_MS;
        return {value: t('Collecting data', 'Zbieranie danych'), why: t('Measurements collected since ', 'Pomiary zbierane od ') + at(since * 1000) + '. ' +
          (ready > now ? t('The first estimate needs 24 hours of regular readings, about ', 'Pierwsza prognoza wymaga doby regularnych odczytów, około ') + at(ready) + '.' :
            t('The first estimate comes with the next regular readings.', 'Pierwsza prognoza pojawi się z kolejnymi regularnymi odczytami.'))};
      }
      return {value: t('Collecting data', 'Zbieranie danych'), why: t('The first estimate needs 24 hours of regular readings (every 30 minutes). Nothing to do.',
        'Pierwsza prognoza wymaga doby regularnych odczytów (co 30 minut). Nic nie trzeba robić.')};
    }
    if (reason === 'nonpositive_growth') return {value: t('Not filling up', 'Nie zapełnia się'), why: t('Used space did not grow in the measured days, so no fill date is expected. Nothing to do.',
      'Zajęte miejsce nie rosło w zmierzonych dniach, więc nie ma daty zapełnienia. Nic nie trzeba robić.')};
    if (['low_coverage', 'gap_too_long'].includes(reason)) return {value: t('Unknown', 'Nieznana'), why: t('Too few regular readings in the last days, for example while Home Assistant was off. The estimate comes back after 24 hours of regular readings.',
      'Za mało regularnych odczytów w ostatnich dniach, np. gdy Home Assistant był wyłączony. Prognoza wróci po dobie regularnych odczytów.')};
    if (reason === 'stale') return {value: t('Unknown', 'Nieznana'), why: t('The last reading is more than an hour old. The estimate comes back after the next reading.',
      'Ostatni odczyt ma ponad godzinę. Prognoza wróci po następnym odczycie.')};
    if (['source_unavailable', 'invalid_sample', 'source_identity_changed', 'source_replaced'].includes(reason)) return {value: t('Unknown', 'Nieznana'), why: t('This filesystem could not be read or changed. The estimate starts again after 24 hours of regular readings; if it cannot be read, ask an administrator to check Storage Monitor.',
      'Tego systemu plików nie dało się odczytać albo się zmienił. Prognoza zacznie się od nowa po dobie regularnych odczytów; jeśli nie da się go odczytać, poproś administratora o sprawdzenie Storage Monitora.')};
    if (reason === 'future_clock') return {value: t('Unknown', 'Nieznana'), why: t('The Home Assistant clock went back. The estimate comes back after new readings. ',
      'Zegar Home Assistant cofnął się. Prognoza wróci po nowych odczytach. ') + (admin ? t('Check the time settings.', 'Sprawdź ustawienia czasu.') : t('Ask an administrator to check the time settings.', 'Poproś administratora o sprawdzenie ustawień czasu.'))};
    return {value: t('Unknown', 'Nieznana'), why: t('Not enough reliable readings for an estimate yet. Nothing to do; it is checked every 30 minutes.',
      'Za mało wiarygodnych odczytów do prognozy. Nic nie trzeba robić; sprawdzane co 30 minut.')};
  }
  if (key === 'database_size') {
    if (!unknown) return null;
    if (missing) return notRunning;
    const value = t('Not measured', 'Nie zmierzono');
    if (reason === 'recorder_not_loaded') return {value, why: t('The Recorder is not running, so there is no database to measure. ', 'Recorder nie działa, więc nie ma bazy do zmierzenia. ') +
      (admin ? t('Turn the Recorder on if you want the size.', 'Włącz Recorder, jeśli rozmiar jest potrzebny.') : t('An administrator can turn it on.', 'Może go włączyć administrator.'))};
    if (reason === 'engine_unsupported') return {value, why: t('The Recorder uses a database Storage Monitor cannot measure. Supported: SQLite, MariaDB/MySQL and PostgreSQL. ',
      'Recorder używa bazy, której Storage Monitor nie umie zmierzyć. Obsługiwane: SQLite, MariaDB/MySQL i PostgreSQL. ') + (admin ? t('See Settings → System → Repairs.', 'Szczegóły znajdziesz w menu Ustawienia → System → Problemy.') : ask)};
    if (reason === 'recorder_starting') return {value, why: t('The Recorder is still starting. The size is measured as soon as it is ready.',
      'Recorder jeszcze się uruchamia. Rozmiar zostanie zmierzony, gdy będzie gotowy.')};
    if (reason === 'query_failed') return {value, why: t('The database did not answer the size query. ', 'Baza danych nie odpowiedziała na pytanie o rozmiar. ') +
      (admin ? t('If this stays, see Settings → System → Repairs.', 'Jeśli to się utrzymuje, sprawdź w menu Ustawienia → System → Problemy.') : t('If this stays, ask an administrator to check it.', 'Jeśli to się utrzymuje, poproś administratora o sprawdzenie.'))};
    return {value, why: t('Not measured yet. The size is read every 30 minutes.', 'Jeszcze nie zmierzono. Rozmiar jest odczytywany co 30 minut.')};
  }
  if (key === 'last_backup') {
    if (missing && smonNotLoaded(hass)) return notRunning;
    if (missing) return {value: t('Not available', 'Niedostępne'), why: t('The Home Assistant Backup integration is not loaded, so automatic backups cannot be checked.',
      'Integracja kopii zapasowych Home Assistant nie jest załadowana, więc nie da się sprawdzić automatycznych kopii.')};
    if (!unknown || state.attributes?.last_attempt_failed === true) return null;
    if (state.attributes?.last_attempted) return {value: t('None yet', 'Jeszcze brak'), why: t('The first automatic backup is running or has not finished yet.',
      'Pierwsza automatyczna kopia zapasowa trwa albo jeszcze się nie zakończyła.')};
    return {value: t('None yet', 'Jeszcze brak'), why: t('No automatic backup yet. ', 'Nie ma jeszcze automatycznej kopii. ') +
      (admin ? t('Set up automatic backups in Settings → System → Backups.', 'Ustaw automatyczne kopie w menu Ustawienia → System → Kopie zapasowe.') : t('Ask an administrator to set up automatic backups.', 'Poproś administratora o ustawienie automatycznych kopii.'))};
  }
  if (key === 'problem') {
    if (unknown) return notRunning;
    if (state.state !== 'on') return null;
    const reasons = Array.isArray(state.attributes?.reasons) ? state.attributes.reasons : [];
    const words = reasons.map(code => code === 'disk_critical' ? t('A disk is almost full.', 'Dysk jest prawie pełny.') :
      code === 'backup_failed' ? t('The last automatic backup failed.', 'Ostatnia automatyczna kopia zapasowa się nie udała.') : '').filter(Boolean);
    return words.length ? {value: t('Problem', 'Problem'), why: words.join(' ')} : null;
  }
  return null;
}
// One summary for the button, tile and compact sizes, e.g. "Disk · 72.4% · Backups OK, last 05:12".
// `snapshot` is the administrator's own measurement; without it the entities are used.
// Thresholds are the full card's: error at 90 % or full within 30 days, warning at 80 % or 60 days.
// `state`: why the integration gives nothing (see smonStateText), or 'asking' while that is being read.
function smonSummary(hass, config = {}, snapshot = null, state = null) {
  const pl = String(hass?.locale?.language || hass?.language || '').startsWith('pl');
  const t = (en, polish) => pl ? polish : en;
  const title = typeof config?.title === 'number' ? String(config.title) : typeof config?.title === 'string' ? config.title.trim() : '';
  const name = title && title !== 'Storage Monitor' ? title : t('Disk', 'Dysk');
  const format = smonFormatFor(hass);
  const data = snapshot || smonEntitySnapshot(hass);
  const why = state || (data.notLoaded ? smonStarting(hass) ? 'starting' : 'not_loaded' : null);
  if (why === 'starting' || why === 'asking') return {icon:'mdi:harddisk', name, value:why === 'starting' ? smonStartingText(pl) : t('Loading…', 'Wczytywanie…'),
    secondary:'', state:'idle', actions:[]};
  if (why === 'offline') return {icon:'mdi:harddisk', name, value:t('Offline', 'Brak połączenia'), secondary:'', state:'idle', actions:[]};
  if (why === 'unanswered') return {icon:'mdi:harddisk', name, value:t('No data', 'Brak danych'), secondary:t('Home Assistant did not answer', 'Home Assistant nie odpowiedział'), state:'idle', actions:[]};
  if (why === 'absent') return {icon:'mdi:harddisk', name, value:t('No data', 'Brak danych'), secondary:t('Integration not set up', 'Integracja nieskonfigurowana'), state:'idle', actions:[]};
  if (why) return {icon:'mdi:harddisk-remove', name, value:t('Unavailable', 'Niedostępna'), secondary:why === 'disabled' ? t('Storage Monitor is disabled', 'Storage Monitor jest wyłączony')
    : t('Storage Monitor is not loaded', 'Storage Monitor nie jest załadowany'), state:'error', actions:[]};
  const backup = smonBackup(hass);
  const pct = Number.isFinite(data.pct) ? data.pct : null, days = Number.isFinite(data.forecastDays) ? data.forecastDays : null;
  let secondary = '';
  if (data.blocked) secondary = data.reason;
  else if (backup?.failed) secondary = t('Last backup failed', 'Ostatnia kopia nieudana');
  else if (backup?.last) {
    const now = smonNow(hass), age = Math.max(0, now - Date.parse(backup.last));
    secondary = Date.parse(backup.last) <= now + SMON_CLOCK_SKEW_MS && age < 20 * 3600000 ? t('Backups OK, last ', 'Kopie OK, ostatnia ') + format.clock(backup.last)
      : t('Last backup ', 'Ostatnia kopia ') + format.date(backup.last, true);
  } else if (data.free) secondary = data.free;
  else if (data.reason) secondary = data.reason;
  const error = (pct !== null && pct >= 90) || (days !== null && days < 30) || backup?.failed === true || data.critical === true;
  const warn = data.blocked && !data.calm || (pct !== null && pct >= 80) || (days !== null && days < 60);
  const level = error ? 'error' : warn ? 'warn' : pct === null ? 'idle' : 'ok';
  let value;
  if (pct !== null) value = format.number(pct) + '%';
  else if (data.value) value = data.value;
  else if (!snapshot && !data.integration && smonCardOnly(hass) && !hass.config.components.includes('hassio')) {
    // Card-only without Supervisor: an administrator would not see a measurement either.
    value = t('No data', 'Brak danych'); secondary ||= t('Integration not set up', 'Integracja nieskonfigurowana');
  }
  else if (!snapshot && !data.integration) { value = t('No access', 'Brak dostępu'); secondary ||= t('Administrator only', 'Tylko dla administratora'); }
  else value = t('Waiting for data', 'Czeka na pomiar');
  return {icon:'mdi:harddisk', name, value, secondary, state:level, actions:Array.isArray(data.actions) ? data.actions : []};
}

class HAStorageMonitor extends HTMLElement {
  static get storageBackendSchemaVersion() { return 1; }
  static getConfigElement() { return document.createElement('ha-storage-monitor-editor'); }
  getCardSize() { return SMON_L.cardSize(this._layout || {variant: null}, SMON_LAYOUT); }
  // Full card: tabs and Supervisor data make the height dynamic. Omitting rows
  // tells Home Assistant Sections to follow the card's natural content height.
  getGridOptions() { return SMON_L.cardGridOptions(this._layout || {variant: null}, SMON_LAYOUT); }

  static getStubConfig() { return {type: 'custom:ha-storage-monitor', title: 'Storage Monitor', variant: 'compact'}; }
  constructor() {
    super();
    this._toolId = this.tagName.toLowerCase().replace('ha-', '');
    // The full card opened from a small size shares its owner's measurement.
    this._sourceCard = _smonPendingSource; _smonPendingSource = null;
    this.attachShadow({ mode: 'open' });
    // --- Throttle fields ---
    this._lastRenderTime = 0;
    this._renderScheduled = false;
    this._firstHassRender = false;
    this._hass = null;
    this._config = {};
    this._activeTab = 'overview';
    this._storageData = null;
    this._storageResult = 'not_checked';
    this._loading = true;
    this._expandedPaths = new Set();
    this._sortBy = 'size';
    this._lang = (navigator.language || '').startsWith('pl') ? 'pl' : 'en';
    this._sortAsc = false;
    this._lastHtml = '';
    this._lastDataFetch = 0;
    this._restoreTabState();
    this._initStorageHistory();
  }

  _label(en, pl) { return this._lang === 'pl' ? pl : en; }
  // 5.4.6: why the overview has no system version, and where to find it.
  _osWhy(source) {
    const where = this._label(' See Settings → About.', ' Wersję znajdziesz w menu Ustawienia → Informacje o systemie.');
    if (source === 'local_fs_samples') return this._label('The integration measures the filesystems Home Assistant can see; it does not read the operating system.', 'Integracja mierzy systemy plików widoczne dla Home Assistant; nie odczytuje systemu operacyjnego.') + where;
    if (source === 'ha_entities') return this._label('The values come from sensor entities, which do not report the operating system.', 'Wartości pochodzą z encji czujników, które nie podają systemu operacyjnego.') + where;
    return this._label('The Supervisor did not return the system version (no answer from /os/info and /host/info).', 'Supervisor nie zwrócił wersji systemu (brak odpowiedzi z /os/info i /host/info).') + where;
  }

  _copy(key) { return STORAGE_PRESENTATION_TEXT[this._lang === 'pl' ? 'pl' : 'en'][key] || key; }

  _categoryLabel(name) {
    const labels = { 'Backups': 'Kopie zapasowe', 'Database (Recorder)': 'Baza danych (Recorder)', 'Add-ons': 'Dodatki', 'Integrations': 'Integracje', 'System & Other': 'System i inne', 'Backup': 'Kopia zapasowa', 'Add-on': 'Dodatek', 'Database': 'Baza danych' };
    return this._lang === 'pl' ? (labels[name] || name) : name;
  }

  // Theme luminance reads computed CSS. Only a new HA themes object or selected
  // theme (or a first connection, see connectedCallback) can change it; ordinary
  // state pushes reuse the same references and must not force style reads.
  _applyTheme(hass) {
    this._themeApplied = this.isConnected;
    this._themeSource = hass?.themes;
    this._themeSelected = hass?.selectedTheme;
    try {
      this.classList.toggle('bento-dark', hass?.themes?.darkMode === true);
      createUiV3({language: this._lang}).applyTheme(this);
    } catch (e) {}
  }

  set hass(hass) {
    try {
      const previousFormat = this._formatKey;
      this._formatKey = smonFormatFor(hass).key;
      if (!this._themeApplied || this._themeSource !== hass?.themes || this._themeSelected !== hass?.selectedTheme) this._applyTheme(hass);
    const previousLanguage = this._lang;
    const admin = hass?.user?.is_admin === true && hass.user.is_active !== false;
    const userId = hass?.user?.id;
    const authorityChanged = this._authorityAdmin !== admin || this._authorityUserId !== userId;
    this._hass = hass;
    const jumps = smonWatchClock(hass).jumps;
    if (this._clockJumps !== undefined && this._clockJumps !== jumps) {
      // The phone's clock was set: every pause counted on it is void, so read at once.
      this._lastDataFetch = this._lastRenderTime = this._backAt = 0;
      if (this._entry) this._entry.next = 0;
    }
    this._clockJumps = jumps;
    if (authorityChanged) { this._nativeStatus = null; this._nativeSourceUuid = undefined; }
    this._authorityAdmin = admin;
    this._authorityUserId = userId;
    const storageContextChanged = this._syncStorageContext();
    this._syncTrendContext();
    const language = hass?.locale?.language || hass?.language;
    if (language) this._lang = language.startsWith('pl') ? 'pl' : 'en';
    if (this._detached) return;
    if (authorityChanged || storageContextChanged || !admin) {
      this._cleanupOpen = false;
      this._storageEpoch = (this._storageEpoch || 0) + 1;
      this._storageData = admin ? null : { permissionDenied: true };
      this._storageResult = 'not_checked';
      this._loading = admin && this._storageOnline();
      this._firstHassRender = false;
      this._doUpdateContent();
    }
    if (!hass) {
      this._doUpdateContent();
      return;
    }
    if (!admin || !this._storageOnline()) {
      this._loading = false;
      this._render();
      this._doUpdateContent();
      return;
    }
    // HA may assign hass before inserting the card. Do not mark a read as
    // started until the native backend can actually run on a connected node.
    if (!this.isConnected && this._usesNativeStorage()) {
      this._deferredInitialRead = true; this._firstHassRender = false; this._render(); return;
    }
    const now = Date.now();
    // 5.4.7: the integration was unloaded or is back, or Home Assistant has
    // finished starting: show it at once, not at the next check.
    const entities = smonEntitiesState(hass), before = this._entitiesSeen, started = this._startingSeen && !smonStarting(hass);
    this._entitiesSeen = entities; this._startingSeen = smonStarting(hass);
    const changed = (before === 'live' && entities !== 'live') || (before === 'restored' && entities === 'live') || this._backAgain(entities === 'live', now);
    if (this._firstHassRender && (changed && this._usesNativeStorage() || started)) {
      this._lastDataFetch = now;
      // An error from the time Home Assistant was starting says nothing about now.
      if (started) this._nativeError = null;
      this._loadStorageData({ background: true });
      this._render(); this._doUpdateContent();
      return;
    }
    if (!this._firstHassRender) {
      this._firstHassRender = true;
      this._lastDataFetch = now;
      this._loadStorageData();
      this._render();
      this._lastRenderTime = now;
      return;
    }
    if (previousLanguage !== this._lang || previousFormat !== this._formatKey) {
      this._render();
      this._doUpdateContent();
    }
    // Entity capacity follows current HA states, independently of Recorder refresh.
    if (this._hasCapacitySelection() && !this._usesNativeStorage()) {
      this._loadStorageData();
      this._doUpdateContent();
      return;
    }
    // Storage data doesn't change often - only re-fetch every 2 minutes
    // Background refreshes keep the current view (stale-while-revalidate) and
    // reuse recent add-on details; the explicit Refresh button reads everything.
    if (now - (this._lastDataFetch || 0) > 120000) {
      this._lastDataFetch = now;
      this._loadStorageData({ background: true });
    }
    // Throttle render to 30s — storage info is static
    if (now - (this._lastRenderTime || 0) < 30000) {
      return; // Skip render entirely — no need to re-render static storage info
    }
    this._lastRenderTime = now;
    this._render();
    } finally {
      this._syncEntry(); this._publishFullView(); this._syncDashboardPlacementV53();
      if (this._hass && !this._detached && this._variant() !== 'full') this._renderSmall();
    }
  }


  get _t() {
    const T = {
      pl: {
        title: 'Monitor Dysku',
        loading: 'Wczytywanie...',
        refresh: 'Odśwież',
        locale: 'pl-PL',
        sort: 'Sortuj:',
        size: 'Rozmiar',
        haConfig: 'Konfiguracja HA',
        staticFiles: 'Pliki statyczne (karty, zasoby)',
        customIntegrations: 'Niestandardowe integracje',
        haInternal: 'Wewn\u0119trzna baza HA',
        backups: 'Kopie zapasowe',
        addonData: 'Dane dodatk\u00F3w',
        sslCerts: 'Certyfikaty SSL',
        mediaFiles: 'Pliki multimedialne',
        sharedFolder: 'Wsp\u00F3\u0142dzielone',
        recorderDatabase: 'Baza danych Recorder',
        supervisorAccessRequired: 'Wymagane uprawnienia administratora',
        supervisorAccessRequiredDesc: 'Zaloguj się na konto administratora, aby wyświetlić informacje o dysku, dodatkach i kopiach zapasowych.',
        requiresSupervisor: 'Wymaga Home Assistant OS / Supervised',
        requiresSupervisorDesc: 'Storage Monitor wymaga Supervisor API do odczytu informacji o dysku, dodatkach i kopiach zapasowych. Zainstaluj HA OS lub HA Supervised.',
        addons: 'Dodatki',
        addon: 'Dodatek',
        version: 'Wersja',
        integrations: 'Integracje',
        estStorage: 'Szacowany rozmiar',
        integration: 'Integracja',
        source: '\u0179r\u00F3d\u0142o',
        and: 'i',
        more: 'wi\u0119cej',
        noDataAvailable: 'Brak dost\u0119pu do danych',
        name: 'Nazwa',
        dataLimited: 'Dane ograniczone do dost\u0119pnego API',
        disk: 'Dysk:',
        description: 'Opis',
      },
      en: {
        title: 'Storage Monitor',
        loading: 'Loading...',
        refresh: 'Refresh',
        locale: 'en-US',
        sort: 'Sort:',
        size: 'Size',
        haConfig: 'HA Configuration',
        staticFiles: 'Static files (cards, resources)',
        customIntegrations: 'Custom integrations',
        haInternal: 'HA Internal storage',
        backups: 'Backups',
        addonData: 'Add-on data',
        sslCerts: 'SSL certificates',
        mediaFiles: 'Media files',
        sharedFolder: 'Shared folder',
        recorderDatabase: 'Recorder database',
        supervisorAccessRequired: 'Administrator access required',
        supervisorAccessRequiredDesc: 'Sign in with an administrator account to view disk, add-on and backup information.',
        requiresSupervisor: 'Requires Home Assistant OS / Supervised',
        requiresSupervisorDesc: 'Storage Monitor requires the Supervisor API to read disk, add-on, and backup information. Install HA OS or HA Supervised.',
        addons: 'Add-ons',
        addon: 'Add-on',
        version: 'Version',
        integrations: 'Integrations',
        estStorage: 'Est. storage',
        integration: 'Integration',
        source: 'Source',
        and: 'and',
        more: 'more',
        noDataAvailable: 'No data available',
        name: 'Name',
        dataLimited: 'Data limited to available API',
        disk: 'Disk:',
        description: 'Description',
      },
    };
    return T[this._lang] || T.en;
  }

  setConfig(config) {
    config = config || {};
    const layout = SMON_L.normalizeCardLayoutConfig(config, SMON_LAYOUT);
    const previousVariant = this._variant(), previousDefault = this._config.default_tab;
    this._raw = config; this._layout = layout;
    this._config = {title: 'Storage Monitor', ...config};
    this._syncTrendContext();
    if (!this._configured || previousDefault !== config.default_tab) this._restoreTabState();
    this._configured = true;
    if (previousVariant !== this._variant()) this._closeFullView();
    if (this._hass) {
      if (this._syncStorageContext()) this._loadStorageData();
      this._render(); this._doUpdateContent(); this._publishFullView(); this._syncDashboardPlacementV53();
    }
  }

  // button / tile / compact, or 'full' (also for no or an unknown 5.3 variant).
  _variant() {
    return SMON_SMALL.includes(this._layout?.variant) ? this._layout.variant : 'full';
  }

  _isAdmin() { return this._hass?.user?.is_admin === true && this._hass.user.is_active !== false; }

  _initStorageHistory() {
    this._trendDays = 7;
    this._trendView = 'chart';
    this._categoryView = 'chart';
    this._trendState = 'not_checked';
    this._trendResult = null;
    this._trendSelected = null;
    this._trendPage = 0;
    this._trendStale = false;
    this._trendEpoch = 0;
    this._trendWire = null;
    this._trendDeadlineMs = 15000;
    this._trendConnection = null;
    this._trendListenersBound = false;
    this._trendBrowserBound = false;
    this._trendReady = false;
    this._trendOnline = navigator.onLine !== false;
    this._trendReadyHandler = () => {
      this._storageDisconnectedConnection = null;
      this._trendReady = this._hass?.connection?.connected === true;
      this._asked = 0;
      this._cancelStorageHistory('not_checked', false);
      this._paintTrend();
    };
    this._trendDisconnectHandler = () => {
      this._storageDisconnectedConnection = this._hass?.connection;
      this._trendReady = false;
      this._cancelStorageHistory('offline', false);
      this._invalidateStorageRead();
      this._paintTrend();
    };
    this._trendOnlineHandler = () => {
      this._trendOnline = true;
      this._asked = 0;
      this._cancelStorageHistory('not_checked', false);
      this._paintTrend();
    };
    this._trendOfflineHandler = () => {
      this._trendOnline = false;
      this._cancelStorageHistory('offline', false);
      this._invalidateStorageRead();
      this._paintTrend();
    };
  }

  // Card-only install without the Supervisor's measurements: only the
  // integration (or an explicitly selected sensor pair) can measure here.
  _needsIntegration() {
    return smonCardOnly(this._hass) && !this._hasCapacitySelection() && this._config.data_source !== 'native' &&
      typeof this._config.backend_source !== 'string';
  }

  _usesNativeStorage() {
    if (this._config.data_source === 'legacy') return false;
    if (this._config.data_source === 'native') return true;
    // HA OS auto: see _readMeasured.
    const components = this._hass?.config?.components || [];
    return typeof this._config.backend_source === 'string' ||
      (!this._hasCapacitySelection() && components.includes('ha_storage_monitor') && !components.includes('hassio'));
  }

  _trendNative() { return this._usesNativeStorage() || Boolean(this._nativeStatus); }

  _readMeasured() {
    const hass = this._hass, epoch = this._storageEpoch || 0;
    if (this._measuredFor === epoch || this._variant() !== 'full' || !this._isAdmin() || this._usesNativeStorage() || this._config.data_source === 'legacy' ||
        this._hasCapacitySelection() || !hass.config?.components?.includes('ha_storage_monitor')) return;
    this._measuredFor = epoch;
    Promise.resolve().then(() => (this._storageEpoch || 0) === epoch && hass.callWS({type: 'ha_storage_monitor/status'})).then(raw => {
      smonLearnClock(hass, raw?.read_at);
      const status = _StorageBackend.validateStatus(raw, {nowMs: this._now()});
      return {...status, own: status.sources.find(item => item.source.label === hass.config.config_dir)?.source.source_uuid};
    }).catch(() => null).then(status => {
      if ((this._storageEpoch || 0) !== epoch) return;
      this._nativeStatus = status; this._nativeError = null;
      this._syncTrendContext(); this._doUpdateContent();
    });
  }

  _now() { return smonNow(this._hass); }

  _backendMissing() { return ['not_loaded', 'integration_required'].includes(this._nativeError); }

  // The integration's entities are live but its last answer was "not loaded"
  // (it was being added or enabled): read again at once, then ever more rarely.
  _backAgain(live, now) {
    if (!live || !this._usesNativeStorage()) { this._backTries = 0; this._backAt = 0; return false; }
    // Only a successful read starts the counting again (_loadNativeStorageData).
    if (this._nativeReading() || !this._backendMissing() || now < (this._backAt || 0)) return false;
    this._backTries = (this._backTries || 0) + 1;
    const delay = Math.min(120000, 5000 * 2 ** (this._backTries - 1));
    this._backAt = now + delay; this._wakeAfter(delay);
    return true;
  }

  // Home Assistant may be quiet, so the next try does not wait for its next change.
  _wakeAfter(delay) {
    clearTimeout(this._wakeTimer);
    this._wakeTimer = setTimeout(() => {
      if (this.isConnected && !this._detached && this._hass && (this._backendMissing() || this._entry?.failures)) this.hass = this._hass;
    }, delay + 50);
  }

  // Why the integration gives nothing here: 'starting', 'disabled', 'absent',
  // 'not_loaded'; for a household member also 'asking' (the first question is on
  // its way), 'offline' and 'unanswered';
  // or null. Then no control that needs the integration can work.
  _integrationState() {
    const hass = this._hass, admin = this._isAdmin(), none = smonEntitiesState(hass) === 'none';
    if (!hass || (admin && !this._storageOnline())) return null;
    const broken = admin ? this._usesNativeStorage() && (this._backendMissing() || smonNotLoaded(hass)) : smonNotLoaded(hass);
    const bare = admin ? !!this._storageData?.noSupervisor && this._needsIntegration() : none;
    if (!broken && !bare) return null;
    if (smonStarting(hass)) return 'starting';
    const entry = this._sourceCard ? this._sourceCard._entry : this._entry;
    const known = none && entry?.connection === hass.connection && entry?.userId === hass.user?.id ? entry : null;
    if (known?.value === 'disabled' || known?.value === 'not_loaded') return known.value;
    if (known?.value === 'absent') return admin && !broken ? null : 'absent';
    if (broken) return 'not_loaded';
    // A household member's card does not say "not set up" before Home Assistant has answered.
    if (admin || known?.value) return null;
    if (!this._storageOnline()) return 'offline';
    // Still unanswered after a failed try: without the integration among the components it is not running here.
    if (known?.failures) return smonCardOnly(hass) && !hass.config.components.includes('hassio') ? 'not_loaded' : 'unanswered';
    return hass.connection && typeof hass.callWS === 'function' && hass.user && hass.user.is_active !== false ? 'asking' : null;
  }

  // A disabled integration has no entities after a restart, exactly like one that
  // was never set up, so its entry is asked for; every user may read that list.
  _syncEntry() {
    const hass = this._hass;
    if (this._sourceCard || this._detached || !this.isConnected || !hass) return;
    if (smonEntitiesState(hass) !== 'none') { this._entry = null; return; }
    if (smonStarting(hass) || hass.connection?.connected !== true || typeof hass.callWS !== 'function' || !hass.user || hass.user.is_active === false) return;
    if (this._isAdmin() && !(this._usesNativeStorage() && this._backendMissing()) && !(this._storageData?.noSupervisor && this._needsIntegration())) return;
    if (this._entry?.connection !== hass.connection || this._entry.userId !== hass.user.id) {
      this._entry = {connection: hass.connection, userId: hass.user.id, value: null, failures: 0, next: 0, wire: null};
    }
    const entry = this._entry;
    if (entry.wire || Date.now() < entry.next) return;
    let timer;
    const deadline = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('entry_timeout')), 10000); });
    entry.wire = Promise.race([Promise.resolve().then(() => hass.callWS({type: 'config_entries/get', domain: SMON_DOMAIN})), deadline]).then(list => {
      if (!Array.isArray(list)) throw new Error('invalid_entries');
      const own = list.filter(item => item?.domain === SMON_DOMAIN && item.source !== 'ignore');
      entry.value = !own.length ? 'absent' : own.every(item => item.disabled_by) ? 'disabled' : own.some(item => item.state === 'loaded') ? 'loaded' : 'not_loaded';
      entry.failures = 0; entry.next = Date.now() + 120000;
    }).catch(() => {
      // Not known: the card stays as it was and asks again, ever more rarely.
      const delay = Math.min(120000, 5000 * 2 ** entry.failures++);
      entry.next = Date.now() + delay;
      if (this._entry === entry) this._wakeAfter(delay);
    }).finally(() => {
      clearTimeout(timer); entry.wire = null;
      if (this._entry === entry && this.isConnected && !this._detached) this._doUpdateContent();
    });
  }

  // The full card in a small card's window reads the Integration itself when
  // the small card stays on the Supervisor read (automatic mode on HA OS).
  _readsOwnStorage() {
    return Boolean(this._sourceCard) && this._usesNativeStorage() && !this._sourceCard._usesNativeStorage();
  }

  _nativeEntryId() {
    return this._replacedEntryId() || this._config.backend_entry_id || this._nativeStatus?.entryId || undefined;
  }

  // The entry found in place of the one in the card's settings (smonAskBackend).
  _replacedEntryId() {
    const configured = this._config.backend_entry_id;
    return configured && this._replacedEntry?.configured === configured ? this._replacedEntry.entryId : undefined;
  }

  _nativeSourceChoice() {
    const choice = this._nativeSourceUuid || this._config.backend_source || this._nativeStatus?.own;
    return choice && choice !== 'auto' ? choice : undefined;
  }

  _nativeItem() {
    if (!this._nativeStatus) return null;
    try { return _StorageBackend.selectSource(this._nativeStatus, {sourceUuid: this._nativeSourceChoice()}); }
    catch (_) { return null; }
  }

  _nativeReason() {
    let reason = this._nativeError || this._nativeItem()?.error;
    const measured = this._nativeItem()?.current?.measured_at;
    if (!reason && Number.isFinite(measured) && (measured * 1000 > this._now() + SMON_CLOCK_SKEW_MS || this._now() - measured * 1000 > 3600000)) reason = 'stale';
    if (reason === 'source_selection_required') return this._label('Choose the filesystem to display.', 'Wybierz system plików do wyświetlenia.');
    if (reason === 'selected_source_missing') return this._label('The selected filesystem is unavailable. Choose a source explicitly.', 'Wybrany system plików jest niedostępny. Wybierz źródło ponownie.');
    if (reason === 'not_loaded' || SMON_BACKEND_ERRORS[reason]) return smonBackendErrorText(this._hass, reason, this._lang === 'pl');
    if (reason === 'integration_required') return this._label('Home Assistant does not answer for Storage Monitor. Install the integration, then add or enable it in Settings → Devices & services.', 'Home Assistant nie odpowiada na zapytania Storage Monitora. Zainstaluj integrację, a potem dodaj ją lub włącz w menu Ustawienia → Urządzenia oraz usługi.');
    if (reason === 'stale') return this._label('The latest filesystem measurement is too old. Refresh to check the source.', 'Ostatni pomiar systemu plików jest zbyt stary. Odśwież, aby sprawdzić źródło.');
    if (reason === 'access_denied') return this._label('Home Assistant denied access. An active administrator is required.', 'Home Assistant odmówił dostępu. Wymagany jest aktywny administrator.');
    if (reason === 'timeout') return this._label('The read timed out. Refresh to try again.', 'Przekroczono czas odczytu. Odśwież, aby spróbować ponownie.');
    if (reason) return this._label('The filesystem measurement is unavailable. Refresh to check again.', 'Pomiar systemu plików jest niedostępny. Odśwież, aby sprawdzić ponownie.');
    const auto = !this._usesNativeStorage();
    return (auto ? this._label('History and forecast come from Storage Monitor measurements. The other tabs use the Supervisor.', 'Historia i prognoza pochodzą z pomiarów Storage Monitor. Pozostałe zakładki korzystają z Supervisora.') :
      this._label('Storage Monitor measurements · filesystems visible to the HA process. Category sizes are not measured.', 'Pomiary Storage Monitor · systemy plików widoczne dla procesu HA. Rozmiary kategorii nie są mierzone.')) +
      this._nativeSampleAge(measured, auto);
  }

  // 5.4.6: the Integration samples each filesystem every 30 minutes; Refresh
  // reads the latest sample and does not measure again. Say how old the shown
  // value is and when the next one is due, so an unchanged value is expected.
  _nativeSampleAge(measured, auto) {
    if (!Number.isFinite(measured)) return '';
    const now = this._now(), at = measured * 1000, next = at + SMON_SAMPLE_MS;
    const minutes = Math.max(0, Math.floor((now - at) / 60000)), clock = time => this._formatUi().clock(time);
    const age = minutes < 1 ? this._label('less than a minute ago', 'sprzed mniej niż minuty')
      : this._label(minutes + ' min ago', 'sprzed ' + minutes + ' min');
    const read = ' ' + this._label('Measurement from ', 'Pomiar ') + age + ' (' + clock(at) + '). ';
    // Refresh also reads the Supervisor: age only.
    return auto ? read : read +
      this._label('Refresh reads the latest measurement; a new one is taken every 30 minutes, ',
        'Odśwież odczytuje ostatni pomiar; nowy powstaje co 30 minut, ') +
      (next > now ? this._label('next around ', 'następny około ') + clock(next) + '.'
        : this._label('the next one at the next 30-minute check.', 'następny przy najbliższym sprawdzeniu co 30 minut.'));
  }

  _nativeForecastHtml(details = false) {
    if (!this._trendNative() || this._hass?.user?.is_admin !== true || !this._storageOnline()) return '';
    const item = this._nativeItem();
    let result = null;
    try { if (item) result = _StorageBackend.forecastView(item, {nowMs: this._now()}); } catch (_) {}
    if (!result || result.fullInDays === null) {
      const reason = result?.reason;
      // The status above already says what is wrong with the disk and what to do.
      if (['source_replaced', 'source_unavailable'].includes(item?.error)) return '';
      // 5.4.6: the same words as the household view: since when, when the first
      // estimate can come, and whether anything needs to be done.
      const start = result?.raw?.window?.start;
      const message = smonExplainUnknown(this._hass, 'full_in_days', {state: 'unknown',
        attributes: {reason: reason || 'no_samples', collecting_since: Number.isFinite(start) ? start : null}}, this._now()).why;
      return '<span data-native-forecast>' + this._label('Fill forecast: unknown', 'Prognoza zapełnienia: nieznana') +
        (details ? ' · ' + _esc(message) : '') + '</span>';
    }
    const format = this._formatUi();
    // Rounded down: 29.97 days (below the 30-day limit) never reads 30.
    const shownDays = smonRoundDown(result.fullInDays);
    const value = result.fullInDays > 0 && result.fullInDays < 0.1 ?
      '< ' + format.number(0.1, {minimumFractionDigits: 1, maximumFractionDigits: 1}) :
      format.number(shownDays, {maximumFractionDigits: 1});
    const label = '<span data-native-forecast>' + this._label('Estimated time to fill: ', 'Szacowany czas do zapełnienia: ') +
      _esc(value) + ' ' + this._days(result.fullInDays < 0.1 ? 0.1 : shownDays) + ' · ' + this._label('limited estimate', 'szacunek z ograniczeniami') + '</span>';
    if (!details) return label;
    const raw = result.raw, coverage = raw.coverage;
    return label + '<details data-storage-details="forecast"><summary>' + this._label('Forecast details', 'Szczegóły prognozy') +
      '</summary><p>' + this._label('Observed samples: ', 'Zaobserwowane próbki: ') + _esc(format.number(result.sampleCount)) +
      ' · ' + this._label('observed window: ', 'zaobserwowane okno: ') +
      _esc(format.number(raw.window.observed_seconds / 86400, {maximumFractionDigits: 1})) + ' ' + this._days(Math.round(raw.window.observed_seconds / 8640) / 10) + '</p><p>' +
      this._label('Observed scheduled checks: ', 'Zaobserwowane planowe odczyty: ') +
      _esc(format.number(coverage.successful_slots)) + ' / ' + _esc(format.number(coverage.expected_slots)) + '</p><p>' +
      this._label('Measured growth: ', 'Zmierzony przyrost: ') + _esc(this._trendValue({bytes: result.growthBytesPerDay})) +
      ' / ' + this._label('day', 'dzień') + '</p><p>' +
      this._label('Linear estimate from available free space. Future usage can change; observation coverage does not prove constant usage between samples.',
        'Liniowy szacunek z dostępnego wolnego miejsca. Przyszłe użycie może się zmienić; pokrycie odczytów nie potwierdza stałego użycia pomiędzy próbkami.') +
      '</p>' + this._timeMarkup(result.measuredAt) + '</details>';
  }

  _syncNativeSurface() {
    const root = this.shadowRoot, target = root.querySelector('.card');
    let surface = root.querySelector('[data-storage-native-surface]');
    if (!target || !(this._usesNativeStorage() || this._activeTab === 'trend' && this._trendNative()) || !this._storageOnline() || this._variant() !== 'full' ||
        this._hass?.user?.is_admin !== true || this._hass.user.is_active === false || this._integrationState()) { surface?.remove(); return; }
    if (!surface) {
      surface = this.ownerDocument.createElement('section');
      surface.dataset.storageNativeSurface = '';
    }
    const anchor = this._usesNativeStorage() ? root.querySelector('.card-header').nextSibling : root.getElementById('content');
    if (anchor !== surface && surface.nextSibling !== anchor) target.insertBefore(surface, anchor);
    const sources = this._nativeStatus?.sources || [], item = this._nativeItem();
    const selected = item?.source.source_uuid || this._nativeSourceChoice() || '';
    const html = '<p role="status">' + _esc(this._nativeReason()) + '</p>' +
      (sources.length ? '<label>' + this._label('Filesystem', 'System plików') +
        '<select data-storage-native-source style="min-height:44px;max-width:100%">' +
        '<option value="" ' + (!selected ? 'selected' : '') + '>' + this._label('Choose a filesystem', 'Wybierz system plików') + '</option>' +
        sources.map(row => '<option value="' + _esc(row.source.source_uuid) + '" ' +
          (row.source.source_uuid === selected ? 'selected' : '') + '>' + _esc(row.source.label) + '</option>').join('') +
        '</select></label>' : '') + (item ? '<div>' + this._nativeForecastHtml(true) + '</div>' : '');
    if (surface._nativeHtml === html) return;
    const focused = surface.contains(root.activeElement);
    const detailsOpen = surface.querySelector('details')?.open;
    surface.innerHTML = html; surface._nativeHtml = html;
    if (detailsOpen && surface.querySelector('details')) surface.querySelector('details').open = true;
    const picker = surface.querySelector('[data-storage-native-source]');
    picker?.addEventListener('change', () => {
      const owner = this._readsOwnStorage() ? this : this._sourceCard || this;
      if (!picker.value || owner._hass?.user?.is_admin !== true || !owner._storageOnline()) return;
      owner._nativeSourceUuid = picker.value;
      owner._storageData = null;
      owner._storageEpoch = (owner._storageEpoch || 0) + 1;
      owner._cancelStorageHistory();
      owner._storageContext = owner._storageContextKey();
      owner._syncTrendContext();
      owner._loadStorageData();
    });
    if (focused) picker?.focus({preventScroll: true});
  }

  // The read in progress. One that timed out, or belongs to an earlier
  // connection or choice, may never end: it holds nothing up and its answer is ignored.
  _nativeReading() { return this._nativeWireEpoch === this._storageEpoch ? this._nativeWire || null : null; }

  _loadNativeStorageData({ background = false } = {}) {
    if (this._nativeReading()) return this._nativeWire;
    const hass = this._hass, connection = hass?.connection, userId = hass?.user?.id;
    if (!this.isConnected || this._detached || hass?.user?.is_admin !== true || hass.user.is_active === false || !this._storageOnline()) return Promise.resolve();
    let key = this._storageContextKey();
    const epoch = this._storageEpoch = (this._storageEpoch || 0) + 1;
    const current = () => this.isConnected && !this._detached && this._storageEpoch === epoch &&
      this._hass?.connection === connection && this._hass?.user?.id === userId && this._hass.user.is_admin === true &&
      this._hass.user.is_active !== false && this._storageOnline() && this._storageContextKey() === key;
    // Same stale-while-revalidate rule as the Supervisor read: the spinner only
    // appears before the first view, and the periodic refresh keeps the result.
    // A repeated read after an error leaves that error on screen until it is answered.
    const keepView = this._storageData != null || (background && this._nativeError != null);
    this._loading = !keepView;
    if (!background || !keepView) this._storageResult = 'not_checked';
    if (!keepView) this._nativeError = null;
    const timer = setTimeout(() => {
      if (!current()) return;
      this._storageEpoch++; this._nativeStatus = null; this._storageData = null;
      this._nativeError = 'timeout'; this._storageResult = 'error'; this._loading = false;
      this._doUpdateContent();
    }, this._trendDeadlineMs);
    const pending = Promise.resolve().then(async () => {
      if (!current()) return;
      const {raw, entryId: entry} = await smonAskBackend(hass, message => {
        if (!current()) throw new Error('storage_read_superseded');
        return Promise.resolve(hass.callWS(message));
      }, 'ha_storage_monitor/status', this._nativeEntryId());
      if (!current()) return;
      smonLearnClock(this._hass, raw?.read_at);
      const checked = _StorageBackend.validateStatus(raw, {entryId: entry, nowMs: this._now()});
      if (!checked.entryId) throw new Error('missing_backend_entry_identity');
      const configured = this._config.backend_entry_id;
      this._replacedEntry = configured && entry !== configured ? {configured, entryId: entry} : null;
      this._nativeStatus = checked;
      this._backTries = 0; this._backAt = 0;
      let item = null, selectionError = null;
      try { item = _StorageBackend.selectSource(checked, {sourceUuid: this._nativeSourceChoice()}); }
      catch (error) { selectionError = error.message.split(':').at(-1); }
      this._nativeError = selectionError;
      this._storageData = item ? {..._StorageBackend.capacitySnapshot(item, {readAt: checked.readAt}),
        forecastView: _StorageBackend.forecastView(item, {nowMs: this._now()})} : null;
      this._storageResult = Number.isFinite(this._storageData?.diskTotal) ? 'partial' : 'no_data';
      // Binding metadata became known in this response. Rebind the cache key
      // synchronously; a later HA update must not invalidate this same response.
      this._storageContext = key = this._storageContextKey();
      this._syncTrendContext();
    }).catch(error => {
      if (!current()) return;
      this._nativeStatus = null; this._storageData = null;
      this._nativeError = error?.code === 'unknown_command' ? 'integration_required' :
        error?.code === 'unauthorized' ? 'access_denied' : smonBackendErrorKey(error) || 'error';
      this._storageResult = 'error';
      this._storageContext = key = this._storageContextKey();
      // The wake-up may have come while this answer was on its way.
      // Without a try before it (after a reconnection) the first one comes in 5 s.
      if (this._backendMissing()) this._wakeAfter(this._backAt ? Math.max(0, this._backAt - Date.now()) : 5000);
    }).finally(() => {
      clearTimeout(timer);
      if (this._nativeWire !== pending) return;
      this._nativeWire = null;
      if (current()) { this._loading = false; this._updateContent(); this._doUpdateContent(); }
    });
    this._nativeWire = pending; this._nativeWireEpoch = epoch;
    return pending;
  }

  _loadNativeStorageHistory() {
    if (this._trendWire) return this._trendWire;
    this._syncTrendContext();
    const unsupported = this._trendSupportState();
    if (unsupported) { this._cancelStorageHistory(unsupported); this._paintTrend(); return Promise.resolve(); }
    const item = this._nativeItem(), sourceUuid = item.source.source_uuid, bindingRevision = item.source.binding_revision;
    const hass = this._hass, connection = hass.connection, key = this._trendContextKey();
    const sourceKey = this._trendConfig().sourceKey, epoch = ++this._trendEpoch;
    const entryId = this._nativeEntryId(), days = this._trendDays === 30 ? 30 : 7;
    const current = () => this.isConnected && !this._detached && this._hass?.connection === connection &&
      this._hass?.user?.id === hass.user.id && this._hass.user.is_admin === true && this._hass.user.is_active !== false &&
      this._storageOnline() && this._trendEpoch === epoch && this._trendContextKey() === key;
    this._trendState = 'loading'; this._trendStale = Boolean(this._trendResult); this._trendErrorKey = null;
    const timer = setTimeout(() => this._endStorageHistory(pending, current()), this._trendDeadlineMs);
    const pending = Promise.resolve().then(async () => {
      let complete = null, offset = 0, queries = 0;
      const rows = [];
      do {
        if (!current()) return;
        const raw = await hass.callWS({type: 'ha_storage_monitor/history', entry_id: entryId,
          source_uuid: sourceUuid, binding_revision: bindingRevision, days, offset, limit: 2400});
        if (!current()) return;
        // Validate every page before merging. The producer only appends/prunes;
        // identical endpoints/count/revision prove a stable immutable row set.
        _StorageBackend.projectHistory(raw, {entryId, sourceUuid, bindingRevision, sourceKey});
        if (raw.entry_id !== entryId || raw.binding_revision !== bindingRevision || raw.page_offset !== offset) throw new Error('history_identity_changed');
        if (!complete) complete = raw;
        else if (JSON.stringify([raw.observed_window, raw.total_rows, raw.last_success, raw.segments, raw.coverage]) !==
          JSON.stringify([complete.observed_window, complete.total_rows, complete.last_success, complete.segments, complete.coverage])) throw new Error('history_snapshot_changed');
        rows.push(...raw.rows); queries++;
        if (rows.length > 4096 || queries > 3 || raw.next_offset !== null && raw.next_offset <= offset) throw new Error('history_limit');
        offset = raw.next_offset;
      } while (offset !== null);
      if (!current()) return;
      const projection = _StorageBackend.projectHistory({...complete, rows, page_offset: 0,
        total_rows: rows.length, next_offset: null}, {entryId, sourceUuid, bindingRevision, sourceKey});
      this._trendResult = Object.freeze({...projection, queries, completedUntil: projection.end});
      this._trendState = !projection.rows.length ? 'no_data' : projection.capped ? 'partial' : 'loaded';
      this._trendSelected = projection.rows.length ? 0 : null; this._trendPage = 0; this._trendStale = false;
    }).catch(error => {
      if (!current()) return;
      this._trendErrorKey = smonBackendErrorKey(error);
      this._cancelStorageHistory(error?.code === 'unauthorized' ? 'access_denied' :
        error?.code === 'unknown_command' ? 'unsupported' : 'error', error?.code === 'unauthorized');
      if (this._trendErrorKey === 'not_loaded') { this._nativeError = 'not_loaded'; this._doUpdateContent(); }
    }).finally(() => {
      clearTimeout(timer);
      if (this._trendWire !== pending) return;
      this._trendWire = null;
      if (this.isConnected) this._paintTrend();
    });
    this._trendWire = pending; this._paintTrend(); return pending;
  }

  _trendConfig(native = this._trendNative()) {
    if (native) {
      const item = this._nativeItem(), source = item?.source;
      return {entityIds: [], scope: source?.label || this._label('HA process filesystem', 'System plików procesu HA'),
        valid: Boolean(source), sourceKey: JSON.stringify(['native', this._nativeEntryId(),
          source?.source_uuid || this._nativeSourceChoice(), source?.binding_revision])};
    }
    const c = this._config.measured_history || {};
    const entityIds = [c.used_entity, c.total_entity];
    const scope = typeof c.scope === 'string' ? c.scope.trim() : '';
    const valid = !!scope && c.same_filesystem === true &&
      entityIds.every(id => typeof id === 'string' && /^sensor\.[a-z0-9_]+$/.test(id)) && entityIds[0] !== entityIds[1] &&
      entityIds.every(id => {
        const state = this._hass?.states?.[id];
        return state?.attributes?.device_class === 'data_size' &&
          Object.hasOwn(STORAGE_HISTORY_UNITS, state.attributes.unit_of_measurement || '');
      });
    const sourceMetadata = entityIds.map(id => _storageSourceIdentity(this._hass?.states?.[id]?.attributes));
    return {entityIds, scope, valid, sourceKey: JSON.stringify([entityIds, scope, c.same_filesystem === true, sourceMetadata])};
  }

  _trendContextKey() {
    const hass = this._hass, c = this._trendConfig();
    return JSON.stringify([this._storageContextKey(), c.sourceKey, c.entityIds, c.scope, c.valid, this._config.measured_history?.same_filesystem,
      this._trendDays, hass?.user?.id, hass?.user?.is_admin === true, hass?.user?.is_active !== false,
      Array.isArray(hass?.user?.group_ids) ? [...hass.user.group_ids].sort() : [], hass?.config?.version,
      hass?.config?.components, c.entityIds.map(id => [hass?.states?.[id]?.attributes?.device_class,
        hass?.states?.[id]?.attributes?.unit_of_measurement])]);
  }

  _cancelStorageHistory(state = 'not_checked', clear = true) {
    this._trendEpoch++;
    if (state === 'offline') this._trendWire = null; // its answer cannot come any more
    this._trendState = state;
    if (clear) {
      this._trendResult = null;
      this._trendSelected = null;
      this._trendPage = 0;
      this._trendStale = false;
    } else this._trendStale = Boolean(this._trendResult);
    // Cancelling does not cancel HA's callWS. The wire stays occupied until the
    // answer, the deadline or a lost connection; no overlapping requests, no retries.
  }

  // The deadline: a request that may never end no longer holds up the next one.
  _endStorageHistory(pending, current) {
    if (this._trendWire !== pending) return;
    this._trendWire = null;
    if (current) this._cancelStorageHistory('timeout', false);
    if (this.isConnected) this._paintTrend();
  }

  _bindTrendConnection() {
    const connection = this._hass?.connection || null;
    if (connection !== this._trendConnection) {
      if (this._trendConnection?.removeEventListener) {
        this._trendConnection.removeEventListener('ready', this._trendReadyHandler);
        this._trendConnection.removeEventListener('disconnected', this._trendDisconnectHandler);
      }
      if (this._trendConnection) { this._cancelStorageHistory(); this._trendWire = null; }
      this._trendListenersBound = false; this._asked = 0;
      this._trendConnection = connection;
      this._trendReady = connection?.connected === true;
    }
    // Separate connection identity from binding state: hass may predate mount.
    if (this.isConnected && connection?.addEventListener && !this._trendListenersBound) {
      connection.addEventListener('ready', this._trendReadyHandler);
      connection.addEventListener('disconnected', this._trendDisconnectHandler);
      this._trendListenersBound = true;
    }
    if (this.isConnected && !this._trendBrowserBound) {
      this._trendOnline = navigator.onLine !== false;
      window.addEventListener('online', this._trendOnlineHandler);
      window.addEventListener('offline', this._trendOfflineHandler);
      this._trendBrowserBound = true;
    }
  }

  _syncTrendContext() {
    const previous = this._trendEpoch;
    this._bindTrendConnection();
    const key = this._trendContextKey();
    if ((this._trendContext !== undefined && this._trendContext !== key) ||
        (this._trendCallWS !== undefined && this._trendCallWS !== this._hass?.callWS && !this._trendNative())) this._cancelStorageHistory();
    if (this._hass?.connection?.connected !== true && this._trendReady) {
      this._trendReady = false;
      this._cancelStorageHistory('offline', false);
    }
    this._trendCallWS = this._hass?.callWS;
    this._trendContext = key;
    if (previous !== this._trendEpoch) this._paintTrend();
  }

  _trendSupportState() {
    const hass = this._hass;
    if (hass?.user?.is_admin !== true || hass.user.is_active === false || !hass.user.id) return 'denied';
    if (!this.isConnected || this._detached || !this._trendOnline || navigator.onLine === false ||
        hass.connection?.connected !== true || !this._trendReady) return 'offline';
    if (this._trendNative()) return this._trendConfig().valid ? null : 'setup';
    const v = /^(\d{4})\.(\d{1,2})\.(\d+)(?:(b|rc)\d+)?$/.exec(hass.config?.version || '');
    const version = v ? +v[1] * 10000 + +v[2] * 100 + +v[3] : 0;
    if (!v || +v[2] < 1 || +v[2] > 12 || (version < 20240100 || version === 20240100 && v[4]) || typeof hass.callWS !== 'function' ||
        !Array.isArray(hass.config?.components) || !hass.config.components.includes('history') ||
        !hass.config.components.includes('recorder')) return 'unsupported';
    return this._trendConfig().valid ? null : 'setup';
  }

  _trendProject(raw, {start, end, entityIds, sourceKey = this._trendConfig().sourceKey}) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('invalid_history_shape');
    const rows = [], missing = [], seen = new Set();
    let invalid = 0, inspected = 0, capped = false, orderIssues = 0;
    // Recorder lu is last_updated, not evidence of measurements between writes.
    // Retain metadata changes conservatively; presentation-only attributes do not identify a disk.
    const identity = _storageSourceIdentity;
    for (let index = 0; index < entityIds.length; index++) {
      const entityId = entityIds[index];
      if (Object.hasOwn(raw, entityId) && !Array.isArray(raw[entityId])) throw new Error('invalid_history_shape');
      const states = raw[entityId] || [];
      if (!states.length) { missing.push(entityId); continue; }
      if (inspected + states.length > 12000) { capped = true; break; }
      inspected += states.length;
      let previousTime = -Infinity, previous = null;
      const stream = [];
      for (const record of states) {
        if (typeof record?.lu !== 'number' || !Number.isFinite(record.lu) || !Number.isFinite(record.lu * 1000) ||
            record.lu * 1000 < start || record.lu * 1000 >= end || Math.abs(record.lu * 1000) > 8640000000000000) { invalid++; continue; }
        const time = Math.round(record.lu * 1000);
        if (time < start || time >= end) { invalid++; continue; }
        const attrs = record.a, unit = typeof attrs?.unit_of_measurement === 'string' ? attrs.unit_of_measurement : '';
        const state = typeof record.s === 'string' ? record.s : '';
        const bytes = _storageBytes(state, attrs), sourceIdentity = identity(attrs);
        const lastChangedSeconds = Object.hasOwn(record, 'lc') ? record.lc : record.lu;
        const invalidLastChanged = typeof lastChangedSeconds !== 'number' || !Number.isFinite(lastChangedSeconds) || lastChangedSeconds > record.lu;
        if (invalidLastChanged) invalid++;
        const attributeOnly = invalidLastChanged || lastChangedSeconds !== record.lu;
        const id = JSON.stringify([entityId, record.lu, lastChangedSeconds, state, unit, attrs?.device_class, sourceIdentity]);
        if (seen.has(id)) continue;
        seen.add(id);
        if (time < previousTime) orderIssues++;
        previousTime = time;
        if (bytes === null && !['unknown', 'unavailable'].includes(state)) invalid++;
        stream.push({id, entityId, sourceIdentity, sourceKey, time, recordedSeconds: record.lu,
          utc: new Date(time).toISOString(), kind: index === 0 ? 'used' : 'total', state, unit, bytes, lastChangedSeconds, attributeOnly});
      }
      stream.sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
      const times = new Map();
      for (const row of stream) times.set(row.time, (times.get(row.time) || 0) + 1);
      for (const row of stream) {
        row.ambiguous = times.get(row.time) > 1;
        row.capacityChanged = index === 1 && row.bytes !== null && previous?.bytes !== null &&
          previous?.bytes !== undefined && row.bytes !== previous.bytes;
        row.sourceChanged = !!previous && row.sourceIdentity !== previous.sourceIdentity;
        row.unitChanged = !!previous && row.unit !== previous.unit;
        row.breakBefore = row.bytes === null || row.attributeOnly || row.ambiguous || row.sourceChanged || row.unitChanged || row.capacityChanged;
        previous = row;
        if (rows.length >= 2400) { capped = true; continue; }
        rows.push(Object.freeze(row));
      }
    }
    rows.sort((a, b) => a.time - b.time || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id));
    // Physical measurement continuity remains unknown. The separate state-view
    // below holds recorded values only between real endpoints, never as samples.
    const series = ['used', 'total'].map(kind => {
      const points = rows.filter(row => row.kind === kind);
      const boundaries = [...new Set([start, ...points.map(row => row.time), end])].sort((a, b) => a - b);
      return Object.freeze({kind, segments: Object.freeze(points.filter(row => row.bytes !== null && !row.ambiguous && !row.attributeOnly)
        .map(row => Object.freeze({continuity: 'unknown', points: Object.freeze([row])}))),
        gaps: Object.freeze(boundaries.slice(1).map((to, i) => Object.freeze({from: boundaries[i], to, reason: 'unconfirmed_interval'})))});
    });
    const barriers = rows.filter(row => row.breakBefore).map(row => row.time);
    const recordedStateSeries = ['used', 'total'].map(kind => {
      const segments = [];
      let current = null;
      for (const row of rows.filter(row => row.kind === kind)) {
        if (invalid || orderIssues || row.bytes === null || row.ambiguous || row.attributeOnly) { current = null; continue; }
        const previous = current?.points.at(-1);
        if (!previous || row.breakBefore || barriers.some(t => t > previous.time && t <= row.time)) {
          current = {semantics: 'recorder_last_state', points: []}; segments.push(current);
        }
        current.points.push(row);
      }
      const gaps = [];
      let cursor = start;
      for (const segment of segments) {
        if (segment.points[0].time > cursor) gaps.push(Object.freeze({from: cursor, to: segment.points[0].time, reason: 'no_recorded_state'}));
        cursor = segment.points.at(-1).time;
        Object.freeze(segment.points); Object.freeze(segment);
      }
      if (end > cursor) gaps.push(Object.freeze({from: cursor, to: end, reason: 'no_recorded_state'}));
      return Object.freeze({kind, segments: Object.freeze(segments), gaps: Object.freeze(gaps)});
    });
    return Object.freeze({rows: Object.freeze(rows), entityIds: Object.freeze([...entityIds]), sourceKey,
      recordedStateSeries: Object.freeze(recordedStateSeries), recordedStateProducer: 'recorder',
      series: Object.freeze(series), missing: Object.freeze(missing), start, end, invalid, inspected, capped,
      orderIssues, coverage: 'unknown', retention: 'unknown', continuity: 'unknown'});
  }

  _trendComparison(r) {
    const unavailable = reason => ({available: false, reason, count: 0});
    if (!r || !r.rows.length) return unavailable('comparisonMissing');
    if (r.sourceKey !== this._trendConfig().sourceKey || !this._trendConfig().valid) return unavailable('comparisonSource');
    if (r.orderIssues || r.invalid) return unavailable('comparisonOrder');
    let run = [], signature = null;
    const groups = new Map();
    for (const row of r.rows) {
      if (!groups.has(row.time)) groups.set(row.time, []);
      groups.get(row.time).push(row);
    }
    for (const [time, group] of groups) {
      const used = group.filter(row => row.kind === 'used'), total = group.filter(row => row.kind === 'total');
      // No previous capacity is silently treated as a measurement at a new time.
      if (used.length !== 1 || total.length !== 1 || group.some(row => row.bytes === null || row.ambiguous || row.attributeOnly) ||
          used[0].recordedSeconds !== total[0].recordedSeconds ||
          total[0].bytes <= 0 || used[0].bytes > total[0].bytes) {
        run = []; signature = null; continue;
      }
      const u = used[0], t = total[0];
      const next = JSON.stringify([r.sourceKey, u.entityId, t.entityId, u.unit, t.unit,
        u.sourceIdentity, t.sourceIdentity, t.bytes]);
      if (next !== signature || (run.length && (time <= run.at(-1).time ||
          (r.recordedStateMaxGapMs && time - run.at(-1).time > r.recordedStateMaxGapMs))) ||
          group.some(row => row.sourceChanged || row.unitChanged || row.capacityChanged)) run = [];
      signature = next;
      run.push({time, used: u, total: t});
    }
    if (run.length < 3) return {...unavailable('comparisonMissing'), count: run.length};
    const first = run[0], last = run.at(-1);
    return Object.freeze({available: true, count: run.length, first, last,
      deltaBytes: last.used.bytes - first.used.bytes, capacityBytes: first.total.bytes,
      elapsedMs: last.time - first.time, coverage: 'unknown', period: 'available_fragment'});
  }

  _trendStepPath(segment, x, y) {
    // Renderer contract only. Recorder projection never asserts this evidence.
    // A future producer must prove every interval with source identity and validity.
    if (segment?.continuity !== 'confirmed_measurements' || !Array.isArray(segment.points) ||
        segment.points.length < 2 || !Array.isArray(segment.intervals) ||
        segment.intervals.length !== segment.points.length - 1) return '';
    const points = segment.points, first = points[0];
    if (!first.sourceKey || !Number.isFinite(first.capacityBytes) || first.capacityBytes <= 0) return '';
    if (points.some((row, index) => row.bytes === null || !Number.isFinite(row.bytes) || row.bytes < 0 || row.ambiguous || row.attributeOnly ||
        row.capacityBytes !== first.capacityBytes ||
        row.entityId !== first.entityId || row.kind !== first.kind || row.unit !== first.unit ||
        row.sourceKey !== first.sourceKey || row.sourceIdentity !== first.sourceIdentity ||
        (index > 0 && (row.time <= points[index - 1].time || row.breakBefore ||
          segment.intervals[index - 1]?.from !== points[index - 1].time ||
          segment.intervals[index - 1]?.to !== row.time ||
          segment.intervals[index - 1]?.confirmed !== true)))) return '';
    return 'M ' + x(first) + ' ' + y(first) + points.slice(1).map(row => ' H ' + x(row) + ' V ' + y(row)).join('');
  }

  _trendRecordedStatePath(segment, x, y, maximumGapMs) {
    // These connectors describe stored observations, not continuous disk usage.
    if (segment?.semantics !== 'last_recorded_state' || !Array.isArray(segment.points) ||
        segment.points.length < 2 || maximumGapMs !== 2700000) return '';
    const first = segment.points[0], points = segment.points;
    if (!first.backendSampleId || !first.backendSourceUuid || !first.sourceIdentity || !first.sourceKey ||
        !Number.isFinite(first.capacityBytes) || first.capacityBytes <= 0) return '';
    if (points.some((row, i) => !row.backendSampleId || row.backendSourceUuid !== first.backendSourceUuid ||
        row.sourceIdentity !== first.sourceIdentity || row.sourceKey !== first.sourceKey ||
        row.kind !== first.kind || row.unit !== 'B' || row.capacityBytes !== first.capacityBytes ||
        !Number.isFinite(row.time) || !Number.isFinite(row.bytes) || row.bytes < 0 || row.bytes > row.capacityBytes ||
        row.ambiguous || row.attributeOnly || (i > 0 && (row.breakBefore || row.time <= points[i - 1].time ||
          row.time - points[i - 1].time > maximumGapMs)))) return '';
    return 'M ' + x(first) + ' ' + y(first) + points.slice(1).map(row => ' H ' + x(row) + ' V ' + y(row)).join('');
  }

  _trendRecorderStatePath(segment, x, y) {
    if (segment?.semantics !== 'recorder_last_state' || !Array.isArray(segment.points) || segment.points.length < 2) return '';
    const first = segment.points[0];
    if (!first.entityId || !first.sourceKey) return '';
    if (segment.points.some((row, i) => row.entityId !== first.entityId || row.sourceKey !== first.sourceKey ||
        row.sourceIdentity !== first.sourceIdentity || row.unit !== first.unit || row.kind !== first.kind ||
        !Number.isFinite(row.time) || !Number.isFinite(row.bytes) || row.bytes < 0 || row.ambiguous || row.attributeOnly ||
        (i > 0 && (row.breakBefore || row.time <= segment.points[i - 1].time)))) return '';
    return 'M ' + x(first) + ' ' + y(first) + segment.points.slice(1).map(row => ' H ' + x(row) + ' V ' + y(row)).join('');
  }

  _loadStorageHistory() {
    if (this._trendNative()) return this._loadNativeStorageHistory();
    if (this._trendWire) return this._trendWire;
    this._syncTrendContext();
    const unsupported = this._trendSupportState();
    if (unsupported) {
      this._cancelStorageHistory(unsupported, unsupported !== 'offline');
      this._paintTrend();
      return Promise.resolve();
    }
    const hass = this._hass, connection = hass.connection, callWS = hass.callWS;
    const key = this._trendContextKey(), epoch = ++this._trendEpoch;
    const end = this._now(), start = end - (this._trendDays === 30 ? 30 : 7) * 86400000;
    const c = this._trendConfig();
    const entityIds = [...c.entityIds], scope = {start, end, entityIds, sourceKey: c.sourceKey};
    this._trendState = 'loading';
    this._trendStale = Boolean(this._trendResult);
    const current = () => this.isConnected && !this._detached && this._hass?.user?.is_admin === true && this._hass.user.is_active !== false &&
      this._hass?.connection === connection && this._hass?.callWS === callWS && connection.connected === true &&
      this._trendReady && this._trendOnline && navigator.onLine !== false &&
      this._trendEpoch === epoch && this._trendContextKey() === key;
    const timer = setTimeout(() => this._endStorageHistory(pending, current()), this._trendDeadlineMs);
    const pending = Promise.resolve().then(async () => {
      const merged = Object.fromEntries(entityIds.map(id => [id, []]));
      let count = 0, queries = 0, rejected = 0, capped = false, completedUntil = start;
      for (let cursor = start; cursor < end; cursor += 86400000) {
        if (!current()) return;
        const sliceEnd = Math.min(end, cursor + 86400000);
        const response = await callWS.call(hass, {type: 'history/history_during_period',
          start_time: new Date(cursor - 1).toISOString(), end_time: new Date(sliceEnd).toISOString(), entity_ids: entityIds,
          include_start_time_state: false, significant_changes_only: false, minimal_response: false, no_attributes: false});
        if (!current()) return;
        if (!response || typeof response !== 'object' || Array.isArray(response)) throw new Error('invalid_history_shape');
        queries++;
        for (const id of entityIds) {
          if (!Object.hasOwn(response, id)) continue;
          if (!Array.isArray(response[id])) throw new Error('invalid_history_shape');
          if (count + response[id].length > 12000) { capped = true; break; }
          count += response[id].length;
          for (const record of response[id]) {
            // Keep malformed dates for the projector's invalid count, never
            // permit valid out-of-slice dates (or unselected entity buckets).
            if (typeof record?.lu === 'number' && Number.isFinite(record.lu) &&
                (record.lu * 1000 < cursor || record.lu * 1000 >= sliceEnd)) { rejected++; continue; }
            merged[id].push(record);
          }
        }
        const projection = this._trendProject(merged, scope);
        completedUntil = sliceEnd;
        if (capped || projection.capped || projection.rows.length >= 2400) { capped = true; break; }
      }
      if (!current()) return;
      const projection = this._trendProject(merged, scope);
      this._trendResult = Object.freeze({...projection, invalid: projection.invalid + rejected,
        capped: projection.capped || capped, queries, completedUntil});
      this._trendState = !this._trendResult.rows.length && !this._trendResult.capped && !this._trendResult.invalid ? 'no_data' :
        this._trendResult.capped || this._trendResult.invalid || this._trendResult.orderIssues || this._trendResult.missing.length ||
        this._trendResult.rows.some(row => row.bytes === null) ? 'partial' : 'loaded';
      this._trendSelected = this._trendResult.rows.length ? 0 : null;
      this._trendPage = 0;
      this._trendStale = false;
    }).catch(error => {
      if (!current()) return;
      // Only documented/general code categories, never raw messages or stacks.
      const state = error?.code === 'unauthorized' ? 'access_denied' : error?.code === 'unknown_command' ? 'unsupported' : 'error';
      this._cancelStorageHistory(state, state === 'access_denied');
    }).finally(() => {
      clearTimeout(timer);
      if (this._trendWire !== pending) return;
      this._trendWire = null;
      if (this.isConnected) this._paintTrend();
    });
    this._trendWire = pending;
    this._paintTrend();
    return pending;
  }

  _formatUi() { return smonFormatFor(this._hass); }


  _trendDate(time, exact = false) {
    if (!Number.isFinite(time)) return this._copy('timeUnknown');
    const f = this._formatUi();
    return exact ? f.pointLabel(time) : f.date(time, true) + ' ' + f.clock(time);
  }

  _timeMarkup(time, withOffset = false) {
    if (!Number.isFinite(time)) return _esc(this._copy('timeUnknown'));
    return '<time datetime="' + _esc(new Date(time).toISOString()) + '" title="' +
      _esc(this._trendDate(time, true) + ' · ' + new Date(time).toISOString()) + '">' + _esc(withOffset ? this._formatUi().date(time, true) + ' ' + this._formatUi().clock(time, true) : this._trendDate(time)) + '</time>';
  }

  _trendValue(row) {
    if (row.bytes === null) return this._label('Missing measurement', 'Brak pomiaru');
    const gib = row.bytes / 2 ** 30;
    const {locale} = this._t, notation = gib > 0 && gib < 0.001 ? 'scientific' : 'standard';
    return `${((this._gib ||= {})[locale + notation] ||= new Intl.NumberFormat(locale, {maximumSignificantDigits: 4, notation})).format(gib)} GiB`;
  }

  _trendText(key) {
    if (this._trendNative()) {
      if (key === 'not_checked') return this._label('Refresh the measured Storage Monitor history.', 'Odśwież historię pomiarów Storage Monitor.');
      if (key === 'setup' || key === 'unsupported') return this._nativeReason();
      if (key === 'error' && this._trendErrorKey) return smonBackendErrorText(this._hass, this._trendErrorKey, this._lang === 'pl');
      if (key === 'access_denied') return this._label('Home Assistant denied history access. Check administrator permissions.', 'Home Assistant odmówił dostępu do historii. Sprawdź uprawnienia administratora.');
    }
    const labels = {
      not_checked: ['Load Recorder history for the selected sources.', 'Pobierz historię Recorder wybranych źródeł.'],
      loading: ['Loading recorded measurements…', 'Pobieranie zapisanych pomiarów…'],
      loaded: ['Recorded measurements loaded; coverage remains unknown.', 'Pobrano zapisane pomiary; kompletność pozostaje nieznana.'],
      partial: ['Partial measurements: missing, invalid or capped records.', 'Częściowe pomiary: braki, nieprawidłowe rekordy lub limit.'],
      no_data: ['No recorded measurements returned. This does not prove full retention.', 'Nie zwrócono zapisanych pomiarów. To nie potwierdza pełnej retencji.'],
      access_denied: ['Home Assistant denied access to the selected Recorder history. Check permissions, then refresh explicitly.', 'Home Assistant odmówił dostępu do wybranej historii Recorder. Sprawdź uprawnienia, potem odśwież ręcznie.'],
      denied: ['Storage history requires a Home Assistant administrator.', 'Historia dysku wymaga administratora Home Assistant.'],
      unsupported: ['History requires Recorder/History and Core 2024.1 or newer. Check the configuration; retry explicitly.', 'Historia wymaga Recorder/History oraz Core 2024.1 lub nowszego. Sprawdź konfigurację; ponów ręcznie.'],
      setup: ['In the card editor, select existing used/capacity data-size sensors, name their filesystem and confirm the same scope. Sensors must already be recorded by Recorder.', 'W edytorze karty wybierz istniejące sensory rozmiaru: użycie/pojemność, nazwij system plików i potwierdź wspólny zakres. Sensory muszą być już zapisywane przez Recorder.'],
      offline: ['Connection unavailable. Reconnect, then refresh explicitly.', 'Połączenie niedostępne. Połącz ponownie, a potem odśwież ręcznie.'],
      timeout: ['The history read timed out. Refresh to try again.', 'Przekroczono czas pobierania historii. Odśwież, aby spróbować ponownie.'],
      error: ['History request failed. Refresh to retry.', 'Pobieranie historii nie powiodło się. Odśwież, aby ponowić.'],
    };
    return (labels[key] || labels.not_checked)[this._lang === 'pl' ? 1 : 0];
  }

  _renderStorageHistory() {
    const support = this._trendSupportState(), state = support || this._trendState;
    const ui = createUiV3({language: this._lang});
    // A successful transport does not upgrade the measurement's quality to success.
    const resultState = state === 'loaded' || state === 'partial' || this._trendStale ? 'partial' :
      ['error', 'timeout', 'denied', 'access_denied'].includes(state) ? 'error' : state === 'no_data' ? 'no_data' : 'not_checked';
    const header = '<h3>' + this._copy('historyTitle') + '</h3>';
    if (state === 'denied') return '<section class="storage-history">' + header +
      '<p role="status">' + ui.statusHtml('not_checked') + ' ' + this._trendText('denied') + '</p></section>';
    const c = this._trendConfig(), r = this._trendResult;
    const source = c.valid && this._trendNative() ? '<p>' + _esc(c.scope) + ' · ' + this._label('Storage Monitor atomic samples', 'Atomowe próbki Storage Monitor') + '</p>' : c.valid ? '<p>' + this._copy('scopeConfirmed') + ': <strong>' + _esc(c.scope) +
      '</strong><br>' + this._copy('used') + ': <code>' + _esc(c.entityIds[0]) + '</code> · ' +
      this._copy('capacity') + ': <code>' + _esc(c.entityIds[1]) + '</code></p>' : '';
    const controls = '<div class="trend-controls"><label>' + this._label('Recorded range', 'Zakres historii') +
      '<select class="trend-range">' + [7, 30].map(days => '<option value="' + days + '" ' +
        (this._trendDays === days ? 'selected' : '') + '>' + days + ' ' + this._days(days) + '</option>').join('') +
      '</select></label><button type="button" class="trend-load" ' + (support || this._trendWire ? 'disabled' : '') + '>' +
      this._label('Refresh history', 'Odśwież historię') + '</button></div>';
    const status = '<p class="trend-status" role="status" aria-live="polite">' + ui.statusHtml(resultState) + ' ' +
      this._trendText(state) + (this._trendStale ? ' ' + this._label('Previous result is stale.', 'Poprzedni wynik jest nieaktualny.') : '') + '</p>';
    const limits = r ? '<p>' + this._copy('records') + ': ' + r.rows.length + ' · ' +
      this._label('Missing sources', 'Źródła bez historii') + ': ' + r.missing.length + ' · ' +
      this._label('Invalid records', 'Błędne rekordy') + ': ' + r.invalid + ' · ' +
      this._label('Incorrect time order', 'Błędna kolejność czasu') + ': ' + (r.orderIssues || 0) + ' · ' +
      this._label('Client cap reached', 'Osiągnięty limit klienta') + ': ' +
      (r.capped ? this._label('yes', 'tak') : this._label('no', 'nie')) + ' · ' +
      this._label('Queries', 'Zapytania') + ': ' + (r.queries || 0) + '</p>' : '';
    const help = '<details class="storage-help" data-storage-details="history-help"><summary>' + this._copy('helpTitle') +
      '</summary>' + source + (this._trendNative() ? '<p>' + this._label(
        'Storage Monitor stores atomic filesystem samples every 30 minutes, for up to 30 days and 4096 samples per source. This chart displays at most the newest 1200 available samples. Restart, source changes and failed observations can break the history. Recorded-state steps do not prove physical continuity. Comparisons cover the available matching fragment, not necessarily the full selected period.',
        'Storage Monitor zapisuje atomowe próbki systemu plików co 30 minut, do 30 dni i 4096 próbek na źródło. Wykres pokazuje najwyżej ostatnie 1200 dostępnych próbek. Restart, zmiana źródła i błędy obserwacji mogą przerwać historię. Schodki zapisanych stanów nie dowodzą ciągłości fizycznej. Porównanie obejmuje dostępny zgodny fragment, niekoniecznie cały wybrany okres.') + '</p>' :
        ['historyHelp', 'retention', 'continuity', 'staircase', 'comparisonRule', 'limits', 'noForecast']
          .map(key => '<p>' + this._copy(key) + '</p>').join('')) + limits + '</details>';
    if (!r) return '<section class="storage-history">' + header + controls + status + help + '</section>';
    const views = '<div class="trend-controls" role="group" aria-label="' + this._label('History view', 'Widok historii') + '">' +
      ['chart', 'data'].map(view => '<button type="button" data-trend-view="' + view + '" aria-pressed="' +
        (this._trendView === view) + '">' + (view === 'chart' ? this._label('Chart', 'Wykres') : this._label('Data', 'Dane')) + '</button>').join('') + '</div>';
    const selected = r.rows[this._trendSelected];
    const ambiguousTimes = this._trendAmbiguousTimes(r);
    const detail = selected ? '<div class="trend-detail" aria-live="polite"><strong>' +
      this._copy(selected.kind === 'used' ? 'used' : 'capacity') + ': ' + _esc(this._trendValue(selected)) + '</strong>' +
      (selected.capacityChanged ? '<p>' + this._copy('capacityChanged') + '</p>' : '') +
      (selected.sourceChanged || selected.unitChanged ? '<p>' + this._copy('sourceChanged') + '</p>' : '') +
      (selected.ambiguous ? '<p>' + this._copy('ambiguous') + '</p>' : '') +
      (selected.attributeOnly ? '<p>' + this._copy('attributeUpdate') + '</p>' : '') +
      '<br>' + this._timeMarkup(selected.time, ambiguousTimes.has(this._trendDate(selected.time))) + '<details data-storage-details="measurement"><summary>' +
      this._copy('measurementDetails') + '</summary><p>' + _esc(this._trendDate(selected.time, true)) + ' · ' +
      _esc(selected.utc) + ' · lu: ' + _esc(selected.recordedSeconds) + ' · lc: ' + _esc(selected.lastChangedSeconds) + '</p><p><code>' + _esc(selected.backendSampleId || selected.entityId) + '</code> · ' + _esc(selected.state) + ' ' +
      _esc(selected.unit) + (selected.bytes !== null ? ' · ' + _esc(selected.bytes) + ' B' : '') + '</p></details></div>' : '';
    const stepping = r.rows.length ? '<div class="trend-controls"><button type="button" class="trend-prev-record" ' +
      (this._trendSelected === 0 ? 'disabled' : '') + '>' + this._label('Previous measurement', 'Poprzedni pomiar') +
      '</button><button type="button" class="trend-next-record" ' + (this._trendSelected === r.rows.length - 1 ? 'disabled' : '') + '>' +
      this._label('Next measurement', 'Następny pomiar') + '</button></div>' : '';
    return '<section class="storage-history">' + header + controls + status + this._renderTrendComparison(r) + views +
      (this._trendView === 'data' ? this._renderTrendData(r, ambiguousTimes) : this._renderTrendChart(r)) + detail + stepping + help + '</section>';
  }

  _renderTrendComparison(r) {
    const comparison = this._trendComparison(r);
    const heading = '<h4>' + this._copy('comparison') + ' (' + this._trendDays + ' ' + this._days(this._trendDays) + ')</h4>';
    if (!comparison.available) return '<section class="trend-comparison" data-comparison="unavailable">' +
      heading + '<p>' + this._copy(comparison.reason) + '</p></section>';
    const {first, last, deltaBytes, capacityBytes, count} = comparison;
    const delta = (deltaBytes < 0 ? '−' : deltaBytes > 0 ? '+' : '') + this._trendValue({bytes: Math.abs(deltaBytes)});
    const elapsed = comparison.elapsedMs;
    const divisor = elapsed >= 86400000 ? 86400000 : elapsed >= 3600000 ? 3600000 : elapsed >= 60000 ? 60000 : 1000;
    const unit = divisor === 86400000 ? this._days(Math.round(elapsed / divisor * 10) / 10) : divisor === 3600000 ? 'h' : divisor === 60000 ? 'min' : 's';
    const duration = new Intl.NumberFormat(this._hass?.language || 'en', {maximumFractionDigits: 1}).format(elapsed / divisor);
    return '<section class="trend-comparison" data-comparison="available-fragment">' + heading + '<p class="trend-change-summary"><strong>' +
      _esc(delta) + ' ' + this._label('over', 'w ciągu') + ' ' + _esc(duration) + ' ' + unit + '</strong> · ' +
      count + ' ' + this._label('measurements', 'pomiarów') + '</p><p>' + this._copy('from') + ' ' + this._timeMarkup(first.time) +
      ' · ' + this._copy('to') + ' ' + this._timeMarkup(last.time) + '</p><p>' + this._copy('comparisonPartial') +
      '</p><details data-storage-details="comparison"><summary>' + this._copy('details') + '</summary><p>' +
      this._copy('comparisonPoints') + ': ' + count + ' · ' + this._copy('capacity') + ': ' + _esc(capacityBytes) +
      ' B</p><p>' + _esc(this._trendDate(first.time, true)) + ' · ' + _esc(first.used.utc) + '<br>' +
      _esc(this._trendDate(last.time, true)) + ' · ' + _esc(last.used.utc) + '</p><p>' +
      _esc(first.used.bytes) + ' B → ' + _esc(last.used.bytes) + ' B · ' + this._copy('change') + ': ' +
      _esc(deltaBytes) + ' B</p></details></section>';
  }

  _renderTrendChart(r) {
    const max = Math.max(1, ...r.rows.map(row => row.bytes === null ? 0 : row.bytes));
    // Inset from the sides and the top, so the ring of the first, last and highest mark stays inside.
    const x = row => 4 + Math.max(0, Math.min(1, (row.time - r.start) / Math.max(1, r.end - r.start))) * 92;
    const y = row => row.bytes === null ? 120 : 100 - row.bytes / max * 96;
    // Measurements that a line goes through; one that stands alone keeps its mark.
    const drawn = new Set(), line = (segment, path) => { if (path) segment.points.forEach(point => drawn.add(point)); return path; };
    const series = (r.recordedStateSeries || r.series || []).map(series => '<g data-trend-series="' + series.kind + '">' +
      series.gaps.map(gap => '<rect class="trend-unknown" x="' + x({time: gap.from}) + '" y="' +
        (series.kind === 'used' ? 0 : 50) + '" width="' + Math.max(0, x({time: gap.to}) - x({time: gap.from})) +
        '" height="50"/>').join('') +
      series.segments.map(segment => {
        const path = line(segment, this._trendStepPath(segment, x, y));
        return path ? '<path class="trend-step trend-step-' + series.kind + '" d="' + path +
          '" fill="none" vector-effect="non-scaling-stroke"/>' : '';
      }).join('') + '</g>').join('');
    const recorded = (r.recordedStateSeries || []).map(series => series.segments.map(segment => {
      const path = line(segment, r.recordedStateProducer === 'recorder' ? this._trendRecorderStatePath(segment, x, y) :
        this._trendRecordedStatePath(segment, x, y, r.recordedStateMaxGapMs));
      return path ? '<path class="trend-step trend-recorded-state trend-step-' + series.kind +
        '" data-recorded-state="' + (r.recordedStateProducer === 'recorder' ? 'recorder_last_state' : 'last_recorded_state') + '" d="' + path +
        '" fill="none" vector-effect="non-scaling-stroke"/>' : '';
    }).join('')).join('');
    const recordedNote = r.recordedStateSeries ? '<p class="trend-recorded-note">' + (r.recordedStateProducer === 'recorder' ? this._copy('staircase') : this._label(
      'Steps: last recorded state between observations at most 45 minutes apart. Physical changes between samples are unknown; no line extends before the first or after the last sample.',
      'Schodki: ostatni zapisany stan między obserwacjami odległymi o najwyżej 45 minut. Zmiany fizyczne między próbkami są nieznane; linia nie wychodzi przed pierwszą ani za ostatnią próbkę.')) + '</p>' : '';
    // One Tab stop for up to 1200 measurements: the arrow keys move it, the Data view lists every value.
    const stop = this._trendStop(r);
    // With many measurements a square on each one makes a black band: the line shows the capacity,
    // a mark only where it changes (Δ).
    const many = r.rows.filter(row => row.kind === 'total').length > 30;
    const quiet = row => many && row.kind === 'total' && row.bytes !== null && !row.attributeOnly && !row.capacityChanged && drawn.has(row);
    const missing = r.rows.some(row => row.bytes === null);
    const marks = r.rows.map((row, i) => '<button type="button" ' + (i === stop ? '' : 'tabindex="-1" aria-hidden="true" ') + 'class="trend-mark ' +
      (row.kind === 'total' ? 'trend-capacity' : '') + '" style="left:' + x(row) + '%;top:' + y(row) +
      '%" data-trend-row="' + i + '" aria-pressed="' + (this._trendSelected === i) + '" aria-label="' +
      _esc(this._copy(row.kind === 'used' ? 'used' : 'capacity') + ': ' + this._trendValue(row) + ', ' +
        this._trendDate(row.time, true) + ', ' + row.utc + (row.capacityChanged ? ', ' + this._copy('capacityChanged') : '')) +
      '">' + (quiet(row) ? '' : row.bytes === null ? '×' : row.attributeOnly ? '◇' : row.capacityChanged ? 'Δ' : row.kind === 'total' ? '□' : '●') + '</button>').join('');
    return '<figure class="trend-figure"><figcaption>● ' + this._copy('used') + (many ? ' · ─ ' : ' · □ ') + this._copy('capacity') +
      (missing ? ' · × ' + this._copy('gaps') : '') + ' · ◇ ' + this._copy('attributeUpdate') + ' · GiB<br><small>' +
      (r.recordedStateSeries ? this._label('Grey: no usable recorded state. Physical continuity is unknown.', 'Szary: brak użytecznego zapisanego stanu. Ciągłość fizyczna jest nieznana.') : this._copy('unknownIntervals')) +
      '</small></figcaption><div class="trend-plot' + (missing ? '' : ' trend-plot-complete') + '" role="group" aria-label="' +
      _esc(this._label('Chart, measurements: ', 'Wykres, pomiary: ') + r.rows.length + '. ' + this._label('Arrow keys move between them; the Data view lists every value.', 'Strzałki przechodzą między nimi; widok Dane pokazuje wszystkie wartości.')) + '"><span class="trend-axis-top">' +
      _esc(this._trendValue({bytes: max})) + '</span><span class="trend-axis-bottom">0 GiB</span>' +
      (missing ? '<span class="trend-gap-label">' + this._copy('gaps') + '</span>' : '') +
      '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' + series +
      '<line x1="0" y1="100" x2="100" y2="100" stroke="currentColor" vector-effect="non-scaling-stroke"/>' +
      r.rows.filter(row => row.capacityChanged).map(row => '<line x1="' + x(row) + '" y1="0" x2="' + x(row) +
        '" y2="100" stroke="currentColor" stroke-dasharray="2 4" vector-effect="non-scaling-stroke"/>').join('') +
      recorded + '</svg>' + marks + '</div><div class="trend-dates"><span>' + _esc(this._trendDate(r.start)) +
      '</span><span>' + _esc(this._trendDate(r.end)) + '</span></div>' + recordedNote + '</figure>';
  }

  // The only measurement that Tab reaches: the selected one, else the first (of the page).
  _trendStop(r, from = 0, to = r.rows.length) {
    return Number.isInteger(this._trendSelected) && this._trendSelected >= from && this._trendSelected < to ? this._trendSelected : from;
  }

  _trendAmbiguousTimes(r) {
    const format = this._formatUi(), offsets = new Map();
    for (const row of r.rows) {
      const label = this._trendDate(row.time), offsetLabel = format.clock(row.time, true);
      if (!offsets.has(label)) offsets.set(label, new Set());
      offsets.get(label).add(offsetLabel);
    }
    return new Set([...offsets].filter(([, values]) => values.size > 1).map(([label]) => label));
  }

  _renderTrendData(r, ambiguousTimes = this._trendAmbiguousTimes(r)) {
    const pages = Math.max(1, Math.ceil(r.rows.length / 50));
    this._trendPage = Math.max(0, Math.min(this._trendPage, pages - 1));
    const stop = this._trendStop(r, this._trendPage * 50, this._trendPage * 50 + 50);
    return '<div class="trend-data"><table><caption>' + this._copy('records') + '</caption><thead><tr>' +
      ['time', 'series', 'value', 'rawBytes', 'source'].map(key => '<th scope="col">' + this._copy(key) + '</th>').join('') +
      '</tr></thead><tbody>' + r.rows.slice(this._trendPage * 50, this._trendPage * 50 + 50).map((row, index) =>
        '<tr><td><button type="button" ' + (this._trendPage * 50 + index === stop ? '' : 'tabindex="-1" ') + 'data-trend-row="' + (this._trendPage * 50 + index) + '" aria-pressed="' +
        (this._trendSelected === this._trendPage * 50 + index) + '" aria-label="' +
        _esc(this._copy('measurementDetails') + ': ' + this._trendDate(row.time, true) + ' · ' + row.utc + ' · ' +
          this._copy(row.kind === 'used' ? 'used' : 'capacity')) + '">' + this._timeMarkup(row.time, ambiguousTimes.has(this._trendDate(row.time))) +
        '</button></td><td>' + this._copy(row.kind === 'used' ? 'used' : 'capacity') + (row.capacityChanged ? ' · Δ' : '') +
        (row.sourceChanged || row.unitChanged ? '<br>' + this._copy('sourceChanged') : '') +
        (row.ambiguous ? '<br>' + this._copy('ambiguous') : '') +
        (row.attributeOnly ? '<br>' + this._copy('attributeUpdate') : '') + '</td><td>' + _esc(this._trendValue(row)) +
        '</td><td>' + (row.bytes === null ? this._copy('noData') : _esc(row.bytes) + ' B') + '<br>' +
        _esc(row.state) + ' ' + _esc(row.unit) + '</td><td><code>' + _esc(row.backendSampleId || row.entityId) + '</code></td></tr>').join('') +
      '</tbody></table></div><div class="trend-controls"><button type="button" class="trend-prev-page" ' +
      (this._trendPage === 0 ? 'disabled' : '') + '>' + this._label('Previous page', 'Poprzednia strona') +
      '</button><span>' + (this._trendPage + 1) + ' / ' + pages + '</span><button type="button" class="trend-next-page" ' +
      (this._trendPage === pages - 1 ? 'disabled' : '') + '>' + this._label('Next page', 'Następna strona') + '</button></div>';
  }

  _captureDetails(root) {
    return Array.from(root.querySelectorAll('[data-storage-details]'), node => ({
      key: node.dataset.storageDetails, open: node.open,
      focused: this.shadowRoot.activeElement === node.querySelector('summary')
    }));
  }

  _restoreDetails(root, details) {
    for (const node of root.querySelectorAll('[data-storage-details]')) {
      const saved = details.find(item => item.key === node.dataset.storageDetails);
      if (!saved) continue;
      node.open = saved.open;
      if (saved.focused) node.querySelector('summary')?.focus({preventScroll: true});
    }
  }


  _paintTrend() {
    const content = this.shadowRoot.getElementById('content');
    if (!content || this._activeTab !== 'trend' || this._cleanupOpen || !this._isAdmin() || this._integrationState()) return;
    const active = this.shadowRoot.activeElement;
    const focus = active?.dataset?.trendRow !== undefined ? '[data-trend-row]:not([tabindex="-1"])' :
      active?.dataset?.trendView ? `[data-trend-view="${active.dataset.trendView}"]` :
      active?.classList ? ['trend-load','trend-range','trend-prev-record','trend-next-record','trend-prev-page','trend-next-page'].find(name => active.classList.contains(name)) : null;
    // Reads itself once per context, visit and connection.
    if (this._trendState === 'not_checked' && !this._trendWire && this._trendNative() && !this._trendSupportState() &&
        this._trendContext === this._trendContextKey() && this._asked !== this._trendContext) return this._loadStorageHistory(this._asked = this._trendContext);
    const html = this._renderStorageHistory();
    // Routine HA updates must not replace a pressed control between pointer
    // down and up. Rebind only when the actual history presentation changes.
    if (content._storageTrendHtml === html) return;
    const details = this._captureDetails(content);
    const table = content.querySelector('.trend-data');
    const tableScroll = table && {left: table.scrollLeft, top: table.scrollTop};
    content.innerHTML = html;
    content._storageTrendHtml = html;
    this._restoreDetails(content, details);
    this._attachTrendEvents();
    const newTable = content.querySelector('.trend-data');
    if (newTable && tableScroll) {
      newTable.scrollLeft = tableScroll.left;
      newTable.scrollTop = tableScroll.top;
    }
    if (focus) {
      const previous = content.querySelector(focus.startsWith('[') ? focus : '.' + focus);
      const target = previous && !previous.disabled ? previous :
        content.querySelector('[data-trend-row][aria-pressed="true"]') || content.querySelector('[data-trend-row]') || content.querySelector('.trend-range');
      target?.focus({preventScroll: true});
    }
  }

  _attachTrendEvents() {
    const root = this.shadowRoot;
    root.querySelector('.trend-load')?.addEventListener('click', () => this._loadStorageHistory());
    root.querySelector('.trend-range')?.addEventListener('change', event => {
      this._trendDays = event.target.value === '30' ? 30 : 7;
      this._cancelStorageHistory(); this._syncTrendContext(); this._paintTrend();
    });
    root.querySelectorAll('[data-trend-view]').forEach(button => button.addEventListener('click', () => {
      this._trendView = button.dataset.trendView === 'data' ? 'data' : 'chart'; this._paintTrend();
    }));
    root.querySelectorAll('[data-trend-row]').forEach(button => button.addEventListener('click', () => {
      this._trendSelected = Number(button.dataset.trendRow); this._paintTrend();
    }));
    // What the arrows start from: the measurement with the focus, else the selected one.
    const from = target => Number(target.closest?.('[data-trend-row]')?.dataset.trendRow ?? this._trendSelected ?? NaN);
    const select = index => {
      const rows = this._trendResult?.rows || [];
      if (!rows.length) return;
      this._trendSelected = Math.max(0, Math.min(index, rows.length - 1));
      if (this._trendView === 'data') this._trendPage = Math.floor(this._trendSelected / 50);
      this._paintTrend();
    };
    root.querySelector('.trend-prev-record')?.addEventListener('click', () => select((this._trendSelected ?? 0) - 1));
    root.querySelector('.trend-next-record')?.addEventListener('click', () => select((this._trendSelected ?? -1) + 1));
    root.querySelector('.trend-prev-page')?.addEventListener('click', () => { this._trendPage--; this._paintTrend(); });
    root.querySelector('.trend-next-page')?.addEventListener('click', () => { this._trendPage++; this._paintTrend(); });
    root.querySelector('.storage-history')?.addEventListener('keydown', event => {
      if (event.target.matches?.('select,input')) return;
      const at = from(event.target), previous = (at || 0) - 1, next = (Number.isNaN(at) ? -1 : at) + 1;
      const down = this._trendView === 'data' && event.target.matches?.('[data-trend-row]') ? {ArrowUp: previous, ArrowDown: next} : {};
      const indices = {...down, ArrowLeft: previous, ArrowRight: next,
        Home: 0, End: (this._trendResult?.rows.length || 1) - 1};
      if (Object.hasOwn(indices, event.key)) { event.preventDefault(); select(indices[event.key]); }
    });
  }

  // 5.4.6: why the Recorder database is not measured, from the integration's
  // database_size sensor (reason attribute); null when there is nothing to say.
  _categoryWhy(category) {
    if (category.measured !== false || !['Database (Recorder)', this._categoryLabel('Database (Recorder)')].includes(category.name)) return null;
    const id = smonEntityIds(this._hass).database_size;
    return id ? smonExplainUnknown(this._hass, 'database_size', this._hass?.states?.[id])?.why || null : null;
  }

  _categorySource(category) {
    const why = this._categoryWhy(category);
    if (why) return why;
    if (category.recorderSize) return this._label('Storage Monitor integration · Recorder database size', 'Integracja Storage Monitor · rozmiar bazy Recorder') + (category.engine ? ' (' + category.engine + ')' : '');
    if (category.sourceUnavailable) return this._label('Unavailable for the selected filesystem', 'Niedostępne dla wybranego systemu plików');
    if (category.name === 'Backups' || category.name === this._categoryLabel('Backups')) return this._label('Supervisor /backups · size_bytes · local backup folder', 'Supervisor /backups · size_bytes · lokalny folder kopii');
    if (category.name === 'Add-ons' || category.name === this._categoryLabel('Add-ons')) return category.measured === false ?
      (this._layout?.tabs || SMON_TABS).includes('addons') ? this._label('Measured on request in the “Add-ons & integrations” tab', 'Mierzone na żądanie w zakładce „Dodatki (aplikacje) i integracje”')
        : this._label('Not measured by this card', 'Ta karta ich nie mierzy') :
      this._label('Supervisor · data folders of the add-ons, without their programs', 'Supervisor · foldery danych dodatków, bez ich programów');
    return this._label('No measured size source', 'Brak źródła zmierzonego rozmiaru');
  }

  // S1: Supervisor and the HA process filesystem have no Recorder size of
  // their own. The integration measures it (database_size sensor); the size is
  // overlaid at render time and the stored measurement stays unchanged.
  _withDatabaseSize(d) {
    if (!d || !Array.isArray(d.categories) || !['supervisor', 'local_fs_samples'].includes(d.source)) return d;
    const db = smonDatabaseSize(this._hass);
    if (!db) return d;
    return {...d, dbSizeMB: db.engine === 'sqlite' ? db.mib : 0, categories: d.categories.map(category => category.name !== 'Database (Recorder)' ? category :
      {...category, size: db.mib, measured: true, sourceUnavailable: false, recorderSize: true, engine: db.engine})};
  }

  // The sizes read on request, laid over the add-on list at render time like the database size.
  _withAddonSizes(d) {
    const {bytes: sizes, listed} = d?.source === 'supervisor' && Array.isArray(d.addons) ? smonAddonSizes(this._hass) : {};
    if (!sizes) return d;
    const addons = d.addons.map(addon => ({...addon, size: (sizes.get(addon.slug) || 0) / 2 ** 20, measured: sizes.has(addon.slug) || listed.has(addon.slug)}));
    const size = addons.reduce((sum, addon) => sum + addon.size, 0);
    return {...d, addons, totalAddonsMB: size, categories: d.categories.map(category => category.name !== 'Add-ons' ? category :
      {...category, size, items: addons, measured: d.addonsAvailable, partial: category.partial || addons.some(addon => !addon.measured), addonData: true})};
  }

  _canReadAddonSizes() {
    return this._isAdmin() && this._storageOnline() && this._storageData?.source === 'supervisor' && this._storageData.addonsAvailable === true && this._storageData.addons.length > 0;
  }

  // The administrator opened the list: the only thing, besides its button, that starts the reading.
  _openAddonSizes() {
    const state = smonAddonSizes(this._hass);
    if (!this._sizesWanted || this._activeTab !== 'addons' || this._cleanupOpen || !this._canReadAddonSizes()) return;
    this._sizesWanted = false;
    if (!state.reading && (state.old || !state.bytes && !state.error)) smonReadAddonSizes(this._hass, this._storageData.addons);
  }

  _addonSizesNote() {
    const state = smonAddonSizes(this._hass), button = text => ` <button type="button" data-smon-sizes style="display:block;margin-top:8px">${_esc(text)}</button>`;
    const where = this._label(' Settings → System → Storage shows what takes up the disk.', ' Co zajmuje dysk, pokazuje menu Ustawienia → System → Pamięć masowa.');
    const again = this._label('Try again', 'Spróbuj ponownie'), kept = state.bytes ? this._label(' The earlier sizes are still shown.', ' Nadal widać wcześniejsze rozmiary.') : '';
    let text, action = '';
    if (state.reading) text = this._label('Measuring add-on data. On a large disk this takes several minutes; you can leave this tab.', 'Trwa liczenie danych dodatków. Przy dużym dysku zajmuje to kilka minut; możesz opuścić tę zakładkę.') + kept;
    else if (state.error === 'core') text = this._label('To show the size of each add-on, the card needs Home Assistant 2026.1 or newer.', 'Aby pokazać rozmiar każdego dodatku, karta potrzebuje Home Assistant 2026.1 lub nowszego.') + where;
    else if (state.error) {
      text = (state.error === 'missing' ? this._label('This Supervisor does not give add-on sizes. Version 2025.08.2 or newer is needed.', 'Ten Supervisor nie podaje rozmiarów dodatków. Potrzebna jest wersja 2025.08.2 lub nowsza.')
        : state.error === 'timeout' ? this._label('The Supervisor did not finish measuring in time.', 'Supervisor nie skończył liczenia na czas.')
          : this._label('The add-on sizes could not be read.', 'Nie udało się odczytać rozmiarów dodatków.')) + kept + where;
      action = button(again);
    } else if (state.bytes) text = this._label('Data of the add-ons on the Home Assistant disk, without their programs. Measured at ', 'Dane dodatków na dysku Home Assistant, bez samych programów. Zmierzono o ') + this._formatUi().clock(state.at) + '. ' +
      this._label('Refresh measures again.', 'Odśwież zmierzy je ponownie.');
    else {
      text = this._label('Add-on sizes are measured on request; on a large disk this takes several minutes.', 'Rozmiary dodatków są mierzone na żądanie; przy dużym dysku zajmuje to kilka minut.');
      action = button(this._label('Measure sizes', 'Zmierz rozmiary'));
    }
    return `<div class="note-box" role="status" data-smon-sizes-note="${state.reading ? 'reading' : state.error || (state.bytes ? 'done' : 'idle')}" style="${SMON_NOTE_STYLE}font-size:12px;">${_esc(text)}${action}</div>`;
  }

  // One decimal, written as the language writes numbers (536,7 in Polish).
  _one(value) { return this._formatUi().number(value, {minimumFractionDigits: 1, maximumFractionDigits: 1}); }

  _categorySize(mib) {
    if (mib >= 1024) return `${this._one(mib / 1024)} GiB`;
    if (mib >= 1) return `${this._one(mib)} MiB`;
    if (mib >= 1 / 1024) return `${(mib * 1024).toFixed(0)} KiB`;
    return `${(mib * 2 ** 20).toFixed(0)} B`;
  }

  _renderCategoryData(d) {
    return `<div class="category-data" style="margin-top:12px">${d.categories.map(c => `<div class="category-data-row"><strong>${_esc(this._categoryLabel(c.name))}</strong><span>${c.measured === false ? this._label('Not measured', 'Nie zmierzono') : this._categorySize(c.size) + ' · ' + _esc(c.size * 2 ** 20) + ' B'}${c.partial ? ' · ' + this._label('partial: some sizes unavailable', 'częściowo: brak części rozmiarów') : ''}</span><small>${_esc(this._categorySource(c))}</small></div>`).join('')}</div>`;
  }

  _storageContextKey() {
    const h = this._hass;
    return JSON.stringify([h?.user?.id, h?.user?.is_admin === true, h?.user?.is_active !== false,
      Array.isArray(h?.user?.group_ids) ? [...h.user.group_ids].sort() : [],
      h?.config?.instance_id, h?.config?.internal_url, h?.config?.external_url,
      h?.config?.location_name, h?.config?.version,
      this._config.backend_entry_id, this._config.backend_source, this._nativeSourceUuid, this._config.data_source,
      this._config.measured_history?.used_entity, this._config.measured_history?.total_entity, this._config.measured_history?.free_entity,
      this._config.measured_history?.scope, this._config.measured_history?.same_filesystem,
      this._trendConfig(this._usesNativeStorage()).sourceKey]);
  }

  _storageOnline() {
    // Older HA/test clients omit connection; an explicit disconnected state is authoritative.
    return this._hass?.connection?.connected !== false &&
      !(this._storageDisconnectedConnection && this._storageDisconnectedConnection === this._hass?.connection) &&
      navigator.onLine !== false && this._trendOnline !== false;
  }

  _syncStorageContext() {
    const key = this._storageContextKey(), connection = this._hass?.connection;
    const online = this._storageOnline();
    const changed = this._storageContext !== undefined &&
      (key !== this._storageContext || connection !== this._storageConnection || online !== this._storageWasOnline);
    this._storageContext = key;
    this._storageConnection = connection;
    this._storageWasOnline = online;
    if (changed) this._invalidateStorageRead();
    return changed;
  }

  _invalidateStorageRead() {
    this._nativeStatus = null; this._nativeError = null;
    this._storageEpoch = (this._storageEpoch || 0) + 1;
    this._storageData = null;
    this._storageResult = 'not_checked';
    this._loading = false;
    this._firstHassRender = false;
    this._storageContext = this._storageContextKey();
    this._doUpdateContent();
  }

  _storageResultHtml() {
    const ui = createUiV3({ language: this._lang });
    const pending = this._loading || (this._storageResult === 'not_checked' && this._storageRefreshBusy());
    const message = pending ? this._t.loading : !this._storageOnline() ?
      this._label('Connection unavailable. Reconnect, then refresh.', 'Połączenie niedostępne. Połącz ponownie, potem odśwież.') : '';
    return `<p role="status" aria-live="polite" data-storage-result="${this._storageResult || 'not_checked'}">${ui.statusHtml(this._storageResult)} ${_esc(message)}</p>`;
  }

  _hasCapacitySelection() {
    const c = this._config.measured_history;
    return Boolean(c && (c.used_entity || c.total_entity || c.free_entity));
  }

  _entityCapacitySnapshot() {
    let c = this._trendConfig();
    const selected = this._config.measured_history || {};
    const freeMode = !!selected.free_entity && !selected.total_entity;
    if (freeMode) {
      const entityIds = [selected.used_entity, selected.free_entity];
      const scope = typeof selected.scope === 'string' ? selected.scope.trim() : '';
      const valid = !!scope && selected.same_filesystem === true && entityIds[0] !== entityIds[1] &&
        entityIds.every(id => typeof id === 'string' && /^sensor\.[a-z0-9_]+$/.test(id) &&
          this._hass?.states?.[id]?.attributes?.device_class === 'data_size' &&
          Object.hasOwn(STORAGE_HISTORY_UNITS, this._hass.states[id].attributes.unit_of_measurement || ''));
      c = {entityIds, scope, valid};
    }
    const states = c.entityIds.map(id => this._hass?.states?.[id]);
    const [used, total] = states.map(state => _storageBytes(state?.state, state?.attributes));
    const valid = c.valid && !(selected.free_entity && selected.total_entity) && used !== null && total !== null && (freeMode || (total > 0 && used <= total));
    const times = states.map(state => Date.parse(state?.last_updated || ''));
    return {
      source: 'ha_entities', scope: c.scope, sourceEntityIds: [...c.entityIds], unit: 'GB',
      sourceUnits: states.map(state => state?.attributes?.unit_of_measurement || null),
      sourceMeasuredAt: times.map(time => Number.isFinite(time) ? time : null),
      // Two independent source timestamps are retained; never invent a measurement time.
      measuredAt: times.every(Number.isFinite) ? Math.min(...times) : null,
      readAt: this._now(), freeComputed: valid && !freeMode,
      diskTotal: valid && !freeMode ? total / 1e9 : null, diskUsed: valid ? used / 1e9 : null,
      diskFree: valid ? (freeMode ? total : total - used) / 1e9 : null,
      usedPercent: valid && !freeMode ? smonRoundDown(used / total * 100) : null,
      categories: [
        {name: 'Backups', color: '#9c27b0', icon: '💾'},
        {name: 'Database (Recorder)', color: '#ff9800', icon: '🗄️'},
        {name: 'Add-ons', color: '#4caf50', icon: '🧩'},
        {name: 'Integrations', color: '#2196f3', icon: '🔌'},
        {name: 'System & Other', color: '#607d8b', icon: '🖥'}
      ].map(category => ({...category, size: 0, measured: false, sourceUnavailable: true})),
      addons: [], backups: [], integrations: [], addonsAvailable: false, backupsAvailable: false,
      integrationsAvailable: false, dbSizeMB: 0, totalAddonsMB: 0, totalBackupsMB: 0,
      addonCount: null, intCount: null, hostname: c.scope || 'N/A', osVersion: 'N/A'
    };
  }

  _storageRefreshBusy() {
    return this._storageRefreshEpoch != null && this._storageRefreshEpoch === this._storageEpoch && !this._detached;
  }

  // Progress for a read that keeps the current view: only the Refresh button
  // changes (icon rotation, aria-busy), so nothing in the card moves.
  _syncRefreshIndicator() {
    const button = this.shadowRoot?.getElementById?.('refreshBtn');
    if (!button?.classList) return;
    const busy = this._storageRefreshBusy();
    button.classList.toggle('is-refreshing', busy);
    if (busy) button.setAttribute('aria-busy', 'true'); else button.removeAttribute('aria-busy');
  }

  async _loadStorageData(options = {}) {
    // The read starts synchronously, so its epoch is current right after the call.
    const pending = this._readStorageData(options);
    const epoch = this._storageEpoch;
    this._storageRefreshEpoch = epoch;
    this._syncRefreshIndicator();
    try { await pending; } finally {
      if (this._storageRefreshEpoch === epoch) this._storageRefreshEpoch = null;
      this._syncRefreshIndicator();
    }
  }

  async _readStorageData({ background = false } = {}) {
    if (this._detached) return;
    if (this._sourceCard && !this._readsOwnStorage()) { this._adoptSourceSnapshot(); return; }
    if (this._hass?.user?.is_admin !== true || this._hass.user.is_active === false) {
      this._storageResult = 'not_checked';
      this._storageData = { permissionDenied: true };
      this._loading = false;
      this._doUpdateContent();
      return;
    }
    this._syncStorageContext();
    if (!this._storageOnline()) { this._invalidateStorageRead(); return; }
    if (this._usesNativeStorage()) return this._loadNativeStorageData({ background });
    if (this._hasCapacitySelection()) {
      this._storageEpoch = (this._storageEpoch || 0) + 1;
      this._storageData = this._entityCapacitySnapshot();
      this._storageResult = this._storageData.diskUsed === null ? 'no_data' : 'partial';
      this._loading = false;
      this._updateContent();
      return;
    }
    const requestHass = this._hass;
    const requestConnection = requestHass.connection;
    const requestContext = this._storageContextKey();
    const epoch = this._storageEpoch = (this._storageEpoch || 0) + 1;
    const current = () => !this._detached && this._storageEpoch === epoch &&
      this._hass?.user?.is_admin === true && this._hass.user.is_active !== false &&
      this._hass.connection === requestConnection && this._storageContextKey() === requestContext && this._storageOnline();
    const requestWS = requestHass.callWS.bind(requestHass);
    const callWS = async message => {
      if (!current()) throw new Error('Storage request no longer belongs to current administrator');
      const result = await requestWS(message);
      if (!current()) throw new Error('Storage request no longer belongs to current administrator');
      return result;
    };
    // Spinner only before the first view exists; afterwards the previous view
    // stays visible. An explicit refresh re-reads every add-on and reports
    // Not checked until it finishes; a background refresh keeps the last result.
    const keepView = this._storageData != null;
    this._loading = !keepView;
    if (!background || !keepView) {
      this._storageResult = 'not_checked';
      this._updateContent();
    }

    try {
      // Get host info for disk usage (requires Supervisor - HA OS / Supervised)
      let hostInfo = null, osInfo = null;
      let hostPermissionDenied = false, supervisorMissing = false;
      try { hostInfo = await callWS({ type: 'supervisor/api', endpoint: '/host/info', method: 'get' }); } catch(e) { hostPermissionDenied = e?.code === 'unauthorized'; supervisorMissing = e?.code === 'unknown_command'; }
      if (!current()) return;
      try { osInfo = await callWS({ type: 'supervisor/api', endpoint: '/os/info', method: 'get' }); } catch(e) { console.debug('[ha-storage-monitor] caught:', e); }
      if (!current()) return;
      if (!hostInfo || typeof hostInfo !== 'object' || Array.isArray(hostInfo)) {
        this._storageResult = supervisorMissing ? 'no_data' : 'error';
        this._storageData = hostPermissionDenied ? { permissionDenied: true } : supervisorMissing ? { noSupervisor: true } : { error: this._label('Supervisor data unavailable. Use Refresh to retry.', 'Dane Supervisor niedostępne. Użyj Odśwież, aby ponowić.') };
        this._loading = false;
        this._updateContent();
        return;
      }

      let addons = [];
      let addonsAvailable = false, addonsMalformed = false;
      try {
        const addonList = await callWS({ type: 'supervisor/api', endpoint: '/addons', method: 'get' });
        const listedAddons = addonList?.addons ?? addonList?.data?.addons;
        if (!Array.isArray(listedAddons)) throw new TypeError('Unexpected add-on response');
        addons = listedAddons.filter(a => a && typeof a === 'object' && !Array.isArray(a) && typeof a.slug === 'string' && a.slug.length > 0);
        addonsMalformed = addons.length !== listedAddons.length;
        addonsAvailable = !addonsMalformed;
      } catch(e) { console.warn('[Storage] Could not fetch addons:', e); }

      // Get backup info (supervisor endpoint has size/size_bytes)
      let backups = [];
      let backupsAvailable = false, backupsMalformed = false;
      try {
        const backupList = await callWS({ type: 'supervisor/api', endpoint: '/backups', method: 'get' });
        const listedBackups = backupList?.backups ?? backupList?.data?.backups;
        if (!Array.isArray(listedBackups)) throw new TypeError('Unexpected backup response');
        backups = listedBackups.filter(b => b && typeof b === 'object' && !Array.isArray(b) && (typeof b.slug === 'string' || typeof b.name === 'string'));
        backupsMalformed = backups.length !== listedBackups.length;
        backupsAvailable = !backupsMalformed;
      } catch(e) { console.warn('[Storage] Could not fetch backups:', e); }

      // Recorder info — current HA recorder/info API does NOT expose db size
      // Available fields: backlog, db_in_default_location, max_backlog, migration_in_progress, migration_is_live, recording, thread_running
      let dbSize = 0;
      let recorderMeta = {};
      try {
        recorderMeta = await callWS({ type: 'recorder/info' }) || {};
        // DB size unavailable from this endpoint — the card says "Not measured" when dbSize === 0
      } catch(e) { console.warn('[Storage] No recorder info:', e); }

      // Supervisor disk measurements are GiB (and may be wrapped in data).
      const measurement = value => Number.isFinite(value) && value >= 0 ? value : null;
      const diskTotal = measurement(hostInfo?.disk_total ?? hostInfo?.data?.disk_total);
      const diskUsed = measurement(hostInfo?.disk_used ?? hostInfo?.data?.disk_used);
      const diskFree = measurement(hostInfo?.disk_free ?? hostInfo?.data?.disk_free);
      // Home Assistant OS reports its version; a Supervised install (version: null) names its host system.
      const osVersion = osInfo?.version || osInfo?.data?.version || hostInfo?.operating_system || hostInfo?.data?.operating_system || null;
      const hostname = hostInfo?.hostname || hostInfo?.data?.hostname || 'homeassistant';

      // Build storage breakdown
      // /addons already lists installed add-ons. An unknown runtime state
      // must not remove an installed item from the inventory or its count.
      const addonSizes = addons.map(a => {
        return {
          name: a.name || a.slug,
          slug: a.slug,
          size: 0, measured: false, // the list has no sizes, see _withAddonSizes
          icon: a.icon ? `/api/hassio/addons/${a.slug}/icon` : null,
          state: a.state,
          version: a.version
        };
      });

      // size_bytes is the unambiguous byte measurement; size has varied units.
      // The inventory size describes the main copy, which may be remote.
      // Local category totals require an explicit location and local byte size.
      const localBackupBytes = b => {
        const isLocal = value => value === null || value === '.local';
        const validLocation = value => value === null || (typeof value === 'string' && value.length > 0);
        const hasMain = Object.hasOwn(b, 'location');
        if (hasMain && !validLocation(b.location)) return null;
        const hasLocations = Object.hasOwn(b, 'locations');
        if (hasLocations && (!Array.isArray(b.locations) || !b.locations.length || !b.locations.every(validLocation))) return null;
        const listedLocal = hasLocations && b.locations.some(isLocal);
        if (hasLocations && hasMain && isLocal(b.location) && !listedLocal) return null;
        const attrs = b.location_attributes;
        const localAttrs = attrs && typeof attrs === 'object' && !Array.isArray(attrs) && Object.hasOwn(attrs, '.local') ? attrs['.local'] : undefined;
        if (localAttrs !== undefined) {
          if (hasLocations && !listedLocal) return null;
          return Number.isSafeInteger(localAttrs?.size_bytes) && localAttrs.size_bytes >= 0 ? localAttrs.size_bytes : null;
        }
        if (hasLocations && !listedLocal) return 0;
        // size_bytes refers to the main location. Older replies may omit locations.
        if (hasMain && isLocal(b.location) && Number.isSafeInteger(b.size_bytes) && b.size_bytes >= 0) return b.size_bytes;
        return null;
      };
      const backupSizes = backups.map(b => {
        const measured = Number.isFinite(b.size_bytes) && b.size_bytes >= 0;
        const sizeMB = measured ? b.size_bytes / (1024 * 1024) : 0;
        const localBytes = localBackupBytes(b);
        return {
          name: b.name || b.slug,
          slug: b.slug,
          size: sizeMB, // main-copy inventory, in MiB
          measured,
          localSize: localBytes === null ? null : localBytes / (1024 * 1024),
          date: b.date,
          type: b.type,
          compressed: b.compressed
        };
      }).sort((a, b) => b.size - a.size);

      const totalBackupsMB = backupSizes.reduce((s, b) => s + (b.localSize ?? 0), 0);
      const dbSizeMB = dbSize > 0 ? (dbSize / (1024 * 1024)) : 0; // from bytes to MB (if available)
      
      // Config entries expose their count and setup state, but not disk usage
      // or whether their integration code came from HACS.
      let integrations = [];
      let integrationsAvailable = false;
      try {
        const cfgEntries = await callWS({ type: 'config_entries/get' });
        // API returns flat array directly, not wrapped object
        const parsedEntries = Array.isArray(cfgEntries) ? cfgEntries : (cfgEntries?.config_entries || cfgEntries?.data?.config_entries);
        if (!Array.isArray(parsedEntries)) throw new TypeError('Unexpected config entry response');
        integrations = parsedEntries.filter(e => e && typeof e === 'object' && !Array.isArray(e) && typeof e.domain === 'string');
        integrationsAvailable = integrations.length === parsedEntries.length;
      } catch(e) { console.debug('[Storage] Integration list unavailable:', e?.code || e?.name || 'unknown'); }
      const intCount = integrationsAvailable ? integrations.length : null;
      // Supervisor host usage cannot be allocated to these overlapping scopes.
      // Show only measured category sizes; do not invent a residual system size.

      if (!current()) return;
      // Completeness applies to supported measurements/inventories, never Recorder size
      // nor add-on sizes, which are read on request.
      const hasData = diskTotal != null || diskUsed != null || diskFree != null ||
        addonSizes.length > 0 || backupSizes.length > 0 || integrations.length > 0;
      const complete = diskTotal > 0 && diskUsed != null && diskUsed <= diskTotal &&
        diskFree != null && diskFree <= diskTotal &&
        Boolean(osVersion) && addonsAvailable && backupsAvailable &&
        integrationsAvailable && backupSizes.every(b => b.measured && b.localSize !== null);
      this._storageResult = complete ? 'success' : hasData ? 'partial' : 'no_data';
      this._storageData = {
        source: 'supervisor', scope: hostname, unit: 'GiB', freeComputed: false,
        sourceEntityIds: [], diskTotal, diskUsed, diskFree,
        usedPercent: diskTotal > 0 && diskUsed != null ? smonRoundDown(diskUsed / diskTotal * 100) : null,
        categories: [
          { name: 'Backups', size: totalBackupsMB, color: '#9c27b0', icon: '\u{1F4BE}', items: backupSizes, measured: backupsAvailable && (backupSizes.length === 0 || backupSizes.some(b => b.localSize !== null)), partial: backupsMalformed || backupSizes.some(b => b.localSize === null) },
          { name: 'Database (Recorder)', size: 0, color: '#ff9800', icon: '\u{1F5C4}\uFE0F', measured: false },
          { name: 'Add-ons', size: 0, color: '#4caf50', icon: '\u{1F9E9}', items: addonSizes, measured: addonsAvailable && addonSizes.length === 0, partial: addonsMalformed },
          { name: 'Integrations', size: 0, color: '#2196f3', icon: '\u{1F50C}', intCount: intCount, measured: false },
          { name: 'System & Other', size: 0, color: '#607d8b', icon: '\u{1F5A5}', measured: false },
        ],
        addonsAvailable, backupsAvailable, measuredAt: this._now(),
        addons: addonSizes,
        backups: backupSizes,
        integrations: integrations,
        integrationsAvailable,
        dbSizeMB,
        totalAddonsMB: 0,
        totalBackupsMB,
        addonCount: addonSizes.length,
        intCount: intCount,
        osVersion,
        hostname: hostname
      };
    } catch (e) {
      if (!current()) return;
      console.error('[Storage Monitor] Error:', e);
      this._storageResult = 'error';
      this._storageData = { error: true };
    }

    if (!current()) return;
    this._loading = false;
    this._updateContent();
  }

  _fmtSize(mib) {
    // Supervisor byte adapters store these inventory values in MiB.
    return this._categorySize(mib);
  }

  _refreshStorageData() {
    const source = this._readsOwnStorage() ? this : this._sourceCard || this;
    if (source._hass?.user?.is_admin !== true || source._hass.user.is_active === false || !source._storageOnline()) return;
    // 5.4.6: a double tap (or a second press while reading) joins the running
    // read instead of starting the same requests again.
    if (source._storageRefreshBusy() && source._storageRefreshPending) return source._storageRefreshPending;
    source._lastDataFetch = Date.now();
    // The add-on sizes are measured again only for the open list, else when it is opened next.
    smonAddonSizes(this._hass).old = true;
    this._sizesWanted = this._activeTab === 'addons';
    this._openAddonSizes();
    const pending = source._storageRefreshPending = source._loadStorageData();
    const settled = () => { if (source._storageRefreshPending === pending) source._storageRefreshPending = null; };
    pending.then(settled, settled);
    return pending;
  }

  _adoptSourceSnapshot() {
    const source = this._sourceCard;
    if (!source || this._detached || this._readsOwnStorage()) return;
    const nativeAllowed = source._hass === this._hass && this._hass?.user?.is_admin === true && this._hass.user.is_active !== false && source._storageOnline();
    this._nativeSourceUuid = nativeAllowed ? source._nativeSourceUuid : undefined;
    // A Supervisor source card has no measurement: the window reads its own.
    if (!nativeAllowed || source._usesNativeStorage()) {
      this._nativeStatus = nativeAllowed ? source._nativeStatus : null;
      this._replacedEntry = nativeAllowed ? source._replacedEntry : null;
      this._nativeError = nativeAllowed ? source._nativeError : null;
    }
    const allowed = source._hass === this._hass && this._hass?.user?.is_admin === true &&
      this._hass.user.is_active !== false && source._storageOnline() &&
      source._storageContextKey() === this._storageContextKey();
    const data = allowed ? source._storageData : this._hass?.user?.is_admin === true ? null : {permissionDenied: true};
    if (data !== this._storageData) this._measuredFor = null;
    this._storageData = data;
    this._storageResult = allowed ? source._storageResult : 'not_checked';
    this._loading = allowed && source._loading;
    // Adopted values are no change.
    this._storageContext = this._storageContextKey();
    this._syncTrendContext();
    this._doUpdateContent();
  }

  // The full card in the shared dialog follows this card's hass and
  // measurement; a different user, connection or storage source closes it.
  _publishFullView() {
    const view = this._fullView;
    if (!view || this._publishingFull) return;
    const card = view._card, context = this._fullViewContext;
    if (!view.isConnected || !card) { this._fullView = null; return; }
    if (!this.isConnected || !this._hass || this._storageContextKey() !== context.key ||
        this._hass.connection !== context.connection || this._storageOnline() !== context.online || this._isAdmin() !== context.admin) {
      this._closeFullView(); return;
    }
    this._publishingFull = true;
    try {
      // The small card's name, then its title, then the tool name (card layout 1.0.1).
      const title = view.shadowRoot?.getElementById('t');
      if (title) title.textContent = SMON_L.displayNameFor(this) || String(this._config.title ?? 'Storage Monitor');
      if (context.config !== this._config) { context.config = this._config; card.setConfig(this._fullCardConfig()); }
      view.hass = this._hass;
      card._adoptSourceSnapshot();
    } finally { this._publishingFull = false; }
  }

  _closeFullView() {
    const view = this._fullView;
    if (!view) return;
    this._fullView = null;
    view.close();
  }

  _fullCardConfig() {
    const out = SMON_L.fullConfigFor(this._raw || {});
    const tabs = this._layout?.tabs || SMON_TABS;
    // Overview first; an explicit default_tab stays.
    if (out.default_tab === undefined) out.default_tab = tabs.includes('overview') ? 'overview' : tabs[0];
    out.show_support = false;
    return out;
  }

  _placementIdentityV53() {
    this._placementGuardV53 ||= createTariffGuardV3({getHass:()=>this._hass,
      getContext:()=>({config:this._config,variant:this._placementVariantV53||'compact',route:location.pathname+location.search+location.hash}),browser:window});
    return this._placementGuardV53;
  }
  _placementAllowedV53() {
    if (!this.isConnected || this._detached || this.preview || this._sourceCard || this._variant() !== 'full' ||
        this._hass?.user?.is_admin !== true || !this._storageOnline()) return false;
    const guard=this._placementIdentityV53(),token=guard.snapshot();
    return guard.available(token) && guard.current(token,true);
  }
  _placementConfigV53() {
    const variant=this.shadowRoot.querySelector('[data-storage-dashboard-variant]')?.value||this._placementVariantV53||'compact';
    // The sidebar panel's tab and title options are its own presentation: the
    // placed card follows the automatic rule (its window opens on Overview).
    // A dashboard card's own default_tab is kept; none is added.
    const config={...this._config};
    if (this.getRootNode()?.host?.localName==='ha-storage-monitor-panel') { delete config.default_tab; delete config.show_title; }
    return JSON.parse(JSON.stringify({...config, ...(this._usesNativeStorage() ? {backend_entry_id:this._nativeEntryId(),backend_source:this._nativeSourceChoice()||'auto'} : {}),type:'custom:ha-storage-monitor',variant}));
  }
  _stopPlacementV53() {
    if (!this._dashboardPlacementV53?.sourceDisconnected?.()) this._dashboardPlacementV53?.close();
    this._placementUnsubscribeV53?.();this._placementUnsubscribeV53=null;
    this._placementGuardV53?.dispose();this._placementGuardV53=null;
    this._dashboardPlacementMountV53?.remove();
  }
  _syncDashboardPlacementV53() {
    const root=this.shadowRoot;
    if (!this._placementAllowedV53()) {
      this._dashboardPlacementV53?.close();this._dashboardPlacementMountV53?.remove();
      root.querySelector('[data-storage-dashboard-footer]')?.remove();return;
    }
    const guard=this._placementIdentityV53();
    if (!this._placementUnsubscribeV53) this._placementUnsubscribeV53=guard.subscribe(()=>{
      this._dashboardPlacementV53?.close();this._syncDashboardPlacementV53();});
    let footer=root.querySelector('[data-storage-dashboard-footer]');
    if (!footer) {
      const card=root.querySelector('.card');if(!card)return;
      footer=this.ownerDocument.createElement('footer');footer.dataset.storageDashboardFooter='';
      const css=this.ownerDocument.createElement('style');
      css.textContent='[data-storage-dashboard-footer]{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 16px}[data-storage-dashboard-footer] button,[data-storage-dashboard-footer] select{min-width:44px;min-height:44px;max-width:100%;font:inherit;font-size:14px;color:var(--primary-text-color);background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:8px;padding:8px}[data-storage-dashboard-footer] :focus-visible{outline:3px solid var(--primary-color);outline-offset:2px}';
      const label=this.ownerDocument.createElement('label'),select=this.ownerDocument.createElement('select');
      select.dataset.storageDashboardVariant='';label.append(select);
      for (const value of ['button','tile','compact','full']) {const option=this.ownerDocument.createElement('option');option.value=value;select.append(option);}
      select.value=this._placementVariantV53||'compact';
      select.addEventListener('change',()=>{this._placementVariantV53=select.value;this._placementGuardV53?.observe();});
      const button=this.ownerDocument.createElement('button');button.type='button';button.dataset.storageDashboardAdd='';
      button.addEventListener('click',()=>{
        if (!this._placementAllowedV53()) {this._syncDashboardPlacementV53();return;}
        this._dashboardPlacementMountV53 ||= this.ownerDocument.createElement('div');root.append(this._dashboardPlacementMountV53);
        const raw=JSON.stringify(this._raw);
        this._dashboardPlacementV53 ||= createDashboardPlacementV53({host:this._dashboardPlacementMountV53,
          getHass:()=>this._placementAllowedV53()?this._hass:null,getCardConfig:()=>this._placementConfigV53(),
          getSourceKey:()=>this._placementIdentityV53().snapshot().epoch,createGuard:createTariffGuardV3,cardTypes:['custom:ha-storage-monitor'],
          findOpener:()=>[..._smonCards].find(card=>JSON.stringify(card._raw)===raw)?.shadowRoot.querySelector('[data-storage-dashboard-add]')});
        this._dashboardPlacementV53.open();
      });
      footer.append(css,label,button);card.append(footer);
    }
    footer.querySelector('select').setAttribute('aria-label',this._label('Dashboard card variant','Wariant karty na pulpicie'));
    // 5.4.6: the sizes use the editor's names in the user's language (Przycisk, Kafelek, Kompaktowa, Pełna).
    const sizes={button:['Button','Przycisk'],tile:['Tile','Kafelek'],compact:['Compact','Kompaktowa'],full:['Full','Pełna']};
    for (const option of footer.querySelectorAll('option')) option.textContent=this._label(...sizes[option.value]);
    footer.querySelector('[data-storage-dashboard-add]').textContent=this._label('Add to my dashboard','Dodaj do mojego pulpitu');
    if (this._dashboardPlacementMountV53 && !this._dashboardPlacementMountV53.isConnected) root.append(this._dashboardPlacementMountV53);
    this._dashboardPlacementV53?.update();
  }

  _press() { return createPressGuardV1(this.ownerDocument.defaultView); }

  _openFullView() {
    if (!this.isConnected || this._fullView || !this._hass) return;
    const opener = this.shadowRoot.querySelector('[data-hat-open]') || undefined;
    let view;
    _smonPendingSource = this;
    try {
      view = SMON_L.openFullCardDialog(this, SMON_TAG, this._fullCardConfig(),
        {hass: this._hass, title: String(this._config.title ?? 'Storage Monitor'), language: this._lang, opener});
    } finally { _smonPendingSource = null; }
    if (!view?.isConnected) return;
    // The held Enter or the second tap that opened the window must not close it or press what is in it.
    this._press().arm(); this._press().watch(view);
    this._fullView = view;
    this._fullViewContext = {key: this._storageContextKey(), connection: this._hass.connection, online: this._storageOnline(),
      admin: this._isAdmin(), config: this._config};
    view.addEventListener('closed', () => {
      this._press().arm();
      if (this._fullView === view) this._fullView = null;
      // The closed child keeps no session or measurement.
      if (view._card) { view._card.hass = null; view._card._sourceCard = null; view._card._storageData = null; }
    });
    this._publishFullView();
  }

  // Household members see entity details; administrators get the full card.
  _smallGesture(which) {
    const descriptor = SMON_L.tapAction(this._layout, which);
    if (descriptor.kind !== 'open-full') return SMON_L.fireTapAction(this, descriptor, null);
    const entityId = !this._isAdmin() ? (this._householdSnapshot() || smonEntitySnapshot(this._hass)).entityId : null;
    if (entityId) return SMON_L.fireTapAction(this, {kind: 'more-info', entityId}, null);
    this._openFullView();
    return true;
  }

  // Household members: null for the plain summary of the Integration entities,
  // otherwise only the disk this card is set to, or why it cannot be shown.
  _householdSnapshot() {
    const blocked = (en, pl, value = this._label('No data', 'Brak danych')) => ({pct: null, blocked: true, value, reason: this._label(en, pl)});
    if (!this._usesNativeStorage()) {
      // A pair of sensors is read for administrators only.
      return this._hasCapacitySelection() && smonEntityIds(this._hass).used_percent.length ?
        blocked('Administrator only', 'Tylko dla administratora', this._label('No access', 'Brak dostępu')) : null;
    }
    const choice = this._nativeSourceChoice(), entities = smonEntitySnapshot(this._hass, choice);
    if (!entities.disks) return null;
    if (entities.outdated) return {...blocked('Storage Monitor is being updated', 'Trwa aktualizacja Storage Monitora'), calm: true};
    // Home Assistant gives no attributes of an unavailable sensor, so no disk ID either: with a
    // chosen disk that is not among the live ones, an unavailable sensor is taken for it.
    const away = id => this._hass.states?.[id]?.state === 'unavailable', unavailable = () => this._label('Unavailable', 'Niedostępny');
    if (choice) return entities.missing ? blocked('The disk chosen for this card is not available', 'Dysk wybrany dla tej karty jest niedostępny',
      smonEntityIds(this._hass).used_percent.some(away) ? unavailable() : undefined) : entities;
    if (entities.disks > 1) return blocked('No disk is chosen for this card', 'Dla tej karty nie wybrano dysku');
    return away(entities.entityId) ? {...blocked('This disk cannot be read now', 'Tego dysku nie można teraz odczytać', unavailable()), entityId: entities.entityId} : null;
  }

  // Administrator: the card's own measurement (Supervisor, integration or the
  // chosen sensors). Before the first read the entities' last known values are used.
  _smallSnapshot() {
    if (!this._isAdmin()) return this._householdSnapshot();
    const s = this._smallState(), pl = this._lang === 'pl';
    const actions = [{id: 'refresh', label: pl ? 'Odśwież teraz' : 'Refresh now', icon: 'mdi:refresh',
      disabled: !this._storageOnline() || this._storageRefreshBusy()}];
    if (!s.valid) {
      if (['source_selection_required', 'selected_source_missing'].includes(this._usesNativeStorage() && this._nativeError)) {
        return {pct: null, blocked: true, value: pl ? 'Wybierz dysk' : 'Choose a disk', reason: s.reason, actions};
      }
      // Never the value of another disk than the one this card is set to.
      const native = this._usesNativeStorage(), choice = native ? this._nativeSourceChoice() : undefined, entities = smonEntitySnapshot(this._hass, choice);
      const other = native ? !choice && entities.disks > 1 : this._hasCapacitySelection();
      if (entities.pct !== null && !other) return {...entities, actions};
      if (entities.outdated && !this._loading) return {pct: null, blocked: true, value: s.qualityLabel,
        reason: this._label('Restart Home Assistant to finish the update', 'Uruchom ponownie Home Assistant, aby dokończyć aktualizację'), actions};
      // A disk that is away or replaced is not waiting for a measurement; the full card says what to do.
      const failed = native && this._nativeItem()?.error;
      if (['source_unavailable', 'source_replaced'].includes(failed)) return {pct: null, blocked: true, value: failed === 'source_replaced' ? this._label('Another disk', 'Inny dysk') : this._label('Unavailable', 'Niedostępny'),
        reason: this._label('Open the card to see why', 'Otwórz kartę, aby zobaczyć szczegóły'), actions};
      // Without the integration and without Supervisor no measurement will come, so do not say "Waiting".
      const final = s.status === 'error' || !this._storageOnline() || (s.d?.noSupervisor && this._needsIntegration());
      return {pct: null, value: final ? s.qualityLabel : '', reason: s.reason, actions};
    }
    const forecast = this._storageData?.forecastView?.fullInDays;
    return {pct: s.pct, forecastDays: Number.isFinite(forecast) ? forecast : null,
      free: this._copy(s.d?.freeComputed ? 'freeComputed' : 'free') + ': ' + s.free, actions};
  }

  _smallState() {
    const admin = this._hass?.user?.is_admin === true && this._hass.user.is_active !== false;
    const d = admin && this._storageOnline() ? this._storageData : null;
    const nativeFresh = d?.source !== 'local_fs_samples' || Number.isFinite(d.measuredAt) && d.measuredAt <= this._now() + SMON_CLOCK_SKEW_MS && this._now() - d.measuredAt <= 3600000;
    const valid = d && nativeFresh && !d.permissionDenied && !d.error && !d.noSupervisor &&
      Number.isFinite(d.diskUsed) && d.diskUsed >= 0 && ((Number.isFinite(d.diskTotal) && d.diskTotal > 0 && d.diskUsed <= d.diskTotal) ||
      (d.source === 'ha_entities' && d.diskTotal === null && Number.isFinite(d.diskFree) && d.diskFree >= 0));
    const bytes = value => typeof value === 'number' && Number.isFinite(value) && value >= 0
      ? (value > 0 && value < 0.1 ? '< 0.1 ' + (d.unit || 'GB') : this._formatUi().number(value, {maximumFractionDigits: 1, minimumFractionDigits: 1}) + ' ' + (d.unit || 'GB')) : this._copy('noData');
    const status = !admin ? 'not_checked' : !this._storageOnline() ? 'not_checked' :
      this._loading ? 'not_checked' : d?.permissionDenied || d?.error ? 'error' : valid ? 'partial' : 'no_data';
    const reason = !admin ? this._copy('admin') : !this._storageOnline() ? this._copy('offline') :
      this._loading ? this._copy('loading') : d?.permissionDenied ? this._copy('accessDenied') : d?.error ? this._copy('sourceError') :
      !valid && d?.noSupervisor && this._needsIntegration() ? this._copy('integrationRequired') : !valid ?
        (this._usesNativeStorage() ? this._nativeReason() : this._copy(this._hasCapacitySelection() ? 'invalidPair' : 'noSource')) :
        (this._usesNativeStorage() ? this._nativeReason() : this._copy(d.source === 'ha_entities' ? 'sourcePartial' : 'supervisorPartial'));
    const times = d?.source === 'ha_entities' && Array.isArray(d.sourceMeasuredAt) ? d.sourceMeasuredAt : Number.isFinite(d?.measuredAt) ? [d.measuredAt] : [];
    const identity = !admin ? '' : this._usesNativeStorage() ? d?.hostname || this._nativeItem()?.source.label || this._label('HA process filesystem', 'System plików procesu HA') : this._hasCapacitySelection() ? this._trendConfig().scope : d?.hostname || 'Supervisor';
    const qualityLabel = !admin || d?.permissionDenied ? this._copy('noAccess') : !this._storageOnline() ? this._copy('offlineShort') : createUiV3({language: this._lang}).status(status).label;
    return {d, valid, status, reason, times, identity, qualityLabel, used: valid ? bytes(d.diskUsed) : this._copy('noData'),
      free: valid ? bytes(d.diskFree) : this._copy('noData'), pct: valid && Number.isFinite(d.usedPercent) ? d.usedPercent : null};
  }

  _renderSmall() {
    _disconnectFamilyNavigation(this);
    const root = this.shadowRoot;
    let surface = root.getElementById('storage-small-surface');
    if (!surface) {
      this._unbindSmall?.(); this._unbindSmall = null;
      root.innerHTML = '<style>' + SMON_L.layoutCss + SMON_SMALL_CSS + '</style><div id="storage-small-surface"></div>';
      surface = root.getElementById('storage-small-surface');
      this._smallHtml = null;
    }
    const admin = this._isAdmin(), why = this._integrationState(), summary = smonSummary(this._hass, this._raw || {}, this._smallSnapshot(), why);
    const notLoaded = !!why, missing = this._missingEntityNotice();
    // An entity from this card's own YAML that no longer exists: the compact card
    // has room for the whole notice; a button or tile gets a short line and the rest in its tooltip.
    if (missing && this._variant() === 'compact') summary.notice = missing.long;
    else if (missing && !notLoaded) { summary.secondary = missing.line; if (summary.state !== 'error') summary.state = 'warn'; }
    surface.toggleAttribute('data-smon-missing', !!missing && !notLoaded && this._variant() !== 'compact');
    let label = '';
    if (notLoaded) {
      label = [(typeof this._layout?.name === 'string' && this._layout.name) || summary.name, summary.value,
        why === 'starting' || why === 'asking' ? '' : smonStateText(this._hass, why, this._lang === 'pl'), admin ? this._copy('openFull') : ''].filter(Boolean).join('. ');
    } else if (admin) {
      // The administrator's label keeps the 5.3 detail: source, used, free, quality, forecast and exact times.
      const s = this._smallState(), pct = s.pct === null ? this._copy('noData') : this._formatUi().number(s.pct) + '%';
      const forecastText = this.ownerDocument.createElement('span');
      forecastText.innerHTML = this._usesNativeStorage() ? this._nativeForecastHtml() : '';
      const exactTimes = s.times.map(time => Number.isFinite(time) ? this._trendDate(time, true) + ' · ' + new Date(time).toISOString() : this._copy('timeUnknown')).join(' / ');
      // Starts with the name the card shows, so the spoken label contains the visible one.
      label = [(typeof this._layout?.name === 'string' && this._layout.name) || summary.name, s.identity, this._copy('used') + ': ' + pct + ', ' + s.used,
        this._copy(s.d?.freeComputed ? 'freeComputed' : 'free') + ': ' + s.free, s.reason,
        forecastText.textContent, exactTimes, smonBackup(this._hass) ? summary.secondary : '', this._copy('openFull')].filter(Boolean).join('. ');
    }
    if (missing) label = [label || [(typeof this._layout?.name === 'string' && this._layout.name) || summary.name, summary.value].join('. '), missing.long].join('. ');
    const html = SMON_L.renderSummary(this._layout, summary, _esc);
    if (this._smallHtml === html + label) return;
    const active = root.activeElement, focusAction = active?.dataset?.hatAction, focusOpen = active?.hasAttribute?.('data-hat-open');
    this._unbindSmall?.();
    this._smallHtml = html + label;
    surface.innerHTML = html;
    const open = surface.querySelector('[data-hat-open]');
    if (open) {
      open.id = 'storage-open-full';
      if (label) { open.setAttribute('aria-label', label); open.setAttribute('title', label); }
      const gesture = which => SMON_L.tapAction(this._layout, which).kind !== 'none' ? () => this._smallGesture(which) : undefined;
      this._unbindSmall = SMON_L.bindCardActions(open, {tap: () => this._smallGesture('tap'), hold: gesture('hold'), doubleTap: gesture('double_tap')});
    }
    surface.querySelectorAll('[data-hat-action]').forEach(button => button.addEventListener('click', event => {
      event.stopPropagation();
      if (button.dataset.hatAction === 'refresh') this._refreshStorageData();
    }));
    const refocus = focusAction ? surface.querySelector('[data-hat-action="' + focusAction.replace(/[^a-z0-9_-]/gi, '') + '"]:not([disabled])') : focusOpen ? open : null;
    if (refocus) refocus.focus({preventScroll: true});
    else if ((focusAction || focusOpen) && open) open.focus({preventScroll: true});
  }

  _missingEntityNotice() {
    const missing = SMON_L.missingEntities(this._raw, this._hass);
    return missing.length ? SMON_L.missingEntityNotice(missing, {language: this._lang, admin: this._isAdmin()}) : null;
  }

  // Full card: the same notice as text above the content, gone when the entity is back.
  _syncMissingEntity(content) {
    const text = this._missingEntityNotice()?.long || '';
    let note = this.shadowRoot.querySelector('[data-smon-missing-entity]');
    if (!text) { note?.remove(); return; }
    if (!note) {
      note = this.ownerDocument.createElement('p');
      note.dataset.smonMissingEntity = ''; note.setAttribute('role', 'status');
      note.style.cssText = 'margin:12px 16px 0;padding:8px 12px;border-radius:8px;font-size:14px;line-height:20px;overflow-wrap:break-word;' +
        'background:var(--secondary-background-color,#f3f4f6);color:var(--primary-text-color,#111827);border-inline-start:4px solid var(--warning-color,#b45309)';
      content.before(note);
    }
    if (note.textContent !== text) note.textContent = text;
  }

  // While the integration is not loaded: the tabs and buttons that need it are not shown.
  _syncNotLoadedControls(notLoaded) {
    for (const control of this.shadowRoot.querySelectorAll('#refreshBtn,#cleanupBtn,.tabs')) {
      if (notLoaded) control.style.setProperty('display', 'none', 'important');
      else control.style.removeProperty('display');
    }
  }

  // Full card for household members (not administrators): the Integration's
  // own entities, which every signed-in user may read. No administrator request
  // and no administrator-only control; a row opens the entity details.
  _householdHtml() {
    const hass = this._hass, states = hass?.states || {}, ids = smonEntityIds(hass), format = this._formatUi();
    // 5.4.6: labels follow the user's language, not the server's; a name the user set is kept.
    const name = id => smonEntityLabel(hass, id, ['used_percent', 'full_in_days'].find(key => ids[key].includes(id)) ||
      ['database_size', 'last_backup', 'problem'].find(key => ids[key] === id), this._lang === 'pl');
    const number = id => { const state = _smonLive(states[id]), value = state ? Number(state.state) : NaN; return Number.isFinite(value) ? value : null; };
    const rows = [];
    const row = (id, value, level, bar = null, why = '') => rows.push('<li><button type="button" data-smon-entity="' + _esc(id) + '" data-level="' + level + '"' + (why ? ' data-explained' : '') + '>' +
      '<span class="smon-h-name">' + _esc(name(id)) + (why ? '<small class="smon-h-why" data-smon-why>' + _esc(why) + '</small>' : '') + '</span>' +
      (bar === null ? '' : '<span class="smon-h-bar" aria-hidden="true"><span style="width:' + Math.max(0, Math.min(100, bar)) + '%"></span></span>') +
      '<span class="smon-h-value">' + _esc(value) + '</span></button></li>');
    // 5.4.6: an entity without a value gets a row that says why and what to do.
    const explained = (id, key) => { const text = smonExplainUnknown(hass, key, states[id]); if (text) row(id, text.value, 'unknown', null, text.why); };
    for (const id of ids.used_percent) {
      const pct = number(id);
      if (pct !== null) row(id, format.number(smonRoundDown(pct)) + '%', pct >= 90 ? 'error' : pct >= 80 ? 'warn' : 'ok', pct);
      else explained(id, 'used_percent');
    }
    for (const id of ids.full_in_days) {
      const days = number(id), shown = days === null ? null : days < 1 ? smonRoundDown(days) : Math.floor(days + 1e-9);
      if (days !== null) row(id, this._label('About ', 'Ok. ') + format.number(shown) + ' ' + this._days(shown), days < 30 ? 'error' : days < 60 ? 'warn' : 'ok');
      else explained(id, 'full_in_days');
    }
    const database = smonDatabaseSize(hass);
    if (database) row(ids.database_size, this._fmtSize(database.mib), 'ok');
    else if (ids.database_size) explained(ids.database_size, 'database_size');
    const backup = smonBackup(hass);
    if (backup?.failed) row(ids.last_backup, this._label('Failed', 'Nieudana'), 'error', null,
      this._label('Ask an administrator to check Settings → System → Backups.', 'Poproś administratora o sprawdzenie kopii w menu Ustawienia → System → Kopie zapasowe.'));
    else if (backup?.last) row(ids.last_backup, format.date(backup.last, true) + ' ' + format.clock(backup.last), 'ok');
    else if (ids.last_backup) explained(ids.last_backup, 'last_backup');
    const problem = _smonLive(ids.problem && states[ids.problem]);
    if (problem) row(ids.problem, problem.state === 'on' ? this._label('Problem', 'Problem') : this._label('OK', 'OK'), problem.state === 'on' ? 'error' : 'ok',
      null, smonExplainUnknown(hass, 'problem', problem)?.why || '');
    else if (ids.problem) explained(ids.problem, 'problem');
    if (!rows.length && (this._integrationState() === 'absent' || smonCardOnly(hass) && !hass.config.components.includes('hassio'))) {
      // Card-only without Supervisor: an administrator account would not show data either.
      return `<div data-smon-card-only style="text-align:center;padding:48px 24px;color:var(--bento-text-secondary,#64748B)">
        <div style="font-size:48px;margin-bottom:16px">\u{1F4E6}</div>
        <div style="font-size:18px;font-weight:600;color:var(--bento-text,#1E293B);margin-bottom:8px">${this._label('No storage data yet', 'Brak danych o dysku')}</div>
        <div style="max-width:400px;margin:0 auto;line-height:1.5">${this._label('Storage Monitor shares disk data with household members through its integration, which is not set up yet. An administrator can add it.', 'Storage Monitor udostępnia dane o dysku domownikom przez swoją integrację, której jeszcze nie skonfigurowano. Może ją dodać administrator.')}</div>
      </div>`;
    }
    if (!rows.length) {
      return `<div style="text-align:center;padding:48px 24px;color:var(--bento-text-secondary,#64748B)">
        <div style="font-size:48px;margin-bottom:16px">\u{1F4E6}</div>
        <div style="font-size:18px;font-weight:600;color:var(--bento-text,#1E293B);margin-bottom:8px">${this._t.supervisorAccessRequired}</div>
        <div style="max-width:400px;margin:0 auto;line-height:1.5">${this._t.supervisorAccessRequiredDesc}</div>
      </div>`;
    }
    return '<style>.smon-household{list-style:none;margin:0;padding:0 16px 16px}.smon-household li{border-bottom:1px solid var(--divider-color,var(--bento-border))}' +
      '.smon-household li:last-child{border-bottom:0}.smon-household button{display:flex;align-items:center;gap:12px;inline-size:100%;min-block-size:48px;padding:10px 0;' +
      'background:none;border:0;color:var(--primary-text-color,var(--bento-text));font:inherit;font-size:14px;text-align:start;cursor:pointer}' +
      '.smon-household button:focus-visible{outline:2px solid var(--primary-color);outline-offset:2px}.smon-h-name{flex:1;min-inline-size:0;overflow-wrap:anywhere}' +
      '.smon-h-value{font-weight:600;white-space:nowrap}.smon-h-why{display:block;margin-block-start:2px;font-size:12px;font-weight:400;line-height:1.35;color:var(--secondary-text-color,var(--bento-text-secondary))}' +
      '.smon-household-note{margin:0;padding:8px 16px 16px;font-size:12px;line-height:1.35;color:var(--secondary-text-color,var(--bento-text-secondary))}' +
      '.smon-h-bar{flex:0 0 72px;block-size:6px;border-radius:3px;overflow:hidden;background:var(--divider-color,var(--bento-border))}' +
      '.smon-h-bar span{display:block;block-size:100%;background:var(--success-color,#43a047)}[data-level=warn] .smon-h-bar span{background:var(--warning-color,#ffa600)}' +
      '[data-level=error] .smon-h-bar span{background:var(--error-color,#db4437)}' +
      '@container (max-width: 360px){.smon-h-bar{display:none}}' +
      // Narrow: the explanation has the whole width under the name and the value.
      '@container (max-width: 400px){.smon-household button[data-explained]{display:grid;grid-template-columns:minmax(0,1fr) auto;row-gap:2px}' +
      '[data-explained] .smon-h-name{display:contents}[data-explained] .smon-h-why{grid-column:1/-1;grid-row:2;margin:0}' +
      '[data-explained] .smon-h-value{grid-column:2;grid-row:1}}</style><ul class="smon-household">' + rows.join('') + '</ul>' +
      // 5.4.6: why the administrator controls are missing here, as text (no dead controls).
      '<p class="smon-household-note" data-smon-admin-note>' + _esc(this._label('Values are read automatically every 30 minutes. The cleanup review, measured history and notification settings are for administrators.',
        'Wartości są odczytywane automatycznie co 30 minut. Przegląd porządków, zmierzona historia i ustawienia powiadomień są dla administratorów.')) + '</p>';
  }

  _openCleanup() {
    if (this._hass?.user?.is_admin !== true || this._hass.user.is_active === false || !this._storageOnline()) return;
    this._cleanupOpen = true;
    this._legacyTab = null;
    this._doUpdateContent();
    this.shadowRoot.getElementById('closeCleanup')?.focus({preventScroll: true});
  }

  _renderCleanupAction(d) {
    return '<section aria-labelledby="cleanup-title"><div class="storage-action-heading"><h3 id="cleanup-title">' +
      this._copy('cleanup') + '</h3><button type="button" id="closeCleanup">' + this._copy('close') +
      '</button></div><p>' + this._copy('cleanupHelp') + '</p>' + this._renderCleanup(d) + '</section>';
  }

  _renderResources(d) {
    return '<details data-resources ' + (this._resourcesOpen ? 'open' : '') + '><summary>' + this._copy('topConsumers') +
      '</summary><p>' + this._copy('rankingScope') + '</p>' + this._renderTopConsumers(d) + '</details>' + this._renderFiles(d);
  }

  _renderSourceDetails(d) {
    if (d.source === 'local_fs_samples') return '<details class="storage-help" data-storage-details="source"><summary>' + this._copy('sourceDetails') + ': ' + _esc(d.hostname) + ' · ' + this._timeMarkup(d.measuredAt) + '</summary><p>' + _esc(this._nativeReason()) + '</p><p>' + this._label('Available free and reserved space are separate measurements from the same atomic sample.', 'Wolne dostępne i zarezerwowane miejsce są osobnymi wartościami z tej samej atomowej próbki.') + '</p><p>' + this._nativeForecastHtml() + '</p><p>' + this._copy('noCulprit') + '</p></details>';
    const entity = d.source === 'ha_entities';
    const times = entity ? d.sourceMeasuredAt : [d.measuredAt];
    const labels = entity ? d.sourceEntityIds : [this._label('Last successful read:', 'Ostatni udany odczyt:')];
    const source = entity ? d.scope : 'Home Assistant / Supervisor';
    return '<details class="storage-help" data-storage-details="source"><summary>' + this._copy('sourceDetails') +
      ': ' + _esc(source || this._copy('noData')) + ' · ' + times.map(time => this._timeMarkup(time)).join(' / ') + '</summary><p>' + (entity && d.diskTotal === null && d.diskUsed !== null ? this._label('Used and free space come from two confirmed sensors. Total capacity is unknown.', 'Zajęte i wolne miejsce pochodzą z dwóch potwierdzonych czujników. Pojemność jest nieznana.') : this._copy(entity ? 'selectedHelp' : 'supervisorHelp')) +
      '</p>' + (d.freeComputed ? '<p>' + this._copy('freeHelp') + '</p>' : '') +
      (entity && d.diskUsed === null ? '<p>' + this._copy('invalidPair') + '</p>' : '') +
      times.map((time, index) => '<p><code>' + _esc(labels[index]) + '</code> · ' +
        _esc(d.sourceUnits?.[index] || 'GB') + ' · ' + this._timeMarkup(time) +
        (Number.isFinite(time) ? '<br>' + _esc(this._trendDate(time, true)) + ' · ' + _esc(new Date(time).toISOString()) : '') + '</p>').join('') +
      '<p>' + this._copy('noCulprit') + '</p>' +
      (entity ? '<p>' + this._copy('rankingScope') + '</p>' : '<p>' + this._copy('serverRead') + '</p>') + '</details>';
  }


  _render() {
    if (!this._hass) return;
    if (this._variant() !== 'full') { this._renderSmall(); return; }
    const familyFocus = _rememberFamilyFocus(this);
    // Administrator-only controls (cleanup review, Refresh, the five
    // administrator views) are left out for other users, not shown disabled.
    const admin = this._isAdmin();
    let html = `
      <style>${HA_STORAGE_MONITOR_BENTO_CSS}
${createUiV3({language:this._lang}).css}
${STORAGE_HISTORY_CSS}
/* === HA Tools split — premium banners (donate / intro / prereq) === */

/* Donation footer — diamond top */
.donate-section {  margin: 24px 0 4px; padding: 20px 24px; position: relative; overflow: hidden;  background: linear-gradient(135deg, rgba(99,102,241,0.06), rgba(236,72,153,0.06));  border: 1px solid rgba(99,102,241,0.18); border-radius: var(--bento-radius-md, 18px);  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 18px;  font-family: 'Inter', -apple-system, sans-serif;}
.donate-section:not([data-source="own-card"])::before {  content: ''; position: absolute; top: 0; left: 0; right: 0; height: 3px;  background: linear-gradient(90deg, #6366f1, #8b5cf6, #ec4899);}

.donate-section h3 {  margin: 0 0 6px; font-size: 16px; font-weight: 700; letter-spacing: -0.02em;  background: linear-gradient(135deg, #6366f1, #ec4899);  -webkit-background-clip: text; background-clip: text; color: transparent;}
.donate-section p { margin: 0; font-size: 13px; line-height: 1.55; color: var(--bento-text-secondary, #57534e); letter-spacing: -0.005em; }

:host(.bento-dark) .donate-section { background: linear-gradient(135deg, rgba(129,140,248,0.10), rgba(244,114,182,0.10)); border-color: rgba(129,140,248,0.25); }
:host(.bento-dark) .donate-section h3 { background: linear-gradient(135deg, #a5b4fc, #f9a8d4); -webkit-background-clip: text; background-clip: text; color: transparent; }
:host(.bento-dark) .donate-section p { color: #d6d3d1; }
@container (max-width: 600px) {  .donate-section { flex-direction: column; text-align: center; padding: 18px; } }

/* First-run intro banner — premium */
.intro-banner {  position: relative; padding: 18px 52px 18px 22px; margin: 0 0 18px;  background: linear-gradient(135deg, rgba(99,102,241,0.08), rgba(236,72,153,0.06));  border: 1px solid rgba(99,102,241,0.20);  border-radius: var(--bento-radius-sm, 12px);  font-size: 13px; line-height: 1.55; overflow: hidden;  font-family: 'Inter', sans-serif; letter-spacing: -0.005em;  animation: bentoSlideIn 0.4s cubic-bezier(0.4, 0, 0.2, 1);}
.intro-banner::before {  content: ''; position: absolute; top: 0; left: 0; right: 0; height: 3px;  background: linear-gradient(90deg, #6366f1, #8b5cf6, #ec4899);}

:host(.bento-dark) .intro-banner { background: linear-gradient(135deg, rgba(129,140,248,0.14), rgba(244,114,182,0.10)); border-color: rgba(129,140,248,0.30); }

:host {
  --bento-primary: #3B82F6;
  --bento-primary-hover: #2563EB;
  --bento-primary-light: rgba(59, 130, 246, 0.08);
  --bento-success: #10B981;
  --bento-success-light: rgba(16, 185, 129, 0.08);
  --bento-error: #EF4444;
  --bento-error-light: rgba(239, 68, 68, 0.08);
  --bento-warning: #F59E0B;
  --bento-warning-light: rgba(245, 158, 11, 0.08);
  --bento-bg: var(--primary-background-color, #F8FAFC);
  --bento-card: var(--card-background-color, #FFFFFF);
  --bento-border: var(--divider-color, #E2E8F0);
  --bento-text: var(--primary-text-color, #1E293B);
  --bento-text-secondary: var(--secondary-text-color, #64748B);
  --bento-text-muted: var(--disabled-text-color, #94A3B8);
  --bento-radius-xs: 6px;
  --bento-radius-sm: 10px;
  --bento-radius-md: 16px;
  --bento-shadow-sm: 0 1px 3px rgba(0,0,0,0.04), 0 1px 2px rgba(0,0,0,0.06);
  --bento-shadow-md: 0 4px 12px rgba(0,0,0,0.05), 0 2px 4px rgba(0,0,0,0.04);
  --bento-shadow-lg: 0 8px 25px rgba(0,0,0,0.06), 0 4px 10px rgba(0,0,0,0.04);
  --bento-transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

.card, .ha-card, ha-card, .card {
  background: var(--bento-card) !important;
  border: 1px solid var(--bento-border) !important;
  border-radius: var(--bento-radius-md) !important;
  box-shadow: var(--bento-shadow-sm) !important;
  font-family: 'Inter', sans-serif !important;
  color: var(--bento-text) !important;
  overflow: visible;
  padding: 20px;
}

.card-header, .header, h1, h2, h3 {
  color: var(--bento-text) !important;
  font-family: 'Inter', sans-serif !important;
}
.card-header, .header {
  border-bottom: 1px solid var(--bento-border) !important;
  padding-bottom: 12px !important;
  margin-bottom: 16px !important;
}

.tabs {
  display: flex;
  gap: 4px;
  border-bottom: 2px solid var(--bento-border);
  padding: 0 4px;
  margin-bottom: 20px;
  overflow-x: auto;
}
.tab, .tab-button {
  padding: 10px 18px;
  border: none;
  background: transparent;
  cursor: pointer;
  font-size: 13px;
  font-weight: 500;
  font-family: 'Inter', sans-serif;
  color: var(--bento-text-secondary);
  border-bottom: 2px solid transparent;
  margin-bottom: -2px;
  transition: var(--bento-transition);
  white-space: nowrap;
  border-radius: 0;
}
.tab:hover {
  color: var(--bento-primary);
  background: var(--bento-primary-light);
}
.tab.active {
  color: var(--bento-primary);
  border-bottom-color: var(--bento-primary);
  background: rgba(59, 130, 246, 0.04);
  font-weight: 600;
}

@keyframes bentoFadeIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }

button, .btn {
  font-family: 'Inter', sans-serif;
  font-size: 13px;
  font-weight: 500;
  border-radius: var(--bento-radius-xs);
  transition: var(--bento-transition);
  cursor: pointer;
}
button.active, .btn.active {
  background: var(--bento-primary) !important;
  color: white !important;
  border-color: var(--bento-primary) !important;
  box-shadow: 0 2px 8px rgba(59, 130, 246, 0.25);
}

.tag {
  padding: 4px 10px;
  border-radius: 20px;
  font-size: 11px;
  font-weight: 600;
  font-family: 'Inter', sans-serif;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

/* Tables */
table { width: 100%; border-collapse: separate; border-spacing: 0; font-family: 'Inter', sans-serif; }
th { background: var(--bento-bg); color: var(--bento-text-secondary); font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; padding: 10px 14px; text-align: left; border-bottom: 2px solid var(--bento-border); }
td { padding: 12px 14px; border-bottom: 1px solid var(--bento-border); color: var(--bento-text); font-size: 13px; }
tr:hover td { background: var(--bento-primary-light); }
tr:last-child td { border-bottom: none; }

/* Inputs & selects */
input, select, textarea {
  font-family: 'Inter', sans-serif;
  font-size: 13px;
  padding: 8px 12px;
  border: 1.5px solid var(--bento-border);
  border-radius: var(--bento-radius-xs);
  background: var(--bento-card);
  color: var(--bento-text);
  transition: var(--bento-transition);
  outline: none;
}
input:focus, select:focus, textarea:focus {
  border-color: var(--bento-primary);
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.1);
}

.stat {
  background: var(--bento-card);
  border: 1px solid var(--bento-border);
  border-radius: var(--bento-radius-sm);
  padding: 16px;
  transition: var(--bento-transition);
}
.stat:hover { box-shadow: var(--bento-shadow-md); transform: translateY(-1px); }

/* Canvas override (prevent Bento CSS from distorting charts) */
canvas {
  max-width: 100% !important;
  height: auto !important;
  width: auto !important;
  border: none !important;
}

.empty-state {
  text-align: center;
  padding: 48px 24px;
  color: var(--bento-text-secondary);
  font-size: 14px;
}

/* Scrollbar */
::-webkit-scrollbar { width: 6px; height: 6px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: var(--bento-border); border-radius: 3px; }
::-webkit-scrollbar-thumb:hover { background: var(--bento-text-muted); }

:host {
  --bento-bg: var(--primary-background-color, #F8FAFC);
  --bento-card: var(--card-background-color, #FFFFFF);
  --bento-primary: #3B82F6;
  --bento-primary-hover: #2563EB;
  --bento-text: var(--primary-text-color, #1E293B);
  --bento-text-secondary: var(--secondary-text-color, #64748B);
  --bento-border: var(--divider-color, #E2E8F0);
  --bento-success: #10B981;
  --bento-warning: #F59E0B;
  --bento-error: #EF4444;
  --bento-radius-sm: 10px;
  --bento-radius-xs: 6px;
  --bento-shadow-sm: 0 1px 3px rgba(0,0,0,0.04), 0 1px 2px rgba(0,0,0,0.02);
  --bento-shadow-md: 0 4px 12px rgba(0,0,0,0.06);
  --bento-transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  display: block;
  color-scheme: light dark;
}
* { box-sizing: border-box; }

.card {
  background: var(--bento-card); border-radius: var(--bento-radius-sm); box-shadow: var(--bento-shadow-sm);
  padding: 28px; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  color: var(--bento-text); border: 1px solid var(--bento-border); animation: fadeSlideIn 0.4s ease-out;
}
.card-header { font-size: 20px; font-weight: 700; margin-bottom: 20px; color: var(--bento-text); letter-spacing: -0.01em; display: flex; justify-content: space-between; align-items: center; }
.card-header h2 { font-size: 20px; font-weight: 700; color: var(--bento-text); margin: 0; letter-spacing: -0.01em; }
.title { font-size: 20px; font-weight: 700; color: var(--bento-text); letter-spacing: -0.01em; }
.header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; }
.tabs { display: flex; gap: 4px; border-bottom: 2px solid var(--bento-border); margin-bottom: 24px; overflow-x: auto; padding-bottom: 0; }
.tab, .tab-button { padding: 10px 20px; border: none; background: transparent; color: var(--bento-text-secondary); cursor: pointer; font-size: 14px; font-weight: 500; border-bottom: 2px solid transparent; transition: var(--bento-transition); white-space: nowrap; margin-bottom: -2px; border-radius: 8px 8px 0 0; font-family: 'Inter', sans-serif; }
.tab.active { color: var(--bento-primary); border-bottom-color: var(--bento-primary); background: rgba(59, 130, 246, 0.04); }
.tab:hover { color: var(--bento-primary); background: rgba(59, 130, 246, 0.04); }

button, .btn { padding: 9px 16px; border: 1.5px solid var(--bento-border); background: var(--bento-card); color: var(--bento-text); border-radius: var(--bento-radius-sm); cursor: pointer; font-size: 13px; font-weight: 500; font-family: 'Inter', sans-serif; transition: var(--bento-transition); }
button:hover, .btn:hover { background: var(--bento-bg); border-color: var(--bento-primary); color: var(--primary-text); }
button.active, .btn.active { background: var(--bento-primary); color: white; border-color: var(--bento-primary); box-shadow: 0 2px 8px rgba(59, 130, 246, 0.25); }

input[type="text"], input[type="number"], input[type="date"], input[type="time"], input[type="email"], input[type="search"], select, textarea { padding: 9px 14px; border: 1.5px solid var(--bento-border); border-radius: var(--bento-radius-sm); font-size: 13px; background: var(--bento-card); color: var(--bento-text); font-family: 'Inter', sans-serif; transition: var(--bento-transition); outline: none; }
input[type="text"]:focus, input[type="number"]:focus, input[type="date"]:focus, input[type="time"]:focus, select:focus, textarea:focus { border-color: var(--bento-primary); box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.1); }
input::placeholder { color: var(--bento-text-secondary); opacity: 0.7; }

label { display: block; font-size: 12px; font-weight: 600; color: var(--bento-text-secondary); margin-bottom: 6px; text-transform: uppercase; letter-spacing: 0.03em; }

textarea { min-height: 80px; resize: vertical; }

.stat { background: var(--bento-bg); border-radius: var(--bento-radius-sm); padding: 16px; border: 1px solid var(--bento-border); transition: var(--bento-transition); text-align: center; }
.stat:hover { border-color: var(--bento-primary); box-shadow: var(--bento-shadow-md); transform: translateY(-1px); }

.entity-table, .table { width: 100%; border-collapse: separate; border-spacing: 0; margin-bottom: 16px; }
.entity-table th, .table th, table th { text-align: left; padding: 12px 16px; border-bottom: 2px solid var(--bento-border); font-weight: 600; color: var(--bento-text-secondary); background: var(--bento-bg); cursor: pointer; user-select: none; white-space: nowrap; font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; transition: var(--bento-transition); font-family: 'Inter', sans-serif; }
.entity-table th:first-child, .table th:first-child, table th:first-child { border-radius: var(--bento-radius-xs) 0 0 0; }
.entity-table th:last-child, .table th:last-child, table th:last-child { border-radius: 0 var(--bento-radius-xs) 0 0; }
.entity-table th:hover, .table th:hover, table th:hover { background: rgba(59, 130, 246, 0.06); color: var(--primary-text); }
.entity-table th.sorted, .table th.sorted, table th.sorted { background: rgba(59, 130, 246, 0.08); color: var(--bento-primary); }
.entity-table td, .table td, table td { padding: 12px 16px; border-bottom: 1px solid var(--bento-border); color: var(--bento-text); font-size: 13px; font-family: 'Inter', sans-serif; }
.entity-table tr:hover, .table tbody tr:hover, table tr:hover { background: rgba(59, 130, 246, 0.03); }
.table-container { overflow-x: auto; border-radius: var(--bento-radius-sm); border: 1px solid var(--bento-border); }

.section { margin-bottom: 24px; }
.section h3 { font-size: 16px; font-weight: 600; color: var(--bento-text); margin-bottom: 12px; letter-spacing: -0.01em; }

.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; }

.panels { display: flex; gap: 12px; }

.list-item { padding: 12px 16px; cursor: pointer; border-bottom: 1px solid var(--bento-border); display: flex; align-items: center; gap: 10px; transition: var(--bento-transition); font-family: 'Inter', sans-serif; }
.list-item:hover { background: rgba(59, 130, 246, 0.04); }
.list-item.selected { background: rgba(59, 130, 246, 0.08); border-left: 3px solid var(--bento-primary); }

.details { background: var(--bento-bg); border-radius: var(--bento-radius-sm); padding: 16px; border: 1px solid var(--bento-border); }

.column { min-width: 260px; background: var(--bento-bg); border-radius: var(--bento-radius-sm); padding: 12px; border: 1px solid var(--bento-border); }

.calendar { margin-top: 16px; }

.name { font-weight: 500; color: var(--bento-text); flex: 1; }

canvas { width: 100%; height: 200px; border: 1px solid var(--bento-border); border-radius: var(--bento-radius-sm); margin-bottom: 16px; }

.empty, .empty-state { text-align: center; padding: 48px 24px; color: var(--bento-text-secondary); font-size: 14px; font-family: 'Inter', sans-serif; }

.spinner { width: 32px; height: 32px; border: 3px solid var(--bento-border); border-top: 3px solid var(--bento-primary); border-radius: 50%; animation: spin 0.8s linear infinite; margin: 24px auto; }

.controls { display: flex; gap: 10px; margin-bottom: 20px; flex-wrap: wrap; align-items: center; }

.list { border: 1px solid var(--bento-border); border-radius: var(--bento-radius-sm); overflow: hidden; }

@keyframes fadeSlideIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
@keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }

::-webkit-scrollbar { width: 6px; height: 6px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: var(--bento-border); border-radius: 3px; }
::-webkit-scrollbar-thumb:hover { background: var(--bento-text-secondary); }

@container (max-width: 768px) {
  .card { padding: 16px; }

  .panels { flex-direction: column; }

  .column { min-width: unset; }
}

/* ===== STORAGE MONITOR SPECIFIC ===== */
.disk-gauge { display: flex; align-items: center; gap: 24px; width: 100%; max-width: 100%; min-width: 0; overflow: hidden; margin-bottom: 20px; padding: 16px; background: var(--bento-bg); border-radius: var(--bento-radius-sm); border: 1px solid var(--bento-border); }
.gauge-ring { position: relative; width: 120px; height: 120px; flex-shrink: 0; }
.gauge-ring svg { width: 120px; height: 120px; transform: rotate(-90deg); }
.gauge-bg { fill: none; stroke: var(--bento-border); stroke-width: 8; }
.gauge-fill { fill: none; stroke-width: 8; stroke-linecap: round; transition: stroke-dasharray 0.8s cubic-bezier(0.4, 0, 0.2, 1); }
.gauge-text { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); text-align: center; }
.gauge-pct { font-size: 24px; font-weight: 700; color: var(--bento-text); font-family: 'Inter', sans-serif; line-height: 1.2; }
.gauge-label { font-size: 11px; color: var(--bento-text-secondary); text-transform: uppercase; letter-spacing: 0.5px; }
.gauge-info { flex: 1; min-width: 0; width: 100%; }
.gi-row { display: flex; justify-content: space-between; gap: 12px; min-width: 0; padding: 6px 0; border-bottom: 1px solid var(--bento-border); font-size: 13px; color: var(--bento-text-secondary); }
.gi-row:last-child { border-bottom: none; }
.gi-row span:first-child { min-width: 50px; text-align: start; }
.gi-why { padding-top: 6px; text-align: start; }
.gi-val { min-width: 0; font-weight: 600; color: var(--bento-text); white-space: normal; overflow-wrap: anywhere; word-break: break-word; text-align: right; }

/* HA Sections can be narrow inside a wide desktop viewport. Container queries
   therefore follow the card width instead of the browser width. */
@container (max-width: 420px) {
  .disk-gauge { flex-direction: column; gap: 12px; text-align: center; }
  .gauge-ring, .gauge-ring svg { width: 100px; height: 100px; }
  .gauge-pct { font-size: 20px; }
  .gi-row { font-size: 12px; }
}

.treemap { display: flex; height: 32px; border-radius: var(--bento-radius-xs); overflow: hidden; margin-bottom: 16px; gap: 2px; }
.treemap-cell { display: flex; align-items: center; justify-content: center; color: white; font-size: 11px; font-weight: 600; text-shadow: 0 1px 2px rgba(0,0,0,0.3); min-width: 4px; border-radius: 3px; padding: 0 4px; white-space: nowrap; overflow: hidden; }

.cat-list { margin-bottom: 16px; }
.cat-item { display: flex; align-items: center; gap: 10px; padding: 10px 0; border-bottom: 1px solid var(--bento-border); }
.cat-item:last-child { border-bottom: none; }
.cat-dot { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
.cat-icon { font-size: 18px; flex-shrink: 0; }
.cat-info { flex: 1; min-width: 0; }
.cat-name { font-size: 13px; font-weight: 500; color: var(--bento-text); }
.cat-size { font-size: 12px; color: var(--bento-text-secondary); }
.cat-bar { width: 80px; height: 6px; background: var(--bento-border); border-radius: 3px; overflow: hidden; flex-shrink: 0; }
.cat-bar-fill { height: 100%; border-radius: 3px; transition: width 0.6s cubic-bezier(0.4, 0, 0.2, 1); }

.size-bar { display: inline-block; height: 8px; border-radius: 4px; vertical-align: middle; }

.table-container { overflow-x: auto; margin-bottom: 16px; }

.suggestion { padding: 16px; background: var(--bento-bg); border-radius: var(--bento-radius-sm); border: 1px solid var(--bento-border); margin-bottom: 10px; }

.suggestion.warn { border-left: 3px solid var(--bento-warning); background: var(--bento-warning-light); }
.suggestion-title { font-weight: 600; font-size: 14px; color: var(--bento-text); margin-bottom: 4px; }
.suggestion-desc { font-size: 13px; color: var(--bento-text-secondary); }
.suggestion-savings { font-size: 12px; color: var(--primary-text); font-weight: 500; margin-top: 6px; }

:host(.bento-dark) {
    --bento-bg: var(--primary-background-color, #1a1a2e);
    --bento-card: var(--card-background-color, #16213e);
    --bento-text: var(--primary-text-color, #e2e8f0);
    --bento-text-secondary: var(--secondary-text-color, #94a3b8);
    --bento-border: var(--divider-color, #334155);
    --bento-shadow-sm: 0 1px 3px rgba(0,0,0,0.3);
    --bento-shadow-md: 0 4px 12px rgba(0,0,0,0.4);
  }

        /* === NARROW CARD (container width, not viewport) === */
        @container (max-width: 768px) {
          .tabs { flex-wrap: nowrap; overflow-x: auto; -webkit-overflow-scrolling: touch; gap: 2px; }
          .tab, .tab-button { padding: 6px 10px; font-size: 12px; white-space: nowrap; }
          .card { padding: 14px; }

          .panels { flex-direction: column; }
          .column { min-width: unset; }
          h2 { font-size: 18px; }
          h3 { font-size: 15px; }
          .disk-gauge { gap: 16px; }
          .gauge-ring { width: 100px; height: 100px; }
          .gauge-ring svg { width: 100px; height: 100px; }
          .gi-row { font-size: 12px; }
        }
        @container (max-width: 480px) {
          .tabs { gap: 1px; }
          .tab, .tab-button { padding: 5px 6px; font-size: 10px; }

          .disk-gauge { flex-direction: column; gap: 12px; text-align: center; }
          .gauge-ring { width: 100px; height: 100px; }
          .gauge-ring svg { width: 100px; height: 100px; }
          .gauge-pct { font-size: 20px; }
        }

${_FAMILY_CONTROL_CSS}
${STORAGE_PRESENTATION_CSS}
</style>
      
        <ha-card class="card">
          <div class="card-header">
            <h2><ha-icon icon="mdi:harddisk" aria-hidden="true"></ha-icon>${_esc(this._config.title ?? this._t.title)}</h2>${admin ? `
            <button type="button" class="storage-secondary" id="cleanupBtn" ${!this._storageOnline() ? 'disabled' : ''}>${this._copy('cleanup')}</button>
            <button class="refresh-btn" id="refreshBtn" aria-label="${this._label('Refresh storage data', 'Odśwież dane dysku')}"><span class="refresh-icon" aria-hidden="true">\u{1F504}</span> ${this._t.refresh}</button>` : ''}
          </div>${admin ? `
          <div class="tabs" role="tablist">
            <button class="tab-button active" data-tab="overview" role="tab" aria-label="${this._label('Overview', 'Przegląd')}">${this._label('Overview', 'Przegląd')}</button>
            <button class="tab-button" data-tab="addons" role="tab" aria-label="${this._label('Add-ons and integrations', 'Dodatki (aplikacje) i integracje')}">${this._label('Add-ons & integrations', 'Dodatki (aplikacje) i integracje')}</button>
            <button class="tab-button" data-tab="backups" role="tab" aria-label="${this._label('Backups', 'Kopie zapasowe')}">${this._label('Backups', 'Kopie zapasowe')}</button>
            <button class="tab-button" data-tab="files" role="tab" aria-label="${this._copy('resources')}">${this._copy('resources')}</button>
            <button class="tab-button" data-tab="trend" role="tab" aria-label="${this._label('Measured history', 'Zmierzona historia')}">${this._label('Measured history', 'Zmierzona historia')}</button>
          </div>` : ''}
          <div id="content"></div>
          ${admin && this._config?.show_support !== false && !this._supportDismissed && !storageMonitorSupportDismissed() ? (this._lang === 'pl' ? STORAGE_MONITOR_DONATE_HTML.replace('Optional support for HA Tools', 'Opcjonalne wsparcie HA Tools').replace('Dismiss support link', 'Ukryj link wsparcia') : STORAGE_MONITOR_DONATE_HTML) : ''}
        
        </ha-card>
      
    `;
    if (this._layout && (this._layout.show_header === false || !SMON_L.showTitle(this._layout) || this._layout.show_help === false || this._layout.tabs.length < SMON_TABS.length)) html = this._withFullOptions(html);
    if (this._lastHtml === html && this.shadowRoot.getElementById('content')) {
      this._syncTabSelection();
      this._syncRefreshIndicator();
      _bindFamilyNavigation(this);
      return;
    }
    this._lastHtml = html;
    this.shadowRoot.innerHTML = html;
    this._contentPaint = null;
    this._syncTabSelection();
    this._syncRefreshIndicator();
    this.shadowRoot.querySelector('.support-dismiss')?.addEventListener('click', () => {
      this._supportDismissed = true;
      try { localStorage.setItem(STORAGE_MONITOR_SUPPORT_KEY, '1'); } catch (_) {}
      this.shadowRoot.querySelector('.donate-section[data-source="own-card"]')?.remove();
    });

    // Tab handlers
    this.shadowRoot.querySelectorAll('.tab-button').forEach(btn => {
      btn.addEventListener('click', () => {
        this._activeTab = this._normalizeTab(btn.dataset.tab);
        this._sizesWanted = this._activeTab === 'addons';
        this._syncTabSelection();
        this._legacyTab = null;
        this._cleanupOpen = false;
        this._saveTabState();
        if (!this._sourceCard) history.replaceState(null, '', location.pathname + '#' + this._toolId + '/' + this._activeTab);
        this._openAddonSizes();
        this._updateContent();
      });
    });

    this.shadowRoot.getElementById('refreshBtn')?.addEventListener('click', () => this._refreshStorageData());
    this.shadowRoot.getElementById('cleanupBtn')?.addEventListener('click', () => this._openCleanup());
    // Household rows open Home Assistant's entity details; nothing is requested.
    this.shadowRoot.getElementById('content')?.addEventListener('click', event => {
      if (event.target.closest?.('[data-smon-retry]')) { this._refreshStorageData(); return; }
      if (event.target.closest?.('[data-smon-sizes]')) { if (this._canReadAddonSizes()) smonReadAddonSizes(this._hass, this._storageData.addons); return; }
      const row = event.target.closest?.('[data-smon-entity]');
      if (row && !this._isAdmin()) SMON_L.fireTapAction(this, {kind: 'more-info', entityId: row.dataset.smonEntity}, null);
    });
    _bindFamilyNavigation(this, familyFocus);
    // A rebuilt shell contains a fresh, empty #content. Restore the current
    // state immediately, including history and its source controls.
    this._doUpdateContent();
  }

  _restoreTabState() {
    let tab = this._activeTab;
    if (Object.hasOwn(this._config, 'default_tab')) tab = this._config.default_tab;
    else {
      try {
        const saved = JSON.parse(localStorage.getItem('ha-storage-monitor-settings') || 'null');
        if (saved && typeof saved._activeTab === 'string') tab = saved._activeTab;
      } catch (_) {}
    }
    this._legacyTab = ['top', 'cleanup'].includes(tab) ? tab : null;
    if (tab === 'top') this._resourcesOpen = true;
    // Reading an old cleanup key only creates a navigation notice.
    this._cleanupOpen = false;
    this._activeTab = this._normalizeTab(tab);
  }

  _normalizeTab(tabId) {
    const visible = this._layout?.tabs || SMON_TABS;
    const tab = tabId === 'top' ? 'files' : tabId === 'cleanup' ? 'overview' : SMON_TABS.includes(tabId) ? tabId : 'overview';
    return visible.includes(tab) ? tab : visible.includes('overview') ? 'overview' : visible[0];
  }

  // DB1 options of the full card: hidden title, hidden help, chosen tabs.
  // show_title: false (card layout 1.0.1, the full-card dialog and the panel's
  // phone toolbar) and the older show_header: false both hide only the title;
  // Refresh and the cleanup review stay.
  _withFullOptions(html) {
    const visible = this._layout.tabs, css = [];
    if (this._layout.show_header === false || !SMON_L.showTitle(this._layout)) css.push('.card-header h2{display:none}');
    if (this._layout.show_help === false) css.push('.storage-help{display:none!important}');
    html = html.replace(/\n\s*<button class="tab-button[^"]*" data-tab="([a-z]+)"[^>]*>[^<]*<\/button>/g, (match, id) => visible.includes(id) ? match : '');
    if (visible.length === 1) css.push('.tabs{display:none!important}');
    return css.length ? html.replace('</style>', css.join('\n') + '\n</style>') : html;
  }

  _saveTabState() {
    if (this._sourceCard) return;
    try {
      const raw = JSON.parse(localStorage.getItem('ha-storage-monitor-settings') || '{}');
      const previous = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
      localStorage.setItem('ha-storage-monitor-settings', JSON.stringify({...previous, _activeTab: this._activeTab}));
    } catch (_) {}
  }

  _syncTabSelection() {
    this._activeTab = this._normalizeTab(this._activeTab);
    const picker = this.shadowRoot.getElementById('ha-tools-tab-picker');
    if (picker) picker.value = this._activeTab;
    this.shadowRoot.querySelectorAll('.tab-button').forEach(button => {
      const selected = button.dataset.tab === this._activeTab;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-selected', String(selected));
    });
  }

  _updateContent() {
    // J2 fix: debounce to prevent flickering
    if (this._updateContentRAF) cancelAnimationFrame(this._updateContentRAF);
    this._updateContentRAF = requestAnimationFrame(() => this._doUpdateContent());
  }

  _doUpdateContent() {
    this._syncRefreshIndicator(); this._syncEntry();
    if (this._storageData?.source === 'local_fs_samples' && (!Number.isFinite(this._storageData.measuredAt) ||
        this._storageData.measuredAt > this._now() + SMON_CLOCK_SKEW_MS || this._now() - this._storageData.measuredAt > 3600000)) {
      this._storageData = {...this._storageData, diskUsed:null,diskTotal:null,diskFree:null,diskReserved:null,usedPercent:null};
    }
    this._publishFullView(); this._syncDashboardPlacementV53();
    if (this._activeTab === 'trend') this._readMeasured();
    this._syncNativeSurface();
    if (this._variant() !== 'full') { this._renderSmall(); return; }
    const content = this.shadowRoot.getElementById('content');
    if (!content) return;
    this._syncMissingEntity(content);
    const why = this._integrationState();
    this._syncNotLoadedControls(!!why);
    // Household members without the integration read the longer note below.
    if (why && (why !== 'absent' || this._isAdmin())) {
      content._storageTrendHtml = null;
      this._paintContent(content, why === 'asking' ? `<div class="loading"><div class="spinner"></div>${this._t.loading}</div>`
        : why === 'starting' ? `<div class="loading" role="status" data-smon-starting>${smonStartingText(this._lang === 'pl')}</div>`
        : `<div class="error" role="status" data-smon-not-loaded>${_esc(smonStateText(this._hass, why, this._lang === 'pl'))}</div>`);
      return;
    }
    if (!this._isAdmin()) { content._storageTrendHtml = null; this._paintContent(content, this._householdHtml()); return; }
    if (this._activeTab === 'trend' && !this._cleanupOpen) { this._paintTrend(); return; }
    this._asked = 0;
    content._storageTrendHtml = null;

    if (this._loading) {
      this._paintContent(content, `${this._storageResultHtml()}<div class="loading"><div class="spinner"></div>${this._t.loading}</div>`);
      return;
    }

    if (this._storageData?.noSupervisor && this._needsIntegration()) {
      // Card-only without Supervisor: the integration measures this installation,
      // so do not ask for HA OS / Supervised.
      const pl = this._lang === 'pl';
      this._paintContent(content, `${this._storageResultHtml()}<div data-smon-card-only style="text-align:center;padding:48px 24px;color:var(--bento-text-secondary,#64748B)">
        <div style="font-size:48px;margin-bottom:16px">\u{1F4E6}</div>
        <div style="font-size:18px;font-weight:600;color:var(--bento-text,#1E293B);margin-bottom:8px">${pl ? 'Brak pomiaru dysku' : 'No disk measurement'}</div>
        <div style="max-width:400px;margin:0 auto;line-height:1.5">${pl
          ? 'Ta instalacja Home Assistant nie ma Supervisora. Dyski i kopie zapasowe mierzy tu integracja Storage Monitor; zajętość dysku może też pokazać para czujników zajętości i pojemności wybrana w ustawieniach karty.'
          : 'This Home Assistant has no Supervisor. Here the Storage Monitor integration measures disks and backups; a used/capacity sensor pair selected in the card settings can also show disk usage.'}</div>
      </div>`);
      return;
    }
    if (this._storageData?.permissionDenied || this._storageData?.noSupervisor) {
      const denied = this._storageData.permissionDenied;
      this._paintContent(content, `${this._storageResultHtml()}<div style="text-align:center;padding:48px 24px;color:var(--bento-text-secondary,#64748B)">
        <div style="font-size:48px;margin-bottom:16px">\u{1F4E6}</div>
        <div style="font-size:18px;font-weight:600;color:var(--bento-text,#1E293B);margin-bottom:8px">${denied ? this._t.supervisorAccessRequired : this._t.requiresSupervisor}</div>
        <div style="max-width:400px;margin:0 auto;line-height:1.5">${denied ? this._t.supervisorAccessRequiredDesc : this._t.requiresSupervisorDesc}</div>
      </div>`);
      return;
    }
    if (!this._storageData || this._storageData.error) {
      const message = this._usesNativeStorage() ? this._nativeReason() : this._storageData?.error ? this._label('Supervisor data unavailable. Use Refresh to retry.', 'Dane Supervisor niedostępne. Użyj Odśwież, aby ponowić.') : this._t.noDataAvailable;
      this._paintContent(content, `${this._storageResultHtml()}<div class="error">${_esc(message)}</div>`);
      return;
    }

    this._openAddonSizes();
    const d = this._withAddonSizes(this._withDatabaseSize(this._storageData));
    let body = '';
    if (this._cleanupOpen) body = this._renderCleanupAction(d);
    else if (this._activeTab === 'overview') body = this._renderOverview(d);
    else if (this._activeTab === 'addons') body = this._renderAddonsAndIntegrations(d);
    else if (this._activeTab === 'backups') body = this._renderBackups(d);
    else if (this._activeTab === 'files') body = this._renderResources(d);
    const moved = this._legacyTab === 'cleanup' && !this._cleanupOpen ?
      '<p class="note-box" role="status">' + this._copy('cleanupMoved') + '</p>' : '';
    this._paintStorageView(content, { status: moved + this._storageResultHtml(), body, note: this._renderSourceDetails(d) });
  }

  // Stale-while-revalidate painting: unchanged markup is never rewritten, so a
  // periodic refresh with the same result leaves scroll, focus and open
  // <details> untouched. Changed parts are replaced and that UI state is
  // restored synchronously.
  _paintContent(content, html) {
    const painted = this._contentPaint;
    if (painted?.mode === 'state' && painted.content === content && painted.html === html &&
      (content.firstChild ? painted.first === content.firstChild : !html)) return;
    if (painted?.mode === 'state' && painted.content === content) this._replaceContentHtml(content, html);
    else content.innerHTML = html;
    this._contentPaint = { mode: 'state', content, html, first: content.firstChild };
  }

  _paintStorageView(content, parts) {
    const names = ['status', 'body', 'note'];
    // Opening or closing the cleanup review is a different view of the same tab.
    const view = this._activeTab + (this._cleanupOpen ? ':cleanup' : '');
    let painted = this._contentPaint;
    if (!(painted?.mode === 'storage' && painted.content === content && painted.tab === view &&
      names.every(name => painted.nodes[name]?.parentNode === content))) {
      // A new view keeps open details that exist under the same key (source, forecast).
      const details = this._captureDetails(content);
      content.innerHTML = names.map(name => `<div data-storage-part="${name}"></div>`).join('');
      painted = this._contentPaint = { mode: 'storage', content, tab: view, html: {}, nodes: {} };
      for (const name of names) painted.nodes[name] = content.querySelector(`[data-storage-part="${name}"]`);
      for (const name of names) { painted.html[name] = parts[name]; painted.nodes[name].innerHTML = parts[name]; }
      this._restoreDetails(content, details);
      for (const name of names) this._bindStorageBody(painted.nodes[name]);
      return;
    }
    for (const name of names) {
      if (painted.html[name] === parts[name]) continue;
      painted.html[name] = parts[name];
      this._replaceContentHtml(painted.nodes[name], parts[name]);
      this._bindStorageBody(painted.nodes[name]);
    }
  }

  // Binds controls inside one freshly written content part only, so unchanged
  // parts never receive duplicate listeners.
  _bindStorageBody(body) {
    // Narrow cards stack table rows; each value keeps its column name.
    for (const table of body.querySelectorAll('.entity-table')) {
      const heads = [...table.querySelectorAll('thead th')].map(th => th.textContent.replace(/\s+/g, ' ').trim());
      for (const row of table.querySelectorAll('tbody tr')) {
        [...row.cells].forEach((cell, index) => { if (heads[index] && cell.colSpan === 1) cell.dataset.label = heads[index]; });
      }
    }
    body.querySelector('#closeCleanup')?.addEventListener('click', () => {
      this._cleanupOpen = false; this._doUpdateContent();
      this.shadowRoot.getElementById('cleanupBtn')?.focus({preventScroll: true});
    });
    body.querySelector('[data-resources]')?.addEventListener('toggle', event => {
      this._resourcesOpen = event.target.open;
    });
    this._attachContentEvents(body);
    body.querySelectorAll('[data-category-view]').forEach(button => button.addEventListener('click', () => {
      this._categoryView = button.dataset.categoryView === 'data' ? 'data' : 'chart'; this._doUpdateContent();
    }));
  }

  _replaceContentHtml(root, html) {
    const state = this._captureContentState(root);
    // Keyed details (source, forecast, resources) keep their state even when
    // the surrounding markup changed shape.
    const details = this._captureDetails(root);
    root.innerHTML = html;
    this._restoreContentState(root, state);
    this._restoreDetails(root, details);
  }

  _captureContentState(root) {
    const all = Array.from(root.querySelectorAll(STORAGE_CONTENT_STATE_SELECTOR));
    const scroll = [], details = [];
    all.forEach((element, index) => {
      if (element.scrollTop || element.scrollLeft) scroll.push([index, element.scrollTop, element.scrollLeft]);
      if (element.tagName === 'DETAILS') details.push([index, element.open]);
    });
    const active = this.shadowRoot.activeElement;
    let focus = null;
    if (active && root.contains(active)) {
      const attribute = ['id', 'data-sort', 'data-category-view', 'data-page', 'data-action', 'data-smon-sizes'].find(name => active.hasAttribute(name));
      focus = { index: all.indexOf(active), tag: active.tagName, attribute, value: attribute ? active.getAttribute(attribute) : null };
    }
    return { scroll, details, focus };
  }

  _restoreContentState(root, state) {
    if (!state) return;
    const all = Array.from(root.querySelectorAll(STORAGE_CONTENT_STATE_SELECTOR));
    for (const [index, open] of state.details) if (all[index]?.tagName === 'DETAILS') all[index].open = open;
    for (const [index, top, left] of state.scroll) if (all[index]) { all[index].scrollTop = top; all[index].scrollLeft = left; }
    const f = state.focus;
    if (!f) return;
    const target = (f.attribute && all.find(element => element.getAttribute(f.attribute) === f.value)) ||
      (all[f.index]?.tagName === f.tag ? all[f.index] : null);
    if (target && !target.disabled && typeof target.focus === 'function') target.focus({ preventScroll: true });
  }

  // 5.4.6: Settings → System → Storage reads the same disk from the Supervisor
  // but counts the space the filesystem reserves for the system as used
  // (used = total - free) and gives sizes in binary units (GiB) labelled GB.
  // This card counts only space in use and, for the Integration, decimal GB.
  // Say so with the numbers Home Assistant shows, so both can be compared.
  _haStorageComparison(d) {
    const supervisor = d.source === 'supervisor', native = d.source === 'local_fs_samples';
    if ((!supervisor && !native) || ![d.diskTotal, d.diskUsed, d.diskFree].every(Number.isFinite) || d.diskTotal <= 0) return '';
    const reserved = native ? d.diskReserved : d.diskTotal - d.diskUsed - d.diskFree;
    if (!Number.isFinite(reserved) || reserved < 0.05) return '';
    const unit = d.unit || 'GB', one = value => this._one(value);
    const haPercent = Math.round((d.diskTotal - d.diskFree) / d.diskTotal * 100);
    let text = this._label('Settings → System → Storage in Home Assistant counts the ', 'W menu Ustawienia → System → Pamięć masowa Home Assistant liczy ') +
      one(reserved) + ' ' + unit + this._label(' reserved for the system as used, so it shows ', ' zarezerwowane dla systemu jako zajęte, więc pokazuje ') +
      haPercent + this._label('% used.', '% zajętości.');
    if (native) text += this._label(' It also gives sizes in binary units: ', ' Podaje też rozmiary w jednostkach binarnych: ') +
      one(d.diskFree) + ' GB' + this._label(' free here is ', ' wolne tutaj to tam ') + one(d.diskFree * 1e9 / 2 ** 30) + ' GB' +
      this._label(' there.', '.');
    if (Number.isFinite(d.measuredAt)) text += ' ' + this._label('These numbers come from the reading taken at ', 'Liczby pochodzą z odczytu z godziny ') +
      this._formatUi().clock(d.measuredAt) + this._label('; Home Assistant may show newer ones.', '; Home Assistant może już pokazywać nowsze.');
    return '<div class="note-box" data-smon-ha-compare>' + _esc(text) + '</div>';
  }

  _renderOverview(d) {
    d = { ...d, categories: d.categories.map(c => ({ ...c, name: this._categoryLabel(c.name) })) };
    const circ = 2 * Math.PI * 40;
    const usedPct = d.usedPercent == null ? 0 : d.usedPercent;
    const fillColor = usedPct >= 90 ? '#f44336' : usedPct >= 80 ? '#ff9800' : 'var(--bento-primary)';
    const totalMB = d.categories.reduce((s, c) => s + c.size, 0);
    const percentageBase = totalMB > 0 ? totalMB : 1;
    const hasCategoryComparison = d.categories.filter(c => c.measured !== false && Number.isFinite(c.size) && c.size > 0).length > 1;

    return `
      <div class="disk-gauge">
        <div class="gauge-ring">
          <svg viewBox="0 0 100 100">
            <circle class="gauge-bg" cx="50" cy="50" r="40" />
            <circle class="gauge-fill" cx="50" cy="50" r="40" style="stroke:${fillColor};stroke-dasharray:${(usedPct/100)*circ} ${circ}" />
          </svg>
          <div class="gauge-text">
            <div class="gauge-pct">${d.usedPercent == null ? this._na('short') : this._formatUi().number(usedPct) + '%'}</div>
            <div class="gauge-label">${this._label('used', 'zajęte')}</div>
          </div>
        </div>
        <div class="gauge-info">
          <div class="gi-row"><span>${this._label('Total', 'Łącznie')}</span><span class="gi-val">${d.diskTotal == null ? this._na() : this._one(d.diskTotal) + ' ' + (d.unit || 'GB')}</span></div>
          <div class="gi-row"><span>${this._label('Used', 'Zajęte')}</span><span class="gi-val">${d.diskUsed == null ? this._na() : this._one(d.diskUsed) + ' ' + (d.unit || 'GB')}</span></div>
          <div class="gi-row"><span>${d.freeComputed ? this._label('Free (calculated)', 'Wolne (obliczone)') : this._label('Free', 'Wolne')}</span><span class="gi-val">${d.diskFree == null ? this._na() : this._one(d.diskFree) + ' ' + (d.unit || 'GB')}</span></div>
          <div class="gi-row"><span>${d.source === 'supervisor' ? this._label('Host', 'Host') : this._label('Filesystem', 'System plików')}</span><span class="gi-val">${d.hostname && d.hostname !== 'N/A' ? _esc(d.hostname) : this._na()}</span></div>
          <div class="gi-row"><span>${this._label('OS', 'System')}</span><span class="gi-val">${d.osVersion && d.osVersion !== 'N/A' ? `${_esc(d.osVersion)}` : this._label('Not read', 'Nie odczytano')}</span></div>
          ${d.osVersion && d.osVersion !== 'N/A' ? '' : `<div class="gi-why" data-smon-os-why style="font-size:12px;line-height:1.35;color:var(--secondary-text-color,var(--bento-text-secondary))">${this._osWhy(d.source)}</div>`}
        </div>
      </div>

      ${usedPct >= 90 ? `<div class="note-box" role="status">${this._label('Low free space.', 'Mało wolnego miejsca.')}</div>` : ''}
      ${this._haStorageComparison(d)}
      <div class="note-box">${this._lang === 'pl' ? 'Widok pokazuje tylko zmierzone kategorie; nie sumuje się do całego dysku.' : 'This view shows measured categories only; it does not add up to total disk usage.'}${d.source === 'supervisor' ? ' ' + this._label('Backups category covers the local backup folder; inventory sizes describe the main copy.', 'Kategoria kopii obejmuje lokalny folder kopii; rozmiary na liście dotyczą kopii głównej.') : ''}</div>
      <div class="category-controls" ${hasCategoryComparison ? '' : 'hidden'} role="group" aria-label="${this._label('Category view', 'Widok kategorii')}">
        <button type="button" data-category-view="chart" aria-pressed="${this._categoryView === 'chart'}">${this._label('Chart', 'Wykres')}</button>
        <button type="button" data-category-view="data" aria-pressed="${this._categoryView === 'data'}">${this._label('Data', 'Dane')}</button>
      </div>
      ${this._categoryView === 'data' || !hasCategoryComparison ? this._renderCategoryData(d) : ''}
      <div ${this._categoryView === 'data' || !hasCategoryComparison ? 'hidden' : ''}>
      <div class="treemap">
        ${d.categories.filter(c => c.size > 0 && c.measured !== false).map(c => {
          const pct = Math.max(2, (c.size / percentageBase) * 100);
          return `<div class="treemap-cell" style="flex:${pct};background:${c.color};${c.color === '#9c27b0' ? '' : 'color:#000;text-shadow:none'}" title="${_esc(c.name)}: ${this._categorySize(c.size)}">${pct > 10 ? c.icon + ' ' + _esc(String(c.name ?? '').split(' ')[0]) : ''}</div>`;
        }).join('')}
      </div>

      <div class="cat-list">
        ${d.categories.map(c => `
          <div class="cat-item">
            <div class="cat-dot" style="background:${c.color}"></div>
            <span class="cat-icon">${c.icon}</span>
            <div class="cat-info">
              <div class="cat-name">${_esc(c.name)}${c.items ? ` (${(c.name === this._categoryLabel('Backups') && d.backupsAvailable === false) || (c.name === this._categoryLabel('Add-ons') && d.addonsAvailable === false) ? this._na() : c.items.length})` : ''}</div>
              <div class="cat-size">${c.measured === false ? this._label('Not measured', 'Nie zmierzono') : this._categorySize(c.size)}${c.partial ? this._label(' (partial — some unavailable)', ' (częściowo — brak części pomiarów)') : (c.estimated ? this._label(' (estimated)', ' (szacunek)') : '')}</div>
              ${this._categoryWhy(c) ? `<div class="cat-why" data-smon-why style="font-size:11px;line-height:1.35;color:var(--secondary-text-color,var(--bento-text-secondary))">${_esc(this._categoryWhy(c))}</div>` : ''}
            </div>
            <div class="cat-bar"><div class="cat-bar-fill" style="width:${Math.min(100, (c.size / percentageBase) * 100)}%;background:${c.color}"></div></div>
          </div>
        `).join('')}
      </div>
      </div>
    `;
  }


  _renderAddonsAndIntegrations(d) {
    const L = this._lang === 'pl';
    const sizeNote = d.source === 'supervisor' && d.addons.length ? this._addonSizesNote() : '';
    const maxAddonSize = Math.max(...d.addons.map(a => a.size), 1);

    const sortedAddons = [...d.addons].sort((a, b) => this._sortAsc ? a.size - b.size : b.size - a.size);
    const sortedInts = [...(d.integrations || [])].sort((a, b) => String(a.source || '').localeCompare(String(b.source || '')));

    // 5.4.6: a list the card cannot read is explained once, without empty
    // headings or a second generic message; real data is shown as before.
    const addonSection = d.addonsAvailable === false ? this._inventoryNote('addons', d) : `
      ${sizeNote}
      <h3 style="margin:0 0 12px;font-size:15px;color:var(--bento-text,#1e293b);">\u{1F9E9} ${this._t.addons} (${d.addons.length})</h3>
      <div class="table-container">
        <table class="entity-table">
          <thead><tr>
            <th>${this._t.addon}</th>
            <th>${this._t.size}</th>
            <th>Status</th>
            <th>${this._t.version}</th>
            <th></th>
          </tr></thead>
          <tbody>
            ${sortedAddons.map(a => `
              <tr>
                <td title="${_esc(a.slug)}">${_esc(a.name)}</td>
                <td>${a.measured ? this._fmtSize(a.size) : this._na('size')}</td>
                <td><span style="color:${a.state === 'started' ? 'var(--success-text)' : 'var(--note-text)'}">\u25CF ${_esc(this._rawState(a.state))}</span></td>
                <td>${_esc(a.version || '-')}</td>
                <td>${a.measured && a.size > 0 ? `<span class="size-bar" style="width:${Math.max(4, (a.size / maxAddonSize) * 100)}px;background:#4caf50"></span>` : ''}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>`;
    // Only the Supervisor read asks for the integration list. Elsewhere it is
    // never read, so nothing is said; a failed read is said once.
    if (d.integrationsAvailable === false && !(d.integrations || []).length)
      return addonSection + (d.source === 'supervisor' ? `<div class="note-box" data-smon-inventory="integrations" style="${SMON_NOTE_STYLE}margin-top:12px;">${_esc(this._integrationsUnread(d.source) + '.')}</div>` : '');
    return addonSection + `
      <h3 style="margin:24px 0 12px;font-size:15px;color:var(--bento-text,#1e293b);">\u{1F50C} ${this._t.integrations} (${(d.integrations || []).length})</h3>
      <div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap;">
        <div style="padding:6px 12px;background:rgba(33,150,243,0.08);border-radius:8px;font-size:12px;color:var(--note-text);">${this._label('Config entries:', 'Wpisy integracji:')} ${(d.integrations || []).length}</div>
        <div style="padding:6px 12px;background:rgba(76,175,80,0.08);border-radius:8px;font-size:12px;color:var(--note-text);">\u{1F4CA} ${this._t.estStorage}: ${this._label('not measured (Home Assistant does not report it)', 'nie mierzony (Home Assistant go nie podaje)')}</div>
      </div>
      <div class="table-container">
        <table class="entity-table">
          <thead><tr>
            <th>${this._t.integration}</th>
            <th>${this._label('Domain', 'Domena')}</th>
            <th>${this._t.source}</th>
            <th>Status</th>
          </tr></thead>
          <tbody>
            ${sortedInts.slice(0, 60).map(row => ({...row, source: row.source && this._word(row.source)})).map(i => {
              return `
              <tr>
                <td>${_esc(i.title || i.domain)}</td>
                <td><code style="font-size:11px;background:rgba(0,0,0,0.05);padding:2px 6px;border-radius:4px;">${_esc(i.domain)}</code></td>
                <td>${_esc(i.source || this._na('short'))}</td>
                <td><span style="color:${i.state === 'loaded' ? 'var(--success-text)' : i.state === 'setup_error' ? 'var(--error-text)' : 'var(--note-text)'}">\u25CF ${_esc(this._rawState(i.state))}</span></td>
              </tr>`;
            }).join('')}
            ${(d.integrations || []).length > 60 ? `<tr><td colspan="4" style="text-align:center;color:var(--bento-text-secondary,#64748b);font-size:12px;">... ${this._t.and} ${(d.integrations || []).length - 60} ${this._t.more}</td></tr>` : ''}
          </tbody>
        </table>
      </div>
    `;
  }

  // A value the card did not read or measure, in the same words everywhere.
  _na(kind = 'read') {
    return kind === 'short' ? '—' : kind === 'size' ? this._label('Not measured', 'Nie zmierzono') : this._label('Not read', 'Nie odczytano');
  }
  // Supervisor and Home Assistant answer with codes: words for them, never snake_case.
  _rawState(state) { return this._word(state || 'unknown'); }
  _word(code) {
    const words = SMON_CODE_WORDS[code];
    return words && this._lang === 'pl' ? words : String(code).replace(/_/g, ' ');
  }
  // 5.4.6: the noun form a count needs (Polish: 1 dzień, 2 dni, 1 dodatek,
  // 2 dodatki, 5 dodatków; a fraction takes the "other" form, 1,5 dnia).
  // forms: {en: [one, other], pl: {one, few, many, other}}.
  _plural(count, forms) {
    if (this._lang === 'pl') {
      const pl = forms.pl, key = new Intl.PluralRules('pl').select(count);
      return pl[key] ?? pl.many;
    }
    return new Intl.PluralRules('en').select(count) === 'one' ? forms.en[0] : forms.en[1];
  }
  _days(count) { return this._plural(count, SMON_PLURAL.days); }

  // 5.4.6: why the add-on or backup list is missing and what can be done.
  // Only the Supervisor read lists them. The Integration and a sensor pair
  // measure a filesystem and never read the lists, so Refresh cannot help
  // there; a retry is offered only when the Supervisor read itself failed.
  _inventoryNote(kind, d) {
    const addons = kind === 'addons';
    const apps = this._label('Settings → Apps (Add-ons in older Home Assistant)', 'w menu Ustawienia → Aplikacje (w starszych wersjach: Dodatki)');
    const backups = this._label('Settings → System → Backups', 'w menu Ustawienia → System → Kopie zapasowe');
    let text, retry = false;
    if (d.source === 'supervisor') {
      text = addons ? this._label('The Supervisor did not return the add-on list.', 'Supervisor nie zwrócił listy dodatków.')
        : this._label('The Supervisor did not return the backup list.', 'Supervisor nie zwrócił listy kopii zapasowych.');
      retry = true;
    } else {
      const supervisor = (this._hass?.config?.components || []).includes('hassio');
      const reader = d.source === 'ha_entities'
        ? this._label('This card reads only the disk from the selected sensors', 'Ta karta odczytuje tylko dysk z wybranych czujników')
        : this._label('This card reads only the disk from the Storage Monitor integration', 'Ta karta odczytuje tylko dysk z integracji Storage Monitor');
      if (addons) text = supervisor
        ? reader + this._label('; it does not list add-ons. They are in ', '; nie wylicza dodatków. Znajdziesz je ') + apps + '.'
        : this._label('Add-ons (apps) exist only on Home Assistant OS and Supervised installations. This installation has no Supervisor, so there is nothing to list.',
          'Dodatki (aplikacje) są tylko w instalacjach Home Assistant OS i Supervised. Ta instalacja nie ma Supervisora, więc nie ma czego wyliczyć.');
      else text = (supervisor
        ? reader + this._label('; it does not list backups.', '; nie wylicza kopii zapasowych.')
        : this._label('This card lists backups only from the Supervisor (Home Assistant OS or Supervised), and this installation has none.',
          'Ta karta wylicza kopie zapasowe tylko z Supervisora (Home Assistant OS lub Supervised), a ta instalacja go nie ma.')) +
        this._label(' Your backups are in ', ' Kopie zapasowe znajdziesz ') + backups + '.';
    }
    return '<div class="note-box" data-smon-inventory="' + kind + '" style="' + SMON_NOTE_STYLE + '">' + _esc(text) + (retry
      ? ' <button type="button" data-smon-retry>' + _esc(this._label('Try again', 'Spróbuj ponownie')) + '</button>' : '') + '</div>';
  }

  _renderBackups(d) {
    if (d.backupsAvailable === false) return this._inventoryNote('backups', d);
    if (!d.backups.length) return `<div class="loading">${this._label('No backups found', 'Nie znaleziono kopii zapasowych')}</div>`;
    const maxSize = Math.max(...d.backups.map(b => b.size), 1);
    return `
      <div class="table-container">
        <table class="entity-table">
          <thead><tr>
            <th>${this._label('Backup', 'Kopia zapasowa')}</th>
            <th>${this._label('Main copy size', 'Rozmiar kopii głównej')}</th>
            <th>${this._label('Date', 'Data')}</th>
            <th>${this._label('Type', 'Typ')}</th>
            <th>${this._label('Visualization', 'Wykres')}</th>
          </tr></thead>
          <tbody>
            ${d.backups.map(row => ({...row, type: row.type && this._word(row.type)})).map(b => `
              <tr>
                <td title="${_esc(b.slug)}">${_esc(b.name)}</td>
                <td>${b.measured === false ? this._na('size') : this._fmtSize(b.size)}</td>
                <td>${b.date ? this._timeMarkup(Date.parse(b.date)) : '-'}</td>
                <td>${_esc(b.type || this._na('short'))}</td>
                <td>${b.measured === false ? '' : `<span class="size-bar" style="width:${Math.max(4, (b.size / maxSize) * 100)}px;background:#9c27b0"></span>`}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  // Only the Supervisor read asks Home Assistant for the integrations.
  _integrationsUnread(source) {
    return source === 'supervisor'
      ? this._label('The integration list could not be loaded. Use Refresh, or see Settings → Devices & services',
        'Nie udało się pobrać listy integracji. Użyj Odśwież albo sprawdź ją w menu Ustawienia → Urządzenia oraz usługi')
      : this._label('This card does not load the integration list here. See Settings → Devices & services',
        'Karta nie pobiera tu listy integracji. Znajdziesz ją w menu Ustawienia → Urządzenia oraz usługi');
  }

  _addonsUnread(source) {
    const apps = this._label('Settings → Apps (Add-ons in older Home Assistant)', 'w menu Ustawienia → Aplikacje (w starszych wersjach: Dodatki)');
    if (source === 'supervisor') return this._label('The add-on list could not be loaded. Use Refresh, or see ',
      'Nie udało się pobrać listy dodatków. Użyj Odśwież albo sprawdź ją ') + apps;
    if (!(this._hass?.config?.components || []).includes('hassio')) return this._label('This installation has no Supervisor, so there are no add-ons',
      'Ta instalacja nie ma Supervisora, więc nie ma dodatków');
    return this._label('This card does not load the add-on list here. See ', 'Karta nie pobiera tu listy dodatków. Znajdziesz ją ') + apps;
  }

  _renderFiles(d) {
    const L = this._lang === 'pl';
    if (!this._hass) return `<div class="loading">${this._t.noDataAvailable}</div>`;

    // A browser card cannot stat these directories. Keep their paths useful
    // without assigning percentages of unrelated host-wide disk usage.
    const knownDirs = [
      { path: '/config/', name: 'config', size: null, type: 'dir', icon: '\u{1F4C1}', desc: this._t.haConfig },
      { path: '/config/www/', name: 'www', size: null, type: 'dir', icon: '\u{1F310}', desc: this._t.staticFiles },
      { path: '/config/custom_components/', name: 'custom_components', size: null, type: 'dir', icon: '\u{1F9E9}', desc: this._t.customIntegrations },
      { path: '/config/.storage/', name: '.storage', size: null, type: 'dir', icon: '\u{1F5C4}\uFE0F', desc: this._t.haInternal },
      { path: '/backup/', name: 'backup', size: null, type: 'dir', icon: '\u{1F4BE}', desc: this._t.backups },
      { path: '/addons/', name: 'addons', size: null, type: 'dir', icon: '\u{1F4E6}', desc: this._t.addonData },
      { path: '/ssl/', name: 'ssl', size: null, type: 'dir', icon: '\u{1F512}', desc: this._t.sslCerts },
      { path: '/media/', name: 'media', size: null, type: 'dir', icon: '\u{1F3AC}', desc: this._t.mediaFiles },
      { path: '/share/', name: 'share', size: null, type: 'dir', icon: '\u{1F4C2}', desc: this._t.sharedFolder },
    ];

    // Add recorder DB as a file entry
    if (d.dbSizeMB > 0) {
      knownDirs.push({ path: '/config/home-assistant_v2.db', name: 'home-assistant_v2.db', size: d.dbSizeMB, type: 'file', icon: '\u{1F5C3}\uFE0F', desc: this._t.recorderDatabase });
    }

    // Sort by sortBy
    const sortKey = this._sortBy;
    const sortAsc = this._sortAsc;
    const sorted = [...knownDirs].sort((a, b) => {
      if (sortKey === 'name') return sortAsc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name);
      if (a.size == null) return b.size == null ? 0 : 1;
      if (b.size == null) return -1;
      return sortAsc ? a.size - b.size : b.size - a.size;
    });

    const maxSize = Math.max(...sorted.map(e => e.size || 0), 1);

    return `
      <div style="margin-bottom:12px;display:flex;gap:8px;align-items:center;">
        <span style="font-size:12px;color:var(--bento-text-secondary,#64748b);">${this._t.sort}</span>
        <button class="sort-btn" data-sort="size" style="padding:4px 10px;font-size:11px;border:1px solid var(--bento-border,#e2e8f0);border-radius:6px;background:${sortKey === 'size' ? 'var(--bento-primary-light,rgba(59,130,246,0.08))' : 'transparent'};color:var(--note-text);cursor:pointer;">${this._t.size} ${sortKey === 'size' ? (sortAsc ? '\u2191' : '\u2193') : ''}</button>
        <button class="sort-btn" data-sort="name" style="padding:4px 10px;font-size:11px;border:1px solid var(--bento-border,#e2e8f0);border-radius:6px;background:${sortKey === 'name' ? 'var(--bento-primary-light,rgba(59,130,246,0.08))' : 'transparent'};color:var(--note-text);cursor:pointer;">${this._t.name} ${sortKey === 'name' ? (sortAsc ? '\u2191' : '\u2193') : ''}</button>
      </div>
      <div style="padding:8px 12px;background:rgba(59,130,246,0.06);border-radius:8px;margin-bottom:12px;font-size:12px;color:var(--note-text);">
        \u{1F4CA} ${this._t.dataLimited} &mdash;
        ${L ? 'to lista ścieżek, nie pomiar katalogów. Rozmiary nie są mierzone; kopie mogą znajdować się także poza lokalnym dyskiem.' : 'This is a path inventory, not a directory measurement. Sizes are not measured; backups may also be stored off the local disk.'}
        ${this._t.disk} <strong>${d.diskUsed == null ? this._na('short') : this._one(d.diskUsed)} / ${d.diskTotal == null ? this._na('short') : this._one(d.diskTotal)} ${_esc(d.unit || 'GB')} (${d.usedPercent == null ? this._na() : this._formatUi().number(d.usedPercent) + '%'})</strong>
        &bull; ${d.integrationsAvailable === false ? this._integrationsUnread(d.source) : (d.integrations || []).length + ' ' + this._plural((d.integrations || []).length, SMON_PLURAL.integrationsDetected)}
        &bull; ${d.addonsAvailable === false ? this._addonsUnread(d.source) : (d.addons || []).length + ' ' + this._plural((d.addons || []).length, SMON_PLURAL.addons)}
      </div>
      <div class="table-container">
        <table class="entity-table">
          <thead><tr>
            <th>${this._t.name}</th>
            <th>${this._t.size}</th>
            <th>${this._t.description}</th>
            <th></th>
          </tr></thead>
          <tbody>
            ${sorted.map(e => `
              <tr>
                <td>${e.icon} <code style="font-size:12px;">${_esc(e.path)}</code></td>
                <td style="white-space:nowrap;">${e.size == null ? this._na('size') : this._fmtSize(e.size)}</td>
                <td style="font-size:12px;color:var(--note-text);">${_esc(e.desc)}</td>
                <td>${e.size == null ? '' : `<span class="size-bar" style="width:${Math.max(4, (e.size / maxSize) * 100)}px;background:${e.type === 'file' ? '#ff9800' : '#3b82f6'}"></span>`}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  _renderTopConsumers(d) {
    // Build unified list of all individually-sized items from the richest available datasets:
    // 1) each backup (real supervisor size in MB)
    // 2) each add-on for which Supervisor supplied a positive real size
    // 3) database category when real size is available (dbSizeMB > 0)
    const items = [];

    // Backups — always have real sizes from supervisor /backups
    (d.backups || []).forEach(function(b) {
      if (b.size > 0) {
        items.push({ name: b.name || b.slug, size: b.size, icon: '\u{1F4BE}', category: 'Backup' });
      }
    });

    // Add-ons — include every positive real size supplied by Supervisor,
    // including legitimate measurements below 0.5 MB.
    (d.addons || []).forEach(function(a) {
      if (a.measured && a.size > 0) {
        items.push({ name: a.name || a.slug, size: a.size, icon: '\u{1F9E9}', category: 'Add-on' });
      }
    });

    // Recorder DB — only when real size is available
    if (d.dbSizeMB > 0) {
      items.push({ name: 'home-assistant_v2.db', size: d.dbSizeMB, icon: '\u{1F5C3}\uFE0F', category: 'Database' });
    }

    if (!items.length) {
      return `<div class="empty-state">${this._label('No positive storage size measurements available.', 'Brak dodatnich pomiarów rozmiaru zasobów.')}<br>${this._label('Unavailable and zero-size items are not ranked.', 'Niedostępne i zerowe rozmiary nie są uwzględniane w rankingu.')}</div>`;
    }

    // Sort descending by size, take top 10
    items.sort(function(a, b) { return b.size - a.size; });
    var top = items.slice(0, 10);
    var maxSize = top[0].size; // largest item = 100% bar width

    var self = this;
    var rows = top.map(function(item, idx) {
      var barPct = Math.max(2, Math.round((item.size / maxSize) * 100));
      var rankColor = idx === 0 ? 'var(--error-text)' : idx < 3 ? 'var(--warning-text)' : 'var(--primary-text)';
      var categoryBg = item.category === 'Backup' ? 'rgba(156,39,176,0.10)' :
                       item.category === 'Add-on' ? 'rgba(76,175,80,0.10)' :
                       'rgba(255,152,0,0.10)';
      var categoryColor = item.category === 'Backup' ? 'color-mix(in srgb,#9c27b0 55%,var(--bento-text))' :
                          item.category === 'Add-on' ? 'var(--success-text)' : 'var(--warning-text)';
      return (
        '<div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--bento-border,#e2e8f0);">' +
          '<span style="font-size:13px;font-weight:700;color:' + rankColor + ';min-width:22px;text-align:right;font-feature-settings:\"tnum\" 1;">' + (idx + 1) + '</span>' +
          '<span style="font-size:16px;flex-shrink:0;">' + item.icon + '</span>' +
          '<div style="flex:1;min-width:0;">' +
            '<div style="font-size:13px;font-weight:500;color:var(--bento-text,#1e293b);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="' + _esc(item.name) + '">' + _esc(item.name) + '</div>' +
            '<div style="margin-top:5px;height:8px;background:var(--bento-border,#e2e8f0);border-radius:4px;overflow:hidden;">' +
              '<div style="width:' + barPct + '%;height:100%;border-radius:4px;background:var(--bento-primary,#3b82f6);transition:width 0.6s cubic-bezier(0.4,0,0.2,1);"></div>' +
            '</div>' +
          '</div>' +
          '<span style="font-size:12px;font-weight:600;color:var(--bento-text,#1e293b);white-space:nowrap;min-width:60px;text-align:right;font-feature-settings:\"tnum\" 1;">' + self._fmtSize(item.size) + '</span>' +
          '<span style="font-size:10px;font-weight:700;padding:2px 8px;border-radius:10px;background:' + categoryBg + ';color:' + categoryColor + ';text-transform:uppercase;letter-spacing:0.04em;white-space:nowrap;flex-shrink:0;">' + _esc(self._categoryLabel(item.category)) + '</span>' +
        '</div>'
      );
    }).join('');

    var addonsHaveNoMeasurements = (d.addons || []).every(function(a) { return !a.measured; });
    var note = addonsHaveNoMeasurements
      ? '<div style="margin-top:12px;padding:10px 14px;background:rgba(59,130,246,0.06);border-radius:8px;font-size:12px;color:var(--note-text);border-left:3px solid var(--bento-primary,#3b82f6);">\u{1F4A1} Add-on sizes are not available on this installation — only backups are shown.</div>'
      : '';

    var dbLabel = d.dbSizeMB > 0 ? ' + database' : '';
    return (
      '<div style="margin-bottom:12px;">' +
        '<div style="font-size:12px;color:var(--bento-text-secondary,#64748b);margin-bottom:16px;">' +
          this._label('Largest measured backups and add-ons: ', 'Największe zmierzone kopie i dodatki: ') + top.length + this._label('. Bars compare with the largest item: ', '. Słupki względem największego zasobu: ') + this._fmtSize(maxSize) + '.' +
        '</div>' +
        rows +
      '</div>' +
      (note ? `<div class="note-box">${this._label('No positive add-on measurements are available; ranking is limited to measured backups.', 'Brak dodatnich pomiarów dodatków; ranking obejmuje zmierzone kopie.')}</div>` : '')
    );
  }

  _renderCleanup(d) {
    const suggestions = [], shownPercent = d.usedPercent == null ? '' : this._formatUi().number(d.usedPercent);
    const source = d.source === 'ha_entities' ? this._label('Selected filesystem', 'Wybrany system plików') :
      d.source === 'local_fs_samples' ? this._label('HA process filesystem', 'System plików procesu HA') + ' (' + d.hostname + ')' :
      d.source === 'supervisor' ? 'Supervisor' : this._label('Selected source', 'Wybrane źródło');
    if (d.usedPercent >= 80) suggestions.push({title: this._label('Disk usage 80% or more', 'Zajętość dysku co najmniej 80%'), desc: this._label(`${source}: ${shownPercent}% used. Review storage before freeing space.`, `${source}: ${shownPercent}% zajętego miejsca. Sprawdź zasoby przed zwalnianiem miejsca.`)});
    if (d.backupsAvailable !== false && d.backups.length > 5) suggestions.push({title: this._label('Review backup retention', 'Sprawdź retencję kopii zapasowych'), desc: this._label(`${d.backups.length} backups are listed. Review dates, locations, protection and recovery needs in Home Assistant before changing retention.`, `Liczba kopii: ${d.backups.length}. Przed zmianą retencji sprawdź daty, lokalizacje, ochronę oraz potrzeby przywracania w Home Assistant.`)});
    const stopped = d.addons.filter(a => a.state === 'stopped' && a.measured && a.size > 10);
    if (stopped.length) suggestions.push({title: this._label('Review stopped add-ons', 'Sprawdź zatrzymane dodatki'), desc: this._label(`${stopped.length} stopped add-ons have measured disk usage. Confirm whether their data is still needed.`, `Zatrzymane dodatki ze zmierzonym rozmiarem: ${stopped.length}. Sprawdź, czy ich dane są nadal potrzebne.`), savings: this._label('Measured subtotal: ', 'Zmierzona suma częściowa: ') + this._fmtSize(stopped.reduce((sum,a) => sum+a.size,0))});
    if (!suggestions.length) suggestions.push({title: this._label('Disk capacity', 'Pojemność dysku'), desc: d.usedPercent == null || d.diskFree == null ? this._label('Capacity or percentage is unavailable from the selected source.', 'Pojemność lub procent zajętości z wybranego źródła jest niedostępny.') : this._label(`${source}: ${shownPercent}% used and ${this._one(d.diskFree)} ${d.unit || 'GB'} free. Category coverage is incomplete.`, `${source}: ${shownPercent}% zajętego miejsca i ${this._one(d.diskFree)} ${d.unit || 'GB'} wolnego. Kategorie nie obejmują całego dysku.`)});
    return suggestions.map(s => `<div class="suggestion"><div class="suggestion-title">${_esc(s.title)}</div><div class="suggestion-desc">${_esc(s.desc)}</div>${s.savings ? `<div class="suggestion-savings">${_esc(s.savings)}</div>` : ''}</div>`).join('');
  }

  _attachContentEvents(root = this.shadowRoot) {
    root.querySelectorAll('.entity-table th').forEach(th => {
      th.addEventListener('click', () => {});
    });
    // Sort buttons for files tab
    root.querySelectorAll('.sort-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const newSort = btn.dataset.sort;
        if (this._sortBy === newSort) {
          this._sortAsc = !this._sortAsc;
        } else {
          this._sortBy = newSort;
          this._sortAsc = newSort === 'name';
        }
        this._updateContent();
      });
    });
  }

  connectedCallback() {
    if (this._hass) this._applyTheme(this._hass);
    this._syncTrendContext();
    _bindFamilyNavigation(this);
    _smonCards.add(this);
    this._press().watch(this.shadowRoot);
    // HA can reparent this instance after editing without assigning hass again.
    // Discarded measurements stay discarded; reconnect rechecks current authority
    // and starts a fresh request using the framework's existing hass reference.
    if (!this._detached && !this._deferredInitialRead) {
      // `hass` often arrives before the card is on the page and may not change for long after.
      if (this._hass) this._updateContent();
      return;
    }
    this._deferredInitialRead = false;
    this._detached = false;
    if (this._hass) this.hass = this._hass;
  }

  disconnectedCallback() {
    _smonCards.delete(this); this._sizesWanted = false;
    this._stopPlacementV53();
    clearTimeout(this._wakeTimer); this._entry = null; this._entitiesSeen = undefined; this._startingSeen = false;
    this._closeFullView(false);
    _disconnectFamilyNavigation(this);
    this._familyNavWidth = null;
    this._cancelStorageHistory();
    if (this._trendConnection?.removeEventListener) {
      this._trendConnection.removeEventListener('ready', this._trendReadyHandler);
      this._trendConnection.removeEventListener('disconnected', this._trendDisconnectHandler);
    }
    this._trendListenersBound = false;
    this._trendReady = false;
    this._trendConnection = null;
    window.removeEventListener('online', this._trendOnlineHandler);
    window.removeEventListener('offline', this._trendOfflineHandler);
    this._trendBrowserBound = false;
    this._detached = true;
    this._nativeStatus = null; this._nativeError = null;
    this._storageResult = 'not_checked';
    this._storageEpoch = (this._storageEpoch || 0) + 1;
    if (this._updateContentRAF) cancelAnimationFrame(this._updateContentRAF);
    this._updateContentRAF = null;
    this._storageData = null;
    this._loading = false;
    this._firstHassRender = false;
    const content = this.shadowRoot.getElementById('content');
    if (content) { content.replaceChildren(); content._storageTrendHtml = null; }
    this._contentPaint = null;
  }

  setActiveTab(tabId) {
    this._legacyTab = ['top', 'cleanup'].includes(tabId) ? tabId : null;
    if (tabId === 'top') this._resourcesOpen = true;
    this._cleanupOpen = false;
    this._activeTab = this._normalizeTab(tabId);
    this._render();
    this._updateContent();
  }
}


SMON_L.registerCardOnce(window, 'ha-storage-monitor', HAStorageMonitor, {
  type: 'ha-storage-monitor',
  name: 'Storage Monitor',
  description: 'Host disk usage, backup and add-on sizes from the Supervisor, Recorder database and integration overview, and optional recorded storage history.',
  preview: true
});

console.info(
  '%c  HA-STORAGE-MONITOR  %c v5.4.7 ',
  'background: #4caf50; color: white; font-weight: bold; padding: 2px 6px; border-radius: 4px 0 0 4px;',
  'background: #e8f5e9; color: #4caf50; font-weight: bold; padding: 2px 6px; border-radius: 0 4px 4px 0;'
);

class HaStorageMonitorEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._config = {};
  }
  setConfig(config) {
    this._config = { ...config };
    this._nativeEditorGuard?.observe();
    this._render(false);
  }
  set hass(hass) {
    const language = (hass?.locale?.language || hass?.language)?.startsWith('pl') ? 'pl' : 'en';
    this._hass = hass; smonWatchClock(hass);
    const form = this.shadowRoot.querySelector('#smon-layout-form ha-form');
    if (form) form.hass = hass;
    this._nativeEditorGuard?.observe();
    if (this._nativeEditorStatus && smonNow(hass) - this._nativeEditorStatus.readAt > 3600000) { this._nativeEditorStatus = null; this._render(); }
    this.classList.toggle('bento-dark', hass?.themes?.darkMode === true);
    createUiV3({language}).applyTheme(this);
    const sourceKey = JSON.stringify([hass?.user?.id, hass?.user?.is_admin === true, hass?.user?.is_active !== false, this._editorHistorySources().map(([id, state]) => [id, state.attributes.unit_of_measurement])]);
    if (this._language === language && this._sourceKey === sourceKey) return;
    this._language = language;
    this._sourceKey = sourceKey;
    this._render();
  }
  _ensureNativeEditorGuard() {
    if (!this._nativeEditorGuard) {
      this._nativeEditorGuard = createTariffGuardV3({getHass: () => this._hass,
        getContext: () => ({entry: this._config.backend_entry_id || null}), browser: window});
      this._nativeEditorGuard.subscribe(() => {
        this._nativeEditorStatus = null; this._systemMonitorSuggestions = null; this._systemMonitorSelection = null; this._systemMonitorError = false;
        if (this.isConnected) this._render();
      });
      this._nativeEditorGuard.subscribeWire(() => { if (this.isConnected) this._render(); });
    }
    return this._nativeEditorGuard;
  }
  _loadNativeEditorSources() {
    if (this._nativeEditorPending) return this._nativeEditorPending;
    const guard = this._ensureNativeEditorGuard(), token = guard.snapshot();
    if (!this.isConnected || !guard.current(token, true) || guard.occupied()) return Promise.resolve();
    this._nativeEditorError = false;
    const work = (async () => {
      try {
        const {raw, entryId} = await smonAskBackend(this._hass, message => guard.call(token, message, true),
          'ha_storage_monitor/status', this._config.backend_entry_id);
        if (!this.isConnected || !guard.current(token, true)) return;
        smonLearnClock(this._hass, raw?.read_at);
        this._nativeEditorStatus = _StorageBackend.validateStatus(raw, {entryId, nowMs: smonNow(this._hass)});
      } catch (error) {
        if (this.isConnected && guard.current(token, true)) { this._nativeEditorStatus = null; this._nativeEditorError = smonBackendErrorKey(error) || true; }
      } finally {
        if (this._nativeEditorPending === work) this._nativeEditorPending = null;
        if (this.isConnected) this._render();
      }
    })();
    this._nativeEditorPending = work;
    this._render();
    return work;
  }
  async _loadSystemMonitorSuggestions() {
    const guard = this._ensureNativeEditorGuard(), token = guard.snapshot();
    if (!this.isConnected || !guard.current(token, true) || guard.occupied()) return;
    this._systemMonitorSuggestions = null; this._systemMonitorSelection = null; this._systemMonitorError = false;
    try {
      const {raw: result, entryId} = await smonAskBackend(this._hass, message => guard.call(token, message, true),
        'ha_storage_monitor/sources', this._config.backend_entry_id);
      if (!this.isConnected || !guard.current(token, true)) return;
      if (result?.schema_version !== 1 || !Array.isArray(result.sources) ||
          (entryId && result.entry_id !== entryId)) throw new Error('Invalid sources');
      const candidates = result.sources.filter(item => typeof item.mountpoint === 'string' && item.mountpoint &&
        item.system_monitor?.reason === 'matched' && item.system_monitor.entity_ids?.used && item.system_monitor.entity_ids?.free)
        .map(item => ({scope: item.mountpoint, used: item.system_monitor.entity_ids.used, free: item.system_monitor.entity_ids.free}));
      const sources = new Set(this._editorHistorySources().filter(([, state]) => _storageBytes(state.state, state.attributes) !== null).map(([id]) => id));
      this._systemMonitorSuggestions = candidates.filter(pair => pair.used !== pair.free && sources.has(pair.used) && sources.has(pair.free) &&
        candidates.filter(other => other.scope === pair.scope || [other.used, other.free].some(id => id === pair.used || id === pair.free)).length === 1);
    } catch (error) { if (this.isConnected && guard.current(token, true)) { this._systemMonitorSuggestions = null; this._systemMonitorError = smonBackendErrorKey(error) || true; } }
    if (this.isConnected) this._render();
  }
  _systemMonitorBlocked() {
    const c = this._config.measured_history || {};
    return Boolean(c.used_entity || c.total_entity || c.free_entity ||
      (this._config.data_source !== 'legacy' && ((this._config.data_source && this._config.data_source !== 'auto') ||
        this._config.backend_source || this._config.backend_entry_id)));
  }
  _systemMonitorFields() {
    if (this._hass?.user?.is_admin !== true || this._hass.user.is_active === false) return '';
    const pl = this._language === 'pl', t = (en, polish) => pl ? polish : en;
    const occupied = this._systemMonitorBlocked();
    const pairs = this._systemMonitorSuggestions || [];
    return '<fieldset class="history-editor"><legend>System Monitor</legend><p>' +
      t('Optional fallback: use existing used and free sensors. Total and history remain unavailable. Existing manual mappings take priority.',
        'Opcjonalne źródło zastępcze: istniejące sensory zajętego i wolnego miejsca. Pojemność i historia pozostaną niedostępne. Ręczne mapowanie ma pierwszeństwo.') +
      '</p><button type="button" data-system-load>' + t('Find sensor pairs', 'Znajdź pary sensorów') + '</button>' +
      (this._systemMonitorError ? '<p role="status">' + (_esc(smonBackendErrorText(this._hass, this._systemMonitorError, pl)) || t('System Monitor sources could not be loaded. Check the integration and try again.', 'Nie udało się wczytać źródeł System Monitor. Sprawdź integrację i spróbuj ponownie.')) + '</p>' : '') +
      (this._systemMonitorSuggestions ? '<label>' + t('Filesystem', 'System plików') + '<select id="cf_system_pair"><option value="">' +
      t('Select a pair', 'Wybierz parę') + '</option>' + pairs.map((pair, index) => '<option value="' + index + '" ' + (this._systemMonitorSelection === index ? 'selected' : '') + '>' +
      _esc(pair.scope + ' · ' + pair.used + ' / ' + pair.free) + '</option>').join('') + '</select></label>' +
      (!pairs.length ? '<p>' + t('No unambiguous active pair found.', 'Nie znaleziono jednoznacznej aktywnej pary.') + '</p>' : '') +
      '<label class="history-confirm"><input id="cf_system_confirm" type="checkbox">' +
      t('I confirm that both sensors measure this filesystem', 'Potwierdzam, że oba sensory mierzą ten system plików') + '</label>' +
      '<button type="button" data-system-apply ' + (occupied ? 'disabled' : '') + '>' + t('Apply confirmed pair', 'Zastosuj potwierdzoną parę') + '</button>' +
      (occupied ? '<p>' + t('Keep the existing mapping or switch to existing sensors / Supervisor before applying a pair.', 'Zachowaj istniejące mapowanie lub przed zastosowaniem pary przełącz na istniejące sensory / Supervisor.') + '</p>' : '') : '') + '</fieldset>';
  }
  _nativeEditorFields() {
    const pl = this._language === 'pl', text = (en, polish) => pl ? polish : en;
    if (this._hass?.user?.is_admin !== true || this._hass.user.is_active === false) return '';
    const mode = this._config.data_source || 'auto', source = this._config.backend_source || 'auto';
    const items = this._nativeEditorStatus?.sources || [], selected = items.some(item => item.source.source_uuid === source);
    const option = (value, label, current) => '<option value="' + _esc(value) + '" ' + (value === current ? 'selected' : '') + '>' + _esc(label) + '</option>';
    return '<fieldset class="history-editor"><legend>' + text('Storage data source', 'Źródło danych dysku') + '</legend><label>' +
      text('Read measurements from', 'Odczytuj pomiary z') + '<select id="cf_data_source">' +
      [['auto', text('Automatic — keep an existing explicit sensor selection', 'Automatycznie — zachowaj dotychczasowy jawny wybór sensorów')],
       ['native', text('Storage Monitor integration', 'Integracja Storage Monitor')],
       ['legacy', text('Existing sensors / Supervisor', 'Istniejące sensory / Supervisor')]].map(([v,l]) => option(v,l,mode)).join('') +
      (!['auto','native','legacy'].includes(mode) ? option(mode,mode,mode) : '') + '</select></label><p>' +
      text('The integration samples filesystems visible to the HA process. It provides history and a limited fill estimate; it does not measure category sizes or remote NAS disks. Configure the available filesystems in Settings → Devices & services → Storage Monitor.',
        'Integracja próbkuje systemy plików widoczne dla procesu HA. Zapewnia historię i ograniczoną prognozę zapełnienia; nie mierzy rozmiarów kategorii ani zdalnych dysków NAS. Dostępne systemy plików skonfiguruj w menu Ustawienia → Urządzenia oraz usługi → Storage Monitor.') +
      '</p><button type="button" data-native-editor-load ' + (this._nativeEditorPending || this._nativeEditorGuard?.occupied() ? 'disabled' : '') + '>' +
      text('Load configured filesystems', 'Wczytaj skonfigurowane systemy plików') + '</button><label>' + text('Filesystem', 'System plików') +
      '<select id="cf_backend_source">' + option('auto',text('Automatic only when exactly one source is configured', 'Automatycznie tylko przy jednym skonfigurowanym źródle'),source) +
      (source !== 'auto' && !selected ? option(source,source + ' · ' + text('not loaded / unavailable','niewczytany / niedostępny'),source) : '') +
      items.map(item => option(item.source.source_uuid,item.source.label + ' · ' + item.source.source_uuid,source)).join('') + '</select></label>' +
      (this._nativeEditorError ? '<p role="status">' + (_esc(smonBackendErrorText(this._hass, this._nativeEditorError, pl)) || text('Sources could not be loaded. Check integration setup and administrator access, then try again.',
        'Nie udało się wczytać źródeł. Sprawdź konfigurację integracji i uprawnienia administratora, potem spróbuj ponownie.')) + '</p>' : '') + '</fieldset>';
  }
  _editorHistorySources() {
    if (this._hass?.user?.is_admin !== true || this._hass.user.is_active === false) return [];
    return Object.entries(this._hass?.states || {}).filter(([id, state]) => id.startsWith('sensor.') &&
      state?.attributes?.device_class === 'data_size' && Object.hasOwn(STORAGE_HISTORY_UNITS, state.attributes.unit_of_measurement || '')).sort(([a], [b]) => a.localeCompare(b));
  }
  _historyEditorFields() {
    const pl = this._language === 'pl', c = this._config.measured_history || {};
    const label = (en, polish) => pl ? polish : en;
    if (this._hass?.user?.is_admin !== true || this._hass.user.is_active === false) return `<p>${label('Storage history configuration requires a Home Assistant administrator.', 'Konfiguracja historii dysku wymaga administratora Home Assistant.')}</p>`;
    const field = (key, title) => {
      const sources = this._editorHistorySources();
      const selected = c[key] || '';
      return `<label>${title}<select id="cf_${key}"><option value="">${label('Select existing sensor', 'Wybierz istniejący sensor')}</option>${selected && !sources.some(([id]) => id === selected) ? `<option value="${_esc(selected)}" selected>${_esc(selected)} · ${label('unavailable', 'niedostępny')}</option>` : ''}${sources.map(([id, state]) => `<option value="${_esc(id)}" ${id === selected ? 'selected' : ''}>${_esc(id)} · ${_esc(state.attributes.unit_of_measurement)}</option>`).join('')}</select></label>`;
    };
    return `<fieldset class="history-editor"><legend>${label('Measured Recorder history (administrator)', 'Zmierzona historia Recorder (administrator)')}</legend><p>${label('Use two existing recorded data-size sensors for the same filesystem. This card reads them; it does not create sensors.', 'Użyj dwóch istniejących, zapisywanych sensorów rozmiaru tego samego systemu plików. Karta je odczytuje; nie tworzy sensorów.')}</p>${field('used_entity',label('Used sensor', 'Sensor użycia'))}${field('total_entity',label('Capacity sensor', 'Sensor pojemności'))}${field('free_entity',label('Free sensor (alternative to capacity)', 'Sensor wolnego miejsca (zamiast pojemności)'))}<label>${label('Filesystem / scope', 'System plików / zakres')}<input id="cf_scope" type="text" value="${_esc(c.scope ?? '')}"></label><label class="history-confirm"><input id="cf_same_filesystem" type="checkbox" ${c.same_filesystem === true ? 'checked' : ''}>${label('I confirm both sources measure the same filesystem', 'Potwierdzam, że oba źródła mierzą ten sam system plików')}</label><p>${label('Loading history does not prove Recorder retention or completeness. Source pairing is your explicit confirmation.', 'Pobranie historii nie dowodzi retencji ani kompletności Recorder. Powiązanie źródeł wymaga Twojego jawnego potwierdzenia.')}</p></fieldset>`;
  }
  // Card size, appearance, interactions, tabs and title: Home Assistant's own
  // form with the shared layout schema. Defaults are shown as values so toggles
  // start in their real state; mergeEditorValue removes them again, so the
  // saved YAML stays minimal and clearing the size restores the full card.
  _formData() {
    let normalized = {};
    try { normalized = SMON_L.normalizeCardLayoutConfig(this._config, SMON_LAYOUT); } catch (_) {}
    const data = {...this._config};
    for (const key of ['show_header', 'show_help', 'show_support', 'show_icon', 'show_name', 'show_state', 'appearance', 'accent', 'tabs', 'quick_actions'])
      if (data[key] === undefined && normalized[key] !== undefined) data[key] = normalized[key];
    for (const key of ['tap_target', 'hold_action', 'double_tap_action']) if (data[key] === undefined && typeof normalized[key] === 'string') data[key] = normalized[key];
    if (data.variant !== undefined && !SMON_L.VARIANTS.includes(data.variant)) delete data.variant;
    if (data.default_tab !== undefined && !SMON_TABS.includes(data.default_tab)) delete data.default_tab;
    return data;
  }
  _renderLayoutForm() {
    const host = this.shadowRoot.getElementById('smon-layout-form');
    if (!host) return;
    let form = host.querySelector('ha-form');
    if (!form) {
      form = this.ownerDocument.createElement('ha-form');
      form.addEventListener('value-changed', event => {
        event.stopPropagation();
        const before = this._config, value = event.detail?.value || {};
        const next = SMON_L.mergeEditorValue(before, value, SMON_LAYOUT);
        // Values the form cannot show (a 5.3 legacy tab, an unknown size, an
        // intentionally empty title) stay until the user picks another one.
        if (before.variant !== undefined && !SMON_L.VARIANTS.includes(before.variant) && value.variant === undefined) next.variant = before.variant;
        if (before.default_tab !== undefined && !SMON_TABS.includes(before.default_tab) && value.default_tab === undefined) next.default_tab = before.default_tab;
        if (before.title === '' && (value.title === '' || value.title === undefined)) next.title = '';
        this._config = next;
        this._dispatch(); this._renderLayoutForm();
      });
      host.append(form);
    }
    const language = this._language === 'pl' ? 'pl' : 'en', labels = SMON_L.editorLabels(language);
    form.hass = this._hass; form.data = this._formData();
    form.schema = SMON_L.editorSchema(SMON_LAYOUT, {language, config: this._config});
    form.computeLabel = item => labels[item.name] ?? item.name;
  }
  _dispatch() {
    clearTimeout(this._dispatchTimer);
    this._dispatchTimer = null;
    this.dispatchEvent(new CustomEvent('config-changed', { detail: { config: this._config }, bubbles: true, composed: true }));
  }
  // Typing keeps the draft locally and reports it once the user pauses or
  // leaves the field (change), instead of rebuilding the preview per keystroke.
  _dispatchSoon() {
    clearTimeout(this._dispatchTimer);
    this._dispatchTimer = setTimeout(() => this._dispatch(), STORAGE_EDITOR_INPUT_DEBOUNCE_MS);
  }
  _flushDispatch() {
    if (this._dispatchTimer) this._dispatch();
  }
  _render(preserveDraft = true) {
    if (this._composing) { this._renderPending = true; return; }
    const active = this.shadowRoot.activeElement;
    const draft = preserveDraft && active?.matches('input[type=text]') ? {id: active.id, value: active.value} : null;
    const familyFocus = _rememberFamilyEditorFocus(this);
    let legacy = this.shadowRoot.getElementById('smon-editor-sources');
    if (!legacy) {
      this.shadowRoot.innerHTML = '<style>:host{display:block}</style><div id="smon-layout-form"></div><div id="smon-editor-sources"></div>';
      legacy = this.shadowRoot.getElementById('smon-editor-sources');
    }
    this._renderLayoutForm();
    legacy.innerHTML = `
      <style>${createUiV3({language:this._language}).css}${_FAMILY_CONTROL_CSS}${STORAGE_PRESENTATION_CSS}
            #smon-editor-sources { display:block; padding:0 16px 16px; }
            h3 { margin:0 0 16px; font-size:15px; font-weight:600; color:var(--bento-text, var(--primary-text-color,#1e293b)); }
            input { outline:none; transition:border-color .2s; }
            input:focus { border-color:var(--bento-primary, var(--primary-color,#3b82f6)); }
            .history-editor { border:1px solid var(--divider-color,#ddd); border-radius:8px; margin-top:16px; min-width:0; }
            .history-editor label { display:flex; flex-direction:column; gap:5px; margin:12px 0; font-size:13px; }
            .history-editor input,.history-editor select { min-height:44px; width:100%; max-width:100%; box-sizing:border-box; background:var(--card-background-color,#fff); color:var(--primary-text-color,#222); border:1px solid var(--divider-color,#aaa); border-radius:6px; padding:8px; }
            .history-editor .history-confirm { flex-direction:row; align-items:center; }.history-confirm input { width:24px; min-width:24px; }
            .history-editor p { font-size:13px; line-height:1.5; color:var(--secondary-text-color,#555); }
        </style>
            ${this._nativeEditorFields()}
            ${this._historyEditorFields()}
            ${this._systemMonitorFields()}
    `;
    if (draft) { const input = this.shadowRoot.getElementById(draft.id); if (input) input.value = draft.value; }
    _restoreFamilyEditorFocus(this, familyFocus);
    for (const input of this.shadowRoot.querySelectorAll('input[type=text]')) {
      input.addEventListener('compositionstart', () => { this._composing = true; });
      input.addEventListener('compositionend', () => { this._composing = false; if (this._renderPending) { this._renderPending = false; this._render(); } });
    }
    this.shadowRoot.querySelector('[data-system-load]')?.addEventListener('click', () => this._loadSystemMonitorSuggestions());
    this.shadowRoot.querySelector('#cf_system_pair')?.addEventListener('change', event => {
      this._systemMonitorSelection = /^(0|[1-9][0-9]*)$/.test(event.target.value) ? Number(event.target.value) : null;
    });
    this.shadowRoot.querySelector('[data-system-apply]')?.addEventListener('click', () => {
      const guard = this._ensureNativeEditorGuard(), token = guard.snapshot(), c = this._config.measured_history || {};
      const selected = this.shadowRoot.getElementById('cf_system_pair')?.value;
      if (!this.isConnected || !guard.current(token, true) || !this.shadowRoot.getElementById('cf_system_confirm')?.checked ||
          !/^(0|[1-9][0-9]*)$/.test(selected || '') || this._systemMonitorBlocked()) return;
      const pair = this._systemMonitorSuggestions?.[Number(selected)], sources = new Set(this._editorHistorySources().filter(([, state]) => _storageBytes(state.state, state.attributes) !== null).map(([id]) => id));
      if (!pair || !sources.has(pair.used) || !sources.has(pair.free)) return;
      this._config = {...this._config, data_source: 'legacy', measured_history: {...c, used_entity: pair.used,
        free_entity: pair.free, total_entity: '', scope: pair.scope, same_filesystem: true}};
      this._dispatch(); this._render();
    });
    this.shadowRoot.querySelector('[data-native-editor-load]')?.addEventListener('click', () => this._loadNativeEditorSources());
    for (const key of ['data_source', 'backend_source']) this.shadowRoot.getElementById('cf_' + key)?.addEventListener('change', event => {
      const guard = this._ensureNativeEditorGuard(), token = guard.snapshot();
      if (!this.isConnected || !guard.current(token, true)) return;
      const value = event.target.value;
      if (key === 'data_source' && !['auto','native','legacy'].includes(value)) return;
      if (key === 'backend_source' && value !== 'auto' &&
          !this._nativeEditorStatus?.sources.some(item => item.source.source_uuid === value)) return;
      this._config = {...this._config, [key]: value, ...(key === 'backend_source' ? {data_source: 'native'} : {})};
      this._dispatch(); this._render();
    });
    for (const key of ['used_entity', 'total_entity', 'free_entity', 'scope', 'same_filesystem']) {
      this.shadowRoot.querySelector('#cf_' + key)?.addEventListener(key === 'scope' ? 'input' : 'change', event => {
        this._config = {...this._config, measured_history: {...this._config.measured_history,
          [key]: key === 'same_filesystem' ? event.target.checked : event.target.value,
          ...(key === 'same_filesystem' ? {} : {same_filesystem: false}),
          ...(key === 'total_entity' && event.target.value ? {free_entity: ''} : {}),
          ...(key === 'free_entity' && event.target.value ? {total_entity: ''} : {})}};
        if (key !== 'same_filesystem') this.shadowRoot.querySelector('#cf_same_filesystem').checked = false;
        if (key === 'total_entity' && event.target.value) this.shadowRoot.querySelector('#cf_free_entity').value = '';
        if (key === 'free_entity' && event.target.value) this.shadowRoot.querySelector('#cf_total_entity').value = '';
        if (key === 'scope') this._dispatchSoon(); else this._dispatch();
      });
    }
    this.shadowRoot.querySelector('#cf_scope')?.addEventListener('change', () => this._flushDispatch());
  }
  connectedCallback() { this._ensureNativeEditorGuard().resume(); this._render(); }
  disconnectedCallback() { this._flushDispatch(); this._nativeEditorStatus = null; this._nativeEditorGuard?.suspend(); }
}
SMON_L.registerCardOnce(window, 'ha-storage-monitor-editor', HaStorageMonitorEditor, null);

})();
