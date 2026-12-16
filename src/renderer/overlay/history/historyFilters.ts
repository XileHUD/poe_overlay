/**
 * History Filtering and Sorting
 * Complex filtering logic and sort operations
 */

import { modText } from "../shared/gameText";
import { normalizeCurrency, escapeHtml } from "../utils";
import { canonicalTs, type HistoryEntryRaw, type HistoryState } from "./historyData";
import { cleanItemText, formatCurrencyLabel, itemModifiers, modifierFields } from "./historyFormat";

type HistoryCategory =
  | "Helmets"
  | "Body Armours"
  | "Gloves"
  | "Boots"
  | "Offhand"
  | "Rings"
  | "Amulets"
  | "Belts"
  | "Weapons"
  | "Jewels"
  | "Other";

type SearchToken = {
  value: string;
  exact: boolean;
  literal: boolean;
  pattern?: RegExp;
};

type ParsedSearch = {
  rawTerm: string;
  tokens: SearchToken[];
  hasQuoted: boolean;
  unsatisfiable: boolean;
};

const KNOWN_CATEGORIES: Record<string, HistoryCategory> = {
  helmets: "Helmets",
  "body armours": "Body Armours",
  gloves: "Gloves",
  boots: "Boots",
  offhand: "Offhand",
  rings: "Rings",
  amulets: "Amulets",
  belts: "Belts",
  weapons: "Weapons",
  jewels: "Jewels",
  other: "Other",
};

const FRAME_RARITIES: Record<number, string> = {
  0: "normal",
  1: "magic",
  2: "rare",
  3: "unique",
  4: "gem",
  5: "currency",
  6: "divination",
  7: "quest",
  8: "prophecy",
  9: "foil",
  10: "foil",
};

const NON_GEAR_RARITIES = new Set(["gem", "currency", "divination", "divinationcard", "quest", "prophecy"]);

const CATEGORY_MAP: Record<string, HistoryCategory> = {
  // Helmets
  helmet: "Helmets", helmets: "Helmets", headgear: "Helmets",
  // Body Armours
  chest: "Body Armours", body: "Body Armours", bodyarmour: "Body Armours",
  bodyarmours: "Body Armours", bodyarmor: "Body Armours", bodyarmors: "Body Armours",
  // Gloves
  glove: "Gloves", gloves: "Gloves",
  // Boots
  boot: "Boots", boots: "Boots", footwear: "Boots",
  // Offhand
  offhand: "Offhand", shield: "Offhand", shields: "Offhand",
  towershield: "Offhand", towershields: "Offhand",
  crestshield: "Offhand", crestshields: "Offhand",
  kiteshield: "Offhand", kiteshields: "Offhand",
  spiritshield: "Offhand", spiritshields: "Offhand",
  spikedshield: "Offhand", spikedshields: "Offhand",
  roundshield: "Offhand", roundshields: "Offhand",
  buckler: "Offhand", bucklers: "Offhand",
  targe: "Offhand", targes: "Offhand",
  focus: "Offhand", foci: "Offhand",
  quiver: "Offhand", quivers: "Offhand",
  // Accessories
  ring: "Rings", rings: "Rings",
  amulet: "Amulets", amulets: "Amulets",
  belt: "Belts", belts: "Belts",
  // Jewels
  jewel: "Jewels", jewels: "Jewels", abyss: "Jewels", cluster: "Jewels", timelost: "Jewels",
  // Weapons
  weapon: "Weapons", weapons: "Weapons",
  claw: "Weapons", claws: "Weapons",
  dagger: "Weapons", daggers: "Weapons",
  runedagger: "Weapons", runedaggers: "Weapons",
  wand: "Weapons", wands: "Weapons",
  sword: "Weapons", swords: "Weapons",
  onesword: "Weapons", onehandsword: "Weapons", onehandswords: "Weapons",
  onehandedsword: "Weapons", onehandedswords: "Weapons",
  thrustingonehandsword: "Weapons", thrustingonehandswords: "Weapons",
  thrustingonehandedsword: "Weapons", thrustingonehandedswords: "Weapons",
  twosword: "Weapons", twohandsword: "Weapons", twohandswords: "Weapons",
  twohandedsword: "Weapons", twohandedswords: "Weapons",
  axe: "Weapons", axes: "Weapons",
  oneaxe: "Weapons", onehandaxe: "Weapons", onehandaxes: "Weapons",
  onehandedaxe: "Weapons", onehandedaxes: "Weapons",
  twoaxe: "Weapons", twohandaxe: "Weapons", twohandaxes: "Weapons",
  twohandedaxe: "Weapons", twohandedaxes: "Weapons",
  mace: "Weapons", maces: "Weapons",
  onemace: "Weapons", onehandmace: "Weapons", onehandmaces: "Weapons",
  onehandedmace: "Weapons", onehandedmaces: "Weapons",
  twomace: "Weapons", twohandmace: "Weapons", twohandmaces: "Weapons",
  twohandedmace: "Weapons", twohandedmaces: "Weapons",
  bow: "Weapons", bows: "Weapons",
  crossbow: "Weapons", crossbows: "Weapons",
  staff: "Weapons", staves: "Weapons",
  warstaff: "Weapons", warstaves: "Weapons",
  quarterstaff: "Weapons", quarterstaves: "Weapons",
  sceptre: "Weapons", sceptres: "Weapons", scepter: "Weapons", scepters: "Weapons",
  spear: "Weapons", spears: "Weapons",
  flail: "Weapons", flails: "Weapons",
  rod: "Weapons", fishingrod: "Weapons", fishingrods: "Weapons",
  trap: "Weapons", traps: "Weapons",
  // Other / non-gear categories
  other: "Other",
  currency: "Other",
  flask: "Other", flasks: "Other", lifeflask: "Other", lifeflasks: "Other",
  manaflask: "Other", manaflasks: "Other", hybridflask: "Other", hybridflasks: "Other",
  utilityflask: "Other", utilityflasks: "Other",
  gem: "Other", gems: "Other", activegem: "Other", supportgem: "Other",
  metagem: "Other", spiritgem: "Other",
  card: "Other", cards: "Other", divination: "Other", divinationcard: "Other", divinationcards: "Other",
  map: "Other", maps: "Other", waystone: "Other", waystones: "Other",
  tablet: "Other", tablets: "Other",
  relic: "Other", relics: "Other", sanctum: "Other",
  charm: "Other", charms: "Other",
  scarab: "Other", scarabs: "Other",
  fragment: "Other", fragments: "Other", mapfragment: "Other", mapfragments: "Other",
  essence: "Other", essences: "Other",
  fossil: "Other", fossils: "Other", resonator: "Other", resonators: "Other",
  omen: "Other", omens: "Other",
  catalyst: "Other", catalysts: "Other",
  rune: "Other", runes: "Other", soulcore: "Other", soulcores: "Other",
  tattoo: "Other", tattoos: "Other",
  runegraft: "Other", runegrafts: "Other",
  tincture: "Other", tinctures: "Other",
  trinket: "Other", trinkets: "Other",
  heist: "Other", heisttool: "Other", heistgear: "Other", heistcloak: "Other", heistbrooch: "Other",
  heistequipment: "Other", heistmission: "Other", contract: "Other", blueprint: "Other",
  logbook: "Other", expeditionlogbook: "Other",
  ultimatum: "Other", inscribedultimatum: "Other",
  wombgift: "Other", wombgifts: "Other",
  pinnaclekey: "Other", pinnaclekeys: "Other",
  trialcoin: "Other", trialcoins: "Other", coin: "Other", coins: "Other", barya: "Other",
  idol: "Other", idols: "Other",
  graft: "Other", grafts: "Other",
  monsters: "Other", azmeri: "Other", necropolis: "Other",
  oil: "Other", oils: "Other", incubator: "Other", incubators: "Other",
  liquidemotion: "Other", liquidemotions: "Other", distilled: "Other",
  quest: "Other", prophecy: "Other",
};

