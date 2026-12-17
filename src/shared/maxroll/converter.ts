/**
 * Maxroll Build Converter
 *
 * Converts parsed Maxroll planner data into the overlay's StoredPobBuild shape.
 */

import { importGemName, uniqueBase } from '../pob/importNames.js';
import { formatStatSection } from './itemStats.js';
import type { MaxrollBuild, MaxrollGem, MaxrollSkillStep, MaxrollItemSetup } from './parser.js';
import type { StoredPobBuild, TreeSpec, SkillSet, GemSocketGroup, GemInfo, GemRequirement, ItemSet, Item } from '../pob/types.js';

function resolveGemName(gem: MaxrollGem): { nameSpec: string; isSupport: boolean } {
  const raw = (gem.displayName || gem.id || '').trim();
  if (raw.startsWith('Metadata/Items/Gems/')) {
    const resolved = importGemName(raw, true);
    if (resolved) {
      return { nameSpec: resolved.name, isSupport: resolved.isSupport };
    }
    return { nameSpec: raw, isSupport: isSupportGem(raw) };
  }
  return {
    nameSpec: raw || 'Unknown Gem',
    isSupport: isSupportGem(gem.oldName || gem.displayName || gem.id),
  };
}

interface PassiveSnapshot {
  added: string[];
  removed: string[];
}

export async function convertMaxrollToPobBuild(build: MaxrollBuild): Promise<StoredPobBuild> {
  // Convert all passive variants into tree specs
  const treeSpecs: TreeSpec[] = (build.passives || []).map((variant, idx) => {
    const { allocatedNodes, weaponSets, allocationOrder } = historyToAllocated(variant.history || []);
    return {
      title: variant.name || `Variant ${idx + 1}`,
      nodes: allocatedNodes.join(','),
      url: build.url,
      allocatedNodes: allocationOrder, // Use allocation order instead of sorted set
      nodeCount: allocatedNodes.length,
      weaponSets,
      maxrollHistory: variant.history, // Store original history for progressive navigation
    };
  });

  // Use first variant (usually Campaign) as primary tree
  const primaryTree = treeSpecs[0];
  const allocatedNodes = primaryTree?.allocatedNodes || [];

  const skillSets = toSkillSets(build.skills);
  const socketGroups = skillSets[0]?.socketGroups || [];
  const gems = toGemRequirements(skillSets);
  const itemSets = toItemSets(build.equipmentSetups);
  
  // Parse notes into sections
  const notesSections = build.notesMarkdown
    ? build.notesMarkdown.split('\n\n---\n\n').filter(p => p.trim()).map((section, idx) => {
        // Extract heading from markdown bold at start of section
        const headingMatch = section.match(/^\*\*(.+?)\*\*\n\n/);
        if (headingMatch) {
          return {
            title: headingMatch[1],
            content: section.substring(headingMatch[0].length).trim()
          };
        }
        return {
          title: idx === 0 ? 'Overview' : `Section ${idx + 1}`,
          content: section.trim()
        };
      })
    : undefined;

  return {
    code: `maxroll:${build.url || build.title}`,
    className: build.className || 'Unknown',
    ascendancyName: build.ascendancyName || '',
    characterName: formatCharacterName(build),
    level: 90,
    treeSpecs,
    allocatedNodes,
    treeProgression: [],
    gems,
    socketGroups,
    skillSets,
    itemSets,
    treeVersion: '3_28',
    importedAt: Date.now(),
    notes: notesSections && notesSections.length > 0 
      ? `${notesSections.length} sections available - use dropdown to browse`
      : 'No notes available',
    notesSections,
    buildSource: 'maxroll',
  };
}

function formatCharacterName(build: MaxrollBuild): string {
  const author = build.author ? ` by ${build.author}` : '';
  return `${build.title}${author} (Maxroll)`;
}

