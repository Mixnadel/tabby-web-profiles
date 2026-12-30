// Tests for tabby-web-profiles: the pure logic — URL handling, the keyboard map and the
// context menu's shape. No Tabby app and no web server are needed.
//
//   node test/run-tests.mjs
import { join } from 'path'

const root = new URL('..', import.meta.url).pathname
const { normalizeUrl, editActionFor, zoomStep, contextMenuItems, contextCapabilities } = await import(join(root, 'dist', 'webActions.js'))

let failed = 0
function check (name, ok, detail = '') {
    console.log(`${ok ? 'ok' : 'FAIL'}  ${name}${ok || !detail ? '' : ` — ${detail}`}`)
    if (!ok) { failed++ }
}

// ---- URLs ------------------------------------------------------------------------------------
{
    check('bare host gets https', normalizeUrl('site.com') === 'https://site.com')
    check('bare host with path', normalizeUrl('www.x.ru/login?a=1') === 'https://www.x.ru/login?a=1')
    check('scheme kept as is', normalizeUrl('http://a.b') === 'http://a.b')
    check('file kept as is', normalizeUrl('file:///tmp/x') === 'file:///tmp/x')
    check('whitespace trimmed', normalizeUrl('  https://a.b  ') === 'https://a.b')
    check('junk rejected', normalizeUrl('not an address') === null)
    check('empty rejected', normalizeUrl('   ') === null)
}

// ---- the keyboard map ------------------------------------------------------------------------
{
    const key = (over = {}) => ({ type: 'keyDown', key: 'c', control: true, meta: false, alt: false, shift: false, ...over })
    check('ctrl+c copies', editActionFor(key()) === 'copy')
    check('ctrl+x cuts', editActionFor(key({ key: 'x' })) === 'cut')
    check('ctrl+v pastes', editActionFor(key({ key: 'v' })) === 'paste')
    check('ctrl+a selects all', editActionFor(key({ key: 'a' })) === 'selectAll')
    check('ctrl+z undoes', editActionFor(key({ key: 'z' })) === 'undo')
    check('ctrl+y redoes', editActionFor(key({ key: 'y' })) === 'redo')
    check('cmd+v pastes (macOS)', editActionFor(key({ key: 'v', control: false, meta: true })) === 'paste')
    check('F5 reloads', editActionFor(key({ key: 'F5', control: false })) === 'reload')
    check('ctrl+r reloads', editActionFor(key({ key: 'r' })) === 'reload')
    check('ctrl+= zooms in', editActionFor(key({ key: '=' })) === 'zoomIn')
    check('ctrl+- zooms out', editActionFor(key({ key: '-' })) === 'zoomOut')
    check('ctrl+0 resets zoom', editActionFor(key({ key: '0' })) === 'zoomReset')
    check('plain typing left alone', editActionFor(key({ key: 'v', control: false })) === null)
    check('shift combos left alone', editActionFor(key({ key: 'v', shift: true })) === null)
    check('alt combos left alone', editActionFor(key({ key: 'v', alt: true })) === null)
    check('keyUp left alone', editActionFor(key({ type: 'keyUp' })) === null)
}

// ---- zoom ------------------------------------------------------------------------------------
{
    check('zoom in step', zoomStep(1, 'in') === 1.25)
    check('zoom out step', zoomStep(1, 'out') === 0.8)
    check('zoom resets', zoomStep(2.6, 'reset') === 1)
    check('zoom capped above', zoomStep(5, 'in') === 5)
    check('zoom capped below', zoomStep(0.2, 'out') === 0.25)
}

// ---- the context menu ------------------------------------------------------------------------
{
    const full = contextMenuItems({ canUndo: true, canRedo: true, canCut: true, canCopy: true, canPaste: true, canSelectAll: true, canGoBack: true, canGoForward: true })
    const labels = full.map(i => i.label)
    check('menu starts with navigation', labels.slice(0, 3).join('|') === 'Back|Forward|Reload')
    check('menu has editing', ['Undo', 'Redo', 'Cut', 'Copy', 'Paste', 'Select all'].every(l => labels.includes(l)))
    check('menu has zoom', ['Zoom in', 'Zoom out', 'Actual size'].every(l => labels.includes(l)))
    check('menu has profile saving', labels.includes('Save page as profile…'))
    check('menu has open externally', labels.includes('Open in system browser'))
    check('disabled back is not clickable', full.find(i => i.action === 'back')?.enabled === true)
    const noNav = contextMenuItems({ canUndo: false, canRedo: false, canCut: false, canCopy: false, canPaste: false, canSelectAll: false, canGoBack: false, canGoForward: false })
    check('nothing editable: no editing block', !noNav.some(i => i.action === 'paste'))
    check('nothing editable: still navigates', noNav.some(i => i.action === 'reload'))
    check('back disabled without history', noNav.find(i => i.action === 'back')?.enabled === false)
    const readOnly = contextMenuItems({ canUndo: false, canRedo: false, canCut: false, canCopy: true, canPaste: false, canSelectAll: true, canGoBack: true, canGoForward: false })
    const pasteItem = readOnly.find(i => i.action === 'paste')
    check('paste present but disabled', pasteItem && pasteItem.enabled === false)
    check('copy enabled on text', readOnly.find(i => i.action === 'copy')?.enabled === true)
    const separators = full.filter(i => i.action === 'separator').length
    check('separators between groups', separators >= 3, String(separators))
}

// ---- the capability derivation ---------------------------------------------------------------
{
    // Chromium can report a filled clipboard as unpasteable — Paste must stay enabled.
    const caps = contextCapabilities({ canUndo: true, canPaste: false, canCopy: false, canCut: false, canRedo: false, canSelectAll: false }, '')
    check('paste offered despite conservative flags', caps.canPaste === true)
    check('select all always offered', caps.canSelectAll === true)
    check('undo follows the page', caps.canUndo === true)
    // A selection enables Copy/Cut even when the flags miss it.
    const withSel = contextCapabilities(undefined, 'SECRET-COPY-TEXT-42')
    check('selection enables copy', withSel.canCopy === true)
    check('selection enables cut', withSel.canCut === true)
    check('no selection, no cut', contextCapabilities(undefined, '').canCut === false)
    const fromFlags = contextCapabilities({ canCopy: true }, '')
    check('copy also follows the flags', fromFlags.canCopy === true)
}

console.log(failed ? `\n${failed} FAILED` : '\nall tests passed')
process.exit(failed ? 1 : 0)
