import { withoutFiringVerbs } from "../../../shared/effectText";
import { catalogHelp } from "../../../shared/catalogError";
import { highlightNumbers, getImagePath, ensurePanel, setupItemsPanelUI, escapeHtml } from '../../shared/itemUtils';
import { fillCardGrids, type CardGrid } from '../../../shared/cardGrid';
import { bindImageFallback } from '../../../crafting/utils/imageFallback';
import { TRANSPARENT_PLACEHOLDER } from '../../../crafting/utils/imagePlaceholder';

type RawBaseItem = {
  name: string;
  properties?: Record<string, number | string>;
  implicitMods?: string[];
  modifierSlug?: string;
  imageLocal?: string;
  image?: string;
};

type RawBaseGroups = Record<string, RawBaseItem[]>;

type SortKey =
  | 'default'
  | 'armour'
  | 'evasion'
  | 'energyShield'
  | 'ward'
  | 'block'
  | 'critChance'
  | 'attackSpeed'
  | 'physicalDamage';

interface PreparedBase {
  name: string;
  category: string;
  implicitMods: string[];
  buffLines: string[];
  imageLocal?: string;
  image?: string;
  propertyLines: string[];
  statMap: Record<string, number>;
  slugCandidates: string[];
  tags: string[];
  tagSet: Set<string>;
  searchText: string;
}

const CATEGORY_SLUG_MAP: Record<string, string[]> = {
  Amulets: ['Amulets'],
  Belts: ['Belts'],
  Body_Armours: [
    'Body_Armours_str',
    'Body_Armours_dex',
    'Body_Armours_int',
    'Body_Armours_str_dex',
    'Body_Armours_str_int',
    'Body_Armours_dex_int',
    'Body_Armours_str_dex_int',
    'Body_Armours'
  ],
  Boots: [
    'Boots_str',
    'Boots_dex',
    'Boots_int',
    'Boots_str_dex',
    'Boots_str_int',
    'Boots_dex_int',
    'Boots'
  ],
  Bows: ['Bows'],
  Claws: ['Claws'],
  Daggers: ['Daggers'],
  Fishing_Rods: ['Fishing_Rods'],
  Gloves: [
    'Gloves_str',
    'Gloves_dex',
    'Gloves_int',
    'Gloves_str_dex',
    'Gloves_str_int',
    'Gloves_dex_int',
    'Gloves'
  ],
  Helmets: [
    'Helmets_str',
    'Helmets_dex',
    'Helmets_int',
    'Helmets_str_dex',
    'Helmets_str_int',
    'Helmets_dex_int',
    'Helmets'
  ],
  Hybrid_Flasks: ['Hybrid_Flasks'],
  Life_Flasks: ['Life_Flasks'],
  Mana_Flasks: ['Mana_Flasks'],
  One_Hand_Axes: ['One_Hand_Axes'],
  One_Hand_Maces: ['One_Hand_Maces'],
  One_Hand_Swords: ['One_Hand_Swords'],
  Quivers: ['Quivers'],
  Rings: ['Rings'],
  Rune_Daggers: ['Rune_Daggers'],
  Sceptres: ['Sceptres'],
  Shields: [
    'Shields_str',
    'Shields_dex',
    'Shields_int',
    'Shields_str_dex',
    'Shields_str_int',
    'Shields_dex_int',
    'Shields'
  ],
  Staves: ['Staves'],
  Thrusting_One_Hand_Swords: ['Thrusting_One_Hand_Swords', 'One_Hand_Swords'],
  Two_Hand_Axes: ['Two_Hand_Axes'],
  Two_Hand_Maces: ['Two_Hand_Maces'],
  Two_Hand_Swords: ['Two_Hand_Swords'],
  Utility_Flasks: ['Utility_Flasks'],
  Wands: ['Wands'],
  Warstaves: ['Warstaves']
};

const WEAPON_CATEGORIES = new Set<string>([
  'Bows',
  'Claws',
  'Daggers',
  'One_Hand_Axes',
  'One_Hand_Maces',
  'One_Hand_Swords',
  'Rune_Daggers',
  'Sceptres',
  'Staves',
  'Thrusting_One_Hand_Swords',
  'Two_Hand_Axes',
  'Two_Hand_Maces',
  'Two_Hand_Swords',
  'Wands',
  'Warstaves'
]);

const CATEGORY_TAG_HINTS: Record<string, string[]> = {
  Boots: ['Movement'],
  Bows: ['Projectile', 'Weapon'],
  Claws: ['Attack', 'Weapon'],
  Daggers: ['Attack', 'Critical', 'Weapon'],
  Fishing_Rods: ['Utility'],
  Hybrid_Flasks: ['Flask', 'Life', 'Mana'],
  Life_Flasks: ['Flask', 'Life'],
  Mana_Flasks: ['Flask', 'Mana'],
  One_Hand_Axes: ['Attack', 'Physical', 'Weapon'],
  One_Hand_Maces: ['Attack', 'Physical', 'Weapon'],
  One_Hand_Swords: ['Attack', 'Weapon'],
  Quivers: ['Projectile'],
  Rune_Daggers: ['Spell', 'Critical', 'Weapon'],
  Sceptres: ['Spell', 'Elemental', 'Weapon'],
  Shields: ['Block'],
  Staves: ['Spell', 'Weapon'],
  Thrusting_One_Hand_Swords: ['Attack', 'Critical', 'Weapon'],
  Two_Hand_Axes: ['Attack', 'Physical', 'Weapon'],
  Two_Hand_Maces: ['Attack', 'Physical', 'Weapon'],
  Two_Hand_Swords: ['Attack', 'Weapon'],
  Utility_Flasks: ['Flask'],
  Wands: ['Weapon'],
  Warstaves: ['Attack', 'Weapon']
};

