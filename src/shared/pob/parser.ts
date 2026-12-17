/**
 * Path of Building XML Parser
 * 
 * Parses decoded PoB XML to extract build information
 */

import { importGemName } from './importNames.js';
import { DOMParser } from '@xmldom/xmldom';
import { ParsedPobBuild, TreeSpec, GemSocketGroup, GemInfo, SkillSet, ItemSet, Item } from './types';
import { parseTreeUrl } from './treeParser';
import type { NodeLookup } from './treeSvg';
import { decodePobCode } from './decoder.js';
import {
  getNodeLookup,
  getSkillTree,
  LATEST_POE2_TREE,
  resolvePoe1TreeVersion,
  resolvePoe2TreeKey,
  type TreeVersionKey,
} from './treeLoader';

/**
 * Sanitize string to prevent XSS attacks
 * Converts HTML entities for basic XSS protection
 */
function sanitizeString(str: string | null | undefined, maxLength: number = 1000): string {
  if (!str) return '';
  
  // Convert to string and limit length
  let sanitized = String(str).substring(0, maxLength);
  
  // Strip characters that could cause HTML injection (<, >, ")
  // Note: do NOT encode apostrophes (') here — these strings are used as data keys
  // (gem name lookups, image path slugs) before HTML rendering. The escapeHtml()
  // function at render time handles all necessary HTML encoding. Encoding apostrophes
  // here breaks gems like "Sniper's Mark" whose names contain apostrophes.
  sanitized = sanitized
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  
  return sanitized.trim();
}

function parseId(value: string | null): number | undefined {
  const id = value?.trim();
  return id && /^\d+$/.test(id) && Number.isSafeInteger(Number(id)) ? Number(id) : undefined;
}

function parseNodeList(value: string | null): number[] {
  return (value || '').split(',').map(parseId).filter((id): id is number => id !== undefined);
}

// Both bundled early access graphs omit the class start IDs from their metadata.
const LEGACY_POE2_STARTS = new Set([44683, 47175, 50459, 50986, 54447, 61525]);

// Before 0.4, classId was the class's position in the patch's class list.
// These are the corresponding stable integer IDs from PoB's PassiveSpec.
const LEGACY_CLASS_IDS: Record<string, number[]> = {
  '0_1': [2, 6, 9, 1, 7, 10],
  '0_2': [2, 8, 6, 9, 1, 7, 10],
  '0_3': [2, 8, 6, 9, 1, 7, 10],
};

function readPoe2Overrides(xml: Element, spec: TreeSpec, lookup: NodeLookup | undefined): void {
  const allocated = new Set(spec.allocatedNodes);
  for (const set of [1, 2, 3]) {
    const element = xml.getElementsByTagName(`WeaponSet${set}`)[0];
    if (!element) continue;
    for (const id of parseNodeList(element.getAttribute('nodes'))) {
      if (allocated.has(id)) (spec.weaponSets ??= {})[id] = set;
    }
  }

  const overrides = xml.getElementsByTagName('Overrides')[0];
  if (overrides) {
    const setAttribute = (id: number, name: string) => {
      if (allocated.has(id) && (!lookup || lookup[id]?.text === 'Attribute')) {
        (spec.attributeOverrides ??= {})[id] = name;
      }
    };
    for (const entry of Array.from(overrides.getElementsByTagName('AttributeOverride'))) {
      const attributes = { strNodes: 'Strength', dexNodes: 'Dexterity', intNodes: 'Intelligence' };
      for (const [key, name] of Object.entries(attributes)) {
        for (const id of parseNodeList(entry.getAttribute(key))) setAttribute(id, name);
      }
      for (const other of Array.from(entry.getElementsByTagName('other'))) {
        const id = parseId(other.getAttribute('id'));
        const name = sanitizeString(other.getAttribute('dn'), 100);
        if (id !== undefined && name) setAttribute(id, name);
      }
    }
    for (const entry of Array.from(overrides.getElementsByTagName('VariantOverride'))) {
      const id = parseId(entry.getAttribute('nodeId'));
      const effect = parseId(entry.getAttribute('effectId'));
      if (id !== undefined && effect !== undefined && allocated.has(id) && lookup?.[id]?.variants?.[effect]) {
        (spec.variantOverrides ??= {})[id] = effect;
      }
    }
  }

  // Older links only record the chosen branch's children. Match PoB's
  // RestoreVariantsFromAllocations and leave conflicting choices unresolved.
  const inferred = new Map<number, number | null>();
  for (const id of allocated) {
    const requirement = lookup?.[id]?.variantRequirement;
    if (requirement?.effectId === undefined) continue;
    const { nodeId, effectId } = requirement;
    if (!allocated.has(nodeId) || spec.variantOverrides?.[nodeId] !== undefined) continue;
    const previous = inferred.get(nodeId);
    inferred.set(nodeId, previous === undefined || previous === effectId ? effectId : null);
  }
  for (const [id, effect] of inferred) {
    if (effect !== null) (spec.variantOverrides ??= {})[id] = effect;
  }
}

