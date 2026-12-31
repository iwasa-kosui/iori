import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

import { CLIENT_BUILD_PATH } from '../src/clientBuild.ts';

type BuiltFile = Readonly<{ fileName: string; type: 'chunk'; code: string } | { fileName: string; type: 'asset' }>;

/** 同じ中身のビルドは、同じ版になる */
export const clientBuildVersion = (files: readonly BuiltFile[]): string => {
  const hash = createHash('sha256');
  for (const file of files.toSorted((a, b) => a.fileName < b.fileName ? -1 : 1)) {
    hash.update(`${file.fileName}\0${file.type === 'chunk' ? file.code : ''}\0`);
  }
  return hash.digest('hex').slice(0, 12);
};

export const clientBuildPlugin = (): Plugin => ({
  name: 'iori:client-build',
  apply: 'build',
  generateBundle: {
    order: 'post',
    handler(_options, bundle) {
      this.emitFile({
        type: 'asset',
        fileName: CLIENT_BUILD_PATH.slice(1),
        source: JSON.stringify({ version: clientBuildVersion(Object.values(bundle)) }),
      });
    },
  },
});
