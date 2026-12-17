import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { ApplicationInitStatus } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideEntitySpace } from "@entity-space/angular";
import { App } from "./app";
import { Product } from "./products/product.model";
import { PRODUCTS_API_URL, provideProducts } from "./products/provide-products.fn";

describe("App", () => {
    beforeEach(async () => {
        TestBed.configureTestingModule({
            imports: [App],
            providers: [provideHttpClient(), provideHttpClientTesting(), provideEntitySpace(), provideProducts()],
        });
        await TestBed.inject(ApplicationInitStatus).donePromise;
    });

    it("renders the products loaded from the API", async () => {
        // arrange
        const products: Product[] = [{ id: 1, name: "Keyboard", price: 49 }];
        const fixture = TestBed.createComponent(App);
        const http = TestBed.inject(HttpTestingController);

        // act
        fixture.detectChanges();
        await new Promise(resolve => setTimeout(resolve));
        http.expectOne(TestBed.inject(PRODUCTS_API_URL)).flush(products);

        // assert
        const compiled = fixture.nativeElement as HTMLElement;
        // the workspace resolves the query asynchronously, which whenStable() does not track
        await vi.waitFor(() => {
            fixture.detectChanges();
            expect(compiled.querySelectorAll("li").length).toBe(1);
        });
        expect(compiled.querySelector("li")?.textContent).toContain("Keyboard");
    });
});
