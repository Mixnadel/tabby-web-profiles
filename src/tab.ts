import { Component, ElementRef, Injector, NgZone, OnInit } from '@angular/core'
import {
    AppService, BaseTabComponent, ConfigService, HotkeysService, LogService, Logger, MenuItemOptions,
    PlatformService, ProfilesService, RecoveryToken,
} from 'tabby-core'
import { WEB_PROFILE_DEFAULT_OPTIONS, WEB_PROFILE_TYPE, WebProfile, WebProfileOptions } from './options'
import { contextCapabilities, contextMenuItems, editActionFor, normalizeUrl, zoomStep } from './webActions'
import { WebContentsLike, createNativeView, hostWebContents, hostWindow } from './remote'

const RECOVERY_TYPE = 'web-page-tab'

// Injected as a <style> element: Angular's emulated encapsulation never applies to markup
// created through innerHTML (no _ngcontent attributes), so component styles are useless here.
// The selectors are scoped by the custom element name instead, and injected once per document.
const TAB_STYLE_ID = 'twp-tab-style'
const TAB_STYLE = `
web-tab { flex: auto; display: flex; flex-direction: column; width: 100%; height: 100%; }
.twp-toolbar { display: flex; align-items: center; gap: 4px; padding: 4px; flex: 0 0 auto; }
.twp-toolbar .twp-address { flex: 1; }
.twp-host { flex: 1; min-height: 0; outline: none; }
.twp-error { position: absolute; inset: 0; z-index: 1; display: flex; align-items: center; justify-content: center;
    padding: 24px; background: rgba(0, 0, 0, .85); color: #fff; text-align: center; }
.twp-error-inner { display: flex; flex-direction: column; gap: 12px; max-width: 480px; word-break: break-word; }
.twp-error-actions { display: flex; gap: 8px; justify-content: center; }
`

/**
 * A web page in a tab of its own: a native WebContentsView laid over the tab's area (the same
 * approach as the tabby-browser plugin, whose bounds-watching this builds on), plus the parts
 * it lacks — working copy/paste (right-click menu and Ctrl+C/X/V/A/Z/Y), saved profiles, and
 * an address bar with zoom.
 */
@Component({
    selector: 'web-tab',
    template: '',
})
export class WebTabComponent extends BaseTabComponent implements OnInit {
    /** The page to open; when opened from a profile, its id for "Save as profile". */
    url!: string
    profile?: WebProfile

    private host!: HTMLElement
    private addressBar!: HTMLInputElement
    private errorBox!: HTMLElement
    private errorText!: HTMLElement
    private view: { webContents: WebContentsLike, setBounds (b: any): void, setVisible (v: boolean): void } | null = null
    private viewCreated = false
    private attached = false
    pageTitle = ''
    private loadError: string | null = null
    private visible = false
    private overlayParked = false
    private boundsTimer: any = null
    private coverageSince = 0
    private lastBounds = ''

    constructor (
        injector: Injector,
        readonly element: ElementRef<HTMLElement>,
        private zone: NgZone,
        private app: AppService,
        private configService: ConfigService,
        private platform: PlatformService,
        private profiles: ProfilesService,
        private hotkeys: HotkeysService,
        log: LogService,
    ) {
        super(injector)
        this.logger = log.create('web-tab')
    }

    /** @hidden */
    protected logger: Logger

