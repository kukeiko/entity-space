import {
    Item,
    ItemAttribute,
    ItemAttributeBlueprint,
    ItemBlueprint,
    ItemSocket,
    ItemSocketBlueprint,
    ItemType,
    ItemTypeBlueprint,
} from "@entity-space/elements/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { EntityWorkspace } from "../../entity-workspace";
import { MutateEntitiesFn } from "../../mutation-v4/types/mutate-entity-fn.type";
import { CreateEntitiesFn, SaveEntitiesFn, UpdateEntitiesFn } from "../../mutation/entity-mutation-function.type";
import { TestFacade, TestRepository } from "../../testing";

describe("save() creates one entity", () => {
    let facade: TestFacade;
    let repository: TestRepository;
    let workspace: EntityWorkspace;

    const createdAt = new Date().toISOString();
    const updatedAt = new Date(Date.now() + 1000).toISOString();

    const newItem = (name: string, patch: Partial<Item> = {}) => facade.construct(ItemBlueprint, { name, ...patch });

    const item = (name: string, id: number, patch: Partial<Item> = {}) =>
        facade.construct(ItemBlueprint, { name, id, createdAt, updatedAt, ...patch });

    const attribute = (typeId: number, values: number[], patch: Partial<ItemAttribute> = {}) =>
        facade.construct(ItemAttributeBlueprint, { typeId, values, ...patch });

    const newItemType = (name: string, patch: Partial<ItemType> = {}) =>
        facade.construct(ItemTypeBlueprint, { name, ...patch });

    const itemType = (name: string, id: number, patch: Partial<ItemType> = {}) =>
        facade.construct(ItemTypeBlueprint, { id, name, ...patch });

    beforeEach(() => {
        facade = new TestFacade();
        repository = facade.getTestRepository();
        workspace = facade.getWorkspace();
    });

    describe("w/o any relations", () => {
        let windforce: { input: Item; dispatched: Item; output: Item };

        beforeEach(() => {
            windforce = {
                input: newItem("Windforce", { typeId: 7 }),
                dispatched: newItem("Windforce", { id: -2, typeId: 7 }),
                output: item("Windforce", 1, { typeId: 7, updatedAt: null }),
            };
        });

        it("using a save mutator", async () => {
            // arrange
            const saveItems = repository.useRpg().useSaveItems(createdAt, updatedAt);

            // act
            const result = await workspace.in(ItemBlueprint).save(windforce.input);
            const saved = result.getNext();

            // assert
            expect(saveItems).toHaveBeenCalledWith<Parameters<MutateEntitiesFn<ItemBlueprint>>>({
                entities: [windforce.dispatched],
                selection: {},
                context: expect.anything(),
            });
            expect(saved).toEqual(windforce.output);
            expect(saved).not.toBe(windforce.input);
        });

        it("using a create mutator", async () => {
            // arrange
            const createItems = repository.useRpg().useCreateItems(createdAt);

            // act
            const result = await workspace.in(ItemBlueprint).save(windforce.input);
            const saved = result.getNext();

            // assert
            expect(createItems).toHaveBeenCalledWith<Parameters<CreateEntitiesFn<ItemBlueprint>>>({
                entities: [windforce.dispatched],
                selection: {},
                context: expect.anything(),
            });
            expect(saved).toEqual(windforce.output);
            expect(saved).not.toBe(windforce.input);
        });
    });

    describe("with one embedded relation", () => {
        let windforce: { input: Item; dispatched: Item; output: Item };

        beforeEach(() => {
            windforce = {
                input: newItem("Windforce", { typeId: 7, attributes: [attribute(10, [1, 2, 3])] }),
                dispatched: newItem("Windforce", {
                    id: -2,
                    typeId: 7,
                    attributes: [attribute(10, [1, 2, 3])],
                }),
                output: item("Windforce", 1, {
                    updatedAt: null,
                    typeId: 7,
                    attributes: [attribute(10, [1, 2, 3])],
                }),
            };
        });

        it("using a save mutator", async () => {
            // arrange
            const saveItems = repository.useRpg().useSaveItems(createdAt, updatedAt);

            // act
            const result = await workspace.in(ItemBlueprint).save(windforce.input);
            const saved = result.getNext();

            // assert
            expect(saveItems).toHaveBeenCalledWith<Parameters<SaveEntitiesFn<ItemBlueprint>>>({
                entities: [windforce.dispatched],
                selection: {},
                context: expect.anything(),
            });
            expect(saved).toEqual(windforce.output);
            expect(saved).not.toBe(windforce.input);
        });

        it("using a create mutator", async () => {
            // arrange
            const createItems = repository.useRpg().useCreateItems(createdAt);

            // act
            const result = await workspace.in(ItemBlueprint).save(windforce.input);
            const saved = result.getNext();

            // assert
            expect(createItems).toHaveBeenCalledWith<Parameters<CreateEntitiesFn<ItemBlueprint>>>({
                entities: [windforce.dispatched],
                selection: {},
                context: expect.anything(),
            });
            expect(saved).toEqual(windforce.output);
            expect(saved).not.toBe(windforce.input);
        });
    });

    describe("and create one reference", () => {
        let windforce: { input: Item; dispatched: { item: Item; itemType: ItemType }; output: Item };

        beforeEach(() => {
            windforce = {
                input: newItem("Windforce", { type: newItemType("Hydra Bow") }),
                dispatched: {
                    itemType: newItemType("Hydra Bow", { id: -3 }),
                    item: newItem("Windforce", { id: -2, typeId: 1 }),
                },
                output: item("Windforce", 1, { typeId: 1, type: itemType("Hydra Bow", 1), updatedAt: null }),
            };
        });

        it("using save mutators", async () => {
            // arrange
            const saveItems = repository.useRpg().useSaveItems(createdAt, updatedAt);
            const saveItemTypes = repository.useRpg().useSaveItemTypes();

            // act
            const result = await workspace.in(ItemBlueprint).select({ type: true }).save(windforce.input);
            const saved = result.getNext();

            // assert
            expect(saveItemTypes).toHaveBeenCalledBefore(saveItems);
            expect(saveItemTypes).toHaveBeenCalledWith<Parameters<SaveEntitiesFn<ItemTypeBlueprint>>>({
                entities: [windforce.dispatched.itemType],
                selection: {},
                context: expect.anything(),
            });
            expect(saveItems).toHaveBeenCalledWith<Parameters<SaveEntitiesFn<ItemBlueprint>>>({
                entities: [windforce.dispatched.item],
                selection: {},
                context: expect.anything(),
            });
            expect(saved).toEqual(windforce.output);
            expect(saved).not.toBe(windforce.input);
        });

        it("using create mutators", async () => {
            // arrange
            const createItems = repository.useRpg().useCreateItems(createdAt);
            const createItemTypes = repository.useRpg().useCreateItemTypes();

            // act
            const result = await workspace.in(ItemBlueprint).select({ type: true }).save(windforce.input);
            const saved = result.getNext();

            // assert
            expect(createItemTypes).toHaveBeenCalledBefore(createItems);
            expect(createItemTypes).toHaveBeenCalledWith<Parameters<CreateEntitiesFn<ItemTypeBlueprint>>>({
                entities: [windforce.dispatched.itemType],
                selection: {},
                context: expect.anything(),
            });
            expect(createItems).toHaveBeenCalledWith<Parameters<CreateEntitiesFn<ItemBlueprint>>>({
                entities: [windforce.dispatched.item],
                selection: {},
                context: expect.anything(),
            });
            expect(saved).toEqual(windforce.output);
            expect(saved).not.toBe(windforce.input);
        });
    });

    describe("and update one reference", () => {
        let windforce: {
            input: Item;
            dispatched: { item: Item; itemType: ItemType };
            output: Item;
        };

        beforeEach(() => {
            const type: ItemType = {
                ...facade.constructDefault(ItemTypeBlueprint),
                id: 2,
                assignId: 2,
                name: "Hydra Bow",
            };

            const input: Item = {
                ...facade.constructDefault(ItemBlueprint),
                assignId: 1,
                name: "Windforce",
                typeId: 2,
                type,
            };

            windforce = {
                input,
                dispatched: {
                    itemType: { ...type },
                    item: {
                        ...input,
                        sockets: undefined,
                        type: undefined,
                        id: -2,
                    },
                },
                output: {
                    ...input,
                    type: { ...type },
                    id: 1,
                    createdAt,
                },
            };
        });

        it("using save mutators", async () => {
            // arrange
            const saveItems = repository.useRpg().useSaveItems(createdAt, updatedAt);
            const saveItemTypes = repository.useRpg().useSaveItemTypes();

            // act
            const result = await workspace.in(ItemBlueprint).select({ type: true }).save(windforce.input);
            const saved = result.getNext();

            // assert
            expect(saveItemTypes).toHaveBeenCalledBefore(saveItems);
            expect(saveItemTypes).toHaveBeenCalledWith<Parameters<SaveEntitiesFn<ItemTypeBlueprint>>>({
                entities: [windforce.dispatched.itemType],
                selection: {},
                context: expect.anything(),
            });
            expect(saveItems).toHaveBeenCalledWith<Parameters<SaveEntitiesFn<ItemBlueprint>>>({
                entities: [windforce.dispatched.item],
                selection: {},
                context: expect.anything(),
            });
            expect(saved).toEqual(windforce.output);
            expect(saved).not.toBe(windforce.input);
        });

        it("using a create and an update mutator", async () => {
            // arrange
            const createItems = repository.useRpg().useCreateItems(createdAt);
            const updateItemTypes = repository.useRpg().useUpdateItemTypes();

            // act
            const result = await workspace.in(ItemBlueprint).select({ type: true }).save(windforce.input);
            const saved = result.getNext();

            // assert
            expect(updateItemTypes).toHaveBeenCalledBefore(createItems);
            expect(updateItemTypes).toHaveBeenCalledWith<Parameters<UpdateEntitiesFn<ItemTypeBlueprint>>>({
                entities: [windforce.dispatched.itemType],
                selection: {},
                context: expect.anything(),
            });
            expect(createItems).toHaveBeenCalledWith<Parameters<CreateEntitiesFn<ItemBlueprint>>>({
                entities: [windforce.dispatched.item],
                selection: {},
                context: expect.anything(),
            });
            expect(saved).toEqual(windforce.output);
            expect(saved).not.toBe(windforce.input);
        });
    });

    describe("and create children", () => {
        let windforce: {
            input: Item;
            dispatched: { item: Item; itemSockets: ItemSocket[] };
            output: Item;
        };

        beforeEach(() => {
            const socketA: ItemSocket = {
                ...facade.constructDefault(ItemSocketBlueprint),
                assignId: 10,
                socketedItemId: 100,
            };

            const socketB: ItemSocket = {
                ...facade.constructDefault(ItemSocketBlueprint),
                assignId: 20,
                socketedItemId: 200,
            };

            const input: Item = {
                ...facade.constructDefault(ItemBlueprint),
                assignId: 1,
                name: "Windforce",
                typeId: 2,
                sockets: [socketA, socketB],
            };

            windforce = {
                input,
                dispatched: {
                    item: { ...input, sockets: undefined, id: -2 },
                    itemSockets: [
                        { ...socketA, itemId: 1, id: -3 },
                        { ...socketB, itemId: 1, id: -4 },
                    ],
                },
                output: {
                    ...input,
                    id: 1,
                    attributes: [],
                    createdAt,
                    updatedAt: null,
                    sockets: [
                        { ...socketA, itemId: 1, id: 10, createdAt },
                        { ...socketB, itemId: 1, id: 20, createdAt },
                    ],
                },
            };
        });

        it("using save mutators", async () => {
            // arrange
            const saveItems = repository.useRpg().useSaveItems(createdAt, updatedAt);
            const saveItemSockets = repository.useRpg().useSaveItemSockets(createdAt, updatedAt);

            // act
            const result = await workspace.in(ItemBlueprint).select({ sockets: true }).save(windforce.input);
            const saved = result.getNext();

            // assert
            expect(saveItems).toHaveBeenCalledBefore(saveItemSockets);
            expect(saveItems).toHaveBeenCalledWith<Parameters<SaveEntitiesFn<ItemBlueprint>>>({
                entities: [windforce.dispatched.item],
                selection: {},
                context: expect.anything(),
            });
            expect(saveItemSockets).toHaveBeenCalledWith<Parameters<SaveEntitiesFn<ItemSocketBlueprint>>>({
                entities: windforce.dispatched.itemSockets,
                selection: {},
                context: expect.anything(),
            });
            expect(saved).toEqual(windforce.output);
            expect(saved).not.toBe(windforce.input);
        });

        it("using create mutators", async () => {
            // arrange
            const createItems = repository.useRpg().useCreateItems(createdAt);
            const createItemSockets = repository.useRpg().useCreateItemSockets(createdAt);

            // act
            const result = await workspace.in(ItemBlueprint).select({ sockets: true }).save(windforce.input);
            const saved = result.getNext();

            // assert
            expect(createItems).toHaveBeenCalledBefore(createItemSockets);
            expect(createItems).toHaveBeenCalledWith<Parameters<CreateEntitiesFn<ItemBlueprint>>>({
                entities: [windforce.dispatched.item],
                selection: {},
                context: expect.anything(),
            });
            expect(createItemSockets).toHaveBeenCalledWith<Parameters<CreateEntitiesFn<ItemSocketBlueprint>>>({
                entities: windforce.dispatched.itemSockets,
                selection: {},
                context: expect.anything(),
            });
            expect(saved).toEqual(windforce.output);
            expect(saved).not.toBe(windforce.input);
        });
    });

    describe("and update children", () => {
        let windforce: {
            input: Item;
            dispatched: { item: Item; itemSockets: ItemSocket[] };
            output: Item;
        };

        beforeEach(() => {
            const socketA: ItemSocket = {
                ...facade.constructDefault(ItemSocketBlueprint),
                id: 10,
                itemId: 1,
                socketedItemId: 100,
                createdAt,
            };

            const socketB: ItemSocket = {
                ...facade.constructDefault(ItemSocketBlueprint),
                id: 20,
                itemId: 1,
                socketedItemId: 200,
                createdAt,
            };

            const input: Item = {
                ...facade.constructDefault(ItemBlueprint),
                assignId: 1,
                typeId: 2,
                name: "Windforce",
                sockets: [socketA, socketB],
            };

            windforce = {
                input,
                dispatched: {
                    itemSockets: [{ ...socketA }, { ...socketB }],
                    item: { ...input, sockets: undefined, id: -2 },
                },
                output: {
                    ...input,
                    id: 1,
                    createdAt,
                    updatedAt: null,
                    sockets: [
                        { ...socketA, updatedAt },
                        { ...socketB, updatedAt },
                    ],
                },
            };
        });

        it("using save mutators", async () => {
            // arrange
            const saveItems = repository.useRpg().useSaveItems(createdAt, updatedAt);
            const saveItemSockets = repository.useRpg().useSaveItemSockets(createdAt, updatedAt);

            // act
            const result = await workspace.in(ItemBlueprint).select({ sockets: true }).save(windforce.input);
            const saved = result.getNext();

            // assert
            expect(saveItems).toHaveBeenCalledBefore(saveItemSockets);
            expect(saveItems).toHaveBeenCalledWith<Parameters<SaveEntitiesFn<ItemBlueprint>>>({
                entities: [windforce.dispatched.item],
                selection: {},
                context: expect.anything(),
            });
            expect(saveItemSockets).toHaveBeenCalledWith<Parameters<SaveEntitiesFn<ItemSocketBlueprint>>>({
                entities: windforce.dispatched.itemSockets,
                selection: {},
                context: expect.anything(),
            });
            expect(saved).toEqual(windforce.output);
            expect(saved).not.toBe(windforce.input);
        });

        it("using save mutators and empty previous argument", async () => {
            // arrange
            const saveItems = repository.useRpg().useSaveItems(createdAt, updatedAt);
            const saveItemSockets = repository.useRpg().useSaveItemSockets(createdAt, updatedAt);

            // act
            const saved = (await workspace.in(ItemBlueprint).select({ sockets: true }).save([windforce.input], [])).getNext()[0];

            // assert
            expect(saveItems).toHaveBeenCalledBefore(saveItemSockets);
            expect(saveItems).toHaveBeenCalledWith<Parameters<SaveEntitiesFn<ItemBlueprint>>>({
                entities: [windforce.dispatched.item],
                selection: {},
                context: expect.anything(),
            });
            expect(saveItemSockets).toHaveBeenCalledWith<Parameters<SaveEntitiesFn<ItemSocketBlueprint>>>({
                entities: windforce.dispatched.itemSockets,
                selection: {},
                context: expect.anything(),
            });
            expect(saved).toEqual(windforce.output);
            expect(saved).not.toBe(windforce.input);
        });

        it("using a create and an update mutator", async () => {
            // arrange
            const createItems = repository.useRpg().useCreateItems(createdAt);
            const saveItemSockets = repository.useRpg().useUpdateItemSockets(updatedAt);

            // act
            const result = await workspace.in(ItemBlueprint).select({ sockets: true }).save(windforce.input);
            const saved = result.getNext();

            // assert
            expect(createItems).toHaveBeenCalledBefore(saveItemSockets);
            expect(createItems).toHaveBeenCalledWith<Parameters<CreateEntitiesFn<ItemBlueprint>>>({
                entities: [windforce.dispatched.item],
                selection: {},
                context: expect.anything(),
            });
            expect(saveItemSockets).toHaveBeenCalledWith<Parameters<SaveEntitiesFn<ItemSocketBlueprint>>>({
                entities: windforce.dispatched.itemSockets,
                selection: {},
                context: expect.anything(),
            });
            expect(saved).toEqual(windforce.output);
            expect(saved).not.toBe(windforce.input);
        });
    });

    // [todo] 🧪 i thought this test was redundant, but when trying to move mutation dependencies to entity-changes,
    // this was the only test that reported an issue, as "sortAcceptedMutationsByDependency" erroneously allowed
    // a mutation to be a dependency of itself.
    // [update] this is also the only test that failed when I started using AcceptedEntityMutation.getChangedEntities() instead of getEntities().
    // looks like I need more tests with mutators that accept a selection
    it("save one entity incl. related", async () => {
        // arrange
        const socket: ItemSocket = {
            ...facade.constructDefault(ItemSocketBlueprint),
            assignId: 10,
            socketedItemId: 2,
        };

        const attribute: ItemAttribute = {
            ...facade.constructDefault(ItemAttributeBlueprint),
            typeId: 100,
            values: [1, 2, 3],
        };

        const windforce: Item = {
            ...facade.constructDefault(ItemBlueprint),
            assignId: 1,
            typeId: 7,
            name: "Windforce",
            attributes: [attribute],
            sockets: [socket],
        };

        const windforcePassedToSave = structuredClone(windforce);
        windforcePassedToSave.id = -2;
        windforcePassedToSave.sockets![0].id = -3;
        windforcePassedToSave.sockets![0].itemId = -2;

        const windforceSaved: Item = {
            ...windforce,
            id: 1,
            attributes: [{ ...attribute }],
            createdAt,
            sockets: [{ ...socket, id: 10, itemId: 1, createdAt }],
        };

        const saveItem = repository.useRpg().useSaveItems(createdAt, updatedAt, true);

        // act
        const result = await workspace.in(ItemBlueprint).select({ sockets: true }).save([windforce]);
        const saved = result.getNext();

        // assert
        expect(saveItem).toHaveBeenCalledWith<Parameters<SaveEntitiesFn<ItemBlueprint>>>({
            entities: [windforcePassedToSave],
            selection: { sockets: true },
            context: expect.anything(),
        });
        expect(saved[0]).toEqual(windforceSaved);
        expect(saved[0]).not.toBe(windforce);
    });
});

