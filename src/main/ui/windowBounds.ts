import { screen, type BrowserWindow, type Rectangle } from 'electron';

// Keep the title bar and close button reachable, including on displays to the
// left or above the primary display. All coordinates are device-independent.
export function fitToWorkArea(bounds: Rectangle, area = screen.getDisplayMatching(bounds).workArea): Rectangle {
  const width = Math.min(bounds.width, area.width);
  const height = Math.min(bounds.height, area.height);
  const x = Math.max(area.x, Math.min(bounds.x, area.x + area.width - width));
  const y = Math.max(area.y, Math.min(bounds.y, area.y + area.height - height));
  return { x, y, width, height };
}

export function keepWindowReachable(win: BrowserWindow) {
  if (win.isDestroyed() || win.isMinimized() || win.isMaximized() || win.isFullScreen()) return;
  const b = win.getBounds();
  const next = fitToWorkArea(b);
  if (next.x !== b.x || next.y !== b.y || next.width !== b.width || next.height !== b.height) {
    win.setBounds(next);
  }
}

export function popoutBounds(parent: BrowserWindow | null, width: number, height: number, offset = 0): Rectangle {
  const anchor = parent && !parent.isDestroyed() ? parent.getBounds() : null;
  if (!anchor) return fitToWorkArea({ x: 120, y: 120, width, height });
  const area = screen.getDisplayMatching(anchor).workArea;
  const right = anchor.x + anchor.width + 8 + offset;
  const left = anchor.x - width - 8 - offset;
  const x = right + width <= area.x + area.width || left < area.x ? right : left;
  return fitToWorkArea({ x, y: anchor.y + offset, width, height }, area);
}

// Avoid writing settings for every pixel dragged, but keep the last move even
// when the user closes a window before the debounce timer fires.
export function rememberWindowBounds(win: BrowserWindow, save: (bounds: Rectangle) => void) {
  let pending: NodeJS.Timeout | undefined;
  const flush = () => {
    clearTimeout(pending);
    pending = undefined;
    if (!win.isDestroyed()) save(win.getNormalBounds());
  };
  const schedule = () => {
    clearTimeout(pending);
    pending = setTimeout(flush, 180);
  };
  win.on('move', schedule);
  win.on('resize', schedule);
  win.on('close', () => { if (pending) flush(); });
  win.once('closed', () => clearTimeout(pending));
}
