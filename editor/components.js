// Render the structured blocks in both the editor canvas and the published page.
const entities={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
export const escape=value=>String(value??'').replace(/[&<>"']/g,c=>entities[c]);
const html=(parts,...values)=>parts.reduce((out,part,index)=>out+part+(index<values.length?escape(values[index]):''),'');
export const fontAlias=path=>'tmc-font-'+path.slice(9,-6);
export const isFont=path=>typeof path==='string'&&/^\/uploads\/[a-f0-9]{64}\.woff2$/.test(path);
// Preserve saved arrangements. A homepage saved before the event and impact
// sections existed should get each new section beside its original neighbour.
export function sectionOrder(order,available){
  const ids=[...new Set([...order,...available])];
  for(const id of ['p-next-event-section-1','p-our-impact-section-1']){
    const index=available.indexOf(id);
    if(index<=0||order.includes(id))continue;
    ids.splice(ids.indexOf(id),1);
    ids.splice(ids.indexOf(available[index-1])+1,0,id);
  }
  return ids;
}

export function safeLink(value){
  if(typeof value!=='string'||!value||/[\x00-\x20\\]/.test(value)||value.startsWith('//'))return null;
  const url=URL.parse(value,'https://www.themoralcoalition.org');
  if(!url||!['https:','mailto:','tel:'].includes(url.protocol)||url.username||url.password)return null;
  return /^[\/#]/.test(value)?value:url.href;
}
// Only these values cross the boundary between editable content and HTML.
export const articleFonts={
  'instrument-sans':'Instrument Sans',gloock:'Gloock','ibm-plex-sans':'IBM Plex Sans',
  'wix-madefor-display-v2':'Wix Madefor Display','system-ui':'System'
};
export function lineStyle({align,lineHeight,before,after}){
  return (align?'text-align:'+align+';':'')+(lineHeight?'line-height:'+lineHeight+';':'')+
    (before!=null?'margin-top:'+before+'px;':'')+(after!=null?'margin-bottom:'+after+'px;':'');
}
export const inlineStyles={
  fontFamily:value=>'font-family:'+(isFont(value)?fontAlias(value):value),
  fontSize:value=>'font-size:'+value+'px',
  color:value=>'color:'+value,
  highlight:value=>'background-color:'+value,
  letterSpacing:value=>'letter-spacing:'+value+'px'
};

export function legacyLines(type,runs){
  const lines=[{type,runs:[]}];
  let pending;
  const append=run=>{
    const target=lines.at(-1).runs;
    const previous=target.at(-1);
    if(previous&&Object.keys(run).every(key=>key==='text'||run[key]===previous[key])&&
      Object.keys(previous).length===Object.keys(run).length)previous.text+=run.text;
    else target.push(run);
  };
  for(const run of runs){
    for(const text of run.text.replaceAll('\r\n','\n').match(/[^\n]+|\n/g)??[]){
      const part={...run,text};
      if(text==='\n'){
        if(pending){lines.push({type,runs:[]});pending=null;}
        else pending=part;
      }else{
        if(pending){append(pending);pending=null;}
        append(part);
      }
    }
  }
  if(pending)append(pending);
  return lines;
}

// Older article drafts may contain body paragraphs in a section's heading field.
// Keep the editor's long/multiline-heading recovery consistent in published
// snapshots. Explicit prose (including intentional headings) takes precedence.
export function legacyHeadingLines(patch){
  if(!patch||patch.prose)return null;
  const runs=patch.richText??(patch.text==null?[]:[{text:patch.text}]);
  const text=runs.map(run=>run.text).join('');
  if(text.length<=220&&(text.match(/\n/g)?.length??0)<=2)return null;
  return legacyLines('p',runs);
}

// Build semantic HTML from validated data. Raw clipboard markup is never stored.
export function proseMarkup(lines,fonts){
  let list='',html='';
  for(const line of lines){
    const next=['ol','ul'].includes(line.type)?line.type:'';
    if(next!==list){
      if(list)html+='</'+list+'>';
      list=next;
      if(list)html+='<'+list+'>';
    }
    const tag=list?line.kind??'p':line.type, style=lineStyle(line);
    if(list)html+='<li>';
    html+='<'+tag+(style?' style="'+escape(style)+'"':'')+'>';
    for(const run of line.runs){
      let part=escape(run.text).replaceAll('\n','<br>');
      for(const mark of new Set(run.marks))if(['strong','em','u','s'].includes(mark))part='<'+mark+'>'+part+'</'+mark+'>';
      const rules=[];
      for(const [name,format] of Object.entries(inlineStyles))if(run[name]!=null)rules.push(format(run[name]));
      if(isFont(run.fontFamily))fonts?.add(run.fontFamily);
      if(rules.length)part='<span style="'+escape(rules.join(';'))+'">'+part+'</span>';
      const href=safeLink(run.href);
      html+=href?'<a href="'+escape(href)+'">'+part+'</a>':part;
    }
    html+='</'+tag+'>';
    if(list)html+='</li>';
  }
  return html+(list?'</'+list+'>':'');
}

// Start a new article with real, editable body content, not a published placeholder.
export function appendArticleBody(document,paragraph='new-'+crypto.randomUUID()){
  const id='new-'+crypto.randomUUID();
  document.sections.push({id,title:'Article body',blocks:[{id:paragraph,type:'paragraph',text:''}]});
  document.changes[id]={text:'',layerName:'Article body'};
  return paragraph;
}
export function youtubeId(value){
  const url=URL.parse(value);
  if(url?.protocol!=='https:'||url.username||url.password)return null;
  const host=url.hostname.replace(/^(www|m|music)\./,'');
  const id=host==='youtu.be'?url.pathname.slice(1):host==='youtube.com'&&
    (url.pathname==='/watch'?url.searchParams.get('v'):url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)\/?$/)?.[1]);
  return id&&/^[-\w]{11}$/.test(id)?id:null;
}

export const faqDefaults={region:'Common questions',categories:'Question categories',questionSuffix:' questions',
  homeButton:'View all frequently asked questions',footerLink:'FAQ',searchPlaceholder:'Search questions',noSearchResults:'No matching questions. Try a different search.'};

export function homepageQuestions(groups){
  return groups.flatMap(group=>group.questions).filter(item=>item.homePosition)
    .sort((a,b)=>a.homePosition-b.homePosition);
}

export const galleryDefaults={mode:'grid',viewer:'link',gap:12,ratio:'4 / 3',interval:0,
  previousLabel:'Previous slide',nextLabel:'Next slide',pauseLabel:'Pause slideshow',playLabel:'Play slideshow',
  galleryLabel:'Photo gallery',carouselLabel:'Photo carousel',photoLabel:'Open photo'};
export const formDefaults={submitLabel:'Submit',requiredLabel:' (required)',unavailableText:'This form is temporarily unavailable.',
  progressText:'Submitting\u2026',securityError:'The security check could not complete. Try again.',
  challengePrompt:'Complete the security check and submit again.',errorText:''};
export const newsletterDefaults={title:'The Moral Coalition newsletter',formLabel:'Newsletter signup',emailLabel:'Email address',emailPlaceholder:'',
  consent:'I agree to receive The Moral Coalition\u2019s newsletter by email. I can unsubscribe at any time.',
  privacyLabel:'Privacy Policy',privacyHref:'/privacy-policy',button:'Subscribe',unavailable:'Newsletter signup is temporarily unavailable.',
  progressText:formDefaults.progressText,securityError:formDefaults.securityError,challengePrompt:formDefaults.challengePrompt,
  errorText:'',successText:''};
export const footerNewsletterId='tmc-footer-newsletter';
export const footerDefaults={
  portalLabel:'Member portal login',transparencyLabel:'Nonprofit transparency',
  explore:'Explore',involvement:'Get Involved',newsletterHeading:'Stay Informed',
  newsletterDescription:'Get updates on our latest articles, events and initiatives.',
  emailLabel:newsletterDefaults.emailLabel,emailPlaceholder:'Enter your email address',
  consent:newsletterDefaults.consent,privacyLabel:newsletterDefaults.privacyLabel,
  subscribe:newsletterDefaults.button,contactLabel:'Contact form',termsLabel:'Terms & Conditions',
  nonprofitStatus:'The Moral Coalition Inc. is a 501(c)(3) nonprofit organization. EIN: 43-3185300.'
};
const validLink=value=>typeof value==='string'&&!/[\s\\]/.test(value)&&!value.startsWith('//')&&
  ['https:','mailto:','tel:'].includes(URL.parse(value,'https://www.themoralcoalition.org')?.protocol)?value:null;

function gallery(block,image,asset){
  const {mode,viewer,gap,ratio,interval,previousLabel,nextLabel,pauseLabel,playLabel,galleryLabel,carouselLabel,photoLabel}={...galleryDefaults,...block.display};
  const carousel=mode==='carousel';
  const photos=block.images.map(({src,alt},index)=>{
    const picture=image(src,alt,ratio);
    const label=alt?photoLabel+': '+alt:photoLabel+' '+(index+1);
    const item=viewer==='none'?picture:html`<a href="${asset(src)}" target="_blank" rel="noopener" aria-label="${label}"`+
      (viewer==='lightbox'?' data-gallery-photo="true"':'')+'>'+picture+'</a>';
    return '<li>'+item+'</li>';
  }).join('');
  const nav=carousel&&block.images.length>1?html`<div class="managed-controls">
    <button type="button" data-slide-by="-1" aria-label="${previousLabel}">‹</button>
    <p aria-live="polite" data-slide-status>1 / ${block.images.length}</p>
    <button type="button" data-slide-by="1" aria-label="${nextLabel}">›</button>
    `+(interval?html`<button type="button" data-autoplay aria-pressed="true" data-pause-label="${pauseLabel}" data-play-label="${playLabel}">${pauseLabel}</button>`:'')+'</div>':'';
  return html`<div role="group" aria-label="${carousel?carouselLabel:galleryLabel}"
    data-gallery data-managed-gallery="${carousel?'carousel':'grid'}" data-interval="${interval}"
    style="--gallery-gap:${gap}px"><ul role="list" class="managed-photos">`+photos+'</ul>'+nav+'</div>';
}
function popup(block){
  const {title,text,button,trigger,threshold,action,closeLabel='Close dialog'}=block.config;
  const href=validLink(action?.href);
  return html`<div data-popup-block data-popup-trigger="${trigger}" data-popup-threshold="${threshold}">
    <button type="button" class="button site-action" data-popup-open aria-haspopup="dialog" aria-controls="popup-${block.id}">${button}</button>
    <dialog class="managed-popup" id="popup-${block.id}" aria-labelledby="popup-title-${block.id}">
      <form method="dialog"><button type="submit" aria-label="${closeLabel}" autofocus>×</button></form>
      <h2 id="popup-title-${block.id}">${title}</h2><p>${text}</p>`+
    (href?html`<p><a class="button site-action" href="${href}">${action.label}</a></p>`:'')+'</dialog></div>';
}
function fieldMarkup(field,requiredLabel) {
  const required=field.required?' required':'';
  const attrib=html` name="${field.id}"`+required;
  const placeholder=field.placeholder?html` placeholder="${field.placeholder}"`:'';
  const control=field.type==='textarea'?'<textarea maxlength="5000" rows="4"'+attrib+placeholder+'></textarea>':
    field.type==='select'?'<select'+attrib+'>'+html`<option value="">${field.placeholder||'Choose an option'}</option>`+
      (field.choices??[]).map(choice=>html`<option value="${choice}">${choice}</option>`).join('')+'</select>':
    html`<input type="${field.type}"`+(field.type==='checkbox'?'':' maxlength="254"')+attrib+(field.type==='checkbox'?'':placeholder)+'>';
  return '<label'+(field.type==='checkbox'?' class="managed-check"':'')+'><span>'+escape(field.label)+
    (field.required?html`<span class="managed-required">${requiredLabel}</span>`:'')+'</span>'+control+'</label>';
}
function form(block,{route,contactKey,preview}){
  const {title,fields,consent,submitLabel,requiredLabel,unavailableText,...feedback}={...formDefaults,...block.config};
  const captcha=contactKey&&!preview?'':(!preview?html`<p>${unavailableText}</p>`:'');
  return html`<form method="post" action="/submit/custom" data-managed-form="${block.id}" data-page-route="${route}"
    data-turnstile-key="${preview?'':contactKey??''}" aria-labelledby="form-title-${block.id}" autocomplete="on"
    data-progress-text="${feedback.progressText}" data-security-error="${feedback.securityError}"
    data-challenge-prompt="${feedback.challengePrompt}" data-error-text="${feedback.errorText}">
    <h3 id="form-title-${block.id}">${title}</h3><div class="managed-fields">`+fields.map(field=>fieldMarkup(field,requiredLabel)).join('')+
    (consent?html`<label class="managed-check">${consent}<input type="checkbox" name="consent" required></label>`:'')+
    '</div><label hidden>Website <input name="website" autocomplete="off" tabindex="-1"></label>'+
    '<div data-form-challenge></div>'+captcha+
    html`<button class="button site-action" type="submit"`+(!preview&&!contactKey?' disabled':'')+html`>${submitLabel}</button>`+
    '<p data-form-result role="status" tabindex="-1"></p></form>';
}
function newsletter(block,{route,contactKey,preview,showPrivacyLink=true}){
  const copy={...newsletterDefaults,...block.config};
  const accessible=copy.title?html` aria-labelledby="newsletter-title-${block.id}"`:html` aria-label="${copy.formLabel}"`;
  return html`<form method="post" action="/submit/newsletter" data-managed-form="${block.id}" data-newsletter-form data-page-route="${route}"
    data-turnstile-key="${preview?'':contactKey??''}"`+accessible+html`
    data-progress-text="${copy.progressText}" data-security-error="${copy.securityError}"
    data-challenge-prompt="${copy.challengePrompt}" data-error-text="${copy.errorText}"
    data-success-text="${copy.successText}">`+
    (copy.title?html`
    <h3 id="newsletter-title-${block.id}">${copy.title}</h3>`:'')+html`
    <label>${copy.emailLabel} <input name="email" type="email" maxlength="254" autocomplete="email" placeholder="${copy.emailPlaceholder}" required></label>
    <label class="managed-check"><input type="checkbox" name="consent" required> ${copy.consent}</label>`+
    (showPrivacyLink?html`<p><a href="${copy.privacyHref}">${copy.privacyLabel}</a></p>`:'')+html`
    <label hidden>Website <input name="website" autocomplete="off" tabindex="-1"></label>
    <div data-form-challenge></div>`+
    (!preview&&!contactKey?html`<p>${copy.unavailable}</p>`:'')+
    html`<button class="button site-action" type="submit"`+(!preview&&!contactKey?' disabled':'')+html`>${copy.button}</button>`+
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
const founderId='f3facac3-f013-46a9-9925-89c4e2d9bf20';
export const maxTeamMembers = 100;
export const teamSlideSize = 4;
export const teamDefaults={regionLabel:'Key volunteers',previousLabel:'Previous team profiles',nextLabel:'Next team profiles',
  portraitPrefix:'Portrait of ',slideLabel:'Slide',founderLabel:'Read Anthony’s biography'};
export function teamPortraitSizes(image) {
  // object-fit: cover crops wide photos to the tall portrait frame. Request enough
  // source pixels for the visible crop, not just the width of the frame.
  const scale=image?.width>0&&image?.height>0?Math.max(1,image.width/image.height*1.25):1;
  return '(max-width: 520px) '+Math.ceil(80*scale)+'px, '+Math.ceil(200*scale)+'px';
}

const chevron = direction => '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="' +
  (direction < 0 ? 'M15.5 5 L8.5 12 L15.5 19' : 'M8.5 5 L15.5 12 L8.5 19') + '"/></svg>';
export const stepButton = (prefix, direction, label, state = '') => '<button type="button" class="' + prefix + (direction < 0 ? 'previous' : 'next') +
  '" data-step="' + direction + '" aria-label="' + escape(label) + '"' + state + '>' + chevron(direction) + '</button>';

export function teamMarkup(items, image, trackId = 'team-pages', labels = {}) {
  if (!items.length) return '';
  const copy={...teamDefaults,...labels};
  const panels = [];
  const count = Math.ceil(items.length / teamSlideSize);
  for (let i = 0; i < items.length; i += teamSlideSize) {
    panels.push('<div class="team-page" data-slide data-active="' + (i === 0) + '" aria-hidden="' + (i !== 0) +
      '" role="group" aria-roledescription="slide" aria-label="' + escape(copy.slideLabel) + ' ' + (i / teamSlideSize + 1) + ' of ' + count + '">' +
      items.slice(i, i + teamSlideSize).map(item => '<article class="team-card" data-team-member="' + escape(item._id) + '"><div class="team-portrait">' +
        image(item.photo, item.altText || copy.portraitPrefix + item.title) +
        '</div><div class="team-details"><h2 class="team-name">' + escape(item.title) + '</h2><p class="team-role">' +
        escape(item.role) + '</p><p class="team-description">' + escape(item.description) + '</p>' +
        (item._id===founderId?'<a class="team-bio" href="/our-team/anthony-bongiovanni">'+escape(copy.founderLabel)+'</a>':'') +
        '</div></article>').join('') + '</div>');
  }
  return '<div class="team-root"><div class="team-carousel" data-carousel role="region" aria-label="' + escape(copy.regionLabel) + '" aria-roledescription="carousel">' +
    '<div class="team-pages" id="' + escape(trackId) + '">' + panels.join('') + '</div>' + (count > 1 ?
    stepButton('team-', -1, copy.previousLabel, ' aria-controls="' + escape(trackId) + '"') +
    stepButton('team-', 1, copy.nextLabel, ' aria-controls="' + escape(trackId) + '"') +
    '<p class="team-counter" role="status" aria-live="polite" data-counter>1 / ' + count + '</p>' : '') + '</div></div>';
}

// Imported rich-text wrappers constrain their child even when the child has a width.
export const blogLayoutSelector='.category-header, .category-header + .wix-presets-wrapper > .repeater';
export const layoutMarker='data-editor-layout';
export function orderedSectionComponents(nodes,isLayout){
  return [...nodes.filter(node=>!isLayout(node)),...nodes.filter(isLayout)];
}
export const textWidthWrapper='[data-testid="richTextElement"]';
export function expandedTextAt(styles,view){
  const order=['desktop','tablet','mobile'];
  return order.slice(0,order.indexOf(view)+1).some(key=>styles?.[key]?.expandText);
}
export function textWidthRules(selector,value){
  if(typeof value!=='string'||!/^(?:auto|0|(?:[0-9]|[1-9][0-9]{1,3})(?:px|%))$/.test(value))return '';
  const scoped=selector.match(/^(#main_MF\s+)(.+)$/);
  const scope=scoped?scoped[1]:'';
  const child=scoped?scoped[2]:selector;
  const parent=scope+textWidthWrapper+':has(>'+child+':only-child)';
  return parent+'{width:'+value+'!important;max-width:100%!important}'+parent+'>'+child+
    '{width:100%!important;max-width:100%}'+
    scope+'.category-header-content:has(>'+child+'){width:100%!important}';
}
// Shared text addresses use the original wording so a changed widget never receives an unrelated edit.
export function canvasCopyKey(path,source){
  const value=path+'|'+source;
  let a=2166136261,b=5381;
  for(let i=0;i<value.length;i++){const c=value.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b,33)^c;}
  return (a>>>0).toString(36)+'-'+(b>>>0).toString(36);
}
export function canvasCopyEntries(root, adapter, original = null, overrides = null){
  const {children,tag,attr,text,read,write,setAttr}=adapter;
  const entries=[];
  function add(node,parent,path,attribute){
    const value=attribute?attr(node,attribute):read(node);
    const source=original?original(node,value):value;
    if(typeof source!=='string'||!source.trim())return;
    const key=canvasCopyKey(path,source);
    if(overrides&&!Object.hasOwn(overrides,key))return;
    const entry={node,parent,attribute,source,path,key,read:()=>attribute?attr(node,attribute):read(node),
      write:value=>{
        if(attribute)return setAttr(node,attribute,value);
        if(tag(parent)==='option'&&attr(parent,'value')===undefined)setAttr(parent,'value',read(node).replace(/[\t\n\f\r ]+/g,' ').trim());
        write(node,value);
      }};
    entries.push(entry);
  }
  function walk(node,path){
    const name=tag(node);
    if(!name||attr(node,'data-editor-only')!==undefined||['script','style','noscript','svg','template','iframe'].includes(name))return;
    if(attr(node,'data-shared-copy')!==undefined||attr(node,'data-faq')!==undefined||attr(node,'data-faq-link')!==undefined)return;
    const component=attr(node,layoutMarker)===undefined?attr(node,'data-component'):undefined,id=attr(node,'id');
    if(component)path='component:'+component;
    // Album anchors were added after editors could already save gallery captions.
    else if(id&&!(name==='article'&&attr(node,'data-gallery')!==undefined))path='id:'+id;
    else if(name==='nav'&&attr(node,'aria-label')==='Mobile navigation')path='nav:mobile';
    // Never rewrite dynamic counters, announcements or hidden antispam fields.
    if(attr(node,'aria-live')!==undefined||attr(node,'role')==='status'||attr(node,'data-counter')!==undefined||
      attr(node,'data-slide-status')!==undefined||attr(node,'hidden')!==undefined&&name==='label')return;
    if(['input','textarea'].includes(name)&&attr(node,'placeholder')!==undefined)add(node,node,path+'@placeholder','placeholder');
    if(name==='textarea')return;
    const counts=new Map();
    for(const child of children(node)){
      const kind=text(child)?'#text':tag(child);
      if(!kind)continue;
      const index=counts.get(kind)??0;counts.set(kind,index+1);
      const next=path+'/'+kind+':'+index;
      if(kind==='#text')add(child,node,next);
      else walk(child,next);
    }
  }
  walk(root,'site');
  return entries;
}

export const widgetCopyDefaults = {
  contact: {heading:'Contact us',firstName:'First name',lastName:'Last name',email:'Email',inquiry:'Inquiry type',general:'General inquiry',volunteer:'Volunteering',partnership:'Partnership',other:'Other',message:'Write a message',submit:'Submit'},
  application: {legend:'Application details',email:'Email',firstName:'First name',lastName:'Last name',birthday:'Birthday',ageHint:'You must be at least 13 years old to apply.',countryCode:'Country code',chooseCountry:'Choose country code',searchCountries:'Search countries',phone:'Phone (Optional)',address:'Address (Optional)',newsletter:'I’d like to receive the TMC newsletter.',reason:'Why do you wish to become a member of The Moral Coalition?',reasonPlaceholder:'Add answer here',acceptIntro:'I accept the ',terms:'Terms & Conditions',acceptMiddle:' (including media use, for which I may withdraw consent) and acknowledge the ',privacy:'Privacy Policy',acceptEnd:'.',minor:' I confirm I have the parental or guardian permission described in the Terms.',privacyNote:'If approved, you’ll create your membership password in the TMC Portal. Sign in with your registered name and password. If another account has the same name, you may need your account number.',previewNote:'Preview form. Use sample information. A confirmation email will not be sent.',submit:'Submit application',underageError:'Applicants must be at least 13.',phoneError:'Enter a valid phone number including the country code.',countryError:'Country codes could not load. Close and retry or enter a phone number starting with +.'},
  faq:faqDefaults,
  footer:footerDefaults,
  galleries:{previous:'Previous photo',next:'Next photo',viewPrefix:'View ',footerIntro:'And many more to come! ',footerLink:'View upcoming and past events.',pressLabel:'Media/Press contact: '},
  videos:{playPrefix:'Play '},
  home:{nextEvent:'Next public event:',recaps:'Public events with published recaps',archive:'Read event recaps'},
  events:{gallery:'View event photos',close:'Close event details',view:'View event and share'},
  feedback:{captchaLoading:'The security check is loading. Try again in a moment.',captchaUnavailable:'The security check is unavailable. Try submitting again. If it still fails, check your browser’s content blockers.',captchaIncomplete:'Complete the security check before submitting.',submitting:'Submitting…',previewSuccess:'Your sample submission was saved in the preview.',applicationSubmittedLabel:'APPLICATION SUBMITTED',applicationVerificationHeading:'Please verify your email!',applicationSuccess:'Open the verification email we sent and click the confirmation link to continue. Check your spam or junk folder if you do not see it.',contactSuccess:'Your message was received.',submitError:'Could not submit the form.'},
  measurement:{"heading":"Optional website measurement","intro":"We use Google Analytics to understand website visits, devices, approximate location and usage, and Google Ads to measure advertising performance. We do not use personalized advertising or remarketing.","consent":"Measurement may start automatically on ordinary pages for verified U.S. connections. Otherwise, we wait for your consent. Google uses cookies and IP addresses for measurement and approximate location.","exclusions":"We exclude form answers, applicant information and verification links from measurement. Advertising measurement is disabled on membership application and verification pages.","preferences":"You can change your preferences here anytime. Country detection uses ","allow":"Allow measurement","analytics":"Analytics only","decline":"Turn measurement off","prompt":"Allow optional site analytics and non-personalized Google Ads measurement?","privacyLink":"Privacy Policy","initial":"Measurement is optional.","blocked":"Website measurement is off because your browser sends Global Privacy Control.","allowed":"Website measurement is allowed on this browser.","analyticsOnly":"Analytics is allowed; advertising measurement is off.","off":"Website measurement is off on this browser.","unavailable":"Measurement preferences are temporarily unavailable.","saveError":"Your choice could not be saved. Try again."},
  eventPage:{"register":"Register for this event","join":"Join in TMC Portal","required":"Registration is required to attend.","registerNote":"Register to receive the joining link by email. Members can also join in the TMC Portal.","joinNote":"The joining link is available to members in the TMC Portal.","back":"All events","date":"Date & time","location":"Location","recap":"Event recap","details":"Event details","share":"Share this event"}
};