const SORT_OPTIONS: { label: string; value: SortKey }[] = [
  { label: 'Default', value: 'default' },
  { label: 'Armour', value: 'armour' },
  { label: 'Evasion', value: 'evasion' },
  { label: 'Energy Shield', value: 'energyShield' },
  { label: 'Ward', value: 'ward' },
  { label: 'Block', value: 'block' },
  { label: 'Crit Chance', value: 'critChance' },
  { label: 'Attack Speed', value: 'attackSpeed' },
  { label: 'Physical Damage', value: 'physicalDamage' }
];

const state: {
  raw: RawBaseGroups | null;
  prepared: PreparedBase[];
  availableCategories: Map<string, string> | null;
} = {
  raw: null,
  prepared: [],
  availableCategories: null
};

let searchValue = '';
let selectedCategory = 'All';
let currentSort: SortKey = 'default';
const selectedTags = new Set<string>();

export async function show(): Promise<void> {
  setupItemsPanelUI('itemsTab');
  const panel = ensurePanel();
  panel.style.display = '';
  panel.innerHTML = `<div class='no-mods'>Loading Base Items...</div>`;
  let loading = panel.firstElementChild;
  const loadCancelled = () => loading && (!loading.isConnected || panel.style.display === 'none');

  // Only reset filters if this is the first load
  const isFirstLoad = !state.raw;
  
  if (isFirstLoad) {
    searchValue = '';
    selectedCategory = 'All';
    currentSort = 'default';
    selectedTags.clear();
  }

  try {
    if (!state.raw) {
      const [response, availableCategories] = await Promise.all([
        (window as any).electronAPI.getPoe1Bases(),
        loadAvailableModifierCategories()
      ]);
      if (loadCancelled()) return;
      if (!response || response.error) {
        panel.innerHTML = `<div style='color:var(--accent-red);'>Could not load Base Items. ${catalogHelp(response?.error)}</div>`;
        return;
      }
      state.availableCategories = availableCategories;
      state.raw = response.bases || {};
      state.prepared = prepareBases(state.raw, state.availableCategories);
    } else if (!state.availableCategories || state.availableCategories.size === 0) {
      const availableCategories = await loadAvailableModifierCategories();
      if (loadCancelled()) return;
      if (availableCategories && availableCategories.size > 0) {
        state.availableCategories = availableCategories;
        state.prepared = prepareBases(state.raw, state.availableCategories);
      }
    }

    loading = null; // Rendering replaces the loading message itself.
    renderPrepared();
  } catch (err) {
    if (loadCancelled()) return;
    console.error('[PoE1 Bases] Load error:', err);
    panel.innerHTML = `<div style='color:var(--accent-red);'>Could not load Base Items. ${catalogHelp()}</div>`;
  }
}

function normalizeSlugKey(value: string): string {
  return value
    .replace(/\s+/g, '_')
    .replace(/-+/g, '_')
    .replace(/__+/g, '_')
    .trim()
    .toUpperCase();
}

function buildCategoryMap(categories: string[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const entry of categories) {
    const slug = String(entry || '').trim();
    if (!slug) continue;
    const key = normalizeSlugKey(slug);
    if (!key || key === 'ALL') continue;
    if (!map.has(key)) map.set(key, slug);
  }
  return map;
}

async function loadAvailableModifierCategories(): Promise<Map<string, string> | null> {
  try {
    const getAll = (window as any).electronAPI?.getAllCategories;
    if (typeof getAll === 'function') {
      const categories = await getAll();
      if (Array.isArray(categories)) {
        return buildCategoryMap(categories);
      }
    }
  } catch (err) {
    console.warn('[PoE1 Bases] Failed to load available modifier categories:', err);
  }

  const select = document.getElementById('categorySelect') as HTMLSelectElement | null;
  if (select?.options?.length) {
    const map = buildCategoryMap(Array.from(select.options).map((opt) => opt.value || ''));
    if (map.size > 0) return map;
  }

  return null;
}

function resolveAvailableSlugs(candidates: string[], available: Map<string, string> | null): string[] {
  if (!candidates.length) return [];
  if (!available) return candidates;
  const resolved: string[] = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const hit = available.get(normalizeSlugKey(candidate));
    if (hit && !seen.has(hit)) {
      seen.add(hit);
      resolved.push(hit);
    }
  }
  return resolved;
}

