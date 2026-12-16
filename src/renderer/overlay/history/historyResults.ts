import { historyState } from './historyData';
import { applyFilters, applySort, renderHistoryActiveFilters } from './historyFilters';
import { groupHistoryEntries, expandGroupsForDisplay } from './historyGrouping';
import { renderHistoryTotals } from './historyTotals';
import { drawHistoryChart, recomputeChartSeriesFromStore } from './historyChart';
import { historyVisible } from './historyView';
import { sendHistoryToPopout } from './historyPopout';

type RenderDetail = (index: number) => void;

// Keep the list, selection, detail and totals on the same snapshot of the store.
// Background refreshes update the model without building DOM for a hidden tab.
export function refreshResults(
  renderList: (renderDetail: RenderDetail) => void,
  renderDetail: RenderDetail,
  selectedRow = 0,
  preserveSelection = false
): void {
  const state = historyState;
  const previousEntry = preserveSelection
    ? (state.displayItems[state.selectedIndex]?.entry ?? state.items[state.selectedOriginalIndex])
    : undefined;
  const newestFirst = state.store.entries.slice().reverse();
  state.items = applySort(applyFilters(newestFirst, state.filters), state.sort);
  state.groupedItems = groupHistoryEntries(state.items);
  state.displayItems = expandGroupsForDisplay(state.groupedItems);

  let nextRow = selectedRow;
  if (previousEntry) {
    const matched = state.displayItems.findIndex(
      row => row?.entry === previousEntry || (Array.isArray(row?.entries) && row.entries.includes(previousEntry))
    );
    if (matched !== -1) nextRow = matched;
  }
  state.selectedIndex = Math.max(0, Math.min(nextRow, state.displayItems.length - 1));
  state.selectedOriginalIndex = state.displayItems[state.selectedIndex]?.originalIndices[0] ?? 0;

  void sendHistoryToPopout(state);
  if (!historyVisible()) return;
  renderList(renderDetail);
  renderDetail(state.selectedOriginalIndex);
  renderHistoryActiveFilters(state, historyVisible, () => {
    document.getElementById('historyList')?.scrollTo(0, 0);
    refreshResults(renderList, renderDetail);
  });
  renderHistoryTotals(state.store, historyVisible, () => {
    recomputeChartSeriesFromStore();
    drawHistoryChart();
  }, { entries: state.items });
}
