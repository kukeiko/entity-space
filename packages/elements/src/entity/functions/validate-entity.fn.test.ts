import { enumToPrimitive, literalToPrimitive } from "@entity-space/utils";
import { describe, expect, it } from "vitest";
import { ContainerType } from "../structures/entity-property";
import { EntitySchema } from "../structures/entity-schema";
import { Entity } from "../types/entity";
import { EntityValidationErrors, validateEntity } from "./validate-entity.fn";

describe(validateEntity, () => {
    enum SomeEnum {
        Khaz = "khaz",
        Mo = "mo",
        Dan = "dan",
    }

    enum SomeNumberEnum {
        Foo,
        Bar,
        Baz,
    }

    const schema = new EntitySchema("foo")
        .addPrimitive("optionalNumber", Number, { optional: true })
        .addPrimitive("nullableNumber", Number, { nullable: true })
        .addPrimitive("requiredNumber", Number)
        .addPrimitive("numberArray", Number, { container: ContainerType.Array })
        .addPrimitive("string", String, { optional: true })
        .addPrimitive("union", enumToPrimitive(SomeEnum), { optional: true })
        .addPrimitive("unionArray", enumToPrimitive(SomeEnum), { optional: true, container: ContainerType.Array })
        .addPrimitive("numberUnion", enumToPrimitive(SomeNumberEnum), { optional: true });

    // reusing the same schema to test validation of related entities
    schema.addRelation("parent", schema, { optional: true });
    schema.addRelation("children", schema, { container: ContainerType.Array, optional: true });

    it("should return undefined if entity is valid", () => {
        // arrange
        const entity: Entity = {
            optionalNumber: undefined,
            nullableNumber: null,
            requiredNumber: 3,
            numberArray: [1, 2, 3],
            parent: {
                optionalNumber: undefined,
                nullableNumber: null,
                requiredNumber: 3,
                numberArray: [1, 2, 3],
            },
            children: [{ optionalNumber: undefined, nullableNumber: null, requiredNumber: 3, numberArray: [1, 2, 3] }],
            union: SomeEnum.Dan,
            unionArray: [SomeEnum.Khaz, SomeEnum.Mo],
            numberUnion: SomeNumberEnum.Bar,
        };

        // act & assert
        expect(validateEntity(schema, entity)).toBeUndefined();
    });

    it("should return errors for invalid properties", () => {
        // arrange
        const entity: Entity = {
            optionalNumber: null, // should not be null
            requiredNumber: "foo", // should not be string
            numberArray: [1, "2", null, undefined], // contains non-numbers
            union: "not-in-enum", // not a valid value for "SomeEnum"
            unionArray: ["mo", "not-in-enum"], // not a valid value for "SomeEnum"
            numberUnion: 9001, // not a valid value for "SomeNumberEnum"
        };

        const parent = { ...entity };
        const children = [{ ...entity }];
        entity.parent = parent;
        entity.children = children;
        entity.string = [1];

        const expected: EntityValidationErrors = {
            nullableNumber: "property is required",
            "parent.nullableNumber": "property is required",
            "children[0].nullableNumber": "property is required",
            "numberArray[1]": 'value at index 1 is not of type number (got "2")',
            "parent.numberArray[1]": 'value at index 1 is not of type number (got "2")',
            "children[0].numberArray[1]": 'value at index 1 is not of type number (got "2")',
            "numberArray[2]": "value at index 2 is not of type number (got null)",
            "parent.numberArray[2]": "value at index 2 is not of type number (got null)",
            "children[0].numberArray[2]": "value at index 2 is not of type number (got null)",
            "numberArray[3]": "value at index 3 is not of type number (got undefined)",
            "parent.numberArray[3]": "value at index 3 is not of type number (got undefined)",
            "children[0].numberArray[3]": "value at index 3 is not of type number (got undefined)",
            requiredNumber: 'value is not of type number (got "foo")',
            "parent.requiredNumber": 'value is not of type number (got "foo")',
            "children[0].requiredNumber": 'value is not of type number (got "foo")',
            optionalNumber: "property is not nullable",
            "parent.optionalNumber": "property is not nullable",
            "children[0].optionalNumber": "property is not nullable",
            string: "property is not an array",
            union: "value is not part of the enum (got not-in-enum)",
            "unionArray[1]": "value at index 1 is not part of the enum (got not-in-enum)",
            "parent.union": "value is not part of the enum (got not-in-enum)",
            "parent.unionArray[1]": "value at index 1 is not part of the enum (got not-in-enum)",
            "children[0].union": "value is not part of the enum (got not-in-enum)",
            "children[0].unionArray[1]": "value at index 1 is not part of the enum (got not-in-enum)",
            "children[0].numberUnion": "value is not part of the enum (got 9001)",
            numberUnion: "value is not part of the enum (got 9001)",
            "parent.numberUnion": "value is not part of the enum (got 9001)",
        };

        // act
        const actual = validateEntity(schema, entity);

        // assert
        expect(actual).toEqual(expected);
    });

    it("should return errors if entity has properties not defined in the schema", () => {
        // arrange
        const schema = new EntitySchema("foo").addPrimitive("number", Number);
        const entity: Entity = { number: 3, doesntExist: 7 };
        const expected: EntityValidationErrors = { doesntExist: "property doesn't exist" };

        // act
        const actual = validateEntity(schema, entity);

        // assert
        expect(actual).toEqual(expected);
    });

    describe("union schemas", () => {
        const cat = new EntitySchema("cat")
            .addPrimitive("type", literalToPrimitive("cat"), { discriminator: true })
            .addPrimitive("meows", Boolean);

        const dog = new EntitySchema("dog")
            .addPrimitive("type", literalToPrimitive("dog"), { discriminator: true })
            .addPrimitive("barks", Boolean);

        const animal = new EntitySchema("animal").addPrimitive("type", String, { discriminator: true });
        animal.setSchemas([cat, dog]);

        const owner = new EntitySchema("owner").addRelation("pet", animal);

        it("should validate against the discriminated schema", () => {
            // arrange
            const entity: Entity = { type: "dog", barks: "loudly" };
            const expected: EntityValidationErrors = { barks: 'value is not of type boolean (got "loudly")' };

            // act
            const actual = validateEntity(animal, entity);

            // assert
            expect(actual).toEqual(expected);
        });

        it("should return an error instead of throwing if no schema matches the discriminator", () => {
            // arrange
            const entity: Entity = { pet: { type: "bird", flies: true } };
            const expected: EntityValidationErrors = {
                "pet.type": 'value does not match any schema of the union (got "bird")',
            };

            // act
            const actual = validateEntity(owner, entity);

            // assert
            expect(actual).toEqual(expected);
        });
    });
});
