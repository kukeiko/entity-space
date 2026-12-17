import { EntityServiceContainer, EntityWorkspace } from "@entity-space/execution";
import { Injectable } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { provideEntitySpace } from "./provide-entity-space.fn";

// relies on emitted decorator metadata to resolve the constructor parameter (no @Inject())
@Injectable()
class WorkspaceConsumer {
    constructor(workspace: EntityWorkspace) {
        this.#workspace = workspace;
    }

    readonly #workspace: EntityWorkspace;

    getWorkspace(): EntityWorkspace {
        return this.#workspace;
    }
}

describe(provideEntitySpace, () => {
    it("provides an EntityWorkspace that can be injected via constructor type", async () => {
        // arrange
        const module = await Test.createTestingModule({
            providers: [...provideEntitySpace(), WorkspaceConsumer],
        }).compile();

        // act
        const consumer = module.get(WorkspaceConsumer);

        // assert
        expect(consumer.getWorkspace()).toBeInstanceOf(EntityWorkspace);
        expect(module.get(EntityServiceContainer)).toBeInstanceOf(EntityServiceContainer);
    });
});
