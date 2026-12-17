import { provideHttpClient, withFetch } from "@angular/common/http";
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from "@angular/core";
import { provideRouter } from "@angular/router";
import { provideEntitySpace } from "@entity-space/angular";
import { routes } from "./app.routes";
import { provideProducts } from "./products/provide-products.fn";

export const appConfig: ApplicationConfig = {
    providers: [
        provideBrowserGlobalErrorListeners(),
        provideRouter(routes),
        provideHttpClient(withFetch()),
        provideEntitySpace(),
        provideProducts(),
    ],
};
