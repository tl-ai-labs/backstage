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
import { Link, Progress, ResponseErrorPanel } from '@backstage/core-components';
import {
  useApi,
  useApiHolder,
  useRouteRef,
} from '@backstage/core-plugin-api';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { toastApiRef } from '@backstage/frontend-plugin-api';
import {
  Notification,
  NotificationSignal,
} from '@backstage/plugin-notifications-common';
import { useSignal } from '@backstage/plugin-signals-react';
import {
  ButtonIcon,
  Flex,
  Text,
  Tooltip,
  TooltipTrigger,
} from '@backstage/ui';
import { RiCheckboxCircleLine, RiRssFill } from '@remixicon/react';
import { notificationsApiRef } from '../../api';
import { rootRouteRef } from '../../routes';
import { notificationsTranslationRef } from '../../translation';
import { SeverityIcon } from '../NotificationsTable/SeverityIcon';
import styles from './HomePageUnreadNotifications.module.css';

const DEFAULT_LIMIT = 5;
const DEFAULT_POLL_INTERVAL_MS = 30000;

/**
 * Props for the HomePageUnreadNotifications component.
 *
 * @public
 */
export type HomePageUnreadNotificationsProps = {
  /**
   * Maximum number of unread notifications to display. Defaults to 5.
   */
  limit?: number;
  /**
   * Polling interval in milliseconds used as a fallback when the signals plugin
   * is unavailable. Set to 0 or a negative value to disable polling. Defaults to 30000.
   */
  pollIntervalMs?: number;
};

/**
 * Content component displaying the signed-in user's latest unread notifications.
 *
 * @internal
 */
export const Content = (props: HomePageUnreadNotificationsProps) => {
  const { limit = DEFAULT_LIMIT, pollIntervalMs = DEFAULT_POLL_INTERVAL_MS } =
    props;

  const { t } = useTranslationRef(notificationsTranslationRef);
  const notificationsApi = useApi(notificationsApiRef);
  const apiHolder = useApiHolder();
  const toastApi = apiHolder.get(toastApiRef);
  const notificationsRoute = useRouteRef(rootRouteRef);
  const baseUrl = notificationsRoute();

  const { lastSignal, isSignalsAvailable } =
    useSignal<NotificationSignal>('notifications');

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | undefined>(undefined);
  const [markingIds, setMarkingIds] = useState<Set<string>>(() => new Set());

  const isMountedRef = useRef(true);
  const requestIdRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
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
      if (!isMountedRef.current || requestId !== requestIdRef.current) {
        return;
      }
      setNotifications(response.notifications);
      setTotalCount(response.totalCount);
      setError(undefined);
    } catch (err) {
      if (!isMountedRef.current || requestId !== requestIdRef.current) {
        return;
      }
      setError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      if (isMountedRef.current && requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [notificationsApi, limit]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  useEffect(() => {
    if (lastSignal && lastSignal.action) {
      fetchNotifications();
    }
  }, [lastSignal, fetchNotifications]);

  useEffect(() => {
    if (isSignalsAvailable || pollIntervalMs <= 0) {
      return undefined;
    }
    const timer = setInterval(() => {
      fetchNotifications();
    }, pollIntervalMs);
    return () => {
      clearInterval(timer);
    };
  }, [isSignalsAvailable, pollIntervalMs, fetchNotifications]);

  const handleMarkAsRead = useCallback(
    async (id: string) => {
      setMarkingIds(prev => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
      try {
        await notificationsApi.updateNotifications({
          ids: [id],
          read: true,
        });
        if (!isMountedRef.current) {
          return;
        }
        setNotifications(prev => prev.filter(n => n.id !== id));
        setTotalCount(prev => Math.max(0, prev - 1));
        await fetchNotifications();
      } catch {
        if (isMountedRef.current) {
          toastApi?.post({
            title: t('homeCard.markAsReadFailed'),
            status: 'danger',
          });
        }
      } finally {
        if (isMountedRef.current) {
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

  if (notifications.length === 0) {
    return (
      <Text variant="body-medium" color="secondary">
        {t('homeCard.emptyMessage')}
      </Text>
    );
  }

  const markAsReadLabel = t('homeCard.markAsRead');

  return (
    <div>
      <ul className={styles.list}>
        {notifications.map(notification => {
          const notificationUrl = `${baseUrl}?id=${encodeURIComponent(
            notification.id,
          )}`;
          return (
            <li key={notification.id} className={styles.item}>
              <div className={styles.itemMain}>
                <div className={styles.severityIcon}>
                  <SeverityIcon severity={notification.payload.severity} />
                </div>
                <Flex direction="column" gap="1" className={styles.itemContent}>
                  <Text variant="body-medium">
                    <Link to={notificationUrl}>
                      {notification.payload.title}
                    </Link>
                  </Text>
                  <Text variant="body-small" color="secondary">
                    {!notification.user && (
                      <RiRssFill size={14} className={styles.broadcastIcon} />
                    )}
                    {notification.origin && (
                      <>
                        <span className={styles.metaItem}>
                          {notification.origin}
                        </span>
                        &bull;
                      </>
                    )}
                    {notification.payload.topic && (
                      <>
                        <span className={styles.metaItem}>
                          {notification.payload.topic}
                        </span>
                        &bull;
                      </>
                    )}
                    {notification.created && (
                      <RelativeTime
                        value={notification.created}
                        className={styles.metaItem}
                      />
                    )}
                  </Text>
                </Flex>
              </div>
              <TooltipTrigger>
                <ButtonIcon
                  aria-label={markAsReadLabel}
                  isDisabled={markingIds.has(notification.id)}
                  onPress={() => handleMarkAsRead(notification.id)}
                  icon={<RiCheckboxCircleLine size={16} />}
                  variant="secondary"
                />
                <Tooltip>{markAsReadLabel}</Tooltip>
              </TooltipTrigger>
            </li>
          );
        })}
      </ul>
      {totalCount > notifications.length && (
        <div className={styles.footer}>
          <Text variant="body-small">
            <Link to={baseUrl}>{t('homeCard.viewAll')}</Link>
          </Text>
        </div>
      )}
    </div>
  );
};
