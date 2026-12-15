import { HOUR_MS, type PriceQuery, type PriceResult } from '../../../shared/historyPrices';
import { historyState } from './historyData';
import { historyVisible } from './historyView';

interface Sale {
  t: number;
  id: string;
  amt: number;
}

type Rates = PriceResult['prices'];

const units = {
  divine: 'D', exalted: 'Exalted', annul: 'Annul', chaos: 'Chaos'
};
export type ChartCurrency = keyof typeof units;

export function formatValue(value: number): string {
  // Retain small sales without rounding the underlying points.
  if (value > 0 && value < 0.000001) return value.toExponential(2);
  return value.toFixed(value < 0.01 ? 6 : value < 1 ? 4 : 3).replace(/(\.\d\d)0+$|(\.\d*?[1-9])0+$/, '$1$2');
}

function valid(sale: Sale, hour: number): boolean {
  return !!sale.id && sale.amt > 0 && sale.t > 0 && sale.t < (hour + 1) * HOUR_MS;
}

function requiredHour(sale: Sale, hour: number): number {
  // No published price for the open hour. Use only the immediately preceding
  // hour as a clearly marked estimate, never today's price for older sales.
  return Math.min(Math.floor(sale.t / HOUR_MS), hour - 1);
}

/** Consume the same time-ordered, filtered sales as the individual charts, before grouping. */
export function valueSales(sales: Sale[], rates: Rates, now: number, target: ChartCurrency = 'divine') {
  return buildSeries(sales, rates, now, target).chart;
}

const empty = new Float64Array(0);

interface Quote {
  hour: number;
  price: number;
  daily: number;
  queriedHour: number;
  missing?: number[];
}

const divine: Quote = { hour: 0, price: 1, daily: 0, queriedHour: NaN };

function buildSeries(sales: Sale[], rates: Rates, now: number, target: ChartCurrency, query?: PriceQuery, daily?: Rates) {
  const hour = Math.floor(now / HOUR_MS);
  const latest = new Map<string, Quote>();
  // The sale and the selected unit may need quotes for the same hour.
  // Chronological order lets both share a single lookup and query entry.
  function quote(id: string, at: number, needHourly = false): Quote {
    if (id === 'divine') return divine;
    let q = latest.get(id);
    if (!q) latest.set(id, q = { hour: NaN, price: 0, daily: 0, queriedHour: NaN });
    if (q.hour !== at) {
      q.hour = at;
      q.price = rates[id]?.[at] || 0;
      q.daily = q.price ? 0 : daily?.[id]?.[Math.floor(at / 24)] || 0;
    }
    if (!q.price && (needHourly || !q.daily) && query && q.queriedHour !== at) {
      q.queriedHour = at;
      if (!q.missing) query.push([id, q.missing = []]);
      q.missing.push(at);
    }
    return q;
  }

  const emptyTotal = () => ({ total: 0, priced: 0, estimated: 0, dailyCount: 0, openHour: false, missing: sales.length });
  const series = emptyTotal();
  // The header always stays in Divines. Accumulate its value in the same pass
  // as the chart, without allocating a second pair of point arrays.
  const header = target === 'divine' ? series : emptyTotal();
  function add(stats: typeof series, value: number, provisional: boolean, dailyEstimate: boolean) {
    if (provisional) stats.openHour = true;
    if (!(value > 0) || !Number.isFinite(value)) return false;
    stats.total += value;
    stats.priced++;
    stats.missing--;
    if (provisional || dailyEstimate) stats.estimated++;
    if (dailyEstimate) stats.dailyCount++;
    return true;
  }

  let t = empty, v = empty;
  for (let i = 0; i < sales.length; i++) {
    const sale = sales[i];
    if (!valid(sale, hour)) continue;
    const at = requiredHour(sale, hour);
    const provisional = sale.t >= hour * HOUR_MS;
    const from = quote(sale.id, at, provisional);
    const sourceRate = from.price || (provisional ? 0 : from.daily);
    if (header !== series) {
      add(header, sale.amt * sourceRate, provisional && sale.id !== 'divine', !provisional && !!from.daily);
    }
    if (sale.id === target) {
      // Already paid in this currency. No exchange quote is needed.
      if (!add(series, sale.amt, false, false)) continue;
    } else {
      const to = quote(target, at, provisional);
      const targetRate = to.price || (provisional ? 0 : to.daily);
      // Both quotes are Divines per unit at the time of this sale. Later
      // fluctuations must never revalue the sales already on the line.
      const value = sourceRate > 0 && targetRate > 0 ? sale.amt * (sourceRate / targetRate) : 0;
      if (!add(series, value, provisional, !provisional && !!(from.daily || to.daily))) continue;
    }
    if (series.priced === 1) {
      // During backfill only the newest hours may have prices.
      t = new Float64Array(sales.length - i + 2);
      v = new Float64Array(sales.length - i + 2);
      t[0] = sale.t - 60_000;
    }
    t[series.priced] = sale.t;
    v[series.priced] = series.total;
  }
  const end = series.priced ? series.priced + 2 : 0;
  if (end) {
    t[end - 1] = Math.max(now, t[series.priced]);
    v[end - 1] = series.total;
  }
  const chart = { ...series, t: t.subarray(0, end), v: v.subarray(0, end) };
  return { chart, header };
}

