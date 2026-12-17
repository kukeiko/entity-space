import { isPrimitive } from "@entity-space/utils";
import { EntitySchema } from "../../entity/structures/entity-schema";
import { Criterion } from "../criterion";
import { EntityCriterion, PackedEntityCriterion } from "../entity-criterion";
import { EqualsCriterion } from "../equals-criterion";
import { InArrayCriterion } from "../in-array-criterion";
import { InRangeCriterion } from "../in-range-criterion";
import { NotEqualsCriterion } from "../not-equals-criterion";
import { NotInArrayCriterion } from "../not-in-array-criterion";
import { OrCriterion } from "../or-criterion";
import { SomeCriterion } from "../some-criterion";
import {
    isWhereEntity,
    isWhereEquals,
    isWhereGreater,
    isWhereGreaterEquals,
    isWhereInArray,
    isWhereInRange,
    isWhereLesser,
    isWhereLesserEquals,
    isWhereNever,
    isWhereNotEquals,
    isWhereNotInArray,
    WhereEntity,
} from "./where-entity.type";

export function whereEntityToCriterion(schema: EntitySchema, where: WhereEntity): Criterion | false | undefined {
    const criterion: PackedEntityCriterion = {};

    for (const [key, value] of Object.entries(where)) {
        if (value === undefined) {
            continue;
        } else if (isWhereNever(value)) {
            return false;
        } else if (isPrimitive(value) || (Array.isArray(value) && value.every(isPrimitive))) {
            criterion[key] = value;
        } else if (isWhereInRange(value)) {
            criterion[key] = new InRangeCriterion(value.$inRange[0], value.$inRange[1]);
        } else if (isWhereEquals(value)) {
            criterion[key] = new EqualsCriterion(value.$equals);
        } else if (isWhereNotEquals(value)) {
            criterion[key] = new NotEqualsCriterion(value.$notEquals);
        } else if (isWhereInArray(value)) {
            criterion[key] = new InArrayCriterion(value.$inArray);
        } else if (isWhereNotInArray(value)) {
            criterion[key] = new NotInArrayCriterion(value.$notInArray);
        } else if (isWhereGreater(value)) {
            criterion[key] = new InRangeCriterion(value.$greater, undefined, false);
        } else if (isWhereGreaterEquals(value)) {
            criterion[key] = new InRangeCriterion(value.$greaterEquals, undefined);
        } else if (isWhereLesser(value)) {
            criterion[key] = new InRangeCriterion(undefined, value.$lesser, false);
        } else if (isWhereLesserEquals(value)) {
            criterion[key] = new InRangeCriterion(undefined, value.$lesserEquals);
        } else if (schema.isRelation(key)) {
            const items = Array.isArray(value) ? value : [value];

            if (!items.every(item => isWhereEntity(item))) {
                continue;
            }

            const relation = schema.getRelation(key);
            const criteria: Criterion[] = [];

            for (const item of items) {
                const nested = whereEntityToCriterion(relation.getRelatedSchema(), item);

                if (nested === false) {
                    return false;
                } else if (nested !== undefined) {
                    criteria.push(nested);
                }
            }

            if (!criteria.length) {
                continue;
            }

            if (relation.isArray()) {
                if (criteria.length > 1) {
                    criterion[key] = new SomeCriterion(new OrCriterion(criteria));
                } else {
                    criterion[key] = new SomeCriterion(criteria[0]);
                }
            } else {
                if (criteria.length > 1) {
                    criterion[key] = new OrCriterion(criteria);
                } else {
                    criterion[key] = criteria[0];
                }
            }
        }
    }

    return Object.keys(criterion).length ? new EntityCriterion(criterion) : undefined;
}
