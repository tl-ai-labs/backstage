---
'@backstage/frontend-app-api': patch
'@backstage/frontend-plugin-api': patch
'@backstage/core-plugin-api': patch
---

Fixed page links in app root elements during startup in the new frontend system. `useRouteRef` now retries when page routes become available, including for components that use the legacy hook.
