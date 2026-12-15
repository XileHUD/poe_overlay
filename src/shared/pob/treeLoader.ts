/**
 * Passive Tree Template Loader
 *
 * Lazily loads processed tree JSON and generates SVG templates + node lookups
 * on demand, caching each version independently.
 * Supports both PoE1 (3.26 through 3.30) and PoE2 (legacy, v4.4, 1.0) trees.
 */

import { loadLevelingData } from './levelingData';
import { SkillTreeData, NodeLookup, buildTemplate } from './treeSvg';
// Type-only imports ensure `tsc` (resolveJsonModule) emits the processed tree JSON
// assets into dist/data/leveling-data/trees/ without loading them at module import time.
import type _tree326 from '../../data/leveling-data/trees/3_26_processed.json';
import type _tree327 from '../../data/leveling-data/trees/3_27_processed.json';
import type _tree328 from '../../data/leveling-data/trees/3_28_processed.json';
import type _tree329 from '../../data/leveling-data/trees/3_29_processed.json';
import type _tree330 from '../../data/leveling-data/trees/3_30_processed.json';
import type _treePoe2Legacy from '../../data/leveling-data/trees/poe2_processed.json';
import type _treePoe2v44 from '../../data/leveling-data/trees/poe2_4.4_processed.json';
import type _treePoe210 from '../../data/leveling-data/trees/poe2_1.0_processed.json';

const POE1_TREE_FILES = {
  '3_26': '3_26',
  '3_27': '3_27',
  '3_28': '3_28',
  '3_29': '3_29',
  '3_30': '3_30',
};

export type Poe1TreeVersion = keyof typeof POE1_TREE_FILES;
export const LATEST_POE1_TREE: Poe1TreeVersion = '3_30';
export type Poe2TreeVersion = 'legacy' | 'v4.4' | '1.0';
export type TreeVersionKey = Poe1TreeVersion | `poe2_${Poe2TreeVersion}`;
export const LATEST_POE2_TREE = 'poe2_1.0';
export type TreeTemplate = ReturnType<typeof buildTemplate>;

const TREE_FILES: Record<TreeVersionKey, string> = {
  ...POE1_TREE_FILES,
  poe2_legacy: 'poe2',
  'poe2_v4.4': 'poe2_4.4',
  'poe2_1.0': 'poe2_1.0',
};

const nodeLookupCache: Partial<Record<TreeVersionKey, NodeLookup>> = {};
const templateCache: Partial<Record<TreeVersionKey, TreeTemplate>> = {};

/**
 * Normalize a PoE1 tree version string to a supported key.
 */
export function resolvePoe1TreeVersion(
  treeVersion?: string,
  fallback: Poe1TreeVersion = LATEST_POE1_TREE
): Poe1TreeVersion {
  // PoB stores keys like 3_29. Also accept display and patch versions like 3.29.1.
  const match = typeof treeVersion === 'string' && /^3[._](\d{2})(?:[._]\d+[a-z]?)?$/.exec(treeVersion.trim());
  const key = match && `3_${match[1]}`;
  return key && Object.hasOwn(POE1_TREE_FILES, key) ? key as Poe1TreeVersion : fallback;
}

/**
 * PoB's URL version describes the binary encoding. The XML treeVersion identifies
 * the actual game patch, even when early access and release specs both use v6.
 */
export function resolvePoe2TreeKey(
  treeVersion?: string,
  buildSource?: 'pob' | 'mobalytics' | 'maxroll',
  pobUrlVersion?: number
): TreeVersionKey {
  if (buildSource === 'mobalytics' || buildSource === 'maxroll') return LATEST_POE2_TREE;

  const version = typeof treeVersion === 'string'
    ? treeVersion.trim().toLowerCase().replace(/^poe2_/, '').replace(/^v/, '').replaceAll('_', '.')
    : '';
  if (version === 'legacy') return 'poe2_legacy';
  if (version === '4.4') return 'poe2_v4.4';
  const patch = /^([01])\.(\d+)(?:\.\d+)?[a-z]?$/.exec(version);
  if (patch) {
    if (patch[1] === '1') return LATEST_POE2_TREE;
    return Number(patch[2]) < 4 ? 'poe2_legacy' : 'poe2_v4.4';
  }

  if (pobUrlVersion !== undefined && pobUrlVersion <= 4) return 'poe2_legacy';
  // Older saved PoE2 builds used the PoE1 default as a placeholder.
  if (/^3\.\d{2}$/.test(version)) return 'poe2_v4.4';
  return LATEST_POE2_TREE;
}

/**
 * Lazily load and cache the processed skill tree JSON for a single version.
 */
export function getSkillTree(version: TreeVersionKey): SkillTreeData {
  return loadLevelingData<SkillTreeData>(`trees/${TREE_FILES[version]}_processed.json`);
}

/**
 * Lazily build and cache the flattened node lookup for a single version
 * without generating its SVG template.
 */
export function getNodeLookup(version: TreeVersionKey): NodeLookup {
  const cached = nodeLookupCache[version];
  if (cached) {
    return cached;
  }
  const treeData = getSkillTree(version);
  const lookup: NodeLookup = Object.assign(
    {},
    ...treeData.graphs.map((graph) => graph.nodes)
  );
  nodeLookupCache[version] = lookup;
  return lookup;
}

/**
 * Lazily generate and cache the SVG template for a single version.
 */
export function getTreeTemplate(version: TreeVersionKey): TreeTemplate {
  const cached = templateCache[version];
  if (cached) {
    return cached;
  }
  const treeData = getSkillTree(version);
  const lookup = getNodeLookup(version);
  const template = buildTemplate(treeData, lookup);
  templateCache[version] = template;
  return template;
}
