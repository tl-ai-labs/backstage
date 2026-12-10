---
'@backstage/frontend-plugin-api': patch
'@backstage/frontend-app-api': patch
'@backstage/core-plugin-api': patch
---

Added `appLifecycleApiRef` (`AppLifecycleApi`) to expose the current app startup phase (`'bootstrap'` or `'finalized'`) and updated `useRouteRef` to observe app finalization so app root elements calling `useRouteRef` during startup no longer crash with "No path for routeRef" and resolve page routes once the app is finalized.
