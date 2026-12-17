import { catalogHelp } from "../../shared/catalogError";
import { poe2ModifierCategory } from '../../../../shared/poe2Categories';
// Bases panel module: encapsulates Bases UI logic with filters and sorting
import { applyFilterChipChrome, escapeHtml, type ChipChrome } from "../../utils";
import { ensurePanel } from "../../items/shared/itemUtils";
import { buildPoe2ChipChrome } from "../../shared/filterChips";
import { bindImageFallback } from "../utils/imageFallback";
import { TRANSPARENT_PLACEHOLDER } from "../utils/imagePlaceholder";

export type BaseItem = {
  name: string;
  image?: string;
  imageLocal?: string;
  implicitMods?: string[];
  properties?: { name: string; value: string }[];
  grants?: { name: string; level?: number }[];
  category?: string;
  requiredLevel?: number;
  requirements?: string;
  __tags?: string[];
  __sortVal?: number;
};

function propertyValue({ name, value }: { name: string; value: string }): string {
  if (name === 'Base Movement Speed' && /^-?0\.\d+$/.test(value)) {
    return `${Math.round(Number(value) * 1000) / 10}%`;
  }
  return String(value);
}

export type BaseGroups = Record<string, BaseItem[]>; // category -> items

let pendingFrame: number | undefined;

function cancelBatch(): void {
  if (pendingFrame !== undefined) cancelAnimationFrame(pendingFrame);
  pendingFrame = undefined;
}

const propMatchers = {
  Armour: (p) => /Armour|Armor/i.test(p.name),
  Evasion: (p) => /Evasion/i.test(p.name),
  ES: (p) => /Energy Shield/i.test(p.name),
  'Runic Ward': (p) => /Runic Ward/i.test(p.name),
  AttackSpeed: (p) => /Attacks per Second|Attack Speed/i.test(p.name),
  Crit: (p) => /Critical/i.test(p.name),
  Physical: (p) => /Physical Damage/i.test(p.name),
  Fire: (p) => /Fire Damage/i.test(p.name),
  Cold: (p) => /Cold Damage/i.test(p.name),
  Lightning: (p) => /Lightning Damage/i.test(p.name),
  Chaos: (p) => /Chaos Damage/i.test(p.name),
  Life: (p) => /\bLife\b/i.test(p.name) || (/Recovers/i.test(p.name) && /\bLife\b/i.test(p.value || '')),
  Mana: (p) => /\bMana\b/i.test(p.name) || (/Recovers/i.test(p.name) && /\bMana\b/i.test(p.value || '')),
  Block: (p) => /Block Chance|to Block/i.test(p.name),
  Move: (p) => /Movement Speed/i.test(p.name),
  Elemental: (p) => /Fire Damage|Cold Damage|Lightning Damage/i.test(p.name)
} satisfies Record<string, (p: { name: string; value?: string }) => boolean>;

const CATEGORY_CLASS_TAGS: Record<string, readonly string[]> = {
  WANDS: ['Wand', 'Caster'],
  WAND: ['Wand', 'Caster'],
  STAVES: ['Staff', 'Caster'],
  STAFF: ['Staff', 'Caster'],
  WARSTAVES: ['Staff', 'Caster'],
  WARSTAFF: ['Staff', 'Caster'],
  QUARTERSTAVES: ['Quarterstaff'],
  QUARTERSTAFF: ['Quarterstaff'],
  CLAWS: ['Claw'],
  CLAW: ['Claw'],
  DAGGERS: ['Dagger'],
  DAGGER: ['Dagger'],
  RUNE_DAGGERS: ['Dagger'],
  RUNE_DAGGER: ['Dagger'],
  SCEPTRES: ['Sceptre', 'Caster'],
  SCEPTRE: ['Sceptre', 'Caster'],
  SCEPTERS: ['Sceptre', 'Caster'],
  SCEPTER: ['Sceptre', 'Caster'],
  ONE_HAND_MACES: ['Mace'],
  ONE_HAND_MACE: ['Mace'],
  TWO_HAND_MACES: ['Mace'],
  TWO_HAND_MACE: ['Mace'],
  MACES: ['Mace'],
  MACE: ['Mace'],
  ONE_HAND_AXES: ['Axe'],
  ONE_HAND_AXE: ['Axe'],
  TWO_HAND_AXES: ['Axe'],
  TWO_HAND_AXE: ['Axe'],
  AXES: ['Axe'],
  AXE: ['Axe'],
  ONE_HAND_SWORDS: ['Sword'],
  ONE_HAND_SWORD: ['Sword'],
  TWO_HAND_SWORDS: ['Sword'],
  TWO_HAND_SWORD: ['Sword'],
  THRUSTING_ONE_HAND_SWORDS: ['Sword'],
  THRUSTING_ONE_HAND_SWORD: ['Sword'],
  SWORDS: ['Sword'],
  SWORD: ['Sword'],
  SPEARS: ['Spear'],
  SPEAR: ['Spear'],
  FLAILS: ['Flail'],
  FLAIL: ['Flail'],
  TALISMANS: ['Talisman'],
  TALISMAN: ['Talisman'],
  TRAPS: ['Trap'],
  TRAP: ['Trap'],
  BOWS: ['Bow', 'Ranged'],
  BOW: ['Bow', 'Ranged'],
  CROSSBOWS: ['Crossbow', 'Ranged'],
  CROSSBOW: ['Crossbow', 'Ranged'],
  QUIVERS: ['Quiver'],
  QUIVER: ['Quiver'],
  TOWER_SHIELDS: ['Shield'],
  TOWER_SHIELD: ['Shield'],
  CREST_SHIELDS: ['Shield'],
  CREST_SHIELD: ['Shield'],
  TARGES: ['Shield'],
  TARGE: ['Shield'],
  BUCKLERS: ['Shield'],
  BUCKLER: ['Shield'],
  SHIELDS: ['Shield'],
  SHIELD: ['Shield'],
  FOCI: ['Focus', 'Caster'],
  FOCUS: ['Focus', 'Caster'],
  GLOVES: ['Gloves'],
  GLOVE: ['Gloves'],
  BOOTS: ['Boots'],
  BOOT: ['Boots'],
  HELMETS: ['Helmet'],
  HELMET: ['Helmet'],
  BODY_ARMOURS: ['Body'],
  BODY_ARMOUR: ['Body'],
  BODY_ARMORS: ['Body'],
  BODY_ARMOR: ['Body'],
};

