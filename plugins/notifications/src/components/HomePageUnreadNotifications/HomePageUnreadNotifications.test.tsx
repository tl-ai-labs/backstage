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

import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import {
  Notification,
  NotificationSignal,
} from '@backstage/plugin-notifications-common';
import { SignalApi, signalApiRef } from '@backstage/plugin-signals-react';
import { NotificationsApi, notificationsApiRef } from '../../api';
import { HomePageUnreadNotifications, notificationsPlugin } from '../../plugin';

const makeNotification = (
  id: string,
  overrides?: Partial<Notification>,
): Notification => ({
  id,
  user: 'user:default/guest',
  created: new Date('2026-01-01T10:00:00Z'),
  origin: 'scaffolder',
  payload: {
    title: `Notification ${id}`,
    description: `Description for ${id}`,
    severity: 'normal',
    topic: 'builds',
  },
  ...overrides,
});

const createMockNotificationsApi = (
  overrides?: Partial<jest.Mocked<NotificationsApi>>,
): jest.Mocked<NotificationsApi> => ({
  getNotifications: jest.fn().mockResolvedValue({
    notifications: [],
    totalCount: 0,
  }),
  getNotification: jest.fn(),
  getStatus: jest.fn().mockResolvedValue({ unread: 0, read: 0 }),
  updateNotifications: jest.fn().mockResolvedValue([]),
  getNotificationSettings: jest.fn(),
  updateNotificationSettings: jest.fn(),
  getTopics: jest.fn().mockResolvedValue({ topics: [] }),
  ...overrides,
});

