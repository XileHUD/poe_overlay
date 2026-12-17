/**
 * Service for managing feature configuration.
 * Handles loading, saving, and querying enabled features.
 */

import { FeatureConfig, DEFAULT_FEATURES, CraftingSubcategories, CharacterSubcategories, Poe1CharacterSubcategories, ItemsSubcategories, Poe1ItemsSubcategories, Poe1CraftingSubcategories, ToolsSubcategories } from '../features/featureTypes.js';
import { SettingsService } from './settingsService.js';

const MODIFIER_CATEGORY_PATTERNS = [
  'Amulets', 'Rings', 'Belts', 'Talismans',
  'Body_Armours_*', 'Helmets_*', 'Gloves_*', 'Boots_*', 'Shields_*',
  'Bows', 'Crossbows', 'Wands', 'Daggers', 'Claws', 'Flails', 'Foci',
  'One_Hand_Swords', 'Two_Hand_Swords',
  'One_Hand_Maces', 'Two_Hand_Maces',
  'One_Hand_Axes', 'Two_Hand_Axes',
  'Quarterstaves', 'Staves', 'Sceptres', 'Spears',
  'Quivers', 'Bucklers', 'Traps', 'Prosperos_Coin',
  'ALL', 'DESECRATED', 'ESSENCE', 'CORRUPTED', 'SOCKETABLE',
  'Waystones', 'Waystones_*',
  'Relics', '*_Relic',
  'Life_Flasks', 'Mana_Flasks', 'Charms',
  'Tablet', '*_Tablet',
  'Jewels', 'Ruby', 'Emerald', 'Sapphire', 'Diamond', 'Time-Lost_*',
  'Stackable_Currency',
  'Tinctures',
  'Strongbox', 'Strongbox_Uniques', 'Expedition_Logbook'
];

const POE1_MODIFIER_CATEGORY_PATTERNS = [
  'Claws', 'Daggers', 'Wands', 'One_Hand_Swords', 'Thrusting_One_Hand_Swords',
  'One_Hand_Axes', 'One_Hand_Maces', 'Sceptres', 'Rune_Daggers', 'Bows', 'Staves',
  'Two_Hand_Swords', 'Two_Hand_Axes', 'Two_Hand_Maces', 'Warstaves', 'Fishing_Rods',
  'Amulets', 'Rings', 'Belts', 'Trinkets', 'Gloves_str', 'Gloves_dex', 'Gloves_int',
  'Gloves_str_dex', 'Gloves_str_int', 'Gloves_dex_int', 'Boots_str', 'Boots_dex', 'Boots_int',
  'Boots_str_dex', 'Boots_str_int', 'Boots_dex_int', 'Body_Armours_str', 'Body_Armours_dex',
  'Body_Armours_int', 'Body_Armours_str_dex', 'Body_Armours_str_int', 'Body_Armours_dex_int',
  'Body_Armours_str_dex_int', 'Helmets_str', 'Helmets_dex', 'Helmets_int', 'Helmets_str_dex',
  'Helmets_str_int', 'Helmets_dex_int', 'Quivers', 'Shields_str', 'Shields_dex', 'Shields_int',
  'Shields_str_dex', 'Shields_str_int', 'Shields_dex_int', 'Crimson_Jewel', 'Viridian_Jewel',
  'Cobalt_Jewel', 'Prismatic_Jewel', 'Murderous_Eye_Jewel', 'Searching_Eye_Jewel',
  'Hypnotic_Eye_Jewel', 'Ghastly_Eye_Jewel', 'Timeless_Jewel', 'Life_Flasks', 'Mana_Flasks',
  'Hybrid_Flasks', 'Utility_Flasks', 'Tinctures', 'Mavens_Invitation%3A_The_Feared', 'Unset_Ring',
  'Iron_Flask', 'Bone_Ring', 'Convoking_Wand', 'Bone_Spirit_Shield', 'Runic_Crown',
  'Runic_Sabatons', 'Runic_Gauntlets', 'Silver_Flask', 'Ursine_Charm', 'Lupine_Charm',
  'Corvine_Charm', 'Minor_Idol', 'Kamasan_Idol', 'Totemic_Idol', 'Noble_Idol', 'Burial_Idol',
  'Conqueror_Idol', 'Contracts', 'Blueprints', 'Obsidian_Sharpening_Stone', 'Precise_Arrowhead',
  'Burst_Band', 'Master_Lockpick', 'Steel_Bracers', 'Thaumaturgical_Sensing_Charm',
  'Thaumetic_Flashpowder', 'Thaumaturgical_Ward', 'Grandmaster_Keyring', 'Silkweave_Sole',
  'Regicide_Disguise_Kit', 'Thaumetic_Blowtorch', 'Whisper-woven_Cloak', 'Foliate_Brooch'
];

