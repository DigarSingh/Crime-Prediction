/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Public Sans"', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        canvas: 'var(--bg-canvas)',
        surface: 'var(--bg-surface)',
        subtle: 'var(--bg-subtle)',
        rail: 'var(--bg-rail)',
        ink: 'var(--text-primary)',
        'ink-secondary': 'var(--text-secondary)',
        'ink-muted': 'var(--text-muted)',
        line: 'var(--border-subtle)',
        'line-strong': 'var(--border-strong)',
        accent: 'var(--accent)',
        'accent-hover': 'var(--accent-hover)',
        'accent-soft': 'var(--accent-soft)',
        'risk-high': 'var(--risk-high)',
        'risk-high-soft': 'var(--risk-high-soft)',
        'risk-med': 'var(--risk-med)',
        'risk-med-soft': 'var(--risk-med-soft)',
        'risk-low': 'var(--risk-low)',
        'risk-low-soft': 'var(--risk-low-soft)',
      },
      boxShadow: {
        plane: 'var(--shadow-plane)',
        raised: 'var(--shadow-raised)',
      },
    },
  },
  plugins: [],
};
