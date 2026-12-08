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
}

async function membershipCaptchaKey(form) {
  const response = await fetch(form.dataset.portal + '/api/public/membership-application', {
    credentials: 'omit', signal: AbortSignal.timeout(7000)
  });
  if (!response.ok) throw Error('Intake unavailable');
  const config = await response.json();
  if (!config.enabled || !config.siteKey) throw Error('Intake unavailable');
  return config.siteKey;
}

function prepareCaptcha(form, challenge, application, status) {
  const initial = 'The security check is loading. Try again in a moment.';
  const failed = 'The security check is unavailable. Reload the page to try again.';
  const incomplete = 'Complete the security check before submitting.';
  const state = { token: '', widget: null, message: initial };
  const setMessage = message => {
    if (status.textContent === state.message || (message === failed && !status.textContent)) status.textContent = message;
    state.message = message;
  };
  async function mount() {
    const siteKey = application ? await membershipCaptchaKey(form) : challenge.dataset.contactCaptcha;
    await turnstileScript();
    setMessage(incomplete);
    state.widget = window.turnstile.render(challenge, {
      sitekey: siteKey, action: application ? 'membership_apply' : 'contact_submit',
      size: 'flexible', 'response-field': false,
      callback: token => { state.token = token; setMessage(''); },
      'expired-callback': () => { state.token = ''; setMessage(incomplete); },
      'error-callback': () => { state.token = ''; setMessage(failed); }
    });
  }
  state.reset = () => {
    if (state.widget === null) return;
    state.token = '';
    state.message = incomplete;
    window.turnstile.reset(state.widget);
  };
  mount().catch(() => setMessage(failed));
  return state;
}

for (const form of document.querySelectorAll('form[data-contact], form[data-application]')) {
  if (document.body.hasAttribute('data-canvas')) continue;
  let key;
  let active = false;
  let invalidField;
  let previousDescription;
  const status = form.querySelector('[data-form-status]');
  const validation = form.querySelector('[data-validation-error]');
  const button = form.querySelector('button[type=submit]');
  const application = form.hasAttribute('data-application');
  const preview = (form.dataset.application || form.dataset.contact) === 'preview';
  const challenge = form.querySelector(application && !preview ? '[data-captcha]' : '[data-contact-captcha]');
  const captcha = challenge ? prepareCaptcha(form, challenge, application, status) : null;
  form.noValidate = true;

  function clearValidation() {
    if (!invalidField) return;
    invalidField.removeAttribute('aria-invalid');
    if (previousDescription === null) invalidField.removeAttribute('aria-describedby');
    else invalidField.setAttribute('aria-describedby', previousDescription);
    invalidField = undefined;
    validation.hidden = true;
    validation.textContent = '';
  }
  function showValidation(field, message) {
    invalidField = field;
    previousDescription = field.getAttribute('aria-describedby');
    validation.textContent = message;
    validation.hidden = false;
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', [previousDescription, validation.id].filter(Boolean).join(' '));
    field.focus();
  }
  form.addEventListener('input', event => {
    if (!active) key = undefined;
    if (event.target === invalidField) clearValidation();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (active) return;
    clearValidation();
    const invalid = Array.from(form.elements).find(field => field.willValidate && !field.validity.valid);
    if (invalid) {
      showValidation(invalid, invalid.validationMessage);
      return;
    }
    const fields = Object.fromEntries(new FormData(form));
    if (application) {
      const referral = new URLSearchParams(location.search).get('ref')?.toUpperCase();
      fields.phone = fields.phone.replace(/[\s().-]/g, '');
      if (/^[2-9]\d{9}$/.test(fields.phone)) fields.phone = '+1' + fields.phone;
      if (fields.phone && !/^\+[1-9]\d{6,14}$/.test(fields.phone)) {
        showValidation(form.elements.phone, 'Enter a valid phone number including the country code.');
        return;
      }
      fields.acceptTerms = conditions;
      fields.parentalPermissionAttested = form.elements.parentalPermissionAttested.checked;
      fields.subscribe = form.elements.subscribe.checked;
      fields.referral = /^[2-9A-HJ-NP-Z]{8}$/.test(referral || '') ? referral : null;
    }
    if (captcha) {
      if (!captcha.token) {
        status.textContent = captcha.message;
        status.focus();
        return;
      }
      fields.captcha = captcha.token;
    }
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
      button.disabled = false;
      captcha?.reset();
      status.focus();
    }
  });
}