const CRAFTING_CATEGORY_MAP: Record<string, keyof CraftingSubcategories> = {
  Liquid_Emotions: 'liquidEmotions',
  Essences: 'essences',
  Omens: 'omens',
  Currency: 'currency',
  Catalysts: 'catalysts',
  Augments: 'augments'
};

const CHARACTER_CATEGORY_MAP: Record<string, keyof CharacterSubcategories> = {
  Keystones: 'keystones',
  Annoints: 'annoints',
  Ascendancy_Passives: 'ascendancyPassives',
  Atlas_Nodes: 'atlasNodes',
  Gems: 'gems',
  Keywords: 'glossar'
};

const ITEM_CATEGORY_MAP: Record<string, keyof ItemsSubcategories> = {
  Uniques: 'uniques',
  Bases: 'bases'
};

const POE1_ITEM_CATEGORY_MAP: Record<string, keyof Poe1ItemsSubcategories> = {
  Poe1_Uniques: 'uniques',
  Poe1_Bases: 'bases',
  Poe1_Keepers: 'keepers'
};

const POE1_CRAFTING_CATEGORY_MAP: Record<string, keyof Poe1CraftingSubcategories> = {
  Runegrafts: 'runegrafts',
  Scarabs: 'scarabs',
  Currency: 'currency',
  Essences: 'essences',
  Fossils: 'fossils',
  Embers: 'embers',
  Horticrafting: 'horticrafting',
  Bestiary: 'bestiary'
};

const POE1_CHARACTER_CATEGORY_MAP: Record<string, keyof Poe1CharacterSubcategories> = {
  Ascendancy_Notables: 'ascendancyNotables',
  Divination_Cards: 'divinationCards',
  AnointUniqueAmulets: 'anointments',
  AnointRings: 'anointments',
  Anointments: 'anointments',
  Tattoos: 'tattoos',
  Gems: 'gems'
};

export class FeatureService {
  private patternCache = new Map<string, RegExp>();

  constructor(private settings: SettingsService) {}

