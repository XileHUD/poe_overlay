// Exact PC trade IDs, including the different hardcore prefix used by PoE1.
export const POE1_SOFTCORE_LEAGUE = 'Covens';
export const POE1_HARDCORE_LEAGUE = 'Hardcore ' + POE1_SOFTCORE_LEAGUE;
export const POE1_TRADE_LEAGUES = [POE1_SOFTCORE_LEAGUE, POE1_HARDCORE_LEAGUE, 'Standard', 'Hardcore'];
export const POE1_ENDED_LEAGUES = ['Allflame', 'Mirage', 'Keepers of the Flame', 'Keepers', 'Phrecia 2.0', 'Phrecia', 'Mercenaries', 'Settlers']
  .flatMap(name => [name, 'Hardcore ' + name, 'HC ' + name]);

const normalize = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

export function isEndedPoe1League(value: string): boolean {
  const key = normalize(value);
  return POE1_ENDED_LEAGUES.some(league => normalize(league) === key);
}

// Only move the user's preference. An old league's trade file stays with that league.
export function resolvePoe1Preference(value: string): string | undefined {
  const key = normalize(value);
  if (isEndedPoe1League(value) || key === 'hc ' + normalize(POE1_SOFTCORE_LEAGUE)) {
    return /^(hc|hardcore) /.test(key) ? POE1_HARDCORE_LEAGUE : POE1_SOFTCORE_LEAGUE;
  }
  return POE1_TRADE_LEAGUES.find(league => normalize(league) === key);
}
