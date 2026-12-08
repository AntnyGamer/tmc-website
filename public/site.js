'use strict';

function shift(panel, direction) {
  const slides = [...panel.querySelectorAll('[data-slide]')];
  const active = slides.findIndex(slide => !slide.hidden);
  const index = (active + direction + slides.length) % slides.length;
  if (active < 0 || slides.length < 2) return;
  slides[active].hidden = true;
  slides[index].hidden = false;
  panel.querySelector('[data-counter]').textContent = String(index + 1) + ' / ' + slides.length;
  return slides[index];
}

let activePhoto;
let photoOpener;
let photoPanel;
const showPhoto = anchor => {
  const photo = anchor.querySelector('img');
  activePhoto.querySelector('img').src = anchor.href;
  activePhoto.querySelector('img').alt = photo.alt;
  activePhoto.querySelector('[data-caption]').textContent = anchor.closest('figure').querySelector('figcaption')?.textContent || photo.alt;
};
function movePhoto(increment) {
  const slide = shift(photoPanel, increment);
  if (slide) showPhoto(slide.querySelector('[data-gallery-photo]'));
}

document.addEventListener('click', event => {
  const step = event.target.closest('[data-step]');
  if (step) shift(step.closest('[data-gallery],[data-carousel]'), Number(step.dataset.step));
  const video = event.target.closest('[data-youtube]');
  if (video && /^[\w-]{11}$/.test(video.dataset.youtube)) {
    event.preventDefault();
    const frame = document.createElement('iframe');
    frame.src = 'https://www.youtube-nocookie.com/embed/' + video.dataset.youtube + '?autoplay=1&rel=0';
    frame.title = video.dataset.videoTitle || 'Video';
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    video.replaceWith(frame);
    frame.focus();
  }
  const photo = event.target.closest('[data-gallery-photo]');
  if (photo && typeof HTMLDialogElement !== 'undefined') {
    event.preventDefault();
    photoOpener = photo;
    photoPanel = photo.closest('[data-gallery]');
    if (!activePhoto) {
      activePhoto = document.createElement('dialog');
      activePhoto.className = 'gallery-dialog';
      activePhoto.setAttribute('aria-label', 'Photo viewer');
      activePhoto.innerHTML = '<button type="button" data-close autofocus>Close viewer</button> <button type="button" data-previous>Previous</button> <button type="button" data-next>Next</button><img alt=""><p aria-live="polite" data-caption></p>';
      activePhoto.querySelector('[data-close]').addEventListener('click', () => activePhoto.close());
      activePhoto.querySelector('[data-previous]').addEventListener('click', () => movePhoto(-1));
      activePhoto.querySelector('[data-next]').addEventListener('click', () => movePhoto(1));
      activePhoto.addEventListener('close', () => {
        (photoPanel?.querySelector('[data-slide]:not([hidden]) [data-gallery-photo]') || photoOpener)?.focus();
      });
      activePhoto.addEventListener('keydown', event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          movePhoto(event.key === 'ArrowLeft' ? -1 : 1);
        }
      });
      document.body.append(activePhoto);
    }
    for (const button of activePhoto.querySelectorAll('[data-previous],[data-next]')) button.hidden = !photoPanel.querySelector('[data-step]');
    showPhoto(photo);
    activePhoto.showModal();
  }
});

const conditions = '2026-11-28-v8';
const nyFormat = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'America/New_York' });
const now = nyFormat.format(new Date());
function ageAt(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return Number(now.slice(0, 4)) - Number(date.slice(0, 4)) - Number(now.slice(4) < date.slice(4));
}
async function request(url, body) {
  const response = await fetch(url, {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(15000)
  });
  if (response.status !== 202) {
    const result = await response.json().catch(() => null);
    throw Error(result?.error || 'The form could not be submitted. Try again.');
  }
  return response.json();
}