function prepareBases(
  raw: RawBaseGroups | null | undefined,
  availableCategories: Map<string, string> | null = null
): PreparedBase[] {
  const result: PreparedBase[] = [];
  if (!raw) return result;

  for (const [category, entries] of Object.entries(raw)) {
    if (!Array.isArray(entries)) continue;
    const categoryLabel = category.replace(/_/g, ' ');
    entries.forEach((item) => {
      const props = item?.properties ?? {};
      const { lines, buffLines, stats } = buildPropertySummary(props);
      const slugCandidates = resolveAvailableSlugs(getSlugCandidates(category, item, stats), availableCategories);
      const tags = deriveTags(category, item, stats, buffLines);
      const tagSet = new Set<string>(tags);
      const searchText = [
        category,
        categoryLabel,
        item.name,
        ...(Array.isArray(item.implicitMods) ? item.implicitMods : []),
        ...buffLines,
        ...lines,
        ...tags
      ]
        .filter(Boolean)
        .map((part) => String(part).toLowerCase())
        .join(' ');

      result.push({
        name: item.name,
        category,
        implicitMods: Array.isArray(item.implicitMods) ? item.implicitMods : [],
        buffLines,
        imageLocal: item.imageLocal,
        image: item.image,
        propertyLines: lines,
        statMap: stats,
        slugCandidates,
        tags,
        tagSet,
        searchText
      });
    });
  }

  return result;
}
function buildPropertySummary(input: Record<string, number | string> | undefined): {
  lines: string[];
  buffLines: string[];
  stats: Record<string, number>;
} {
  const lines: string[] = [];
  const buffLines: string[] = [];
  const stats: Record<string, number> = {};
  if (!input) return { lines, buffLines, stats };

  // Weapon stats
  if (input.physicalDamageMin != null && input.physicalDamageMax != null) {
    const min = Number(input.physicalDamageMin);
    const max = Number(input.physicalDamageMax);
    if (!Number.isNaN(min) && !Number.isNaN(max)) {
      lines.push(`Physical Damage: ${min}–${max}`);
      stats.physicalDamage = max;
    }
  }
  
  if (input.criticalStrikeChance != null) {
    const val = Number(input.criticalStrikeChance);
    if (!Number.isNaN(val)) {
      lines.push(`Critical Strike Chance: ${val}%`);
      stats.critChance = val;
    }
  }
  
  if (input.attacksPerSecond != null) {
    const val = Number(input.attacksPerSecond);
    if (!Number.isNaN(val)) {
      lines.push(`Attacks per Second: ${val}`);
      stats.attackSpeed = val;
    }
  }
  
  if (input.weaponRange != null) {
    const val = Number(input.weaponRange);
    if (!Number.isNaN(val)) {
      lines.push(`Weapon Range: ${val}`);
    }
  }

  // Defense stats - show ranges if available
  if (input.armourMin != null && input.armourMax != null) {
    lines.push(`Armour: ${input.armourMin}–${input.armourMax}`);
    stats.armour = Number(input.armour || Math.round((Number(input.armourMin) + Number(input.armourMax)) / 2));
  } else if (input.armour != null) {
    const val = Number(input.armour);
    if (!Number.isNaN(val)) {
      lines.push(`Armour: ${val}`);
      stats.armour = val;
    }
  }
  
  if (input.evasionMin != null && input.evasionMax != null) {
    lines.push(`Evasion: ${input.evasionMin}–${input.evasionMax}`);
    stats.evasion = Number(input.evasion || Math.round((Number(input.evasionMin) + Number(input.evasionMax)) / 2));
  } else if (input.evasion != null) {
    const val = Number(input.evasion);
    if (!Number.isNaN(val)) {
      lines.push(`Evasion: ${val}`);
      stats.evasion = val;
    }
  }
  
  if (input.energyShieldMin != null && input.energyShieldMax != null) {
    lines.push(`Energy Shield: ${input.energyShieldMin}–${input.energyShieldMax}`);
    stats.energyShield = Number(input.energyShield || Math.round((Number(input.energyShieldMin) + Number(input.energyShieldMax)) / 2));
  } else if (input.energyShield != null) {
    const val = Number(input.energyShield);
    if (!Number.isNaN(val)) {
      lines.push(`Energy Shield: ${val}`);
      stats.energyShield = val;
    }
  }

  if (input.wardMin != null && input.wardMax != null) {
    const min = Number(input.wardMin);
    const max = Number(input.wardMax);
    if (!Number.isNaN(min) && !Number.isNaN(max)) {
      lines.push(`Ward: ${min}–${max}`);
      const explicit = input.ward != null ? Number(input.ward) : NaN;
      stats.ward = !Number.isNaN(explicit) ? explicit : Math.round((min + max) / 2);
    }
  } else if (input.ward != null) {
    const val = Number(input.ward);
    if (!Number.isNaN(val)) {
      lines.push(`Ward: ${val}`);
      stats.ward = val;
    }
  }
  
  if (input.block != null) {
    const val = Number(input.block);
    if (!Number.isNaN(val)) {
      lines.push(`Chance to Block: ${val}%`);
      stats.block = val;
    }
  }
  
  if (input.movementSpeed != null) {
    const val = Number(input.movementSpeed);
    if (!Number.isNaN(val)) {
      lines.push(`Movement Speed: ${val >= 0 ? '+' : ''}${val}%`);
    }
  }

  // Flask stats
  if (input.lifePerUse != null) {
    const val = Number(input.lifePerUse);
    if (!Number.isNaN(val)) {
      lines.push(`Life: ${val}`);
      stats.life = val;
    }
  }
  if (input.manaPerUse != null) {
    const val = Number(input.manaPerUse);
    if (!Number.isNaN(val)) {
      lines.push(`Mana: ${val}`);
      stats.mana = val;
    }
  }
  if (input.duration != null) {
    const val = Number(input.duration);
    if (!Number.isNaN(val)) {
      lines.push(`Duration: ${val} sec`);
      stats.duration = val;
    }
  }
  if (input.chargesPerUse != null && input.chargesMax != null) {
    const perUse = Number(input.chargesPerUse);
    const max = Number(input.chargesMax);
    if (!Number.isNaN(perUse) && !Number.isNaN(max)) {
      lines.push(`Charges: ${perUse}/${max}`);
    }
  } else if (input.chargesPerUse != null) {
    const perUse = Number(input.chargesPerUse);
    if (!Number.isNaN(perUse)) {
      lines.push(`Charges/Use: ${perUse}`);
    }
  } else if (input.chargesMax != null) {
    const max = Number(input.chargesMax);
    if (!Number.isNaN(max)) {
      lines.push(`Max Charges: ${max}`);
    }
  }
  if (typeof input.buff === 'string' && input.buff.trim()) {
    input.buff
      .split(/\r?\n/)
      .map((part) => part.trim())
      .filter(Boolean)
      .forEach((line) => buffLines.push(line));
  }

  // Requirements
  if (input.levelReq != null) {
    lines.push(`Level: ${input.levelReq}`);
  }
  if (input.dropLevel != null) {
    const dropLvl = Number(input.dropLevel);
    if (!Number.isNaN(dropLvl) && dropLvl !== Number(input.levelReq)) {
      lines.push(`Drop Level: ${dropLvl}`);
    }
  }
  if (input.strReq != null) {
    lines.push(`Str: ${input.strReq}`);
  }
  if (input.dexReq != null) {
    lines.push(`Dex: ${input.dexReq}`);
  }
  if (input.intReq != null) {
    lines.push(`Int: ${input.intReq}`);
  }

  return { lines, buffLines, stats };
}

