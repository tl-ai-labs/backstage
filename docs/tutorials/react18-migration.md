---
id: react18-migration
title: Migrating to React 18
description: A guide to migrating your project to React 18
---

Backstage frontend packages require React 18. If your app uses React 17, upgrade React, React DOM, and your test dependencies together before updating Backstage.

## Upgrading to React 18

### Backstage Instance

To migrate a Backstage instance to React 18, follow these steps:

1. Modify the `resolutions` section in your root `package.json` to reference version 18 of `@types/react` and `@types/react-dom`:

   ```json title="package.json"
     "resolutions": {
       // highlight-remove-start
       "@types/react": "^17",
       "@types/react-dom": "^17",
       // highlight-remove-end
       // highlight-add-start
       "@types/react": "^18",
       "@types/react-dom": "^18",
       // highlight-add-end
     },
   ```

2. Update the `react` and `react-dom` dependencies in `packages/app/package.json`:

   ```json title="packages/app/package.json"
     "dependencies": {
       ...
       // highlight-remove-start
       "react": "^17.0.2",
       "react-dom": "^17.0.2",
       // highlight-remove-end
       // highlight-add-start
       "react": "^18.0.2",
       "react-dom": "^18.0.2",
       // highlight-add-end
       ...
     },
   ```

3. Adjust `packages/app/src/index.tsx` to use the `react-dom/client` API for rendering:

   ```tsx title="packages/app/src/index.tsx"
   import '@backstage/cli/asset-types';
   // highlight-remove-next-line
   import ReactDOM from 'react-dom';
   // highlight-add-next-line
   import ReactDOM from 'react-dom/client';
   import App from './App';

   // highlight-remove-next-line
   ReactDOM.render(<App />, document.getElementById('root'));
   // highlight-add-next-line
   ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
   ```

### Backstage Frontend Plugin

1. Update the `devDependencies` and `peerDependencies` for `react`, `react-dom`, and `@types/react` in your plugin's `package.json`:

   ```json title="plugins/<plugin-name>/package.json"
     "devDependencies": {
       ...
       // highlight-remove-start
       "@types/react": "^17.0.0 || ^18.0.0",
       "react": "^17.0.0 || ^18.0.0",
       "react-dom": "^17.0.0 || ^18.0.0",
       // highlight-remove-end
       // highlight-add-start
       "@types/react": "^18.0.0",
       "react": "^18.0.2",
       "react-dom": "^18.0.2",
       // highlight-add-end
       ...
     },
   ```

   ```json title="plugins/<plugin-name>/package.json"
     "peerDependencies": {
       ...
       // highlight-remove-start
       "@types/react": "^17.0.0 || ^18.0.0",
       "react": "^17.0.0 || ^18.0.0",
       "react-dom": "^17.0.0 || ^18.0.0",
       // highlight-remove-end
       // highlight-add-start
       "@types/react": "^18.0.0",
       "react": "^18.0.0",
       "react-dom": "^18.0.0",
       // highlight-add-end
       ...
     },
   ```

Keep `@types/react` optional in `peerDependenciesMeta`. Run `yarn install` to update your lockfile.

## TypeScript Errors

Run `yarn tsc:full` to check your project. The [React 18 type changes](https://github.com/DefinitelyTyped/DefinitelyTyped/pull/56210) include a summary of breaking changes and a codemod to help with migration.

## Migrating Tests

Remove the `legacyRoot` option from calls to `renderInTestApp` and `renderWithEffects` in `@backstage/test-utils`. Both helpers use React 18 roots. Remove any imports of `LegacyRootOption`. If a test expects an immediate update, use a query such as `await screen.findByText(...)` to wait for the result.

### Dependency Upgrades

To get the tests working again we need to update `@testing-library/react` to at least v13, although while at it is sensible to move at least all the way to v14 since the additional breaking changes have low impact. For more information on the changes in v13, see the [release notes](https://github.com/testing-library/react-testing-library/releases/tag/v13.0.0).

In addition to bumping `@testing-library/react` you also need to remove the `@testing-library/react-hooks` package, since it is now included in `@testing-library/react` itself. You can find more information on this change in the `@testing-library/react-hooks` [README.md](https://github.com/testing-library/react-hooks-testing-library?tab=readme-ov-file#a-note-about-react-18-support).

The following search-and-replace RegEx patterns may by helpful in updating your `package.json` files:

Find: `"@testing-library/react": ".*"`<br>
Replace: `"@testing-library/react": "^14.0.0"`

Find: `"@testing-library/react-hooks": ".*",?`<br>
Replace: `<nothing>`

### Test Updates

Once you have installed the new versions of the dependencies this turns into a fairly mechanical process of updating the tests. Use your own favorite method for this, running all tests once to find the breakages and then focusing on one test file at a time was fairly smooth.

When updating the tests in the Backstage project we found the following patterns to be useful:

- Many existing `act(...)` calls can be removed, it is built into most testing utilities like `waitFor`, `.findBy*`, and `@testing-library/user-event`.
- Use `.findBy*` to wait for elements to appear.
- Use `waitFor(...)` to wait for any other expected state changes or multiple elements.
- Use `@testing-library/user-event` for user interactions.
- The `renderHook` API has changes in several ways:
  - It no longer returns `waitForValueToChange` or `waitForNextUpdate`, you'll likely want to use `waitFor` instead.
  - It now throws errors rather than returns them as part of the result.
  - It no longer forwards `initialProps` to the `wrapper`, a workaround for this is provided in the [docs](https://testing-library.com/docs/react-testing-library/api/#renderhook-options-initialprops).
- Waiting for mock functions to be called by a component and then expecting render state to be updated is no longer reliable.
- Rendered components often don't immediately update on user input, it's more common to need to use `waitFor` or other utilities to wait for the expected state to be reached.

You can also refer to the test changes in this [PR](https://github.com/backstage/backstage/pull/20598/files?file-filters%5B%5D=.ts&file-filters%5B%5D=.tsx), which was the migration to React 18 for the Backstage project itself.

Best of luck! For question please join the [community Discord](https://discord.gg/backstage-687207715902193673). If you think this documentation could be improved we welcome you to [open an issue](https://github.com/backstage/backstage/issues/new/choose) or submit a pull request.
