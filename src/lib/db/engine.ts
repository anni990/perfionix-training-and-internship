/** Runs the queries described in types.ts on the official MongoDB driver. */
import type { ClientSession, Db as MongoDb, Document, Filter, Sort } from "mongodb";
import { models, relations, type Field, type ModelName, type Relation } from "./schema";

export class UniqueConstraintError extends Error {
  constructor(
    readonly model: string,
    readonly fields: string[]
  ) {
    super(`Unique constraint failed on ${model} (${fields.join(", ")})`);
    this.name = "UniqueConstraintError";
  }
}

export class RecordNotFoundError extends Error {
  constructor(model: string) {
    super(`No ${model} record found.`);
    this.name = "RecordNotFoundError";
  }
}

/** Where and how the queries of one client run. */
export interface Scope {
  database(): Promise<MongoDb>;
  /** Set inside a real MongoDB transaction (replica set). */
  session?: ClientSession;
  /** Set inside a transaction on a standalone server: how to revert each write. */
  undo?: (() => Promise<unknown>)[];
  /** Operations on one session must not overlap, so they are chained here. */
  queue?: Promise<unknown>;
  atomic<T>(work: (scope: Scope) => Promise<T>): Promise<T>;
}

type Where = Record<string, unknown>;

interface Args {
  where?: Where;
  select?: Record<string, unknown>;
  include?: Record<string, unknown>;
  orderBy?: Record<string, string> | Record<string, string>[];
  take?: number;
  skip?: number;
  distinct?: string[];
}

const NOTHING: Filter<Document> = { _id: { $in: [] as never[] } };

const fieldsOf = (model: ModelName) => models[model].fields as Record<string, Field>;
const relationsOf = (model: ModelName) => relations[model] as Record<string, Relation>;

function fieldOf(model: ModelName, name: string): Field {
  const fields = fieldsOf(model);
  if (!Object.hasOwn(fields, name)) {
    throw new Error(`Unknown field "${name}" on ${models[model].collection}.`);
  }
  return fields[name];
}

const columnOf = (model: ModelName, name: string) => fieldOf(model, name).column ?? name;

async function onCollection<T>(
  scope: Scope,
  model: ModelName,
  operation: (
    collection: ReturnType<MongoDb["collection"]>,
    options: { session?: ClientSession }
  ) => Promise<T>
): Promise<T> {
  const database = await scope.database();
  const collection = database.collection(models[model].collection);
  const run = () => operation(collection, scope.session ? { session: scope.session } : {});
  if (!scope.session) return run();
  const next = (scope.queue ?? Promise.resolve()).then(run, run);
  scope.queue = next.catch(() => {});
  return next;
}

function translateError(model: ModelName, error: unknown): unknown {
  const mongo = error as { code?: number; keyPattern?: Record<string, unknown> };
  if (mongo?.code !== 11000) return error;
  const names = Object.entries(fieldsOf(model));
  const fields = Object.keys(mongo.keyPattern ?? {}).map(
    (column) => names.find(([name, f]) => (f.column ?? name) === column)?.[0] ?? column
  );
  return new UniqueConstraintError(models[model].collection, fields);
}

const findDocs = (
  scope: Scope,
  model: ModelName,
  filter: Filter<Document>,
  options: { sort?: Sort; skip?: number; limit?: number } = {}
) =>
  onCollection(scope, model, (collection, session) => {
    let cursor = collection.find(filter, session);
    if (options.sort) cursor = cursor.sort(options.sort);
    if (options.skip) cursor = cursor.skip(options.skip);
    if (options.limit !== undefined) cursor = cursor.limit(options.limit);
    return cursor.toArray();
  });

/* --------------------------------- Filters -------------------------------- */

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;

const asArray = <T>(value: T | T[]): T[] => (Array.isArray(value) ? value : [value]);

