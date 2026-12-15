import { POE2_ESSENCES, POE2_CORRUPTIONS, POE2_AUGMENTS } from '../shared/poe2Domains.js';
import * as path from 'path';
import { promises as fsp } from 'fs';
import { getVirtualCategories, type OverlayGameVersion } from './config/modifierVersionConfig.js';
import { JsonCache } from './utils/jsonCache.js';

export interface ModifierData {
    domain: string;
    side: string;
    family_name: string;
    section_name: string;
    mods: Array<{
        category?: string;
        text_html: string;
        text_plain: string;
        tier?: number;
        weight: number;
        weight_pct: number;
        ilvl?: number;
        tags: string[];
        modal_id?: string;
        family_name?: string;
        tiers?: Array<{
            tier_name: string;
            tier_level: number;
            text_html: string;
            text_plain: string;
            weight: number;
            weight_pct: number;
        }>;
    }>;
}

interface LoadOptions {
    force?: boolean;
}

const POE1_DIRECT_VIRTUAL_FILES: Record<string, string> = {
    SHAPER: 'Influence_Shaper',
    ELDER: 'Influence_Elder',
    CRUSADER: 'Influence_Crusader',
    REDEEMER: 'Influence_Redeemer',
    HUNTER: 'Influence_Hunter',
    WARLORD: 'Influence_Warlord',
    ELDRITCH_EATER: 'Eldritch_Eater',
    ELDRITCH_SEARING: 'Eldritch_Searing',
    DELVE: 'Domain_Delve',
    INCURSION: 'Domain_Incursion',
    ESSENCE: 'Domain_Essence',
    SCOURGE: 'Domain_Scourge',
    BESTIARY: 'Domain_Bestiary',
    SENTINEL: 'Domain_Sentinel',
    INFAMOUS: 'Domain_Infamous'
};

const POE1_DOMAIN_FALLBACKS: Record<string, { fileCategory: string; domain: string; label: string }> = {
    MASTER_CRAFTING: { fileCategory: 'Domain_Master', domain: 'master', label: 'Master' },
    CORRUPTED: { fileCategory: 'Domain_Corrupted', domain: 'corrupted', label: 'Corrupted' },
    SYNTHESISED: { fileCategory: 'Domain_Synthesis', domain: 'synthesis', label: 'Synthesis' },
    VEILED: { fileCategory: 'Domain_Veiled', domain: 'veiled', label: 'Veiled' }
};

const POE1_GEAR_PATTERNS: RegExp[] = [
    /^Body_Armours_/i,
    /^Helmets_/i,
    /^Gloves_/i,
    /^Boots_/i,
    /^Shields_/i,
    /^(One_Hand_|Two_Hand_)/i,
    /^(Bows|Claws|Daggers|Staves|Wands|Sceptres|Quarterstaves|Warstaves)$/i,
    /^(Amulets|Rings|Belts|Quivers)$/i
];

const POE2_SKIPPED_CATEGORIES = new Set<string>([
    // Pre-generated aggregate files (accessed via virtual categories)
    'Corrupted',
    'Desecrated',
    'Essence',
    'Socketable',
    // Special format files (Essences, Socketables, etc.)
    'Essences',
    'Augments',
    'Bases',
    'Gems',
    'Liquid_Emotions',
    'Omens',
    'Catalysts',
    'Annoints',
    'Ascendancy_Passives',
    'Atlas_Nodes',
    'Keystones',
    'Keywords',
    'Currency',
    'Uniques'
]);

export class ModifierDatabase {
    private static readonly MAX_CONCURRENT_FILE_LOADS = 16;

    private jsonCache: Map<string, any> = new Map();
    private categoryFiles: Map<string, string> = new Map();
    private inflightCategoryLoads: Map<string, Promise<any>> = new Map();
    private failedCategories: Set<string> = new Set();
    private enabledCategories: string[] | null = null;
    private cacheGeneration = 0;
    private lifecycleEpoch = 0;
    private dataPath: string;
    private gameVersion: OverlayGameVersion;
    private fileCache: JsonCache;
    private loadingPromise: Promise<void> | null = null;

