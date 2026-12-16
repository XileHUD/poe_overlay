/**
 * Session and login management for merchant history
 */

import { autoRefreshManager } from './autoRefresh';

export interface SessionState {
  loggedIn: boolean;
  cookiePresent: boolean;
  accountName?: string | null;
}

type LoggedOutReason = 'expired' | 'missing';

function showLoggedOutMessaging(reason: LoggedOutReason): void {
  try {
    const infoBadge = document.getElementById('historyInfoBadge') as HTMLElement | null;
    const histList = document.getElementById('historyList') as HTMLElement | null;
    const historyState = (window as any).OverlayHistory?.historyState;
    const hasEntries = Array.isArray(historyState?.store?.entries) && historyState.store.entries.length > 0;

    const infoMessage = reason === 'expired'
      ? 'Session expired • Please login again'
      : 'Not logged in';
    const listMessage = reason === 'expired'
      ? 'Your session has expired. Please log in again to pathofexile.com.'
      : 'Please log in to pathofexile.com to view history.';

    if (!hasEntries && histList) {
      histList.innerHTML = `<div class="no-mods" style="padding:8px;">${listMessage}</div>`;
    }

    if (infoBadge) {
      infoBadge.textContent = infoMessage;
      infoBadge.style.display = '';
      window.setTimeout(() => {
        if (infoBadge.textContent === infoMessage) {
          infoBadge.style.display = 'none';
        }
      }, 6000);
    }
  } catch (err) {
    console.warn('[Session] Failed to show logged-out messaging', err);
  }
}

// A login window can outlive both a local status check and a history fetch.
// Discard their results if the user has since opened a different sign-in.
let loginGeneration = 0;
let loginOpen = false;
let statusCheck = 0;
let rejected = false;

export function currentLogin(): number | null {
  return loginOpen ? null : loginGeneration;
}

function renderSession(loggedIn: boolean, expired = false): void {
  const btn = document.getElementById('poeLoginBtn') as HTMLButtonElement | null;
  if (!btn) return;
  btn.disabled = false;
  btn.textContent = loggedIn ? 'Logout' : 'Login';
  btn.title = loggedIn ? 'Logout of pathofexile.com' : 'Login to pathofexile.com';
  btn.classList.toggle('login-state', !loggedIn);
  btn.classList.toggle('logout-state', loggedIn);

  if (!loggedIn) {
    autoRefreshManager.stopAutoRefresh();
    showLoggedOutMessaging(expired ? 'expired' : 'missing');
    return;
  }
  const badge = document.getElementById('historyInfoBadge');
  if (badge && /^(Not logged in|Session expired)/.test(badge.textContent || '')) {
    badge.style.display = 'none';
    badge.textContent = '';
  }
}

// A successful history response or a 401 takes precedence over cookie presence.
export function setHistoryAccess(allowed: boolean): void {
  ++statusCheck;
  rejected = !allowed;
  renderSession(allowed, rejected);
}

export async function updateSessionUI(): Promise<boolean> {
  if (loginOpen) return false;
  const check = statusCheck;
  try {
    const session: SessionState = await (window as any).electronAPI.poeGetSession();
    if (check !== statusCheck) return false;
    if (!session.cookiePresent) rejected = false;
    const loggedIn = session.loggedIn && !rejected;
    renderSession(loggedIn, rejected);
    return loggedIn;
  } catch {
    // An IPC failure tells us nothing about whether the account expired.
    return false;
  }
}

export function attachLoginButtonLogic(onLoginSuccess: () => void): void {
  const btn = document.getElementById('poeLoginBtn') as HTMLButtonElement | null;
  if (!btn || (btn as any)._loginWired) return;
  (btn as any)._loginWired = true;

  btn.addEventListener('click', async () => {
    if (btn.disabled || loginOpen) return;
    loginOpen = true;
    ++loginGeneration;
    ++statusCheck;
    autoRefreshManager.stopAutoRefresh();
    btn.disabled = true;
    btn.textContent = 'Opening…';

    try {
      const result = await (window as any).electronAPI.poeLogin();
      loginOpen = false;
      rejected = false;
      renderSession(!!result?.loggedIn);
      if (result?.loggedIn) onLoginSuccess();
    } catch {
      loginOpen = false;
      btn.disabled = false;
      btn.textContent = btn.classList.contains('logout-state') ? 'Logout' : 'Login';
      await updateSessionUI();
    }
  });
}