const OTHER_PROPERTY_NAMES = new Set([
  "map tier",
  "waystone tier",
  "monster pack size",
  "waystone drop chance",
  "area level",
  "stack size",
  "uses remaining",
  "gem",
  "skill gem",
  "support gem",
  "spirit gem",
  "meta gem",
  "cast time",
  "mana cost",
  "cost multiplier",
  "mana multiplier",
  "spirit reservation",
  "effectiveness of added damage",
  "heist target",
  "charm",
  "flask",
]);

const OFFHAND_PROPERTY_HEADERS = new Set([
  "shield",
  "tower shield",
  "crest shield",
  "kite shield",
  "spiked shield",
  "spirit shield",
  "round shield",
  "buckler",
  "targe",
  "focus",
  "quiver",
  "offhand",
  "chance to block",
  "block chance",
]);

const WEAPON_PROPERTY_NAMES = new Set([
  "claw",
  "dagger",
  "rune dagger",
  "wand",
  "one handed sword",
  "one hand sword",
  "thrusting one handed sword",
  "thrusting one hand sword",
  "two handed sword",
  "two hand sword",
  "one handed axe",
  "one hand axe",
  "two handed axe",
  "two hand axe",
  "one handed mace",
  "one hand mace",
  "two handed mace",
  "two hand mace",
  "bow",
  "crossbow",
  "staff",
  "warstaff",
  "quarterstaff",
  "sceptre",
  "scepter",
  "spear",
  "flail",
  "fishing rod",
  "trap",
  "weapon",
  "physical damage",
  "elemental damage",
  "chaos damage",
  "fire damage",
  "cold damage",
  "lightning damage",
  "attacks per second",
  "weapon range",
  "critical strike chance",
  "critical hit chance",
]);

const SLOT_PROPERTY_HEADERS: Record<string, HistoryCategory> = {
  helmet: "Helmets",
  "body armour": "Body Armours",
  "body armor": "Body Armours",
  gloves: "Gloves",
  boots: "Boots",
  ring: "Rings",
  amulet: "Amulets",
  belt: "Belts",
  jewel: "Jewels",
  radius: "Jewels",
};

const EXACT_OR_SUFFIX_BASES: ReadonlyArray<readonly [string, HistoryCategory]> = [
  ["mycelium core", "Jewels"],
  ["steel bracers", "Other"],
  ["leather bracers", "Other"],
  ["studded bracers", "Other"],
  ["runed bracers", "Other"],
  ["fists of stone", "Gloves"],
  ["golden flame", "Offhand"],
  ["spiked bundle", "Offhand"],
  ["glacial fortress", "Offhand"],
  ["venerable defender", "Offhand"],
  ["golden hoop", "Rings"],
  ["abyssal signet", "Rings"],
  ["golden obi", "Belts"],
  ["stygian vise", "Belts"],
  ["mind cage", "Helmets"],
  ["torture cage", "Helmets"],
  ["runic crest", "Helmets"],
  ["silken wrap", "Body Armours"],
  ["primal markings", "Body Armours"],
  ["veridical chain", "Amulets"],
  ["scarlet pendant", "Amulets"],
  ["morning star", "Weapons"],
  ["nailed fist", "Weapons"],
  ["cat's paw", "Weapons"],
  ["tiger's paw", "Weapons"],
  ["hellion's paw", "Weapons"],
  ["goat's horn", "Weapons"],
  ["faun's horn", "Weapons"],
  ["demon's horn", "Weapons"],
  ["tiger hook", "Weapons"],
  ["gnarled branch", "Weapons"],
  ["grinning fetish", "Weapons"],
  ["fishing rod", "Weapons"],
  ["capacity rod", "Weapons"],
  ["potentiality rod", "Weapons"],
  ["eventuality rod", "Weapons"],
  ["blunt force condenser", "Weapons"],
  ["crushing force magnifier", "Weapons"],
  ["impact force propagator", "Weapons"],
  ["runic fork", "Weapons"],
  ["rotwood oar", "Weapons"],
  ["trarthan cannon", "Weapons"],
  ["conscripted instrument", "Weapons"],
  ["time-lost ruby", "Jewels"],
  ["time-lost emerald", "Jewels"],
  ["time-lost sapphire", "Jewels"],
  ["time-lost diamond", "Jewels"],
];

