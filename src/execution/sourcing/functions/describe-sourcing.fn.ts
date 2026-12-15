import {
    criterionShapeToSelection,
    EntityQueryShape,
    EntitySelection,
    mergeSelections,
    packEntitySelection,
    subtractSelection,
} from "@entity-space/elements";
import { isNot } from "@entity-space/utils";
import { isEqual } from "lodash";
import { EntityServiceContainer, EntityServices } from "../../components/entity-service-container";
import { EntitySource } from "../components/entity-source";
import { AcceptedEntitySourcing } from "../structures/accepted-entity-sourcing";
import { DescribedEntitySourcing } from "../structures/described-entity-sourcing";
import { expandSourcedSelection } from "./expand-source-selection.fn";

function getBestAcceptedSourcing(
    sources: readonly EntitySource[],
    queryShape: EntityQueryShape,
): AcceptedEntitySourcing | undefined {
    const accepted = sources
        .map(source => source.accept(queryShape))
        .filter(isNot(false))
        .map((acceptedSourcing, index) => [acceptedSourcing, index] as const)
        .sort(([a, indexA], [b, indexB]) => {
            const pageShapeA = a.getReshapedShape().getReshaped().getPageShape();
            const pageShapeB = b.getReshapedShape().getReshaped().getPageShape();

            if (pageShapeA !== undefined && pageShapeB === undefined) {
                return -1;
            } else if (pageShapeA === undefined && pageShapeB !== undefined) {
                return 1;
            }

            const uniqueCountDiff =
                b.getReshapedShape().getCriteriaUniqueCount() - a.getReshapedShape().getCriteriaUniqueCount();

            if (uniqueCountDiff !== 0) {
                return uniqueCountDiff;
            }

            const flattenCountDiff =
                a.getReshapedShape().getCriteriaFlattenCount() - b.getReshapedShape().getCriteriaFlattenCount();

            if (flattenCountDiff !== 0) {
                return flattenCountDiff;
            }

            const shapeA = a.getReshapedShape().getReshaped().getCriterionShape();
            const shapeB = b.getReshapedShape().getReshaped().getCriterionShape();

            if ((shapeA === undefined || shapeB === undefined) && shapeA !== shapeB) {
                return shapeA === undefined ? 1 : -1;
            }

            return indexA - indexB;
        });

    if (!accepted.length) {
        return undefined;
    }

    return accepted[0][0];
}

function expandSelectionByCriterion(
    selection: EntitySelection,
    queryShape: EntityQueryShape,
    services: EntityServiceContainer,
): EntitySelection {
    const criterionShape = queryShape.getCriterionShape();

    if (criterionShape === undefined) {
        return selection;
    }

    const criteriaAddedSelection = criterionShapeToSelection(criterionShape);
    const criteriaExpandedSelection = mergeSelections([selection, criteriaAddedSelection]);

    if (isEqual(criteriaExpandedSelection, selection)) {
        return selection;
    }

    const schema = queryShape.getSchema();

    services
        .getTracing()
        .selectionGotExpanded(
            packEntitySelection(schema, queryShape.getUnpackedSelection()),
            packEntitySelection(schema, criteriaExpandedSelection),
            packEntitySelection(schema, criteriaAddedSelection),
        );

    return criteriaExpandedSelection;
}

function expandSelectionAndAcceptAgain(
    queryShape: EntityQueryShape,
    accepted: AcceptedEntitySourcing,
    services: EntityServiceContainer,
): [AcceptedEntitySourcing, EntitySelection | undefined] {
    const expandedTargetSelection = expandSourcedSelection(
        services,
        queryShape.getSchema(),
        queryShape.getUnpackedSelection(),
    );

    if (!isEqual(queryShape.getUnpackedSelection(), expandedTargetSelection)) {
        const schema = queryShape.getSchema();
        const added = subtractSelection(expandedTargetSelection, queryShape.getUnpackedSelection());

        if (typeof added === "boolean") {
            throw new Error("bad library logic");
        }

        services
            .getTracing()
            .selectionGotExpanded(
                packEntitySelection(schema, queryShape.getUnpackedSelection()),
                packEntitySelection(schema, expandedTargetSelection),
                packEntitySelection(schema, added),
            );

        const acceptedAgain = accepted.getSource().accept(queryShape.with({ selection: expandedTargetSelection }));

        if (acceptedAgain) {
            return [acceptedAgain, expandedTargetSelection];
        }
    }

    return [accepted, undefined];
}

export function describeSourcing(
    services: EntityServices,
    queryShape: EntityQueryShape,
): DescribedEntitySourcing | false {
    const acceptedSourcings: AcceptedEntitySourcing[] = [];
    const sources = services.getSourcesFor(queryShape.getSchema());
    let targetSelection = queryShape.getUnpackedSelection();
    targetSelection = expandSelectionByCriterion(targetSelection, queryShape, services);
    queryShape = queryShape.with({ selection: targetSelection });
    let nextQueryShape: EntityQueryShape | undefined = queryShape;

    while (nextQueryShape !== undefined) {
        const bestAccepted = getBestAcceptedSourcing(sources, nextQueryShape);

        if (bestAccepted === undefined) {
            break;
        }

        const [expandAccepted, expandedSelection] = expandSelectionAndAcceptAgain(
            nextQueryShape,
            bestAccepted,
            services,
        );

        if (expandedSelection) {
            targetSelection = mergeSelections([targetSelection, expandedSelection]);
        }

        acceptedSourcings.push(expandAccepted);
        nextQueryShape = expandAccepted.getReshapedShape().getOpenForCriteria();
    }

    if (!acceptedSourcings.length && nextQueryShape !== undefined) {
        const catchAllSource = services.tryCreateCatchAllSource(nextQueryShape);

        if (catchAllSource !== undefined) {
            const acceptedCatchAll = catchAllSource?.accept(nextQueryShape);

            if (acceptedCatchAll !== false) {
                acceptedSourcings.push(acceptedCatchAll);
            }
        }
    }

    if (!acceptedSourcings.length) {
        return false;
    }

    return new DescribedEntitySourcing(
        queryShape.getSchema(),
        targetSelection,
        acceptedSourcings,
        queryShape.getParametersSchema(),
    );
}
