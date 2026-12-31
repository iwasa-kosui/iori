import type { Plugin } from 'vite';

const HELPER_ID = '\0vite/preload-helper.js';

/** modulePreload を使わないので、vite が import() を包む部品を、呼び出すだけの関数に替える */
export const plainDynamicImportPlugin = (): Plugin => ({
  name: 'iori:plain-dynamic-import',
  apply: 'build',
  enforce: 'pre',
  load: (id) => id === HELPER_ID ? 'export const __vitePreload = (load) => load();' : undefined,
});
