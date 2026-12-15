import { withoutArmourReferences, withoutFiringVerbs } from "../../shared/effectText";
import { catalogHelp } from "../../shared/catalogError";
// Uniques panel module: encapsulates Uniques UI and logic and exposes a window facade for overlay.html delegation
import { fillCardGrids, type CardGrid } from "../../shared/cardGrid";
import { applyFilterChipChrome, escapeHtml, type ChipChrome, sanitizeCraftingHtml } from "../../utils";
import { buildPoe2ChipChrome } from "../../shared/filterChips";
import { bindImageFallback } from "../utils/imageFallback";
import { TRANSPARENT_PLACEHOLDER } from "../utils/imagePlaceholder";
import { resolveLocalImage } from "../utils/localImage";

// Helper to get image path - returns the path that will be resolved by auto-resolver
function getImagePath(item: any): string {
  return resolveLocalImage(item.imageLocal, item.image);
}

type UniqueItem = {
  name: string;
  typeLine: string;
  group?: string;
  image?: string;
  imageLocal?: string;
  requiredLevel?: number;
  implicitMods?: string[];
  explicitMods?: string[];
};

type UniqueGroups = Record<string, UniqueItem[]>; // e.g. { Weapon: [...], Armour: [...], Other: [...] }

type PreparedUnique = {
  item: UniqueItem;
  cleanedImplicits: string[];
  cleanedExplicits: string[];
  tags: Set<string>;
  searchText: string;
};

const DEFAULT_SECTION_ORDER = ["Weapon", "Armour", "Other"] as const;

