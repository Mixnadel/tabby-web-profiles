"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var WebTabComponent_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.WebTabComponent = void 0;
const core_1 = require("@angular/core");
const tabby_core_1 = require("tabby-core");
const options_1 = require("./options");
const webActions_1 = require("./webActions");
const remote_1 = require("./remote");
const RECOVERY_TYPE = 'web-page-tab';
// Injected as a <style> element: Angular's emulated encapsulation never applies to markup
// created through innerHTML (no _ngcontent attributes), so component styles are useless here.
// The selectors are scoped by the custom element name instead, and injected once per document.
const TAB_STYLE_ID = 'twp-tab-style';
const TAB_STYLE = `
web-tab { flex: auto; display: flex; flex-direction: column; width: 100%; height: 100%; }
.twp-toolbar { display: flex; align-items: center; gap: 4px; padding: 4px; flex: 0 0 auto; }
.twp-toolbar .twp-address { flex: 1; }
.twp-host { flex: 1; min-height: 0; outline: none; }
.twp-error { position: absolute; inset: 0; z-index: 1; display: flex; align-items: center; justify-content: center;
    padding: 24px; background: rgba(0, 0, 0, .85); color: #fff; text-align: center; }
.twp-error-inner { display: flex; flex-direction: column; gap: 12px; max-width: 480px; word-break: break-word; }
.twp-error-actions { display: flex; gap: 8px; justify-content: center; }
`;
/**
 * A web page in a tab of its own: a native WebContentsView laid over the tab's area (the same
 * approach as the tabby-browser plugin, whose bounds-watching this builds on), plus the parts
 * it lacks — working copy/paste (right-click menu and Ctrl+C/X/V/A/Z/Y), saved profiles, and
 * an address bar with zoom.
 */
