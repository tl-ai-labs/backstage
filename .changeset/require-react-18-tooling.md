---
'@backstage/cli-module-build': minor
'@backstage/cli-module-new': patch
'@backstage/cli-module-test-jest': minor
'@backstage/repo-tools': minor
---

**BREAKING**: Dropped React 17 support across Backstage tooling. The `peer-deps` check now requires React 18 (`^18.0.0`) peer ranges, bundler and Jest configurations no longer inject React 17 fallback detection, and scaffolding templates now specify React 18.