    constructor(dataPath: string, autoLoad: boolean = true, gameVersion: OverlayGameVersion = 'poe2', fileCache?: JsonCache) {
        this.dataPath = dataPath;
        this.gameVersion = gameVersion;
        this.fileCache = fileCache ?? new JsonCache();
        if (autoLoad) {
            void this.loadAsync().catch((err) => {
                console.warn('[ModifierDatabase] Initial async load failed', err);
            });
        }
    }

    setDataPath(newPath: string) {
        if (newPath && newPath !== this.dataPath) {
            this.clearLoadedFileCacheEntries();
            this.lifecycleEpoch++;
            this.dataPath = newPath;
            this.resetCacheState();
            this.loadingPromise = null;
            (this as any).__loadingPromise = null;
        }
    }

    setGameVersion(version: OverlayGameVersion) {
        this.gameVersion = version;
    }

    setFileCache(cache?: JsonCache) {
        this.fileCache = cache ?? new JsonCache();
    }

    private resetCacheState() {
        this.cacheGeneration++;
        this.jsonCache.clear();
        this.categoryFiles.clear();
        this.inflightCategoryLoads.clear();
        this.failedCategories.clear();
    }

    private clearLoadedFileCacheEntries() {
        if (!this.fileCache || typeof this.fileCache.clear !== 'function') {
            return;
        }
        for (const category of this.jsonCache.keys()) {
            const filePath = this.categoryFiles.get(category);
            if (filePath) {
                this.fileCache.clear(filePath);
            }
        }
    }

    private runExclusiveLoad(runner: () => Promise<void>, waitForCurrent: boolean = false): Promise<void> {
        const previous = this.loadingPromise;
        if (previous && !waitForCurrent) {
            return previous;
        }

        let task!: Promise<void>;
        task = Promise.resolve().then(async () => {
            if (previous) {
                try {
                    await previous;
                } catch {
                    // Proceed with forced load even if a previous load failed.
                }
            }
            try {
                await runner();
            } finally {
                if (this.loadingPromise === task) {
                    this.loadingPromise = null;
                    (this as any).__loadingPromise = null;
                }
            }
        });

        this.loadingPromise = task;
        (this as any).__loadingPromise = task;
        return task;
    }

    private async waitForPendingIndex(): Promise<void> {
        while (this.loadingPromise) {
            const pending = this.loadingPromise;
            try {
                await pending;
            } catch {
                // Index errors are surfaced to the loader caller; queries treat unindexed state as empty.
            }
            if (this.loadingPromise === pending) {
                break;
            }
        }
    }

    private hasIndexedOrCachedData(): boolean {
        return this.categoryFiles.size > 0 || this.jsonCache.size > 0;
    }

    private getOrderedCategoryKeys(): string[] {
        const keys = Array.from(this.categoryFiles.keys());
        if (this.jsonCache.size === 0) {
            return keys;
        }
        const seen = new Set(keys);
        for (const key of this.jsonCache.keys()) {
            if (!seen.has(key)) {
                keys.push(key);
            }
        }
        return keys;
    }

    getDataPath(): string {
        return this.dataPath;
    }

    async reload(onProgress?: (msg: string) => void): Promise<void> {
        this.clearLoadedFileCacheEntries();
        this.resetCacheState();
        if (this.enabledCategories !== null) {
            await this.indexCategories(this.enabledCategories, onProgress, { force: true });
        } else {
            await this.loadAsync(onProgress, { force: true });
        }
    }

