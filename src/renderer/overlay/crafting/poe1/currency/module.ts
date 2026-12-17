import { catalogHelp } from "../../../shared/catalogError";
// PoE1 Currency module
import { applyFilterChipChrome, type ChipChrome } from "../../../utils";
import { bindImageFallback } from "../../utils/imageFallback";
import { TRANSPARENT_PLACEHOLDER } from "../../utils/imagePlaceholder";
import { resolveLocalImage } from "../../utils/localImage";

export type CurrencyItem = {
  slug?: string;
  name?: string;
  imageLocal?: string;
  properties?: Record<string, string>;
  mods?: string[];
};

type State = {
  panelEl: HTMLElement | null;
  cache: CurrencyItem[];
  filtered: CurrencyItem[];
  input: HTMLInputElement | null;
  selectedTags: Set<string>;
  tagCounts: Record<string, number>;
};

const state: State = { panelEl: null, cache: [], filtered: [], input: null, selectedTags: new Set(), tagCounts: {} };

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
  state.panelEl = el; return el;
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
  document.getElementById("modifierHeaderInfo")?.setAttribute("style", "display:none");
  document.getElementById("whittlingInfo")?.setAttribute("style", "display:none");
  document.getElementById("controlPanel")?.setAttribute("style", "");
  const ann = document.getElementById("annointsPanel");
  if (ann) (ann as HTMLElement).style.display = "none";
  document.body.classList.add("crafting-mode");
}

export async function show(initialSearch = ''): Promise<void> {
  setCraftingTabActive();
  const panel = ensurePanel();
  panel.style.display='';
  panel.innerHTML = `<div class='no-mods'>Loading Currency...</div>`;
  setTimeout(()=>{ panel.scrollTop=0; }, 10);
  try {
    const data = await (window as any).electronAPI.getPoe1Currency();
    if (!data || data.error) { 
      panel.innerHTML = `<div style='color:var(--accent-red);'>Could not load Currency. ${catalogHelp(data?.error)}</div>`;
      return; 
    }
    render(data.items || [], initialSearch);
  } catch (e) {
    console.error('[PoE1 Currency] Load error:', e);
    panel.innerHTML = `<div style='color:var(--accent-red);'>Could not load Currency. ${catalogHelp()}</div>`;
  }
}

