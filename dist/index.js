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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.WebTabRecoveryProvider = exports.WebToolbarButtonProvider = exports.WebConfigProvider = void 0;
const core_1 = require("@angular/core");
const tabby_core_1 = require("tabby-core");
const tabby_core_2 = require("tabby-core");
const tabby_settings_1 = require("tabby-settings");
const profile_1 = require("./profile");
const tab_1 = require("./tab");
const settingsTab_1 = require("./settingsTab");
const options_1 = require("./options");
const webActions_1 = require("./webActions");
/** Settings › Web: the homepage and the toolbar button. */
let WebConfigProvider = class WebConfigProvider extends tabby_core_2.ConfigProvider {
    constructor() {
        super(...arguments);
        this.defaults = { web: { homepage: '', showToolbarButton: true } };
        this.platformDefaults = {};
    }
};
exports.WebConfigProvider = WebConfigProvider;
exports.WebConfigProvider = WebConfigProvider = __decorate([
    (0, core_1.Injectable)()
], WebConfigProvider);
/** The globe toolbar button: a browser tab at the homepage (or an empty address bar). */
let WebToolbarButtonProvider = class WebToolbarButtonProvider extends tabby_core_2.ToolbarButtonProvider {
    constructor(app, config) {
        super();
        this.app = app;
        this.config = config;
    }
    provide() {
        if (this.config.store.web?.showToolbarButton === false) {
            return [];
        }
        return [{
                icon: '<i class="fas fa-globe" style="font-size:16px"></i>',
                title: 'Open browser',
                weight: 5,
                click: () => this.app.openNewTab({
                    type: tab_1.WebTabComponent,
                    inputs: { url: (0, webActions_1.normalizeUrl)(this.config.store.web?.homepage ?? '') ?? '' },
                }),
            }];
    }
};
exports.WebToolbarButtonProvider = WebToolbarButtonProvider;
exports.WebToolbarButtonProvider = WebToolbarButtonProvider = __decorate([
    (0, core_1.Injectable)(),
    __param(1, (0, core_1.Inject)(tabby_core_2.ConfigService)),
    __metadata("design:paramtypes", [tabby_core_2.AppService, tabby_core_2.ConfigService])
], WebToolbarButtonProvider);
/** Reopens web tabs when Tabby restores them. */
let WebTabRecoveryProvider = class WebTabRecoveryProvider extends tabby_core_2.TabRecoveryProvider {
    async applicableTo(token) {
        return token.type === 'web-page-tab';
    }
    async recover(token) {
        return { type: tab_1.WebTabComponent, inputs: { url: token.url } };
    }
};
exports.WebTabRecoveryProvider = WebTabRecoveryProvider;
exports.WebTabRecoveryProvider = WebTabRecoveryProvider = __decorate([
    (0, core_1.Injectable)()
], WebTabRecoveryProvider);
/**
 * tabby-web-profiles: web pages in Tabby tabs. "Web page" profiles (saved pages, folders are
 * profile groups) open in a tab with an address bar, a right-click menu with Copy/Paste for
 * the fields that refuse Ctrl+V, working Ctrl+C/X/V/A/Z/Y, zoom and reload shortcuts.
 */
/** Every content tab, descending into the SplitTabComponents Tabby wraps them in. */
function allContentTabs(app) {
    const result = [];
    for (const t of app.tabs) {
        if (typeof t?.getAllTabs === 'function') {
            result.push(...t.getAllTabs());
        }
        else {
            result.push(t);
        }
    }
    return result;
}
let WebModule = class WebModule {
    constructor(injector) {
        // A handle for tests and troubleshooting from DevTools.
        ;
        window.__tabbyWeb = {
            /** Opens a URL in a new web tab, like the toolbar button. */
            open: (url) => injector.get(core_1.NgZone).run(() => injector.get(tabby_core_2.AppService).openNewTab({ type: tab_1.WebTabComponent, inputs: { url } })),
            /** Opens a saved web profile the way the profiles list does. */
            openProfile: async (idOrName) => {
                const profiles = injector.get(tabby_core_2.ProfilesService);
                const profile = (await profiles.getProfiles()).find((p) => p.id === idOrName || p.name === idOrName);
                if (!profile) {
                    return false;
                }
                const params = await profiles.newTabParametersForProfile(profile);
                if (params) {
                    // Inside the zone, so change detection picks the new tab up even when
                    // this is called from outside Angular (tests, DevTools, hotkeys).
                    injector.get(core_1.NgZone).run(() => injector.get(tabby_core_2.AppService).openNewTab(params));
                }
                return true;
            },
            /** The ids of every registered profile provider, this one included. */
            providers: async () => (await injector.get(tabby_core_2.ProfilesService).getProviders()).map((p) => p.id),
            /** The platform clipboard, for tests and troubleshooting. */
            setClipboard: (text) => injector.get(tabby_core_2.PlatformService).setClipboard({ text }),
            readClipboard: () => injector.get(tabby_core_2.PlatformService).readClipboard(),
            /** The saved web profiles. */
            profiles: async () => (await injector.get(tabby_core_2.ProfilesService).getProfiles()).filter((p) => p.type === options_1.WEB_PROFILE_TYPE),
            /** Every web tab: its URL and page title. */
            tabs: () => allContentTabs(injector.get(tabby_core_2.AppService))
                .filter((t) => t instanceof tab_1.WebTabComponent)
                .map((t) => ({ url: t.url, title: t.pageTitle })),
            /** The web tab debug handle: the page, its clipboard reach and its actions. */
            active: () => {
                const app = injector.get(tabby_core_2.AppService);
                const active = app.activeTab;
                const tab = active instanceof tab_1.WebTabComponent ? active
                    : (typeof active?.getAllTabs === 'function' ? active.getAllTabs() : [])
                        .find((t) => t instanceof tab_1.WebTabComponent);
                if (!tab) {
                    return null;
                }
                return {
                    url: tab.url,
                    title: tab.pageTitle,
                    runAction: (action) => tab.runAction(action),
                    /** Simulates a page keyboard event, as before-input-event would deliver it. */
                    input: (event) => {
                        const action = (0, webActions_1.editActionFor)(event);
                        if (action) {
                            tab.runAction(action);
                        }
                        return action;
                    },
                };
            },
        };
    }
};
WebModule = __decorate([
    (0, core_1.NgModule)({
        imports: [tabby_core_1.default],
        providers: [
            { provide: tabby_core_2.ProfileProvider, useClass: profile_1.WebProfilesService, multi: true },
            { provide: tabby_core_2.ToolbarButtonProvider, useClass: WebToolbarButtonProvider, multi: true },
            { provide: tabby_core_2.TabRecoveryProvider, useClass: WebTabRecoveryProvider, multi: true },
            { provide: tabby_core_2.ConfigProvider, useClass: WebConfigProvider, multi: true },
            { provide: tabby_settings_1.SettingsTabProvider, useClass: settingsTab_1.WebSettingsTabProvider, multi: true },
        ],
        declarations: [tab_1.WebTabComponent, profile_1.WebProfileSettingsComponent, settingsTab_1.WebSettingsComponent],
    }),
    __metadata("design:paramtypes", [core_1.Injector])
], WebModule);
exports.default = WebModule;
