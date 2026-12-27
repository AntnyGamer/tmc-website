import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import { address, escape as e, picture } from './html.mjs';
import { applicationTermsVersion } from './forms.mjs';
import {calendarTimes,eventDateRange,eventLocationLabel,eventPresentation,pastEventDate,isVirtualEvent} from './events.mjs';
import {widgetCopyDefaults,canvasCopyKey, youtubeId, faqDefaults, footerDefaults, homepageQuestions, stepButton, teamMarkup, teamPortraitSizes} from '../editor/components.js';

const partial = name => readFileSync(new URL('../content/partials/' + name + '.html', import.meta.url), 'utf8');
const upcomingLayout = partial('events-upcoming');
const eventTemplates = { upcoming: partial('event-upcoming-card'), past: partial('event-past-card') };

function group(rows, property) {
  return [...Map.groupBy(rows, item => item[property]).values()];
}

export const correctCashAppTag = text => text.replace(/\$MoralCoalition\b/gi, () => '$TheMoralCoalition');

export function defaultFaq(rows, overrides) {
  // Before FAQs were shared, edits were stored against the original homepage text paths.
  const value = (path, source) => {
    const key=path+'/#text:0';
    const legacy=source.replace(/\$TheMoralCoalition\b/g, () => '$MoralCoalition');
    return correctCashAppTag(overrides?.[canvasCopyKey(key,source)]?.trim() ||
      (legacy!==source&&overrides?.[canvasCopyKey(key,legacy)]?.trim()) || source);
  };
  const groups = group(rows.toSorted((a,b) => a.categoryPosition - b.categoryPosition), 'categoryId');
  return groups.map((items, i) => ({
    id: items[0].categoryId,
    label: value('id:comp-mx6dvgslt69b/section:0/div:0/button:' + i, items[0].category),
    questions: items.map(({title, answer, homePosition}, j) => ({
      title: value('id:faq-questions-' + i + '/div:' + j + '/h3:0/button:0/span:0', title),
      answer: value('id:faq-answer-' + i + '-' + j + '/div:0/p:0', answer),
      ...(homePosition?{homePosition}:{})
    }))
  }));
}

