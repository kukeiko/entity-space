import { HttpClient } from "@angular/common/http";
import { EnvironmentProviders, inject, InjectionToken, provideAppInitializer } from "@angular/core";
import { EntityServiceContainer } from "@entity-space/execution";
import { Product, ProductBlueprint } from "./product.model";

export const PRODUCTS_API_URL = new InjectionToken<string>("PRODUCTS_API_URL", {
    factory: () => "http://localhost:3000/products",
});

/**
 * Registers an entity source that loads products from the demo-nestjs app.
 */
export function provideProducts(): EnvironmentProviders {
    return provideAppInitializer(() => {
        const services = inject(EntityServiceContainer);
        const http = inject(HttpClient);
        const url = inject(PRODUCTS_API_URL);

        services.for(ProductBlueprint).addSource({ load: () => http.get<Product[]>(url) });
    });
}
