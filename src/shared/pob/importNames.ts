import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';

// Only needed on imports which lack display names. Retain the lookup, not the
// full catalog. Both the development data and packaged Brotli files are valid.
function readGroups(file: 'Gems' | 'Uniques'): Record<string, {name: string; typeLine?: string}[]> {
  const base = join('data', 'poe2', 'Rise of the Abyssal', file + '.json');
  for (const root of [process.resourcesPath, join(__dirname, '../../..')]) {
    if (!root) continue;
    const path = join(root, base);
    if (!existsSync(path) && !existsSync(path + '.br')) continue;
    try {
      const json = existsSync(path) ? readFileSync(path) : brotliDecompressSync(readFileSync(path + '.br'));
      return JSON.parse(json.toString('utf8'))[file.toLowerCase()] ?? {};
    } catch (error) {
      console.warn('Could not read item names for build import', file, error);
    }
  }
  return {};
}

let uniqueBases: Map<string, string> | undefined;
export function uniqueBase(name: string): string | undefined {
  if (!uniqueBases) {
    uniqueBases = new Map();
    for (const items of Object.values(readGroups('Uniques'))) {
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        if (item?.typeLine && item.name) uniqueBases.set(item.name.toLowerCase(), item.typeLine);
      }
    }
  }
  return uniqueBases.get(name.toLowerCase());
}

const gemKey = (name: string) => name.replace(/[\s'-]/g, '').toLowerCase();
const tiers: Record<string, string> = { One: 'I', Two: 'II', Three: 'III', Four: 'IV', Five: 'V' };
let gems: { skill: Map<string, string>; support: Map<string, string> } | undefined;

function poe2GemName(stem: string, support: boolean): string | undefined {
  if (!gems) {
    gems = { skill: new Map(), support: new Map() };
    for (const [group, entries] of Object.entries(readGroups('Gems'))) {
      if (!Array.isArray(entries)) continue;
      const index = group === 'support' || group === 'lineage' ? gems.support : gems.skill;
      for (const gem of entries) if (gem?.name) index.set(gemKey(gem.name), gem.name);
    }
  }
  const names = support ? gems.support : gems.skill;
  const tier = stem.match(/^(.+?)(One|Two|Three|Four|Five)$/);
  const key = gemKey(tier ? tier[1] : stem);
  return tier ? names.get(key + tiers[tier[2]].toLowerCase()) ?? names.get(key)
    : names.get(key) ?? names.get(key + 'i');
}

interface GemName { name: string; isSupport: boolean }

export function importGemName(id: string, poe2: boolean): GemName | undefined {
  if (!id.startsWith('Metadata/Items/Gems/')) return;
  if (!poe2) {
    // Shared with the leveling guide's quest matcher through Node's module cache.
    const gems = require('../../data/leveling-data/gems.json') as Record<string, {name: string; is_support?: boolean}>;
    if (gems[id]?.name) return {name: gems[id].name, isSupport: !!gems[id].is_support};
  }
  const match = id.match(/\/(Skill|Support)Gem([^/]+)$/);
  const isSupport = match?.[1] === 'Support';
  const name = match && poe2 ? poe2GemName(match[2], isSupport) : undefined;
  // Do not guess a different skill or show a raw metadata path for newer gems.
  const fallback = match?.[2].replace(/_/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  return { name: name || fallback || 'Unknown Gem', isSupport };
}
