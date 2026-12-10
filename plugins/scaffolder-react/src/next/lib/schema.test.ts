/*
 * Copyright 2020 The Backstage Authors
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

import { JsonObject } from '@backstage/types';
import { customizeValidator } from '@rjsf/validator-ajv8';
import {
  extractSchemaFromStep,
  pruneInactiveConditionalData,
  resolveCrossStepDependencies,
} from './schema';

describe('extractSchemaFromStep', () => {
  it('transforms deep schema', () => {
    const inputSchema: JsonObject = {
      type: 'object',
      'ui:welp': 'warp',
      properties: {
        field1: {
          type: 'string',
          'ui:derp': 'herp',
        },
        field2: {
          type: 'object',
          properties: {
            fieldX: {
              type: 'string',
              'ui:derp': 'xerp',
            },
          },
        },
      },
    };
    const expectedSchema = {
      type: 'object',
      properties: {
        field1: {
          type: 'string',
        },
        field2: {
          type: 'object',
          properties: {
            fieldX: {
              type: 'string',
            },
          },
        },
      },
    };
    const expectedUiSchema = {
      'ui:welp': 'warp',
      field1: {
        'ui:derp': 'herp',
      },
      field2: {
        fieldX: {
          'ui:derp': 'xerp',
        },
      },
    };

    expect(extractSchemaFromStep(inputSchema)).toEqual({
      schema: expectedSchema,
      uiSchema: expectedUiSchema,
    });
  });

  it('transforms schema with anyOf fields', () => {
    const inputSchema: JsonObject = {
      type: 'object',
      anyOf: [
        {
          properties: {
            field3: {
              type: 'string',
              default: 'Value 1',
              'ui:readonly': true,
            },
          },
        },
        {
          properties: {
            field3: {
              type: 'string',
              default: 'Value 2',
              'ui:readonly': true,
            },
          },
        },
      ],
      oneOf: [
        {
          properties: {
            field4: {
              type: 'string',
              default: 'Value 1',
              'ui:readonly': true,
            },
          },
        },
      ],
      allOf: [
        {
          properties: {
            field5: {
              type: 'string',
              default: 'Value 1',
              'ui:readonly': true,
            },
          },
        },
      ],
      properties: {
        field1: {
          type: 'object',
          anyOf: [
            {
              properties: {
                field3: {
                  type: 'string',
                  default: 'Value 1',
                  'ui:readonly': true,
                },
              },
            },
            {
              properties: {
                field3: {
                  type: 'string',
                  default: 'Value 2',
                  'ui:readonly': true,
                },
              },
            },
          ],
          oneOf: [
            {
              properties: {
                field4: {
                  type: 'string',
                  default: 'Value 1',
                  'ui:readonly': true,
                },
              },
            },
          ],
          allOf: [
            {
              properties: {
                field5: {
                  type: 'string',
                  default: 'Value 1',
                  'ui:readonly': true,
                },
              },
            },
          ],
        },
        field2: {
          type: 'string',
          'ui:derp': 'xerp',
        },
      },
    };
    const expectedSchema = {
      type: 'object',
      anyOf: [
        {
          properties: {
            field3: {
              type: 'string',
              default: 'Value 1',
            },
          },
        },
        {
          properties: {
            field3: {
              type: 'string',
              default: 'Value 2',
            },
          },
        },
      ],
      oneOf: [
        {
          properties: {
            field4: {
              type: 'string',
              default: 'Value 1',
            },
          },
        },
      ],
      allOf: [
        {
          properties: {
            field5: {
              type: 'string',
              default: 'Value 1',
            },
          },
        },
      ],
      properties: {
        field1: {
          type: 'object',
          anyOf: [
            {
              properties: {
                field3: {
                  type: 'string',
                  default: 'Value 1',
                },
              },
            },
            {
              properties: {
                field3: {
                  type: 'string',
                  default: 'Value 2',
                },
              },
            },
          ],
          oneOf: [
            {
              properties: {
                field4: {
                  type: 'string',
                  default: 'Value 1',
                },
              },
            },
          ],
          allOf: [
            {
              properties: {
                field5: {
                  type: 'string',
                  default: 'Value 1',
                },
              },
            },
          ],
        },
        field2: {
          type: 'string',
        },
      },
    };
    const expectedUiSchema = {
      field3: {
        'ui:readonly': true,
      },
      field4: {
        'ui:readonly': true,
      },
      field5: {
        'ui:readonly': true,
      },
      field1: {
        field3: {
          'ui:readonly': true,
        },
        field4: {
          'ui:readonly': true,
        },
        field5: {
          'ui:readonly': true,
        },
      },
      field2: {
        'ui:derp': 'xerp',
      },
    };

    expect(extractSchemaFromStep(inputSchema)).toEqual({
      schema: expectedSchema,
      uiSchema: expectedUiSchema,
    });
  });

  it('transforms schema with dependencies', () => {
    const inputSchema: JsonObject = {
      type: 'object',
      properties: {
        name: {
          type: 'string',
        },
        credit_card: {
          type: 'number',
        },
      },
      required: ['name'],
      dependencies: {
        credit_card: {
          properties: {
            billing_address: {
              type: 'string',
              'ui:widget': 'textarea',
            },
          },
          required: ['billing_address'],
        },
      },
    };
    const expectedSchema = {
      type: 'object',
      properties: {
        name: {
          type: 'string',
        },
        credit_card: {
          type: 'number',
        },
      },
      required: ['name'],
      dependencies: {
        credit_card: {
          properties: {
            billing_address: {
              type: 'string',
            },
          },
          required: ['billing_address'],
        },
      },
    };
    const expectedUiSchema = {
      billing_address: {
        'ui:widget': 'textarea',
      },
      credit_card: {},
      name: {},
    };

    expect(extractSchemaFromStep(inputSchema)).toEqual({
      schema: expectedSchema,
      uiSchema: expectedUiSchema,
    });
  });

  it('transforms schema with array items', () => {
    const inputSchema: JsonObject = {
      type: 'object',
      properties: {
        person: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: {
                type: 'string',
              },
              address: {
                type: 'string',
                'ui:widget': 'textarea',
              },
            },
          },
        },
        accountNumber: {
          type: 'number',
        },
      },
    };
    const expectedSchema = {
      type: 'object',
      properties: {
        person: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: {
                type: 'string',
              },
              address: {
                type: 'string',
              },
            },
          },
        },
        accountNumber: {
          type: 'number',
        },
      },
    };
    const expectedUiSchema = {
      accountNumber: {},
      person: {
        items: {
          name: {},
          address: {
            'ui:widget': 'textarea',
          },
        },
      },
    };

    expect(extractSchemaFromStep(inputSchema)).toEqual({
      schema: expectedSchema,
      uiSchema: expectedUiSchema,
    });
  });

  it('doesnt override existing uiSchema with things from dependencies', () => {
    const inputSchema: JsonObject = {
      type: 'object',
      title:
        "Field 2 depend on field 1, field 1 is a radio button but it's visible as a field",
      required: ['exampleField1'],
      properties: {
        exampleField0: {
          title: 'Radio button that is not a dependency',
          type: 'string',
          enum: ['foo', 'bar'],
          'ui:widget': 'radio',
        },
        exampleField1: {
          title: 'Radio button input that is a dependency',
          type: 'string',
          enum: ['visible', 'hidden'],
          'ui:widget': 'radio',
        },
      },
      dependencies: {
        exampleField1: {
          oneOf: [
            {
              properties: {
                exampleField1: {
                  enum: ['visible'],
                },
                exampleField2: {
                  title: 'FIELD 2',
                  type: 'string',
                  description: 'Explanation',
                },
              },
            },
            {
              properties: {
                exampleField1: {
                  enum: ['hidden'],
                },
              },
            },
          ],
        },
      },
    };

    const expectedSchema = {
      type: 'object',
      title:
        "Field 2 depend on field 1, field 1 is a radio button but it's visible as a field",
      required: ['exampleField1'],
      properties: {
        exampleField0: {
          title: 'Radio button that is not a dependency',
          type: 'string',
          enum: ['foo', 'bar'],
        },
        exampleField1: {
          title: 'Radio button input that is a dependency',
          type: 'string',
          enum: ['visible', 'hidden'],
        },
      },
      dependencies: {
        exampleField1: {
          oneOf: [
            {
              properties: {
                exampleField1: {
                  enum: ['visible'],
                },
                exampleField2: {
                  title: 'FIELD 2',
                  type: 'string',
                  description: 'Explanation',
                },
              },
            },
            {
              properties: {
                exampleField1: {
                  enum: ['hidden'],
                },
              },
            },
          ],
        },
      },
    };

    const expectedUiSchema = {
      exampleField0: {
        'ui:widget': 'radio',
      },
      exampleField1: {
        'ui:widget': 'radio',
      },
      exampleField2: {},
    };

    expect(extractSchemaFromStep(inputSchema)).toEqual({
      schema: expectedSchema,
      uiSchema: expectedUiSchema,
    });
  });

  it('transforms conditional schema', () => {
    const inputSchema: JsonObject = {
      type: 'object',
      properties: {
        flag: {
          type: 'boolean',
        },
      },
      if: {
        properties: {
          flag: {
            const: true,
          },
        },
      },
      then: {
        properties: {
          user: {
            type: 'string',
            'ui:field': 'EntityPicker',
            'ui:options': {
              catalogFilter: [{ kind: 'User' }],
            },
          },
        },
      },
      else: {
        properties: {
          email: {
            type: 'string',
          },
        },
      },
    };
    const expectedSchema = {
      type: 'object',
      properties: {
        flag: {
          type: 'boolean',
        },
      },
      if: {
        properties: {
          flag: {
            const: true,
          },
        },
      },
      then: {
        properties: {
          user: {
            type: 'string',
          },
        },
      },
      else: {
        properties: {
          email: {
            type: 'string',
          },
        },
      },
    };
    const expectedUiSchema = {
      flag: {},
      user: {
        'ui:field': 'EntityPicker',
        'ui:options': {
          catalogFilter: [{ kind: 'User' }],
        },
      },
      email: {},
    };

    expect(extractSchemaFromStep(inputSchema)).toEqual({
      schema: expectedSchema,
      uiSchema: expectedUiSchema,
    });
  });
});

describe('resolveCrossStepDependencies', () => {
  const validator = customizeValidator();

  it('resolves cross-step oneOf dependencies without duplicating the trigger property', () => {
    const stepSchema: JsonObject = {
      type: 'object',
      properties: {
        serviceName: { type: 'string' },
      },
      dependencies: {
        isMobileSdk: {
          oneOf: [
            {
              properties: {
                isMobileSdk: { const: true },
                sdkPlatform: { type: 'string', title: 'SDK Platform' },
              },
              required: ['sdkPlatform'],
            },
            {
              properties: {
                isMobileSdk: { const: false },
              },
            },
          ],
        },
      },
    };

    expect(
      resolveCrossStepDependencies(
        stepSchema,
        { isMobileSdk: true },
        validator,
      ),
    ).toEqual({
      type: 'object',
      properties: {
        serviceName: { type: 'string' },
        sdkPlatform: { type: 'string', title: 'SDK Platform' },
      },
      required: ['sdkPlatform'],
    });

    expect(
      resolveCrossStepDependencies(
        stepSchema,
        { isMobileSdk: false },
        validator,
      ),
    ).toEqual({
      type: 'object',
      properties: {
        serviceName: { type: 'string' },
      },
    });

    expect(resolveCrossStepDependencies(stepSchema, {}, validator)).toEqual({
      type: 'object',
      properties: {
        serviceName: { type: 'string' },
      },
    });
  });

  it('merges multiple cross-step allOf dependencies and preserves same-step dependencies', () => {
    const stepSchema: JsonObject = {
      type: 'object',
      properties: {
        includeNotes: { type: 'boolean' },
      },
      required: ['includeNotes'],
      dependencies: {
        includeNotes: {
          properties: {
            notes: { type: 'string' },
          },
        },
        flagA: {
          allOf: [
            {
              if: { properties: { flagA: { const: true } } },
              then: {
                properties: { fieldA: { type: 'string' } },
                required: ['fieldA'],
              },
            },
          ],
        },
        flagB: {
          allOf: [
            {
              if: { properties: { flagB: { const: true } } },
              then: {
                properties: { fieldB: { type: 'string' } },
                required: ['fieldB'],
              },
            },
          ],
        },
        extraFlag: ['extraField'],
      },
    };

    const resolved = resolveCrossStepDependencies(
      stepSchema,
      { flagA: true, flagB: true, extraFlag: 'yes' },
      validator,
    );

    expect(resolved).toEqual({
      type: 'object',
      properties: {
        includeNotes: { type: 'boolean' },
      },
      required: ['includeNotes', 'extraField'],
      dependencies: {
        includeNotes: {
          properties: {
            notes: { type: 'string' },
          },
        },
      },
      allOf: [
        {
          if: { properties: { flagA: { const: true } } },
          then: {
            properties: { fieldA: { type: 'string' } },
            required: ['fieldA'],
          },
        },
        {
          if: { properties: { flagB: { const: true } } },
          then: {
            properties: { fieldB: { type: 'string' } },
            required: ['fieldB'],
          },
        },
      ],
    });
  });
});

describe('pruneInactiveConditionalData', () => {
  const validator = customizeValidator();

  it('removes stale values from inactive conditional branches including chained steps while preserving active and extra keys', () => {
    const stepSchemas: JsonObject[] = [
      {
        type: 'object',
        properties: {
          isMobileSdk: { type: 'boolean' },
        },
      },
      {
        type: 'object',
        properties: {
          serviceName: { type: 'string' },
        },
        if: {
          properties: { isMobileSdk: { const: true } },
          required: ['isMobileSdk'],
        },
        then: {
          properties: {
            enablePush: { type: 'boolean' },
          },
        },
      },
      {
        type: 'object',
        dependencies: {
          enablePush: {
            oneOf: [
              {
                properties: {
                  enablePush: { const: true },
                  pushProvider: { type: 'string' },
                },
              },
              {
                properties: {
                  enablePush: { const: false },
                },
              },
            ],
          },
        },
      },
    ];

    expect(
      pruneInactiveConditionalData(
        stepSchemas,
        {
          isMobileSdk: true,
          serviceName: 'my-app',
          enablePush: true,
          pushProvider: 'fcm',
          extraKey: 'keep-me',
        },
        validator,
      ),
    ).toEqual({
      isMobileSdk: true,
      serviceName: 'my-app',
      enablePush: true,
      pushProvider: 'fcm',
      extraKey: 'keep-me',
    });

    expect(
      pruneInactiveConditionalData(
        stepSchemas,
        {
          isMobileSdk: false,
          serviceName: 'my-app',
          enablePush: true,
          pushProvider: 'fcm',
          extraKey: 'keep-me',
        },
        validator,
      ),
    ).toEqual({
      isMobileSdk: false,
      serviceName: 'my-app',
      extraKey: 'keep-me',
    });
  });
});
