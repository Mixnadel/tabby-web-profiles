"use strict";
/** Pure logic: URL handling, keyboard mapping and the context menu's shape. No Tabby imports,
 * so tests run it in plain Node. */
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeUrl = normalizeUrl;
exports.editActionFor = editActionFor;
exports.zoomStep = zoomStep;
exports.contextCapabilities = contextCapabilities;
exports.contextMenuItems = contextMenuItems;
/** Adds `https://` to bare addresses, trims, and rejects junk. */
function normalizeUrl(input) {
    const text = (input ?? '').trim();
    if (!text) {
        return null;
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(text)) {
        return text;
    }
    if (!/^[\w.-]+\.[a-z]{2,}([/?#].*)?$/i.test(text)) {
        return null;
    }
    return `https://${text}`;
}
function editActionFor(event) {
    if (event.type !== 'keyDown') {
        return null;
    }
    const modifier = event.control || event.meta;
    const key = (event.key ?? '').toLowerCase();
    if (event.alt || event.shift) {
        return null; // Alt- and Shift-combos belong to the page and Tabby's hotkeys
    }
    if (event.key === 'F5' || (modifier && key === 'r')) {
        return 'reload';
    }
    if (!modifier) {
        return null;
    }
    switch (key) {
        case 'c': return 'copy';
        case 'x': return 'cut';
        case 'v': return 'paste';
        case 'a': return 'selectAll';
        case 'z': return 'undo';
        case 'y': return 'redo';
        case '=':
        case '+': return 'zoomIn';
        case '-': return 'zoomOut';
        case '0': return 'zoomReset';
        default: return null;
    }
}
/** One step of zoom per press, kept between 25% and 500%. */
function zoomStep(factor, direction) {
    if (direction === 'reset') {
        return 1;
    }
    const next = direction === 'in' ? factor * 1.25 : factor / 1.25;
    return Math.min(5, Math.max(0.25, Math.round(next * 100) / 100));
}
/**
 * The context menu's capabilities, derived from the page's edit flags and selection.
 * Chromium computes editFlags conservatively — a filled clipboard gets reported as
 * unpasteable and a live selection as uncopyable — and a greyed-out Paste is the one
 * failure this plugin exists to prevent. So Paste and Select all are always offered
 * (they are no-ops where they can't apply), and Cut/Copy follow the actual selection.
 */
function contextCapabilities(editFlags, selectionText) {
    const hasSelection = !!(selectionText && selectionText.trim());
    return {
        canUndo: !!editFlags?.canUndo,
        canRedo: !!editFlags?.canRedo,
        canCut: hasSelection || !!editFlags?.canCut,
        canCopy: hasSelection || !!editFlags?.canCopy,
        canPaste: true,
        canSelectAll: true,
    };
}
const LABELS = {
    back: 'Back',
    forward: 'Forward',
    reload: 'Reload',
    saveProfile: 'Save page as profile…',
    openExternal: 'Open in system browser',
    undo: 'Undo',
    redo: 'Redo',
    cut: 'Cut',
    copy: 'Copy',
    paste: 'Paste',
    selectAll: 'Select all',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    zoomReset: 'Actual size',
};
/** The context menu: navigation, then editing (what the right click is about), then the rest. */
function contextMenuItems(caps) {
    const items = [
        { action: 'back', label: LABELS.back, enabled: caps.canGoBack },
        { action: 'forward', label: LABELS.forward, enabled: caps.canGoForward },
        { action: 'reload', label: LABELS.reload },
        { action: 'separator', label: '' },
        { action: 'saveProfile', label: LABELS.saveProfile },
        { action: 'openExternal', label: LABELS.openExternal },
        { action: 'separator', label: '' },
    ];
    const editing = ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll']
        .map(action => ({ action, label: LABELS[action], enabled: caps[`can${action[0].toUpperCase()}${action.slice(1)}`] }));
    if (editing.some(item => item.enabled)) {
        items.push(...editing, { action: 'separator', label: '' });
    }
    items.push({ action: 'zoomIn', label: LABELS.zoomIn }, { action: 'zoomOut', label: LABELS.zoomOut }, { action: 'zoomReset', label: LABELS.zoomReset });
    return items;
}
