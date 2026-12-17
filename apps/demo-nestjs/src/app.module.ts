import { provideEntitySpace } from "@entity-space/nestjs";
import { Module } from "@nestjs/common";
import { ProductRepository } from "./products/product-repository";
import { ProductsController } from "./products/products.controller";

@Module({
    controllers: [ProductsController],
    providers: [...provideEntitySpace(), ProductRepository],
})
export class AppModule {}