const HEAD_NOUN_CATEGORY: Record<string, HistoryCategory> = {
  // Helmets
  helmet: "Helmets", helm: "Helmets", greathelm: "Helmets", hat: "Helmets", cap: "Helmets",
  hood: "Helmets", mask: "Helmets", crown: "Helmets", circlet: "Helmets", coif: "Helmets",
  tiara: "Helmets", burgonet: "Helmets", bascinet: "Helmets", sallet: "Helmets",
  tricorne: "Helmets", visor: "Helmets", casque: "Helmets", pelt: "Helmets",
  headgear: "Helmets", wreath: "Helmets", visage: "Helmets",
  // Body Armours
  armour: "Body Armours", armor: "Body Armours", robe: "Body Armours", vest: "Body Armours",
  vestment: "Body Armours", vestments: "Body Armours", mail: "Body Armours",
  chainmail: "Body Armours", platemail: "Body Armours", ringmail: "Body Armours",
  plate: "Body Armours", chestplate: "Body Armours", cuirass: "Body Armours",
  tunic: "Body Armours", garb: "Body Armours", garment: "Body Armours",
  brigandine: "Body Armours", coat: "Body Armours", jacket: "Body Armours",
  raiment: "Body Armours", regalia: "Body Armours", silks: "Body Armours",
  doublet: "Body Armours", jerkin: "Body Armours", lamellar: "Body Armours",
  hauberk: "Body Armours", mantle: "Body Armours", leather: "Body Armours",
  dragonscale: "Body Armours", wyrmscale: "Body Armours", wyvernscale: "Body Armours",
  // Gloves
  glove: "Gloves", gloves: "Gloves", gauntlet: "Gloves", gauntlets: "Gloves",
  mitt: "Gloves", mitts: "Gloves", bracer: "Gloves", bracers: "Gloves",
  cuff: "Gloves", cuffs: "Gloves", wraps: "Gloves", handwrap: "Gloves",
  handwraps: "Gloves", gage: "Gloves", gages: "Gloves", manchette: "Gloves",
  manchettes: "Gloves", bands: "Gloves",
  // Boots
  boot: "Boots", boots: "Boots", greave: "Boots", greaves: "Boots",
  sabaton: "Boots", sabatons: "Boots", slipper: "Boots", slippers: "Boots",
  shoe: "Boots", shoes: "Boots", sandal: "Boots", sandals: "Boots",
  legging: "Boots", leggings: "Boots", tread: "Boots", treads: "Boots",
  caligae: "Boots", solleret: "Boots", sollerets: "Boots",
  cuisse: "Boots", cuisses: "Boots", footwrap: "Boots", footwraps: "Boots",
  legwrap: "Boots", legwraps: "Boots", footwear: "Boots",
  // Offhand
  shield: "Offhand", buckler: "Offhand", targe: "Offhand", focus: "Offhand",
  foci: "Offhand", quiver: "Offhand",
  // Rings
  ring: "Rings",
  // Amulets
  amulet: "Amulets", necklace: "Amulets", locket: "Amulets", pendant: "Amulets",
  // Belts
  belt: "Belts", sash: "Belts", girdle: "Belts", obi: "Belts", vise: "Belts",
  // Jewels
  jewel: "Jewels", ruby: "Jewels", emerald: "Jewels", sapphire: "Jewels", diamond: "Jewels",
  // Weapons
  sword: "Weapons", shortsword: "Weapons", broadsword: "Weapons", longsword: "Weapons",
  greatsword: "Weapons", smallsword: "Weapons", axe: "Weapons", greataxe: "Weapons",
  poleaxe: "Weapons", hatchet: "Weapons", cleaver: "Weapons", chopper: "Weapons",
  woodsplitter: "Weapons", labrys: "Weapons", tomahawk: "Weapons", mace: "Weapons",
  greatmace: "Weapons", club: "Weapons", greatclub: "Weapons", hammer: "Weapons",
  greathammer: "Weapons", sledgehammer: "Weapons", forgehammer: "Weapons",
  sledge: "Weapons", maul: "Weapons", mallet: "Weapons", gavel: "Weapons",
  pick: "Weapons", warpick: "Weapons", piledriver: "Weapons", meatgrinder: "Weapons",
  tenderizer: "Weapons", pernach: "Weapons", breaker: "Weapons", bow: "Weapons",
  shortbow: "Weapons", greatbow: "Weapons", warbow: "Weapons", crossbow: "Weapons",
  sceptre: "Weapons", scepter: "Weapons", sekhem: "Weapons", staff: "Weapons",
  quarterstaff: "Weapons", warstaff: "Weapons", lathi: "Weapons", spear: "Weapons",
  halberd: "Weapons", glaive: "Weapons", polearm: "Weapons", claw: "Weapons",
  awl: "Weapons", blinder: "Weapons", gouger: "Weapons", ripper: "Weapons",
  fleshripper: "Weapons", stabber: "Weapons", piercer: "Weapons", grappler: "Weapons",
  fangs: "Weapons", flail: "Weapons", wand: "Weapons", dagger: "Weapons",
  knife: "Weapons", shank: "Weapons", stiletto: "Weapons", poignard: "Weapons",
  ambusher: "Weapons", kris: "Weapons", skean: "Weapons", sai: "Weapons",
  dirk: "Weapons", cinquedea: "Weapons", trisula: "Weapons", blade: "Weapons",
  spiritblade: "Weapons", sabre: "Weapons", cutlass: "Weapons", gladius: "Weapons",
  scimitar: "Weapons", falchion: "Weapons", claymore: "Weapons", flamberge: "Weapons",
  rapier: "Weapons", estoc: "Weapons", foil: "Weapons", spike: "Weapons",
  baselard: "Weapons", khanda: "Weapons", kopis: "Weapons", machete: "Weapons",
  messer: "Weapons", montante: "Weapons", pecoraro: "Weapons", steelhead: "Weapons",
  splitter: "Weapons", trap: "Weapons",
};

const NON_GEAR_OF_PREFIX = /^(orb|scroll|essence|scarab|omen|runegraft|tattoo|tome|book|fragment|splinter|vial|blessing|invitation|head|idol|mirror|key)\s+of\b/;
const FLASK_OR_CHARM_PROP = /^(lasts\b.*\bseconds|consumes\b.*\bcharges|recovers\b.*\b(life|mana))/;

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const buildSearchWords = (text: string): string[] => text.split(/[^a-z0-9]+/).filter(Boolean);

