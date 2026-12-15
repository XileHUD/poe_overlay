import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { currencyId, HOUR_MS, type HourlyRates, type PriceQuery, type PriceResult } from '../../shared/historyPrices.js';
import { watchSnapshot } from './poeWatch.js';
import type { OverlayVersion } from '../../types/overlayVersion.js';

// A separate book for each price source and league. All quotes are in Divines.
interface PriceBook {
  catalogHour: number;
  unavailableUntil?: number;
  ids: Record<string, number>;
  rates: Record<number, HourlyRates>;
  daily?: Record<number, HourlyRates>;
  missingIds: Record<string, number>;
  gaps: Record<number, HourlyRates>;
  floors: Record<number, { hour: number; until: number }>;
}

interface Cache {
  books: Record<string, PriceBook>;
  blockedUntil: number;
}

interface PriceLog { Time: string; Price: number }
interface Currency { ItemId: number; ApiId: string; Text: string; PriceLogs?: PriceLog[] }
interface HistoryPage { PriceHistory: PriceLog[]; HasMore: boolean }

const CATALOG_HOURS = 7; // the eighth slot is normally the current, unpublished hour
const PAGE_HOURS = 30 * 24;
const WEEK = 7 * 24 * HOUR_MS;
const FETCH_INTERVAL = 1500;

function newBook(): PriceBook {
  return { catalogHour: 0, ids: {}, rates: {}, missingIds: {}, gaps: {}, floors: {} };
}

function addRates(book: PriceBook, id: number, logs: PriceLog[], nowHour: number): void {
  const rates = book.rates[id] ??= {};
  for (const log of logs) {
    if (!log || !Number.isFinite(log.Price) || log.Price <= 0) continue;
    const hour = Math.floor(Date.parse(log.Time) / HOUR_MS);
    if (!(hour > 0 && hour < nowHour)) continue;
    // Never overwrite a settled price with a later quote or round it for display.
    rates[hour] ??= log.Price;
    if (book.gaps[id]) delete book.gaps[id][hour];
  }
}

function indexCurrency(book: PriceBook, item: Currency): void {
  if (!Number.isSafeInteger(item?.ItemId) || item.ItemId <= 0 || !currencyId(item.ApiId)) return;
  for (const key of [currencyId(item.ApiId), currencyId(item.Text)]) {
    if (key) book.ids[key] = item.ItemId;
  }
}

// Cache gaps too, so filtering back to a quiet hour doesn't repeatedly query it.
function markGaps(book: PriceBook, id: number, hours: number[], now: number): void {
  const gaps = book.gaps[id] ??= {};
  const current = Math.floor(now / HOUR_MS);
  for (const hour of hours) {
    if (book.rates[id]?.[hour]) continue;
    gaps[hour] = now + (hour >= current - 2 ? HOUR_MS / 2 : WEEK);
  }
}

type Request =
  | { kind: 'watch' }
  | { kind: 'catalog' }
  | { kind: 'currency'; key: string }
  | { kind: 'history'; id: number; end: number; count: number };

function lookup(book: PriceBook, query: PriceQuery, now: number, watch: boolean) {
  const current = Math.floor(now / HOUR_MS);
  const prices: PriceResult['prices'] = {};
  const daily: PriceResult['daily'] = {};
  let request: Request | undefined;
  let retryAt: number | undefined;
  for (const [key, hours] of query) {
    const id = book.ids[key];
    const result = prices[key] ??= {};
    const missing: number[] = [];
    for (const hour of hours) {
      const rate = book.rates[id]?.[hour];
      if (Number.isFinite(rate) && rate > 0) result[hour] = rate;
      else if (watch) {
        // Only a rolling week is available. A missing older day cannot be
        // backfilled by fetching the latest snapshot again.
        const day = Math.floor(hour / 24);
        const estimate = book.daily?.[id]?.[day];
        if (estimate && Number.isFinite(estimate) && estimate > 0) {
          (daily[key] ??= {})[day] = estimate;
        } else if (book.catalogHour < current && day >= Math.floor(current / 24) - 7) {
          request = { kind: 'watch' };
        }
      } else {
        const floor = book.floors[id];
        const retry = floor && hour < floor.hour ? floor.until : id ? book.gaps[id]?.[hour] : book.missingIds[key];
        if (retry > now) retryAt = Math.min(retryAt ?? Infinity, retry);
        else missing.push(hour);
      }
    }
    if (!missing.length || request?.kind === 'catalog') continue;

    const end = missing.reduce((a, b) => Math.max(a, b)) + 1;
    // One bulk call gives IDs and the latest hours for every ordinary currency.
    if (!book.catalogHour || (end > current - CATALOG_HOURS && book.catalogHour < current)) {
      request = { kind: 'catalog' };
    } else if (!request) {
      if (!id) request = { kind: 'currency', key };
      else {
        const start = Math.max(end - PAGE_HOURS, missing.reduce((a, b) => Math.min(a, b)));
        request = { kind: 'history', id, end, count: end - start };
      }
    }
  }
  return { prices, daily: watch ? daily : undefined, request, retryAt };
}