function faqAnswerRenderer(settings, portal, catalogue, donations) {
  const pagePath = id => {
    if (!catalogue) return id;
    const page = catalogue.byId.get(id);
    return page && catalogue.paths.get(page.path)?.id === id ? page.path : undefined;
  };
  const events = pagePath('/events');
  const newsletter = catalogue
    ? pagePath('new-page-newsletter-signup') || catalogue.paths.get('/newsletter-signup')?.path
    : undefined;
  const cashTag=donations?.cashapp?.match(/^https:\/\/cash\.app\/(\$[a-z0-9_]+)(?:[/?#]|$)/i)?.[1];
  const links = {
    'privacy policy': pagePath('/privacy-policy'),
    'terms & conditions': pagePath('/terms-conditions'),
    'tmc portal': portal || 'https://portal.themoralcoalition.org',
    '10 moral points': pagePath('/10-moral-points'),
    'events page': events,
    'general contact form': events && events + '#contact',
    'donate online': pagePath('/donate'),
    'gofundme page': donations?.gofundme,
    '$themoralcoalition': donations?.cashapp,
    '@moralcoalition': 'https://x.com/MoralCoalition',
    'newsletter': newsletter,
    'join us': settings?.join?.href || pagePath('/apply'),
    'join the coalition': settings?.join?.href || pagePath('/apply')
  };
  // Only known destinations and plain email addresses become links; escape all authored text.
  const pattern = /\b(?:Privacy Policy|Terms & Conditions|TMC Portal|10 Moral Points|Events page|General Contact form|donate online|GoFundMe page|newsletter|Join us|Join the Coalition)\b|\$TheMoralCoalition\b|@MoralCoalition\b|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
  return text => {
    let html = '', offset = 0;
    for (const match of text.matchAll(pattern)) {
      const token = match[0];
      const key = token.toLowerCase();
      const url = address(Object.hasOwn(links, key) ? links[key] : 'mailto:' + token, 'https://www.themoralcoalition.org');
      const label=key==='$themoralcoalition'?(cashTag??'see Donate for details'):token;
      const marker=key==='gofundme page'?' data-provider="gofundme"':'';
      html += e(text.slice(offset, match.index)) + (url ? '<a'+marker+' href="' + e(url) + '">' + e(label) + '</a>' : e(label));
      offset = match.index + token.length;
    }
    return html + e(text.slice(offset));
  };
}

function faq(categories, copy, full, editing, settings, portal, catalogue, donations) {
  const heading = full ? 'h2' : 'h3';
  const renderAnswer = editing ? e : faqAnswerRenderer(settings, portal, catalogue, donations);
  const tabs = full ? '<div class="faq-categories" role="group" aria-label="' + e(copy.categories) + '"' + (editing ? '' : ' hidden') + '>' +
    categories.map(({id,label}, index) => '<button type="button" data-faq-category="' + e(id) +
      '" aria-controls="faq-questions-' + index + '" aria-pressed="' + (index === 0) + '">' + e(label) + '</button>').join('') +
    '</div>' : '';
  const groups = full ? categories : [{questions: homepageQuestions(categories)}];
  const ids = new Map();
  const panels = groups.map(({label,questions}, index) => {
    const region = full ? ' role="region" aria-label="' + e(label + copy.questionSuffix) + '"' : '';
    const categoryHeading = full && !editing ? '<p class="faq-result-heading" aria-hidden="true">' + e(label) + '</p>' : '';
    return '<div class="faq-questions" id="faq-questions-' + index + '"' + region + (editing && index ? ' hidden' : '') + '>' + categoryHeading +
      questions.map((item, question) => {
        const id = 'faq-answer-' + index + '-' + question;
        const expanded = !editing || question === 0;
        const base = full && !editing ? 'faq-question-' + createHash('sha256').update(item.title).digest('hex').slice(0,20) : '';
        const occurrence = base ? (ids.get(base) || 0) + 1 : 0;
        if (base) ids.set(base, occurrence);
        const anchor = base && base + (occurrence > 1 ? '-' + occurrence : '');
        return '<div class="faq-question"' + (anchor ? ' id="' + anchor + '"' : '') + '><' + heading + '><button type="button" aria-expanded="' + expanded +
          '" aria-controls="' + id + '"' + (editing ? '' : ' disabled') + '><span>' + e(item.title) + '</span>' +
          '<svg class="faq-chevron" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="m4 7 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
          '</button></' + heading + '><div class="faq-answerPanel" id="' + id + '" aria-hidden="' + !expanded +
          '"><div class="faq-answerClip"><p class="faq-answer">' + renderAnswer(correctCashAppTag(item.answer)) + '</p>' +
          (anchor ? '<a class="faq-question-link" href="#' + anchor + '" aria-label="Link to this question" title="Link to this question"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.7 1.7M14 11a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.7-1.7"/><path class="faq-link-check" d="m5 12 4 4 10-10"/></svg><span class="faq-link-status" role="status"></span></a>' : '') + '</div></div></div>';
      }).join('') + '</div>';
  }).join('');
  const more = full ? '' : '<a class="button site-action faq-more" href="/faq">' + e(copy.homeButton.trim() || faqDefaults.homeButton) + '</a>';
  return '<section class="faq-root" data-faq' + (editing ? '' : ' data-faq-static') + ' data-search-placeholder="' + e(copy.searchPlaceholder) + '" data-no-search-results="' + e(copy.noSearchResults) + '" aria-label="' + e(copy.region) + '">' + tabs + panels + more + '</section>';
}

const posters=new Set(readdirSync(new URL('../public/posters/',import.meta.url)));
function youtubeVideo(item, promo = false, copy = widgetCopyDefaults.videos) {
  const id=youtubeId(item.videoUrl);
  if(!id)return '';
  const poster=posters.has(id+'.jpg')?
    '<img src="/posters/'+id+'.jpg" alt="" loading="lazy">':'';
  const watch = 'https://www.youtube.com/watch?v=' + id;
  return '<article class="video-tile"><div class="video-player"><a class="video-play" data-youtube="' + id +
    '" data-video-title="' + e(item.title) + '" aria-label="' + e(copy.playPrefix + item.title) + '" href="' + watch + '">' +
    poster + '<span class="video-playIcon" aria-hidden="true">▶</span>' +
    '<span class="video-videoTitle">' + e(item.title) + '</span></a></div>' +
    (promo ? '' : '<h2 class="video-caption"><a href="' + watch + '" target="_blank" rel="noopener noreferrer">' + e(item.title) + '</a></h2>') +
    '</article>';
}

function team(items, variants, labels) {
  return teamMarkup(items, (photo, alt) => picture(photo, alt, variants, {
    sizes: teamPortraitSizes(variants[photo?.split('/').at(-1)])
  }), 'team-pages', labels);
}

export function eventAlbums(rows) {
  return group(rows.filter(photo=>photo.photo).sort((a, b) => b.galleryPosition - a.galleryPosition || a.position - b.position), 'gallery');
}

// Albums can be reordered and their cover photo can change independently of the recap.
const albumId=name=>'album-'+createHash('sha256').update(name).digest('hex').slice(0,12);
export function galleryPath(catalogue) {
  const page=catalogue?.byId.get('/event-galleries');
  return catalogue ? (page?.visibility==='public'?page.path:null) : '/event-galleries';
}

export function linkRecaps($,albums,settings,path) {
  if(!path)return;
  const names=new Set(albums.map(album=>album[0].gallery));
  const byEvent=new Map(Object.entries(settings?.albumEvents??{}).map(([name,id])=>[id,name]));
  const label=settings?.widgetCopy?.events?.gallery||widgetCopyDefaults.events.gallery;
  $('main [data-album],main [data-recap-id]').each((_,node)=>{
    const recap=$(node);
    const name=byEvent.get(recap.attr('data-recap-id'))??recap.attr('data-album');
    if(!names.has(name))return;
    const link=$('<a class="recap-gallery" data-shared-copy>').attr('href',path+'#'+albumId(name)).text(label);
    const summary=recap.find('.comp-mx25f24l');
    (summary.length?summary:recap).append(link);
  });
}

function galleryPreview(albums,variants,path) {
  if(!path)return '';
  return albums.slice(0,3).map(([photo])=>
    '<a href="'+e(path)+'#'+albumId(photo.gallery)+'">'+
    picture(photo.photo,photo.altText,variants,{sizes:'(max-width: 700px) 30vw, 220px'})+
    '<span>'+e(photo.gallery)+'</span></a>').join('');
}

function galleries(albums, variants, copy = widgetCopyDefaults.galleries) {
  return '<div class="album-root"><div class="album-grid">' + albums.map(photos =>
    '<article class="album-album" id="'+albumId(photos[0].gallery)+'" data-gallery><div class="album-cover">' + photos.map((photo, i) =>
      '<div class="album-slideFrame" data-slide' + (i ? ' hidden' : '') + '><a class="album-photoButton" data-gallery-photo href="' + e(photo.photo) +
      '" data-caption="' + e(photo.caption) + '" data-description="' + e(photo.description) + '" aria-label="' + e(copy.viewPrefix + (photo.altText || photo.gallery)) + '">' +
      picture(photo.photo, photo.altText || photo.gallery, variants, { sizes: '(max-width: 600px) 90vw, (max-width: 900px) 45vw, 30vw' }) + '</a></div>').join('') +
      (photos.length > 1 ? stepButton('album-', -1, copy.previous) + stepButton('album-', 1, copy.next) : '') +
      '<span class="album-count" role="status" aria-live="polite" data-counter>1 / ' + photos.length + '</span></div><h2>' +
      e(photos[0].gallery) + '</h2></article>').join('') +
      '</div><p class="album-footer">' + e(copy.footerIntro) + '<a href="/events">' + e(copy.footerLink) + '</a></p>' +
      '<p class="album-press">' + e(copy.pressLabel) + '<a href="mailto:themoralcoalition@gmail.com">themoralcoalition@gmail.com</a></p></div>';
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
  return '<form class="signup-card" method="post" data-application="' + e(mode) + '" data-portal="' + e(portal) + '" data-terms-version="' + e(applicationTermsVersion) + '">' +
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
    '<p class="signup-privacyNote">If approved, you’ll create your membership password in the TMC Portal. Sign in with your registered name and password. If another account has the same name, you may need your account number.</p>' +
    (mode === 'preview' ? '<div class="signup-captcha"><p class="signup-privacyNote" data-editor-only>Preview form. Use sample information. A confirmation email will not be sent.</p></div>' : '<div class="signup-captcha" data-captcha></div>') +
    '<button type="submit" class="signup-submit">Submit application</button>' +
    formValidation('application-validation-error') + '<div class="form-status" role="status" tabindex="-1" data-form-status></div></form>';
}

export function eventCards(rows, past = false, copy = widgetCopyDefaults.events) {
  return rows.map((item, index) => {
    const start = new Date(item.start);
    const date = past ? pastEventDate(item) : eventDateRange(item,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
    const {description,photo:candidate} = eventPresentation(item,past);
    const photo = candidate || 'https://portal.themoralcoalition.org/tmc-event-placeholder.svg';
    const $ = load(eventTemplates[past ? 'past' : 'upcoming'].replaceAll('__0', '__' + (100 + index)), {}, false);
    $('h3').text(item.title);
    $('h3').wrapInner($('<a>').attr('href','/events/'+item.id));
    $('img').attr({ src:photo, alt:item.title });
    const detail = $('<time>').attr('datetime', start.toISOString()).text(date);
    if (past) {
      $('.comp-mx25f24g p').empty().append(detail);
      $('.comp-mx25f24l p').text(description);
      $('li').attr('data-live-recaps', 'true');
      $('.comp-mx25f23z').attr('data-recap-id',item.id);
      return $.html();
    }
    const id = 'tmc-event-details-portal-' + item.id;
    const summary = description.replace(/\s+/g, ' ').trim();
    const location = eventLocationLabel(item);
    const isVirtual = isVirtualEvent(item);
    const startMs = +start;
    const registrationOpen = item.registration && startMs > Date.now();
    const registrationUrl = 'https://portal.themoralcoalition.org/event-registration/' + item.id;
    const portalUrl = 'https://portal.themoralcoalition.org/events#event-' + item.id;
    if (summary) $('.comp-mx25f2021 p').text(summary);
    else $('.comp-mx25f2021').attr('hidden', '');
    if (location) $('.comp-mx25f2151 p').text(location);
    else $('.comp-mx25f2151').attr('hidden', '');
    $('.comp-mx25f21b p').empty().append(detail);
    const cardNote = item.registrationRequired && registrationOpen ? 'Registration is required to attend.' : '';
    if (cardNote) $('.comp-mx25f21b').after('<p class="event-join-note">' + cardNote + '</p>');
    $('.comp-mx283sox').attr('href', '#' + id);
    const times=calendarTimes(item);
    const calendarDetails = [
      description,
      times.note,
      isVirtual ? (registrationOpen ? 'Register for joining details: ' + registrationUrl : 'Joining details for members: ' + portalUrl) : ''
    ].filter(Boolean).join('\n\n');
    const calendarLocation = item.location?.trim() || (item.mode === 'remote' ? 'Online' : '');
    const calendar = new URLSearchParams({
      action:'TEMPLATE',
      text:item.title,
      dates:times.start + '/' + times.end,
      details:calendarDetails,
      ...(calendarLocation ? { location:calendarLocation } : {})
    });
    const calendarUrl = 'https://calendar.google.com/calendar/render?' + calendar;
    const calendarOptionsId = 'tmc-calendar-options-' + item.id;
    const calendarBtn = $('.comp-mx25f21g').addClass('event-card-btn');
    calendarBtn.attr('href', '#' + calendarOptionsId);
    calendarBtn.find('.label').text('Add to Calendar');
    const actions = $('.event-card-actions');
    if (registrationOpen) {
      actions.prepend($('<a>').addClass('event-card-btn event-registration-action').attr('href', registrationUrl).text('Register'));
    } else if (isVirtual) {
      actions.prepend($('<a>').addClass('event-card-btn event-registration-action').attr('href', portalUrl).text('Join in Portal'));
    }
    const dialogNote = isVirtual
      ? (item.registrationRequired && registrationOpen ? 'Registration is required to attend. ' : '') +
        (registrationOpen ? 'Register to receive the joining link by email. Members can also join in the TMC Portal.' : 'The joining link is available to members in the TMC Portal.')
      : item.registrationRequired && registrationOpen
        ? 'Registration is required to attend.'
        : '';
    return $.html() + '<dialog class="event-details" id="' + id + '" aria-label="' + e(item.title) + '">' +
      '<form method="dialog"><button aria-label="' + e(copy.close) + '">×</button></form><h2>' + e(item.title) + '</h2>' +
      '<p class="event-meta">' + e([date, location].filter(Boolean).join(' • ')) + '</p>' +
      (dialogNote ? '<p class="event-join-note">' + e(dialogNote) + '</p>' : '') +
      '<p class="event-description">' + e(description) + '</p><div class="event-actions">' +
      (registrationOpen ? '<a class="event-registration-action" href="' + e(registrationUrl) + '">Register for this event</a>' : '') +
      (isVirtual ? '<a class="' + (registrationOpen ? 'event-secondary-action' : 'event-registration-action') + '" href="' + e(portalUrl) + '">Join in TMC Portal</a>' : '') +
      '<a class="event-secondary-action" href="/events/' + e(item.id) + '">' + e(copy.view) + '</a></div></dialog>' +
      '<dialog class="event-details event-calendar-choice" id="' + e(calendarOptionsId) + '" aria-label="Add ' + e(item.title) + ' to your calendar">' +
      '<form method="dialog"><button aria-label="' + e(copy.close) + '">×</button></form><h2>Add to Calendar</h2>' +
      '<p class="event-meta">Choose how you’d like to add this event.</p><div class="event-actions">' +
      '<a class="event-registration-action" href="' + e(calendarUrl) + '" target="_blank" rel="noopener noreferrer">Google Calendar</a>' +
      '<a class="event-secondary-action" href="/events/' + e(item.id) + '?calendar=ics" download>Download .ics</a></div></dialog>';
  }).join('');
}

function upcomingEvents(rows, copy, unavailable) {
  const $ = load(upcomingLayout, {}, false);
  const list = $('ul');
  if(!rows.length){
    const message=unavailable?'We couldn’t load upcoming events. Please try again shortly.':'No upcoming events are scheduled right now.';
    list.replaceWith($('<p class="events-empty">').text(message));
    return $.html();
  }
  const cards = load(eventCards(rows, false, copy), {}, false);
  list.append(cards('li').toArray().map(card=>cards.html(card)).join(''));
  return $.html() + cards('dialog').toArray().map(dialog=>cards.html(dialog)).join('');
}

// Override visible copy without changing field names, option values or form behavior.
export {widgetCopyDefaults};
function configureFormMarkup(markup,kind,settings){
  const custom=settings?.widgetCopy?.[kind];
  const feedback=settings?.widgetCopy?.feedback;
  if(!custom&&!feedback)return markup;
  const $=load(markup,{},false);
  const defaults=widgetCopyDefaults[kind];
  const setText=(selector,key)=>{
    if(!Object.hasOwn(custom??{},key))return;
    const node=$(selector).first().contents().filter((_,node)=>node.type==='text')[0];
    if(node)node.data=custom[key];
  };
  const setLabel=setText;
  if(kind==='contact'){
    const fields=['firstName','lastName','email','inquiry','message'];
    setText('.contact-shell h3','heading');
    for(const name of fields)setLabel('label:has([name="'+name+'"])',name);
    for(const [key,value] of [['general','General inquiry'],['volunteer','Volunteer'],['partnership','Partnership'],['other','Other']]){
      if(Object.hasOwn(custom??{},key))$('select[name="inquiry"] option').filter((_,node)=>$(node).attr('value')===value||$(node).text()===defaults[key]).each((_,node)=>{const option=$(node);if(node.attribs.value===undefined)option.attr('value',option.text());option.text(custom[key]);});
    }
    if(Object.hasOwn(custom??{},'submit'))$('.contact-submit').text(custom.submit);
  }else{
    setText('legend','legend');
    for(const name of ['email','firstName','lastName','birthdate','phone','address','reason']){
      const key=name==='birthdate'?'birthday':name;
      setLabel('label:has([name="'+name+'"])',key);
    }
    setText('#signup-age-hint','ageHint');setText('.signup-countryLabel','countryCode');
    for(const [selector,key] of [['.signup-countryPanel','chooseCountry'],['.signup-countryPanel input','searchCountries']]){
      if(Object.hasOwn(custom??{},key)){
        if(key==='chooseCountry')$(selector).attr('aria-label',custom[key]);
        else $(selector).attr({'aria-label':custom[key],placeholder:custom[key]});
      }
    }
    if(Object.hasOwn(custom??{},'reasonPlaceholder'))$('[name="reason"]').attr('placeholder',custom.reasonPlaceholder);
    setLabel('label:has([name="subscribe"])','newsletter');
    const agreement=$('.signup-agreement > span').first().contents().filter((_,node)=>node.type==='text').toArray();
    for(const [i,key] of ['acceptIntro','acceptMiddle','acceptEnd'].entries()){
      if(Object.hasOwn(custom??{},key)&&agreement[i])agreement[i].data=custom[key];
    }
    if(Object.hasOwn(custom??{},'terms'))$('.signup-agreement a[href="/terms-conditions"]').text(custom.terms);
    if(Object.hasOwn(custom??{},'privacy'))$('.signup-agreement a[href="/privacy-policy"]').text(custom.privacy);
    setText('[data-minor]','minor');setText('.signup-card > .signup-privacyNote','privacyNote');
    if(Object.hasOwn(custom??{},'previewNote'))$('.signup-captcha .signup-privacyNote').text(custom.previewNote);
    if(Object.hasOwn(custom??{},'submit'))$('.signup-submit').text(custom.submit);
    if(Object.hasOwn(custom??{},'underageError'))$('[data-application]').attr('data-underage-error',custom.underageError);
    if(Object.hasOwn(custom??{},'phoneError'))$('[data-application]').attr('data-phone-error',custom.phoneError);
    if(Object.hasOwn(custom??{},'countryError'))$('[data-country-picker]').attr('data-country-error',custom.countryError);
  }
  for(const [key,value] of Object.entries(feedback??{})){
    if(Object.hasOwn(widgetCopyDefaults.feedback,key))$('form, .contact-shell').first().attr('data-copy-'+key.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()),value);
  }
  return $.html();
}

function nextEvent(event,copy) {
  if(!event)return '';
  const date=eventDateRange(event,{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
  return '<h2>'+e(copy.nextEvent)+'</h2><a href="/events/'+e(event.id)+'">'+e(event.title)+'</a>'+
    '<time datetime="'+e(event.start)+'">'+e(date)+'</time>';
}

export function renderSlot(slot, { cms, variants, mode, portal, upcoming, next, recapCount, eventsUnavailable, contactKey, teamMembers, teamLabels, siteSettings, canvas, interactive, catalogue, donations }) {
  const labels = group => ({...widgetCopyDefaults[group],...siteSettings?.widgetCopy?.[group]});
  const videos=siteSettings?.featuredVideos??cms.TmcFeaturedVideos;
  switch (slot) {
    case 'next-event': return !next&&canvas&&!interactive
      ? '<h2>'+e(labels('home').nextEvent)+'</h2><span data-editor-only>Hidden until a public event is scheduled.</span>'
      : nextEvent(next,labels('home'));
    case 'recap-count': {
      const copy=labels('home');
      return '<h3>'+recapCount+(eventsUnavailable?'+':'')+'</h3><p>'+e(copy.recaps)+'</p><a href="/events#comp-mukkyv651">'+e(copy.archive)+'</a>';
    }
    case 'gallery-preview': return galleryPreview(siteSettings?.albums??eventAlbums(cms.TmcEventPhotos),variants,galleryPath(catalogue));
    case 'contact': return configureFormMarkup(contact(contactKey),'contact',siteSettings);
    case 'application': return configureFormMarkup(application(mode, portal),'application',siteSettings);
    case 'faq':
    case 'faq-page': return faq(siteSettings?.faq ?? defaultFaq(cms.TmcFaqQuestions), labels('faq'), slot === 'faq-page', canvas && !interactive, siteSettings, portal, catalogue, donations);
    case 'promo': return '<div class="video-root video-promo" data-featured-video>' + youtubeVideo(videos[0], true,labels('videos')) + '</div>';
    case 'videos': return '<div class="video-root"><div class="video-gallery">' + videos.map(item=>youtubeVideo(item,false,labels('videos'))).join('') + '</div></div>';
    case 'team': return team(teamMembers ?? cms.TmcTeamMembers, variants, teamLabels);
    case 'galleries': return galleries(siteSettings?.albums??eventAlbums(cms.TmcEventPhotos), variants,labels('galleries'));
    case 'upcoming': return upcomingEvents(upcoming,labels('events'),eventsUnavailable);
    default: throw Error('Unknown site widget: ' + slot);
  }
}
