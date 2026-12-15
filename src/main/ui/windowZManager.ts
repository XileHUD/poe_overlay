import { BrowserWindow, dialog, screen } from 'electron';
import { keepWindowReachable } from './windowBounds.js';

type Overlay = {
  win: BrowserWindow;
  pinned: boolean;
};

const windows = new Map<string, Overlay>();
let watchingDisplays = false;
function checkDisplays() {
  for (const { win } of windows.values()) keepWindowReachable(win);
}
const stack: Overlay[] = []; // Visible pinned windows, most recently used last.
const TOP_LEVEL = process.platform === 'win32' ? 'screen-saver' : 'pop-up-menu';

function canRaise({ win, pinned }: Overlay): boolean {
  return pinned && !win.isDestroyed() && win.isVisible() && !win.isMinimized();
}

function raise(win: BrowserWindow) {
  // Some window managers drop the topmost flag during showInactive().
  if (!win.isAlwaysOnTop()) win.setAlwaysOnTop(true, TOP_LEVEL);
  win.moveTop();
}

function activate(entry: Overlay, alreadyRaised = false) {
  if (!canRaise(entry)) return;
  const index = stack.indexOf(entry);
  if (index !== -1) stack.splice(index, 1);
  stack.push(entry);
  // relativeLevel in setAlwaysOnTop is macOS-only. Raise without taking
  // keyboard focus away from the game or an input in another window.
  if (!alreadyRaised) raise(entry.win);
}

function removeFromStack(entry: Overlay) {
  const index = stack.indexOf(entry);
  if (index === -1) return;
  stack.splice(index, 1);
  if (index !== stack.length) return;

  settleOrder();
}

// A native show or close can finish activating a different window after the
// event fires. Only restore the same target if the user hasn't moved on.
let pendingRaise: NodeJS.Timeout | undefined;
let openDialogs = 0;
function settleOrder(alreadyRaised = false) {
  clearTimeout(pendingRaise);
  const target = stack.at(-1);
  if (!target || openDialogs) return;
  pendingRaise = setTimeout(() => {
    if (stack.at(-1) !== target || !canRaise(target)) return;
    const focused = BrowserWindow.getFocusedWindow();
    if (alreadyRaised && focused === target.win && target.win.isAlwaysOnTop()) return;
    if (focused && !stack.some(entry => entry.win === focused)) return;
    raise(target.win);
  }, 50);
}

// Native dialogs have no BrowserWindow. Treat their clicks and the temporary
// loss of keyboard focus as part of the app until the last dialog closes.
export function hasOpenOverlayDialog() {
  return openDialogs > 0;
}

export async function withOverlayDialog<T>(open: () => Promise<T>): Promise<T> {
  clearTimeout(pendingRaise);
  openDialogs++;
  try {
    return await open();
  } finally {
    openDialogs--;
    settleOrder();
  }
}

// Lowering and re-pinning the main window would move it above the guide.
export function showOverlayMessageBox(options: Electron.MessageBoxOptions) {
  const top = stack.at(-1);
  const owner = top && canRaise(top) ? top.win : BrowserWindow.getFocusedWindow();
  return withOverlayDialog(() => owner ? dialog.showMessageBox(owner, options) : dialog.showMessageBox(options));
}

// An old window can finish closing after its replacement has been registered.
export function unregisterOverlayWindow(name: string, win?: BrowserWindow) {
  const entry = windows.get(name);
  if (!entry || (win && win !== entry.win)) return;
  removeFromStack(entry);
  windows.delete(name);
}

/** Track windows that already manage their own taskbar and focus behavior. */
export function trackOverlayWindow(name: string, win: BrowserWindow, pinned = true) {
  const existing = windows.get(name);
  if (existing?.win === win) return;
  if (existing) removeFromStack(existing);
  const entry = { win, pinned };
  windows.set(name, entry);
  if (!watchingDisplays) {
    watchingDisplays = true;
    screen.on('display-removed', checkDisplays);
    screen.on('display-metrics-changed', checkDisplays);
  }
  keepWindowReachable(win);

  // A click is explicit intent. Native focus alone may be Windows choosing
  // a replacement as a dialog closes, and click-through guides never focus.
  win.webContents.on('input-event', (_event, input) => {
    if (input.type === 'mouseDown' || input.type === 'touchStart') activate(entry);
  });
  // A draggable header is a native caption on Windows. A stationary press
  // there sends neither a webContents mouseDown nor a will-move event.
  if (process.platform === 'win32') {
    const WM_NCLBUTTONDOWN = 0x00a1;
    if (!win.isWindowMessageHooked(WM_NCLBUTTONDOWN)) {
      win.hookWindowMessage(WM_NCLBUTTONDOWN, () => activate(entry));
    }
  }
  win.on('will-move', () => {
    if (stack.at(-1) !== entry) activate(entry);
  });
  const onShow = () => {
    if (!entry.pinned) return;
    // Electron 28 uses SWP_SHOWWINDOW for moveTop() on Windows. A focused
    // show already raised the main window. Only repeat it if focus or the
    // topmost flag changes while the native window order settles.
    const alreadyRaised = process.platform === 'win32' && name === 'main' &&
      win.isFocused() && win.isAlwaysOnTop();
    activate(entry, alreadyRaised);
    settleOrder(alreadyRaised);
  };
  win.on('show', onShow);
  win.on('hide', () => removeFromStack(entry));
  win.on('minimize', () => removeFromStack(entry));
  win.on('restore', () => {
    keepWindowReachable(win);
    onShow();
  });
  win.once('closed', () => unregisterOverlayWindow(name, win));
  if (win.isVisible()) onShow();
}

export function registerOverlayWindow(name: string, win: BrowserWindow, pinned = true, allowFocus = false) {
  win.setSkipTaskbar(true);
  win.setFullScreenable(false);
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  if (!allowFocus) win.setFocusable(false);
  win.setAlwaysOnTop(pinned, TOP_LEVEL);
  trackOverlayWindow(name, win, pinned);
}

export function updateOverlayWindowPinned(name: string, pinned: boolean) {
  const entry = windows.get(name);
  if (!entry || entry.win.isDestroyed() || entry.pinned === pinned) return;
  entry.pinned = pinned;
  entry.win.setAlwaysOnTop(pinned, TOP_LEVEL);
  if (pinned) activate(entry);
  else removeFromStack(entry);
}

export function bringToFront(name: string) {
  const entry = windows.get(name);
  if (!entry || entry.win.isDestroyed()) return;
  if (entry.win.isMinimized()) entry.win.restore();
  activate(entry);
}
