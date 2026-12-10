---
'@backstage/frontend-app-api': patch
'@backstage/frontend-plugin-api': patch
'@backstage/core-plugin-api': patch
---

Fixed an issue in the new frontend system where app root elements calling `useRouteRef` during startup before app finalization could fail with a missing route path error or remain unresolved after finalization. `useRouteRef` now waits cleanly until app finalization and resolves the route once finalization completes.