function deriveTags(
  category: string,
  base: RawBaseItem,
  stats: Record<string, number>,
  buffLines: string[] = []
): string[] {
  const tags = new Set<string>();
  (CATEGORY_TAG_HINTS[category] || []).forEach((tag) => tags.add(tag));

  const modText = [...(base.implicitMods || []), ...buffLines]
    .join(' ')
    .toLowerCase();

  if (WEAPON_CATEGORIES.has(category)) {
    tags.add('Weapon');
  } else if (
    category === 'Fishing_Rods' &&
    ((stats.physicalDamage ?? 0) > 0 || (stats.attackSpeed ?? 0) > 0 || (stats.critChance ?? 0) > 0)
  ) {
    tags.add('Weapon');
  }

  if ((category === 'One_Hand_Swords' || category === 'Two_Hand_Swords') && (stats.physicalDamage ?? 0) > 0) {
    tags.add('Physical');
  }
  if (category === 'Wands') {
    if (/\bcannot roll caster modifiers\b/.test(modText)) {
      tags.add('Attack');
    } else {
      tags.add('Spell');
    }
  }

  // Structured property stats (prevents false positives from base names, categories, or negative penalties)
  if ((stats.armour ?? 0) > 0) tags.add('Armour');
  if ((stats.evasion ?? 0) > 0) tags.add('Evasion');
  if ((stats.energyShield ?? 0) > 0) tags.add('Energy Shield');
  if ((stats.ward ?? 0) > 0) tags.add('Ward');
  if ((stats.block ?? 0) > 0) tags.add('Block');
  if ((stats.life ?? 0) > 0) tags.add('Life');
  if ((stats.mana ?? 0) > 0) tags.add('Mana');
  if (Number(base.properties?.movementSpeed) > 0) tags.add('Movement');

  // Modifier and flask buff text (word-bounded, never matched against item name or raw category)
  if (/\barmou?r\b/.test(modText)) tags.add('Armour');
  if (/\bevasion\b/.test(modText)) tags.add('Evasion');
  if (/\benergy shield\b/.test(modText)) tags.add('Energy Shield');
  if (/\bward\b/.test(modText)) tags.add('Ward');
  if (/\bblock(ed|ing|s)?\b/.test(modText.replace(/\bstun and block recovery\b/g, ''))) tags.add('Block');
  if (/\blife\b/.test(modText)) tags.add('Life');
  if (/\bleech(ed|es|ing)?\b/.test(modText)) tags.add('Life Leech');
  if (/\bmana\b/.test(modText)) tags.add('Mana');
  if (/\battack(?:\s+and\s+cast)?\s+speed\b|\battacks per second\b/.test(modText)) tags.add('Attack Speed');
  if (/\b(attacks?|melee)\b/.test(modText)) tags.add('Attack');
  if (/\bcritical\b/.test(modText)) tags.add('Critical');
  if (/\bphysical\b/.test(modText)) tags.add('Physical');
  if (/\b(fire|flame|ignite[ds]?|burning|scorch(ed|ing)?)\b/.test(withoutFiringVerbs(modText))) tags.add('Fire');
  if (/\b(cold|chill(ed|ing)?|freeze[ds]?|frozen|brittle)\b/.test(modText)) tags.add('Cold');
  if (/\b(lightning|shock(ed|ing|s)?|sap(ped)?)\b/.test(modText)) tags.add('Lightning');
  if (/\belemental\b/.test(modText)) tags.add('Elemental');
  if (/\b(chaos|wither(ed|ing)?)\b/.test(modText)) tags.add('Chaos');
  if (/\bpoison(ed|s)?\b/.test(modText)) tags.add('Poison');
  if (/\b(minions?|zombies?)\b/.test(modText)) tags.add('Minion');
  if (/\bcurses?\b|\bhex(es|ed)?\b/.test(modText)) tags.add('Curse');
  if (/\b(projectiles?|arrows?|bows?)\b/.test(modText)) tags.add('Projectile');
  if (/\bspells?\b/.test(modText)) tags.add('Spell');
  if (/\bmovement\b/.test(modText)) tags.add('Movement');
  if (/\bstrength\b/.test(modText)) tags.add('Strength');
  if (/\bdexterity\b/.test(modText)) tags.add('Dexterity');
  if (/\bintelligence\b/.test(modText)) tags.add('Intelligence');
  if (/\b(attributes?|strength|dexterity|intelligence)\b/.test(modText)) tags.add('Attribute');
  if (/\bflasks?\b/.test(modText)) tags.add('Flask');

  if (tags.has('Fire') || tags.has('Cold') || tags.has('Lightning')) {
    tags.add('Elemental');
  }

  return Array.from(tags).sort((a, b) => a.localeCompare(b));
}

