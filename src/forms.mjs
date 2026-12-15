import { createHash } from 'node:crypto';
import { z } from 'zod';
import { json } from 'express';
import {formConfig,idPattern} from './document.mjs';
import {pageCatalogue} from './pages.mjs';
import {footerNewsletterId} from '../editor/components.js';

const email = z.email().max(254).transform(value => value.toLowerCase());
const idempotency = z.uuid();
const name = z.string().trim().min(1).max(99);
const contact = z.strictObject({
  key: idempotency, firstName: name, lastName: z.string().trim().max(100),
  email, inquiry: z.enum(['','General inquiry','Volunteer','Partnership','Other']),
  message: z.string().trim().min(1).max(5000), website: z.literal(''), captcha: z.string().max(2048).optional()
});
export const applicationTermsVersion='2026-11-28-v8';
const demo = z.strictObject({
  key: idempotency, firstName: name, lastName: name, email, birthdate: z.iso.date(),
  phone: z.string().max(16).regex(/^(?:\+[1-9]\d{6,14})?$/), address: z.string().trim().max(500),
  reason: z.string().trim().min(1).max(4900), subscribe: z.boolean(),
  acceptTerms: z.literal(applicationTermsVersion), parentalPermissionAttested: z.boolean(),
  referral: z.string().regex(/^[2-9A-HJ-NP-Z]{8}$/i).nullable(),
  captcha: z.literal('')
});

const customSubmission=z.strictObject({
  key:idempotency,route:z.string().max(180),id:z.string().regex(idPattern),
  values:z.record(z.string().regex(/^field-[a-f0-9-]{36}$/),z.union([z.string().trim().max(5000),z.boolean()]))
    .refine(values=>Object.keys(values).length<=20&&Object.values(values).join('').length<=24_000),
  consent:z.boolean(),website:z.literal(''),captcha:z.string().max(2048)
});
const newsletterSubmission=z.strictObject({
  key:idempotency,route:z.string().max(180),id:z.string().regex(idPattern),email,consent:z.literal(true),
  website:z.literal(''),captcha:z.string().max(2048)
});

function submissionValues(fields, values) {
  if(Object.keys(values).length!==fields.length)return null;
  const answers=[];
  for(const field of fields){
    const value=values[field.id];
    if(field.type==='checkbox'){
      if(typeof value!=='boolean'||field.required&&!value)return null;
    }else{
      if(typeof value!=='string'||field.required&&!value||value.length>(field.type==='textarea'?5000:254))return null;
      if(value&&(field.type==='email'&&!email.safeParse(value).success||
        field.type==='tel'&&!/^[+0-9() .-]{4,40}$/.test(value)||
        field.type==='select'&&!field.choices.includes(value)))return null;
    }
    answers.push({label:field.label,value});
  }
  return answers;
}
export function registerForms(app, { store, mode, origin, delivery, seed, newsletterSignup }) {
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
  function preflight(req,res){
    res.set('Cache-Control','no-store');
    const sameOrigin = origin ? [origin, 'https://themoralcoalition.org'].includes(req.get('origin')) :
      req.get('origin') === req.protocol + '://' + req.get('host');
    if (!sameOrigin || req.get('sec-fetch-site') === 'cross-site') {
      return res.status(403).json({ error: 'Open the form on the preview website.' });
    }
    if (!req.is('application/json')) return res.status(415).json({ error: 'Use JSON for form submissions.' });
    if (limited(req.ip, Date.now())) return res.status(429).json({ error: 'Too many submissions. Try again later.' });
  }
  const check=(req,res,next)=>{if(!preflight(req,res))next();};
  const parse=json({limit:'512kb',strict:true});
  const available=application=>(_req,res,next)=>{
    if(mode!=='preview'&&(application||!delivery))return res.status(503).json({error:'This form is temporarily unavailable.'});
    next();
  };
  const handle = application => async(req,res)=>{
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
    return res.status(202).json(preview?{preview}:{preview,stored:recorded});
  };
  app.post('/submit/contact',available(false),check,parse,handle(false));
  app.post('/submit/application',available(true),check,parse,handle(true));
  function publishedForm(route,id,type){
    const {documents}=store.published();
    const page=pageCatalogue(seed,documents).paths.get(route);
    if(type==='newsletter'&&id===footerNewsletterId&&route==='/'&&page&&!documents['@site-settings']?.footerLayout){
      return {page,form:{id,type}};
    }
    const doc=page&&documents[page.id];
    const section=doc?.sections.find(item=>item.blocks.some(block=>block.id===id));
    const ancestry=[section?.id,id];
    let owner=id;
    for(const group of section?.groups??[]){
      if(group.members.includes(owner)){owner=group.id;ancestry.push(owner);}
    }
    if(doc&&ancestry.some(component=>doc.changes[component]?.removed))return {};
    return {page,form:section?.blocks.find(item=>item.id===id&&item.type===type)};
  }
  app.post('/submit/newsletter',check,parse,async(req,res)=>{
    const preview=mode==='preview';
    if(!preview&&(!delivery||!newsletterSignup))return res.status(503).json({error:'Newsletter signup is temporarily unavailable.'});
    const result=newsletterSubmission.safeParse(req.body);
    if(!result.success)return res.status(400).json({error:'Enter your email address and agree to receive the newsletter.'});
    const {key,route,id,email,captcha}=result.data;
    if(!publishedForm(route,id,'newsletter').form)return res.status(404).json({error:'Newsletter signup is unavailable here.'});
    if(preview)return res.status(202).json({message:'Preview submission accepted. No confirmation email was sent.'});
    if(!await delivery.verify(captcha,key,'custom_form').catch(()=>false))return res.status(400).json({error:'Complete the security check and try again.'});
    if(!await newsletterSignup(email).catch(()=>false))return res.status(503).json({error:'Newsletter signup is temporarily unavailable.'});
    return res.status(202).json({message:'If confirmation is needed, we’ll send a link to the email you entered.'});
  });
  app.post('/submit/custom',check,parse,async(req,res)=>{
    const preview=mode==='preview';
    if(!preview&&!delivery)return res.status(503).json({error:'This form is temporarily unavailable.'});
    const received=customSubmission.safeParse(req.body);
    if(!received.success)return res.status(400).json({error:'Check the fields and try again.'});
    const {key,route,id,values,consent,captcha}=received.data;
    const {page,form}=publishedForm(route,id,'form');
    const parsed=formConfig.safeParse(form?.config);
    if(!parsed.success)return res.status(404).json({error:'This form is unavailable.'});
    const config=parsed.data;
    const answers=submissionValues(config.fields,values);
    if(!answers||Boolean(config.consent)!==consent)return res.status(400).json({error:'Check the fields and complete the required information.'});
    const fingerprint=createHash('sha256').update('custom|'+page.id+'|'+id+'|'+key).digest('hex');
    if(!preview&&!store.hasSubmission(fingerprint)&&!await delivery.verify(captcha,key,'custom_form').catch(()=>false))
      return res.status(400).json({error:'Complete the security check and try again.'});
    const kind=preview?'custom-preview':config.destination==='notify'?'custom-notify':'custom-inbox';
    store.receive(fingerprint,kind,{route,id,title:config.title,answers,consent:config.consent||null});
    return res.status(202).json({message:config.success});
  });
}
