import { Component, ElementRef, OnInit } from '@angular/core'
import { ConfigService } from 'tabby-core'
import { SettingsTabProvider } from 'tabby-settings'

/** Settings › Web: the homepage the toolbar button opens, and the button itself. */
@Component({
    selector: 'web-settings',
    template: '',
})
export class WebSettingsComponent implements OnInit {
    constructor (private element: ElementRef<HTMLElement>, private config: ConfigService) { }

    ngOnInit (): void {
        const root = this.element.nativeElement
        // config.store is a ConfigProxy: structural sections are getter-only, but their
        // fields (declared in our ConfigProvider defaults) have proper setters — so mutate
        // the fields, never the section itself.
        const store = this.config.store.web ?? {}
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
            Ctrl+= / Ctrl+- / Ctrl+0 to zoom, F5 or Ctrl+R to reload.</div>`
        const homepage = root.querySelector('input[name=homepage]') as HTMLInputElement
        const button = root.querySelector('#twp-show-button') as HTMLInputElement
        homepage.value = store.homepage ?? ''
        button.checked = store.showToolbarButton !== false
        const save = () => {
            store.homepage = homepage.value.trim()
            store.showToolbarButton = button.checked
            this.config.save()
        }
        homepage.addEventListener('change', save)
        button.addEventListener('change', save)
    }
}

export class WebSettingsTabProvider extends SettingsTabProvider {
    override id = 'web-pages'
    override icon = 'globe'
    override title = 'Web'
    override weight = 1000

    override getComponentType (): any {
        return WebSettingsComponent
    }
}