  /**
   * Get the current feature configuration.
   * Returns default config if none is stored.
   */
  getConfig(): FeatureConfig {
    const stored = this.settings.get('enabledFeatures') as Partial<FeatureConfig> | undefined;

    if (!stored) {
      return DEFAULT_FEATURES;
    }

    const merged: FeatureConfig = {
      ...DEFAULT_FEATURES,
      ...stored,
      crafting: {
        ...DEFAULT_FEATURES.crafting,
        ...(stored.crafting || {}),
        subcategories: (() => {
          const mergedSubs = {
            ...DEFAULT_FEATURES.crafting.subcategories,
            ...(stored.crafting?.subcategories || {})
          } as CraftingSubcategories & Record<string, unknown>;
          delete mergedSubs.annoints;
          return mergedSubs as CraftingSubcategories;
        })()
      },
      poe1Crafting: {
        ...DEFAULT_FEATURES.poe1Crafting,
        ...(stored.poe1Crafting || {}),
        subcategories: {
          ...DEFAULT_FEATURES.poe1Crafting.subcategories,
          ...(stored.poe1Crafting?.subcategories || {})
        }
      },
      character: {
        ...DEFAULT_FEATURES.character,
        ...(stored.character || {}),
        subcategories: {
          ...DEFAULT_FEATURES.character.subcategories,
          ...(stored.character?.subcategories || {})
        }
      },
      poe1Character: {
        ...DEFAULT_FEATURES.poe1Character,
        ...(stored.poe1Character || {}),
        subcategories: {
          ...DEFAULT_FEATURES.poe1Character.subcategories,
          ...(stored.poe1Character?.subcategories || {})
        }
      },
      items: {
        ...DEFAULT_FEATURES.items,
        ...(stored.items || {}),
        subcategories: {
          ...DEFAULT_FEATURES.items.subcategories,
          ...(stored.items?.subcategories || {})
        }
      },
      poe1Items: {
        ...DEFAULT_FEATURES.poe1Items,
        ...(stored.poe1Items || {}),
        subcategories: {
          ...DEFAULT_FEATURES.poe1Items.subcategories,
          ...(stored.poe1Items?.subcategories || {})
        }
      },
      tools: {
        ...DEFAULT_FEATURES.tools,
        ...(stored.tools || {}),
        subcategories: {
          ...DEFAULT_FEATURES.tools.subcategories,
          ...(stored.tools?.subcategories || {})
        }
      }
    };

  const legacyAnnoints = (stored.crafting?.subcategories as any)?.annoints;
    const hasCharacterAnnoints = Object.prototype.hasOwnProperty.call(stored.character?.subcategories || {}, 'annoints');
    if (typeof legacyAnnoints === 'boolean' && !hasCharacterAnnoints) {
      merged.character.subcategories.annoints = legacyAnnoints;
    }

    return merged;
  }

  /**
   * Save feature configuration.
   * Validates before saving.
   */
  saveConfig(config: FeatureConfig): void {
    this.validateConfig(config);
    this.settings.set('enabledFeatures', config);
  }

  /**
   * Check if a top-level feature is enabled.
   */
  isFeatureEnabled(feature: keyof FeatureConfig): boolean {
    const config = this.getConfig();
    const val = config[feature];
    return typeof val === 'boolean' ? val : (val as any)?.enabled || false;
  }

  /**
   * Get list of JSON categories that should be loaded based on enabled features.
   * Returns category names/patterns for ModifierDatabase filtering.
   */
  getEnabledJsonCategories(): string[] {
    const config = this.getConfig();
    const categories: string[] = [];

    // Modifiers (all gear/weapons/etc.)
    if (config.modifiers || config.poe1Modifiers) {
      categories.push(...MODIFIER_CATEGORY_PATTERNS);
    }

    if (config.poe1Modifiers) {
      categories.push(...POE1_MODIFIER_CATEGORY_PATTERNS);
    }

    // Crafting subcategories
    if (config.crafting?.enabled) {
      const c = config.crafting.subcategories;
      for (const [categoryName, key] of Object.entries(CRAFTING_CATEGORY_MAP)) {
        if (c[key]) categories.push(categoryName);
      }
    }

    // Character subcategories
    if (config.character?.enabled) {
      const c = config.character.subcategories;
      for (const [categoryName, key] of Object.entries(CHARACTER_CATEGORY_MAP)) {
        if (c[key]) categories.push(categoryName);
      }
      // Note: questPassives doesn't need a JSON (local state only)
    }

    if (config.poe1Character?.enabled) {
      const c = config.poe1Character.subcategories;
      for (const [categoryName, key] of Object.entries(POE1_CHARACTER_CATEGORY_MAP)) {
        if (c[key]) categories.push(categoryName);
      }
    }

    // Items subcategories
    if (config.items?.enabled) {
      const i = config.items.subcategories;
      for (const [categoryName, key] of Object.entries(ITEM_CATEGORY_MAP)) {
        if (i[key]) categories.push(categoryName);
      }
    }

    if (config.poe1Items?.enabled) {
      const i = config.poe1Items.subcategories;
      for (const [categoryName, key] of Object.entries(POE1_ITEM_CATEGORY_MAP)) {
        if (i[key]) categories.push(categoryName);
      }
    }

    if (config.poe1Crafting?.enabled) {
      const c = config.poe1Crafting.subcategories;
      for (const [categoryName, key] of Object.entries(POE1_CRAFTING_CATEGORY_MAP)) {
        if (c[key]) categories.push(categoryName);
      }
    }

    // Tools don't require JSON categories (regex is UI-only)

    return categories;
  }

