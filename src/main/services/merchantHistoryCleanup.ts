/**
 * Merchant History Cleanup Service
 * 
 * Provides utilities to clean up corrupted/incomplete merchant history entries
 * that may have been stored when GGG's API returned item: null
 */

import * as fs from 'fs';
import * as path from 'path';
import { shell } from 'electron';

export interface HistoryEntry {
  item_id?: string;
  itemId?: string;
  time?: number | string;
  listedAt?: number | string;
  date?: number | string;
  price?: { amount?: number; currency?: string };
  amount?: number;
  currency?: string;
  item?: any;
  data?: { item?: any };
  note?: string;
  ts?: number;
}

export interface HistoryStore {
  entries: HistoryEntry[];
  totals?: Record<string, number>;
  lastSync?: number;
  lastFetchAt?: number;
  league?: string;
}

export interface CleanupResult {
  success: boolean;
  backupPath?: string;
  removedCount: number;
  mergedCount: number;
  totalBefore: number;
  totalAfter: number;
  error?: string;
}

export class MerchantHistoryCleanupService {
  /**
   * Check if an entry has valid item data
   */
  private static isValidEntry(entry: HistoryEntry): boolean {
    const item = entry.item || (entry.data && entry.data.item);
    
    // Null or undefined item
    if (!item || item === null) return false;
    
    // Object with no meaningful data (no name, typeLine, or baseType)
    if (typeof item === 'object' && !item.name && !item.typeLine && !item.baseType) {
      return false;
    }
    
    return true;
  }

  /**
   * Create a timestamped backup of the history file
   */
  private static async createBackup(historyFile: string): Promise<string> {
    const timestamp = new Date().toISOString().replace(/:/g, '-').replace(/\..+/, '');
    const backupFile = historyFile.replace(/\.json$/, `-backup-${timestamp}.json`);
    
    // Copy the file
    fs.copyFileSync(historyFile, backupFile);
    console.log(`[HistoryCleanup] Created backup: ${backupFile}`);
    
    return backupFile;
  }

  /**
   * Helper: Generate unique key using item_id + time (same as historyFetch.ts)
   */
  private static getEntryKey(entry: HistoryEntry): string | undefined {
    const id = entry.item_id || entry.itemId || entry.item?.id || entry.data?.item?.id;
    const time = entry.time || entry.ts;
    return id && time ? `${id}##${time}` : undefined;
  }

