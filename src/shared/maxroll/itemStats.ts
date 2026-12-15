// Maxroll uses stat identifiers for both implicit and explicit modifiers.
type KnownStatTemplate =
  | { kind: 'flat'; label: string }
  | { kind: 'flatPct'; label: string }
  | { kind: 'incDec'; label: string };

// Grounded in canonical PoE Stats.dat IDs and shipped PoE2 modifier text
const KNOWN_STAT_TEMPLATES: Record<string, KnownStatTemplate> = {
  'base_maximum_life': { kind: 'flat', label: 'to maximum Life' },
  'maximum_life_+%': { kind: 'incDec', label: 'maximum Life' },
  'base_maximum_mana': { kind: 'flat', label: 'to maximum Mana' },
  'maximum_mana_+%': { kind: 'incDec', label: 'maximum Mana' },
  'base_maximum_spirit': { kind: 'flat', label: 'to Spirit' },
  'local_spirit': { kind: 'flat', label: 'to Spirit' },
  'local_spirit_+%': { kind: 'incDec', label: 'Spirit' },
  'spirit_+%': { kind: 'incDec', label: 'Spirit' },
  'base_maximum_energy_shield': { kind: 'flat', label: 'to maximum Energy Shield' },
  'local_energy_shield': { kind: 'flat', label: 'to maximum Energy Shield' },
  'local_energy_shield_+%': { kind: 'incDec', label: 'Energy Shield' },
  'maximum_energy_shield_+%': { kind: 'incDec', label: 'maximum Energy Shield' },
  'local_base_evasion_rating': { kind: 'flat', label: 'to Evasion Rating' },
  'base_evasion_rating': { kind: 'flat', label: 'to Evasion Rating' },
  'local_evasion_rating_+%': { kind: 'incDec', label: 'Evasion Rating' },
  'evasion_rating_+%': { kind: 'incDec', label: 'Evasion Rating' },
  'local_physical_damage_reduction_rating': { kind: 'flat', label: 'to Armour' },
  'base_physical_damage_reduction_rating': { kind: 'flat', label: 'to Armour' },
  'local_physical_damage_reduction_rating_+%': { kind: 'incDec', label: 'Armour' },
  'physical_damage_reduction_rating_+%': { kind: 'incDec', label: 'Armour' },
  'local_armour_and_evasion_+%': { kind: 'incDec', label: 'Armour and Evasion' },
  'local_armour_and_energy_shield_+%': { kind: 'incDec', label: 'Armour and Energy Shield' },
  'local_evasion_and_energy_shield_+%': { kind: 'incDec', label: 'Evasion and Energy Shield' },
  'local_armour_and_evasion_and_energy_shield_+%': { kind: 'incDec', label: 'Armour, Evasion and Energy Shield' },
  'base_fire_damage_resistance_%': { kind: 'flatPct', label: 'to Fire Resistance' },
  'base_cold_damage_resistance_%': { kind: 'flatPct', label: 'to Cold Resistance' },
  'base_lightning_damage_resistance_%': { kind: 'flatPct', label: 'to Lightning Resistance' },
  'base_chaos_damage_resistance_%': { kind: 'flatPct', label: 'to Chaos Resistance' },
  'base_resist_all_elements_%': { kind: 'flatPct', label: 'to all Elemental Resistances' },
  'additional_strength': { kind: 'flat', label: 'to Strength' },
  'base_strength': { kind: 'flat', label: 'to Strength' },
  'additional_dexterity': { kind: 'flat', label: 'to Dexterity' },
  'base_dexterity': { kind: 'flat', label: 'to Dexterity' },
  'additional_intelligence': { kind: 'flat', label: 'to Intelligence' },
  'base_intelligence': { kind: 'flat', label: 'to Intelligence' },
  'additional_all_attributes': { kind: 'flat', label: 'to all Attributes' },
  'base_movement_velocity_+%': { kind: 'incDec', label: 'Movement Speed' },
  'base_cast_speed_+%': { kind: 'incDec', label: 'Cast Speed' },
  'attack_speed_+%': { kind: 'incDec', label: 'Attack Speed' },
  'local_attack_speed_+%': { kind: 'incDec', label: 'Attack Speed' },
  'spell_damage_+%': { kind: 'incDec', label: 'Spell Damage' },
  'physical_damage_+%': { kind: 'incDec', label: 'Physical Damage' },
  'local_physical_damage_+%': { kind: 'incDec', label: 'Physical Damage' },
  'fire_damage_+%': { kind: 'incDec', label: 'Fire Damage' },
  'cold_damage_+%': { kind: 'incDec', label: 'Cold Damage' },
  'lightning_damage_+%': { kind: 'incDec', label: 'Lightning Damage' },
  'chaos_damage_+%': { kind: 'incDec', label: 'Chaos Damage' },
  'elemental_damage_+%': { kind: 'incDec', label: 'Elemental Damage' },
  'item_found_rarity_+%': { kind: 'incDec', label: 'Rarity of Items found' },
  'mana_regeneration_rate_+%': { kind: 'incDec', label: 'Mana Regeneration Rate' },
  'accuracy_rating': { kind: 'flat', label: 'to Accuracy Rating' },
  'local_accuracy_rating': { kind: 'flat', label: 'to Accuracy Rating' },
  'critical_strike_chance_+%': { kind: 'incDec', label: 'Critical Hit Chance' },
  'local_critical_strike_chance_+%': { kind: 'incDec', label: 'Critical Hit Chance' },
  'spell_critical_strike_chance_+%': { kind: 'incDec', label: 'Critical Hit Chance for Spells' },
  'local_attribute_requirements_+%': { kind: 'incDec', label: 'Attribute Requirements' },
  'base_stun_threshold': { kind: 'flat', label: 'to Stun Threshold' },
};

