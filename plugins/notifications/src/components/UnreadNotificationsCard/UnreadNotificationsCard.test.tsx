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

import { act, fireEvent, screen, within } from '@testing-library/react';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { Notification } from '@backstage/plugin-notifications-common';
import { SignalApi, signalApiRef } from '@backstage/plugin-signals-react';
import { NotificationsApi, notificationsApiRef } from '../../api';
import { rootRouteRef } from '../../routes';
import { UnreadNotificationsCard } from './UnreadNotificationsCard';

function makeNotification(
  id: string,
  overrides: Partial<Notification> & {
    payload?: Partial<Notification['payload']>;
  } = {},
): Notification {
  const { payload, ...rest } = overrides;
  return {
    id,
    user: 'user:default/alice',
    created: new Date('2026-12-10T10:00:00Z'),
    origin: 'scaffolder',
    payload: {
      title: `Notification ${id}`,
      description: `Description for ${id}`,
      severity: 'normal',
      topic: 'builds',
      ...payload,
    },
    ...rest,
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
    getStatus: jest.fn().mockResolvedValue({ unread: 0, read: 0 }),
    updateNotifications: jest.fn().mockResolvedValue([]),
    getNotificationSettings: jest.fn().mockResolvedValue({ channels: [] }),
    updateNotificationSettings: jest.fn().mockResolvedValue({ channels: [] }),
    getTopics: jest.fn().mockResolvedValue({ topics: [] }),
    ...overrides,
  };
}

