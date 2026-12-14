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
import { act, fireEvent, screen } from '@testing-library/react';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { toastApiRef } from '@backstage/frontend-plugin-api';
import { signalApiRef } from '@backstage/plugin-signals-react';
import { notificationsApiRef } from '../api';
import { rootRouteRef } from '../routes';
import { HomePageNotifications } from '../plugin';
import { NfsNotificationsPage } from './NotificationsPage';

const item = { id: 'a&b', payload: { title: 'Task failed' } };
const unread = { notifications: [item], totalCount: 1 };
const empty = { notifications: [], totalCount: 0 };
const routes = { mountedRoutes: { '/alerts': rootRouteRef } };

describe('HomePageNotifications', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('links to unread items and refreshes after marking one as read', async () => {
    const getNotifications = jest
      .fn()
      .mockResolvedValueOnce(unread)
      .mockResolvedValue(empty);
    const updateNotifications = jest.fn().mockResolvedValue([]);
    await renderInTestApp(
      <TestApiProvider
        apis={[
          [notificationsApiRef, { getNotifications, updateNotifications }],
        ]}
      >
        <HomePageNotifications />
      </TestApiProvider>,
      routes,
    );
    expect(await screen.findByText('Unread notifications')).toBeInTheDocument();
    expect(
      await screen.findByRole('link', { name: 'Task failed' }),
    ).toHaveAttribute('href', '/alerts?id=a%26b');
    expect(getNotifications).toHaveBeenCalledWith({
      read: false,
      limit: 5,
      sort: 'created',
      sortOrder: 'desc',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Mark as read' }));
    expect(
      await screen.findByText('No unread notifications'),
    ).toBeInTheDocument();
    expect(updateNotifications).toHaveBeenCalledWith({
      ids: ['a&b'],
      read: true,
    });
    expect(screen.queryByText('Task failed')).not.toBeInTheDocument();
  });

  it('refreshes on notifications signals without polling and unsubscribes', async () => {
    jest.useFakeTimers();
    const unsubscribe = jest.fn();
    const subscribe = jest.fn().mockReturnValue({ unsubscribe });
    const getNotifications = jest
      .fn()
      .mockResolvedValueOnce(empty)
      .mockResolvedValue(unread);
    const { unmount } = await renderInTestApp(
      <TestApiProvider
        apis={[
          [notificationsApiRef, { getNotifications }],
          [signalApiRef, { subscribe }],
        ]}
      >
        <HomePageNotifications />
      </TestApiProvider>,
      routes,
    );
    expect(
      await screen.findByText('No unread notifications'),
    ).toBeInTheDocument();
    expect(subscribe).toHaveBeenCalledWith(
      'notifications',
      expect.any(Function),
    );
    act(() => {
      jest.advanceTimersByTime(60000);
    });
    expect(getNotifications).toHaveBeenCalledTimes(1);
    act(() => {
      subscribe.mock.calls[0][1]({ action: 'new' });
    });
    expect(await screen.findByText('Task failed')).toBeInTheDocument();
    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('polls only while mounted when signals are unavailable', async () => {
    jest.useFakeTimers();
    const intervals = jest.spyOn(window, 'setInterval');
    const clear = jest.spyOn(window, 'clearInterval');
    const getNotifications = jest
      .fn()
      .mockResolvedValueOnce(empty)
      .mockResolvedValue(unread);
    const { unmount } = await renderInTestApp(
      <TestApiProvider apis={[[notificationsApiRef, { getNotifications }]]}>
        <HomePageNotifications />
      </TestApiProvider>,
      routes,
    );
    expect(
      await screen.findByText('No unread notifications'),
    ).toBeInTheDocument();
    act(() => {
      jest.advanceTimersByTime(30000);
    });
    expect(await screen.findByText('Task failed')).toBeInTheDocument();
    const poll = intervals.mock.calls.findIndex(([, delay]) => delay === 30000);
    expect(poll).toBeGreaterThanOrEqual(0);
    unmount();
    expect(clear).toHaveBeenCalledWith(intervals.mock.results[poll].value);
    act(() => {
      jest.advanceTimersByTime(60000);
    });
    expect(getNotifications).toHaveBeenCalledTimes(2);
  });

  it.each([
    { result: unread, calls: [] },
    { result: empty, calls: [[item.id]] },
  ])(
    'highlights the linked notification with $result.totalCount items on the page',
    async ({ result, calls }) => {
      const api = {
        getNotifications: jest.fn().mockResolvedValue(result),
        getNotification: jest.fn().mockResolvedValue(item),
        getTopics: jest.fn().mockResolvedValue({ topics: [] }),
        getStatus: jest.fn().mockResolvedValue({ unread: 1 }),
      };
      await renderInTestApp(
        <TestApiProvider
          apis={[
            [notificationsApiRef, api],
            [toastApiRef, { post: jest.fn() }],
          ]}
        >
          <NfsNotificationsPage />
        </TestApiProvider>,
        { routeEntries: ['/notifications?id=a%26b'] },
      );
      expect(await screen.findByText('Task failed')).toHaveAttribute(
        'aria-current',
        'true',
      );
      expect(api.getNotification.mock.calls).toEqual(calls);
    },
  );
});