/** One field condition. Values are only ever compared, never read as MongoDB operators. */
function compare(column: string, condition: unknown): Filter<Document>[] {
  if (!isPlainObject(condition)) return [{ [column]: { $eq: condition } }];

  const insensitive = condition.mode === "insensitive";
  const flags = insensitive ? "i" : "";
  const parts: Filter<Document>[] = [];
  const match = (pattern: string) => ({ [column]: { $regex: new RegExp(pattern, flags) } });
  const exact = (value: unknown): Filter<Document> =>
    insensitive && typeof value === "string"
      ? match(`^${escapeRegex(value)}$`)
      : { [column]: { $eq: value } };

  for (const [operator, value] of Object.entries(condition)) {
    if (value === undefined || operator === "mode") continue;
    switch (operator) {
      case "equals":
        parts.push(exact(value));
        break;
      case "not":
        parts.push({ $nor: [exact(value)] });
        break;
      case "in":
        parts.push({ [column]: { $in: value as unknown[] } });
        break;
      case "notIn":
        parts.push({ [column]: { $nin: value as unknown[] } });
        break;
      case "gt":
      case "gte":
      case "lt":
      case "lte":
        parts.push({ [column]: { [`$${operator}`]: value } });
        break;
      case "contains":
        parts.push(match(escapeRegex(String(value))));
        break;
      case "startsWith":
        parts.push(match(`^${escapeRegex(String(value))}`));
        break;
      case "endsWith":
        parts.push(match(`${escapeRegex(String(value))}$`));
        break;
      default:
        throw new Error(`Unsupported filter operator "${operator}" on ${column}.`);
    }
  }
  return parts;
}

async function toFilter(scope: Scope, model: ModelName, where?: Where): Promise<Filter<Document>> {
  const parts: Filter<Document>[] = [];
  const nested = (list: unknown) =>
    Promise.all(
      asArray(list as Where | Where[])
        .filter(Boolean)
        .map((item) => toFilter(scope, model, item))
    );

  for (const [key, condition] of Object.entries(where ?? {})) {
    if (condition === undefined) continue;

    if (key === "OR") {
      const options = await nested(condition);
      parts.push(options.length ? { $or: options } : NOTHING);
    } else if (key === "AND") {
      parts.push(...(await nested(condition)));
    } else if (key === "NOT") {
      for (const excluded of await nested(condition)) parts.push({ $nor: [excluded] });
    } else if (key === "assignment_id_student_id" && model === "assignmentSubmission") {
      parts.push(await toFilter(scope, model, condition as Where));
    } else if (Object.hasOwn(relationsOf(model), key)) {
      parts.push(await relationFilter(scope, model, key, condition as Where));
    } else {
      parts.push(...compare(columnOf(model, key), condition));
    }
  }

  return parts.length ? { $and: parts } : {};
}

/** A condition on a related record, resolved to a list of matching ids. */
async function relationFilter(
  scope: Scope,
  model: ModelName,
  name: string,
  condition: Where
): Promise<Filter<Document>> {
  const relation = relationsOf(model)[name];
  const inner = relation.kind === "many" ? (condition.some as Where) : condition;
  if (relation.kind === "many" && !inner) {
    throw new Error(`Only "some" is supported when filtering by "${name}".`);
  }
  const matches = await findDocs(scope, relation.model, await toFilter(scope, relation.model, inner));

  if (relation.kind === "one" || relation.kind === "optionalOne") {
    return { [columnOf(model, relation.foreignKey)]: { $in: matches.map((doc) => doc._id) } };
  }
  const column = columnOf(relation.model, relation.foreignKey);
  return { _id: { $in: matches.map((doc) => doc[column]) } };
}

function toSort(model: ModelName, orderBy: Args["orderBy"]): Sort | undefined {
  if (!orderBy) return undefined;
  const entries = asArray(orderBy).flatMap((rule) =>
    Object.entries(rule).map(
      ([name, direction]) =>
        [columnOf(model, name), direction === "desc" ? -1 : 1] as [string, 1 | -1]
    )
  );
  return entries.length ? new Map(entries) : undefined;
}

/* --------------------------------- Reading -------------------------------- */

type Record_ = Record<string, unknown>;

function toRecord(model: ModelName, doc: Document): Record_ {
  const record: Record_ = {};
  for (const [name, f] of Object.entries(fieldsOf(model))) {
    const value = doc[f.column ?? name];
    // Documents written before a field existed get its default.
    record[name] = value ?? (f.nullable ? null : (f.fallback?.() ?? null));
  }
  return record;
}

