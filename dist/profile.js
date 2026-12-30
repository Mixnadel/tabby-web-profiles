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
Object.defineProperty(exports, "__esModule", { value: true });
exports.WebProfilesService = exports.WebProfileSettingsComponent = void 0;
const core_1 = require("@angular/core");
const tabby_core_1 = require("tabby-core");
const options_1 = require("./options");
const tab_1 = require("./tab");
const webActions_1 = require("./webActions");
/** The profile's own fields: a URL. Name, group (the folder), icon and color are Tabby's. */
let WebProfileSettingsComponent = class WebProfileSettingsComponent {
    constructor(element) {
        this.element = element;
    }
    ngOnInit() {
        // The profile here is a ConfigProxy: structural sections like `options` are getter-only
        // (assigning one throws and the whole form never renders), while their fields have
        // proper setters — so read the section and write the url field, never replace it.
        const o = this.profile.options;
        const root = this.element.nativeElement;
        root.innerHTML = `
            <div class="mb-3">
                <label>Address</label>
                <input class="form-control" name="url" spellcheck="false" placeholder="https://…  (https:// is added for bare site.com)">
                <div class="text-danger small" data-for="url"></div>
            </div>
            <div class="text-muted small">Pages are opened in a Tabby tab with an address bar, right-click copy/paste and zoom.
            Put related pages in a group — groups act as folders in the profiles list.</div>`;
        this.urlInput = root.querySelector('input[name=url]');
        this.urlInput.value = o.url ?? '';
        this.urlInput.addEventListener('input', () => {
            const url = this.urlInput.value.trim();
            o.url = url;
            root.querySelector('[data-for=url]').textContent =
                url && !(0, webActions_1.normalizeUrl)(url) ? 'This doesn\'t look like an address.' : '';
        });
    }
    save() {
        if (this.urlInput) {
            const url = (0, webActions_1.normalizeUrl)(this.urlInput.value);
            const error = this.urlInput.value.trim() && !url ? 'This doesn\'t look like an address.' : '';
            this.element.nativeElement.querySelector('[data-for=url]').textContent = error;
            if (error) {
                this.urlInput.focus();
                throw new Error(`Cannot save this web profile: ${error}`);
            }
            this.profile.options.url = url ?? '';
        }
    }
};
exports.WebProfileSettingsComponent = WebProfileSettingsComponent;
exports.WebProfileSettingsComponent = WebProfileSettingsComponent = __decorate([
    (0, core_1.Component)({
        selector: 'web-profile-settings',
        template: '',
    }),
    __metadata("design:paramtypes", [core_1.ElementRef])
], WebProfileSettingsComponent);
/**
 * "Web page" profiles: one saved page each, opened in a browser tab with the address bar,
 * the right-click menu and zoom. Tabby's profile groups are the folders.
 */
let WebProfilesService = class WebProfilesService extends tabby_core_1.QuickConnectProfileProvider {
    constructor() {
        super(...arguments);
        this.id = options_1.WEB_PROFILE_TYPE;
        this.name = 'Web page';
        this.settingsComponent = WebProfileSettingsComponent;
        this.configDefaults = {
            options: { ...options_1.WEB_PROFILE_DEFAULT_OPTIONS },
        };
    }
    async getBuiltinProfiles() {
        return [{
                id: `${this.id}:template`,
                type: this.id,
                name: 'Web page',
                icon: 'fas fa-globe',
                options: { ...options_1.WEB_PROFILE_DEFAULT_OPTIONS },
                isBuiltin: true,
                isTemplate: true,
            }];
    }
    async getNewTabParameters(profile) {
        return { type: tab_1.WebTabComponent, inputs: { url: profile.options?.url ?? '', profile } };
    }
    getSuggestedName(profile) {
        try {
            return profile.options?.url ? new URL((0, webActions_1.normalizeUrl)(profile.options.url) ?? profile.options.url).hostname : null;
        }
        catch {
            return null;
        }
    }
    getDescription(profile) {
        return profile.options?.url ?? '';
    }
    /** A URL typed in Tabby's quick connect opens as a web page. */
    quickConnect(query) {
        const url = (0, webActions_1.normalizeUrl)(query);
        // Claim only clearly-web input: URLs and www.* hosts, leaving hosts to SSH and friends.
        if (!url || !(/^(https?|file):/i.test(url) || /^www\./i.test(query.trim()))) {
            return null;
        }
        return { name: query.trim(), type: this.id, options: { url } };
    }
    intoQuickConnectString(profile) {
        return profile.options?.url || null;
    }
};
exports.WebProfilesService = WebProfilesService;
exports.WebProfilesService = WebProfilesService = __decorate([
    (0, core_1.Injectable)()
], WebProfilesService);