export type CombinedSeries = ReturnType<typeof valueSales>;
type SalesSummary = ReturnType<typeof buildSeries>['header'];

function setLabel(element: HTMLElement, text: string, title: string) {
  if (element.textContent !== text) element.textContent = text;
  if (element.title !== title) element.title = title;
}

function summary(series: SalesSummary, target: ChartCurrency, status?: PriceResult) {
  const { missing, total, estimated, dailyCount, priced } = series;
  const source = (window as any).__overlayVersionMode === 'poe1' ? 'poe.watch' : 'PoE2 Scout';
  const unit = units[target];
  const amount = (estimated ? '≈' : '') + formatValue(total) + ' ' + unit;
  const progress = !missing ? '' : status?.more ? 'Loading prices' : missing + ' unpriced';
  const note = [priced ? amount : '', progress].filter(Boolean).join(' · ');
  const details = ['Combined sales in ' + (target === 'divine' ? 'Divine Orbs' : unit) + ' at historical ' + source + ' rates.'];
  if (estimated > dailyCount) details.push((estimated - dailyCount) + ' estimated from the previous hour until the current hour closes.');
  if (dailyCount) details.push(dailyCount + ' estimated using the daily average for the sale date (UTC).');
  if (missing && !status?.more) details.push(missing + ' excluded because a sale time, amount or hourly price is unavailable.');
  if (status?.offline) details.push(source + ' is unavailable. Showing saved prices only.');
  if (status?.unsaved) details.push('Unable to save new prices on disk.');
  const text = [note, dailyCount ? dailyCount + (dailyCount === 1 ? ' daily estimate' : ' daily estimates') : '',
    estimated > dailyCount ? (estimated - dailyCount) + ' pending' : '',
    status?.offline ? 'Saved rates' : '', source].filter(Boolean).join(' · ');
  return { label: status?.more && !priced ? '…' : note, text, title: details.join('\n') };
}

function renderTotals(badge: HTMLElement, header: SalesSummary, chart: CombinedSeries, target: ChartCurrency, status?: PriceResult) {
  const hidden = !(header.priced || header.missing);
  if (badge.hidden !== hidden) badge.hidden = hidden;
  const primary = summary(header, 'divine', status);
  const { label, title } = primary;
  const value = document.getElementById('historyCombinedAmount');
  if (value && value.textContent !== label) value.textContent = label;
  badge.title = title;
  badge.setAttribute('aria-label', 'Combined sales in Divine Orbs, ' + label);
  const caption = document.getElementById('historyCombinedInfo');
  if (caption) {
    const detail = target === 'divine' ? primary : summary(chart, target, status);
    setLabel(caption, hidden ? '' : detail.text, detail.title);
  }
}