/** Applies `select` / `include`, loading each relation with one query for all rows. */
async function shape(
  scope: Scope,
  model: ModelName,
  docs: Document[],
  args: Args
): Promise<Record_[]> {
  const records = docs.map((doc) => toRecord(model, doc));
  const requested = args.select ?? args.include;
  if (!requested) return records;

  const results: Record_[] = args.select ? records.map(() => ({})) : records.map((r) => ({ ...r }));

  for (const [key, value] of Object.entries(requested)) {
    if (!value) continue;

    if (key === "_count") {
      const counted = (value as { select: Record<string, unknown> }).select;
      results.forEach((result) => (result._count = {}));
      for (const name of Object.keys(counted).filter((n) => counted[n])) {
        const groups = await loadRelation(scope, model, name, records, {});
        results.forEach((result, i) => {
          (result._count as Record_)[name] = groups[i].length;
        });
      }
    } else if (Object.hasOwn(relationsOf(model), key)) {
      const relation = relationsOf(model)[key];
      const groups = await loadRelation(
        scope,
        model,
        key,
        records,
        value === true ? {} : (value as Args)
      );
      results.forEach((result, i) => {
        result[key] = relation.kind === "many" ? groups[i] : (groups[i][0] ?? null);
      });
    } else {
      fieldOf(model, key);
      results.forEach((result, i) => (result[key] = records[i][key]));
    }
  }

  return results;
}

async function loadRelation(
  scope: Scope,
  model: ModelName,
  name: string,
  parents: Record_[],
  args: Args
): Promise<Record_[][]> {
  const relation = relationsOf(model)[name];
  if (!relation) throw new Error(`Unknown relation "${name}" on ${models[model].collection}.`);

  const holdsKey = relation.kind === "one" || relation.kind === "optionalOne";
  const parentKey = holdsKey ? relation.foreignKey : "id";
  const childKey = holdsKey ? "id" : relation.foreignKey;
  const keys = [...new Set(parents.map((p) => p[parentKey]).filter((k) => k != null))];
  if (keys.length === 0) return parents.map(() => []);

  const byKey: Filter<Document> = { [columnOf(relation.model, childKey)]: { $in: keys } };
  const filter = args.where
    ? { $and: [byKey, await toFilter(scope, relation.model, args.where)] }
    : byKey;
  const docs = await findDocs(scope, relation.model, filter, {
    sort: toSort(relation.model, args.orderBy),
  });

  const children = await shape(scope, relation.model, docs, args);
  const grouped = new Map<unknown, Record_[]>();
  docs.forEach((doc, i) => {
    const key = doc[columnOf(relation.model, childKey)];
    const group = grouped.get(key);
    if (group) group.push(children[i]);
    else grouped.set(key, [children[i]]);
  });

  return parents.map((parent) => {
    const group = grouped.get(parent[parentKey]) ?? [];
    return args.take === undefined ? group : group.slice(0, args.take);
  });
}

async function findMany(scope: Scope, model: ModelName, args: Args = {}): Promise<Record_[]> {
  const filter = await toFilter(scope, model, args.where);
  const sort = toSort(model, args.orderBy);

  if (args.distinct) {
    const columns = args.distinct.map((name) => columnOf(model, name));
    const docs = await findDocs(scope, model, filter, { sort });
    const unique = [
      ...new Map(docs.map((d) => [JSON.stringify(columns.map((c) => d[c])), d])).values(),
    ];
    const start = args.skip ?? 0;
    const end = args.take === undefined ? undefined : start + args.take;
    return shape(scope, model, unique.slice(start, end), args);
  }

  if (args.take === 0) return [];
  const docs = await findDocs(scope, model, filter, { sort, skip: args.skip, limit: args.take });
  return shape(scope, model, docs, args);
}

/** Guards single-record operations against an empty `where`, which would match anything. */
function uniqueWhere(model: ModelName, where: Where | undefined): Where {
  if (!where || Object.values(where).every((value) => value === undefined)) {
    throw new Error(`A unique "where" is required for ${models[model].collection}.`);
  }
  return where;
}

/* --------------------------------- Writing -------------------------------- */

function check(model: ModelName, name: string, value: unknown): unknown {
  const f = fieldOf(model, name);
  if (value === null && f.nullable) return value;

  const valid = {
    string: () => typeof value === "string" && (!f.values || f.values.includes(value)),
    int: () => Number.isInteger(value),
    float: () => Number.isFinite(value),
    boolean: () => typeof value === "boolean",
    date: () => value instanceof Date && !Number.isNaN(value.getTime()),
    json: () => value !== undefined,
    strings: () => Array.isArray(value) && value.every((item) => typeof item === "string"),
  }[f.kind]();

  if (!valid) {
    throw new Error(`Invalid value for ${models[model].collection}.${name}: ${String(value)}`);
  }
  return value;
}

function toDocument(model: ModelName, data: Record_): Document {
  Object.keys(data).forEach((name) => fieldOf(model, name));
  const doc: Document = {};
  for (const [name, f] of Object.entries(fieldsOf(model))) {
    let value = data[name];
    if (value === undefined) {
      value = f.fallback ? f.fallback() : null;
      if (value === null && f.required) {
        throw new Error(`Missing required field ${models[model].collection}.${name}.`);
      }
    }
    doc[f.column ?? name] = check(model, name, value);
  }
  return doc;
}

