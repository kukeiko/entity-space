import { EntityValidationError } from "@entity-space/elements";
import { Item, ItemBlueprint, ItemSocket, ItemSocketBlueprint } from "@entity-space/elements/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { EntityWorkspace } from "../../components/entity-workspace";
import { TestFacade, TestRepository } from "../../testing";

describe("validating entities before mutating them", () => {
    let facade: TestFacade;
    let repository: TestRepository;
    let workspace: EntityWorkspace;

    const createdAt = new Date().toISOString();
    const updatedAt = new Date(Date.now() + 1000).toISOString();

    const item = (name: string, patch: Partial<Item> = {}): Item =>
        facade.construct(ItemBlueprint, { name, typeId: 2, createdAt, updatedAt, ...patch });

    const socket = (patch: Partial<ItemSocket> = {}): ItemSocket =>
        facade.construct(ItemSocketBlueprint, { socketedItemId: 3, createdAt, updatedAt, ...patch });

    const toValidationErrors = (errors: readonly Error[]) =>
        errors.map(error => (error instanceof EntityValidationError ? error.getErrors() : error));

    beforeEach(() => {
        facade = new TestFacade();
        repository = facade.getTestRepository();
        workspace = facade.getWorkspace();
    });

    it("save() fails the whole mutation if next is invalid", async () => {
        // arrange
        const saveItems = repository.useRpg().useSaveItems(createdAt, updatedAt);
        const invalid = item("Windforce", { typeId: "bow" as any });

        // act
        const executed = await workspace.in(ItemBlueprint).save(invalid);

        // assert
        expect(saveItems).not.toHaveBeenCalled();
        expect(executed.hasErrors()).toBe(true);
        expect(executed.getErrors()[0]).toBeInstanceOf(EntityValidationError);
        expect(toValidationErrors(executed.getErrors())).toEqual([
            { typeId: 'value is not of type number (got "bow")' },
        ]);
        expect(executed.getChanges()).toEqual([]);
        expect(executed.getNext()).toEqual({ ...invalid, id: expect.any(Number) });
        expect(executed.getPrevious()).toBeUndefined();
    });

    it("an invalid related entity fails the whole mutation", async () => {
        // arrange
        const saveItems = repository.useRpg().useSaveItems(createdAt, updatedAt);
        const saveItemSockets = repository.useRpg().useSaveItemSockets(createdAt, updatedAt);
        const windforce = item("Windforce", { sockets: [socket(), socket({ socketedItemId: null as any })] });

        // act
        const executed = await workspace.in(ItemBlueprint).select({ sockets: true }).save(windforce);

        // assert
        expect(saveItems).not.toHaveBeenCalled();
        expect(saveItemSockets).not.toHaveBeenCalled();
        expect(toValidationErrors(executed.getErrors())).toEqual([
            { "sockets[1].socketedItemId": "property is not nullable" },
        ]);
    });

    it("one invalid root fails all roots, with one error per invalid root", async () => {
        // arrange
        const saveItems = repository.useRpg().useSaveItems(createdAt, updatedAt);
        const valid = item("Windforce");
        const invalid = item("Buriza", { doesntExist: true } as any);

        // act
        const executed = await workspace.in(ItemBlueprint).save([valid, invalid]);

        // assert
        expect(saveItems).not.toHaveBeenCalled();
        expect(executed.getErrors().length).toBe(1);
        expect((executed.getErrors()[0] as EntityValidationError).getEntity().name).toEqual("Buriza");
        expect(toValidationErrors(executed.getErrors())).toEqual([{ doesntExist: "property doesn't exist" }]);
        expect(executed.getNext().map(item => item.name)).toEqual(["Windforce", "Buriza"]);
        expect(executed.getPrevious()).toEqual([]);
    });

    it("returns the given previous unchanged", async () => {
        // arrange
        repository.useRpg().useSaveItems(createdAt, updatedAt);
        const previous = item("Windforce", { id: 1 });
        const next = item("Windforce", { id: 1, name: 7 as any });

        // act
        const executed = await workspace.in(ItemBlueprint).save(next, previous);

        // assert
        expect(executed.hasErrors()).toBe(true);
        expect(executed.getNext()).toEqual(next);
        expect(executed.getPrevious()).toEqual(previous);
    });

    it("prepareSave() lists no changes and doesn't throw, even without mutators", async () => {
        // arrange
        const invalid = item("Windforce", { typeId: "bow" as any });

        // act
        const planned = workspace.in(ItemBlueprint).prepareSave(invalid);

        // assert
        expect(planned.getChanges()).toEqual([]);
        expect(planned.hasValidationErrors()).toBe(true);
        expect(toValidationErrors(planned.getErrors())).toEqual([
            { typeId: 'value is not of type number (got "bow")' },
        ]);
        expect((await planned.execute()).hasErrors()).toBe(true);
    });

    it("delete() does not validate the entities to delete", async () => {
        // arrange
        const deleteItems = repository.useRpg().useDeleteItems();
        const invalid = item("Windforce", { id: 1, typeId: "bow" as any });

        // act
        const executed = await workspace.in(ItemBlueprint).delete(invalid);

        // assert
        expect(deleteItems).toHaveBeenCalledTimes(1);
        expect(executed.hasErrors()).toBe(false);
    });
});
