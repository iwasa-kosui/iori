import type { Config } from 'tailwindcss';

export default {
  content: {
    relative: true,
    files: [
      './src/ui/**/*.{ts,tsx}',
      './src/{errorPage,workerPageFallback}.ts',
      './src/workerPageNav.tsx',
      '!./src/**/*.test.{ts,tsx}',
    ],
  },
  // 連合先の HTML が持つ class。画面のコードには単独で現れない
  safelist: ['invisible'],
  theme: {
    screens: {
      sm: '640px',
      md: '861px',
      lg: '1100px',
      touch: { raw: '(pointer: coarse)' },
    },
    extend: {
      colors: {
        bg: 'rgb(var(--bg) / <alpha-value>)',
        paper: 'rgb(var(--paper) / <alpha-value>)',
        field: 'rgb(var(--field) / <alpha-value>)',
        ink: 'rgb(var(--ink) / <alpha-value>)',
        muted: 'rgb(var(--muted) / <alpha-value>)',
        accent: {
          DEFAULT: 'rgb(var(--accent) / <alpha-value>)',
          hover: 'rgb(var(--accent-hover) / <alpha-value>)',
        },
        like: 'rgb(var(--like) / <alpha-value>)',
        line: 'rgb(var(--line) / <alpha-value>)',
        danger: 'rgb(var(--danger) / <alpha-value>)',
      },
      fontSize: {
        xs: ['12px', '1.5'],
        sm: ['13px', '1.55'],
        base: ['15px', '1.65'],
        lg: ['16px', '1.5'],
        xl: ['20px', '1.4'],
        '2xl': ['22px', '1.35'],
      },
      borderRadius: {
        md: '12px',
        lg: '16px',
        nav: '12px',
        panel: '16px',
        card: '16px',
        dialog: '20px',
      },
      boxShadow: {
        card: 'var(--shadow)',
        overlay: 'var(--glass-shadow)',
      },
    },
  },
} satisfies Config;
