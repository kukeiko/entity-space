import { EntitySchema } from "@entity-space/elements";
import { EntityServiceContainer } from "../../components/entity-service-container";
import { AutoJoinEntityHydrator } from "../components/auto-join-entity-hydrator";
import { EntityHydrator } from "../components/entity-hydrator";

export function getHydratorsForSchema(services: EntityServiceContainer, schema: EntitySchema): EntityHydrator[] {
    const explicit = services.getExplicitHydratorsFor(schema);

    return [...explicit, new AutoJoinEntityHydrator(services)];
}
