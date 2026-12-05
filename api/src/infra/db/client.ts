import type { PGlite } from "@electric-sql/pglite";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import type { Env } from "@/env";
import { createRequire } from "node:module";
import { drizzle as drizzleNodePg } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import * as schema from "./schema";

export type AppSchema = typeof schema;
export type AppDatabase = NodePgDatabase<AppSchema>;

export interface DbClient {
  readonly closed: boolean;
  query: <T extends Record<string, unknown> = Record<string, unknown>>(
    sqlText: string,
    params?: unknown[],
  ) => Promise<{ rows: T[] }>;
}

export interface DatabaseConnection {
  db: AppDatabase;
  client: DbClient;
  ping: () => Promise<void>;
  close: () => Promise<void>;
}

const pgliteDatabases = new WeakSet<object>();

export function isPgliteDb(db: object): boolean {
  return pgliteDatabases.has(db);
}

interface PgliteDrivers {
  PGlite: typeof PGlite;
  drizzle: typeof import("drizzle-orm/pglite").drizzle;
}

function loadPgliteDrivers(): PgliteDrivers {
  const require = createRequire(import.meta.url);
  try {
    const pgliteModule = require("@electric-sql/pglite") as typeof import("@electric-sql/pglite");
    const drizzlePgliteModule = require("drizzle-orm/pglite") as typeof import("drizzle-orm/pglite");
    return {
      PGlite: pgliteModule.PGlite,
      drizzle: drizzlePgliteModule.drizzle,
    };
  }
  catch (err) {
    throw new Error(
      "In-memory ':memory:' database requires '@electric-sql/pglite' (devDependency). Use a postgres:// or postgresql:// DATABASE_URL in production.",
      { cause: err },
    );
  }
}

function createPgliteConnection(): DatabaseConnection {
  const { PGlite: PGliteClass, drizzle: drizzlePglite } = loadPgliteDrivers();
  let instance: PGlite | null = null;
  let closed = false;

  const getOrCreateInstance = (): PGlite => {
    if (closed) {
      throw new Error("Database client is closed");
    }
    if (!instance) {
      instance = new PGliteClass();
    }
    return instance;
  };

  // Lazily instantiate PGlite on the first query/transaction so tests that
  // construct and close the container under fake timers never hang on WASM init.
  const lazyPgliteClient = new Proxy({} as PGlite, {
    get(_target, prop) {
      if (prop === "closed") {
        return closed || (instance?.closed ?? false);
      }
      if (prop === "query") {
        return (queryText: string, params?: unknown[], options?: unknown) =>
          getOrCreateInstance().query(queryText, params, options as never);
      }
      if (prop === "transaction") {
        return <T>(callback: (tx: unknown) => Promise<T>) =>
          getOrCreateInstance().transaction(callback as never);
      }
      const real = getOrCreateInstance();
      const value = Reflect.get(real, prop, real);
      return typeof value === "function" ? value.bind(real) : value;
    },
  });

  const db = drizzlePglite(lazyPgliteClient, {
    schema,
    casing: "snake_case",
  }) as unknown as AppDatabase;

  pgliteDatabases.add(db);

  const client: DbClient = {
    get closed() {
      return closed || (instance?.closed ?? false);
    },
    query: async <T extends Record<string, unknown> = Record<string, unknown>>(
      sqlText: string,
      params?: unknown[],
    ) => {
      const result = await getOrCreateInstance().query<T>(sqlText, params);
      return { rows: result.rows };
    },
  };

  return {
    db,
    client,
    ping: async () => {
      await getOrCreateInstance().query("SELECT 1");
    },
    close: async () => {
      if (closed) {
        return;
      }
      closed = true;
      if (instance && !instance.closed) {
        await instance.close();
      }
    },
  };
}

export function createDb(env: Pick<Env, "DATABASE_URL">): DatabaseConnection {
  if (env.DATABASE_URL === ":memory:") {
    return createPgliteConnection();
  }

  const pool = new Pool({
    connectionString: env.DATABASE_URL,
  });
  pool.on("error", () => {});

  const db = drizzleNodePg(pool, {
    schema,
    casing: "snake_case",
  });

  let closed = false;

  const client: DbClient = {
    get closed() {
      return closed || pool.ended;
    },
    query: async <T extends Record<string, unknown> = Record<string, unknown>>(
      sqlText: string,
      params?: unknown[],
    ) => {
      if (closed || pool.ended) {
        throw new Error("Database client is closed");
      }
      const result = await pool.query<T>(sqlText, params);
      return { rows: result.rows };
    },
  };

  return {
    db,
    client,
    ping: async () => {
      if (closed || pool.ended) {
        throw new Error("Database client is closed");
      }
      await pool.query("SELECT 1");
    },
    close: async () => {
      if (closed) {
        return;
      }
      closed = true;
      if (!pool.ended) {
        await pool.end();
      }
    },
  };
}