    private normalizeCategoryJson(category: string, raw: any): any {
        if (category === 'Bases') {
            return raw;
        }
        if (Array.isArray(raw)) {
            return raw;
        }
        if (raw && Array.isArray(raw.emotions)) {
            return raw.emotions.map((e: any) => ({
                category,
                domain: 'normal',
                side: 'none',
                text_html: e.explicitMods?.join('<br>') || e.enchantMods?.join('<br>') || e.name,
                text_plain: (e.explicitMods?.join(' | ') || e.enchantMods?.join(' | ') || e.name) || '',
                tier: null,
                ilvl: null,
                weight: 0,
                weight_pct: 0,
                tags: ['emotion'],
                modal_id: null,
                family_name: null,
                tiers: []
            }));
        }
        if (raw && Array.isArray(raw.omens)) {
            return raw.omens.map((o: any) => ({
                category,
                domain: 'omen',
                side: 'none',
                text_html: `<strong>${o.name}</strong><br>${(o.explicitMods || []).join('<br>')}`,
                text_plain: [o.name, ...(o.explicitMods || [])].join(' | '),
                tier: null,
                ilvl: null,
                weight: 0,
                weight_pct: 0,
                tags: ['omen'],
                modal_id: null,
                family_name: null,
                tiers: []
            }));
        }
        if (raw && raw.gems && typeof raw.gems === 'object') {
            const groups = raw.gems;
            const flat: any[] = [];
            for (const grp of Object.keys(groups)) {
                for (const g of groups[grp] || []) {
                    flat.push({
                        category,
                        domain: 'gem',
                        side: 'none',
                        text_html: `<strong>${g.name}</strong><br>${g.description || ''}`,
                        text_plain: [g.name, g.description || ''].join(' - ').trim(),
                        tier: null,
                        ilvl: null,
                        weight: 0,
                        weight_pct: 0,
                        tags: ['gem', grp, ...(g.tags || [])],
                        modal_id: null,
                        family_name: null,
                        tiers: []
                    });
                }
            }
            return flat;
        }
        return [];
    }

