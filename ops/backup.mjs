import { mkdir, open } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';

const [source, output] = process.argv.slice(2);
if (!source || !output || resolve(source)===resolve(output)) throw Error('Use a source SQLite file and a new destination file.');
const absolute = resolve(output);
await mkdir(dirname(absolute),{recursive:true,mode:0o700});
const db = new DatabaseSync(source,{readOnly:true});
try {
  // Reserve a new private file; never follow or overwrite an existing destination.
  const target=await open(absolute,'wx',0o600);
  await target.close();
  await backup(db,absolute);
} finally { db.close(); }
const restored = new DatabaseSync(absolute,{readOnly:true});
try {
  if (restored.prepare('PRAGMA integrity_check').get().integrity_check!=='ok') throw Error('Backup failed integrity verification.');
  restored.prepare('SELECT count(*) FROM revision').get();
  console.log('Verified SQLite backup ' + basename(absolute));
} finally { restored.close(); }
