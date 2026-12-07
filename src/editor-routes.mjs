import { createHash, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Router, static as serveStatic } from 'express';
import { z } from 'zod';
import { documentSchema, emptyDocument } from './document.mjs';
import { pageEvents } from './events.mjs';
import { buildPage, media, seed } from './render.mjs';

const file = path => fileURLToPath(new URL('../' + path, import.meta.url));
const equals = (left, right) => timingSafeEqual(createHash('sha256').update(left).digest(), createHash('sha256').update(right).digest());
const version = z.number().int().nonnegative();
const writeDraft = z.strictObject({ path: z.string(), version, document: documentSchema });
const publication = z.strictObject({ path: z.string(), version, revision: version });
const restore = z.strictObject({ version, revision: version });
const discard = z.strictObject({ path: z.string(), version });
const bad = message => Object.assign(Error(message), { status: 400 });

function findPage(path) {
  if (typeof path !== 'string' || !Object.hasOwn(seed.pages, path)) throw Object.assign(Error('Page not found.'), { status: 404 });
  return seed.pages[path];
}

export function registerEditor(app, { store, key, allowLocal, getEvents }) {
  const router = Router();
  app.use('/_manage', router);
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('X-Robots-Tag', 'noindex, nofollow');
    const bearer = req.get('authorization') ?? '';
    const actor = req.get('x-tmc-actor') ?? '';
    const authenticated = key.length >= 32 && equals(bearer, 'Bearer ' + key) && /^\d{1,18}$/.test(actor);
    if (authenticated) {
      req.siteActor = actor;
      req.portal = true;
    } else if (allowLocal && ['127.0.0.1', '[::1]', 'localhost'].includes(req.hostname) &&
      req.socket.remoteAddress === '127.0.0.1' && !req.get('x-forwarded-for')) {
      req.siteActor = 'local-preview';
    } else return res.sendStatus(404);
    if (req.method === 'POST' && (!req.is('application/json') || req.get('sec-fetch-site') === 'cross-site' ||
      (!authenticated && req.get('origin') !== req.protocol + '://' + req.get('host')))) return res.sendStatus(403);
    res.set('X-Frame-Options', 'SAMEORIGIN');
    res.set('Content-Security-Policy', "default-src 'self'; base-uri 'none'; object-src 'none'; script-src 'self'; style-src 'self'; frame-ancestors 'self'; form-action 'none'; img-src 'self' data:; frame-src 'self'");
    next();
  });
  const parse = (schema, data) => {
    const result = schema.safeParse(data);
    if (!result.success) throw bad(result.error.issues[0]?.message ?? 'Invalid data.');
    return result.data;
  };
  const valid = (page, doc) => {
    try { buildPage(page, { document: doc, strict: true }); }
    catch (error) { throw bad(error.message); }
  };
  router.get('/', (_req, res) => res.sendFile('index.html', { root: file('editor/') }));
  router.get('/editor.js', (_req, res) => res.sendFile('editor.js', { root: file('editor/') }));
  router.get('/editor.css', (_req, res) => res.sendFile('editor.css', { root: file('editor/') }));
  router.get('/sortable.js', (_req, res) => res.sendFile('Sortable.min.js', { root: file('node_modules/sortablejs/') }));
  router.use('/assets/media', serveStatic(file('public/media/'), { index:false, redirect:false, fallthrough:false }));
  router.get('/index', (_req, res) => res.json({
    pages: Object.values(seed.pages).map(({ title, path }) => ({ title, path })),
    media: Object.keys(media).filter(name => !name.endsWith('.mp4'))
  }));
  router.get('/draft', (req, res) => {
    const page = findPage(req.query.path);
    const draft = store.draft(page.path);
    res.json({ ...draft, document: draft.document ?? emptyDocument(), revision: store.published().id });
  });
  router.post('/draft', (req, res) => {
    const payload = parse(writeDraft, req.body);
    const page = findPage(payload.path);
    valid(page, payload.document);
    res.json(store.save(page.path, payload.version, payload.document, req.siteActor));
  });
  router.post('/discard', (req, res) => {
    const payload = parse(discard, req.body);
    res.json(store.discard(findPage(payload.path).path, payload.version, req.siteActor));
  });
  router.post('/publish', (req, res) => {
    const payload = parse(publication, req.body);
    res.json(store.publish(findPage(payload.path).path, payload.revision, payload.version, req.siteActor));
  });
  router.get('/history', (_req, res) => res.json(store.revisions()));
  router.post('/restore', (req, res) => {
    const payload = parse(restore, req.body);
    return res.json(store.restore(payload.revision, payload.version, req.siteActor));
  });
  router.get('/export', (_req, res) => res.attachment('tmc-website-content.json').json(store.export()));
  router.get('/canvas', async (req, res) => {
    const page = findPage(req.query.path);
    const events = page.path === '/events' ? pageEvents(await getEvents()) : {};
    res.set('Content-Security-Policy', "default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'self'; form-action 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: https://portal.themoralcoalition.org; media-src 'self'; frame-src https://www.youtube-nocookie.com");
    res.type('html').send(buildPage(page, {
      document: req.query.base === 'true' ? null : store.draft(page.path).document, canvas: true, interactive: req.query.interactive === 'true',
      canvasBase: req.portal ? '/api/website/assets' : '', noindex: true, mode: 'preview', ...events
    }));
  });
  router.use((_req, res) => res.sendStatus(404));
}
