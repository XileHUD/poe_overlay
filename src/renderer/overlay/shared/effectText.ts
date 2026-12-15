// "Fire an additional arrow" describes an action. A later "Fire Damage"
// in the same modifier must still count as an elemental effect.
const FIRE_VERB_RE =
  /\bfired\b|\bload\s+or\s+fire\b|\bfires?\s+(?:an?\s+|up\s+to\s+)?(?:\(\d+[–-]\d+\)\s*|\d+%?\s*)?(?:(?:additional|increased|reduced|more|less|extra)\s+)*(?:number\s+of\s+)?(?:projectiles?|arrows?|bolts?|ammunition|in\s+a\s+(?:circle|nova))\b/gi;

const ARMOUR_NON_STAT_RE =
  /\bmovement\s+penalties\s+from\s+armou?r\b|\b(?:arctic|body)\s+armou?r\b|\bequipped\s+armou?r\s+(?:items?|pieces?)\b/gi;

export function withoutFiringVerbs(text: string): string {
  return text.replace(FIRE_VERB_RE, ' ');
}

export function withoutArmourReferences(text: string): string {
  return text.replace(ARMOUR_NON_STAT_RE, ' ');
}
