import { Class, Primitive, Unbox } from "@entity-space/utils";
import { ArrayAttribute, BlueprintProperty, NullableAttribute, OptionalAttribute } from "../entity-blueprint-property";

type BoxIfContainer<P, V> = P extends ArrayAttribute ? V[] : V;
type NullIfNullable<P, V> = P extends NullableAttribute ? V | null : V;

type PropertyValueType<V> = V extends Primitive
    ? ReturnType<V>
    : V extends Class
      ? EntityBlueprintInstance<InstanceType<V>>
      : never;

type RequiredPropertyKeys<T> = Exclude<
    { [K in keyof T]: T[K] extends OptionalAttribute ? never : K }[keyof T],
    undefined
>;

export type InstanceDefault<T> = {
    [K in keyof T]?: T[K] extends BlueprintProperty<infer V>
        ? NullIfNullable<T[K], BoxIfContainer<T[K], PropertyValueType<Unbox<V>>>>
        : T[K];
};

export type InstanceRequired<T> = {
    [K in RequiredPropertyKeys<T>]: T[K] extends BlueprintProperty<infer V>
        ? NullIfNullable<T[K], BoxIfContainer<T[K], PropertyValueType<Unbox<V>>>>
        : T[K];
};

export type Instance<T> = InstanceDefault<T> & InstanceRequired<T>;

export type EntityBlueprintInstance<T> = T extends readonly Class[]
    ? T[number] extends infer C
        ? C extends Class
            ? Instance<InstanceType<C>>
            : never
        : never
    : T extends Class
      ? Instance<InstanceType<T>>
      : Instance<T>;