function formatTagLabel(tag: string): string {
  return tag === 'AttackSpeed' ? 'Attack Speed' : tag;
}

function formatImplicitMod(raw: string): string {
  let text = String(raw || '').trim();
  if (!text) return '';
  if (/^local jewel effect base radius\s*\[1000\]$/i.test(text)) return 'Radius: Small';
  text = text.replace(/\s+local level requirement override\s*\[\d+\]\s*$/i, '');
  text = text.replace(/\s+parry cant dash\s*\[\d+\]\s*$/i, '; Parry cannot Dash');
  return text.trim();
}

function getValidProperties(base: BaseItem): { name: string; value: string }[] {
  if (!Array.isArray(base?.properties)) return [];
  return base.properties.filter((p): p is { name: string; value: string } => Boolean(p && typeof p.name === 'string'));
}

function getFormattedImplicits(base: BaseItem): string[] {
  if (!Array.isArray(base?.implicitMods)) return [];
  return base.implicitMods.map(formatImplicitMod).filter(Boolean);
}

function getGrantNames(base: BaseItem): string[] {
  if (!Array.isArray(base?.grants)) return [];
  return base.grants.map((g) => String(g?.name || '').trim()).filter(Boolean);
}

function hasDefenseStat(base: BaseItem, defense: 'Armour' | 'Evasion' | 'ES'): boolean {
  const props = getValidProperties(base);
  const imps = getFormattedImplicits(base);
  if (defense === 'Armour') {
    return props.some((p) => /Armour|Armor/i.test(p.name))
      || imps.some((m) => /(?:to|increased|more|extra|additional)\s+(?:maximum\s+)?Armou?r\b/i.test(m));
  }
  if (defense === 'Evasion') {
    return props.some((p) => /Evasion/i.test(p.name))
      || imps.some((m) => /(?:to|increased|more|extra|additional)\s+(?:maximum\s+)?Evasion(?:\s+Rating)?\b/i.test(m));
  }
  return props.some((p) => /Energy Shield/i.test(p.name))
    || imps.some((m) => /(?:to|increased|more|extra|additional)\s+(?:maximum\s+)?Energy\s+Shield\b/i.test(m));
}

function isDefensiveDamageImplicit(mod: string): boolean {
  return /\bDamage\s+(?:is\s+)?taken\b|\btake\s+(?:\w+\s+)?damage\b|\bHits against you\b|\bapplies to Elemental Damage\b|\bPrevent\b.*\bDamage\b/i.test(mod);
}

function extractNumericValue(val: string): number {
  const nums = (String(val || '').match(/(?<![\d.])-\d+(?:\.\d+)?|\d+(?:\.\d+)?/g) || [])
    .map(Number)
    .filter((n) => !Number.isNaN(n));
  if (!nums.length) return NaN;
  return Math.max(...nums);
}

const CATEGORY_SYNONYMS: Record<string, string[]> = {
  Bucklers: ["Shields"],
  Offhand: ["Shields"],
  Shields: ["Shields"],
};

