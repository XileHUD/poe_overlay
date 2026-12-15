import { withoutArmourReferences, withoutFiringVerbs } from "../../shared/effectText";
import { gameText } from "../../shared/gameText";
import { catalogHelp } from "../../shared/catalogError";
// Augments module: encapsulates augment crafting UI (Runes/Idols/Thesis - refactored to grid + shared image fallback)
import { applyFilterChipChrome, type ChipChrome } from "../../utils";
import { buildPoe2ChipChrome } from "../../shared/filterChips";
import { bindImageFallback } from "../utils/imageFallback";
import { TRANSPARENT_PLACEHOLDER } from "../utils/imagePlaceholder";

export type Augment = {
  slug?: string;
  name?: string;
  image?: string;
  imageLocal?: string;
  implicitMods?: string[];
  stack_current?: number;
  stack_max?: number;
  level_req?: number;
};

type State = {
  panelEl: HTMLElement | null;
  cache: Augment[];
  filtered: Augment[];
  input: HTMLInputElement | null;
  selectedTags: Set<string>;
  tagCounts: Record<string, number>;
};

const state: State = {
  panelEl: null,
  cache: [],
  filtered: [],
  input: null,
  selectedTags: new Set(),
  tagCounts: {},
};

function ensurePanel(): HTMLElement {
  if (state.panelEl && document.body.contains(state.panelEl)) return state.panelEl;
  const existing = document.getElementById('craftingPanel') as HTMLElement | null;
  if (existing) { state.panelEl = existing; return existing; }
  // Fallback (should not happen since overlay shell provides #craftingPanel)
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
  const ann = document.getElementById("annointsPanel");
  if (ann) (ann as HTMLElement).style.display = "none";
  document.body.classList.add("crafting-mode");
}

function augmentEffectText(e: Augment): string {
  return (e.implicitMods || [])
    .map((line) => {
      const m = line.match(/^([^:]+):\s*(.*)$/);
      if (!m) return line;
      if (/^(?:Limited to|Bonded)$/i.test(m[1].trim())) return '';
      return m[2].trim();
    })
    .filter(Boolean)
    .join(' ');
}

function deriveTags(e: Augment): string[] {
  const text = augmentEffectText(e);
  const tags = new Set<string>();
  if (/\bDamage\b/i.test(text)) tags.add('Damage');
  if (/\b(?:Ailments?|Bleed(?:ing|s)?|Ignit(?:e|ed|es|ing)|Chill(?:ed|ing|s)?|Freez(?:e|es|ing)|Frozen|Shock(?:ed|ing|s)?|Poison(?:ed|ing|s)?|Stun(?:ned|ning|s)?|Electrocut(?:e|ed|es|ing))\b/i.test(text)) tags.add('Ailments');
  if (/\b(?:Attributes?|Strength|Dexterity|Intelligence)\b/i.test(text)) tags.add('Attributes');
  if (/\bEnergy Shield\b|\bES\b/i.test(text)) tags.add('Energy Shield');
  const defensiveStats = withoutArmourReferences(text).replace(
    /\b(?:broken|breaks?(?:\s+\d+%\s+increased)?)\s+armou?r\b/gi, ' '
  );
  if (/\b(?:Armour|Armor|Evasion)\b/i.test(defensiveStats)) tags.add('Defences');
  if (/\bLife\b/i.test(text)) tags.add('Life');
  if (/\bMana\b/i.test(text)) tags.add('Mana');
  if (/\bFire\b/i.test(withoutFiringVerbs(text))) tags.add('Fire');
  if (/\bCold\b/i.test(text)) tags.add('Cold');
  if (/\b(?:Lightning|Electrocut(?:e|ed|es|ing))\b/i.test(text)) tags.add('Lightning');
  if (/\bChaos\b/i.test(text)) tags.add('Chaos');
  if (/\bResist(?:ance|ances|s|ed|ing)?\b/i.test(text)) tags.add('Resistances');
  if (/\bProjectiles?\b/i.test(text)) tags.add('Projectile');
  if (/\bArea\b/i.test(text)) tags.add('Area');
  if (/\bCritical(?:ly)?\b/i.test(text)) tags.add('Critical');
  if (/\b(?:Cast(?:ing)?|Spells?)\b/i.test(text)) tags.add('Spell');
  if (/\bAttacks?\b/i.test(text)) tags.add('Attack');
  if (/\bMinions?\b/i.test(text)) tags.add('Minion');
  if (/\b(?:Traps?|Totems?|Triggers?|Triggered|Triggering)\b/i.test(text)) tags.add('Mechanics');
  return [...tags];
}

export async function show(): Promise<void> {
  setCraftingTabActive();
  const panel = ensurePanel();
  panel.style.display = "";
  panel.innerHTML = `<div class="no-mods">Loading...</div>`;
  setTimeout(() => { panel.scrollTop = 0; }, 10);
  try {
    const api = (window as any).electronAPI;
    const data = await (api.getAugments ? api.getAugments() : api.getSocketables());
    if (!data || data.error) {
      panel.innerHTML = `<div style='color:var(--accent-red);'>Failed to load Augments. ${catalogHelp()}</div>`;
      return;
    }
    render(data.augments || data.socketables || []);
  } catch (e) {
    panel.innerHTML = `<div style='color:var(--accent-red);'>Failed to load Augments. ${catalogHelp()}</div>`;
  }
}

