import js from '@eslint/js';
import babelParser from '@babel/eslint-parser';

export default {
  ...js.configs.recommended,
  languageOptions: {
    parser: babelParser,
    parserOptions: {
      ecmaVersion: '2024',
      sourceType: 'module',
    },
  },
};
