import {
    Item,
    ItemBlueprint,
    ItemSocket,
    ItemSocketBlueprint,
    ItemType,
    ItemTypeBlueprint,
} from "@entity-space/elements/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EntityServiceContainer } from "../../components/entity-service-container";
import { EntityWorkspace } from "../../components/entity-workspace";
import { EntityChangeSnapshot } from "../../mutation/structures/entity-change-snapshot";
import { MutateEntitiesFn, MutateEntityFn } from "../../mutation/types/mutate-entity-fn.type";
import { TestFacade } from "../../testing";

describe("save() partial success of updates", () => {
    let facade: TestFacade;
    let services: EntityServiceContainer;
    let workspace: EntityWorkspace;
    /** names of items / socketedItemIds of sockets the mutators refuse to persist */
    let failing: Set<string | number>;

    const item = (id: number, name: string, sockets?: ItemSocket[]): Item => ({
        ...facade.constructDefault(ItemBlueprint),
        id,
        name,
        typeId: 2,
        ...(sockets ? { sockets } : {}),
    });

    const socket = (id: number, itemId: number, socketedItemId: number): ItemSocket => ({
        ...facade.constructDefault(ItemSocketBlueprint),
        id,
        assignId: id,
        itemId,
        socketedItemId,
    });

    const describeChanges = (changes: readonly EntityChangeSnapshot[]) =>
        changes.map(change => [change.getType(), change.getSchema().getName(), change.getPath(), change.getStatus()]);

    const useUpdateOneItem = () => {
        const update = vi.fn(({ entity }: Parameters<MutateEntityFn<ItemBlueprint>>[0]) => {
            if (failing.has(entity.name)) {
                throw new Error(`could not update ${entity.name}`);
            }

            return { ...structuredClone(entity), updatedAt: "updated" };
        });

        services.for(ItemBlueprint).addUpdateOneMutator({ update });
        return update;
    };

    const useUpdateSockets = () => {
        const update = vi.fn(({ entities, context }: Parameters<MutateEntitiesFn<ItemSocketBlueprint>>[0]) => {
            const updated: ItemSocket[] = [];

            for (const entity of entities) {
                if (failing.has(entity.socketedItemId)) {
                    context.fail(entity, "socketed item does not exist", { path: "socketedItemId" });
                } else {
                    updated.push({ ...structuredClone(entity), updatedAt: "updated" });
                }
            }

            return updated;
        });

        services.for(ItemSocketBlueprint).addUpdateMutator({ update });
        return update;
    };

    beforeEach(() => {
        facade = new TestFacade();
        services = facade.getServices();
        workspace = facade.getWorkspace();
        failing = new Set();
    });

    it("a failed update keeps the persisted version in previous and the desired one in next, and a retry only updates that entity", async () => {
        // arrange
        const update = useUpdateOneItem();
        const previous = [item(1, "Windforce"), item(2, "Buriza")];
        const next = [item(1, "Windforce (renamed)"), item(2, "Buriza (renamed)")];
        failing.add("Buriza (renamed)");

        // act
        const result = await workspace.in(ItemBlueprint).save(next, previous);

        // assert
        expect(result.getErrors().map(error => error.message)).toEqual(["could not update Buriza (renamed)"]);
        expect(result.getNext().map(entity => [entity.id, entity.name])).toEqual([
            [1, "Windforce (renamed)"],
            [2, "Buriza (renamed)"],
        ]);
        expect(result.getPrevious().map(entity => [entity.id, entity.name])).toEqual([
            [1, "Windforce (renamed)"],
            [2, "Buriza"],
        ]);

        // act (retry)
        failing.clear();
        update.mockClear();
        const retried = await workspace.in(ItemBlueprint).save(result.getNext(), result.getPrevious());

        // assert (retry)
        expect(update).toHaveBeenCalledTimes(1);
        expect(update.mock.calls[0][0].entity.name).toEqual("Buriza (renamed)");
        expect(retried.hasErrors()).toBe(false);
        expect(retried.getPrevious()).toEqual(retried.getNext());
    });

    it("a business failure reported via context.fail() can be fixed by editing next and feeding it back with previous", async () => {
        // arrange
        const update = vi.fn(({ entity, context }: Parameters<MutateEntityFn<ItemBlueprint>>[0]) => {
            if (entity.name.length > 10) {
                context.fail(entity, "name is too long", { path: "name" });
            }

            return structuredClone(entity);
        });
        services.for(ItemBlueprint).addUpdateOneMutator({ update });

        // act
        const result = await workspace.in(ItemBlueprint).save(item(1, "Windforce (renamed)"), item(1, "Windforce"));

        // assert
        const [change] = result.getChanges();
        expect(change.getStatus()).toEqual("failed");
        expect(change.getError()?.message).toEqual("name is too long");
        expect(change.getErrorPath()).toEqual("name");
        expect(result.getNext().name).toEqual("Windforce (renamed)");
        expect(result.getPrevious().name).toEqual("Windforce");

        // act (end user edits next)
        update.mockClear();
        const edited: Item = { ...result.getNext(), name: "Windforce2" };
        const retried = await workspace.in(ItemBlueprint).save(edited, result.getPrevious());

        // assert
        expect(update).toHaveBeenCalledTimes(1);
        expect(update.mock.calls[0][0].entity.name).toEqual("Windforce2");
        expect(retried.hasErrors()).toBe(false);
        expect(retried.getPrevious()).toEqual(retried.getNext());
        expect(retried.getNext().name).toEqual("Windforce2");
    });

    it("a failed update of a child keeps its persisted version in previous while the updated parent is persisted", async () => {
        // arrange
        const updateItem = useUpdateOneItem();
        const updateSockets = useUpdateSockets();
        const previous = item(1, "Windforce", [socket(10, 1, 12)]);
        const next = item(1, "Windforce (renamed)", [socket(10, 1, 13)]);
        failing.add(13);

        // act
        const result = await workspace.in(ItemBlueprint).select({ sockets: true }).save(next, previous);

        // assert
        expect(result.getErrors().map(error => error.message)).toEqual(["socketed item does not exist"]);
        expect(result.getNext().name).toEqual("Windforce (renamed)");
        expect(result.getNext().sockets?.map(entity => entity.socketedItemId)).toEqual([13]);
        expect(result.getPrevious().name).toEqual("Windforce (renamed)");
        expect(result.getPrevious().sockets?.map(entity => entity.socketedItemId)).toEqual([12]);

        // act (retry)
        failing.clear();
        updateItem.mockClear();
        updateSockets.mockClear();
        const retried = await workspace
            .in(ItemBlueprint)
            .select({ sockets: true })
            .save(result.getNext(), result.getPrevious());

        // assert (retry)
        expect(updateItem).not.toHaveBeenCalled();
        expect(updateSockets).toHaveBeenCalledTimes(1);
        expect(updateSockets.mock.calls[0][0].entities.map(entity => entity.socketedItemId)).toEqual([13]);
        expect(retried.hasErrors()).toBe(false);
        expect(retried.getPrevious()).toEqual(retried.getNext());
    });

    it("a failed update of a parent blocks the updates of its children", async () => {
        // arrange
        useUpdateOneItem();
        const updateSockets = useUpdateSockets();
        const previous = item(1, "Windforce", [socket(10, 1, 12)]);
        const next = item(1, "Windforce (renamed)", [socket(10, 1, 13)]);
        failing.add("Windforce (renamed)");

        // act
        const result = await workspace.in(ItemBlueprint).select({ sockets: true }).save(next, previous);

        // assert
        expect(updateSockets).not.toHaveBeenCalled();
        expect(describeChanges(result.getChanges())).toEqual([
            ["update", "item", "", "failed"],
            ["update", "ItemSocketBlueprint", "sockets", "blocked"],
        ]);
        expect(result.getNext().name).toEqual("Windforce (renamed)");
        expect(result.getNext().sockets?.map(entity => entity.socketedItemId)).toEqual([13]);
        expect(result.getPrevious().name).toEqual("Windforce");
        expect(result.getPrevious().sockets?.map(entity => entity.socketedItemId)).toEqual([12]);
    });
});

