import hooks from 'eslint-plugin-react-hooks';
import sonar from 'eslint-plugin-sonarjs';
import { defineConfig } from 'eslint/config';
import ts from 'typescript-eslint';

export default defineConfig({
  files: ['src/**/*.{ts,tsx}'],
  ignores: ['src/__tests__/**', 'src/__mocks__/**', '**/*.d.ts'],
  extends: [ts.configs.strictTypeChecked],
  languageOptions: { parserOptions: { projectService: true } },
  plugins: { hooks, sonar },
  linterOptions: { reportUnusedDisableDirectives: 'error' },
  rules: {
    'hooks/rules-of-hooks': 'error',
    'sonar/cognitive-complexity': ['error', 20],
    'sonar/no-all-duplicated-branches': 'error',
    'sonar/no-commented-code': 'error',
    'sonar/no-duplicated-branches': 'error',
    'sonar/no-identical-functions': 'error',
    'sonar/no-nested-conditional': 'error',
    'sonar/no-redundant-jump': 'error',
    'max-depth': ['error', 3],
    'max-params': ['error', 6],
    'no-warning-comments': 'error',
    '@typescript-eslint/no-confusing-void-expression': [
      'error',
      { ignoreArrowShorthand: true, ignoreVoidReturningFunctions: true },
    ],
    '@typescript-eslint/no-misused-promises': [
      'error',
      { checksVoidReturn: false },
    ],
    '@typescript-eslint/no-unsafe-type-assertion': 'error',
    '@typescript-eslint/restrict-template-expressions': [
      'error',
      { allowNumber: true },
    ],
    '@typescript-eslint/switch-exhaustiveness-check': [
      'error',
      { considerDefaultExhaustiveForUnions: true },
    ],
  },
});
