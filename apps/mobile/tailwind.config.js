/**
 * Design tokens. Mirrored for non-className props (icon colors, styles) in src/theme.ts.
 * Keep both files in sync.
 */
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        // Glow look (ROADMAP 1.7, "A + tweaks"): near-black ground behind a glow layer (GlowBackground),
        // smoked-glass cards (raised) with a lighter top edge (highlight), see-through inner fills (elevated).
        // DEFAULT stays opaque: it is also the dark text/icon colour on green buttons. Sheets and pop-ups
        // use the opaque `sheet` so text over the scrim stays readable.
        surface: {
          DEFAULT: '#080A0E',
          raised: 'rgba(14,18,24,0.55)',
          elevated: 'rgba(255,255,255,0.10)',
          border: 'rgba(255,255,255,0.09)',
          highlight: 'rgba(255,255,255,0.15)',
          sheet: '#14181F',
        },
        accent: { DEFAULT: '#10B981', soft: '#10B98126', muted: '#064E3B' },
        action: '#0066FF',
        ink: { DEFAULT: '#F4F4F5', muted: '#A1A1AA', subtle: '#8E8E96', faint: '#71717A' },
        pr: '#F59E0B',
        // Supersets / circuits (labels A1, A2, links).
        superset: '#60A5FA',
        settype: { warmup: '#FBBF24', drop: '#A78BFA', failure: '#F87171' },
        // Food tracking macro colours (protein / carbs / fat bars).
        macro: { protein: '#60A5FA', carbs: '#FBBF24', fat: '#A78BFA' },
      },
      borderRadius: { card: '16px' },
      // Big titles only (screen titles, timers, the calories-left figure). Embedded by the expo-font plugin
      // and loaded at startup; the family name is the file name. Body text stays the system font.
      fontFamily: { display: ['BricolageGrotesque_800ExtraBold'] },
    },
  },
  plugins: [],
};