function readPoe2Spec(xml: Element, spec: TreeSpec, key: TreeVersionKey, buildClass: string, buildAscendancy: string) {
  // Only the 1.0 graph supplies stable class IDs and selectable variants.
  const tree = key === LATEST_POE2_TREE ? getSkillTree(key) : undefined;
  const internalClass = parseId(xml.getAttribute('classInternalId'));
  const patch = xml.getAttribute('treeVersion')?.replace('.', '_') || '';
  const classId = xml.hasAttribute('classId') && spec.classId !== undefined
    ? LEGACY_CLASS_IDS[patch]?.[spec.classId] ?? spec.classId
    : spec.classId;
  const internalAscendancy = xml.hasAttribute('ascendancyInternalId')
    ? sanitizeString(xml.getAttribute('ascendancyInternalId'), 100)
    : undefined;
  const character = tree?.classes.find(c => c.integerId === internalClass)
    ?? tree?.classes.find(c => c.integerId === classId)
    ?? tree?.classes.find(c => internalAscendancy && c.ascendancyIds?.includes(internalAscendancy))
    ?? tree?.classes.find(c => c.name === buildClass);
  spec.classId = character?.integerId ?? internalClass ?? classId;
  if (internalAscendancy !== undefined) {
    spec.ascendancyInternalId = internalAscendancy;
    const index = character?.ascendancyIds?.indexOf(internalAscendancy) ?? -1;
    if (!internalAscendancy) spec.ascendClassId = 0;
    else if (index !== -1) spec.ascendClassId = index + 1;
  } else if (character && !xml.hasAttribute('ascendClassId') && !spec.parsedUrl) {
    spec.ascendClassId = character.ascendancies.indexOf(buildAscendancy) + 1;
  }

  // XML can include free starts and more than the URL's 255-node limit.
  // Preserve starts for connectivity but never count them as spent points.
  const starts = tree ? new Set(tree.classes.map(c => Number(c.startNodeId))) : LEGACY_POE2_STARTS;
  const hasStart = spec.allocatedNodes.some(id => starts.has(id));
  const lookup = tree || spec.parsedUrl || hasStart ? getNodeLookup(key) : undefined;
  const isPaid = (id: number) => !starts.has(id) && lookup?.[id]?.k !== 'Ascendancy_Start';
  const xmlNodes = [...new Set(spec.allocatedNodes.filter(id => !lookup || lookup[id]))];
  const paid = xmlNodes.filter(isPaid);
  const urlIds = new Set(spec.parsedUrl?.nodes.filter(id => lookup?.[id] && isPaid(Number(id))));
  const urlNodes = [...urlIds];
  spec.allocatedNodes = paid.length ? xmlNodes : urlNodes.map(Number);
  spec.nodeCount = paid.length || urlNodes.length;
  if (spec.parsedUrl) {
    // Keep URL ordering when the URL and XML agree. Otherwise the XML
    // allocation is authoritative, as it is in PoB's PassiveSpec:Load.
    const matchesXml = paid.length === urlIds.size && paid.every(id => urlIds.has(String(id)));
    spec.parsedUrl.nodes = paid.length && !matchesXml ? paid.map(String) : urlNodes;
  }
  if (spec.nodeCount) readPoe2Overrides(xml, spec, lookup);
  return character;
}

