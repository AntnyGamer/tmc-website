import { address, escape as e, picture } from './html.mjs';

function dateFormatter(style, timeZone) {
  try { return new Intl.DateTimeFormat('en-US',{...style,timeZone:timeZone||'America/New_York'}); }
  catch { return new Intl.DateTimeFormat('en-US',{...style,timeZone:'America/New_York'}); }
}

function group(rows, property) {
  return [...Map.groupBy(rows, item => item[property]).values()];
}

function faq(rows) {
  return '<section class="site-faq" aria-label="Common questions">' +
    group(rows.toSorted((a, b) => a.categoryPosition - b.categoryPosition), 'category').map(list =>
      '<details class="faq-group"><summary>' + e(list[0].category) + '</summary>' +
      list.map(item => '<details name="faq-' + e(item.categoryId) + '"><summary>' + e(item.title) +
        '</summary><p>' + e(item.answer) + '</p></details>').join('') + '</details>'
    ).join('') + '</section>';
}

function youtubeVideo(item) {
  const url = URL.parse(item.videoUrl);
  const id = url?.hostname === 'youtu.be' ? url.pathname.slice(1) :
    url?.searchParams.get('v') ?? url?.pathname.split('/')[2];
  if (!id || !/^[-\w]{11}$/.test(id)) return '';
  return '<article class="site-video"><a class="video-button" data-youtube="' + id +
    '" data-video-title="' + e(item.title) + '" href="https://www.youtube.com/watch?v=' + id + '">' +
    '<span aria-hidden="true">▶</span><span>' + e(item.title) + '</span></a></article>';
}

function team(items, variants) {
  const panels = [];
  for (let i = 0; i < items.length; i += 4) {
    panels.push('<div class="site-team-grid" data-slide' + (i ? ' hidden' : '') + '>' +
      items.slice(i, i + 4).map(item => '<article>' +
        picture(item.photo, item.altText, variants, { sizes: '(max-width: 620px) 42vw, 23vw' }) +
        '<p>' + e(item.role) + '</p><h2>' + e(item.title) + '</h2><p>' + e(item.description) + '</p></article>').join('') + '</div>');
  }
  return '<div data-carousel aria-label="Key volunteers">' + panels.join('') +
    (panels.length > 1 ? '<div class="carousel-controls"><button type="button" data-step="-1">Previous profiles</button>' +
    '<span role="status" aria-live="polite" data-counter>1 / ' + panels.length + '</span><button type="button" data-step="1">Next profiles</button></div>' : '') + '</div>';
}

function galleries(rows, variants) {
  return '<div class="site-gallery">' + group(rows.toSorted((a, b) => a.galleryPosition - b.galleryPosition), 'gallery').map(group =>
    '<article class="site-album" data-gallery><div class="gallery-cover">' + group.map((photo, i) =>
      '<figure data-slide' + (i ? ' hidden' : '') + '><a data-gallery-photo href="' + e(photo.photo) + '">' +
      picture(photo.photo, photo.altText, variants, { sizes: '(max-width: 640px) 85vw, 29vw' }) + '</a>' +
      (photo.caption ? '<figcaption>' + e(photo.caption) + '</figcaption>' : '') + '</figure>').join('') +
      '</div><h2>' + e(group[0].gallery) + '</h2>' + (group.length > 1 ?
      '<div class="carousel-controls" data-carousel-controls><button type="button" data-step="-1" aria-label="Previous photo"></button>' +
      '<span role="status" aria-live="polite" data-counter>1 / ' + group.length + '</span><button type="button" data-step="1" aria-label="Next photo"></button></div>' : '') + '</article>').join('') +
      '</div><p>And many more to come! <a href="/events">View upcoming and past events.</a></p>' +
      '<p>Media/Press contact: <a href="mailto:themoralcoalition@gmail.com">themoralcoalition@gmail.com</a></p>';
}

const inputs = (label, options) => '<label>' + e(label) + '<input ' + options + '></label>';
const formValidation = id => '<p class="form-validation" id="' + id + '" data-validation-error hidden></p>';

function contact(contactKey) {
  return '<div class="site-form-wrap"><h2>Contact us</h2><div class="form-grid">' +
    inputs('First name', 'name="firstName" autocomplete="given-name" required maxlength="100"') +
    inputs('Last name', 'name="lastName" autocomplete="family-name" maxlength="100"') +
    inputs('Email', 'name="email" type="email" autocomplete="email" required maxlength="254"') +
    '<label>Inquiry type <select name="inquiry"><option value="">Select</option><option>General inquiry</option><option>Volunteer</option><option>Partnership</option><option>Other</option></select></label>' +
    '<label class="full-field">Write a message <textarea name="message" rows="4" required maxlength="5000"></textarea></label>' +
    '<label class="site-honeypot" aria-hidden="true">Website <input name="website" tabindex="-1" autocomplete="off"></label>' +
    '</div>' + formValidation('contact-validation-error') +
    (contactKey ? '<div data-contact-captcha="' + e(contactKey) + '"></div>' : '') +
    '<button type="submit">Submit</button><p role="status" tabindex="-1" data-form-status></p></div>';
}