function normalizeCategorySlug(input?: string): string {
  if (!input) return "";
  const trimmed = input.trim();
  if (!trimmed) return "";
  return trimmed
    .replace(/[^A-Za-z0-9_]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase();
}

function deriveDefenseSuffix(base: BaseItem): string | null {
  const props = Array.isArray(base?.properties) ? base.properties : [];
  const hasArmour = props.some((p) => /Armour|Armor/i.test(p?.name || ""));
  const hasEvasion = props.some((p) => /Evasion/i.test(p?.name || ""));
  const hasES = props.some((p) => /Energy Shield/i.test(p?.name || ""));
  const parts: string[] = [];
  if (hasArmour) parts.push("str");
  if (hasEvasion) parts.push("dex");
  if (hasES) parts.push("int");
  if (!parts.length) return null;
  return parts.join("_");
}

function buildModifierSlugCandidates(base: BaseItem, parentKey: string): string[] {
  const category = base.category || parentKey;
  const exact = poe2ModifierCategory(category, base.name);
  if (exact) return [exact];
  if (category === 'Relics') return [base.name.replace(/ /g, '_')];
  if (category === 'Waystones') {
    const tier = Number(/Tier (\d+)/i.exec(base.name)?.[1]);
    return [tier > 10 ? 'Waystones_Top' : tier > 5 ? 'Waystones_Mid' : 'Waystones_Low'];
  }
  if (['Jewels', 'Wombgifts', 'Pinnacle_Keys', 'Map_Fragments', 'Inscribed_Ultimatum', 'Trial_Coins'].includes(category)) return [];
  const ordered: string[] = [];
  const explicitCategory = normalizeCategorySlug(base?.category);
  const parent = normalizeCategorySlug(parentKey === "All" ? base?.category : parentKey);
  const synonyms = new Set<string>();
  const collectSynonyms = (key?: string) => {
    if (!key) return;
    const normalizedKey = normalizeCategorySlug(key);
    const opts = CATEGORY_SYNONYMS[key] || CATEGORY_SYNONYMS[normalizedKey] || [];
    opts.forEach((entry) => {
      const normalized = normalizeCategorySlug(entry);
      if (normalized) synonyms.add(normalized);
    });
  };
  collectSynonyms(base?.category);
  collectSynonyms(parentKey);
  if (explicitCategory) collectSynonyms(explicitCategory);
  collectSynonyms(parent);

  const seeds = [explicitCategory, parent, ...Array.from(synonyms)].filter(Boolean);
  const defenceSuffix = deriveDefenseSuffix(base);
  if (defenceSuffix) {
    seeds.forEach((seed) => {
      if (!seed) return;
      ordered.push(`${seed}_${defenceSuffix}`);
    });
  }
  seeds.forEach((seed) => {
    if (!seed) return;
    ordered.push(seed);
  });
  const unique = new Set<string>();
  const result: string[] = [];
  ordered.forEach((slug) => {
    const trimmed = slug.trim();
    if (!trimmed) return;
    if (unique.has(trimmed)) return;
    unique.add(trimmed);
    result.push(trimmed);
  });
  return result;
}

function openModifiers(button: HTMLElement): void {
  const raw = button.dataset.modCandidates;
  let slugs: string[] = [];
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) slugs = parsed.map(String).filter(Boolean);
    } catch {
      slugs = raw.split('|').map(entry => entry.trim()).filter(Boolean);
    }
  }
  if (!slugs.length && button.dataset.modCat) slugs = [button.dataset.modCat];
  if (!slugs.length) return;
  try {
    if ((window as any).openModifiersCategory) {
      (window as any).openModifiersCategory(slugs, { bypassDebounce: true });
      return;
    }
  } catch (err) {
    console.warn('[Bases] Failed to open modifiers category via helper:', slugs, err);
  }
  try {
    const select = document.getElementById('categorySelect') as HTMLSelectElement | null;
    if (select) {
      const options = Array.from(select.options);
      let resolved = slugs[0];
      for (const candidate of slugs) {
        const match = options.find(opt => opt.value.toUpperCase() === candidate.toUpperCase());
        if (match) {
          resolved = match.value;
          break;
        }
      }
      select.value = resolved;
    }
    (window as any).setView?.('modifiers');
    (window as any).switchCategory?.();
  } catch (err) {
    console.warn('[Bases] Fallback category switch failed:', err);
  }
}

export async function show(): Promise<void> {
  const tabMod=document.getElementById('tabModifier') as HTMLElement;
  const tabHist=document.getElementById('tabHistory') as HTMLElement;
  const craftingTab=document.getElementById('craftingTab') as HTMLElement;
  const itemsTab=document.getElementById('itemsTab') as HTMLElement;
  tabMod?.classList.remove('active'); tabHist?.classList.remove('active');
  if (craftingTab) { craftingTab.style.background='var(--bg-tertiary)'; craftingTab.style.color='var(--text-primary)'; }
  if (itemsTab) { itemsTab.style.background='var(--accent-blue)'; itemsTab.style.color='#fff'; }
  const content = document.getElementById('content'); if (content) content.style.display='none';
  const hist = document.getElementById('historyContainer'); if (hist) (hist as HTMLElement).style.display='none';
  // Don't set inline display:none - let CSS handle visibility via body classes
  document.getElementById('modifierHeaderInfo')?.setAttribute('style','display:none');
  document.getElementById('whittlingInfo')?.setAttribute('style','display:none');
  // Do not force show control panel; overlay shell manages it
  const ann = document.getElementById('annointsPanel'); if (ann) (ann as HTMLElement).style.display='none';
  document.body.classList.add('crafting-mode');

  const panel = ensurePanel();
  panel.style.display='';
  panel.innerHTML='';
  panel.scrollTop=0;
  return loadBases(panel, false);
}

export async function reload(): Promise<void> {
  const panel = ensurePanel();
  panel.querySelector('.no-mods')?.remove();
  return loadBases(panel, true);
}

async function loadBases(panel: HTMLElement, reloading: boolean): Promise<void> {
  cancelBatch();
  const loader = document.createElement('div');
  loader.className = 'no-mods';
  loader.textContent = reloading ? 'Reloading...' : 'Loading...';
  panel.appendChild(loader);
  // The shell reuses this panel. A newer load or another view replaces our loader.
  const current = () => loader.isConnected && loader.parentElement === panel && panel.style.display !== 'none';
  let rendering = false;
  try {
    const data = await (window as any).electronAPI.getBases();
    if (!current()) return;
    if (!data || data.error) { panel.innerHTML = `<div style='color:var(--accent-red);'>Failed to load Bases. ${catalogHelp(data?.error)}</div>`; return; }
    rendering = true;
    render(data.bases||{});
  } catch {
    if (rendering || current()) panel.innerHTML = `<div style='color:var(--accent-red);'>${reloading ? 'Reload failed' : 'Failed to load Bases'}. ${catalogHelp()}</div>`;
  }
}

