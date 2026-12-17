/**
 * Path of Building Integration - Type Definitions
 * 
 * Reference: https://github.com/PathOfBuildingCommunity/PathOfBuilding
 * Format: Base64(Zlib(XML))
 */

export interface ParsedPobBuild {
  className: string;
  ascendancyName: string;
  level: number;
  characterName: string;
  mainSocketGroup: number;
  // Multiple tree specs (Early Game, Act 5, End Game, etc.)
  treeSpecs: TreeSpec[];
  gems: GemSocketGroup[];
  skillSets?: SkillSet[];
  itemSets?: ItemSet[];
  treeVersion: string;
  notes?: string; // Build notes from PoB Notes tab
  notesSections?: Array<{ title: string; content: string }>; // Structured notes sections for dropdown (Mobalytics imports)
}

export interface ItemSet {
  id: number;
  title: string;
  useSecondWeaponSet?: boolean;
  items: Record<string, Item>; // Keyed by slot name
}

export interface Item {
  id: number;
  rawText: string; // Full item text from PoB
  name?: string;
  baseName?: string;
  rarity?: string; // Normal, Magic, Rare, Unique
  itemLevel?: number;
  quality?: number;
  sockets?: string;
  variant?: number;
  mods?: string[]; // Explicit mods
  implicitMods?: string[]; // Implicit mods
  craftedMods?: string[]; // Crafted mods
}

export interface TreeSpec {
  title: string; // "Early Game", "Act 5", "End Game", etc.
  treeVersion?: string; // Override for a spec from a different patch
  nodes: string; // Comma-separated node IDs
  url?: string; // Tree URL in PoB format
  allocatedNodes: number[];
  nodeCount?: number; // Total number of allocated nodes (for smart naming and fallback detection)
  classId?: number;
  ascendClassId?: number;
  ascendancyInternalId?: string; // PoE2 stable ID, empty for an unascended spec
  attributeOverrides?: Record<number, string>; // PoE2 node ID -> chosen attribute
  variantOverrides?: Record<number, number>; // PoE2 node ID -> selected effect ID
  weaponSets?: Record<number, number>; // PoE2 node ID -> weapon set number
  maxrollHistory?: any[]; // For Maxroll imports: original progressive history for navigation
  // Parsed URL data
  parsedUrl?: {
    version: number;
    classId: number;
    ascendancyId: number;
    nodes: string[];
    masteries: Record<string, string>;
  };
}

export interface GemSocketGroup {
  slot: string;
  enabled: boolean;
  includeInFullDps: boolean;
  gems: GemInfo[];
  label?: string; // Optional label for the socket group
}

export interface SkillSet {
  title: string;
  socketGroups: GemSocketGroup[];
}

export interface GemInfo {
  nameSpec: string;
  level: number;
  quality: number;
  enabled: boolean;
  skillId?: string;
  supportGem?: boolean; // From PoB XML supportGem attribute
  skillSetTitle?: string; // e.g. "Act 1", "Early maps" - title of the skillSet this gem belongs to
  buildSource?: 'maxroll' | 'pob'; // Track where gem came from to prevent PoE1 acquisition lookup for Maxroll
  gemVersion?: number; // For Maxroll: gem version (1, 2, 3) to resolve correct image variant
  oldName?: string; // Old/metadata name for image fallback (Maxroll renames)
}

export interface GemRequirement {
  name: string;
  level: number;
  quest?: string;
  act: number;
  availableFrom?: string; // Step ID
  vendor?: string; // NPC name
  isSupport: boolean;
  rewardType?: 'quest' | 'vendor'; // Whether it's a quest reward or vendor purchase
  skillSetTitle?: string; // e.g. "Act 1", "Early maps" - title of the skillSet this gem belongs to
}

export interface QuestGemAssignment {
  gemId: string;
  gemName: string;
  questId: string;
  questName: string;
  questAct: string;
  rewardType: 'quest' | 'vendor';
  npc: string;
  isSupport: boolean;
}

export interface ActTreeProgression {
  actNumber: number;
  recommendedLevel: number;
  nodeIds: number[];
  totalPoints: number;
  newNodesFromPreviousAct: number[];
}

export interface WeaponBaseProgression {
  weaponType: string; // e.g., 'Bow', 'Staff', 'Wand', 'Sword', etc.
  category: string; // The category key from bases data (e.g., 'Bows', 'Staves')
  bases: Array<{
    name: string;
    requiredLevel: number;
  }>;
}

export interface StoredPobBuild {
  code: string;
  className: string;
  ascendancyName: string;
  characterName: string;
  level: number;
  treeSpecs: TreeSpec[];
  allocatedNodes: number[]; // Legacy field for backwards compatibility
  treeProgression: ActTreeProgression[];
  gems: GemRequirement[]; // Flat list of unique gems with quest info
  socketGroups?: GemSocketGroup[]; // Socket groups with quest info enriched
  skillSets?: SkillSet[];
  itemSets?: ItemSet[];
  questGemAssignments?: Record<string, QuestGemAssignment[]>;
  treeVersion: string;
  importedAt: number;
  notes?: string; // Build notes from PoB Notes tab
  notesSections?: Array<{ title: string; content: string }>; // Structured notes sections for dropdown (Mobalytics imports)
  buildSource?: 'pob' | 'mobalytics' | 'maxroll'; // Source of the build import (for node progression UI)
  weaponBaseProgression?: WeaponBaseProgression; // Pre-processed weapon base data sorted by ilvl
}

/**
 * POB Manager - Entry in saved builds list
 */
export interface PobBuildEntry {
  id: string; // Unique identifier
  name: string; // User-defined name
  build: StoredPobBuild; // The actual build data
  isActive: boolean; // Whether this is the currently active build
  createdAt: number; // Timestamp when added
  updatedAt: number; // Timestamp when last modified
}

/**
 * POB Manager - List of all saved builds
 */
export interface PobBuildsList {
  builds: PobBuildEntry[];
  activeId: string | null; // ID of the currently active build
}

export interface PassiveTreeNode {
  id: number;
  name: string;
  icon: string;
  stats: string[];
  isNotable: boolean;
  isKeystone: boolean;
  isMastery: boolean;
  ascendancyName?: string;
  classStartIndex?: number;
  group: number;
  orbit: number;
  orbitIndex: number;
  out: number[];
  in: number[];
}

export interface PassiveTreeData {
  nodes: Record<number, PassiveTreeNode>;
  classes: Record<string, any>;
  groups: Record<number, any>;
  imageRoot: string;
  version: string;
}
