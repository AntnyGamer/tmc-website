import { readFileSync } from 'node:fs';
import { load } from 'cheerio';
import { escape as e, picture } from './html.mjs';

const partial = name => readFileSync(new URL('../content/partials/' + name + '.html', import.meta.url), 'utf8');
const upcomingLayout = partial('events-upcoming');
const eventTemplates = { upcoming: partial('event-upcoming-card'), past: partial('event-past-card') };

function dateFormatter(style, timeZone) {
  try { return new Intl.DateTimeFormat('en-US',{...style,timeZone:timeZone||'America/New_York'}); }
  catch { return new Intl.DateTimeFormat('en-US',{...style,timeZone:'America/New_York'}); }
}

function group(rows, property) {
  return [...Map.groupBy(rows, item => item[property]).values()];
}

function faq(rows) {
  const categories = group(rows.toSorted((a, b) => a.categoryPosition - b.categoryPosition), 'categoryId');
  return '<section class="faq-root" data-faq aria-label="Common questions"><div class="faq-categories" role="group" aria-label="Question categories">' +
    categories.map(([item], index) => '<button type="button" data-faq-category="' + e(item.categoryId) +
      '" aria-controls="faq-questions-' + index + '" aria-pressed="' + (index === 0) + '">' + e(item.category) + '</button>').join('') +
    '</div>' + categories.map((list, index) => '<div class="faq-questions" id="faq-questions-' + index +
      '" role="region" aria-label="' + e(list[0].category) + ' questions"' + (index ? ' hidden' : '') + '>' +
      list.map((item, question) => {
        const id = 'faq-answer-' + index + '-' + question;
        return '<div class="faq-question"><h3><button type="button" aria-expanded="' + (question === 0) +
          '" aria-controls="' + id + '"><span>' + e(item.title) + '</span>' +
          '<svg class="faq-chevron" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="m4 7 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
          '</button></h3><div class="faq-answerPanel" id="' + id + '" aria-hidden="' +
          (question !== 0) + '"><div class="faq-answerClip"><p class="faq-answer">' + e(item.answer) + '</p></div></div></div>';
      }).join('') + '</div>').join('') + '</section>';
}

function youtubeVideo(item, promo = false) {
  const url = URL.parse(item.videoUrl);
  const id = url?.hostname === 'youtu.be' ? url.pathname.slice(1) :
    url?.searchParams.get('v') ?? url?.pathname.split('/')[2];
  if (!id || !/^[-\w]{11}$/.test(id)) return '';
  const watch = 'https://www.youtube.com/watch?v=' + id;
  return '<article class="video-tile"><div class="video-player"><a class="video-play" data-youtube="' + id +
    '" data-video-title="' + e(item.title) + '" aria-label="Play ' + e(item.title) + '" href="' + watch + '">' +
    '<img src="/posters/' + id + '.jpg" alt="" loading="lazy"><span class="video-playIcon" aria-hidden="true">▶</span>' +
    '<span class="video-videoTitle">' + e(item.title) + '</span></a></div>' +
    (promo ? '' : '<h2 class="video-caption"><a href="' + watch + '" target="_blank" rel="noopener noreferrer">' + e(item.title) + '</a></h2>') +
    '</article>';
}

const chevron = direction => '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="' +
  (direction < 0 ? 'M15.5 5 L8.5 12 L15.5 19' : 'M8.5 5 L15.5 12 L8.5 19') + '"/></svg>';
const stepButton = (prefix, direction, label, state = '') => '<button type="button" class="' + prefix + (direction < 0 ? 'previous' : 'next') +
  '" data-step="' + direction + '" aria-label="' + label + '"' + state + '>' + chevron(direction) + '</button>';

function team(items, variants) {
  const panels = [];
  const count = Math.ceil(items.length / 4);
  for (let i = 0; i < items.length; i += 4) {
    panels.push('<div class="team-page" data-slide data-active="' + (i === 0) + '" aria-hidden="' + (i !== 0) +
      '" role="group" aria-roledescription="slide" aria-label="Slide ' + (i / 4 + 1) + ' of ' + count + '">' +
      items.slice(i, i + 4).map(item => '<article class="team-card"><div class="team-portrait">' +
        picture(item.photo, item.altText || 'Portrait of ' + item.title, variants, { sizes: '(max-width: 1023px) 240px, 180px' }) +
        '</div><div class="team-details"><p class="team-role">' + e(item.role) + '</p><h2 class="team-name">' +
        e(item.title) + '</h2><p class="team-description">' + e(item.description) + '</p></div></article>').join('') + '</div>');
  }
  return '<div class="team-root"><div class="team-carousel" data-carousel role="region" aria-label="Key volunteers" aria-roledescription="carousel">' +
    '<div class="team-pages" id="team-pages">' + panels.join('') + '</div>' + (count > 1 ?
    stepButton('team-', -1, 'Previous team profiles', ' aria-controls="team-pages"') +
    stepButton('team-', 1, 'Next team profiles', ' aria-controls="team-pages"') +
    '<p class="team-counter" role="status" aria-live="polite" data-counter>1 / ' + count + '</p>' : '') + '</div></div>';
}

