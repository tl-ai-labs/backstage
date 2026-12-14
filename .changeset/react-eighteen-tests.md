---
'@backstage/test-utils': major
---

**BREAKING** React 18 and React DOM 18 are now required. If you use React 17, follow the [React 18 migration guide](https://backstage.io/docs/tutorials/react18-migration/) before upgrading.

Remove the `legacyRoot` option from calls to `renderInTestApp` and `renderWithEffects` and remove any imports of `LegacyRootOption`. Both helpers now use React 18 roots.
