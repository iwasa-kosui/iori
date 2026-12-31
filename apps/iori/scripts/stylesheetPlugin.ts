import { transform } from 'esbuild';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import type { Plugin } from 'vite';

import { layoutStyle } from '../src/layoutAssets.ts';
import { STABLE_STYLESHEET_PATH, STYLESHEET_MANIFEST_PATH } from '../src/stylesheet.ts';

const tailwindConfig = fileURLToPath(new URL('../src/tailwind.config.ts', import.meta.url));

export const buildStylesheet = async (): Promise<string> => {
  // layoutStyle は Tailwind の出力より前に置く。詳細度が同じ指定は utility が勝つ
  const source = `${layoutStyle}\n@tailwind base;\n@tailwind components;\n@tailwind utilities;\n`;
  const { css } = await postcss([tailwindcss(tailwindConfig)]).process(source, { from: undefined });
  return (await transform(css, { loader: 'css', minify: true, charset: 'utf8' })).code;
};

export const stylesheetPlugin = (): Plugin => ({
  name: 'iori:stylesheet',
  apply: 'build',
  async generateBundle() {
    const source = await buildStylesheet();
    const hash = createHash('sha256').update(source).digest('hex').slice(0, 10);
    const fileName = `static/chunks/app-${hash}.css`;
    this.emitFile({ type: 'asset', fileName, source });
    this.emitFile({ type: 'asset', fileName: STABLE_STYLESHEET_PATH.slice(1), source });
    this.emitFile({
      type: 'asset',
      fileName: STYLESHEET_MANIFEST_PATH.slice(1),
      source: JSON.stringify({ href: `/${fileName}` }),
    });
  },
});
