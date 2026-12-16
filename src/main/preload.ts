import { contextBridge, ipcRenderer } from 'electron';
import type { PriceQuery, PriceResult } from '../shared/historyPrices.js';

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electronAPI', {
    // Overlay controls
    hideOverlay: () => ipcRenderer.send('hide-overlay'),
    openSettings: () => ipcRenderer.send('open-settings'),
    openReleasesPage: () => ipcRenderer.send('open-releases-page'),
    openExternal: (url: string) => ipcRenderer.invoke('open-external', url),
    onItemData: (callback: (data: any) => void) => {
        ipcRenderer.on('item-data', (event, data) => callback(data));
    },
    onLiquidEmotionDetected: (callback: (name: string) => void) => {
        ipcRenderer.on('liquid-emotion-detected', (_event, name) => callback(name));
    },
    onSetActiveCategory: (callback: (category: string) => void) => {
        ipcRenderer.on('set-active-category', (event, category) => callback(category));
    },
    onSetActiveTab: (callback: (tab: string) => void) => {
        ipcRenderer.on('set-active-tab', (_event, tab) => callback(tab));
    },
    onModifiersLoaded: (callback: (categories: string[]) => void) => {
        ipcRenderer.on('modifiers-loaded', (_event, cats) => callback(cats));
    },
    onInvokeAction: (callback: (action: string) => void) => {
        ipcRenderer.on('invoke-action', (_event, action) => callback(action));
    },
    onClearFilters: (callback: () => void) => {
        ipcRenderer.on('clear-filters', () => callback());
    },
    
    // Modifier database
    getModifierData: (category: string) => ipcRenderer.invoke('get-modifier-data', category),
    searchModifiers: (query: string, category?: string) => ipcRenderer.invoke('search-modifiers', query, category),
    getAllCategories: () => ipcRenderer.invoke('get-all-categories'),
    getLiquidEmotions: () => ipcRenderer.invoke('get-liquid-emotions'),
    getAnnoints: () => ipcRenderer.invoke('get-annoints'),
    getEssences: () => ipcRenderer.invoke('get-essences'),
    getCatalysts: () => ipcRenderer.invoke('get-catalysts'),
    getAugments: () => ipcRenderer.invoke('get-augments'),
    getSocketables: () => ipcRenderer.invoke('get-socketables'), // Legacy alias
    getKeywords: () => ipcRenderer.invoke('get-keywords'),
    getGlossar: () => ipcRenderer.invoke('get-keywords'),
    getUniques: () => ipcRenderer.invoke('get-uniques'),
    getOmens: () => ipcRenderer.invoke('get-omens'),
    getCurrency: () => ipcRenderer.invoke('get-currency'),
    getKeystones: () => ipcRenderer.invoke('get-keystones'),
    getAscendancyPassives: () => ipcRenderer.invoke('get-ascendancy-passives'),
    getAtlasNodes: () => ipcRenderer.invoke('get-atlas-nodes'),
    getGems: () => ipcRenderer.invoke('get-gems'),
    getBases: () => ipcRenderer.invoke('get-bases'),
    // PoE1-specific data
    getPoe1Uniques: () => ipcRenderer.invoke('get-poe1-uniques'),
    getPoe1Bases: () => ipcRenderer.invoke('get-poe1-bases'),
    getPoe1Essences: () => ipcRenderer.invoke('get-poe1-essences'),
    getPoe1Embers: () => ipcRenderer.invoke('get-poe1-embers'),
    getPoe1Fossils: () => ipcRenderer.invoke('get-poe1-fossils'),
    getPoe1Currency: () => ipcRenderer.invoke('get-poe1-currency'),
    getPoe1Scarabs: () => ipcRenderer.invoke('get-poe1-scarabs'),
    getPoe1Horticrafting: () => ipcRenderer.invoke('get-poe1-horticrafting'),
    getPoe1Bestiary: () => ipcRenderer.invoke('get-poe1-bestiary'),
    getPoe1Runegrafts: () => ipcRenderer.invoke('get-poe1-runegrafts'),
    getPoe1DivinationCards: () => ipcRenderer.invoke('get-poe1-divination-cards'),
    getPoe1Anointments: () => ipcRenderer.invoke('get-poe1-anointments'),
    getPoe1Tattoos: () => ipcRenderer.invoke('get-poe1-tattoos'),
    getPoe1Gems: () => ipcRenderer.invoke('get-poe1-gems'),
    getPoe1GemDetail: (gemSlug: string) => ipcRenderer.invoke('get-poe1-gem-detail', gemSlug),
    getPoe1AscendancyNotables: () => ipcRenderer.invoke('get-poe1-ascendancy-notables'),
    getPoe1Keepers: () => ipcRenderer.invoke('get-poe1-keepers'),
    // Diagnostics
    getImageLog: () => ipcRenderer.invoke('debug-get-image-log'),
    cacheImage: (url: string) => ipcRenderer.invoke('cache-image', url),
    getCachedImage: (url: string) => ipcRenderer.invoke('get-cached-image', url),
    resolveImage: (url: string) => ipcRenderer.invoke('resolve-image', url),
    resolveImageByName: (name: string) => ipcRenderer.invoke('resolve-image-by-name', name),
    getBundledImagePath: (localPath: string) => ipcRenderer.invoke('get-bundled-image-path', localPath),
    // Data updates
    getDataDir: () => ipcRenderer.invoke('get-data-dir'),
    setDataDir: (dir: string) => ipcRenderer.invoke('set-data-dir', dir),
    reloadData: () => ipcRenderer.invoke('reload-data'),
    openDataDir: () => ipcRenderer.invoke('open-data-dir'),
    checkUpdates: () => ipcRenderer.invoke('check-updates'),
    // Uniques auto-open
    onShowUniqueItem: (callback: (data: { name: string; baseType: string }) => void) => {
        ipcRenderer.on('show-unique-item', (_event, data) => callback(data));
    },
    onShowPoe1UniqueItem: (callback: (data: { name: string; baseType: string }) => void) => {
        ipcRenderer.on('show-poe1-unique-item', (_event, data) => callback(data));
    },
    onShowPoe1GemDetail: (callback: (data: { gemName: string }) => void) => {
        ipcRenderer.on('show-poe1-gem-detail', (_event, data) => callback(data));
    },
    
    // Notify main process that overlay is ready
    overlayReady: () => ipcRenderer.send('overlay-ready'),
    setPinned: (pinned: boolean) => ipcRenderer.send('set-pinned', pinned),
    onPinnedChanged: (callback: (pinned: boolean) => void) => ipcRenderer.on('pinned-changed', (_e, state) => callback(state)),
    resizeOverlayHeight: (height: number) => ipcRenderer.send('resize-overlay-height', height),
        onOverlayVersionMode: (callback: (mode: string) => void) => {
            ipcRenderer.on('overlay-version-mode', (_event, mode) => callback(mode));
        },
    
    // PoE session & history
    poeGetSession: () => ipcRenderer.invoke('poe-get-session'),
    poeLogin: () => ipcRenderer.invoke('poe-login'),
    poeFetchHistory: (league: string) => ipcRenderer.invoke('poe-fetch-history', league),
    poeGetSavedRateLimitHeaders: () => ipcRenderer.invoke('poe-get-saved-rate-limit-headers'),
    // Fallback scraping removed
    poeOpenHistoryWindow: () => ipcRenderer.invoke('poe-open-history-window'),
    // Fallback scraping removed

    // Merchant history league preferences
    historyGetLeaguePreference: () => ipcRenderer.invoke('history-get-league'),
    historySetLeaguePreference: (payload: { league: string; source: 'auto' | 'manual' }) => ipcRenderer.invoke('history-set-league', payload),
    onHistoryLeagueChanged: (callback: (data: { league: string; source: 'auto' | 'manual' }) => void) => {
        ipcRenderer.on('history-league-changed', (_event, data) => callback(data));
    },

    onMerchantHistoryConfigChanged: (callback: (data: { autoFetch: boolean; interval: number }) => void) => {
        ipcRenderer.on('merchant-history-config-changed', (_event, data) => callback(data));
    },

    // Local merchant history store (per-league)
    onHistoryPricesVisible: (callback: () => void) => ipcRenderer.on('history-prices-visible', () => callback()),
    historyHourlyPrices: (league: string, query: PriceQuery, online: boolean): Promise<PriceResult> =>
        ipcRenderer.invoke('history-hourly-prices', league, query, online),
    historyLoad: (league?: string) => ipcRenderer.invoke('history-load', league),
    historySave: (store: any, league?: string) => ipcRenderer.invoke('history-save', store, league),
    // Mod section popouts
    openModPopout: (payload: any) => ipcRenderer.invoke('open-mod-popout', payload),
    // History popout
    openHistoryPopout: (payload: any) => ipcRenderer.invoke('open-history-popout', payload),
    refreshHistoryPopout: () => ipcRenderer.invoke('refresh-history-popout'),
    sendHistoryToPopout: (payload: any) => ipcRenderer.invoke('send-history-to-popout', payload),
    onUpdateHistoryPopout: (callback: (data: any) => void) => {
        ipcRenderer.on('update-history-popout', (_event, data) => callback(data));
    },
    onRequestHistoryPopoutRefresh: (callback: () => void) => {
        ipcRenderer.on('request-history-popout-refresh', () => callback());
    },
    
    // History cleanup
    onHistoryCleaned: (callback: (result: any) => void) => {
        ipcRenderer.on('history-cleaned', (_event, result) => callback(result));
    },
    cleanupMerchantHistoryAuto: () => ipcRenderer.invoke('cleanup-merchant-history-auto'),
    
    // Settings
    getSetting: (key: string) => ipcRenderer.invoke('get-setting', key),
    setSetting: (key: string, value: any) => ipcRenderer.invoke('set-setting', key, value),
    getMyModsEnabled: () => ipcRenderer.invoke('get-my-mods-enabled'),
    onMyModsEnabledChanged: (callback: (enabled: boolean) => void) => {
        ipcRenderer.on('my-mods-enabled-changed', (_event, enabled) => callback(enabled));
    },
    
    // Leveling window
    toggleLevelingWindow: () => ipcRenderer.invoke('toggle-leveling-window'),
    
    // Feature configuration
    getEnabledFeatures: () => ipcRenderer.invoke('get-enabled-features'),
    saveFeatureConfig: (config: any) => ipcRenderer.send('save-feature-config', config),
    closeFeatureSplash: () => ipcRenderer.send('feature-splash-close'),
    
    // Font size
    onFontSizeChanged: (callback: (size: number) => void) => {
        ipcRenderer.on('font-size-changed', (_event, size) => callback(size));
    },
    getFontSize: () => ipcRenderer.invoke('get-font-size'),
    
    // Remove listeners
    removeAllListeners: (channel: string) => ipcRenderer.removeAllListeners(channel)
});

// Expose a lightweight helper for immediate (no-IPC) path construction to bundled images.
try {
    const path = require('path');
    // Prefer resourcesPath (packaged). Fallback to directory of preload (dev) without using process.cwd (sandbox-safe).
    const resPath = (process as any).resourcesPath || path.join(__dirname, '..', '..');
    const root = path.join(resPath, 'bundled-images');
    contextBridge.exposeInMainWorld('bundledImages', {
        root: root.replace(/\\/g,'/'),
        toFileUrl: (rel: string) => 'local-image:///' + rel.replace(/\\/g, '/')
    });
} catch (e) {
    console.warn('[preload] failed to expose bundledImages helper', e);
}