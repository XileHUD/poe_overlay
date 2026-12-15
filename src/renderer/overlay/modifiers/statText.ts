// These data exports append unlocalised stats directly to the previous effect,
// sometimes without a delimiter. Match only the known keys, including their units.
type Effect = (amount: string, negative: boolean) => string;
const additive = (label: string): Effect => (value, negative) =>
  `${value}% ${negative ? 'reduced' : 'increased'} ${label}`;
const multiplicative = (label: string): Effect => (value, negative) =>
  `${value}% ${negative ? 'less' : 'more'} ${label}`;

const percentages: Record<string, Effect> = {
  'heist contract alert level +% final': multiplicative('raising of Alert Level'),
  'heist contract lockdown timer +%': additive('time before Lockdown'),
  'heist monster spawner alive limit +%': additive('Maximum Alive Reinforcements'),
  'map item drop rarity +%': additive('Rarity of Items found in this Area'),
  'map item drop rarity +% final from map': multiplicative('Rarity of Items found in this Area'),
  'map map item drop chance +% final from map': multiplicative('Waystones found in Area'),
  'map pack size +% final from map': multiplicative('Pack Size'),
  'map number of magic packs +%': additive('Magic Monsters'),
  'map number of rare packs +%': additive('Rare Monsters'),
  'expedition elite pack size +%': additive('Expedition Elite Pack Size'),
  'minion area of effect +%': (value, negative) =>
    `Minions have ${additive('Area of Effect')(value, negative)}`,
  'ascendancy lich spells consume power charges for spell damage +% final': (value, negative) =>
    `Spells consume a Power Charge if able to deal ${multiplicative('Damage')(value, negative)}`,
  'arcane surge effect on self +% per 10% missing mana':
    additive('Effect of Arcane Surge on you per 10% missing Mana'),
  'elemental damage removed from mana before life %': value =>
    `${value}% of Elemental Damage is taken from Mana before Life`,
};

const encodedEffect = new RegExp(
  '(' + Object.keys(percentages).join('|').replace(/\+/g, '\\+') +
  ')\\s*\\[(#|[+-]?\\d+(?:\\.\\d+)?(?:\\s*(?:,|to|[-–])\\s*[+-]?\\d+(?:\\.\\d+)?)?)\\]', 'gi'
);

export function translateStats(text: string): string {
  if (!text.includes('[')) return text;
  return text
    .replace(/companions gain onslaught when you parry \[1\]/gi, 'Companions gain Onslaught when you Parry')
    .replace(/critical chance vs self is unlucky \[1\]/gi, 'Enemy Critical Hit Chance against you is Unlucky')
    .replace(/vase monster add mod armour \[1\]/gi, 'Strongbox Guard Armour modifier')
    .replace(/map ground mana siphoning base lightning damage to deal per minute \[(\d+)\]/gi,
      'Mana Siphoning Ground deals $1 base Lightning Damage per minute')
    .replace(/map ground mana siphoning mana degeneration per minute \[(\d+)\]/gi,
      'Mana Siphoning Ground drains $1 Mana per minute')
    .replace(/pyromantic pact all damage % to gain as fire to grant to non channelling spells per 100 current mana \[1\]\s*pyromantic pact max mana permyriad to add to non channelled spell mana cost \[2\]/gi,
      'Pyromantic Pact: Non-Channelling Spells gain 1% of Damage as extra Fire Damage per 100 current Mana and cost additional Mana based on maximum Mana')
    .replace(encodedEffect, (original, stat: string, raw: string) => {
      const key = stat.toLowerCase();
      if (raw === '#') return '\n' + percentages[key]('#', key === 'heist contract alert level +% final') + '\n';
      const rolls = raw.split(/\s*(?:,|to|(?<=\d)[–-])\s*/i).map(Number);
      const negative = rolls.some(n => n < 0);
      if (rolls.some(n => !Number.isFinite(n) || (negative && n > 0))) return original;
      if (rolls.every(n => n === 0)) return '\n';
      const values = rolls.map(Math.abs).sort((a, b) => a - b);
      const display = values.length === 1 ? String(values[0]) : `(${values.join('-')})`;
      return '\n' + percentages[key](display, negative) + '\n';
    })
    .replace(/\s*\/\s*\n|\n\s*\/\s*/g, '\n')
    .replace(/[ \t]*\n\s*/g, '\n')
    .trim();
}
