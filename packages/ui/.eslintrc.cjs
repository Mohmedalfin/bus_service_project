// Aturan ESLint untuk semua kode React di repo ini; aplikasi frontend memakai file ini lewat `extends`.
module.exports = {
  env: { browser: true, es2022: true, node: false, commonjs: false },
  parserOptions: { ecmaVersion: 2022, sourceType: 'module', ecmaFeatures: { jsx: true } },
  extends: ['eslint:recommended', 'plugin:react/recommended', 'plugin:react/jsx-runtime', 'plugin:react-hooks/recommended'],
  settings: { react: { version: '18.3' } },
  rules: { 'react/prop-types': 'off' },
  overrides: [
    { files: ['src/**/*.jsx'], rules: {} },
    { files: ['vite.config.js', 'vitest.config.js'], env: { node: true } },
    { files: ['src/**/*.spec.js', 'src/**/*.spec.jsx', 'src/test/**/*.js', 'src/testing/**/*.js'], env: { node: true } }
  ]
};