function tagRGB(tag: string): [number,number,number]{ const t=(tag||'').toLowerCase();
  if(t==='fire' || t==='life') return [220,68,61];
  if(t==='cold' || t==='mana') return [66,165,245];
  if(t==='lightning') return [255,213,79];
  if(t==='chaos' || t==='minion') return [156,39,176];
  if(t==='es' || t==='energy shield') return [38,198,218];
  if(t==='armour' || t==='armor' || t==='defences') return [109,76,65];
  if(t==='evasion') return [46,125,50];
  if(t==='resist' || t==='resistances') return [255,112,67];
  if(t==='projectile') return [255,179,0];
  if(t==='area') return [171,71,188];
  if(t==='critical' || t==='crit') return [255,179,0];
  if(t==='spell') return [92,107,192];
  if(t==='attack' || t==='attackspeed') return [121,85,72];
  if(t==='damage' || t==='ailments' || t==='mechanics') return [96,125,139];
  if(t==='movement' || t==='move' || t==='attack speed') return [67,160,71];
  if(t==='elemental') return [255,152,0];
  if(t==='physical') return [158,158,158];
  if(t==='block') return [120,144,156];
  return [120,144,156]; }
function chipChrome(tag: string, active: boolean): ChipChrome {
  return buildPoe2ChipChrome(tagRGB(tag), active);
}

