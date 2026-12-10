---
'@backstage/plugin-scaffolder-react': minor
---

Added support for cross-step conditional fields in the Scaffolder form wizard. Template authors can now use JSON Schema `dependencies` and `if`/`then`/`else` conditions in a step to show, hide, or require fields based on answers from earlier steps. When an earlier answer changes so a conditional field no longer applies, its stale value is omitted from the Review step and final submission.
