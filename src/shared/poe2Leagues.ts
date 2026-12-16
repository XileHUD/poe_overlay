// Exact IDs from https://www.pathofexile.com/api/trade2/data/leagues.
// Settings, the picker, filenames and the request URL must agree on these.
export const POE2_SOFTCORE_LEAGUE = 'Conquerors of Wraeclast';
export const POE2_HARDCORE_LEAGUE = `HC ${POE2_SOFTCORE_LEAGUE}`;
export const POE2_STANDARD_LEAGUE = 'Standard';
export const POE2_LEGACY_HARDCORE_LEAGUE = 'Hardcore';

export const POE2_TRADE_LEAGUES = [
  POE2_SOFTCORE_LEAGUE,
  POE2_HARDCORE_LEAGUE,
  POE2_STANDARD_LEAGUE,
  POE2_LEGACY_HARDCORE_LEAGUE
];

export const POE2_ENDED_LEAGUES = [
  'Forbidden Rites', 'Runes of Aldur', 'Fate of the Vaal', 'Legacy of the Vaal',
  'Rise of the Abyssal', 'Dawn of the Hunt', 'Early Access'
].flatMap(name => [name, `HC ${name}`, `Hardcore ${name}`]);

function normalize(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function isEndedPoe2League(value: string): boolean {
  const key = normalize(value);
  return POE2_ENDED_LEAGUES.some(name => name.toLowerCase() === key);
}

// Only migrate preferences. Never rename or merge an earlier league's trade data.
export function resolvePoe2Preference(value: string): string | undefined {
  const key = normalize(value);
  if (isEndedPoe2League(key)) {
    return /^(hc|hardcore) /.test(key) ? POE2_HARDCORE_LEAGUE : POE2_SOFTCORE_LEAGUE;
  }
  if (key === `hardcore ${POE2_SOFTCORE_LEAGUE.toLowerCase()}`) return POE2_HARDCORE_LEAGUE;
  return POE2_TRADE_LEAGUES.find(name => name.toLowerCase() === key);
}
