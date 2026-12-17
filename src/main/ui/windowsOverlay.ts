import type { BrowserWindow } from 'electron';
import type { OverlayVersion } from '../../types/overlayVersion.js';

// Keep the bindings in the main process. The overlay must still work if a
// Windows API is unavailable, and other platforms never load the native module.
function loadWindowApi() {
  if (process.platform !== 'win32') return;
  try {
    const koffi: typeof import('koffi') = require('koffi');
    const user = koffi.load('user32.dll');
    const dwm = koffi.load('dwmapi.dll');
    return {
      setAttribute: dwm.func('int __stdcall DwmSetWindowAttribute(uintptr_t, uint32_t, const void *, uint32_t)'),
      doubleClickTime: user.func('uint32_t __stdcall GetDoubleClickTime()'),
      foreground: user.func('uintptr_t __stdcall GetForegroundWindow()'),
      isMinimized: user.func('int __stdcall IsIconic(uintptr_t)'),
      visible: user.func('int __stdcall IsWindowVisible(uintptr_t)'),
      className: user.func('int __stdcall GetClassNameW(uintptr_t, void *, int)'),
      processId: user.func('uint32_t __stdcall GetWindowThreadProcessId(uintptr_t, void *)'),
      sequence: user.func('uint32_t __stdcall GetClipboardSequenceNumber()'),
      find: user.func('uintptr_t __stdcall FindWindowW(const char16_t *, const char16_t *)'),
      koffi, user,
      focus: user.func('int __stdcall SetForegroundWindow(uintptr_t)')
    };
  } catch (error) {
    console.warn('[Overlay] Windows window controls unavailable', error);
  }
}

const api = loadWindowApi();

// Let Windows decide whether the second press belongs to a double-click.
// A short grace period covers delivery of the native event to Electron.
export function trayMenuDelay(): number {
  if (process.platform !== 'win32') return 300;
  try {
    return (api?.doubleClickTime() || 500) + 25;
  } catch {
    return 525;
  }
}

function handle(win: BrowserWindow): bigint {
  const bytes = win.getNativeWindowHandle();
  return bytes.length === 8 ? bytes.readBigUInt64LE() : BigInt(bytes.readUInt32LE());
}

export function disableWindowTransitions(win: BrowserWindow): void {
  if (!api) return;
  const DWMWA_TRANSITIONS_FORCEDISABLED = 3;
  const disabled = Int32Array.of(1);
  try {
    const result = api.setAttribute(handle(win), DWMWA_TRANSITIONS_FORCEDISABLED, disabled, disabled.byteLength);
    if (result < 0) console.warn('[Overlay] Could not disable DWM transitions', result);
  } catch (error) {
    console.warn('[Overlay] Could not disable DWM transitions', error);
  }
}

// Windows increments this even when copying the same item twice. Zero means
// the counter isn't available on this desktop.
export function clipboardSequence(): number {
  try { return api?.sequence() ?? 0; } catch { return 0; }
}

const GAME_CLASS = 'POEWindowClass';

function processId(hwnd: bigint): number {
  const pid = new Uint32Array(1);
  if (hwnd) api?.processId(hwnd, pid);
  return pid[0];
}

export type GameWindow = { hwnd: bigint; pid: number };

// Distinguish a confirmed non-game window (null) from an unavailable API
// (undefined). In the latter case the normal clipboard lookup still works.
export function foregroundGame(): GameWindow | null | undefined {
  if (!api) return;
  try {
    const hwnd = BigInt(api.foreground());
    if (!hwnd) return;
    const name = Buffer.alloc(512);
    const count = api.className(hwnd, name, name.length / 2);
    if (!count) return;
    if (name.toString('utf16le', 0, count * 2) !== GAME_CLASS) return null;
    const pid = processId(hwnd);
    if (pid) return { hwnd, pid };
  } catch { /* Cannot identify the active window. */ }
}

// An inactive lookup can stay visible across Alt+Tab without ever receiving
// a blur. Remember only the two allowed handles for this opening. A third
// window permanently cancels the return, even if the game comes back later.
export function trackGameReturn(win: BrowserWindow, game: GameWindow): (restore: boolean) => void {
  if (!api) return () => {};
  const { koffi, user, foreground, visible, isMinimized, focus } = api;
  const overlay = handle(win);
  const { hwnd, pid } = game;
  const EVENT_SYSTEM_FOREGROUND = 3;
  const WINEVENT_OUTOFCONTEXT = 0;
  let eligible = true;
  try {
    const proc = koffi.proto('__stdcall', null, 'void',
      ['uintptr_t', 'uint32_t', 'uintptr_t', 'int', 'int', 'uint32_t', 'uint32_t']);
    const install = user.func('__stdcall', 'SetWinEventHook', 'uintptr_t',
      ['uint32_t', 'uint32_t', 'uintptr_t', koffi.pointer(proc), 'uint32_t', 'uint32_t', 'uint32_t']);
    const remove = user.func('int __stdcall UnhookWinEvent(uintptr_t)');
    const callback = koffi.register((_hook: number, _event: number, next: number | bigint) => {
      if (BigInt(next) !== hwnd && BigInt(next) !== overlay) eligible = false;
    }, koffi.pointer(proc));
    let hook = 0n;
    try {
      hook = BigInt(install(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, 0, callback, 0, 0, WINEVENT_OUTOFCONTEXT));
      if (!hook) return () => {};
    } finally {
      if (!hook) koffi.unregister(callback);
    }
    return restore => {
      if (!hook) return;
      try {
        // Request focus while we still own it. Never raise a minimized game,
        // follow a recycled handle or take focus away from another app.
        if (restore && eligible && visible(hwnd) && !isMinimized(hwnd) &&
            processId(hwnd) === pid && BigInt(foreground()) === overlay) {
          focus(hwnd);
        }
      } catch (error) {
        console.warn('[Overlay] Could not return focus to the game', error);
      } finally {
        if (remove(hook)) koffi.unregister(callback);
        hook = 0n;
      }
    };
  } catch (error) {
    console.warn('[Overlay] Game focus return unavailable', error);
    return () => {};
  }
}

// A one-off, read-only query for the selected game's executable. Never scan
// the process list. Normal install locations and manual selection still work
// when the client is closed or Windows denies access.
export function runningGamePath(version: OverlayVersion): string | null {
  if (!api) return null;
  try {
    const titles = version === 'poe2' ? ['Path of Exile 2', 'Path of Exile II'] : ['Path of Exile'];
    for (const title of titles) {
      const pid = processId(BigInt(api.find(GAME_CLASS, title)));
      if (!pid) continue;
      const kernel = api.koffi.load('kernel32.dll');
      const open = kernel.func('uintptr_t __stdcall OpenProcess(uint32_t, int, uint32_t)');
      const query = kernel.func('int __stdcall QueryFullProcessImageNameW(uintptr_t, uint32_t, void *, void *)');
      const close = kernel.func('int __stdcall CloseHandle(uintptr_t)');
      const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
      const game = open(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
      if (!game) continue;
      try {
        const size = Uint32Array.of(32768);
        const path = Buffer.alloc(size[0] * 2);
        if (query(game, 0, path, size)) return path.toString('utf16le', 0, size[0] * 2);
      } finally {
        close(game);
      }
    }
  } catch (error) {
    console.warn('[Leveling] Could not locate the running game', error);
  }
  return null;
}
