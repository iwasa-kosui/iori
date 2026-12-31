export const layoutStyle = `
            :root {
              --bg: 245 240 231;
              --paper: 255 252 248;
              --field: 246 240 231;
              --ink: 59 48 42;
              --muted: 117 103 93;
              --accent: 166 93 66;
              --accent-hover: 149 81 58;
              --like: 192 101 71;
              --line: 230 220 204;
              --glow: 244 220 203;
              --danger: 179 38 30;
              --switch-off: #a3958a;
              --banner: 228 197 178;
              --shadow: 0 1px 2px #5a321e0a, 0 6px 20px #5a321e0d;
              --glass-alpha: .84;
              --sheen: #ffffff80;
              --glass-shadow: inset 0 1px 0 #ffffffe6, inset 0 0 0 1px #ffffff66, 0 2px 6px #3c322d0f, 0 12px 32px #3c322d24;
              /* 地の上では field と input が地の色に紛れるので、カードの中だけ field に切り替える */
              --soft: var(--line);
              --in: var(--paper);
              color-scheme: light dark;
              accent-color: rgb(var(--accent));
            }
            @media (prefers-color-scheme: dark) {
              :root {
                --bg: 27 22 19;
                --paper: 39 32 28;
                --field: 49 40 35;
                --ink: 240 232 223;
                --muted: 179 163 150;
                --accent: 181 106 78;
                --accent-hover: 194 122 94;
                --like: 224 141 111;
                --line: 70 58 51;
                --glow: 59 38 29;
                --danger: 248 113 113;
                --banner: 74 53 42;
                --shadow: 0 0 #0000;
                --glass-alpha: .8;
                --sheen: #ffffff14;
                --glass-shadow: inset 0 1px 0 #ffffff3d, inset 0 0 0 1px #ffffff0d, 0 2px 6px #00000059, 0 12px 32px #00000073;
              }
            }
            /* Tailwind の preflight より後に効かせるため、詳細度を1段上げる */
            html body {
              margin: 0;
              min-height: 100vh;
              overflow-x: clip;
              color: rgb(var(--ink));
              font: 15px/1.65 system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif;
              background: radial-gradient(620px 420px at 94% -60px, rgb(var(--glow)), transparent) no-repeat rgb(var(--bg));
              -webkit-font-smoothing: antialiased;
            }
            :focus-visible {
              outline: 2px solid rgb(var(--accent));
              outline-offset: 2px;
            }
            main:focus {
              outline: 0;
            }
            [data-kbd-item]:focus {
              outline: 0;
            }
            [data-kbd-item][data-kbd-selected] {
              outline: 2px solid rgb(var(--accent));
              outline-offset: -2px;
            }
            /* 16px 未満の入力欄は、iOS の Safari がフォーカス時に画面を拡大する */
            @media (pointer: coarse) {
              input, textarea, select {
                font-size: 16px !important;
              }
            }
            a, button, input, textarea, select {
              transition: color .12s, background-color .12s;
            }
            @keyframes iori-fade {
              from { opacity: 0; }
              to { opacity: 1; }
            }
            @keyframes iori-pop {
              from { opacity: 0; transform: scale(.97); }
            }
            .fade-in {
              animation: iori-fade 150ms ease-out;
            }
            input[type='checkbox'][role='switch'] {
              appearance: none;
              position: relative;
              flex-shrink: 0;
              width: 48px;
              height: 28px;
              margin: 0;
              border-radius: 14px;
              background-color: var(--switch-off);
              cursor: pointer;
              transition: background-color .15s;
            }
            input[type='checkbox'][role='switch']::after {
              content: '';
              position: absolute;
              top: 3px;
              left: 3px;
              width: 22px;
              height: 22px;
              border-radius: 50%;
              background: #fff;
              transition: transform .15s;
            }
            input[type='checkbox'][role='switch']:checked {
              background-color: rgb(var(--accent));
            }
            input[type='checkbox'][role='switch']:checked::after {
              transform: translateX(20px);
            }
            input[type='checkbox'][role='switch']:disabled {
              cursor: default;
              opacity: 0.5;
            }

            /* ガラス(浮いている部品だけに使う)。値の出所は Once UI (MIT, Copyright (c) 2024-2026 Dopler) */
            .glass {
              background: linear-gradient(180deg, var(--sheen), transparent 96px) rgb(var(--paper) / var(--glass-alpha));
              -webkit-backdrop-filter: blur(12px) saturate(1.6);
              backdrop-filter: blur(12px) saturate(1.6);
              box-shadow: var(--glass-shadow);
            }
            @media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
              .glass {
                background: rgb(var(--paper));
                -webkit-backdrop-filter: none;
                backdrop-filter: none;
                border: 1px solid rgb(var(--line));
              }
            }

            .shell {
              display: grid;
              grid-template-columns: 212px minmax(0, 600px);
              justify-content: center;
              column-gap: 44px;
              max-width: 920px;
              margin: 0 auto;
              padding: 0 24px;
            }
            .shell-wide {
              grid-template-columns: 212px minmax(0, 800px);
              max-width: 1120px;
              --save-offset: 230px;
            }
            .shell-solo {
              display: block;
              max-width: 648px;
            }
            .shell > main {
              min-width: 0;
              padding: 26px 0 48px;
            }
            .side {
              position: sticky;
              top: 0;
              display: flex;
              flex-direction: column;
              height: 100vh;
              height: 100dvh;
              overflow-y: auto;
              padding: 26px 0 20px;
            }
            .side a:focus-visible {
              outline-offset: -2px;
            }
            .tab-bar, .fab {
              position: fixed;
              z-index: 40;
              bottom: max(12px, env(safe-area-inset-bottom));
              display: none;
              height: 60px;
              border-radius: 30px;
            }
            .tab-bar {
              left: max(12px, env(safe-area-inset-left));
              right: max(84px, calc(env(safe-area-inset-right) + 72px));
              justify-content: space-around;
              padding: 4px;
            }
            .no-fab .tab-bar {
              right: max(12px, env(safe-area-inset-right));
            }
            .tab-bar a {
              position: relative;
              display: grid;
              flex: 1;
              place-items: center;
              border-radius: 26px;
            }
            .tab-bar a[aria-current] {
              background: rgb(var(--ink) / .1);
            }
            .fab {
              right: max(12px, env(safe-area-inset-right));
              width: 60px;
              place-items: center;
            }
            .nav-count {
              min-width: 20px;
              padding: 0 6px;
              border-radius: 10px;
              background: rgb(var(--accent));
              color: #fff;
              font-size: 12px;
              font-weight: 700;
              line-height: 20px;
              text-align: center;
              pointer-events: none;
            }
            .side .nav-count {
              margin-left: auto;
            }
            .tab-bar .nav-count {
              position: absolute;
              top: 5px;
              left: 54%;
              min-width: 17px;
              padding: 0 4px;
              font-size: 11px;
              line-height: 17px;
            }
            .nav-count[hidden] + .nav-count-suffix {
              display: none;
            }
            @media (max-width: 860px) {
              .shell {
                display: block;
                max-width: 640px;
                padding: 0 12px;
              }
              .shell > main {
                padding: 14px 0 48px;
              }
              .shell:not(.shell-solo) > main {
                padding-bottom: calc(130px + env(safe-area-inset-bottom));
              }
              .side {
                display: none;
              }
              .tab-bar {
                display: flex;
              }
              .fab {
                display: grid;
              }
              .no-fab .fab {
                display: none;
              }
            }

            .popup {
              position: fixed;
              z-index: 100;
              inset: auto;
              margin: 0;
              border: 0;
              overflow: visible;
              color: rgb(var(--ink));
              --soft: var(--field);
            }
            .popup-menu {
              width: max-content;
              min-width: 224px;
              max-width: calc(100vw - 24px);
              padding: 5px;
              border-radius: 18px;
              transform-origin: top right;
              animation: iori-pop .15s cubic-bezier(.23, 1, .32, 1);
            }
            .toast {
              top: max(18px, env(safe-area-inset-top));
              left: 50%;
              width: max-content;
              max-width: calc(100vw - 32px);
              padding: 10px 20px;
              border-radius: 21px;
              font-weight: 600;
              transform: translateX(-50%);
              animation: iori-fade .15s;
            }
            .toast-error {
              color: rgb(var(--danger));
            }
            .save-bar {
              position: fixed;
              z-index: 50;
              bottom: 20px;
              left: calc(50% + var(--save-offset, 128px));
              display: flex;
              align-items: center;
              gap: 8px;
              padding: 9px 9px 9px 20px;
              border-radius: 21px;
              white-space: nowrap;
              transform: translateX(-50%);
              --soft: var(--field);
            }
            .save-bar > span {
              margin-right: 18px;
              font-weight: 600;
            }
            .shell > main:has(.save-bar) {
              padding-bottom: 96px;
            }
            main:has(.save-bar) [role='alert'] {
              scroll-margin-bottom: 96px;
            }
            @media (max-width: 860px) {
              .save-bar {
                right: 12px;
                bottom: calc(max(12px, env(safe-area-inset-bottom)) + 72px);
                left: 12px;
                transform: none;
              }
              .save-bar > span {
                margin-right: auto;
              }
              .shell:not(.shell-solo) > main:has(.save-bar) {
                padding-bottom: calc(160px + env(safe-area-inset-bottom));
              }
              main:has(.save-bar) [role='alert'] {
                scroll-margin-bottom: calc(160px + env(safe-area-inset-bottom));
              }
            }

            /* 会話は入力欄を画面の下に置く。高さと余白は main の上下の余白に合わせる */
            .chat {
              display: flex;
              flex-direction: column;
              min-height: calc(100dvh - 74px);
            }
            .chat-composer {
              position: sticky;
              bottom: 16px;
              z-index: 30;
              margin-top: auto;
            }
            @media (max-width: 860px) {
              .chat {
                min-height: calc(100dvh - 14px - max(12px, env(safe-area-inset-bottom)) - 68px);
                margin-bottom: calc(max(12px, env(safe-area-inset-bottom)) + 68px - 130px - env(safe-area-inset-bottom));
              }
              .chat-composer {
                bottom: calc(max(12px, env(safe-area-inset-bottom)) + 68px);
              }
            }

            .shiki {
              background-color: var(--shiki-light-bg) !important;
              padding: 1rem;
              border-radius: 12px;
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
            @media (prefers-reduced-motion: reduce) {
              *, *::before, *::after {
                animation: none !important;
                transition: none !important;
              }
            }
`;

export const tailwindConfigScript = `
            tailwind.config = {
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
            }
          `;