  /**
   * Clean up merchant history using smart deduplication:
   * - Find duplicate entries (same item_id + time)
   * - Keep complete version, remove incomplete version
   * - If both incomplete or both complete, keep first occurrence
   * 
   * @param configDir - Directory containing merchant history files
   * @param league - League name (optional, will clean all if not specified)
   * @param dryRun - If true, only report what would be changed without actually changing
   * @returns Cleanup result with statistics
   */
  static async cleanupHistory(
    configDir: string,
    league?: string,
    dryRun: boolean = false
  ): Promise<CleanupResult> {
    try {
      // Determine history file path
      const historyFileName = league 
        ? `merchant-history-${league}.json`
        : 'merchant-history.json';
      const historyFile = path.join(configDir, historyFileName);

      // Check if file exists
      if (!fs.existsSync(historyFile)) {
        return {
          success: false,
          removedCount: 0,
          mergedCount: 0,
          totalBefore: 0,
          totalAfter: 0,
          error: 'History file not found'
        };
      }

      // Read current history
      const fileContent = fs.readFileSync(historyFile, 'utf8');
      const store: HistoryStore = JSON.parse(fileContent);

      if (!store.entries || store.entries.length === 0) {
        return {
          success: true,
          removedCount: 0,
          mergedCount: 0,
          totalBefore: 0,
          totalAfter: 0
        };
      }

      const totalBefore = store.entries.length;

      // A missing ID or time is not evidence of a duplicate. Keep those sales in place.
      const positions = new Map<string, number>();
      const deduplicated: HistoryEntry[] = [];
      const merged = new Set<number>();
      for (const entry of store.entries) {
        const key = this.getEntryKey(entry);
        const index = key ? positions.get(key) : undefined;
        if (index === undefined) {
          if (key) positions.set(key, deduplicated.length);
          deduplicated.push(entry);
          continue;
        }
        if (!this.isValidEntry(deduplicated[index]) && this.isValidEntry(entry)) {
          deduplicated[index] = entry;
        }
        if (this.isValidEntry(deduplicated[index])) merged.add(index);
      }
      const mergedCount = merged.size;
      const totalAfter = deduplicated.length;
      const removedCount = totalBefore - totalAfter;

      // If nothing changed, return early
      if (removedCount === 0) {
        console.log(`[HistoryCleanup] No duplicates found in ${historyFileName}`);
        return {
          success: true,
          removedCount: 0,
          mergedCount: 0,
          totalBefore,
          totalAfter: totalBefore
        };
      }

      // If dry run, don't modify the file
      if (dryRun) {
        console.log(`[HistoryCleanup] DRY RUN: Would merge ${mergedCount} duplicates, remove ${removedCount} entries from ${historyFileName}`);
        return {
          success: true,
          removedCount,
          mergedCount,
          totalBefore,
          totalAfter
        };
      }

      // Create backup before modifying
      const backupPath = await this.createBackup(historyFile);

      // Update store with deduplicated entries
      store.entries = deduplicated;

      // Recalculate totals from scratch
      const totals: Record<string, number> = {};
      for (const entry of deduplicated) {
        const price = entry.price || (entry.amount ? { amount: entry.amount, currency: entry.currency } : undefined);
        if (price && price.currency && price.amount) {
          const key = price.currency.toLowerCase();
          totals[key] = (totals[key] || 0) + price.amount;
        }
      }
      store.totals = totals;

      // Update lastSync timestamp
      store.lastSync = Date.now();

      // Write cleaned data back to file
      fs.writeFileSync(historyFile, JSON.stringify(store, null, 2), 'utf8');

      console.log(`[HistoryCleanup] Merged ${mergedCount} duplicates, removed ${removedCount} entries from ${historyFileName}`);
      console.log(`[HistoryCleanup] Backup saved to: ${backupPath}`);

      return {
        success: true,
        backupPath,
        removedCount,
        mergedCount,
        totalBefore,
        totalAfter
      };
    } catch (error) {
      console.error('[HistoryCleanup] Failed to cleanup history:', error);
      return {
        success: false,
        removedCount: 0,
        mergedCount: 0,
        totalBefore: 0,
        totalAfter: 0,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }

  /**
   * Scan history to count invalid entries (without modifying)
   */
  static async scanHistory(configDir: string, league?: string): Promise<{
    totalEntries: number;
    invalidEntries: number;
    validEntries: number;
  }> {
    try {
      const historyFileName = league 
        ? `merchant-history-${league}.json`
        : 'merchant-history.json';
      const historyFile = path.join(configDir, historyFileName);

      if (!fs.existsSync(historyFile)) {
        return { totalEntries: 0, invalidEntries: 0, validEntries: 0 };
      }

      const fileContent = fs.readFileSync(historyFile, 'utf8');
      const store: HistoryStore = JSON.parse(fileContent);

      if (!store.entries || store.entries.length === 0) {
        return { totalEntries: 0, invalidEntries: 0, validEntries: 0 };
      }

      const totalEntries = store.entries.length;
      const validEntries = store.entries.filter(entry => this.isValidEntry(entry)).length;
      const invalidEntries = totalEntries - validEntries;

      return { totalEntries, invalidEntries, validEntries };
    } catch (error) {
      console.error('[HistoryCleanup] Failed to scan history:', error);
      return { totalEntries: 0, invalidEntries: 0, validEntries: 0 };
    }
  }

  /**
   * Find all merchant history files in the config directory
   */
  private static findAllHistoryFiles(configDir: string): string[] {
    if (!fs.existsSync(configDir)) return [];
    return fs.readdirSync(configDir)
      .filter(file => /^merchant-history-poe[12]-.+\.json$/.test(file) && !file.includes('-backup-'))
      .map(file => path.join(configDir, file));
  }

  /**
   * Preview or clean all league files using identical matching rules.
   */
  static async cleanupAllLeagues(configDir: string, dryRun = false): Promise<{
    success: boolean;
    results: Array<{ file: string; result: CleanupResult }>;
    totalRemoved: number;
    totalMerged: number;
    error?: string;
  }> {
    try {
      const historyFiles = this.findAllHistoryFiles(configDir);

      const results: Array<{ file: string; result: CleanupResult }> = [];
      let totalRemoved = 0;
      let totalMerged = 0;
      let failed = false;

      for (const historyFile of historyFiles) {
        const fileName = path.basename(historyFile);
        
        // Extract league name from filename
        const leagueMatch = fileName.match(/^merchant-history-(.+)\.json$/);
        const league = leagueMatch ? leagueMatch[1] : undefined;
        
        console.log(`[HistoryCleanup] Processing ${fileName}...`);

        // Use the main cleanupHistory function
        const result = await this.cleanupHistory(configDir, league, dryRun);
        if (!result.success) failed = true;
        
        if (result.removedCount > 0 || result.mergedCount > 0) {
          results.push({ file: fileName, result });
          totalRemoved += result.removedCount;
          totalMerged += result.mergedCount;
        }
      }

      return {
        success: !failed,
        results,
        totalRemoved,
        totalMerged
      };
    } catch (error) {
      console.error('[HistoryCleanup] Failed to cleanup all leagues:', error);
      return {
        success: false,
        results: [],
        totalRemoved: 0,
        totalMerged: 0,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }

  /**
   * Open the backups folder in file explorer
   */
  static openBackupsFolder(configDir: string): void {
    try {
      shell.openPath(configDir);
    } catch (error) {
      console.error('[HistoryCleanup] Failed to open backups folder:', error);
    }
  }
}
