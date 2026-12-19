/** Query and result types, derived from schema.ts. */
import type { Field, ModelName, Relation, models, relations } from "./schema";

type Fields<M extends ModelName> = (typeof models)[M]["fields"];
type Relations<M extends ModelName> = (typeof relations)[M];

type ValueOf<F> = F extends Field<infer T, boolean> ? T : never;

export type Row<M extends ModelName> = { -readonly [K in keyof Fields<M>]: ValueOf<Fields<M>[K]> };

/* ---------------------------------- Input --------------------------------- */

type Filter<T> =
  | T
  | {
      equals?: T;
      not?: T;
      in?: readonly NonNullable<T>[];
      notIn?: readonly NonNullable<T>[];
      gt?: NonNullable<T>;
      gte?: NonNullable<T>;
      lt?: NonNullable<T>;
      lte?: NonNullable<T>;
      contains?: string;
      startsWith?: string;
      endsWith?: string;
      mode?: "insensitive" | "default";
    };

type RelationFilter<R> =
  R extends Relation<infer T, infer K> ? (K extends "many" ? { some: Where<T> } : Where<T>) : never;

type CompoundUnique<M extends ModelName> = M extends "assignmentSubmission"
  ? { assignment_id_student_id?: { assignment_id: string; student_id: string } }
  : unknown;

export type Where<M extends ModelName> = {
  [K in keyof Row<M>]?: Filter<Row<M>[K]>;
} & {
  [K in keyof Relations<M>]?: RelationFilter<Relations<M>[K]>;
} & {
  OR?: Where<M>[];
  AND?: Where<M> | Where<M>[];
  NOT?: Where<M> | Where<M>[];
} & CompoundUnique<M>;

export type OrderBy<M extends ModelName> = { [K in keyof Row<M>]?: "asc" | "desc" };

type RelationArgs<R> = R extends Relation<infer T> ? boolean | QueryArgs<T> : never;

type CountSelection<M extends ModelName> = {
  select: { [K in keyof Relations<M>]?: boolean };
};

export type Include<M extends ModelName> = {
  [K in keyof Relations<M>]?: RelationArgs<Relations<M>[K]>;
} & { _count?: CountSelection<M> };

export type Select<M extends ModelName> = { [K in keyof Row<M>]?: boolean } & Include<M>;

export interface QueryArgs<M extends ModelName> {
  where?: Where<M>;
  select?: Select<M>;
  include?: Include<M>;
  orderBy?: OrderBy<M> | OrderBy<M>[];
  take?: number;
  skip?: number;
  distinct?: (keyof Row<M>)[];
}

export interface UniqueArgs<M extends ModelName> {
  where: Where<M>;
  select?: Select<M>;
  include?: Include<M>;
}

type RequiredKeys<M extends ModelName> = {
  [K in keyof Fields<M>]: Fields<M>[K] extends Field<unknown, true> ? K : never;
}[keyof Fields<M>];

export type CreateData<M extends ModelName> = {
  [K in RequiredKeys<M>]: ValueOf<Fields<M>[K]>;
} & {
  [K in Exclude<keyof Fields<M>, RequiredKeys<M>>]?: ValueOf<Fields<M>[K]>;
};

export type UpdateData<M extends ModelName> = {
  [K in keyof Row<M>]?: number extends Row<M>[K] ? Row<M>[K] | { increment: number } : Row<M>[K];
};

export interface AggregateArgs<M extends ModelName> {
  where?: Where<M>;
  _count?: { _all: true };
  _sum?: { [K in keyof Row<M>]?: true };
  _max?: { [K in keyof Row<M>]?: true };
}

/* ---------------------------------- Output -------------------------------- */

type RelationResult<R, A> =
  R extends Relation<infer T, infer K>
    ? K extends "many"
      ? Result<T, A>[]
      : K extends "one"
        ? Result<T, A>
        : Result<T, A> | null
    : never;

type Selected<M extends ModelName, K, A> = K extends "_count"
  ? A extends { select: infer S }
    ? { [R in keyof S]: number }
    : never
  : K extends keyof Relations<M>
    ? RelationResult<Relations<M>[K], A>
    : K extends keyof Row<M>
      ? Row<M>[K]
      : never;

/** The shape returned for a query with the arguments `A` (`select` or `include`). */
export type Result<M extends ModelName, A> = A extends { select: infer S }
  ? { [K in keyof S]: Selected<M, K, S[K]> }
  : A extends { include: infer I }
    ? Row<M> & { [K in keyof I]: Selected<M, K, I[K]> }
    : Row<M>;

export type AggregateResult<A> = {
  [K in Extract<keyof A, "_count" | "_sum" | "_max">]: K extends "_count"
    ? { _all: number }
    : { [F in keyof A[K]]: number | null };
};

/* --------------------------------- Delegate ------------------------------- */

export interface Delegate<M extends ModelName> {
  findMany<A extends QueryArgs<M>>(args?: A): Promise<Result<M, A>[]>;
  findFirst<A extends QueryArgs<M>>(args?: A): Promise<Result<M, A> | null>;
  findUnique<A extends UniqueArgs<M>>(args: A): Promise<Result<M, A> | null>;
  findUniqueOrThrow<A extends UniqueArgs<M>>(args: A): Promise<Result<M, A>>;
  count(args?: { where?: Where<M> }): Promise<number>;
  aggregate<A extends AggregateArgs<M>>(args: A): Promise<AggregateResult<A>>;
  groupBy<K extends keyof Row<M>>(args: {
    by: K[];
    where?: Where<M>;
    _count?: { _all: true };
  }): Promise<(Pick<Row<M>, K> & { _count: { _all: number } })[]>;
  create<A extends { data: CreateData<M>; select?: Select<M>; include?: Include<M> }>(
    args: A
  ): Promise<Result<M, A>>;
  update<A extends UniqueArgs<M> & { data: UpdateData<M> }>(args: A): Promise<Result<M, A>>;
  updateMany(args: { where?: Where<M>; data: UpdateData<M> }): Promise<{ count: number }>;
  upsert<A extends UniqueArgs<M> & { create: CreateData<M>; update: UpdateData<M> }>(
    args: A
  ): Promise<Result<M, A>>;
  delete<A extends UniqueArgs<M>>(args: A): Promise<Result<M, A>>;
  deleteMany(args?: { where?: Where<M> }): Promise<{ count: number }>;
}

export type Delegates = { [M in ModelName]: Delegate<M> };
