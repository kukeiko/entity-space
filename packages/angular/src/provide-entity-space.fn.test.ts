import { TestBed } from "@angular/core/testing";
import { EntityServiceContainer, EntityWorkspace } from "@entity-space/execution";
import { describe, expect, it } from "vitest";
import { provideEntitySpace } from "./provide-entity-space.fn";

describe(provideEntitySpace, () => {
    it("provides an EntityWorkspace that uses the provided EntityServiceContainer", () => {
        TestBed.configureTestingModule({ providers: [provideEntitySpace()] });

        const workspace = TestBed.inject(EntityWorkspace);
        const services = TestBed.inject(EntityServiceContainer);

        expect(workspace).toBeInstanceOf(EntityWorkspace);
        expect(services).toBeInstanceOf(EntityServiceContainer);
    });
});