function historyToAllocated(history: any[]): { allocatedNodes: number[]; weaponSets: Record<number, number>; allocationOrder: number[] } {
  // Maxroll history is a progressive list: simple IDs, {add,remove} objects, and {id,set} for weapon trees
  if (!Array.isArray(history)) return { allocatedNodes: [], weaponSets: {}, allocationOrder: [] };
  
  const allocated = new Set<number>();
  const allocationOrder: number[] = []; // Track order nodes were allocated
  const weaponSets: Record<number, number> = {}; // nodeId -> setNumber (1 or 2)
  
  for (const entry of history) {
    if (typeof entry === 'number') {
      // Simple node ID - add it
      if (!allocated.has(entry)) {
        allocated.add(entry);
        allocationOrder.push(entry);
      }
    } else if (entry && typeof entry === 'object') {
      // Check for add/remove operations
      if (Array.isArray(entry.add)) {
        entry.add.forEach((id: any) => {
          if (typeof id === 'number') {
            if (!allocated.has(id)) {
              allocated.add(id);
              allocationOrder.push(id);
            }
          } else if (id && typeof id === 'object' && typeof id.id === 'number') {
            if (!allocated.has(id.id)) {
              allocated.add(id.id); // Handle {id: X, set: Y} in add array
              allocationOrder.push(id.id);
            }
            if (typeof id.set === 'number') {
              weaponSets[id.id] = id.set;
            }
          }
        });
      }
      if (Array.isArray(entry.remove)) {
        entry.remove.forEach((id: any) => {
          if (typeof id === 'number') {
            allocated.delete(id);
            delete weaponSets[id]; // Remove weapon set info too
            // Remove from allocation order (last occurrence)
            const idx = allocationOrder.lastIndexOf(id);
            if (idx !== -1) {
              allocationOrder.splice(idx, 1);
            }
          }
        });
      }
      // Check for {id, set} format (weapon tree nodes)
      if (typeof entry.id === 'number' && entry.set !== undefined) {
        if (!allocated.has(entry.id)) {
          allocated.add(entry.id);
          allocationOrder.push(entry.id);
        }
        if (typeof entry.set === 'number') {
          weaponSets[entry.id] = entry.set;
        }
      }
    }
  }
  
  return {
    allocatedNodes: Array.from(allocated).sort((a, b) => a - b),
    weaponSets,
    allocationOrder, // Return allocation order for progressive navigation
  };
}

function toSkillSets(steps: MaxrollSkillStep[]): SkillSet[] {
  return (steps || []).map((step, stepIdx) => ({
    title: step.name || `Step ${stepIdx + 1}`,
    socketGroups: (step.skills || []).map((group, groupIdx) => ({
      slot: `Group ${groupIdx + 1}`,
      enabled: true,
      includeInFullDps: stepIdx === 0 && groupIdx === 0,
      label: group.note || step.name || `Group ${groupIdx + 1}`,
      gems: (group.gems || []).map((gem) => {
        const resolved = resolveGemName(gem);
        return {
          nameSpec: resolved.nameSpec,
          level: gem.level || 1,
          quality: gem.quality || 0,
          enabled: true,
          supportGem: resolved.isSupport,
          skillSetTitle: step.name,
          buildSource: 'maxroll' as const,
          gemVersion: gem.version, // Pass version for image lookup
          oldName: gem.oldName,
        } as GemInfo;
      }),
    } as GemSocketGroup)),
  }));
}

function toGemRequirements(skillSets: SkillSet[]): GemRequirement[] {
  const map = new Map<string, GemRequirement>();

  skillSets.forEach((set) => {
    set.socketGroups.forEach((group) => {
      group.gems.forEach((gem) => {
        const key = (gem.nameSpec || '').toLowerCase();
        if (!key) return;
        if (!map.has(key)) {
          map.set(key, {
            name: gem.nameSpec,
            level: gem.level,
            act: 1,
            isSupport: !!gem.supportGem,
            skillSetTitle: set.title,
          });
        }
      });
    });
  });

  return Array.from(map.values());
}