function normalizeKey(raw: unknown): string {
  return cleanItemText(raw).toLowerCase().replace(/[^a-z0-9]/g, "");
}

function resolveEntryItem(entry: any): any {
  if (entry?.item && typeof entry.item === "object" && !Array.isArray(entry.item)) {
    return entry.item;
  }
  if (entry?.data?.item && typeof entry.data.item === "object" && !Array.isArray(entry.data.item)) {
    return entry.data.item;
  }
  return {};
}

function parseSaleAmount(entry: any): number | undefined {
  const raw = entry?.price?.amount ?? entry?.amount;
  if (raw === null || raw === undefined || typeof raw === "boolean") return undefined;
  if (typeof raw === "string" && raw.trim() === "") return undefined;
  const num = Number(raw);
  return Number.isFinite(num) ? num : undefined;
}

function parseFrameType(raw: unknown): number | undefined {
  if (raw === null || raw === undefined || typeof raw === "boolean") return undefined;
  if (typeof raw === "string" && raw.trim() === "") return undefined;
  const num = Number(raw);
  return Number.isInteger(num) ? num : undefined;
}

function isFoilItem(item: any): boolean {
  if (!item || typeof item !== "object") return false;
  const extended = item.extended && typeof item.extended === "object" ? item.extended : {};
  if (
    item.foil === true ||
    item.isFoil === true ||
    item.foiled === true ||
    extended.foil === true ||
    extended.isFoil === true ||
    item.foilVariation != null ||
    extended.foilVariation != null
  ) {
    return true;
  }
  const frameType = parseFrameType(item.frameType);
  if (frameType === 9 || frameType === 10) return true;
  const rarityKey = normalizeKey(item.rarity);
  if (rarityKey === "foil" || rarityKey === "supporterfoil" || rarityKey === "foilunique" || rarityKey === "uniquefoil") {
    return true;
  }
  const frameIdKey = normalizeKey(item.frameTypeId);
  if (frameIdKey === "foil" || frameIdKey === "supporterfoil" || frameIdKey === "foilunique" || frameIdKey === "uniquefoil") {
    return true;
  }
  return false;
}

function resolveFilterRarity(item: any): string {
  if (!item || typeof item !== "object") return "";
  const rawRarity = normalizeKey(item.rarity);
  if (rawRarity) {
    if (rawRarity === "foilunique" || rawRarity === "uniquefoil" || rawRarity === "supporterfoil") return "foil";
    if (rawRarity === "divinationcard") return "divination";
    return rawRarity;
  }
  const rawFrameId = normalizeKey(item.frameTypeId);
  if (rawFrameId) {
    if (rawFrameId === "foilunique" || rawFrameId === "uniquefoil" || rawFrameId === "supporterfoil") return "foil";
    if (rawFrameId === "divinationcard") return "divination";
    return rawFrameId;
  }
  const frameType = parseFrameType(item.frameType);
  if (frameType !== undefined && Object.hasOwn(FRAME_RARITIES, frameType)) {
    return FRAME_RARITIES[frameType];
  }
  return "";
}

function extractPropertyNames(item: any): string[] {
  if (!Array.isArray(item?.properties)) return [];
  const names: string[] = [];
  for (const prop of item.properties) {
    const cleaned = cleanItemText(prop?.name).toLowerCase().replace(/\s+/g, " ");
    if (cleaned) names.push(cleaned);
  }
  return names;
}

function hasWeaponProperties(propNames: string[]): boolean {
  for (const name of propNames) {
    if (WEAPON_PROPERTY_NAMES.has(name)) return true;
  }
  return false;
}

function extractStructuredCategoryTokens(item: any): { keys: string[]; values: string[] } {
  const keys: string[] = [];
  const values: string[] = [];

  const pushNorm = (target: string[], raw: unknown) => {
    const k = normalizeKey(raw);
    if (k) target.push(k);
  };

  const visit = (input: unknown, depth: number) => {
    if (input == null || depth > 4) return;
    if (typeof input === "string") {
      pushNorm(values, input);
      for (const part of input.toLowerCase().split(/[./|,:]+/)) {
        pushNorm(values, part);
      }
      return;
    }
    if (Array.isArray(input)) {
      for (const entry of input) visit(entry, depth + 1);
      return;
    }
    if (typeof input === "object") {
      for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
        pushNorm(keys, k);
        visit(v, depth + 1);
      }
    }
  };

  visit(item?.category, 0);
  const ext = item?.extended;
  if (ext && typeof ext === "object") {
    if (typeof ext.category === "string") pushNorm(keys, ext.category);
    else visit(ext.category, 0);
    if (Array.isArray(ext.subcategories)) {
      for (const sub of ext.subcategories) pushNorm(values, sub);
    }
  }

  return { keys, values };
}

// Talismans are amulets in PoE1 and weapons in PoE2. Some older sale
// records only have the base type, with no class or combat properties.
function talismanCategory(propNames: string[]): HistoryCategory {
  if (hasWeaponProperties(propNames)) return "Weapons";
  if (propNames.includes("talisman tier")) return "Amulets";
  return (globalThis as any).__overlayVersionMode === "poe2" ? "Weapons" : "Amulets";
}

function classifyFromStructuredCategory(item: any, propNames: string[]): HistoryCategory | null {
  const { keys, values } = extractStructuredCategoryTokens(item);
  const allKeys = new Set(keys);
  const allValues = new Set(values);

  // Specific subcategories take priority over broad super-categories (e.g. armour -> boots).
  for (const token of allValues) {
    if (token === "armour" || token === "armor" || token === "accessories" || token === "accessory") continue;
    if (token === "talisman" || token === "talismans") {
      if (allKeys.has("weapons") || allKeys.has("weapon")) return "Weapons";
      if (allKeys.has("accessories") || allKeys.has("amulets")) return "Amulets";
      return talismanCategory(propNames);
    }
    if (Object.hasOwn(CATEGORY_MAP, token)) return CATEGORY_MAP[token];
  }

  for (const token of allKeys) {
    if (token === "armour" || token === "armor" || token === "accessories" || token === "accessory") continue;
    if (token === "talisman" || token === "talismans") {
      return talismanCategory(propNames);
    }
    if (Object.hasOwn(CATEGORY_MAP, token)) return CATEGORY_MAP[token];
  }

  return null;
}

