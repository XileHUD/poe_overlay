import { normalizeCurrency } from '../utils';
import { canonicalTs, type HistoryEntryRaw, type HistoryState as Store } from './historyData';
import { cleanItemText, formatCurrencyLabel, modifierGroups, resolveItemRarity } from './historyFormat';
import { nextAllowedRefreshAt } from './historyRateLimit';

export type HistoryState = Pick<Store, 'items' | 'lastRefreshAt' | 'rateLimitUntil' | 'globalMinInterval' | 'remoteLastFetchAt'>;

let open = false;
let listening = false;
let generation = 0;
let sent = 0;

function markOpen(): number {
  if (!listening) {
    (window as any).electronAPI.onUpdateHistoryPopout(({ closed }: { closed?: boolean }) => {
      if (closed) {
        generation++;
        open = false;
      }
    });
    listening = true;
  }
  open = true;
  return ++generation;
}

// A trade can include large API fields (socket info, images, extended stats).
// Only send the fields actually displayed in the popout's rows and detail panel.
function popoutItem(entry: HistoryEntryRaw) {
  const item = entry.item ?? entry.data?.item;
  const currency = entry.price?.currency || entry.currency;
  return {
    ts: canonicalTs(entry),
    amount: entry.price?.amount ?? entry.amount,
    currency: normalizeCurrency(currency),
    currencyLabel: formatCurrencyLabel(currency),
    item: item && {
      name: cleanItemText(item.name),
      typeLine: cleanItemText(item.typeLine),
      baseType: cleanItemText(item.baseType),
      rarityToken: resolveItemRarity(item).token,
      ilvl: item.ilvl ?? item.itemLevel,
      ...modifierGroups(item)
    }
  };
}

function payload(state: HistoryState) {
  return {
    items: state.items.map(popoutItem),
    lastRefreshAt: state.lastRefreshAt,
    nextRefreshAt: nextAllowedRefreshAt(state)
  };
}

export async function openHistoryPopout(state: HistoryState): Promise<void> {
  const version = markOpen();
  try {
    const result = await (window as any).electronAPI.openHistoryPopout(payload(state));
    if (result?.ok === false && version === generation) open = false;
  } catch (error) {
    if (version === generation) open = false;
    console.error('Failed to open history popout:', error);
  }
}

export async function handlePopoutRefreshRequest(
  state: HistoryState,
  refresh: () => Promise<boolean | void>,
  send: () => void
): Promise<void> {
  // An existing popout can also request a refresh after the overlay reloads.
  const version = markOpen();
  const before = sent;
  try {
    if (Date.now() >= nextAllowedRefreshAt(state)) await refresh();
    // A successful refresh normally sends the updated results itself.
    if (version === generation && sent === before) send();
  } catch (error) {
    console.error('Failed to refresh history popout:', error);
  }
}

export async function sendHistoryToPopout(state: HistoryState): Promise<void> {
  if (!open) return;
  const version = generation;
  try {
    sent++;
    const result = await (window as any).electronAPI.sendHistoryToPopout(payload(state));
    if (result?.open === false && version === generation) open = false;
  } catch (error) {
    console.error('Failed to update history popout:', error);
  }
}
