import {
    constructEntity,
    Entity,
    EntityBlueprint,
    EntityPage,
    EntityPropertySort,
    EntityQuery,
    EntityQueryParameters,
    EntitySchema,
    EntitySort,
    EntitySortDirection,
    PackedEntitySelection,
    SelectEntity,
    selectionToPaths,
    unpackSelection,
    unpackSelectionWithoutDefault,
    WhereEntity,
    whereEntityToCriterion,
} from "@entity-space/elements";
import { Class, toPath } from "@entity-space/utils";
import { lastValueFrom, map, Observable, Subject } from "rxjs";
import {
    EntityQueryOptions,
    QueryArguments,
    QueryArgumentsPage,
    QueryArgumentsParameters,
    QueryArgumentsSort,
    QueryCacheOptions,
} from "../types/execution-arguments.interface";
import { EntityServices } from "./entity-service-container";

export class EntityQueryBuilder<T extends Entity = Entity, S extends PackedEntitySelection<T> = {}> {
    constructor(
        services: EntityServices,
        schema: EntitySchema,
        queryFn: (query: EntityQuery | false, options: EntityQueryOptions) => Observable<T[]>,
    ) {
        this.#services = services;
        this.#schema = schema;
        this.#queryFn = queryFn;
    }

    readonly #services: EntityServices;
    readonly #schema: EntitySchema;
    readonly #queryFn: (query: EntityQuery | false, options: EntityQueryOptions) => Observable<T[]>;
    #selection: PackedEntitySelection<T> = {};
    #criteria: WhereEntity<T> = {};
    #parameters?: QueryArgumentsParameters;
    #sort?: QueryArgumentsSort[];
    #page?: QueryArgumentsPage;
    #cache: QueryCacheOptions | boolean = false;
    #indicate?: Subject<boolean>;

    select<E extends PackedEntitySelection<T>>(select: E | PackedEntitySelection<T>): EntityQueryBuilder<T, E> {
        this.#selection = select;
        return this as any;
    }

    where(criteria: WhereEntity<T>): this {
        this.#criteria = criteria;
        return this;
    }

    use<P>(blueprint: Class<P>, parameters: EntityBlueprint.Type<P>): this {
        this.#parameters = { blueprint, value: parameters };
        return this;
    }

    order(key: string | PackedEntitySelection<T>, ascending = true): this {
        if (this.#sort === undefined) {
            this.#sort = [];
        }

        this.#sort.push({ key, ascending });

        return this;
    }

    slice(from: number, to: number): this {
        this.#page = { from, to };

        return this;
    }

    cache(options: QueryCacheOptions | boolean): this {
        this.#cache = options;
        return this;
    }

    indicate(isLoading$: Subject<boolean>): this {
        this.#indicate = isLoading$;
        return this;
    }

    get$(): Observable<SelectEntity<T, S>[]> {
        return this.#queryFn(this.#toQuery(), this.#toQueryOptions()) as Observable<SelectEntity<T, S>[]>;
    }

    get(): Promise<SelectEntity<T, S>[]> {
        return lastValueFrom(this.get$());
    }

    getMap$<K>(keySelector: (entity: SelectEntity<T, S>) => K): Observable<Map<K, SelectEntity<T, S>>> {
        return this.get$().pipe(map(entities => new Map(entities.map(entity => [keySelector(entity), entity]))));
    }

    getMap<K>(keySelector: (entity: SelectEntity<T, S>) => K): Promise<Map<K, SelectEntity<T, S>>> {
        return lastValueFrom(this.getMap$(keySelector));
    }

    /**
     * @deprecated use {@link get$} instead
     */
    getTyped$(): Observable<SelectEntity<T, S>[]> {
        return this.get$() as Observable<SelectEntity<T, S>[]>;
    }

    /**
     * @deprecated use {@link get} instead
     */
    getTyped(): Promise<SelectEntity<T, S>[]> {
        return lastValueFrom(this.getTyped$());
    }