  /**
   * Check if a parsed item category should be available based on feature selection.
   */
  isCategoryEnabled(category: string): boolean {
    if (!category) return false;
    const value = category.trim();
    if (!value) return false;
    const config = this.getConfig();

    if (this.matchesAnyPattern(MODIFIER_CATEGORY_PATTERNS, value)) {
      return !!(config.modifiers || config.poe1Modifiers);
    }

    if (this.matchesAnyPattern(POE1_MODIFIER_CATEGORY_PATTERNS, value)) {
      return !!config.poe1Modifiers;
    }

    if (this.matchesMappedCategory(CRAFTING_CATEGORY_MAP, value, () => !!config.crafting?.enabled, config.crafting?.subcategories)) {
      return true;
    }

    if (this.matchesMappedCategory(CHARACTER_CATEGORY_MAP, value, () => !!config.character?.enabled, config.character?.subcategories)) {
      return true;
    }

    if (this.matchesMappedCategory(ITEM_CATEGORY_MAP, value, () => !!config.items?.enabled, config.items?.subcategories)) {
      return true;
    }

    if (this.matchesMappedCategory(POE1_CRAFTING_CATEGORY_MAP, value, () => !!config.poe1Crafting?.enabled, config.poe1Crafting?.subcategories)) {
      return true;
    }

    if (this.matchesMappedCategory(POE1_CHARACTER_CATEGORY_MAP, value, () => !!config.poe1Character?.enabled, config.poe1Character?.subcategories)) {
      return true;
    }

    if (this.matchesMappedCategory(POE1_ITEM_CATEGORY_MAP, value, () => !!config.poe1Items?.enabled, config.poe1Items?.subcategories)) {
      return true;
    }

    if (/^merchant$/i.test(value)) {
      return !!config.merchant;
    }

    // Fallback: check generated JSON categories (handles wildcard-only patterns)
    const enabledCategories = this.getEnabledJsonCategories();
    return enabledCategories.some(pattern => this.matchesPattern(pattern, value));
  }

  private matchesMappedCategory<T extends Record<string, any>>(map: Record<string, keyof T>, value: string, parentEnabled: () => boolean, subcategories?: T): boolean {
    if (!parentEnabled() || !subcategories) return false;
    for (const [categoryName, key] of Object.entries(map)) {
      if (this.matchesPattern(categoryName, value)) {
        return !!subcategories[key];
      }
    }
    return false;
  }

  private matchesAnyPattern(patterns: string[], value: string): boolean {
    return patterns.some(pattern => this.matchesPattern(pattern, value));
  }

  private matchesPattern(pattern: string, value: string): boolean {
    const regex = this.getPatternRegex(pattern);
    return regex.test(value);
  }

  private getPatternRegex(pattern: string): RegExp {
    let regex = this.patternCache.get(pattern);
    if (!regex) {
      const escaped = pattern
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*');
      regex = new RegExp(`^${escaped}$`, 'i');
      this.patternCache.set(pattern, regex);
    }
    return regex;
  }

