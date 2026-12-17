/**
 * Real SQLite D1-compatible adapter using Node 22 built-in `node:sqlite`.
 * Executes the exact production SQL migration (`migrations/0001_initial.sql`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function createTestD1() {
  const sqlite = new DatabaseSync(':memory:');
  const migrationPath = path.resolve(process.cwd(), 'migrations/0001_initial.sql');
  const sql = fs.readFileSync(migrationPath, 'utf8');
  sqlite.exec(sql);

  function createStatement(query) {
    let boundParams = [];
    const stmtApi = {
      bind(...params) {
        boundParams = params;
        return stmtApi;
      },
      async first() {
        const stmt = sqlite.prepare(query);
        const row = stmt.get(...boundParams);
        return row === undefined ? null : row;
      },
      async all() {
        const stmt = sqlite.prepare(query);
        const results = stmt.all(...boundParams);
        return { results, success: true };
      },
      async run() {
        const stmt = sqlite.prepare(query);
        const info = stmt.run(...boundParams);
        return {
          success: true,
          meta: {
            changes: Number(info.changes || 0),
            last_row_id: Number(info.lastInsertRowid || 0),
          },
        };
      },
      _execSync() {
        const stmt = sqlite.prepare(query);
        return stmt.run(...boundParams);
      },
    };
    return stmtApi;
  }

  return {
    sqlite,
    prepare(query) {
      return createStatement(query);
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const results = [];
        for (const s of statements) {
          const info = s._execSync();
          results.push({
            success: true,
            meta: { changes: Number(info.changes || 0) },
          });
        }
        sqlite.exec('COMMIT');
        return results;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
  };
}
