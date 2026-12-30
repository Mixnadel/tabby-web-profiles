import { Component, ElementRef, Injectable, OnInit } from '@angular/core'
import {
    BaseTabComponent, NewTabParameters, PartialProfile, ProfileSettingsComponent,
    QuickConnectProfileProvider,
} from 'tabby-core'
import { WEB_PROFILE_DEFAULT_OPTIONS, WEB_PROFILE_TYPE, WebProfile, WebProfileOptions } from './options'
import { WebTabComponent } from './tab'
import { normalizeUrl } from './webActions'

/** The profile's own fields: a URL. Name, group (the folder), icon and color are Tabby's. */
@Component({
    selector: 'web-profile-settings',
    template: '',
})
export class WebProfileSettingsComponent implements ProfileSettingsComponent<WebProfile>, OnInit {
    profile!: WebProfile
    private urlInput?: HTMLInputElement

    constructor (private element: ElementRef<HTMLElement>) { }

    ngOnInit (): void {
        // The profile here is a ConfigProxy: structural sections like `options` are getter-only
        // (assigning one throws and the whole form never renders), while their fields have
        // proper setters — so read the section and write the url field, never replace it.
        const o = this.profile.options
        const root = this.element.nativeElement
        root.innerHTML = `
            <div class="mb-3">
                <label>Address</label>
                <input class="form-control" name="url" spellcheck="false" placeholder="https://…  (https:// is added for bare site.com)">
                <div class="text-danger small" data-for="url"></div>
            </div>
            <div class="text-muted small">Pages are opened in a Tabby tab with an address bar, right-click copy/paste and zoom.
            Put related pages in a group — groups act as folders in the profiles list.</div>`
        this.urlInput = root.querySelector('input[name=url]')!
        this.urlInput.value = o.url ?? ''
        this.urlInput.addEventListener('input', () => {
            const url = this.urlInput!.value.trim()
            o.url = url
            root.querySelector('[data-for=url]')!.textContent =
                url && !normalizeUrl(url) ? 'This doesn\'t look like an address.' : ''
        })
    }

    save (): void {
        if (this.urlInput) {
            const url = normalizeUrl(this.urlInput.value)
            const error = this.urlInput.value.trim() && !url ? 'This doesn\'t look like an address.' : ''
            this.element.nativeElement.querySelector('[data-for=url]')!.textContent = error
            if (error) {
                this.urlInput.focus()
                throw new Error(`Cannot save this web profile: ${error}`)
            }
            this.profile.options.url = url ?? ''
        }
    }
}

/**
 * "Web page" profiles: one saved page each, opened in a browser tab with the address bar,
 * the right-click menu and zoom. Tabby's profile groups are the folders.
 */
@Injectable()
export class WebProfilesService extends QuickConnectProfileProvider<WebProfile> {
    override id = WEB_PROFILE_TYPE
    override name = 'Web page'
    override settingsComponent = WebProfileSettingsComponent
    override configDefaults = {
        options: { ...WEB_PROFILE_DEFAULT_OPTIONS },
    }

    async getBuiltinProfiles (): Promise<PartialProfile<WebProfile>[]> {
        return [{
            id: `${this.id}:template`,
            type: this.id,
            name: 'Web page',
            icon: 'fas fa-globe',
            options: { ...WEB_PROFILE_DEFAULT_OPTIONS },
            isBuiltin: true,
            isTemplate: true,
        }]
    }

    async getNewTabParameters (profile: WebProfile): Promise<NewTabParameters<BaseTabComponent>> {
        return { type: WebTabComponent, inputs: { url: profile.options?.url ?? '', profile } }
    }

    override getSuggestedName (profile: PartialProfile<WebProfile>): string | null {
        try {
            return profile.options?.url ? new URL(normalizeUrl(profile.options.url) ?? profile.options.url).hostname : null
        } catch {
            return null
        }
    }

    getDescription (profile: PartialProfile<WebProfile>): string {
        return profile.options?.url ?? ''
    }

    /** A URL typed in Tabby's quick connect opens as a web page. */
    quickConnect (query: string): PartialProfile<WebProfile> | null {
        const url = normalizeUrl(query)
        // Claim only clearly-web input: URLs and www.* hosts, leaving hosts to SSH and friends.
        if (!url || !(/^(https?|file):/i.test(url) || /^www\./i.test(query.trim()))) {
            return null
        }
        return { name: query.trim(), type: this.id, options: { url } }
    }

    intoQuickConnectString (profile: WebProfile): string | null {
        return profile.options?.url || null
    }
}
