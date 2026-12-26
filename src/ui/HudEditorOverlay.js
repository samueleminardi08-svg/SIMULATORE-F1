/**
 * Editor Visuale Drag-and-Drop in-game per l'HUD Personalizzato (`custom`).
 * - Overlay interattivo sopra la pista con hitbox sincronizzate via getBoundingClientRect().
 * - Drag-and-drop (Pointer Events), resize corner handle, snap a griglia 2%, guide centrali 50%.
 * - Barra superiore: profili multipli, Copia da preset, Anteprima Visuale, Import/Export JSON.
 * - Pannello laterale richiudibile: tab Widget (catalogo 19 tipi) e tab Opzioni (scala/opacità/bg/camera/opzioni interne/metriche).
 */

import {
  CUSTOM_METRIC_DEFS,
  WIDGET_ANCHORS,
  WIDGET_BG_STYLES,
  WIDGET_CAMERA_RULES,
  WIDGET_CATALOG,
  WIDGET_CATALOG_LIST,
  buildCustomProfileFromPreset,
  cloneCustomHudProfile,
  createCustomHudProfile,
  createWidgetInstance,
  deleteCustomHudProfile,
  duplicateCustomHudProfile,
  exportCustomHudProfileJson,
  getActiveCustomHudProfile,
  importCustomHudProfileJson,
  loadCustomHudStore,
  renameCustomHudProfile,
  saveCustomHudStore,
  upsertCustomHudProfile,
} from '../config/customHudConfig.js';
import { buildMockHudSnapshot } from './CustomHudWidgets.js';
import { getWidgetPreviewSvg } from './HudWidgetPreviews.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export class HudEditorOverlay {
  /**
   * @param {{ hudOverlay: import('./HudOverlay.js').HudOverlay, onSaveAndClose?: Function, onClose?: Function, onProfileChange?: Function }} opts
   */
  constructor(opts = {}) {
    this.hudOverlay = opts.hudOverlay || null;
    this.onSaveAndClose = opts.onSaveAndClose || null;
    this.onClose = opts.onClose || null;
    this.onProfileChange = opts.onProfileChange || null;

    this.rootEl =
      typeof document !== 'undefined' ? document.getElementById('hud-editor-overlay') : null;
    this._isOpen = false;
    this._store = loadCustomHudStore();
    this._workingProfile = cloneCustomHudProfile(getActiveCustomHudProfile(this._store));
    this._selectedId = null;
    this._activeTab = 'widgets'; // 'widgets' | 'options'
    this._drawerCollapsed = false;
    this._moreMenuOpen = false;
    this._snapEnabled = true;
    this._guidesEnabled = true;
    this._previewCamera = 'tcam';
    this._liveSnapshotGetter = null;
    this._rafId = 0;
    this._toastTimer = 0;

    this._dragState = null;
    this._boxByInstance = new Map();

    this._onPointerMoveBound = (e) => this._handlePointerMove(e);
    this._onPointerUpBound = () => this._handlePointerUp();
    this._onKeyDownBound = (e) => this._handleKeyDown(e);
    this._onResizeBound = () => this._refreshHitboxes();
    this._onDocClickBound = (e) => {
      if (this._moreMenuOpen && this._moreWrapEl && !this._moreWrapEl.contains(e.target)) {
        this._setMoreMenuOpen(false);
      }
    };

    if (this.rootEl) {
      this._buildShell();
    }
  }

  isOpen() {
    return this._isOpen;
  }

  getStore() {
    return this._store;
  }

  reloadFromStorage() {
    this._store = loadCustomHudStore();
    const active = getActiveCustomHudProfile(this._store);
    this._workingProfile = cloneCustomHudProfile(active);
    this.hudOverlay?.setCustomHudProfile(active, { refreshNow: true });
    if (this._isOpen) {
      this._renderAll();
    }
    return active;
  }

  open({ cameraModeId = 'tcam', getLiveSnapshot = null } = {}) {
    if (!this.rootEl || this._isOpen) return;
    this._store = loadCustomHudStore();
    this._workingProfile = cloneCustomHudProfile(getActiveCustomHudProfile(this._store));
    this._previewCamera = cameraModeId || 'tcam';
    this._liveSnapshotGetter = typeof getLiveSnapshot === 'function' ? getLiveSnapshot : null;
    this._isOpen = true;
    this._selectedId = this._workingProfile.widgets.find((w) => w.enabled)?.instanceId || null;

    this.rootEl.style.display = 'block';
    this.rootEl.setAttribute('aria-hidden', 'false');
    this.hudOverlay?.setCustomHudProfile(this._workingProfile, { refreshNow: false });
    this.hudOverlay?.setHudEditorMode(true, { cameraOverride: this._previewCamera });

    window.addEventListener('pointermove', this._onPointerMoveBound);
    window.addEventListener('pointerup', this._onPointerUpBound);
    window.addEventListener('keydown', this._onKeyDownBound, true);
    window.addEventListener('resize', this._onResizeBound);
    document.addEventListener('pointerdown', this._onDocClickBound, true);

    this._renderAll();
    this._startPreviewLoop();
  }

  close({ save = false } = {}) {
    if (!this._isOpen) return;
    if (save) {
      this._commitWorkingProfile(false);
    }
    this._isOpen = false;
    this._stopPreviewLoop();
    this._dragState = null;
    this._setMoreMenuOpen(false);

    window.removeEventListener('pointermove', this._onPointerMoveBound);
    window.removeEventListener('pointerup', this._onPointerUpBound);
    window.removeEventListener('keydown', this._onKeyDownBound, true);
    window.removeEventListener('resize', this._onResizeBound);
    document.removeEventListener('pointerdown', this._onDocClickBound, true);

    this.rootEl.style.display = 'none';
    this.rootEl.setAttribute('aria-hidden', 'true');

    const active = getActiveCustomHudProfile(this._store);
    this.hudOverlay?.setCustomHudProfile(active, { refreshNow: false });
    this.hudOverlay?.setHudEditorMode(false);

    if (save) {
      this.onSaveAndClose?.(active, this._store);
    } else {
      this.onClose?.(active, this._store);
    }
  }

  _startPreviewLoop() {
    this._stopPreviewLoop();
    const tick = (nowMs) => {
      if (!this._isOpen) return;
      const liveSnap = this._liveSnapshotGetter?.() || null;
      const snap = liveSnap || buildMockHudSnapshot(nowMs / 1000);
      this.hudOverlay?.applyCustomHudLayoutNow(snap);
      this._refreshHitboxes();
      this._rafId = window.requestAnimationFrame(tick);
    };
    this._rafId = window.requestAnimationFrame(tick);
  }

  _stopPreviewLoop() {
    if (this._rafId) {
      window.cancelAnimationFrame(this._rafId);
      this._rafId = 0;
    }
  }

  _commitWorkingProfile(showToastMsg = true) {
    this._store = saveCustomHudStore(upsertCustomHudProfile(this._store, this._workingProfile));
    this._workingProfile = cloneCustomHudProfile(getActiveCustomHudProfile(this._store));
    this.hudOverlay?.setCustomHudProfile(this._workingProfile, { refreshNow: true });
    this.onProfileChange?.(this._workingProfile, this._store);
    if (showToastMsg) {
      this._showToast('Profilo salvato!');
    }
  }

  _showToast(msg) {
    if (!this._toastEl) return;
    this._toastEl.textContent = msg;
    this._toastEl.classList.add('is-visible');
    if (this._toastTimer) window.clearTimeout(this._toastTimer);
    this._toastTimer = window.setTimeout(() => {
      this._toastEl?.classList.remove('is-visible');
    }, 1800);
  }

  _buildShell() {
    this.rootEl.innerHTML = '';

    // Griglia visiva snap + guide centrali magnetiche
    this._gridEl = document.createElement('div');
    this._gridEl.className = 'he-snap-grid';
    this._guideVEl = document.createElement('div');
    this._guideVEl.className = 'he-guide-v';
    this._guideHEl = document.createElement('div');
    this._guideHEl.className = 'he-guide-h';

    // Layer hitbox drag-and-drop
    this._stageEl = document.createElement('div');
    this._stageEl.className = 'he-hitbox-stage';

    // Top bar (barra singola compatta e ordinata)
    const topBar = document.createElement('div');
    topBar.className = 'he-topbar';
    topBar.innerHTML = `
      <div class="he-top-group he-top-brand">
        <span class="he-badge">EDITOR HUD</span>
      </div>

      <span class="he-top-sep" aria-hidden="true"></span>

      <div class="he-top-group he-top-profile">
        <span class="he-top-lbl">Profilo</span>
        <select id="he-profile-select" class="he-select he-profile-sel" title="Seleziona profilo HUD personalizzato"></select>
        <button type="button" class="he-btn he-btn-icon" id="he-prof-new" title="Crea nuovo profilo HUD">+</button>
        <div class="he-more-wrap" id="he-more-wrap">
          <button type="button" class="he-btn he-btn-icon" id="he-more-btn" aria-haspopup="menu" aria-expanded="false" title="Altre azioni profilo (Duplica, Rinomina, Preset, JSON)">⋯</button>
          <div class="he-more-menu" id="he-more-menu" role="menu">
            <div class="he-menu-section-lbl">Profilo attivo</div>
            <button type="button" class="he-menu-item" id="he-prof-dup" role="menuitem"><span>Duplica profilo</span></button>
            <button type="button" class="he-menu-item" id="he-prof-ren" role="menuitem"><span>Rinomina profilo</span></button>
            <button type="button" class="he-menu-item is-danger" id="he-prof-del" role="menuitem"><span>Elimina profilo</span></button>
            <div class="he-menu-divider"></div>
            <div class="he-menu-section-lbl">Copia da preset</div>
            <button type="button" class="he-menu-item" data-he-copy-preset="broadcast" role="menuitem"><span>F1 Broadcast</span></button>
            <button type="button" class="he-menu-item" data-he-copy-preset="lama" role="menuitem"><span>Lama Telemetry</span></button>
            <button type="button" class="he-menu-item" data-he-copy-preset="f1_arc" role="menuitem"><span>F1-Like Compatto</span></button>
            <button type="button" class="he-menu-item" data-he-copy-preset="minimal" role="menuitem"><span>Minimale</span></button>
            <div class="he-menu-divider"></div>
            <div class="he-menu-section-lbl">Backup JSON</div>
            <button type="button" class="he-menu-item" id="he-export-json" role="menuitem"><span>Esporta JSON</span></button>
            <button type="button" class="he-menu-item" id="he-import-json" role="menuitem"><span>Importa JSON</span></button>
          </div>
        </div>
        <input type="file" id="he-import-file" accept=".json,application/json" style="display:none;" />
      </div>

      <span class="he-top-sep" aria-hidden="true"></span>

      <div class="he-top-group he-top-align" title="Allineamento">
        <button type="button" class="he-btn is-toggle" id="he-toggle-snap" title="Aggancia alla griglia 2%">Griglia</button>
        <button type="button" class="he-btn is-toggle" id="he-toggle-guides" title="Mostra guide centrali al 50%">Guide</button>
      </div>

      <span class="he-top-sep" aria-hidden="true"></span>

      <div class="he-top-group he-top-cam">
        <span class="he-top-lbl">Visuale</span>
        <div class="he-cam-pills" title="Simula la visibilità dei widget in base alla telecamera">
          <button type="button" class="he-cam-btn" data-he-cam="tcam">T-Cam</button>
          <button type="button" class="he-cam-btn" data-he-cam="cockpit">Abitacolo</button>
          <button type="button" class="he-cam-btn" data-he-cam="bonnet">Cofano</button>
        </div>
      </div>

      <span class="he-top-sep" aria-hidden="true"></span>

      <div class="he-top-group he-top-actions">
        <button type="button" class="he-btn is-toggle" id="he-drawer-toggle-top" title="Mostra o nascondi pannello Widget/Opzioni">Pannello</button>
        <button type="button" class="he-btn" id="he-cancel-btn" title="Chiudi senza salvare (Esc)">Annulla</button>
        <button type="button" class="he-btn is-primary" id="he-save-close-btn" title="Salva modifiche e chiudi (Ctrl+S)">Salva</button>
      </div>
    `;

    // Side Drawer
    this._drawerEl = document.createElement('aside');
    this._drawerEl.className = 'he-drawer';
    this._drawerEl.innerHTML = `
      <div class="he-drawer-head">
        <div class="he-drawer-tabs">
          <button type="button" class="he-tab-btn is-active" data-he-tab="widgets">Widget</button>
          <button type="button" class="he-tab-btn" data-he-tab="options">Opzioni</button>
        </div>
        <button type="button" class="he-drawer-collapse-btn" id="he-drawer-collapse" title="Riduci pannello laterale">Riduci ▸</button>
      </div>
      <div class="he-drawer-body" id="he-drawer-body"></div>
      <div class="he-drawer-footer">
        Trascina per spostare • Angolo giallo scala • Frecce 0.5% • Esc esci
      </div>
    `;

    // Tab flottante sempre visibile sul bordo destro quando il pannello è ridotto
    this._drawerReopenBtnEl = document.createElement('button');
    this._drawerReopenBtnEl.type = 'button';
    this._drawerReopenBtnEl.id = 'he-drawer-reopen-tab';
    this._drawerReopenBtnEl.className = 'he-drawer-reopen-tab';
    this._drawerReopenBtnEl.title = 'Apri pannello Widget & Opzioni';
    this._drawerReopenBtnEl.innerHTML = '<span>◂</span><span class="he-reopen-txt">PANNELLO</span>';
    this._drawerReopenBtnEl.addEventListener('click', () => this._setDrawerCollapsed(false));

    this._toastEl = document.createElement('div');
    this._toastEl.className = 'he-toast';

    this.rootEl.append(
      this._gridEl,
      this._guideVEl,
      this._guideHEl,
      this._stageEl,
      topBar,
      this._drawerEl,
      this._drawerReopenBtnEl,
      this._toastEl
    );

    // References & Events
    this._profileSelEl = topBar.querySelector('#he-profile-select');
    this._moreWrapEl = topBar.querySelector('#he-more-wrap');
    this._moreBtnEl = topBar.querySelector('#he-more-btn');
    this._moreMenuEl = topBar.querySelector('#he-more-menu');
    this._snapBtnEl = topBar.querySelector('#he-toggle-snap');
    this._guidesBtnEl = topBar.querySelector('#he-toggle-guides');
    this._drawerTopToggleBtnEl = topBar.querySelector('#he-drawer-toggle-top');
    this._camBtns = Array.from(topBar.querySelectorAll('[data-he-cam]'));
    this._drawerBodyEl = this._drawerEl.querySelector('#he-drawer-body');
    this._tabBtns = Array.from(this._drawerEl.querySelectorAll('[data-he-tab]'));
    this._collapseBtnEl = this._drawerEl.querySelector('#he-drawer-collapse');
    this._importFileEl = topBar.querySelector('#he-import-file');

    this._moreBtnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this._setMoreMenuOpen(!this._moreMenuOpen);
    });

    this._profileSelEl.addEventListener('change', () => {
      this._store.activeProfileId = this._profileSelEl.value;
      saveCustomHudStore(this._store);
      this._workingProfile = cloneCustomHudProfile(getActiveCustomHudProfile(this._store));
      this._selectedId = this._workingProfile.widgets.find((w) => w.enabled)?.instanceId || null;
      this.hudOverlay?.setCustomHudProfile(this._workingProfile, { refreshNow: true });
      this._renderAll();
    });

    topBar.querySelector('#he-prof-new').addEventListener('click', () => {
      this._setMoreMenuOpen(false);
      const name = window.prompt('Nome del nuovo profilo HUD:', 'Nuovo HUD');
      if (!name) return;
      const res = createCustomHudProfile(this._store, name, 'broadcast');
      if (res.error) { this._showToast(res.error); return; }
      this._store = saveCustomHudStore(res.store);
      this._workingProfile = cloneCustomHudProfile(res.profile);
      this._selectedId = this._workingProfile.widgets.find((w) => w.enabled)?.instanceId || null;
      this.hudOverlay?.setCustomHudProfile(this._workingProfile, { refreshNow: true });
      this._renderAll();
      this._showToast(`Creato "${res.profile.name}"`);
    });

    topBar.querySelector('#he-prof-dup').addEventListener('click', () => {
      this._setMoreMenuOpen(false);
      this._store = upsertCustomHudProfile(this._store, this._workingProfile);
      const res = duplicateCustomHudProfile(this._store, this._workingProfile.id);
      if (res.error) { this._showToast(res.error); return; }
      this._store = saveCustomHudStore(res.store);
      this._workingProfile = cloneCustomHudProfile(res.profile);
      this._renderAll();
      this._showToast(`Duplicato "${res.profile.name}"`);
    });

    topBar.querySelector('#he-prof-ren').addEventListener('click', () => {
      this._setMoreMenuOpen(false);
      const nextName = window.prompt('Rinomina profilo HUD:', this._workingProfile.name);
      if (!nextName || !nextName.trim()) return;
      this._workingProfile.name = nextName.trim().slice(0, 32);
      this._store = saveCustomHudStore(
        renameCustomHudProfile(this._store, this._workingProfile.id, this._workingProfile.name)
      );
      this._renderTopBar();
      this._showToast('Profilo rinominato');
    });

    topBar.querySelector('#he-prof-del').addEventListener('click', () => {
      this._setMoreMenuOpen(false);
      if (this._store.profiles.length <= 1) {
        this._showToast('Deve rimanere almeno un profilo.');
        return;
      }
      const res = deleteCustomHudProfile(this._store, this._workingProfile.id);
      if (res.error) { this._showToast(res.error); return; }
      this._store = saveCustomHudStore(res.store);
      this._workingProfile = cloneCustomHudProfile(getActiveCustomHudProfile(this._store));
      this._selectedId = this._workingProfile.widgets.find((w) => w.enabled)?.instanceId || null;
      this.hudOverlay?.setCustomHudProfile(this._workingProfile, { refreshNow: true });
      this._renderAll();
      this._showToast('Profilo eliminato');
    });

    topBar.querySelectorAll('[data-he-copy-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const presetId = btn.dataset.heCopyPreset;
        this._setMoreMenuOpen(false);
        if (!presetId) return;
        const seeded = buildCustomProfileFromPreset(presetId, this._workingProfile.name, this._workingProfile.id);
        this._workingProfile = seeded;
        this._selectedId = seeded.widgets.find((w) => w.enabled)?.instanceId || null;
        this.hudOverlay?.setCustomHudProfile(this._workingProfile, { refreshNow: true });
        this._renderAll();
        this._showToast(`Copiato da preset "${presetId}"`);
      });
    });

    this._snapBtnEl.addEventListener('click', () => {
      this._snapEnabled = !this._snapEnabled;
      this._renderTopBar();
    });

    this._guidesBtnEl.addEventListener('click', () => {
      this._guidesEnabled = !this._guidesEnabled;
      this._renderTopBar();
    });

    this._drawerTopToggleBtnEl.addEventListener('click', () => {
      this._setDrawerCollapsed(!this._drawerCollapsed);
    });

    this._camBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this._previewCamera = btn.dataset.heCam || 'tcam';
        this.hudOverlay?.setHudEditorMode(true, { cameraOverride: this._previewCamera });
        this._renderTopBar();
        this._refreshHitboxes();
      });
    });

    topBar.querySelector('#he-export-json').addEventListener('click', () => {
      this._setMoreMenuOpen(false);
      try {
        const json = exportCustomHudProfileJson(this._workingProfile);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const safeName = this._workingProfile.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
        a.href = url;
        a.download = `hud_${safeName || 'custom'}.json`;
        a.click();
        URL.revokeObjectURL(url);
        this._showToast('Profilo esportato in JSON!');
      } catch (err) {
        this._showToast(err?.message || 'Errore export JSON');
      }
    });

    topBar.querySelector('#he-import-json').addEventListener('click', () => {
      this._setMoreMenuOpen(false);
      this._importFileEl.value = '';
      this._importFileEl.click();
    });

    this._importFileEl.addEventListener('change', async () => {
      const file = this._importFileEl.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const res = importCustomHudProfileJson(text);
        if (!res.ok) {
          this._showToast(res.error || 'JSON non valido');
          return;
        }
        this._store = saveCustomHudStore(upsertCustomHudProfile(this._store, res.profile));
        this._workingProfile = cloneCustomHudProfile(res.profile);
        this._selectedId = this._workingProfile.widgets.find((w) => w.enabled)?.instanceId || null;
        this.hudOverlay?.setCustomHudProfile(this._workingProfile, { refreshNow: true });
        this._renderAll();
        this._showToast(`Importato "${res.profile.name}"!`);
      } catch {
        this._showToast('Errore lettura file JSON');
      }
    });

    topBar.querySelector('#he-cancel-btn').addEventListener('click', () => {
      this.close({ save: false });
    });

    topBar.querySelector('#he-save-close-btn').addEventListener('click', () => {
      this.close({ save: true });
    });

    this._tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this._activeTab = btn.dataset.heTab || 'widgets';
        this._renderDrawer();
      });
    });

    this._collapseBtnEl.addEventListener('click', () => {
      this._setDrawerCollapsed(!this._drawerCollapsed);
    });
  }

  _setMoreMenuOpen(open) {
    this._moreMenuOpen = Boolean(open);
    this._moreMenuEl?.classList.toggle('is-open', this._moreMenuOpen);
    this._moreBtnEl?.setAttribute('aria-expanded', this._moreMenuOpen ? 'true' : 'false');
    this._moreBtnEl?.classList.toggle('is-active', this._moreMenuOpen);
  }

  _setDrawerCollapsed(collapsed) {
    this._drawerCollapsed = Boolean(collapsed);
    this._drawerEl?.classList.toggle('is-collapsed', this._drawerCollapsed);
    this._drawerReopenBtnEl?.classList.toggle('is-visible', this._drawerCollapsed);
    this._drawerTopToggleBtnEl?.classList.toggle('is-active', !this._drawerCollapsed);
  }

  _renderAll() {
    this._setDrawerCollapsed(this._drawerCollapsed);
    this._renderTopBar();
    this._renderDrawer();
    this._refreshHitboxes();
  }

  _renderTopBar() {
    this._profileSelEl.innerHTML = '';
    for (const p of this._store.profiles) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      if (p.id === this._workingProfile.id) opt.selected = true;
      this._profileSelEl.appendChild(opt);
    }
    this._snapBtnEl.classList.toggle('is-active', this._snapEnabled);
    this._guidesBtnEl.classList.toggle('is-active', this._guidesEnabled);
    this._drawerTopToggleBtnEl?.classList.toggle('is-active', !this._drawerCollapsed);
    this._gridEl.classList.toggle('is-visible', this._snapEnabled);
    this._camBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.heCam === this._previewCamera);
    });
  }

  _getSelectedWidget() {
    if (!this._selectedId) return null;
    return this._workingProfile.widgets.find((w) => w.instanceId === this._selectedId) || null;
  }

  _renderDrawer() {
    this._tabBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.heTab === this._activeTab);
    });

    this._drawerBodyEl.innerHTML = '';
    if (this._activeTab === 'widgets') {
      this._renderWidgetsCatalogTab();
    } else {
      this._renderOptionsTab();
    }
  }

  _renderWidgetsCatalogTab() {
    const groups = [
      { id: 'existing', title: 'Pannelli HUD Esistenti' },
      { id: 'modular', title: 'Telemetria Modulare' },
      { id: 'custom', title: 'Schede Dati Libere' },
    ];

    for (const g of groups) {
      const section = document.createElement('div');
      section.className = 'he-section';
      const head = document.createElement('div');
      head.className = 'he-section-title';
      head.textContent = g.title;
      section.appendChild(head);

      if (g.id === 'custom') {
        const existingCards = this._workingProfile.widgets.filter((w) => w.type === 'custom_metrics');
        const grid = document.createElement('div');
        grid.className = 'he-widget-grid';
        for (const cw of existingCards) {
          const card = document.createElement('div');
          const isSelected = cw.instanceId === this._selectedId;
          const isOn = Boolean(cw.enabled);
          card.className = `he-widget-card ${isSelected ? 'is-selected' : ''} ${isOn ? 'is-enabled' : ''}`;
          card.title = `${cw.options?.title || 'Scheda Dati'} — clicca per configurare`;
          const thumbBtn = document.createElement('button');
          thumbBtn.type = 'button';
          thumbBtn.className = 'he-widget-thumb-btn';
          thumbBtn.setAttribute('aria-label', cw.options?.title || 'Scheda Dati');
          thumbBtn.innerHTML = getWidgetPreviewSvg('custom_metrics');
          thumbBtn.addEventListener('click', () => {
            this._selectedId = cw.instanceId;
            this._activeTab = 'options';
            this._renderDrawer();
            this._refreshHitboxes();
          });
          const toggle = document.createElement('input');
          toggle.type = 'checkbox';
          toggle.className = 'he-widget-card-check';
          toggle.checked = isOn;
          toggle.title = isOn ? 'Nascondi scheda' : 'Mostra scheda';
          toggle.addEventListener('change', (e) => {
            e.stopPropagation();
            cw.enabled = toggle.checked;
            card.classList.toggle('is-enabled', cw.enabled);
            this.hudOverlay?.setCustomHudProfile(this._workingProfile, { refreshNow: true });
            this._refreshHitboxes();
          });
          card.append(thumbBtn, toggle);
          grid.appendChild(card);
        }
        section.appendChild(grid);
        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'he-btn is-primary he-full-btn';
        addBtn.textContent = '+ Aggiungi Scheda Dati Libera';
        addBtn.addEventListener('click', () => {
          const n = existingCards.length + 1;
          const inst = createWidgetInstance('custom_metrics', {
            xPct: clamp(4 + (n % 3) * 10, 2, 70),
            yPct: clamp(68 - (n % 3) * 12, 15, 88),
            options: {
              title: `SCHEDA ${n}`,
              columns: 2,
              showLabels: true,
              metrics: ['speedKmh', 'gear', 'downforceKg', 'tireTempAvg'],
            },
          });
          this._workingProfile.widgets.push(inst);
          this._selectedId = inst.instanceId;
          this._activeTab = 'options';
          this.hudOverlay?.setCustomHudProfile(this._workingProfile, { refreshNow: true });
          this._renderDrawer();
          this._refreshHitboxes();
        });
        section.appendChild(addBtn);
      } else {
        const defs = WIDGET_CATALOG_LIST.filter((d) => d.category === g.id);
        const grid = document.createElement('div');
        grid.className = 'he-widget-grid';
        for (const def of defs) {
          let w = this._workingProfile.widgets.find((x) => x.type === def.type);
          const isSelected = Boolean(w && w.instanceId === this._selectedId);
          const isOn = Boolean(w?.enabled);
          const card = document.createElement('div');
          card.className = `he-widget-card ${isSelected ? 'is-selected' : ''} ${isOn ? 'is-enabled' : ''}`;
          card.title = `${def.label} — ${def.description}`;
          const thumbBtn = document.createElement('button');
          thumbBtn.type = 'button';
          thumbBtn.className = 'he-widget-thumb-btn';
          thumbBtn.setAttribute('aria-label', def.label);
          thumbBtn.innerHTML = getWidgetPreviewSvg(def.type);
          thumbBtn.addEventListener('click', () => {
            if (!w) {
              w = createWidgetInstance(def.type, { enabled: true });
              this._workingProfile.widgets.push(w);
              this.hudOverlay?.setCustomHudProfile(this._workingProfile, { refreshNow: true });
            } else if (!w.enabled) {
              w.enabled = true;
              this.hudOverlay?.setCustomHudProfile(this._workingProfile, { refreshNow: true });
            }
            this._selectedId = w.instanceId;
            this._activeTab = 'options';
            this._renderDrawer();
            this._refreshHitboxes();
          });

          const toggle = document.createElement('input');
          toggle.type = 'checkbox';
          toggle.className = 'he-widget-card-check';
          toggle.checked = isOn;
          toggle.title = isOn ? `Nascondi ${def.label}` : `Mostra ${def.label}`;
          toggle.addEventListener('change', (e) => {
            e.stopPropagation();
            if (!w) {
              w = createWidgetInstance(def.type, { enabled: toggle.checked });
              this._workingProfile.widgets.push(w);
            } else {
              w.enabled = toggle.checked;
            }
            if (toggle.checked) this._selectedId = w.instanceId;
            this.hudOverlay?.setCustomHudProfile(this._workingProfile, { refreshNow: true });
            this._renderDrawer();
            this._refreshHitboxes();
          });
          card.append(thumbBtn, toggle);
          grid.appendChild(card);
        }
        section.appendChild(grid);
      }
      this._drawerBodyEl.appendChild(section);
    }
  }

  _renderOptionsTab() {
    const w = this._getSelectedWidget();
    if (!w) {
      const empty = document.createElement('div');
      empty.className = 'he-empty';
      empty.textContent = 'Seleziona un widget sullo schermo o dal tab Widget per configurarlo.';
      this._drawerBodyEl.appendChild(empty);
      return;
    }
    const def = WIDGET_CATALOG[w.type];
    const notifyChange = () => {
      this.hudOverlay?.setCustomHudProfile(this._workingProfile, { refreshNow: true });
      this._refreshHitboxes();
    };

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'he-back-link';
    backBtn.textContent = '← Torna ai Widget';
    backBtn.addEventListener('click', () => {
      this._activeTab = 'widgets';
      this._renderDrawer();
    });
    this._drawerBodyEl.appendChild(backBtn);

    const head = document.createElement('div');
    head.className = 'he-opt-head';
    head.innerHTML = `<strong>${def?.label || w.type}</strong><span>${w.xPct.toFixed(1)}% , ${w.yPct.toFixed(1)}%</span>`;
    this._drawerBodyEl.appendChild(head);

    // Toggle abilitato
    this._addBoolControl('Visibile', Boolean(w.enabled), (v) => { w.enabled = v; notifyChange(); });

    // Scala & Opacità
    this._addRangeControl('Scala', w.scale, 0.5, 1.6, 0.02, (v) => `${Math.round(v * 100)}%`, (v) => {
      w.scale = v; notifyChange();
    });
    this._addRangeControl('Opacità', w.opacity, 0.25, 1.0, 0.05, (v) => `${Math.round(v * 100)}%`, (v) => {
      w.opacity = v; notifyChange();
    });

    // Posizione X / Y fine
    const xyRow = document.createElement('div');
    xyRow.className = 'he-xy-row';
    xyRow.innerHTML = `
      <label>X (%) <input type="number" step="0.5" min="0" max="100" value="${w.xPct.toFixed(1)}" id="he-opt-x" /></label>
      <label>Y (%) <input type="number" step="0.5" min="0" max="100" value="${w.yPct.toFixed(1)}" id="he-opt-y" /></label>
    `;
    xyRow.querySelector('#he-opt-x').addEventListener('change', (e) => {
      w.xPct = clamp(Number(e.target.value) || 0, 0, 100);
      notifyChange();
    });
    xyRow.querySelector('#he-opt-y').addEventListener('change', (e) => {
      w.yPct = clamp(Number(e.target.value) || 0, 0, 100);
      notifyChange();
    });
    this._drawerBodyEl.appendChild(xyRow);

    // Stile sfondo, Anchor, Regola Telecamera
    this._addSelectControl('Sfondo', WIDGET_BG_STYLES.map((b) => [b.id, b.label]), w.bgStyle, (v) => {
      w.bgStyle = v; notifyChange();
    });
    this._addSelectControl('Ancoraggio', WIDGET_ANCHORS.map((a) => [a.id, a.label]), w.anchor, (v) => {
      w.anchor = v; notifyChange();
    });
    this._addSelectControl('Visibilità Visuale', WIDGET_CAMERA_RULES.map((c) => [c.id, c.label]), w.cameraRule, (v) => {
      w.cameraRule = v; notifyChange();
    });

    // Opzioni interne del widget
    const optionDefs = def?.optionDefs || [];
    if (optionDefs.length > 0) {
      const subTitle = document.createElement('div');
      subTitle.className = 'he-section-title';
      subTitle.style.marginTop = '10px';
      subTitle.textContent = 'Contenuto Widget';
      this._drawerBodyEl.appendChild(subTitle);

      for (const od of optionDefs) {
        const curVal = w.options?.[od.key];
        if (od.type === 'bool') {
          this._addBoolControl(od.label, curVal !== false, (v) => {
            w.options[od.key] = v;
            notifyChange();
          });
        } else if (od.type === 'select') {
          const choices = od.choices.map((c) =>
            c && typeof c === 'object'
              ? [String(c.value), String(c.label ?? c.value)]
              : [String(c), String(c).toUpperCase()]
          );
          const firstRaw = od.choices[0];
          const isNumericChoice =
            typeof firstRaw === 'number' ||
            (firstRaw && typeof firstRaw === 'object' && typeof firstRaw.value === 'number');
          const resolvedVal =
            curVal !== undefined && curVal !== null ? String(curVal) : choices[0]?.[0] ?? '';
          this._addSelectControl(od.label, choices, resolvedVal, (v) => {
            const num = Number(v);
            w.options[od.key] = Number.isFinite(num) && isNumericChoice ? num : v;
            notifyChange();
          });
        } else if (od.type === 'text') {
          const wrap = document.createElement('label');
          wrap.className = 'he-field';
          wrap.innerHTML = `<span>${od.label}</span>`;
          const inp = document.createElement('input');
          inp.type = 'text';
          inp.maxLength = 24;
          inp.value = String(curVal || '');
          inp.addEventListener('input', () => {
            w.options[od.key] = inp.value;
            notifyChange();
          });
          wrap.appendChild(inp);
          this._drawerBodyEl.appendChild(wrap);
        } else if (od.type === 'metrics') {
          this._renderMetricsPicker(w, notifyChange);
        }
      }
    }

    // Azioni finali sul widget
    const acts = document.createElement('div');
    acts.className = 'he-opt-actions';
    if (def?.multiInstance) {
      const dupBtn = document.createElement('button');
      dupBtn.type = 'button';
      dupBtn.className = 'he-btn';
      dupBtn.textContent = 'Duplica Scheda';
      dupBtn.addEventListener('click', () => {
        const copy = createWidgetInstance(w.type, {
          ...JSON.parse(JSON.stringify(w)),
          instanceId: undefined,
          xPct: clamp(w.xPct + 4, 2, 95),
          yPct: clamp(w.yPct + 4, 2, 95),
        });
        this._workingProfile.widgets.push(copy);
        this._selectedId = copy.instanceId;
        notifyChange();
        this._renderDrawer();
      });
      acts.appendChild(dupBtn);
    }

    const remBtn = document.createElement('button');
    remBtn.type = 'button';
    remBtn.className = 'he-btn is-danger';
    remBtn.textContent = def?.multiInstance ? 'Elimina Scheda' : 'Nascondi Widget';
    remBtn.addEventListener('click', () => {
      if (def?.multiInstance) {
        this._workingProfile.widgets = this._workingProfile.widgets.filter((x) => x.instanceId !== w.instanceId);
        this._selectedId = this._workingProfile.widgets.find((x) => x.enabled)?.instanceId || null;
      } else {
        w.enabled = false;
      }
      notifyChange();
      this._renderDrawer();
    });
    acts.appendChild(remBtn);
    this._drawerBodyEl.appendChild(acts);
  }

  _renderMetricsPicker(w, notifyChange) {
    const selected = Array.isArray(w.options.metrics) ? [...w.options.metrics] : [];
    const box = document.createElement('div');
    box.className = 'he-metrics-box';

    const activeLbl = document.createElement('div');
    activeLbl.className = 'he-mini-lbl';
    activeLbl.textContent = `Attive (${selected.length}) — usa ↑/↓ per riordinare:`;
    box.appendChild(activeLbl);

    for (let i = 0; i < selected.length; i++) {
      const mId = selected[i];
      const def = CUSTOM_METRIC_DEFS.find((m) => m.id === mId);
      if (!def) continue;
      const row = document.createElement('div');
      row.className = 'he-metric-active-row';
      row.innerHTML = `<span>${def.label}</span>`;
      const ctrls = document.createElement('div');
      ctrls.className = 'he-metric-btns';
      const up = document.createElement('button');
      up.type = 'button';
      up.textContent = '↑';
      up.disabled = i === 0;
      up.addEventListener('click', () => {
        [selected[i - 1], selected[i]] = [selected[i], selected[i - 1]];
        w.options.metrics = selected;
        notifyChange();
        this._renderDrawer();
      });
      const dn = document.createElement('button');
      dn.type = 'button';
      dn.textContent = '↓';
      dn.disabled = i === selected.length - 1;
      dn.addEventListener('click', () => {
        [selected[i + 1], selected[i]] = [selected[i], selected[i + 1]];
        w.options.metrics = selected;
        notifyChange();
        this._renderDrawer();
      });
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.textContent = '✕';
      rm.addEventListener('click', () => {
        w.options.metrics = selected.filter((x) => x !== mId);
        notifyChange();
        this._renderDrawer();
      });
      ctrls.append(up, dn, rm);
      row.appendChild(ctrls);
      box.appendChild(row);
    }

    const addLbl = document.createElement('div');
    addLbl.className = 'he-mini-lbl';
    addLbl.style.marginTop = '8px';
    addLbl.textContent = 'Aggiungi metrica:';
    box.appendChild(addLbl);

    const avail = CUSTOM_METRIC_DEFS.filter((m) => !selected.includes(m.id));
    const chips = document.createElement('div');
    chips.className = 'he-metric-chips';
    for (const m of avail) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'he-metric-chip';
      btn.textContent = `+ ${m.short}`;
      btn.title = `${m.group}: ${m.label}`;
      btn.addEventListener('click', () => {
        w.options.metrics = [...selected, m.id];
        notifyChange();
        this._renderDrawer();
      });
      chips.appendChild(btn);
    }
    box.appendChild(chips);
    this._drawerBodyEl.appendChild(box);
  }

  _addBoolControl(label, checked, onChange) {
    const row = document.createElement('label');
    row.className = 'he-toggle-row';
    row.innerHTML = `<span>${label}</span>`;
    const inp = document.createElement('input');
    inp.type = 'checkbox';
    inp.checked = checked;
    inp.addEventListener('change', () => onChange(inp.checked));
    row.appendChild(inp);
    this._drawerBodyEl.appendChild(row);
  }

  _addRangeControl(label, value, min, max, step, fmt, onChange) {
    const wrap = document.createElement('label');
    wrap.className = 'he-field';
    const top = document.createElement('div');
    top.className = 'he-field-top';
    const lblSpan = document.createElement('span');
    lblSpan.textContent = label;
    const valSpan = document.createElement('strong');
    valSpan.textContent = fmt(value);
    top.append(lblSpan, valSpan);
    const inp = document.createElement('input');
    inp.type = 'range';
    inp.min = String(min);
    inp.max = String(max);
    inp.step = String(step);
    inp.value = String(value);
    inp.addEventListener('input', () => {
      const v = Number(inp.value);
      valSpan.textContent = fmt(v);
      onChange(v);
    });
    wrap.append(top, inp);
    this._drawerBodyEl.appendChild(wrap);
  }

  _addSelectControl(label, choices, value, onChange) {
    const wrap = document.createElement('label');
    wrap.className = 'he-field';
    const lblSpan = document.createElement('span');
    lblSpan.textContent = label;
    const sel = document.createElement('select');
    sel.className = 'he-select he-full-btn';
    for (const [val, txt] of choices) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = txt;
      if (val === value) opt.selected = true;
      sel.appendChild(opt);
    }
    sel.addEventListener('change', () => onChange(sel.value));
    wrap.append(lblSpan, sel);
    this._drawerBodyEl.appendChild(wrap);
  }

  _getTargetElementForWidget(wCfg) {
    const def = WIDGET_CATALOG[wCfg.type];
    if (!def) return null;
    if (def.category === 'existing') {
      return this.hudOverlay?.getExistingWidgetElement(wCfg.type) || null;
    }
    return this.hudOverlay?.getCustomHudWidgets()?.getWidgetElement(wCfg.instanceId) || null;
  }

  _refreshHitboxes() {
    if (!this._isOpen || !this._stageEl) return;
    const activeIds = new Set();

    for (const w of this._workingProfile.widgets) {
      if (!w.enabled) continue;
      const targetEl = this._getTargetElementForWidget(w);
      if (!targetEl) continue;
      const rect = targetEl.getBoundingClientRect();
      if (rect.width < 12 || rect.height < 12) continue;

      activeIds.add(w.instanceId);
      let box = this._boxByInstance.get(w.instanceId);
      if (!box) {
        box = document.createElement('div');
        box.className = 'he-hitbox';
        const tag = document.createElement('span');
        tag.className = 'he-hitbox-tag';
        const resize = document.createElement('div');
        resize.className = 'he-hitbox-resize';
        resize.title = 'Trascina per ridimensionare';
        box.append(tag, resize);

        box.addEventListener('pointerdown', (e) => {
          if (e.target === resize) {
            this._startResize(e, w.instanceId);
          } else {
            this._startDrag(e, w.instanceId);
          }
        });
        this._stageEl.appendChild(box);
        this._boxByInstance.set(w.instanceId, box);
      }

      const def = WIDGET_CATALOG[w.type];
      const tag = box.querySelector('.he-hitbox-tag');
      tag.textContent = w.type === 'custom_metrics' ? (w.options?.title || 'SCHEDA') : (def?.label || w.type);

      box.style.left = `${rect.left}px`;
      box.style.top = `${rect.top}px`;
      box.style.width = `${rect.width}px`;
      box.style.height = `${rect.height}px`;
      box.classList.toggle('is-selected', w.instanceId === this._selectedId);
      box.classList.toggle('is-cam-hidden', targetEl.classList.contains('is-editor-cam-hidden'));
    }

    for (const [id, box] of this._boxByInstance.entries()) {
      if (!activeIds.has(id)) {
        box.remove();
        this._boxByInstance.delete(id);
      }
    }
  }

  _startDrag(e, instanceId) {
    e.preventDefault();
    e.stopPropagation();
    const w = this._workingProfile.widgets.find((x) => x.instanceId === instanceId);
    if (!w) return;
    this._selectedId = instanceId;
    this._activeTab = 'options';
    this._dragState = {
      mode: 'move',
      instanceId,
      startX: e.clientX,
      startY: e.clientY,
      origXPct: w.xPct,
      origYPct: w.yPct,
    };
    this._renderDrawer();
    this._refreshHitboxes();
  }

  _startResize(e, instanceId) {
    e.preventDefault();
    e.stopPropagation();
    const w = this._workingProfile.widgets.find((x) => x.instanceId === instanceId);
    if (!w) return;
    this._selectedId = instanceId;
    this._activeTab = 'options';
    this._dragState = {
      mode: 'resize',
      instanceId,
      startX: e.clientX,
      startY: e.clientY,
      origScale: w.scale,
    };
    this._renderDrawer();
  }

  _handlePointerMove(e) {
    if (!this._dragState) return;
    const w = this._workingProfile.widgets.find((x) => x.instanceId === this._dragState.instanceId);
    if (!w) return;

    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);

    if (this._dragState.mode === 'move') {
      let nextX = this._dragState.origXPct + ((e.clientX - this._dragState.startX) / vw) * 100;
      let nextY = this._dragState.origYPct + ((e.clientY - this._dragState.startY) / vh) * 100;
      if (this._snapEnabled) {
        nextX = Math.round(nextX / 2) * 2;
        nextY = Math.round(nextY / 2) * 2;
      }
      let snapV = false;
      let snapH = false;
      if (this._guidesEnabled) {
        if (Math.abs(nextX - 50) <= 1.2) { nextX = 50; snapV = true; }
        if (Math.abs(nextY - 50) <= 1.2) { nextY = 50; snapH = true; }
      }
      this._guideVEl.classList.toggle('is-visible', snapV);
      this._guideHEl.classList.toggle('is-visible', snapH);
      w.xPct = clamp(nextX, 0, 100);
      w.yPct = clamp(nextY, 0, 100);
    } else if (this._dragState.mode === 'resize') {
      const delta = (e.clientX - this._dragState.startX + (e.clientY - this._dragState.startY)) * 0.004;
      w.scale = clamp(Math.round((this._dragState.origScale + delta) * 50) / 50, 0.5, 1.6);
    }

    this.hudOverlay?.setCustomHudProfile(this._workingProfile, { refreshNow: true });
    this._refreshHitboxes();
  }

  _handlePointerUp() {
    if (!this._dragState) return;
    this._dragState = null;
    this._guideVEl.classList.remove('is-visible');
    this._guideHEl.classList.remove('is-visible');
    this._renderDrawer();
  }

  _handleKeyDown(e) {
    if (!this._isOpen) return;
    const tag = e.target?.tagName;
    const isInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (this._moreMenuOpen) {
        this._setMoreMenuOpen(false);
        return;
      }
      this.close({ save: false });
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') {
      e.preventDefault();
      e.stopPropagation();
      this._commitWorkingProfile(true);
      return;
    }
    if (isInput) return;

    const w = this._getSelectedWidget();
    if (!w) return;
    const step = e.shiftKey ? 2.0 : 0.5;
    if (e.code === 'ArrowLeft') { e.preventDefault(); w.xPct = clamp(w.xPct - step, 0, 100); }
    else if (e.code === 'ArrowRight') { e.preventDefault(); w.xPct = clamp(w.xPct + step, 0, 100); }
    else if (e.code === 'ArrowUp') { e.preventDefault(); w.yPct = clamp(w.yPct - step, 0, 100); }
    else if (e.code === 'ArrowDown') { e.preventDefault(); w.yPct = clamp(w.yPct + step, 0, 100); }
    else if (e.code === 'Delete' || e.code === 'Backspace') {
      e.preventDefault();
      const def = WIDGET_CATALOG[w.type];
      if (def?.multiInstance) {
        this._workingProfile.widgets = this._workingProfile.widgets.filter((x) => x.instanceId !== w.instanceId);
        this._selectedId = null;
      } else {
        w.enabled = false;
      }
      this.hudOverlay?.setCustomHudProfile(this._workingProfile, { refreshNow: true });
      this._renderDrawer();
      this._refreshHitboxes();
      return;
    } else {
      return;
    }

    this.hudOverlay?.setCustomHudProfile(this._workingProfile, { refreshNow: true });
    this._renderDrawer();
    this._refreshHitboxes();
  }
}
