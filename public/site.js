'use strict';

for(const filters of document.querySelectorAll('.blog-filters')){
  const input=filters.querySelector('input'),select=filters.querySelector('select');
  const cards=[...filters.nextElementSibling?.querySelectorAll('[data-post-categories]')??[]];
  if(!cards.length)continue;
  const matches=cards.map(card=>({
    card, text:card.textContent.replace(/\s+/g,' ').toLowerCase(), categories:card.dataset.postCategories.split(' ')
  }));
  const status=filters.querySelector('[role=status]');
  const update=()=>{
    const query=input.value.trim().toLowerCase();
    let count=0;
    for(const {card,text,categories} of matches){
      card.hidden=!text.includes(query)||Boolean(select?.value&&!categories.includes(select.value));
      if(!card.hidden)count++;
    }
    status.textContent=!count?'No matching articles. Try another search or category.':
      query||select?.value?count+(count===1?' article':' articles'):'';
  };
  input.addEventListener('input',update);
  select?.addEventListener('change',update);
  filters.hidden=false;
  update();
}

for(const group of document.querySelectorAll('[data-share-url]')){
  const url=group.dataset.shareUrl;
  const title=group.dataset.shareTitle;
  const status=group.querySelector('[data-share-status]');
  const native=group.querySelector('[data-share-native]');
  const copy=group.querySelector('[data-share-copy]');
  let reset;
  if(navigator.share){
    native.hidden=false;
    native.addEventListener('click',async()=>{
      try{await navigator.share({url,title});}
      catch(error){if(error.name!=='AbortError')status.textContent='Use Copy link to share this page.';}
    });
  }
  copy.addEventListener('click',async()=>{
    clearTimeout(reset);
    try{
      await navigator.clipboard.writeText(url);status.textContent='Link copied.';
      reset=setTimeout(()=>{status.textContent='';},3500);
    }
    catch{
      const input=document.createElement('input');
      input.value=url;input.readOnly=true;input.setAttribute('aria-label','Shareable link');
      status.replaceChildren(input);input.focus();input.select();
    }
  });
}

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  for (const node of document.querySelectorAll('[data-wix-motion]')) {
    const [type,trigger,,,threshold]=node.dataset.wixMotion.split(',');
    if (type === 'BgReveal' && trigger === 'viewProgress') {
      node.classList.add('wix-bg-reveal');
    }
  }
}

function shift(panel, direction) {
  const track = panel.querySelector('.team-pages');
  const slides = [...panel.querySelectorAll('[data-slide]')];
  const active = slides.findIndex(slide => track ? slide.dataset.active === 'true' : !slide.hidden);
  const index = (active + direction + slides.length) % slides.length;
  if (active < 0 || slides.length < 2) return;
  if (track) {
    if(slides[active].contains(document.activeElement)){
      panel.querySelector('[data-step="'+direction+'"]')?.focus({preventScroll:true});
    }
    for (const slide of slides) delete slide.dataset.exiting;
    slides[active].dataset.active = 'false';
    slides[active].setAttribute('aria-hidden', 'true');
    track.dataset.direction = direction < 0 ? 'previous' : 'next';
    slides[active].dataset.exiting = 'true';
    slides[index].dataset.active = 'true';
    slides[index].setAttribute('aria-hidden', 'false');
    slides[index].addEventListener('animationend', () => {
      if (slides[index].dataset.active === 'true') {
        delete slides[active].dataset.exiting;
        delete track.dataset.direction;
      }
    }, { once: true });
  } else {
    const cover = panel.querySelector('.album-cover');
    cover.querySelector('.album-leaving')?.remove();
    const exiting = slides[active].cloneNode(true);
    exiting.removeAttribute('data-slide');
    exiting.querySelector('[data-gallery-photo]').removeAttribute('data-gallery-photo');
    exiting.classList.add('album-leaving');
    exiting.inert = true;
    exiting.setAttribute('aria-hidden', 'true');
    slides[active].hidden = true;
    slides[index].hidden = false;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      cover.prepend(exiting);
      const timing = { duration:280, easing:'ease-in-out' };
      slides[index].animate([{ translate:direction * 100 + '%' }, { translate:'0' }], timing);
      exiting.animate([{ translate:'0' }, { translate:direction * -100 + '%' }], timing).onfinish = () => exiting.remove();
    }
  }
  panel.querySelector('[data-counter]').textContent = String(index + 1) + ' / ' + slides.length;
  return slides[index];
}

