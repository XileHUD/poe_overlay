/**
 * Passive Tree Template Loader
 *
 * Lazily loads processed tree JSON and generates SVG templates + node lookups
 * on demand, caching each version independently.
 * Supports both PoE1 (3.26, 3.27, 3.28) and PoE2 (Legacy, v4.4+) trees.
 */

import { loadLevelingData } from './levelingData';
import { SkillTreeData, NodeLookup, buildTemplate } from './treeSvg';
// Type-only imports ensure `tsc` (resolveJsonModule) emits the processed tree JSON
// assets into dist/data/leveling-data/trees/ without loading them at module import time.
import type _tree326 from '../../data/leveling-data/trees/3_26_processed.json';
import type _tree327 from '../../data/leveling-data/trees/3_27_processed.json';
import type _tree328 from '../../data/leveling-data/trees/3_28_processed.json';
import type _treePoe2Legacy from '../../data/leveling-data/trees/poe2_processed.json';
import type _treePoe2v44 from '../../data/leveling-data/trees/poe2_4.4_processed.json';

export type Poe1TreeVersion = '3_26' | '3_27' | '3_28';
export type Poe2TreeVersion = 'legacy' | 'v4.4';
export type TreeVersionKey = Poe1TreeVersion | 'poe2_legacy' | 'poe2_v4.4';
export type TreeTemplate = ReturnType<typeof buildTemplate>;

const TREE_FILES: Record<TreeVersionKey, string> = {
  '3_26': '3_26',
  '3_27': '3_27',
  '3_28': '3_28',
  poe2_legacy: 'poe2',
  'poe2_v4.4': 'poe2_4.4'
};

const nodeLookupCache: Partial<Record<TreeVersionKey, NodeLookup>> = {};
const templateCache: Partial<Record<TreeVersionKey, TreeTemplate>> = {};

/**
 * Normalize a PoE1 tree version string to a supported key.
 */
export function resolvePoe1TreeVersion(
  treeVersion?: string,
  fallback: Poe1TreeVersion = '3_26'
): Poe1TreeVersion {
  if (treeVersion === '3_28' || treeVersion === '3_27' || treeVersion === '3_26') {
    return treeVersion;
  }
  return fallback;
}

/**
 * Resolve which PoE2 tree version to use without loading JSON or building SVGs.
 */
export function resolvePoe2TreeVersion(
  allocatedNodes: readonly (number | string)[] | null | undefined,
  buildSource?: 'pob' | 'mobalytics' | 'maxroll',
  pobUrlVersion?: number
): Poe2TreeVersion {
  if (!allocatedNodes || allocatedNodes.length === 0) {
    // Default to latest for empty builds
    return 'v4.4';
  }

  // For Mobalytics/Maxroll imports: always use NEW tree (their data is current)
  if (buildSource === 'mobalytics' || buildSource === 'maxroll') {
    return 'v4.4';
  }

  // For PoB imports with URL version info: version 4 is legacy, future versions use new tree
  if (buildSource === 'pob' && typeof pobUrlVersion === 'number') {
    if (pobUrlVersion <= 4) {
      return 'legacy';
    }
    return 'v4.4';
  }

  // Default to NEW tree when no version indicators are present
  return 'v4.4';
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
