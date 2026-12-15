import { EntityQuery, getSelectedSchemas } from "@entity-space/elements";
import { Class } from "@entity-space/utils";
import { uniqBy } from "lodash";
import {
    concat,
    defer,
    delay,
    filter,
    finalize,
    map,
    Observable,
    of,
    repeat,
    startWith,
    Subject,
    switchMap,
    tap,
} from "rxjs";
import { EntityCache } from "../cache/components/entity-cache";
import { EntityServices } from "../components/entity-service-container";
import { expandSourcedSelection } from "../sourcing/functions/expand-source-selection.fn";
import { EntityQueryExecutionContext } from "../structures/entity-query-execution-context";
import { EntityQueryOptions, QueryCacheOptions } from "../types/execution-arguments.interface";
import { executeQuery } from "./execute-query.fn";

function loadFromSource$<T>(
    services: EntityServices,
    query: EntityQuery,
    isLoading$?: Subject<boolean>,
): Observable<T[]> {
    const cache = new EntityCache(services.getTracing());
    const context = new EntityQueryExecutionContext(query, cache, { loadFromSource: true });

    return defer(() => {
        isLoading$?.next(true);

        return executeQuery<T>(services, query, context);
    }).pipe(finalize(() => isLoading$?.next(false)));
}

function loadFromCacheAndSource$<T>(
    services: EntityServices,
    query: EntityQuery,
    cache: EntityCache,
    isLoading$?: Subject<boolean>,
    maxTimestamp?: string,
): Observable<T[]> {
    const context = new EntityQueryExecutionContext(query, cache, {
        loadFromSource: true,
        readFromCache: true,
        writeToCache: true,
        maxTimestamp,
    });

    return defer(() => {
        isLoading$?.next(true);
        return executeQuery<T>(services, query, context);
    }).pipe(finalize(() => isLoading$?.next(false)));
}

function loadFromCacheThenRefreshFromSource$<T>(
    services: EntityServices,
    query: EntityQuery,
    cache: EntityCache,
    refreshDelay = 0,
    refreshInterval?: number,
    isLoading$?: Subject<boolean>,
    maxTimestamp?: string,
): Observable<T[]> {
    return concat(
        defer(() => {
            if (!cache.subtractByCache(query)) {
                // if the query is not fully cached, skip refresh delay and load from source immediately
                refreshDelay = 0;
            }

            const context = new EntityQueryExecutionContext(query, cache, {
                loadFromSource: false,
                readFromCache: true,
                maxTimestamp,
            });

            return executeQuery<T>(services, query, context);
        }),
        defer(() => {
            const loadFromSource$ = of(undefined).pipe(
                delay(refreshDelay),
                switchMap(() => {
                    isLoading$?.next(true);
                    const context = new EntityQueryExecutionContext(query, cache, {
                        loadFromSource: true,
                        readFromCache: false,
                        writeToCache: true,
                    });

                    return executeQuery<T>(services, query, context);
                }),
                finalize(() => {
                    isLoading$?.next(false);
                }),
            );

            if (refreshInterval) {
                return loadFromSource$.pipe(repeat({ delay: refreshInterval }));
            }

            return loadFromSource$;
        }),
    );
}

function getReactiveReloadTrigger(
    services: EntityServices,
    query: EntityQuery,
    cache: EntityCache,
    additionalBlueprints?: readonly Class[],
): Observable<void> {
    const expandedSelection = expandSourcedSelection(services, query.getSchema(), query.getSelection());
    let selectedSchemas = getSelectedSchemas(query.getSchema(), expandedSelection);

    if (additionalBlueprints?.length) {
        const additionalSchemas = additionalBlueprints.map(blueprint =>
            services.getCatalog().getSchemaByBlueprint(blueprint),
        );

        selectedSchemas = uniqBy([...selectedSchemas, ...additionalSchemas], schema => schema.getName());
    }

    selectedSchemas = selectedSchemas.filter(schema => schema.hasId());

    return cache.onChanges([query.getSchema(), ...selectedSchemas]).pipe(
        filter(change => change?.getQuery() !== query),
        tap(() => services.getTracing().reissuedReactiveQuery(query)),
        map(() => undefined),
        startWith(undefined),
    );
}

function toCacheOptions(options?: QueryCacheOptions | boolean): QueryCacheOptions | false {
    if (options === true) {
        return {};
    } else if (options === false || options === undefined) {
        return false;
    } else {
        return options;
    }
}

function toMaxTimestamp(cacheOptions: QueryCacheOptions): string | undefined {
    let maxTimestamp: string | undefined;

    if (cacheOptions.maxAge) {
        if (typeof cacheOptions.maxAge === "number") {
            maxTimestamp = new Date(Date.now() - cacheOptions.maxAge * 1000).toISOString();
        } else {
            maxTimestamp = cacheOptions.maxAge;
        }
    }

    return maxTimestamp;
}

export function query$<T>(
    services: EntityServices,
    query: EntityQuery | false,
    options: EntityQueryOptions = {},
): Observable<T[]> {
    return defer(() => {
        const { cache, isLoading$ } = options;

        if (query === false) {
            // [todo] ❌ trace that a query was effectively ignored
            return of([]);
        }

        services.getTracing().querySpawned(query);
        const cacheOptions = toCacheOptions(cache);
        const cacheKey = cacheOptions ? cacheOptions.key : undefined;
        let stream$: Observable<T[]>;

        if (cacheOptions === false) {
            stream$ = loadFromSource$<T>(services, query, isLoading$);
        } else {
            const cache = services.getOrCreateCache(cacheKey);
            const maxTimestamp = toMaxTimestamp(cacheOptions);
            const reactiveAdditionalBlueprints =
                typeof cacheOptions.reactive === "object" ? cacheOptions.reactive.additionalBlueprints : undefined;

            const reload$ = cacheOptions.reactive
                ? getReactiveReloadTrigger(services, query, cache, reactiveAdditionalBlueprints)
                : of(undefined);

            let load$: Observable<T[]>;

            if (!cacheOptions.refresh) {
                load$ = loadFromCacheAndSource$<T>(services, query, cache, isLoading$, maxTimestamp);
            } else {
                const loadFreshDelay = cacheOptions.refreshDelay ?? 0;
                const refreshInterval = cacheOptions.refreshInterval;

                load$ = loadFromCacheThenRefreshFromSource$<T>(
                    services,
                    query,
                    cache,
                    loadFreshDelay,
                    refreshInterval,
                    isLoading$,
                    maxTimestamp,
                );
            }

            stream$ = reload$.pipe(switchMap(() => load$));
        }

        return stream$.pipe(
            tap(() => {
                // [todo] ❌ add "query emit" trace with number of entities returned
            }),
            finalize(() => {
                services.getTracing().queryResolved(query);
            }),
        );
    });
}
