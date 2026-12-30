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
exports.WebSettingsTabProvider = exports.WebSettingsComponent = void 0;
const core_1 = require("@angular/core");
const tabby_core_1 = require("tabby-core");
const tabby_settings_1 = require("tabby-settings");
/** Settings › Web: the homepage the toolbar button opens, and the button itself. */
let WebSettingsComponent = class WebSettingsComponent {
    constructor(element, config) {
        this.element = element;
        this.config = config;
    }
    ngOnInit() {
        const root = this.element.nativeElement;
        // config.store is a ConfigProxy: structural sections are getter-only, but their
        // fields (declared in our ConfigProvider defaults) have proper setters — so mutate
        // the fields, never the section itself.
        const store = this.config.store.web ?? {};
        root.innerHTML = `
            <div class="mb-3">
                <label>Homepage</label>
                <input class="form-control" name="homepage" spellcheck="false" style="max-width: 420px" placeholder="https://… — opened by the globe toolbar button">
            </div>
            <div class="mb-3 form-check">
                <input class="form-check-input" type="checkbox" id="twp-show-button" checked>
                <label class="form-check-label" for="twp-show-button">Show the "Open browser" toolbar button</label>
            </div>
            <div class="text-muted small">Saved pages live in Settings › Profiles &amp; connections as "Web page" profiles;
            group them into folders with profile groups. In a page tab: right-click for copy/paste (Ctrl+C/X/V/A also work),
            Ctrl+= / Ctrl+- / Ctrl+0 to zoom, F5 or Ctrl+R to reload.</div>`;
        const homepage = root.querySelector('input[name=homepage]');
        const button = root.querySelector('#twp-show-button');
        homepage.value = store.homepage ?? '';
        button.checked = store.showToolbarButton !== false;
        const save = () => {
            store.homepage = homepage.value.trim();
            store.showToolbarButton = button.checked;
            this.config.save();
        };
        homepage.addEventListener('change', save);
        button.addEventListener('change', save);
    }
};
exports.WebSettingsComponent = WebSettingsComponent;
exports.WebSettingsComponent = WebSettingsComponent = __decorate([
    (0, core_1.Component)({
        selector: 'web-settings',
        template: '',
    }),
    __metadata("design:paramtypes", [core_1.ElementRef, tabby_core_1.ConfigService])
], WebSettingsComponent);
class WebSettingsTabProvider extends tabby_settings_1.SettingsTabProvider {
    constructor() {
        super(...arguments);
        this.id = 'web-pages';
        this.icon = 'globe';
        this.title = 'Web';
        this.weight = 1000;
    }
    getComponentType() {
        return WebSettingsComponent;
    }
}
exports.WebSettingsTabProvider = WebSettingsTabProvider;
