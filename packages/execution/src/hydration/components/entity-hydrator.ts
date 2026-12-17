import {
    EntityBlueprint,
    EntitySchema,
    EntitySelection,
    PackedEntitySelection,
    SelectEntity,
} from "@entity-space/elements";
import { EntityQueryExecutionContext } from "../../structures/entity-query-execution-context";
import { AcceptedEntityHydration } from "../structures/accepted-entity-hydration";

export type HydrateEntitiesFn<B = {}, S = {}, P = {}> = (args: {
    entities: SelectEntity<EntityBlueprint.Type<B>, S>[];
    selection: PackedEntitySelection<EntityBlueprint.Type<B>>;
    context: EntityQueryExecutionContext;
    parameters: EntityBlueprint.Type<P>;
}) => void | Promise<void>;

export abstract class EntityHydrator {
    abstract expand(schema: EntitySchema, openSelection: EntitySelection): false | EntitySelection;

    abstract accept(
        schema: EntitySchema,
        availableSelection: EntitySelection,
        openSelection: EntitySelection,
        parametersSchema?: EntitySchema,
    ): AcceptedEntityHydration | false;
}
