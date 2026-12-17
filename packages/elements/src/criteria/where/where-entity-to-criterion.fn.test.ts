import { describe, expect, it } from "vitest";
import { EntitySchemaCatalog } from "../../entity/components/entity-schema-catalog";
import { Song, SongBlueprint } from "../../testing";
import { whereEntityToCriterion } from "./where-entity-to-criterion.fn";
import { WhereEntity } from "./where-entity.type";

describe(whereEntityToCriterion, () => {
    const catalog = new EntitySchemaCatalog();
    const songSchema = catalog.getSchemaByBlueprint(SongBlueprint);

    describe("should map to", () => {
        it("equals, simple syntax", () => {
            // arrange
            const where: WhereEntity<Song> = { artistId: 1 };

            // act & assert
            expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artistId: 1 }");
        });

        it("equals, verbose syntax", () => {
            // arrange
            const where: WhereEntity<Song> = { artistId: { $equals: 1 } };

            // act & assert
            expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artistId: 1 }");
        });

        it("not-equals", () => {
            // arrange
            const where: WhereEntity<Song> = { artistId: { $notEquals: 1 } };

            // act & assert
            expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artistId: !1 }");
        });

        it("in-array, simple syntax", () => {
            // arrange
            const where: WhereEntity<Song> = { artistId: [1, 2] };

            // act & assert
            expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artistId: { 1, 2 } }");
        });

        it("in-array, verbose syntax", () => {
            // arrange
            const where: WhereEntity<Song> = { artistId: { $inArray: [1, 2] } };

            // act & assert
            expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artistId: { 1, 2 } }");
        });

        it("not-in-array", () => {
            // arrange
            const where: WhereEntity<Song> = { artistId: { $notInArray: [1, 2] } };

            // act & assert
            expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artistId: !{ 1, 2 } }");
        });

        it("in-range", () => {
            // arrange
            const where: WhereEntity<Song> = { artistId: { $inRange: [1, 2] } };

            // act & assert
            expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artistId: [1, 2] }");
        });

        it("greater", () => {
            // arrange
            const where: WhereEntity<Song> = { artistId: { $greater: 2 } };

            // act & assert
            expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artistId: (2, ...] }");
        });

        it("greater-equals", () => {
            // arrange
            const where: WhereEntity<Song> = { artistId: { $greaterEquals: 2 } };

            // act & assert
            expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artistId: [2, ...] }");
        });

        it("lesser", () => {
            // arrange
            const where: WhereEntity<Song> = { artistId: { $lesser: 2 } };

            // act & assert
            expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artistId: [..., 2) }");
        });

        it("lesser-equals", () => {
            // arrange
            const where: WhereEntity<Song> = { artistId: { $lesserEquals: 2 } };

            // act & assert
            expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artistId: [..., 2] }");
        });

        describe("nested", () => {
            it("equals, simple syntax", () => {
                // arrange
                const where: WhereEntity<Song> = { artist: { id: 1 } };

                // act & assert
                expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artist: { id: 1 } }");
            });

            it("equals, verbose syntax", () => {
                // arrange
                const where: WhereEntity<Song> = { artist: { id: { $equals: 1 } } };

                // act & assert
                expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artist: { id: 1 } }");
            });

            it("not-equals", () => {
                // arrange
                const where: WhereEntity<Song> = { artist: { id: { $notEquals: 1 } } };

                // act & assert
                expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artist: { id: !1 } }");
            });

            it("in-array, simple syntax", () => {
                // arrange
                const where: WhereEntity<Song> = { artist: { id: [1, 2] } };

                // act & assert
                expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artist: { id: { 1, 2 } } }");
            });

            it("in-array, verbose syntax", () => {
                // arrange
                const where: WhereEntity<Song> = { artist: { id: { $inArray: [1, 2] } } };

                // act & assert
                expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artist: { id: { 1, 2 } } }");
            });

            it("not-in-array", () => {
                // arrange
                const where: WhereEntity<Song> = { artist: { id: { $notInArray: [1, 2] } } };

                // act & assert
                expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artist: { id: !{ 1, 2 } } }");
            });

            it("in-range", () => {
                // arrange
                const where: WhereEntity<Song> = { artist: { id: { $inRange: [1, 2] } } };

                // act & assert
                expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artist: { id: [1, 2] } }");
            });

            it("greater", () => {
                // arrange
                const where: WhereEntity<Song> = { artist: { id: { $greater: 2 } } };

                // act & assert
                expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artist: { id: (2, ...] } }");
            });

            it("greater-equals", () => {
                // arrange
                const where: WhereEntity<Song> = { artist: { id: { $greaterEquals: 2 } } };

                // act & assert
                expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artist: { id: [2, ...] } }");
            });

            it("lesser", () => {
                // arrange
                const where: WhereEntity<Song> = { artist: { id: { $lesser: 2 } } };

                // act & assert
                expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artist: { id: [..., 2) } }");
            });

            it("lesser-equals", () => {
                // arrange
                const where: WhereEntity<Song> = { artist: { id: { $lesserEquals: 2 } } };

                // act & assert
                expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("{ artist: { id: [..., 2] } }");
            });
        });

        describe("or / some", () => {
            it("or", () => {
                // arrange
                const where: WhereEntity<Song> = { artist: [{ name: "foo" }, { name: "bar" }] };

                // act & assert
                expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual(
                    '{ artist: ({ name: "foo" } | { name: "bar" }) }',
                );
            });

            it("some", () => {
                // arrange
                const where: WhereEntity<Song> = { tags: { name: "foo" } };

                // act & assert
                expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual(
                    '{ tags: some({ name: "foo" }) }',
                );
            });

            it("some + or", () => {
                // arrange
                const where: WhereEntity<Song> = { tags: [{ name: "foo" }, { name: "bar" }] };

                // act & assert
                expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual(
                    '{ tags: some(({ name: "foo" } | { name: "bar" })) }',
                );
            });
        });
    });

    describe("should omit undefined values", () => {
        it("and return undefined if all criteria are undefined", () => {
            // arrange
            const where: WhereEntity<Song> = { artistId: undefined, album: { id: undefined } };

            // act & assert
            expect(whereEntityToCriterion(songSchema, where)).toBeUndefined();
        });

        it("and return a criterion for defined values", () => {
            // arrange
            const where: WhereEntity<Song> = { artistId: undefined, album: { id: 3, name: undefined }, duration: 600 };
            const expected = `{ album: { id: 3 }, duration: 600 }`;

            // act & assert
            expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual(expected);
        });
    });

    describe("should return false if contains empty arrays", () => {
        it("not nested, simple syntax", () => {
            // arrange
            const where: WhereEntity<Song> = { artistId: [] };

            // act & assert
            expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("false");
        });

        it("not nested, verbose syntax", () => {
            // arrange
            const where: WhereEntity<Song> = { artistId: { $inArray: [] } };

            // act & assert
            expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("false");
        });

        it("nested, simple syntax", () => {
            // arrange
            const where: WhereEntity<Song> = { album: { id: [] } };

            // act & assert
            expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("false");
        });

        it("nested, verbose syntax", () => {
            // arrange
            const where: WhereEntity<Song> = { album: { id: { $inArray: [] } } };

            // act & assert
            expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual("false");
        });
    });

    it("should keep [undefined]", () => {
        // arrange
        const where: WhereEntity = { artistId: [undefined] };
        const expected = `{ artistId: { undefined } }`;

        // act & assert
        expect(whereEntityToCriterion(songSchema, where)?.toString()).toEqual(expected);
    });
});
