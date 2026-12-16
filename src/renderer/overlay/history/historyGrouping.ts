import { canonicalTs, type HistoryEntryRaw } from './historyData';
import { itemLabel } from './historyFormat';
import { normalizeCurrency } from '../utils';

const GROUPING_TIME_WINDOW = 60 * 60 * 1000;

export interface GroupedHistoryEntry {
  /** Original entry or first entry in group */
  entry: HistoryEntryRaw;
  /** Number of items in this group (1 if not grouped) */
  count: number;
  /** All original indices that belong to this group */
  originalIndices: number[];
  /** All entries in this group (for calculating totals and expansion) */
  entries: HistoryEntryRaw[];
  /** Is this a grouped entry? */
  isGrouped: boolean;
  /** Is this group currently expanded? */
  isExpanded: boolean;
  /** Total price for all items in group */
  totalPrice: number;
  /** Currency for the group */
  currency: string;
}

/**
 * Match each sale to the first group of its name and currency whose first
 * sale is within one hour. This also works for lists sorted by price.
 */
export function groupHistoryEntries(entries: HistoryEntryRaw[]): GroupedHistoryEntry[] {
  const groups: GroupedHistoryEntry[] = [];
  const index = new Map<string, Map<number, { time: number; group: GroupedHistoryEntry }>>();

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const item = entry.item ?? entry.data?.item;
    const name = itemLabel(item) || 'Item';
    const currency = normalizeCurrency(entry.price?.currency ?? entry.currency ?? '');
    const key = `${name}|${currency}`;
    const time = canonicalTs(entry);

    let group: GroupedHistoryEntry | undefined;
    if (time > 0) {
      const hour = Math.floor(time / GROUPING_TIME_WINDOW);
      let byHour = index.get(key);
      if (!byHour) {
        byHour = new Map();
        index.set(key, byHour);
      }

      // Two anchors in one hour would have grouped together. Only the current
      // and adjacent hours can match. Preserve input order if two qualify.
      for (let offset = -1; offset <= 1; offset++) {
        const anchor = byHour.get(hour + offset);
        if (anchor && Math.abs(anchor.time - time) <= GROUPING_TIME_WINDOW &&
            (!group || anchor.group.originalIndices[0] < group.originalIndices[0])) {
          group = anchor.group;
        }
      }

      if (!group) {
        group = { entry, count: 0, originalIndices: [], entries: [], isGrouped: false,
          isExpanded: false, totalPrice: 0, currency };
        groups.push(group);
        byHour.set(hour, { time, group });
      }
    } else {
      group = { entry, count: 0, originalIndices: [], entries: [], isGrouped: false,
        isExpanded: false, totalPrice: 0, currency };
      groups.push(group);
    }
    group.originalIndices.push(i);
    group.entries.push(entry);
    group.count++;
    group.isGrouped = group.count > 1;
    const amount = Number(entry.price?.amount ?? entry.amount);
    if (Number.isFinite(amount)) group.totalPrice += amount;
  }
  return groups;
}

/**
 * Toggle expansion state of a grouped entry
 * Returns new array with updated expansion state
 */
export function toggleGroupExpansion(
  groupedEntries: GroupedHistoryEntry[],
  groupIndex: number
): GroupedHistoryEntry[] {
  const newGroups = [...groupedEntries];
  if (groupIndex >= 0 && groupIndex < newGroups.length) {
    newGroups[groupIndex] = {
      ...newGroups[groupIndex],
      isExpanded: !newGroups[groupIndex].isExpanded
    };
  }
  return newGroups;
}

/**
 * Expand grouped entries into flat list for display
 * If a group is expanded, show parent row followed by individual items
 */
export function expandGroupsForDisplay(groupedEntries: GroupedHistoryEntry[]): any[] {
  const result: any[] = [];
  
  for (let i = 0; i < groupedEntries.length; i++) {
    const group = groupedEntries[i];
    
    // Always show the parent group row
    result.push({
      ...group,
      parentGroupIndex: i,
      isSubItem: false,
    });
    
    // If expanded and grouped, also show individual items
    if (group.isExpanded && group.isGrouped) {
      group.entries.forEach((entry, subIndex) => {
        result.push({
          entry,
          count: 1,
          originalIndices: [group.originalIndices[subIndex]],
          entries: [entry],
          isGrouped: false,
          isExpanded: false,
          totalPrice: 0,
          currency: group.currency,
          parentGroupIndex: i,
          subIndex,
          isSubItem: true,
        });
      });
    }
  }
  
  return result;
}
