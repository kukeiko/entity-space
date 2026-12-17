import { provideEntitySpace } from "@entity-space/nestjs";
import { Test } from "@nestjs/testing";
import { ProductRepository } from "./product-repository";
import { ProductsController } from "./products.controller";

describe(ProductsController, () => {
    it("returns the products loaded through the entity workspace", async () => {
        // arrange
        const module = await Test.createTestingModule({
            controllers: [ProductsController],
            providers: [...provideEntitySpace(), ProductRepository],
        }).compile();
        await module.init();
        const controller = module.get(ProductsController);
        const expected = module.get(ProductRepository).getProducts();

        // act
        const actual = await controller.getProducts();

        // assert
        expect(actual).toEqual(expected);
    });
});