function toUpdate(model: ModelName, data: Record_): { $set?: Document; $inc?: Document } {
  const set: Document = {};
  const inc: Document = {};
  for (const [name, value] of Object.entries(data)) {
    if (value === undefined) continue;
    const column = columnOf(model, name);
    if (isPlainObject(value) && typeof value.increment === "number") inc[column] = value.increment;
    else set[column] = check(model, name, value);
  }
  if (!Object.keys(set).length && !Object.keys(inc).length) return {};

  for (const [name, f] of Object.entries(fieldsOf(model))) {
    if (f.touch && data[name] === undefined) set[f.column ?? name] = new Date();
  }
  return {
    ...(Object.keys(set).length ? { $set: set } : {}),
    ...(Object.keys(inc).length ? { $inc: inc } : {}),
  };
}

/** Remembers the previous values of the changed columns. */
function rememberUpdate(
  scope: Scope,
  model: ModelName,
  before: Document[],
  update: { $set?: Document; $inc?: Document }
) {
  if (!scope.undo) return;
  const columns = Object.keys({ ...update.$set, ...update.$inc });
  for (const doc of before) {
    const restore: Document = {};
    for (const column of columns) restore[column] = doc[column] ?? null;
    scope.undo.push(() =>
      onCollection(scope, model, (c, options) =>
        c.updateOne({ _id: doc._id }, { $set: restore }, options)
      )
    );
  }
}

async function insert(scope: Scope, model: ModelName, data: Record_): Promise<Document> {
  const doc = toDocument(model, data);
  try {
    await onCollection(scope, model, (c, options) => c.insertOne(doc, options));
  } catch (error) {
    throw translateError(model, error);
  }
  scope.undo?.push(() =>
    onCollection(scope, model, (c, options) => c.deleteOne({ _id: doc._id }, options))
  );
  return doc;
}

async function updateOne(
  scope: Scope,
  model: ModelName,
  filter: Filter<Document>,
  data: Record_
): Promise<Document> {
  const [before] = await findDocs(scope, model, filter, { limit: 1 });
  if (!before) throw new RecordNotFoundError(models[model].collection);

  const update = toUpdate(model, data);
  if (!update.$set && !update.$inc) return before;

  let after: Document | null;
  try {
    // The original filter is applied again so a concurrent change is not overwritten.
    after = await onCollection(scope, model, (c, options) =>
      c.findOneAndUpdate({ $and: [{ _id: before._id }, filter] }, update, {
        ...options,
        returnDocument: "after",
      })
    );
  } catch (error) {
    throw translateError(model, error);
  }
  if (!after) throw new RecordNotFoundError(models[model].collection);
  rememberUpdate(scope, model, [before], update);
  return after;
}

async function updateMany(
  scope: Scope,
  model: ModelName,
  filter: Filter<Document>,
  data: Record_
): Promise<number> {
  const update = toUpdate(model, data);
  const before = await findDocs(scope, model, filter);
  if (!before.length || (!update.$set && !update.$inc)) return before.length;

  const ids = before.map((doc) => doc._id);
  try {
    const result = await onCollection(scope, model, (c, options) =>
      c.updateMany({ $and: [{ _id: { $in: ids } }, filter] }, update, options)
    );
    rememberUpdate(scope, model, before, update);
    return result.matchedCount;
  } catch (error) {
    throw translateError(model, error);
  }
}

/** Deletes records and applies each relation's `onDelete` rule to whatever points at them. */
async function remove(scope: Scope, model: ModelName, docs: Document[]): Promise<void> {
  if (!docs.length) return;
  const ids = docs.map((doc) => doc._id);

  for (const child of Object.keys(models) as ModelName[]) {
    for (const relation of Object.values(relationsOf(child))) {
      if (relation.model !== model || !relation.onDelete || relation.onDelete === "NoAction") {
        continue;
      }
      const filter = { [columnOf(child, relation.foreignKey)]: { $in: ids } };
      if (relation.onDelete === "Cascade") {
        await remove(scope, child, await findDocs(scope, child, filter));
      } else {
        await updateMany(scope, child, filter, { [relation.foreignKey]: null });
      }
    }
  }

  await onCollection(scope, model, (c, options) => c.deleteMany({ _id: { $in: ids } }, options));
  scope.undo?.push(() =>
    onCollection(scope, model, (c, options) => c.insertMany(docs, options))
  );
}

