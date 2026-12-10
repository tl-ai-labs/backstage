---
'@backstage/plugin-home-react': patch
---

Home page card extensions now tolerate rendering without an app context by falling back to the default progress indicator and deferring settings translations until settings are shown.
