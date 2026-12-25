import type { Config } from 'tailwindcss'

export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}', './worker/**/*.ts'],
  theme: {
    extend: {
      colors: {
        screen: '#141210',   // page background: the dark of a cinema
        card: '#1d1a16',     // raised panels
        cream: '#f3ecd8',    // body text
        marquee: '#f2b134',  // amber marquee bulbs: accents, active state
        muted: '#9a927f',    // metadata
        line: '#2e2a24',     // hairlines
        reel: '#d7263d',     // 35mm / 70mm film badges
        crimson: '#c1121f',  // the D, M and V of the masthead
      },
      fontFamily: {
        display: ['Limelight', 'Georgia', 'serif'],
        serif: ['Georgia', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      keyframes: {
        'sheet-up': { from: { transform: 'translateY(100%)' }, to: { transform: 'translateY(0)' } },
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
      },
      animation: {
        'sheet-up': 'sheet-up 260ms cubic-bezier(0.2, 0.8, 0.2, 1)',
        'fade-in': 'fade-in 180ms ease-out',
      },
    },
  },
  plugins: [],
} satisfies Config
