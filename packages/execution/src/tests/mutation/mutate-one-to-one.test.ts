import { Product, ProductBlueprint, WashingMachine, WashingMachineBlueprint } from "@entity-space/elements/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { EntityWorkspace } from "../../components/entity-workspace";
import { MutateEntityFn } from "../../mutation/types/mutate-entity-fn.type";
import { TestFacade, TestRepository } from "../../testing";

describe("mutate one-to-one", () => {
    let facade: TestFacade;
    let repository: TestRepository;
    let workspace: EntityWorkspace;

    beforeEach(() => {
        facade = new TestFacade();
        repository = facade.getTestRepository();
        workspace = facade.getWorkspace();
    });

    it("save() can create one-to-one relations: washingMachine.product", async () => {
        // arrange
        const washingMachine: WashingMachine = {
            id: 0,
            maxLoadKg: 64,
            product: {
                id: 0,
                name: "HydroSpin 2000",
                price: 699,
            },
        };

        const expected: WashingMachine = {
            id: 1,
            maxLoadKg: 64,
            product: {
                id: 1,
                name: "HydroSpin 2000",
                price: 699,
            },
        };

        const createProduct = repository.useShopping().useCreateProduct();
        const createWashingMachine = repository.useShopping().useCreateWashingMachine();

        // act
        const result = await workspace.in(WashingMachineBlueprint).select({ product: true }).save(washingMachine);
        const actual = result.getNext();

        // assert
        expect(actual).toEqual(expected);
        expect(createProduct).toHaveBeenCalledTimes(1);
        expect(createWashingMachine).toHaveBeenCalledTimes(1);
        expect(createProduct).toHaveBeenCalledBefore(createWashingMachine);
        expect(createProduct).toHaveBeenCalledWith<Parameters<MutateEntityFn<ProductBlueprint>>>({
            selection: {},
            entity: { name: "HydroSpin 2000", price: 699, id: expect.anything() },
            context: expect.anything(),
        });
        expect(createWashingMachine).toHaveBeenCalledWith<Parameters<MutateEntityFn<WashingMachineBlueprint>>>({
            selection: {},
            entity: { id: 1, maxLoadKg: 64 },
            context: expect.anything(),
        });
    });

    it("save() can create one-to-one relations: product.washingMachine", async () => {
        // arrange
        const product: Product = {
            id: 0,
            name: "HydroSpin 2000",
            price: 699,
            washingMachine: {
                id: 0,
                maxLoadKg: 64,
            },
        };

        const expected: Product = {
            id: 1,
            name: "HydroSpin 2000",
            price: 699,
            washingMachine: {
                id: 1,
                maxLoadKg: 64,
            },
        };

        const createProduct = repository.useShopping().useCreateProduct();
        const createWashingMachine = repository.useShopping().useCreateWashingMachine();

        // act
        const result = await workspace.in(ProductBlueprint).select({ washingMachine: true }).save(product);
        const actual = result.getNext();

        // assert
        expect(actual).toEqual(expected);
        expect(createProduct).toHaveBeenCalledBefore(createWashingMachine);
        expect(createProduct).toHaveBeenCalledTimes(1);
        expect(createWashingMachine).toHaveBeenCalledTimes(1);
        expect(createProduct).toHaveBeenCalledWith<Parameters<MutateEntityFn<ProductBlueprint>>>({
            selection: {},
            entity: { name: "HydroSpin 2000", price: 699, id: expect.anything() },
            context: expect.anything(),
        });
        expect(createWashingMachine).toHaveBeenCalledWith<Parameters<MutateEntityFn<WashingMachineBlueprint>>>({
            selection: {},
            entity: { id: 1, maxLoadKg: 64 },
            context: expect.anything(),
        });
    });
});
