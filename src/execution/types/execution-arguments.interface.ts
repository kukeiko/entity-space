import { Entity, EntitySchema, PackedEntitySelection, WhereEntity } from "@entity-space/elements";
import { Class } from "@entity-space/utils";
import { Subject } from "rxjs";

export interface EntityQueryOptions {
    cache?: boolean | QueryCacheOptions;
    isLoading$?: Subject<boolean>;
}

export interface QueryReactivityOptions {
    additionalBlueprints?: Class[];
}

export interface QueryCacheOptions {
    key?: unknown;
    refresh?: boolean;
    refreshDelay?: number;
    refreshInterval?: number;
    reactive?: boolean | QueryReactivityOptions;
    maxAge?: string | number;
}

export interface QueryArguments {
    schema: EntitySchema;
    select?: PackedEntitySelection;
    where?: WhereEntity;
    parameters?: QueryArgumentsParameters;
    sort?: QueryArgumentsSort[];
    page?: QueryArgumentsPage;
}

export interface QueryArgumentsParameters {
    blueprint: Class;
    value: Entity;
}

export interface QueryArgumentsSort {
    key: string | PackedEntitySelection;
    ascending: boolean;
}

export interface QueryArgumentsPage {
    from: number;
    to: number;
}

export interface HydrateArguments {
    blueprint: Class;
    entities: Entity[];
    select: PackedEntitySelection;
    cache?: boolean | QueryCacheOptions;
}

export interface EntityMutationCacheOptions {
    key?: unknown;
}

export interface EntityMutationOptions {
    cache: false | EntityMutationCacheOptions;
    /**
     * If true, no further changes are dispatched once a change failed. Otherwise (default), only changes depending
     * on the failed one are skipped.
     */
    stopOnFailure: boolean;
}
