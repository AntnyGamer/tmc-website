import { createWebsite } from '../server.mjs';
const { app }=createWebsite({fetcher:async()=>Response.json({items:[]})});
app.listen(4179,'127.0.0.1');
