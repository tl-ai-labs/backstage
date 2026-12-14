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
import { useReducer, useState } from 'react';
import useInterval from 'react-use/esm/useInterval';
import { Link, Progress } from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/core-plugin-api';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { useSignal } from '@backstage/plugin-signals-react';
import { Button, Flex, Text } from '@backstage/ui';
import { notificationsApiRef } from '../api';
import { useNotificationsApi } from '../hooks';
import { rootRouteRef } from '../routes';
import { notificationsTranslationRef } from '../translation';
import { SeverityIcon } from './NotificationsTable/SeverityIcon';

export function Content() {
  const { t } = useTranslationRef(notificationsTranslationRef);
  const route = useRouteRef(rootRouteRef)();
  const api = useApi(notificationsApiRef);
  const { lastSignal, isSignalsAvailable } = useSignal('notifications');
  const [revision, refresh] = useReducer((n: number) => n + 1, 0);
  useInterval(refresh, isSignalsAvailable ? null : 30_000);
  const { value, loading, error } = useNotificationsApi(
    client =>
      client.getNotifications({
        read: false,
        limit: 5,
        sort: 'created',
        sortOrder: 'desc',
      }),
    [lastSignal, revision],
  );
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function markAsRead(id: string) {
    setPending(true);
    setFailed(false);
    try {
      await api.updateNotifications({ ids: [id], read: true });
      refresh();
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <Flex direction="column" gap="2">
      {loading && !value && <Progress />}
      {error && <Text role="alert">{t('home.loadFailed')}</Text>}
      {failed && (
        <Text role="alert">{t('sidebar.errors.markAsReadFailed')}</Text>
      )}
      {value?.notifications.length === 0 && <Text>{t('home.empty')}</Text>}
      {value?.notifications.map(({ id, payload }) => (
        <Flex key={id} align="center" gap="2">
          <SeverityIcon severity={payload.severity} />
          <Link
            style={{ flex: 1, overflowWrap: 'anywhere' }}
            to={`${route}?id=${encodeURIComponent(id)}`}
          >
            {payload.title}
          </Link>
          <Button
            size="small"
            variant="tertiary"
            isDisabled={pending || loading}
            onPress={() => markAsRead(id)}
          >
            {t('home.markAsRead')}
          </Button>
        </Flex>
      ))}
      <Link to={route}>{t('home.viewAll')}</Link>
    </Flex>
  );
}
