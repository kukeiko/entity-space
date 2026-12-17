import { EntityWorkspace } from "@entity-space/execution";
import { Controller, Get } from "@nestjs/common";
import { Product, ProductBlueprint } from "./product.model";

@Controller("products")
export class ProductsController {
    constructor(workspace: EntityWorkspace) {
        this.#workspace = workspace;
    }

    readonly #workspace: EntityWorkspace;

    @Get()
    getProducts(): Promise<Product[]> {
        return this.#workspace.from(ProductBlueprint).get();
    }
}
