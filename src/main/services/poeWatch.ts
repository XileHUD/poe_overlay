import { HOUR_MS, currencyId, type HourlyRates } from '../../shared/historyPrices.js';

// PoE1's trade API uses short identifiers for some names in poe.watch.
const tradeIds = new Map<string, string>([
  ['blessing-of-chayula', 'blessing-chayula'], ['blessing-of-esh', 'blessing-esh'],
  ['blessing-of-tul', 'blessing-tul'], ['blessing-of-uul-netol', 'blessing-uul-netol'],
  ['blessing-of-xoph', 'blessing-xoph'], ['crystallised-rancour', 'sandswept-lifeforce'],
  ['dedication-to-the-goddess', 'offer-dedication'], ['eternal-orb', 'eternal'],
  ['fragment-of-the-chimera', 'chimer'], ['fragment-of-the-hydra', 'hydra'],
  ['fragment-of-the-minotaur', 'minot'], ['fragment-of-the-phoenix', 'phoenix'],
  ['gift-to-the-goddess', 'offer-gift'], ['journey-tattoo-of-makanui', 'journey-tattoo-of-the-makanui'],
  ['key-to-the-crucible', 'shaper-set'], ['offering-to-the-goddess', 'offer'],
  ['orb-of-dominance', 'mavens-orb'], ['primal-crystallised-lifeforce', 'primal-lifeforce'],
  ['refracting-fog', 'cluster-fog'], ['sacred-crystallised-lifeforce', 'sacred-lifeforce'],
  ['tribute-to-the-goddess', 'offer-tribute'], ['vivid-crystallised-lifeforce', 'vivid-lifeforce'],
  ['volatile-vaal-orb', 'tainted-divine-orb'], ['wild-crystallised-lifeforce', 'wild-lifeforce']
]);

interface Quote {
  timestamp: number;
  lastTradeAt: number;
  value: number;
  volume: number;
  history7D?: { date: string; volume: number; meanPrice: number }[];
}

interface Item {
  id: number;
  name: string;
  chaos?: Quote;
  divine?: Quote;
}

function prices(quote: Quote | undefined, currentHour: number) {
  const hourly: HourlyRates = {}, daily: HourlyRates = {};
  if (quote) {
    const hour = quote.timestamp / 3600;
    if (Number.isSafeInteger(hour) && hour > 0 && hour < currentHour && quote.timestamp === quote.lastTradeAt
        && quote.volume > 0 && Number.isFinite(quote.value) && quote.value > 0) {
      hourly[hour] = quote.value;
    }
    for (const row of quote.history7D ?? []) {
      const day = Date.parse(row.date) / (24 * HOUR_MS);
      if (Number.isSafeInteger(day) && day > 0 && day < Math.floor(currentHour / 24)
          && row.volume > 0 && Number.isFinite(row.meanPrice) && row.meanPrice > 0) {
        daily[day] = row.meanPrice;
      }
    }
  }
  return { hourly, daily };
}

// Prefer the direct pair. A cross rate only makes sense if both sides traded
// in the same UTC hour (or on the same day for a daily estimate).
function viaChaos(direct: HourlyRates, chaos: HourlyRates, perDivine: HourlyRates): HourlyRates {
  for (const key in chaos) {
    if (perDivine[key] > 0) direct[key] ??= chaos[key] / perDivine[key];
  }
  return direct;
}

/** The documented exchange snapshot supplies one timestamp per pair plus
 * seven daily means. Do not use its smoothed or stash-listing price fields. */
export function watchSnapshot(items: Item[], currentHour: number) {
  if (!Array.isArray(items) || !items.length) throw Error('Missing currency exchange');
  const divine = items.find(item => item.name === 'Divine Orb');
  if (!divine?.chaos) throw Error('Missing Divine pair');
  const perDivine = prices(divine.chaos, currentHour);
  const invert = (rates: HourlyRates) => Object.fromEntries(Object.entries(rates).map(([k, v]) => [k, 1 / v]));
  // Chaos is the reference asset. Its own row is absent from the feed.
  const result = [{ id: -1, keys: ['chaos'], hourly: invert(perDivine.hourly), daily: invert(perDivine.daily) }];
  for (const item of items) {
    const key = currencyId(item.name);
    if (!key || key === 'divine' || key === 'chaos' || !Number.isSafeInteger(item.id) || item.id <= 0) continue;
    const direct = prices(item.divine, currentHour);
    const chaos = prices(item.chaos, currentHour);
    const alias = tradeIds.get(key);
    result.push({
      id: item.id, keys: alias ? [key, alias] : [key],
      hourly: viaChaos(direct.hourly, chaos.hourly, perDivine.hourly),
      daily: viaChaos(direct.daily, chaos.daily, perDivine.daily)
    });
  }
  return result;
}