function getAutoSortForCategory(category: string): SortKey {
  // Auto-select best sort based on category
  if (category.includes('Body_Armours') || category.includes('Boots') || category.includes('Gloves') || category.includes('Helmets')) {
    return 'armour'; // Armor pieces: sort by armor first
  }
  if (category.includes('Shields')) {
    return 'block';
  }
  if (category.includes('Bow') || category.includes('Wand') || category.includes('Claw') || category.includes('Dagger') || 
      category.includes('Sword') || category.includes('Axe') || category.includes('Mace') || category.includes('Staff') || category.includes('Sceptre')) {
    return 'physicalDamage'; // Weapons: sort by damage
  }
  return 'default';
}

function getSlugCandidates(category: string, item: RawBaseItem, stats: Record<string, number>): string[] {
  const exactSlug = typeof item.modifierSlug === 'string' ? item.modifierSlug.trim() : '';
  if (exactSlug) return [exactSlug];

  const mapped = CATEGORY_SLUG_MAP[category];
  if (!mapped || !mapped.length) return [category];
  if (mapped.length === 1) return mapped;

  // Categories with explicit fallback lists rather than defense variants (e.g. Thrusting_One_Hand_Swords)
  const hasDefenseVariants = mapped.some((slug) => /_(str|dex|int)\b/.test(slug));
  if (!hasDefenseVariants) return mapped;

  // For multi-stat categories (Body_Armours, Boots, Gloves, Helmets, Shields), determine the best match
  const hasArmour = (stats.armour ?? 0) > 0;
  const hasEvasion = (stats.evasion ?? 0) > 0;
  const hasES = (stats.energyShield ?? 0) > 0;
  
  // Count how many defenses
  const defenseCount = [hasArmour, hasEvasion, hasES].filter(Boolean).length;
  
  if (defenseCount === 0) {
    // No Str/Dex/Int defense stats and no explicit modifierSlug: avoid guessing a wrong pool
    return [];
  }
  
  if (defenseCount === 3) {
    // Str/Dex/Int hybrid
    const hybrid3 = mapped.find(s => s.includes('_str_dex_int'));
    return hybrid3 ? [hybrid3] : [];
  }
  
  if (defenseCount === 2) {
    // Two-stat hybrid - determine which
    if (hasArmour && hasEvasion) {
      const hybrid = mapped.find(s => s.includes('_str_dex') && !s.includes('_int'));
      return hybrid ? [hybrid] : [];
    }
    if (hasArmour && hasES) {
      const hybrid = mapped.find(s => s.includes('_str_int') && !s.includes('_dex'));
      return hybrid ? [hybrid] : [];
    }
    if (hasEvasion && hasES) {
      const hybrid = mapped.find(s => s.includes('_dex_int') && !s.includes('_str'));
      return hybrid ? [hybrid] : [];
    }
  }
  
  // Single defense type
  if (hasArmour && !hasEvasion && !hasES) {
    const str = mapped.find(s => s.includes('_str') && !s.includes('_dex') && !s.includes('_int'));
    return str ? [str] : [];
  }
  if (hasEvasion && !hasArmour && !hasES) {
    const dex = mapped.find(s => s.includes('_dex') && !s.includes('_str') && !s.includes('_int'));
    return dex ? [dex] : [];
  }
  if (hasES && !hasArmour && !hasEvasion) {
    const int = mapped.find(s => s.includes('_int') && !s.includes('_str') && !s.includes('_dex'));
    return int ? [int] : [];
  }
  
  return [];
}