let activePhoto;
let photoOpener;
let photoPanel;
let photoIndex;
const showPhoto = anchor => {
  const photo = anchor.querySelector('img');
  activePhoto.querySelector('img').src = anchor.href;
  activePhoto.querySelector('img').alt = photo.alt;
  const album = photoPanel.querySelector('h2')?.textContent;
  const position = (photoIndex + 1) + ' / ' + photoPanel.querySelectorAll('[data-gallery-photo]').length;
  activePhoto.setAttribute('aria-label', album + ' photo viewer');
  activePhoto.querySelector('[data-caption]').textContent = [album, position, anchor.dataset.caption].filter(Boolean).join(' · ');
  const description = activePhoto.querySelector('[data-description]');
  description.textContent = anchor.dataset.description || '';
  description.hidden = !description.textContent;
};
function movePhoto(increment) {
  const photos = [...photoPanel.querySelectorAll('[data-gallery-photo]')];
  photoIndex = (photoIndex + increment + photos.length) % photos.length;
  showPhoto(photos[photoIndex]);
}

document.addEventListener('click', async event => {
  const link=event.target.closest('[data-cover-video]');
  if(!link || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)return;
  event.preventDefault();
  try {
    let video = link.parentElement.querySelector('video');
    if(!video){
      const poster=link.parentElement.querySelector('img[data-hook="cover-media-first-frame"]');
      if(!poster){location.assign(link.href);return;}
      video=document.createElement('video');
      for(const {name,value} of poster.attributes){
        if(!['src','alt','aria-hidden'].includes(name))video.setAttribute(name,value);
      }
      video.poster=poster.src;
      video.playsInline=true;
      video.preload='none';
      for(const name of JSON.parse(link.dataset.videoSources)){
        const source=document.createElement('source');
        source.src=new URL(name,link.href).href;
        source.type='video/mp4';
        video.append(source);
      }
      poster.replaceWith(video);
    }
    video.controls = true;
    video.muted = false;
    video.removeAttribute('aria-hidden');
    video.removeAttribute('tabindex');
    await video.play();
    link.hidden = true;
    video.focus();
  } catch {
    location.assign(link.href);
  }
});

let playingVideo;
function playVideo(video, autoplay = false) {
  const player = video.closest('.video-player');
  if (playingVideo && !autoplay) {
    const [previous, poster] = playingVideo;
    previous.replaceChildren(poster);
    previous.parentElement.querySelector('.video-external')?.remove();
  }
  const frame = document.createElement('iframe');
  frame.src = 'https://www.youtube-nocookie.com/embed/' + video.dataset.youtube + '?autoplay=1&rel=0' + (autoplay ? '&mute=1' : '');
  frame.title = video.dataset.videoTitle || 'Video';
  frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.allowFullscreen = true;
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  video.replaceWith(frame);
  const watch = document.createElement('a');
  watch.className = 'video-external';
  watch.href = video.href;
  watch.target = '_blank';
  watch.rel = 'noopener noreferrer';
  watch.textContent = 'Watch on YouTube';
  player.after(watch);
  if (!autoplay) {
    playingVideo = [player, video];
    frame.focus();
  }
}

// Keep featured video poster visible until the visitor explicitly clicks Play.

const fallbackMenu = document.querySelector('details.tmc-mobile-menu');
if (fallbackMenu) {
  const replacement = document.createElement('div');
  replacement.className = 'tmc-mobile-menu';
  replacement.innerHTML = '<button class="tmc-menu-toggle" type="button" aria-label="Menu" aria-haspopup="dialog" aria-controls="tmc-mobile-drawer"><span aria-hidden="true"></span></button>' +
    '<dialog class="tmc-mobile-drawer" id="tmc-mobile-drawer" aria-label="Site menu"><form method="dialog"><button type="submit" class="tmc-menu-close" aria-label="Close menu" autofocus>×</button></form></dialog>';
  replacement.querySelector('dialog').append(fallbackMenu.querySelector('nav'));
  fallbackMenu.replaceWith(replacement);
}

