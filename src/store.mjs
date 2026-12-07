import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function contentStore(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3500;');
  db.exec('CREATE TABLE IF NOT EXISTS draft (path TEXT PRIMARY KEY, version INTEGER NOT NULL, data TEXT NOT NULL, actor TEXT NOT NULL, saved_at TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS revision (id INTEGER PRIMARY KEY, actor TEXT NOT NULL, published_at TEXT NOT NULL, restore_of INTEGER REFERENCES revision(id), data TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS publication (id INTEGER PRIMARY KEY CHECK(id=1), revision_id INTEGER REFERENCES revision(id));' +
    'CREATE TABLE IF NOT EXISTS submission (id TEXT PRIMARY KEY, kind TEXT NOT NULL, received_at TEXT NOT NULL, data TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS contact_delivery (id TEXT PRIMARY KEY REFERENCES submission(id), attempts INTEGER NOT NULL DEFAULT 0, retry_at INTEGER NOT NULL DEFAULT 0, notified_at INTEGER);' +
    'INSERT OR IGNORE INTO publication (id,revision_id) VALUES(1,NULL);');

  const current = db.prepare('SELECT r.id, r.data FROM publication p LEFT JOIN revision r ON r.id=p.revision_id WHERE p.id=1');
  const drafts = db.prepare('SELECT * FROM draft ORDER BY path');
  const draft = db.prepare('SELECT * FROM draft WHERE path=?');
  const insert = db.prepare('INSERT INTO revision (actor,published_at,restore_of,data) VALUES (?,?,?,?) RETURNING id');
  const pointTo = db.prepare('UPDATE publication SET revision_id=? WHERE id=1');
  const writeDraft = db.prepare('INSERT INTO draft(path,version,data,actor,saved_at) VALUES(?,?,?,?,?) ON CONFLICT(path) DO UPDATE SET version=excluded.version,data=excluded.data,actor=excluded.actor,saved_at=excluded.saved_at');
  const selectRevision = db.prepare('SELECT data FROM revision WHERE id=?');
  const iso = () => new Date().toISOString();
  const conflict = () => Object.assign(Error('Content has changed. Reload before continuing.'), { status: 409 });
  const transactional = action => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };

  return {
    published() {
      const { id, data } = current.get();
      return { id: id ?? 0, documents: data ? JSON.parse(data) : {} };
    },
    draft(path) {
      const result = draft.get(path);
      return result ? { version: result.version, document: JSON.parse(result.data), savedAt: result.saved_at } :
        { version: 0, document: this.published().documents[path] ?? null };
    },
    save(path, expected, document, actor) {
      return transactional(() => {
        const version = draft.get(path)?.version ?? 0;
        if (version !== expected) throw conflict();
        writeDraft.run(path, version + 1, JSON.stringify(document), actor, iso());
        return { version: version + 1 };
      });
    },
    discard(path, expected, actor) {
      return transactional(() => {
        const version = draft.get(path)?.version ?? 0;
        if (version !== expected) throw conflict();
        const data = this.published().documents[path] ?? { changes: {}, sections: [], order: [], seo: {} };
        writeDraft.run(path, version + 1, JSON.stringify(data), actor, iso());
        return { version: version + 1, document: data };
      });
    },
    publish(path, expectedRevision, expectedDraft, actor) {
      return transactional(() => {
        const published = this.published();
        const record = draft.get(path);
        if (published.id !== expectedRevision || (record?.version ?? 0) !== expectedDraft) throw conflict();
        if (!record) throw Object.assign(Error('Save the draft before publishing.'), { status: 409 });
        const documents = { ...published.documents, [path]: JSON.parse(record.data) };
        const { id } = insert.get(actor, iso(), null, JSON.stringify(documents));
        pointTo.run(id);
        return { id };
      });
    },
    revisions() {
      return db.prepare('SELECT id, published_at, actor, restore_of FROM revision ORDER BY id DESC LIMIT 100').all();
    },
    restore(id, expected, actor) {
      return transactional(() => {
        const published = this.published();
        if (published.id !== expected) throw conflict();
        const revision = id === 0 ? { data: '{}' } : selectRevision.get(id);
        if (!revision) throw Object.assign(Error('Revision not found.'), { status: 404 });
        const updated = insert.get(actor, iso(), id || null, revision.data);
        pointTo.run(updated.id);
        return updated;
      });
    },
    receive(id, kind, payload) {
      return transactional(() => {
        const added=db.prepare('INSERT OR IGNORE INTO submission (id,kind,received_at,data) VALUES(?,?,?,?)')
          .run(id,kind,iso(),JSON.stringify(payload)).changes===1;
        if(added && kind==='contact') db.prepare('INSERT INTO contact_delivery(id) VALUES(?)').run(id);
        return added;
      });
    },
    hasSubmission(id) { return Boolean(db.prepare('SELECT 1 FROM submission WHERE id=?').get(id)); },
    pendingContact(now) {
      // Keep automatic retries inside Resend's 24-hour idempotency window.
      const earliest = new Date(now - 23 * 60 * 60_000).toISOString();
      return db.prepare('SELECT s.id,s.data,j.attempts FROM contact_delivery j JOIN submission s USING(id) ' +
        'WHERE j.notified_at IS NULL AND j.attempts<10 AND j.retry_at<=? AND s.received_at>? ' +
        'ORDER BY j.retry_at LIMIT 10').all(now,earliest);
    },
    completeContact(id,now) { db.prepare('UPDATE contact_delivery SET notified_at=? WHERE id=?').run(now,id); },
    retryContact(id,when) { db.prepare('UPDATE contact_delivery SET attempts=attempts+1,retry_at=? WHERE id=?').run(when,id); },
    export() { return { publication: this.published(), drafts: drafts.all(), revisions: db.prepare('SELECT * FROM revision').all() }; },
    close() { db.close(); }
  };
}
