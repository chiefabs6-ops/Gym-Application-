/** Colours from the Card collector mockup. */
export const INK = '#0A0A0C';
export const PAPER = '#F4F0E8';
export const SOFT = '#D9D5CC';
export const GREEN = '#1FD18A';
export const GOLD = '#F0CB6B';
export const GROUND = '#080A0E';

export type Tier = 'bronze' | 'silver' | 'gold';
export type PackColour = 'red' | 'blue' | 'amber' | 'green';

/** Metal gradient stops, and the line colour engraved on the card. */
export const METAL: Record<Tier, { stops: string[]; line: string }> = {
  bronze: { stops: ['#5E3A22', '#D29563', '#8A5632', '#EDC19A', '#7A4B2C', '#C98A58'], line: '#D29563' },
  silver: { stops: ['#5B6068', '#E6E9EE', '#8C929C', '#FFFFFF', '#6A707A', '#D5D9DF'], line: '#D5D9DF' },
  gold: { stops: ['#7A5717', '#F0CB6B', '#A87A22', '#FFEDB5', '#8A6119', '#E7BC55'], line: '#F0CB6B' },
};
export const METAL_AT = [0, 0.22, 0.46, 0.6, 0.82, 1];

/** Wrapper: dark and light foil. Glow: top left, right and bottom of the table. */
export const PACK: Record<PackColour, { dark: string; light: string; hot: string; glow: [string, string, string] }> = {
  red: { dark: '#7A1D1C', light: '#E8372C', hot: '#FFB347', glow: ['#7E2023', '#6B2440', '#4A2A1C'] },
  blue: { dark: '#17345A', light: '#2F7BE6', hot: '#7FE3FF', glow: ['#184E92', '#0F5064', '#33307A'] },
  amber: { dark: '#5C4010', light: '#E09A1F', hot: '#FFE27A', glow: ['#6B4A10', '#6A3616', '#33401F'] },
  green: { dark: '#1F4038', light: '#17B08A', hot: '#A6FFD0', glow: ['#0C5C49', '#0F4C5C', '#1E3A5F'] },
};