describe("save() partial success of outbound relations", () => {
    let facade: TestFacade;
    let services: EntityServiceContainer;
    let workspace: EntityWorkspace;
    let failing: Set<string>;
    let nextId: number;

    const newItemType = (name: string): ItemType => ({ ...facade.constructDefault(ItemTypeBlueprint), name });

    const newItem = (name: string, type: ItemType): Item => ({
        ...facade.constructDefault(ItemBlueprint),
        name,
        type,
    });

    const describeChanges = (changes: readonly EntityChangeSnapshot[]) =>
        changes.map(change => [change.getType(), change.getSchema().getName(), change.getPath(), change.getStatus()]);

    const useCreateOneItemType = () => {
        const create = vi.fn(({ entity }: Parameters<MutateEntityFn<ItemTypeBlueprint>>[0]) => {
            if (failing.has(entity.name)) {
                throw new Error(`could not create ${entity.name}`);
            }

            return { ...structuredClone(entity), id: nextId++ };
        });

        services.for(ItemTypeBlueprint).addCreateOneMutator({ create });
        return create;
    };

    const useCreateOneItem = () => {
        const create = vi.fn(({ entity }: Parameters<MutateEntityFn<ItemBlueprint>>[0]) => {
            if (failing.has(entity.name)) {
                throw new Error(`could not create ${entity.name}`);
            }

            return { ...structuredClone(entity), id: nextId++, type: undefined };
        });

        services.for(ItemBlueprint).addCreateOneMutator({ create });
        return create;
    };

    beforeEach(() => {
        facade = new TestFacade();
        services = facade.getServices();
        workspace = facade.getWorkspace();
        failing = new Set();
        nextId = 1;
    });

    it("the referenced entity is created first and its Id is written to the referencing one", async () => {
        // arrange
        const createType = useCreateOneItemType();
        const createItem = useCreateOneItem();

        // act
        const result = await workspace
            .in(ItemBlueprint)
            .select({ type: true })
            .save(newItem("Windforce", newItemType("Bow")));

        // assert
        expect(createItem).toHaveBeenCalledAfter(createType);
        expect(createItem.mock.calls[0][0].entity.typeId).toEqual(1);
        expect(result.getNext().typeId).toEqual(1);
        expect(result.getNext().type?.id).toEqual(1);
        expect(result.getPrevious()).toEqual(result.getNext());
    });

    it("a failed create of a referenced entity blocks the referencing one, and a retry creates both", async () => {
        // arrange
        const createType = useCreateOneItemType();
        const createItem = useCreateOneItem();
        failing.add("Bow");

        // act
        const result = await workspace
            .in(ItemBlueprint)
            .select({ type: true })
            .save(newItem("Windforce", newItemType("Bow")));

        // assert
        expect(createType).toHaveBeenCalledTimes(1);
        expect(createItem).not.toHaveBeenCalled();
        expect(describeChanges(result.getChanges())).toEqual([
            ["create", "item", "", "blocked"],
            ["create", "item-type", "type", "failed"],
        ]);
        expect(result.getErrors().map(error => error.message)).toEqual(["could not create Bow"]);
        expect(result.getNext().id).toBeLessThan(0);
        expect(result.getNext().type?.id).toBeLessThan(0);
        expect(result.getPrevious()).toBeUndefined();

        // act (retry)
        failing.clear();
        createType.mockClear();
        const retried = await workspace
            .in(ItemBlueprint)
            .select({ type: true })
            .save(result.getNext(), result.getPrevious());

        // assert (retry)
        expect(createType).toHaveBeenCalledTimes(1);
        expect(createItem).toHaveBeenCalledTimes(1);
        expect(retried.hasErrors()).toBe(false);
        expect(retried.getNext().id).toBeGreaterThan(0);
        expect(retried.getNext().typeId).toEqual(retried.getNext().type?.id);
        expect(retried.getPrevious()).toEqual(retried.getNext());
    });

    it("a failed create of the referencing entity keeps the created referenced one in next, and a retry sends it as an update", async () => {
        // arrange
        const createType = useCreateOneItemType();
        const updateType = vi.fn(({ entity }: Parameters<MutateEntityFn<ItemTypeBlueprint>>[0]) => entity);
        services.for(ItemTypeBlueprint).addUpdateOneMutator({ update: updateType });
        const createItem = useCreateOneItem();
        failing.add("Windforce");

        // act
        const result = await workspace
            .in(ItemBlueprint)
            .select({ type: true })
            .save(newItem("Windforce", newItemType("Bow")));

        // assert
        expect(result.getErrors().map(error => error.message)).toEqual(["could not create Windforce"]);
        expect(result.getNext().id).toBeLessThan(0);
        expect(result.getNext().typeId).toEqual(1);
        expect(result.getNext().type?.id).toEqual(1);
        expect(result.getPrevious()).toBeUndefined();

        // act (retry)
        failing.clear();
        createType.mockClear();
        createItem.mockClear();
        const retried = await workspace
            .in(ItemBlueprint)
            .select({ type: true })
            .save(result.getNext(), result.getPrevious());

        // assert (retry)
        // [todo] ❓ known & accepted: previous only holds what is reachable from persisted roots, so the created type
        // is unknown to it and sent as an update again
        expect(createType).not.toHaveBeenCalled();
        expect(updateType).toHaveBeenCalledTimes(1);
        expect(updateType.mock.calls[0][0].entity.id).toEqual(1);
        expect(createItem).toHaveBeenCalledTimes(1);
        expect(createItem.mock.calls[0][0].entity.typeId).toEqual(1);
        expect(retried.hasErrors()).toBe(false);
        expect(retried.getPrevious()).toEqual(retried.getNext());
    });
});