    getOne$(): Observable<SelectEntity<T, S>> {
        return this.#queryFn(this.#toQuery(), this.#toQueryOptions()).pipe(
            map(entities => {
                if (!entities[0]) {
                    throw new Error(`${this.#schema.getName()} entity not found`);
                }

                return entities[0];
            }),
        ) as Observable<SelectEntity<T, S>>;
    }

    getOne(): Promise<SelectEntity<T, S>> {
        return lastValueFrom(this.getOne$());
    }

    /**
     * @deprecated use {@link getOne$} instead
     */
    getOneTyped$(): Observable<SelectEntity<T, S>> {
        return this.getOne$() as Observable<SelectEntity<T, S>>;
    }

    /**
     * @deprecated use {@link getOne} instead
     */
    getOneTyped(): Promise<SelectEntity<T, S>> {
        return lastValueFrom(this.getOneTyped$());
    }

    findOne$(): Observable<SelectEntity<T, S> | undefined> {
        return this.#queryFn(this.#toQuery(), this.#toQueryOptions()).pipe(
            map(entities => {
                return entities[0];
            }),
        ) as Observable<SelectEntity<T, S> | undefined>;
    }

    findOne(): Promise<SelectEntity<T, S> | undefined> {
        return lastValueFrom(this.findOne$());
    }

    /**
     * @deprecated use {@link findOneTyped$} instead
     */
    findOneTyped$(): Observable<SelectEntity<T, S> | undefined> {
        return this.findOne$() as Observable<SelectEntity<T, S> | undefined>;
    }

    /**
     * @deprecated use {@link findOne} instead
     */
    findOneTyped(): Promise<SelectEntity<T, S> | undefined> {
        return lastValueFrom(this.findOneTyped$());
    }

    construct(patch?: Partial<T>): SelectEntity<T, S> {
        const constructed = constructEntity(this.#schema, unpackSelection(this.#schema, this.#selection ?? {})) as any;

        if (patch !== undefined) {
            return { ...constructed, ...patch };
        }

        return constructed;
    }

    /**
     * @deprecated use {@link construct} instead
     */
    constructDefault(patch?: Partial<T>): SelectEntity<T, S> {
        return this.construct(patch);
    }

    #toQueryArguments(): QueryArguments {
        return {
            schema: this.#schema,
            parameters: this.#parameters,
            select: this.#selection,
            where: this.#criteria,
            page: this.#page,
            sort: this.#sort,
        };
    }

    #toQueryOptions(): EntityQueryOptions {
        return { cache: this.#cache, isLoading$: this.#indicate };
    }

    #toQuery(): EntityQuery | false {
        const { schema, parameters: parametersArg, select, where, page, sort } = this.#toQueryArguments();
        const criteria = where ? whereEntityToCriterion(schema, where) : undefined;

        if (criteria === false) {
            return false;
        }

        const selection = unpackSelection(schema, select ?? {});
        const parameters = parametersArg
            ? new EntityQueryParameters(
                  this.#services.getCatalog().getSchemaByBlueprint(parametersArg.blueprint),
                  parametersArg.value,
              )
            : undefined;

        let entitySort: EntitySort | undefined;

        if (sort !== undefined && sort.length) {
            const properties: EntityPropertySort[] = [];

            for (const { key, ascending } of sort) {
                const mode = ascending ? EntitySortDirection.Ascending : EntitySortDirection.Descending;

                if (typeof key === "string") {
                    properties.push(new EntityPropertySort(toPath(key), mode));
                } else {
                    const unpacked = unpackSelectionWithoutDefault(schema, key);

                    for (const path of selectionToPaths(unpacked)) {
                        properties.push(new EntityPropertySort(path, mode));
                    }
                }
            }

            entitySort = new EntitySort(properties);
        }

        let entityPage: EntityPage | undefined;

        if (page !== undefined) {
            entityPage = new EntityPage(page.from, page.to);
        }

        return new EntityQuery(schema, selection, criteria, parameters, entitySort, entityPage);
    }
}