let captchaScript;
function turnstileScript() {
  captchaScript ??= new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.onload=resolve; script.onerror=reject;
    document.head.append(script);
  });
  return captchaScript;
}
const app = document.querySelector('[data-application]');
const applicationState = { token: '', widget: null };
if (app) {
  const birthday = app.elements.birthdate;
  const minor = app.querySelector('[data-minor]');
  birthday.max = now;
  birthday.addEventListener('input', () => {
    const age = ageAt(birthday.value);
    const required = age !== null && age >= 13 && age < 18;
    minor.hidden = !required;
    app.elements.parentalPermissionAttested.required = required;
    birthday.setCustomValidity(age !== null && age < 13 ? 'Applicants must be at least 13.' : '');
  });
  if (app.dataset.application === 'production') {
    const submit = app.querySelector('button[type=submit]');
    const status = app.querySelector('[data-form-status]');
    submit.disabled = true;
    prepareCaptcha().catch(() => { status.textContent = 'Applications are temporarily unavailable. Please try again later.'; });
    async function prepareCaptcha() {
      const response = await fetch(app.dataset.portal + '/api/public/membership-application', { credentials: 'omit', signal: AbortSignal.timeout(7000) });
      const config = await response.json();
      if (!response.ok || !config.enabled || !config.siteKey) throw Error('Intake unavailable');
      await turnstileScript();
      applicationState.widget = window.turnstile.render(app.querySelector('[data-captcha]'), {
        sitekey: config.siteKey, action: 'membership_apply', size: 'flexible', 'response-field': false,
        callback: token => { applicationState.token = token; submit.disabled = false; },
        'expired-callback': () => { applicationState.token = ''; submit.disabled = true; },
        'error-callback': () => { applicationState.token = ''; submit.disabled = true; status.textContent = 'The security check failed. Reload the page to try again.'; }
      });
    }
  }
}

for (const form of document.querySelectorAll('form[data-contact], form[data-application]')) {
  let key;
  let active = false;
  const challenge = form.querySelector('[data-contact-captcha]');
  let contactToken='', contactWidget=null;
  if (challenge) {
    const button=form.querySelector('button[type=submit]');
    button.disabled=true;
    turnstileScript().then(()=>{
      contactWidget=window.turnstile.render(challenge,{
        sitekey:challenge.dataset.contactCaptcha,action:'contact_submit',size:'flexible','response-field':false,
        callback:token=>{contactToken=token;button.disabled=false;},
        'expired-callback':()=>{contactToken='';button.disabled=true;}
      });
    }).catch(()=>{form.querySelector('[data-form-status]').textContent='The security check is unavailable. Try again later.';});
  }
  form.addEventListener('input', () => { if (!active) key = undefined; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (active || document.body.hasAttribute('data-canvas')) return;
    const status = form.querySelector('[data-form-status]');
    const button = form.querySelector('button[type=submit]');
    const application = form.hasAttribute('data-application');
    const preview = (form.dataset.application || form.dataset.contact) === 'preview';
    const fields = Object.fromEntries(new FormData(form));
    if (application) {
      const referral = new URLSearchParams(location.search).get('ref')?.toUpperCase();
      fields.phone = fields.phone.replace(/[\s().-]/g, '');
      if (/^[2-9]\d{9}$/.test(fields.phone)) fields.phone = '+1' + fields.phone;
      if (fields.phone && !/^\+[1-9]\d{6,14}$/.test(fields.phone)) {
        status.textContent = 'Enter a valid phone number including the country code.';
        status.focus();
        return;
      }
      fields.acceptTerms = conditions;
      fields.parentalPermissionAttested = form.elements.parentalPermissionAttested.checked;
      fields.subscribe = form.elements.subscribe.checked;
      fields.referral = /^[2-9A-HJ-NP-Z]{8}$/.test(referral || '') ? referral : null;
      fields.captcha = applicationState.token;
    }
    if (challenge) fields.captcha=contactToken;
    if (!application || preview) fields.key = key ??= crypto.randomUUID();
    active = true;
    button.disabled = true;
    status.textContent = 'Submitting…';
    try {
      const endpoint = application ? (preview ? '/submit/application' : form.dataset.portal + '/api/public/membership-application') : '/submit/contact';
      const result=await request(endpoint, fields);
      if(!application&&!preview&&result.stored===true)document.dispatchEvent(new Event('tmc:contact-stored'));
      form.reset();
      form.querySelector('[data-minor]')?.setAttribute('hidden', '');
      if (application) form.elements.parentalPermissionAttested.required = false;
      key = undefined;
      status.textContent = preview ? 'Your sample submission was saved in the preview.' :
        application ? 'Check your email to verify your application.' : 'Your message was received.';
    } catch (error) {
      status.textContent = error.message || 'Could not submit the form.';
    } finally {
      active = false;
      if (application && !preview) {
        applicationState.token = '';
        if (applicationState.widget !== null) window.turnstile.reset(applicationState.widget);
      } else if (contactWidget!==null) {
        contactToken='';window.turnstile.reset(contactWidget);
      } else button.disabled = false;
      status.focus();
    }
  });
}
