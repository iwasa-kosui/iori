export const layoutStyle = `
            :root {
              --page: 245 245 245;
              --canvas: 255 255 255;
              --surface: 242 242 242;
              --wash: 233 233 233;
              --thumb: 255 255 255;
              --line: 232 232 232;
              --toggle: 210 210 210;
              --ink: 23 23 23;
              --muted: 92 92 92;
              --faint: 115 115 115;
              --accent: 166 93 66;
              --danger: 185 28 28;
              accent-color: rgb(var(--ink));
            }
            @media (prefers-color-scheme: dark) {
              :root {
                --page: 12 12 12;
                --canvas: 22 22 22;
                --surface: 34 34 34;
                --wash: 43 43 43;
                --thumb: 58 58 58;
                --line: 42 42 42;
                --toggle: 74 74 74;
                --ink: 237 237 237;
                --muted: 170 170 170;
                --faint: 140 140 140;
                --accent: 212 154 130;
                --danger: 248 113 113;
              }
            }
            body {
              font-size: 15px;
              -webkit-font-smoothing: antialiased;
            }
            :focus-visible {
              outline: 2px solid rgb(var(--ink));
              outline-offset: 2px;
            }
            /* 16px 未満の入力欄は、iOS の Safari がフォーカス時に画面を拡大する */
            @media (pointer: coarse) {
              input, textarea, select {
                font-size: 16px !important;
              }
            }
            a, button, input, textarea, select, label, summary {
              transition: color 150ms, background-color 150ms, border-color 150ms, opacity 150ms;
            }
            @keyframes iori-fade {
              from { opacity: 0; }
              to { opacity: 1; }
            }
            .fade-in {
              animation: iori-fade 150ms ease-out;
            }
            @media (prefers-reduced-motion: reduce) {
              *, *::before, *::after {
                transition: none !important;
              }
              .fade-in {
                animation: none;
              }
            }
            input[type='checkbox'][role='switch'] {
              appearance: none;
              position: relative;
              flex-shrink: 0;
              width: 36px;
              height: 20px;
              border-radius: 999px;
              background-color: rgb(var(--toggle));
              cursor: pointer;
            }
            input[type='checkbox'][role='switch']::after {
              content: '';
              position: absolute;
              top: 2px;
              left: 2px;
              width: 16px;
              height: 16px;
              border-radius: 999px;
              background: #fff;
            }
            input[type='checkbox'][role='switch']:checked {
              background-color: rgb(var(--ink));
            }
            input[type='checkbox'][role='switch']:checked::after {
              left: 18px;
              background: rgb(var(--canvas));
            }
            input[type='checkbox'][role='switch']:disabled {
              cursor: default;
              opacity: 0.4;
            }
            .shiki {
              background-color: var(--shiki-light-bg) !important;
              padding: 1rem;
              border-radius: 9px;
              overflow-x: auto;
              font-size: 0.875rem;
              line-height: 1.6;
            }
            .shiki span {
              color: var(--shiki-light);
              background-color: transparent !important;
            }
            @media (prefers-color-scheme: dark) {
              .shiki {
                background-color: var(--shiki-dark-bg) !important;
              }
              .shiki span {
                color: var(--shiki-dark);
              }
            }
`;

export const tailwindConfigScript = `
            tailwind.config = {
              theme: {
                screens: {
                  sm: '640px',
                  md: '900px',
                  lg: '1100px',
                  touch: { raw: '(pointer: coarse)' },
                },
                extend: {
                  colors: {
                    page: 'rgb(var(--page) / <alpha-value>)',
                    canvas: 'rgb(var(--canvas) / <alpha-value>)',
                    surface: 'rgb(var(--surface) / <alpha-value>)',
                    wash: 'rgb(var(--wash) / <alpha-value>)',
                    thumb: 'rgb(var(--thumb) / <alpha-value>)',
                    line: 'rgb(var(--line) / <alpha-value>)',
                    ink: 'rgb(var(--ink) / <alpha-value>)',
                    muted: 'rgb(var(--muted) / <alpha-value>)',
                    faint: 'rgb(var(--faint) / <alpha-value>)',
                    accent: 'rgb(var(--accent) / <alpha-value>)',
                    danger: 'rgb(var(--danger) / <alpha-value>)',
                  },
                  fontSize: {
                    xs: ['12px', '1.5'],
                    sm: ['13px', '1.55'],
                    base: ['15px', '1.65'],
                    lg: ['16px', '1.5'],
                    xl: ['19px', '1.4'],
                    '2xl': ['22px', '1.35'],
                  },
                  fontWeight: {
                    bold: '600',
                  },
                  borderRadius: {
                    md: '9px',
                    lg: '10px',
                    nav: '8px',
                    panel: '14px',
                  },
                  boxShadow: {
                    overlay: '0 4px 20px rgba(0,0,0,0.14)',
                    thumb: '0 0 0 1px rgb(var(--line))',
                  },
                },
              },
            }
          `;