function renderPrepared(): void {
  const panel = ensurePanel();
  panel.style.display = '';

  if (!state.prepared.length) {
    panel.innerHTML = `<div class='no-mods'>No base items available</div>`;
    return;
  }

  const categories = Array.from(new Set(state.prepared.map((base) => base.category))).sort((a, b) => a.localeCompare(b));
  if (selectedCategory !== 'All' && !categories.includes(selectedCategory)) {
    selectedCategory = 'All';
  }
  const total = state.prepared.length;

  panel.innerHTML = `
    <div class="page-inner" id="poe1BasesRoot">
      <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:10px;">
        <select id="poe1BaseCategory" style="padding:4px 8px; background:var(--bg-tertiary); border:1px solid var(--border-color); color:var(--text-primary); border-radius:4px; font-size:12px;">
          <option value="All">All Categories</option>
          ${categories.map((cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat.replace(/_/g, ' '))}</option>`).join('')}
        </select>
        <input
          id="poe1BaseSearch"
          type="text"
          placeholder="Search base items..."
          style="flex:1; min-width:200px; padding:4px 8px; background:var(--bg-tertiary); border:1px solid var(--border-color); border-radius:4px; color:var(--text-primary); font-size:12px;"
        />
        <button id="poe1BaseClear" class="pin-btn" style="padding:4px 10px;">Clear</button>
        <div id="poe1BaseCount" style="font-size:11px; color:var(--text-secondary); margin-left:auto;">${total} bases</div>
      </div>
      <div id="poe1BaseSortChips" style="display:flex; flex-wrap:wrap; gap:6px; margin:-4px 0 10px;"></div>
      <div id="poe1BaseTagFilters" style="display:flex; flex-wrap:wrap; gap:6px; margin:0 0 12px; padding:8px; background:var(--bg-tertiary); border-radius:6px;"></div>
      <div id="poe1BaseList" style="display:flex; flex-direction:column; gap:18px;"></div>
    </div>
  `;

  const categorySelect = panel.querySelector('#poe1BaseCategory') as HTMLSelectElement;
  const searchInput = panel.querySelector('#poe1BaseSearch') as HTMLInputElement;
  const clearButton = panel.querySelector('#poe1BaseClear') as HTMLButtonElement;
  const countEl = panel.querySelector('#poe1BaseCount') as HTMLElement;
  const sortContainer = panel.querySelector('#poe1BaseSortChips') as HTMLElement;
  const tagContainer = panel.querySelector('#poe1BaseTagFilters') as HTMLElement;
  const listContainer = panel.querySelector('#poe1BaseList') as HTMLElement;

  const allTags = Array.from(new Set(state.prepared.flatMap((base) => base.tags))).sort((a, b) => a.localeCompare(b));

  const renderTagFilters = (visibleItems: PreparedBase[] = state.prepared) => {
    tagContainer.innerHTML = '';
    if (!allTags.length) return;

    const counts: Record<string, number> = {};
    visibleItems.forEach((base) => {
      base.tags.forEach((tag) => {
        counts[tag] = (counts[tag] || 0) + 1;
      });
    });

    // Color mapping for different tag types - returns RGB values for opacity control
    const getTagColor = (tag: string): [number, number, number] => {
      // Defense types
      if (tag === 'Armour') return [184, 134, 11]; // Gold
      if (tag === 'Evasion') return [34, 139, 34]; // Green
      if (tag === 'Energy Shield') return [65, 105, 225]; // Blue
      if (tag === 'Ward') return [0, 172, 193]; // Cyan-Teal
      
      // Damage types
      if (tag === 'Physical') return [139, 69, 19]; // Brown
      if (tag === 'Fire') return [255, 69, 0]; // Red-Orange
      if (tag === 'Cold') return [70, 130, 180]; // Steel Blue
      if (tag === 'Lightning') return [218, 165, 32]; // Goldenrod
      if (tag === 'Chaos') return [139, 0, 139]; // Dark Magenta
      if (tag === 'Elemental') return [255, 99, 71]; // Tomato
      
      // Attributes
      if (tag === 'Strength') return [220, 20, 60]; // Crimson
      if (tag === 'Dexterity') return [50, 205, 50]; // Lime Green
      if (tag === 'Intelligence') return [65, 105, 225]; // Royal Blue
      
      // Other
      if (tag === 'Attack' || tag === 'Weapon') return [205, 133, 63]; // Peru
      if (tag === 'Spell') return [147, 112, 219]; // Medium Purple
      if (tag === 'Critical') return [255, 20, 147]; // Deep Pink
      if (tag === 'Block') return [112, 128, 144]; // Slate Gray
      
      return [120, 144, 156]; // Default grey
    };
    
    const getChipStyle = (tag: string, active: boolean): string => {
      const [r, g, b] = getTagColor(tag);
      const bg = active ? `rgba(${r},${g},${b},0.9)` : `rgba(${r},${g},${b},0.22)`;
      const border = `rgba(${r},${g},${b},0.6)`;
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const color = active ? (luma > 180 ? '#000' : '#fff') : 'var(--text-primary)';
      return `border:1px solid ${border}; background:${bg}; color:${color};`;
    };

    allTags.forEach((tag) => {
      const active = selectedTags.has(tag);
      const count = counts[tag] || 0;
      if (!count && !active) return;

      const chip = document.createElement('div');
      chip.dataset.tag = tag;
      chip.textContent = `${tag} (${count})`;
      
      // Apply individual style properties to preserve user font scaling
      chip.style.cursor = 'pointer';
      chip.style.userSelect = 'none';
      chip.style.padding = '4px 12px';
      chip.style.borderRadius = '4px';
      chip.style.transition = 'all 0.15s ease';
      if (active) chip.style.fontWeight = '600';
      
      // Apply color styles from getChipStyle
      const [r, g, b] = getTagColor(tag);
      const bg = active ? `rgba(${r},${g},${b},0.9)` : `rgba(${r},${g},${b},0.22)`;
      const border = `rgba(${r},${g},${b},0.6)`;
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const color = active ? (luma > 180 ? '#000' : '#fff') : 'var(--text-primary)';
      chip.style.border = `1px solid ${border}`;
      chip.style.background = bg;
      chip.style.color = color;
      
      chip.addEventListener('click', () => {
        if (selectedTags.has(tag)) {
          selectedTags.delete(tag);
        } else {
          selectedTags.add(tag);
        }
        scheduleUpdateList();
      });
      tagContainer.appendChild(chip);
    });

    if (selectedTags.size) {
      const reset = document.createElement('div');
      reset.textContent = '× Reset';
      reset.style.cssText = 'cursor:pointer; user-select:none; padding:4px 12px; font-size:11px; font-weight:600; border-radius:4px; background:var(--accent-red); color:#fff; border:1px solid var(--accent-red); transition: all 0.15s ease';
      reset.addEventListener('click', () => {
        selectedTags.clear();
        scheduleUpdateList();
      });
      tagContainer.appendChild(reset);
    }
  };

  const renderSortChips = () => {
    sortContainer.innerHTML = '';
    SORT_OPTIONS.forEach(({ label, value }) => {
      const btn = document.createElement('button');
      btn.textContent = label;
      btn.style.padding = '4px 10px';
      btn.style.fontSize = '12px';
      btn.style.borderRadius = '999px';
      btn.style.border = '1px solid ' + (currentSort === value ? 'var(--accent-blue)' : 'var(--border-color)');
      btn.style.background = currentSort === value ? 'var(--accent-blue)' : 'var(--bg-tertiary)';
      btn.style.color = currentSort === value ? '#fff' : 'var(--text-primary)';
      btn.style.cursor = 'pointer';
      btn.addEventListener('click', () => {
        currentSort = value;
        renderSortChips();
        scheduleUpdateList();
      });
      sortContainer.appendChild(btn);
    });
  };

  let updateListFrame = 0;
  let renderToken = 0;
  let searchDebounce: number | undefined;
  const SEARCH_DEBOUNCE_MS = 120;
  const isActive = () => listContainer.isConnected && panel.style.display !== 'none';
  const scheduleUpdateList = (delay = 0) => {
    // Stop the current batch queue even while a new search is debouncing.
    ++renderToken;
    window.clearTimeout(searchDebounce);
    if (updateListFrame) cancelAnimationFrame(updateListFrame);
    const requestUpdate = () => {
      updateListFrame = requestAnimationFrame(updateList);
    };
    if (delay) searchDebounce = window.setTimeout(requestUpdate, delay);
    else requestUpdate();
  };

  const updateList = () => {
    updateListFrame = 0;
    if (!isActive()) return;
    const query = searchValue.trim().toLowerCase();
    const token = renderToken;

    const filtered = state.prepared.filter((base) => {
      if (selectedCategory !== 'All' && base.category !== selectedCategory) return false;
      if (query && !base.searchText.includes(query)) return false;
      if (selectedTags.size) {
        for (const tag of selectedTags) {
          if (!base.tagSet.has(tag)) return false;
        }
      }
      return true;
    });

    const groups = new Map<string, PreparedBase[]>();
    filtered.forEach((base) => {
      if (!groups.has(base.category)) {
        groups.set(base.category, []);
      }
      groups.get(base.category)!.push(base);
    });

    listContainer.innerHTML = '';
    countEl.textContent = filtered.length === total ? `${total} bases` : `${filtered.length} / ${total} bases`;

    if (!groups.size) {
      const empty = document.createElement('div');
      empty.className = 'no-mods';
      empty.textContent = 'No bases matched your filters';
      listContainer.appendChild(empty);
      renderTagFilters([]);
      return;
    }

    const fragment = document.createDocumentFragment();
    const sortedCategories = Array.from(groups.keys()).sort((a, b) => a.localeCompare(b));

    const renderQueue: CardGrid<PreparedBase>[] = [];

    sortedCategories.forEach((cat) => {
      const section = document.createElement('div');
      const header = document.createElement('div');
      header.style.fontWeight = '600';
      header.style.fontSize = '14px';
      header.style.margin = '0 0 6px 4px';
      const sourceItems = groups.get(cat)!;
      header.textContent = `${cat.replace(/_/g, ' ')} (${sourceItems.length})`;

      const grid = document.createElement('div');
      grid.style.display = 'grid';
      grid.style.gridTemplateColumns = 'repeat(3, 1fr)';
      grid.style.gap = '12px';

      const items = sourceItems.slice();
      items.sort((a, b) => {
        if (currentSort === 'default') {
          return a.name.localeCompare(b.name);
        }
        const av = a.statMap[currentSort] ?? 0;
        const bv = b.statMap[currentSort] ?? 0;
        if (av === bv) return a.name.localeCompare(b.name);
        return bv - av;
      });

      renderQueue.push({ grid, items });

      section.appendChild(header);
      section.appendChild(grid);
      fragment.appendChild(section);
    });

    listContainer.appendChild(fragment);
    renderTagFilters(filtered);

    fillCardGrids(
      renderQueue,
      buildCard,
      batch => bindImageFallback(
        batch,
        'img.base-img',
        `<svg xmlns="http://www.w3.org/2000/svg" width="110" height="110" viewBox="0 0 110 110"><rect width="110" height="110" rx="8" fill="#222"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#555" font-size="14" font-family="sans-serif">IMG</text></svg>`,
        0.55
      ),
      () => token === renderToken && isActive()
    );
  };

  listContainer.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('button.base-modifiers-btn');
    if (button) {
      event.stopPropagation();
      event.preventDefault();
      void openModifiers(button);
      return;
    }

    const tag = event.target.closest<HTMLElement>('[data-add-tag]')?.dataset.addTag;
    if (!tag) return;
    event.stopPropagation();
    selectedTags.add(tag);
    scheduleUpdateList();
  });

  categorySelect.value = selectedCategory;
  searchInput.value = searchValue;

  categorySelect.addEventListener('change', () => {
    selectedCategory = categorySelect.value;
    currentSort = getAutoSortForCategory(selectedCategory);
    renderSortChips();
    scheduleUpdateList();
  });

  searchInput.addEventListener('input', () => {
    searchValue = searchInput.value;
    scheduleUpdateList(SEARCH_DEBOUNCE_MS);
  });

  clearButton.addEventListener('click', () => {
    searchValue = '';
    searchInput.value = '';
    selectedCategory = 'All';
    categorySelect.value = 'All';
    selectedTags.clear();
    currentSort = 'default';
    renderSortChips();
    scheduleUpdateList();
  });

  renderSortChips();
  updateList();
}

