import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', 'test-dist/', 'test/e2e/support/baseline/', 'node_modules/', 'playwright-report/', 'test-results/', 'screenshots/', 'site/.vitepress/dist/', 'site/.vitepress/cache/'] },
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_' }],
      eqeqeq: ['error', 'always'],
    },
  },
  {
    // Text from diagram sources may come from other people; the library only ever sets it as text.
    files: ['src/**/*.ts'],
    rules: {
      'no-restricted-syntax': ['error',
        { selector: 'AssignmentExpression > MemberExpression.left[property.name=/^(innerHTML|outerHTML)$/]', message: 'Set text with textContent; do not parse HTML.' },
        { selector: 'CallExpression[callee.property.name=/^(insertAdjacentHTML|write|writeln)$/]', message: 'Do not parse HTML.' },
        { selector: 'CallExpression[callee.name=/^(fetch|eval)$/]', message: 'The library makes no network requests and runs no strings as code.' },
        { selector: 'NewExpression[callee.name=/^(XMLHttpRequest|WebSocket|EventSource|Function)$/]', message: 'The library makes no network requests and runs no strings as code.' },
      ],
    },
  },
);