    ngOnInit (): void {
        this.setTitle(this.pageTitle || this.title || 'Web')
        const root = this.element.nativeElement
        if (!document.getElementById(TAB_STYLE_ID)) {
            const style = document.createElement('style')
            style.id = TAB_STYLE_ID
            style.textContent = TAB_STYLE
            document.head.appendChild(style)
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
            </div>`
        this.host = root.querySelector('.twp-host')!
        this.addressBar = root.querySelector('.twp-address')!
        this.errorBox = root.querySelector('.twp-error')!
        this.errorText = root.querySelector('.twp-error-text')!
        this.addressBar.value = this.url ?? ''
        this.addressBar.addEventListener('keydown', event => {
            if (event.key === 'Enter') {
                this.open(this.addressBar.value)
                this.host.focus()
            }
        })
        root.addEventListener('click', event => {
            const button = (event.target as HTMLElement).closest('button[data-act]') as HTMLButtonElement | null
            if (!button) {
                return
            }
            this.runAction(button.dataset.act as any)
        })
        this.subscribeUntilDestroyed(this.visibility$, v => this.onVisibility(v))
        this.subscribeUntilDestroyed(this.focused$, () => this.focusView())
        if (this.visible || this.profile === undefined) {
            // Opened fresh (not restored hidden): create the view at once.
            this.onVisibility(true)
        }
    }

    override ngOnDestroy (): void {
        super.ngOnDestroy()
        this.destroyView()
    }

    override async getRecoveryToken (): Promise<RecoveryToken> {
        return { type: RECOVERY_TYPE, url: this.url }
    }

    /** The full command palette of one action, shared by the toolbar and the context menu. */
    runAction (action: string): void {
        // A small action log, for troubleshooting from DevTools: window.__twpActionLog = [].
        const log = (window as any).__twpActionLog
        if (Array.isArray(log)) {
            log.push(action)
        }
        const wc = this.view?.webContents
        switch (action) {
            case 'back': wc?.goBack(); break
            case 'forward': wc?.goForward(); break
            case 'reload': this.loadError = null; this.errorBox.hidden = true; wc?.reload(); break
            // While a native menu is still closing, the page's window can be without
            // keyboard focus and edit commands get dropped — take focus back first.
            case 'undo': wc?.focus(); wc?.undo(); break
            case 'redo': wc?.focus(); wc?.redo(); break
            case 'cut': wc?.focus(); wc?.cut(); break
            case 'copy': wc?.focus(); wc?.copy(); break
            case 'paste': wc?.focus(); wc?.paste(); break
            case 'selectAll': wc?.focus(); wc?.selectAll(); break
            case 'zoomIn': this.zoom('in'); break
            case 'zoomOut': this.zoom('out'); break
            case 'zoomReset': this.zoom('reset'); break
            case 'openExternal': if (this.url) { this.platform.openExternal(this.url) } break
            case 'saveProfile': this.saveAsProfile(); break
        }
    }

    private zoom (direction: 'in' | 'out' | 'reset'): void {
        const wc = this.view?.webContents
        if (!wc) {
            return
        }
        wc.setZoomFactor(zoomStep(wc.getZoomFactor(), direction))
    }

    /** Saves the current page as a "Web page" profile, ready in the profiles list. */
    private async saveAsProfile (): Promise<void> {
        const url = this.url
        if (!url) {
            return
        }
        const name = this.pageTitle || new URL(url).hostname || url
        await this.profiles.newProfile({
            name,
            type: WEB_PROFILE_TYPE,
            icon: 'fas fa-globe',
            options: { ...WEB_PROFILE_DEFAULT_OPTIONS, url } as WebProfileOptions,
        })
        // newProfile only mutates the config store; save() writes it out, so the page
        // survives a Tabby restart.
        this.configService.save()
        this.logger.info(`saved profile "${name}" for ${url}`)
    }

    private open (address: string): void {
        const url = normalizeUrl(address)
        if (!url) {
            this.addressBar.classList.add('is-invalid')
            setTimeout(() => this.addressBar.classList.remove('is-invalid'), 1500)
            return
        }
        this.loadError = null
        this.errorBox.hidden = true
        this.url = url
        this.addressBar.value = url
        this.addressBar.blur()
        if (this.viewCreated) {
            this.view?.webContents.loadURL(url).catch(() => null)
        } else {
            this.createView()
        }
    }

    // ---- the native view ---------------------------------------------------------------------

    private onVisibility (visible: boolean): void {
        this.visible = visible
        if (visible && this.url && !this.viewCreated) {
            this.createView()
        }
        if (this.view) {
            this.view.setVisible(visible && !this.loadError)
            if (visible) {
                this.startBoundsWatch()
            } else {
                this.stopBoundsWatch()
            }
        }
    }

    private createView (): void {
        if (this.viewCreated || !this.url || !this.host) {
            return
        }
        this.viewCreated = true
        const win = hostWindow()
        this.view = createNativeView()
        win.contentView.addChildView(this.view)
        this.attached = true
        const wc = this.view.webContents
        wc.on('did-navigate', (_event: unknown, url: string) => this.zone.run(() => this.onNavigated(url)))
        wc.on('did-navigate-in-page', (_event: unknown, url: string) => this.zone.run(() => this.onNavigated(url)))
        wc.on('page-title-updated', (_event: unknown, title: string) => this.zone.run(() => {
            this.pageTitle = title || ''
            this.setTitle(title || 'Web')
        }))
        wc.on('did-start-loading', () => this.zone.run(() => {
            this.loadError = null
            this.errorBox.hidden = true
        }))
        wc.on('did-fail-load', (_event: unknown, code: number, description: string, url: string, isMain: boolean) => {
            if (isMain && code !== -3) {
                this.zone.run(() => {
                    this.loadError = `Failed to load ${url || this.url}: ${description} (${code})`
                    this.errorText.textContent = this.loadError
                    this.errorBox.hidden = false
                    if (this.view) {
                        this.view.setVisible(false)
                    }
                })
            }
        })
        // Copy/paste and friends: pages in Electron don't get these shortcuts by themselves.
        wc.on('before-input-event', (_event: unknown, input: any) => this.onInput(input))
        // The right-click menu, with Copy/Paste for the fields that refuse Ctrl+V.
        wc.on('context-menu', (_event: unknown, params: any) => this.zone.run(() => this.onContextMenu(params)))
        wc.setWindowOpenHandler(({ url }: { url: string }) => {
            this.zone.run(() => this.app.openNewTab({ type: WebTabComponent, inputs: { url } }))
            return { action: 'deny' }
        })
        wc.loadURL(this.url).catch(() => null)
        this.startBoundsWatch()
        this.updateBounds()
    }

    private onInput (input: { type: string, key: string, control: boolean, meta: boolean, alt: boolean, shift: boolean, isAutoRepeat?: boolean }): void {
        const action = editActionFor(input)
        if (action && this.view) {
            this.zone.run(() => this.runAction(action))
            return
        }
        // Everything else with a modifier (or a function key) may be one of Tabby's hotkeys:
        // forward it there, as the tabby-browser plugin does, so shortcuts keep working while
        // the page is focused.
        if (!/^(?:Control|Shift|Alt|Meta)$/.test(input.key) && !/^F\d{1,2}$/.test(input.key) &&
            !input.control && !input.alt && !input.meta) {
            return
        }
        const down = input.type === 'keyDown'
        const synthetic = {
            ctrlKey: input.control, metaKey: input.meta, altKey: input.alt, shiftKey: input.shift,
            key: input.key, code: input.key, repeat: !!input.isAutoRepeat, timeStamp: performance.now(),
        }
        this.hotkeys.pushKeyEvent(down ? 'keydown' : 'keyup', synthetic as KeyboardEvent)
        if (this.hotkeys.matchActiveHotkey(true)) {
            // Handled by Tabby; keep it from also reaching the page.
            return
        }
    }

    private async onContextMenu (params: { editFlags?: Partial<{ canUndo: boolean, canRedo: boolean, canCut: boolean, canCopy: boolean, canPaste: boolean, canSelectAll: boolean }>, selectionText?: string }): Promise<void> {
        // Chromium's menu params are computed conservatively (a live selection or a filled
        // clipboard can be reported as empty); ask the page itself what is selected.
        let selectionText = params.selectionText ?? ''
        if (!selectionText) {
            selectionText = await this.view?.webContents.executeJavaScript('String(getSelection())').catch(() => '') ?? ''
        }
        const back = this.view?.webContents.navigationHistory?.canGoBack?.() ?? this.view?.webContents.canGoBack?.() ?? false
        const forward = this.view?.webContents.navigationHistory?.canGoForward?.() ?? this.view?.webContents.canGoForward?.() ?? false
        const menu: MenuItemOptions[] = contextMenuItems({
            ...contextCapabilities(params.editFlags, selectionText),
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
                const edit = ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll'].includes(item.action)
                if (!edit) {
                    this.zone.run(() => this.runAction(item.action))
                    return
                }
                setTimeout(() => {
                    this.view?.webContents.focus()
                    setTimeout(() => this.zone.run(() => this.runAction(item.action)), 120)
                }, 200)
            },
        }))
        this.platform.popupContextMenu(menu)
    }

    private onNavigated (url: string): void {
        this.url = url
        this.addressBar.value = url
        this.recoveryStateChangedHint.next()
    }

    private focusView (): void {
        if (this.visible && !this.overlayParked && this.view) {
            this.view.webContents.focus()
        }
    }

    private destroyView (): void {
        this.stopBoundsWatch()
        this.lastBounds = ''
        if (this.view) {
            if (this.attached) {
                try {
                    hostWindow().contentView.removeChildView(this.view)
                } catch {
                    // The window is already gone.
                }
                try {
                    this.view.webContents.close()
                } catch {
                    // Likewise.
                }
            }
            this.view = null
        }
        this.attached = false
        this.viewCreated = false
    }

    // ---- keeping the native view over the tab's area ------------------------------------------

    private startBoundsWatch (): void {
        if (this.boundsTimer) {
            return
        }
        this.zone.runOutsideAngular(() => {
            const step = () => {
                this.boundsTimer = requestAnimationFrame(step)
                this.updateBounds()
                const now = performance.now()
                if (now - this.coverageSince >= 200) {
                    this.coverageSince = now
                    this.syncOverlay()
                }
            }
            this.boundsTimer = requestAnimationFrame(step)
        })
    }

    private stopBoundsWatch (): void {
        cancelAnimationFrame(this.boundsTimer)
        this.boundsTimer = 0
    }

    private updateBounds (): void {
        if (!this.view || !this.host) {
            return
        }
        const rect = this.host.getBoundingClientRect()
        const key = `${rect.left} ${rect.top} ${rect.width} ${rect.height} ${this.overlayParked}`
        if (key === this.lastBounds) {
            return
        }
        this.lastBounds = key
        // The view is a native layer above the whole window; its geometry is in device pixels,
        // and Tabby's own zoom factor bridges CSS pixels and those.
        const zoom = hostWebContents().getZoomFactor()
        const width = Math.round(rect.width * zoom)
        this.view.setBounds({
            x: this.overlayParked ? -width - 1000 : Math.round(rect.left * zoom),
            y: Math.round(rect.top * zoom),
            width,
            height: Math.round(rect.height * zoom),
        })
    }

    /**
     * A native view sits above everything in the window, dialogs included: whenever anything
     * else covers this tab's area (a settings page, a modal), park the view off-screen so the
     * covering element is usable.
     */
    private syncOverlay (): void {
        if (!this.view || !this.visible || this.loadError) {
            return
        }
        const covered = this.isCovered()
        if (covered === this.overlayParked) {
            return
        }
        this.overlayParked = covered
        if (covered) {
            hostWebContents().focus()
        }
        this.updateBounds()
        if (!covered) {
            this.focusView()
        }
    }

    private isCovered (): boolean {
        const rect = this.host.getBoundingClientRect()
        if (!rect.width || !rect.height) {
            return false
        }
        for (const x of [rect.left + 2, rect.left + rect.width / 2, rect.right - 2]) {
            for (const y of [rect.top + 2, rect.top + rect.height / 2, rect.bottom - 2]) {
                const element = document.elementFromPoint(x, y)
                if (element && !this.host.contains(element) && !this.host.closest('split-tab')?.contains(element)) {
                    return true
                }
            }
        }
        return false
    }
}