/**
 * Disk first. One IPC turn can fetch at most one page, so cached totals appear
 * immediately and leaving the view stops a long backfill. Serialize across all
 * leagues and check coverage again when each caller reaches the front.
 */
export class HistoryPrices {
  private readonly file: string;
  private data?: Cache;
  private tail = Promise.resolve();
  private nextRequestAt = 0;
  private retrySaveAt = 0;

  constructor(dir: string, private readonly get: (url: string) => Promise<Response>) {
    this.file = join(dir, 'merchant-prices-v1.json');
  }

  read(game: OverlayVersion, league: string, query: PriceQuery, online: boolean): Promise<PriceResult> {
    const work = this.tail.then(() => this.run(game, league, query, online));
    this.tail = work.then(() => {}, () => {});
    return work;
  }

  private async load(): Promise<Cache> {
    if (this.data) return this.data;
    try {
      const data = JSON.parse(await fs.readFile(this.file, 'utf8'));
      if (data?.books && typeof data.books === 'object' && !Array.isArray(data.books) && Number.isFinite(data.blockedUntil)) {
        for (const [key, entry] of Object.entries(data.books)) {
          const book = entry as PriceBook;
          if (!Number.isInteger(book?.catalogHour) || ![book.ids, book.rates, book.gaps, book.missingIds, book.floors]
            .every(v => v && typeof v === 'object' && !Array.isArray(v))) delete data.books[key];
        }
        return this.data = data;
      }
    } catch { /* First run or interrupted write. No quotes are better than stale totals. */ }
    return this.data = { books: {}, blockedUntil: 0 };
  }

  private async save(data: Cache): Promise<void> {
    const tmp = this.file + '.tmp';
    try {
      await fs.writeFile(tmp, JSON.stringify(data), 'utf8');
      await fs.rename(tmp, this.file);
      this.retrySaveAt = 0;
    } catch {
      this.retrySaveAt = Date.now() + 60_000;
      console.warn('[History] Could not save historical prices locally');
    }
  }

  private async run(game: OverlayVersion, league: string, query: PriceQuery, online: boolean): Promise<PriceResult> {
    const watch = game === 'poe1';
    const current = Math.floor(Date.now() / HOUR_MS);
    if (!league || !Array.isArray(query)) return { prices: {}, more: false };
    const wanted: PriceQuery = [];
    for (const [key, hours] of query) {
      if (!key || currencyId(key) !== key || key === 'divine' || !Array.isArray(hours)) continue;
      const closed = hours.filter(h => Number.isSafeInteger(h) && h > 0 && h < current);
      if (closed.length) wanted.push([key, closed]);
    }
    if (!wanted.length) return { prices: {}, more: false };

    const cache = await this.load();
    const name = (watch ? 'watch/' : 'scout/') + league;
    const book = cache.books[name] ??= newBook();
    const blockedUntil = () => Math.max(cache.blockedUntil, book.unavailableUntil ?? 0);
    let view = lookup(book, wanted, Date.now(), watch);
    if (online && view.request && Date.now() >= Math.max(blockedUntil(), this.nextRequestAt)) {
      this.nextRequestAt = Date.now() + FETCH_INTERVAL;
      try {
        await this.fetchPage(league, view.request, book);
      } catch {
        // No immediate retry on a timeout, offline launch or malformed response.
        cache.blockedUntil = Math.max(cache.blockedUntil, Date.now() + HOUR_MS / 4);
      }
      await this.save(cache);
      view = lookup(book, wanted, Date.now(), watch);
    } else if (this.retrySaveAt && Date.now() >= this.retrySaveAt) {
      await this.save(cache);
    }
    const offline = !!view.request && blockedUntil() > Date.now();
    const retryAt = view.request ? Math.max(this.nextRequestAt, blockedUntil()) : view.retryAt;
    return { prices: view.prices, daily: view.daily, more: !!view.request && !offline, retryAt, offline, unsaved: !!this.retrySaveAt };
  }

