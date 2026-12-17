import {
    Item,
    ItemAttributeBlueprint,
    ItemBlueprint,
    ItemSocket,
    ItemSocketBlueprint,
} from "@entity-space/elements/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { EntityServiceContainer } from "../../components/entity-service-container";
import { EntityWorkspace } from "../../components/entity-workspace";
import { EntityChangeSnapshot } from "../../mutation/structures/entity-change-snapshot";
import { TestFacade, TestRepository } from "../../testing";

describe("reviewing a mutation before executing it", () => {
    let facade: TestFacade;
    let repository: TestRepository;
    let services: EntityServiceContainer;
    let workspace: EntityWorkspace;

    const createdAt = new Date().toISOString();
    const updatedAt = new Date(Date.now() + 1000).toISOString();

    const newSocket = (socketedItemId: number): ItemSocket => ({
        ...facade.constructDefault(ItemSocketBlueprint),
        assignId: socketedItemId * 10,
        socketedItemId,
    });

    const newItem = (name: string, sockets: ItemSocket[] = []): Item => ({
        ...facade.constructDefault(ItemBlueprint),
        name,
        typeId: 2,
        sockets,
    });

    const describeChanges = (changes: readonly EntityChangeSnapshot[]) =>
        changes.map(change => [change.getType(), change.getSchema().getName(), change.getPath(), change.getStatus()]);

    beforeEach(() => {
        facade = new TestFacade();
        repository = facade.getTestRepository();
        services = facade.getServices();
        workspace = facade.getWorkspace();
    });

    it("prepareSave() lists the changes without dispatching anything", () => {
        // arrange
        const saveItems = repository.useRpg().useSaveItems(createdAt, updatedAt);
        const saveItemSockets = repository.useRpg().useSaveItemSockets(createdAt, updatedAt);

        // act
        const planned = workspace
            .in(ItemBlueprint)
            .select({ sockets: true })
            .prepareSave(newItem("Windforce", [newSocket(1), newSocket(2)]));

        // assert
        expect(saveItems).not.toHaveBeenCalled();
        expect(saveItemSockets).not.toHaveBeenCalled();
        expect(describeChanges(planned.getChanges())).toEqual([
            ["create", "item", "", "pending"],
            ["create", "ItemSocketBlueprint", "sockets", "pending"],
            ["create", "ItemSocketBlueprint", "sockets", "pending"],
        ]);
        expect(planned.getChanges()[0].getNext()?.name).toEqual("Windforce");
        expect(planned.getChanges()[0].getPrevious()).toBeUndefined();
    });

    it("lists nothing if next & previous are equal", async () => {
        // arrange
        repository.useRpg().useSaveItems(createdAt, updatedAt);
        const saved = await workspace.in(ItemBlueprint).save(newItem("Windforce"));

        // act
        const planned = workspace.in(ItemBlueprint).prepareSave(saved.getNext(), saved.getPrevious());

        // assert
        expect(planned.getChanges()).toEqual([]);
        expect((await planned.execute()).getNext()).toEqual(saved.getNext());
    });

    it("getChanges$() and getNext$() emit the progress while executing", async () => {
        // arrange
        repository.useRpg().useSaveItems(createdAt, updatedAt);
        repository.useRpg().useSaveItemSockets(createdAt, updatedAt);
        const planned = workspace
            .in(ItemBlueprint)
            .select({ sockets: true })
            .prepareSave(newItem("Windforce", [newSocket(1)]));
        const emittedStatuses: string[][] = [];
        const emittedItemIds: number[] = [];
        let completed = false;
        planned.getChanges$().subscribe({
            next: changes => emittedStatuses.push(changes.map(change => change.getStatus())),
            complete: () => (completed = true),
        });
        planned.getNext$().subscribe(item => emittedItemIds.push(item.id));

        // act
        const result = await planned.execute();

        // assert
        expect(emittedStatuses).toContainEqual(["pending", "pending"]);
        expect(emittedStatuses).toContainEqual(["running", "pending"]);
        expect(emittedStatuses).toContainEqual(["succeeded", "running"]);
        expect(emittedStatuses.at(-1)).toEqual(["succeeded", "succeeded"]);
        expect(completed).toBe(true);
        expect(emittedItemIds[0]).toBeLessThan(0);
        expect(emittedItemIds.at(-1)).toEqual(result.getNext().id);
        expect(describeChanges(result.getChanges())).toEqual([
            ["create", "item", "", "succeeded"],
            ["create", "ItemSocketBlueprint", "sockets", "succeeded"],
        ]);
    });

    it("the result shows failed and blocked changes, incl. the path of the failing property", async () => {
        // arrange
        services.for(ItemBlueprint).addCreateMutator({
            create: ({ entities, context }) => {
                for (const item of entities) {
                    context.fail(item.attributes[0], "value out of range", { path: "values.0" });
                }

                return [];
            },
        });
        repository.useRpg().useSaveItemSockets(createdAt, updatedAt);
        const item: Item = {
            ...newItem("Windforce", [newSocket(1)]),
            attributes: [{ ...facade.constructDefault(ItemAttributeBlueprint), typeId: 1, values: [999] }],
        };

        // act
        const result = await workspace.in(ItemBlueprint).select({ sockets: true }).save(item);

        // assert
        const [itemChange] = result.getChanges();
        expect(itemChange.getStatus()).toEqual("failed");
        expect(itemChange.getError()?.message).toEqual("value out of range");
        expect(itemChange.getErrorPath()).toEqual("attributes.0.values.0");
        expect(describeChanges(result.getChanges())).toContainEqual([
            "create",
            "ItemSocketBlueprint",
            "sockets",
            "blocked",
        ]);
    });

    it("a planned mutation can only be executed once", async () => {
        // arrange
        repository.useRpg().useSaveItems(createdAt, updatedAt);
        const planned = workspace.in(ItemBlueprint).prepareSave(newItem("Windforce"));
        await planned.execute();

        // act & assert
        await expect(planned.execute()).rejects.toThrow("can only be executed once");
    });

    it("prepare*() throws if a change can not be handled by any mutator", () => {
        expect(() => workspace.in(ItemBlueprint).prepareSave(newItem("Windforce"))).toThrow(
            "not all mutations have been accepted",
        );
    });
});
