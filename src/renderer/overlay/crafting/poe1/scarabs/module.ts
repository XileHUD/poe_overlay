import { catalogHelp } from "../../../shared/catalogError";
// PoE1 Threads and legacy Scarabs share a catalog and feature setting.
import { applyFilterChipChrome, type ChipChrome } from "../../../utils";
import { bindImageFallback } from "../../utils/imageFallback";
import { TRANSPARENT_PLACEHOLDER } from "../../utils/imagePlaceholder";

export type ScarabItem = {
  slug?: string;
  name?: string;
  imageLocal?: string;
  description?: string;
  stack_size?: string;
  limit?: string;
  properties?: Record<string, any>;
  mods?: string[];
};

type TaggedItem = ScarabItem & { tags: string[] };

type State = {
  panelEl: HTMLElement | null;
  cache: TaggedItem[];
  filtered: TaggedItem[];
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
  panel.innerHTML = `<div class='no-mods'>Loading Threads and Scarabs...</div>`;
  setTimeout(()=>{ panel.scrollTop=0; }, 10);
  try {
    const data = await (window as any).electronAPI.getPoe1Scarabs();
    if (!data || data.error) { 
      panel.innerHTML = `<div style='color:var(--accent-red);'>Failed to load Threads and Scarabs. ${catalogHelp(data?.error)}</div>`;
      return; 
    }
    render(data.items || [], initialSearch);
  } catch (e) {
    console.error('[PoE1 Scarabs] Load error:', e);
    panel.innerHTML = `<div style='color:var(--accent-red);'>Could not load Threads and Scarabs. ${catalogHelp()}</div>`;
  }
}

