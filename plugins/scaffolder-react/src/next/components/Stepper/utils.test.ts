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
import { customizeValidator } from '@rjsf/validator-ajv8';
import {
  collectSchemaPropertyKeys,
  hasErrors,
  pruneInactiveStepData,
  resolveCrossStepSchema,
} from './utils';
import type { ParsedTemplateSchema } from '../../hooks/useTemplateSchema';

describe('hasErrors', () => {
  it('should return false for empty _errors', () => {
    expect(
      hasErrors({
        name: {
          __errors: [],
          addError: jest.fn(),
        },
      }),
    ).toBe(false);
  });

  it('should return true for a single error', () => {
    expect(
      hasErrors({
        name: {
          __errors: ['an error'],
          addError: jest.fn(),
        },
      }),
    ).toBe(true);
  });

  it('should return true for more than one error', () => {
    expect(
      hasErrors({
        name: {
          __errors: [],
          addError: jest.fn(),
        },
        general: {
          address: {
            __errors: [],
            addError: jest.fn(),
          },
          name: {
            __errors: ['something is broken here!'],
            addError: jest.fn(),
          },
        },
      }),
    ).toBe(true);
  });

  it('should not return false when the error is an empty object', () => {
    const errors = {
      something: {},
      otherThing: {},
      someName: {
        __errors: [
          'Accepts alphanumeric values along with _(underscore) and -(hyphen) as special characters',
        ],
        addError: jest.fn(),
      },
      someOtherName: {
        __errors: ['Must start with an alphabet & not contain .(period)'],
        addError: jest.fn(),
      },
      aName: {
        __errors: [],
        addError: jest.fn(),
      },
      bName: {
        __errors: [],
        addError: jest.fn(),
      },
      cName: {
        __errors: [],
        addError: jest.fn(),
      },
    };

    expect(hasErrors(errors)).toBe(true);
  });
});

describe('collectSchemaPropertyKeys', () => {
  it('collects properties across properties, dependencies, then/else, and allOf while ignoring if and discriminator keys', () => {
    const keys = collectSchemaPropertyKeys({
      type: 'object',
      properties: {
        common: { type: 'string' },
      },
      if: {
        properties: {
          conditionOnly: { const: true },
        },
      },
      then: {
        properties: {
          thenField: { type: 'string' },
        },
      },
      else: {
        properties: {
          elseField: { type: 'string' },
        },
      },
      dependencies: {
        earlierFlag: {
          oneOf: [
            {
              properties: {
                earlierFlag: { const: true },
                depField: { type: 'string' },
              },
            },
          ],
        },
      },
    });

    expect(Array.from(keys).sort()).toEqual([
      'common',
      'depField',
      'elseField',
      'thenField',
    ]);
  });
});

describe('resolveCrossStepSchema', () => {
  const validator = customizeValidator();

  it('returns the original schema reference when there are no cross-step dependencies', () => {
    const schema = {
      type: 'object',
      properties: {
        localFlag: { type: 'boolean' },
      },
      dependencies: {
        localFlag: {
          properties: {
            localExtra: { type: 'string' },
          },
        },
      },
    };

    const resolved = resolveCrossStepSchema(
      schema,
      new Set(['otherStepFlag']),
      { otherStepFlag: true, localFlag: true },
      validator,
    );

    expect(resolved).toBe(schema);
  });

  it('resolves array property dependencies from earlier steps only when the trigger key is present', () => {
    const schema = {
      type: 'object',
      properties: {
        billingAddress: { type: 'string' },
      },
      dependencies: {
        creditCard: ['billingAddress'],
      },
    };

    expect(
      resolveCrossStepSchema(
        schema,
        new Set(['creditCard']),
        { creditCard: '4111' },
        validator,
      ),
    ).toEqual({
      type: 'object',
      properties: {
        billingAddress: { type: 'string' },
      },
      required: ['billingAddress'],
    });

    expect(
      resolveCrossStepSchema(schema, new Set(['creditCard']), {}, validator),
    ).toEqual({
      type: 'object',
      properties: {
        billingAddress: { type: 'string' },
      },
    });
  });
});

describe('pruneInactiveStepData', () => {
  const validator = customizeValidator();

  it('prunes transitive multi-step conditional fields while preserving non-schema keys', () => {
    const steps: ParsedTemplateSchema[] = [
      {
        title: 'Step 1',
        uiSchema: {},
        mergedSchema: {},
        schema: {
          type: 'object',
          properties: {
            isMobileSdk: { type: 'boolean' },
          },
        },
      },
      {
        title: 'Step 2',
        uiSchema: {},
        mergedSchema: {},
        schema: {
          type: 'object',
          dependencies: {
            isMobileSdk: {
              allOf: [
                {
                  if: { properties: { isMobileSdk: { const: true } } },
                  then: {
                    properties: {
                      sdkPlatform: { type: 'string' },
                    },
                  },
                },
              ],
            },
          },
        },
      },
      {
        title: 'Step 3',
        uiSchema: {},
        mergedSchema: {},
        schema: {
          type: 'object',
          if: {
            properties: { sdkPlatform: { const: 'ios' } },
            required: ['sdkPlatform'],
          },
          then: {
            properties: {
              bundleId: { type: 'string' },
            },
          },
        },
      },
    ];

    expect(
      pruneInactiveStepData(
        steps,
        {
          isMobileSdk: true,
          sdkPlatform: 'ios',
          bundleId: 'com.example.sdk',
          extraExternalKey: 'keep-me',
        },
        validator,
      ),
    ).toEqual({
      isMobileSdk: true,
      sdkPlatform: 'ios',
      bundleId: 'com.example.sdk',
      extraExternalKey: 'keep-me',
    });

    expect(
      pruneInactiveStepData(
        steps,
        {
          isMobileSdk: false,
          sdkPlatform: 'ios',
          bundleId: 'com.example.sdk',
          extraExternalKey: 'keep-me',
        },
        validator,
      ),
    ).toEqual({
      isMobileSdk: false,
      extraExternalKey: 'keep-me',
    });
  });
});
