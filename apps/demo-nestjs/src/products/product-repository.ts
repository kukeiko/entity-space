import { EntityServiceContainer } from "@entity-space/execution";
import { Injectable, OnModuleInit } from "@nestjs/common";
import { Product, ProductBlueprint } from "./product.model";

/**
 * In-memory stand-in for a database. Registers itself as the entity source for products.
 */
@Injectable()
export class ProductRepository implements OnModuleInit {
    constructor(services: EntityServiceContainer) {
        this.#services = services;
    }

    readonly #services: EntityServiceContainer;
    readonly #products: readonly Product[] = [
        { id: 1, name: "Keyboard", price: 49 },
        { id: 2, name: "Mouse", price: 19 },
        { id: 3, name: "Monitor", price: 199 },
    ];

    onModuleInit(): void {
        this.#services.for(ProductBlueprint).addSource({ load: () => this.getProducts() });
    }

    getProducts(): Product[] {
        return this.#products.map(product => ({ ...product }));
    }
}
