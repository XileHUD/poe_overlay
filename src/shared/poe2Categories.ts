// The clipboard and the Bases panel must open the same modifier file.
const shieldClasses: Record<string, string> = {
  'Tower Shields': 'Shields_str',
  Targes: 'Shields_str_dex',
  'Crest Shields': 'Shields_str_int'
};

export function poe2ModifierCategory(itemClass: string, name: string): string | undefined {
  const category = itemClass.replace(/_/g, ' ');
  if (Object.prototype.hasOwnProperty.call(shieldClasses, category)) return shieldClasses[category];
  if (category === 'Traps' || category === 'Talismans') return category;
  if (/^Augments?$/.test(category)) return 'Augments';
  if (/^Coins?$/.test(category) && /Prospero's Coin/i.test(name)) return 'Prosperos_Coin';
  if (/^Tablets?$/.test(category)) {
    const match = /\b(abyss|breach|expedition|delirium|ritual|overseer|temple|irradiated) (?:precursor )?tablet\b/i.exec(name);
    if (match) return match[1][0].toUpperCase() + match[1].slice(1).toLowerCase() + '_Tablet';
    if (/precursor tablet/i.test(name)) return 'Irradiated_Tablet';
  }
  if (category === 'Jewels') {
    const match = /\b(time[- ]lost )?(ruby|sapphire|emerald|diamond)\b/i.exec(name);
    if (match) return (match[1] ? 'Time-Lost_' : '') + match[2][0].toUpperCase() + match[2].slice(1).toLowerCase();
  }
}