function toItemSets(setups: MaxrollItemSetup[]): ItemSet[] {
  if (!Array.isArray(setups) || setups.length === 0) return [];

  return setups.map((setup, setupIdx) => {
    const items: Record<string, Item> = {};
    const entries = Object.entries(setup.items || {});
    
    entries.forEach(([slot, itemData]: [string, any], itemIdx) => {
      // itemData is now the resolved item object from the database
      if (itemData && typeof itemData === 'object' && 'base' in itemData) {
        const stats = (itemData as any).stats || {};
        const mods = formatStatSection(stats.explicit);
        const implicitMods = formatStatSection(stats.implicit);

        const rawBase = typeof (itemData as any).base === 'string' ? (itemData as any).base.trim() : undefined;
        const rawName = typeof (itemData as any).name === 'string' ? (itemData as any).name.trim() : undefined;
        const rarity = typeof (itemData as any).rarity === 'string' ? (itemData as any).rarity : undefined;
        const rawBaseLeaf = rawBase ? rawBase.split('/').pop() : undefined;
        const hasExplicitName = Boolean(
          rawName &&
          rawName !== rawBase &&
          rawName !== rawBaseLeaf &&
          !rawName.startsWith('Metadata/')
        );

        const knownBase =
          hasExplicitName && rawName && (!rarity || rarity.toLowerCase() === 'unique')
            ? uniqueBase(rawName)
            : undefined;
        const baseTypeName = knownBase || humanizeBase(rawBase);
        const friendlyName = (hasExplicitName ? rawName : undefined) || baseTypeName || prettifySlot(slot);

        items[slot] = {
          id: setupIdx * 100 + itemIdx + 1,
          rawText: rawBase || '',
          name: friendlyName,
          baseName: hasExplicitName ? baseTypeName : undefined,
          rarity,
          mods: mods.length > 0 ? mods : undefined,
          implicitMods: implicitMods.length > 0 ? implicitMods : undefined,
        };
      } else {
        // Fallback for non-resolved items
        items[slot] = {
          id: setupIdx * 100 + itemIdx + 1,
          rawText: String(itemData ?? ''),
          name: prettifySlot(slot),
        };
      }
    });

    return {
      id: setupIdx + 1,
      title: setup.name || `Setup ${setupIdx + 1}`,
      items,
    } as ItemSet;
  });
}

function isSupportGem(id?: string): boolean {
  if (!id) return false;
  const lower = id.toLowerCase();
  return lower.includes('support');
}

const ARCHETYPE_SLOT_LABELS: Record<string, string> = {
  Body: 'Body Armour',
  Helmet: 'Helmet',
  Gloves: 'Gloves',
  Boots: 'Boots',
  Shield: 'Shield',
  Jewel: 'Jewel',
};

function humanizeBase(base: string | undefined): string | undefined {
  if (!base) return undefined;
  const trimmed = base.trim();
  if (!trimmed) return undefined;

  // Keep already human-readable base names (e.g. "Pilgrim Vestments", "Two-Stone Ring") untouched
  const isMetadataLike =
    trimmed.includes('/') ||
    /^Four[A-Z]/.test(trimmed) ||
    /^[A-Za-z]+\d+_?$/.test(trimmed) ||
    /^(Body|Helmet|Gloves|Boots|Shield|Jewel)(StrDexInt|StrDex|StrInt|DexInt|Str|Dex|Int)$/.test(trimmed);
  if (!isMetadataLike) {
    return trimmed;
  }

  const last = trimmed.split('/').pop() || trimmed;
  // Strip PoE2 internal "Four" + optional "Unique" prefixes and trailing tier digits/underscores
  const stripped = last
    .replace(/_+$/, '')
    .replace(/\d+$/, '')
    .replace(/^Four(?=[A-Z])/, '')
    .replace(/^Unique(?=[A-Z])/, '');

  const archetypeMatch = stripped.match(/^(Body|Helmet|Gloves|Boots|Shield|Jewel)(StrDexInt|StrDex|StrInt|DexInt|Str|Dex|Int)$/);
  if (archetypeMatch) {
    const slotLabel = ARCHETYPE_SLOT_LABELS[archetypeMatch[1]];
    const attrs = archetypeMatch[2].match(/Str|Dex|Int/g)?.join('/') || archetypeMatch[2];
    return `${slotLabel} (${attrs})`;
  }

  const flaskMatch = stripped.match(/^Flask(Life|Mana|Utility)$/);
  if (flaskMatch) {
    return `${flaskMatch[1]} Flask`;
  }

  return stripped
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function prettifySlot(slot: string): string {
  return slot.replace(/([a-z])([A-Z])/g, '$1 $2');
}

function toNumber(value: string | number): number {
  if (typeof value === 'number') return value;
  const parsed = parseInt(value, 10);
  return Number.isNaN(parsed) ? NaN : parsed;
}