export async function parsePobCode(code: string, gameVersion: 'poe1' | 'poe2' = 'poe1'): Promise<ParsedPobBuild | null> {
  try {
    // Decode Base64 + Zlib (now handles pobb.in URLs)
    const xmlString = await decodePobCode(code);
    if (!xmlString) {
      return null;
    }

    // Parse XML
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlString, 'text/xml');

    // Extract build info
    const build = doc.getElementsByTagName('Build')[0];
    if (!build) {
      console.error('[PoB Parser] No <Build> element found');
      return null;
    }

    // Sanitize all user-controlled strings to prevent XSS
    let className = sanitizeString(build.getAttribute('className'), 100);
    let ascendancyName = sanitizeString(build.getAttribute('ascendClassName'), 100);
    const level = parseInt(build.getAttribute('level') || '1', 10);
    const mainSocketGroup = parseInt(build.getAttribute('mainSocketGroup') || '1', 10);

    const pobRoot = doc.documentElement;
    const isPoe2 = gameVersion === 'poe2' || pobRoot.tagName === 'PathOfBuilding2';
    const characterName = sanitizeString(pobRoot.getAttribute('characterName'), 100);

    const specElements = Array.from(doc.getElementsByTagName('Spec'));
    const treeSpecs: TreeSpec[] = [];
    let treeVersion: TreeVersionKey = isPoe2 ? LATEST_POE2_TREE : resolvePoe1TreeVersion(
      specElements.find(s => s.getAttribute('treeVersion'))?.getAttribute('treeVersion') || undefined
    );

    for (const [i, spec] of specElements.entries()) {
      const title = sanitizeString(spec.getAttribute('title') || `Tree ${i + 1}`, 200);
      const nodes = spec.getAttribute('nodes') || '';
      const allocatedNodes = parseNodeList(nodes);
      const url = spec.getElementsByTagName('URL')[0]?.textContent?.trim();
      let parsedUrl;
      if (url) {
        try {
          parsedUrl = parseTreeUrl(url);
        } catch (error) {
          console.error(`[PoB Parser] Failed to parse tree URL for "${title}":`, error);
        }
      }
      if (!allocatedNodes.length && !parsedUrl?.nodes.length) continue;

      const patch = spec.getAttribute('treeVersion') || undefined;
      const key: TreeVersionKey = isPoe2 ? resolvePoe2TreeKey(patch, 'pob', parsedUrl?.version)
        : resolvePoe1TreeVersion(patch || treeVersion);
      const current: TreeSpec = {
        title, nodes, url, allocatedNodes, parsedUrl,
        classId: parseId(spec.getAttribute('classId')) ?? parsedUrl?.classId ?? 0,
        ascendClassId: parseId(spec.getAttribute('ascendClassId')) ?? parsedUrl?.ascendancyId ?? 0,
      };
      if (isPoe2) {
        const character = readPoe2Spec(spec, current, key, className, ascendancyName);
        if (character && current.nodeCount && !treeSpecs.length) {
          className ||= character.name;
          ascendancyName ||= character.ascendancies[(current.ascendClassId ?? 0) - 1] || '';
        }
      } else {
        if (parsedUrl) {
          const lookup = getNodeLookup(key);
          parsedUrl.nodes = parsedUrl.nodes.filter(id => lookup[id] !== undefined);
        }
        current.nodeCount = url ? parsedUrl?.nodes.length : allocatedNodes.length;
      }
      if (!current.nodeCount) continue;

      // The first playable spec sets the default. Mixed builds store only exceptions.
      if (!treeSpecs.length) treeVersion = key;
      if (key !== treeVersion) current.treeVersion = key;
      treeSpecs.push(current);
    }

    if (treeSpecs.length === 0) {
      console.error('[PoB Parser] No playable tree specs found');
      return null;
    }

    // Extract gem skill sets (per-act presets)
    const skillSets = extractSkillSets(doc, isPoe2);

    // Collect ALL gems from ALL skill sets (not just the first), fallback to legacy <Skills>
    let gems: GemSocketGroup[] = [];
    if (skillSets.length > 0) {
      // Flatten all socketGroups from all skillSets into one array
      gems = skillSets.flatMap(skillSet => skillSet.socketGroups);
    } else {
      // Fallback to legacy <Skills> element if no skillSets found
      gems = extractSocketGroups(doc.getElementsByTagName('Skills')[0] || null, undefined, isPoe2);
    }

    // Extract notes from <Notes> element
    const notesElement = doc.getElementsByTagName('Notes')[0];
    // Notes can be large but we sanitize them (keep max 50KB)
    const rawNotes = notesElement?.textContent?.trim() || undefined;
    const notes = rawNotes ? sanitizeString(rawNotes, 50000) : undefined;

    // Extract item sets
    const itemSets = extractItemSets(doc);

    console.log(`[PoB Parser] Found ${treeSpecs.length} tree specs:`, treeSpecs.map(s => s.title));
    if (notes) {
      console.log(`[PoB Parser] Found notes (${notes.length} characters)`);
    }
    if (itemSets.length > 0) {
      console.log(`[PoB Parser] Found ${itemSets.length} item sets`);
    }

    return {
      className,
      ascendancyName,
      level,
      characterName,
      mainSocketGroup,
      treeSpecs,
      gems,
      skillSets,
      itemSets,
      treeVersion,
      notes
    };
  } catch (error) {
    console.error('[PoB Parser] Failed to parse:', error);
    return null;
  }
}

