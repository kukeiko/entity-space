import { ArtistBlueprint, Item, ItemBlueprint, ItemSocket, ItemSocketBlueprint } from "@entity-space/elements/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EntityServiceContainer } from "../../components/entity-service-container";
import { EntityWorkspace } from "../../components/entity-workspace";
import { EntityChangeSnapshot } from "../../mutation/structures/entity-change-snapshot";
import { DeleteEntityFn, MutateEntityFn } from "../../mutation/types/mutate-entity-fn.type";
import { TestFacade, TestRepository } from "../../testing";

describe("sync() & delete() partial success", () => {
    let facade: TestFacade;
    let services: EntityServiceContainer;
    let workspace: EntityWorkspace;
    /** names of items / Ids of sockets the mutators refuse to persist */
    let failing: Set<string | number>;

    const item = (id: number, name: string, sockets?: ItemSocket[]): Item => ({
        ...facade.constructDefault(ItemBlueprint),
        id,
        name,
        typeId: 2,
        ...(sockets ? { sockets } : {}),
    });

    const socket = (id: number, itemId: number): ItemSocket => ({
        ...facade.constructDefault(ItemSocketBlueprint),
        id,
        assignId: id,
        itemId,
        socketedItemId: 12,
    });

    const describeChanges = (changes: readonly EntityChangeSnapshot[]) =>
        changes.map(change => [change.getType(), change.getSchema().getName(), change.getPath(), change.getStatus()]);

    const useUpdateOneItem = () => {
        const update = vi.fn(({ entity }: Parameters<MutateEntityFn<ItemBlueprint>>[0]) => {
            if (failing.has(entity.name)) {
                throw new Error(`could not update ${entity.name}`);
            }

            return structuredClone(entity);
        });

        services.for(ItemBlueprint).addUpdateOneMutator({ update });
        return update;
    };

    const useDeleteOneItem = () => {
        const del = vi.fn(({ entity }: Parameters<DeleteEntityFn<ItemBlueprint>>[0]) => {
            if (failing.has(entity.name)) {
                throw new Error(`could not delete ${entity.name}`);
            }
        });

        services.for(ItemBlueprint).addDeleteOneMutator({ delete: del });
        return del;
    };

    const useDeleteOneSocket = () => {
        const del = vi.fn(({ entity }: Parameters<DeleteEntityFn<ItemSocketBlueprint>>[0]) => {
            if (failing.has(entity.id)) {
                throw new Error(`could not delete socket ${entity.id}`);
            }
        });

        services.for(ItemSocketBlueprint).addDeleteOneMutator({ delete: del });
        return del;
    };

    beforeEach(() => {
        facade = new TestFacade();
        services = facade.getServices();
        workspace = facade.getWorkspace();
        failing = new Set();
    });

    it("sync(): a failed root delete keeps the root in previous while updates of other roots are persisted", async () => {
        // arrange
        const update = useUpdateOneItem();
        const del = useDeleteOneItem();
        failing.add("Buriza");
        const previous = [item(1, "Windforce"), item(2, "Buriza")];
        const next = [item(1, "Windforce (renamed)")];

        // act
        const result = await workspace.in(ItemBlueprint).sync(next, previous);

        // assert
        expect(update).toHaveBeenCalledTimes(1);
        expect(del).toHaveBeenCalledTimes(1);
        expect(result.getErrors().map(error => error.message)).toEqual(["could not delete Buriza"]);
        expect(result.getNext().map(entity => entity.name)).toEqual(["Windforce (renamed)"]);
        expect(result.getPrevious().map(entity => entity.name)).toEqual(["Windforce (renamed)", "Buriza"]);

        // act (retry)
        failing.clear();
        update.mockClear();
        del.mockClear();
        const retried = await workspace.in(ItemBlueprint).sync(result.getNext(), result.getPrevious());

        // assert (retry)
        expect(update).not.toHaveBeenCalled();
        expect(del).toHaveBeenCalledTimes(1);
        expect(del.mock.calls[0][0].entity.name).toEqual("Buriza");
        expect(retried.getPrevious()).toEqual(retried.getNext());
    });

    it("save() never deletes roots missing in next", async () => {
        // arrange
        const update = useUpdateOneItem();
        const del = useDeleteOneItem();

        // act
        const result = await workspace
            .in(ItemBlueprint)
            .save([item(1, "Windforce (renamed)")], [item(1, "Windforce"), item(2, "Buriza")]);

        // assert
        expect(update).toHaveBeenCalledTimes(1);
        expect(del).not.toHaveBeenCalled();
        expect(result.getNext().map(entity => entity.name)).toEqual(["Windforce (renamed)"]);
        expect(result.getPrevious().map(entity => entity.name)).toEqual(["Windforce (renamed)", "Buriza"]);
    });

    it("delete(): a failed delete of a child blocks the delete of its parent", async () => {
        // arrange
        const deleteItem = useDeleteOneItem();
        const deleteSocket = useDeleteOneSocket();
        failing.add(11);
        const windforce = item(1, "Windforce", [socket(10, 1), socket(11, 1)]);

        // act
        const result = await workspace.in(ItemBlueprint).select({ sockets: true }).delete(windforce);

        // assert
        expect(deleteSocket).toHaveBeenCalledTimes(2);
        expect(deleteItem).not.toHaveBeenCalled();
        expect(describeChanges(result.getChanges())).toEqual([
            ["delete", "item", "", "blocked"],
            ["delete", "ItemSocketBlueprint", "sockets", "succeeded"],
            ["delete", "ItemSocketBlueprint", "sockets", "failed"],
        ]);
        expect(result.getNext()).toBeUndefined();
        expect(result.getPrevious()?.id).toEqual(1);
        expect(result.getPrevious()?.sockets?.map(entity => entity.id)).toEqual([11]);

        // act (retry)
        failing.clear();
        deleteSocket.mockClear();
        const retried = await workspace
            .in(ItemBlueprint)
            .select({ sockets: true })
            .sync([], result.getPrevious() === undefined ? [] : [result.getPrevious()!]);

        // assert (retry)
        expect(deleteSocket).toHaveBeenCalledTimes(1);
        expect(deleteSocket.mock.calls[0][0].entity.id).toEqual(11);
        expect(deleteItem).toHaveBeenCalledTimes(1);
        expect(retried.getPrevious()).toEqual([]);
    });

    it("delete() of a single entity returns undefined next & previous on success", async () => {
        // arrange
        useDeleteOneItem();

        // act
        const result = await workspace.in(ItemBlueprint).delete(item(1, "Windforce"));

        // assert
        expect(result.hasErrors()).toBe(false);
        expect(result.getNext()).toBeUndefined();
        expect(result.getPrevious()).toBeUndefined();
    });

    it("delete() of a single entity returns it as previous on failure", async () => {
        // arrange
        useDeleteOneItem();
        failing.add("Windforce");

        // act
        const result = await workspace.in(ItemBlueprint).delete(item(1, "Windforce"));

        // assert
        expect(result.hasErrors()).toBe(true);
        expect(result.getNext()).toBeUndefined();
        expect(result.getPrevious()).toEqual(item(1, "Windforce"));
    });

    it("a batch delete mutator can fail single entities via context.fail()", async () => {
        // arrange
        services.for(ItemBlueprint).addDeleteMutator({
            delete: ({ entities, context }) => {
                for (const entity of entities) {
                    if (entity.name === "Buriza") {
                        context.fail(entity, "still in use");
                    }
                }
            },
        });

        // act
        const result = await workspace.in(ItemBlueprint).delete([item(1, "Windforce"), item(2, "Buriza")]);

        // assert
        expect(result.getChanges().map(change => change.getStatus())).toEqual(["succeeded", "failed"]);
        expect(result.getPrevious().map(entity => entity.name)).toEqual(["Buriza"]);
    });

    it("stopOnFailure() blocks unrelated changes of later mutators", async () => {
        // arrange (the delete mutator is registered first, so it runs first)
        const del = useDeleteOneItem();
        const update = useUpdateOneItem();
        failing.add("Buriza");

        // act
        const result = await workspace
            .in(ItemBlueprint)
            .stopOnFailure()
            .sync([item(1, "Windforce (renamed)")], [item(1, "Windforce"), item(2, "Buriza")]);

        // assert
        expect(del).toHaveBeenCalledTimes(1);
        expect(update).not.toHaveBeenCalled();
        expect(describeChanges(result.getChanges())).toEqual([
            ["delete", "item", "", "failed"],
            ["update", "item", "", "blocked"],
        ]);
        expect(result.getPrevious().map(entity => entity.name)).toEqual(["Windforce", "Buriza"]);
    });

    it("without stopOnFailure() unrelated changes of later mutators are still made", async () => {
        // arrange (the delete mutator is registered first, so it runs first)
        useDeleteOneItem();
        const update = useUpdateOneItem();
        failing.add("Buriza");

        // act
        const result = await workspace
            .in(ItemBlueprint)
            .sync([item(1, "Windforce (renamed)")], [item(1, "Windforce"), item(2, "Buriza")]);

        // assert
        expect(update).toHaveBeenCalledTimes(1);
        expect(describeChanges(result.getChanges())).toEqual([
            ["delete", "item", "", "failed"],
            ["update", "item", "", "succeeded"],
        ]);
    });
});

