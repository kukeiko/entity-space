import { Primitive, Unbox } from "@entity-space/utils";
import { Entity } from "../../entity/types/entity";

export type WhereEquals<T = any> = { $equals: T };
export type WhereNotEquals<T = any> = { $notEquals: T };
export type WhereInArray<T = any> = { $inArray: T[] };
export type WhereNotInArray<T = any> = { $notInArray: T[] };
export type WhereInRange<T = any> = { $inRange: [T | undefined, T | undefined] };
export type WhereGreater<T = any> = { $greater: T };
export type WhereGreaterEquals<T = any> = { $greaterEquals: T };
export type WhereLesser<T = any> = { $lesser: T };
export type WhereLesserEquals<T = any> = { $lesserEquals: T };

export type WherePrimitive<T = ReturnType<Primitive>> =
    | Partial<
          WhereEquals<T> &
              WhereNotEquals<T> &
              WhereInArray<T> &
              WhereNotInArray<T> &
              WhereInRange<T> &
              WhereGreater<T> &
              WhereGreaterEquals<T> &
              WhereLesser<T> &
              WhereLesserEquals<T>
      >
    | T
    | T[];

export type WhereEntityProperty<T, U = Unbox<T>> =
    NonNullable<U> extends ReturnType<Primitive> ? WherePrimitive<U> : WhereEntity<U> | WhereEntity<U>[];

export type WhereEntity<T = Entity> = { [K in keyof T]?: WhereEntityProperty<T[K]> };

function isObject(value: any): value is Record<string, any> {
    return value != null && typeof value === "object";
}

export function isWhereEquals(value: any): value is WhereEquals {
    return isObject(value) && (value as WhereEquals).$equals !== undefined;
}

export function isWhereNotEquals(value: any): value is WhereNotEquals {
    return isObject(value) && (value as WhereNotEquals).$notEquals !== undefined;
}

export function isWhereInArray(value: any): value is WhereInArray {
    return isObject(value) && (value as WhereInArray).$inArray !== undefined;
}

export function isWhereNotInArray(value: any): value is WhereNotInArray {
    return isObject(value) && (value as WhereNotInArray).$notInArray !== undefined;
}

export function isWhereInRange(value: any): value is WhereInRange {
    if (!isObject(value)) {
        return false;
    }

    const inRange = (value as WhereInRange).$inRange;

    return Array.isArray(inRange) && inRange.length === 2 && !(inRange[0] === undefined && inRange[1] === undefined);
}

export function isWhereGreater(value: any): value is WhereGreater {
    return isObject(value) && (value as WhereGreater).$greater !== undefined;
}

export function isWhereGreaterEquals(value: any): value is WhereGreaterEquals {
    return isObject(value) && (value as WhereGreaterEquals).$greaterEquals !== undefined;
}

export function isWhereLesser(value: any): value is WhereLesser {
    return isObject(value) && (value as WhereLesser).$lesser !== undefined;
}

export function isWhereLesserEquals(value: any): value is WhereLesserEquals {
    return isObject(value) && (value as WhereLesserEquals).$lesserEquals !== undefined;
}

export function isWhereEntity(value: any): value is WhereEntity {
    return isObject(value);
}

export function isWhereNever(value: any): boolean {
    if (Array.isArray(value) && !value.length) {
        return true;
    } else if (isWhereInArray(value) && !value.$inArray.length) {
        return true;
    }

    return false;
}
