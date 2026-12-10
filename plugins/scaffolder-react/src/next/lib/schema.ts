/*
 * Copyright 2022 The Backstage Authors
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
import { JsonObject, JsonValue } from '@backstage/types';
import { stringify, parse } from 'flatted';
import {
  ADDITIONAL_PROPERTY_FLAG,
  FieldValidation,
  RJSFSchema,
  UiSchema,
  ValidatorType,
  retrieveSchema,
} from '@rjsf/utils';

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractUiSchema(schema: JsonObject, uiSchema: JsonObject) {
  if (!isObject(schema)) {
    return;
  }

  const {
    properties,
    items,
    anyOf,
    oneOf,
    allOf,
    dependencies,
    then,
    else: _else,
  } = schema;

  for (const propName in schema) {
    if (!schema.hasOwnProperty(propName)) {
      continue;
    }

    if (propName.startsWith('ui:')) {
      uiSchema[propName] = schema[propName];
      delete schema[propName];
    }
  }

  if (isObject(properties)) {
    for (const propName in properties) {
      if (!properties.hasOwnProperty(propName)) {
        continue;
      }

      const schemaNode = properties[propName];
      if (!isObject(schemaNode)) {
        continue;
      }

      if (!isObject(uiSchema[propName])) {
        const innerUiSchema = {};
        uiSchema[propName] = innerUiSchema;
      }

      extractUiSchema(schemaNode, uiSchema[propName] as JsonObject);
    }
  }

  if (isObject(items)) {
    const innerUiSchema = {};
    uiSchema.items = innerUiSchema;
    extractUiSchema(items, innerUiSchema);
  }

  if (Array.isArray(anyOf)) {
    for (const schemaNode of anyOf) {
      if (!isObject(schemaNode)) {
        continue;
      }
      extractUiSchema(schemaNode, uiSchema);
    }
  }

  if (Array.isArray(oneOf)) {
    for (const schemaNode of oneOf) {
      if (!isObject(schemaNode)) {
        continue;
      }
      extractUiSchema(schemaNode, uiSchema);
    }
  }

  if (Array.isArray(allOf)) {
    for (const schemaNode of allOf) {
      if (!isObject(schemaNode)) {
        continue;
      }
      extractUiSchema(schemaNode, uiSchema);
    }
  }

  if (isObject(dependencies)) {
    for (const depName of Object.keys(dependencies)) {
      const schemaNode = dependencies[depName];
      if (!isObject(schemaNode)) {
        continue;
      }
      extractUiSchema(schemaNode, uiSchema);
    }
  }

  if (isObject(then)) {
    extractUiSchema(then, uiSchema);
  }

  if (isObject(_else)) {
    extractUiSchema(_else, uiSchema);
  }
}

/**
 * Takes a step from a Backstage Template Manifest and converts it to a JSON Schema and UI Schema for rjsf
 * @alpha
 */
export const extractSchemaFromStep = (
  inputStep: JsonObject,
): { uiSchema: UiSchema; schema: JsonObject } => {
  const uiSchema: UiSchema = {};
  const returnSchema: JsonObject = parse(stringify(inputStep));
  extractUiSchema(returnSchema, uiSchema);
  return { uiSchema, schema: returnSchema };
};

/**
 * Creates a field validation object for use in react jsonschema form
 * @alpha
 */
export const createFieldValidation = (): FieldValidation => {
  const fieldValidation: FieldValidation = {
    __errors: [] as string[],
    addError: (message: string) => {
      fieldValidation.__errors?.push(message);
    },
  };

  return fieldValidation;
};

function mergeRequired(
  left: JsonValue | undefined,
  right: JsonValue | undefined,
): string[] {
  const result = new Set<string>();
  if (Array.isArray(left)) {
    for (const item of left) {
      if (typeof item === 'string') {
        result.add(item);
      }
    }
  }
  if (Array.isArray(right)) {
    for (const item of right) {
      if (typeof item === 'string') {
        result.add(item);
      }
    }
  }
  return Array.from(result);
}