describe("save() partial success with a save mutator persisting related entities", () => {
    let facade: TestFacade;
    let services: EntityServiceContainer;
    let workspace: EntityWorkspace;
    let nextItemId: number;
    let nextSocketId: number;

    const newSocket = (socketedItemId: number): ItemSocket => ({
        ...facade.constructDefault(ItemSocketBlueprint),
        socketedItemId,
    });

    const newItem = (name: string, sockets: ItemSocket[]): Item => ({
        ...facade.constructDefault(ItemBlueprint),
        name,
        typeId: 2,
        sockets,
    });

    const describeChanges = (changes: readonly EntityChangeSnapshot[]) =>
        changes.map(change => [change.getType(), change.getSchema().getName(), change.getPath(), change.getStatus()]);

    /** saves items incl. sockets, failing sockets with the given socketedItemId or items with the given name */
    const useSaveItemsWithSockets = (failingSocketedItemId?: number, failingItemName?: string) => {
        const save = vi.fn(
            ({ entities, context }: Parameters<MutateEntitiesFn<ItemBlueprint, { sockets: true }>>[0]) => {
                const saved: Item[] = [];

                for (const entity of entities) {
                    if (entity.name === failingItemName) {
                        context.fail(entity, `could not save ${entity.name}`);
                        continue;
                    }

                    const itemId = entity.id > 0 ? entity.id : nextItemId++;
                    const sockets: ItemSocket[] = [];

                    for (const itemSocket of entity.sockets ?? []) {
                        if (itemSocket.socketedItemId === failingSocketedItemId) {
                            context.fail(itemSocket, "socketed item does not exist", { path: "socketedItemId" });
                        } else {
                            sockets.push({
                                ...structuredClone(itemSocket),
                                itemId,
                                id: itemSocket.id > 0 ? itemSocket.id : nextSocketId++,
                            });
                        }
                    }

                    saved.push({ ...structuredClone(entity), id: itemId, sockets });
                }

                return saved;
            },
        );

        services.for(ItemBlueprint).addSaveMutator({ select: { sockets: true }, save });
        return save;
    };

    beforeEach(() => {
        facade = new TestFacade();
        services = facade.getServices();
        workspace = facade.getWorkspace();
        nextItemId = 1;
        nextSocketId = 100;
    });

    it("failing a nested entity only fails that entity, and a retry only saves the missing one", async () => {
        // arrange
        const save = useSaveItemsWithSockets(13);

        // act
        const result = await workspace
            .in(ItemBlueprint)
            .select({ sockets: true })
            .save(newItem("Windforce", [newSocket(12), newSocket(13)]));

        // assert
        expect(save).toHaveBeenCalledTimes(1);
        expect(describeChanges(result.getChanges())).toEqual([
            ["create", "item", "", "succeeded"],
            ["create", "ItemSocketBlueprint", "sockets", "succeeded"],
            ["create", "ItemSocketBlueprint", "sockets", "failed"],
        ]);
        expect(result.getChanges()[2].getErrorPath()).toEqual("socketedItemId");
        expect(result.getNext().id).toEqual(1);
        expect(result.getNext().sockets?.length).toEqual(2);
        expect(result.getPrevious().id).toEqual(1);
        expect(result.getPrevious().sockets?.map(entity => entity.socketedItemId)).toEqual([12]);

        // act (retry)
        save.mockClear();
        const retried = await workspace
            .in(ItemBlueprint)
            .select({ sockets: true })
            .save(result.getNext(), result.getPrevious());

        // assert (retry): the socket still fails, but the item itself is unchanged and must not be failed by it
        expect(save).toHaveBeenCalledTimes(1);
        expect(describeChanges(retried.getChanges())).toEqual([["create", "ItemSocketBlueprint", "sockets", "failed"]]);
        expect(retried.getPrevious().sockets?.map(entity => entity.socketedItemId)).toEqual([12]);
    });

    it("failing the root also fails the nested entities dispatched with it, reporting the error once", async () => {
        // arrange
        useSaveItemsWithSockets(undefined, "Windforce");

        // act
        const result = await workspace
            .in(ItemBlueprint)
            .select({ sockets: true })
            .save([newItem("Windforce", [newSocket(12)]), newItem("Buriza", [newSocket(13)])]);

        // assert
        expect(describeChanges(result.getChanges())).toEqual([
            ["create", "item", "", "failed"],
            ["create", "ItemSocketBlueprint", "sockets", "failed"],
            ["create", "item", "", "succeeded"],
            ["create", "ItemSocketBlueprint", "sockets", "succeeded"],
        ]);
        expect(result.getErrors().map(error => error.message)).toEqual(["could not save Windforce"]);
        expect(result.getPrevious().map(entity => [entity.name, entity.sockets?.length])).toEqual([["Buriza", 1]]);
        expect(result.getNext().map(entity => [entity.name, entity.sockets?.length])).toEqual(
            expect.arrayContaining([
                ["Windforce", 1],
                ["Buriza", 1],
            ]),
        );
    });
});

