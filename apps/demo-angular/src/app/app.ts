import { CurrencyPipe } from "@angular/common";
import { Component, inject } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { EntityWorkspace } from "@entity-space/execution";
import { ProductBlueprint } from "./products/product.model";

@Component({
    selector: "app-root",
    imports: [CurrencyPipe],
    templateUrl: "./app.html",
    styleUrl: "./app.css",
})
export class App {
    readonly #workspace = inject(EntityWorkspace);
    protected readonly products = toSignal(this.#workspace.from(ProductBlueprint).get$());
}