function classifyFromProperties(propNames: string[]): HistoryCategory | null {
  if (!propNames.length) return null;

  for (const name of propNames) {
    if (OTHER_PROPERTY_NAMES.has(name) || FLASK_OR_CHARM_PROP.test(name) || /\b(gem|flask|charm)$/.test(name)) {
      return "Other";
    }
  }

  for (const name of propNames) {
    if (OFFHAND_PROPERTY_HEADERS.has(name)) return "Offhand";
  }

  if (hasWeaponProperties(propNames)) return "Weapons";

  for (const name of propNames) {
    if (Object.hasOwn(SLOT_PROPERTY_HEADERS, name)) return SLOT_PROPERTY_HEADERS[name];
  }

  return null;
}

function classifyFromBaseText(raw: string, propNames: string[]): HistoryCategory {
  let text = cleanItemText(raw).toLowerCase().replace(/\s+/g, " ");
  if (!text) return "Other";

  if (NON_GEAR_OF_PREFIX.test(text)) return "Other";

  // Check exact multi-word bases that include "of" (e.g., "Fists of Stone") before suffix stripping.
  if (/(^|\s)fists of stone(\s+of\b|$)/.test(text)) return "Gloves";

  for (const [phrase, category] of EXACT_OR_SUFFIX_BASES) {
    if (text === phrase || text.endsWith(` ${phrase}`)) return category;
  }

  // Strip parenthetical tier tags (e.g. "Waystone (Tier 15)") and magic "of ..." suffixes.
  text = text.replace(/\s*\([^)]*\)\s*$/, "").replace(/\s+of\s+.+$/, "").trim();
  if (!text) return "Other";

  for (const [phrase, category] of EXACT_OR_SUFFIX_BASES) {
    if (text === phrase || text.endsWith(` ${phrase}`)) return category;
  }

  const words = text.split(/[^a-z0-9]+/).filter(Boolean);
  const last = words[words.length - 1];
  if (!last) return "Other";

  if (last === "talisman") {
    return talismanCategory(propNames);
  }
  if (last === "signet") {
    return text.includes("sevira") ? "Other" : "Rings";
  }
  if (Object.hasOwn(HEAD_NOUN_CATEGORY, last)) {
    return HEAD_NOUN_CATEGORY[last];
  }

  return "Other";
}

function classifyItemCategory(item: any): HistoryCategory {
  if (!item || typeof item !== "object") return "Other";

  // 1. Definitive non-equipment frame types / rarities (Gems, Currency, Divination Cards, Quest, Prophecy).
  const frameType = parseFrameType(item.frameType);
  if (frameType !== undefined && frameType >= 4 && frameType <= 8) return "Other";
  if (item.support === true) return "Other";
  const rarityKey = resolveFilterRarity(item);
  if (rarityKey && NON_GEAR_RARITIES.has(rarityKey)) return "Other";

  const propNames = extractPropertyNames(item);

  // 2. Structured category metadata (item.category and item.extended.category/subcategories).
  const fromCategory = classifyFromStructuredCategory(item, propNames);
  if (fromCategory) return fromCategory;

  // 3. Explicit item.properties signals (maps, stack size, gems, flasks, shields, weapons, etc.).
  const fromProps = classifyFromProperties(propNames);
  if (fromProps) return fromProps;

  // 4. Base item name (prefer baseType, then typeLine; only fall back to name if both are absent).
  const baseSource = cleanItemText(item.baseType) || cleanItemText(item.typeLine) || cleanItemText(item.name);
  if (!baseSource) return "Other";
  return classifyFromBaseText(baseSource, propNames);
}

function buildExactPhraseRegex(phrase: string): RegExp {
  const escaped = escapeRegExp(phrase);
  const startsAlnum = /^[a-z0-9]/.test(phrase);
  const endsAlnum = /[a-z0-9]$/.test(phrase);
  const prefix = startsAlnum ? "(?:^|[^a-z0-9])" : "";
  const suffix = endsAlnum ? "(?=$|[^a-z0-9])" : "";
  return new RegExp(`${prefix}${escaped}${suffix}`);
}

function parseSearchQuery(rawSearch: string): ParsedSearch {
  const rawTerm = (rawSearch || "").trim().toLowerCase();
  if (!rawTerm) {
    return { rawTerm: "", tokens: [], hasQuoted: false, unsatisfiable: false };
  }

  const tokens: SearchToken[] = [];
  let hasQuoted = false;
  let sawEmptyQuotes = false;
  let i = 0;

  while (i < rawTerm.length) {
    while (i < rawTerm.length && /\s/.test(rawTerm[i])) i++;
    if (i >= rawTerm.length) break;

    if (rawTerm[i] === '"') {
      hasQuoted = true;
      const start = i + 1;
      const close = rawTerm.indexOf('"', start);
      if (close !== -1) {
        const value = rawTerm.slice(start, close).trim();
        if (value) {
          tokens.push({ value, exact: true, literal: true, pattern: buildExactPhraseRegex(value) });
        } else {
          sawEmptyQuotes = true;
        }
        i = close + 1;
      } else {
        // Unclosed quote (e.g. while typing): match literally as prefix/substring.
        const value = rawTerm.slice(start).trim();
        if (value) {
          tokens.push({ value, exact: false, literal: true });
        }
        break;
      }
      continue;
    }

    const start = i;
    while (i < rawTerm.length && !/\s/.test(rawTerm[i]) && rawTerm[i] !== '"') i++;
    const value = rawTerm.slice(start, i);
    if (!value) continue;
    const literal = /[^a-z0-9]/.test(value);
    tokens.push({ value, exact: false, literal });
  }

  const unsatisfiable = tokens.length === 0 && (sawEmptyQuotes || rawTerm.length > 0);
  return { rawTerm, tokens, hasQuoted, unsatisfiable };
}

