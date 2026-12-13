import { chmod, link, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';

const [source, output] = process.argv.slice(2);
if (!source || !output || resolve(source)===resolve(output)) throw Error('Use a source SQLite file and a new destination file.');
const absolute = resolve(output);
await mkdir(dirname(absolute),{recursive:true,mode:0o700});
// Keep partial backups private and publish only a verified file, without replacing an existing path.
const directory=await mkdtemp(join(dirname(absolute),'.tmc-backup-'));
try {
  const candidate=join(directory,'backup.sqlite');
  const db = new DatabaseSync(source,{readOnly:true});
  try { await backup(db,candidate); } finally { db.close(); }
  const restored = new DatabaseSync(candidate,{readOnly:true});
  try {
    if (restored.prepare('PRAGMA integrity_check').get().integrity_check!=='ok') throw Error('Backup failed integrity verification.');
    restored.prepare('SELECT count(*) FROM revision').get();
  } finally { restored.close(); }
  await chmod(candidate,0o600);
  await link(candidate,absolute);
  console.log('Verified SQLite backup ' + basename(absolute));
} finally { await rm(directory,{recursive:true,force:true}); }