describe('UnreadNotificationsCard', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('renders latest unread notifications with deep links, empty state, and error state', async () => {
    const notifications = [
      makeNotification('n-1', {
        payload: {
          title: 'Scaffolder task failed',
          description: 'Template create-service failed in step publish',
          severity: 'high',
          topic: 'scaffolder',
        },
      }),
      makeNotification('n-2', {
        user: null,
        origin: 'platform',
        payload: {
          title: 'Cluster maintenance tonight',
          severity: 'normal',
          topic: 'announcements',
        },
      }),
    ];

    const notificationsApi = createMockNotificationsApi({
      getNotifications: jest.fn().mockResolvedValue({
        notifications,
        totalCount: 2,
      }),
    });

    const { unmount } = await renderInTestApp(
      <TestApiProvider apis={[[notificationsApiRef, notificationsApi]]}>
        <UnreadNotificationsCard pollingIntervalMs={0} />
      </TestApiProvider>,
      { mountedRoutes: { '/notifications': rootRouteRef } },
    );

    const firstLink = await screen.findByRole('link', {
      name: 'Scaffolder task failed',
    });
    expect(firstLink).toHaveAttribute('href', '/notifications?id=n-1');
    expect(
      screen.getByText('Template create-service failed in step publish'),
    ).toBeInTheDocument();

    const secondLink = screen.getByRole('link', {
      name: 'Cluster maintenance tonight',
    });
    expect(secondLink).toHaveAttribute('href', '/notifications?id=n-2');

    const viewAllLink = screen.getByRole('link', {
      name: 'View all notifications',
    });
    expect(viewAllLink).toHaveAttribute('href', '/notifications');

    expect(notificationsApi.getNotifications).toHaveBeenCalledWith({
      read: false,
      limit: 5,
      offset: 0,
      sort: 'created',
      sortOrder: 'desc',
    });

    unmount();

    // Empty state
    const emptyApi = createMockNotificationsApi();
    const { unmount: unmountEmpty } = await renderInTestApp(
      <TestApiProvider apis={[[notificationsApiRef, emptyApi]]}>
        <UnreadNotificationsCard pollingIntervalMs={0} />
      </TestApiProvider>,
      { mountedRoutes: { '/notifications': rootRouteRef } },
    );
    expect(
      await screen.findByText('No unread notifications'),
    ).toBeInTheDocument();
    unmountEmpty();

    // Error state
    const failingApi = createMockNotificationsApi({
      getNotifications: jest
        .fn()
        .mockRejectedValue(new Error('Failed to load unread items')),
    });
    await renderInTestApp(
      <TestApiProvider apis={[[notificationsApiRef, failingApi]]}>
        <UnreadNotificationsCard pollingIntervalMs={0} />
      </TestApiProvider>,
      { mountedRoutes: { '/notifications': rootRouteRef } },
    );
    expect(
      (await screen.findAllByText(/Failed to load unread items/)).length,
    ).toBeGreaterThan(0);
  });

  it('marks a notification as read and refreshes the list', async () => {
    const first = makeNotification('n-1', {
      payload: { title: 'Entity catalog error' },
    });
    const second = makeNotification('n-2', {
      payload: { title: 'Platform broadcast' },
    });
    const third = makeNotification('n-3', {
      payload: { title: 'Backfilled alert' },
    });

    const notificationsApi = createMockNotificationsApi({
      getNotifications: jest
        .fn()
        .mockResolvedValueOnce({
          notifications: [first, second],
          totalCount: 3,
        })
        .mockResolvedValueOnce({
          notifications: [second, third],
          totalCount: 2,
        }),
      updateNotifications: jest.fn().mockResolvedValue([first]),
    });

    await renderInTestApp(
      <TestApiProvider apis={[[notificationsApiRef, notificationsApi]]}>
        <UnreadNotificationsCard limit={2} pollingIntervalMs={0} />
      </TestApiProvider>,
      { mountedRoutes: { '/notifications': rootRouteRef } },
    );

    const firstLink = await screen.findByRole('link', {
      name: 'Entity catalog error',
    });
    const listItem = firstLink.closest('li')!;
    const markReadButton = within(listItem).getByRole('button', {
      name: 'Mark as read',
    });

    fireEvent.click(markReadButton);

    expect(
      await screen.findByRole('link', { name: 'Backfilled alert' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Entity catalog error' }),
    ).not.toBeInTheDocument();
    expect(notificationsApi.updateNotifications).toHaveBeenCalledWith({
      ids: ['n-1'],
      read: true,
    });
  });

  it('refreshes on notification signals without polling and cleans up the subscription on unmount', async () => {
    jest.useFakeTimers();

    const initial = makeNotification('n-1', {
      payload: { title: 'Initial alert' },
    });
    const incoming = makeNotification('n-2', {
      payload: { title: 'Live signal alert' },
    });

    const notificationsApi = createMockNotificationsApi({
      getNotifications: jest
        .fn()
        .mockResolvedValueOnce({ notifications: [initial], totalCount: 1 })
        .mockResolvedValueOnce({
          notifications: [incoming, initial],
          totalCount: 2,
        }),
    });

    let signalCallback: ((msg: any) => void) | undefined;
    const unsubscribe = jest.fn();
    const signalApi: SignalApi = {
      subscribe: jest.fn((_channel, cb) => {
        signalCallback = cb;
        return { unsubscribe };
      }),
    };

    const { unmount } = await renderInTestApp(
      <TestApiProvider
        apis={[
          [notificationsApiRef, notificationsApi],
          [signalApiRef, signalApi],
        ]}
      >
        <UnreadNotificationsCard pollingIntervalMs={5000} />
      </TestApiProvider>,
      { mountedRoutes: { '/notifications': rootRouteRef } },
    );

    expect(
      await screen.findByRole('link', { name: 'Initial alert' }),
    ).toBeInTheDocument();
    expect(signalApi.subscribe).toHaveBeenCalledWith(
      'notifications',
      expect.any(Function),
    );
    expect(notificationsApi.getNotifications).toHaveBeenCalledTimes(1);

    // Polling must not fire when signals are available
    await act(async () => {
      jest.advanceTimersByTime(15000);
    });
    expect(notificationsApi.getNotifications).toHaveBeenCalledTimes(1);

    // Signal triggers a refresh
    await act(async () => {
      signalCallback?.({
        action: 'new_notification',
        notification_id: 'n-2',
      });
    });

    expect(
      await screen.findByRole('link', { name: 'Live signal alert' }),
    ).toBeInTheDocument();
    expect(notificationsApi.getNotifications).toHaveBeenCalledTimes(2);

    // Unmount cleans up signal subscription
    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('polls on an interval when signals are unavailable and clears the timer on unmount', async () => {
    jest.useFakeTimers();

    const initial = makeNotification('n-1', {
      payload: { title: 'Initial alert' },
    });
    const polled = makeNotification('n-2', {
      payload: { title: 'Polled alert' },
    });

    const notificationsApi = createMockNotificationsApi({
      getNotifications: jest
        .fn()
        .mockResolvedValueOnce({ notifications: [initial], totalCount: 1 })
        .mockResolvedValueOnce({
          notifications: [polled, initial],
          totalCount: 2,
        }),
    });

    const { unmount } = await renderInTestApp(
      <TestApiProvider apis={[[notificationsApiRef, notificationsApi]]}>
        <UnreadNotificationsCard pollingIntervalMs={5000} />
      </TestApiProvider>,
      { mountedRoutes: { '/notifications': rootRouteRef } },
    );

    expect(
      await screen.findByRole('link', { name: 'Initial alert' }),
    ).toBeInTheDocument();
    expect(notificationsApi.getNotifications).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(5000);
    });

    expect(
      await screen.findByRole('link', { name: 'Polled alert' }),
    ).toBeInTheDocument();
    expect(notificationsApi.getNotifications).toHaveBeenCalledTimes(2);

    // Unmount clears the polling timer
    unmount();

    await act(async () => {
      jest.advanceTimersByTime(20000);
    });
    expect(notificationsApi.getNotifications).toHaveBeenCalledTimes(2);
  });
});
