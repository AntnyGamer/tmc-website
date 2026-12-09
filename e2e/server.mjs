import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import { createWebsite } from '../server.mjs';
const uploadDirectory=mkdtempSync(join(tmpdir(),'tmc-browser-test-'));
const { app }=createWebsite({uploadDirectory,fetcher:async()=>Response.json({items:[]})});
app.listen(4179,'127.0.0.1');
process.once('exit',()=>rmSync(uploadDirectory,{recursive:true,force:true}));
