import { EntityBlueprint, EntitySchema } from "@entity-space/elements";
import { Class } from "@entity-space/utils";
import { EntityServiceContainer } from "../components/entity-service-container";
import { EntityWorkspace } from "../components/entity-workspace";
import { TestRepository } from "./test-repository";

export class TestFacade {
    constructor() {}

    readonly #services = new EntityServiceContainer();
    readonly #workspace = new EntityWorkspace(this.#services);
    readonly #repository = new TestRepository(this.#services);

    getServices(): EntityServiceContainer {
        return this.#services;
    }

    getWorkspace(): EntityWorkspace {
        return this.#workspace;
    }

    getTestRepository(): TestRepository {
        return this.#repository;
    }

    enableConsoleTracing(flag?: boolean): this {
        this.#services.getTracing().enableConsole(flag);
        return this;
    }

    // [todo] ❌ use this method in all tests where we currently call "face.getServices().getCatalog().getSchemaByBlueprint(...)"
    getSchemaByBlueprint(blueprint: Class | Class[]): EntitySchema {
        return this.#services.getCatalog().getSchemaByBlueprint(blueprint);
    }

    construct<B extends Class | Class[]>(
        blueprint: B,
        patch?: Partial<EntityBlueprint.Type<B>>,
    ): EntityBlueprint.Type<B> {
        return this.#workspace.from(blueprint).construct(patch);
    }

    /**
     * @deprecated use {@link construct} instead
     */
    constructDefault<B extends Class | Class[]>(blueprint: B): EntityBlueprint.Type<B> {
        return this.#workspace.from(blueprint).constructDefault();
    }
}
