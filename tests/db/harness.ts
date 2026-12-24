// Runs supabase/setup.sql in an in-memory Postgres (PGlite) with a small
// stand-in for Supabase's auth and storage schemas and roles, so the game rules
// can be tested without a Supabase project or Docker.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite, type Transaction } from "@electric-sql/pglite";

export const SETUP = readFileSync(join(__dirname, "../../supabase/setup.sql"), "utf8");

const SUPABASE_STUB = readFileSync(join(__dirname, "../../demo/supabase-stub.sql"), "utf8");

// "Automatically expose new tables" off: nothing reaches the API roles unless
// setup.sql grants it.
const PRIVATE_BY_DEFAULT = `alter default privileges revoke execute on functions from public;`;

// ... and on: Supabase's default grants to the API roles.
const EXPOSED_BY_DEFAULT = `
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
`;

export type TestUser = { id: string; anonymous: boolean };

export class TestDb {
  private constructor(readonly db: PGlite) {}

  static async create({ exposeByDefault = false, setup = true } = {}): Promise<TestDb> {
    const db = new PGlite();
    await db.exec(SUPABASE_STUB);
    await db.exec(exposeByDefault ? EXPOSED_BY_DEFAULT : PRIVATE_BY_DEFAULT);
    if (setup) await db.exec(SETUP);
    return new TestDb(db);
  }

  /** A player (anonymous) or a host, whose account is on the admin list. */
  async user(anonymous: boolean): Promise<TestUser> {
    const user = await this.account(anonymous);
    if (!anonymous) await this.db.query("insert into private.admins (user_id) values ($1)", [user.id]);
    return user;
  }

  /** Any account, such as one a stranger made through Supabase's sign-up API. */
  async account(anonymous = false): Promise<TestUser> {
    const id = crypto.randomUUID();
    await this.db.query("insert into auth.users (id) values ($1)", [id]);
    return { id, anonymous };
  }

  /** Runs one statement as the given user, like a supabase-js call would. */
  async as<T = Record<string, unknown>>(user: TestUser, sql: string, params: unknown[] = []): Promise<T[]> {
    return this.db.transaction(async (tx: Transaction) => {
      const claims = JSON.stringify({ sub: user.id, role: "authenticated", is_anonymous: user.anonymous });
      await tx.query("select set_config('request.jwt.claims', $1, true)", [claims]);
      await tx.query("set local role authenticated");
      const res = await tx.query<T>(sql, params);
      return res.rows;
    });
  }

  /** Runs one statement with no session at all, like a request with only the API key. */
  async asAnon<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.db.transaction(async (tx: Transaction) => {
      await tx.query("set local role anon");
      return (await tx.query<T>(sql, params)).rows;
    });
  }

  /** Calls an RPC and returns its single result row. */
  async rpc<T = Record<string, unknown>>(user: TestUser, fn: string, args: unknown[] = []): Promise<T> {
    const placeholders = args.map((_, i) => `$${i + 1}`).join(", ");
    const rows = await this.as<T>(user, `select * from public.${fn}(${placeholders})`, args);
    return rows[0];
  }

  /** Superuser query, for setting up state and moving the clock in tests. */
  async admin<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return (await this.db.query<T>(sql, params)).rows;
  }
}