    private indexCategories(
        enabledCategories: string[] | null,
        onProgress?: (msg: string) => void,
        options: LoadOptions = {}
    ): Promise<void> {
        const patterns = enabledCategories !== null ? [...enabledCategories] : null;
        const epoch = this.lifecycleEpoch;
        return this.runExclusiveLoad(async () => {
            if (epoch !== this.lifecycleEpoch) {
                return;
            }
            this.resetCacheState();
            const generation = this.cacheGeneration;
            const currentDataPath = this.dataPath;

            if (!currentDataPath) {
                onProgress?.('Data path missing');
                return;
            }

            let dirEntries: string[];
            try {
                dirEntries = await fsp.readdir(currentDataPath);
            } catch (err: any) {
                if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) {
                    onProgress?.('Data path missing');
                    return;
                }
                throw err;
            }

            if (epoch !== this.lifecycleEpoch || generation !== this.cacheGeneration) {
                return;
            }

            const allFiles = Array.from(new Set(dirEntries
                .filter(file => /\.json(?:\.br)?$/.test(file))
                .map(file => file.replace(/\.br$/, ''))));
            const filesToIndex = patterns !== null
                ? allFiles.filter(file => {
                    const category = file.replace('.json', '');
                    return this.matchesEnabledPattern(category, patterns);
                })
                : allFiles;

            for (const file of filesToIndex) {
                const category = file.replace('.json', '');
                this.categoryFiles.set(category, path.join(currentDataPath, file));
            }

            if (patterns !== null) {
                onProgress?.(`Indexed ${this.categoryFiles.size} categories (skipped ${allFiles.length - filesToIndex.length})`);
            } else {
                onProgress?.(`Indexed ${this.categoryFiles.size} categories`);
            }
        }, Boolean(options.force));
    }

    private async loadCategoryData(category: string, expectedGeneration?: number, explicitFilePath?: string): Promise<any | undefined> {
        const isCurrentGeneration = expectedGeneration === undefined || expectedGeneration === this.cacheGeneration;

        if (isCurrentGeneration) {
            if (this.jsonCache.has(category)) {
                return this.jsonCache.get(category);
            }

            if (this.failedCategories.has(category)) {
                return undefined;
            }
        }

        const filePath = explicitFilePath ?? (isCurrentGeneration ? this.categoryFiles.get(category) : undefined);
        if (!filePath) {
            return undefined;
        }

        if (isCurrentGeneration) {
            const existingInflight = this.inflightCategoryLoads.get(category);
            if (existingInflight) {
                return existingInflight;
            }
        }

        const generation = expectedGeneration ?? this.cacheGeneration;
        const fileName = path.basename(filePath);

        let loadPromise!: Promise<any>;
        loadPromise = Promise.resolve().then(async () => {
            try {
                const raw = await this.fileCache.get(filePath);
                const normalized = this.normalizeCategoryJson(category, raw);
                if (generation === this.cacheGeneration) {
                    this.jsonCache.set(category, normalized);
                }
                return normalized;
            } catch (e) {
                console.warn('Failed loading', fileName, e);
                if (generation === this.cacheGeneration) {
                    this.failedCategories.add(category);
                }
                return undefined;
            } finally {
                if (this.inflightCategoryLoads.get(category) === loadPromise) {
                    this.inflightCategoryLoads.delete(category);
                }
            }
        });

        if (generation === this.cacheGeneration) {
            this.inflightCategoryLoads.set(category, loadPromise);
        }
        return loadPromise;
    }

    private async loadCategoriesInOrder(categories: string[]): Promise<Array<[string, any]>> {
        if (categories.length === 0) {
            return [];
        }

        const generation = this.cacheGeneration;
        const results: Array<[string, any] | undefined> = new Array(categories.length);
        const uncachedTasks: Array<{ idx: number; category: string; filePath: string }> = [];

        for (let i = 0; i < categories.length; i++) {
            const category = categories[i];
            if (this.jsonCache.has(category)) {
                results[i] = [category, this.jsonCache.get(category)];
            } else if (!this.failedCategories.has(category)) {
                const filePath = this.categoryFiles.get(category);
                if (filePath) {
                    uncachedTasks.push({ idx: i, category, filePath });
                }
            }
        }

        if (uncachedTasks.length > 0) {
            let nextIndex = 0;
            const workerCount = Math.min(ModifierDatabase.MAX_CONCURRENT_FILE_LOADS, uncachedTasks.length);
            const workers = Array.from({ length: workerCount }, async () => {
                while (nextIndex < uncachedTasks.length) {
                    const task = uncachedTasks[nextIndex++];
                    const data = await this.loadCategoryData(task.category, generation, task.filePath);
                    if (typeof data !== 'undefined') {
                        results[task.idx] = [task.category, data];
                    }
                }
            });
            await Promise.all(workers);
        }

        const ordered: Array<[string, any]> = [];
        for (const entry of results) {
            if (entry) {
                ordered.push(entry);
            }
        }
        return ordered;
    }

    /**
     * Asynchronous category indexer so startup avoids eagerly reading and parsing every file.
     * Category JSON files are loaded and normalized on demand when queried.
     * @param onProgress optional callback receiving human readable status text
     */
    async loadAsync(onProgress?: (msg: string) => void, options: LoadOptions = {}): Promise<void> {
        if (!options.force && this.loadingPromise) {
            return this.loadingPromise;
        }

        if (!options.force && this.hasIndexedOrCachedData()) {
            return;
        }

        this.enabledCategories = null;
        return this.indexCategories(null, onProgress, options);
    }

    /**
     * Asynchronous indexer that only includes categories matching enabled patterns.
     * Used by feature selection to avoid exposing or loading disabled categories.
     * @param enabledCategories Array of category names or patterns (e.g., "Body_Armours_*")
     * @param onProgress Optional progress callback
     */
    async loadAsyncFiltered(enabledCategories: string[], onProgress?: (msg: string) => void): Promise<void> {
        const patterns = Array.isArray(enabledCategories) ? [...enabledCategories] : [];
        this.enabledCategories = patterns;
        return this.indexCategories(patterns, onProgress, { force: true });
    }

    /**
     * Check if a category matches any of the enabled patterns.
     * Supports wildcards: "Body_Armours_*" matches "Body_Armours_str", etc.
     */
    private matchesEnabledPattern(category: string, patterns: string[]): boolean {
        return patterns.some(pattern => {
            // Wildcard at end: "Body_Armours_*"
            if (pattern.endsWith('_*')) {
                const prefix = pattern.slice(0, -2);
                return category.startsWith(prefix);
            }
            // Wildcard at start: "*_Relic"
            if (pattern.startsWith('*_')) {
                const suffix = pattern.slice(1);
                return category.endsWith(suffix);
            }
            // Exact match
            return category === pattern;
        });
    }

    async getModifiersForCategory(category: string): Promise<ModifierData[]> {
        await this.waitForPendingIndex();

        const raw = (category || '').trim();
        const norm = raw.toUpperCase();
        console.log(`Getting modifiers for category: ${raw} (game: ${this.gameVersion})`);

        // Special virtual categories - version-aware
        if (norm === 'ALL' || /^_+ALL_+$/.test(raw)) {
            console.log('Aggregating ALL modifiers from JSON cache');
            return this.getAllAggregated();
        }

        // PoE2-only virtual categories - load from pre-generated files when available
        if (this.gameVersion === 'poe2') {
            if (norm === 'DESECRATED' || /^_+DESECRATED_+$/.test(raw)) {
                console.log('Loading pre-generated Desecrated aggregate');
                const data = await this.loadCategoryData('Desecrated');
                if (data && Array.isArray(data)) {
                    return this.formatModifierData(data);
                }
                console.log('Desecrated file not found, falling back to live aggregation');
                return this.getDomainAggregated('desecrated');
            }
            if (norm === 'ESSENCE') {
                console.log('Loading pre-generated Essence aggregate');
                const data = await this.loadCategoryData('Essence');
                if (data && Array.isArray(data)) {
                    return this.formatModifierData(data);
                }
                console.log('Essence file not found, falling back to live aggregation');
                return this.getMultiDomainAggregated(POE2_ESSENCES);
            }
            if (norm === 'CORRUPTED') {
                console.log('Loading pre-generated Corrupted aggregate');
                const data = await this.loadCategoryData('Corrupted');
                if (data && Array.isArray(data)) {
                    return this.formatModifierData(data);
                }
                console.log('Corrupted file not found, falling back to live aggregation');
                return this.getMultiDomainAggregated(POE2_CORRUPTIONS);
            }
            if (norm === 'SOCKETABLE' || norm === 'SOCKETABLES' || norm === 'AUGMENT' || norm === 'AUGMENTS') {
                console.log('Loading pre-generated Socketable aggregate');
                const data = await this.loadCategoryData('Socketable');
                if (data && Array.isArray(data)) {
                    return this.formatModifierData(data);
                }
                console.log('Socketable file not found, falling back to live aggregation');
                return this.getMultiDomainAggregated(POE2_AUGMENTS);
            }
        }

        // PoE1-only virtual categories
        if (this.gameVersion === 'poe1') {
            if (norm === 'GEAR') {
                console.log('Aggregating GEAR modifiers (all equipment)');
                return this.getGearAggregated();
            }
            if (norm === 'INFLUENCE') {
                console.log('Loading pre-generated All_Influences aggregate');
                const aggData = await this.loadCategoryData('Aggregate_All_Influences');
                if (aggData && Array.isArray(aggData)) {
                    return this.formatModifierData(aggData);
                }
                console.log('Aggregate file not found, falling back to live aggregation');
                return this.getInfluenceAggregated();
            }
            if (norm === 'ELDRITCH') {
                console.log('Loading pre-generated All_Eldritch aggregate');
                const aggData = await this.loadCategoryData('Aggregate_All_Eldritch');
                if (aggData && Array.isArray(aggData)) {
                    return this.formatModifierData(aggData);
                }
                console.log('Aggregate file not found, falling back to live aggregation');
                return this.getMultiDomainAggregated(['eldritch_eater', 'eldritch_searing']);
            }
            if (norm === 'UNIQUE_MAPS') {
                console.log('Aggregating UNIQUE_MAPS');
                // TODO: Implement unique maps aggregation when we handle special formats
                return [];
            }

            const domainFallback = Object.prototype.hasOwnProperty.call(POE1_DOMAIN_FALLBACKS, norm)
                ? POE1_DOMAIN_FALLBACKS[norm]
                : undefined;
            if (domainFallback) {
                console.log(`Loading ${domainFallback.label} domain file`);
                const domainData = await this.loadCategoryData(domainFallback.fileCategory);
                if (domainData && Array.isArray(domainData)) {
                    return this.formatModifierData(domainData);
                }
                return this.getDomainAggregated(domainFallback.domain);
            }

            const directVirtualFile = Object.prototype.hasOwnProperty.call(POE1_DIRECT_VIRTUAL_FILES, norm)
                ? POE1_DIRECT_VIRTUAL_FILES[norm]
                : undefined;
            if (directVirtualFile) {
                const data = await this.loadCategoryData(directVirtualFile);
                if (data && Array.isArray(data)) {
                    return this.formatModifierData(data);
                }
                return [];
            }
        }

        // Normal categories from JSON
        console.log('Using JSON data');
        // Virtual aggregate: Relics -> merge all *_Relic subcategories
        if (/^Relics$/i.test(category)) {
            const relicCategories = this.getOrderedCategoryKeys().filter(cat => /_Relic$/i.test(cat));
            const loadedRelics = await this.loadCategoriesInOrder(relicCategories);
            const datasets: any[][] = [];
            for (const [, arr] of loadedRelics) {
                if (Array.isArray(arr)) {
                    datasets.push(arr);
                }
            }
            if (!datasets.length) {
                console.warn('Virtual Relics requested but no *_Relic categories loaded');
                return [];
            }
            return this.formatModifierDatasets(datasets);
        }

        const data = await this.loadCategoryData(category);
        if (!data) {
            console.warn(`Category ${category} not found in JSON cache`);
            return [];
        }
        return Array.isArray(data) ? this.formatModifierData(data) : [];
    }

    private sortModsByWeight(mods: any[]): void {
        mods.sort((a: any, b: any) => {
            const aw = (typeof a.weight_pct === 'number') ? a.weight_pct : (a.weight ?? 0);
            const bw = (typeof b.weight_pct === 'number') ? b.weight_pct : (b.weight ?? 0);
            return bw - aw;
        });
    }

    private formatModifierDatasets(datasets: any[][]): ModifierData[] {
        const grouped = new Map<string, any>();
        for (const data of datasets) {
            for (const item of data) {
                const domain = item.domain || 'unknown';
                const side = item.side || 'unknown';
                const tier = (item.domain_tier != null) ? item.domain_tier : 'na';
                const key = `${domain}_${side}_${tier}`;
                if (!grouped.has(key)) {
                    grouped.set(key, {
                        domain,
                        side,
                        domain_tier: item.domain_tier,
                        mods: [] as any[]
                    });
                }
                grouped.get(key).mods.push(item);
            }
        }
        for (const grp of grouped.values()) {
            this.sortModsByWeight(grp.mods);
        }
        return Array.from(grouped.values());
    }

    /**
     * Format array of mod items into ModifierData structure
     */
    private formatModifierData(data: any[]): ModifierData[] {
        return this.formatModifierDatasets([data]);
    }

    private async aggregateCategories(
        categories: string[],
        itemPredicate?: (item: any) => boolean,
        fixedDomain?: string
    ): Promise<ModifierData[]> {
        if (categories.length === 0) {
            return [];
        }

        const loadedEntries = await this.loadCategoriesInOrder(categories);
        const grouped = new Map<string, any>();

        for (const [category, data] of loadedEntries) {
            if (!Array.isArray(data)) continue;
            for (const item of data) {
                if (itemPredicate && !itemPredicate(item)) continue;
                const domain = fixedDomain ?? item.domain;
                const key = `${domain}_${item.side}`;
                if (!grouped.has(key)) {
                    grouped.set(key, {
                        domain,
                        side: item.side,
                        mods: [] as any[]
                    });
                }
                grouped.get(key).mods.push({ ...item, sourceCategory: category });
            }
        }

        for (const group of grouped.values()) {
            this.sortModsByWeight(group.mods);
        }

        return Array.from(grouped.values());
    }

    // Build an "ALL" view by aggregating across every JSON category (like verifier)
    private async getAllAggregated(): Promise<ModifierData[]> {
        return this.aggregateCategories(this.getOrderedCategoryKeys());
    }

    // Build a domain-aggregated view by filtering domain across all categories
    private async getDomainAggregated(domainName: string): Promise<ModifierData[]> {
        return this.aggregateCategories(
            this.getOrderedCategoryKeys(),
            (item: any) => item.domain === domainName,
            domainName
        );
    }

    // Aggregate multiple domains (e.g., Eldritch = eater + searing)
    private async getMultiDomainAggregated(domainNames: string[]): Promise<ModifierData[]> {
        const domainSet = new Set(domainNames);
        return this.aggregateCategories(
            this.getOrderedCategoryKeys(),
            (item: any) => domainSet.has(item.domain)
        );
    }

    // PoE1: Aggregate all conqueror influence domains
    private async getInfluenceAggregated(): Promise<ModifierData[]> {
        const influenceDomains = ['shaper', 'elder', 'crusader', 'redeemer', 'hunter', 'warlord'];
        return this.getMultiDomainAggregated(influenceDomains);
    }

    // PoE1: Aggregate all gear categories (armours, weapons, accessories)
    private async getGearAggregated(): Promise<ModifierData[]> {
        const gearCategories = this.getOrderedCategoryKeys().filter(category =>
            POE1_GEAR_PATTERNS.some(pattern => pattern.test(category))
        );
        return this.aggregateCategories(gearCategories);
    }

    private isModifierSectionArray(data: any[]): data is ModifierData[] {
        return data.length > 0 && data.every(entry => entry && typeof entry === 'object' && Array.isArray(entry.mods));
    }

    async searchModifiers(query: string, category?: string): Promise<ModifierData[]> {
        const searchTerm = (query || '').toLowerCase();

        if (category) {
            const categoryData = await this.getModifiersForCategory(category);
            return this.filterModifiers(categoryData, searchTerm);
        }

        await this.waitForPendingIndex();
        const categories = this.getOrderedCategoryKeys();
        if (categories.length === 0) {
            return [];
        }

        // Search across all indexed categories in indexed order
        const allResults: ModifierData[] = [];
        const loadedEntries = await this.loadCategoriesInOrder(categories);
        for (const [, data] of loadedEntries) {
            if (!Array.isArray(data) || data.length === 0) {
                continue;
            }
            const sections: ModifierData[] = this.isModifierSectionArray(data)
                ? data
                : this.formatModifierData(data);
            const filtered = this.filterModifiers(sections, searchTerm);
            allResults.push(...filtered);
        }

        return allResults;
    }

    private filterModifiers(sections: ModifierData[], searchTerm: string): ModifierData[] {
        if (!Array.isArray(sections)) {
            return [];
        }
        return sections.map(section => ({
            ...section,
            mods: (Array.isArray(section?.mods) ? section.mods : []).filter(mod =>
                (typeof mod?.text_plain === 'string' && mod.text_plain.toLowerCase().includes(searchTerm)) ||
                (Array.isArray(mod?.tags) && mod.tags.some(tag => typeof tag === 'string' && tag.toLowerCase().includes(searchTerm)))
            )
        })).filter(section => section.mods.length > 0);
    }

    async getAllCategories(): Promise<string[]> {
        await this.waitForPendingIndex();

        const cats = this.getOrderedCategoryKeys().filter(category => !this.failedCategories.has(category));
        if (cats.length > 0) {
            const virtualCats = getVirtualCategories(this.gameVersion);
            const out: string[] = [...virtualCats];

            if (this.gameVersion === 'poe1') {
                // For PoE1, separate gear categories from domain files
                const gearCats: string[] = [];
                const specialCats: string[] = [];

                for (const cat of cats) {
                    // Skip domain/aggregate files (they're accessed via virtual categories)
                    if (cat.startsWith('Influence_') ||
                        cat.startsWith('Eldritch_') ||
                        cat.startsWith('Domain_') ||
                        cat.startsWith('Aggregate_')) {
                        // These are loaded but not shown directly in category list
                        continue;
                    }

                    // Categorize by type
                    if (cat.match(/^(Body_Armours|Boots|Gloves|Helmets|Shields|Belts|Amulets|Rings|Quivers|One_Hand|Two_Hand|Bows|Claws|Daggers|Sceptres|Wands|Staves)/)) {
                        gearCats.push(cat);
                    } else if (cat.match(/(Jewel|Idol|Charm|Flask|Brooch|Keyring)/i)) {
                        specialCats.push(cat);
                    } else {
                        specialCats.push(cat);
                    }
                }

                // Add gear first, then special
                out.push(...gearCats.sort());
                out.push(...specialCats.sort());

                // Add conditional virtuals
                const relicSubs = cats.filter(c => /_Relic$/i.test(c));
                if (relicSubs.length && !out.includes('Relics')) out.push('Relics');
            } else {
                // PoE2 - add all categories except aggregated/special files
                for (const cat of cats) {
                    if (POE2_SKIPPED_CATEGORIES.has(cat)) {
                        continue;
                    }

                    out.push(cat);
                }

                const relicSubs = cats.filter(c => /_Relic$/i.test(c));
                if (relicSubs.length && !out.includes('Relics')) out.push('Relics');
            }

            return out;
        }

        return [];
    }

    destroy() {
        this.clearLoadedFileCacheEntries();
        this.lifecycleEpoch++;
        this.resetCacheState();
        this.enabledCategories = null;
        this.loadingPromise = null;
        (this as any).__loadingPromise = null;
    }
}