describe("mutator contract", () => {
    let facade: TestFacade;
    let services: EntityServiceContainer;
    let workspace: EntityWorkspace;

    const newItem = (name: string): Item => ({ ...facade.constructDefault(ItemBlueprint), name, typeId: 2 });

    beforeEach(() => {
        facade = new TestFacade();
        services = facade.getServices();
        workspace = facade.getWorkspace();
    });

    it("an async one-entity mutator rejecting fails only that entity", async () => {
        // arrange
        let nextId = 1;
        services.for(ItemBlueprint).addCreateOneMutator({
            create: async ({ entity }) => {
                if (entity.name === "Buriza") {
                    throw new Error("could not create Buriza");
                }

                return { ...entity, id: nextId++ };
            },
        });

        // act
        const result = await workspace.in(ItemBlueprint).save([newItem("Windforce"), newItem("Buriza")]);

        // assert
        expect(result.getErrors().map(error => error.message)).toEqual(["could not create Buriza"]);
        expect(result.getPrevious().map(entity => entity.name)).toEqual(["Windforce"]);
    });

    it("an async batch mutator rejecting fails everything it was given", async () => {
        // arrange
        services.for(ItemBlueprint).addCreateMutator({
            create: async () => {
                throw new Error("service unavailable");
            },
        });

        // act
        const result = await workspace.in(ItemBlueprint).save([newItem("Windforce"), newItem("Buriza")]);

        // assert
        expect(result.getChanges().map(change => change.getStatus())).toEqual(["failed", "failed"]);
        expect(result.getErrors().map(error => error.message)).toEqual(["service unavailable"]);
        expect(result.getPrevious()).toEqual([]);
    });

    it("non-Error values passed to context.fail() or thrown are converted to errors", async () => {
        // arrange
        services.for(ItemBlueprint).addCreateOneMutator({
            create: () => {
                throw "plain string";
            },
        });

        // act
        const result = await workspace.in(ItemBlueprint).save(newItem("Windforce"));

        // assert
        expect(result.getErrors()[0]).toBeInstanceOf(Error);
        expect(result.getErrors()[0].message).toEqual("plain string");
    });

    it("execute() rejects if a mutator fails an entity it was not given", async () => {
        // arrange
        services.for(ItemBlueprint).addCreateMutator({
            create: ({ entities, context }) => {
                context.fail({ ...newItem("Stranger"), id: 999 }, "nope");
                return entities.map((entity, index) => ({ ...entity, id: index + 1 }));
            },
        });
        const planned = workspace.in(ItemBlueprint).prepareSave(newItem("Windforce"));
        let completed = false;
        planned.getChanges$().subscribe({ complete: () => (completed = true) });

        // act & assert
        await expect(planned.execute()).rejects.toThrow("reported a failure for an entity that was not passed to it");
        expect(completed).toBe(true);
    });

    it("does not mutate the entities passed in by the caller", async () => {
        // arrange
        let nextId = 1;
        services.for(ItemBlueprint).addCreateOneMutator({ create: ({ entity }) => ({ ...entity, id: nextId++ }) });
        services
            .for(ItemSocketBlueprint)
            .addCreateOneMutator({ create: ({ entity }) => ({ ...entity, id: nextId++ }) });
        const input: Item = {
            ...newItem("Windforce"),
            sockets: [{ ...facade.constructDefault(ItemSocketBlueprint), socketedItemId: 12 }],
        };
        const inputCopy = structuredClone(input);

        // act
        const result = await workspace.in(ItemBlueprint).select({ sockets: true }).save(input);

        // assert
        expect(result.hasErrors()).toBe(false);
        expect(input).toEqual(inputCopy);
    });

    it("the result is not affected by later changes to entities returned by a mutator", async () => {
        // arrange
        const returned: Item[] = [];
        services.for(ItemBlueprint).addCreateOneMutator({
            create: ({ entity }) => {
                const created = { ...entity, id: 1 };
                returned.push(created);
                return created;
            },
        });

        // act
        const result = await workspace.in(ItemBlueprint).save(newItem("Windforce"));
        returned[0].name = "changed afterwards";

        // assert
        expect(result.getNext().name).toEqual("Windforce");
        expect(result.getPrevious().name).toEqual("Windforce");
    });

    describe("what a mutator returns for an entity it failed is ignored", () => {
        const newSocket = (socketedItemId: number): ItemSocket => ({
            ...facade.constructDefault(ItemSocketBlueprint),
            socketedItemId,
        });

        it("for a batch mutator", async () => {
            // arrange
            services.for(ItemBlueprint).addUpdateMutator({
                update: ({ entities, context }) => {
                    context.fail(entities[1], "name is too long", { path: "name" });
                    return structuredClone(entities);
                },
            });
            const previous = [
                { ...newItem("Windforce"), id: 1 },
                { ...newItem("Buriza"), id: 2 },
            ];
            const next = [
                { ...previous[0], name: "Windforce (renamed)" },
                { ...previous[1], name: "Buriza (renamed)" },
            ];

            // act
            const result = await workspace.in(ItemBlueprint).save(next, previous);

            // assert
            expect(result.getChanges().map(change => change.getStatus())).toEqual(["succeeded", "failed"]);
            expect(result.getNext().map(entity => entity.name)).toEqual(["Windforce (renamed)", "Buriza (renamed)"]);
            expect(result.getPrevious().map(entity => entity.name)).toEqual(["Windforce (renamed)", "Buriza"]);
        });

        it("for a one-entity create mutator", async () => {
            // arrange
            services.for(ItemBlueprint).addCreateOneMutator({
                create: ({ entity, context }) => {
                    context.fail(entity, "name is too long", { path: "name" });
                    return { ...entity, id: 1 };
                },
            });

            // act
            const result = await workspace.in(ItemBlueprint).save(newItem("Windforce"));

            // assert
            expect(result.getChanges().map(change => change.getStatus())).toEqual(["failed"]);
            expect(result.getNext().id).toBeLessThan(0);
            expect(result.getPrevious()).toBeUndefined();
        });

        it("for a related entity of a save mutator, which stays related to its created parent in next", async () => {
            // arrange
            services.for(ItemBlueprint).addSaveMutator({
                select: { sockets: true },
                save: ({ entities, context }) =>
                    entities.map(entity => {
                        context.fail(entity.sockets![1], "socketed item does not exist", { path: "socketedItemId" });

                        return {
                            ...structuredClone(entity),
                            id: 1,
                            sockets: entity.sockets!.map((itemSocket, index) => ({
                                ...itemSocket,
                                id: 100 + index,
                                itemId: 1,
                            })),
                        };
                    }),
            });

            // act
            const result = await workspace
                .in(ItemBlueprint)
                .select({ sockets: true })
                .save({ ...newItem("Windforce"), sockets: [newSocket(12), newSocket(13)] });

            // assert
            expect(result.getChanges().map(change => change.getStatus())).toEqual(["succeeded", "succeeded", "failed"]);
            expect(result.getNext().id).toEqual(1);
            expect(result.getNext().sockets?.map(entity => [entity.socketedItemId, entity.itemId])).toEqual(
                expect.arrayContaining([
                    [12, 1],
                    [13, 1],
                ]),
            );
            expect(result.getNext().sockets?.length).toEqual(2);
            expect(result.getPrevious().sockets?.map(entity => entity.socketedItemId)).toEqual([12]);
        });
    });

    it("related entities a save mutator returned in addition to the dispatched ones are taken as persisted", async () => {
        // arrange
        services.for(ItemBlueprint).addSaveMutator({
            select: { sockets: true },
            save: ({ entities }) =>
                entities.map(entity => ({
                    ...structuredClone(entity),
                    id: 1,
                    sockets: [
                        ...entity.sockets!.map(itemSocket => ({ ...itemSocket, id: 100, itemId: 1 })),
                        // e.g. a default socket the server adds by itself
                        { ...facade.constructDefault(ItemSocketBlueprint), id: 101, itemId: 1, socketedItemId: 99 },
                    ],
                })),
        });

        // act
        const result = await workspace
            .in(ItemBlueprint)
            .select({ sockets: true })
            .save({
                ...newItem("Windforce"),
                sockets: [{ ...facade.constructDefault(ItemSocketBlueprint), socketedItemId: 12 }],
            });

        // assert
        expect(result.hasErrors()).toBe(false);
        expect(result.getNext().sockets?.map(entity => entity.id)).toEqual([100, 101]);
        expect(result.getPrevious()).toEqual(result.getNext());
    });
});