function mergeSchemaObjects(
  target: JsonObject,
  source: JsonObject,
): JsonObject {
  const result: JsonObject = { ...target };

  // If both schemas have top-level if/then/else, move both into allOf so
  // neither overwrites the other.
  const sourceHasIf = 'if' in source;
  const targetHasIf = 'if' in result;

  if (targetHasIf && sourceHasIf) {
    const {
      if: targetIf,
      then: targetThen,
      else: targetElse,
      ...restTarget
    } = result;
    const {
      if: sourceIf,
      then: sourceThen,
      else: sourceElse,
      ...restSource
    } = source;

    const targetCond: JsonObject = { if: targetIf };
    if (targetThen !== undefined) targetCond.then = targetThen;
    if (targetElse !== undefined) targetCond.else = targetElse;

    const sourceCond: JsonObject = { if: sourceIf };
    if (sourceThen !== undefined) sourceCond.then = sourceThen;
    if (sourceElse !== undefined) sourceCond.else = sourceElse;

    const existingAllOf = Array.isArray(restTarget.allOf)
      ? restTarget.allOf
      : [];
    const nextResult: JsonObject = {
      ...restTarget,
      allOf: [...existingAllOf, targetCond, sourceCond],
    };
    return mergeSchemaObjects(nextResult, restSource);
  }

  for (const [key, right] of Object.entries(source)) {
    const left = result[key];
    if (key === 'required' && (Array.isArray(left) || Array.isArray(right))) {
      result.required = mergeRequired(left, right);
    } else if (key === 'allOf' && Array.isArray(right)) {
      result.allOf = Array.isArray(left) ? [...left, ...right] : [...right];
    } else if (
      (key === 'oneOf' || key === 'anyOf') &&
      Array.isArray(left) &&
      Array.isArray(right)
    ) {
      const existingAllOf = Array.isArray(result.allOf) ? result.allOf : [];
      result.allOf = [...existingAllOf, { [key]: right }];
    } else if (isObject(left) && isObject(right)) {
      result[key] = mergeSchemaObjects(left, right);
    } else {
      result[key] = right;
    }
  }

  return result;
}

function stripPropertyFromSchema(
  subschema: JsonObject,
  propName: string,
): JsonObject {
  const result: JsonObject = { ...subschema };
  if (isObject(result.properties) && propName in result.properties) {
    const { [propName]: _removed, ...restProps } = result.properties;
    if (Object.keys(restProps).length > 0) {
      result.properties = restProps;
    } else {
      delete result.properties;
    }
  }
  if (Array.isArray(result.required)) {
    const filtered = result.required.filter(r => r !== propName);
    if (filtered.length > 0) {
      result.required = filtered;
    } else {
      delete result.required;
    }
  }
  return result;
}

/**
 * Resolves JSON Schema `dependencies` that reference properties not defined in
 * the current step's `properties` (i.e. answered in an earlier step).
 * Same-step dependencies are left untouched for RJSF to evaluate dynamically.
 */
export function resolveCrossStepDependencies(
  schema: JsonObject,
  formData: Record<string, JsonValue>,
  validator: ValidatorType,
): JsonObject {
  if (!isObject(schema) || !isObject(schema.dependencies)) {
    return schema;
  }

  const ownProperties = isObject(schema.properties) ? schema.properties : {};
  const remainingDependencies: JsonObject = {};
  let hasCrossStepDependency = false;
  const schemasToMerge: JsonObject[] = [];
  const requiredToAdd: string[] = [];

  for (const [depKey, depValue] of Object.entries(schema.dependencies)) {
    if (Object.prototype.hasOwnProperty.call(ownProperties, depKey)) {
      remainingDependencies[depKey] = depValue;
      continue;
    }

    hasCrossStepDependency = true;

    if (
      !Object.prototype.hasOwnProperty.call(formData, depKey) ||
      formData[depKey] === undefined
    ) {
      continue;
    }

    if (Array.isArray(depValue)) {
      for (const req of depValue) {
        if (typeof req === 'string') {
          requiredToAdd.push(req);
        }
      }
      continue;
    }

    if (!isObject(depValue)) {
      continue;
    }

    const { oneOf, ...restDep } = depValue;
    if (Object.keys(restDep).length > 0) {
      schemasToMerge.push(stripPropertyFromSchema(restDep, depKey));
    }

    if (Array.isArray(oneOf)) {
      const validSubschemas = oneOf.filter(subschema => {
        if (!isObject(subschema)) {
          return false;
        }
        const conditionPropSchema = isObject(subschema.properties)
          ? subschema.properties[depKey]
          : undefined;
        if (conditionPropSchema !== undefined) {
          const conditionSchema: RJSFSchema = {
            type: 'object',
            properties: {
              [depKey]: conditionPropSchema as RJSFSchema,
            },
          };
          return validator.isValid(
            conditionSchema,
            formData,
            schema as RJSFSchema,
          );
        }
        return validator.isValid(
          subschema as RJSFSchema,
          formData,
          schema as RJSFSchema,
        );
      });

      if (validSubschemas.length === 1 && isObject(validSubschemas[0])) {
        schemasToMerge.push(
          stripPropertyFromSchema(validSubschemas[0], depKey),
        );
      }
    }
  }

  if (!hasCrossStepDependency) {
    return schema;
  }

  const { dependencies: _oldDeps, ...baseSchema } = schema;
  let resolved: JsonObject = { ...baseSchema };
  if (Object.keys(remainingDependencies).length > 0) {
    resolved.dependencies = remainingDependencies;
  }
  if (requiredToAdd.length > 0) {
    resolved.required = mergeRequired(resolved.required, requiredToAdd);
  }
  for (const sub of schemasToMerge) {
    resolved = mergeSchemaObjects(resolved, sub);
  }

  // If merging introduced further cross-step dependencies, resolve them too.
  if (isObject(resolved.dependencies)) {
    const resolvedOwnProps = isObject(resolved.properties)
      ? resolved.properties
      : {};
    const hasMoreCrossStep = Object.keys(resolved.dependencies).some(
      key => !Object.prototype.hasOwnProperty.call(resolvedOwnProps, key),
    );
    if (hasMoreCrossStep) {
      return resolveCrossStepDependencies(resolved, formData, validator);
    }
  }

  return resolved;
}

