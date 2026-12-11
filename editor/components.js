// Render the structured blocks in both the editor canvas and the published page.
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const html=(parts,...values)=>parts.reduce((out,part,index)=>out+part+(index<values.length?escape(values[index]):''),'');
export const galleryDefaults={mode:'grid',viewer:'link',gap:12,ratio:'4 / 3',interval:0};
const validLink=value=>typeof value==='string'&&!/[\s\\]/.test(value)&&!value.startsWith('//')&&
  ['https:','mailto:','tel:'].includes(URL.parse(value,'https://www.themoralcoalition.org')?.protocol)?value:null;

function gallery(block,image,asset){
  const {mode,viewer,gap,ratio,interval}=block.display??galleryDefaults;
  const carousel=mode==='carousel';
  const photos=block.images.map(({src,alt},index)=>{
    const picture=image(src,alt,ratio);
    const label=alt?'Open photo: '+alt:'Open photo '+(index+1);
    const item=viewer==='none'?picture:html`<a href="${asset(src)}" target="_blank" rel="noopener" aria-label="${label}"`+
      (viewer==='lightbox'?' data-gallery-photo="true"':'')+'>'+picture+'</a>';
    return '<li>'+item+'</li>';
  }).join('');
  const nav=carousel&&block.images.length>1?html`<div class="managed-controls">
    <button type="button" data-slide-by="-1" aria-label="Previous slide">‹</button>
    <p aria-live="polite" data-slide-status>1 / ${block.images.length}</p>
    <button type="button" data-slide-by="1" aria-label="Next slide">›</button>
    `+(interval?'<button type="button" data-autoplay aria-pressed="true">Pause slideshow</button>':'')+'</div>':'';
  return html`<div role="group" aria-label="${carousel?'Photo carousel':'Photo gallery'}"
    data-gallery data-managed-gallery="${carousel?'carousel':'grid'}" data-interval="${interval}"
    style="--gallery-gap:${gap}px"><ul role="list" class="managed-photos">`+photos+'</ul>'+nav+'</div>';
}
function popup(block){
  const {title,text,button,trigger,threshold,action}=block.config;
  const href=validLink(action?.href);
  return html`<div data-popup-block data-popup-trigger="${trigger}" data-popup-threshold="${threshold}">
    <button type="button" class="button site-action" data-popup-open aria-haspopup="dialog" aria-controls="popup-${block.id}">${button}</button>
    <dialog class="managed-popup" id="popup-${block.id}" aria-labelledby="popup-title-${block.id}">
      <form method="dialog"><button type="submit" aria-label="Close dialog" autofocus>×</button></form>
      <h2 id="popup-title-${block.id}">${title}</h2><p>${text}</p>`+
    (href?html`<p><a class="button site-action" href="${href}">${action.label}</a></p>`:'')+'</dialog></div>';
}
function fieldMarkup(field) {
  const required=field.required?' required':'';
  const attrib=html` name="${field.id}"`+required;
  const control=field.type==='textarea'?'<textarea maxlength="5000" rows="4"'+attrib+'></textarea>':
    field.type==='select'?'<select'+attrib+'><option value="">Choose an option</option>'+
      (field.choices??[]).map(choice=>html`<option value="${choice}">${choice}</option>`).join('')+'</select>':
    html`<input type="${field.type}"`+(field.type==='checkbox'?'':' maxlength="254"')+attrib+'>';
  return '<label'+(field.type==='checkbox'?' class="managed-check"':'')+'><span>'+escape(field.label)+
    (field.required?'<span class="managed-required"> (required)</span>':'')+'</span>'+control+'</label>';
}
function form(block,{route,contactKey,preview}){
  const {title,fields,consent}=block.config;
  const captcha=contactKey&&!preview?'':(!preview?'<p>This form is temporarily unavailable.</p>':'');
  return html`<form method="post" action="/submit/custom" data-managed-form="${block.id}" data-page-route="${route}"
    data-turnstile-key="${preview?'':contactKey??''}" aria-labelledby="form-title-${block.id}" autocomplete="on">
    <h3 id="form-title-${block.id}">${title}</h3><div class="managed-fields">`+fields.map(fieldMarkup).join('')+
    (consent?html`<label class="managed-check">${consent}<input type="checkbox" name="consent" required></label>`:'')+
    '</div><label hidden>Website <input name="website" autocomplete="off" tabindex="-1"></label>'+
    '<div data-form-challenge></div>'+captcha+
    html`<button class="button site-action" type="submit"`+(!preview&&!contactKey?' disabled':'')+'>Submit</button>'+
    '<p data-form-result role="status" tabindex="-1"></p></form>';
}
function newsletter(block,{route,contactKey,preview}){
  return html`<form method="post" action="/submit/newsletter" data-managed-form="${block.id}" data-newsletter-form data-page-route="${route}"
    data-turnstile-key="${preview?'':contactKey??''}" aria-labelledby="newsletter-title-${block.id}">
    <h3 id="newsletter-title-${block.id}">The Moral Coalition newsletter</h3>
    <label>Email address <input name="email" type="email" maxlength="254" autocomplete="email" required></label>
    <label class="managed-check"><input type="checkbox" name="consent" required> I agree to receive The Moral Coalition’s newsletter by email. I can unsubscribe at any time.</label>
    <p><a href="/privacy-policy">Privacy Policy</a></p>
    <label hidden>Website <input name="website" autocomplete="off" tabindex="-1"></label>
    <div data-form-challenge></div>`+
    (!preview&&!contactKey?'<p>Newsletter signup is temporarily unavailable.</p>':'')+
    '<button class="button site-action" type="submit"'+(!preview&&!contactKey?' disabled':'')+'>Subscribe</button>'+
    '<p data-form-result role="status" tabindex="-1"></p></form>';
}
export function blockMarkup(block,options){
  if(block.type==='gallery')return gallery(block,options.image,options.asset);
  if(block.type==='popup')return popup(block);
  if(block.type==='form')return form(block,options);
  if(block.type==='newsletter')return newsletter(block,options);
  return '';
}

