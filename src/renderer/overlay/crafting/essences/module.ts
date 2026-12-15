import { catalogHelp } from "../../shared/catalogError";
// Essences module: encapsulates Essences crafting UI
import { applyFilterChipChrome, type ChipChrome } from "../../utils";
import { buildPoe2ChipChrome } from "../../shared/filterChips";
import { bindImageFallback } from "../utils/imageFallback";
import { TRANSPARENT_PLACEHOLDER } from "../utils/imagePlaceholder";

export type Essence = {
  slug?: string;
  name?: string;
  image?: string;
  imageLocal?: string; // NEW: Local path like "essences/essence_of_rage.webp"
  stack_current?: number;
  stack_max?: number;
  explicitMods?: string[];
};

type State = {
  panelEl: HTMLElement | null;
  cache: Essence[];
  filtered: Essence[];
  input: HTMLInputElement | null;
  selectedTags: Set<string>;
  tagCounts: Record<string, number>;
};

const state: State = {
  panelEl: null,
  cache: [],
  filtered: [],
  input: null,
  selectedTags: new Set<string>(),
  tagCounts: {},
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

function setCraftingTabActive(): void {
  const tabMod = document.getElementById("tabModifier") as HTMLElement | null;
  const tabHist = document.getElementById("tabHistory") as HTMLElement | null;
  const craftingTab = document.getElementById("craftingTab") as HTMLElement | null;
  const contentMod = document.getElementById("content") as HTMLElement | null;
  const contentHist = document.getElementById("historyContent") as HTMLElement | null;
  if (tabMod) { tabMod.classList.remove("active"); tabMod.style.background = "var(--bg-tertiary)"; tabMod.style.color = "var(--text-primary)"; }
  if (tabHist) { tabHist.classList.remove("active"); tabHist.style.background = "var(--bg-tertiary)"; tabHist.style.color = "var(--text-primary)"; }
  if (craftingTab) { craftingTab.style.background = "var(--accent-blue)"; craftingTab.style.color = "#fff"; }
  if (contentMod) contentMod.style.display = "none";
  if (contentHist) contentHist.style.display = "none";
  // Don't set inline display:none - let CSS handle visibility via body classes
  document.getElementById("modifierHeaderInfo")?.setAttribute("style", "display:none");
  document.getElementById("whittlingInfo")?.setAttribute("style", "display:none");
  document.getElementById("controlPanel")?.setAttribute("style", "");
  // Hide Annoints panel if present
  const ann = document.getElementById("annointsPanel");
  if (ann) (ann as HTMLElement).style.display = "none";
  // Hide legacy Liquid panel if Annoints controls might reveal it
  const legacyCraft = document.getElementById("craftingPanel");
  if (legacyCraft) (legacyCraft as HTMLElement).style.display = "none";
  document.body.classList.add("crafting-mode");
}

export async function show(): Promise<void> {
  setCraftingTabActive();
  const panel = ensurePanel();
  panel.style.display = "";
    panel.innerHTML = `<div class="no-mods">Loading...</div>`;
  setTimeout(() => { panel.scrollTop = 0; }, 10);
  try {
    const data = await (window as any).electronAPI.getEssences();
    if (!data || data.error) {
      panel.innerHTML = `<div style='color:var(--accent-red);'>Failed to load Essences. ${catalogHelp()}</div>`;
      return;
    }
    render(data.essences || []);
  } catch (e) {
    panel.innerHTML = `<div style='color:var(--accent-red);'>Failed to load Essences. ${catalogHelp()}</div>`;
  }
}

export function render(list: Essence[]): void {
  const panel = ensurePanel();
  state.cache = [...(list || [])];
  state.selectedTags.clear();
  // Curated tags for essences, derived from common essence effects
  const curated = [
    'Damage','Ailments','Attributes','Life','Mana','Energy Shield','Armour','Evasion','Resistances',
    'Fire','Cold','Lightning','Chaos','Spell','Attack','Minion','Projectile','Area','Critical','Speed','Curse','DoT','Socket'
  ];
  // Extract modifier effect text, stripping equipment slot prefixes and craft-action boilerplate
  const essenceEffectText = (e: Essence): string =>
    (e.explicitMods || [])
      .map((line) => {
        const m = line.match(/^([^:]+):\s*(.*)$/);
        if (m) return m[2].trim();
        return /^(?:upgrades a |removes a random modifier)/i.test(line.trim()) ? '' : line.trim();
      })
      .filter(Boolean)
      .join(' ');
  const deriveTags = (e: Essence): string[] => {
    const blob = essenceEffectText(e).toLowerCase();
    const tags = new Set<string>();
    if (/\b(?:strength|dexterity|intelligence|attributes?)\b/.test(blob)) tags.add('Attributes');
    if (/\blife\b/.test(blob)) tags.add('Life');
    if (/\bmana\b/.test(blob)) tags.add('Mana');
    if (/\benergy\s*shield\b|\bes\b/.test(blob)) tags.add('Energy Shield');
    if (/\b(?:armour|armor)\b/.test(blob)) tags.add('Armour');
    if (/\bevasion\b/.test(blob)) tags.add('Evasion');
    if (/\bresistan(?:ce|ces)\b/.test(blob)) tags.add('Resistances');
    if (/\bfire\b/.test(blob)) tags.add('Fire');
    if (/\b(?:cold|freez(?:e|es|ing)|frozen|chill(?:ed|ing|s)?)\b/.test(blob)) tags.add('Cold');
    if (/\b(?:lightning|shock(?:ed|ing|s)?|electrocut(?:e|ed|es|ing))\b/.test(blob)) tags.add('Lightning');
    if (/\b(?:chaos|poison(?:ed|ing|s)?)\b/.test(blob)) tags.add('Chaos');
    if (/\bspells?\b/.test(blob)) tags.add('Spell');
    if (/\battacks?\b/.test(blob)) tags.add('Attack');
    if (/\bminions?\b/.test(blob)) tags.add('Minion');
    if (/\bprojectiles?\b/.test(blob)) tags.add('Projectile');
    if (/\barea\b/.test(blob)) tags.add('Area');
    if (/\bcritical(?:ly)?\b|\bcrit\b/.test(blob)) tags.add('Critical');
    if (/\b(?:speed|movement)\b/.test(blob)) tags.add('Speed');
    if (/\bcurses?\b/.test(blob)) tags.add('Curse');
    if (/\b(?:damage over time|degeneration|bleed(?:ing|s)?|ignit(?:e|ed|es|ing))\b/.test(blob)) tags.add('DoT');
    if (/\bsocket(?:ed|s)?\b/.test(blob)) tags.add('Socket');
    if (/\bdamage\b/.test(blob)) tags.add('Damage');
    if (/\b(?:ailments?|impale|bleed(?:ing|s)?|ignit(?:e|ed|es|ing)|poison(?:ed|ing|s)?|shock(?:ed|ing|s)?|chill(?:ed|ing|s)?|freez(?:e|es|ing)|frozen|electrocut(?:e|ed|es|ing))\b/.test(blob)) tags.add('Ailments');
    return [...tags];
  };
  state.tagCounts = Object.fromEntries(curated.map(t => [t, 0]));
  state.cache.forEach((e) => {
    const tags = deriveTags(e);
    (e as any).__tags = tags;
    tags.forEach((t) => { state.tagCounts[t] = (state.tagCounts[t] || 0) + 1; });
  });

  panel.innerHTML = `
    <div style='display:flex; gap:6px; align-items:center; margin-bottom:6px;'>
      <input id='essenceSearch' type='text' placeholder='Search essences...' style='flex:1; padding:4px 8px; background:var(--bg-tertiary); border:1px solid var(--border-color); border-radius:4px; color:var(--text-primary); font-size:12px;'>
      <button id='essenceClear' class='pin-btn' style='padding:4px 8px;'>Clear</button>
    </div>
    <div style='background:var(--bg-secondary); padding:8px; border-radius:6px; margin-bottom:8px;'>
      <div id='essenceTagFilters' style='display:flex; flex-wrap:wrap; gap:4px; justify-content:center; width:100%;'></div>
    </div>
    <div id='essenceList' style='display:grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap:10px;'></div>`;
  state.input = panel.querySelector('#essenceSearch') as HTMLInputElement | null;
  const listEl = panel.querySelector('#essenceList') as HTMLElement | null;
  const tagWrap = panel.querySelector('#essenceTagFilters') as HTMLElement | null;

  function tagRGB(tag: string): [number, number, number] {
    const t = (tag||'').toLowerCase();
    if (t==='fire' || t==='life') return [220,68,61];
    if (t==='cold' || t==='mana') return [66,165,245];
    if (t==='lightning') return [255,213,79];
    if (t==='chaos' || t==='minion') return [156,39,176];
    if (t==='energy shield' || t==='es') return [38,198,218];
    if (t==='defences' || t==='armour' || t==='armor') return [109,76,65];
    if (t==='evasion') return [46,125,50];
    if (t==='resistances' || t==='resist') return [255,112,67];
    if (t==='projectile') return [255,179,0];
    if (t==='area') return [171,71,188];
    if (t==='critical' || t==='crit') return [255,179,0];
    if (t==='spell') return [92,107,192];
    if (t==='attack') return [121,85,72];
    if (t==='damage' || t==='ailments' || t==='mechanics' || t==='dot') return [96,125,139];
    if (t==='speed' || t==='movement') return [67,160,71];
    if (t==='elemental') return [255,152,0];
    return [120,144,156];
  }
  function chipChrome(tag: string, active: boolean): ChipChrome {
    return buildPoe2ChipChrome(tagRGB(tag), active);
  }
  function renderTagFilters(){
    if (!tagWrap) return;
    tagWrap.innerHTML='';
    curated.forEach(tag => {
      const lc = tag.toLowerCase();
      const active = state.selectedTags.has(lc);
      const count = state.tagCounts[tag] || 0;
      if (!count) return;
      const el = document.createElement('div');
      el.className = 'essence-tag';
      el.textContent = count ? `${tag} (${count})` : tag;
      applyFilterChipChrome(el, chipChrome(tag, active), { fontWeight: active ? '600' : '500' });
      el.addEventListener('click', () => {
        if (active) state.selectedTags.delete(lc); else state.selectedTags.add(lc);
        apply(state.input?.value || '');
        renderTagFilters();
      });
      tagWrap.appendChild(el);
    });
    if (state.selectedTags.size) {
      const reset=document.createElement('div');
      reset.textContent='Reset';
      applyFilterChipChrome(reset, { border: '1px solid var(--accent-red)', background: 'var(--accent-red)', color: '#fff' }, { fontWeight: '600' });
      reset.addEventListener('click', ()=>{ state.selectedTags.clear(); apply(state.input?.value || ''); renderTagFilters(); });
      tagWrap.appendChild(reset);
    }
  }

  function highlight(s: string): string {
    return (s||"")
      .replace(/(\d+\s*[–-]\s*\d+)/g,'<span class="mod-value">$1</span>')
      .replace(/(?<![A-Za-z0-9])([+\-]?\d+)(?![A-Za-z0-9])/g,'<span class="mod-value">$1</span>')
      .replace(/(\d+%)/g,'<span class="mod-value">$1</span>')
      .replace(/([\[\]\(\)%])/g,'<span class="mod-value">$1</span>');
  }

  function apply(filter = ""): void {
    const f = filter.toLowerCase().trim();
    if (!listEl) return;
    listEl.innerHTML = '';
    const hasTagFilter = state.selectedTags.size > 0;
    const matchesTags = (e: Essence) => {
      if (!hasTagFilter) return true;
      const tags = ((e as any).__tags || []).map((t: string) => t.toLowerCase());
      return [...state.selectedTags].every(t => tags.includes(t));
    };
    state.filtered = state.cache.filter((e) =>
      (!f || (e.name && e.name.toLowerCase().includes(f)) || (e.slug||'').toLowerCase().includes(f) || (e.explicitMods||[]).some((m)=>m.toLowerCase().includes(f)))
      && matchesTags(e)
    );
    state.filtered.forEach((e) => {
      const displayName = e.name && e.name.trim() ? e.name : ((e.slug || '').replace(/_/g,' ').replace(/Essence/i,'Essence'));
      const card = document.createElement('div');
      card.className = 'liquid-emotion-card';
      card.style.height = '100%';
      card.style.background = 'var(--bg-card)';
      card.style.border = '1px solid var(--border-color)';
      card.style.borderRadius = '6px';
      card.style.padding = '6px';
      card.style.display = 'flex';
      card.style.flexDirection = 'column';
      card.style.gap = '4px';
      card.setAttribute('data-slug', (e.slug||'').toLowerCase());
      card.setAttribute('data-name', (displayName||'').toLowerCase());
      const modsHtml = (e.explicitMods && e.explicitMods.length) ? `<div style='font-size:11px;'>${e.explicitMods.map((m)=>highlight(m.replace(/<a[^>]*>(.*?)<\/a>/g,'$1'))).join('<br>')}</div>` : '';
    const rawSrc = e.imageLocal || e.image || '';
    const stackInfo = (e.stack_current != null || e.stack_max != null) ? `<div style='font-size:11px; color:var(--text-muted);'>Stack: ${e.stack_current ?? '?'} / ${e.stack_max ?? '?'}</div>` : '';
      card.innerHTML = `<div style='display:flex; align-items:center; gap:6px;'>
      <img class='essence-img' src='${TRANSPARENT_PLACEHOLDER}' data-orig-src='${rawSrc}' alt='' style='width:28px; height:28px; object-fit:contain;' decoding='async'>
          <div style='font-weight:600; line-height:1.2;'>${displayName}</div>
        </div>
        ${stackInfo}
        ${modsHtml}`;
      listEl.appendChild(card);
    });
    // Standardized fallback resolution (supports local relative path -> file:// mapping)
    bindImageFallback(listEl, 'img.essence-img', `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><rect width="28" height="28" rx="4" fill="#222"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#555" font-size="8" font-family="sans-serif">?</text></svg>`, 0.5);
  }

  state.input?.addEventListener('input', () => apply(state.input?.value || ''));
  const clearBtn = panel.querySelector('#essenceClear');
  clearBtn?.addEventListener('click', () => {
    if (state.input) state.input.value = '';
    state.selectedTags.clear();
    apply('');
    renderTagFilters();
    state.input?.focus();
  });
  renderTagFilters();
  apply('');
}

export async function reload(): Promise<void> {
  const panel = ensurePanel();
  panel.querySelector('.no-mods')?.remove();
  const loader = document.createElement('div'); loader.className = 'no-mods'; loader.textContent = 'Reloading...'; panel.appendChild(loader);
  try {
    const data = await (window as any).electronAPI.getEssences();
    if (!data || data.error) { panel.innerHTML = `<div style='color:var(--accent-red);'>Failed to load Essences. ${catalogHelp(data?.error)}</div>`; return; }
    render(data.essences || []);
  } catch { panel.innerHTML = `<div style='color:var(--accent-red);'>Reload failed. ${catalogHelp()}</div>`; }
}