/* -------------------------------- Delegates ------------------------------- */

type WriteArgs = Args & { data: Record_; create: Record_; update: Record_ };

export function createDelegate(scope: Scope, model: ModelName) {
  const name = models[model].collection;
  const one = async (doc: Document, args: Args) => (await shape(scope, model, [doc], args))[0];

  const findFirst = async (args: Args = {}) =>
    (await findMany(scope, model, { ...args, take: 1 }))[0] ?? null;

  const findUnique = async (args: Args) => {
    uniqueWhere(model, args.where);
    return findFirst({ where: args.where, select: args.select, include: args.include });
  };

  return {
    findMany: (args?: Args) => findMany(scope, model, args),
    findFirst,
    findUnique,

    async findUniqueOrThrow(args: Args) {
      const record = await findUnique(args);
      if (!record) throw new RecordNotFoundError(name);
      return record;
    },

    async count(args: Args = {}) {
      const filter = await toFilter(scope, model, args.where);
      return onCollection(scope, model, (c, options) => c.countDocuments(filter, options));
    },

    async aggregate(args: {
      where?: Where;
      _count?: unknown;
      _sum?: Record<string, boolean>;
      _max?: Record<string, boolean>;
    }) {
      const docs = await findDocs(scope, model, await toFilter(scope, model, args.where));
      const numbers = (field: string) =>
        docs
          .map((doc) => doc[columnOf(model, field)])
          .filter((value): value is number => typeof value === "number");
      const over = (
        fields: Record<string, boolean>,
        combine: (values: number[]) => number
      ) =>
        Object.fromEntries(
          Object.keys(fields).map((field) => {
            const values = numbers(field);
            return [field, values.length ? combine(values) : null];
          })
        );

      return {
        ...(args._count ? { _count: { _all: docs.length } } : {}),
        ...(args._sum ? { _sum: over(args._sum, (v) => v.reduce((a, b) => a + b, 0)) } : {}),
        ...(args._max ? { _max: over(args._max, (v) => v.reduce((a, b) => Math.max(a, b))) } : {}),
      };
    },

    async groupBy(args: { by: string[]; where?: Where }) {
      const docs = await findDocs(scope, model, await toFilter(scope, model, args.where));
      const groups = new Map<string, Record_ & { _count: { _all: number } }>();
      for (const doc of docs) {
        const values = args.by.map((field) => doc[columnOf(model, field)] ?? null);
        const key = JSON.stringify(values);
        const group = groups.get(key);
        if (group) group._count._all += 1;
        else {
          groups.set(key, {
            ...Object.fromEntries(args.by.map((field, i) => [field, values[i]])),
            _count: { _all: 1 },
          });
        }
      }
      return [...groups.values()];
    },

    async create(args: WriteArgs) {
      return one(await insert(scope, model, args.data), args);
    },

    async update(args: WriteArgs) {
      const filter = await toFilter(scope, model, uniqueWhere(model, args.where));
      return one(await updateOne(scope, model, filter, args.data), args);
    },

    async updateMany(args: WriteArgs) {
      const filter = await toFilter(scope, model, args.where);
      return { count: await updateMany(scope, model, filter, args.data) };
    },

    async upsert(args: WriteArgs) {
      const filter = await toFilter(scope, model, uniqueWhere(model, args.where));
      const [existing] = await findDocs(scope, model, filter, { limit: 1 });
      if (!existing) {
        try {
          return await one(await insert(scope, model, args.create), args);
        } catch (error) {
          // Another request created it first: fall through to the update.
          if (!(error instanceof UniqueConstraintError) || scope.session) throw error;
        }
      }
      return one(await updateOne(scope, model, filter, args.update), args);
    },

    delete(args: Args) {
      uniqueWhere(model, args.where);
      return scope.atomic(async (inner) => {
        const filter = await toFilter(inner, model, args.where);
        const [doc] = await findDocs(inner, model, filter, { limit: 1 });
        if (!doc) throw new RecordNotFoundError(name);
        const [record] = await shape(inner, model, [doc], args);
        await remove(inner, model, [doc]);
        return record;
      });
    },

    deleteMany(args: Args = {}) {
      return scope.atomic(async (inner) => {
        const docs = await findDocs(inner, model, await toFilter(inner, model, args.where));
        await remove(inner, model, docs);
        return { count: docs.length };
      });
    },
  };
}
