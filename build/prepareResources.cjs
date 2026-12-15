// electron-builder beforePack hook. Keep the source catalogs and artwork intact.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { brotliCompressSync, constants } = require('node:zlib');
const { createPackage } = require('@electron/asar');

function* files(root, dir = '') {
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const file = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) yield* files(root, file);
    else if (entry.isFile()) yield file;
  }
}

function write(root, file, contents) {
  const dest = path.join(root, file);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, contents);
}

function writeCompressedJson(dest, file, text) {
  write(dest, file + '.br', brotliCompressSync(text, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT }
  }));
}

function compactJson(source, dest, game, lazyGuide = false) {
  // Group small PoE1 gem descriptions so installation avoids hundreds of
  // individual files and opening one gem never parses the entire catalog.
  const gemDir = 'PoE1Modules/items/gems/details';
  const gemGroups = new Map();
  for (const file of files(source)) {
    if (!file.endsWith('.json')) continue;
    const text = fs.readFileSync(path.join(source, file), 'utf8');
    if (game === 'poe1' && path.posix.dirname(file) === gemDir) {
      const key = path.posix.basename(file, '.json').toLowerCase();
      if (/^[a-z]/.test(key)) {
        if (!gemGroups.has(key[0])) gemGroups.set(key[0], Object.create(null));
        const group = gemGroups.get(key[0]);
        if (Object.hasOwn(group, key)) throw new Error('Duplicate gem detail: ' + file);
        group[key] = JSON.parse(text);
        continue;
      }
    }
    const raw = JSON.stringify(JSON.parse(text));
    // Large item and modifier catalogs are opened individually through JsonCache.
    // Leveling and tree modules also use direct file reads or JSON imports.
    const lazyFile = lazyGuide && (file.endsWith('_processed.json') || file.endsWith('gem-acquisition.json'));
    const directRead = (!game && !lazyFile) ||
      file.startsWith('Leveling/') ||
      file.startsWith('PoE1Modules/ascendancy-notables/') || (game === 'poe2' && file.endsWith('/Bases.json'));
    if (directRead || raw.length < 2048) {
      write(dest, file, raw);
      if (!game) fs.rmSync(path.join(dest, file + '.br'), { force: true });
    } else {
      writeCompressedJson(dest, file, raw);
      if (!game) fs.rmSync(path.join(dest, file), { force: true });
    }
  }
  for (const [letter, group] of gemGroups) {
    writeCompressedJson(dest, gemDir + '/by-letter/' + letter + '.json', JSON.stringify(group));
  }
}

// An offline release may supply optimized artwork keyed to the exact source
// revision. Never apply another lossy encode to a bundled WebP.
function inventoryImage(file, bytes, hash) {
  const replacements = process.env.XILEHUD_OPTIMIZED_ART;
  const ext = path.extname(file);
  if (replacements && (ext === '.png' || ext === '.webp')) {
    for (const format of ext === '.png' ? ['.webp'] : ['.avif', '.webp']) {
      const optimized = path.join(replacements, hash + format);
      if (!fs.existsSync(optimized)) continue;
      const data = fs.readFileSync(optimized);
      if (data.length < bytes.length) return { ext: format, bytes: data };
    }
  }
  return { ext, bytes };
}

module.exports = async function prepareResources({ packager }) {
  const root = packager.projectDir;
  const stage = path.join(root, 'dist', 'packed');
  fs.rmSync(stage, { recursive: true, force: true });

  for (const game of ['poe1', 'poe2']) {
    compactJson(path.join(root, 'data', game), path.join(stage, 'data', game), game);
  }
  // Older guides import trees and gem data directly. Check both the source
  // and build output so switching branches cannot activate a stale loader.
  const lazyGuide = fs.existsSync(path.join(root, 'src/shared/pob/levelingData.ts')) &&
    fs.existsSync(path.join(root, 'dist/shared/pob/levelingData.js'));
  compactJson(path.join(root, 'src', 'data'), path.join(root, 'dist', 'data'), undefined, lazyGuide);

  // Keep later additions out of the original archives. Release builds can
  // supply an append-only list of batches, each an array of relative paths.
  // Visit older paths first so new aliases reuse the original file and ID.
  const source = path.join(root, 'bundled-images');
  const images = path.join(stage, 'bundled-images');
  const baseGroups = 64;
  const batches = new Map();
  const paths = [...files(source)];
  if (process.env.XILEHUD_ART_BATCHES) {
    const groups = JSON.parse(fs.readFileSync(process.env.XILEHUD_ART_BATCHES, 'utf8'));
    groups.forEach((group, i) => group.forEach(file => batches.set(file, baseGroups + i)));
    paths.sort((a, b) => (batches.get(a) ?? 0) - (batches.get(b) ?? 0));
  }
  const digest = buffer => createHash('sha256').update(buffer).digest('hex');
  const archives = new Map();
  const unique = new Map();
  const index = Object.create(null);
  for (const file of paths) {
    const original = fs.readFileSync(path.join(source, file));
    const sourceHash = digest(original);
    const { ext, bytes } = inventoryImage(file, original, sourceHash);
    const hash = bytes === original ? sourceHash : digest(bytes);
    if (!unique.has(hash)) {
      const group = batches.get(file) ?? (createHash('sha256').update(file).digest()[0] % baseGroups);
      const id = archives.get(group) || 0;
      const name = id.toString(36) + ext;
      write(images, group + '/' + name, bytes);
      archives.set(group, id + 1);
      unique.set(hash, group + '.art.asar/' + name);
    }
    index[file] = unique.get(hash);
  }
  // The index creates the destination folder during normal extraction. NSIS
  // writes the already compressed artwork directly into that folder.
  write(images, 'image-index.json', JSON.stringify(index));
  for (const group of archives.keys()) {
    const dir = path.join(images, String(group));
    await createPackage(dir, dir + '.art.asar');
    fs.rmSync(dir, { recursive: true });
  }
};