let WebTabComponent = WebTabComponent_1 = class WebTabComponent extends tabby_core_1.BaseTabComponent {
    constructor(injector, element, zone, app, configService, platform, profiles, hotkeys, log) {
        super(injector);
        this.element = element;
        this.zone = zone;
        this.app = app;
        this.configService = configService;
        this.platform = platform;
        this.profiles = profiles;
        this.hotkeys = hotkeys;
        this.view = null;
        this.viewCreated = false;
        this.attached = false;
        this.pageTitle = '';
        this.loadError = null;
        this.visible = false;
        this.overlayParked = false;
        this.boundsTimer = null;
        this.coverageSince = 0;
        this.lastBounds = '';
        this.logger = log.create('web-tab');
    }
    ngOnInit() {
        this.setTitle(this.pageTitle || this.title || 'Web');
        const root = this.element.nativeElement;
        if (!document.getElementById(TAB_STYLE_ID)) {
            const style = document.createElement('style');
            style.id = TAB_STYLE_ID;
            style.textContent = TAB_STYLE;
            document.head.appendChild(style);
        }
        root.innerHTML = `
            <div class="twp-toolbar">
                <button class="btn btn-secondary" data-act="back" title="Back"><i class="fas fa-arrow-left"></i></button>
                <button class="btn btn-secondary" data-act="forward" title="Forward"><i class="fas fa-arrow-right"></i></button>
                <button class="btn btn-secondary" data-act="reload" title="Reload"><i class="fas fa-redo"></i></button>
                <input class="form-control twp-address" spellcheck="false" placeholder="Enter address">
                <button class="btn btn-secondary" data-act="saveProfile" title="Save page as profile"><i class="fas fa-bookmark"></i></button>
                <button class="btn btn-secondary" data-act="zoomOut" title="Zoom out"><i class="fas fa-search-minus"></i></button>
                <button class="btn btn-secondary" data-act="zoomIn" title="Zoom in"><i class="fas fa-search-plus"></i></button>
                <button class="btn btn-secondary" data-act="openExternal" title="Open in system browser"><i class="fas fa-external-link-alt"></i></button>
            </div>
            <div class="twp-host" tabindex="-1"></div>
            <div class="twp-error" hidden>
                <div class="twp-error-inner">
                    <div class="twp-error-text"></div>
                    <div class="twp-error-actions">
                        <button class="btn btn-primary" data-act="reload">Retry</button>
                    </div>
                </div>
            </div>`;
        this.host = root.querySelector('.twp-host');
        this.addressBar = root.querySelector('.twp-address');
        this.errorBox = root.querySelector('.twp-error');
        this.errorText = root.querySelector('.twp-error-text');
        this.addressBar.value = this.url ?? '';
        this.addressBar.addEventListener('keydown', event => {
            if (event.key === 'Enter') {
                this.open(this.addressBar.value);
                this.host.focus();
            }
        });
        root.addEventListener('click', event => {
            const button = event.target.closest('button[data-act]');
            if (!button) {
                return;
            }
            this.runAction(button.dataset.act);
        });
        this.subscribeUntilDestroyed(this.visibility$, v => this.onVisibility(v));
        this.subscribeUntilDestroyed(this.focused$, () => this.focusView());
        if (this.visible || this.profile === undefined) {
            // Opened fresh (not restored hidden): create the view at once.
            this.onVisibility(true);
        }
    }
    ngOnDestroy() {
        super.ngOnDestroy();
        this.destroyView();
    }
    async getRecoveryToken() {
        return { type: RECOVERY_TYPE, url: this.url };
    }
    /** The full command palette of one action, shared by the toolbar and the context menu. */
    runAction(action) {
        // A small action log, for troubleshooting from DevTools: window.__twpActionLog = [].
        const log = window.__twpActionLog;
        if (Array.isArray(log)) {
            log.push(action);
        }
        const wc = this.view?.webContents;
        switch (action) {
            case 'back':
                wc?.goBack();
                break;
            case 'forward':
                wc?.goForward();
                break;
            case 'reload':
                this.loadError = null;
                this.errorBox.hidden = true;
                wc?.reload();
                break;
            // While a native menu is still closing, the page's window can be without
            // keyboard focus and edit commands get dropped — take focus back first.
            case 'undo':
                wc?.focus();
                wc?.undo();
                break;
            case 'redo':
                wc?.focus();
                wc?.redo();
                break;
            case 'cut':
                wc?.focus();
                wc?.cut();
                break;
            case 'copy':
                wc?.focus();
                wc?.copy();
                break;
            case 'paste':
                wc?.focus();
                wc?.paste();
                break;
            case 'selectAll':
                wc?.focus();
                wc?.selectAll();
                break;
            case 'zoomIn':
                this.zoom('in');
                break;
            case 'zoomOut':
                this.zoom('out');
                break;
            case 'zoomReset':
                this.zoom('reset');
                break;
            case 'openExternal':
                if (this.url) {
                    this.platform.openExternal(this.url);
                }
                break;
            case 'saveProfile':
                this.saveAsProfile();
                break;
        }
    }
    zoom(direction) {
        const wc = this.view?.webContents;
        if (!wc) {
            return;
        }
        wc.setZoomFactor((0, webActions_1.zoomStep)(wc.getZoomFactor(), direction));
    }
    /** Saves the current page as a "Web page" profile, ready in the profiles list. */
    async saveAsProfile() {
        const url = this.url;
        if (!url) {
            return;
        }
        const name = this.pageTitle || new URL(url).hostname || url;
        await this.profiles.newProfile({
            name,
            type: options_1.WEB_PROFILE_TYPE,
            icon: 'fas fa-globe',
            options: { ...options_1.WEB_PROFILE_DEFAULT_OPTIONS, url },
        });
        // newProfile only mutates the config store; save() writes it out, so the page
        // survives a Tabby restart.
        this.configService.save();
        this.logger.info(`saved profile "${name}" for ${url}`);
    }
    open(address) {
        const url = (0, webActions_1.normalizeUrl)(address);
        if (!url) {
            this.addressBar.classList.add('is-invalid');
            setTimeout(() => this.addressBar.classList.remove('is-invalid'), 1500);
            return;
        }
        this.loadError = null;
        this.errorBox.hidden = true;
        this.url = url;
        this.addressBar.value = url;
        this.addressBar.blur();
        if (this.viewCreated) {
            this.view?.webContents.loadURL(url).catch(() => null);
        }
        else {
            this.createView();
        }
    }
    // ---- the native view ---------------------------------------------------------------------
    onVisibility(visible) {
        this.visible = visible;
        if (visible && this.url && !this.viewCreated) {
            this.createView();
        }
        if (this.view) {
            this.view.setVisible(visible && !this.loadError);
            if (visible) {
                this.startBoundsWatch();
            }
            else {
                this.stopBoundsWatch();
            }
        }
    }
    createView() {
        if (this.viewCreated || !this.url || !this.host) {
            return;
        }
        this.viewCreated = true;
        const win = (0, remote_1.hostWindow)();
        this.view = (0, remote_1.createNativeView)();
        win.contentView.addChildView(this.view);
        this.attached = true;
        const wc = this.view.webContents;
        wc.on('did-navigate', (_event, url) => this.zone.run(() => this.onNavigated(url)));
        wc.on('did-navigate-in-page', (_event, url) => this.zone.run(() => this.onNavigated(url)));
        wc.on('page-title-updated', (_event, title) => this.zone.run(() => {
            this.pageTitle = title || '';
            this.setTitle(title || 'Web');
        }));
        wc.on('did-start-loading', () => this.zone.run(() => {
            this.loadError = null;
            this.errorBox.hidden = true;
        }));
        wc.on('did-fail-load', (_event, code, description, url, isMain) => {
            if (isMain && code !== -3) {
                this.zone.run(() => {
                    this.loadError = `Failed to load ${url || this.url}: ${description} (${code})`;
                    this.errorText.textContent = this.loadError;
                    this.errorBox.hidden = false;
                    if (this.view) {
                        this.view.setVisible(false);
                    }
                });
            }
        });
        // Copy/paste and friends: pages in Electron don't get these shortcuts by themselves.
        wc.on('before-input-event', (_event, input) => this.onInput(input));
        // The right-click menu, with Copy/Paste for the fields that refuse Ctrl+V.
        wc.on('context-menu', (_event, params) => this.zone.run(() => this.onContextMenu(params)));
        wc.setWindowOpenHandler(({ url }) => {
            this.zone.run(() => this.app.openNewTab({ type: WebTabComponent_1, inputs: { url } }));
            return { action: 'deny' };
        });
        wc.loadURL(this.url).catch(() => null);
        this.startBoundsWatch();
        this.updateBounds();
    }
    onInput(input) {
        const action = (0, webActions_1.editActionFor)(input);
        if (action && this.view) {
            this.zone.run(() => this.runAction(action));
            return;
        }
        // Everything else with a modifier (or a function key) may be one of Tabby's hotkeys:
        // forward it there, as the tabby-browser plugin does, so shortcuts keep working while
        // the page is focused.
        if (!/^(?:Control|Shift|Alt|Meta)$/.test(input.key) && !/^F\d{1,2}$/.test(input.key) &&
            !input.control && !input.alt && !input.meta) {
            return;
        }
        const down = input.type === 'keyDown';
        const synthetic = {
            ctrlKey: input.control, metaKey: input.meta, altKey: input.alt, shiftKey: input.shift,
            key: input.key, code: input.key, repeat: !!input.isAutoRepeat, timeStamp: performance.now(),
        };
        this.hotkeys.pushKeyEvent(down ? 'keydown' : 'keyup', synthetic);
        if (this.hotkeys.matchActiveHotkey(true)) {
            // Handled by Tabby; keep it from also reaching the page.
            return;
        }
    }
    async onContextMenu(params) {
        // Chromium's menu params are computed conservatively (a live selection or a filled
        // clipboard can be reported as empty); ask the page itself what is selected.
        let selectionText = params.selectionText ?? '';
        if (!selectionText) {
            selectionText = await this.view?.webContents.executeJavaScript('String(getSelection())').catch(() => '') ?? '';
        }
        const back = this.view?.webContents.navigationHistory?.canGoBack?.() ?? this.view?.webContents.canGoBack?.() ?? false;
        const forward = this.view?.webContents.navigationHistory?.canGoForward?.() ?? this.view?.webContents.canGoForward?.() ?? false;
        const menu = (0, webActions_1.contextMenuItems)({
            ...(0, webActions_1.contextCapabilities)(params.editFlags, selectionText),
            canGoBack: back,
            canGoForward: forward,
        }).map(item => ({
            type: item.action === 'separator' ? 'separator' : 'normal',
            label: item.action === 'separator' ? undefined : item.label,
            enabled: item.action === 'separator' ? undefined : item.enabled !== false,
            click: item.action === 'separator' ? undefined : () => {
                // Edit commands are dropped unless the page's window has keyboard focus,
                // and the menu closes asynchronously after this callback. Focus requests
                // made while the menu still holds the input grab are ignored, so: wait
                // for the menu to close, focus the page, then run the command.
                const edit = ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll'].includes(item.action);
                if (!edit) {
                    this.zone.run(() => this.runAction(item.action));
                    return;
                }
                setTimeout(() => {
                    this.view?.webContents.focus();
                    setTimeout(() => this.zone.run(() => this.runAction(item.action)), 120);
                }, 200);
            },
        }));
        this.platform.popupContextMenu(menu);
    }
    onNavigated(url) {
        this.url = url;
        this.addressBar.value = url;
        this.recoveryStateChangedHint.next();
    }
    focusView() {
        if (this.visible && !this.overlayParked && this.view) {
            this.view.webContents.focus();
        }
    }
    destroyView() {
        this.stopBoundsWatch();
        this.lastBounds = '';
        if (this.view) {
            if (this.attached) {
                try {
                    (0, remote_1.hostWindow)().contentView.removeChildView(this.view);
                }
                catch {
                    // The window is already gone.
                }
                try {
                    this.view.webContents.close();
                }
                catch {
                    // Likewise.
                }
            }
            this.view = null;
        }
        this.attached = false;
        this.viewCreated = false;
    }
    // ---- keeping the native view over the tab's area ------------------------------------------
    startBoundsWatch() {
        if (this.boundsTimer) {
            return;
        }
        this.zone.runOutsideAngular(() => {
            const step = () => {
                this.boundsTimer = requestAnimationFrame(step);
                this.updateBounds();
                const now = performance.now();
                if (now - this.coverageSince >= 200) {
                    this.coverageSince = now;
                    this.syncOverlay();
                }
            };
            this.boundsTimer = requestAnimationFrame(step);
        });
    }
    stopBoundsWatch() {
        cancelAnimationFrame(this.boundsTimer);
        this.boundsTimer = 0;
    }
    updateBounds() {
        if (!this.view || !this.host) {
            return;
        }
        const rect = this.host.getBoundingClientRect();
        const key = `${rect.left} ${rect.top} ${rect.width} ${rect.height} ${this.overlayParked}`;
        if (key === this.lastBounds) {
            return;
        }
        this.lastBounds = key;
        // The view is a native layer above the whole window; its geometry is in device pixels,
        // and Tabby's own zoom factor bridges CSS pixels and those.
        const zoom = (0, remote_1.hostWebContents)().getZoomFactor();
        const width = Math.round(rect.width * zoom);
        this.view.setBounds({
            x: this.overlayParked ? -width - 1000 : Math.round(rect.left * zoom),
            y: Math.round(rect.top * zoom),
            width,
            height: Math.round(rect.height * zoom),
        });
    }
    /**
     * A native view sits above everything in the window, dialogs included: whenever anything
     * else covers this tab's area (a settings page, a modal), park the view off-screen so the
     * covering element is usable.
     */
    syncOverlay() {
        if (!this.view || !this.visible || this.loadError) {
            return;
        }
        const covered = this.isCovered();
        if (covered === this.overlayParked) {
            return;
        }
        this.overlayParked = covered;
        if (covered) {
            (0, remote_1.hostWebContents)().focus();
        }
        this.updateBounds();
        if (!covered) {
            this.focusView();
        }
    }
    isCovered() {
        const rect = this.host.getBoundingClientRect();
        if (!rect.width || !rect.height) {
            return false;
        }
        for (const x of [rect.left + 2, rect.left + rect.width / 2, rect.right - 2]) {
            for (const y of [rect.top + 2, rect.top + rect.height / 2, rect.bottom - 2]) {
                const element = document.elementFromPoint(x, y);
                if (element && !this.host.contains(element) && !this.host.closest('split-tab')?.contains(element)) {
                    return true;
                }
            }
        }
        return false;
    }
};
exports.WebTabComponent = WebTabComponent;
exports.WebTabComponent = WebTabComponent = WebTabComponent_1 = __decorate([
    (0, core_1.Component)({
        selector: 'web-tab',
        template: '',
    }),
    __metadata("design:paramtypes", [core_1.Injector,
        core_1.ElementRef,
        core_1.NgZone,
        tabby_core_1.AppService,
        tabby_core_1.ConfigService,
        tabby_core_1.PlatformService,
        tabby_core_1.ProfilesService,
        tabby_core_1.HotkeysService,
        tabby_core_1.LogService])
], WebTabComponent);
