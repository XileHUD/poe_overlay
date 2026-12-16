import { canonicalTs, historyState } from './historyData';
import { toRelativeTime } from './historyList';
import { itemLabel, formatCurrencyLabel } from './historyFormat';
import { escapeHtml } from '../utils';

type RenderDetail = (idx: number) => void;
const BUFFER_ROWS = 5;
let active: HistoryList | undefined;

// Mount listeners once on the list, not on individual rows. Explicit updates
// replace the visible rows. Scrolling keeps rows that are still in view.
class HistoryList {
  private readonly spacer = document.createElement('div');
  private readonly rows = document.createElement('div');
  private readonly events = new AbortController();
  // Use one stable measurement for every row, including after a font change.
  // Measuring a newly inserted row can read its height before text scaling.
  private readonly sizer = document.createElement('div');
  private readonly resize = new ResizeObserver(() => {
    this.measure();
    this.schedule();
  });
  private frame = 0;
  private snap = 0;
  private first = 0;
  private end = 0;
  private rowHeight = 48;

  constructor(readonly list: HTMLElement, public renderDetail: RenderDetail) {
    this.spacer.style.cssText = 'position:relative;overflow:hidden';
    this.rows.style.cssText = 'position:absolute;left:0;right:0';
    this.sizer.style.cssText = 'position:absolute;visibility:hidden;height:max(38px, calc(17px + 1.45em))';
    this.spacer.append(this.sizer, this.rows);
    const { signal } = this.events;
    list.addEventListener('click', event => {
      if (!(event.target instanceof Element)) return;
      const row = event.target.closest<HTMLElement>('.history-row[data-idx]');
      if (!row) return;
      const index = Number(row.dataset.idx);
      if (event.target.closest('[data-toggle-group]')) {
        event.stopPropagation();
        (window as any).__historyModule?.toggleGroupExpand(index);
      } else {
        this.select(index);
      }
    }, { signal });

    list.addEventListener('keydown', event => {
      const key = event.key || event.code;
      if (key !== 'ArrowUp' && key !== 'ArrowDown') return;
      event.preventDefault();
      const index = historyState.selectedIndex + (key === 'ArrowDown' ? 1 : -1);
      if (index < 0 || index >= historyState.displayItems.length) return;
      const top = index * this.rowHeight;
      if (top < list.scrollTop) list.scrollTop = top;
      else if (top + this.rowHeight > list.scrollTop + list.clientHeight) {
        list.scrollTop = top + this.rowHeight - list.clientHeight;
      }
      this.paint();
      this.select(index);
    }, { signal });

    list.addEventListener('scroll', () => {
      this.schedule();
      clearTimeout(this.snap);
      this.snap = window.setTimeout(() => {
        if (!this.spacer.isConnected || list.scrollTop + list.clientHeight >= list.scrollHeight - 1) return;
        const top = Math.round(list.scrollTop / this.rowHeight) * this.rowHeight;
        if (Math.abs(top - list.scrollTop) > 2) list.scrollTo({ top, behavior: 'smooth' });
      }, 150);
    }, { passive: true, signal });
    this.resize.observe(list);
    this.resize.observe(this.sizer);
  }

  destroy(): void {
    this.events.abort();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.snap);
    this.resize.disconnect();
  }

  update(): void {
    clearTimeout(this.snap);
    if (this.spacer.parentElement !== this.list) this.list.replaceChildren(this.spacer);
    this.measure();
    const totalHeight = historyState.displayItems.length * this.rowHeight;
    this.spacer.style.height = totalHeight + 'px';
    const maxScroll = Math.max(0, totalHeight - this.list.clientHeight);
    if (this.list.scrollTop > maxScroll) this.list.scrollTop = maxScroll;
    this.first = this.end = 0;
    this.paint();
  }

  private measure(): void {
    const height = this.sizer.offsetHeight;
    if (!height || (height === this.rowHeight && this.rows.style.getPropertyValue('--sale-height'))) return;
    const top = this.list.scrollTop;
    const atEnd = top > 0 && top >= this.list.scrollHeight - this.list.clientHeight - 1;
    const position = top / this.rowHeight;
    this.rowHeight = height;
    this.rows.style.setProperty('--sale-height', height + 'px');
    this.rows.style.top = this.first * height + 'px';
    this.spacer.style.height = historyState.displayItems.length * height + 'px';
    if (top > 0) this.list.scrollTop = atEnd ? this.list.scrollHeight : position * height;
  }

  private select(index: number): void {
    const item = historyState.displayItems[index];
    if (!item) return;
    historyState.selectedIndex = index;
    historyState.selectedOriginalIndex = item.originalIndices[0];
    this.rows.querySelector('.selected')?.classList.remove('selected');
    this.rows.children[index - this.first]?.classList.add('selected');
    this.renderDetail(historyState.selectedOriginalIndex);
  }

  private schedule(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.paint();
    });
  }

  private markup(from: number, to: number): string {
    let result = '';
    for (let i = from; i < to; i++) result += renderHistoryRow(historyState.displayItems[i], i);
    return result;
  }

  private paint(): void {
    if (!this.spacer.isConnected || !this.list.clientHeight) return;
    const count = historyState.displayItems.length;
    const top = this.list.scrollTop;
    const start = Math.min(count, Math.max(0, Math.floor(top / this.rowHeight) - BUFFER_ROWS));
    const end = Math.min(count, Math.ceil((top + this.list.clientHeight) / this.rowHeight) + BUFFER_ROWS);
    if (start === this.first && end === this.end) return;

    if (start >= this.end || end <= this.first) {
      this.rows.innerHTML = this.markup(start, end);
    } else {
      for (let i = this.first; i < start; i++) this.rows.firstElementChild!.remove();
      for (let i = this.end; i > end; i--) this.rows.lastElementChild!.remove();
      if (start < this.first) this.rows.insertAdjacentHTML('afterbegin', this.markup(start, this.first));
      if (end > this.end) this.rows.insertAdjacentHTML('beforeend', this.markup(this.end, end));
    }
    this.rows.style.top = start * this.rowHeight + 'px';
    this.first = start;
    this.end = end;
  }
}