function initializeFaqSearch(faq, categories, controls, category, open) {
  const fold = text => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’]/g, '');
  const normalize = text => fold(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const groups = categories.map(button => {
    const panel = controls(button);
    const heading = panel.querySelector('.faq-result-heading');
    heading.hidden = true;
    const rows = [...panel.querySelectorAll('.faq-question')].map(row => {
      const question = row.querySelector('button');
      const title = question.querySelector('span');
      const answer = row.querySelector('.faq-answer');
      const text = normalize([button.textContent, title.textContent, answer.textContent].join(' '));
      return {row, question, title, answer, text};
    });
    const count = document.createElement('span');
    count.className = 'faq-category-count';
    count.textContent = ' ' + rows.length;
    count.setAttribute('aria-hidden', 'true');
    button.setAttribute('aria-label', button.textContent + ' ' + rows.length + (rows.length === 1 ? ' question' : ' questions'));
    button.append(count);
    return {button, panel, heading, rows};
  });
  let active = categories.find(button => button.getAttribute('aria-pressed') === 'true') ?? categories[0];
  // undefined means no active search; null means the previous category was fully collapsed.
  let previouslyOpen;
  const toolbar = document.createElement('div');
  toolbar.className = 'faq-search';
  toolbar.innerHTML = '<input type="search" aria-label="Search questions and answers" placeholder="Search questions" autocomplete="off">' +
    '<button type="button" class="faq-search-clear" aria-label="Clear search" hidden><svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="m6 6 8 8m0-8-8 8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button><p class="faq-search-status" role="status"></p>';
  faq.prepend(toolbar);
  const input = toolbar.querySelector('input');
  input.placeholder = faq.dataset.searchPlaceholder || 'Search questions';
  const clear = toolbar.querySelector('button');
  const status = toolbar.querySelector('[role="status"]');

  function select(button, restore = false) {
    input.value = '';
    clear.hidden = true;
    const wasSearching = previouslyOpen !== undefined;
    if (!wasSearching && button === active) return;
    active = button;
    status.textContent = '';
    if (wasSearching) {
      clearHighlights();
      for (const {heading, rows} of groups) {
        heading.hidden = true;
        for (const {row} of rows) row.hidden = false;
      }
    }
    category(button);
    if (wasSearching && restore) {
      for (const {question} of groups.find(group => group.button === button).rows) {
        open(question, question === previouslyOpen);
      }
    }
    previouslyOpen = undefined;
  }

  function reset() {
    select(active, true);
  }

  function clearHighlights() {
    for (const mark of faq.querySelectorAll('mark[data-faq-match]')) {
      const parent = mark.parentNode;
      mark.replaceWith(...mark.childNodes);
      parent.normalize();
    }
  }

  // Match normalized text while retaining the original spelling and existing answer links.
  function highlight(root, terms) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      let value = '', offset = 0;
      const starts = [], ends = [];
      for (const char of node.data) {
        const part = fold(char).replace(/[^\p{L}\p{N}]/gu, ' ');
        for (let i = 0; i < part.length; i++) {
          starts.push(offset);
          ends.push(offset + char.length);
        }
        value += part;
        offset += char.length;
      }
      const matches = [];
      for (const term of terms) {
        let index = value.indexOf(term);
        while (index >= 0) {
          matches.push([starts[index], ends[index + term.length - 1]]);
          index = value.indexOf(term, index + term.length);
        }
      }
      matches.sort((a,b) => a[0] - b[0]);
      const ranges = [];
      for (const match of matches) {
        if (ranges.length && match[0] <= ranges.at(-1)[1]) ranges.at(-1)[1] = Math.max(ranges.at(-1)[1], match[1]);
        else ranges.push(match);
      }
      if (!ranges.length) continue;
      const fragment = document.createDocumentFragment();
      let cursor = 0;
      for (const [start,end] of ranges) {
        fragment.append(node.data.slice(cursor, start));
        const mark = document.createElement('mark');
        mark.dataset.faqMatch = '';
        mark.textContent = node.data.slice(start, end);
        fragment.append(mark);
        cursor = end;
      }
      fragment.append(node.data.slice(cursor));
      node.replaceWith(fragment);
    }
  }

  function filter() {
    const terms = normalize(input.value).split(/\s+/).filter(Boolean);
    clear.hidden = !input.value;
    if (!terms.length) {
      if (previouslyOpen !== undefined) {
        const value = input.value;
        reset();
        input.value = value;
        clear.hidden = !value;
      }
      return;
    }
    const starting = previouslyOpen === undefined;
    if (starting) {
      previouslyOpen = groups.find(group => group.button === active).rows
        .find(({question}) => question.getAttribute('aria-expanded') === 'true')?.question ?? null;
    }
    clearHighlights();
    let found = false;
    for (const {button, panel, heading, rows} of groups) {
      button.setAttribute('aria-pressed', 'false');
      let matches = false;
      for (const {row, question, title, answer, text} of rows) {
        const match = terms.every(term => text.includes(term));
        row.hidden = !match;
        if (starting || !match) open(question, false);
        if (match) {
          highlight(title, terms);
          highlight(answer, terms);
          matches = true;
        }
      }
      panel.hidden = !matches;
      heading.hidden = !matches;
      if (matches) highlight(heading, terms);
      if (matches) found = true;
    }
    status.textContent = found ? '' : (faq.dataset.noSearchResults || 'No matching questions. Try a different search.');
  }
  input.addEventListener('input', filter);
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape' && input.value) {
      event.preventDefault();
      reset();
    }
  });
  clear.addEventListener('click', () => {
    reset();
    input.focus();
  });
  return {select};
}

