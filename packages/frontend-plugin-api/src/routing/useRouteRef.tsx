/*
 * Copyright 2020 The Backstage Authors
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

import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AnyRouteRefParams } from './types';
import { RouteRef } from './RouteRef';
import { SubRouteRef } from './SubRouteRef';
import { ExternalRouteRef } from './ExternalRouteRef';
import {
  RouteFunc,
  RouteResolutionApi,
  routeResolutionApiRef,
  useApi,
} from '../apis';

const ROUTE_RESOLUTION_LIFECYCLE = Symbol.for(
  '@backstage/route-resolution-lifecycle',
);

type RouteResolutionLifecycle = {
  isFinalized(): boolean;
  getRevision(): number;
  subscribe(listener: () => void): () => void;
};

function getRouteResolutionLifecycle(
  api: RouteResolutionApi,
): RouteResolutionLifecycle | undefined {
  return (
    api as RouteResolutionApi & {
      [ROUTE_RESOLUTION_LIFECYCLE]?: RouteResolutionLifecycle;
    }
  )[ROUTE_RESOLUTION_LIFECYCLE];
}

/**
 * React hook for constructing URLs to routes.
 *
 * @remarks
 *
 * See {@link https://backstage.io/docs/plugins/composability#routing-system}
 *
 * During app startup before the app tree has been finalized, routes that have
 * not yet been mounted resolve to `undefined` and the hook re-renders with the
 * resolved route function once finalization completes.
 *
 * @param routeRef - The ref to route that should be converted to URL.
 * @returns A function that will in turn return the concrete URL of the `routeRef`, or `undefined` if the route is not available.
 * @public
 */
export function useRouteRef<TParams extends AnyRouteRefParams>(
  routeRef:
    | RouteRef<TParams>
    | SubRouteRef<TParams>
    | ExternalRouteRef<TParams>,
): RouteFunc<TParams> | undefined {
  const { pathname } = useLocation();
  const routeResolutionApi = useApi(routeResolutionApiRef);
  const lifecycle = getRouteResolutionLifecycle(routeResolutionApi);
  const [revision, setRevision] = useState(() => lifecycle?.getRevision() ?? 0);

  useEffect(() => {
    if (!lifecycle) {
      return undefined;
    }

    setRevision(lifecycle.getRevision());
    if (lifecycle.isFinalized()) {
      return undefined;
    }

    return lifecycle.subscribe(() => {
      setRevision(lifecycle.getRevision());
    });
  }, [lifecycle]);

  const routeFunc = useMemo(
    () => routeResolutionApi.resolve(routeRef, { sourcePath: pathname }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [routeResolutionApi, routeRef, pathname, revision],
  );

  return routeFunc;
}