export function render(list: Augment[]): void {
  const panel = ensurePanel();
  state.selectedTags.clear();
  // Keep search, tag counts and cards on the same readable text.
  state.cache = (list || []).map(entry => ({
    ...entry,
    implicitMods: (entry.implicitMods || []).map(formatAugmentMod).filter(Boolean),
  }));
  // annotate tags & counts
  state.tagCounts = {};
  state.cache.forEach(e=>{
    (e as any).__tags = deriveTags(e);
    (e as any).__tags.forEach((t:string)=>{ state.tagCounts[t] = (state.tagCounts[t]||0)+1; });
  });

  panel.innerHTML = `
    <div style='display:flex; gap:6px; align-items:center; margin-bottom:6px;'>
      <input id='augmentSearch' type='text' placeholder='Search augments...' style='flex:1; padding:4px 8px; background:var(--bg-tertiary); border:1px solid var(--border-color); border-radius:4px; color:var(--text-primary); font-size:12px;'>
      <button id='socketableClear' class='pin-btn' style='padding:4px 8px;'>Clear</button>
    </div>
    <div style='background:var(--bg-secondary); padding:8px; border-radius:6px; margin-bottom:8px;'>
      <div id='socketableTagFilters' style='display:flex; flex-wrap:wrap; gap:4px; justify-content:center; width:100%;'></div>
    </div>
    <div id='socketableList' style='display:grid; grid-template-columns:repeat(auto-fit,minmax(240px,1fr)); gap:10px; align-items:stretch;'></div>`;

  state.input = panel.querySelector('#augmentSearch') as HTMLInputElement | null;
  const listEl = panel.querySelector('#socketableList') as HTMLElement | null;
  const tagWrap = panel.querySelector('#socketableTagFilters') as HTMLElement | null;

  function tagRGB(tag: string): [number, number, number] {
    const t = (tag || '').toLowerCase();
    if (t === 'fire' || t === 'life') return [220, 68, 61];
    if (t === 'cold' || t === 'mana') return [66, 165, 245];
    if (t === 'lightning') return [255, 213, 79];
    if (t === 'chaos' || t === 'minion') return [156, 39, 176];
    if (t === 'energy shield' || t === 'es') return [38, 198, 218];
    if (t === 'defences' || t === 'armour' || t === 'armor') return [109, 76, 65];
    if (t === 'evasion') return [46, 125, 50];
    if (t === 'resistances') return [255, 112, 67];
    if (t === 'projectile') return [255, 179, 0];
    if (t === 'area') return [171, 71, 188];
    if (t === 'critical' || t === 'crit') return [255, 179, 0];
    if (t === 'spell') return [92, 107, 192];
    if (t === 'attack') return [121, 85, 72];
    if (t === 'damage' || t === 'ailments' || t === 'mechanics') return [96, 125, 139];
    if (t === 'movement' || t === 'attack speed' || t === 'speed') return [67, 160, 71];
    if (t === 'elemental') return [255, 152, 0];
    return [120, 144, 156];
  }
  function chipChrome(tag: string, active: boolean): ChipChrome {
    return buildPoe2ChipChrome(tagRGB(tag), active);
  }

  function renderTagFilters(){ if(!tagWrap) return; tagWrap.innerHTML='';
    const curated = ['Damage','Ailments','Attributes','Energy Shield','Defences','Life','Mana','Fire','Cold','Lightning','Chaos','Resistances','Projectile','Area','Critical','Spell','Attack','Minion','Mechanics'];
    curated.forEach(tag=>{ const key=tag.toLowerCase(); const active=state.selectedTags.has(key);
      const el=document.createElement('div'); const count=state.tagCounts[tag]||0; el.className='sock-tag'; el.setAttribute('data-tag', key);
      el.textContent = count? `${tag} (${count})` : tag;
      applyFilterChipChrome(el, chipChrome(tag, active), { fontWeight: active ? '600' : '500' });
      el.addEventListener('click',()=>{ if(active) state.selectedTags.delete(key); else state.selectedTags.add(key); apply(state.input?.value||''); renderTagFilters(); });
      tagWrap.appendChild(el);
    });
    if(state.selectedTags.size){ const reset=document.createElement('div'); reset.textContent='Reset'; applyFilterChipChrome(reset, { border: '1px solid var(--accent-red)', background: 'var(--accent-red)', color: '#fff' }, { fontWeight: '600' }); reset.addEventListener('click',()=>{ state.selectedTags.clear(); apply(state.input?.value||''); renderTagFilters(); }); tagWrap.appendChild(reset); }
  }

  function matchTags(e: Augment){ if(!state.selectedTags.size) return true; const lc=((e as any).__tags||[]).map((t:string)=>t.toLowerCase()); return [...state.selectedTags].every(t=> lc.includes(t)); }

  function formatAugmentMod(raw: string): string {
    let text = (raw || '').replace(/<a[^>]*>(.*?)<\/a>/g, '$1').trim();
    if (!text) return '';
    // Match internal stats before gameText unwraps bracketed links and values.
    text = text.replace(/\s*,\s*display additional socketable mods for idols\s*\[\d+\]\s*$/i, '');
    text = text.replace(/\s*,\s*local maximum mods allowed\s*\+\s*\[\d+\]\s*$/i, '');
    text = text.replace(/\bcompanions gain onslaught when you parry\s*\[\d+\]/i, 'Companions gain Onslaught when you Parry');
    text = gameText(text).trim();
    return text === 'Bonded' ? 'Bonded:' : text;
  }

  function highlight(s: string): string { return (s||"")
      .replace(/(\d+\s*[–-]\s*\d+)/g,'<span class="mod-value">$1</span>')
      .replace(/(?<![A-Za-z0-9])([+\-]?\d+)(?![A-Za-z0-9])/g,'<span class="mod-value">$1</span>')
      .replace(/(\d+%)/g,'<span class="mod-value">$1</span>')
      .replace(/([\[\]\(\)%])/g,'<span class="mod-value">$1</span>'); }

  function apply(filter = ""): void {
    const f = filter.toLowerCase().trim();
    if (!listEl) return;
    listEl.innerHTML = '';
    state.filtered = state.cache.filter((e) => {
      const matchesSearch = !f || (e.name && e.name.toLowerCase().includes(f)) || (e.slug||'').toLowerCase().includes(f) || (e.implicitMods||[]).some((m)=>m.toLowerCase().includes(f));
      return matchesSearch && matchTags(e);
    });
    state.filtered.forEach((e) => {
      const card = document.createElement('div');
      card.className = 'socketable-card';
      card.style.background = 'var(--bg-card)';
      card.style.border = '1px solid var(--border-color)';
      card.style.borderRadius = '6px';
      card.style.padding = '6px';
      card.style.display = 'flex';
      card.style.flexDirection = 'column';
      card.style.gap = '4px';
      card.style.height = '100%';
      const cleanedMods = e.implicitMods || [];
      const modsHtml = cleanedMods.length ? `<div style='font-size:11px;'>${cleanedMods.map((m)=>highlight(m)).join('<br>')}</div>` : '';
      const stackInfo = (e.stack_current!=null || e.stack_max!=null) ? `<div style='font-size:11px; color:var(--text-muted);'>Stack: ${e.stack_current ?? '?'} / ${e.stack_max ?? '?'}</div>` : '';
      const levelInfo = (e.level_req!=null) ? `<div style='font-size:11px; color:var(--text-muted);'>Requires Level ${e.level_req}</div>` : '';
    const origPath = e.imageLocal || e.image || '';
    card.innerHTML = `<div style='display:flex; align-items:center; gap:6px;'>
      ${(e.imageLocal || e.image) ? `<img src='${TRANSPARENT_PLACEHOLDER}' data-orig-src='${origPath}' alt='' class='socketable-img' style='width:32px; height:32px; object-fit:contain;'>` : `<img src='${TRANSPARENT_PLACEHOLDER}' alt='' class='socketable-img' style='width:32px; height:32px; object-fit:contain;'>`}
          <div style='font-weight:600; line-height:1.2;'>${e.name}</div>
        </div>
        ${stackInfo}
        ${levelInfo}
        ${modsHtml}`;
      listEl.appendChild(card);
    });
    // Shared image fallback with placeholder
    const placeholder = `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'><rect width='32' height='32' rx='6' fill='#222'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' fill='#555' font-size='10' font-family='sans-serif'>?</text></svg>`;
    bindImageFallback(listEl, 'img.socketable-img', placeholder, 0.5);
  }

  state.input?.addEventListener('input', () => apply(state.input?.value || ''));
  const clearBtn = panel.querySelector('#socketableClear');
  clearBtn?.addEventListener('click', () => { if (state.input) { state.input.value = ''; state.selectedTags.clear(); apply(''); renderTagFilters(); state.input.focus(); } });
  apply('');
  renderTagFilters();
}

export async function reload(): Promise<void> {
  const panel = ensurePanel();
  panel.querySelector('.no-mods')?.remove();
  const loader = document.createElement('div'); loader.className = 'no-mods'; loader.textContent = 'Reloading...'; panel.appendChild(loader);
  try {
    const api = (window as any).electronAPI;
    const data = await (api.getAugments ? api.getAugments() : api.getSocketables());
    if (!data || data.error) { panel.innerHTML = `<div style='color:var(--accent-red);'>Failed to load Augments. ${catalogHelp(data?.error)}</div>`; return; }
    render(data.augments || data.socketables || []);
  } catch { panel.innerHTML = `<div style='color:var(--accent-red);'>Reload failed. ${catalogHelp()}</div>`; }
}
