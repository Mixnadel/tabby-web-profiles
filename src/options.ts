import { ConnectableProfile } from 'tabby-core'

export const WEB_PROFILE_TYPE = 'web-page'

/** A saved page: a URL, opened in a tab of its own. Folders are Tabby's profile groups. */
export interface WebProfileOptions {
    /** The page's address; `https://` is added to bare `site.com` inputs. */
    url: string
}

export interface WebProfile extends ConnectableProfile {
    options: WebProfileOptions
}

export const WEB_PROFILE_DEFAULT_OPTIONS: WebProfileOptions = {
    url: '',
}