describe("reviewing a sync() / delete() before executing it", () => {
    let facade: TestFacade;
    let services: EntityServiceContainer;
    let workspace: EntityWorkspace;

    const item = (id: number, name: string, sockets?: ItemSocket[]): Item => ({
        ...facade.constructDefault(ItemBlueprint),
        id,
        name,
        typeId: 2,
        ...(sockets ? { sockets } : {}),
    });

    const socket = (id: number, itemId: number): ItemSocket => ({
        ...facade.constructDefault(ItemSocketBlueprint),
        id,
        assignId: id,
        itemId,
        socketedItemId: 12,
    });

    const describeChanges = (changes: readonly EntityChangeSnapshot[]) =>
        changes.map(change => [change.getType(), change.getSchema().getName(), change.getPath(), change.getStatus()]);

    beforeEach(() => {
        facade = new TestFacade();
        services = facade.getServices();
        workspace = facade.getWorkspace();
    });

    it("prepareDelete() lists the root and its inbound related entities without dispatching anything", () => {
        // arrange
        const deleteItems = vi.fn();
        const deleteSockets = vi.fn();
        services.for(ItemBlueprint).addDeleteMutator({ delete: deleteItems });
        services.for(ItemSocketBlueprint).addDeleteMutator({ delete: deleteSockets });
        const windforce = item(1, "Windforce", [socket(10, 1)]);

        // act
        const planned = workspace.in(ItemBlueprint).select({ sockets: true }).prepareDelete(windforce);

        // assert
        expect(deleteItems).not.toHaveBeenCalled();
        expect(deleteSockets).not.toHaveBeenCalled();
        expect(describeChanges(planned.getChanges())).toEqual([
            ["delete", "item", "", "pending"],
            ["delete", "ItemSocketBlueprint", "sockets", "pending"],
        ]);
        expect(planned.getChanges()[0].getNext()).toBeUndefined();
        expect(planned.getChanges()[0].getPrevious()?.name).toEqual("Windforce");
        expect(planned.getNext()).toBeUndefined();
        expect(planned.getPrevious()?.name).toEqual("Windforce");
    });

    it("prepareSync() lists creates, updates and deletes of roots", () => {
        // arrange
        services.for(ItemBlueprint).addSaveMutator({ save: ({ entities }) => entities });
        services.for(ItemBlueprint).addDeleteMutator({ delete: () => {} });
        const created: Item = { ...facade.constructDefault(ItemBlueprint), name: "Shako", typeId: 2 };

        // act
        const planned = workspace
            .in(ItemBlueprint)
            .prepareSync(
                [item(1, "Windforce (renamed)"), item(2, "Buriza"), created],
                [item(1, "Windforce"), item(2, "Buriza"), item(3, "Stormshield")],
            );

        // assert
        expect(
            planned.getChanges().map(change => [change.getType(), (change.getNext() ?? change.getPrevious())?.name]),
        ).toEqual([
            ["delete", "Stormshield"],
            ["update", "Windforce (renamed)"],
            ["create", "Shako"],
        ]);
        expect(planned.getChanges()[1].getPrevious()?.name).toEqual("Windforce");
    });

    it("getPrevious$() emits the persisted state while executing and completes afterwards", async () => {
        // arrange
        services.for(ItemBlueprint).addCreateOneMutator({ create: ({ entity }) => ({ ...entity, id: 1 }) });
        const planned = workspace
            .in(ItemBlueprint)
            .prepareSave({ ...facade.constructDefault(ItemBlueprint), name: "Windforce", typeId: 2 });
        const emitted: (Item | undefined)[] = [];
        let completed = false;
        planned.getPrevious$().subscribe({ next: value => emitted.push(value), complete: () => (completed = true) });

        // act
        const result = await planned.execute();

        // assert
        expect(emitted[0]).toBeUndefined();
        expect(emitted.at(-1)).toEqual(result.getPrevious());
        expect(result.getPrevious().id).toEqual(1);
        expect(completed).toBe(true);
    });

    it("executing a mutation without changes calls no mutator and completes the observables", async () => {
        // arrange
        const update = vi.fn();
        services.for(ItemBlueprint).addUpdateOneMutator({ update });
        const planned = workspace.in(ItemBlueprint).prepareSave(item(1, "Windforce"), item(1, "Windforce"));
        let completed = false;
        planned.getChanges$().subscribe({ complete: () => (completed = true) });

        // act
        const result = await planned.execute();

        // assert
        expect(update).not.toHaveBeenCalled();
        expect(completed).toBe(true);
        expect(result.getNext()).toEqual(item(1, "Windforce"));
        expect(result.getPrevious()).toEqual(item(1, "Windforce"));
    });
});