  /**
   * Validate feature configuration.
   * Ensures at least one feature is enabled and parent-child consistency.
   */
  private validateConfig(config: FeatureConfig): void {
    // Ensure at least one feature enabled
    const hasAny = config.modifiers || 
                   config.merchant || 
                   config.crafting?.enabled || 
                   config.character?.enabled || 
                   config.items?.enabled || 
                   config.tools?.enabled;
    
    if (!hasAny) {
      throw new Error('At least one feature must be enabled');
    }

    // Disable all subcategories if parent disabled
    if (!config.crafting?.enabled) {
      config.crafting = {
        enabled: false,
        subcategories: {
          liquidEmotions: false,
          essences: false,
          omens: false,
          currency: false,
          catalysts: false,
          augments: false
        }
      };
    } else if (config.crafting?.enabled) {
      const subs = {
        ...DEFAULT_FEATURES.crafting.subcategories,
        ...(config.crafting.subcategories || {})
      } as CraftingSubcategories & Record<string, unknown>;
      delete subs.annoints;
      config.crafting = {
        enabled: true,
        subcategories: subs as CraftingSubcategories
      };
    }

    if (!config.poe1Crafting?.enabled) {
      config.poe1Crafting = {
        enabled: false,
        subcategories: {
          runegrafts: false,
          scarabs: false,
          currency: false,
          essences: false,
          fossils: false,
          embers: false,
          horticrafting: false,
          bestiary: false
        }
      } as { enabled: boolean; subcategories: Poe1CraftingSubcategories };
    } else if (config.poe1Crafting?.enabled) {
      config.poe1Crafting = {
        enabled: true,
        subcategories: {
          ...DEFAULT_FEATURES.poe1Crafting.subcategories,
          ...(config.poe1Crafting.subcategories || {})
        }
      } as { enabled: boolean; subcategories: Poe1CraftingSubcategories };
    }

    if (!config.character?.enabled) {
      config.character = {
        enabled: false,
        subcategories: {
          questPassives: false,
          annoints: false,
          keystones: false,
          ascendancyPassives: false,
          atlasNodes: false,
          gems: false,
          glossar: false
        }
      };
    } else if (config.character?.enabled) {
      config.character = {
        enabled: true,
        subcategories: {
          ...DEFAULT_FEATURES.character.subcategories,
          ...(config.character.subcategories || {})
        }
      } as { enabled: boolean; subcategories: CharacterSubcategories };
    }

    if (!config.poe1Character?.enabled) {
      config.poe1Character = {
        enabled: false,
        subcategories: {
          ascendancyNotables: false,
          divinationCards: false,
          anointments: false,
          tattoos: false,
          gems: false
        }
      } as { enabled: boolean; subcategories: Poe1CharacterSubcategories };
    } else if (config.poe1Character?.enabled) {
      config.poe1Character = {
        enabled: true,
        subcategories: {
          ...DEFAULT_FEATURES.poe1Character.subcategories,
          ...(config.poe1Character.subcategories || {})
        }
      } as { enabled: boolean; subcategories: Poe1CharacterSubcategories };
    }

    if (!config.items?.enabled) {
      config.items = {
        enabled: false,
        subcategories: {
          uniques: false,
          bases: false,
          fate: false
        }
      };
    }

    if (!config.poe1Items?.enabled) {
      config.poe1Items = {
        enabled: false,
        subcategories: {
          uniques: false,
          bases: false,
          keepers: false
        }
      };
    } else if (config.poe1Items?.enabled) {
      const subs = {
        ...DEFAULT_FEATURES.poe1Items.subcategories,
        ...(config.poe1Items.subcategories || {})
      } as Poe1ItemsSubcategories;
      config.poe1Items = {
        enabled: true,
        subcategories: subs
      };
    }

    if (!config.tools?.enabled) {
      config.tools = {
        enabled: false,
        subcategories: {
          regex: false,
          poe2Leveling: false,
          poe1Regex: false,
          poe1Vorici: false,
          poe1Leveling: false
        }
      };
    } else if (config.tools?.enabled) {
      const subs = config.tools.subcategories || {};

      config.tools = {
        enabled: true,
        subcategories: {
          regex: !!subs.regex,
          poe2Leveling: !!subs.poe2Leveling,
          poe1Regex: !!subs.poe1Regex,
          poe1Vorici: !!subs.poe1Vorici,
          poe1Leveling: !!subs.poe1Leveling
        }
      } as { enabled: boolean; subcategories: ToolsSubcategories };
    }
  }
}
