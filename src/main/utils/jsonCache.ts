import { promises as fsp } from 'fs';
import { promisify } from 'util';
import { brotliDecompress } from 'zlib';

const decompress = promisify(brotliDecompress);

// Keep custom catalogs and overrides as ordinary JSON. The installer may
// provide a Brotli-compressed copy when there is no plain file.
async function locateJson(filePath: string) {
  try {
    const { mtimeMs } = await fsp.stat(filePath);
    return { mtimeMs, compressed: false };
  } catch (error: any) {
    if (error?.code !== 'ENOENT' || !filePath.endsWith('.json')) throw error;
    const { mtimeMs } = await fsp.stat(filePath + '.br');
    return { mtimeMs, compressed: true };
  }
}

export type JsonLoader<T> = (raw: string) => T;

interface CacheEntry<T> {
  data: T;
  mtimeMs: number;
  compressed: boolean;
}

const defaultLoader: JsonLoader<any> = (raw: string) => JSON.parse(raw);

function cloneValue<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value));
}

export interface JsonCacheOptions {
  cloneResults?: boolean;
}

export interface GetOptions<T> {
  force?: boolean;
  loader?: JsonLoader<T>;
  clone?: boolean;
}

export class JsonCache {
  private readonly entries = new Map<string, CacheEntry<any>>();
  private readonly inflight = new Map<string, Promise<any>>();
  private readonly cloneResults: boolean;

  constructor(options: JsonCacheOptions = {}) {
    this.cloneResults = Boolean(options.cloneResults);
  }

  clear(filePath?: string): void {
    if (filePath) {
      this.entries.delete(filePath);
      this.inflight.delete(filePath);
      return;
    }
    this.entries.clear();
    this.inflight.clear();
  }

  async get<T = unknown>(filePath: string, options: GetOptions<T> = {}): Promise<T> {
    const { force = false } = options;
    const loader = options.loader ?? (defaultLoader as JsonLoader<T>);
    const shouldClone = options.clone ?? this.cloneResults;

    if (force) this.clear(filePath);
    const pending = this.inflight.get(filePath);
    if (pending) {
      const result = await pending;
      return shouldClone ? cloneValue<T>(result) : result;
    }

    // Include the metadata lookup in the shared promise. An invalidated read
    // must never populate the cache or cancel a newer read after a reload.
    const loadPromise: Promise<T> = locateJson(filePath).then(async ({ mtimeMs, compressed }) => {
      const cached = this.entries.get(filePath);
      if (cached && cached.mtimeMs === mtimeMs && cached.compressed === compressed) return cached.data;
      const raw = compressed
        ? (await decompress(await fsp.readFile(filePath + '.br'))).toString('utf8')
        : await fsp.readFile(filePath, 'utf8');
      let parsed: T;
      try {
        parsed = loader(raw);
      } catch (error) {
        throw Object.assign(error instanceof Error ? error : new Error(String(error)), { filePath });
      }
      if (this.inflight.get(filePath) === loadPromise) {
        this.entries.set(filePath, { data: parsed, mtimeMs, compressed });
      }
      return parsed;
    });

    this.inflight.set(filePath, loadPromise);
    try {
      const data = await loadPromise;
      return shouldClone ? cloneValue<T>(data) : data;
    } catch (error) {
      if (this.inflight.get(filePath) === loadPromise) this.entries.delete(filePath);
      throw error;
    } finally {
      if (this.inflight.get(filePath) === loadPromise) this.inflight.delete(filePath);
    }
  }

  async prime(filePath: string): Promise<void> {
    await this.get(filePath);
  }
}
