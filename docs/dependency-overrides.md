# Dependency security overrides

The full-tree moderate-severity audit and registry signature checks remain enabled.
These overrides bridge upstream constraints as of December 6, 2026:

- Neon Auth 0.7.0-beta pins Better Auth 1.7.6. Keep `better-auth`, its core,
  and its OAuth provider together on 1.7.7, the first patch for the OAuth
  account takeover and PostgreSQL rate-limit issues. Its remaining adapters
  follow Better Auth's exact patch dependencies.
- React Email Components pins renderer 2.0.6. Renderer 2.2.0 uses html-to-text
  10, which replaces the unpatched deepmerge dependency with deepmerge-ts.
- ESLint and TypeScript ESLint's modern minimatch consumers use 11.0.10
  to address wildcard compilation and escaping vulnerabilities while
  retaining the named export API.
- ESLint's import, React, and accessibility plugins still require minimatch 3's
  callable CommonJS API. Their parent-scoped override uses the local
  `tools/minimatch-compat` adapter, which delegates matching and helpers to the
  same patched minimatch 11.0.10 through an npm alias. A global minimatch 11
  override would break these plugins. No upstream source is copied or patched;
  compatibility tests exercise the API resolved from each plugin and real lint
  enforcement. Minimatch 11 also removed `makeRe`; the adapter supports the
  `.makeRe(pattern).test(path)` call used by `import/no-internal-modules` by
  delegating to `Minimatch.match`, without generating a regular expression.
  Legacy consumers retain minimatch 3's Windows separator handling (unless
  `allowWindowsEscape` is explicit); modern consumers keep their own options.
  Regression tests simulate Windows on every CI host and exercise the real
  import restriction rule and glob exceptions on the native host platform.

Remove each override when its parent accepts patched dependencies and both
the audit and compatibility checks pass. Remove the local adapter and its tests
when all three legacy plugins support the modern minimatch API.

Advisories: [OAuth state account takeover](https://github.com/advisories/GHSA-965c-763c-88jm),
[OAuth proxy account takeover](https://github.com/advisories/GHSA-r4xp-prcw-77qf),
[PostgreSQL rate limits](https://github.com/advisories/GHSA-44jh-23m7-hpcf),
[deepmerge](https://github.com/advisories/GHSA-gcqx-w48m-w2h4),
[minimatch](https://github.com/advisories/GHSA-g3hv-75wg-m249).
