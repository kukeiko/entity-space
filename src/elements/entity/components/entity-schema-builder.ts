import {
    Class,
    EnumPrimitive,
    enumToPrimitive,
    isNotNullsy,
    isPrimitiveType,
    Path,
    toPath,
    toPaths,
} from "@entity-space/utils";
import { isString } from "lodash";
import { unpackSelectionWithoutDefault } from "../../selection/unpack-selection-without-default.fn";
import {
    EntityBlueprintMetadata,
    getAllEntityBlueprintMetadata,
    isEntityBlueprint,
    toPropertyRecord,
} from "../entity-blueprint";
import {
    BlueprintProperty,
    EntityAttribute,
    hasAttribute,
    IdAttribute,
    toContainerType,
} from "../entity-blueprint-property";
import { EntityComputedProperties } from "../structures/entity-computed-properties";
import { EntityPrimitiveProperty } from "../structures/entity-primitive-property";
import { ContainerType } from "../structures/entity-property";
import { EntityRelationProperty, RelationshipType } from "../structures/entity-relation-property";
import { EntitySchema } from "../structures/entity-schema";
import { EntitySchemaBuildErrors } from "../structures/entity-schema-build-errors";

function getUnionIdPaths(schemas: readonly EntitySchema[]): readonly Path[] {
    const [first, ...others] = schemas;
    const idPaths = first.getIdPaths();
    const idPathsHash = idPaths.join(":");

    if (!others.every(schema => schema.getIdPaths().join(":") === idPathsHash)) {
        throw new Error(`id paths across all schemas in a union must be equal`);
    }

    return idPaths;
}

function assertIsEqualPrimitive(a: EntityPrimitiveProperty, b: EntityPrimitiveProperty): void {
    // [todo] ❌ add equality checking
    // throw new Error(`primitive "${a.getName()}" is not equal across all schemas in the union`);
}

function getUnionPrimitives(schemas: readonly EntitySchema[]): Record<string, EntityPrimitiveProperty> {
    const primitives: Record<string, EntityPrimitiveProperty> = {};

    for (const schema of schemas) {
        for (const primitive of schema.getPrimitives()) {
            if (primitive.isDiscriminator()) {
                continue;
            }

            // [todo] ❌ figure out what to do with the discriminators, as they are different for each concrete schema.
            // we could create an enumeration property?
            const existing = primitives[primitive.getName()];

            if (existing === undefined) {
                primitives[primitive.getName()] = primitive;
            } else {
                assertIsEqualPrimitive(existing, primitive);
            }
        }
    }

    return primitives;
}

function getUnionDiscriminator(schemas: readonly EntitySchema[]): [string, EnumPrimitive<any>] {
    const enumPrimitive = enumToPrimitive(
        Object.fromEntries(
            schemas.map(schema => {
                const value = schema.getDiscriminator().getDefaultValue();
                return [value, value];
            }),
        ),
    );

    const name = schemas[0].getDiscriminator().getName();

    return [name, enumPrimitive];
}

function assertIsEqualRelation(a: EntityRelationProperty, b: EntityRelationProperty): void {
    // [todo] ❌ add equality checking
    // throw new Error(`relation "${a.getName()}" is not equal across all schemas in the union`);
}

function getUnionRelations(schemas: readonly EntitySchema[]): Record<string, EntityRelationProperty> {
    const relations: Record<string, EntityRelationProperty> = {};

    for (const schema of schemas) {
        for (const relation of schema.getRelations()) {
            const existing = relations[relation.getName()];

            if (existing === undefined) {
                relations[relation.getName()] = relation;
            } else {
                assertIsEqualRelation(existing, relation);
            }
        }
    }

    return relations;
}

export class EntitySchemaBuilder {
    #blueprintMetadata = new Map<Class | Class[], EntityBlueprintMetadata>();
    readonly #schemas = new Map<Class | Class[], EntitySchema>();
    readonly #errors = new EntitySchemaBuildErrors();

