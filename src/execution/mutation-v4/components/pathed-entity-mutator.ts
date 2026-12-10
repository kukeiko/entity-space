import { Path } from "@entity-space/utils";
import { AcceptedEntityMutation } from "../structures/accepted-entity-mutation";
import { EntityChangeType } from "../structures/entity-change";
import { EntityChangeGraph } from "../structures/entity-change-graph";
import { EntityMutator, EntityMutatorType } from "./entity-mutator";

export class PathedEntityMutator implements EntityMutator {
    constructor(path: Path, mutator: EntityMutator) {
        this.#path = path;
        this.#mutator = mutator;
    }

    readonly #path: Path;
    readonly #mutator: EntityMutator;

    getType(): EntityMutatorType {
        return this.#mutator.getType();
    }

    getSupportedChangeTypes(): EntityChangeType[] {
        return this.#mutator.getSupportedChangeTypes();
    }

    accept(changeGraph: EntityChangeGraph, acceptor?: EntityMutator): AcceptedEntityMutation | undefined {
        return this.#mutator.accept(changeGraph.readPath(this.#path), acceptor ?? this);
    }
}