function evaluateSearchQuery(haystack: string, query: ParsedSearch): boolean {
  if (query.unsatisfiable) return false;
  if (!query.tokens.length) return true;

  let words: string[] | null = null;
  const ensureWords = (): string[] => {
    if (!words) words = buildSearchWords(haystack);
    return words;
  };

  let allMatched = true;
  for (const token of query.tokens) {
    if (token.exact && token.pattern) {
      if (!token.pattern.test(haystack)) return false;
    } else if (token.literal) {
      if (!haystack.includes(token.value)) return false;
    } else {
      if (!ensureWords().some((word) => word.startsWith(token.value))) {
        allMatched = false;
        break;
      }
    }
  }

  if (allMatched) return true;

  // Preserve normal substring search for unquoted terms (e.g. "blood" -> "Mageblood").
  if (!query.hasQuoted && query.rawTerm && haystack.includes(query.rawTerm)) {
    return true;
  }

  return false;
}

function pushSegment(target: string[], val: any): void {
  if (val === null || val === undefined) return;
  if (typeof val === "string") {
    const trimmed = modText(val).trim();
    if (trimmed) target.push(trimmed);
    return;
  }
  if (typeof val === "number") {
    if (Number.isFinite(val)) target.push(String(val));
    return;
  }
  if (Array.isArray(val)) {
    val.forEach((entry) => pushSegment(target, entry));
    return;
  }
  if (typeof val === "object") {
    const maybeName = (val as any).name;
    const maybeText = (val as any).text;
    if (maybeName) pushSegment(target, maybeName);
    if (maybeText) pushSegment(target, maybeText);
    const values = (val as any).values;
    if (Array.isArray(values)) {
      values.forEach((entry: any) => {
        if (Array.isArray(entry) && entry.length) pushSegment(target, entry[0]);
        else pushSegment(target, entry);
      });
    }
  }
}

function collectItemSegments(entry: any): string[] {
  const segments: string[] = [];
  const item = resolveEntryItem(entry);
  pushSegment(segments, item?.name);
  pushSegment(segments, item?.typeLine);
  pushSegment(segments, item?.baseType);
  pushSegment(segments, item?.descrText);
  pushSegment(segments, item?.flavourText);
  pushSegment(segments, item?.note);
  pushSegment(segments, entry?.note);
  pushSegment(segments, entry?.merchant);
  pushSegment(segments, entry?.account);
  pushSegment(segments, entry?.accountName);
  pushSegment(segments, entry?.character);
  pushSegment(segments, entry?.seller);

  const priceCurrency = normalizeCurrency(entry?.price?.currency ?? entry?.currency ?? item?.price?.currency ?? "");
  if (priceCurrency) {
    pushSegment(segments, priceCurrency);
    const label = formatCurrencyLabel(priceCurrency);
    if (label && label.toLowerCase() !== priceCurrency) pushSegment(segments, label);
  }
  pushSegment(segments, entry?.price?.amount ?? entry?.amount);

  if (item?.corrupted || item?.flags?.corrupted || entry?.flags?.corrupted) {
    segments.push("Corrupted");
  }

  for (const field of modifierFields) {
    if (!item?.[field] && !item?.mods) continue;
    const mods = itemModifiers(item, field);
    if (field === "bondedMods" && mods.length) segments.push("Bonded");
    for (const mod of mods) pushSegment(segments, modText(mod));
  }

  if (Array.isArray(item?.properties)) {
    item.properties.forEach((prop: any) => {
      pushSegment(segments, prop?.name);
      const vals: any[] = Array.isArray(prop?.values) ? prop.values : [];
      vals.forEach((v) => {
        if (Array.isArray(v) && v.length) pushSegment(segments, v[0]);
        else pushSegment(segments, v);
      });
    });
  }

  if (Array.isArray(item?.notableProperties)) {
    item.notableProperties.forEach((prop: any) => {
      pushSegment(segments, prop?.name);
      const vals: any[] = Array.isArray(prop?.values) ? prop.values : [];
      vals.forEach((v) => {
        if (Array.isArray(v) && v.length) pushSegment(segments, v[0]);
        else pushSegment(segments, v);
      });
    });
  }

  const extended = item?.extended || {};
  ["ar", "armour", "ev", "evasion", "es", "energy_shield", "energyshield", "ward"]
    .forEach((key) => pushSegment(segments, (extended as any)[key]));

  if (Array.isArray(item?.additionalProperties)) pushSegment(segments, item.additionalProperties);

  return segments;
}

// Offer the currencies in the whole league, even when the current filter has no matches.
// Keep an active selection available after the last sale in that currency is removed.
function syncCurrencyChoices(state: HistoryState): void {
  const currency = document.getElementById("histCurrency") as HTMLSelectElement | null;
  const sort = document.getElementById("histSort") as HTMLSelectElement | null;
  if (!currency?.options || !sort?.options) return;

  const extras = new Set(Object.keys(state.store.totals).filter(id => state.store.totals[id] > 0));
  const active = normalizeCurrency(state.filters.cur);
  const byPrice = /^(.*)-(?:asc|desc)$/.exec(state.sort);
  if (active) extras.add(active);
  if (byPrice) extras.add(byPrice[1]);
  for (const option of Array.from(currency.options)) {
    if (!option.dataset.saleCurrency) extras.delete(option.value);
  }
  const ids = Array.from(extras).sort();
  const signature = ids.join(" ");
  if (currency.dataset.saleChoices === signature) return;

  const addOption = (select: HTMLSelectElement, value: string, label: string) => {
    const option = document.createElement("option");
    option.dataset.saleCurrency = "true";
    option.value = value;
    option.textContent = label;
    select.appendChild(option);
  };
  for (const control of [currency, sort]) {
    control.querySelectorAll("option[data-sale-currency]").forEach(option => option.remove());
  }
  for (const id of ids) {
    const label = formatCurrencyLabel(id);
    addOption(currency, id, label);
    addOption(sort, id + "-desc", "Highest " + label);
    addOption(sort, id + "-asc", "Lowest " + label);
  }
  currency.dataset.saleChoices = signature;
  currency.value = active;
  sort.value = state.sort;
}

/**
 * Render active filter chips with remove buttons
 */