describe("save() creates many entities", () => {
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
            input: Item[];
            dispatched: Item[];
            output: Item[];
        };

        beforeEach(() => {
            const itemA: Item = {
                ...facade.constructDefault(ItemBlueprint),
                assignId: 1,
                typeId: 7,
                name: "Windforce",
            };

            const itemB: Item = {
                ...facade.constructDefault(ItemBlueprint),
                assignId: 2,
                typeId: 3,
                name: "Shako",
            };

            windforce = {
                input: [{ ...itemA }, { ...itemB }],
                dispatched: [
                    { ...itemA, sockets: undefined, id: -2 },
                    { ...itemB, sockets: undefined, id: -3 },
                ],
                output: [
                    { ...itemA, id: expect.anything(), createdAt },
                    { ...itemB, id: expect.anything(), createdAt },
                ],
            };
        });

        it("using a save mutator", async () => {
            // arrange
            const saveItems = repository.useRpg().useSaveItems(createdAt, updatedAt);

            // act
            const result = await workspace.in(ItemBlueprint).save(windforce.input);
            const saved = result.getNext();

            // assert
            expect(saveItems).toHaveBeenCalledWith<Parameters<SaveEntitiesFn<ItemBlueprint>>>({
                entities: windforce.dispatched,
                selection: {},
                context: expect.anything(),
            });
            expect(saved).toEqual(windforce.output);
            expect(saved).not.toBe(windforce.input);
        });

        it("using a create mutator", async () => {
            // arrange
            const createItems = repository.useRpg().useCreateItems(createdAt);

            // act
            const result = await workspace.in(ItemBlueprint).save(windforce.input);
            const saved = result.getNext();

            // assert
            expect(createItems).toHaveBeenCalledWith<Parameters<CreateEntitiesFn<ItemBlueprint>>>({
                entities: windforce.dispatched,
                selection: {},
                context: expect.anything(),
            });
            expect(saved).toEqual(windforce.output);
            expect(saved).not.toBe(windforce.input);
        });
    });
});
