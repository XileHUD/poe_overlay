/** UTC hours since the Unix epoch. Only currency IDs and distinct hours cross IPC. */
export const HOUR_MS = 3_600_000;
export type PriceQuery = [currency: string, hours: number[]][];
export type HourlyRates = Record<number, number>;

export interface PriceResult {
  prices: Record<string, HourlyRates>;
  daily?: Record<string, HourlyRates>; // completed UTC days, estimates only
  more: boolean;
  retryAt?: number;
  offline?: boolean;
  paused?: boolean;
  unsaved?: boolean;
}

// Match whole names. "chance" is not "c" and a Greater Exalted Orb has its own rate.
const aliases = new Map<string, string>([
  ['div', 'divine'], ['divi', 'divine'], ['divines', 'divine'], ['divine-orb', 'divine'],
  ['ex', 'exalted'], ['exa', 'exalted'], ['exalt', 'exalted'], ['exalts', 'exalted'], ['exalted-orb', 'exalted'],
  ['annuls', 'annul'], ['orbs-of-annulment', 'annul'], ['regals', 'regal'],
  ['ann', 'annul'], ['annulment', 'annul'], ['orb-of-annulment', 'annul'],
  ['c', 'chaos'], ['chaos-orb', 'chaos'], ['r', 'regal'], ['reg', 'regal'], ['regal-orb', 'regal'],
  ['chrom', 'chrome'], ['chromatic-orb', 'chrome'], ['fuse', 'fusing'], ['orb-of-fusing', 'fusing'],
  ['jew', 'jewellers'], ['jewellers-orb', 'jewellers'], ['gemcutters-prism', 'gcp'],
  ['orb-of-alchemy', 'alch'], ['orb-of-alteration', 'alt'], ['orb-of-augmentation', 'aug'],
  ['orb-of-chance', 'chance'], ['orb-of-scouring', 'scour'], ['orb-of-transmutation', 'transmute'],
  ['orb-of-regret', 'regret'], ['blessed-orb', 'blessed'], ['vaal-orb', 'vaal'],
  ['mirror-of-kalandra', 'mirror'], ['cartographers-chisel', 'chisel'], ['glassblowers-bauble', 'bauble'],
  ['armourers-scrap', 'scrap'], ['blacksmiths-whetstone', 'whetstone'], ['engineers-orb', 'engineers'],
  ['portal-scroll', 'portal'], ['scroll-of-wisdom', 'wisdom'],
  ['artificers-orb', 'artificers'], ['arcanists-etcher', 'etcher']
]);

export function currencyId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const slug = raw.trim().toLowerCase().replace(/['’]/g, '').replace(/[ _]+/g, '-').replace(/-orbs$/, '-orb');
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug) || Object.hasOwn(Object.prototype, slug)) return '';
  return aliases.get(slug) ?? slug;
}