export function render(list: CurrencyItem[], initialSearch = ''): void {
  const panel = ensurePanel();
  state.cache = [...(list||[])];
  state.selectedTags.clear();
  state.tagCounts = {};

  const tagCounts: Record<string, number> = {};

  const deriveTags = (item: CurrencyItem): string[] => {
    const tags = new Set<string>();
    const blob = `${item.name||''} ${(item.mods||[]).join(' ')} ${Object.values(item.properties||{}).join(' ')}`.toLowerCase();
    const add = (label: string) => tags.add(label);
    if (/\b(?:orbs?|mirror(?:ed)?|blessing|transmut(?:e|ation)?|augment(?:s|ing|ation)?|alchem(?:y|ist)?|orb of chance|orb of binding|engineer(?:'s)?|ancient|annul(?:ment)?|exalted|chaos (?:orb|shard)|regal|scouring|refracting|fracturing (?:orb|shard)|fractured items?|transfigure|regrad(?:e|ing)|fusing|chromatic|jeweller(?:'s)?|instilling|enkindling)\b/.test(blob)) add('Crafting');
    if (/\b(?:quality|armourer's scrap|whetstone|bauble|chisel|gloss|perfect)\b/.test(blob)) add('Quality');
    if (/\b(?:sockets?|links?|linked|fusing|jeweller's orb|chromatic|resonators?)\b/.test(blob)) add('Sockets');
    if (/\b(?:maps?|atlas|scarabs?|sextants?|compass|surveyor|invitations?|beacons?|temples?|delirium orbs?)\b/.test(blob)) add('Atlas');
    if (/\bthread(?:s|ed)?\b/.test(blob)) add('Threads');
    if (/\b(?:fragments?|splinters?|keys?|scarabs?|breachstones?|timeless|invitations?|reliquary|sacrifice)\b/.test(blob)) add('Fragments');
    if (/\b(?:shaper|elder|warlord|hunter|redeemer|crusader|conqueror|maven|eldritch|sirus|searing|eater|influenced?)\b/.test(blob)) add('Influence');
    if (/\b(?:harbinger|breach(?:es)?|legion|delirium|ritual|incursions?|abyss(?:es|al)?|sanctum|ultimatum|talismans?|prophecy|essences?|metamorph|blight(?:ed)?|expedition|perandus|domination|ambush|torment|invasion|beyond)\b/.test(blob)) add('League');
    if (/\b(?:harvest|horticraft(?:ing)?|lifeforce|seeds?)\b/.test(blob)) add('Harvest');
    if (/\b(?:heist|rogue|contracts?|blueprints?|markers?)\b/.test(blob)) add('Heist');
    if (/\b(?:bestiary|beasts?|menagerie)\b/.test(blob)) add('Bestiary');
    if (/\b(?:delve|sulphite|azurite|resonators?|fossils?|fossilised)\b/.test(blob)) add('Delve');
    if (/\b(?:catalysts?|metamorph)\b/.test(blob)) add('Metamorph');
    if (/\b(?:oils?|blight(?:ed)?)\b|\b(?:septic|amber|azure|crimson|golden|silver|teal|indigo|opalescent|verdant)\s+oil\b/.test(blob)) add('Blight');
    if (/\b(?:expedition|artifacts?|logbooks?|knights of the sun|black scythe|broken circle|order of the chalice|gwennen|tujen|rog|dannig)\b/.test(blob)) add('Expedition');
    if (/\b(?:regret|unmaking|regrade lens|refund|tincture of liberation)\b/.test(blob)) add('Respec');
    if (/\bveiled?\b/.test(blob)) add('Veiled');
    if (/\b(?:tainted|corrupted|vaal)\b/.test(blob)) add('Corruption');
    if (/\b(?:gems?|gemcutter'?s?|gemstones?)\b/.test(blob)) add('Gems');
    if (/\b(?:essences?|remnant of corruption)\b/.test(blob)) add('Essence');
    return Array.from(tags);
  };

  state.cache.forEach(item => {
    const tags = deriveTags(item);
    (item as any)._tags = tags;
    tags.forEach(tag => {
      tagCounts[tag] = (tagCounts[tag] || 0) + 1;
    });
  });

  state.tagCounts = { ...tagCounts };

  panel.innerHTML = `
    <div style='display:flex; gap:6px; align-items:center; margin-bottom:6px;'>
      <input id='currencySearch' type='text' placeholder='Search currency...' style='flex:1; padding:4px 8px; background:var(--bg-tertiary); border:1px solid var(--border-color); border-radius:4px; color:var(--text-primary); font-size:12px;'>
      <button id='currencyClear' class='pin-btn' style='padding:4px 8px;'>Clear</button>
    </div>
    <div style='background:var(--bg-secondary); padding:8px; border-radius:6px; margin-bottom:8px;'>
      <div id='currencyTagFilters' style='display:flex; flex-wrap:wrap; gap:4px; justify-content:center; width:100%;'></div>
    </div>
    <div id='currencyWrap' style='display:grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap:10px;'></div>`;
  
  state.input = panel.querySelector('#currencySearch') as HTMLInputElement | null;
  const wrap = panel.querySelector('#currencyWrap') as HTMLElement | null;
  const tagWrap = panel.querySelector('#currencyTagFilters') as HTMLElement | null;

  const TAG_ORDER = ['Crafting','Quality','Sockets','Atlas','Threads','Fragments','Influence','League','Harvest','Heist','Bestiary','Delve','Metamorph','Blight','Expedition','Essence','Respec','Veiled','Corruption','Gems'];
  const tagOrderMap = TAG_ORDER.reduce<Record<string, number>>((acc, tag, index) => {
    acc[tag] = index;
    return acc;
  }, {});

  function tagRGB(tag: string) {
    const t = tag.toLowerCase();
    if (t === 'crafting') return [246, 191, 79];
    if (t === 'quality') return [129, 199, 132];
    if (t === 'sockets') return [100, 181, 246];
    if (t === 'atlas') return [255, 138, 101];
    if (t === 'threads') return [58, 153, 186];
    if (t === 'fragments') return [161, 136, 127];
    if (t === 'influence') return [186, 104, 200];
    if (t === 'league') return [144, 164, 174];
    if (t === 'harvest') return [102, 187, 106];
    if (t === 'heist') return [255, 213, 79];
    if (t === 'bestiary') return [255, 171, 145];
    if (t === 'delve') return [77, 182, 172];
    if (t === 'metamorph') return [171, 71, 188];
    if (t === 'blight') return [230, 167, 86];
    if (t === 'expedition') return [255, 202, 40];
    if (t === 'essence') return [121, 134, 203];
    if (t === 'respec') return [239, 83, 80];
    if (t === 'veiled') return [149, 117, 205];
    if (t === 'corruption') return [244, 67, 54];
    if (t === 'gems') return [63, 81, 181];
    return [120, 144, 156];
  }

  function chipChrome(tag: string, active: boolean): ChipChrome {
    const [r, g, b] = tagRGB(tag);
    const background = active ? `rgba(${r},${g},${b},0.9)` : `rgba(${r},${g},${b},0.22)`;
    const border = `1px solid rgba(${r},${g},${b},0.6)`;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const color = active ? (luma > 180 ? '#000' : '#fff') : 'var(--text-primary)';
    return { border, background, color };
  }

  function highlight(s: string): string {
    return (s||"")
      .replace(/(\d+\s*[–-]\s*\d+)/g,'<span class="mod-value">$1</span>')
      .replace(/(?<![A-Za-z0-9>])([+\-]?\d+)(?![A-Za-z0-9<])/g,'<span class="mod-value">$1</span>')
      .replace(/(\d+%)/g,'<span class="mod-value">$1</span>');
  }

  function renderTagFilters(): void {
    if (!tagWrap) return;
    tagWrap.innerHTML = '';
    const available = Object.keys(state.tagCounts)
      .filter(tag => state.tagCounts[tag] > 0)
      .sort((a, b) => {
        const ai = tagOrderMap[a] ?? Number.MAX_SAFE_INTEGER;
        const bi = tagOrderMap[b] ?? Number.MAX_SAFE_INTEGER;
        if (ai === bi) return a.localeCompare(b);
        return ai - bi;
      });

    available.forEach(tag => {
      const active = state.selectedTags.has(tag);
      const count = state.tagCounts[tag] || 0;
      const btn = document.createElement('div');
      btn.textContent = count ? `${tag} (${count})` : tag;
      applyFilterChipChrome(btn, chipChrome(tag, active), { padding: '3px 10px', fontWeight: active ? '600' : '500' });
      btn.style.margin = '0 4px 4px 0';
      btn.addEventListener('click', () => {
        if (active) state.selectedTags.delete(tag); else state.selectedTags.add(tag);
        apply(state.input?.value || '');
        renderTagFilters();
      });
      tagWrap.appendChild(btn);
    });

    if (state.selectedTags.size) {
      const reset = document.createElement('div');
      reset.textContent = 'Reset filters';
      applyFilterChipChrome(reset, { border: '1px solid var(--accent-red)', background: 'var(--accent-red)', color: '#fff' }, { padding: '3px 10px', fontWeight: '600' });
      reset.style.margin = '0 4px 4px 0';
      reset.addEventListener('click', () => {
        state.selectedTags.clear();
        apply(state.input?.value || '');
        renderTagFilters();
      });
      tagWrap.appendChild(reset);
    }
  }

  function apply(filter='') {
    if (!wrap) return;
    wrap.innerHTML='';
    const query = filter.trim().toLowerCase();
    const search = query.replace(/\bthreads\b/g, 'thread');
    state.filtered = state.cache.filter(c => {
      const name = (c.name||'').toLowerCase();
      const modMatch = (c.mods||[]).some(m => m.toLowerCase().includes(search));
      const matchesSearch = !search || name.includes(search) || modMatch;
      const tags = ((c as any)._tags as string[]) || [];
      const matchesTags = !state.selectedTags.size || tags.some(tag => state.selectedTags.has(tag));
      return matchesSearch && matchesTags;
    });
    // Keep a copied item above variants that also contain its name.
    if (query) {
      const exact = state.filtered.findIndex(item => item.name?.toLowerCase() === query);
      if (exact > 0) state.filtered.unshift(...state.filtered.splice(exact, 1));
    }

    state.filtered.forEach(c => {
      const modsHtml = (c.mods||[]).map(m=>highlight(m)).join('<br>');
      const stackSize = c.properties?.['Stack Size'] || '';
      const card = document.createElement('div');
      card.style.background='var(--bg-card)';
      card.style.border='1px solid var(--border-color)';
      card.style.borderRadius='6px';
      card.style.padding='6px';
      card.style.display='flex';
      card.style.flexDirection='column';
      card.style.gap='4px';
      card.style.minHeight='90px';
      
      const orig = c.imageLocal ? `poe1/${c.imageLocal}` : '';
      const imgHtml = orig ? `<img class='currency-img' src='${TRANSPARENT_PLACEHOLDER}' data-orig-src='${orig}' decoding='async' style='width:26px; height:26px; object-fit:contain;'>` : '';
      
      card.innerHTML = `
        <div style='display:flex; align-items:center; gap:6px;'>
          ${imgHtml}
          <div style='font-weight:600;'>${c.name}</div>
        </div>
        ${stackSize ? `<div style='font-size:11px; color:var(--text-muted);'>Stack: ${stackSize}</div>` : ''}
        <div style='font-size:11px;'>${modsHtml}</div>`;
      wrap.appendChild(card);
    });
    
    bindImageFallback(panel, '.currency-img', '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 28 28"><rect width="28" height="28" rx="4" fill="#222"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#555" font-size="8" font-family="sans-serif">?</text></svg>', 0.5);
  }

  state.input?.addEventListener('input', () => apply(state.input?.value || ''));
  panel.querySelector('#currencyClear')?.addEventListener('click', ()=>{ 
    if (state.input) {
      state.input.value='';
      state.selectedTags.clear();
      apply('');
      renderTagFilters();
      state.input.focus();
    }
  });
  
  renderTagFilters();
  if (state.input) state.input.value = initialSearch;
  apply(initialSearch);
}

export async function reload(): Promise<void> {
  const panel = ensurePanel();
  panel.querySelector('.no-mods')?.remove();
  const loader = document.createElement('div'); 
  loader.className='no-mods'; 
  loader.textContent='Reloading PoE1 Currency...'; 
  panel.appendChild(loader);
  try {
    const data = await (window as any).electronAPI.getPoe1Currency();
    if (!data || data.error) { 
      panel.innerHTML = `<div style='color:var(--accent-red);'>Could not reload Currency. ${catalogHelp(data?.error)}</div>`;
      return; 
    }
    render(data.items || []);
  } catch (e) {
    console.error('[PoE1 Currency] Reload error:', e);
    panel.innerHTML = `<div style='color:var(--accent-red);'>Could not reload Currency. ${catalogHelp()}</div>`;
  }
}