function extractSkillSets(doc: Document, isPoe2: boolean = false): SkillSet[] {
  const result: SkillSet[] = [];
  const skillSetElements = Array.from(doc.getElementsByTagName('SkillSet'));

  skillSetElements.forEach((skillSetElement, index) => {
    const title =
      skillSetElement.getAttribute('title') ||
      skillSetElement.getAttribute('name') ||
      `Skill Set ${index + 1}`;

    const socketGroups = extractSocketGroups(skillSetElement, title, isPoe2); // Pass title to extractSocketGroups
    if (socketGroups.length > 0) {
      result.push({ title, socketGroups });
    }
  });

  return result;
}

/**
 * Extract gem socket groups from a given container element (could be <Skills> or <SkillSet>).
 * @param container The XML element containing <Skill> elements
 * @param skillSetTitle Optional title of the skillSet this belongs to (e.g. "Act 1", "Early maps")
 * @returns Array of GemSocketGroup objects
 */
function extractSocketGroups(container: Element | null, skillSetTitle?: string, isPoe2: boolean = false): GemSocketGroup[] {
  const socketGroups: GemSocketGroup[] = [];
  if (!container) {
    return socketGroups;
  }

  const skillElements = Array.from(container.getElementsByTagName('Skill'));

  skillElements.forEach((skillElement) => {
    // Only consider direct children to avoid duplicates from nested skill groups
    if (skillElement.parentNode !== container) {
      return;
    }

    const slot = skillElement.getAttribute('slot') || '';
    const enabled = skillElement.getAttribute('enabled') !== 'false';
    const includeInFullDps = skillElement.getAttribute('includeInFullDPS') !== 'false';

    const gems: GemInfo[] = [];
    const gemElements = Array.from(skillElement.getElementsByTagName('Gem'));

    gemElements.forEach((gemElement) => {
      if (gemElement.parentNode !== skillElement) {
        return;
      }

      const rawNameSpec = sanitizeString(gemElement.getAttribute('nameSpec') || '', 200);
      const rawGemId = sanitizeString(gemElement.getAttribute('gemId') || '', 200);
      const resolvedGem = importGemName(rawNameSpec || rawGemId, isPoe2);
      const nameSpec = resolvedGem?.name || rawNameSpec || rawGemId;
      const level = parseInt(gemElement.getAttribute('level') || '1', 10);
      const quality = parseInt(gemElement.getAttribute('quality') || '0', 10);
      const gemEnabled = gemElement.getAttribute('enabled') !== 'false';
      const skillId = sanitizeString(gemElement.getAttribute('skillId') || '', 200) || undefined;
      const supportGem =
        gemElement.getAttribute('supportGem') === 'true' ||
        resolvedGem?.isSupport === true ||
        (!isPoe2 && !!rawGemId && importGemName(rawGemId, false)?.isSupport === true) ||
        /^Metadata\/Items\/Gems\/SupportGem/i.test(rawGemId);

      if (!nameSpec) {
        return;
      }

      gems.push({
        nameSpec,
        level,
        quality,
        enabled: gemEnabled,
        skillId,
        supportGem,
        skillSetTitle // Add the skillSet title to each gem
      });
    });

    if (gems.length === 0) {
      return;
    }

    // Create label based on main gem (first non-support gem, or first gem)
    const mainGem = gems.find(g => !g.supportGem && !g.nameSpec.startsWith('Support:') && !/\s+Support$/i.test(g.nameSpec)) || gems[0];
    const label = mainGem.nameSpec.replace(/^Support:\s*/, '');

    socketGroups.push({
      slot,
      enabled,
      includeInFullDps,
      gems,
      label
    });
  });

  return socketGroups;
}