export function renderHistoryActiveFilters(
  state: HistoryState,
  isVisible: () => boolean,
  refreshList: () => void
): void {
  if (!isVisible()) return;
  
  syncCurrencyChoices(state);
  const wrap = document.getElementById("historyActiveFilters");
  if (!wrap) return;
  
  const { min, max, cur, category, search, rarity, timeframe } = state.filters;
  const minVal = Number(min);
  const maxVal = Number(max);
  const hasMin = Number.isFinite(minVal) && minVal > 0;
  const hasMax = Number.isFinite(maxVal) && maxVal > 0;
  const curNorm = normalizeCurrency(cur || "");
  const trimmedCategory = (category || "").trim();
  const trimmedSearch = (search || "").trim();
  const trimmedRarity = (rarity || "").trim();
  const timeframeKey = (timeframe || "all").trim().toLowerCase();
  const chips: string[] = [];
  
  if (timeframeKey && timeframeKey !== "all") {
    const labelMap: Record<string, string> = {
      today: "Today",
      yesterday: "Yesterday",
      "7d": "Last 7D",
      "14d": "Last 14D",
      "30d": "Last 30D",
    };
    const lbl = labelMap[timeframeKey] || timeframe;
    chips.push(`<span class="price-badge" title="Timeframe filter">${escapeHtml(lbl)} <button data-act="clear-timeframe" style="margin-left:6px; background:none; border:none; color:var(--text-muted); cursor:pointer;">×</button></span>`);
  }
  
  if (curNorm) {
    const curClass = `currency-${curNorm.replace(/[^a-z0-9_-]+/gi, "-")}`;
    const curLabel = formatCurrencyLabel(curNorm);
    const parts: string[] = [];
    if (hasMin) parts.push(`≥ <span class="amount">${minVal}</span>`);
    if (hasMax) parts.push(`≤ <span class="amount">${maxVal}</span>`);
    const rangeText = parts.length ? ` ${parts.join(" ")}` : "";
    chips.push(
      `<span class="price-badge ${curClass}" title="Currency filter">${escapeHtml(curLabel)}${rangeText} <button data-act="clear-cur" style="margin-left:6px; background:none; border:none; color:inherit; opacity:0.7; cursor:pointer;">×</button></span>`
    );
  } else if (hasMin || hasMax) {
    const labels: string[] = [];
    if (hasMin) labels.push(`≥ <span class="amount">${minVal}</span>`);
    if (hasMax) labels.push(`≤ <span class="amount">${maxVal}</span>`);
    chips.push(
      `<span class="price-badge" title="Amount filter">Amount ${labels.join(" ")} <button data-act="clear-amount" style="margin-left:6px; background:none; border:none; color:var(--text-muted); cursor:pointer;">×</button></span>`
    );
  }
  
  if (trimmedCategory) {
    chips.push(
      `<span class="price-badge" title="Type filter">${escapeHtml(trimmedCategory)} <button data-act="clear-cat" style="margin-left:6px; background:none; border:none; color:var(--text-muted); cursor:pointer;">×</button></span>`
    );
  }
  
  if (trimmedSearch) {
    chips.push(
      `<span class="price-badge" title="Search filter">${escapeHtml(trimmedSearch)} <button data-act="clear-search" style="margin-left:6px; background:none; border:none; color:var(--text-muted); cursor:pointer;">×</button></span>`
    );
  }
  
  if (trimmedRarity) {
    const rarityColors: Record<string, string> = {
      normal: "currency-normal",
      magic: "currency-magic",
      rare: "currency-rare",
      unique: "currency-unique",
      foil: "currency-foil",
    };
    const rarityKey = trimmedRarity.toLowerCase();
    const rarityClass = rarityColors[rarityKey] || "";
    chips.push(
      `<span class="price-badge ${rarityClass}" title="Rarity filter">${escapeHtml(trimmedRarity)} <button data-act="clear-rarity" style="margin-left:6px; background:none; border:none; color:inherit; opacity:0.7; cursor:pointer;">×</button></span>`
    );
  }
  
  (wrap as HTMLElement).innerHTML = chips.join(" ");
  
  // Attach clear button handlers
  wrap.querySelectorAll("button[data-act]")?.forEach((btn) => {
    btn.addEventListener("click", () => {
      const act = (btn as HTMLElement).getAttribute("data-act");
      if (act === "clear-min") {
        state.filters.min = 0;
        const el = document.getElementById("histMinValue");
        if (el) (el as HTMLInputElement).value = "";
      } else if (act === "clear-max") {
        state.filters.max = 0;
        const el = document.getElementById("histMaxValue");
        if (el) (el as HTMLInputElement).value = "";
      } else if (act === "clear-amount") {
        state.filters.min = 0;
        state.filters.max = 0;
        const minEl = document.getElementById("histMinValue");
        const maxEl = document.getElementById("histMaxValue");
        if (minEl) (minEl as HTMLInputElement).value = "";
        if (maxEl) (maxEl as HTMLInputElement).value = "";
      } else if (act === "clear-cur") {
        state.filters.cur = "";
        state.filters.min = 0;
        state.filters.max = 0;
        const curEl = document.getElementById("histCurrency");
        const minEl = document.getElementById("histMinValue");
        const maxEl = document.getElementById("histMaxValue");
        if (curEl) (curEl as HTMLSelectElement).value = "";
        if (minEl) (minEl as HTMLInputElement).value = "";
        if (maxEl) (maxEl as HTMLInputElement).value = "";
      } else if (act === "clear-cat") {
        state.filters.category = "";
        const el = document.getElementById("histCategory");
        if (el) (el as HTMLSelectElement).value = "";
      } else if (act === "clear-search") {
        state.filters.search = "";
        const el = document.getElementById("histSearch");
        if (el) (el as HTMLInputElement).value = "";
      } else if (act === "clear-rarity") {
        state.filters.rarity = "";
        const el = document.getElementById("histRarity");
        if (el) (el as HTMLSelectElement).value = "";
      } else if (act === "clear-timeframe") {
        state.filters.timeframe = "all";
        const el = document.getElementById("histTimeframe");
        if (el) (el as HTMLSelectElement).value = "all";
      }
      refreshList();
    });
  });
}

/**
 * Apply all active filters to history list
 */
