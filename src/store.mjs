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
    'CREATE TABLE IF NOT EXISTS uploaded_media (file TEXT PRIMARY KEY,name TEXT NOT NULL,kind TEXT NOT NULL,width INTEGER NOT NULL,height INTEGER NOT NULL,sizes TEXT NOT NULL,bytes INTEGER NOT NULL,alt TEXT NOT NULL,archived INTEGER NOT NULL DEFAULT 0);' +
    'CREATE TABLE IF NOT EXISTS section_template (id TEXT PRIMARY KEY, actor TEXT NOT NULL, saved_at TEXT NOT NULL, data TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS analytics_event (id TEXT PRIMARY KEY, expires INTEGER NOT NULL);' +
    'CREATE INDEX IF NOT EXISTS analytics_event_expires ON analytics_event(expires);' +
    'CREATE TABLE IF NOT EXISTS sitemap_state (url TEXT PRIMARY KEY, digest TEXT NOT NULL, modified TEXT NOT NULL);' +
    'INSERT OR IGNORE INTO publication (id,revision_id) VALUES(1,NULL);');

  const publicationId = db.prepare('SELECT revision_id FROM publication WHERE id=1');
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

  const mediaData = item => item && ({...item,sizes:JSON.parse(item.sizes),archived:Boolean(item.archived)});
  return {
    claimAnalyticsEvent(id,now) {
      db.prepare('DELETE FROM analytics_event WHERE expires<=?').run(now);
      return db.prepare('INSERT OR IGNORE INTO analytics_event(id,expires) VALUES(?,?)').run(id,now+86400_000).changes===1;
    },
    mediaItem(file) { return mediaData(db.prepare('SELECT * FROM uploaded_media WHERE file=?').get(file)); },
    mediaList() { return db.prepare('SELECT * FROM uploaded_media ORDER BY archived,name').all().map(mediaData); },
    saveMedia({file,name,kind,width,height,sizes,bytes,alt}) {
      db.prepare('INSERT INTO uploaded_media(file,name,kind,width,height,sizes,bytes,alt) VALUES(?,?,?,?,?,?,?,?) ' +
        'ON CONFLICT(file) DO UPDATE SET archived=0').run(file,name,kind,width,height,JSON.stringify(sizes),bytes,alt);
      return this.mediaItem(file);
    },
    updateMedia(file,{name,alt,archived}) {
      db.prepare('UPDATE uploaded_media SET name=?,alt=?,archived=? WHERE file=?').run(name,alt,archived?1:0,file);
      return this.mediaItem(file);
    },
    updateMediaBatch(files, archived) {
      return transactional(()=>{
        const update=db.prepare('UPDATE uploaded_media SET archived=? WHERE file=?');
        for (const file of files) {
          if (!this.mediaItem(file)) throw Object.assign(Error('An uploaded asset was not found.'),{status:404});
          if (archived && this.usesMedia(file)) throw Object.assign(Error('An asset is used in a template, draft or retained publication.'),{status:409});
          update.run(archived?1:0,file);
        }
      });
    },
    templates() {
      return db.prepare('SELECT id,data FROM section_template ORDER BY saved_at DESC').all()
        .map(({id,data})=>({id,...JSON.parse(data)}));
    },
    saveTemplate(id, template, actor) {
      return transactional(()=>{
        if(db.prepare('SELECT count(*) AS total FROM section_template').get().total>=40) {
          throw Object.assign(Error('The shared library already has 40 templates.'),{status:409});
        }
        db.prepare('INSERT INTO section_template(id,actor,saved_at,data) VALUES(?,?,?,?)').run(id,actor,iso(),JSON.stringify(template));
        return id;
      });
    },
    removeTemplate(id) { return db.prepare('DELETE FROM section_template WHERE id=?').run(id).changes===1; },
    usesMedia(file) {
      const sizes=this.mediaItem(file)?.sizes??[];
      const filenames=[file,...sizes.map(([name])=>name)];
      const used=db.prepare('SELECT 1 FROM draft WHERE instr(data,?)>0 UNION ALL SELECT 1 FROM revision WHERE instr(data,?)>0 '+
        'UNION ALL SELECT 1 FROM section_template WHERE instr(data,?)>0 LIMIT 1');
      return filenames.some(name=>{
        const path=JSON.stringify('/uploads/'+name);
        return Boolean(used.get(path,path,path));
      });
    },
    publicationId() { return publicationId.get().revision_id ?? 0; },
    published() {
      const { id, data } = current.get();
      return { id: id ?? 0, documents: data ? JSON.parse(data) : {} };
    },
    sitemapDates(entries,deferred=new Set()) {
      return transactional(()=>{
        const previous=new Map(db.prepare('SELECT * FROM sitemap_state').all().map(row=>[row.url,row]));
        const upsert=db.prepare('INSERT INTO sitemap_state(url,digest,modified) VALUES(?,?,?) ON CONFLICT(url) DO UPDATE SET digest=excluded.digest,modified=excluded.modified');
        const dates=new Map();
        for(const {url,digest,lastmod} of entries){
          const old=previous.get(url);
          const modified=old?.digest===digest?old.modified:old?iso():(lastmod||'');
          if(deferred.has(url)){dates.set(url,old?.modified??lastmod??'');previous.delete(url);continue;}
          if(old?.digest!==digest)upsert.run(url,digest,modified);
          dates.set(url,modified);previous.delete(url);
        }
        for(const url of previous.keys())db.prepare('DELETE FROM sitemap_state WHERE url=?').run(url);
        return dates;
      });
    },
    draft(path) {
      const result = draft.get(path);
      return result ? { version: result.version, document: JSON.parse(result.data), savedAt: result.saved_at } :
        { version: 0, document: this.published().documents[path] ?? null };
    },
    draftDocuments() { return Object.fromEntries(drafts.all().map(row=>[row.path,JSON.parse(row.data)])); },
    save(path, expected, document, actor) {
      return transactional(() => {
        const version = draft.get(path)?.version ?? 0;
        if (version !== expected) throw conflict();
        writeDraft.run(path, version + 1, JSON.stringify(document), actor, iso());
        return { version: version + 1 };
      });
    },
    discard(path, expected, actor, fallback) {
      return transactional(() => {
        const version = draft.get(path)?.version ?? 0;
        if (version !== expected) throw conflict();
        const data = this.published().documents[path] ?? fallback ?? { changes: {}, sections: [], order: [], seo: {} };
        writeDraft.run(path, version + 1, JSON.stringify(data), actor, iso());
        return { version: version + 1, document: data };
      });
    },
    publish(path, expectedRevision, expectedDraft, actor, prepare = draft => draft) {
      return transactional(() => {
        const published = this.published();
        const record = draft.get(path);
        if (published.id !== expectedRevision || (record?.version ?? 0) !== expectedDraft) throw conflict();
        if (!record) throw Object.assign(Error('Save the draft before publishing.'), { status: 409 });
        const documents = { ...published.documents, [path]: prepare(JSON.parse(record.data), published.documents) };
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
        if(added && ['contact','custom-notify'].includes(kind)) db.prepare('INSERT INTO contact_delivery(id) VALUES(?)').run(id);
        return added;
      });
    },
    formInbox(before='9999',limit=20) {
      return db.prepare("SELECT id, received_at, data FROM submission WHERE kind IN ('custom-inbox','custom-notify','custom-preview') "+
        'AND received_at||id<? ORDER BY received_at DESC,id DESC LIMIT ?').all(before,limit)
        .map(({id,received_at,data})=>({id,receivedAt:received_at,...JSON.parse(data)}));
    },
    hasSubmission(id) { return Boolean(db.prepare('SELECT 1 FROM submission WHERE id=?').get(id)); },
    pendingContact(now) {
      // Keep automatic retries inside Resend's 24-hour idempotency window.
      const earliest = new Date(now - 23 * 60 * 60_000).toISOString();
      return db.prepare('SELECT s.id,s.kind,s.data,j.attempts FROM contact_delivery j JOIN submission s USING(id) ' +
        'WHERE j.notified_at IS NULL AND j.attempts<10 AND j.retry_at<=? AND s.received_at>? ' +
        'ORDER BY j.retry_at LIMIT 10').all(now,earliest);
    },
    completeContact(id,now) { db.prepare('UPDATE contact_delivery SET notified_at=? WHERE id=?').run(now,id); },
    retryContact(id,when) { db.prepare('UPDATE contact_delivery SET attempts=attempts+1,retry_at=? WHERE id=?').run(when,id); },
    export() { return { publication:this.published(),drafts:drafts.all(),revisions:db.prepare('SELECT * FROM revision').all(),media:this.mediaList(),templates:this.templates() }; },
    close() { db.close(); }
  };
}