// One handler per live widget; removed preview widgets must not retain window listeners.
const faqHashHandlers = new WeakMap();
window.addEventListener('hashchange', () => {
  const row = document.getElementById(location.hash.slice(1));
  const faq = row?.closest('[data-faq]');
  if (faq) faqHashHandlers.get(faq)?.();
});
function initializeFaq() {
 for (const faq of document.querySelectorAll('[data-faq]:not([data-faq-ready])')) {
  const categories = [...faq.querySelectorAll('[data-faq-category]')];
  const controls = button => document.getElementById(button.getAttribute('aria-controls'));
  function open(question, expanded) {
    question.setAttribute('aria-expanded', String(expanded));
    const panel = controls(question);
    panel.setAttribute('aria-hidden', String(!expanded));
    panel.inert = !expanded;
  }
  function category(selected) {
    for (const button of categories) {
      button.setAttribute('aria-pressed', String(button === selected));
      controls(button).hidden = button !== selected;
    }
    controls(selected).querySelectorAll('[aria-expanded]').forEach((question, index) => open(question, index === 0));
  }
  const requested = new URLSearchParams(location.search).get('categoryId');
  const selected = categories.find(button => button.dataset.faqCategory === requested) ?? categories[0];
  // Server-rendered answers start open so the full FAQ remains readable without JavaScript.
  for (const panel of faq.querySelectorAll('.faq-questions')) {
    panel.querySelectorAll('button[aria-expanded]').forEach((question, index) => {
      question.disabled = false;
      open(question, index === 0);
    });
  }
  if (selected) category(selected);
  const tabs = faq.querySelector('.faq-categories');
  if (tabs) tabs.hidden = false;
  faq.removeAttribute('data-faq-static');
  let search;
  // The editor only loads this script in interactive Preview mode.
  if (categories.length && faq.closest('[data-site-slot="faq-page"]')) {
    search = initializeFaqSearch(faq, categories, controls, category, open);
  }
  function revealLinkedQuestion() {
    const row = document.getElementById(location.hash.slice(1));
    if (!row?.matches('.faq-question') || !faq.contains(row)) return;
    const tab = categories.find(button => controls(button) === row.closest('.faq-questions'));
    if (!tab) return;
    search.select(tab);
    const question = row.querySelector('button[aria-expanded]');
    row.closest('.faq-questions').querySelectorAll('button[aria-expanded]').forEach(item => open(item, item === question));
    requestAnimationFrame(() => row.scrollIntoView({block:'start'}));
  }
  if (search) {
    if (navigator.clipboard?.writeText) {
      for (const link of faq.querySelectorAll('.faq-question-link')) {
        link.setAttribute('aria-label', 'Copy question link');
        link.title = 'Copy question link';
      }
    }
    faqHashHandlers.set(faq, revealLinkedQuestion);
    revealLinkedQuestion();
  }
  faq.addEventListener('click', event => {
    const link = event.target.closest('.faq-question-link');
    if (link && navigator.clipboard?.writeText && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      const url = new URL(document.querySelector('link[rel="canonical"]')?.href || location.href);
      url.hash = link.hash;
      navigator.clipboard.writeText(url.href).then(() => {
        link.setAttribute('aria-label', 'Link copied');
        link.title = 'Link copied';
        link.querySelector('[role="status"]').textContent = 'Link copied';
        link.dataset.copied = '';
      }).catch(() => {
        link.setAttribute('aria-label', 'Link to this question');
        link.title = 'Link to this question';
        delete link.dataset.copied;
        link.querySelector('[role="status"]').textContent = '';
        location.hash = link.hash;
      });
      return;
    }
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-faq-category')) {
      if (search) search.select(button);
      else category(button);
    } else if (button.hasAttribute('aria-expanded')) {
      const expanded = button.getAttribute('aria-expanded') === 'true';
      button.closest('.faq-questions').querySelectorAll('[aria-expanded]').forEach(question => open(question, question === button && !expanded));
    }
  });
  faq.dataset.faqReady='';
 }
}
function initializeSectionJump() {
  for (const select of document.querySelectorAll('[data-section-jump]:not([data-ready])')) {
    select.dataset.ready = 'true';
    select.addEventListener('change', () => {
      const target = document.getElementById(select.value);
      if (!target) return;
      history.replaceState(null, '', `#${target.id}`);
      target.scrollIntoView({
        block: 'start',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
      });
      select.selectedIndex = 0;
    });
  }
}
initializeFaq();
initializeSectionJump();
if(document.body.matches('[data-canvas]')) {
  document.addEventListener('tmc:canvas-update', initializeFaq);
  document.addEventListener('tmc:canvas-update', initializeSectionJump);
}
else window.addEventListener('pageshow', event => {
  // A back/forward snapshot can bypass HTTP no-store; request the current publication.
  if(event.persisted && document.querySelector('[data-faq]'))location.reload();
});

