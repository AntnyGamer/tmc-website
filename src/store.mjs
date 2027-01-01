import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

export function contentStore(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA journal_size_limit=16777216; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3500;');
  db.exec('CREATE TABLE IF NOT EXISTS draft (path TEXT PRIMARY KEY, version INTEGER NOT NULL, data TEXT NOT NULL, actor TEXT NOT NULL, saved_at TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS revision (id INTEGER PRIMARY KEY, actor TEXT NOT NULL, published_at TEXT NOT NULL, restore_of INTEGER REFERENCES revision(id), data TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS publication (id INTEGER PRIMARY KEY CHECK(id=1), revision_id INTEGER REFERENCES revision(id));' +
    'CREATE TABLE IF NOT EXISTS submission (id TEXT PRIMARY KEY, kind TEXT NOT NULL, received_at TEXT NOT NULL, data TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS contact_delivery (id TEXT PRIMARY KEY REFERENCES submission(id), attempts INTEGER NOT NULL DEFAULT 0, retry_at INTEGER NOT NULL DEFAULT 0, notified_at INTEGER);' +
    'CREATE INDEX IF NOT EXISTS submission_received_at ON submission(received_at DESC);' +
    'CREATE INDEX IF NOT EXISTS contact_delivery_pending ON contact_delivery(retry_at) WHERE notified_at IS NULL AND attempts<10;' +
    'CREATE TABLE IF NOT EXISTS uploaded_media (file TEXT PRIMARY KEY,name TEXT NOT NULL,kind TEXT NOT NULL,width INTEGER NOT NULL,height INTEGER NOT NULL,sizes TEXT NOT NULL,bytes INTEGER NOT NULL,alt TEXT NOT NULL,archived INTEGER NOT NULL DEFAULT 0);' +
    'CREATE TABLE IF NOT EXISTS section_template (id TEXT PRIMARY KEY, actor TEXT NOT NULL, saved_at TEXT NOT NULL, data TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS analytics_event (id TEXT PRIMARY KEY, expires INTEGER NOT NULL);' +
    'CREATE INDEX IF NOT EXISTS analytics_event_expires ON analytics_event(expires);' +
    'CREATE TABLE IF NOT EXISTS fundraising_cache (id INTEGER PRIMARY KEY CHECK(id=1), amount INTEGER NOT NULL, refreshed INTEGER NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS sitemap_state (url TEXT PRIMARY KEY, digest TEXT NOT NULL, modified TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS article_schedule (path TEXT PRIMARY KEY, version INTEGER NOT NULL, due TEXT NOT NULL, actor TEXT NOT NULL, failure TEXT);' +
    'CREATE TABLE IF NOT EXISTS manual_redirect (source TEXT PRIMARY KEY, target TEXT NOT NULL, status INTEGER NOT NULL CHECK(status IN (301,302,307,308)));' +
    'CREATE TABLE IF NOT EXISTS submission_read (id TEXT PRIMARY KEY REFERENCES submission(id) ON DELETE CASCADE, read_at TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS link_scan (id INTEGER PRIMARY KEY CHECK(id=1), token TEXT, started TEXT, completed TEXT, failure TEXT, cursor INTEGER NOT NULL DEFAULT 0, result TEXT);' +
    'CREATE TABLE IF NOT EXISTS automation_signal (id TEXT PRIMARY KEY, event TEXT NOT NULL, occurred TEXT NOT NULL);' +
    'CREATE INDEX IF NOT EXISTS automation_signal_occurred ON automation_signal(occurred);' +
    'INSERT OR IGNORE INTO link_scan(id) VALUES(1);' +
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
  const removeSchedule=db.prepare('DELETE FROM article_schedule WHERE path=?');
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
  function signal(id,event){
    db.prepare('DELETE FROM automation_signal WHERE occurred<?').run(new Date(Date.now()-14*86400_000).toISOString());
    db.prepare('INSERT OR IGNORE INTO automation_signal(id,event,occurred) VALUES(?,?,?)').run(id,event,iso());
  }
  function publishDocuments(documents,changes,actor){
    if(!changes.length)return null;
    const next={...documents,...Object.fromEntries(changes.map(({path,document})=>[path,document]))};
    const {id}=insert.get(actor,iso(),null,JSON.stringify(next));
    pointTo.run(id);
    for(const {path} of changes){
      if(next[path]?.page?.article&&next[path].page.visibility==='public'&&documents[path]?.page?.visibility!=='public'){
        signal('article:'+path,'article_published');
      }
    }
    return {id};
  }
  function publishDocument(path,documents,document,actor,prepare=doc=>doc){
    const result=publishDocuments(documents,[{path,document:prepare(document,documents)}],actor);
    removeSchedule.run(path);
    return result;
  }
  return {
    fundraisingCache() { return db.prepare('SELECT amount,refreshed FROM fundraising_cache WHERE id=1').get(); },
    saveFundraisingCache(amount,refreshed) {
      db.prepare('INSERT INTO fundraising_cache(id,amount,refreshed) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET amount=excluded.amount,refreshed=excluded.refreshed').run(amount,refreshed);
    },
    automationSignals() {
      return db.prepare('SELECT id,event,occurred FROM automation_signal WHERE occurred>=? ORDER BY occurred DESC LIMIT 500')
        .all(new Date(Date.now()-14*86400_000).toISOString());
    },
    redirect(source) { return db.prepare('SELECT * FROM manual_redirect WHERE source=?').get(source); },
    redirects() { return db.prepare('SELECT * FROM manual_redirect ORDER BY source').all(); },
    saveRedirect(source,target,status) {
      db.prepare('INSERT INTO manual_redirect(source,target,status) VALUES(?,?,?) ON CONFLICT(source) DO UPDATE SET target=excluded.target,status=excluded.status')
        .run(source,target,status);
    },
    removeRedirect(source) { return db.prepare('DELETE FROM manual_redirect WHERE source=?').run(source).changes===1; },
    linkScan() {
      const {token,started,completed,failure,result}=db.prepare('SELECT * FROM link_scan WHERE id=1').get();
      return {running:Boolean(token&&Date.parse(started)>Date.now()-30*60_000),started,completed,failure,result:result?JSON.parse(result):null};
    },
    claimLinkScan(token,scheduled) {
      const now=Date.now(), stale=new Date(now-30*60_000).toISOString();
      const earliest=new Date(now-(scheduled?24*3600_000:2*60_000)).toISOString();
      return db.prepare('UPDATE link_scan SET token=?,started=?,failure=NULL WHERE id=1 '+
        'AND (token IS NULL OR started<=?) AND (started IS NULL OR started<=?) RETURNING cursor')
        .get(token,new Date(now).toISOString(),stale,earliest);
    },
    completeLinkScan(token,result,cursor) {
      db.prepare('UPDATE link_scan SET token=NULL,completed=?,result=?,cursor=? WHERE id=1 AND token=?')
        .run(iso(),JSON.stringify(result),cursor,token);
    },
    failLinkScan(token,message='The scan was interrupted. Try again.') {
      db.prepare('UPDATE link_scan SET token=NULL,failure=? WHERE id=1 AND token=?').run(message,token);
    },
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
    sitemapState(entries) {
      return transactional(()=>{
        const previous=new Map(db.prepare('SELECT * FROM sitemap_state').all().map(row=>[row.url,row]));
        const upsert=db.prepare('INSERT INTO sitemap_state(url,digest,modified) VALUES(?,?,?) ON CONFLICT(url) DO UPDATE SET digest=excluded.digest,modified=excluded.modified');
        const dates=new Map(),digests={};
        for(const {url,digest:content,lastmod,milestone} of entries){
          const old=previous.get(url);
          // No milestone field means the card is absent. A null value means
          // the card exists but its feed has not returned a confirmed value.
          const known=milestone===null?old?.digest.split(':')[1]:milestone;
          const digest=known?content+':'+known:content;
          const modified=old?.digest===digest?(old.modified||lastmod||''):old?iso():(lastmod||'');
          if(old?.digest!==digest||old?.modified!==modified)upsert.run(url,digest,modified);
          digests[url]=digest;
          dates.set(url,modified);previous.delete(url);
        }
        if(previous.size){
          const remove=db.prepare('DELETE FROM sitemap_state WHERE url=?');
          for(const url of previous.keys())remove.run(url);
        }
        return {dates,digests};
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
        const record = draft.get(path);
        const version = record?.version ?? 0;
        if (version !== expected) throw conflict();
        // A repeated Save must not invalidate the version scheduled for publication.
        if (record && isDeepStrictEqual(JSON.parse(record.data), document)) return { version };
        writeDraft.run(path, version + 1, JSON.stringify(document), actor, iso());
        removeSchedule.run(path);
        return { version: version + 1 };
      });
    },
    discard(path, expected, actor, fallback) {
      return transactional(() => {
        const version = draft.get(path)?.version ?? 0;
        if (version !== expected) throw conflict();
        const data = this.published().documents[path] ?? fallback ?? { changes: {}, sections: [], order: [], seo: {} };
        writeDraft.run(path, version + 1, JSON.stringify(data), actor, iso());
        removeSchedule.run(path);
        return { version: version + 1, document: data };
      });
    },
    createPublished(path, document, actor, prepare = draft => draft) {
      return transactional(() => {
        const published = this.published();
        if (draft.get(path) || Object.hasOwn(published.documents,path)) throw conflict();
        const data=JSON.stringify(document);
        writeDraft.run(path,1,data,actor,iso());
        return publishDocument(path,published.documents,JSON.parse(data),actor,prepare);
      });
    },
    publish(path,expectedRevision,expectedDraft,actor,prepare=doc=>doc,same=isDeepStrictEqual) {
      return this.publishDrafts([{path,version:expectedDraft,same,prepare}],expectedRevision,actor);
    },
    publishDrafts(entries,expectedRevision,actor) {
      return transactional(()=>{
        const published=this.published();
        if(published.id!==expectedRevision)throw conflict();
        const changes=[];
        for(const {path,version,same,prepare=doc=>doc} of entries){
          const record=draft.get(path);
          if((record?.version??0)!==version)throw conflict();
          const current=published.documents[path];
          const document=record?JSON.parse(record.data):current;
          if(same(document,current,published.documents))continue;
          changes.push({path,document:prepare(document,published.documents)});
        }
        const result=publishDocuments(published.documents,changes,actor);
        for(const {path} of entries)removeSchedule.run(path);
        return {id:result?.id??published.id,changed:changes.map(({path})=>path)};
      });
    },
    articleSchedules() { return db.prepare('SELECT * FROM article_schedule ORDER BY due,path').all(); },
    scheduleArticle(path,expected,due,actor,validate,previousDue) {
      return transactional(()=>{
        const record=draft.get(path);
        if(!record||record.version!==expected)throw conflict();
        if(previousDue!==undefined){
          const schedule=db.prepare('SELECT due FROM article_schedule WHERE path=?').get(path);
          if((schedule?.due??null)!==previousDue)throw conflict();
        }
        validate(JSON.parse(record.data),this.published().documents);
        db.prepare('INSERT INTO article_schedule(path,version,due,actor) VALUES(?,?,?,?) '+
          'ON CONFLICT(path) DO UPDATE SET version=excluded.version,due=excluded.due,actor=excluded.actor,failure=NULL').run(path,expected,due,actor);
        return {due};
      });
    },
    cancelSchedule(path,version,due) {
      const result=db.prepare('DELETE FROM article_schedule WHERE path=? AND version=? AND due=?').run(path,version,due);
      if(!result.changes)throw conflict();
      return true;
    },
    publishScheduled(now,prepare) {
      const pending=db.prepare('SELECT path FROM article_schedule WHERE failure IS NULL AND due<=? ORDER BY due,path LIMIT 10').all(now);
      let changes=0;
      for(const {path} of pending){
        changes+=transactional(()=>{
          const schedule=db.prepare('SELECT * FROM article_schedule WHERE path=? AND failure IS NULL AND due<=?').get(path,now);
          if(!schedule)return 0;
          const record=draft.get(path);
          const failed=message=>{
            db.prepare('UPDATE article_schedule SET failure=? WHERE path=?').run(message,path);
            return 0;
          };
          if(!record||record.version!==schedule.version)return failed('The scheduled draft changed.');
          const {documents}=this.published();
          let document;
          try{document=prepare(path,JSON.parse(record.data),documents);}
          catch(error){
            if(![400,404,409].includes(error.status))throw error;
            return failed(error.message);
          }
          publishDocument(path,documents,document,schedule.actor);
          return 1;
        });
      }
      return changes;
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
        db.exec("UPDATE article_schedule SET failure='Review the schedule after restoring a publication.' WHERE failure IS NULL");
        return updated;
      });
    },
    receive(id, kind, payload) {
      return transactional(() => {
        const added=db.prepare('INSERT OR IGNORE INTO submission (id,kind,received_at,data) VALUES(?,?,?,?)')
          .run(id,kind,iso(),JSON.stringify(payload)).changes===1;
        if(added && ['contact','custom-notify'].includes(kind)) db.prepare('INSERT INTO contact_delivery(id) VALUES(?)').run(id);
        if(added&&['contact','custom-notify','custom-inbox'].includes(kind))signal('form:'+id,'website_form');
        return added;
      });
    },
    formInbox(before='9999',limit=20,{search='',read='',kind=''}={}) {
      return db.prepare(`SELECT s.id,s.received_at,s.data,s.kind,r.read_at,j.notified_at
        FROM submission s LEFT JOIN submission_read r ON s.id=r.id LEFT JOIN contact_delivery j ON s.id=j.id
        WHERE s.kind IN ('custom-inbox','custom-notify','custom-preview','contact','contact-preview')
        AND (?!='read' OR r.read_at IS NOT NULL) AND (?!='unread' OR r.read_at IS NULL)
        AND (?='' OR s.kind=?) AND (?='' OR instr(lower(s.data),?)>0)
        AND s.received_at||s.id<? ORDER BY s.received_at DESC,s.id DESC LIMIT ?`)
        .all(read,read,kind,kind,search,search,before,limit).map(({id,received_at,data,kind,read_at,notified_at})=>{
          const item=JSON.parse(data);
          const body=kind.startsWith('contact')?{title:'Contact form',answers:[
            {label:'Name',value:[item.firstName,item.lastName].filter(Boolean).join(' ')},{label:'Email',value:item.email},
            {label:'Inquiry',value:item.inquiry},{label:'Message',value:item.message}
          ]}:item;
          return {id,receivedAt:received_at,kind,readAt:read_at,notifiedAt:notified_at,...body};
        });
    },
    markSubmission(id,read) {
      if(read)return db.prepare(`INSERT INTO submission_read(id,read_at)
        SELECT id,? FROM submission WHERE id=? AND kind IN ('custom-inbox','custom-notify','custom-preview','contact','contact-preview')
        ON CONFLICT(id) DO UPDATE SET read_at=excluded.read_at`).run(iso(),id).changes===1;
      return db.prepare('DELETE FROM submission_read WHERE id=?').run(id).changes===1;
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
    export() { return { publication:this.published(),drafts:drafts.all(),revisions:db.prepare('SELECT * FROM revision').all(),media:this.mediaList(),templates:this.templates(),redirects:this.redirects(),articleSchedules:this.articleSchedules() }; },
    close() { db.close(); }
  };
}
