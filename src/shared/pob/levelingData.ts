import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';

// Dev uses the original JSON files. The release keeps large, infrequently
// opened leveling datasets compressed until a build or tree needs them.
const loaded = new Map<string, unknown>();

export function loadLevelingData<T>(name: string): T {
  if (!loaded.has(name)) {
    const file = join(__dirname, '../../data/leveling-data', name);
    const data = existsSync(file) ? readFileSync(file) : brotliDecompressSync(readFileSync(file + '.br'));
    loaded.set(name, JSON.parse(data.toString('utf8')));
  }
  return loaded.get(name) as T;
}