export function applyFilters(list: HistoryEntryRaw[], filters: HistoryState["filters"]): HistoryEntryRaw[] {
  const minVal = Number(filters?.min);
  const maxVal = Number(filters?.max);
  const hasMin = Number.isFinite(minVal) && minVal > 0;
  const hasMax = Number.isFinite(maxVal) && maxVal > 0;
  const rawCur = (filters?.cur || "").trim();
  const cur = normalizeCurrency(rawCur);
  const catSel = (filters?.category || "").trim();
  const raritySel = (filters?.rarity || "").trim();
  const timeframeKey = (filters?.timeframe || "all").trim().toLowerCase();
  const hasTimeframe = Boolean(timeframeKey && timeframeKey !== "all");
  const parsedSearch = parseSearchQuery(filters?.search || "");
  const hasSearch = parsedSearch.rawTerm.length > 0;

  if (!hasMin && !hasMax && !rawCur && !catSel && !hasSearch && !raritySel && !hasTimeframe) {
    return list;
  }
  if ((rawCur && !cur) || (hasMin && hasMax && minVal > maxVal) || parsedSearch.unsatisfiable) {
    return [];
  }

  // Timeframe boundaries [earliest, latestExclusive)
  let earliest = 0;
  let latestExclusive = Infinity;
  if (hasTimeframe) {
    const now = Date.now();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const startToday = startOfToday.getTime();

    if (timeframeKey === "today") {
      const startOfTomorrow = new Date(startOfToday);
      startOfTomorrow.setDate(startOfTomorrow.getDate() + 1);
      earliest = startToday;
      latestExclusive = startOfTomorrow.getTime();
    } else if (timeframeKey === "yesterday") {
      const startOfYesterday = new Date(startOfToday);
      startOfYesterday.setDate(startOfYesterday.getDate() - 1);
      earliest = startOfYesterday.getTime();
      latestExclusive = startToday;
    } else if (timeframeKey === "7d") {
      earliest = now - 7 * 24 * 3600 * 1000;
    } else if (timeframeKey === "14d") {
      earliest = now - 14 * 24 * 3600 * 1000;
    } else if (timeframeKey === "30d") {
      earliest = now - 30 * 24 * 3600 * 1000;
    }
  }

  const canonicalCategory = catSel ? KNOWN_CATEGORIES[catSel.toLowerCase()] : undefined;
  const customCategoryPattern = catSel && !canonicalCategory
    ? buildExactPhraseRegex(catSel.toLowerCase())
    : null;
  const rarityTarget = raritySel ? normalizeKey(raritySel) : "";
  const isFoilFilter = rarityTarget === "foil";

  return list.filter((it: any) => {
    // Timeframe filter
    if (earliest || latestExclusive !== Infinity) {
      const t = canonicalTs(it);
      if (t <= 0 || t < earliest || t >= latestExclusive) return false;
    }

    // Currency filter (exact canonical currency ID: exalted != greater-exalted-orb)
    if (cur && normalizeCurrency(it?.price?.currency ?? it?.currency ?? "") !== cur) {
      return false;
    }

    // Numeric amount range filter (missing/invalid amounts never satisfy min/max)
    if (hasMin || hasMax) {
      const amount = parseSaleAmount(it);
      if (amount === undefined) return false;
      if (hasMin && amount < minVal) return false;
      if (hasMax && amount > maxVal) return false;
    }

    const item = (rarityTarget || catSel || hasSearch) ? resolveEntryItem(it) : null;

    // Rarity filter
    if (rarityTarget) {
      if (isFoilFilter) {
        if (!isFoilItem(item)) return false;
      } else {
        const itemRarity = resolveFilterRarity(item);
        if (!itemRarity || itemRarity !== rarityTarget) return false;
      }
    }

    // Category filter
    if (catSel) {
      if (canonicalCategory) {
        if (classifyItemCategory(item) !== canonicalCategory) return false;
      } else if (customCategoryPattern) {
        const candidate = [
          cleanItemText(item?.baseType),
          cleanItemText(item?.typeLine),
          typeof item?.category === "string" ? cleanItemText(item.category) : "",
        ].join(" ").toLowerCase();
        if (!customCategoryPattern.test(candidate)) return false;
      }
    }

    // Search filter
    if (hasSearch) {
      const segments = collectItemSegments(it);
      const haystack = segments
        .filter(Boolean)
        .map((str) => str.toString().toLowerCase())
        .join(" ");
      if (!evaluateSearchQuery(haystack, parsedSearch)) return false;
    }

    return true;
  });
}

function compareTime(aTime: number, bTime: number, oldestFirst: boolean): number {
  const aValid = aTime > 0;
  const bValid = bTime > 0;
  if (aValid !== bValid) return aValid ? -1 : 1;
  if (!aValid) return 0;
  return oldestFirst ? aTime - bTime : bTime - aTime;
}

/**
 * Apply current sort mode to history list
 */
export function applySort(list: HistoryEntryRaw[], sortMode: string): HistoryEntryRaw[] {
  const mode = (sortMode || "newest").trim().toLowerCase();
  const priceSort = /^([a-z0-9][a-z0-9-]{0,79})-(asc|desc)$/.exec(mode);
  if (!priceSort && mode !== "newest" && mode !== "oldest") return list.slice();

  // Parse each timestamp and price once. Unpriced rows follow the chosen
  // currency in descending time order. Missing timestamps follow dated rows.
  // Stable sorting preserves ties.
  const direction = priceSort?.[2] === "asc" || mode === "oldest" ? 1 : -1;
  const rows = list.map((entry) => {
    let amount: number | undefined;
    if (priceSort && normalizeCurrency(entry?.price?.currency ?? entry?.currency ?? "") === priceSort[1]) {
      amount = parseSaleAmount(entry);
    }
    return { entry, time: canonicalTs(entry), amount };
  });
  rows.sort((a, b) => {
    if (a.amount !== undefined && b.amount !== undefined) return direction * (a.amount - b.amount);
    if (a.amount !== undefined) return -1;
    if (b.amount !== undefined) return 1;
    return compareTime(a.time, b.time, mode === "oldest");
  });
  return rows.map((row) => row.entry);
}
