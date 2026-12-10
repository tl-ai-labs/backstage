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

import { screen, waitFor } from '@testing-library/react';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { toastApiRef } from '@backstage/frontend-plugin-api';
import { Notification } from '@backstage/plugin-notifications-common';
import { NotificationsApi, notificationsApiRef } from '../../api';
import { NotificationsPage } from './NotificationsPage';

const mockToastApi = {
  post: jest.fn(),
  toast$: jest.fn(),
};

const makeNotification = (
  id: string,
  title: string,
): Notification => ({
  id,
  user: 'user:default/guest',
  created: new Date('2026-01-01T10:00:00Z'),
  origin: 'scaffolder',
  payload: {
    title,
    severity: 'normal',
  },
});

const createMockNotificationsApi = (
  overrides?: Partial<jest.Mocked<NotificationsApi>>,
): jest.Mocked<NotificationsApi> => ({
  getNotifications: jest.fn().mockResolvedValue({
    notifications: [],
    totalCount: 0,
  }),
  getNotification: jest.fn(),
  getStatus: jest.fn().mockResolvedValue({ unread: 2, read: 0 }),
  updateNotifications: jest.fn().mockResolvedValue([]),
  getNotificationSettings: jest.fn(),
  updateNotificationSettings: jest.fn(),
  getTopics: jest.fn().mockResolvedValue({ topics: [] }),
  ...overrides,
});

describe('NotificationsPage', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('highlights and scrolls to the notification specified by the id query param', async () => {
    const scrollIntoViewMock = jest.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    const notifications = [
      makeNotification('notif-1', 'First notification'),
      makeNotification('notif-2', 'Target notification'),
    ];
    const mockApi = createMockNotificationsApi({
      getNotifications: jest.fn().mockResolvedValue({
        notifications,
        totalCount: 2,
      }),
    });

    await renderInTestApp(
      <TestApiProvider
        apis={[
          [notificationsApiRef, mockApi],
          [toastApiRef, mockToastApi],
        ]}
      >
        <NotificationsPage />
      </TestApiProvider>,
      { routeEntries: ['/notifications?id=notif-2'] },
    );

    expect(await screen.findByText('Target notification')).toBeInTheDocument();

    await waitFor(() => {
      const highlighted = document.querySelector(
        '[data-notification-id="notif-2"]',
      );
      expect(highlighted).toHaveAttribute('data-highlighted', 'true');
      expect(scrollIntoViewMock).toHaveBeenCalled();
    });

    const other = document.querySelector('[data-notification-id="notif-1"]');
    expect(other).not.toHaveAttribute('data-highlighted');
  });

  it('fetches and highlights a deep-linked notification not on the current page', async () => {
    const listedNotification = makeNotification('notif-1', 'First notification');
    const deepLinkedNotification = makeNotification(
      'notif-99',
      'Deep-linked notification',
    );
    const mockApi = createMockNotificationsApi({
      getNotifications: jest.fn().mockResolvedValue({
        notifications: [listedNotification],
        totalCount: 1,
      }),
      getNotification: jest.fn().mockResolvedValue(deepLinkedNotification),
    });

    await renderInTestApp(
      <TestApiProvider
        apis={[
          [notificationsApiRef, mockApi],
          [toastApiRef, mockToastApi],
        ]}
      >
        <NotificationsPage />
      </TestApiProvider>,
      { routeEntries: ['/notifications?id=notif-99'] },
    );

    expect(
      await screen.findByText('Deep-linked notification'),
    ).toBeInTheDocument();
    expect(mockApi.getNotification).toHaveBeenCalledWith('notif-99');

    const highlighted = document.querySelector(
      '[data-notification-id="notif-99"]',
    );
    expect(highlighted).toHaveAttribute('data-highlighted', 'true');
  });
});