export function render(groups: BaseGroups): void {
  const panel=ensurePanel();
  const safeGroups = groups || {};
  const rawCategoryKeys = Object.keys(safeGroups).sort((a,b)=>a.localeCompare(b));
  const categoryKeys = ['All', ...rawCategoryKeys];

  const allBases: BaseItem[] = [];
  const tagCounts: Record<string, number> = {};
  const deriveTags = (base: BaseItem, groupKey: string)=>{
    const tags = new Set<string>();
    const add = (t?: string)=>{ const clean = (t || '').trim(); if(clean) tags.add(clean); };
    const props = getValidProperties(base);
    const imps = getFormattedImplicits(base);
    const grants = getGrantNames(base);
    const singleGrant = grants.length === 1 ? grants[0] : '';

    if(hasDefenseStat(base, 'Armour')) add('Armour');
    if(props.some(p=>/Runic Ward/i.test(p.name)) || imps.some(m=>/\bRunic Ward\b/i.test(m))) add('Runic Ward');
    if(hasDefenseStat(base, 'Evasion')) add('Evasion');
    if(hasDefenseStat(base, 'ES')) add('ES');
    if(props.some(p=>/Block Chance|to Block/i.test(p.name)) || imps.some(m=>/\bBlock\b/i.test(m))) add('Block');
    if(props.some(p=>/\bLife\b/i.test(p.name) || (/Recovers/i.test(p.name) && /\bLife\b/i.test(String(p.value || ''))))
      || imps.some(m=>/\bLife\b/i.test(m) && !/\btheir Life\b/i.test(m))) add('Life');
    if(props.some(p=>/\bMana\b/i.test(p.name) || (/Recovers/i.test(p.name) && /\bMana\b/i.test(String(p.value || ''))))
      || imps.some(m=>/\bMana\b/i.test(m))
      || (singleGrant && /\bMana\b/i.test(singleGrant))) add('Mana');
    if(props.some(p=>/Attacks per Second|Attack Speed/i.test(p.name)) || imps.some(m=>/\bAttack Speed\b/i.test(m))) add('AttackSpeed');
    if(props.some(p=>/Critical/i.test(p.name)) || imps.some(m=>/\bCritical\b/i.test(m))) add('Crit');
    if(imps.some(m=>/\bSpells?\b|\bCast Speed\b/i.test(m)) || (singleGrant && /\bSpell/i.test(singleGrant))) add('Spell');
    if(props.some(p=>/Attacks per Second|Attack Speed/i.test(p.name)) || imps.some(m=>/\bAttacks?\b/i.test(m) && !/^Cannot use .*Attacks\b/i.test(m))) add('Attack');
    if(props.some(p=>/\bDamage\b/i.test(p.name)) || imps.some(m=>/\bDamage\b/i.test(m) && !isDefensiveDamageImplicit(m))) add('Damage');
    if(props.some(p=>/Physical Damage/i.test(p.name)) || imps.some(m=>/\bPhysical\b/i.test(m))) add('Physical');
    if(props.some(p=>/Fire Damage/i.test(p.name))
      || imps.some(m=>/\bFire\s+(?:Damage|Resistance|Resistances|Skills?|Penetration|Exposure|Ailment|Spells?|Attacks?)\b|\bFire\s+and\s+(?:Cold|Lightning)\b/i.test(m))
      || (singleGrant && /\bFire\b|\bFirebolt\b/i.test(singleGrant))) add('Fire');
    if(props.some(p=>/Cold Damage/i.test(p.name))
      || imps.some(m=>/\bCold\b/i.test(m))
      || (singleGrant && /\bCold\b|\bPurity of Ice\b/i.test(singleGrant))) add('Cold');
    if(props.some(p=>/Lightning Damage/i.test(p.name))
      || imps.some(m=>/\bLightning\b/i.test(m))
      || (singleGrant && /\bLightning\b/i.test(singleGrant))) add('Lightning');
    if(tags.has('Fire') || tags.has('Cold') || tags.has('Lightning')
      || props.some(p=>/\bElemental\b/i.test(p.name))
      || imps.some(m=>/\bElemental\b/i.test(m))) add('Elemental');
    if(props.some(p=>/Chaos Damage/i.test(p.name))
      || imps.some(m=>/\bChaos\b/i.test(m))
      || (singleGrant && /\bChaos\b/i.test(singleGrant))) add('Chaos');
    if(imps.some(m=>(/\bStrength\b/i.test(m) && !/\bRequirement\b/i.test(m)) || /\ball Attributes\b/i.test(m))) add('Strength');
    if(imps.some(m=>(/\bDexterity\b/i.test(m) && !/\bRequirement\b/i.test(m)) || /\ball Attributes\b/i.test(m))) add('Dexterity');
    if(imps.some(m=>(/\bIntelligence\b/i.test(m) && !/\bRequirement\b/i.test(m)) || /\ball Attributes\b/i.test(m))) add('Intelligence');
    if(grants.length) add('Skill');
    if(props.some(p=>/Movement Speed/i.test(p.name) && extractNumericValue(p.value) > 0) || imps.some(m=>/\bMovement Speed\b/i.test(m))) add('Move');
    if(props.some(p=>/\bResist(?:ance|ances)?\b/i.test(p.name)) || imps.some(m=>/\bResist(?:ance|ances)?\b/i.test(m))) add('Resist');

    const categorySlug = normalizeCategorySlug((base.category || '').trim() || groupKey);
    const classTags = CATEGORY_CLASS_TAGS[categorySlug];
    if (classTags) {
      for (const classTag of classTags) add(classTag);
    }

    base.__tags = [...tags];
    for (const tag of tags) tagCounts[tag] = (tagCounts[tag] || 0) + 1;
  };
  for (const key of rawCategoryKeys) {
    const items = safeGroups[key];
    if (!Array.isArray(items)) continue;
    for (const base of items) {
      if (!base) continue;
      base.category = (base.category || '').trim() || key;
      deriveTags(base, key);
      allBases.push(base);
    }
  }
  const allTags = Object.keys(tagCounts).sort();

  const selectedTags=new Set<string>();
  let tagsExpanded = false; // Track Show More/Less state
  // Multi-select defense filters (user can now pick any combination of Armour / Evasion / ES)
  const defenseQuick = new Set<'Armour'|'Evasion'|'ES'>();
  let sortTag: keyof typeof propMatchers | 'Level' | null = null;
  let sortDir: 'asc'|'desc' = 'desc';
  let levelSortCycle: 0|1|2 = 0; // 0=none, 1=asc, 2=desc

  panel.innerHTML=`
    <div class='page-inner'>
      <div style='display:flex; gap:6px; align-items:center; margin-bottom:8px;'>
          <select id='baseCategorySelect' style='padding:4px 6px; background:var(--bg-tertiary); border:1px solid var(--border-color); color:var(--text-primary); border-radius:4px; font-size:12px;'>
            ${categoryKeys.map(c=>`<option value='${escapeHtml(c)}'>${escapeHtml(c.replace(/_/g,' '))}</option>`).join('')}
          </select>
          <input id='baseSearch' type='text' placeholder='Search bases...' style='flex:1; padding:4px 8px; background:var(--bg-tertiary); border:1px solid var(--border-color); border-radius:4px; color:var(--text-primary); font-size:12px;'>
          <button id='baseClear' class='pin-btn' style='padding:4px 8px;'>Clear</button>
      </div>
      <div id='baseDefQuick' style='display:flex; gap:6px; margin:-4px 0 10px; justify-content:center;'></div>
      <div style='background:var(--bg-secondary); padding:8px; border-radius:6px; margin-bottom:8px;'>
        <div id='baseTagFilters' style='display:flex; flex-wrap:wrap; gap:4px; justify-content:center; width:100%;'></div>
      </div>
      <div id='baseList' style='display:grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap:10px;'></div>
    </div>`;

  const searchEl=panel.querySelector('#baseSearch') as HTMLInputElement;
  const clearBtn=panel.querySelector('#baseClear') as HTMLButtonElement;
  const selectEl=panel.querySelector('#baseCategorySelect') as HTMLSelectElement;
  const listEl=panel.querySelector('#baseList') as HTMLElement;
  const quickWrap=panel.querySelector('#baseDefQuick') as HTMLElement;
  const tagWrap=panel.querySelector('#baseTagFilters') as HTMLElement;

  function renderTagFilters(){
    if(!tagWrap) return; tagWrap.innerHTML='';
    
    // Calculate if we need Show More button (approx 3 rows = ~21 tags @ 11px font with typical tag lengths)
    const MAX_TAGS_COLLAPSED = 21;
    const tagsToShow = (tagsExpanded || allTags.length <= MAX_TAGS_COLLAPSED) ? allTags : allTags.slice(0, MAX_TAGS_COLLAPSED);
    const needsShowMore = allTags.length > MAX_TAGS_COLLAPSED;
    
    tagsToShow.forEach(tag=>{
      const btn=document.createElement('div');
      const active=selectedTags.has(tag);
      const count = tagCounts[tag]||0;
      const label = formatTagLabel(tag);
      btn.textContent = count ? `${label} (${count})` : label;
      applyFilterChipChrome(btn, chipChrome(tag, active), { padding: '3px 10px', fontWeight: active ? '600' : '500' });
      btn.style.margin = '0 4px 4px 0';
      btn.addEventListener('click',()=>{ active?selectedTags.delete(tag):selectedTags.add(tag); build(); renderTagFilters(); });
      tagWrap.appendChild(btn);
    });
    
    // Show More/Less button
    if (needsShowMore) {
      const showMoreBtn = document.createElement('div');
      showMoreBtn.textContent = tagsExpanded ? 'Show Less' : `Show More (${allTags.length - MAX_TAGS_COLLAPSED} more)`;
      showMoreBtn.style.cursor = 'pointer';
      showMoreBtn.style.userSelect = 'none';
      showMoreBtn.style.padding = '2px 6px';
      showMoreBtn.style.border = '1px solid var(--border-color)';
      showMoreBtn.style.borderRadius = '4px';
      showMoreBtn.style.background = 'var(--bg-secondary)';
      showMoreBtn.style.color = 'var(--text-secondary)';
      showMoreBtn.style.fontStyle = 'italic';
      showMoreBtn.addEventListener('click', () => {
        tagsExpanded = !tagsExpanded;
        renderTagFilters();
      });
      tagWrap.appendChild(showMoreBtn);
    }
    
    // Reset button
  if(selectedTags.size){ const reset=document.createElement('div'); reset.textContent='Reset'; applyFilterChipChrome(reset, { border: '1px solid var(--accent-red)', background: 'var(--accent-red)', color: '#fff' }, { padding: '3px 10px', fontWeight: '600' }); reset.style.margin = '0 4px 4px 0'; reset.addEventListener('click',()=>{ selectedTags.clear(); build(); renderTagFilters(); }); tagWrap.appendChild(reset); }
  }
  function baseMatchesTags(b: BaseItem){ if(!selectedTags.size) return true; if(!Array.isArray(b.__tags) || !b.__tags.length) return false; return [...selectedTags].every(t=> (b.__tags as string[]).includes(t)); }
  function matchesDefenseQuick(b: BaseItem){
    if(!defenseQuick.size) return true;
    // All selected defenses must be present (intersection semantics)
    for(const sel of defenseQuick){
      if(!hasDefenseStat(b, sel)) return false;
    }
    return true;
  }

  function highlight(s: string){ return s.replace(/(\d+%?)/g,'<span class="mod-value">$1</span>'); }

  function build(): void {
    if (!listEl.isConnected) return;
    cancelBatch();
    const cat=selectEl.value;
    const f=(searchEl.value||'').toLowerCase().trim(); listEl.innerHTML='';
    const basesArr = cat === 'All' ? allBases : (Array.isArray(safeGroups[cat]) ? safeGroups[cat] : []);
    const arr=basesArr.filter(b=>(!f || (b.name||'').toLowerCase().includes(f)
      || (b.category||'').replace(/_/g,' ').toLowerCase().includes(f)
      || getValidProperties(b).some(p => p.name.toLowerCase().includes(f))
      || (Array.isArray(b.implicitMods) && b.implicitMods.some(m=>String(m||'').toLowerCase().includes(f) || formatImplicitMod(m).toLowerCase().includes(f)))
      || getGrantNames(b).some(g=>g.toLowerCase().includes(f))) && baseMatchesTags(b) && matchesDefenseQuick(b));
    if(sortTag==='Level'){
      // Level sort based on requiredLevel
      arr.forEach(b=>{ (b as any).__sortVal = b.requiredLevel ?? -Infinity; });
      arr.sort((a,b)=>{ const av=(a as any).__sortVal, bv=(b as any).__sortVal; if(av===bv) return (a.name||'').localeCompare(b.name||''); return sortDir==='desc'? (bv-av):(av-bv); });
    } else if(sortTag){
      const matches = propMatchers[sortTag];
      arr.forEach(b=>{ let val=-Infinity; const props = getValidProperties(b); if(sortTag==='Elemental'){ let sum=0; let found=false; props.forEach(p=>{ if(matches(p)){ const n=extractNumericValue(p.value); if(!isNaN(n)){ sum+=n; found=true; }}}); if(found) val=sum; }
        else { props.forEach((p)=>{ if(matches(p)){ const n=extractNumericValue(p.value); if(!isNaN(n) && n>val) val=n; }});} (b as any).__sortVal=val; });
      arr.sort((a,b)=>{ const av=(a as any).__sortVal, bv=(b as any).__sortVal; if(av===bv) return (a.name||'').localeCompare(b.name||''); return sortDir==='desc'? (bv-av):(av-bv); });
    } else if(defenseQuick.size>1){
      // Composite defense sort: sum of selected defense values
      arr.forEach(b=>{
        const props=getValidProperties(b);
        let total=0; let missing=false;
        const need=[...defenseQuick];
        need.forEach(sel=>{
          let best=-Infinity;
            props.forEach(p=>{
              if(sel==='Armour' && /Armour|Armor/i.test(p.name)) { const n=extractNumericValue(p.value); if(!isNaN(n) && n>best) best=n; }
              if(sel==='Evasion' && /Evasion/i.test(p.name)) { const n=extractNumericValue(p.value); if(!isNaN(n) && n>best) best=n; }
              if(sel==='ES' && /Energy Shield/i.test(p.name)) { const n=extractNumericValue(p.value); if(!isNaN(n) && n>best) best=n; }
            });
          if(best===-Infinity) missing=true; else total+=best;
        });
        (b as any).__sortVal = missing? -Infinity : total;
      });
      arr.sort((a,b)=>{ const av=(a as any).__sortVal, bv=(b as any).__sortVal; if(av===bv) return (a.name||'').localeCompare(b.name||''); return bv-av; });
    }
    function makeCard(b: BaseItem) {
      const card=document.createElement('div');
      card.style.width='100%';
      card.style.background='var(--bg-card)';
      card.style.border='1px solid var(--border-color)';
      card.style.borderRadius='8px';
      card.style.padding='8px';
      card.style.display='flex';
      card.style.gap='12px';
      card.style.alignItems='flex-start';
      // Use imageLocal if available, fallback to image (legacy)
      const imgSrc = b.imageLocal || b.image;
      const imgBlock = imgSrc ? `<div style='flex:0 0 110px; display:flex; align-items:flex-start; justify-content:center;'><img class='base-img' src="${TRANSPARENT_PLACEHOLDER}" data-orig-src='${escapeHtml(imgSrc)}' alt='' style='width:110px; height:110px; object-fit:contain; image-rendering:crisp-edges;'></div>` : `<div style='flex:0 0 110px;'></div>`;
      const cleanedImplicits = getFormattedImplicits(b);
      const implicitHtml = cleanedImplicits.length ? `<div style=\"font-size:11px; margin-bottom:4px;\">${cleanedImplicits.map(m=>highlight(m)).join('<br>')}</div>` : '<div style=\"font-size:10px; color:var(--text-muted); margin-bottom:4px;\">No implicit</div>';
      const validGrants = (Array.isArray(b.grants) ? b.grants : []).filter((g): g is { name: string; level?: number } => Boolean(g && typeof g.name === 'string' && g.name.trim()));
      const grantHtml = validGrants.length ? `<div style='font-size:10px; color:var(--accent-blue); margin-bottom:4px;'>${validGrants.map(g=>`Grants Skill: ${escapeHtml(g.name)}${g.level?` (Level ${g.level})`:''}`).join('<br>')}</div>` : '';
      const validProps = getValidProperties(b);
      const propHtml = validProps.length ? `<div style=\"font-size:10px; display:flex; flex-wrap:wrap; gap:4px; margin-bottom:4px;\">${validProps.map(p=>`<span style='background:var(--bg-tertiary); padding:2px 4px; border-radius:3px;'>${escapeHtml(p.name)}: ${escapeHtml(propertyValue(p))}</span>`).join('')}</div>` : '';
      const tagsLine = (b.__tags&&b.__tags.length) ? `<div style='display:flex; flex-wrap:wrap; gap:4px; margin-top:2px;'>${(b.__tags||[]).map(t=>{
        const highlightTag = (sortTag===t) || (defenseQuick.size>1 && defenseQuick.has(t as any) && ['Armour','Evasion','ES'].includes(t));
        return `<span style=\"background:${highlightTag?'var(--accent-blue)':'var(--bg-tertiary)'}; padding:2px 6px; border-radius:4px; font-size:10px; cursor:pointer;\" data-sort-tag='${escapeHtml(t)}'>${escapeHtml(formatTagLabel(t))}</span>`;
      }).join('')}</div>` : '';
      const slugCandidates = buildModifierSlugCandidates(b, cat);
      const primarySlug = slugCandidates.length ? slugCandidates[0] : '';
      const sortBadge = (sortTag && sortTag!=='Level' && (b as any).__sortVal!==-Infinity)?` <span style='font-size:11px; color:var(--accent-blue);'>(${(b as any).__sortVal})</span>`:'';
      const requiredLvl = b.requiredLevel ? ` <span class='req-level-clickable' data-req-level='${b.requiredLevel}' style='font-size:11px; color:var(--text-secondary); cursor:pointer; text-decoration:${sortTag==='Level'?'underline':'none'};' title='Click to sort by level'>(Requires ${escapeHtml(b.requirements || `Level ${b.requiredLevel}`)})</span>` : '';
      const safeName = escapeHtml(b.name || '');
      const safeSlug = escapeHtml(primarySlug);
      const modButton = primarySlug
        ? `<button class='base-modifiers-btn' data-mod-cat='${safeSlug}' data-mod-candidates='${escapeHtml(JSON.stringify(slugCandidates))}' title='Open modifiers for ${safeName}' aria-label='Open modifiers for ${safeName}' style='border:1px solid var(--border-color); background:var(--bg-tertiary); color:var(--text-secondary); width:26px; height:26px; border-radius:6px; display:inline-flex; align-items:center; justify-content:center; font-size:13px; cursor:pointer; transition:background 0.15s ease;'>✦</button>`
        : '';
      const headerLine = `<div style='display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px;'>
        <div style='font-weight:600; font-size:15px;'>${safeName}${requiredLvl}${sortBadge}</div>
        ${modButton}
      </div>`;
      const right = `<div style='flex:1; display:flex; flex-direction:column;'>
        ${headerLine}
        ${implicitHtml}${grantHtml}${propHtml}${tagsLine}
      </div>`;
      card.innerHTML = imgBlock + right;
      return card;
    }

    // Keep the first results synchronous. Cap node count too, since the overlay
    // measures the new elements for text scaling after each batch is attached.
    let index = 0;
    function appendBatch() {
      const batch = document.createDocumentFragment();
      const end = Math.min(arr.length, index + (index === 0 ? 16 : 32));
      const deadline = performance.now() + 4;
      do {
        batch.appendChild(makeCard(arr[index++]));
      } while (index < end && performance.now() < deadline);
      bindImageFallback(batch, 'img.base-img', `<svg xmlns="http://www.w3.org/2000/svg" width="110" height="110" viewBox="0 0 110 110"><rect width="110" height="110" rx="8" fill="#222"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#555" font-size="12" font-family="sans-serif">?</text></svg>`, 0.5);
      listEl.appendChild(batch);
      if (index >= arr.length) return;
      const frame = requestAnimationFrame(() => {
        if (pendingFrame !== frame) return;
        pendingFrame = undefined;
        if (listEl.isConnected && panel.contains(listEl) && panel.style.display !== 'none') appendBatch();
      });
      pendingFrame = frame;
    }
    if (arr.length) appendBatch();
  }

  function cycleLevelSort() {
    levelSortCycle = (levelSortCycle + 1) % 3 as 0|1|2;
    sortTag = levelSortCycle ? 'Level' : null;
    sortDir = levelSortCycle === 1 ? 'asc' : 'desc';
  }

  listEl.addEventListener('click', (event) => {
    const target = (event.target as Element).closest<HTMLElement>('button.base-modifiers-btn, .req-level-clickable, [data-sort-tag]');
    if (!target || !listEl.contains(target)) return;
    event.stopPropagation();
    if (target.classList.contains('base-modifiers-btn')) {
      event.preventDefault();
      openModifiers(target);
      return;
    }
    if (target.classList.contains('req-level-clickable')) {
      cycleLevelSort();
    } else {
      const tag = target.dataset.sortTag;
      if (!tag || !Object.hasOwn(propMatchers, tag)) return;
      sortTag = sortTag === tag ? null : tag as keyof typeof propMatchers;
      sortDir = 'desc';
      levelSortCycle = 0;
    }
    build();
    panel.scrollTo({ top: 0, behavior: 'smooth' });
  });

  function renderDefenseQuick(){
    if(!quickWrap) return; quickWrap.innerHTML='';
    const defs: {k:'Armour'|'Evasion'|'ES'|'Level'; label:string}[] = [
      {k:'Armour',label:'Armour'},
      {k:'Evasion',label:'Evasion'},
      {k:'ES',label:'Energy Shield'},
      {k:'Level',label:'Level'}
    ];
    defs.forEach(d=>{
      const active = (d.k==='Level') ? (sortTag==='Level') : defenseQuick.has(d.k as any);
      const btn=document.createElement('button');
      btn.textContent=d.label;
      btn.style.padding='4px 10px';
      btn.style.fontSize='12px';
      btn.style.border='1px solid var(--border-color)';
      btn.style.borderRadius='4px';
      btn.style.cursor='pointer';
      btn.style.background= active ? 'var(--accent-blue)' : 'var(--bg-tertiary)';
      btn.style.color= active ? '#fff':'var(--text-primary)';
      btn.addEventListener('click',()=>{
        if(d.k==='Level') {
          cycleLevelSort();
        } else {
          if(active){ defenseQuick.delete(d.k as any); }
          else { defenseQuick.add(d.k as any); }
          // Sorting: only auto-apply if a single defense selected; otherwise clear defense-based sort
          if(defenseQuick.size===1){ const only=[...defenseQuick][0]; sortTag=only as any; sortDir='desc'; }
          else if(['Armour','Evasion','ES'].includes(sortTag as string)) { sortTag=null; }
          levelSortCycle = 0; // reset level sort when using defense filters
        }
        build();
        panel.scrollTo({top:0, behavior:'smooth'});
        renderDefenseQuick();
      });
      quickWrap.appendChild(btn);
    });
    if(defenseQuick.size){
      const clear=document.createElement('button');
      clear.textContent='×';
      clear.title='Clear defense filters';
      clear.style.padding='4px 8px';
      clear.style.fontSize='12px';
      clear.style.border='1px solid var(--border-color)';
      clear.style.borderRadius='4px';
      clear.style.cursor='pointer';
      clear.style.background='var(--accent-red)';
      clear.style.color='#fff';
      clear.addEventListener('click',()=>{
        defenseQuick.clear();
        if(['Armour','Evasion','ES'].includes(sortTag as string)) sortTag=null;
        build();
        panel.scrollTo({top:0, behavior:'smooth'});
        renderDefenseQuick();
      });
      quickWrap.appendChild(clear);
    }
  }

  searchEl.addEventListener('input',()=>build());
  clearBtn.addEventListener('click',()=>{ 
    // Clear ALL filters
    searchEl.value=''; 
    selectedTags.clear(); 
    defenseQuick.clear(); 
    sortTag=null; 
    levelSortCycle=0;
    build(); 
    renderTagFilters(); 
    renderDefenseQuick(); 
    searchEl.focus(); 
  });
  selectEl.addEventListener('change',()=>build());
  renderTagFilters();
  renderDefenseQuick();
  build();
}