function extractItemSets(doc: Document): ItemSet[] {
  const result: ItemSet[] = [];
  const itemSetElements = Array.from(doc.getElementsByTagName('ItemSet'));

  // If no explicit ItemSet elements, try to extract from root Items element (single-set builds)
  if (itemSetElements.length === 0) {
    const itemsElement = doc.getElementsByTagName('Items')[0];
    if (itemsElement) {
      const items: Record<string, Item> = {};
      const usedItemIds = new Set<number>();
      const slotElements = Array.from(itemsElement.getElementsByTagName('Slot'));

      slotElements.forEach((slotElement) => {
        const slotName = slotElement.getAttribute('name') || '';
        const itemId = parseInt(slotElement.getAttribute('itemId') || '0', 10);

        if (!slotName || !itemId) {
          return;
        }

        const itemElement = findItemById(doc, itemId);
        if (!itemElement) {
          return;
        }

        const rawText = itemElement.textContent || '';
        const item = parseItemText(itemId, rawText);
        items[slotName] = item;
        usedItemIds.add(itemId);
      });

      // Try to merge in tree-slotted jewels from the first Spec
      try {
        const normalize = (s: string) => (s || '')
          .toLowerCase()
          .replace(/[()\[\]]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        const isJewelish = (name?: string, base?: string) => {
          const n = (name || '').toLowerCase();
          const b = (base || '').toLowerCase();
          return n.includes('jewel') || b.includes('jewel');
        };

        const specEls = Array.from(doc.getElementsByTagName('Spec'));
        const firstSpec = specEls[0]; // Use first spec for single-set builds
        if (firstSpec) {
          const socketsEl = firstSpec.getElementsByTagName('Sockets')[0];
          if (socketsEl) {
            const socketEls = Array.from(socketsEl.getElementsByTagName('Socket'));
            let jewelIndex = Object.keys(items).filter(k => k.startsWith('Jewel')).length + 1;
            for (const se of socketEls) {
              const idAttr = se.getAttribute('itemId');
              if (!idAttr) continue;
              const jid = parseInt(idAttr, 10);
              if (!jid || usedItemIds.has(jid)) continue;
              const itemElement = findItemById(doc, jid);
              if (!itemElement) continue;
              const rawText = itemElement.textContent || '';
              const parsed = parseItemText(jid, rawText);
              if (!isJewelish(parsed.name, parsed.baseName)) continue;
              const key = `Jewel ${jewelIndex++}`;
              items[key] = parsed;
              usedItemIds.add(jid);
            }
          }
        }
      } catch {}

      // Only add the default set if there are actually items
      if (Object.keys(items).length > 0) {
        result.push({
          id: 1,
          title: 'Gear',
          useSecondWeaponSet: false,
          items
        });
      }
    }
    return result;
  }

  itemSetElements.forEach((itemSetElement) => {
    const id = parseInt(itemSetElement.getAttribute('id') || '1', 10);
    const title = itemSetElement.getAttribute('title') || `Gear Set ${id}`;
    const useSecondWeaponSet = itemSetElement.getAttribute('useSecondWeaponSet') === 'true';

  const items: Record<string, Item> = {};
  const usedItemIds = new Set<number>();
    const slotElements = Array.from(itemSetElement.getElementsByTagName('Slot'));

    slotElements.forEach((slotElement) => {
      const slotName = slotElement.getAttribute('name') || '';
      const itemId = parseInt(slotElement.getAttribute('itemId') || '0', 10);

      if (!slotName || !itemId) {
        return;
      }

      // Find the corresponding item element
      const itemElement = findItemById(doc, itemId);
      if (!itemElement) {
        return;
      }

      const rawText = itemElement.textContent || '';
      const item = parseItemText(itemId, rawText);
      items[slotName] = item;
      usedItemIds.add(itemId);
    });

    // Merge in tree-slotted jewels from the best-matching Spec's <Sockets>
    // This keeps ONLY actually slotted jewels for the selected set (no synthetic unslotted jewels),
    // and captures Cluster/Unique/Timeless jewels placed on the passive tree.
    try {
      const itemSetTitle = title;
      const normalize = (s: string) => (s || '')
        .toLowerCase()
        .replace(/[()\[\]]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const isJewelish = (name?: string, base?: string) => {
        const n = (name || '').toLowerCase();
        const b = (base || '').toLowerCase();
        return n.includes('jewel') || b.includes('jewel');
      };

      const normalizedSet = normalize(itemSetTitle);
      const specEls = Array.from(doc.getElementsByTagName('Spec'));
      let bestSpec: Element | null = null;
      let bestScore = -1;
      const setTokens = new Set(normalizedSet.split(' ').filter(Boolean));
      for (const sp of specEls) {
        const st = normalize(sp.getAttribute('title') || '');
        let score = 0;
        if (st === normalizedSet) {
          score = 100; // exact
        } else {
          const tokens = new Set(st.split(' ').filter(Boolean));
          for (const t of setTokens) if (tokens.has(t)) score++;
        }
        if (score > bestScore) { bestScore = score; bestSpec = sp; }
      }
      if (bestSpec) {
        const socketsEl = bestSpec.getElementsByTagName('Sockets')[0];
        if (socketsEl) {
          const socketEls = Array.from(socketsEl.getElementsByTagName('Socket'));
          // Start numbering after existing Jewels to keep stable ordering
          let jewelIndex = Object.keys(items).filter(k => k.startsWith('Jewel')).length + 1;
          for (const se of socketEls) {
            const idAttr = se.getAttribute('itemId');
            if (!idAttr) continue;
            const jid = parseInt(idAttr, 10);
            if (!jid || usedItemIds.has(jid)) continue; // avoid duping abyssal socket items etc.
            const itemElement = findItemById(doc, jid);
            if (!itemElement) continue;
            const rawText = itemElement.textContent || '';
            const parsed = parseItemText(jid, rawText);
            if (!isJewelish(parsed.name, parsed.baseName)) continue; // safety: only jewels
            const key = `Jewel ${jewelIndex++}`;
            items[key] = parsed;
            usedItemIds.add(jid);
          }
        }
      }
    } catch {}

    result.push({
      id,
      title,
      useSecondWeaponSet,
      items
    });
  });

  return result;
}

function findItemById(doc: Document, itemId: number): Element | null {
  const items = Array.from(doc.getElementsByTagName('Item'));
  return items.find(item => parseInt(item.getAttribute('id') || '0', 10) === itemId) || null;
}

function parseItemText(id: number, rawText: string): Item {
  const lines = rawText.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  
  // Helper: remove PoB decorator tokens like {variant:}, {range:}, {crafted}, {exarch}, etc.
  const cleanDecorators = (s: string) => s.replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim();

  // Helper: determine if a line is metadata/noise that shouldn't be displayed as a mod
  const isNoiseLine = (line: string) => {
    const trimmed = line.trim();
    const lower = trimmed.toLowerCase();
    // Drop lines that are ONLY decorator tokens like {range:...} or {tags:...}
    if (/^\{[^}]+\}$/.test(trimmed)) return true;
    return (
      // PoB inline metadata and tags (plain forms). We intentionally DO NOT drop lines that START with
      // brace-wrapped tokens like {range:}{tags:} when they also contain real mod text; those will be
      // cleaned by cleanDecorators below.
      lower.startsWith('tags:') ||
      lower.startsWith('range:') ||
      lower.startsWith('levelreq:') || lower.startsWith('radius:') ||
      lower.startsWith('limited to:') || lower.startsWith('unique id:') ||
      lower.startsWith('league:') ||
      // Influences / flags
      lower.startsWith('shaper item') || lower.startsWith('elder item') ||
      lower.startsWith('crusader item') || lower.startsWith('hunter item') ||
      lower.startsWith('redeemer item') || lower.startsWith('warlord item') ||
      lower.startsWith('searing exarch item') || lower.startsWith('eater of worlds item') ||
      lower === 'corrupted' || lower === 'mirrored' || lower === 'unidentified' ||
      lower === 'fractured item' || lower === 'synthesised item' || lower === 'split' ||
      // Crafting/affix metadata
      lower.startsWith('crafted:') || lower.startsWith('prefix:') || lower.startsWith('suffix:') ||
      // Requirements block
      lower.startsWith('requirements:') || lower.startsWith('requires ') ||
      // PoE2 Rune display boilerplate
      lower.startsWith('rune:') ||
      // Variant/catalyst metadata lines (NOT the inline {variant:} tokens already stripped above)
      lower.startsWith('variant:') || lower.startsWith('selected variant:') ||
      lower.startsWith('has alt variant') || lower.startsWith('selected alt variant') ||
      lower.startsWith('catalyst:') || lower.startsWith('catalystquality:') ||
      // Base percentile/stat scaffolding often emitted by PoB exports
      lower.startsWith('armourbasepercentile:') || lower.startsWith('evasionbasepercentile:') ||
      lower.startsWith('energyshieldbasepercentile:') || lower.startsWith('wardbasepercentile:') ||
      // Base defence lines (not real mods)
      lower.startsWith('armour:') || lower.startsWith('evasion:') ||
      lower.startsWith('energy shield:') || lower.startsWith('ward:')
    );
  };
  
  let name: string | undefined;
  let baseName: string | undefined;
  let rarity: string | undefined;
  let itemLevel: number | undefined;
  let quality: number | undefined;
  let sockets: string | undefined;
  let variant: number | undefined;
  const mods: string[] = [];
  const implicitMods: string[] = [];
  const craftedMods: string[] = [];

  let section: 'header' | 'implicit' | 'explicit' = 'header';
  let implicitRemaining: number | undefined;
  let nameLineCount = 0;
  const selectedVariants = new Set<number>();

  // Helper: check if a line with {variant:x[,y]} includes any selected variant
  const matchesSelectedVariant = (line: string) => {
    if (selectedVariants.size === 0) return true; // If none selected, keep the line
    const variantMatches = line.match(/\{variant:([^}]+)\}/g);
    if (!variantMatches) return true; // No variant gating on this line
    // If any variant group includes a selected one, keep
    for (const m of variantMatches) {
      const list = m.replace(/\{variant:|\}/g, '').split(',').map(v => parseInt(v.trim(), 10)).filter(n => !isNaN(n));
      if (list.some(v => selectedVariants.has(v))) return true;
    }
    return false;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    
    // Capture selected variant number(s) early (don't keep the line)
    if (/^Selected (?:Alt )?Variant(?:\s+\w+)?:/i.test(line)) {
      const m = line.match(/:\s*(\d+)/);
      if (m) selectedVariants.add(parseInt(m[1], 10));
      continue;
    }

    // Skip metadata/noise lines entirely
    if (isNoiseLine(line)) {
      continue;
    }
    
    // Metadata lines
    if (line.startsWith('Rarity:')) {
      rarity = line.substring(7).trim();
      continue;
    }
    if (line.startsWith('Item Level:')) {
      itemLevel = parseInt(line.substring(11).trim(), 10);
      continue;
    }
    if (line.startsWith('Quality:')) {
      const match = line.match(/Quality:\s*\+?(\d+)/);
      if (match) {
        quality = parseInt(match[1], 10);
      }
      continue;
    }
    if (line.startsWith('Sockets:')) {
      sockets = line.substring(8).trim();
      continue;
    }
    // Capture inline variant marker but don't drop the rest of the line (mods often follow)
    if (line.includes('{variant:')) {
      const match = line.match(/\{variant:(\d+)\}/);
      if (match) {
        variant = parseInt(match[1], 10);
      }
      // don't continue; we'll clean decorators below and keep the remaining text as a mod
    }
    if (line.startsWith('Implicits:') || line.startsWith('Implicit:')) {
      // Use the count to determine how many subsequent lines belong to implicits
      const m = line.match(/Implicits?:\s*(\d+)/i);
      if (m) {
        implicitRemaining = parseInt(m[1], 10);
        // If there are zero implicits, do NOT enter implicit section
        section = implicitRemaining > 0 ? 'implicit' : 'explicit';
      } else {
        // Fallback: if no count found, assume implicit block begins
        section = 'implicit';
      }
      continue;
    }
    // Separator line (dashes) indicates transition from implicits to explicits
    if (line.match(/^-+$/)) {
      if (section === 'implicit') {
        section = 'explicit';
      }
      continue;
    }
    
    // Name lines (PoB emits 2 lines [name, base] for Rare/Unique/Relic and 1 line for Normal/Magic)
    const normalizedRarity = rarity?.toUpperCase();
    const maxNameLines = normalizedRarity === 'NORMAL' || normalizedRarity === 'MAGIC' ? 1 : 2;
    if (section === 'header' && nameLineCount < maxNameLines && !line.startsWith('{') && !line.includes(':') && !line.includes('+') && !line.includes('%') && !line.match(/^\d/)) {
      if (nameLineCount === 0) {
        name = line;
      } else if (nameLineCount === 1) {
        baseName = line;
      }
      nameLineCount++;
      continue;
    }
    
    // Once we have the name(s), transition to explicit section
    if (section === 'header' && nameLineCount > 0) {
      section = 'explicit';
    }
    
    // Mod lines - only add if not a metadata line
    const isCrafted = /\{crafted\}/i.test(line);
    if (section === 'implicit') {
      // Count every implicit line against Implicits: N even when variant-filtered
      if (matchesSelectedVariant(line)) {
        const cleaned = cleanDecorators(line);
        if (cleaned) {
          implicitMods.push(cleaned);
        }
      }
      if (typeof implicitRemaining === 'number') {
        implicitRemaining = Math.max(0, implicitRemaining - 1);
        if (implicitRemaining === 0) {
          section = 'explicit';
        }
      }
      continue;
    }

    // Respect selected variant gating
    if (!matchesSelectedVariant(line)) {
      continue;
    }

    const cleaned = cleanDecorators(line);
    if (!cleaned) {
      continue;
    }
    if (isCrafted) {
      craftedMods.push(cleaned);
    } else if (section === 'explicit') {
      mods.push(cleaned);
    }
  }

  // De-duplicate mods within each section after cleaning
  const uniq = (arr: string[]) => Array.from(new Set(arr));
  const finalImplicit = uniq(implicitMods);
  const finalMods = uniq(mods);
  const finalCrafted = uniq(craftedMods);

  return {
    id,
    rawText: sanitizeString(rawText, 5000), // Limit item text size
    name: sanitizeString(name, 200),
    baseName: sanitizeString(baseName, 200),
    rarity: sanitizeString(rarity, 50),
    itemLevel,
    quality,
    sockets,
    variant,
    mods: finalMods.length > 0 ? finalMods : undefined,
    implicitMods: finalImplicit.length > 0 ? finalImplicit : undefined,
    craftedMods: finalCrafted.length > 0 ? finalCrafted : undefined
  };
}
