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

import { screen } from '@testing-library/react';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { toastApiRef } from '@backstage/frontend-plugin-api';
import { Notification } from '@backstage/plugin-notifications-common';
import { NotificationsApi, notificationsApiRef } from '../../api';
import { NotificationsPage } from './NotificationsPage';

function makeNotification(
  id: string,
  title: string,
  read?: Date,
): Notification {
  return {
    id,
    user: 'user:default/alice',
    created: new Date('2026-12-10T10:00:00Z'),
    origin: 'scaffolder',
    read,
    payload: {
      title,
      severity: 'normal',
    },
  };
}

function createMockNotificationsApi(
  overrides: Partial<jest.Mocked<NotificationsApi>> = {},
): jest.Mocked<NotificationsApi> {
  return {
    getNotifications: jest.fn().mockResolvedValue({
      notifications: [],
      totalCount: 0,
    }),
    getNotification: jest.fn(),
    getStatus: jest.fn().mockResolvedValue({ unread: 2, read: 0 }),
    updateNotifications: jest.fn().mockResolvedValue([]),
    getNotificationSettings: jest.fn().mockResolvedValue({ channels: [] }),
    updateNotificationSettings: jest.fn().mockResolvedValue({ channels: [] }),
    getTopics: jest.fn().mockResolvedValue({ topics: [] }),
    ...overrides,
  };
}

describe('NotificationsPage deep-link highlighting', () => {
  it('highlights the notification matching the ?id= query parameter and fetches it if absent from the current page', async () => {
    const first = makeNotification('n-1', 'First alert');
    const second = makeNotification('n-2', 'Highlighted alert');

    const notificationsApi = createMockNotificationsApi({
      getNotifications: jest.fn().mockResolvedValue({
        notifications: [first, second],
        totalCount: 2,
      }),
      getNotification: jest.fn().mockResolvedValue(second),
    });

    const toastApi = { post: jest.fn() };

    const { unmount } = await renderInTestApp(
      <TestApiProvider
        apis={[
          [notificationsApiRef, notificationsApi],
          [toastApiRef, toastApi],
        ]}
      >
        <NotificationsPage />
      </TestApiProvider>,
      { routeEntries: ['/notifications?id=n-2'] },
    );

    const highlightedText = await screen.findByText('Highlighted alert');
    const highlightedContainer = highlightedText.closest('[data-highlighted]');
    expect(highlightedContainer).toHaveAttribute('data-highlighted', 'true');
    expect(highlightedContainer).toHaveAttribute('aria-current', 'true');

    const regularText = screen.getByText('First alert');
    expect(regularText.closest('[data-highlighted]')).toBeNull();
    unmount();

    // When the deep-linked notification is not in the paginated results, it is still fetched and highlighted
    const deepLinked = makeNotification(
      'n-old',
      'Older deep-linked alert',
      new Date('2026-12-09T10:00:00Z'),
    );
    const apiWithMissingItem = createMockNotificationsApi({
      getNotifications: jest.fn().mockResolvedValue({
        notifications: [first],
        totalCount: 1,
      }),
      getNotification: jest.fn().mockResolvedValue(deepLinked),
    });

    await renderInTestApp(
      <TestApiProvider
        apis={[
          [notificationsApiRef, apiWithMissingItem],
          [toastApiRef, toastApi],
        ]}
      >
        <NotificationsPage />
      </TestApiProvider>,
      { routeEntries: ['/notifications?id=n-old'] },
    );

    const fetchedHighlighted = await screen.findByText(
      'Older deep-linked alert',
    );
    expect(fetchedHighlighted.closest('[data-highlighted]')).toHaveAttribute(
      'data-highlighted',
      'true',
    );
    expect(apiWithMissingItem.getNotification).toHaveBeenCalledWith('n-old');
  });
});