  private async fetchPage(league: string, request: Request, book: PriceBook): Promise<void> {
    const name = encodeURIComponent(league);
    const scout = 'https://api.poe2scout.com/poe2/Leagues/' + name + '/';
    let endpoint: string;
    if (request.kind === 'watch') {
      endpoint = 'https://api.poe.watch/exchange/ratios?game=poe1&league=' + name;
    } else if (request.kind === 'catalog') {
      endpoint = scout + 'Currencies/ByCategory?category=currency&perPage=100&dataPoints=8&frequencyHours=1&referenceCurrency=divine';
    } else if (request.kind === 'currency') {
      endpoint = scout + 'Currencies/' + encodeURIComponent(request.key);
    } else {
      // Scout's endTime is exclusive. Specify it even for old leagues and sparse histories.
      const end = new Date(request.end * HOUR_MS).toISOString();
      endpoint = scout + 'Items/' + request.id + '/History?logCount=' + request.count
        + '&referenceCurrency=divine&endTime=' + encodeURIComponent(end);
    }
    const res = await this.get(endpoint);
    const now = Date.now();
    const current = Math.floor(now / HOUR_MS);
    if (res.status === 404 || res.status === 400) {
      if (request.kind === 'currency') book.missingIds[request.key] = now + WEEK;
      else if (request.kind === 'history') markGaps(book, request.id,
        Array.from({ length: request.count }, (_, i) => request.end - i - 1), now);
      else book.unavailableUntil = now + 6 * HOUR_MS;
      return;
    }
    if (!res.ok) {
      const delay = res.headers.get('retry-after');
      const until = delay && /^\d+$/.test(delay) ? now + Number(delay) * 1000 : Date.parse(delay ?? '');
      if (res.status === 429 || until > now) this.data!.blockedUntil = Math.max(now + HOUR_MS, until || 0);
      throw Error('Price source unavailable');
    }

    const json = await res.json();
    if (request.kind === 'watch') {
      const daily = book.daily ??= {};
      for (const row of watchSnapshot(json?.items, current)) {
        for (const key of row.keys) book.ids[key] = row.id;
        Object.assign(book.rates[row.id] ??= {}, row.hourly);
        Object.assign(daily[row.id] ??= {}, row.daily);
      }
      book.catalogHour = current;
    } else if (request.kind === 'catalog') {
      if (!Array.isArray(json?.Items) || !json.Items.length) throw Error('Missing currency list');
      for (const item of json.Items as Currency[]) {
        indexCurrency(book, item);
        if (!book.ids[currencyId(item?.ApiId)] || !Array.isArray(item.PriceLogs)) continue;
        addRates(book, item.ItemId, item.PriceLogs, current);
        const recent = Array.from({ length: CATALOG_HOURS }, (_, i) => current - i - 1);
        markGaps(book, item.ItemId, recent, now);
      }
      book.catalogHour = current;
    } else if (request.kind === 'currency') {
      // Discovery only. This endpoint's PriceLogs are denominated in the game's base currency.
      if (currencyId(json?.ApiId) === request.key || currencyId(json?.Text) === request.key) indexCurrency(book, json);
      if (!book.ids[request.key]) book.missingIds[request.key] = now + WEEK;
    } else {
      const page = json as HistoryPage;
      if (!Array.isArray(page?.PriceHistory)) throw Error('Missing price history');
      addRates(book, request.id, page.PriceHistory, current);
      // HasMore=false also covers older pages, including leagues with no
      // exchange data. Remember the boundary instead of paging into empty years.
      let first = request.end;
      for (const log of page.PriceHistory) {
        const hour = Math.floor(Date.parse(log?.Time) / HOUR_MS);
        if (hour > 0 && hour < first) first = hour;
      }
      if (page.HasMore === false) {
        book.floors[request.id] = { hour: Math.min(first, current - 2), until: now + WEEK };
      }
      // A capped page can be shorter than requested. Leave the older hours
      // available for another page, and let a late publication fill recent gaps.
      let start = request.end - request.count;
      if (page.HasMore === false) start = Math.max(start, book.floors[request.id].hour);
      else if (first < request.end && page.PriceHistory.length < request.count) start = Math.max(start, first);
      const covered = Array.from({ length: request.end - start }, (_, i) => start + i);
      markGaps(book, request.id, covered, now);
    }
  }
}