describe('HomePageUnreadNotifications', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it('renders unread notifications with deep links and card title', async () => {
    const notifications = [
      makeNotification('notif-1', {
        payload: { title: 'Scaffolder task failed', severity: 'critical' },
      }),
      makeNotification('notif-2', {
        payload: { title: 'Entity error detected', severity: 'high' },
      }),
    ];
    const mockApi = createMockNotificationsApi({
      getNotifications: jest.fn().mockResolvedValue({
        notifications,
        totalCount: 5,
      }),
    });

    await renderInTestApp(
      <TestApiProvider apis={[[notificationsApiRef, mockApi]]}>
        <HomePageUnreadNotifications limit={2} pollIntervalMs={0} />
      </TestApiProvider>,
      {
        mountedRoutes: {
          '/notifications': notificationsPlugin.routes.root,
        },
      },
    );

    expect(await screen.findByText('Unread notifications')).toBeInTheDocument();
    const firstLink = await screen.findByRole('link', {
      name: 'Scaffolder task failed',
    });
    const secondLink = screen.getByRole('link', {
      name: 'Entity error detected',
    });

    expect(firstLink).toHaveAttribute('href', '/notifications?id=notif-1');
    expect(secondLink).toHaveAttribute('href', '/notifications?id=notif-2');
    expect(
      screen.getByRole('link', { name: 'View all notifications' }),
    ).toHaveAttribute('href', '/notifications');

    expect(mockApi.getNotifications).toHaveBeenCalledWith({
      read: false,
      limit: 2,
      offset: 0,
      sort: 'created',
      sortOrder: 'desc',
    });
  });

  it('renders empty state when there are no unread notifications', async () => {
    const mockApi = createMockNotificationsApi();

    await renderInTestApp(
      <TestApiProvider apis={[[notificationsApiRef, mockApi]]}>
        <HomePageUnreadNotifications pollIntervalMs={0} />
      </TestApiProvider>,
      {
        mountedRoutes: {
          '/notifications': notificationsPlugin.routes.root,
        },
      },
    );

    expect(
      await screen.findByText('No unread notifications'),
    ).toBeInTheDocument();
  });

  it('marks a notification as read and refreshes the list', async () => {
    const n1 = makeNotification('notif-1', {
      payload: { title: 'First alert', severity: 'high' },
    });
    const n2 = makeNotification('notif-2', {
      payload: { title: 'Second alert', severity: 'normal' },
    });
    const mockApi = createMockNotificationsApi({
      getNotifications: jest
        .fn()
        .mockResolvedValueOnce({ notifications: [n1, n2], totalCount: 2 })
        .mockResolvedValueOnce({ notifications: [n2], totalCount: 1 }),
      updateNotifications: jest.fn().mockResolvedValue([{ ...n1, read: new Date() }]),
    });

    await renderInTestApp(
      <TestApiProvider apis={[[notificationsApiRef, mockApi]]}>
        <HomePageUnreadNotifications pollIntervalMs={0} />
      </TestApiProvider>,
      {
        mountedRoutes: {
          '/notifications': notificationsPlugin.routes.root,
        },
      },
    );

    expect(await screen.findByText('First alert')).toBeInTheDocument();
    const markReadButtons = screen.getAllByRole('button', {
      name: 'Mark as read',
    });
    expect(markReadButtons).toHaveLength(2);

    fireEvent.click(markReadButtons[0]);

    await waitFor(() => {
      expect(mockApi.updateNotifications).toHaveBeenCalledWith({
        ids: ['notif-1'],
        read: true,
      });
    });

    await waitFor(() => {
      expect(screen.queryByText('First alert')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Second alert')).toBeInTheDocument();
  });

  it('refreshes live on signal and unsubscribes on unmount without polling', async () => {
    jest.useFakeTimers();

    const n1 = makeNotification('notif-1', {
      payload: { title: 'Initial alert', severity: 'normal' },
    });
    const n2 = makeNotification('notif-2', {
      payload: { title: 'Live alert', severity: 'critical' },
    });

    const mockApi = createMockNotificationsApi({
      getNotifications: jest
        .fn()
        .mockResolvedValueOnce({ notifications: [n1], totalCount: 1 })
        .mockResolvedValueOnce({ notifications: [n2, n1], totalCount: 2 }),
    });

    let signalCallback: ((msg: NotificationSignal) => void) | undefined;
    const unsubscribe = jest.fn();
    const mockSignalApi: SignalApi = {
      subscribe: jest.fn().mockImplementation((_channel, onMessage) => {
        signalCallback = onMessage;
        return { unsubscribe };
      }),
    };

    const { unmount } = await renderInTestApp(
      <TestApiProvider
        apis={[
          [notificationsApiRef, mockApi],
          [signalApiRef, mockSignalApi],
        ]}
      >
        <HomePageUnreadNotifications pollIntervalMs={5000} />
      </TestApiProvider>,
      {
        mountedRoutes: {
          '/notifications': notificationsPlugin.routes.root,
        },
      },
    );

    expect(await screen.findByText('Initial alert')).toBeInTheDocument();
    expect(mockSignalApi.subscribe).toHaveBeenCalledWith(
      'notifications',
      expect.any(Function),
    );
    expect(mockApi.getNotifications).toHaveBeenCalledTimes(1);

    // Polling must NOT run when signals are available
    act(() => {
      jest.advanceTimersByTime(15000);
    });
    expect(mockApi.getNotifications).toHaveBeenCalledTimes(1);

    // Emit a signal and verify live refresh
    act(() => {
      signalCallback?.({
        action: 'new_notification',
        notification_id: 'notif-2',
      });
    });

    expect(await screen.findByText('Live alert')).toBeInTheDocument();
    expect(mockApi.getNotifications).toHaveBeenCalledTimes(2);

    // Unmount cleans up signal subscription
    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('falls back to polling when signals are unavailable and clears timer on unmount', async () => {
    jest.useFakeTimers();

    const n1 = makeNotification('notif-1', {
      payload: { title: 'Initial alert', severity: 'normal' },
    });
    const n2 = makeNotification('notif-2', {
      payload: { title: 'Polled alert', severity: 'high' },
    });

    const mockApi = createMockNotificationsApi({
      getNotifications: jest
        .fn()
        .mockResolvedValueOnce({ notifications: [n1], totalCount: 1 })
        .mockResolvedValueOnce({ notifications: [n2, n1], totalCount: 2 }),
    });

    const { unmount } = await renderInTestApp(
      <TestApiProvider apis={[[notificationsApiRef, mockApi]]}>
        <HomePageUnreadNotifications pollIntervalMs={5000} />
      </TestApiProvider>,
      {
        mountedRoutes: {
          '/notifications': notificationsPlugin.routes.root,
        },
      },
    );

    expect(await screen.findByText('Initial alert')).toBeInTheDocument();
    expect(mockApi.getNotifications).toHaveBeenCalledTimes(1);

    act(() => {
      jest.advanceTimersByTime(5000);
    });

    expect(await screen.findByText('Polled alert')).toBeInTheDocument();
    expect(mockApi.getNotifications).toHaveBeenCalledTimes(2);

    // Unmount clears polling interval
    unmount();
    act(() => {
      jest.advanceTimersByTime(20000);
    });
    expect(mockApi.getNotifications).toHaveBeenCalledTimes(2);
  });
});