function collectPropertiesRecursive(
  node: JsonObject,
  target: Set<string>,
): void {
  if (isObject(node.properties)) {
    for (const key of Object.keys(node.properties)) {
      target.add(key);
    }
  }
  collectConditionalKeysInto(node, target);
}

function collectConditionalKeysInto(
  schema: JsonObject,
  target: Set<string>,
): void {
  if (!isObject(schema)) {
    return;
  }

  if (isObject(schema.then)) {
    collectPropertiesRecursive(schema.then, target);
  }
  if (isObject(schema.else)) {
    collectPropertiesRecursive(schema.else, target);
  }
  for (const keyword of ['allOf', 'oneOf', 'anyOf'] as const) {
    const branchList = schema[keyword];
    if (Array.isArray(branchList)) {
      for (const item of branchList) {
        if (isObject(item)) {
          collectPropertiesRecursive(item, target);
        }
      }
    }
  }
  if (isObject(schema.dependencies)) {
    for (const depValue of Object.values(schema.dependencies)) {
      if (isObject(depValue)) {
        collectPropertiesRecursive(depValue, target);
      }
    }
  }
}

/**
 * Collects all top-level property keys declared inside conditional branches
 * (`then`, `else`, `allOf`, `oneOf`, `anyOf`, `dependencies`) of a step schema.
 */
export function collectConditionalKeys(schema: JsonObject): Set<string> {
  const keys = new Set<string>();
  collectConditionalKeysInto(schema, keys);
  return keys;
}

/**
 * Returns a copy of `formData` with keys removed when they are declared only
 * in conditional branches that are not currently active across any step.
 * Unconditional fields and extra keys not declared in any conditional branch
 * are preserved.
 */
export function pruneInactiveConditionalData(
  stepSchemas: JsonObject[],
  formData: Record<string, JsonValue>,
  validator: ValidatorType,
): Record<string, JsonValue> {
  const conditionalKeys = new Set<string>();
  for (const stepSchema of stepSchemas) {
    collectConditionalKeysInto(stepSchema, conditionalKeys);
  }

  if (conditionalKeys.size === 0) {
    return formData;
  }

  const currentData: Record<string, JsonValue> = { ...formData };
  let removedAny = true;

  while (removedAny) {
    removedAny = false;
    const activeKeys = new Set<string>();

    for (const stepSchema of stepSchemas) {
      const resolved = resolveCrossStepDependencies(
        stepSchema,
        currentData,
        validator,
      );
      const effective = retrieveSchema(
        validator,
        resolved as RJSFSchema,
        resolved as RJSFSchema,
        currentData,
      );
      if (isObject(effective?.properties)) {
        for (const [propKey, propSchema] of Object.entries(
          effective.properties,
        )) {
          if (
            !(
              isObject(propSchema) &&
              (propSchema as Record<string, unknown>)[ADDITIONAL_PROPERTY_FLAG]
            )
          ) {
            activeKeys.add(propKey);
          }
        }
      }
    }

    for (const key of Object.keys(currentData)) {
      if (conditionalKeys.has(key) && !activeKeys.has(key)) {
        delete currentData[key];
        removedAny = true;
      }
    }
  }

  return currentData;
}
