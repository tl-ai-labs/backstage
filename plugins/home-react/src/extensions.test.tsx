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

import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { TestApiProvider } from '@backstage/test-utils';
import { errorApiRef } from '@backstage/core-plugin-api';
import { translationApiRef } from '@backstage/frontend-plugin-api';
import { CardExtension } from './extensions';

describe('CardExtension', () => {
  it('renders without an AppContext', () => {
    render(
      <TestApiProvider
        apis={[
          [errorApiRef, { post: jest.fn(), error$: jest.fn() }],
          [
            translationApiRef,
            {
              getTranslation: () =>
                ({
                  ready: true,
                  t: (key: string) => key,
                } as any),
              translation$: () =>
                ({
                  subscribe: () => ({ unsubscribe: () => {} }),
                } as any),
            },
          ],
        ]}
      >
        <CardExtension
          title="Unread notifications"
          Content={() => <div>Card content</div>}
        />
      </TestApiProvider>,
    );

    expect(screen.getByText('Unread notifications')).toBeInTheDocument();
    expect(screen.getByText('Card content')).toBeInTheDocument();
  });
});
