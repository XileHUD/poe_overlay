// Keep the buttons, renderer filters and main-process aggregates in sync.
export const POE2_ESSENCES = ['essence', 'perfect_essence'];
export const POE2_CORRUPTIONS = ['corrupted', 'corruption_upgrade'];
export const POE2_AUGMENTS = ['socketable', 'bonded'];
export const POE2_PRIMARY_TOGGLES = [
  { id: 'toggleAll', label: 'All', domain: 'all' },
  { id: 'toggleBase', label: 'Base', domain: 'normal' },
  { id: 'toggleDesecrated', label: 'Dese', domain: 'desecrated', description: 'Desecrated modifiers' },
  { id: 'toggleEssence', label: 'Ess', domain: POE2_ESSENCES, description: 'Essences and alloys' },
  { id: 'toggleCorrupted', label: 'Corr', domain: POE2_CORRUPTIONS, description: 'Corruption and Orb of Sacrifice' }
];
export const POE2_OVERFLOW_TOGGLES = [
  { id: 'toggleBloodmarks', label: 'Bloodmarks', domain: 'bloodmark' },
  { id: 'toggleAugments', label: 'Augments', domain: POE2_AUGMENTS },
  { id: 'toggleBreach', label: 'Breach', domain: ['breach_otherworldly', 'breach_minion', 'breach_caster'] },
  { id: 'toggleExpedition', label: 'Expedition', domain: ['chronomancy', 'marksman', 'decay', 'soul', 'destruction', 'berserking'] },
  { id: 'toggleLiquid', label: 'Liquid Emotions', domain: 'liquid' }
];
