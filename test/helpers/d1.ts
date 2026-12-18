// A small D1 stand-in over Node's built-in SQLite, with the real migrations applied, for route tests.
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

type Value = string | number | null;

export function testD1(): D1Database {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync('migrations').sort()) db.exec(readFileSync(`migrations/${f}`, 'utf8'));
  const statement = (sql: string, args: Value[] = []) => ({
    bind: (...a: Value[]) => statement(sql, a),
    async run() {
      const r = db.prepare(sql).run(...args);
      return { success: true, meta: { changes: Number(r.changes) } };
    },
    async first<T>() { return (db.prepare(sql).get(...args) ?? null) as T | null; },
    async all<T>() { return { results: db.prepare(sql).all(...args) as T[], success: true }; },
  });
  return {
    prepare: (sql: string) => statement(sql),
    async batch(stmts: { run(): Promise<unknown> }[]) { const out = []; for (const s of stmts) out.push(await s.run()); return out; },
  } as unknown as D1Database;
}
