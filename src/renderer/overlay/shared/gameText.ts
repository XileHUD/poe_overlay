/** Game links use [internal key|display text]. Keep the label even when it is shorter. */
export function gameText(text: string): string {
  if (text.includes('<<')) {
    text = text.replace(/<<[^>]+>>/g, '');
  }
  if (text.includes('[')) {
    text = text.replace(/\[([^\[\]\r\n]+)\]/g, (_, body: string) => {
      const [rawKey, label] = body.split('|', 2);
      const key = rawKey.trim();
      // Numeric alternatives such as [10|20|30] start with the displayed roll.
      return (!/^[-+\d.]/.test(key) && label?.trim()) || key;
    });
  }
  // Some trade responses contain the untranslated key with no link label.
  if (text.includes('ShamanOnlyMod')) {
    text = text
      .replace(/\bShamanOnlyMods?\s*:/g, 'Bonded:')
      .replace(/^ShamanOnlyMods?[ \t]+(?=\S)/gm, 'Bonded: ')
      .replace(/\bShamanOnlyMods?\b/g, 'Bonded');
  }
  return text;
}

/** Modifiers can arrive as strings, nested arrays or descriptive objects. */
export function modText(value: unknown): string {
  if (typeof value === 'string') return gameText(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value && typeof value === 'object') {
    const mod = value as Record<string, unknown>;
    const fields = Array.isArray(value) ? value : [mod.description, mod.text, mod.line, mod.mod, mod.name, mod.value];
    for (const field of fields) {
      const text = modText(field);
      if (text) return text;
    }
  }
  return '';
}