function application(mode, portal) {
  return '<form class="site-form-wrap membership-form" data-application="' + e(mode) + '" data-portal="' + e(portal) + '">' +
    '<h2>Membership Application</h2><div class="form-grid">' +
    inputs('First name', 'name="firstName" autocomplete="given-name" required maxlength="99"') +
    inputs('Last name', 'name="lastName" autocomplete="family-name" required maxlength="99"') +
    inputs('Email', 'type="email" name="email" autocomplete="email" required maxlength="254"') +
    inputs('Birthday', 'type="date" name="birthdate" autocomplete="bday" required') +
    inputs('Phone number (optional)', 'type="tel" name="phone" autocomplete="tel" placeholder="+1 555 123 4567"') +
    inputs('Address (optional)', 'name="address" autocomplete="street-address" maxlength="500"') +
    '<label class="full-field">Why are you interested in joining? <textarea name="reason" maxlength="4900" required rows="4"></textarea></label>' +
    '<label class="full-field check-field" hidden data-minor><input name="parentalPermissionAttested" type="checkbox"> I have permission from my parent or legal guardian.</label>' +
    '<label class="full-field check-field"><input type="checkbox" name="acceptTerms" required> <span>I accept the <a href="/terms-conditions">Terms &amp; Conditions</a> and acknowledge the <a href="/privacy-policy">Privacy Policy</a>.</span></label>' +
    '<label class="full-field check-field"><input type="checkbox" name="subscribe"> Email me news from The Moral Coalition.</label></div>' +
    formValidation('application-validation-error') +
    '<div data-captcha></div><button type="submit">Apply to Join</button><p role="status" tabindex="-1" data-form-status></p>' +
    (mode === 'preview' ? '<p class="preview-note">Preview form. Use sample information. A confirmation email will not be sent.</p>' : '') + '</form>';
}

function events(rows, past = false) {
  const content = rows.map(item => {
    const start = new Date(item.start);
    const end = item.end ? new Date(item.end) : null;
    const eventDate=dateFormatter({dateStyle:'long'},item.timeZone);
    const eventTime=dateFormatter({timeStyle:'short'},item.timeZone);
    const rsvp = address(item.rsvp, 'https://www.themoralcoalition.org');
    const candidate = past ? item.recapPhoto || item.photo : item.photo;
    const photo = /^https:\/\/portal\.themoralcoalition\.org\/tmc-event(?:-recap)?-photo\/\d+(?:\?v=\d+)?$/.test(candidate ?? '') ? candidate : '';
    const summary = past ? item.recap || item.description : item.description;
    return '<article><h3>' + e(item.title) + '</h3><p><time datetime="' + e(start.toISOString()) + '">' + e(eventDate.format(start) + ', ' + eventTime.format(start)) +
      '</time>' + (end ? ' – <time datetime="' + e(end.toISOString()) + '">' +
      e((eventDate.format(end) === eventDate.format(start) ? '' : eventDate.format(end) + ', ') + eventTime.format(end)) + '</time>' : '') +
      '</p>' + (photo ? '<img loading="lazy" src="' + e(photo) + '" alt="">' : '') +
      (item.location ? '<p>' + e(item.location) + '</p>' : '') + (summary ? '<p class="event-description">' + e(summary) + '</p>' : '') +
      (rsvp ? '<p><a href="' + e(rsvp) + '">RSVP</a></p>' : '') + '</article>';
  }).join('');
  if (past) return content ? '<div class="site-events site-event-recaps">' + content + '</div>' : '';
  return '<div class="site-events"><h2>Upcoming Events</h2>' + (content || '<p>Check back for upcoming public events.</p>') + '</div>';
}

export function renderSlot(slot, { cms, variants, mode, portal, upcoming, past, contactKey }) {
  switch (slot) {
    case 'contact': return contact(contactKey);
    case 'application': return application(mode, portal);
    case 'faq': return faq(cms.TmcFaqQuestions);
    case 'promo': return youtubeVideo(cms.TmcFeaturedVideos[0]);
    case 'videos': return '<div class="site-video-grid">' + cms.TmcFeaturedVideos.map(youtubeVideo).join('') + '</div>';
    case 'team': return team(cms.TmcTeamMembers, variants);
    case 'galleries': return galleries(cms.TmcEventPhotos, variants);
    case 'upcoming': return events(upcoming);
    case 'past': return events(past,true);
    default: throw Error('Unknown site widget: ' + slot);
  }
}