document.addEventListener('keydown', event => {
  const carousel = event.target.closest('[data-carousel], [data-gallery]:not([data-managed-gallery])');
  if (!carousel || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  shift(carousel, event.key === 'ArrowLeft' ? -1 : 1);
});

const inquiryParam = new URLSearchParams(location.search).get('inquiry');
const initialInquiry = inquiryParam==='volunteer'?'Volunteer':inquiryParam==='partnership'?'Partnership':null;
if(initialInquiry && location.hash==='#contact'){
  const field=document.querySelector('#contact [name=inquiry]');
  if(field)field.value=initialInquiry;
}
document.addEventListener('click', event => {
  const menu = event.target.closest('.tmc-menu-toggle');
  if (menu) document.getElementById(menu.getAttribute('aria-controls')).showModal();
  const contactLink = event.target.closest('#comp-mulqnkrw, #comp-mulqnktv, [data-import-original-id="comp-mulqnkrw"], [data-import-original-id="comp-mulqnktv"]');
  if (contactLink) {
    const inquiry = contactLink.closest('[data-import-instance]')?.querySelector('[data-contact] [name=inquiry]') ??
      document.querySelector('[data-contact] [name=inquiry]');
    if (inquiry) {
      event.preventDefault();
      inquiry.value = (contactLink.dataset.importOriginalId??contactLink.id) === 'comp-mulqnkrw' ? 'Volunteer' : 'Partnership';
      inquiry.focus({preventScroll:true});
      inquiry.closest('form').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    }
  }
  const calendarOptions = event.target.closest('a[href^="#tmc-calendar-options-"]');
  if (calendarOptions) {
    const dialog = document.getElementById(calendarOptions.hash.slice(1));
    if (dialog instanceof HTMLDialogElement) {
      event.preventDefault();
      dialog.showModal();
    }
  }
  const details = event.target.closest('a[href^="#tmc-event-details-"],[data-import-instance] a[href*="-tmc-event-details-"]');
  if (details) {
    const dialog = document.getElementById(details.hash.slice(1));
    if (dialog instanceof HTMLDialogElement) {
      event.preventDefault();
      dialog.showModal();
    }
  }
  const step = event.target.closest('[data-step]');
  if (step) shift(step.closest('[data-gallery],[data-carousel]'), Number(step.dataset.step));
  const video = event.target.closest('[data-youtube]');
  if (video && /^[\w-]{11}$/.test(video.dataset.youtube)) {
    event.preventDefault();
    playVideo(video);
  }
  const photo = event.target.closest('[data-gallery-photo]');
  if (photo && typeof HTMLDialogElement !== 'undefined') {
    event.preventDefault();
    photoOpener = photo;
    photoPanel = photo.closest('[data-gallery]');
    photoIndex = [...photoPanel.querySelectorAll('[data-gallery-photo]')].indexOf(photo);
    if (!activePhoto) {
      activePhoto = document.createElement('dialog');
      activePhoto.className = 'album-viewer';
      activePhoto.innerHTML = '<div class="album-viewerContent"><button type="button" class="album-close" data-close aria-label="Close photo viewer" autofocus>×</button>' +
        '<div class="album-fullPhoto"><img alt=""><button type="button" class="album-previous" data-previous aria-label="Previous photo">‹</button>' +
        '<button type="button" class="album-next" data-next aria-label="Next photo">›</button></div>' +
        '<p class="album-viewerCaption" aria-live="polite" data-caption></p><p class="album-viewerCaption" data-description hidden></p></div>';
      activePhoto.querySelector('[data-close]').addEventListener('click', () => activePhoto.close());
      activePhoto.querySelector('[data-previous]').addEventListener('click', () => movePhoto(-1));
      activePhoto.querySelector('[data-next]').addEventListener('click', () => movePhoto(1));
      activePhoto.addEventListener('close', () => {
        photoOpener?.focus();
      });
      activePhoto.addEventListener('click', event => { if (event.target === activePhoto) activePhoto.close(); });
      activePhoto.addEventListener('keydown', event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          movePhoto(event.key === 'ArrowLeft' ? -1 : 1);
        }
      });
      document.body.append(activePhoto);
    }
    for (const button of activePhoto.querySelectorAll('[data-previous],[data-next]')) button.hidden = !photoPanel.querySelector('[data-step]') && (!photoPanel.hasAttribute('data-managed-gallery') || photoPanel.querySelectorAll('[data-gallery-photo]').length<2);
    showPhoto(photo);
    activePhoto.showModal();
  }
});