const ENEMY_ATTACK_RE = /\benem(?:y|ies'?)\s+attacks?\b|\battackers?\b/gi;

type TagMatcher = {
  tag: string;
  test: (line: string) => boolean;
};

const TAG_MATCHERS: readonly TagMatcher[] = [
  { tag: 'Attack', test: line => /\battacks?\b/i.test(line.replace(ENEMY_ATTACK_RE, ' ')) },
  { tag: 'Attack Speed', test: line => /\battack(?:\s+and\s+cast)?\s+speed\b|\battacks?\s+per\s+second\b/i.test(line) },
  { tag: 'Minion', test: line => /\bminions?\b/i.test(line) },
  { tag: 'Curse', test: line => /\bcurs(?:e|ed|es|ing)\b/i.test(line) },
  { tag: 'Cold', test: line => /\bcold\b/i.test(line) },
  { tag: 'Lightning', test: line => /\blightning\b/i.test(line) },
  { tag: 'Fire', test: line => /\bfire(?:bolt|ball|storm)?\b/i.test(withoutFiringVerbs(line)) },
  { tag: 'Chaos', test: line => /\bchaos\b/i.test(line) },
  { tag: 'Bleed', test: line => /\bbleed(?:ing|s)?\b/i.test(line) },
  { tag: 'Electrocute', test: line => /\belectrocut(?:e|ed|es|ing|ion)\b/i.test(line) },
  { tag: 'Poison', test: line => /\bpoison(?:ed|ing|s)?\b/i.test(line) },
  { tag: 'Freeze', test: line => /\bfreez(?:e|es|ing)\b|\bfrozen\b/i.test(line) },
  { tag: 'Stun', test: line => /\bstun(?:ned|ning|s)?\b/i.test(line) },
  { tag: 'Critical', test: line => /\bcritical(?:ly)?\b/i.test(line) },
  { tag: 'Life', test: line => /\blife\b|\bhealth\b/i.test(line) },
  { tag: 'Mana', test: line => /\bmana\b/i.test(line) },
  { tag: 'Energy Shield', test: line => /\benergy\s+shield\b/i.test(line) },
  { tag: 'Armour', test: line => /\barmou?r\b/i.test(withoutArmourReferences(line)) },
  { tag: 'Evasion', test: line => /\bevasion\b/i.test(line) },
  { tag: 'Movement', test: line => /\bmovement\b|\bmoving\b|\bmove[sd]?\b/i.test(line) },
  { tag: 'Aura', test: line => /\bauras?\b/i.test(line) },
  { tag: 'Cast Speed', test: line => /\bcast\s+speed\b/i.test(line) },
  { tag: 'Spell', test: line => /\bspells?\b/i.test(line) },
  { tag: 'Projectile', test: line => /\bprojectiles?\b/i.test(line) },
  { tag: 'Area', test: line => /\barea\s+(?:of\s+effect|damage|skills?)\b/i.test(line) },
];

const state = {
  panelEl: null as HTMLElement | null,
  groups: {} as UniqueGroups,
};

function ensurePanel(): HTMLElement {
  if (state.panelEl && document.body.contains(state.panelEl)) return state.panelEl;
  const existing = document.getElementById('craftingPanel') as HTMLElement | null;
  if (existing) { state.panelEl = existing; return existing; }
  const el = document.createElement('div');
  el.id = 'craftingPanel';
  el.className = 'content';
  el.style.padding = '8px';
  const footer = document.getElementById('footer');
  if (footer && footer.parentNode) footer.parentNode.insertBefore(el, footer);
  state.panelEl = el;
  return el;
}

function formatUniqueMod(raw: string): string | null {
  let text = (raw || "").replace(/<img[^>]*>/gi, "").trim();
  if (!text) return null;
  if (/^local jewel effect base radius\s*\[1000\]$/i.test(text)) return "Radius: Small";
  if (/^[a-z][a-z0-9 +%:'-]*\s*\[-?\d+\]$/.test(text)) return null;
  if (/^local display [a-z0-9 X+%:'-]*\s*\[-?\d+\]$/.test(text)) return null;
  text = text.replace(/\s*\[\d+,\d+\]\s*$/, "");
  text = text.replace(/\s*\(Hidden\)\s*$/i, "");
  return text.trim() || null;
}

function stripMarkup(text: string): string {
  return (text || '')
    .replace(/<img[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractUniqueTags(plainMods: string[]): Set<string> {
  const tags = new Set<string>();
  for (const line of plainMods) {
    if (!line) continue;
    for (const matcher of TAG_MATCHERS) {
      if (!tags.has(matcher.tag) && matcher.test(line)) {
        tags.add(matcher.tag);
      }
    }
  }
  return tags;
}

function prepareUniqueItem(item: UniqueItem): PreparedUnique {
  const cleanedImplicits = (Array.isArray(item.implicitMods) ? item.implicitMods : [])
    .map(formatUniqueMod)
    .filter((m): m is string => Boolean(m));
  const cleanedExplicits = (Array.isArray(item.explicitMods) ? item.explicitMods : [])
    .map(formatUniqueMod)
    .filter((m): m is string => Boolean(m));
  const plainMods = [...cleanedImplicits, ...cleanedExplicits].map(stripMarkup).filter(Boolean);
  const tags = extractUniqueTags(plainMods);
  const searchText = [item.name || '', item.typeLine || '', ...plainMods].join('\n').toLowerCase();
  return {
    item,
    cleanedImplicits,
    cleanedExplicits,
    tags,
    searchText,
  };
}

function normalizeGroups(groups: UniqueGroups | null | undefined): UniqueGroups {
  if (!groups || typeof groups !== 'object' || Array.isArray(groups)) return {};
  return groups;
}

function getSectionKeys(groups: UniqueGroups): string[] {
  const keys: string[] = [];
  for (const sec of DEFAULT_SECTION_ORDER) {
    if (Array.isArray(groups[sec])) keys.push(sec);
  }
  for (const sec of Object.keys(groups)) {
    if (!keys.includes(sec) && Array.isArray(groups[sec])) keys.push(sec);
  }
  return keys;
}

function highlightNumbers(s: string): string {
  if (!s) return "";
  return s
    .replace(/(\d+\s*[–-]\s*\d+)/g, '<span class="mod-value">$1</span>')
    .replace(/(?<![A-Za-z0-9>])([+\-]?\d+)(?![A-Za-z0-9<])/g, '<span class="mod-value">$1</span>')
    .replace(/(\d+%)/g, '<span class="mod-value">$1</span>')
    .replace(/([\[\]\(\)%])/g, '<span class="mod-value">$1</span>');
}

export async function show(): Promise<void> {
  const tabMod = document.getElementById("tabModifier") as HTMLElement;
  const tabHist = document.getElementById("tabHistory") as HTMLElement;
  const craftingTab = document.getElementById("craftingTab") as HTMLElement;
  const itemsTab = document.getElementById("itemsTab") as HTMLElement;
  const contentMod = document.getElementById("content") as HTMLElement;
  const contentHist = document.getElementById("historyContent") as HTMLElement;
  tabMod?.classList.remove("active"); tabHist?.classList.remove("active");
  if (craftingTab) { craftingTab.style.background = "var(--bg-tertiary)"; craftingTab.style.color = "var(--text-primary)"; }
  if (itemsTab) { itemsTab.style.background = "var(--accent-blue)"; itemsTab.style.color = "#fff"; }
  if (contentMod) contentMod.style.display = "none";
  if (contentHist) contentHist.style.display = "none";
  // Don't set inline display:none - let CSS handle visibility via body classes
  document.getElementById("modifierHeaderInfo")?.setAttribute("style", "display:none");
  document.getElementById("whittlingInfo")?.setAttribute("style", "display:none");
  document.getElementById("controlPanel")?.setAttribute("style", "");
  // Hide Annoints panel if visible
  const ann = document.getElementById("annointsPanel");
  if (ann) (ann as HTMLElement).style.display = "none";
  document.body.classList.add("crafting-mode");

  const panel = ensurePanel();
  panel.style.display = "";
  panel.innerHTML = `<div class='no-mods'>Loading...</div>`;
  const loader = panel.firstElementChild;
  const loadCancelled = () => !loader?.isConnected || panel.style.display === 'none';
  panel.scrollTop = 0;
  try {
    const data = await (window as any).electronAPI.getUniques();
    if (loadCancelled()) return;
    if (!data || data.error) {
      panel.innerHTML = `<div style='color:var(--accent-red);'>Failed to load Uniques. ${catalogHelp(data?.error)}</div>`; return;
    }
    render(data.uniques || {});
  } catch (err) {
    if (loadCancelled()) return;
    panel.innerHTML = `<div style='color:var(--accent-red);'>Failed to load Uniques. ${catalogHelp(err)}</div>`;
  }
}

export function render(groups: UniqueGroups): void {
  const panel = ensurePanel();
  state.groups = normalizeGroups(groups);
  const sectionKeys = getSectionKeys(state.groups);

  // Precompute cleaned mods, search text, and tags once so counts and filtering cannot drift
  const uniqueTags = new Set<string>();
  const tagCounts: Record<string, number> = {};
  const preparedBySection: Record<string, PreparedUnique[]> = {};

  sectionKeys.forEach(sec => {
    const rawItems = Array.isArray(state.groups[sec]) ? state.groups[sec] : [];
    const preparedList: PreparedUnique[] = [];
    rawItems.forEach((item: UniqueItem) => {
      if (!item || typeof item !== 'object') return;
      const prepared = prepareUniqueItem(item);
      preparedList.push(prepared);
      prepared.tags.forEach(t => {
        uniqueTags.add(t);
        tagCounts[t] = (tagCounts[t] || 0) + 1;
      });
    });
    preparedBySection[sec] = preparedList;
  });

  const sortedTags = [...uniqueTags].sort();
  const selectedTags = new Set<string>();

  const controls = `<div style='display:flex; gap:6px; align-items:center; margin-bottom:8px;'>
    <input id='uniqueSearch' type='text' placeholder='Search uniques...' style='flex:1; padding:4px 8px; background:var(--bg-tertiary); border:1px solid var(--border-color); border-radius:4px; color:var(--text-primary); font-size:12px;'>
    <button id='uniqueClear' class='pin-btn' style='padding:4px 8px;'>Clear</button>
  </div>
  <div style='background:var(--bg-secondary); padding:8px; border-radius:6px; margin-bottom:8px;'>
    <div id='uniqueTagFilters' style='display:flex; flex-wrap:wrap; gap:4px; justify-content:center; width:100%;'></div>
  </div>
  <div id='uniqueSections' style='display:flex; flex-direction:column; gap:14px;'></div>`;
  // Wrap in page-inner for consistent centering like other crafting panels
  panel.innerHTML = `<div class='page-inner'>${controls}</div>`;

  const searchEl = panel.querySelector('#uniqueSearch') as HTMLInputElement;
  const clearBtn = panel.querySelector('#uniqueClear') as HTMLButtonElement;
  const container = panel.querySelector('#uniqueSections') as HTMLElement;
  const tagWrap = panel.querySelector('#uniqueTagFilters') as HTMLElement;

  function tagRGB(tag: string): [number, number, number] { const t=(tag||'').toLowerCase();
    if(t==='fire' || t==='life') return [220,68,61];
    if(t==='cold' || t==='mana') return [66,165,245];
    if(t==='lightning') return [255,213,79];
    if(t==='chaos' || t==='minion') return [156,39,176];
    if(t==='energy shield' || t==='es') return [38,198,218];
    if(t==='armour' || t==='armor' || t==='defences') return [109,76,65];
    if(t==='evasion') return [46,125,50];
    if(t==='resistances' || t==='resist') return [255,112,67];
    if(t==='projectile') return [255,179,0];
    if(t==='area') return [171,71,188];
    if(t==='critical' || t==='crit') return [255,179,0];
    if(t==='spell') return [92,107,192];
    if(t==='attack' ) return [121,85,72];
    if(t==='damage' || t==='ailments' || t==='mechanics') return [96,125,139];
    if(t==='movement' || t==='attack speed' || t==='speed') return [67,160,71];
    if(t==='elemental') return [255,152,0];
    return [120,144,156]; }
  function chipChrome(tag: string, active: boolean): ChipChrome {
    return buildPoe2ChipChrome(tagRGB(tag), active);
  }

  function renderTagFilters(): void {
    if (!tagWrap) return; tagWrap.innerHTML='';
    sortedTags.forEach(tag => {
      const btn = document.createElement('div');
      const active = selectedTags.has(tag);
      const count = tagCounts[tag] || 0;
      btn.textContent = count ? `${tag} (${count})` : tag;
      applyFilterChipChrome(btn, chipChrome(tag, active), { padding: '3px 10px', fontWeight: active ? '600' : '500' });
      btn.style.margin = '0 4px 4px 0';
      btn.addEventListener('click',()=>{ active?selectedTags.delete(tag):selectedTags.add(tag); build(searchEl?.value||''); renderTagFilters(); });
      tagWrap.appendChild(btn);
    });
    if (selectedTags.size) {
      const reset=document.createElement('div');
      reset.textContent='Reset';
      applyFilterChipChrome(reset, { border: '1px solid var(--accent-red)', background: 'var(--accent-red)', color: '#fff' }, { padding: '3px 10px', fontWeight: '600' });
      reset.style.margin = '0 4px 4px 0';
      reset.addEventListener('click',()=>{ selectedTags.clear(); build(searchEl?.value||''); renderTagFilters(); });
      tagWrap.appendChild(reset);
    }
  }

  function itemMatchesTags(entry: PreparedUnique): boolean {
    if (selectedTags.size === 0) return true;
    return [...selectedTags].some(tag => entry.tags.has(tag));
  }

  function build(filter = ''): void {
    const f = (filter||'').toLowerCase().trim();
    container.replaceChildren();
    const grids: CardGrid<PreparedUnique>[] = [];
    sectionKeys.forEach(sec => {
      const list = (preparedBySection[sec] || []).filter(entry => {
        const matchesSearch = !f || entry.searchText.includes(f);
        return matchesSearch && itemMatchesTags(entry);
      });
      if (!list.length) return;
      const section = document.createElement('div');
      section.innerHTML = `<div style='font-weight:600; font-size:14px; margin-bottom:4px; text-align:center;'>${escapeHtml(sec)} (${list.length})</div>`;
      const wrap = document.createElement('div');
      // Responsive grid like Essences (fills width, minimal side gaps)
      wrap.style.display='grid';
      wrap.style.gridTemplateColumns='repeat(auto-fit, minmax(320px, 1fr))';
      wrap.style.gap='12px';
      section.appendChild(wrap);
      container.appendChild(section);
      grids.push({ grid: wrap, items: list });
    });
    if (!grids.length) {
      container.innerHTML = `<div class='no-mods'>No matching uniques.</div>`;
      return;
    }
    fillCardGrids(grids, entry => {
      const u = entry.item;
      const card = document.createElement('div');
      card.className = 'unique-card';
      card.dataset.uniqueName = (u.name || '').toLowerCase();
      card.dataset.uniqueType = (u.typeLine || '').toLowerCase();
      card.style.width='100%';
      card.style.background='var(--bg-card)';
      card.style.border='1px solid var(--border-color)';
      card.style.borderRadius='8px';
      card.style.padding='8px';
      card.style.display='flex';
      card.style.gap='12px';
      card.style.alignItems='flex-start';
      // Use imageLocal if available, fallback to image (legacy)
      const imgSrc = getImagePath(u);
      const imgBlock = imgSrc ? `<div style='flex:0 0 118px; display:flex; align-items:flex-start; justify-content:center;'><img class='unique-img' src='${TRANSPARENT_PLACEHOLDER}' data-orig-src='${escapeHtml(u.imageLocal || u.image || '')}' alt='' decoding='async' style='width:118px; height:118px; object-fit:contain; image-rendering:crisp-edges;'></div>` : `<div style='flex:0 0 118px;'></div>`;
      const implicitHtml = entry.cleanedImplicits.map(m => highlightNumbers(sanitizeCraftingHtml(m))).join('<br>');
      const modsHtml = `<div style='font-size:11px;'>${entry.cleanedExplicits.map((m: string)=> highlightNumbers(sanitizeCraftingHtml(m)) ).join('<br>')}</div>`;
      const right = `<div style='flex:1; display:flex; flex-direction:column;'>
        <div style='font-weight:600; font-size:15px; margin-bottom:4px;'>${escapeHtml(u.name || '')}</div>
        <div style='font-size:11px; color:var(--text-muted); margin-bottom:6px;'>${escapeHtml(u.typeLine || '')}${u.requiredLevel ? ' • Requires Level ' + u.requiredLevel : ''}</div>
        ${implicitHtml ? `<div style="font-size:11px;color:var(--accent-blue);margin-bottom:5px;">${implicitHtml}</div>` : ''}
        ${modsHtml}
      </div>`;
      card.innerHTML = imgBlock + right;
      return card;
    }, cards => bindImageFallback(cards, 'img.unique-img', `<svg xmlns="http://www.w3.org/2000/svg" width="110" height="110" viewBox="0 0 110 110"><rect width="110" height="110" rx="8" fill="#222"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#555" font-size="14" font-family="sans-serif">IMG</text></svg>`, 0.55));
  }

  searchEl?.addEventListener('input', ()=> build(searchEl.value));
  clearBtn?.addEventListener('click', ()=>{ if (searchEl) { searchEl.value=''; build(''); searchEl.focus(); } });
  renderTagFilters();
  build('');
}

export async function reload(): Promise<void> {
  const panel = ensurePanel();
  panel.querySelector('.no-mods')?.remove();
  const loader = document.createElement('div'); loader.className='no-mods'; loader.textContent='Reloading...';
  panel.appendChild(loader);
  const loadCancelled = () => !loader?.isConnected || panel.style.display === 'none';
  try {
    const data = await (window as any).electronAPI.getUniques();
    if (loadCancelled()) return;
    if (!data || data.error) { panel.innerHTML = `<div style='color:var(--accent-red);'>Failed to load Uniques. ${catalogHelp(data?.error)}</div>`; return; }
    render(data.uniques || {});
  } catch (err) {
    if (loadCancelled()) return;
    panel.innerHTML = `<div style='color:var(--accent-red);'>Reload failed. ${catalogHelp(err)}</div>`;
  }
}

export function highlight(name?: string, baseType?: string): void {
  try {
    const root = ensurePanel()?.querySelector('#uniqueSections');
    if (!root) return;
    const nameLc = (name||'').toLowerCase().trim();
    const baseLc = (baseType||'').toLowerCase().trim();
    if (!nameLc && !baseLc) return;
    const cards = Array.from(root.querySelectorAll<HTMLElement>('.unique-card'));
    let best: HTMLElement | null = null;
    if (nameLc) {
      best = cards.find(c => (c.dataset.uniqueName || '') === nameLc)
        || cards.find(c => (c.dataset.uniqueName || '').includes(nameLc))
        || null;
    }
    if (!best && baseLc) {
      best = cards.find(c => (c.dataset.uniqueType || '') === baseLc)
        || cards.find(c => (c.dataset.uniqueType || '').includes(baseLc))
        || null;
    }
    (best as any)?.scrollIntoView?.({behavior:'smooth', block:'center'});
  } catch {}
}
