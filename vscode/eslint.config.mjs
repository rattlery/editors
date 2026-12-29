import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', 'out/', 'grammar/'] },
  js.configs.all,
  tseslint.configs.all,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    rules: {
      // Each name keeps its own declaration, so a diff shows one change per line.
      'one-var': 'off',
      // Keys are written in the order they are read, such as name before version.
      'sort-keys': 'off',
      // Imports are grouped by origin, which this rule cannot express.
      'sort-imports': 'off',
      // TypeScript already stops a shadowed undefined, and VS Code's API speaks it.
      'no-undefined': 'off',
      // A two-way choice reads best as one expression.
      'no-ternary': 'off',
      // VS Code's and Node's own types are mutable, so no caller could satisfy it.
      '@typescript-eslint/prefer-readonly-parameter-types': 'off',
      '@typescript-eslint/no-magic-numbers': ['error', { ignore: [0, 1] }],
      '@typescript-eslint/no-floating-promises': [
        'error',
        { allowForKnownSafeCalls: [{ from: 'package', name: ['test'], package: 'node:test' }] },
      ],
      '@typescript-eslint/naming-convention': [
        'error',
        { selector: 'default', format: ['camelCase'] },
        { selector: 'import', format: ['camelCase', 'PascalCase'] },
        { selector: 'variable', format: ['camelCase', 'UPPER_CASE'] },
        {
          selector: 'parameter',
          format: ['camelCase'],
          modifiers: ['unused'],
          leadingUnderscore: 'allow',
        },
        { selector: 'typeLike', format: ['PascalCase'] },
        { selector: 'objectLiteralProperty', format: ['camelCase', 'UPPER_CASE'] },
        { selector: 'objectLiteralProperty', format: null, modifiers: ['requiresQuotes'] },
      ],
    },
  },
  {
    files: ['test/**', 'e2e/**'],
    rules: {
      // The numbers a test expects are what it says.
      '@typescript-eslint/no-magic-numbers': 'off',
      // A test gives a loose value the shape it then asserts.
      '@typescript-eslint/no-unsafe-type-assertion': 'off',
      // Each case builds on the one before it, so they run in turn.
      'no-await-in-loop': 'off',
    },
  },
  {
    files: ['test/fake/**'],
    rules: {
      // The fake spells VS Code's own names, such as TaskGroup.Build.
      '@typescript-eslint/naming-convention': 'off',
      // One module stands in for the whole vscode module, classes and all.
      'max-classes-per-file': 'off',
      // VS Code's constructors take these parameters, so the fake takes them too.
      '@typescript-eslint/max-params': 'off',
      '@typescript-eslint/parameter-properties': 'off',
      // The fake is only as typed as its callers need, checked against the real API by tsc.
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      '@typescript-eslint/require-types-exports': 'off',
    },
  },
  {
    files: ['**/*.mjs'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: { process: 'readonly' } },
    rules: {
      // Plain JavaScript has nowhere to write a type.
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
    },
  },
);
