import { Entity, EntitySchema, EntitySelection } from "@entity-space/elements";
import { Path, readPath, writePath } from "@entity-space/utils";
import { AcceptedEntityHydration } from "../structures/accepted-entity-hydration";
import { EntityHydrator } from "./entity-hydrator";

export class PathedEntityHydrator extends EntityHydrator {
    constructor(hydrator: EntityHydrator, schema: EntitySchema, path: Path, pathedSchema: EntitySchema) {
        super();
        this.#hydrator = hydrator;
        this.#schema = schema;
        this.#path = path;
        this.#pathedSchema = pathedSchema;
    }

    readonly #hydrator: EntityHydrator;
    readonly #schema: EntitySchema;
    readonly #path: Path;
    readonly #pathedSchema: EntitySchema;

    override expand(schema: EntitySchema, openSelection: EntitySelection): false | EntitySelection {
        if (this.#schema.getName() !== schema.getName()) {
            return false;
        }

        const cutOpenSelection = readPath<EntitySelection>(this.#path, openSelection);

        if (cutOpenSelection === undefined) {
            return false;
        }

        const proposed = this.#hydrator.expand(this.#pathedSchema, cutOpenSelection);

        if (proposed === false) {
            return false;
        }

        const pathedProposedSelection = writePath(this.#path, {} as EntitySelection, proposed);

        return pathedProposedSelection;
    }

    override accept(
        schema: EntitySchema,
        availableSelection: EntitySelection,
        openSelection: EntitySelection,
    ): AcceptedEntityHydration | false {
        if (this.#schema.getName() !== schema.getName()) {
            return false;
        }

        const cutTargetSelection = readPath<EntitySelection>(this.#path, openSelection);

        if (cutTargetSelection === undefined) {
            return false;
        }

        const cutAvailableSelection = readPath<EntitySelection>(this.#path, availableSelection);

        if (cutAvailableSelection === undefined) {
            return false;
        }

        const accepted = this.#hydrator.accept(this.#pathedSchema, cutAvailableSelection, cutTargetSelection);

        if (accepted === false) {
            return false;
        }

        const pathedAcceptedSelection = writePath(this.#path, {} as EntitySelection, accepted.getAcceptedSelection());
        const pathedRequiredSelection = writePath(this.#path, {} as EntitySelection, accepted.getRequiredSelection());

        return new AcceptedEntityHydration(
            pathedAcceptedSelection,
            pathedRequiredSelection,
            async ({ entities, context }) => {
                const pathedEntities = readPath<Entity>(this.#path, entities);
                await accepted.hydrateEntities(pathedEntities, context);
            },
        );
    }

    override toString(): string {
        // to make prettier tracing messages. should not be relied upon as actual logic
        return `${this.#path}/${this.#hydrator.toString()}`;
    }
}