function galleries(rows, variants) {
  const albums = group(rows.filter(photo=>photo.photo).toSorted((a, b) => b.galleryPosition - a.galleryPosition || a.position - b.position), 'gallery');
  return '<div class="album-root"><div class="album-grid">' + albums.map(photos =>
    '<article class="album-album" data-gallery><div class="album-cover">' + photos.map((photo, i) =>
      '<div class="album-slideFrame" data-slide' + (i ? ' hidden' : '') + '><a class="album-photoButton" data-gallery-photo href="' + e(photo.photo) +
      '" data-caption="' + e(photo.caption) + '" data-description="' + e(photo.description) + '" aria-label="View ' + e(photo.altText || photo.gallery) + '">' +
      picture(photo.photo, photo.altText || photo.gallery, variants, { sizes: '(max-width: 600px) 90vw, (max-width: 900px) 45vw, 30vw' }) + '</a></div>').join('') +
      (photos.length > 1 ? stepButton('album-', -1, 'Previous photo') + stepButton('album-', 1, 'Next photo') : '') +
      '<span class="album-count" role="status" aria-live="polite" data-counter>1 / ' + photos.length + '</span></div><h2>' +
      e(photos[0].gallery) + '</h2></article>').join('') +
      '</div><p class="album-footer">And many more to come! <a href="/events">View upcoming and past events.</a></p>' +
      '<p class="album-press">Media/Press contact: <a href="mailto:themoralcoalition@gmail.com">themoralcoalition@gmail.com</a></p></div>';
}

const inputs = (label, options) => '<label>' + e(label) + '<input ' + options + '></label>';
const formValidation = id => '<p class="form-validation" id="' + id + '" data-validation-error hidden></p>';

function contact(contactKey) {
  const required = '<span aria-hidden="true">*</span>';
  return '<div class="contact-shell"><h3>Contact us</h3><div class="contact-fields">' +
    '<label>First name' + required + '<input name="firstName" autocomplete="given-name" required maxlength="99"></label>' +
    inputs('Last name', 'name="lastName" autocomplete="family-name" maxlength="100"') +
    '<label class="contact-wide">Email' + required + '<input name="email" type="email" autocomplete="email" required maxlength="254"></label>' +
    '<label class="contact-wide">Inquiry type<select name="inquiry"><option value=""></option><option>General inquiry</option><option value="Volunteer">Volunteering</option><option>Partnership</option><option>Other</option></select></label>' +
    '<label class="contact-wide">Write a message' + required + '<textarea name="message" rows="3" required maxlength="5000"></textarea></label>' +
    '<label class="site-honeypot" aria-hidden="true">Website <input name="website" tabindex="-1" autocomplete="off"></label></div>' +
    (contactKey ? '<div data-contact-captcha="' + e(contactKey) + '"></div>' : '') +
    '<button type="submit" class="contact-submit">Submit</button>' + formValidation('contact-validation-error') +
    '<p class="form-status" role="status" tabindex="-1" data-form-status></p></div>';
}

function application(mode, portal) {
  const required = '<span aria-hidden="true">*</span>';
  return '<form class="signup-card" method="post" data-application="' + e(mode) + '" data-portal="' + e(portal) + '">' +
    '<fieldset class="signup-fields"><legend class="signup-srOnly">Application details</legend>' +
    '<label>Email ' + required + '<input type="email" name="email" autocomplete="email" required maxlength="254"></label>' +
    '<div class="signup-names">' +
    '<label>First name ' + required + '<input name="firstName" autocomplete="given-name" required maxlength="99"></label>' +
    '<label>Last name ' + required + '<input name="lastName" autocomplete="family-name" required maxlength="99"></label></div>' +
    '<label>Birthday ' + required + '<input type="date" name="birthdate" autocomplete="bday" aria-describedby="signup-age-hint" required></label>' +
    '<span class="signup-srOnly" id="signup-age-hint">You must be at least 13 years old to apply.</span>' +
    '<div class="signup-phone"><div class="signup-countryPicker" data-country-picker><span class="signup-countryLabel">Country code</span>' +
    '<input type="hidden" name="phoneCountry" value="US"><button type="button" class="signup-countryTrigger" aria-expanded="false" aria-controls="signup-country-panel" aria-label="Country code: United States +1">' +
    '<img class="signup-flag" src="/apply/us.svg" alt="" width="20" height="14"> <span>+1</span>' +
    '<svg class="signup-countryChevron" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button>' +
    '<div class="signup-countryPanel" id="signup-country-panel" role="group" aria-label="Choose country code" hidden><input type="search" aria-label="Search countries" placeholder="Search countries"><div class="signup-countryOptions"></div></div></div>' +
    inputs('Phone (Optional)', 'type="tel" name="phone" autocomplete="tel"') + '</div>' +
    inputs('Address (Optional)', 'name="address" autocomplete="street-address" maxlength="500"') +
    '<label class="signup-checkbox"><input name="subscribe" type="checkbox"> I’d like to receive the TMC newsletter.</label>' +
    '<label>Why do you wish to become a member of The Moral Coalition? ' + required +
    '<textarea name="reason" placeholder="Add answer here" maxlength="4850" required rows="4"></textarea></label>' +
    '<label class="signup-checkbox signup-agreement"><input name="acceptTerms" type="checkbox" required> ' +
    '<span>I accept the <a href="/terms-conditions" target="_blank" rel="noopener noreferrer">Terms &amp; Conditions</a> (including media use, for which I may withdraw consent) and acknowledge the <a href="/privacy-policy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.' +
    '<span data-minor hidden> I confirm I have the parental or guardian permission described in the Terms.</span></span></label></fieldset>' +
    '<p class="signup-privacyNote">If approved, you’ll create your membership password in the TMC Portal. Your name and account number will appear on the portal’s public sign-in list.</p>' +
    (mode === 'preview' ? '<div class="signup-captcha"><p class="signup-privacyNote">Preview form. Use sample information. A confirmation email will not be sent.</p></div>' : '<div class="signup-captcha" data-captcha></div>') +
    '<button type="submit" class="signup-submit">Submit application</button>' +
    formValidation('application-validation-error') + '<p class="form-status" role="status" tabindex="-1" data-form-status></p></form>';
}