function buildCard(base: PreparedBase): HTMLElement {
  const card = document.createElement('div');
  card.style.width = '100%';
  card.style.background = 'var(--bg-card)';
  card.style.border = '1px solid var(--border-color)';
  card.style.borderRadius = '8px';
  card.style.padding = '10px';
  card.style.display = 'flex';
  card.style.gap = '12px';
  card.style.alignItems = 'flex-start';

  const imgWrap = document.createElement('div');
  imgWrap.style.flex = '0 0 110px';
  imgWrap.style.display = 'flex';
  imgWrap.style.alignItems = 'flex-start';
  imgWrap.style.justifyContent = 'center';

  const img = document.createElement('img');
  img.className = 'base-img';
  img.src = TRANSPARENT_PLACEHOLDER;
  const imgPath = getImagePath(base);
  if (imgPath) {
    img.setAttribute('data-orig-src', imgPath);
  }
  img.alt = base.name;
  img.style.width = '110px';
  img.style.height = '110px';
  img.style.objectFit = 'contain';
  img.style.imageRendering = 'crisp-edges';

  imgWrap.appendChild(img);
  card.appendChild(imgWrap);

  const body = document.createElement('div');
  body.style.flex = '1';
  body.style.display = 'flex';
  body.style.flexDirection = 'column';
  body.style.gap = '6px';

  const headerLine = document.createElement('div');
  headerLine.style.display = 'flex';
  headerLine.style.alignItems = 'flex-start';
  headerLine.style.justifyContent = 'space-between';
  headerLine.style.gap = '8px';

  const title = document.createElement('div');
  title.style.fontWeight = '600';
  title.style.fontSize = '15px';
  title.textContent = base.name;
  headerLine.appendChild(title);

  if (base.slugCandidates.length) {
    const btn = document.createElement('button');
    btn.className = 'base-modifiers-btn';
    btn.title = `Open modifiers for ${base.name}`;
    btn.setAttribute('aria-label', `Open modifiers for ${base.name}`);
    btn.textContent = '✦';
    btn.dataset.modCat = base.slugCandidates[0];
    btn.dataset.modCandidates = JSON.stringify(base.slugCandidates);
    btn.style.width = '26px';
    btn.style.height = '26px';
    btn.style.borderRadius = '6px';
    btn.style.border = '1px solid var(--border-color)';
    btn.style.background = 'var(--bg-tertiary)';
    btn.style.color = 'var(--text-secondary)';
    btn.style.fontSize = '13px';
    btn.style.cursor = 'pointer';
    btn.style.display = 'inline-flex';
    btn.style.alignItems = 'center';
    btn.style.justifyContent = 'center';
    btn.style.transition = 'background 0.15s ease';
    headerLine.appendChild(btn);
  }

  body.appendChild(headerLine);

  if (base.buffLines.length) {
    const buff = document.createElement('div');
    buff.style.fontSize = '11px';
    buff.style.lineHeight = '1.35';
    buff.innerHTML = base.buffLines
      .map((line) => highlightNumbers(escapeHtml(line)))
      .join('<br>');
    body.appendChild(buff);
  }

  if (base.implicitMods.length) {
    const implicit = document.createElement('div');
    implicit.style.fontSize = '11px';
    implicit.style.lineHeight = '1.35';
    implicit.innerHTML = base.implicitMods
      .map((mod) => highlightNumbers(escapeHtml(mod)))
      .join('<br>');
    body.appendChild(implicit);
  } else if (!base.buffLines.length) {
    const blank = document.createElement('div');
    blank.style.fontSize = '10px';
    blank.style.color = 'var(--text-muted)';
    blank.textContent = 'No implicit modifiers';
    body.appendChild(blank);
  }

  if (base.propertyLines.length) {
    const props = document.createElement('div');
    props.style.display = 'flex';
    props.style.flexWrap = 'wrap';
    props.style.gap = '4px';
    props.style.fontSize = '10px';
    base.propertyLines.forEach((line) => {
      const chip = document.createElement('span');
      chip.style.background = 'var(--bg-tertiary)';
      chip.style.padding = '2px 6px';
      chip.style.borderRadius = '4px';
      chip.innerHTML = highlightNumbers(escapeHtml(line));
      props.appendChild(chip);
    });
    body.appendChild(props);
  }

  if (base.tags.length) {
    const tagRow = document.createElement('div');
    tagRow.style.display = 'flex';
    tagRow.style.flexWrap = 'wrap';
    tagRow.style.gap = '4px';
    tagRow.style.marginTop = '4px';
    base.tags.forEach((tag) => {
      const chip = document.createElement('span');
      chip.textContent = tag;
      chip.dataset.addTag = tag;
      chip.style.background = 'var(--bg-tertiary)';
      chip.style.padding = '2px 6px';
      chip.style.borderRadius = '4px';
      chip.style.fontSize = '10px';
      chip.style.cursor = 'pointer';
      chip.title = `Filter by ${tag}`;
      tagRow.appendChild(chip);
    });
    body.appendChild(tagRow);
  }

  card.appendChild(body);
  return card;
}

