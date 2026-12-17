import { catalogHelp } from "../../shared/catalogError";
// Omens module: encapsulates Omens crafting UI
import { applyFilterChipChrome, type ChipChrome } from "../../utils";
import { buildPoe2ChipChrome } from "../../shared/filterChips";
import { bindImageFallback } from "../utils/imageFallback";
import { TRANSPARENT_PLACEHOLDER } from "../utils/imagePlaceholder";

export type Omen = {
  slug?: string;
  name?: string;
  image?: string;
  imageLocal?: string;
  stack_current?: number;
  stack_max?: number;
  explicitMods?: string[];
};

type State = {
  panelEl: HTMLElement | null;
  cache: Omen[];
  filtered: Omen[];
  input: HTMLInputElement | null;
  selectedTags?: Set<string>;
  tagCounts?: Record<string, number>;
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
  const itemsTab = document.getElementById("itemsTab") as HTMLElement | null;
  const contentMod = document.getElementById("content") as HTMLElement | null;
  const contentHist = document.getElementById("historyContent") as HTMLElement | null;
  if (tabMod) { tabMod.classList.remove("active"); tabMod.style.background = "var(--bg-tertiary)"; tabMod.style.color = "var(--text-primary)"; }
  if (tabHist) { tabHist.classList.remove("active"); tabHist.style.background = "var(--bg-tertiary)"; tabHist.style.color = "var(--text-primary)"; }
  if (craftingTab) { craftingTab.style.background = "var(--accent-blue)"; craftingTab.style.color = "#fff"; }
  if (itemsTab) { itemsTab.style.background='var(--bg-tertiary)'; itemsTab.style.color='var(--text-primary)'; }
  if (contentMod) contentMod.style.display = "none";
  if (contentHist) contentHist.style.display = "none";
  // Don't set inline display:none - let CSS handle visibility via body classes
  document.getElementById("modifierHeaderInfo")?.setAttribute("style", "display:none");
  document.getElementById("whittlingInfo")?.setAttribute("style", "display:none");
  document.getElementById("controlPanel")?.setAttribute("style", "");
  const ann = document.getElementById("annointsPanel");
  if (ann) (ann as HTMLElement).style.display = "none";
  document.body.classList.add("crafting-mode");
}

export async function show(): Promise<void> {
  setCraftingTabActive();
  const panel = ensurePanel();
  panel.style.display = "";
  panel.innerHTML = `<div class="no-mods">Loading...</div>`;
  setTimeout(() => { panel.scrollTop = 0; }, 10);
  try {
    const data = await (window as any).electronAPI.getOmens();
    if (!data || data.error) {
      panel.innerHTML = `<div style="color:var(--accent-red);">Failed to load Omens. ${catalogHelp()}</div>`;
      return;
    }
    render(data.omens || []);
  } catch (e) {
    panel.innerHTML = `<div style="color:var(--accent-red);">Failed to load Omens. ${catalogHelp()}</div>`;
  }
}

