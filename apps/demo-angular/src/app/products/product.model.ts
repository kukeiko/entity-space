import { EntityBlueprint } from "@entity-space/elements";

const { register, id, string, number } = EntityBlueprint;

export class ProductBlueprint {
    id = id();
    name = string();
    price = number();
}

register(ProductBlueprint, { name: "product" });

export type Product = EntityBlueprint.Type<ProductBlueprint>;
