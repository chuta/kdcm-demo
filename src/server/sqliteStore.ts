// SQLite persistence for the demo (DECISIONS D28). Reads are served from memory; every write
// goes to SQLite in the same transaction. The audit table rejects UPDATE and DELETE.
import Database from "better-sqlite3";
import { COLLECTION_NAMES, InMemoryStore, type Collections, type CollectionName, type Snapshot } from "../domain/store";
import type { AuditEvent, MarketConfig } from "../domain/types";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS entities (collection TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (collection, id));
CREATE TABLE IF NOT EXISTS config (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS seqs (name TEXT PRIMARY KEY, n INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS audit_events (
  seq INTEGER PRIMARY KEY, at TEXT NOT NULL, actor_id TEXT NOT NULL, role TEXT NOT NULL, action TEXT NOT NULL,
  entity TEXT NOT NULL, entity_id TEXT NOT NULL, before TEXT, after TEXT, note TEXT
);
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_events BEGIN SELECT RAISE(ABORT, 'audit events are append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_events BEGIN SELECT RAISE(ABORT, 'audit events are append-only'); END;
`;

export class SqliteStore extends InMemoryStore {
  private constructor(private readonly db: Database.Database, snapshot: Snapshot) {
    super(snapshot);
  }

  /** Open the database; if it is empty, load it from the seed snapshot. */
  static open(path: string, seed: () => Snapshot): SqliteStore {
    const db = new Database(path);
    db.pragma("journal_mode = WAL");
    db.exec(SCHEMA);
    const hasConfig = db.prepare("SELECT 1 FROM config WHERE id = 1").get();
    if (!hasConfig) {
      const snap = seed();
      const store = new SqliteStore(db, snap);
      db.transaction(() => store.writeAll(snap))();
      return store;
    }
    return new SqliteStore(db, SqliteStore.read(db));
  }

  private static read(db: Database.Database): Snapshot {
    const collections = Object.fromEntries(COLLECTION_NAMES.map((c) => [c, [] as unknown[]])) as Snapshot["collections"];
    for (const row of db.prepare("SELECT collection, json FROM entities").all() as { collection: CollectionName; json: string }[]) {
      (collections[row.collection] as unknown[]).push(JSON.parse(row.json));
    }
    const config = JSON.parse((db.prepare("SELECT json FROM config WHERE id = 1").get() as { json: string }).json) as MarketConfig;
    const audit = (db.prepare("SELECT * FROM audit_events ORDER BY seq").all() as Record<string, string | number | null>[]).map((r) => ({
      seq: r.seq as number, at: r.at as string, actorId: r.actor_id as string, role: r.role as AuditEvent["role"], action: r.action as string,
      entity: r.entity as string, entityId: r.entity_id as string, before: r.before ? JSON.parse(r.before as string) : null,
      after: r.after ? JSON.parse(r.after as string) : null, note: (r.note as string) ?? undefined,
    }));
    const seqs = Object.fromEntries((db.prepare("SELECT name, n FROM seqs").all() as { name: string; n: number }[]).map((r) => [r.name, r.n]));
    return { collections, config, audit, seqs };
  }

  private writeAll(snap: Snapshot) {
    for (const c of COLLECTION_NAMES) for (const o of snap.collections[c]) this.writeEntity(c, o as never);
    this.writeConfig(snap.config);
    for (const e of snap.audit) this.writeAudit(e);
    for (const [k, v] of Object.entries(snap.seqs)) this.db.prepare("INSERT OR REPLACE INTO seqs (name, n) VALUES (?, ?)").run(k, v);
  }

  private writeEntity<C extends CollectionName>(c: C, obj: Collections[C]) {
    this.db.prepare("INSERT OR REPLACE INTO entities (collection, id, json) VALUES (?, ?, ?)").run(c, (obj as { id: string }).id, JSON.stringify(obj));
  }
  private writeConfig(cfg: MarketConfig) {
    this.db.prepare("INSERT OR REPLACE INTO config (id, json) VALUES (1, ?)").run(JSON.stringify(cfg));
  }
  private writeAudit(e: AuditEvent) {
    this.db
      .prepare("INSERT INTO audit_events (seq, at, actor_id, role, action, entity, entity_id, before, after, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(e.seq, e.at, e.actorId, e.role, e.action, e.entity, e.entityId, JSON.stringify(e.before ?? null), JSON.stringify(e.after ?? null), e.note ?? null);
  }

  override put<C extends CollectionName>(c: C, obj: Collections[C]) {
    super.put(c, obj);
    this.writeEntity(c, obj);
  }
  override putConfig(cfg: MarketConfig) {
    super.putConfig(cfg);
    this.writeConfig(cfg);
  }
  override appendAudit(e: Omit<AuditEvent, "seq">) {
    const ev = super.appendAudit(e);
    this.writeAudit(ev);
    return ev;
  }
  override nextSeq(name: string) {
    const n = super.nextSeq(name);
    this.db.prepare("INSERT OR REPLACE INTO seqs (name, n) VALUES (?, ?)").run(name, n);
    return n;
  }
  override transaction<T>(fn: () => T): T {
    return this.db.transaction(() => super.transaction(fn))();
  }

  close() {
    this.db.close();
  }
}