export const teamPageId = '/our-team';
export const maxTeamMembers = 100;
export const teamSlideSize = 4;
export const teamPortraitSizes = '(max-width: 1023px) 240px, 180px';

const chevron = direction => '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="' +
  (direction < 0 ? 'M15.5 5 L8.5 12 L15.5 19' : 'M8.5 5 L15.5 12 L8.5 19') + '"/></svg>';
export const stepButton = (prefix, direction, label, state = '') => '<button type="button" class="' + prefix + (direction < 0 ? 'previous' : 'next') +
  '" data-step="' + direction + '" aria-label="' + label + '"' + state + '>' + chevron(direction) + '</button>';

export function teamMarkup(items, image, trackId = 'team-pages') {
  if (!items.length) return '';
  const panels = [];
  const count = Math.ceil(items.length / teamSlideSize);
  for (let i = 0; i < items.length; i += teamSlideSize) {
    panels.push('<div class="team-page" data-slide data-active="' + (i === 0) + '" aria-hidden="' + (i !== 0) +
      '" role="group" aria-roledescription="slide" aria-label="Slide ' + (i / teamSlideSize + 1) + ' of ' + count + '">' +
      items.slice(i, i + teamSlideSize).map(item => '<article class="team-card"><div class="team-portrait">' +
        image(item.photo, item.altText || 'Portrait of ' + item.title) +
        '</div><div class="team-details"><p class="team-role">' + escape(item.role) + '</p><h2 class="team-name">' +
        escape(item.title) + '</h2><p class="team-description">' + escape(item.description) + '</p></div></article>').join('') + '</div>');
  }
  return '<div class="team-root"><div class="team-carousel" data-carousel role="region" aria-label="Key volunteers" aria-roledescription="carousel">' +
    '<div class="team-pages" id="' + escape(trackId) + '">' + panels.join('') + '</div>' + (count > 1 ?
    stepButton('team-', -1, 'Previous team profiles', ' aria-controls="' + escape(trackId) + '"') +
    stepButton('team-', 1, 'Next team profiles', ' aria-controls="' + escape(trackId) + '"') +
    '<p class="team-counter" role="status" aria-live="polite" data-counter>1 / ' + count + '</p>' : '') + '</div></div>';
}
