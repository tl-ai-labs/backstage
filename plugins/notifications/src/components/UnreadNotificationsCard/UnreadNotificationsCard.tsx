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

import { useCallback, useEffect, useRef, useState } from 'react';
// @ts-ignore
import RelativeTime from 'react-relative-time';
import {
  Notification,
  NotificationSignal,
} from '@backstage/plugin-notifications-common';
import { useApi, useApiHolder, useRouteRef } from '@backstage/core-plugin-api';
import { toastApiRef } from '@backstage/frontend-plugin-api';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { Link, Progress, ResponseErrorPanel } from '@backstage/core-components';
import { useSignal } from '@backstage/plugin-signals-react';
import { ButtonIcon, Text, Tooltip, TooltipTrigger } from '@backstage/ui';
import { RiCheckboxCircleLine, RiRssFill } from '@remixicon/react';

import { notificationsApiRef } from '../../api';
import { rootRouteRef } from '../../routes';
import { notificationsTranslationRef } from '../../translation';
import { SeverityIcon } from '../NotificationsTable/SeverityIcon';
import styles from './UnreadNotificationsCard.module.css';

const DEFAULT_LIMIT = 5;
const DEFAULT_POLLING_INTERVAL_MS = 30_000;

/**
 * Props for {@link UnreadNotificationsCard}.
 *
 * @public
 */
export type UnreadNotificationsCardProps = {
  /** Maximum number of unread notifications to display. Defaults to 5. */
  limit?: number;
  /**
   * Polling interval in milliseconds when the signals plugin is unavailable.
   * Set to `0` to disable polling. Defaults to 30000 (30 seconds).
   */
  pollingIntervalMs?: number;
  /** Mark notification as read when opening the link. Defaults to false. */
  markAsReadOnLinkOpen?: boolean;
};

function useNotificationsRoute(): string {
  try {
    const route = useRouteRef(rootRouteRef);
    return route();
  } catch {
    return '/notifications';
  }
}

/**
 * Home-page card content showing the signed-in user's latest unread
 * notifications with mark-as-read actions, deep links to the highlighted
 * notification, and live updates via signals (with a polling fallback).
 *
 * @public
 */
export const UnreadNotificationsCard = (
  props: UnreadNotificationsCardProps,
) => {
  const {
    limit = DEFAULT_LIMIT,
    pollingIntervalMs = DEFAULT_POLLING_INTERVAL_MS,
    markAsReadOnLinkOpen = false,
  } = props;

  const { t } = useTranslationRef(notificationsTranslationRef);
  const notificationsApi = useApi(notificationsApiRef);
  const apiHolder = useApiHolder();
  const toastApi = apiHolder.get(toastApiRef);
  const notificationsRoute = useNotificationsRoute();
  const { lastSignal, isSignalsAvailable } =
    useSignal<NotificationSignal>('notifications');

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | undefined>(undefined);
  const [markingIds, setMarkingIds] = useState<Set<string>>(() => new Set());

  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchNotifications = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    try {
      const response = await notificationsApi.getNotifications({
        read: false,
        limit,
        offset: 0,
        sort: 'created',
        sortOrder: 'desc',
      });
      if (mountedRef.current && requestId === requestIdRef.current) {
        setNotifications(response.notifications);
        setError(undefined);
        setLoading(false);
      }
    } catch (err) {
      if (mountedRef.current && requestId === requestIdRef.current) {
        setError(err instanceof Error ? err : new Error(String(err)));
        setLoading(false);
      }
    }
  }, [notificationsApi, limit]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  useEffect(() => {
    if (lastSignal?.action) {
      fetchNotifications();
    }
  }, [lastSignal, fetchNotifications]);

  useEffect(() => {
    if (isSignalsAvailable || pollingIntervalMs <= 0) {
      return undefined;
    }

    const intervalId = setInterval(() => {
      fetchNotifications();
    }, pollingIntervalMs);

    return () => {
      clearInterval(intervalId);
    };
  }, [isSignalsAvailable, pollingIntervalMs, fetchNotifications]);

  const handleMarkAsRead = useCallback(
    async (id: string) => {
      setMarkingIds(prev => new Set(prev).add(id));
      try {
        await notificationsApi.updateNotifications({
          ids: [id],
          read: true,
        });
        if (mountedRef.current) {
          setNotifications(prev => prev.filter(n => n.id !== id));
        }
        await fetchNotifications();
      } catch {
        if (mountedRef.current) {
          toastApi?.post({
            title: t('unreadCard.errors.markAsReadFailed'),
            status: 'danger',
          });
        }
      } finally {
        if (mountedRef.current) {
          setMarkingIds(prev => {
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
        }
      }
    },
    [notificationsApi, fetchNotifications, toastApi, t],
  );

  if (loading) {
    return <Progress />;
  }

  if (error) {
    return <ResponseErrorPanel error={error} />;
  }

  return (
    <div>
      {notifications.length === 0 ? (
        <Text variant="body-medium" color="secondary">
          {t('unreadCard.emptyMessage')}
        </Text>
      ) : (
        <ul className={styles.list}>
          {notifications.map(notification => {
            const detailUrl = `${notificationsRoute}?id=${encodeURIComponent(
              notification.id,
            )}`;
            const isMarking = markingIds.has(notification.id);

            return (
              <li key={notification.id} className={styles.listItem}>
                <div className={styles.itemContent}>
                  <div className={styles.iconWrapper}>
                    <SeverityIcon severity={notification.payload.severity} />
                  </div>
                  <div className={styles.textWrapper}>
                    <Text variant="body-medium">
                      <Link
                        to={detailUrl}
                        onClick={() => {
                          if (markAsReadOnLinkOpen && !notification.read) {
                            handleMarkAsRead(notification.id);
                          }
                        }}
                      >
                        {notification.payload.title}
                      </Link>
                    </Text>
                    {notification.payload.description ? (
                      <Text
                        variant="body-small"
                        color="secondary"
                        className={styles.description}
                      >
                        {notification.payload.description}
                      </Text>
                    ) : null}
                    <Text
                      variant="body-small"
                      color="secondary"
                      className={styles.meta}
                    >
                      {!notification.user && (
                        <RiRssFill size={14} className={styles.broadcastIcon} />
                      )}
                      {notification.origin && `${notification.origin} • `}
                      {notification.payload.topic &&
                        `${notification.payload.topic} • `}
                      {notification.created && (
                        <RelativeTime value={notification.created} />
                      )}
                    </Text>
                  </div>
                </div>
                <TooltipTrigger>
                  <ButtonIcon
                    aria-label={t('unreadCard.markAsRead')}
                    isDisabled={isMarking}
                    onPress={() => handleMarkAsRead(notification.id)}
                    icon={<RiCheckboxCircleLine size={16} />}
                    variant="tertiary"
                  />
                  <Tooltip>{t('unreadCard.markAsRead')}</Tooltip>
                </TooltipTrigger>
              </li>
            );
          })}
        </ul>
      )}
      <div className={styles.footer}>
        <Link to={notificationsRoute}>{t('unreadCard.viewAll')}</Link>
      </div>
    </div>
  );
};

/** @public */
export const Content = UnreadNotificationsCard;