export function render(list: Omen[]): void {
  const panel = ensurePanel();
  state.cache = [...(list||[])];
  if (!state.selectedTags) state.selectedTags = new Set<string>();
  state.selectedTags.clear();
  // Curated tag set similar to Essences, adapted to common Omen effects
  const curated = [
    'Damage','Ailments','Attributes','Life','Mana','Energy Shield','Armour','Evasion','Resistances',
    'Fire','Cold','Lightning','Chaos','Spell','Attack','Minion','Projectile','Area','Critical','Speed','Curse','DoT',
    'Exalt','Divine','Regal','Essence','Desecrate'
  ];
  const deriveTags = (e: Omen): string[] => {
    const blob = `${e.name||''} ${(e.explicitMods||[]).join(' ')}`.toLowerCase();
    const tags = new Set<string>();
    if (/\b(?:strength|dexterity|intelligence|attributes?)\b/.test(blob)) tags.add('Attributes');
    if (/\blife\b/.test(blob)) tags.add('Life');
    if (/\bmana\b/.test(blob)) tags.add('Mana');
    if (/\benergy\s*shield\b|\bes\b/.test(blob)) tags.add('Energy Shield');
    if (/\b(?:armour|armor)\b/.test(blob)) tags.add('Armour');
    if (/\bevasion\b/.test(blob)) tags.add('Evasion');
    if (/\bresist(?:ance|ances|s|ed|ing)?\b/.test(blob)) tags.add('Resistances');
    if (/\bfire\b/.test(blob)) tags.add('Fire');
    if (/\b(?:cold|freez(?:e|es|ing)|frozen|chill(?:ed|ing|s)?)\b/.test(blob)) tags.add('Cold');
    if (/\b(?:lightning|shock(?:ed|ing|s)?|electrocut(?:e|ed|es|ing))\b/.test(blob)) tags.add('Lightning');
    if (/\b(?:chaos|poison(?:ed|ing|s)?)\b/.test(blob)) tags.add('Chaos');
    if (/\bspells?\b/.test(blob)) tags.add('Spell');
    if (/\battacks?\b/.test(blob)) tags.add('Attack');
    if (/\bminions?\b/.test(blob)) tags.add('Minion');
    if (/\bprojectiles?\b/.test(blob)) tags.add('Projectile');
    if (/\barea of effect\b/.test(blob)) tags.add('Area');
    if (/\bcritical(?:ly)?\b|\bcrit\b/.test(blob)) tags.add('Critical');
    if (/\b(?:speed|movement)\b/.test(blob)) tags.add('Speed');
    if (/\bcurses?\b/.test(blob)) tags.add('Curse');
    if (/\b(?:damage over time|degeneration|bleed(?:ing|s)?|ignit(?:e|ed|es|ing))\b/.test(blob)) tags.add('DoT');
    if (/\bdamage\b/.test(blob)) tags.add('Damage');
    if (/\b(?:ailments?|impale|bleed(?:ing|s)?|ignit(?:e|ed|es|ing)|poison(?:ed|ing|s)?|shock(?:ed|ing|s)?|chill(?:ed|ing|s)?|freez(?:e|es|ing)|frozen|electrocut(?:e|ed|es|ing))\b/.test(blob)) tags.add('Ailments');
    if (/\bexalt/.test(blob)) tags.add('Exalt');
    if (/\bdivine\b/.test(blob)) tags.add('Divine');
    if (/\bregal\b/.test(blob)) tags.add('Regal');
    if (/\bessences?\b/.test(blob)) tags.add('Essence');
    if (/\bdesecrat/.test(blob)) tags.add('Desecrate');
    return [...tags];
  };
  state.tagCounts = Object.fromEntries(curated.map(t => [t, 0]));
  state.cache.forEach((o) => {
    const tags = deriveTags(o);
    (o as any).__tags = tags;
    tags.forEach((t) => { (state.tagCounts as any)[t] = ((state.tagCounts as any)[t] || 0) + 1; });
  });

  panel.innerHTML = `
    <div style='display:flex; gap:6px; align-items:center; margin-bottom:6px;'>
      <input id='omenSearch' type='text' placeholder='Search omens...' style='flex:1; padding:4px 8px; background:var(--bg-tertiary); border:1px solid var(--border-color); border-radius:4px; color:var(--text-primary); font-size:12px;'>
      <button id='omenClear' class='pin-btn' style='padding:4px 8px;'>Clear</button>
    </div>
    <div style='background:var(--bg-secondary); padding:8px; border-radius:6px; margin-bottom:8px;'>
      <div id='omenTagFilters' style='display:flex; flex-wrap:wrap; gap:4px; justify-content:center; width:100%;'></div>
    </div>
    <div id='omenWrap' style='display:grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap:10px;'></div>`;

  state.input = panel.querySelector('#omenSearch') as HTMLInputElement | null;
  const wrap = panel.querySelector('#omenWrap') as HTMLElement | null;
  const tagWrap = panel.querySelector('#omenTagFilters') as HTMLElement | null;

  function tagRGB(tag: string): [number, number, number]{
    const t=(tag||'').toLowerCase();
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
    if (t==='desecrate') return [123,31,162];
    return [120,144,156];
  }
  function chipChrome(tag: string, active: boolean): ChipChrome {
    return buildPoe2ChipChrome(tagRGB(tag), active);
  }
  function renderTagFilters(){
    if (!tagWrap) return;
    tagWrap.innerHTML='';
    curated.forEach(tag=>{
      const lc = tag.toLowerCase();
      const active = (state.selectedTags as Set<string>).has(lc);
      const count = (state.tagCounts as any)[tag] || 0;
      if (!count) return;
      const el = document.createElement('div');
      el.textContent = count ? `${tag} (${count})` : tag;
      applyFilterChipChrome(el, chipChrome(tag, active), { fontWeight: active ? '600' : '500' });
      el.addEventListener('click', ()=>{
        if (active) (state.selectedTags as Set<string>).delete(lc); else (state.selectedTags as Set<string>).add(lc);
        apply(state.input?.value || '');
        renderTagFilters();
      });
      tagWrap.appendChild(el);
    });
    if ((state.selectedTags as Set<string>).size) {
      const reset=document.createElement('div');
      reset.textContent='Reset';
      applyFilterChipChrome(reset, { border: '1px solid var(--accent-red)', background: 'var(--accent-red)', color: '#fff' }, { fontWeight: '600' });
      reset.addEventListener('click', ()=>{ (state.selectedTags as Set<string>).clear(); apply(state.input?.value || ''); renderTagFilters(); });
      tagWrap.appendChild(reset);
    }
  }

  function highlight(s: string): string {
    return (s||"")
      .replace(/(\d+\s*[–-]\s*\d+)/g,'<span class="mod-value">$1</span>')
      .replace(/(?<![A-Za-z0-9>])([+\-]?\d+)(?![A-Za-z0-9<])/g,'<span class="mod-value">$1</span>')
      .replace(/(\d+%)/g,'<span class="mod-value">$1</span>');
  }

  function apply(filter = ""): void {
    if (!wrap) return;
    wrap.innerHTML = '';
    const f = filter.toLowerCase().trim();
    const hasTags = (state.selectedTags as Set<string>).size > 0;
    const matchesTags = (o: Omen) => {
      if (!hasTags) return true;
      const tags = ((o as any).__tags || []).map((t: string) => t.toLowerCase());
      return [...(state.selectedTags as Set<string>)].every(t => tags.includes(t));
    };
    state.filtered = state.cache.filter(o => (!f || (o.name||'').toLowerCase().includes(f) || (o.explicitMods||[]).some(m => (m||'').toLowerCase().includes(f))) && matchesTags(o));
    state.filtered.forEach(o => {
      const card = document.createElement('div');
      card.style.background = 'var(--bg-card)';
      card.style.border = '1px solid var(--border-color)';
      card.style.borderRadius = '6px';
      card.style.padding = '6px';
      card.style.display = 'flex';
      card.style.flexDirection = 'column';
      card.style.gap = '4px';
  const orig = o.imageLocal || o.image || '';
  const stackInfo = (o.stack_current != null || o.stack_max != null) ? `<div style='font-size:11px; color:var(--text-muted);'>Stack: ${o.stack_current??'?'} / ${o.stack_max??'?'}</div>` : '';
  card.innerHTML = `<div style='display:flex; align-items:center; gap:6px;'>${o.imageLocal || o.image?`<img class='omen-img' src='${TRANSPARENT_PLACEHOLDER}' data-orig-src='${orig}' decoding='async' style='width:28px; height:28px; object-fit:contain;'>`:''}<div style='font-weight:600;'>${o.name}</div></div>${stackInfo}<div style='font-size:11px;'>${(o.explicitMods||[]).map(m=>highlight(m)).join('<br>')}</div>`;
      wrap.appendChild(card);
    });
    bindImageFallback(panel, '.omen-img', '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><rect width="28" height="28" rx="4" fill="#222"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#555" font-size="8" font-family="sans-serif">?</text></svg>', 0.5);
  }

  state.input?.addEventListener('input', () => apply(state.input?.value || ''));
  const clearBtn = panel.querySelector('#omenClear');
  clearBtn?.addEventListener('click', () => {
    if (state.input) state.input.value='';
    (state.selectedTags as Set<string>).clear();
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
    const data = await (window as any).electronAPI.getOmens();
    if (!data || data.error) { panel.innerHTML = `<div style='color:var(--accent-red);'>Failed to load Omens. ${catalogHelp(data?.error)}</div>`; return; }
    render(data.omens || []);
  } catch { panel.innerHTML = `<div style='color:var(--accent-red);'>Reload failed. ${catalogHelp()}</div>`; }
}
