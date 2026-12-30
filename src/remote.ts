/**
 * The Electron pieces the plugin needs, through Tabby's bundled `@electron/remote` (the same
 * way the tabby-browser plugin reaches it). Kept behind `any` in one place; everything else
 * talks to these typed helpers.
 */

import * as remoteModule from '@electron/remote'

const remote = remoteModule as any

export interface NativeView {
    webContents: WebContentsLike
    setBounds (bounds: { x: number, y: number, width: number, height: number }): void
    setVisible (visible: boolean): void
}

/** The events and methods of an Electron webContents this plugin uses. */
export interface WebContentsLike {
    on (event: string, listener: (...args: any[]) => void): void
    loadURL (url: string): Promise<void>
    reload (): void
    goBack (): void
    goForward (): void
    copy (): void
    cut (): void
    paste (): void
    selectAll (): void
    undo (): void
    redo (): void
    getURL (): string
    getTitle (): string
    getZoomFactor (): number
    setZoomFactor (factor: number): void
    focus (): void
    close (): void
    executeJavaScript (code: string): Promise<any>
    canGoBack? (): boolean
    canGoForward? (): boolean
    navigationHistory?: { canGoBack (): boolean, canGoForward (): boolean }
    setWindowOpenHandler (handler: (details: { url: string }) => { action: string }): void
}

/** Tabby's own window, where views are attached. */
export function hostWindow (): any {
    return remote.getCurrentWindow()
}

/** Tabby's own webContents, for the zoom factor its DOM is rendered with. */
export function hostWebContents (): any {
    return remote.getCurrentWebContents()
}

/** Creates a sandboxed WebContentsView, the native layer the page renders into. */
export function createNativeView (): NativeView {
    const ctor = remote.getBuiltin('WebContentsView')
    return new ctor({ webPreferences: { contextIsolation: true, sandbox: true } }) as NativeView
}
