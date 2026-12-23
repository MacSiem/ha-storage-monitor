/* Storage Monitor 5.4.7 — native panel adapter. Public code, no household data. */
(() => {
  'use strict';
// The card module the panel may import: the integration's copy or the Dashboard (HACS) download.
const CARD_MODULE_PATHS = ['/ha-storage-monitor-assets/ha-storage-monitor.js',
  '/hacsfiles/ha-storage-monitor/ha-storage-monitor.js', '/local/community/ha-storage-monitor/ha-storage-monitor.js'];
// HA_PANEL_TOOLBAR_START
// HA Tools panel toolbar 1.0.0: self-contained, no dependencies; copy as is.
// A sidebar panel registered with panel_custom (embed_iframe: false) receives
// hass, narrow and panel from Home Assistant but no header of its own. On a
// phone (narrow) or with the sidebar hidden, Home Assistant's own panels show
// a toolbar with ha-menu-button and the title; this adds the same toolbar and
// leaves the wide layout untouched. Usage in the panel element:
//   this._toolbar = createPanelToolbar();
//   set panel(v) / set narrow(v) / set hass(v): store the value, then sync;
//   after every render that replaces the shadow root's content: sync again.
//   sync: this._toolbar.sync(this.shadowRoot, { hass, narrow, panel, title })
// Cards (no panel property) never get a toolbar.
const createPanelToolbar = () => {
  const CSS = '.hat-panel-toolbar{display:flex;align-items:center;box-sizing:border-box;' +
    'height:calc(var(--header-height,56px) + var(--safe-area-inset-top,0px));padding:var(--safe-area-inset-top,0px) 12px 0;' +
    'position:sticky;top:0;z-index:4;font-size:20px;font-weight:400;' +
    'background:var(--app-header-background-color,var(--primary-color));color:var(--app-header-text-color,var(--text-primary-color,#fff));' +
    'border-bottom:var(--app-header-border-bottom,none)}' +
    '.hat-panel-toolbar .hat-panel-title{margin-inline-start:24px;flex:1;min-width:0;line-height:20px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}';
  let bar = null, menu = null, heading = null;
  return {
    sync(root, { hass, narrow, panel, title } = {}) {
      const wanted = !!root && !!panel && !!hass && (narrow === true || hass.dockedSidebar === 'always_hidden');
      if (!wanted) { if (bar?.parentNode) bar.remove(); return false; }
      if (!bar) {
        const doc = root.ownerDocument || document;
        bar = doc.createElement('div');
        bar.className = 'hat-panel-toolbar';
        const style = doc.createElement('style');
        style.textContent = CSS;
        menu = doc.createElement('ha-menu-button');
        heading = doc.createElement('div');
        heading.className = 'hat-panel-title';
        bar.append(style, menu, heading);
      }
      menu.hass = hass;
      menu.narrow = narrow === true;
      const text = String(title || panel.title || '');
      if (heading.textContent !== text) heading.textContent = text;
      if (root.firstChild !== bar) root.prepend(bar);
      return true;
    },
  };
};
// HA_PANEL_TOOLBAR_END

  class StorageMonitorPanel extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({mode: 'open'});
      this.shadowRoot.innerHTML = `<style>:host{display:block;box-sizing:border-box;color:var(--primary-text-color);background:var(--primary-background-color);min-height:100%}.surface{max-width:1400px;margin:auto;min-width:0;padding:16px}p{padding:16px;overflow-wrap:anywhere}</style><div class="surface"><p role="status" aria-live="polite"></p></div>`;
      this._epoch = 0;
      this._card = null;
      this._hass = null;
      this._panel = null;
      this._narrow = false;
      this._toolbar = createPanelToolbar();
      this._toolbarShown = false;
    }
    set hass(value) { this._hass = value; this._syncToolbar(); this._sync(); }
    set panel(value) { this._panel = value; this._syncToolbar(); this._sync(); }
    get panel() { return this._panel; }
    set narrow(value) { this._narrow = value === true; this._syncToolbar(); }
    get narrow() { return this._narrow; }
    connectedCallback() { this._syncToolbar(); this._sync(); }
    // On a phone (or with the sidebar hidden) Home Assistant's toolbar carries
    // the menu button and the panel title. The card then leaves out its own
    // title (show_title: false) but keeps its buttons, so the title is not
    // shown twice; on wider screens the card's title is the page title.
    _syncToolbar() {
      const shown = this._toolbar.sync(this.shadowRoot, {hass: this._hass, narrow: this._narrow, panel: this._panel, title: this._panel?.title});
      if (shown === this._toolbarShown) return;
      this._toolbarShown = shown;
      if (this._card) this._card.setConfig(this._cardConfig(this._cardEntry));
    }
    _cardConfig(entry) {
      return {type: 'custom:ha-storage-monitor', variant: 'full', default_tab: 'trend',
        backend_entry_id: entry, backend_source: 'auto', ...(this._toolbarShown ? {show_title: false} : {})};
    }
    disconnectedCallback() { this._epoch++; this._removeCard(); }
    _removeCard() {
      if (this._card) { this._card.hass = null; this._card.remove(); }
      this._card = null;
      this._cardIdentity = null;
      this._cardEntry = null;
    }
    _message(en, pl) {
      const lang = this._hass?.locale?.language || this._hass?.language || 'en';
      let status = this.shadowRoot.querySelector('p');
      if (!status) {
        status = document.createElement('p');
        status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
        this.shadowRoot.querySelector('.surface').append(status);
      }
      status.textContent = lang.startsWith('pl') ? pl : en;
    }
    async _sync() {
      const epoch = ++this._epoch;
      if (!this.isConnected) return;
      const hass = this._hass, config = this._panel?.config || {};
      if (hass?.user?.is_admin !== true || hass.user.is_active === false || !hass.user.id) {
        this._removeCard();
        this._message('An active administrator is required.', 'Wymagane jest konto aktywnego administratora.');
        return;
      }
      const entry = config.entry_id;
      if (typeof entry !== 'string' || !/^[a-z0-9_-]{1,128}$/i.test(entry)) {
        this._removeCard();
        this._message('Configure Storage Monitor in Settings → Devices & services.', 'Skonfiguruj Storage Monitor w menu Ustawienia → Urządzenia oraz usługi.');
        return;
      }
      const identity = JSON.stringify([entry, hass.user.id]);
      if (this._card && this._cardIdentity === identity && this._connection === hass.connection) {
        this._card.hass = hass;
        return;
      }
      this._removeCard();
      this._message('Loading Storage Monitor…', 'Wczytywanie Storage Monitor…');
      const current = () => this.isConnected && this._epoch === epoch &&
        this._hass?.connection === hass.connection && this._hass?.user?.id === hass.user.id &&
        this._hass?.user?.is_admin === true && this._hass?.user?.is_active !== false;
      try {
        if (!customElements.get('ha-storage-monitor') && config.card_url) {
          const url = new URL(config.card_url, location.href);
          if (url.origin !== location.origin || !CARD_MODULE_PATHS.includes(url.pathname)) {
            throw new Error('invalid_card_module');
          }
          // The integration passes the URL the dashboards load (its own copy or
          // the Dashboard download, whichever is newer), so both share one module.
          await import(url.href);
        }
        if (!customElements.get('ha-storage-monitor')) {
          let timer;
          try {
            await Promise.race([customElements.whenDefined('ha-storage-monitor'),
              new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('card_not_loaded')), 10000); })]);
          } finally { clearTimeout(timer); }
        }
        if (!current()) return;
        if (customElements.get('ha-storage-monitor').storageBackendSchemaVersion !== 1) {
          this._message('Update the Storage Monitor card in HACS (Marketplace since Home Assistant 2026.11) and reload this page.',
            'Zaktualizuj kartę Storage Monitor w HACS (od Home Assistant 2026.11: Marketplace) i odśwież tę stronę.');
          return;
        }
        const card = document.createElement('ha-storage-monitor');
        card.setConfig(this._cardConfig(entry));
        card.hass = this._hass;
        this.shadowRoot.querySelector('p')?.remove();
        this.shadowRoot.querySelector('.surface').append(card);
        this._card = card;
        this._cardEntry = entry;
        this._cardIdentity = identity;
        this._connection = hass.connection;
      } catch (_) {
        if (current()) this._message('Storage Monitor could not be loaded. Check its installation in HACS (Marketplace since Home Assistant 2026.11) and reload.',
          'Nie udało się wczytać Storage Monitor. Sprawdź instalację w HACS (od Home Assistant 2026.11: Marketplace) i odśwież stronę.');
      }
    }
  }
  if (!customElements.get('ha-storage-monitor-panel')) customElements.define('ha-storage-monitor-panel', StorageMonitorPanel);
})();
