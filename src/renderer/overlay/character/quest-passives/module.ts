// Quest Passives module extracted from overlay.html
// Provides show(), build(), render() wired to window.OverlayQuestPassives

import { applyFilterChipChrome } from "../../utils";
import { buildPoe2ChipChrome } from "../../shared/filterChips";
import { prepareCharacterPanel } from "../utils";

type QpModel = { acts: Array<{ title:string; summary:string; steps:Array<{ id:string; text:string; notes?:string[]; tags?:string[] }> }>; tagSet: string[] };

export function buildQuestPassivesData(): QpModel{
  const acts: QpModel['acts'] = [];
  const add = (title:string, summary:string, steps:QpModel['acts'][number]['steps']) => acts.push({title, summary, steps});
  add('Act 1', '4 Weapon Set Passive Skill Points, 30 Spirit, 10% Cold Resistance and 20 maximum Life.', [
    { id:'a1-clearfell', text:'Clearfell - Defeat Beira of the Rotten Pack and use the Head of the Winter Wolf for +10% Cold Resistance.', tags:['Resistance'] },
    { id:'a1-hunting', text:'Hunting Grounds - Defeat the Crowbell and use the book for +2 Weapon Set Passive Skill Points.', tags:['Passive Skill'] },
    { id:'a1-freythorn', text:'Freythorn - Complete the Rituals, defeat the King in the Mists and use the Gembloom Skull for +30 Spirit.', tags:['Spirit','Ritual'] },
    { id:'a1-ogham-farmlands', text:"Ogham Farmlands - Return Una's Lute to Una and use the book for +2 Weapon Set Passive Skill Points.", tags:['Passive Skill','Quest'] },
    { id:'a1-ogham-village', text:'Ogham Village - Bring the Smithing Tools to Renly to unlock the Salvaging Bench.', tags:['Quest'] },
    { id:'a1-manor', text:"Ogham Manor - Defeat Candlemass on the first floor and use Candlemass' Essence for +20 maximum Life.", tags:['Life'] },
  ]);
  add('Act 2', '4 Weapon Set Passive Skill Points, 10% Lightning Resistance, a Charm Slot and a choice of Charm bonus.', [
    { id:'a2-keth', text:'Keth - Defeat Kabala, Constrictor Queen and use the book for +2 Weapon Set Passive Skill Points.', tags:['Passive Skill'] },
    { id:'a2-kabala-relic', text:'Keth and the Bone Pits - Collect the Kabala Clan Relic in Keth and the Sun Clan Relic in the Bone Pits.', tags:['Relic'] },
    { id:'a2-valley', text:'Valley of the Titans - Place both relics in the altar for +1 Charm Slot and choose a bonus.', notes:['30% increased Charm Charges gained.','30% increased Charm Effect Duration.'], tags:['Relic','Charm'] },
    { id:'a2-deshar', text:'Deshar - Deliver the Final Letter to Shambrin and use the book for +2 Weapon Set Passive Skill Points.', tags:['Passive Skill','Quest'] },
    { id:'a2-spires', text:'The Spires of Deshar - Activate the Sisters of Garukhan shrine for +10% Lightning Resistance.', tags:['Resistance'] },
  ]);
  add('Act 3', '4 Weapon Set Passive Skill Points, 30 Spirit, 10% Fire Resistance and a choice of Venom Draught.', [
    { id:'a3-sandswept', text:"Sandswept Marsh - Open the basket by the Orok campfire for a Lesser Jeweller's Orb.", tags:['Gem'] },
    { id:'a3-jungle', text:'Jungle Ruins - Defeat Mighty Silverfist and use the book for +2 Weapon Set Passive Skill Points.', tags:['Passive Skill'] },
    { id:'a3-venom', text:'The Venom Crypts - Bring the Corpse-snake Venom to Servi and drink one draught.', notes:['Stone grants 25% increased Stun Threshold.','The Veil grants 30% increased Elemental Ailment Threshold.','Clarity grants 25% increased Mana Regeneration Rate.'], tags:['Quest','Mana','Defences'] },
    { id:'a3-bog', text:'The Azak Bog - Defeat Ignagduk and consume the Gemrot Skull for +30 Spirit.', tags:['Spirit'] },
    { id:'a3-machinarium', text:"Jiquani's Machinarium - Defeat Blackjaw and use the Flame Core for +10% Fire Resistance.", notes:['A Small Soul Core opens the entrance to the boss.'], tags:['Resistance','Quest'] },
    { id:'a3-vault', text:"The Molten Vault - Defeat Mektul and bring the Hammer of Kamasa to Oswald to unlock the Forgemaster's Bench.", tags:['Quest'] },
    { id:'a3-aggorat', text:'Aggorat - Place the Sacrificial Heart on the altar and use the Sacrificial Dagger for +2 Weapon Set Passive Skill Points.', notes:['The Heart drops in Utzaal or Aggorat.'], tags:['Passive Skill','Quest'] },
  ]);
  add('Act 4', '4 Weapon Set Passive Skill Points, 5% increased maximum Mana, three tattoos, a defensive bonus and a flask bonus.', [
    { id:'a4-journeys-end', text:"Journey's End - Free Freya, defeat Omniphobia and use the Mist-shrouded Tome from Tujen for +2 Weapon Set Passive Skill Points.", notes:['Bring the Verisium Ingots from Captain Hartlin to Dannig for the spikes needed to free Freya.'], tags:['Passive Skill','Quest'] },
    { id:'a4-shark-fin', text:'Whakapanu Island - Defeat the Great White One and give Kaimana the Shark Fin in Ngakanu or Kingsmarch.', notes:["Kaom's Lesson grants 30% increased Armour, Evasion and Energy Shield.","Rakiata's Lesson applies 15% of Armour to Elemental Damage, grants Deflection Rating equal to 12% of Evasion Rating and gives 12% faster start of Energy Shield Recharge."], tags:['Defences','Quest'] },
    { id:'a4-prison', text:'Abandoned Prison - Take the Chapel Key to the Goddess of Justice and choose 30% increased Life or Mana Recovery from Flasks.', tags:['Flask','Life','Mana'] },
    { id:'a4-hinekora', text:"Eye of Hinekora - Pay your respects at Navali's Rest in the Silent Hall for 5% increased maximum Mana.", tags:['Mana'] },
    { id:'a4-halls', text:'Halls of the Dead - Complete three tests and choose a tattoo for each.', notes:['Tawhoa offers +5 Dexterity or +5% Lightning Resistance.','Tasalio offers +5 Intelligence or +5% Cold Resistance.','Ngamahu offers +5 Strength or +5% Fire Resistance.'], tags:['Dexterity','Intelligence','Strength','Resistance'] },
    { id:'a4-ancestors', text:'Trial of the Ancestors - Bring the Silver Coin from Yama the White to Navali and use the Tattoo of Hinekora for +2 Weapon Set Passive Skill Points.', tags:['Passive Skill','Quest'] },
  ]);
  add('Act 5', '4 Weapon Set Passive Skill Points, 40 Spirit and 5% increased maximum Life.', [
    { id:'a5-cisterns', text:'The Cisterns - Destroy the Roach Nests on the waterwheel. Return to Elwynian in the Hideaway and drink the Mysterious Vial for 5% increased maximum Life.', tags:['Life','Quest'] },
    { id:'a5-arena', text:'The Grand Arena - Defeat Thrax and pick up Veronica. Speak to Cedrus and Elwynian in the Hideaway and use the book from Cedrus for +2 Weapon Set Passive Skill Points.', tags:['Passive Skill','Quest'] },
    { id:'a5-crypt', text:'Blighted Crypt - Defend against the swarms, defeat the Blighted Revulsion and consume the Gemcrust Skull for +40 Spirit.', notes:['Enter from the Hallowed Tombs and summon Elwynian.'], tags:['Spirit','Quest'] },
    { id:'a5-den', text:'Den of Pleasure - Defeat Armando, the Showman and use the book for +2 Weapon Set Passive Skill Points.', notes:['Enter from the Fallen Estates or the Undercroft.'], tags:['Passive Skill'] },
  ]);
  add('Act 6', '4 Weapon Set Passive Skill Points. The full campaign grants 24 Weapon Set Passive Skill Points and 100 Spirit.', [
    { id:'a6-oriana', text:"Oriana's Dream - Defeat Oriana, the Fractured and use the book for +2 Weapon Set Passive Skill Points.", notes:["Rescue Asala, Doryani and Tavakai in any order, then speak to the Hooded One in the Corrupted Expanse."], tags:['Passive Skill'] },
    { id:'a6-beast', text:'Nexus of Nightmare - Defeat the Beast and speak to Doryani. Claim and use the final book at the Ziggurat Refuge for +2 Weapon Set Passive Skill Points.', tags:['Passive Skill','Quest'] },
  ]);
  const tagSet = [...new Set(acts.flatMap(act => act.steps.flatMap(step => step.tags || [])))];
  return { acts, tagSet };
}