async function openModifiers(btn: HTMLButtonElement): Promise<void> {
  const raw = btn.dataset.modCandidates || '[]';
  let slugs: string[] = [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      slugs = parsed.map((entry) => String(entry).trim()).filter(Boolean);
    }
  } catch {
    slugs = raw.split('|').map((entry) => entry.trim()).filter(Boolean);
  }
  if (!slugs.length && btn.dataset.modCat) {
    slugs = [btn.dataset.modCat.trim()].filter(Boolean);
  }
  if (!slugs.length) return;

  const available = state.availableCategories ?? await loadAvailableModifierCategories();
  if (available) {
    const matchedSlugs = resolveAvailableSlugs(slugs, available);
    if (!matchedSlugs.length) {
      console.warn('[PoE1 Bases] No matching modifier pool available for:', slugs);
      return;
    }
    slugs = [matchedSlugs[0]];
  }

  try {
    (window as any).openModifiersCategory?.(slugs, { bypassDebounce: true });
  } catch (err) {
    console.warn('[PoE1 Bases] Failed to open modifiers via helper', err);
    try {
      const select = document.getElementById('categorySelect') as HTMLSelectElement | null;
      if (!select) return;
      const options = Array.from(select.options || []);
      let matched = false;
      for (const candidate of slugs) {
        const match = options.find((opt) => normalizeSlugKey(opt.value || '') === normalizeSlugKey(candidate));
        if (match) {
          select.value = match.value;
          matched = true;
          break;
        }
      }
      if (!matched) return;
      (window as any).setView?.('modifiers');
      (window as any).switchCategory?.();
    } catch (fallbackErr) {
      console.warn('[PoE1 Bases] Fallback modifiers navigation failed', fallbackErr);
    }
  }
}

export async function reload(): Promise<void> {
  state.raw = null;
  state.prepared = [];
  state.availableCategories = null;
  await show();
}