    addFromRegisteredBlueprints(): void {
        this.#blueprintMetadata = getAllEntityBlueprintMetadata();
    }

    /**
     * Builds the schemas from the blueprints. Errors caused by invalid blueprints are collected and thrown together as
     * one error. Since later steps depend on the earlier ones, collected errors are thrown after each step so that an
     * invalid property doesn't cause follow-up errors.
     */
    build(): Map<Class | Class[], EntitySchema> {
        const steps = [
            () => this.#createEmptySchemas(),
            () => this.#buildConcreteSchemaPrimitives(),
            () => this.#buildUnionSchemaPrimitives(),
            () => {
                this.#buildConcreteSchemaRelations();
                this.#assertConcreteSchemaRelationDirections();
            },
            () => this.#buildUnionSchemaRelations(),
            () => this.#buildComputed(),
        ];

        for (const step of steps) {
            step();
            this.#errors.throwIfAny();
        }

        return new Map(this.#schemas.entries());
    }

    #createEmptySchemas(): void {
        // create concrete schemas first so union schemas can refer to them in the next step
        for (const [blueprint, metadata] of this.#blueprintMetadata) {
            if (Array.isArray(blueprint)) {
                continue;
            }

            const schema = new EntitySchema(metadata.name ?? blueprint.name, metadata.sort);
            this.#schemas.set(blueprint, schema);
        }

        // create union schemas referring to the just created concrete schemas
        for (const [blueprints, metadata] of this.#blueprintMetadata) {
            if (!Array.isArray(blueprints)) {
                continue;
            }

            const schemas = blueprints.map(blueprint => this.#schemas.get(blueprint));

            if (!schemas.every(isNotNullsy)) {
                const location = metadata.name ?? blueprints.map(blueprint => blueprint.name).join(",");
                this.#errors.add(location, "a union schema contains blueprints that are not registered");
                continue;
            }

            const name = metadata.name ?? schemas.map(schema => schema.getName()).join(",");
            const schema = new EntitySchema(name, metadata.sort);
            schema.setSchemas(schemas);
            this.#schemas.set(blueprints, schema);
        }
    }

    #buildConcreteSchemaPrimitives(): void {
        for (const [blueprint, schema] of this.#schemas) {
            if (Array.isArray(blueprint)) {
                continue;
            }

            const properties = toPropertyRecord(new blueprint());
            const ids: Record<string, BlueprintProperty & IdAttribute> = {};
            const primitives: Record<string, BlueprintProperty> = {};

            for (const [name, property] of Object.entries(properties)) {
                if (hasAttribute("entity", property)) {
                    continue;
                } else {
                    primitives[name] = property;
                }

                if (hasAttribute("id", property)) {
                    ids[name] = property;
                }
            }

            const isCompositeId = Object.keys(ids).length > 1;

            for (const [name, property] of Object.entries(primitives)) {
                this.#errors.run(`${schema.getName()}.${name}`, () => {
                    if (!isPrimitiveType(property.valueType)) {
                        throw new Error(`expected valueType to be a primitive`);
                    }

                    schema.addPrimitive(name, property.valueType, {
                        container: toContainerType(property),
                        creatable: hasAttribute("creatable", property) || !hasAttribute("readonly", property),
                        dtoName: hasAttribute("dto", property) ? property.dto : undefined,
                        nullable: hasAttribute("nullable", property),
                        optional: hasAttribute("optional", property),
                        readonly: hasAttribute("readonly", property),
                        unique:
                            hasAttribute("id", property) && !isCompositeId ? true : hasAttribute("unique", property),
                        discriminator: hasAttribute("discriminator", property),
                    });
                });
            }

