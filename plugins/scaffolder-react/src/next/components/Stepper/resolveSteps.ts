/*
 * Copyright 2026 The Backstage Authors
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
import { createSchemaUtils, RJSFSchema, ValidatorType } from '@rjsf/utils';
import { ParsedTemplateSchema } from '../../hooks';
import { extractSchemaFromStep } from '../../lib';

// Walk only branches that contribute fields to the step's root object.
function stepBranches(schema: RJSFSchema): RJSFSchema[] {
  const children = [
    ...Object.values(schema.dependencies ?? {}),
    schema.then,
    schema.else,
    ...(schema.allOf ?? []),
    ...(schema.oneOf ?? []),
    ...(schema.anyOf ?? []),
  ];
  return [
    schema,
    ...children.flatMap(child =>
      child && typeof child === 'object' && !Array.isArray(child)
        ? stepBranches(child)
        : [],
    ),
  ];
}

function conditionKeys(branch: RJSFSchema): string[] {
  if (!branch.if || typeof branch.if !== 'object') return [];
  return stepBranches(branch.if).flatMap(condition => [
    ...Object.keys(condition.properties ?? {}),
    ...(condition.required ?? []),
  ]);
}

export function resolveSteps(
  templates: ParsedTemplateSchema[],
  state: Record<string, JsonValue>,
  validator: ValidatorType,
  activeStep: number,
) {
  const visible = new Set<string>();
  const declared = new Set<string>();
  const entries = Object.entries(state);
  let currentFields: string[] = [];

  const steps = templates.map((step, index) => {
    const schema = step.mergedSchema as RJSFSchema;
    const branches = stepBranches(schema);
    const names = branches.flatMap(branch =>
      Object.keys(branch.properties ?? {}),
    );
    names.forEach(key => declared.add(key));

    if (!branches.some(branch => branch.dependencies || branch.if)) {
      names.forEach(key => visible.add(key));
      if (index === activeStep) currentFields = names;
      return step;
    }

    // RJSF skips dependencies whose controlling property isn't declared locally.
    // Give it placeholders for earlier answers only during schema resolution.
    const fields = Object.keys(step.schema.properties ?? {});
    const isExternal = (key: string) =>
      visible.has(key) && !fields.includes(key);
    const external = Object.keys(schema.dependencies ?? {}).filter(isExternal);
    const usesEarlierAnswers =
      external.length > 0 || branches.flatMap(conditionKeys).some(isExternal);
    const properties = Object.fromEntries(
      Object.entries(schema.properties ?? {}).filter(([key]) =>
        fields.includes(key),
      ),
    );
    for (const key of external) {
      properties[key] = {};
    }
    const scope = new Set([...visible, ...names]);
    const data = Object.fromEntries(entries.filter(([key]) => scope.has(key)));
    const resolved = createSchemaUtils(validator, schema).retrieveSchema(
      { ...schema, properties },
      data,
    );
    const local = Object.fromEntries(
      Object.entries(resolved.properties ?? {}).filter(
        ([key]) => !isExternal(key),
      ),
    );
    const localFields = Object.keys(local);
    if (index === activeStep) currentFields = localFields;
    localFields.forEach(key => visible.add(key));

    // Leave same-step conditions to RJSF so it can apply defaults and validate
    // the original dependency constraints as the user edits the form.
    if (!usesEarlierAnswers && index === activeStep) return step;

    const mergedSchema = { ...resolved, properties: local } as JsonObject;
    const {
      schema: { title, ...stepSchema },
      uiSchema,
    } = extractSchemaFromStep(mergedSchema);
    return { ...step, mergedSchema, schema: stepSchema, uiSchema };
  });

  // Keep inactive answers in the wizard's draft for back-navigation, but
  // exclude them from review, creation and the context passed to extensions.
  const activeEntries = entries.filter(
    ([key]) => !declared.has(key) || visible.has(key),
  );
  const stepData = Object.fromEntries(
    activeEntries.filter(
      ([key]) =>
        currentFields.includes(key) ||
        (!declared.has(key) && steps[activeStep]?.schema.additionalProperties),
    ),
  );
  return { steps, stepData, formData: Object.fromEntries(activeEntries) };
}