document.querySelector('.tmc-mobile-drawer')?.addEventListener('close', () => {
  document.querySelector('.tmc-menu-toggle')?.focus();
});

function updateEventImageFit(img){
  if(!img.naturalWidth||!img.naturalHeight)return;
  const ratio=img.naturalWidth/img.naturalHeight;
  const isPast=Boolean(img.closest('.comp-mx25f23z1'));
  img.dataset.eventFit=ratio>(isPast?0.92:1.15)?'cover':'contain';
}
for(const img of document.querySelectorAll('.comp-mx25f1zj img,.comp-mx25f23z1 img')){
  if(img.complete)updateEventImageFit(img);
  else img.addEventListener('load',()=>updateEventImageFit(img),{once:true});
}
function updateMediaImageFit(img){
  if(!img.naturalWidth||!img.naturalHeight)return;
  const box=img.closest('.cover-media');
  if(box?.dataset.mediaKind==='video')return;
  const isAlbum=Boolean(img.closest('.album-cover,.media-album-preview-frame'));
  const ratio=img.naturalWidth/img.naturalHeight;
  const fit=ratio<(isAlbum?0.95:1.15)?'contain':'cover';
  img.dataset.mediaFit=fit;
  if(box)box.dataset.mediaFit=fit;
}
for(const img of document.querySelectorAll('.blog-listing .cover-media img,#comp-mwz8uuke .cover-media img,.album-cover img,.media-album-preview-frame img')){
  if(img.complete)updateMediaImageFit(img);
  else img.addEventListener('load',()=>updateMediaImageFit(img),{once:true});
}

function eventFromHash() {
  if (!location.hash.startsWith('#tmc-event-details-')) return;
  const dialog = document.getElementById(location.hash.slice(1));
  if (dialog instanceof HTMLDialogElement && !dialog.open) dialog.showModal();
}
eventFromHash();
window.addEventListener('hashchange', eventFromHash);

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

