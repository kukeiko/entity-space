import { Item, ItemBlueprint, ItemSocket, ItemSocketBlueprint } from "@entity-space/elements/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { EntityWorkspace } from "../../components/entity-workspace";
import { TestFacade, TestRepository } from "../../testing";

describe("mutate round trip: feeding next & previous back in", () => {
    let facade: TestFacade;
    let repository: TestRepository;
    let workspace: EntityWorkspace;

    const createdAt = new Date().toISOString();
    const updatedAt = new Date(Date.now() + 1000).toISOString();

    const newSocket = (assignId: number, socketedItemId: number): ItemSocket => ({
        ...facade.constructDefault(ItemSocketBlueprint),
        assignId,
        socketedItemId,
    });

    const newItem = (name: string, sockets: ItemSocket[]): Item => ({
        ...facade.constructDefault(ItemBlueprint),
        name,
        typeId: 2,
        sockets,
    });

    beforeEach(() => {
        facade = new TestFacade();
        repository = facade.getTestRepository();
        workspace = facade.getWorkspace();
    });

    it("save() returns equal next & previous on success, and saving them again does nothing", async () => {
        // arrange
        const saveItems = repository.useRpg().useSaveItems(createdAt, updatedAt);
        const saveItemSockets = repository.useRpg().useSaveItemSockets(createdAt, updatedAt);
        const input = newItem("Windforce", [newSocket(10, 100), newSocket(20, 200)]);

        // act
        const result = await workspace.in(ItemBlueprint).select({ sockets: true }).save(input);
        saveItems.mockClear();
        saveItemSockets.mockClear();
        const retried = await workspace
            .in(ItemBlueprint)
            .select({ sockets: true })
            .save(result.getNext(), result.getPrevious());

        // assert
        expect(result.getPrevious()).toEqual(result.getNext());
        expect(saveItems).not.toHaveBeenCalled();
        expect(saveItemSockets).not.toHaveBeenCalled();
        expect(retried.getNext()).toEqual(result.getNext());
        expect(retried.getPrevious()).toEqual(result.getPrevious());
    });

    it("save() of updated entities returns equal next & previous", async () => {
        // arrange
        const saveItems = repository.useRpg().useSaveItems(createdAt, updatedAt);
        const saveItemSockets = repository.useRpg().useSaveItemSockets(createdAt, updatedAt);
        const created = await workspace
            .in(ItemBlueprint)
            .select({ sockets: true })
            .save(newItem("Windforce", [newSocket(10, 100)]));
        const next: Item = { ...created.getNext(), name: "Windforce (renamed)" };
        next.sockets = [...next.sockets!, newSocket(20, 200)];
        saveItems.mockClear();
        saveItemSockets.mockClear();

        // act
        const result = await workspace.in(ItemBlueprint).select({ sockets: true }).save(next, created.getPrevious());

        // assert
        expect(saveItems).toHaveBeenCalledTimes(1);
        expect(saveItemSockets).toHaveBeenCalledTimes(1);
        expect(result.getNext().name).toEqual("Windforce (renamed)");
        expect(result.getNext().sockets?.length).toEqual(2);
        expect(result.getPrevious()).toEqual(result.getNext());
    });

    it("sync() returns equal next & previous after deleting a root", async () => {
        // arrange
        repository.useRpg().useSaveItems(createdAt, updatedAt);
        repository.useRpg().useSaveItemSockets(createdAt, updatedAt);
        const deleteItems = repository.useRpg().useDeleteItems();
        const created = await workspace.in(ItemBlueprint).save([newItem("Windforce", []), newItem("Buriza", [])]);
        const [windforce] = created.getNext();

        // act
        const result = await workspace.in(ItemBlueprint).sync([windforce], created.getPrevious());

        // assert
        expect(deleteItems).toHaveBeenCalledTimes(1);
        expect(result.getNext()).toEqual([windforce]);
        expect(result.getPrevious()).toEqual(result.getNext());
    });

    it("delete() returns empty next & previous on success", async () => {
        // arrange
        repository.useRpg().useSaveItems(createdAt, updatedAt);
        repository.useRpg().useDeleteItems();
        const created = await workspace.in(ItemBlueprint).save([newItem("Windforce", [])]);

        // act
        const result = await workspace.in(ItemBlueprint).delete(created.getNext());

        // assert
        expect(result.getNext()).toEqual([]);
        expect(result.getPrevious()).toEqual([]);
    });
});
