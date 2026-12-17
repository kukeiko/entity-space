import { EntityBlueprint, EntityQuery, WhereEntityTyped } from "@entity-space/elements";
import { DeepPartial, MaybeAsync } from "@entity-space/utils";

export interface LoadEntitiesSort {
    key: string;
    ascending: boolean;
}
export interface LoadEntitiesPage {
    index: number;
    size: number;
    from: number;
    to: number;
    top: number;
    skip: number;
}

export type LoadEntitiesFn<B = {}, W = {}, S = {}, P = {}> = (args: {
    query: EntityQuery;
    selection: DeepPartial<S>;
    criteria: WhereEntityTyped<W, EntityBlueprint.Type<B>>;
    parameters: EntityBlueprint.Type<P>;
    sort?: LoadEntitiesSort[];
    page?: LoadEntitiesPage;
}) => MaybeAsync<EntityBlueprint.Type<B>> | MaybeAsync<EntityBlueprint.Type<B>[]>;
