/*
 * Copyright 2023 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import type { JsonObject, JsonValue } from '@backstage/types';
import {
  retrieveSchema,
  type FieldValidation,
  type RJSFSchema,
  type ValidatorType,
} from '@rjsf/utils';
import type { ParsedTemplateSchema } from '../../hooks/useTemplateSchema';
import { FormValidation } from './createAsyncValidators';

function isFieldValidation(error: any): error is FieldValidation {
  return !!error && '__errors' in error;
}

export function hasErrors(errors?: FormValidation): boolean {
  if (!errors) {
    return false;
  }

  for (const error of Object.values(errors)) {
    if (isFieldValidation(error)) {
      if ((error.__errors ?? []).length > 0) {
        return true;
      }

      continue;
    }

    if (hasErrors(error)) {
      return true;
    }
  }

  return false;
}

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Collects all top-level property keys that a step schema can define, including
 * properties declared inside conditional branches (`dependencies`, `then`, `else`,
 * `allOf`, `oneOf`, `anyOf`). Condition-only `if` blocks are intentionally skipped.
 */
export function collectSchemaPropertyKeys(
  schema: JsonObject | undefined,
  ignoreKeys: ReadonlySet<string> = new Set(),
): Set<string> {
  const keys = new Set<string>();
  if (!schema || !isObject(schema)) {
    return keys;
  }

  if (isObject(schema.properties)) {
    for (const key of Object.keys(schema.properties)) {
      if (!ignoreKeys.has(key)) {
        keys.add(key);
      }
    }
  }

  if (isObject(schema.dependencies)) {
    for (const [depKey, depValue] of Object.entries(schema.dependencies)) {
      if (isObject(depValue)) {
        const nestedIgnore = new Set(ignoreKeys);
        nestedIgnore.add(depKey);
        for (const key of collectSchemaPropertyKeys(depValue, nestedIgnore)) {
          keys.add(key);
        }
      }
    }
  }

  for (const branchKey of ['then', 'else'] as const) {
    const branch = schema[branchKey];
    if (isObject(branch)) {
      for (const key of collectSchemaPropertyKeys(branch, ignoreKeys)) {
        keys.add(key);
      }
    }
  }

  for (const arrayKey of ['allOf', 'oneOf', 'anyOf'] as const) {
    const branches = schema[arrayKey];
    if (Array.isArray(branches)) {
      for (const branch of branches) {
        if (isObject(branch)) {
          for (const key of collectSchemaPropertyKeys(branch, ignoreKeys)) {
            keys.add(key);
          }
        }
      }
    }
  }

  return keys;
}

function stripPropertyKey(schema: JsonObject, keyToStrip: string): JsonObject {
  if (!isObject(schema.properties) || !(keyToStrip in schema.properties)) {
    return schema;
  }
  const { [keyToStrip]: _removed, ...remainingProps } = schema.properties;
  return {
    ...schema,
    properties: remainingProps,
  };
}

/**
 * Resolves JSON Schema `dependencies` that reference properties defined in
 * earlier wizard steps. RJSF skips `dependencies` whose trigger key is not in
 * the current step's `properties`; converting cross-step dependencies into
 * `allOf` / `required` (and selecting matching `oneOf` branches without
 * re-rendering the earlier-step field) allows both RJSF rendering and AJV
 * validation to evaluate them against accumulated `formData`.
 */
