import { beforeEach, describe, expect, it, vi } from "vitest";

// blueprints are registered globally, so each test imports fresh modules to not leak invalid blueprints into others
async function importModules() {
    const { EntityBlueprint } = await import("./blueprint/entity-blueprint");
    const { EntitySchemaCatalog } = await import("./entity-schema-catalog");

    return { EntityBlueprint, EntitySchemaCatalog };
}

describe("EntitySchemaCatalog: validating blueprints", () => {
    beforeEach(() => {
        vi.resetModules();
    });

    it("reports all relations whose direction can't be determined together", async () => {
        // arrange
        const { EntityBlueprint, EntitySchemaCatalog } = await importModules();
        const { id, string, entity, register } = EntityBlueprint;

        class BarBlueprint {
            id = id();
            code = string();
        }

        class FooBlueprint {
            id = id();
            code = string();
            barByCode = entity(BarBlueprint, this.code, bar => bar.code);
            barById = entity(BarBlueprint, this.id, bar => bar.id);
        }

        register(BarBlueprint, { name: "Bar" });
        register(FooBlueprint, { name: "Foo" });

        // act
        const act = () => new EntitySchemaCatalog().getSchemas();

        // assert
        expect(act).toThrowError(
            [
                `invalid entity blueprints (2 errors):`,
                `- Foo.barByCode: could not determine if relation is outbound (neither side joins on an Id), add "outbound" or "inbound" to it`,
                `- Foo.barById: could not determine if relation is outbound (neither side joins on a creatable Id), add "outbound" or "inbound" to it`,
            ].join("\n"),
        );
    });

    it("collects other invalid relations together with the direction errors", async () => {
        // arrange
        const { EntityBlueprint, EntitySchemaCatalog } = await importModules();
        const { id, string, entity, register } = EntityBlueprint;

        class UnregisteredBlueprint {
            id = id();
        }

        class BarBlueprint {
            id = id();
            code = string();
        }

        class FooBlueprint {
            id = id();
            code = string();
            unregistered = entity(UnregisteredBlueprint);
            bar = entity(BarBlueprint, this.code, bar => bar.code);
        }

        register(BarBlueprint, { name: "Bar" });
        register(FooBlueprint, { name: "Foo" });

        // act
        const act = () => new EntitySchemaCatalog().getSchemas();

        // assert
        expect(act).toThrowError(/invalid entity blueprints \(2 errors\)/);
        expect(act).toThrowError(/- Foo\.unregistered: valueType is not a blueprint/);
        expect(act).toThrowError(/- Foo\.bar: could not determine if relation is outbound/);
    });

    it("does not report errors of later steps if an earlier step already failed", async () => {
        // arrange
        const { EntityBlueprint, EntitySchemaCatalog } = await importModules();
        const { id, string, entity, register } = EntityBlueprint;

        class UnregisteredBlueprint {
            id = id();
        }

        class BarBlueprint {
            id = id();
            code = string();
        }

        class FooBlueprint {
            id = id();
            code = string();
            bar = entity(BarBlueprint, this.code, bar => bar.code);
        }

        register(BarBlueprint, { name: "Bar" });
        register(FooBlueprint, { name: "Foo" });
        register([BarBlueprint, UnregisteredBlueprint], { name: "BarOrUnregistered" });

        // act
        const act = () => new EntitySchemaCatalog().getSchemas();

        // assert
        expect(act).toThrowError(
            [
                `invalid entity blueprints (1 error):`,
                `- BarOrUnregistered: a union schema contains blueprints that are not registered`,
            ].join("\n"),
        );
    });

    it("uses the explicitly defined direction", async () => {
        // arrange
        const { EntityBlueprint, EntitySchemaCatalog } = await importModules();
        const { id, string, entity, register, outbound, inbound } = EntityBlueprint;

        class BarBlueprint {
            id = id();
            code = string();
        }

        class FooBlueprint {
            id = id();
            code = string();
            outboundBar = entity(BarBlueprint, this.code, bar => bar.code, { outbound });
            inboundBar = entity(BarBlueprint, this.id, bar => bar.id, { inbound });
        }

        register(BarBlueprint, { name: "Bar" });
        register(FooBlueprint, { name: "Foo" });

        // act
        const schema = new EntitySchemaCatalog().getSchemaByBlueprint(FooBlueprint);

        // assert
        expect(schema.getRelation("outboundBar").isOutbound()).toBe(true);
        expect(schema.getRelation("inboundBar").isInbound()).toBe(true);
    });

    it("embedded relations are inbound", async () => {
        // arrange
        const { EntityBlueprint, EntitySchemaCatalog } = await importModules();
        const { id, string, entity, register } = EntityBlueprint;

        class MetadataBlueprint {
            createdAt = string();
        }

        class FooBlueprint {
            id = id();
            metadata = entity(MetadataBlueprint);
        }

        register(MetadataBlueprint, { name: "Metadata" });
        register(FooBlueprint, { name: "Foo" });

        // act
        const relation = new EntitySchemaCatalog().getSchemaByBlueprint(FooBlueprint).getRelation("metadata");

        // assert
        expect(relation.isInbound()).toBe(true);
        expect(relation.getDirectionError()).toBeUndefined();
    });
});
