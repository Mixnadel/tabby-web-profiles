"use strict";
/**
 * The Electron pieces the plugin needs, through Tabby's bundled `@electron/remote` (the same
 * way the tabby-browser plugin reaches it). Kept behind `any` in one place; everything else
 * talks to these typed helpers.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.hostWindow = hostWindow;
exports.hostWebContents = hostWebContents;
exports.createNativeView = createNativeView;
const remoteModule = require("@electron/remote");
const remote = remoteModule;
/** Tabby's own window, where views are attached. */
function hostWindow() {
    return remote.getCurrentWindow();
}
/** Tabby's own webContents, for the zoom factor its DOM is rendered with. */
function hostWebContents() {
    return remote.getCurrentWebContents();
}
/** Creates a sandboxed WebContentsView, the native layer the page renders into. */
function createNativeView() {
    const ctor = remote.getBuiltin('WebContentsView');
    return new ctor({ webPreferences: { contextIsolation: true, sandbox: true } });
}