export async function show(){
  (window as any).__lastPanel='quest_passives';
  const panel = prepareCharacterPanel('Quest Passives');
  try{
    // Don't set inline display:none - let CSS handle visibility via body classes
    const mhi=document.getElementById('modifierHeaderInfo'); if(mhi){ (mhi as any).style.display='none'; }
  }catch{}
  panel.innerHTML = '<div class="no-mods">Loading...</div>';
  const model = buildQuestPassivesData();
  render(model);
}

export function render(model: QpModel){
  const panel = document.getElementById('craftingPanel'); if(!panel) return;
  const storageKey='qp:checked:v1';
  const saved = JSON.parse(localStorage.getItem(storageKey)||'{}');
  const collapsedKey='qp:collapsed:v1';
  const collapsed = JSON.parse(localStorage.getItem(collapsedKey)||'{}');
  panel.innerHTML = `
    <div class='page-inner'>
      <div class='qp-topbar'>
        <input id='qpSearch' class='qp-search' placeholder='Search quest passives...'>
        <div style='background:var(--bg-secondary); padding:8px; border-radius:6px; margin-bottom:8px; width:100%;'>
          <div id='qpTagFilters' style='display:flex; flex-wrap:wrap; gap:6px; justify-content:center; width:100%;'></div>
        </div>
      </div>
      <div id='qpSections' style='display:flex; flex-direction:column; gap:12px;'></div>
    </div>`;
  const searchEl = panel.querySelector('#qpSearch') as HTMLInputElement | null;
  const tagWrap = panel.querySelector('#qpTagFilters') as HTMLElement | null;
  const container = panel.querySelector('#qpSections') as HTMLElement | null;
  const selectedTags = new Set<string>();
  const colorClass = (tag:string)=>{
    const m = tag.toLowerCase();
    if(m==='life') return 'life';
    if(m==='mana') return 'mana';
    if(m==='resistance') return 'resistance';
    if(m==='spirit') return 'spirit';
    if(m==='gem') return 'gem';
    if(m==='passive skill') return 'passive';
    if(m==='relic') return 'relic';
    if(m==='charm') return 'charm';
    if(m==='flask') return 'flask';
    if(m==='dexterity') return 'dexterity';
    if(m==='intelligence') return 'intelligence';
    if(m==='movement') return 'movement';
    if(m==='strength') return 'strength';
    return '';
  };
  function recomputeCounts(){
    const counts: Record<string, number> = Object.fromEntries(model.tagSet.map(t=>[t,0]));
    for(const act of model.acts){
      for(const step of act.steps){
        const tags = (step.tags||[]);
        model.tagSet.forEach(t=>{ if(tags.map(x=>x.toLowerCase()).includes(t.toLowerCase())) counts[t]++; });
      }
    }
    return counts;
  }
  function renderTagFilters(){
    if(!tagWrap) return; tagWrap.innerHTML='';
    const counts = recomputeCounts();
    model.tagSet.forEach(tag=>{
      const chip=document.createElement('div');
      const isActive=selectedTags.has(tag);
      const count = counts[tag]||0;
      chip.textContent = count ? `${tag} (${count})` : tag;
      applyFilterChipChrome(chip, buildPoe2ChipChrome([120, 144, 156], isActive), {
        padding: "3px 10px",
        fontWeight: isActive ? "600" : "500"
      });
      chip.style.margin = "0 4px 4px 0";
      chip.addEventListener('click', ()=>{ isActive?selectedTags.delete(tag):selectedTags.add(tag); build(searchEl?.value||''); renderTagFilters(); });
      tagWrap.appendChild(chip);
    });
    if(selectedTags.size){
      const reset=document.createElement('div');
      reset.textContent='Reset';
      applyFilterChipChrome(reset, { border: "1px solid var(--accent-red)", background: "var(--accent-red)", color: "#fff" }, {
        padding: "3px 10px",
        fontWeight: "600"
      });
      reset.style.margin = "0 4px 4px 0";
      reset.addEventListener('click',()=>{ selectedTags.clear(); build(searchEl?.value||''); renderTagFilters(); });
      tagWrap.appendChild(reset);
    }
  }
  function stepMatches(step:any, filter:string){
    const f=(filter||'').toLowerCase().trim();
    const text = (step.text||'').toLowerCase();
    const notesText = (step.notes||[]).join(' ').toLowerCase();
    const matchSearch = !f || text.includes(f) || notesText.includes(f);
    const tagsLc = (step.tags||[]).map((x:string)=>x.toLowerCase());
    const matchTags = !selectedTags.size || [...selectedTags].every((t:string)=> tagsLc.includes(t.toLowerCase()));
    return matchSearch && matchTags;
  }
  function highlight(s:string){
    return String(s)
      .replace(/(\+\d+\b|\d+%|\b\d+\b)/g,'<span class="mod-value">$1</span>')
      .replace(/(WARNING:)/g,'<span style="color:#f0c674; font-weight:700;">$1</span>')
      .replace(/(Tip:)/g,'<span style="color:#9ad27f; font-weight:700;">$1</span>');
  }
  function build(filter=''){
    if(!container) return; container.innerHTML='';
    for(const act of model.acts){
      const steps = act.steps.filter(s=> stepMatches(s, filter));
      if(!steps.length) continue;
      const sec = document.createElement('div'); sec.className='qp-section';
      const isCollapsed = !!(collapsed as any)[act.title];
      sec.innerHTML = `
        <div class='qp-title'>
          <h3 style='display:flex; align-items:center; gap:8px; margin:0;'>
            <span class='collapse-arrow' style='cursor:pointer; user-select:none;'>${isCollapsed?'►':'▼'}</span>
            ${act.title}
          </h3>
          <div class='qp-summary'>${highlight(act.summary)}</div>
        </div>
        <div class='qp-list' style='${isCollapsed?'display:none;':''}'></div>`;
      const list = sec.querySelector('.qp-list')! as HTMLElement;
      steps.forEach((step:any)=>{
        const row=document.createElement('div'); row.className='qp-item';
        if((saved as any)[step.id]) row.classList.add('checked');
        row.innerHTML = `
          <input type='checkbox' class='qp-check' ${((saved as any)[step.id])?'checked':''} />
          <div class='qp-body'>
            <div class='qp-line'>${highlight(step.text)}</div>
            ${(step.notes&&step.notes.length)? step.notes.map((n:string)=>`<div class='qp-note'>• ${highlight(n)}</div>`).join('') : ''}
            ${(step.tags&&step.tags.length)? `<div class='qp-tags'>${step.tags.map((t:string)=>`<span class='qp-tag ${colorClass(t)}'>${t}</span>`).join('')}</div>`: ''}
          </div>`;
        const cb = row.querySelector('.qp-check') as HTMLInputElement; 
        cb.addEventListener('change',()=>{
          (saved as any)[step.id] = !!cb.checked;
          localStorage.setItem(storageKey, JSON.stringify(saved));
          row.classList.toggle('checked', !!cb.checked);
        });
        list.appendChild(row);
      });
      const arrow = sec.querySelector('.collapse-arrow')! as HTMLElement;
      const listEl = sec.querySelector('.qp-list')! as HTMLElement;
      arrow.addEventListener('click',()=>{
        const now = listEl.style.display==='none' ? '' : 'none';
        listEl.style.display = now;
        arrow.textContent = now==='none' ? '►' : '▼';
        (collapsed as any)[act.title] = now==='none';
        localStorage.setItem(collapsedKey, JSON.stringify(collapsed));
      });
      container.appendChild(sec);
    }
    setTimeout(()=>{ const el=document.getElementById('craftingPanel'); if(el) (el as any).scrollTop=0; }, 10);
  }
  searchEl?.addEventListener('input',()=>build(searchEl.value));
  build('');
  renderTagFilters();
}