export function eventCards(rows, past = false) {
  return rows.map((item, index) => {
    const start = new Date(item.start);
    const date = dateFormatter(past ? { month:'long', day:'numeric', year:'numeric' } :
      { month:'long', day:'numeric', hour:'numeric', minute:'2-digit' }, item.timeZone).format(start);
    const description = (past ? item.recap : item.description || '').replace(/\*\*|__/g, '');
    const candidate = past ? item.recapPhoto : item.photo;
    const photo = /^https:\/\/portal\.themoralcoalition\.org\/tmc-event(?:-recap)?-photo\/\d+(?:\?v=\d+)?$/.test(candidate ?? '') ?
      candidate : 'https://portal.themoralcoalition.org/tmc-event-placeholder.svg';
    const $ = load(eventTemplates[past ? 'past' : 'upcoming'].replaceAll('__0', '__' + (100 + index)), {}, false);
    $('h3').text(item.title);
    $('img').attr({ src:photo, alt:item.title });
    const detail = $('<time>').attr('datetime', start.toISOString()).text(date);
    if (past) {
      $('.comp-mx25f24g p').empty().append(detail);
      $('.comp-mx25f24l p').text(description);
      $('li').attr('data-live-recaps', 'true');
      return $.html();
    }
    const id = 'tmc-event-details-portal-' + item.id;
    $('.comp-mx25f2021 p').text(description.replace(/\s+/g, ' ').trim());
    $('.comp-mx25f2151 p').text(item.location || '');
    $('.comp-mx25f21b p').empty().append(detail);
    $('.comp-mx283sox').attr('href', '#' + id);
    const compact = timestamp => new Date(timestamp).toISOString().replace(/[-:]|\.\d{3}/g, '');
    const end = Date.parse(item.end);
    const calendar = new URLSearchParams({ action:'TEMPLATE', text:item.title,
      dates:compact(start) + '/' + compact(end > start ? end : +start + 3600000),
      details:description, location:item.location || '' });
    $('.comp-mx25f21g').attr('href', 'https://calendar.google.com/calendar/render?' + calendar);
    return $.html() + '<dialog class="event-details" id="' + id + '" aria-label="' + e(item.title) + '">' +
      '<form method="dialog"><button aria-label="Close event details">×</button></form><h2>' + e(item.title) + '</h2>' +
      '<p class="event-meta">' + e([date,item.location].filter(Boolean).join(' • ')) + '</p><p class="event-description">' +
      e(description) + '</p></dialog>';
  }).join('');
}

function upcomingEvents(rows) {
  const $ = load(upcomingLayout, {}, false);
  const list = $('ul');
  const cards = load(eventCards(rows), {}, false);
  list.append(cards('li').toArray().map(card=>cards.html(card)).join(''));
  return $.html() + cards('dialog').toArray().map(dialog=>cards.html(dialog)).join('');
}

export function renderSlot(slot, { cms, variants, mode, portal, upcoming, past, contactKey }) {
  switch (slot) {
    case 'contact': return contact(contactKey);
    case 'application': return application(mode, portal);
    case 'faq': return faq(cms.TmcFaqQuestions);
    case 'promo': return '<div class="video-root video-promo" data-featured-video>' + youtubeVideo(cms.TmcFeaturedVideos[0], true) + '</div>';
    case 'videos': return '<div class="video-root"><div class="video-gallery">' + cms.TmcFeaturedVideos.map(item=>youtubeVideo(item)).join('') + '</div></div>';
    case 'team': return team(cms.TmcTeamMembers, variants);
    case 'galleries': return galleries(cms.TmcEventPhotos, variants);
    case 'upcoming': return upcomingEvents(upcoming);
    default: throw Error('Unknown site widget: ' + slot);
  }
}
