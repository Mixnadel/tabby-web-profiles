import { Inject, Injectable, Injector, NgModule, NgZone } from '@angular/core'
import TabbyCoreModule from 'tabby-core'
import {
    AppService, ConfigProvider, ConfigService, PlatformService, ProfileProvider, ProfilesService,
    TabRecoveryProvider, ToolbarButtonProvider,
} from 'tabby-core'
import { SettingsTabProvider } from 'tabby-settings'
import { WebProfilesService, WebProfileSettingsComponent } from './profile'
import { WebTabComponent } from './tab'
import { WebSettingsComponent, WebSettingsTabProvider } from './settingsTab'
import { WEB_PROFILE_TYPE } from './options'
import { editActionFor, normalizeUrl } from './webActions'

/** Settings › Web: the homepage and the toolbar button. */
@Injectable()
export class WebConfigProvider extends ConfigProvider {
    override defaults = { web: { homepage: '', showToolbarButton: true } }
    override platformDefaults = {}
}

/** The globe toolbar button: a browser tab at the homepage (or an empty address bar). */
@Injectable()
export class WebToolbarButtonProvider extends ToolbarButtonProvider {
    constructor (private app: AppService, @Inject(ConfigService) private config: ConfigService) {
        super()
    }

    provide () {
        if (this.config.store.web?.showToolbarButton === false) {
            return []
        }
        return [{
            icon: '<i class="fas fa-globe" style="font-size:16px"></i>',
            title: 'Open browser',
            weight: 5,
            click: () => this.app.openNewTab({
                type: WebTabComponent,
                inputs: { url: normalizeUrl(this.config.store.web?.homepage ?? '') ?? '' },
            }),
        }]
    }
}

/** Reopens web tabs when Tabby restores them. */
@Injectable()
export class WebTabRecoveryProvider extends TabRecoveryProvider<WebTabComponent> {
    async applicableTo (token: any): Promise<boolean> {
        return token.type === 'web-page-tab'
    }

    async recover (token: any): Promise<any> {
        return { type: WebTabComponent, inputs: { url: token.url } }
    }
}

/**
 * tabby-web-profiles: web pages in Tabby tabs. "Web page" profiles (saved pages, folders are
 * profile groups) open in a tab with an address bar, a right-click menu with Copy/Paste for
 * the fields that refuse Ctrl+V, working Ctrl+C/X/V/A/Z/Y, zoom and reload shortcuts.
 */
/** Every content tab, descending into the SplitTabComponents Tabby wraps them in. */
function allContentTabs (app: AppService): any[] {
    const result: any[] = []
    for (const t of app.tabs as any[]) {
        if (typeof t?.getAllTabs === 'function') {
            result.push(...t.getAllTabs())
        } else {
            result.push(t)
        }
    }
    return result
}

@NgModule({
    imports: [TabbyCoreModule],
    providers: [
        { provide: ProfileProvider, useClass: WebProfilesService, multi: true },
        { provide: ToolbarButtonProvider, useClass: WebToolbarButtonProvider, multi: true },
        { provide: TabRecoveryProvider, useClass: WebTabRecoveryProvider, multi: true },
        { provide: ConfigProvider, useClass: WebConfigProvider, multi: true },
        { provide: SettingsTabProvider, useClass: WebSettingsTabProvider, multi: true },
    ],
    declarations: [WebTabComponent, WebProfileSettingsComponent, WebSettingsComponent],
})
export default class WebModule {
    constructor (injector: Injector) {
        // A handle for tests and troubleshooting from DevTools.
        ;(window as any).__tabbyWeb = {
            /** Opens a URL in a new web tab, like the toolbar button. */
            open: (url: string) => injector.get(NgZone).run(
                () => injector.get(AppService).openNewTab({ type: WebTabComponent, inputs: { url } })),
            /** Opens a saved web profile the way the profiles list does. */
            openProfile: async (idOrName: string) => {
                const profiles = injector.get(ProfilesService)
                const profile = (await profiles.getProfiles()).find((p: any) => p.id === idOrName || p.name === idOrName)
                if (!profile) {
                    return false
                }
                const params = await profiles.newTabParametersForProfile(profile)
                if (params) {
                    // Inside the zone, so change detection picks the new tab up even when
                    // this is called from outside Angular (tests, DevTools, hotkeys).
                    injector.get(NgZone).run(() => injector.get(AppService).openNewTab(params))
                }
                return true
            },
            /** The ids of every registered profile provider, this one included. */
            providers: async () => (await injector.get(ProfilesService).getProviders()).map((p: any) => p.id),
            /** The platform clipboard, for tests and troubleshooting. */
            setClipboard: (text: string) => injector.get(PlatformService).setClipboard({ text }),
            readClipboard: () => injector.get(PlatformService).readClipboard(),
            /** The saved web profiles. */
            profiles: async () => (await injector.get(ProfilesService).getProfiles()).filter((p: any) => p.type === WEB_PROFILE_TYPE),
            /** Every web tab: its URL and page title. */
            tabs: () => allContentTabs(injector.get(AppService))
                .filter((t: any) => t instanceof WebTabComponent)
                .map((t: WebTabComponent) => ({ url: t.url, title: t.pageTitle })),
            /** The web tab debug handle: the page, its clipboard reach and its actions. */
            active: () => {
                const app = injector.get(AppService)
                const active = app.activeTab as any
                const tab = active instanceof WebTabComponent ? active
                    : (typeof active?.getAllTabs === 'function' ? active.getAllTabs() : [])
                        .find((t: any) => t instanceof WebTabComponent)
                if (!tab) {
                    return null
                }
                return {
                    url: tab.url,
                    title: tab.pageTitle,
                    runAction: (action: string) => tab.runAction(action),
                    /** Simulates a page keyboard event, as before-input-event would deliver it. */
                    input: (event: any) => {
                        const action = editActionFor(event)
                        if (action) {
                            tab.runAction(action)
                        }
                        return action
                    },
                }
            },
        }
    }
}
