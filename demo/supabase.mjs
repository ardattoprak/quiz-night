// A small stand-in for a Supabase project, for trying the game on one computer
// and for the browser test. The database is real Postgres (PGlite, in memory)
// with the real supabase/setup.sql, so the rules and permissions are the ones a
// real game has. Everything is gone when it stops. Not for real games: it knows
// only the requests this app makes, and its password is in host.json.
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { PGlite } from "@electric-sql/pglite";
import { WebSocketServer } from "ws";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

export const HOST = JSON.parse(read("./host.json"));
export const KEY = "sb_publishable_local_demo";

const secret = randomBytes(32);
const HOUR = 3600;

const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
const sign = (text) => createHmac("sha256", secret).update(text).digest("base64url");

function makeToken(user) {
  const now = Math.floor(Date.now() / 1000);
  const text = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: user.id, role: "authenticated", is_anonymous: user.is_anonymous, iat: now, exp: now + HOUR })}`;
  return `${text}.${sign(text)}`;
}

/** The claims of a valid token; null for the bare API key. */
function readToken(token) {
  const [head, body, mark] = (token ?? "").split(".");
  if (!mark) return null;
  const good = sign(`${head}.${body}`);
  if (good.length !== mark.length || !timingSafeEqual(Buffer.from(good), Buffer.from(mark))) return null;
  return JSON.parse(Buffer.from(body, "base64url").toString());
}

const name = (text) => {
  if (!/^\w+$/.test(text)) throw Object.assign(new Error(`Bad name: ${text}`), { code: "PGRST100" });
  return `"${text}"`;
};

export async function startSupabase(port = 54399) {
  const db = new PGlite();
  await db.exec(read("./supabase-stub.sql"));
  await db.query("insert into auth.users (id, email) values ($1, $2)", [randomUUID(), HOST.email]);
  await db.exec(read("../supabase/setup.sql"));
  // What Supabase's realtime reads from the write-ahead log, a trigger tells here.
  await db.exec(`
    create function private.tell() returns trigger language plpgsql security definer set search_path = '' as $$
    begin
      perform pg_notify('changes', json_build_object('table', tg_table_name, 'type', tg_op, 'id', coalesce(new.id, old.id))::text);
      return null;
    end $$;
    create trigger tell after insert or update or delete on public.games for each row execute function private.tell();
    create trigger tell after insert or update or delete on public.players for each row execute function private.tell();
    create trigger tell after insert or update or delete on public.teams for each row execute function private.tell();
    create trigger tell after insert or update or delete on public.answers for each row execute function private.tell();
  `);

  const users = new Map((await db.query("select id, email from auth.users")).rows.map((u) => [u.id, { ...u, is_anonymous: false }]));
  const files = new Map();

  /** Runs one statement with the rights of whoever sent the request. */
  const as = (claims, sql, params = []) =>
    db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [claims ? JSON.stringify(claims) : ""]);
      await tx.query(`set local role ${claims ? "authenticated" : "anon"}`);
      return (await tx.query(sql, params)).rows;
    });

  const session = (user) => ({
    access_token: makeToken(user),
    refresh_token: user.id,
    token_type: "bearer",
    expires_in: HOUR,
    expires_at: Math.floor(Date.now() / 1000) + HOUR,
    user: { ...user, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "" },
  });

  async function auth(path, url, claims, body) {
    if (path === "settings") return [200, { external: { anonymous_users: true, email: true } }];
    if (path === "signup") {
      const user = { id: randomUUID(), email: "", is_anonymous: true };
      await db.query("insert into auth.users (id) values ($1)", [user.id]);
      users.set(user.id, user);
      return [200, session(user)];
    }
    if (path === "token" && url.searchParams.get("grant_type") === "password") {
      const user = [...users.values()].find((u) => u.email && u.email === body.email);
      return user && body.password === HOST.password ? [200, session(user)] : [400, { code: "invalid_credentials", msg: "Invalid login credentials" }];
    }
    if (path === "token") return users.has(body.refresh_token) ? [200, session(users.get(body.refresh_token))] : [400, { msg: "Invalid Refresh Token" }];
    if (path === "user") return claims ? [200, session(users.get(claims.sub)).user] : [401, { msg: "No session" }];
    if (path === "logout") return [204, null];
    return [404, { msg: "Not here" }];
  }

  async function rpc(claims, fn, args) {
    const [f] = (
      await db.query(
        `select p.proretset as many, p.proargnames[1:p.pronargs] as names, array(select format_type(t, null) from unnest(p.proargtypes) with ordinality u(t, i) order by i) as types
         from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = $1`,
        [fn],
      )
    ).rows;
    if (!f) return [404, { code: "PGRST202", message: `Could not find the function public.${fn}` }];
    const given = Object.entries(args ?? {});
    const list = given.map(([key], i) => `${name(key)} => $${i + 1}::text::${f.types[f.names.indexOf(key)]}`).join(", ");
    const values = given.map(([, v]) => (Array.isArray(v) ? `{${v.join(",")}}` : v === null || v === undefined ? null : String(v)));
    const rows = await as(claims, `select to_jsonb(x) as value from public.${name(fn)}(${list}) x`, values);
    return [200, f.many ? rows.map((r) => r.value) : (rows[0]?.value ?? null)];
  }

  /** The columns of `select=…`, with the two joins this app uses. */
  function columns(select, table) {
    return (select || "*")
      .match(/[^,(]+(\([^)]*\))?/g)
      .map((part) => {
        const c = part.trim();
        if (c === "*") return "t.*";
        if (c === "questions(count)") return "(select jsonb_build_array(jsonb_build_object('count', count(*))) from public.questions q where q.quiz_id = t.id) as questions";
        if (c.startsWith("games(") && table === "feedback") return "(select jsonb_build_object('title', g.title, 'pin', g.pin) from public.games g where g.id = t.game_id) as games";
        return `t.${name(c)}`;
      })
      .join(", ");
  }

  async function rest(method, table, url, claims, body, headers) {
    const params = [];
    const where = [];
    const order = [];
    for (const [key, value] of url.searchParams) {
      if (["select", "columns", "limit", "offset"].includes(key)) continue;
      if (key === "order") {
        for (const o of value.split(",")) order.push(`t.${name(o.split(".")[0])} ${o.includes(".desc") ? "desc" : "asc"}`);
        continue;
      }
      const [, op, operand] = /^(eq|neq|is)\.(.*)$/.exec(value) ?? [];
      if (!op) throw Object.assign(new Error(`This stand-in does not know the filter ${key}=${value}`), { code: "PGRST100" });
      if (op === "is") where.push(`t.${name(key)} is ${operand === "null" ? "null" : "not null"}`);
      else where.push(`t.${name(key)}::text ${op === "eq" ? "=" : "<>"} $${params.push(operand)}`);
    }
    const t = `public.${name(table)}`;
    const cond = where.length ? ` where ${where.join(" and ")}` : "";
    const back = columns(url.searchParams.get("select"), table);
    const wants = /return=representation/.test(headers.prefer ?? "");
    let rows;
    if (method === "GET") {
      rows = await as(claims, `select to_jsonb(r) as row from (select ${back} from ${t} t${cond}${order.length ? ` order by ${order.join(", ")}` : ""}) r`, params);
    } else if (method === "DELETE") {
      rows = await as(claims, `with t as (delete from ${t} t${cond} returning *) select to_jsonb(r) as row from (select ${back} from t) r`, params);
    } else {
      const list = Array.isArray(body) ? body : [body];
      const keys = [...new Set(list.flatMap(Object.keys))].map(name);
      const from = `jsonb_populate_recordset(null::${t}, $${params.push(JSON.stringify(list))}::jsonb)`;
      const write =
        method === "POST"
          ? `insert into ${t} (${keys.join(", ")}) select ${keys.join(", ")} from ${from}`
          : `update ${t} t set (${keys.join(", ")}) = (select ${keys.length > 1 ? "" : "row("}${keys.map((k) => `n.${k}`).join(", ")}${keys.length > 1 ? "" : ")"} from ${from} n)${cond}`;
      if (!wants) {
        await as(claims, write, params);
        return [method === "POST" ? 201 : 204, null];
      }
      rows = await as(claims, `${write} returning *`, params);
      rows = rows.map((row) => ({ row }));
    }
    const out = rows.map((r) => r.row);
    if (/pgrst\.object/.test(headers.accept ?? "")) {
      return out.length === 1 ? [200, out[0]] : [406, { code: "PGRST116", message: "Not a single row", details: `The result contains ${out.length} rows` }];
    }
    return [method === "POST" ? 201 : 200, out];
  }

  async function storage(method, path, claims, raw, headers) {
    if (path.startsWith("object/public/")) {
      const file = files.get(path.slice("object/public/".length));
      return file ? [200, file.bytes, file.type] : [404, { message: "Object not found" }];
    }
    const [, bucket, ...rest] = path.split("/");
    if (method === "DELETE") {
      for (const p of JSON.parse(raw.toString()).prefixes) files.delete(`${bucket}/${p}`);
      return [200, []];
    }
    const key = rest.join("/");
    // The row decides who may upload, exactly as in Supabase.
    await as(claims, "insert into storage.objects (bucket_id, name, owner_id) values ($1, $2, $3)", [bucket, key, claims?.sub ?? null]);
    files.set(`${bucket}/${key}`, { bytes: raw, type: headers["content-type"] });
    return [200, { Key: `${bucket}/${key}`, path: key }];
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const send = (status, body, type = "application/json") => {
      res.writeHead(status, {
        "content-type": type,
        "access-control-allow-origin": "*",
        "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "*",
        "access-control-allow-methods": "*",
        "access-control-max-age": "600",
      });
      res.end(body === null && status === 204 ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };
    if (req.method === "OPTIONS") return send(204, null);
    try {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const raw = Buffer.concat(chunks);
      const claims = readToken(req.headers.authorization?.replace("Bearer ", ""));
      const [, area, , ...parts] = url.pathname.split("/");
      const path = decodeURIComponent(parts.join("/"));
      if (area === "storage") return send(...(await storage(req.method, path, claims, raw, req.headers)));
      const body = raw.length ? JSON.parse(raw.toString()) : {};
      if (area === "auth") return send(...(await auth(path, url, claims, body)));
      if (path.startsWith("rpc/")) return send(...(await rpc(claims, path.slice(4), body)));
      return send(...(await rest(req.method, path, url, claims, body, req.headers)));
    } catch (e) {
      send(e.code === "42501" ? 403 : 400, { code: e.code ?? "XX000", message: e.message, details: e.detail ?? null, hint: null });
    }
  });

  // Live updates ---------------------------------------------------------------

  const sockets = new WebSocketServer({ server, path: "/realtime/v1/websocket" });
  const channels = new Set();
  sockets.on("connection", (ws) => {
    const say = (join, ref, topic, event, payload) => ws.readyState === 1 && ws.send(JSON.stringify([join, ref, topic, event, payload]));
    ws.on("message", (data) => {
      const [join, ref, topic, event, payload] = JSON.parse(data.toString());
      if (event === "phx_join") {
        const wanted = (payload.config?.postgres_changes ?? []).map((c, i) => ({ ...c, id: i + 1 }));
        channels.add({ ws, say, join, topic, wanted, claims: readToken(payload.access_token) });
        say(join, ref, topic, "phx_reply", { status: "ok", response: { postgres_changes: wanted } });
        say(join, null, topic, "system", { status: "ok", extension: "postgres_changes", channel: topic.replace("realtime:", ""), message: "Subscribed to PostgreSQL" });
        return;
      }
      if (event === "phx_leave") for (const c of channels) if (c.ws === ws && c.topic === topic) channels.delete(c);
      if (event === "access_token") for (const c of channels) if (c.ws === ws && c.topic === topic) c.claims = readToken(payload.access_token) ?? c.claims;
      if (ref) say(join, ref, topic, "phx_reply", { status: "ok", response: {} });
    });
    ws.on("close", () => {
      for (const c of channels) if (c.ws === ws) channels.delete(c);
    });
  });

  await db.listen("changes", async (text) => {
    const { table, type, id } = JSON.parse(text);
    for (const c of channels) {
      const wanted = c.wanted.filter((w) => w.table === table && (w.event === "*" || w.event === type));
      if (!wanted.length) continue;
      let record = {};
      if (type !== "DELETE") {
        // Only what this reader may see, as in Supabase.
        const [row] = await as(c.claims, `select to_jsonb(t) as row from public.${name(table)} t where id = $1`, [id]).catch(() => []);
        if (!row) continue;
        record = row.row;
      }
      const ids = wanted
        .filter((w) => {
          const [, column, value] = /^(\w+)=eq\.(.*)$/.exec(w.filter ?? "") ?? [];
          return type === "DELETE" || !column || String(record[column]) === value;
        })
        .map((w) => w.id);
      if (!ids.length) continue;
      const cols = Object.keys(record).map((n) => ({ name: n, type: "json" }));
      c.say(c.join, null, c.topic, "postgres_changes", {
        ids,
        data: { schema: "public", table, type, commit_timestamp: new Date().toISOString(), columns: cols.length ? cols : [{ name: "id", type: "uuid" }], record, old_record: { id }, errors: null },
      });
    }
  });

  await new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
  return {
    url: `http://localhost:${port}`,
    key: KEY,
    close: async () => {
      sockets.clients.forEach((c) => c.terminate());
      sockets.close();
      server.close();
      await db.close();
    },
  };
}
