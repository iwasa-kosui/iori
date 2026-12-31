import eslint from '@eslint/js';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import unusedImports from 'eslint-plugin-unused-imports';
import tseslint from 'typescript-eslint';

const dialogSyntax = {
  selector: 'MemberExpression[object.property.name="window"][property.name=/^(alert|confirm|prompt)$/]',
  message: 'ブラウザー標準のダイアログは使わない',
};
const historySyntax = ['property.name', 'property.value'].map((name) => ({
  selector: `MemberExpression[${name}=/^(pushState|replaceState)$/]`,
  message: '履歴の state を消さないように、src/ui/router/screenUrl.ts の関数を使う',
}));

export default tseslint.config(
  eslint.configs.recommended,
  tseslint.configs.recommended,
  {
    ignores: ['dist/**', 'node_modules/**'],
  },
  {
    plugins: {
      'simple-import-sort': simpleImportSort,
      'unused-imports': unusedImports,
    },
    rules: {
      'simple-import-sort/imports': [
        'error',
        {
          groups: [
            // External packages (node_modules)
            ['^@?\\w'],
            // Relative imports
            ['^\\.'],
          ],
        },
      ],
      'simple-import-sort/exports': 'error',
      'no-restricted-globals': ['error', 'alert', 'confirm', 'prompt'],
      'no-restricted-syntax': ['error', dialogSyntax, ...historySyntax],
      'no-restricted-properties': [
        'error',
        ...['window', 'globalThis', 'self'].flatMap((object) =>
          ['alert', 'confirm', 'prompt'].map((property) => ({ object, property }))
        ),
      ],
      '@typescript-eslint/no-unused-vars': 'off',
      'unused-imports/no-unused-imports': 'error',
      'unused-imports/no-unused-vars': [
        'warn',
        {
          vars: 'all',
          varsIgnorePattern: '^_',
          args: 'after-used',
          argsIgnorePattern: '^_',
        },
      ],
    },
  },
  {
    files: ['src/ui/router/screenUrl.ts', '**/*.test.ts'],
    rules: { 'no-restricted-syntax': ['error', dialogSyntax] },
  },
);
