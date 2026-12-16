// History popout HTML skeleton (payload delivered later via IPC)
// Separated from main.ts for cleanliness. Keep this file free of large dynamic JSON strings.

export function buildHistoryPopoutHtml(): string {
  return `<!DOCTYPE html><html><head><meta charset='utf-8'/><title>Merchant History</title>
  <style>
  html,body{margin:0;padding:0;font-family:Segoe UI,Arial,sans-serif;font-size:12px;color:#ddd;background:rgba(20,22,26,0.60);backdrop-filter:blur(6px) saturate(130%);-webkit-user-select:none;overflow:hidden;}
    .window{display:flex;flex-direction:column;height:100vh;}
    .header{font-weight:600;padding:6px 10px;background:rgba(40,44,52,0.95);cursor:default;-webkit-app-region:drag;display:flex;align-items:center;gap:8px;border-bottom:1px solid #404040;}
    .title{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px;color:#fff;}
    .refresh-btn{width:20px;height:20px;line-height:18px;text-align:center;border:1px solid #555;border-radius:4px;background:rgba(60,64,72,0.75);cursor:pointer;-webkit-app-region:no-drag;font-size:14px;padding:0;display:flex;align-items:center;justify-content:center;}
    .refresh-btn:hover:not(.disabled){background:#4a9eff;border-color:#4a9eff;color:#fff;}
    .refresh-btn.disabled{opacity:0.4;cursor:not-allowed;}
    .close{width:20px;height:20px;line-height:18px;text-align:center;border:1px solid #555;border-radius:4px;background:rgba(60,64,72,0.75);cursor:pointer;-webkit-app-region:no-drag;}
    .close:hover{background:#c0392b;border-color:#e74c3c;color:#fff;}
    .info-bar{padding:4px 10px;background:rgba(30,34,40,0.8);font-size:10px;color:#999;display:flex;gap:8px;align-items:center;border-bottom:1px solid #333;}
    .list{flex:1;overflow-y:auto;overflow-x:hidden;overflow-anchor:none;position:relative;}
    .virtual-spacer{position:relative;width:100%;}
    .virtual-window{position:absolute;top:0;left:0;right:0;}
    .history-row{box-sizing:border-box;padding:8px 10px;border-bottom:1px solid #2d2d2d;cursor:pointer;transition:background 0.15s;}
    .history-row:hover{background:rgba(74,158,255,0.15);}
    .history-row.selected{background:rgba(74,158,255,0.25);}
    .row-header{display:flex;justify-content:space-between;align-items:center;gap:6px;min-height:18px;margin-bottom:4px;}
    .item-name{flex:1;min-width:0;font-weight:600;font-size:11px;color:#fafafa;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
    .price{font-size:11px;color:#f0ad4e;}
    .row-meta{display:flex;gap:8px;font-size:10px;color:#888;line-height:1.3;}
    .detail{padding:10px;border-top:1px solid #404040;max-height:40%;overflow-y:auto;background:rgba(25,28,32,0.9);}
    .detail-item{font-size:11px;line-height:1.4;color:#ddd;}
    ::-webkit-scrollbar{width:6px;}::-webkit-scrollbar-track{background:transparent;}::-webkit-scrollbar-thumb{background:#444;border-radius:3px;}::-webkit-scrollbar-thumb:hover{background:#555;}
    .price-badge{display:inline-flex;align-items:center;gap:3px;padding:2px 8px;border-radius:999px;background:var(--bg-tertiary, #2a2e36);border:1px solid var(--border-color, #4a505c);font-size:11px;font-weight:700;color:var(--text-primary, #eee);line-height:1;white-space:nowrap;flex-shrink:0;text-shadow:1px 1px rgba(0,0,0,0.6);}
    .price-badge .amount{font-weight:800;}
    .currency-exalted{background:#1f375a;color:#d6e8ff;border-color:#3f6aa1;}
    .currency-divine{background:radial-gradient(#675c39, #7e6f41);color:#fffef5;border-color:#d4af37;}
    .currency-annul{background:radial-gradient(#5a2a84, #4a266a);color:#f0e6ff;border-color:#7b40b3;}
    .currency-chaos{background:#24331b;color:#cfe9b8;border-color:#4a6a35;}
    .currency-regal{background:#3d2817;color:#f4d8a6;border-color:#6b4a28;}
    .rarity-unique{color:#af6025;}.rarity-rare{color:#ffff77;}.rarity-magic{color:#8888ff;}.rarity-normal{color:#c8c8c8;}.rarity-gem{color:#1ba29b;}.rarity-currency{color:#aa9e82;}.rarity-divination{color:#0ebaff;}.rarity-foil{color:#ff69eb;}
  </style>
  </head><body><div class='window'>
  <div class='header'><div class='title'>Merchant History</div><button class='refresh-btn' id='refreshBtn' title='Refresh'>↻</button><div class='close' onclick='window.close()'>×</div></div>
    <div class='info-bar'><span id='infoText'>Loading merchant history…</span></div>
    <div class='list' id='historyList'></div>
    <div class='detail' id='detailPanel' style='display:none;'><div class='detail-item' id='detailContent'></div></div>
  </div>
  <script>
    let state={items:[],selectedIndex:-1,lastRefreshAt:0,nextRefreshAt:0};
    const DEFAULT_ROW_HEIGHT=52;
    const OVERSCAN=15;
    const MIN_BUFFER=5;
    const MAX_SCROLL_HEIGHT=12000000;
    let rowHeight=DEFAULT_ROW_HEIGHT;
    let rowHeightMeasured=false;
    let renderedStart=0;
    let renderedEnd=0;
    let spacerEl=null;
    let windowEl=null;
    const rowElements=new Map();
    let scrollRafId=null;
    let scrollRafIsTimeout=false;
    let refreshBtnTimer=null;
    let resizeObserver=null;

    function escapeHtml(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
    function sanitizeClassToken(s){return String(s||'').toLowerCase().replace(/[^a-z0-9_-]/g,'');}
    function toRelativeTime(ts, now){
      let n = Number(ts);
      if(!isFinite(n) && typeof ts === 'string' && ts.trim()){
        n = Date.parse(ts.trim());
      }
      if(isFinite(n) && n < 2e10) {
        if(n>1e9 && n<2e10) n = n*1000;
      }
      if(!isFinite(n) || n<=0) return '?';
      const ref = typeof now === 'number' ? now : Date.now();
      let diff = ref - n;
      if(diff < 0) diff = 0;
      if(diff < 60000) return '<1m';
      if(diff < 3600000) return Math.floor(diff/60000)+'m';
      if(diff < 86400000) return Math.floor(diff/3600000)+'h';
      return Math.floor(diff/86400000)+'d';
    }
    function createRowElement(it, idx, now){
      const item=(it&&it.item)||null;
      const name=item&&(item.name||item.typeLine||item.baseType)||'Item';
      const amount=it.amount;
      const safeCur=sanitizeClassToken(it.currency);
      const currencyDisplay=it.currencyLabel;
      const time=toRelativeTime(it&&it.ts?it.ts:(it&&(it.time||it.listedAt||it.date||0)), now);
      const rarity=sanitizeClassToken(item?.rarityToken)||'normal';
      const hasPrice=amount!=null&&amount!==''&&!!currencyDisplay;

      const row=document.createElement('div');
      row.className=idx===state.selectedIndex?'history-row selected':'history-row';
      row.setAttribute('data-idx', String(idx));

      const header=document.createElement('div');
      header.className='row-header';

      const nameEl=document.createElement('div');
      nameEl.className=rarity?('item-name rarity-'+rarity):'item-name';
      nameEl.title=String(name);
      nameEl.textContent=String(name);
      header.appendChild(nameEl);

      if(hasPrice){
        const badge=document.createElement('span');
        badge.className=safeCur?('price-badge currency-'+safeCur):'price-badge';
        const amtEl=document.createElement('span');
        amtEl.className='amount';
        amtEl.textContent=String(amount);
        badge.appendChild(amtEl);
        badge.appendChild(document.createTextNode(currencyDisplay));
        header.appendChild(badge);
      }

      const meta=document.createElement('div');
      meta.className='row-meta';
      const timeEl=document.createElement('span');
      timeEl.textContent=time==='?'?'Unknown time':time+' ago';
      meta.appendChild(timeEl);

      row.appendChild(header);
      row.appendChild(meta);
      return row;
    }
    function computeScrollMetrics(list, total){
      const viewHeight=list.clientHeight>0?list.clientHeight:600;
      const rawHeight=total*rowHeight;
      const isScaled=rawHeight>MAX_SCROLL_HEIGHT;
      const spacerHeight=isScaled?MAX_SCROLL_HEIGHT:rawHeight;
      const scrollTop=Math.max(0, list.scrollTop||0);
      let virtualScrollTop=scrollTop;
      if(isScaled){
        const maxScroll=Math.max(1, spacerHeight-viewHeight);
        const ratio=Math.min(1, Math.max(0, scrollTop/maxScroll));
        virtualScrollTop=ratio*Math.max(0, rawHeight-viewHeight);
      }
      return {viewHeight, rawHeight, isScaled, spacerHeight, scrollTop, virtualScrollTop};
    }
    function positionWindow(metrics, startIdx){
      if(!windowEl)return;
      const offsetTop=metrics.isScaled
        ? (metrics.scrollTop-(metrics.virtualScrollTop-startIdx*rowHeight))
        : (startIdx*rowHeight);
      windowEl.style.transform='translateY('+offsetTop+'px)';
    }
    function updateWindow(forceRebuild){
      const list=document.getElementById('historyList');
      const total=state.items.length;
      if(!list||total===0||!spacerEl||!windowEl)return;

      const metrics=computeScrollMetrics(list, total);
      const visibleStart=Math.max(0, Math.floor(metrics.virtualScrollTop/rowHeight));
      const visibleEnd=Math.min(total, Math.ceil((metrics.virtualScrollTop+metrics.viewHeight)/rowHeight));

      if(!forceRebuild && renderedEnd>renderedStart){
        const needStart=Math.max(0, visibleStart-MIN_BUFFER);
        const needEnd=Math.min(total, visibleEnd+MIN_BUFFER);
        if(renderedStart<=needStart && renderedEnd>=needEnd){
          if(metrics.isScaled) positionWindow(metrics, renderedStart);
          return;
        }
      }

      const newStart=Math.max(0, visibleStart-OVERSCAN);
      const newEnd=Math.min(total, visibleEnd+OVERSCAN);
      const now=Date.now();

      if(forceRebuild || renderedEnd<=renderedStart || newEnd<=renderedStart || newStart>=renderedEnd){
        rowElements.clear();
        windowEl.textContent='';
        const frag=document.createDocumentFragment();
        for(let i=newStart;i<newEnd;i++){
          const el=createRowElement(state.items[i], i, now);
          rowElements.set(i, el);
          frag.appendChild(el);
        }
        windowEl.appendChild(frag);
      }else{
        for(let i=renderedStart;i<newStart;i++){
          const el=rowElements.get(i);
          if(el && el.parentNode===windowEl) windowEl.removeChild(el);
          rowElements.delete(i);
        }
        for(let i=newEnd;i<renderedEnd;i++){
          const el=rowElements.get(i);
          if(el && el.parentNode===windowEl) windowEl.removeChild(el);
          rowElements.delete(i);
        }
        if(newStart<renderedStart){
          const frag=document.createDocumentFragment();
          for(let i=newStart;i<renderedStart;i++){
            const el=createRowElement(state.items[i], i, now);
            rowElements.set(i, el);
            frag.appendChild(el);
          }
          windowEl.insertBefore(frag, windowEl.firstChild);
        }
        if(newEnd>renderedEnd){
          const frag=document.createDocumentFragment();
          for(let i=renderedEnd;i<newEnd;i++){
            const el=createRowElement(state.items[i], i, now);
            rowElements.set(i, el);
            frag.appendChild(el);
          }
          windowEl.appendChild(frag);
        }
      }

      renderedStart=newStart;
      renderedEnd=newEnd;
      positionWindow(metrics, newStart);

      if(!rowHeightMeasured && windowEl.firstElementChild){
        const first=windowEl.firstElementChild;
        const rect=first.getBoundingClientRect?first.getBoundingClientRect():null;
        const measured=(rect&&rect.height)||first.offsetHeight||0;
        if(measured>=20){
          rowHeightMeasured=true;
          if(Math.abs(measured-rowHeight)>0.5){
            rowHeight=measured;
            const nextMetrics=computeScrollMetrics(list, total);
            spacerEl.style.height=nextMetrics.spacerHeight+'px';
            positionWindow(nextMetrics, renderedStart);
            updateWindow(false);
          }
        }
      }
    }
    function scheduleWindowUpdate(){
      if(scrollRafId!==null)return;
      if(typeof window.requestAnimationFrame==='function'){
        scrollRafIsTimeout=false;
        scrollRafId=window.requestAnimationFrame(function(){
          scrollRafId=null;
          updateWindow(false);
        });
      }else{
        scrollRafIsTimeout=true;
        scrollRafId=setTimeout(function(){
          scrollRafId=null;
          updateWindow(false);
        }, 16);
      }
    }
    function selectIndex(idx){
      if(idx<0||idx>=state.items.length)return;
      const list=document.getElementById('historyList');
      const prev=state.selectedIndex;
      state.selectedIndex=idx;
      if(prev!==idx){
        if(prev>=0){
          const prevEl=rowElements.get(prev)||(list?list.querySelector('.history-row.selected'):null);
          if(prevEl) prevEl.classList.remove('selected');
        }
        const nextEl=rowElements.get(idx)||(list?list.querySelector('.history-row[data-idx="'+idx+'"]'):null);
        if(nextEl) nextEl.classList.add('selected');
      }
      showDetail(idx);
    }
    function render(){
      const list=document.getElementById('historyList');
      const info=document.getElementById('infoText');
      if(!list||!info)return;
      if(!state.items||state.items.length===0){
        rowElements.clear();
        renderedStart=0;
        renderedEnd=0;
        spacerEl=null;
        windowEl=null;
        list.scrollTop=0;
        list.innerHTML='<div style="padding:20px;text-align:center;color:#666;">No trade history</div>';
        info.textContent='0 trades';
        state.selectedIndex=-1;
        showDetail(-1);
        return;
      }
      info.textContent=state.items.length+(state.items.length===1?' trade':' trades');
      if(state.selectedIndex>=state.items.length){
        state.selectedIndex=-1;
      }
      showDetail(state.selectedIndex);

      if(!spacerEl||!windowEl||spacerEl.parentNode!==list){
        list.innerHTML='';
        spacerEl=document.createElement('div');
        spacerEl.className='virtual-spacer';
        windowEl=document.createElement('div');
        windowEl.className='virtual-window';
        spacerEl.appendChild(windowEl);
        list.appendChild(spacerEl);
      }
      const metrics=computeScrollMetrics(list, state.items.length);
      spacerEl.style.height=metrics.spacerHeight+'px';
      const maxScroll=Math.max(0, metrics.spacerHeight-metrics.viewHeight);
      if(list.scrollTop>maxScroll) list.scrollTop=maxScroll;
      updateWindow(true);
    }
    function showDetail(i){
      const d=document.getElementById('detailPanel');
      const c=document.getElementById('detailContent');
      if(!d||!c)return;
      if(i<0||i>=state.items.length){d.style.display='none';c.textContent='';return;}
      const it=state.items[i];
      const item=(it&&it.item)||{};
      const name=item.name||item.typeLine||item.baseType||'Item';
      const rarity=sanitizeClassToken(item?.rarityToken)||'normal';
      const rarityClass='rarity-'+rarity;
      let html="<div style='font-weight:600;font-size:12px;margin-bottom:6px;' class='"+rarityClass+"'>"+escapeHtml(name)+"</div>";
      const baseType=item.baseType||item.typeLine;
      if(baseType && baseType!==name) html+="<div style='color:#999;font-size:10px;margin-bottom:4px;'>"+escapeHtml(baseType)+"</div>";
      const ilvl=item.ilvl||item.itemLevel;
      if(ilvl) html+="<div style='font-size:10px;color:#888;'>Item Level: "+escapeHtml(ilvl)+"</div>";
      const modGroups=[
        {mods:item.corruptedMods,color:'#e07a7a'},
        {mods:item.enchantMods,color:'#b894ff'},
        {mods:item.implicitMods,color:'#88f'},
        {mods:item.fracturedMods,color:'#e6d5a8'},
        {mods:item.explicitMods,color:'#8af'},
        {mods:item.desecratedMods,color:'#7fd87f'},
        {mods:item.mutatedMods,color:'#d966a8'},
        {mods:item.craftedMods,color:'#9ecbff'},
        {mods:item.veiledMods,color:'#c2c2c2'},
        {mods:item.utilityMods,color:'#a8d8ff'},
        {mods:item.scourgeMods,color:'#db9494',label:'Scourge'},
        {mods:item.crucibleMods,color:'#f8c58b',label:'Crucible'},
        {mods:item.runeMods,color:'#c9d4ff'},
        {mods:item.bondedMods,color:'#d8b8ff',label:'Bonded'}
      ];
      let renderedAny=false;
      for(let g=0;g<modGroups.length;g++){
        const grp=modGroups[g];
        if(!Array.isArray(grp.mods)||!grp.mods.length)continue;
        const lines=grp.mods;
        renderedAny=true;
        const heading=grp.label?("<div style='font-size:9px;text-transform:uppercase;opacity:0.75;margin-bottom:2px;'>"+escapeHtml(grp.label)+"</div>"):'';
        html+="<div style='margin-top:6px;font-size:10px;color:"+grp.color+";'>"+heading+lines.map(function(m){return escapeHtml(m);}).join('<br>')+"</div>";
      }
      if(!renderedAny) html+="<div style='margin-top:6px;font-size:10px;color:#777;'>No modifiers</div>";
      c.innerHTML=html;
      d.style.display='block';
    }
    function updateRefreshButton(){
      if(refreshBtnTimer){clearTimeout(refreshBtnTimer);refreshBtnTimer=null;}
      const b=document.getElementById('refreshBtn');
      if(!b)return;
      const now=Date.now();
      if(now<state.nextRefreshAt){
        b.classList.add('disabled');
        const s=Math.ceil((state.nextRefreshAt-now)/1000);
        b.title='Refresh available in '+s+'s';
        refreshBtnTimer=setTimeout(updateRefreshButton,1000);
      }else{
        b.classList.remove('disabled');
        b.title='Refresh';
      }
    }
    const historyListEl=document.getElementById('historyList');
    if(historyListEl){
      historyListEl.addEventListener('click',function(e){
        const rawTarget=e.target;
        const target=rawTarget&&rawTarget.nodeType===3?rawTarget.parentElement:rawTarget;
        const row=target&&typeof target.closest==='function'?target.closest('.history-row'):null;
        if(!row||!historyListEl.contains(row))return;
        const idx=parseInt(row.getAttribute('data-idx')||'-1',10);
        if(!isFinite(idx)||idx<0||idx>=state.items.length)return;
        selectIndex(idx);
      });
      historyListEl.addEventListener('scroll',scheduleWindowUpdate,{passive:true});
      if(typeof ResizeObserver==='function'){
        resizeObserver=new ResizeObserver(scheduleWindowUpdate);
        resizeObserver.observe(historyListEl);
      }
    }
    window.addEventListener('resize',scheduleWindowUpdate);
    window.addEventListener('beforeunload',function(){
      if(refreshBtnTimer)clearTimeout(refreshBtnTimer);
      if(scrollRafId!==null){
        if(scrollRafIsTimeout)clearTimeout(scrollRafId);
        else if(typeof window.cancelAnimationFrame==='function')window.cancelAnimationFrame(scrollRafId);
      }
      if(resizeObserver)resizeObserver.disconnect();
    });
    document.getElementById('refreshBtn')?.addEventListener('click',()=>{const now=Date.now();if(now<state.nextRefreshAt)return;window.electronAPI?.refreshHistoryPopout?.();});
    if(window.electronAPI?.onUpdateHistoryPopout){
      window.electronAPI.onUpdateHistoryPopout((data)=>{
        if(!data||data.closed)return;
        state.items=Array.isArray(data.items)?data.items:[];
        state.lastRefreshAt=data.lastRefreshAt||Date.now();
        state.nextRefreshAt=data.nextRefreshAt||0;
        render();
        updateRefreshButton();
      });
    }else{console.error('electronAPI.onUpdateHistoryPopout missing');}
  </script></body></html>`;
}
