import { Item, ItemBlueprint } from "@entity-space/elements/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EntityWorkspace } from "../../components/entity-workspace";
import { DeleteEntityFn } from "../../mutation/types/mutate-entity-fn.type";
import { TestFacade } from "../../testing";

describe("delete() partial success", () => {
    let facade: TestFacade;
    let workspace: EntityWorkspace;

    const item = (id: number, name: string): Item => ({
        ...facade.constructDefault(ItemBlueprint),
        id,
        name,
        typeId: 2,
    });

    beforeEach(() => {
        facade = new TestFacade();
        workspace = facade.getWorkspace();
    });

    it("entities that failed to be deleted remain in previous, and a retry only deletes those", async () => {
        // arrange
        let failing = new Set(["Buriza"]);
        const deleteItem = vi.fn(({ entity }: Parameters<DeleteEntityFn<ItemBlueprint>>[0]) => {
            if (failing.has(entity.name)) {
                throw new Error(`could not delete ${entity.name}`);
            }
        });
        facade.getServices().for(ItemBlueprint).addDeleteOneMutator({ delete: deleteItem });

        // act
        const result = await workspace.in(ItemBlueprint).delete([item(1, "Windforce"), item(2, "Buriza")]);

        // assert
        expect(result.getErrors().map(error => error.message)).toEqual(["could not delete Buriza"]);
        expect(result.getNext()).toEqual([]);
        expect(result.getPrevious().map(entity => entity.name)).toEqual(["Buriza"]);

        // act (retry)
        failing = new Set();
        deleteItem.mockClear();
        const retried = await workspace.in(ItemBlueprint).sync(result.getNext(), result.getPrevious());

        // assert (retry)
        expect(deleteItem).toHaveBeenCalledTimes(1);
        expect(deleteItem.mock.calls[0][0].entity.name).toEqual("Buriza");
        expect(retried.hasErrors()).toBe(false);
        expect(retried.getPrevious()).toEqual([]);
    });
});
