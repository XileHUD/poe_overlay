// Put parenthesized reminder text in Details. A whole line such as
// "Cannot be Frozen" is a modifier even if it contains no numbers.
export function modifierNotes(mods: string[] = []) {
  const notes = new Set<string>();
  const lines = mods.map(mod => mod.replace(/\([^)]{15,}\)/g, match => {
    if (!/\b(you|while|grants|elusive|your|if|when|the|are|have|is|cannot)\b/i.test(match)) return match;
    notes.add(match.slice(1, -1).trim());
    return '';
  }).replace(/\s*•\s*$/, '').trim()).filter(Boolean);
  return { lines, notes: Array.from(notes) };
}