export function resetVirtualHistoryList(): void {
  active?.destroy();
  active = undefined;
}

export function renderVirtualHistoryList(renderDetail: RenderDetail): void {
  const list = document.getElementById('historyList');
  if (!list || !historyState.displayItems.length) return;
  if (active?.list !== list) {
    resetVirtualHistoryList();
    active = new HistoryList(list, renderDetail);
  }
  active.renderDetail = renderDetail;
  active.update();
}

function renderHistoryRow(displayItem: any, idx: number): string {
  // Extract entry and count from display item
  const it = displayItem.entry || displayItem;
  const count = displayItem.count || 1;
  const isGrouped = displayItem.isGrouped || false;
  const isExpanded = displayItem.isExpanded || false;
  const isSubItem = displayItem.isSubItem || false;
  const totalPrice = displayItem.totalPrice || 0;
  const currency = displayItem.currency || "";

  const rel = toRelativeTime(canonicalTs(it));
  const time = rel || (it?.timeText || "");

  // For individual items, show individual price
  let amountDisplay: string;
  let hasPrice: boolean;

  if (isGrouped && !isSubItem) {
    // Grouped item - show total price
    hasPrice = Number.isFinite(totalPrice) && totalPrice > 0 && !!currency;
    amountDisplay = hasPrice ? String(Math.round(totalPrice * 100) / 100) : "?";
  } else {
    // Individual item - show individual price
    const amountRaw = it?.price?.amount ?? it?.amount;
    const numericAmount = amountRaw !== '' && amountRaw != null
      ? (typeof amountRaw === 'number' ? amountRaw : Number(amountRaw))
      : NaN;
    hasPrice = Number.isFinite(numericAmount) && numericAmount > 0 && !!currency;
    amountDisplay = hasPrice ? String(numericAmount) : "?";
  }

  const curClass = hasPrice ? `currency-${currency}` : "";
  const currencyDisplay = formatCurrencyLabel(currency);
  const item = it?.item || it?.data?.item;
  const rawName = itemLabel(item) || "Item";

  // Add count prefix if grouped, indent if sub-item
  let name = rawName;
  let namePrefix = "";

  if (isSubItem) {
    namePrefix = `<span style="color:var(--text-muted); margin-right:4px;">└</span>`;
  } else if (isGrouped) {
    name = `${count}× ${rawName}`;
  }

  // Expand/collapse icon for grouped items
  let expandIcon = "";
  if (isGrouped && !isSubItem) {
    const icon = isExpanded ? "▼" : "▶";
    expandIcon = `<span class="group-expand-icon" data-toggle-group="${idx}" style="cursor:pointer; margin-right:4px; user-select:none; color:var(--text-muted);">${icon}</span>`;
  }

  const indexLabel = idx + 1;
  const isSelected = idx === historyState.selectedIndex;
  const rowClasses = `history-row${isSelected ? ' selected' : ''}${isGrouped && !isSubItem ? ' grouped' : ''}${isSubItem ? ' sub-item' : ''}`;

  return `<div data-idx="${idx}" class="${rowClasses}" style="height:var(--sale-height);box-sizing:border-box;padding:8px; ${isSubItem ? 'padding-left:24px;' : ''} border-bottom:1px solid var(--border-color); cursor:pointer;">
    <div style="display:flex; justify-content:space-between; gap:6px; align-items:center;">
      <div style="display:flex; align-items:center; gap:8px; min-width:0; overflow:hidden;">
        <span class="history-row-index" aria-hidden="true">${indexLabel}</span>
        ${expandIcon}
        ${namePrefix}<div class="history-row-title" title="${escapeHtml(rawName)}">${escapeHtml(name)}</div>
      </div>
      <div style="display:flex; align-items:center; gap:8px; flex-shrink:0; white-space:nowrap;">
        ${hasPrice ? `<span class="price-badge ${escapeHtml(curClass)}" style="white-space:nowrap;"><span class="amount">${amountDisplay}</span>${escapeHtml(currencyDisplay)}</span>` : ''}
        <div style="color:var(--text-muted); font-size:11px; white-space:nowrap;">${escapeHtml(time)}</div>
      </div>
    </div>
    <div style="color:var(--text-secondary);"></div>
  </div>`;
}
