import { entryValueIs, isNotNullsy, isNullsy, Path, readPath, writePath } from "@entity-space/utils";
import { isPlainObject } from "lodash";
import { Entity } from "../types/entity";
import { EntityPrimitiveProperty } from "./entity-primitive-property";
import { EntityProperty, EntityPropertyOptions } from "./entity-property";
import { EntitySchema } from "./entity-schema";

export enum RelationshipType {
    Joined = "joined",
}

function assertValidRelationshipType(relationshipType: RelationshipType): void {
    if (!Object.values(RelationshipType).some(value => value === relationshipType)) {
        throw new Error(`${relationshipType} is not a valid RelationshipType`);
    }
}

export function isEntityRelationProperty(value: unknown): value is EntityRelationProperty {
    return value instanceof EntityRelationProperty;
}

export interface EntityRelationPropertyOptions {
    relationshipType?: RelationshipType;
    joinFrom: readonly Path[];
    joinFromIsContainer: boolean;
    joinsFromId: boolean;
    joinTo: readonly Path[];
    joinToIsContainer: boolean;
    joinsToId: boolean;
    outbound?: boolean;
}

export class EntityRelationProperty extends EntityProperty {
    constructor(
        name: string,
        schema: EntitySchema,
        relatedSchema: EntitySchema,
        options?: Partial<EntityPropertyOptions & EntityRelationPropertyOptions>,
    ) {
        super(name, schema, options);
        this.#relatedSchema = relatedSchema;

        if (options?.relationshipType) {
            assertValidRelationshipType(options?.relationshipType);
        }

        let joinFrom = options?.joinFrom ?? [];
        let joinTo = options?.joinTo ?? [];

        if (options?.relationshipType === RelationshipType.Joined) {
            if (!relatedSchema.hasId()) {
                throw new Error(
                    `related schema ${relatedSchema.getName()} must have an id when using the Joined relationship type`,
                );
            }

            if (!joinFrom.length) {
                throw new Error(`joinFrom can't be empty when using the Joined relationship type`);
            }

            if (!joinTo.length) {
                throw new Error(`joinTo can't be empty when using the Joined relationship type`);
            }

            if (joinFrom.length !== joinTo.length) {
                throw new Error(`joinFrom & joinTo must have the same length`);
            }
        } else {
            if (joinFrom.length) {
                throw new Error(`joinFrom must be empty when using a relationship type other than Joined`);
            }

            if (joinTo.length) {
                throw new Error(`joinTo must be empty when using a relationship type other than Joined`);
            }
        }

        this.#options = Object.freeze<EntityRelationPropertyOptions>({
            relationshipType: options?.relationshipType,
            joinFrom: Object.freeze(joinFrom.slice()),
            joinFromIsContainer: options?.joinFromIsContainer === true,
            joinsFromId: options?.joinsFromId === true,
            joinTo: Object.freeze(joinTo.slice()),
            joinToIsContainer: options?.joinToIsContainer === true,
            joinsToId: options?.joinsToId === true,
            outbound: options?.outbound,
        });
    }

    readonly #relatedSchema: EntitySchema;
    readonly #options: Readonly<EntityRelationPropertyOptions>;

    override isPrimitive(): this is EntityPrimitiveProperty {
        return false;
    }

    override isRelation(): this is EntityRelationProperty {
        return true;
    }

    getRelatedSchema(): EntitySchema {
        return this.#relatedSchema;
    }

    isEmbedded(): boolean {
        return this.#options.relationshipType === undefined;
    }

    isJoined(): boolean {
        return this.#options.relationshipType === RelationshipType.Joined;
    }

    getJoinFrom(): readonly Path[] {
        return this.#options.joinFrom;
    }

    joinFromIsContainer(): boolean {
        return this.#options.joinFromIsContainer;
    }

    joinsFromId(): boolean {
        return this.#options.joinsFromId;
    }

    getJoinTo(): readonly Path[] {
        return this.#options.joinTo;
    }

    joinToIsContainer(): boolean {
        return this.#options.joinToIsContainer;
    }

    joinsToId(): boolean {
        return this.#options.joinsToId;
    }

    /**
     * Embedded relations are always inbound, as the embedded entities are owned by the entity they are embedded in.
     * For joined relations, the direction is either explicitly defined via the "outbound" / "inbound" blueprint
     * attribute or inferred from the join paths.
     */
    isOutbound(): boolean {
        const direction = this.#inferDirection();

        if (direction.error !== undefined) {
            throw new Error(`relation ${this.getNameWithSchema()}: ${direction.error}`);
        }

        return direction.outbound;
    }

    isInbound(): boolean {
        return !this.isOutbound();
    }

    /**
     * Returns why the direction (inbound / outbound) of this relation could not be determined, or undefined if it could.
     */
    getDirectionError(): string | undefined {
        return this.#inferDirection().error;
    }

    #inferDirection(): { outbound: boolean; error?: undefined } | { outbound?: undefined; error: string } {
        const error = (reason: string) => ({
            error: `could not determine if relation is outbound (${reason}), add "outbound" or "inbound" to it`,
        });

        if (this.#options.outbound !== undefined) {
            return { outbound: this.#options.outbound === true };
        } else if (this.isEmbedded()) {
            return { outbound: false };
        } else if (this.joinsToId() && this.joinsFromId()) {
            const lastJoinFrom = this.getJoinFrom().at(-1)!;
            const lastJoinTo = this.getJoinTo().at(-1)!;
            const isLastJoinFromCreatable = this.getSchema().getPrimitive(lastJoinFrom.valueOf()).isCreatable();
            const isLastJoinToCreatable = this.getRelatedSchema().getPrimitive(lastJoinTo.valueOf()).isCreatable();

            if (isLastJoinFromCreatable && isLastJoinToCreatable) {
                return error("both sides join on creatable Ids");
            } else if (isLastJoinFromCreatable) {
                return { outbound: true };
            } else if (isLastJoinToCreatable) {
                return { outbound: false };
            } else {
                return error("neither side joins on a creatable Id");
            }
        } else if (this.joinsToId()) {
            return { outbound: true };
        } else if (this.joinsFromId()) {
            return { outbound: false };
        } else {
            return error("neither side joins on an Id");
        }
    }

    override readValue<T extends Entity | Entity[] | undefined | null>(entity: Entity): T {
        const name = this.getName();
        const value = entity[name];

        if (isNullsy(value)) {
            return value;
        } else if (this.isArray()) {
            if (!Array.isArray(value)) {
                throw new Error(`expected property ${name} to be an array, got ${typeof value}`);
            }

            return value;
        } else {
            if (!isPlainObject(value)) {
                throw new Error(`expected property ${name} to be an object, got ${typeof value}`);
            }

            return value;
        }
    }

    hasValue(entity: Entity): boolean {
        return this.readValue(entity) !== undefined;
    }

    // [todo] ❓ rename to "readValueFlat()"? or "readFlatValue()" (and rename below to "readFlatValues()")
    readValueAsArray(entity: Entity): Entity[] {
        const value = this.readValue(entity);

        if (value == null) {
            return [];
        } else if (!Array.isArray(value)) {
            return [value];
        } else {
            return value;
        }
    }

    readValuesFlat(entities: readonly Entity[]): Entity[] {
        return entities
            .map(entity => this.readValue(entity))
            .filter(isNotNullsy)
            .flat();
    }

    readTuples(entities: readonly Entity[]): [Entity, Entity[]][] {
        return entities
            .map(entity => [entity, this.readValueAsArray(entity)] as [Entity, Entity[]])
            .filter(entryValueIs(isNotNullsy));
    }

    isJoinedFromId(): boolean {
        const idPaths = new Set(
            this.getSchema()
                .getIdPaths()
                .map(path => path.toString()),
        );
        return this.getJoinFrom().some(joinFromPath => idPaths.has(joinFromPath.toString()));
    }

    isJoinedWith(entity: Entity, related: Entity): boolean {
        if (this.joinFromIsContainer()) {
            throw new Error("not implemented yet");
        }

        const [joinsFrom, joinsTo] = [this.getJoinFrom(), this.getJoinTo()];

        for (let i = 0; i < joinsFrom.length; i++) {
            let [joinFrom, joinTo] = [joinsFrom[i], joinsTo[i]];

            if (readPath(joinFrom, entity) !== readPath(joinTo, related)) {
                return false;
            }
        }

        return true;
    }

    writeJoin(entity: Entity, related: Entity): void {
        if (this.joinFromIsContainer()) {
            throw new Error("not implemented yet");
        }

        const [joinsFrom, joinsTo] = [this.getJoinFrom(), this.getJoinTo()];

        for (let i = 0; i < joinsFrom.length; i++) {
            let [joinFrom, joinTo] = [joinsFrom[i], joinsTo[i]];

            if (this.isOutbound()) {
                writePath(joinFrom, entity, readPath(joinTo, related) ?? 0);
            } else {
                writePath(joinTo, related, readPath(joinFrom, entity) ?? 0);
            }
        }
    }

    writeJoins(entities: readonly Entity[]): void {
        const [joinsFrom, joinsTo] = [this.getJoinFrom(), this.getJoinTo()];

        for (const entity of entities) {
            // [todo] ❌ this case was written by AI - I guess it was missing?
            if (this.isOutbound() && this.joinFromIsContainer()) {
                const value = this.readValue(entity);

                if (value !== undefined) {
                    const related = this.readValueAsArray(entity);
                    const last = joinsFrom.length - 1;

                    for (let i = 0; i < last; i++) {
                        for (const item of related) {
                            writePath(joinsFrom[i], entity, readPath(joinsTo[i], item) ?? 0);
                        }
                    }

                    writePath(
                        joinsFrom[last],
                        entity,
                        related.map(item => readPath(joinsTo[last], item) ?? 0),
                    );
                }

                continue;
            }

            for (const related of this.readValueAsArray(entity)) {
                this.writeJoin(entity, related);
            }
        }
    }
}
