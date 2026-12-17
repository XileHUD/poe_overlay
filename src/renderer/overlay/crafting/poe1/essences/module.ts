import { catalogHelp } from "../../../shared/catalogError";
// PoE1 Essences module
import { applyFilterChipChrome, type ChipChrome } from "../../../utils";
import { bindImageFallback } from "../../utils/imageFallback";
import { TRANSPARENT_PLACEHOLDER } from "../../utils/imagePlaceholder";

export type EssenceItem = {
  slug?: string;
  name?: string;
  imageLocal?: string;
  properties?: Record<string, string>;
  mods?: string[];
};

type State = {
  panelEl: HTMLElement | null;
  cache: EssenceItem[];
  filtered: EssenceItem[];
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

export async function show(): Promise<void> {
  setCraftingTabActive();
  const panel = ensurePanel();
  panel.style.display='';
  panel.innerHTML = `<div class='no-mods'>Loading Essences...</div>`;
  setTimeout(()=>{ panel.scrollTop=0; }, 10);
  try {
    const data = await (window as any).electronAPI.getPoe1Essences();
    if (!data || data.error) { 
      panel.innerHTML = `<div style='color:var(--accent-red);'>Could not load Essences. ${catalogHelp(data?.error)}</div>`;
      return; 
    }
    render(data.items || []);
  } catch (e) {
    console.error('[PoE1 Essences] Load error:', e);
    panel.innerHTML = `<div style='color:var(--accent-red);'>Could not load Essences. ${catalogHelp()}</div>`;
  }
}

export function render(list: EssenceItem[]): void {
  const panel = ensurePanel();
  state.cache = [...(list||[])];
  state.selectedTags.clear();
  state.tagCounts = {};

  const tagCounts: Record<string, number> = {};

  const deriveTags = (item: EssenceItem): string[] => {
    const tags = new Set<string>();
    const blob = `${item.name||''} ${(item.mods||[]).join(' ')}`.toLowerCase();
    const add = (label: string) => tags.add(label);
    
    // What the essences actually do based on their mods and name patterns
    if (/\b(?:life|health)\b/.test(blob)) add('Life');
    if (/\bmana\b/.test(blob)) add('Mana');
    if (/\barmour\b/.test(blob)) add('Armour');
    if (/\bevasion\b/.test(blob)) add('Evasion');
    if (/\b(?:energy shield|es)\b/.test(blob)) add('Energy Shield');
    if (/\bresist(?:ance|ances)?\b/.test(blob)) add('Resistance');
    if (/\bphysical\b/.test(blob)) add('Physical');
    if (/\bfire\b/.test(blob)) add('Fire');
    if (/\bcold\b/.test(blob)) add('Cold');
    if (/\blightning\b/.test(blob)) add('Lightning');
    if (/\bchaos\b/.test(blob)) add('Chaos');
    if (/\b(?:attacks?|weapons?)\b/.test(blob)) add('Attack');
    if (/\b(?:spells?|cast(?:ing)?)\b/.test(blob)) add('Spell');
    if (/\b(?:critical|crit)\b/.test(blob)) add('Critical');
    if (/\bdamage\b/.test(blob)) add('Damage');
    if (/\b(?:speed|faster|attack speed|cast speed)\b/.test(blob)) add('Speed');
    if (/\baccuracy\b/.test(blob)) add('Accuracy');
    if (/\b(?:attributes?|strength|dexterity|intelligence)\b/.test(blob)) add('Attributes');
    if (/\b(?:minions?|summon)\b/.test(blob)) add('Minion');
    if (/\bflasks?\b/.test(blob)) add('Flask');
    if (/\bcurses?\b/.test(blob)) add('Curse');
    if (/\barea\b/.test(blob)) add('Area');
    if (/\bduration\b/.test(blob)) add('Duration');
    
    // Special essence types
    if (/\b(?:corruption|delirium|horror|insanity|hysteria)\b/.test(blob)) add('Special');
    if (/\bremnant\b/.test(blob)) add('Remnant');
    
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
      <input id='essenceSearch' type='text' placeholder='Search essences...' style='flex:1; padding:4px 8px; background:var(--bg-tertiary); border:1px solid var(--border-color); border-radius:4px; color:var(--text-primary); font-size:12px;'>
      <button id='essenceClear' class='pin-btn' style='padding:4px 8px;'>Clear</button>
    </div>
    <div style='background:var(--bg-secondary); padding:8px; border-radius:6px; margin-bottom:8px;'>
      <div id='essenceTagFilters' style='display:flex; flex-wrap:wrap; gap:4px; justify-content:center; width:100%;'></div>
    </div>
    <div id='essenceWrap' style='display:grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap:10px;'></div>`;
  
  state.input = panel.querySelector('#essenceSearch') as HTMLInputElement | null;
  const wrap = panel.querySelector('#essenceWrap') as HTMLElement | null;
  const tagWrap = panel.querySelector('#essenceTagFilters') as HTMLElement | null;

  const TAG_ORDER = ['Life','Mana','Armour','Evasion','Energy Shield','Resistance','Physical','Fire','Cold','Lightning','Chaos','Attack','Spell','Critical','Damage','Speed','Accuracy','Attributes','Minion','Flask','Curse','Area','Duration','Special','Remnant'];
  const tagOrderMap = TAG_ORDER.reduce<Record<string, number>>((acc, tag, index) => {
    acc[tag] = index;
    return acc;
  }, {});

  function tagRGB(tag: string) {
    const t = tag.toLowerCase();
    if (t === 'life') return [229, 115, 115];
    if (t === 'mana') return [100, 181, 246];
    if (t === 'armour') return [161, 136, 127];
    if (t === 'evasion') return [129, 199, 132];
    if (t === 'energy shield') return [79, 195, 247];
    if (t === 'resistance') return [171, 71, 188];
    if (t === 'physical') return [207, 102, 121];
    if (t === 'fire') return [244, 67, 54];
    if (t === 'cold') return [100, 181, 246];
    if (t === 'lightning') return [255, 235, 59];
    if (t === 'chaos') return [186, 104, 200];
    if (t === 'attack') return [255, 138, 101];
    if (t === 'spell') return [121, 134, 203];
    if (t === 'critical') return [255, 167, 38];
    if (t === 'damage') return [239, 83, 80];
    if (t === 'speed') return [77, 208, 225];
    if (t === 'accuracy') return [129, 212, 250];
    if (t === 'attributes') return [246, 191, 79];
    if (t === 'minion') return [129, 199, 132];
    if (t === 'flask') return [102, 187, 106];
    if (t === 'curse') return [149, 117, 205];
    if (t === 'area') return [144, 164, 174];
    if (t === 'duration') return [63, 81, 181];
    if (t === 'special') return [171, 71, 188];
    if (t === 'remnant') return [161, 136, 127];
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
    const search = filter.trim().toLowerCase();
    state.filtered = state.cache.filter(e => {
      const name = (e.name||'').toLowerCase();
      const modMatch = (e.mods||[]).some(m => m.toLowerCase().includes(search));
      const matchesSearch = !search || name.includes(search) || modMatch;
      const tags = ((e as any)._tags as string[]) || [];
      const matchesTags = !state.selectedTags.size || tags.some(tag => state.selectedTags.has(tag));
      return matchesSearch && matchesTags;
    });
    
    state.filtered.forEach(e => {
      const modsHtml = (e.mods||[]).map(m=>highlight(m)).join('<br>');
      const stackSize = e.properties?.['Stack Size'] || '';
      const itemLevel = e.properties?.['Item Level'] || '';
      const card = document.createElement('div');
      card.style.background='var(--bg-card)';
      card.style.border='1px solid var(--border-color)';
      card.style.borderRadius='6px';
      card.style.padding='6px';
      card.style.display='flex';
      card.style.flexDirection='column';
      card.style.gap='4px';
      card.style.minHeight='90px';
      
      const orig = e.imageLocal ? `poe1/${e.imageLocal}` : '';
      const imgHtml = orig ? `<img class='essence-img' src='${TRANSPARENT_PLACEHOLDER}' data-orig-src='${orig}' decoding='async' style='width:26px; height:26px; object-fit:contain;'>` : '';
      
      const metaLine = [stackSize ? `Stack: ${stackSize}` : '', itemLevel ? `Item Level: ${itemLevel}` : ''].filter(Boolean).join(' • ');
      card.innerHTML = `
        <div style='display:flex; align-items:center; gap:6px;'>
          ${imgHtml}
          <div style='font-weight:600;'>${e.name}</div>
        </div>
        ${metaLine ? `<div style='font-size:11px; color:var(--text-muted);'>${metaLine}</div>` : ''}
        <div style='font-size:11px;'>${modsHtml}</div>`;
      wrap.appendChild(card);
    });
    
    bindImageFallback(panel, '.essence-img', '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 28 28"><rect width="28" height="28" rx="4" fill="#222"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#555" font-size="8" font-family="sans-serif">?</text></svg>', 0.5);
  }

  state.input?.addEventListener('input', () => apply(state.input?.value || ''));
  panel.querySelector('#essenceClear')?.addEventListener('click', ()=>{ 
    if (state.input) { 
      state.input.value='';
      state.selectedTags.clear();
      apply('');
      renderTagFilters();
      state.input.focus(); 
    }
  });
  
  renderTagFilters();
  apply('');
}

export async function reload(): Promise<void> {
  const panel = ensurePanel();
  panel.querySelector('.no-mods')?.remove();
  const loader = document.createElement('div'); 
  loader.className='no-mods'; 
  loader.textContent='Reloading PoE1 Essences...'; 
  panel.appendChild(loader);
  try {
    const data = await (window as any).electronAPI.getPoe1Essences();
    if (!data || data.error) { 
      panel.innerHTML = `<div style='color:var(--accent-red);'>Could not reload Essences. ${catalogHelp(data?.error)}</div>`;
      return; 
    }
    render(data.items || []);
  } catch (e) {
    console.error('[PoE1 Essences] Reload error:', e);
    panel.innerHTML = `<div style='color:var(--accent-red);'>Could not reload Essences. ${catalogHelp()}</div>`;
  }
}
