import {
    Item,
    ItemAttribute,
    ItemAttributeBlueprint,
    ItemAttributeType,
    ItemAttributeTypeBlueprint,
    ItemBlueprint,
    ItemSocket,
    ItemSocketBlueprint,
    ItemType,
    ItemTypeBlueprint,
} from "@entity-space/elements/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { EntityWorkspace } from "../../entity-workspace";
import { DeleteEntitiesFn } from "../../mutation/entity-mutation-function.type";
import { TestFacade, TestRepository } from "../../testing";

describe("delete()", () => {
    let facade: TestFacade;
    let repository: TestRepository;
    let workspace: EntityWorkspace;

    const createdAt = new Date().toISOString();
    const updatedAt = new Date(Date.now() + 1000).toISOString();

    const item = (name: string, patch: Partial<Item> = {}) =>
        facade.construct(ItemBlueprint, { assignId: patch.id ?? 0, name, createdAt, updatedAt, ...patch });

    const itemType = (name: string, patch: Partial<ItemType> = {}) =>
        facade.construct(ItemTypeBlueprint, { assignId: patch.id ?? 0, name, ...patch });

    const attribute = (patch: Partial<ItemAttribute> = {}) => facade.construct(ItemAttributeBlueprint, { ...patch });

    const attributeType = (name: string, patch: Partial<ItemAttributeType> = {}) =>
        facade.construct(ItemAttributeTypeBlueprint, { assignId: patch.id ?? 0, name, createdAt, updatedAt, ...patch });

    const socket = (patch: Partial<ItemSocket> = {}) =>
        facade.construct(ItemSocketBlueprint, { assignId: patch.id ?? 0, createdAt, updatedAt, ...patch });

    beforeEach(() => {
        facade = new TestFacade();
        repository = facade.getTestRepository();
        workspace = facade.getWorkspace();
    });

    it("should only delete inbound relations", async () => {
        // arrange
        const windforce: Item = item("Windforce", {
            id: 1,
            typeId: 7,
            // will not be deleted as it is an outbound relation
            type: itemType("Hydra Bow", { id: 7 }),
            attributes: [
                attribute({
                    typeId: 10,
                    values: [40],
                    // will not be deleted as it is an outbound relation
                    type: attributeType("Increased Attack Speed", { id: 10 }),
                    // [todo] ❌ need an inbound relation on this entity to test crossing an embedded relation
                }),
            ],
            // both sockets will be deleted as they are inbound relations
            sockets: [
                socket({
                    id: 2,
                    // will not be deleted as it is an outbound relation
                    socketedItem: item("Shael Rune", {
                        id: 2,
                        sockets: [
                            // will not be deleted as its parent is an outbound relation
                            socket({ id: 4 }),
                        ],
                    }),
                }),
                socket({
                    id: 3,
                    // will not be deleted as it is an outbound relation
                    socketedItem: item("Shael Rune", {
                        id: 3,
                        sockets: [
                            // will not be deleted as its parent is an outbound relation
                            socket({ id: 5 }),
                        ],
                    }),
                }),
            ],
        });

        const deleteItems = repository.useRpg().useDeleteItems();
        const deleteItemTypes = repository.useRpg().useDeleteItemTypes();
        const deleteItemSockets = repository.useRpg().useDeleteItemSockets();
        const deleteItemAttributeTypes = repository.useRpg().useDeleteItemAttributeTypes();
        const input = structuredClone(windforce);

        // act
        const [next] = await workspace
            .in(ItemBlueprint)
            .select({ type: true, sockets: { socketedItem: { sockets: true } }, attributes: { type: true } })
            .delete(windforce);

        // assert
        expect(next).toBeUndefined();
        expect(windforce).toEqual(input);

        expect(deleteItemSockets).toHaveBeenCalledTimes(1);
        expect(deleteItemSockets).toHaveBeenCalledBefore(deleteItems);
        expect(deleteItemSockets).toHaveBeenCalledWith<Parameters<DeleteEntitiesFn<ItemSocketBlueprint>>>({
            entities: [socket({ id: 2 }), socket({ id: 3 })],
            selection: {},
            context: expect.anything(),
        });

        expect(deleteItems).toHaveBeenCalledTimes(1);
        expect(deleteItems).toHaveBeenCalledWith<Parameters<DeleteEntitiesFn<ItemBlueprint>>>({
            entities: [item("Windforce", { id: 1, typeId: 7, attributes: [attribute({ typeId: 10, values: [40] })] })],
            selection: {},
            context: expect.anything(),
        });

        expect(deleteItemTypes).not.toHaveBeenCalled();
        expect(deleteItemAttributeTypes).not.toHaveBeenCalled();
    });
});
