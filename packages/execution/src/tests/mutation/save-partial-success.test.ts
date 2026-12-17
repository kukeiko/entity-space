import {
    Item,
    ItemAttributeBlueprint,
    ItemBlueprint,
    ItemSocket,
    ItemSocketBlueprint,
} from "@entity-space/elements/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EntityServiceContainer } from "../../components/entity-service-container";
import { EntityWorkspace } from "../../components/entity-workspace";
import { MutateEntitiesFn, MutateEntityFn } from "../../mutation/types/mutate-entity-fn.type";
import { TestFacade } from "../../testing";

describe("save() partial success", () => {
    let facade: TestFacade;
    let services: EntityServiceContainer;
    let workspace: EntityWorkspace;
    let nextItemId: number;
    let nextSocketId: number;
    /** names of items/sockets (via socketedItemId) the mutators refuse to persist */
    let failing: Set<string | number>;

    const newItem = (name: string, sockets?: ItemSocket[]): Item => ({
        ...facade.constructDefault(ItemBlueprint),
        name,
        typeId: 2,
        ...(sockets ? { sockets } : {}),
    });

    const newSocket = (socketedItemId: number): ItemSocket => ({
        ...facade.constructDefault(ItemSocketBlueprint),
        socketedItemId,
    });

    const createItem = (item: Item): Item => ({ ...structuredClone(item), id: nextItemId++, sockets: undefined });

    const createSocket = (socket: ItemSocket): ItemSocket => ({ ...structuredClone(socket), id: nextSocketId++ });

    const useCreateOneItem = () => {
        const create = vi.fn(({ entity }: Parameters<MutateEntityFn<ItemBlueprint>>[0]) => {
            if (failing.has(entity.name)) {
                throw new Error(`could not create ${entity.name}`);
            }

            return createItem(entity);
        });

        services.for(ItemBlueprint).addCreateOneMutator({ create });
        return create;
    };

    const useCreateSockets = () => {
        const create = vi.fn(({ entities, context }: Parameters<MutateEntitiesFn<ItemSocketBlueprint>>[0]) => {
            const created: ItemSocket[] = [];

            for (const socket of entities) {
                if (failing.has(socket.socketedItemId)) {
                    context.fail(socket, "socketed item does not exist", { path: "socketedItemId" });
                } else {
                    created.push(createSocket(socket));
                }
            }

            return created;
        });

        services.for(ItemSocketBlueprint).addCreateMutator({ create });
        return create;
    };

    beforeEach(() => {
        facade = new TestFacade();
        services = facade.getServices();
        workspace = facade.getWorkspace();
        nextItemId = 1;
        nextSocketId = 100;
        failing = new Set();
    });

    it("a one-entity mutator throwing fails only that entity, and a retry only creates that entity", async () => {
        // arrange
        const create = useCreateOneItem();
        failing.add("Buriza");

        // act
        const result = await workspace.in(ItemBlueprint).save([newItem("Windforce"), newItem("Buriza")]);

        // assert
        expect(result.getErrors().map(error => error.message)).toEqual(["could not create Buriza"]);
        expect(result.getNext().map(item => [item.name, item.id])).toEqual(
            expect.arrayContaining([
                ["Windforce", 1],
                ["Buriza", expect.any(Number)],
            ]),
        );
        expect(result.getNext().find(item => item.name === "Buriza")!.id).toBeLessThan(0);
        expect(result.getPrevious().map(item => item.name)).toEqual(["Windforce"]);

        // act (retry)
        failing.clear();
        create.mockClear();
        const retried = await workspace.in(ItemBlueprint).save(result.getNext(), result.getPrevious());

        // assert (retry)
        expect(create).toHaveBeenCalledTimes(1);
        expect(create.mock.calls[0][0].entity.name).toEqual("Buriza");
        expect(retried.hasErrors()).toBe(false);
        expect(retried.getPrevious()).toEqual(retried.getNext());
        expect(
            retried
                .getNext()
                .map(item => item.id)
                .sort(),
        ).toEqual([1, 2]);
    });

    it("a batch mutator throwing fails all entities given to it", async () => {
        // arrange
        services.for(ItemBlueprint).addCreateMutator({
            create: () => {
                throw new Error("service unavailable");
            },
        });

        // act
        const result = await workspace.in(ItemBlueprint).save([newItem("Windforce"), newItem("Buriza")]);

        // assert
        expect(result.getErrors().map(error => error.message)).toEqual(["service unavailable"]);
        expect(result.getNext().length).toEqual(2);
        expect(result.getNext().every(item => item.id < 0)).toBe(true);
        expect(result.getPrevious()).toEqual([]);
    });

    it("entities a mutator neither returned nor failed are failed", async () => {
        // arrange
        services.for(ItemBlueprint).addCreateMutator({
            create: ({ entities }) => entities.filter(item => item.name !== "Buriza").map(createItem),
        });

        // act
        const result = await workspace.in(ItemBlueprint).save([newItem("Windforce"), newItem("Buriza")]);

        // assert
        expect(result.getErrors().map(error => error.message)).toEqual(["the mutator did not return this entity"]);
        expect(result.getPrevious().map(item => item.name)).toEqual(["Windforce"]);
    });

    it("a failed child of a created parent is kept in next only, and a retry only creates the child", async () => {
        // arrange
        useCreateOneItem();
        const createSockets = useCreateSockets();
        failing.add(13);

        // act
        const result = await workspace
            .in(ItemBlueprint)
            .select({ sockets: true })
            .save(newItem("Windforce", [newSocket(12), newSocket(13)]));

        // assert
        expect(result.getErrors().map(error => error.message)).toEqual(["socketed item does not exist"]);
        expect(result.getNext().id).toEqual(1);
        expect(result.getNext().sockets?.map(socket => [socket.socketedItemId, socket.itemId])).toEqual(
            expect.arrayContaining([
                [12, 1],
                [13, 1],
            ]),
        );
        expect(result.getNext().sockets?.length).toEqual(2);
        expect(result.getPrevious().id).toEqual(1);
        expect(result.getPrevious().sockets?.map(socket => socket.socketedItemId)).toEqual([12]);

        // act (retry)
        failing.clear();
        createSockets.mockClear();
        const retried = await workspace
            .in(ItemBlueprint)
            .select({ sockets: true })
            .save(result.getNext(), result.getPrevious());

        // assert (retry)
        expect(createSockets).toHaveBeenCalledTimes(1);
        expect(createSockets.mock.calls[0][0].entities.map(socket => socket.socketedItemId)).toEqual([13]);
        expect(retried.hasErrors()).toBe(false);
        expect(retried.getPrevious()).toEqual(retried.getNext());
    });

    describe("when a parent fails to be created", () => {
        const items = () => [newItem("Windforce", [newSocket(12)]), newItem("Buriza", [newSocket(13)])];

        it("its children are not dispatched, but unrelated ones are", async () => {
            // arrange
            useCreateOneItem();
            const createSockets = useCreateSockets();
            failing.add("Windforce");

            // act
            const result = await workspace.in(ItemBlueprint).select({ sockets: true }).save(items());

            // assert
            expect(createSockets).toHaveBeenCalledTimes(1);
            expect(createSockets.mock.calls[0][0].entities.map(socket => socket.socketedItemId)).toEqual([13]);
            expect(result.getErrors().map(error => error.message)).toEqual(["could not create Windforce"]);
            expect(result.getPrevious().map(item => [item.name, item.sockets?.length])).toEqual([["Buriza", 1]]);
        });

        it("nothing else is dispatched if the mutation stops on failure", async () => {
            // arrange
            useCreateOneItem();
            const createSockets = useCreateSockets();
            failing.add("Windforce");

            // act
            const result = await workspace.in(ItemBlueprint).select({ sockets: true }).stopOnFailure().save(items());

            // assert
            expect(createSockets).not.toHaveBeenCalled();
            expect(result.getErrors().map(error => error.message)).toEqual(["could not create Windforce"]);
            expect(result.getPrevious().map(item => [item.name, item.sockets?.length])).toEqual([["Buriza", 0]]);
        });
    });

    it("context.fail() of an embedded entity fails the entity owning it", async () => {
        // arrange
        services.for(ItemBlueprint).addCreateMutator({
            create: ({ entities, context }) => {
                for (const item of entities) {
                    context.fail(item.attributes[0], "value out of range", { path: "values.0" });
                }

                return [];
            },
        });

        const item: Item = {
            ...newItem("Windforce"),
            attributes: [{ ...facade.constructDefault(ItemAttributeBlueprint), typeId: 1, values: [999] }],
        };

        // act
        const result = await workspace.in(ItemBlueprint).save(item);

        // assert
        expect(result.getErrors().map(error => error.message)).toEqual(["value out of range"]);
        expect(result.getPrevious()).toBeUndefined();
    });
});
