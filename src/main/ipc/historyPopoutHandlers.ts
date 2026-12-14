import { BrowserWindow, ipcMain, screen } from 'electron';
import * as path from 'path';
import { buildHistoryPopoutHtml } from '../popouts/historyPopoutTemplate';

export interface HistoryPopoutDeps {
  overlayWindow: () => BrowserWindow | null;
  historyPopoutWindowRef: { current: BrowserWindow | null };
}

export function registerHistoryPopoutIpc(deps: HistoryPopoutDeps) {
  const { historyPopoutWindowRef, overlayWindow } = deps;
  let loadingWin: BrowserWindow | null = null;
  let pendingPayload: any = null;

  const isWindowUsable = (win: BrowserWindow | null | undefined): win is BrowserWindow => {
    if (!win || win.isDestroyed()) return false;
    const wc: any = win.webContents;
    if (!wc) return false;
    if (typeof wc.isDestroyed === 'function' && wc.isDestroyed()) return false;
    return true;
  };

  const deliverToPopout = (win: BrowserWindow, payload: any): boolean => {
    if (!isWindowUsable(win)) return false;
    if (loadingWin === win) {
      pendingPayload = payload || {};
      return true;
    }
    win.webContents.send('update-history-popout', payload);
    return true;
  };

  const notifyOverlayPopoutClosed = () => {
    const ov = overlayWindow();
    if (isWindowUsable(ov)) {
      try {
        ov.webContents.send('update-history-popout', { closed: true });
      } catch {}
    }
  };

  try { ipcMain.removeHandler('open-history-popout'); } catch {}
  ipcMain.handle('open-history-popout', async (_e, payload: any) => {
    try {
      const existing = historyPopoutWindowRef.current;
      if (isWindowUsable(existing)) {
        existing.focus();
        deliverToPopout(existing, payload);
        return { ok: true, exists: true };
      }
      const html = buildHistoryPopoutHtml();
      const dataUrl = 'data:text/html;base64,' + Buffer.from(html, 'utf8').toString('base64');

      // Anchor relative to overlay
      let baseX = 120, baseY = 120;
      try {
        const ov = overlayWindow();
        if (ov && !ov.isDestroyed()) {
          const b = ov.getBounds();
          baseX = b.x + b.width + 8;
          baseY = b.y;
          const disp = screen.getPrimaryDisplay();
          const sw = disp.workArea.width || disp.workAreaSize.width;
          const sh = disp.workArea.height || disp.workAreaSize.height;
          if (baseX + 380 > sw) baseX = Math.max(12, b.x - 380 - 8);
          if (baseY + 600 > sh) baseY = Math.max(20, sh - 620);
        }
      } catch {}

      const win = new BrowserWindow({
        width: 380,
        height: 600,
        x: baseX,
        y: baseY,
        frame: false,
        alwaysOnTop: true,
        skipTaskbar: false,
        resizable: true,
        transparent: true,
        backgroundColor: '#00000000',
        show: true,
        webPreferences: { contextIsolation: true, nodeIntegration: false, preload: path.join(__dirname, '../preload.js') }
      });
      loadingWin = win;
      pendingPayload = payload || {};
      win.webContents.on('did-fail-load', (_e2, code, desc) => {
        console.warn('[History] Popout failed to load', code, desc);
        if (loadingWin === win) {
          loadingWin = null;
          pendingPayload = null;
        }
      });
      win.on('closed', () => {
        if (historyPopoutWindowRef.current === win) {
          historyPopoutWindowRef.current = null;
          notifyOverlayPopoutClosed();
        }
        if (loadingWin === win) {
          loadingWin = null;
          pendingPayload = null;
        }
      });
      historyPopoutWindowRef.current = win;

      win.webContents.once('did-finish-load', () => {
        try {
          if (loadingWin !== win) return;
          const initialPayload = pendingPayload;
          loadingWin = null;
          pendingPayload = null;
          if (!isWindowUsable(win) || initialPayload == null) return;
          win.webContents.send('update-history-popout', initialPayload);
        } catch (err: any) {
          console.warn('[History] Failed to update popout', err);
        }
      });

      void win.loadURL(dataUrl);
      return { ok: true, exists: false };
    } catch (e: any) {
      return { ok: false, error: e?.message || 'failed' };
    }
  });

  try { ipcMain.removeHandler('refresh-history-popout'); } catch {}
  ipcMain.handle('refresh-history-popout', async () => {
    const ov = overlayWindow();
    if (isWindowUsable(ov)) {
      ov.webContents.send('request-history-popout-refresh');
    }
    return { ok: true };
  });

  try { ipcMain.removeHandler('send-history-to-popout'); } catch {}
  ipcMain.handle('send-history-to-popout', async (_e, payload: any) => {
    const win = historyPopoutWindowRef.current;
    if (!isWindowUsable(win)) {
      if (win) historyPopoutWindowRef.current = null;
      return { ok: true, open: false };
    }
    deliverToPopout(win, payload);
    return { ok: true, open: true };
  });
}
