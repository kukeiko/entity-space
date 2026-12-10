import { Item, ItemBlueprint, ItemSocket, ItemSocketBlueprint } from "@entity-space/elements/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { EntityWorkspace } from "../../entity-workspace";
import { DeleteEntitiesFn } from "../../mutation/entity-mutation-function.type";
import { TestFacade, TestRepository } from "../../testing";

describe("sync() deletes one entity", () => {
    let facade: TestFacade;
    let repository: TestRepository;
    let workspace: EntityWorkspace;

    const createdAt = new Date().toISOString();
    const updatedAt = new Date(Date.now() + 1000).toISOString();

    beforeEach(() => {
        facade = new TestFacade();
        repository = facade.getTestRepository();
        workspace = facade.getWorkspace();
    });

    describe("w/o any relations", () => {
        let windforce: {
            input: Item;
            dispatched: Item;
            output: [];
        };

        beforeEach(() => {
            const item: Item = {
                ...facade.constructDefault(ItemBlueprint),
                id: 1,
                assignId: 1,
                typeId: 7,
                name: "Windforce",
                sockets: [],
                createdAt,
                updatedAt,
            };

            windforce = {
                input: { ...item },
                dispatched: { ...item, sockets: undefined },
                output: [],
            };
        });

        it("using a delete mutator", async () => {
            // arrange
            const deleteItems = repository.useRpg().useDeleteItems();

            // act
            const result = await workspace.in(ItemBlueprint).sync([], [windforce.input]);
            const synced = result.getNext();

            // assert
            expect(deleteItems).toHaveBeenCalledWith<Parameters<DeleteEntitiesFn<ItemBlueprint>>>({
                entities: [windforce.dispatched],
                selection: {},
                context: expect.anything(),
            });
            expect(synced).toEqual(windforce.output);
        });
    });

    describe("and delete children", () => {
        let windforce: {
            input: Item;
            dispatched: {
                item: Item;
                itemSockets: ItemSocket[];
            };
            output: [];
        };

        beforeEach(() => {
            const socketA: ItemSocket = {
                ...facade.constructDefault(ItemSocketBlueprint),
                id: 10,
                assignId: 10,
                itemId: 1,
                socketedItemId: 100,
                createdAt,
            };

            const socketB: ItemSocket = {
                ...facade.constructDefault(ItemSocketBlueprint),
                id: 20,
                assignId: 20,
                itemId: 1,
                socketedItemId: 200,
                createdAt,
            };

            const socketC: ItemSocket = {
                ...facade.constructDefault(ItemSocketBlueprint),
                id: 30,
                assignId: 30,
                itemId: 1,
                socketedItemId: 300,
                createdAt,
            };

            const item: Item = {
                ...facade.constructDefault(ItemBlueprint),
                id: 1,
                assignId: 1,
                typeId: 7,
                name: "Windforce",
                createdAt,
                updatedAt,
            };

            windforce = {
                input: {
                    ...item,
                    sockets: [{ ...socketA }, { ...socketB }, { ...socketC }],
                },
                dispatched: {
                    item: {
                        ...item,
                    },
                    itemSockets: [{ ...socketA }, { ...socketB }, { ...socketC }],
                },
                output: [],
            };
        });

        it("using a delete mutator", async () => {
            // arrange
            const deleteItems = repository.useRpg().useDeleteItems();
            const deleteItemSockets = repository.useRpg().useDeleteItemSockets();

            // act
            const result = await workspace
                .in(ItemBlueprint)
                .select({ sockets: true })
                .sync([], [windforce.input]);
            const synced = result.getNext();

            // assert
            // [todo] ❌ add to AI instructions that any test checking if a spy was called before another,
            // there should also be an assertion that the spy was called at all - otherwise it leads to confusing errors.
            expect(deleteItems).toHaveBeenCalled();
            expect(deleteItemSockets).toHaveBeenCalled();
            expect(deleteItemSockets).toHaveBeenCalledBefore(deleteItems);
            expect(deleteItemSockets).toHaveBeenCalledWith<Parameters<DeleteEntitiesFn<ItemSocketBlueprint>>>({
                entities: windforce.dispatched.itemSockets,
                selection: {},
                context: expect.anything(),
            });
            expect(deleteItems).toHaveBeenCalledWith<Parameters<DeleteEntitiesFn<ItemBlueprint>>>({
                entities: [windforce.dispatched.item],
                selection: {},
                context: expect.anything(),
            });
            expect(synced).toEqual(windforce.output);
        });
    });
});
