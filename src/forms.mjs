import { createHash } from 'node:crypto';
import { z } from 'zod';

const email = z.email().max(254).transform(value => value.toLowerCase());
const idempotency = z.uuid();
const name = z.string().trim().min(1).max(99);
const contact = z.strictObject({
  key: idempotency, firstName: name, lastName: z.string().trim().max(100),
  email, inquiry: z.enum(['','General inquiry','Volunteer','Partnership','Other']),
  message: z.string().trim().min(1).max(5000), website: z.literal(''), captcha: z.string().max(2048).optional()
});
const demo = z.strictObject({
  key: idempotency, firstName: name, lastName: name, email, birthdate: z.iso.date(),
  phone: z.string().max(16).regex(/^(?:\+[1-9]\d{6,14})?$/), address: z.string().trim().max(500),
  reason: z.string().trim().min(1).max(4900), subscribe: z.boolean(),
  acceptTerms: z.literal('2026-11-28-v8'), parentalPermissionAttested: z.boolean(),
  referral: z.string().regex(/^[2-9A-HJ-NP-Z]{8}$/i).nullable(),
  captcha: z.literal('')
});

export function registerForms(app, { store, mode, origin, delivery, trackContact }) {
  const attempts = new Map();
  function limited(ip, now) {
    if (attempts.size > 5000) for (const [key, set] of attempts) if (set.expires <= now) attempts.delete(key);
    if (attempts.size > 5000) return true;
    let set = attempts.get(ip);
    if (!set || set.expires <= now) {
      set = { count: 0, expires: now + 15 * 60_000 };
      attempts.set(ip, set);
    }
    return ++set.count > 12;
  }
  const handle = application => async (req, res) => {
    res.set('Cache-Control','no-store');
    if (mode !== 'preview' && (application || !delivery)) return res.status(503).json({ error: 'This form is temporarily unavailable.' });
    const sameOrigin = origin ? [origin, 'https://themoralcoalition.org'].includes(req.get('origin')) :
      req.get('origin') === req.protocol + '://' + req.get('host');
    if (!sameOrigin || req.get('sec-fetch-site') === 'cross-site') {
      return res.status(403).json({ error: 'Open the form on the preview website.' });
    }
    if (!req.is('application/json')) return res.status(415).json({ error: 'Use JSON for form submissions.' });
    if (limited(req.ip, Date.now())) return res.status(429).json({ error: 'Too many submissions. Try again later.' });
    const result = (application ? demo : contact).safeParse(req.body);
    if (!result.success) return res.status(400).json({ error: 'Check the fields and complete the required information.' });
    const { key, captcha, ...fields } = result.data;
    if (application) {
      const now = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'America/New_York' }).format(new Date());
      const age = Number(now.slice(0, 4)) - Number(fields.birthdate.slice(0, 4)) - Number(now.slice(4) < fields.birthdate.slice(4));
      if (age < 13 || (age < 18 && !fields.parentalPermissionAttested)) {
        return res.status(400).json({ error: 'Applicants must be at least 13. Applicants under 18 need parent or guardian permission.' });
      }
    }
    const preview=mode==='preview';
    const kind=application?'application-preview':preview?'contact-preview':'contact';
    const fingerprint=createHash('sha256').update(kind+'|'+key).digest('hex');
    if (!preview && !store.hasSubmission(fingerprint) && !await delivery.verify(captcha,key).catch(() => false)) {
      return res.status(400).json({error:'Complete the security check and try again.'});
    }
    const recorded=store.receive(fingerprint,kind,fields);
    if(recorded&&kind==='contact')trackContact?.(req,res);
    return res.status(202).json({preview});
  };
  app.post('/submit/contact',handle(false));
  app.post('/submit/application',handle(true));
}