let captchaScript, captchaLoadAttempt = 0;
function loadTurnstile() {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const callback = 'tmcTurnstileReady' + ++captchaLoadAttempt;
    let settled = false;
    const finish = error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      delete window[callback];
      script.onerror = null;
      if (error) {
        script.remove();
        reject(error);
      } else resolve();
    };
    const failed = () => finish(Error('The security check could not load. Try again.'));
    const timer = setTimeout(failed, 10000);
    // The API's explicit onload callback runs when it is ready, unlike the
    // script element's load event or turnstile.ready() on an async script.
    window[callback] = () => typeof window.turnstile?.render === 'function' ? finish() : failed();
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=' + callback;
    script.onerror = failed;
    document.head.append(script);
  });
}
function turnstileScript() {
  return captchaScript ??= loadTurnstile().catch(() => loadTurnstile()).catch(error => {
    captchaScript = undefined;
    throw error;
  });
}
for (const app of document.querySelectorAll('form[data-application]')) {
  const applicationCopy=(key,original)=>app.dataset[key]??original;
  const birthday = app.elements.birthdate;
  const minor = app.querySelector('[data-minor]');
  birthday.max = now;
  birthday.addEventListener('input', () => {
    const age = ageAt(birthday.value);
    const required = age !== null && age >= 13 && age < 18;
    if (required !== !minor.hidden) app.elements.acceptTerms.checked = false;
    minor.hidden = !required;
    birthday.setCustomValidity(age !== null && age < 13 ? applicationCopy('underageError','Applicants must be at least 13.') : '');
  });
  const picker = app.querySelector('[data-country-picker]');
  const trigger = picker.querySelector('button');
  const panel = picker.querySelector('.signup-countryPanel');
  const search = panel.querySelector('input');
  const options = panel.querySelector('.signup-countryOptions');
  let download;
  function closeCountryPicker() {
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
  }
  const filterCountries = () => {
    const query = search.value.trim().toLowerCase();
    for (const option of options.querySelectorAll('button')) {
      option.hidden = !(option.textContent.toLowerCase().includes(query) || option.dataset.countryOption.toLowerCase().includes(query));
    }
  };
  trigger.addEventListener('click', async () => {
    if (!panel.hidden) return closeCountryPicker();
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    search.value = '';
    search.focus();
    download ??= fetch('/apply/countries.json').then(response => {
      if (!response.ok) throw Error('Countries unavailable');
      return response.json();
    }).then(rows => {
      for (const [code, name, dial, flag] of rows) {
        const option = document.createElement('button');
        option.type = 'button';
        option.dataset.countryOption = code;
        const icon = document.createElement('img');
        icon.className = 'signup-flag';
        icon.alt = '';
        if (flag) icon.src = flag;
        const country = document.createElement('span');
        country.textContent = name;
        const prefix = document.createElement('span');
        prefix.textContent = '+' + dial;
        option.append(icon, country, prefix);
        option.addEventListener('click', () => {
          app.elements.phoneCountry.value = code;
          trigger.firstElementChild.src = flag || '/apply/us.svg';
          trigger.children[1].textContent = prefix.textContent;
          trigger.setAttribute('aria-label', (picker.querySelector('.signup-countryLabel')?.textContent || 'Country code') + ': ' + name + ' ' + prefix.textContent);
          closeCountryPicker();
          trigger.focus();
        });
        options.append(option);
      }
    }).catch(() => {
      download = undefined;
      options.textContent = picker.dataset.countryError || 'Country codes could not load. Close and retry or enter a phone number starting with +.';
    });
    await download;
    filterCountries();
  });
  search.addEventListener('input', filterCountries);
  picker.addEventListener('keydown', event => {
    if (panel.hidden) return;
    const optionsVisible = [...options.querySelectorAll('button:not([hidden])')];
    if (event.key === 'Escape') {
      event.preventDefault();
      closeCountryPicker();
      trigger.focus();
    } else if (event.key === 'Enter' && event.target === search) {
      event.preventDefault();
      optionsVisible[0]?.click();
    } else if (['ArrowDown', 'ArrowUp'].includes(event.key) && optionsVisible.length) {
      event.preventDefault();
      const index = optionsVisible.indexOf(document.activeElement);
      const offset = event.key === 'ArrowDown' ? 1 : -1;
      optionsVisible[(index < 0 ? offset === 1 ? 0 : optionsVisible.length - 1 :
        (index + offset + optionsVisible.length) % optionsVisible.length)].focus();
    }
  });
  picker.addEventListener('focusout', event => { if (!picker.contains(event.relatedTarget)) closeCountryPicker(); });
  document.addEventListener('pointerdown', event => { if (!picker.contains(event.target)) closeCountryPicker(); });
  app.addEventListener('reset', () => {
    closeCountryPicker();
    app.elements.phoneCountry.value = 'US';
    trigger.firstElementChild.src = '/apply/us.svg';
    trigger.children[1].textContent = '+1';
    trigger.setAttribute('aria-label', (picker.querySelector('.signup-countryLabel')?.textContent || 'Country code') + ': United States +1');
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

const formCopy = (form,key) => form.dataset[key] || form.querySelector('.contact-shell')?.dataset[key];
function prepareCaptcha(challenge, status, {
  getSiteKey, action, size, initial = 'The security check is loading. Try again in a moment.',
  failed = 'The security check is unavailable. Try submitting again. If it still fails, check your browser’s content blockers.', incomplete = 'Complete the security check before submitting.'
}) {
  const state = { token: '', widget: null, message: initial };
  let mounting = false, needsRetry = false;
  const setMessage = message => {
    if (status.textContent === state.message || (message === failed && !status.textContent)) status.textContent = message;
    state.message = message;
  };
  const fail = () => {
    state.token = '';
    needsRetry = true;
    setMessage(failed);
  };
  function resetWidget() {
    state.token = '';
    needsRetry = false;
    state.message = incomplete;
    try {
      window.turnstile.reset(state.widget);
    } catch {
      try { window.turnstile.remove(state.widget); } catch {}
      state.widget = null;
      challenge.replaceChildren();
      fail();
    }
  }
  state.mount = async () => {
    if (mounting) return;
    if (state.widget !== null) {
      if (needsRetry) {
        setMessage(incomplete);
        resetWidget();
      }
      return;
    }
    mounting = true;
    needsRetry = false;
    setMessage(initial);
    try {
      const sitekey = await getSiteKey();
      if (!sitekey) throw Error('Security check unavailable');
      await turnstileScript();
      setMessage(incomplete);
      state.widget = window.turnstile.render(challenge, {
        sitekey, action, ...(size ? { size } : {}), 'response-field': false,
        callback: token => { state.token = token; needsRetry = false; setMessage(''); },
        'expired-callback': () => { state.token = ''; setMessage(incomplete); },
        'timeout-callback': fail,
        'unsupported-callback': fail,
        'error-callback': fail
      });
    } catch {
      fail();
    } finally {
      mounting = false;
    }
  };
  state.prompt = () => {
    status.textContent = state.message;
    if (needsRetry || state.widget === null) void state.mount();
    status.focus();
  };
  state.reset = () => {
    if (state.widget !== null) resetWidget();
  };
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
  const captcha = challenge ? prepareCaptcha(challenge, status, {
    getSiteKey: () => application ? membershipCaptchaKey(form) : challenge.dataset.contactCaptcha,
    action: application ? 'membership_apply' : 'contact_submit',
    size: !application && challenge.clientWidth < 300 ? 'compact' : 'flexible',
    initial: formCopy(form,'copyCaptchaLoading'),
    failed: formCopy(form,'copyCaptchaUnavailable'),
    incomplete: formCopy(form,'copyCaptchaIncomplete')
  }) : null;
  void captcha?.mount();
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
    if (active || form.classList.contains('application-submitted')) return;
    clearValidation();
    const invalid = Array.from(form.elements).find(field => field.willValidate && !field.validity.valid);
    if (invalid) {
      showValidation(invalid, invalid.validationMessage);
      return;
    }
    const fields = Object.fromEntries(new FormData(form));
    if (application) {
      const referral = new URLSearchParams(location.search).get('ref')?.trim().toUpperCase();
      const phoneError=form.dataset.phoneError || 'Enter a valid phone number including the country code.';
      fields.phone = fields.phone.trim();
      if (fields.phone) {
        const parsed = globalThis.libphonenumber?.parsePhoneNumberFromString(fields.phone,
          {defaultCountry:fields.phoneCountry,extract:false});
        if (globalThis.libphonenumber && (!parsed?.country || !parsed.isValid() || parsed.ext)) {
          showValidation(form.elements.phone, phoneError);
          return;
        }
        fields.phone = parsed?.number ?? fields.phone.replace(/[\s().-]/g, '');
      }
      delete fields.phoneCountry;
      if (fields.phone && !/^\+[1-9]\d{6,14}$/.test(fields.phone)) {
        showValidation(form.elements.phone, phoneError);
        return;
      }
      fields.acceptTerms = form.dataset.termsVersion || '2026-11-28-v8'; // Compatibility with pre-versioned markup.
      fields.parentalPermissionAttested = !form.querySelector('[data-minor]').hidden && form.elements.acceptTerms.checked;
      fields.subscribe = form.elements.subscribe.checked;
      fields.referral = /^[2-9A-HJ-NP-Z]{8}$/.test(referral || '') ? referral : null;
      fields.captcha = '';
    }
    if (captcha) {
      if (!captcha.token) {
        captcha.prompt();
        return;
      }
      fields.captcha = captcha.token;
    }
    if (!application || preview) fields.key = key ??= crypto.randomUUID();
    active = true;
    button.disabled = true;
    status.textContent = formCopy(form,'copySubmitting') || 'Submitting…';
    try {
      const endpoint = application ? (preview ? '/submit/application' : form.dataset.portal + '/api/public/membership-application') : '/submit/contact';
      const result=await request(endpoint, fields);
      if(!application&&!preview&&result.stored===true)document.dispatchEvent(new Event('tmc:contact-stored'));
      form.reset();
      form.querySelector('[data-minor]')?.setAttribute('hidden', '');
      key = undefined;
      if (application && !preview) {
        status.replaceChildren();
        form.classList.add('application-submitted');
        status.classList.add('application-verification-notice');
        const symbol = document.createElement('span');
        symbol.className = 'application-verification-icon';
        symbol.setAttribute('aria-hidden', 'true');
        symbol.innerHTML = '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="38" height="27" rx="4"/><path d="m7 14 17 13 17-13"/><circle cx="37" cy="36" r="9" fill="var(--wst-base-1-color,#f8f8fa)"/><path d="m33.5 36 2.5 2.5 4.5-5"/></svg>';
        const eyebrow = document.createElement('span');
        eyebrow.className = 'application-verification-eyebrow';
        eyebrow.textContent = formCopy(form,'copyApplicationSubmittedLabel') ?? 'APPLICATION SUBMITTED';
        const heading = document.createElement('h2');
        heading.textContent = formCopy(form,'copyApplicationVerificationHeading') ?? 'Please verify your email!';
        const instructions = document.createElement('p');
        instructions.textContent = formCopy(form,'copyApplicationSuccess') ?? 'Open the verification email we sent and click the confirmation link to continue. Check your spam or junk folder if you do not see it.';
        status.append(symbol, eyebrow, heading, instructions);
      } else {
        status.classList.remove('application-verification-notice');
        status.textContent = preview ? (formCopy(form,'copyPreviewSuccess') || 'Your sample submission was saved in the preview.') :
          (formCopy(form,'copyContactSuccess') || 'Your message was received.');
      }
    } catch (error) {
      status.textContent = error.message || formCopy(form,'copySubmitError') || 'Could not submit the form.';
    } finally {
      active = false;
      button.disabled = false;
      captcha?.reset();
      status.focus();
    }
  });
}
