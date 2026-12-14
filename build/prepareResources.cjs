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

function compactJson(source, dest, game) {
  for (const file of files(source)) {
    if (!file.endsWith('.json')) continue;
    const text = fs.readFileSync(path.join(source, file), 'utf8');
    const raw = JSON.stringify(JSON.parse(text));
    // Large item and modifier catalogs are opened individually through JsonCache.
    // Leveling and tree modules also use direct file reads or JSON imports.
    const directRead = (!game && !file.endsWith('_processed.json') && !file.endsWith('gem-acquisition.json')) ||
      file.startsWith('Leveling/') ||
      file.startsWith('PoE1Modules/ascendancy-notables/') || (game === 'poe2' && file.endsWith('/Bases.json'));
    if (directRead || raw.length < 2048) {
      write(dest, file, raw);
    } else {
      write(dest, file + '.br', brotliCompressSync(raw, {
        params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT }
      }));
    }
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
  // tsc normally indents these large JSON imports in the compiled output.
  compactJson(path.join(root, 'src', 'data'), path.join(root, 'dist', 'data'));

  // Group icons into a small number of archives. Stable groups keep the
  // updater from downloading the entire collection when one icon changes.
  const source = path.join(root, 'bundled-images');
  const images = path.join(stage, 'bundled-images');
  const digest = buffer => createHash('sha256').update(buffer).digest('hex');
  const archives = new Map();
  const unique = new Map();
  const index = Object.create(null);
  for (const file of files(source)) {
    const original = fs.readFileSync(path.join(source, file));
    const sourceHash = digest(original);
    const { ext, bytes } = inventoryImage(file, original, sourceHash);
    const hash = bytes === original ? sourceHash : digest(bytes);
    if (!unique.has(hash)) {
      const group = createHash('sha256').update(file).digest()[0] % 64;
      const id = archives.get(group) || 0;
      const name = id.toString(36) + ext;
      write(images, group + '/' + name, bytes);
      archives.set(group, id + 1);
      unique.set(hash, group + '.asar/' + name);
    }
    index[file] = unique.get(hash);
  }
  write(stage, 'image-index.json', JSON.stringify(index));
  for (const group of archives.keys()) {
    const dir = path.join(images, String(group));
    await createPackage(dir, dir + '.asar');
    fs.rmSync(dir, { recursive: true });
  }
};