export function render(list: ScarabItem[], initialSearch = ''): void {
  const panel = ensurePanel();
  const isThread = (s: ScarabItem) => / Thread$/i.test(s.name || '');
  state.selectedTags.clear();
  
  const typeTags = ['Threads', 'Legacy Scarabs'];
  function deriveTags(s: ScarabItem): string[] {
    const name = (s.name||'').toLowerCase();
    const desc = (s.description||'').toLowerCase();
    const text = `${name} ${desc}`;
    const tags = new Set([isThread(s) ? 'Threads' : 'Legacy Scarabs']);
    
    // League mechanics
    if(/\bbreach\b/i.test(name)) tags.add('Breach');
    if(/\babyss\b/i.test(name)) tags.add('Abyss');
    if(/\b(?:ambush|strongbox(?:es)?)\b/i.test(text)) tags.add('Strongboxes');
    if(/\b(?:bestiary|einhar)\b/i.test(text)) tags.add('Bestiary');
    if(/\bbeyond\b/i.test(name)) tags.add('Beyond');
    if(/\b(?:betrayal|jun|syndicate)\b/i.test(text)) tags.add('Betrayal');
    if(/\bblight\b/i.test(name)) tags.add('Blight');
    if(/\bdelirium\b/i.test(name)) tags.add('Delirium');
    if(/\b(?:delve|sulphite|niko)\b/i.test(text)) tags.add('Delve');
    if(/\b(?:domination|shrines?)\b/i.test(text)) tags.add('Domination');
    if(/\bessence\b/i.test(name)) tags.add('Essence');
    if(/\bexpedition\b/i.test(name)) tags.add('Expedition');
    if(/\bharbinger\b/i.test(name)) tags.add('Harbinger');
    if(/\bharvest\b/i.test(name)) tags.add('Harvest');
    if(/\bheist\b/i.test(name)) tags.add('Heist');
    if(/\b(?:incursion|alva)\b/i.test(text)) tags.add('Incursion');
    if(/\blegion\b/i.test(name)) tags.add('Legion');
    if(/\bmetamorph\b/i.test(name)) tags.add('Metamorph');
    if(/\britual\b/i.test(name)) tags.add('Ritual');
    if(/\b(?:anarchy|rogue exiles?)\b/i.test(text)) tags.add('Rogue Exiles');
    if(/\btorment\b/i.test(name)) tags.add('Torment');
    if(/\bultimatum\b/i.test(name)) tags.add('Ultimatum');
    if(/\b(?:exarch|eater|eldritch)\b/i.test(name)) tags.add('Eldritch');
    if(/\b(?:maps?|cartography)\b/i.test(name)) tags.add('Maps');
    if(/\bscarab\b/i.test(name) && tags.size === 1) tags.add('Other');
    
    // Rarity/tier
    if(/\blesser\b/i.test(name)) tags.add('Lesser');
    if(/\bgreater\b/i.test(name)) tags.add('Greater');
    if(/\bgilded\b/i.test(name)) tags.add('Gilded');
    if(/\bwinged\b/i.test(name)) tags.add('Winged');
    
    return [...tags];
  }

  state.cache = (list || [])
    .map(item => ({ ...item, tags: deriveTags(item) }))
    .sort((a, b) => Number(isThread(b)) - Number(isThread(a)));
  state.tagCounts = {};
  for (const item of state.cache) {
    for (const tag of item.tags) state.tagCounts[tag] = (state.tagCounts[tag] || 0) + 1;
  }
  const allTags = [
    ...typeTags.filter(tag => state.tagCounts[tag]),
    ...Object.keys(state.tagCounts).filter(tag => !typeTags.includes(tag)).sort((a,b)=>a.localeCompare(b))
  ];

  panel.innerHTML = `
    <div style='display:flex; gap:6px; align-items:center; margin-bottom:6px;'>
      <input id='scarabSearch' type='text' placeholder='Search Threads and Scarabs...' style='flex:1; padding:4px 8px; background:var(--bg-tertiary); border:1px solid var(--border-color); border-radius:4px; color:var(--text-primary); font-size:12px;'>
      <button id='scarabClear' class='pin-btn' style='padding:4px 8px;'>Clear</button>
    </div>
    <div style='background:var(--bg-secondary); padding:8px; border-radius:6px; margin-bottom:8px;'>
      <div id='scarabTagFilters' style='display:flex; flex-wrap:wrap; gap:4px; justify-content:center; width:100%;'></div>
    </div>
    <div id='scarabWrap' style='display:grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap:10px;'></div>`;
  
  state.input = panel.querySelector('#scarabSearch') as HTMLInputElement | null;
  const wrap = panel.querySelector('#scarabWrap') as HTMLElement | null;
  const tagWrap = panel.querySelector('#scarabTagFilters') as HTMLElement | null;

  function highlight(s: string): string {
    return (s||"")
      .replace(/(\d+\s*[–-]\s*\d+)/g,'<span class="mod-value">$1</span>')
      .replace(/(?<![A-Za-z0-9>])([+\-]?\d+)(?![A-Za-z0-9<])/g,'<span class="mod-value">$1</span>')
      .replace(/(\d+%)/g,'<span class="mod-value">$1</span>');
  }

  function tagRGB(tag: string){
    const t = tag.toLowerCase();
    if(t==='threads') return [58,153,186];
    if(t==='breach') return [138,43,226];
    if(t==='abyss') return [0,255,127];
    if(t==='strongboxes' || t==='ambush') return [255,215,0];
    if(t==='bestiary') return [255,99,71];
    if(t==='beyond') return [148,0,211];
    if(t==='betrayal') return [220,20,60];
    if(t==='blight') return [107,142,35];
    if(t==='delirium') return [105,105,105];
    if(t==='delve') return [70,130,180];
    if(t==='domination') return [255,140,0];
    if(t==='essence') return [186,85,211];
    if(t==='expedition') return [210,105,30];
    if(t==='harbinger') return [100,149,237];
    if(t==='harvest') return [154,205,50];
    if(t==='heist') return [47,79,79];
    if(t==='incursion') return [255,69,0];
    if(t==='legion') return [178,34,34];
    if(t==='metamorph') return [139,69,19];
    if(t==='ritual') return [128,0,128];
    if(t==='torment') return [72,209,204];
    if(t==='ultimatum') return [255,0,0];
    if(t==='eldritch') return [255,20,147];
    if(t==='maps') return [30,144,255];
    if(t==='lesser') return [169,169,169];
    if(t==='greater') return [255,215,0];
    if(t==='gilded') return [218,165,32];
    if(t==='winged') return [255,255,224];
    return [100,120,140];
  }
  
  function chipChrome(tag: string, active: boolean): ChipChrome {
    const [r, g, b] = tagRGB(tag);
    const background = active ? `rgba(${r},${g},${b},0.9)` : `rgba(${r},${g},${b},0.22)`;
    const border = `1px solid rgba(${r},${g},${b},0.6)`;
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const color = active ? (l > 180 ? '#000' : '#fff') : 'var(--text-primary)';
    return { border, background, color };
  }
  
  function renderTagFilters(){ 
    if(!tagWrap) return; 
    tagWrap.innerHTML=''; 
    allTags.forEach(tag=>{ 
      const active=state.selectedTags.has(tag); 
      const el=document.createElement('div'); 
      el.textContent = state.tagCounts[tag]? `${tag} (${state.tagCounts[tag]})` : tag; 
      applyFilterChipChrome(el, chipChrome(tag, active), { padding: '3px 10px', fontWeight: active ? '600' : '500' }); 
      el.style.margin = '0 4px 4px 0';
      el.addEventListener('click',()=>{ 
        if (active) state.selectedTags.delete(tag);
        else {
          if (typeTags.includes(tag)) typeTags.forEach(type => state.selectedTags.delete(type));
          state.selectedTags.add(tag);
        }
        apply(state.input?.value||''); 
        renderTagFilters(); 
      }); 
      tagWrap.appendChild(el); 
    }); 
    if(state.selectedTags.size){ 
      const reset=document.createElement('div'); 
      reset.textContent='Reset'; 
      applyFilterChipChrome(reset, { border: '1px solid var(--accent-red)', background: 'var(--accent-red)', color: '#fff' }, { padding: '3px 10px', fontWeight: '600' }); 
      reset.style.margin = '0 4px 4px 0';
      reset.addEventListener('click',()=>{ 
        state.selectedTags.clear(); 
        apply(state.input?.value||''); 
        renderTagFilters(); 
      }); 
      tagWrap.appendChild(reset); 
    } 
  }

  function apply(filter='') {
    if (!wrap) return;
    wrap.innerHTML='';
    const f = filter.trim().toLowerCase().replace(/\b(thread|scarab)s\b/g, '$1');
    const selected = [...state.selectedTags];
    state.filtered = state.cache.filter(s =>
      selected.every(tag => s.tags.includes(tag)) &&
      (!f || s.name?.toLowerCase().includes(f) || s.description?.toLowerCase().includes(f) ||
        s.tags.some(tag => tag.toLowerCase().includes(f)))
    );
    if (!state.filtered.length) {
      wrap.innerHTML = f.startsWith('frayed')
        ? "<div class='no-mods'>Look for Frayed Thread under Crafting &gt; Currency.</div>"
        : "<div class='no-mods'>No matching Threads or Scarabs.</div>";
    }
    
    state.filtered.forEach(s => {
      const descHtml = highlight(s.description || '');
      const limitInfo = s.limit ? `<span style='color:var(--accent-blue);'>Limit: ${s.limit}</span>` : '';
      const card = document.createElement('div');
      card.style.background='var(--bg-card)';
      card.style.border='1px solid var(--border-color)';
      card.style.borderRadius='6px';
      card.style.padding='6px';
      card.style.display='flex';
      card.style.flexDirection='column';
      card.style.gap='4px';
      card.style.minHeight='90px';
      
      const orig = s.imageLocal ? `poe1/${s.imageLocal}` : '';
      const imgHtml = orig ? `<img class='scarab-img' src='${TRANSPARENT_PLACEHOLDER}' data-orig-src='${orig}' decoding='async' style='width:28px; height:28px; object-fit:contain;'>` : '';
      
      card.innerHTML = `
        <div style='display:flex; align-items:center; gap:6px;'>
          ${imgHtml}
          <div style='font-weight:600;'>${s.name}</div>
        </div>
        <div style='font-size:11px; color:var(--text-muted);'>
          Stack: ${s.stack_size || '?'} ${limitInfo} • ${s.tags.join(', ')}</div>
        <div style='font-size:11px;'>${descHtml}</div>`;
      wrap.appendChild(card);
    });
    
    bindImageFallback(panel, '.scarab-img', '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><rect width="28" height="28" rx="4" fill="#222"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#555" font-size="8" font-family="sans-serif">?</text></svg>', 0.5);
  }

  state.input?.addEventListener('input', () => apply(state.input?.value || ''));
  panel.querySelector('#scarabClear')?.addEventListener('click', ()=>{ 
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
  loader.textContent='Reloading Threads and Scarabs...';
  panel.appendChild(loader);
  try {
    const data = await (window as any).electronAPI.getPoe1Scarabs();
    if (!data || data.error) { 
      panel.innerHTML = `<div style='color:var(--accent-red);'>Failed to reload Threads and Scarabs. ${catalogHelp(data?.error)}</div>`;
      return; 
    }
    render(data.items || []);
  } catch (e) {
    console.error('[PoE1 Scarabs] Reload error:', e);
    panel.innerHTML = `<div style='color:var(--accent-red);'>Could not reload Threads and Scarabs. ${catalogHelp()}</div>`;
  }
}