export function resolveCrossStepSchema(
  schema: JsonObject,
  earlierStepKeys: ReadonlySet<string>,
  formData: Record<string, JsonValue>,
  validator: ValidatorType,
): JsonObject {
  if (!isObject(schema) || earlierStepKeys.size === 0) {
    return schema;
  }

  const ownPropertyKeys = new Set(
    isObject(schema.properties) ? Object.keys(schema.properties) : [],
  );

  let changed = false;
  let nextSchema: JsonObject = schema;

  // Recursively resolve nested cross-step dependencies in then/else/allOf.
  for (const branchKey of ['then', 'else'] as const) {
    const branch = nextSchema[branchKey];
    if (isObject(branch)) {
      const resolvedBranch = resolveCrossStepSchema(
        branch,
        earlierStepKeys,
        formData,
        validator,
      );
      if (resolvedBranch !== branch) {
        if (!changed) {
          nextSchema = { ...nextSchema };
          changed = true;
        }
        nextSchema[branchKey] = resolvedBranch;
      }
    }
  }

  if (Array.isArray(nextSchema.allOf)) {
    let allOfChanged = false;
    const resolvedAllOf = nextSchema.allOf.map(item => {
      if (!isObject(item)) {
        return item;
      }
      const resolvedItem = resolveCrossStepSchema(
        item,
        earlierStepKeys,
        formData,
        validator,
      );
      if (resolvedItem !== item) {
        allOfChanged = true;
      }
      return resolvedItem;
    });
    if (allOfChanged) {
      if (!changed) {
        nextSchema = { ...nextSchema };
        changed = true;
      }
      nextSchema.allOf = resolvedAllOf;
    }
  }

  if (!isObject(nextSchema.dependencies)) {
    return nextSchema;
  }

  const sameStepDeps: JsonObject = {};
  const crossStepDeps: [string, JsonValue | undefined][] = [];

  for (const [depKey, depValue] of Object.entries(nextSchema.dependencies)) {
    if (earlierStepKeys.has(depKey) && !ownPropertyKeys.has(depKey)) {
      crossStepDeps.push([depKey, depValue]);
    } else {
      sameStepDeps[depKey] = depValue;
    }
  }

  if (crossStepDeps.length === 0) {
    return nextSchema;
  }

  const additionalRequired: string[] = [];
  const additionalAllOf: JsonObject[] = [];

  for (const [depKey, depValue] of crossStepDeps) {
    // Per JSON Schema Draft-07, a dependency applies only if the trigger key is present.
    if (formData[depKey] === undefined) {
      continue;
    }

    if (Array.isArray(depValue)) {
      for (const reqKey of depValue) {
        if (typeof reqKey === 'string') {
          additionalRequired.push(reqKey);
        }
      }
    } else if (isObject(depValue)) {
      if (Array.isArray(depValue.oneOf)) {
        const { oneOf, ...restDep } = depValue;
        if (Object.keys(restDep).length > 0) {
          additionalAllOf.push(
            resolveCrossStepSchema(
              stripPropertyKey(restDep, depKey),
              earlierStepKeys,
              formData,
              validator,
            ),
          );
        }

        const hasDepKeyDiscriminator = oneOf.some(
          branch =>
            isObject(branch) &&
            isObject(branch.properties) &&
            depKey in branch.properties,
        );

        if (hasDepKeyDiscriminator) {
          const matchingBranches = oneOf.filter(branch => {
            if (
              !isObject(branch) ||
              !isObject(branch.properties) ||
              !(depKey in branch.properties)
            ) {
              return false;
            }
            const conditionSchema: RJSFSchema = {
              type: 'object',
              properties: {
                [depKey]: branch.properties[depKey] as RJSFSchema,
              },
            };
            return validator.isValid(conditionSchema, formData, schema);
          });

          if (matchingBranches.length === 1 && isObject(matchingBranches[0])) {
            additionalAllOf.push(
              resolveCrossStepSchema(
                stripPropertyKey(matchingBranches[0], depKey),
                earlierStepKeys,
                formData,
                validator,
              ),
            );
          }
        } else {
          additionalAllOf.push(
            resolveCrossStepSchema(
              { oneOf },
              earlierStepKeys,
              formData,
              validator,
            ),
          );
        }
      } else {
        additionalAllOf.push(
          resolveCrossStepSchema(
            stripPropertyKey(depValue, depKey),
            earlierStepKeys,
            formData,
            validator,
          ),
        );
      }
    }
  }

  const { dependencies: _removedDeps, ...restSchema } = nextSchema;
  const result: JsonObject = { ...restSchema };

  if (Object.keys(sameStepDeps).length > 0) {
    result.dependencies = sameStepDeps;
  }

  if (additionalRequired.length > 0) {
    const existingRequired = Array.isArray(result.required)
      ? (result.required.filter(r => typeof r === 'string') as string[])
      : [];
    result.required = Array.from(
      new Set([...existingRequired, ...additionalRequired]),
    );
  }

  if (additionalAllOf.length > 0) {
    const existingAllOf = Array.isArray(result.allOf) ? result.allOf : [];
    result.allOf = [...existingAllOf, ...additionalAllOf];
  }

  if (!result.type && !result.properties) {
    result.type = 'object';
  }

  return result;
}

/**
 * Removes values for schema-defined conditional properties that are no longer
 * active in any step given the current `formData`. Keys that are not defined in
 * any step schema (e.g. extra initialState keys) are left untouched.
 */
export function pruneInactiveStepData(
  steps: ParsedTemplateSchema[],
  formData: Record<string, JsonValue>,
  validator: ValidatorType,
): Record<string, JsonValue> {
  const stepKeySets = steps.map(step => collectSchemaPropertyKeys(step.schema));
  const allDefinedKeys = new Set<string>();
  for (const keySet of stepKeySets) {
    for (const key of keySet) {
      allDefinedKeys.add(key);
    }
  }

  if (allDefinedKeys.size === 0) {
    return formData;
  }

  const currentData: Record<string, JsonValue> = { ...formData };

  // Iterate until fixed point so transitive multi-step conditions (Step 1 -> Step 2 -> Step 3)
  // are pruned cleanly when an earlier answer changes.
  for (let pass = 0; pass < steps.length; pass++) {
    const allActiveKeys = new Set<string>();
    const earlierKeys = new Set<string>();

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      try {
        const resolvedSchema = resolveCrossStepSchema(
          step.schema,
          earlierKeys,
          currentData,
          validator,
        );
        const retrieved = retrieveSchema(
          validator,
          resolvedSchema,
          resolvedSchema,
          currentData,
        );
        if (retrieved.properties && typeof retrieved.properties === 'object') {
          for (const key of Object.keys(retrieved.properties)) {
            allActiveKeys.add(key);
          }
        }
      } catch {
        // If a step schema is temporarily invalid (e.g. while editing in Template Editor),
        // preserve its keys rather than pruning them unexpectedly.
        for (const key of stepKeySets[i]) {
          allActiveKeys.add(key);
        }
      }

      for (const key of stepKeySets[i]) {
        earlierKeys.add(key);
      }
    }

    let removedAny = false;
    for (const key of Object.keys(currentData)) {
      if (allDefinedKeys.has(key) && !allActiveKeys.has(key)) {
        delete currentData[key];
        removedAny = true;
      }
    }

    if (!removedAny) {
      break;
    }
  }

  return currentData;
}
