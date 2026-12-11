import {
    Entity,
    entityHasId,
    EntityRelationSelection,
    EntitySchema,
    entityToId,
    relationEntries,
} from "@entity-space/elements";
import { isEqual } from "lodash";
import { EntityMutationFailures } from "../structures/entity-mutation-failures";
import { EntityMutatorFailure } from "../structures/entity-mutator-context";

interface DispatchedEntry {
    schema: EntitySchema;
    entity: Entity;
    depth: number;
    /** the entity this one is persisted as part of: itself, or for embedded entities the nearest owning one */
    owner: { schema: EntitySchema; entity: Entity };
    /** path of this entity within its owner */
    path?: string;
}

function joinPaths(...paths: (string | undefined)[]): string | undefined {
    const joined = paths.filter(path => path !== undefined && path !== "").join(".");
    return joined === "" ? undefined : joined;
}

function collectDispatchedEntries(
    schema: EntitySchema,
    selection: EntityRelationSelection,
    entities: readonly Entity[],
    entries: DispatchedEntry[],
    depth = 0,
    owner?: { schema: EntitySchema; entity: Entity; path?: string },
): DispatchedEntry[] {
    for (const entity of entities) {
        const isOwned = owner !== undefined && !schema.hasId();
        const entityOwner = isOwned ? owner : { schema, entity, path: undefined };
        entries.push({
            schema,
            entity,
            depth,
            owner: { schema: entityOwner.schema, entity: entityOwner.entity },
            path: entityOwner.path,
        });

        for (const [relation, relatedSchema, relatedSelection] of relationEntries(schema, selection)) {
            const related = relation.readValueAsArray(entity);

            if (relation.isEmbedded()) {
                for (const [index, relatedEntity] of related.entries()) {
                    const relationPath = relation.isArray() ? `${relation.getName()}.${index}` : relation.getName();
                    collectDispatchedEntries(relatedSchema, relatedSelection, [relatedEntity], entries, depth + 1, {
                        schema: entityOwner.schema,
                        entity: entityOwner.entity,
                        path: joinPaths(entityOwner.path, relationPath),
                    });
                }
            } else {
                collectDispatchedEntries(relatedSchema, relatedSelection, related, entries, depth + 1);
            }
        }
    }

    return entries;
}

function findEntry(entries: readonly DispatchedEntry[], entity: Entity): DispatchedEntry | undefined {
    const byReference = entries.find(entry => entry.entity === entity);

    if (byReference !== undefined) {
        return byReference;
    }

    // mutators commonly work on copies, so also match by Id, preferring entities closest to the roots
    return entries
        .filter(entry => entityHasId(entry.schema, entry.entity) && entityHasId(entry.schema, entity))
        .filter(entry => isEqual(entityToId(entry.schema, entry.entity), entityToId(entry.schema, entity)))
        .sort((a, b) => a.depth - b.depth)[0];
}

/**
 * Maps failures reported by a mutator via its context to the dispatched entities they belong to. A failure of an
 * embedded entity is recorded on the entity it is embedded in, with the path pointing to the embedded entity.
 */
export function toEntityMutationFailures(
    schema: EntitySchema,
    selection: EntityRelationSelection,
    dispatched: readonly Entity[],
    mutatorFailures: readonly EntityMutatorFailure[],
): EntityMutationFailures {
    const failures = new EntityMutationFailures();

    if (!mutatorFailures.length) {
        return failures;
    }

    const entries = collectDispatchedEntries(schema, selection, dispatched, []);

    for (const mutatorFailure of mutatorFailures) {
        const entry = findEntry(entries, mutatorFailure.entity);

        if (entry === undefined) {
            throw new Error(
                `a mutator of ${schema.getName()} reported a failure for an entity that was not passed to it: ${mutatorFailure.error.message}`,
            );
        }

        failures.add(entry.owner.schema, entry.owner.entity, {
            error: mutatorFailure.error,
            path: joinPaths(entry.path, mutatorFailure.path),
        });
    }

    return failures;
}
