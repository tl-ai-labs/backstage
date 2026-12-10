---
'@backstage/plugin-scaffolder-react': minor
---

Added support for cross-step conditional fields in the Scaffolder form wizard, allowing JSON Schema `dependencies` and `if`/`then`/`else` conditions to reference answers from earlier steps and automatically pruning inactive conditional fields when earlier answers change.