function mergeRates(target: Rates, additions: Rates): boolean {
  let changed = false;
  for (const [currency, prices] of Object.entries(additions)) {
    const saved = target[currency] ??= {};
    for (const at in prices) {
      if (saved[at] === prices[at]) continue;
      saved[at] = prices[at];
      changed = true;
    }
  }
  return changed;
}

let generation = 0;
let wake: ReturnType<typeof setTimeout> | undefined;
let resume: (() => void) | undefined;
let changeTarget: ((target: ChartCurrency) => void) | undefined;
let watching = false;
let cachedLeague = '';
let rates: Rates = {};
let daily: Rates = {};

export function stopCombined(): void {
  generation++;
  clearTimeout(wake);
  resume = undefined;
  changeTarget = undefined;
}

// Reuse the sorted, filtered sales when switching units. A switch cancels
// stale pages and keeps the in-memory and on-disk quote caches.
export function setCombinedTarget(target: ChartCurrency): void {
  changeTarget?.(target);
}

export function refreshCombined(sales: Sale[], publish: (series: CombinedSeries) => void, target: ChartCurrency = 'divine'): void {
  stopCombined();
  const badge = document.getElementById('historyCombinedTotal');
  if (!badge) return;
  const api = (window as any).electronAPI;
  const league = historyState.league;
  const key = ((window as any).__overlayVersionMode || 'poe2') + '/' + league;
  if (cachedLeague !== key) {
    cachedLeague = key;
    rates = {};
    daily = {};
  }
  if (!watching && api?.onHistoryPricesVisible) {
    watching = true;
    api.onHistoryPricesVisible(() => resume?.());
  }

  const id = generation;
  const now = Date.now();
  const hour = Math.floor(now / HOUR_MS);
  const current = () => generation === id && historyState.league === league && historyVisible();
  const restart = () => { if (current()) refreshCombined(sales, publish, target); };
  changeTarget = next => {
    if (next !== target) refreshCombined(sales, publish, next);
  };
  const query: PriceQuery = [];
  const compute = () => {
    query.length = 0;
    return buildSeries(sales, rates, now, target, query, daily);
  };
  let { chart, header } = compute();
  const show = (status?: PriceResult, changed = true) => {
    renderTotals(badge, header, chart, target, status);
    if (changed) publish(chart);
    if (status?.more) return;
    // Revisit provisional sales shortly after the UTC hour closes. No polling
    // for completed data, unsupported currencies or gaps in old leagues.
    let next = chart.openHour || header.openHour ? (hour + 1) * HOUR_MS + 5 * 60_000 : Infinity;
    if (status?.retryAt && status.retryAt < now + HOUR_MS) next = Math.min(next, status.retryAt);
    if (Number.isFinite(next)) wake = setTimeout(restart, Math.max(1000, next - Date.now()));
  };

  if (!query.length || !league || !api?.historyHourlyPrices) return show();
  show({ prices: {}, more: true });
  const read = async (online: boolean) => {
    if (!current()) return;
    if (Math.floor(Date.now() / HOUR_MS) !== hour) return restart();
    try {
      const result: PriceResult = await api.historyHourlyPrices(league, query, online);
      if (!current()) return;
      const exactChanged = mergeRates(rates, result.prices);
      const estimatesChanged = result.daily && mergeRates(daily, result.daily);
      const changed = exactChanged || !!estimatesChanged;
      // Discovery and backoff can return no new prices. Keep the existing
      // chart then, and only send unresolved hours on the next page.
      if (changed) ({ chart, header } = compute());
      show(result, changed);
      if (result.paused) {
        resume = restart;
      } else if (result.more) {
        const delay = Math.max(150, (result.retryAt || 0) - Date.now());
        wake = setTimeout(() => void read(true), delay);
      }
    } catch {
      if (current()) show({ prices: {}, more: false, offline: true }, false);
    }
  };
  // Publish cached totals immediately, but let rapid filter changes cancel stale reads.
  wake = setTimeout(() => void read(false), 50);
}