describe("caching after partial success", () => {
    let facade: TestFacade;
    let repository: TestRepository;
    let workspace: EntityWorkspace;

    beforeEach(() => {
        facade = new TestFacade();
        repository = facade.getTestRepository();
        workspace = facade.getWorkspace();
    });

    it("a failed update keeps the previous version cached, a successful one caches the new version", async () => {
        // arrange
        const sunnexo = facade.construct(ArtistBlueprint, { name: "Sunnexo", id: 2, namespace: "dev" });
        const metallica = facade.construct(ArtistBlueprint, { name: "Metallica", id: 3, namespace: "dev" });
        facade
            .getServices()
            .for(ArtistBlueprint)
            .addUpdateOneMutator({
                update: ({ entity }) => {
                    if (entity.id === 3) {
                        throw new Error("could not update");
                    }

                    return entity;
                },
            });
        const loadArtistByIdAndNamespace = repository.useMusic().useLoadArtistsByIdAndNamespace();

        // act
        const result = await workspace
            .in(ArtistBlueprint)
            .cache(true)
            .save(
                [
                    { ...sunnexo, name: "Sunnexo (renamed)" },
                    { ...metallica, name: "Metallica (renamed)" },
                ],
                [sunnexo, metallica],
            );
        const updated = await workspace.from(ArtistBlueprint).where({ id: 2, namespace: "dev" }).cache(true).getOne();
        const failed = await workspace.from(ArtistBlueprint).where({ id: 3, namespace: "dev" }).cache(true).getOne();

        // assert
        expect(result.hasErrors()).toBe(true);
        expect(loadArtistByIdAndNamespace).not.toHaveBeenCalled();
        expect(updated.name).toEqual("Sunnexo (renamed)");
        expect(failed.name).toEqual("Metallica");
    });
});