type ParsedStatValue =
  | { kind: 'empty' }
  | { kind: 'flag' }
  | { kind: 'number'; value: number }
  | { kind: 'range'; min: number; max: number }
  | { kind: 'text'; text: string };

function parseStatValue(value: unknown): ParsedStatValue {
  if (value === null || value === undefined || value === '') {
    return { kind: 'empty' };
  }
  if (typeof value === 'boolean') {
    return value ? { kind: 'flag' } : { kind: 'text', text: 'false' };
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? { kind: 'number', value } : { kind: 'empty' };
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return { kind: 'empty' };
    if (/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) {
      return { kind: 'number', value: Number(trimmed) };
    }
    return { kind: 'text', text: trimmed };
  }
  if (Array.isArray(value)) {
    const nums = value.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    if (nums.length === 1) return { kind: 'number', value: nums[0] };
    if (nums.length >= 2) {
      return nums[0] === nums[1]
        ? { kind: 'number', value: nums[0] }
        : { kind: 'range', min: nums[0], max: nums[1] };
    }
    const text = value.map(String).filter(Boolean).join(', ').trim();
    return text ? { kind: 'text', text } : { kind: 'empty' };
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if ('value' in obj) return parseStatValue(obj.value);
    if (typeof obj.min === 'number' && typeof obj.max === 'number') {
      return obj.min === obj.max
        ? { kind: 'number', value: obj.min }
        : { kind: 'range', min: obj.min, max: obj.max };
    }
  }
  return { kind: 'empty' };
}

function formatKnownStat(template: KnownStatTemplate, parsed: ParsedStatValue): string | null {
  if (parsed.kind === 'empty' || parsed.kind === 'flag') return null;

  if (template.kind === 'flat' || template.kind === 'flatPct') {
    const pct = template.kind === 'flatPct' ? '%' : '';
    if (parsed.kind === 'number') {
      const sign = parsed.value >= 0 ? '+' : '';
      return `${sign}${parsed.value}${pct} ${template.label}`;
    }
    if (parsed.kind === 'range') {
      const sign = parsed.min >= 0 && parsed.max >= 0 ? '+' : '';
      return `${sign}(${parsed.min}-${parsed.max})${pct} ${template.label}`;
    }
    return `${parsed.text}${pct} ${template.label}`;
  }

  // incDec
  if (parsed.kind === 'number') {
    const verb = parsed.value < 0 ? 'reduced' : 'increased';
    return `${Math.abs(parsed.value)}% ${verb} ${template.label}`;
  }
  if (parsed.kind === 'range') {
    if (parsed.min < 0 && parsed.max <= 0) {
      return `(${Math.abs(parsed.max)}-${Math.abs(parsed.min)})% reduced ${template.label}`;
    }
    return `(${parsed.min}-${parsed.max})% increased ${template.label}`;
  }
  return `${parsed.text}% increased ${template.label}`;
}

function formatStatEntry(key: string, value: unknown): string {
  const parsed = parseStatValue(value);
  const template = Object.hasOwn(KNOWN_STAT_TEMPLATES, key) ? KNOWN_STAT_TEMPLATES[key] : undefined;
  if (template) {
    const formatted = formatKnownStat(template, parsed);
    if (formatted) return formatted;
  }

  let suffix = '';
  let body = key.replace(/_+$/, '');
  const suffixMatch = body.match(/_(\+%|-\%|%|\+|-)$/);
  if (suffixMatch) {
    suffix = suffixMatch[1];
    body = body.slice(0, -suffixMatch[0].length);
  }
  const label = humanizeStatKey(body);

  if (parsed.kind === 'empty' || parsed.kind === 'flag') {
    return label;
  }

  const isPct = suffix === '+%' || suffix === '-%' || suffix === '%';
  const showPlus = suffix === '+%' || suffix === '+';
  const pct = isPct ? '%' : '';

  if (parsed.kind === 'number') {
    const sign = showPlus && parsed.value > 0 ? '+' : '';
    return `${label}: ${sign}${parsed.value}${pct}`;
  }
  if (parsed.kind === 'range') {
    const sign = showPlus && parsed.min > 0 && parsed.max > 0 ? '+' : '';
    return `${label}: ${sign}(${parsed.min}-${parsed.max})${pct}`;
  }
  return `${label}: ${parsed.text}${pct && !parsed.text.endsWith('%') ? pct : ''}`;
}

export function formatStatSection(section: unknown): string[] {
  if (!section) return [];
  if (Array.isArray(section)) {
    const result: string[] = [];
    for (const entry of section) {
      if (typeof entry === 'string') {
        const trimmed = entry.trim();
        if (trimmed) result.push(trimmed);
      } else if (entry && typeof entry === 'object') {
        const obj = entry as Record<string, unknown>;
        const key = typeof obj.id === 'string' ? obj.id : typeof obj.stat === 'string' ? obj.stat : '';
        if (key) result.push(formatStatEntry(key, obj.value ?? obj.values));
      }
    }
    return result;
  }
  if (typeof section === 'object') {
    return Object.entries(section as Record<string, unknown>)
      .map(([key, value]) => formatStatEntry(key, value))
      .filter(Boolean);
  }
  return [];
}

function humanizeStatKey(key: string): string {
  // Remove common internal prefixes and trailing syntax tokens
  const cleaned = key
    .replace(/^(?:local_|base_)+/, '')
    .replace(/_(?:\+%|-\%|%|\+|-)$/, '')
    .replace(/_+$/, '');
  // Replace underscores and split CamelCase into readable words
  const spaced = cleaned
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ');
  return spaced
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}