            if (Object.keys(ids).length) {
                this.#errors.run(schema.getName(), () => schema.setId(toPaths(Object.keys(ids))));
            }
        }
    }

    #buildUnionSchemaPrimitives(): void {
        for (const [blueprint, schema] of this.#schemas) {
            if (!Array.isArray(blueprint)) {
                continue;
            }

            const schemas = schema.getSchemas();
            const primitives = getUnionPrimitives(schemas);

            for (const [name, primitive] of Object.entries(primitives)) {
                this.#errors.run(`${schema.getName()}.${name}`, () =>
                    schema.addPrimitive(name, primitive.getPrimitiveType(), {
                        container: primitive.isContainer() ? ContainerType.Array : undefined,
                        creatable: primitive.isCreatable(),
                        dtoName: primitive.getDtoName(),
                        nullable: primitive.isNullable(),
                        optional: primitive.isOptional(),
                        readonly: primitive.isReadonly(),
                        unique: primitive.isUnique(),
                        // [todo] ❌ figure out what to do with the discriminators, as they are different for each concrete schema.
                        // maybe we could create an enumeration property?
                        // discriminator:  hasAttribute("discriminator", property),
                    }),
                );
            }

            this.#errors.run(schema.getName(), () => {
                const [discriminatorName, discriminatorPrimitive] = getUnionDiscriminator(schemas);
                schema.addPrimitive(discriminatorName, discriminatorPrimitive, { discriminator: true });
                schema.setId(getUnionIdPaths(schemas));
            });
        }
    }

    #buildConcreteSchemaRelations(): void {
        for (const [blueprint, schema] of this.#schemas) {
            if (Array.isArray(blueprint)) {
                continue;
            }

            const properties = toPropertyRecord(new blueprint());
            const embeddedEntities: Record<string, BlueprintProperty & EntityAttribute> = {};
            const joinedEntities: Record<string, BlueprintProperty & EntityAttribute> = {};

            for (const [name, property] of Object.entries(properties)) {
                if (!hasAttribute("entity", property)) {
                    continue;
                }

                if (property.relationshipType === RelationshipType.Joined) {
                    joinedEntities[name] = property;
                } else {
                    embeddedEntities[name] = property;
                }
            }

            for (const [name, property] of Object.entries(embeddedEntities)) {
                this.#errors.run(`${schema.getName()}.${name}`, () =>
                    schema.addRelation(name, this.#getRelatedSchema(property), {
                        relationshipType: property.relationshipType,
                        container: toContainerType(property),
                        dtoName: hasAttribute("dto", property) ? property.dto : undefined,
                        nullable: hasAttribute("nullable", property),
                        optional: hasAttribute("optional", property),
                        readonly: hasAttribute("readonly", property),
                        creatable: hasAttribute("creatable", property) || !hasAttribute("readonly", property),
                    }),
                );
            }

            for (const [name, property] of Object.entries(joinedEntities)) {
                this.#errors.run(`${schema.getName()}.${name}`, () =>
                    schema.addRelation(name, this.#getRelatedSchema(property), {
                        relationshipType: property.relationshipType,
                        container: toContainerType(property),
                        dtoName: hasAttribute("dto", property) ? property.dto : undefined,
                        joinFrom: this.#toJoinFromPath(property, properties),
                        joinTo: this.#toJoinToPath(property),
                        nullable: hasAttribute("nullable", property),
                        optional: hasAttribute("optional", property),
                        outbound:
                            hasAttribute("outbound", property) ||
                            (hasAttribute("inbound", property) ? false : undefined),
                    }),
                );
            }
        }
    }

    #getRelatedSchema(property: BlueprintProperty & EntityAttribute): EntitySchema {
        if (!isEntityBlueprint(property.valueType)) {
            throw new Error(`valueType is not a blueprint`);
        }

        const relatedSchema = this.#schemas.get(property.valueType);

        if (relatedSchema === undefined) {
            throw new Error("related schema not found, is its blueprint registered?");
        }

        return relatedSchema;
    }

    /**
     * Joined relations need to know their direction (inbound / outbound), e.g. to know which side of the join to write
     * or which related entities to delete. It is checked here so that invalid blueprints are reported when building
     * the schemas instead of failing later at runtime.
     */
    #assertConcreteSchemaRelationDirections(): void {
        for (const [blueprint, schema] of this.#schemas) {
            if (Array.isArray(blueprint)) {
                continue;
            }

            for (const relation of schema.getRelations()) {
                this.#errors.run(relation.getNameWithSchema(), () => {
                    const error = relation.getDirectionError();

                    if (error !== undefined) {
                        throw new Error(error);
                    }
                });
            }
        }
    }

    #buildUnionSchemaRelations(): void {
        for (const [blueprint, schema] of this.#schemas) {
            if (!Array.isArray(blueprint)) {
                continue;
            }

            const schemas = schema.getSchemas();
            const relations = getUnionRelations(schemas);
            schema.setId(getUnionIdPaths(schemas));

            for (const [name, relation] of Object.entries(relations)) {
                const relatedSchema = relation.getRelatedSchema();

                this.#errors.run(`${schema.getName()}.${name}`, () => {
                    if (relation.isEmbedded()) {
                        schema.addRelation(name, relatedSchema, {
                            container: relation.isArray() ? ContainerType.Array : undefined,
                            dtoName: relation.getDtoName(),
                            nullable: relation.isNullable(),
                            optional: relation.isOptional(),
                            readonly: relation.isReadonly(),
                            creatable: relation.isCreatable(),
                        });
                    } else {
                        schema.addRelation(name, relatedSchema, {
                            relationshipType: RelationshipType.Joined,
                            container: relation.isArray() ? ContainerType.Array : undefined,
                            dtoName: relation.getDtoName(),
                            joinFrom: relation.getJoinFrom(),
                            joinTo: relation.getJoinTo(),
                            nullable: relation.isNullable(),
                            optional: relation.isOptional(),
                            outbound: relation.isOutbound(),
                        });
                    }
                });
            }
        }
    }

    #buildComputed(): void {
        for (const [blueprint, metadata] of this.#blueprintMetadata) {
            const schema = this.#schemas.get(blueprint);

            if (!schema) {
                // the union schema could not be created, which has already been reported
                continue;
            }

            for (const computed of metadata.computed) {
                this.#errors.run(`${schema.getName()} (computed)`, () => {
                    const selection = unpackSelectionWithoutDefault(schema, computed.select);
                    const requires = unpackSelectionWithoutDefault(schema, computed.requires ?? {});
                    const computedProperties = new EntityComputedProperties(selection, requires, computed.compute);
                    schema.addComputedProperties(computedProperties);
                });
            }
        }
    }

    #toJoinFromPath(
        property: BlueprintProperty & EntityAttribute,
        properties: Record<string, BlueprintProperty>,
    ): Path[] {
        if (isString(property.from)) {
            return [toPath(property.from)];
        } else if (Array.isArray(property.from) && property.from.every(isString)) {
            return toPaths(property.from);
        } else {
            const fromProperties = Array.isArray(property.from) ? property.from : [property.from];
            return toPaths(fromProperties.map(fromProperty => this.#getNameOfProperty(properties, fromProperty)));
        }
    }

    #toJoinToPath(property: BlueprintProperty & EntityAttribute): Path[] {
        if (isString(property.to)) {
            return [toPath(property.to)];
        } else if (Array.isArray(property.to) && property.to.every(isString)) {
            return toPaths(property.to);
        } else {
            if (!isEntityBlueprint(property.valueType)) {
                throw new Error(`valueType must be a blueprint`);
            }

            let instance: any;

            if (Array.isArray(property.valueType)) {
                instance = new property.valueType[0]();
            } else {
                instance = new property.valueType();
            }

            const allProperties = toPropertyRecord(instance);
            let providedProperties = property.to(instance);

            if (!Array.isArray(providedProperties)) {
                providedProperties = [providedProperties];
            }

            return toPaths(providedProperties.map(toProperty => this.#getNameOfProperty(allProperties, toProperty)));
        }
    }

    #getNameOfProperty(properties: Record<string, BlueprintProperty>, property: BlueprintProperty): string {
        const name = Object.entries(properties).find(([_, candidate]) => candidate === property)?.[0];

        if (name === undefined) {
            throw new Error(`did not find name of property`);
        }

        return name;
    }
}
