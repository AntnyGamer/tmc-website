'use strict';

const $ = id => document.getElementById(id);
const widths = { desktop: 1440, tablet: 768, mobile: 390 };
const styleGroups = [
  ['Size','width height minWidth maxWidth minHeight maxHeight aspectRatio'],
  ['Position and stacking','translate position top left zIndex overflow'],
  ['Layout and spacing','display flexDirection columns gap alignSelf justifySelf alignItems justifyContent padding margin'],
  ['Typography','textAlign fontFamily fontSize fontWeight lineHeight letterSpacing color'],
  ['Appearance','backgroundColor borderRadius borderWidth borderStyle borderColor boxShadow opacity objectFit objectPosition'],
  ['Responsive visibility','hidden']
];
const styleFields = [
  ['translate','Position offset','0px 0px'],['width','Width','320px, 75%, auto'],['height','Height','240px, auto'],['minWidth','Min width','0, 220px'],
  ['maxWidth','Max width','100%, 800px'],['minHeight','Min height','0, 160px'],['maxHeight','Max height','600px, auto'],
  ['margin','Margin','16px'],['padding','Padding','16px'],['gap','Gap','12px'],['borderRadius','Corners','10px'],
  ['display','Display',['block','flex','grid']],['flexDirection','Layout direction',['row','row-reverse','column','column-reverse']],['columns','Grid columns',['1','2','3','4','5','6','7','8']],['textAlign','Text alignment',['start','center','end']],['fontFamily','Font',['inherit','gloock','instrument-sans']],
  ['fontSize','Font size','22px'],['fontWeight','Weight',['400','500','600','700']],
  ['lineHeight','Line height','1.5'],['letterSpacing','Letter spacing','1px'],['color','Text color','#2d2d3d'],
  ['backgroundColor','Background','#f8f7fa'],['opacity','Opacity','0 to 1'],['alignSelf','Align',['start','center','end','stretch']],
  ['justifySelf','Justify',['start','center','end','stretch']],['objectFit','Image fit',['cover','contain','fill','scale-down']],
  ['aspectRatio','Aspect ratio',['auto','1 / 1','4 / 3','16 / 9','3 / 2']],['hidden','Visibility',['show','hide']],
  ['objectPosition','Image focal point',['center','center top','center bottom','left center','right center']],
  ['position','Position mode',['static','relative','absolute','sticky','fixed']],['top','Top offset','0px'],['left','Left offset','0px'],
  ['zIndex','Stack order','0'],['overflow','Overflow',['visible','hidden','clip','auto']],
  ['borderWidth','Border width','1px'],['borderStyle','Border style',['none','solid','dashed','dotted']],['borderColor','Border color','#808080'],
  ['boxShadow','Shadow',['none','0 2px 8px #00000022','0 6px 20px #00000033','0 12px 36px #00000040']],
  ['alignItems','Align items',['start','center','end','stretch']],
  ['justifyContent','Distribute items',['start','center','end','space-between','space-around','space-evenly']]
];
const shadowLabels=['None','Subtle','Medium','Strong'];
const supportedStyles=new Set(styleFields.map(([name])=>name));
const cssName = name => name.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
const state = { path:'/', doc:null, version:0, revision:0, pages:[], media:[], pageSettings:null, categories:[], selected:null, history:[], redo:[], saved:'', dirty:false, view:'desktop', preview:false, busy:false };
let creationKind,creationFrom,selectedAsset,assetList=[];
let canvasStyle, resizeHandle, moveHandle, hover, baseline, baselineSections, canvasDoc, sectionSortable, arrangedSections;
const collapsedLayers = new Set();
const groupState = new Map();

const toJson = JSON.stringify;
const key = name => './' + name;
const setStatus = (value, error = false) => { $('status').textContent = value; $('status').classList.toggle('error', error); };
const withPath = (name, path = state.path) => name + '?path=' + encodeURIComponent(path);
const change = (serialized = toJson(state.doc)) => { state.dirty = state.saved !== serialized; $('undo').disabled = !state.history.length; $('redo').disabled = !state.redo.length; };
function edit(mutator) {
  const before = toJson(state.doc);
  mutator();
  const after = toJson(state.doc);
  if (before === after) return;
  state.history.push(before);
  if (state.history.length > 80) state.history.shift();
  state.redo.length = 0;
  change(after);
  updateCanvas();
  setStatus(state.dirty ? 'Unsaved changes' : 'Draft up to date');
}
function travel(from, to) {
  if (!from.length) return;
  to.push(toJson(state.doc));
  state.doc = JSON.parse(from.pop());
  change();
  updateCanvas();
  setStatus(state.dirty ? 'Unsaved changes' : 'Draft up to date');
}
async function request(name, data) {
  const response = await fetch(key(name), data ? {
    method:'POST', headers:{'Content-Type':'application/json'}, body:toJson(data), signal:AbortSignal.timeout(15000)
  } : {signal:AbortSignal.timeout(15000)});
  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    throw Error(detail?.error || 'Website editor request failed (' + response.status + ').');
  }
  return response.json();
}
async function task(fn) {
  if (state.busy) return;
  state.busy = true;
  $('page').disabled = true;
  try { await fn(); } catch (error) { setStatus(error.message, true); }
  finally {
    state.busy = false;
    $('page').value = state.path;
    $('page').disabled = !state.doc;
  }
}
const option = (label, value = label) => new Option(label, value);
const button = (label, action) => {
  const node = document.createElement('button');
  node.type = 'button'; node.textContent = label; node.addEventListener('click', action);
  return node;
};
const nodeFor = id => id ? canvasDoc?.querySelector('[data-component="' + CSS.escape(id) + '"]') : null;
const editable = node => node.matches('.site-user-section[data-component^="new-"]') ||
  (node.matches('h1,h2,h3,h4,p,a')&&!node.querySelector('a,img,svg'));
const target = node => node.matches('.site-user-section') ? (node.querySelector('h2') ?? node) : node;
const layerType = node => node.matches('section')?'Section':node.matches('img')?'Image':node.matches('video')?'Video':
  node.matches('a')?'Link':node.matches('h1,h2,h3,h4')?'Heading':node.matches('p')?'Text':
  node.matches('hr')?'Divider':node.matches('ul,ol')?'List':node.hasAttribute('data-gallery-block')?'Gallery':
  node.hasAttribute('data-spacer')?'Spacer':'Group';
const layerPatch = node => state.doc?.changes[node?.dataset.component];
const labelFor = node => layerPatch(node)?.layerName || (node.matches('section') ? node.querySelector('h1,h2,h3')?.textContent.trim() || 'Section' :
  node.matches('img') ? node.alt || 'Image' : node.matches('div,video,hr') ? layerType(node) : node.textContent.trim() || layerType(node));
function isLocked(node) {
  for (let current=node; current; current=current.parentElement?.closest('[data-component]')) {
    if (layerPatch(current)?.locked) return true;
  }
  return false;
}
function hiddenInView(node) {
  const styles = layerPatch(node)?.styles;
  return (state.view==='mobile'?styles?.mobile?.hidden:undefined) ??
    (state.view!=='desktop'?styles?.tablet?.hidden:undefined) ?? styles?.desktop?.hidden ?? false;
}
const mediaUrl = path => new URL('./assets'+path,location.href).href;
const getPatch = () => state.doc.changes[state.selected] ??= {};

function setupViewport(view, value = widths[view]) {
  state.view = view;
  const width = Math.min(1920, Math.max(320, Number(value) || widths[view]));
  $('viewport').value = view;
  $('viewport-width').value = String(width);
  $('canvas-holder').style.width = width + 'px';
  $('canvas-holder').dataset.view = view;
  zoomCanvas();
  showTree();
  showProperties();
}
function zoomCanvas() {
  const stage = $('stage');
  const holder = $('canvas-holder');
  const width = Number($('viewport-width').value);
  const style=getComputedStyle(stage);
  const availableWidth=stage.clientWidth-parseFloat(style.paddingInlineStart)-parseFloat(style.paddingInlineEnd);
  const availableHeight=stage.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom);
  const scale = $('zoom').value==='fit' ? Math.min(1,Math.max(.1,availableWidth/width)) : Number($('zoom').value);
  const height=Math.max(360,Math.floor(availableHeight/scale));
  $('canvas').style.height=height+'px';
  holder.style.transform = 'scale('+scale+')';
  $('canvas-window').style.width = width*scale+'px';
  $('canvas-window').style.height = height*scale+'px';
}
function positionHandle() {
  const node = nodeFor(state.selected);
  if (!resizeHandle || !node || state.preview || isLocked(node) || !['DIV','SECTION','IMG','A','P','H1','H2','H3','H4'].includes(node.tagName)) {
    if (resizeHandle) resizeHandle.hidden = true;
    if (moveHandle) moveHandle.hidden = true;
    return;
  }
  const box = node.getBoundingClientRect();
  const {innerWidth,innerHeight}=canvasDoc.defaultView;
  resizeHandle.hidden = box.width < 10 || box.bottom < 8 || box.right < 8 || box.right > innerWidth+7 || box.bottom > innerHeight+7;
  resizeHandle.style.left = Math.max(0, box.right - 7) + 'px';
  resizeHandle.style.top = Math.max(0, box.bottom - 7) + 'px';
  moveHandle.hidden = box.width < 10 || box.top < 0 || box.top >= innerHeight || box.left >= innerWidth || box.right < 8;
  moveHandle.style.left = Math.max(0, box.left) + 'px';
  moveHandle.style.top = Math.max(0, box.top) + 'px';
}
function select(id, scroll = false) {
  state.selected = nodeFor(id) ? id : null;
  canvasDoc?.querySelector('.editor-selected')?.classList.remove('editor-selected');
  const node = nodeFor(state.selected);
  if (node && !state.preview) {
    node.classList.add('editor-selected');
    if (scroll) node.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  positionHandle();
  showProperties();
  const focused = document.activeElement?.dataset.select;
  showTree();
  if (focused && focused === state.selected) document.querySelector('[data-select="' + CSS.escape(focused) + '"]')?.focus({preventScroll:true});
  for (const control of document.querySelectorAll('[data-select]')) control.setAttribute('aria-pressed', String(control.dataset.select === state.selected));
}
function declared(node) {
  if (node.dataset.component.startsWith('new-')) return node.dataset.originalText;
  return baseline.get(node.dataset.component)?.text ?? node.textContent;
}
function safeLink(value) {
  if(typeof value!=='string'||/[\x00-\x20\\]/.test(value)||value.startsWith('//'))return null;
  const url=URL.parse(value,'https://www.themoralcoalition.org');
  if(!url||!['https:','mailto:','tel:'].includes(url.protocol)||url.username||url.password)return null;
  return /^[\/#]/.test(value)?value:url.href;
}
function appendRich(target,runs) {
  const doc=target.ownerDocument;
  const content=runs.map(run=>{
    let part=doc.createDocumentFragment();
    for(const [index,line] of run.text.split('\n').entries()){
      if(index)part.append(doc.createElement('br'));
      part.append(doc.createTextNode(line));
    }
    for(const mark of new Set(run.marks)){
      if(!['strong','em','u','s'].includes(mark))continue;
      const wrapper=doc.createElement(mark);wrapper.append(part);part=wrapper;
    }
    const href=safeLink(run.href);
    if(href){
      const link=doc.createElement('a');link.href=href;link.append(part);part=link;
    }
    return part;
  });
  target.replaceChildren(...content);
}
function appearanceRules() {
  const media = {desktop:'',tablet:'(max-width:1023px)',mobile:'(max-width:600px)'};
  return Object.entries(media).map(([view, condition]) => {
    const rules = Object.entries(state.doc.changes).map(([id, patch]) => {
      const values = Object.entries(patch.styles?.[view] ?? {}).map(([name, raw]) => {
        if(!supportedStyles.has(name))return '';
        if(name==='hidden')return raw?'display:none!important':'display:revert-layer!important';
        if(name==='columns')return Number.isInteger(raw)&&raw>=1&&raw<=8?'display:grid!important;grid-template-columns:repeat('+raw+',minmax(0,1fr))!important':'';
        if (!/^[-#\/.% \w]+$/.test(String(raw))) return '';
        if(name==='width')return 'width:'+raw+'!important;max-width:100%';
        return cssName(name) + ':' + raw + '!important';
      });
      return values.length ? '[data-component="' + CSS.escape(id) + '"]{' + values.join(';') + '}' : '';
    }).join('\n');
    return condition ? '@media ' + condition + '{' + rules + '}' : rules;
  }).join('\n');
}
function newElements(main) {
  for (const node of main.querySelectorAll('.site-user-section[data-component^="new-"]')) node.remove();
  for (const section of state.doc.sections) {
    const make = (tag, text = '') => {
      const node = canvasDoc.createElement(tag); node.textContent = text; return node;
    };
    const panel = make('section');
    Object.assign(panel.dataset, {component:section.id,pageSection:section.id,originalText:section.title});
    panel.className = 'site-user-section';
    panel.append(make('h2', section.title));
    for (const block of section.blocks) {
      const tag=block.type==='list'?(block.ordered?'ol':'ul'):
        {paragraph:'p',heading:'h3',link:'a',button:'a',image:'img',video:'video',divider:'hr',spacer:'div',gallery:'div'}[block.type];
      if(!tag)continue;
      const node = make(tag,block.text);
      Object.assign(node.dataset, {component:block.id,originalText:block.text ?? ''});
      if (safeLink(block.href)) node.setAttribute('href', block.href);
      if(block.type==='button')node.className='button site-action';
      if(block.type==='spacer'){node.dataset.spacer='';node.style.height='24px';node.setAttribute('aria-hidden','true');}
      if(block.type==='list')node.append(...block.items.map(text=>make('li',text)));
      if(block.type==='gallery'){
        node.dataset.galleryBlock='';
        node.setAttribute('role','group');
        node.setAttribute('aria-label','Photo gallery');
        node.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr));gap:12px';
        for(const {src,alt} of block.images){
          const photo=make('img');
          photo.src=mediaUrl(src);photo.alt=alt;photo.loading='lazy';
          photo.style.cssText='display:block;width:100%;aspect-ratio:4/3;object-fit:cover';
          node.append(photo);
        }
        if(!block.images.length)node.textContent='Add photos in Properties.';
      }
      if(block.src){
        node.src=mediaUrl(block.src);node.dataset.mediaSource=block.src;
        if(block.type==='video'){node.controls=true;node.preload='metadata';node.setAttribute('playsinline','');node.setAttribute('aria-label',block.alt||'Video');}
        else node.alt=block.alt;
      }
      panel.append(node);
    }
    main.append(panel);
  }
}
function updateCanvas() {
  const main = canvasDoc?.querySelector('main');
  if (!main || !state.doc || !baseline) return;
  newElements(main);
  const managedHeading=main.querySelector('[data-page-name]');
  if(managedHeading&&state.doc.page)managedHeading.textContent=state.doc.page.title;
  main.classList.toggle('site-flow', main.hasAttribute('data-site-flow') || main.classList.contains('managed-content') || Boolean(state.doc.order.length || state.doc.sections.length));
  if (state.doc.order.length || arrangedSections) {
    const ids = [...new Set([...state.doc.order, ...baselineSections, ...state.doc.sections.map(section => section.id)])];
    const anchor = !state.doc.order.length && main.querySelector(':scope > .blog-archive');
    for (const id of ids) {
      const node = nodeFor(id);
      if (node?.parentElement === main && node.dataset.pageSection) {
        if (anchor) anchor.before(node);
        else main.append(node);
      }
    }
    arrangedSections = Boolean(state.doc.order.length);
  }
  for (const node of main.querySelectorAll('[data-component]')) {
    const previous = baseline.get(node.dataset.component);
    const patch = state.doc.changes[node.dataset.component] || {};
    node.hidden = Boolean(patch.removed);
    if (editable(node)) {
      const text = target(node);
      const restored = declared(node);
      const original = previous?.html;
      if(patch.richText&&!node.matches('a'))appendRich(text,patch.richText);
      else if (patch.text !== undefined && text.textContent !== patch.text) text.textContent = patch.text;
      else if (patch.text === undefined && original !== undefined && text.innerHTML !== original) text.innerHTML = original;
      else if (patch.text === undefined && original === undefined && text.textContent !== restored) text.textContent = restored;
    }
    if (node.matches('a')) node.setAttribute('href', patch.href ?? previous?.href ?? node.getAttribute('href') ?? '#');
    if(node.matches('img,video')){
      const src=patch.src?mediaUrl(patch.src):previous?.src;
      if (src && node.getAttribute('src') !== src) node.setAttribute('src', src);
      if (patch.src) node.removeAttribute('srcset');
      else if (previous?.srcset) node.setAttribute('srcset', previous.srcset);
      if(node.matches('img'))node.alt=patch.alt??previous?.alt??node.alt;
      else node.setAttribute('aria-label',patch.alt??previous?.alt??node.getAttribute('aria-label')??'Video');
    }
  }
  canvasStyle.textContent = appearanceRules();
  const pageName=main.querySelector('[data-page-name]');
  const titlePatch=layerPatch(pageName);
  if(pageName&&titlePatch?.text===undefined&&!titlePatch?.richText)pageName.textContent=(state.doc.page??state.pageSettings).title;
  showPageSettings();
  if ($('seo-title') !== document.activeElement) $('seo-title').value = state.doc.seo.title ?? '';
  if ($('seo-description') !== document.activeElement) $('seo-description').value = state.doc.seo.description ?? '';
  $('seo-indexable').checked = state.doc.seo.indexable !== false;
  select(state.selected);
}
function sections() {
  return [...(canvasDoc?.querySelectorAll('main > [data-page-section]:not([hidden])') ?? [])];
}
function showTree() {
  const buttons = $('sections');
  buttons.replaceChildren();
  const query = $('layer-search').value.trim().toLowerCase();
  const visibleNodes = section => [...section.querySelectorAll('[data-component]:not([hidden])')].filter(node=>!node.closest('[hidden]'));
  const matches = node => (labelFor(node)+' '+layerType(node)).toLowerCase().includes(query);
  const glyphs = {Section:'▧',Group:'▦',Heading:'H',Text:'T',Link:'↗',Image:'▣',Video:'▷',Divider:'─',Spacer:'↕',List:'☷',Gallery:'◫'};
  function chooseLayer(node) {
    const id = node.dataset.component;
    const name = labelFor(node);
    const type = layerType(node);
    const chooser = button(name, () => select(id,true));
    chooser.className='layer-select';
    chooser.dataset.select=id;
    chooser.title=type+': '+name;
    chooser.setAttribute('aria-pressed',String(id===state.selected));
    const kind=document.createElement('span');
    kind.className='layer-kind';
    kind.setAttribute('aria-hidden','true');
    kind.textContent=glyphs[type];
    const label=document.createElement('span');
    label.className='layer-name';
    label.textContent=name;
    chooser.replaceChildren(kind,label);
    const status=[isLocked(node)&&'Locked',hiddenInView(node)&&'Hidden'].filter(Boolean).join(', ');
    if(status){
      const mark=document.createElement('span');
      mark.className='layer-mark';
      mark.textContent=status;
      chooser.append(mark);
    }
    return chooser;
  }
  for (const section of sections()) {
    const id = section.dataset.pageSection;
    const row = document.createElement('li');
    row.dataset.id = id;
    row.hidden=Boolean(query&&!matches(section)&&!visibleNodes(section).some(matches));
    const grip = document.createElement('span');
    if(!query&&!isLocked(section)){grip.className='sort-handle';grip.textContent='⠿';grip.setAttribute('aria-hidden','true');row.append(grip);}
    row.append(chooseLayer(section)); buttons.append(row);
  }
  const layerBox = $('layers');
  layerBox.replaceChildren();
  const section = nodeFor(state.selected)?.closest('[data-page-section]') || sections()[0];
  $('component-label').textContent=query?'Matching elements':section?'Elements in '+labelFor(section):'Elements';
  const nodes=query?sections().flatMap(visibleNodes):section?visibleNodes(section):[];
  const parents=new Set(nodes.map(node=>node.parentElement.closest('[data-component]')));
  for(const node of nodes){
    if(query&&!matches(node))continue;
    const parentSection=node.closest('[data-page-section]');
    let depth=0,masked=false;
    for(let parent=node.parentElement.closest('[data-component]');parent&&parent!==parentSection;parent=parent.parentElement?.closest('[data-component]')){
      depth++;
      if(collapsedLayers.has(parent.dataset.component))masked=true;
    }
    if(!query&&masked)continue;
    const row=document.createElement('div');
    row.className='layer-row';
    row.style.paddingInlineStart=query?'0':Math.min(depth,4)*10+'px';
    const id=node.dataset.component;
    if(!query&&parents.has(node)){
      const expanded=!collapsedLayers.has(id);
      const toggle=button(expanded?'▾':'▸',()=>{
        if(expanded)collapsedLayers.add(id);else collapsedLayers.delete(id);
        showTree();
        layerBox.querySelector('[data-expand="'+CSS.escape(id)+'"]')?.focus();
      });
      toggle.className='layer-expand';
      toggle.dataset.expand=id;
      toggle.setAttribute('aria-expanded',String(expanded));
      toggle.setAttribute('aria-label',(expanded?'Collapse ':'Expand ')+labelFor(node));
      row.append(toggle);
    }else {
      const spacer=document.createElement('span');spacer.className='layer-indent';row.append(spacer);
    }
    row.append(chooseLayer(node));layerBox.append(row);
  }
  if(query&&!buttons.querySelector('li:not([hidden])')&&!layerBox.children.length){
    const none=document.createElement('p');none.className='muted';none.textContent='No matching layers.';layerBox.append(none);
  }
}
function showProperties() {
  const node = nodeFor(state.selected);
  const patch = node ? state.doc.changes[state.selected] || {} : {};
  const locked = isLocked(node);
  const inspectionOnly = !node || locked || state.preview;
  $('selection').textContent = node ? labelFor(node).slice(0,140) : 'Select an element on the canvas.';
  $('layer-actions').hidden=$('layer-name-field').hidden=!node||state.preview;
  $('layer-name').value=patch.layerName??'';
  $('layer-name').placeholder=node?labelFor(node).slice(0,100):'';
  $('layer-lock').textContent=patch.locked?'Unlock':'Lock';
  $('layer-lock').setAttribute('aria-pressed',String(Boolean(patch.locked)));
  $('layer-lock').disabled=locked&&!patch.locked;
  $('layer-visibility').textContent=node&&hiddenInView(node)?'Show':'Hide';
  $('layer-visibility').setAttribute('aria-pressed',String(Boolean(node&&hiddenInView(node))));
  $('layer-visibility').disabled=inspectionOnly;
  $('text-field').hidden = !node || !editable(node);
  $('text-format').hidden=inspectionOnly||!editable(node)||node.matches('a');
  $('url-field').hidden = !node?.matches('a');
  $('image-field').hidden=$('alt-field').hidden=!node?.matches('img,video');
  $('component-actions').hidden = !node;
  $('parent').disabled = !node?.parentElement.closest('[data-component]');
  $('delete').disabled = inspectionOnly;
  $('duplicate').disabled=!node||state.preview||!selectedManaged();
  $('copy').disabled=!node||state.preview||(!selectedManaged()&&!importedBlock(node));
  $('cut').disabled=inspectionOnly||!selectedManaged();
  $('style-copy').disabled=!node||state.preview||!Object.keys(patch.styles?.[state.view]??{}).length;
  $('style-paste').disabled=inspectionOnly||!styleClipboard;
  $('paste').disabled=!canPaste(clipboard);
  const section=node?.closest('.site-user-section[data-component^="new-"]');
  const found=node&&findBlock(node.dataset.component);
  const destinations=(state.doc?.sections??[]).filter(item=>item!==found?.section&&item.blocks.length<50&&
    nodeFor(item.id)&&!nodeFor(item.id).hidden&&!isLocked(nodeFor(item.id)));
  $('block-add').disabled=!section||inspectionOnly;
  $('template-save').disabled=!section||state.selected!==section.dataset.component||state.preview;
  $('insert-target').textContent=section?'Add elements to '+labelFor(section)+'.':'Select an editable section to add an element.';
  $('block-arrange').hidden=!found||inspectionOnly;
  showBlockContent(found?found.section.blocks[found.index]:null,inspectionOnly);
  $('block-move-field').hidden=!found||inspectionOnly||!destinations.length;
  $('block-move').replaceChildren(option('Choose a section',''),...destinations.map(item=>option(labelFor(nodeFor(item.id)),item.id)));
  $('styles-panel').hidden = !node;
  for(const id of ['text','url','alt','image'])$(id).disabled=inspectionOnly;
  if (!node) return;
  if (document.activeElement !== $('text')) $('text').value = patch.text ?? (editable(node) ? target(node).textContent : '');
  $('url').value = patch.href ?? node.getAttribute('href') ?? '';
   $('alt').value=patch.alt??node.getAttribute('alt')??node.getAttribute('aria-label')??'';
  assetOptions($('image'),node.matches('video')?'video':'image',patch.src??node.dataset.mediaSource??'','Current asset');
  const fields = $('styles');
  fields.replaceChildren();
  const message = document.createElement('p');
  message.textContent = state.view==='desktop' ? 'Base styles apply at every width.' :
    (state.view==='tablet'?'Tablet':'Mobile')+' overrides apply up to '+(state.view==='tablet'?'1023':'600')+' px.';
  fields.append(message);
  function makeField([name,title,control]){
    const label = document.createElement('label'); label.textContent = title;
    const input = document.createElement(Array.isArray(control) ? 'select' : 'input');
    let value = patch.styles?.[state.view]?.[name];
    if (name === 'hidden' && typeof value === 'boolean') value = value ? 'hide' : 'show';
    if (Array.isArray(control)) input.append(option('Inherit',''), ...control.map((item,index) => option(name==='boxShadow'?shadowLabels[index]:item,item)));
    else { input.placeholder = control; input.maxLength = 20; }
    input.value = value ?? '';
    input.disabled=inspectionOnly;
    if(name==='zIndex'){
      input.type='number';input.step='1';input.min='-10';input.max='100';
    }else if(['opacity','lineHeight'].includes(name)){
      input.type='number';input.step='.05';input.min=name==='opacity'?'0':'1';input.max=name==='opacity'?'1':'3';
    }
    input.addEventListener('change', () => {
      if(inspectionOnly)return;
      const value = input.value.trim();
      if (value && (!/^[-#\/.% \w]+$/.test(value) || (name==='translate' && !/^-?\d{1,4}px -?\d{1,4}px$/.test(value)))) { setStatus('Enter a valid value for ' + title.toLowerCase() + '.',true); return; }
      edit(() => {
        const styles = (getPatch().styles ??= {});
        const overrides = (styles[state.view] ??= {});
        if (!value) delete overrides[name];
        else if (name === 'hidden') overrides[name] = value === 'hide';
        else if (['lineHeight','opacity','columns','zIndex'].includes(name)) overrides[name] = Number(value);
        else overrides[name] = value;
      });
    });
    if(['color','backgroundColor','borderColor'].includes(name)){
      const swatch=document.createElement('input');
      swatch.type='color';swatch.disabled=inspectionOnly;
      swatch.setAttribute('aria-label','Choose '+title.toLowerCase());
      const current=node.ownerDocument.defaultView.getComputedStyle(node)[name].match(/\d+/g);
      swatch.value=value??'#'+(current?.slice(0,3).map(channel=>Number(channel).toString(16).padStart(2,'0')).join('')||'000000');
      swatch.addEventListener('change',()=>{input.value=swatch.value;input.dispatchEvent(new Event('change'));});
      const picker=document.createElement('div');picker.className='style-control';
      label.append(input);picker.append(label,swatch);
      return picker;
    }else label.append(input);
    return label;
  }
  for(const [title,keys] of styleGroups){
    if(title==='Typography'&&!node.matches('a,h1,h2,h3,h4,p,ol,ul,section,div:not([data-spacer],[data-gallery-block])'))continue;
    const keySet=keys.split(' ');
    const controls=styleFields.filter(([name])=>keySet.includes(name)&&(!['objectFit','objectPosition'].includes(name)||node.matches('img,video')));
    const group=document.createElement('details');
    group.open=groupState.get(title)??(title==='Size');
    group.addEventListener('toggle',()=>groupState.set(title,group.open));
    const heading=document.createElement('summary');heading.textContent=title;
    const grid=document.createElement('div');grid.className='style-grid';grid.append(...controls.map(makeField));
    group.append(heading,grid);fields.append(group);
  }
  const reset = button('Reset this viewport', () => edit(() => { if (getPatch().styles) delete getPatch().styles[state.view]; }));
  reset.disabled=inspectionOnly||!Object.keys(patch.styles?.[state.view]??{}).length;
  reset.className = 'inline'; fields.append(reset);
}
function resize(node, width, height) {
  edit(() => {
    const styles = (getPatch().styles ??= {});
    const view = (styles[state.view] ??= {});
    view.width = Math.max(24,Math.min(node.parentElement.clientWidth,Math.round(width / 8) * 8)) + 'px';
    if (node.ownerDocument.defaultView.getComputedStyle(node).aspectRatio === 'auto') view.height = Math.max(24,Math.min(2000,Math.round(height / 8) * 8)) + 'px';
  });
}
function bindCanvas() {
  canvasDoc = $('canvas').contentDocument;
  const doc = canvasDoc;
  const main = doc?.querySelector('main');
  if (!main) { setStatus('Canvas could not load.', true); return; }
  baseline = new Map([...main.querySelectorAll('[data-component]')].map(node => {
    const src = node.getAttribute('src');
    const canonical=src?.match(/\/(media|uploads)\/[a-z0-9_~.-]+$/i)?.[0];
    if(canonical)node.dataset.mediaSource=canonical;
    return [node.dataset.component, { text:node.textContent, html:target(node).innerHTML, href:node.getAttribute('href'), src, srcset:node.getAttribute('srcset'), alt:node.getAttribute('alt')??node.getAttribute('aria-label') }];
  }));
  baselineSections = [...main.querySelectorAll(':scope > [data-page-section]')].map(node=>node.dataset.pageSection);
  arrangedSections = false;
  canvasStyle = doc.createElement('style'); doc.head.append(canvasStyle);
  resizeHandle = doc.createElement('button');
  resizeHandle.type='button'; resizeHandle.className='editor-resize'; resizeHandle.hidden=true;
  resizeHandle.setAttribute('aria-label','Resize selected component'); resizeHandle.setAttribute('aria-describedby','canvas-resize-hint');
  const hint = doc.createElement('div'); hint.id='canvas-resize-hint'; hint.hidden=true; hint.textContent=$('resize-hint').textContent;
  moveHandle = doc.createElement('button');
  moveHandle.type = 'button'; moveHandle.className = 'editor-move'; moveHandle.hidden = true;
  moveHandle.textContent = '\u2725'; moveHandle.setAttribute('aria-label','Move selected component');
  doc.body.append(resizeHandle,moveHandle,hint);
  const offset = node => {
    const value = doc.defaultView.getComputedStyle(node).translate;
    const [x=0,y=0] = value==='none'?[]:value.split(' ').map(parseFloat);
    return [x,y];
  };
  const translation = (x,y) => [x,y].map(n=>Math.round(Math.max(-9999,Math.min(9999,n)))+'px').join(' ');
  const commitMove = (x,y) => edit(() => {
    const styles = getPatch().styles ??= {};
    (styles[state.view] ??= {}).translate = translation(x,y);
    // Keep narrower layouts unchanged unless explicitly moved there.
    for (const view of (state.view==='desktop'?['tablet','mobile']:state.view==='tablet'?['mobile']:[])) {
      (styles[view] ??= {}).translate ??= '0px 0px';
    }
  });
  moveHandle.addEventListener('pointerdown', event => {
    if(event.button!==0) return;
    event.preventDefault(); event.stopPropagation();
    const node=nodeFor(state.selected); if(!node)return;
    const [x,y]=offset(node), startX=event.clientX,startY=event.clientY;
    const original=node.style.getPropertyValue('translate'), priority=node.style.getPropertyPriority('translate');
    const point=e=>[x+e.clientX-startX,y+e.clientY-startY];
    moveHandle.setPointerCapture(event.pointerId);
    const move=e=>{node.style.setProperty('translate',translation(...point(e)),'important');positionHandle();};
    const cleanup=()=>{moveHandle.removeEventListener('pointermove',move);moveHandle.removeEventListener('pointerup',done);moveHandle.removeEventListener('pointercancel',cancel);moveHandle.removeEventListener('lostpointercapture',cancel);doc.removeEventListener('keydown',escape,true);node.style.setProperty('translate',original,priority);positionHandle();};
    const done=e=>{cleanup();if(e.clientX!==startX||e.clientY!==startY)commitMove(...point(e));};
    const cancel=()=>cleanup();
    const escape=e=>{if(e.key==='Escape'){e.stopPropagation();cancel();}};
    moveHandle.addEventListener('pointermove',move);moveHandle.addEventListener('pointerup',done);moveHandle.addEventListener('pointercancel',cancel);moveHandle.addEventListener('lostpointercapture',cancel);doc.addEventListener('keydown',escape,true);
  });
  moveHandle.addEventListener('keydown',event=>{
    const direction={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    const node=nodeFor(state.selected);if(!direction||!node)return;
    event.preventDefault();event.stopPropagation();
    const [x,y]=offset(node),step=event.shiftKey?25:10;
    commitMove(x+direction[0]*step,y+direction[1]*step);
  });
  resizeHandle.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.stopPropagation(); event.preventDefault();
    const node = nodeFor(state.selected);
    if (!node) return;
    const box = node.getBoundingClientRect();
    const start = [event.clientX,event.clientY];
    const dimensions = (x,y) => [box.width+x-start[0],box.height+y-start[1]];
    const inline = ['width','height'].map(name=>[name,node.style.getPropertyValue(name),node.style.getPropertyPriority(name)]);
    let cancelled = false;
    resizeHandle.setPointerCapture(event.pointerId);
    const move = e => {
      const [width,height] = dimensions(e.clientX,e.clientY);
      node.style.setProperty('width',Math.min(node.parentElement.clientWidth,Math.max(24,width))+'px','important');
      node.style.setProperty('height',Math.max(24,height)+'px','important');
      positionHandle();
    };
    function cleanup() {
      resizeHandle.removeEventListener('pointermove',move);
      resizeHandle.removeEventListener('pointerup',complete);
      resizeHandle.removeEventListener('pointercancel',cancel);
      resizeHandle.removeEventListener('lostpointercapture',cancel);
      doc.removeEventListener('keydown',cancelKey,true);
      for(const [name,value,priority] of inline)node.style.setProperty(name,value,priority);
    }
    function complete(e) { cleanup(); if (!cancelled && (e.clientX!==start[0] || e.clientY!==start[1])) resize(node,...dimensions(e.clientX,e.clientY)); }
    function cancel() { cancelled = true; cleanup(); positionHandle(); }
    function cancelKey(e) { if (e.key === 'Escape') { e.stopPropagation(); cancel(); } }
    resizeHandle.addEventListener('pointermove',move);
    resizeHandle.addEventListener('pointerup',complete);
    resizeHandle.addEventListener('pointercancel',cancel);
    resizeHandle.addEventListener('lostpointercapture',cancel);
    doc.addEventListener('keydown',cancelKey,true);
  });
  resizeHandle.addEventListener('keydown', event => {
    const direction = {ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    if (!direction) return;
    event.preventDefault(); event.stopPropagation();
    const node = nodeFor(state.selected);
    if (!node) return;
    const box = node.getBoundingClientRect(), step = event.shiftKey ? 25 : 10;
    resize(node,box.width+direction[0]*step,box.height+direction[1]*step);
  });
  doc.addEventListener('scroll',positionHandle,true);
  doc.defaultView.addEventListener('resize',positionHandle);
  doc.addEventListener('pointerover',event => {
    if (state.preview) return;
    const node = event.target.closest('[data-component]');
    if (hover !== node) { hover?.classList.remove('editor-hovered'); hover=node; hover?.classList.add('editor-hovered'); }
  });
  doc.addEventListener('click',event => {
    if (state.preview) {
      const link = event.target.closest('a[href]');
      if (!link || !link.getAttribute('href').startsWith('/')) return;
      const next=new URL(link.href);
      const destination=state.pages.find(page=>page.path===next.pathname);
      if(next.origin!==location.origin||!destination)return;
      event.preventDefault();
      if(destination.id!==state.path)changePage(destination.id);
      else if (next.hash) doc.getElementById(decodeURIComponent(next.hash.slice(1)))?.scrollIntoView();
      return;
    }
    if ((event.target === resizeHandle || event.target === moveHandle) || event.target.closest('[contenteditable]')) return;
    event.preventDefault(); event.stopPropagation();
    const selected = event.target.closest('[data-component]');
    if (selected) select(selected.dataset.component);
    else if(event.target.closest('header,footer'))openSiteDesign(event.target.closest('footer')?'footer':'header');
    else select(null);

  },true);
  doc.addEventListener('dblclick',event => {
    if (state.preview || event.target.closest('a')) return;
    const node = event.target.closest('[data-component]');
    if (!node || isLocked(node) || !editable(node)) return;
    select(node.dataset.component);
    const id=node.dataset.component, text=target(node), original=text.innerHTML, initial=text.textContent;
    text.contentEditable='plaintext-only'; text.focus();
    let discard=false;
    function end(e) {
      if (!['Escape','Enter'].includes(e.key)) return;
      e.preventDefault(); e.stopPropagation();
      discard=e.key==='Escape'; text.blur();
    }
    text.addEventListener('keydown',end);
    text.addEventListener('blur',() => {
      text.contentEditable='false'; text.removeAttribute('contenteditable'); text.removeEventListener('keydown',end);
      if (discard) text.innerHTML=original;
      else if (text.textContent !== initial) edit(() => {
        const patch=state.doc.changes[id]??={};
        patch.text=text.textContent;
        delete patch.richText;
      });
    },{once:true});
  },true);
  doc.addEventListener('contextmenu',event=>{
    if(state.preview||event.target.closest('[contenteditable]'))return;
    const node=event.target.closest('[data-component]');
    if(!node)return;
    event.preventDefault();
    select(node.dataset.component);
    const frame=$('canvas').getBoundingClientRect();
    const scale=frame.width/$('canvas').offsetWidth;
    componentMenu(frame.left+event.clientX*scale,frame.top+event.clientY*scale);
  });
  doc.addEventListener('keydown',keyboard);
  updateCanvas();
}
function keyboard(event) {
  if (event.target.closest?.('input, textarea, select, [contenteditable]')) return;
  if ((event.ctrlKey || event.metaKey) && !state.preview && state.doc) {
    const key=event.key.toLowerCase();
    if(key==='c'&&copySelection()){event.preventDefault();return;}
    if(key==='x'&&cutSelection()){event.preventDefault();return;}
    if(key==='v'&&pasteSelection()){event.preventDefault();return;}
    if(key==='d'&&!$('duplicate').disabled){event.preventDefault();duplicateSelection();return;}
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    if (event.shiftKey) travel(state.redo,state.history); else travel(state.history,state.redo);
  } else if (event.key==='Delete'&&removeSelection())event.preventDefault();
  else if (event.key === 'Escape') select(null);
}
function openFrame() { $('canvas').src = key(withPath('canvas') + '&base=true&interactive=' + String(state.preview)); }
async function loadPage(path, preserveEdits = false) {
  const before = preserveEdits ? toJson(state.doc) : null;
  const draft = await request(withPath('draft',path));
  if (preserveEdits && before !== toJson(state.doc)) {
    setStatus('Page not changed. New edits are unsaved.');
    return;
  }
  Object.assign(state,{path,doc:draft.document,pageSettings:draft.settings,version:draft.version,revision:draft.revision,selected:null,history:[],redo:[],saved:toJson(draft.document)});
  renderPageResults();
  showPageSettings();
  $('page').value=path; change(); openFrame(); setStatus('Draft loaded');
}
async function saveDraft() {
  const saved=toJson(state.doc);
  const result = await request('draft',{ path:state.path, version:state.version, document:JSON.parse(saved) });
  state.version=result.version;
  state.saved=saved;
  change();
  setStatus(state.dirty ? 'Draft saved. New changes are unsaved.' : 'Draft saved');
}
async function history() {
  const revisions = await request('history');
  $('history').replaceChildren();
  for (const revision of [...revisions,{id:0,published_at:null,actor:null}]) {
    const item=document.createElement('li');
    const title = revision.published_at ? 'Revision ' + revision.id + ' · ' + new Date(revision.published_at).toLocaleString() : 'Original migration';
    item.append(button(title,() => task(async () => {
      if (!confirm('Restore this published version on the website? Drafts stay available.')) return;
      const result = await request('restore',{version:state.revision,revision:revision.id});
      state.revision=result.id; await reloadIndex(); setStatus('Published version restored'); await history();
    })));
    $('history').append(item);
  }
}
function orderSection(direction) {
  const selected = nodeFor(state.selected)?.closest('[data-page-section]');
  const order=sections().map(node => node.dataset.pageSection), index=order.indexOf(selected?.dataset.pageSection);
  if (index<0 || !order[index+direction] || isLocked(selected) || isLocked(nodeFor(order[index+direction]))) return;
  [order[index],order[index+direction]]=[order[index+direction],order[index]];
  edit(() => { state.doc.order=order; });
}
$('canvas').addEventListener('load',bindCanvas);
$('zoom').addEventListener('change',zoomCanvas);
const resizeStage = new ResizeObserver(zoomCanvas);
resizeStage.observe($('stage'));
resizeStage.observe($('canvas-holder'));
$('layer-search').addEventListener('input',showTree);
$('page-search').addEventListener('input',renderPageResults);
$('viewport').addEventListener('change',() => setupViewport($('viewport').value));
$('viewport-width').addEventListener('change',() => {
  const value=Number($('viewport-width').value);
  setupViewport(value <= 600 ? 'mobile' : value <= 1023 ? 'tablet' : 'desktop',value);
});
function changePage(path) {
  return task(async () => {
    if (state.dirty && !confirm('Discard unsaved changes on this page?')) { $('page').value=state.path; return; }
    await loadPage(path, true);
  });
}
$('page').addEventListener('change',()=>changePage($('page').value));
$('undo').addEventListener('click',() => travel(state.history,state.redo));
$('redo').addEventListener('click',() => travel(state.redo,state.history));
$('preview').addEventListener('click',() => {
  state.preview=!state.preview;
  $('preview').setAttribute('aria-pressed',String(state.preview)); $('preview').textContent=state.preview?'Back to editing':'Preview';
  openFrame();
});
$('save').addEventListener('click',() => task(saveDraft));
$('publish').addEventListener('click',() => task(async () => {
  if (!confirm('Publish this page to the website this editor is connected to?')) return;
  if (state.dirty || !state.version) await saveDraft();
  if (state.dirty) { setStatus('Save the newest changes before publishing.'); return; }
  const result=await request('publish',{path:state.path,version:state.version,revision:state.revision});
  state.revision=result.id; setStatus(state.dirty ? 'Page published. New changes are unsaved.' : 'Page published');
}));
$('discard').addEventListener('click',() => task(async () => {
  if (!confirm('Replace this draft with the current published page?')) return;
  await request('discard',{path:state.path,version:state.version}); await loadPage(state.path);
}));
$('history-refresh').addEventListener('click',() => task(history));
$('parent').addEventListener('click',() => {
  const node=nodeFor(state.selected)?.parentElement.closest('[data-component]');
  if (node) { select(node.dataset.component); }
});
for (const [input,name] of [['text','text'],['url','href'],['image','src'],['alt','alt']]) {
  $(input).addEventListener('change',() => {
    if(isLocked(nodeFor(state.selected)))return;
    edit(() => {
      const patch=getPatch();
      if(input==='image'&&!$(input).value)delete patch.src;
      else patch[name]=$(input).value;
      if(name==='text')delete patch.richText;
    });
  });
}
function removeSelection() {
  if (!state.selected || state.preview || isLocked(nodeFor(state.selected))) return false;
  edit(() => { getPatch().removed=true; state.selected=null; });
  return true;
}
$('delete').addEventListener('click',removeSelection);
$('layer-lock').addEventListener('click',()=>{
  if(!$('layer-lock').disabled && state.selected)edit(()=>{
    const patch=getPatch();
    if(patch.locked)delete patch.locked;else patch.locked=true;
  });
});
$('layer-name').addEventListener('change',()=>{
  if(!state.selected)return;
  edit(()=>{
    const name=$('layer-name').value.trim();
    if(name)getPatch().layerName=name;else delete getPatch().layerName;
  });
});
$('layer-visibility').addEventListener('click',()=>{
  const node=nodeFor(state.selected);
  if(!node || isLocked(node))return;
  edit(()=>{
    const styles=getPatch().styles??={};
    (styles[state.view]??={}).hidden=!hiddenInView(node);
  });
});
$('block-move').addEventListener('change',()=>{
  const node=nodeFor(state.selected), found=findBlock(state.selected);
  const destination=state.doc?.sections.find(item=>item.id===$('block-move').value);
  if(!found||!destination||destination.blocks.length>=50||isLocked(node)||isLocked(nodeFor(destination.id)))return;
  edit(()=>destination.blocks.push(...found.section.blocks.splice(found.index,1)));
});
$('move-up').addEventListener('click',() => orderSection(-1));
$('move-down').addEventListener('click',() => orderSection(1));
$('section-add').addEventListener('click',() => {
  if(!state.doc||state.preview||state.doc.sections.length>=60)return;
  const id='new-' + crypto.randomUUID();
  edit(() => { state.doc.sections.push({id,title:'New section',blocks:[]}); state.selected=id; });
  select(id,true);
});
$('block-add').addEventListener('click',() => {
  const section=state.doc.sections.find(item => item.id===nodeFor(state.selected)?.closest('.site-user-section')?.dataset.component);
  if (!section||section.blocks.length>=50||state.preview||isLocked(nodeFor(state.selected))) return;
  const type=$('block-type').value, id='new-' + crypto.randomUUID();
  const asset=assetList.find(item=>!item.archived&&item.kind===type&&item.file===selectedAsset)??assetList.find(item=>!item.archived&&item.kind===type);
  if(['image','video'].includes(type)&&!asset){setStatus('Upload or select an asset in the media library first.',true);return;}
  const block=type==='list'?{id,type,ordered:false,items:['New item']}:
    type==='gallery'?{id,type,images:[]}:
    ['divider','spacer'].includes(type)?{id,type}:asset?{id,type,src:asset.path,alt:asset.alt}:
    ['link','button'].includes(type) ? {id,type,text:type==='button'?'New button':'New link',href:'/'} : {id,type,text:type==='heading'?'New heading':'New paragraph'};
  edit(() => { section.blocks.push(block); state.selected=id; }); select(id,true);
});
const templates={
  hero:{title:'Welcome',blocks:[{type:'paragraph',text:'Introduce this page and what visitors can do here.'},{type:'button',text:'Learn more',href:'/our-mission'}]},
  features:{title:'Highlights',blocks:[{type:'heading',text:'First highlight'},{type:'paragraph',text:'Describe the benefit.'},{type:'heading',text:'Second highlight'},{type:'paragraph',text:'Give visitors another reason to explore.'}]},
  contact:{title:'Get in touch',blocks:[{type:'paragraph',text:'Tell visitors how you can help.'},{type:'button',text:'Contact us',href:'/events#contact'}]}
};
const templateKey='tmc-website-editor-templates-v1:'+location.pathname;
function savedTemplates(){
  try{
    const value=JSON.parse(localStorage.getItem(templateKey)??'[]');
    return Array.isArray(value)?value.filter(item=>item?.section&&/^new-[\w-]+$/.test(item.value?.id)&&
      typeof item.value.title==='string'&&Array.isArray(item.value.blocks)&&item.value.blocks.length<=50&&
      item.changes&&typeof item.changes==='object').slice(0,12):[];
  }catch{return [];}
}
function showTemplates(){
  $('saved-templates').replaceChildren(...savedTemplates().map(item=>option(item.value.title,item.value.id)));
  $('template-remove').hidden=!$('template').value.startsWith('new-');
}
function storeTemplates(list){
  try{localStorage.setItem(templateKey,toJson(list));return true;}
  catch{setStatus('Your browser could not save a reusable section.',true);return false;}
}
$('template').addEventListener('change',()=>{$('template-remove').hidden=!$('template').value.startsWith('new-');});
$('template-save').addEventListener('click',()=>{
  const snapshot=snapshotSelection();
  const list=savedTemplates();
  if(!snapshot?.section)return;
  const next=list.filter(item=>item.value.id!==snapshot.value.id);
  if(next.length>=12){setStatus('Remove a saved section before saving another.',true);return;}
  snapshot.value.title=labelFor(nodeFor(state.selected)).slice(0,180);
  if(!storeTemplates([...next,snapshot]))return;
  showTemplates();
  $('template').value=snapshot.value.id;
  $('template-remove').hidden=false;
  setStatus('Section saved in this browser');
});
$('template-remove').addEventListener('click',()=>{
  if(storeTemplates(savedTemplates().filter(item=>item.value.id!==$('template').value)))showTemplates();
});
$('template-add').addEventListener('click',()=>{
  const selected=$('template').value;
  const template=Object.hasOwn(templates,selected)?templates[selected]:null;
  const snapshot=template?{section:true,value:{id:'template',title:template.title,blocks:template.blocks.map((block,index)=>({...block,id:'template-'+index}))},changes:{}}:
    savedTemplates().find(item=>item.value.id===selected);
  if(pasteSelection(snapshot))chooseTool('layers');
});
showTemplates();
for (const [input,name,event] of [['seo-title','title','change'],['seo-description','description','change'],['seo-indexable','indexable','change']]) {
  $(input).addEventListener(event,() => edit(() => {
    const value = $(input).type==='checkbox' ? $(input).checked : $(input).value;
    if (value==='') delete state.doc.seo[name]; else state.doc.seo[name]=value;
  }));
}
const pageControl={
  'page-title':'title','page-slug':'slug','page-visibility':'visibility',
  'page-navigation':'navigation','page-nav-order':'navOrder'
};
const articleControl={
  'article-author':'author','article-date':'date','article-summary':'summary',
  'article-cover':'cover','article-categories':'categories','article-tags':'tags'
};
function editablePage(){
  if(!state.doc.page){
    const {protected:_protected,legacyArticle:_legacy,...fields}=state.pageSettings;
    state.doc.page=structuredClone(fields);
  }
  return state.doc.page;
}
function pageOptions(){
  const names={'/':'Home','/10-moral-points':'10 Moral Points','/apply':'Apply to Join','/our-mission':'Our Mission','/our-team':'Our Team','/events':'Events','/media':'Media'};
  const groups=new Map();
  for(const page of state.pages){
    const group=page.visibility==='trash'?'Trash':page.path.startsWith('/blog/post/')?'Blog posts':page.path.startsWith('/blog/category/')?'Blog categories':page.path==='/error404'?'System pages':'Site pages';
    const label=names[page.path]??page.title.replace(/\s*\|\s*The Moral Coalition\s*$/i,'');
    const item=option(label,page.id);
    item.title=page.path;
    if(!groups.has(group))groups.set(group,[]);
    groups.get(group).push(item);
  }
  $('page').replaceChildren(...['Site pages','Blog categories','Blog posts','System pages','Trash'].filter(group=>groups.has(group)).map(group=>{
    const section=document.createElement('optgroup');
    section.label=group;
    section.append(...groups.get(group).sort((a,b)=>a.value==='/'?-1:b.value==='/'?1:a.text.localeCompare(b.text)));
    return section;
  }));
  $('page').value=state.path;
}
function renderPageResults(){
  const query=$('page-search').value.trim().toLowerCase();
  const pages=state.pages.filter(page=>page.visibility!=='trash'&&(page.title+' '+page.path).toLowerCase().includes(query));
  const rows=pages.map(page=>{
    const item=button(page.title,()=>{if(page.id!==state.path)changePage(page.id);});
    item.title=page.path;
    if(page.id===state.path)item.setAttribute('aria-current','page');
    return item;
  });
  $('page-results').replaceChildren(...rows);
  if(!rows.length)$('page-results').textContent='No matching pages.';
}
async function reloadIndex(){
  const index=await request('index');
  state.pages=index.pages;
  pageOptions();
}
function showPageSettings(){
  if(!state.pageSettings||!state.doc)return;
  const fields=state.doc.page??state.pageSettings;
  for(const [id,name] of Object.entries(pageControl)){
    const input=$(id);
    if(input===document.activeElement)continue;
    if(input.type==='checkbox')input.checked=fields[name]; else input.value=fields[name];
  }
  $('page-slug').disabled=$('page-visibility').disabled=$('page-trash').disabled=state.pageSettings.protected;
  $('page-trash').hidden=fields.visibility==='trash';
  $('page-restore').hidden=fields.visibility!=='trash';
  $('article-panel').hidden=!fields.article;
  if(!fields.article)return;
  for(const [id,name] of Object.entries(articleControl)){
    const input=$(id);
    if(input===document.activeElement)continue;
    if(input.multiple)for(const item of input.options)item.selected=fields.article.categories.includes(item.value);
    else input.value=name==='tags'?fields.article.tags.join(', '):fields.article[name];
  }
}
for(const [id,name] of Object.entries(pageControl)){
  $(id).addEventListener('change',()=>edit(()=>{
    const input=$(id);
    editablePage()[name]=input.type==='checkbox'?input.checked:input.type==='number'?Number(input.value):input.value.trim();
  }));
}
for(const [id,name] of Object.entries(articleControl)){
  $(id).addEventListener('change',()=>edit(()=>{
    const input=$(id);
    editablePage().article[name]=input.multiple?[...input.selectedOptions].map(item=>item.value):
      name==='tags'?input.value.split(',').map(tag=>tag.trim()).filter(Boolean):input.value.trim();
  }));
}
$('page-trash').addEventListener('click',()=>{
  if(state.pageSettings.protected||!confirm('Move this page to trash? Publish the change to remove it from the public site.'))return;
  edit(()=>{editablePage().visibility='trash';});
});
$('page-restore').addEventListener('click',()=>edit(()=>{editablePage().visibility='public';}));
function slugFor(title,article){
  const slug=title.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,120).replace(/-$/,'');
  return (article?'/blog/post/':'/')+slug;
}
function startPage(kind,from=null){
  if(state.dirty&&!confirm('Discard unsaved changes on this page?'))return;
  creationKind=kind; creationFrom=from;
  const name=from?(state.doc.page??state.pageSettings).title+' copy':'';
  suggestedSlug=name?slugFor(name,kind==='article'):'';
  $('new-page-title').textContent=from?'Duplicate page':kind==='article'?'New article':'New page';
  $('new-page-name').value=name;
  $('new-page-slug').value=suggestedSlug;
  $('new-page-error').textContent='';
  $('new-page-dialog').showModal();
}
$('page-create').addEventListener('click',()=>startPage('page'));
$('post-create').addEventListener('click',()=>startPage('article'));
$('page-duplicate').addEventListener('click',()=>startPage((state.doc?.page??state.pageSettings)?.article?'article':'page',state.path));
$('new-page-cancel').addEventListener('click',()=>$('new-page-dialog').close());
let suggestedSlug='';
$('new-page-name').addEventListener('input',()=>{
  const field=$('new-page-slug');
  if(field.value&&field.value!==suggestedSlug)return;
  suggestedSlug=$('new-page-name').value.trim()?slugFor($('new-page-name').value,creationKind==='article'):'';
  field.value=suggestedSlug;
});
$('new-page-form').addEventListener('submit',event=>{
  event.preventDefault();
  task(async()=>{
    try{
      const page={title:$('new-page-name').value.trim(),slug:$('new-page-slug').value.trim(),visibility:'public',navigation:false,navOrder:100};
      if(creationKind==='article')page.article=creationFrom?(state.doc.page??state.pageSettings).article:
        {author:'The Moral Coalition',date:new Date().toISOString().slice(0,10),summary:'',cover:'',categories:[],tags:[]};
      const created=await request('page',{page,...(creationFrom?{from:creationFrom}:{})});
      await reloadIndex();
      $('new-page-dialog').close();
      await loadPage(created.id);
    }catch(error){$('new-page-error').textContent=error.message;}
  });
});
const markFor={B:'strong',STRONG:'strong',I:'em',EM:'em',U:'u',S:'s',STRIKE:'s',DEL:'s'};
function richRuns(root) {
  const runs=[];
  function add(text,marks,href) {
    if(!text)return;
    const attrs={...(marks.length?{marks}:{}),...(href?{href}:{})};
    const last=runs.at(-1);
    if(last&&last.href===href&&toJson(last.marks??[])===toJson(marks))last.text+=text;
    else runs.push({text,...attrs});
  }
  function walk(node,marks,href) {
    if(node.nodeType===Node.TEXT_NODE){add(node.data,marks,href);return;}
    if(node.nodeType!==Node.ELEMENT_NODE||['SCRIPT','STYLE','IFRAME'].includes(node.tagName))return;
    if(node.matches('br')){add('\n',marks,href);return;}
    const next=new Set(marks);
    if(markFor[node.tagName])next.add(markFor[node.tagName]);
    if(node.style.fontWeight==='bold'||Number(node.style.fontWeight)>=600)next.add('strong');
    if(node.style.fontStyle==='italic')next.add('em');
    if(node.style.textDecorationLine.includes('underline'))next.add('u');
    if(node.style.textDecorationLine.includes('line-through'))next.add('s');
    const link=node.matches('a')?safeLink(node.getAttribute('href')):href;
    if(node.matches('div,p')&&runs.length&&!runs.at(-1).text.endsWith('\n'))add('\n',[],undefined);
    for(const child of node.childNodes)walk(child,[...next].sort(),link??undefined);
  }
  for(const child of root.childNodes)walk(child,[],undefined);
  return runs;
}
const richValue=$('rich-value');
let richSelection, richLayer;
$('text-format').addEventListener('click',()=>{
  const node=nodeFor(state.selected);
  if(!node||isLocked(node)||!editable(node)||node.matches('a'))return;
  richLayer=state.selected;
  richSelection=null;
  appendRich(richValue,richRuns(target(node)));
  $('rich-error').textContent='';
  $('rich-dialog').showModal();
  richValue.focus();
});
document.addEventListener('selectionchange',()=>{
  const selection=document.getSelection();
  if(selection.rangeCount&&richValue.contains(selection.anchorNode)&&richValue.contains(selection.focusNode)){
    richSelection=selection.getRangeAt(0).cloneRange();
  }
});
for(const control of document.querySelectorAll('[data-format]')){
  control.addEventListener('mousedown',event=>event.preventDefault());
  control.addEventListener('click',()=>{
    const command=control.dataset.format;
    if(!richSelection)return;
    let value=null;
    if(command==='createLink'){
      if(richSelection.collapsed){$('rich-error').textContent='Select the text you want to link.';return;}
      const entered=prompt('Link destination', 'https://');
      if(entered===null)return;
      value=safeLink(entered.trim());
      if(!value){$('rich-error').textContent='Enter a secure URL, email address link or page path.';return;}
    }
    richValue.focus();
    const selection=document.getSelection();
    selection.removeAllRanges();selection.addRange(richSelection);
    document.execCommand(command,false,value);
    $('rich-error').textContent='';
  });
}
richValue.addEventListener('paste',event=>{
  event.preventDefault();
  document.execCommand('insertText',false,event.clipboardData.getData('text/plain'));
});
$('rich-cancel').addEventListener('click',()=>$('rich-dialog').close());
$('rich-save').addEventListener('click',()=>{
  const runs=richRuns(richValue);
  if(runs.length>160||runs.reduce((total,run)=>total+run.text.length,0)>10000){
    $('rich-error').textContent='Reduce the length or number of formatting changes.';
    return;
  }
  if(richLayer!==state.selected||isLocked(nodeFor(richLayer)))return;
  edit(()=>{
    const patch=getPatch();
    patch.richText=runs;
    delete patch.text;
  });
  $('rich-dialog').close();
});
function findBlock(id){
  for(const section of state.doc?.sections??[]){
    const index=section.blocks.findIndex(block=>block.id===id);
    if(index>=0)return {section,index};
  }
  return null;
}
function showBlockContent(block,disabled){
  $('list-tools').hidden=block?.type!=='list';
  $('gallery-tools').hidden=block?.type!=='gallery';
  if(block?.type==='list'){
    $('list-items').value=block.items.join('\n');
    $('list-ordered').checked=block.ordered;
    $('list-items').disabled=$('list-ordered').disabled=disabled;
  }
  if(block?.type!=='gallery')return;
  assetOptions($('gallery-image'),'image','','Choose an image');
  $('gallery-image').disabled=disabled||block.images.length>=12;
  $('gallery-add').disabled=true;
  $('gallery-items').replaceChildren(...block.images.map((photo,index)=>{
    const row=document.createElement('li');
    const label=document.createElement('label');
    label.textContent='Photo '+(index+1)+' alt text';
    const alt=document.createElement('input');
    alt.value=photo.alt;alt.maxLength=350;alt.disabled=disabled;
    alt.addEventListener('change',()=>edit(()=>{photo.alt=alt.value;}));
    label.append(alt);row.append(label);
    const controls=document.createElement('div');
    controls.className='inline';
    for(const [name,step] of [['Up',-1],['Down',1],['Remove',0]]){
      const action=button(name,()=>edit(()=>{
        if(!step)block.images.splice(index,1);
        else [block.images[index],block.images[index+step]]=[block.images[index+step],block.images[index]];
      }));
      action.setAttribute('aria-label',name+' photo '+(index+1));
      action.disabled=disabled||(step!==0&&!block.images[index+step]);
      controls.append(action);
    }
    row.append(controls);
    return row;
  }));
}
$('list-items').addEventListener('change',()=>{
  const block=selectedManaged();
  const items=$('list-items').value.split('\n').map(text=>text.trim()).filter(Boolean);
  if(items.length>30||items.some(text=>text.length>350)){setStatus('Use up to 30 list items of 350 characters each.',true);return;}
  if(block?.type==='list'&&!isLocked(nodeFor(block.id)))edit(()=>{block.items=items;});
});
$('list-ordered').addEventListener('change',()=>{
  const block=selectedManaged();
  if(block?.type==='list'&&!isLocked(nodeFor(block.id)))edit(()=>{block.ordered=$('list-ordered').checked;});
});
$('gallery-image').addEventListener('change',()=>{$('gallery-add').disabled=!$('gallery-image').value;});
$('gallery-add').addEventListener('click',()=>{
  const block=selectedManaged();
  const asset=assetList.find(item=>item.kind==='image'&&item.path===$('gallery-image').value&&!item.archived);
  if(block?.type==='gallery'&&asset&&block.images.length<12&&!isLocked(nodeFor(block.id)))edit(()=>{block.images.push({src:asset.path,alt:asset.alt});});
});
let clipboard,styleClipboard;
function selectedManaged(){
  const found=findBlock(state.selected);
  return found?found.section.blocks[found.index]:state.doc?.sections.find(item=>item.id===state.selected);
}
function importedBlock(node){
  const id=node?.dataset.component;
  if(!id||id.startsWith('new-'))return null;
  const tag=node.tagName;
  const patch=layerPatch(node);
  if(['IMG','VIDEO'].includes(tag)){
    const src=patch?.src??node.dataset.mediaSource;
    const asset=assetList.find(item=>item.path===src&&!item.archived);
    if(!asset)return null;
    return {id,type:asset.kind,src,alt:(node.getAttribute('alt')??node.getAttribute('aria-label')??'').slice(0,350)};
  }
  if(!editable(node))return null;
  const text=node.textContent.trim();
  if(tag==='A'){
    const href=safeLink(node.getAttribute('href'));
    return href?{id,type:node.matches('.button')?'button':'link',text:text.slice(0,500),href}:null;
  }
  return {id,type:tag==='P'?'paragraph':'heading',text:text.slice(0,10000)};
}
function snapshotSelection(){
  const selected=selectedManaged()??importedBlock(nodeFor(state.selected));
  if(!selected||state.preview)return null;
  const value=structuredClone(selected), section=Array.isArray(value.blocks);
  const ids=section?[value.id,...value.blocks.map(block=>block.id)]:[value.id];
  const changes=Object.fromEntries(ids.filter(id=>state.doc.changes[id]).map(id=>[id,structuredClone(state.doc.changes[id])]));
  if(!selectedManaged()){
    const patch=changes[value.id]??={};
    delete patch.locked;
    if(!['link','button','image','video'].includes(value.type)&&!patch.richText){
      const runs=richRuns(nodeFor(value.id));
      if(runs.length<=160&&runs.some(run=>run.marks||run.href))patch.richText=runs;
    }
  }
  return {section,value,changes};
}
function copySelection(){
  const snapshot=snapshotSelection();
  if(!snapshot)return false;
  clipboard=snapshot;
  $('paste').disabled=!canPaste(clipboard);
  return true;
}
function canPaste(snapshot){
  if(!snapshot||!state.doc||state.preview)return false;
  if(Object.keys(state.doc.changes).length+Object.keys(snapshot.changes).length>900)return false;
  if(snapshot.section)return state.doc.sections.length<60&&sections().length<150;
  const destination=findBlock(state.selected)?.section??state.doc.sections.find(item=>item.id===state.selected);
  return Boolean(destination&&destination.blocks.length<50&&!isLocked(nodeFor(destination.id)));
}
function pasteSelection(snapshot=clipboard){
  if(!canPaste(snapshot))return false;
  const value=structuredClone(snapshot.value);
  const found=findBlock(state.selected);
  const destination=found?.section??state.doc.sections.find(item=>item.id===state.selected);
  edit(()=>{
    const rekey=item=>{
      const old=item.id;
      item.id='new-'+crypto.randomUUID();
      if(snapshot.changes[old])state.doc.changes[item.id]=structuredClone(snapshot.changes[old]);
    };
    rekey(value);
    if(snapshot.section){
      value.blocks.forEach(rekey);
      const order=sections().map(node=>node.dataset.pageSection);
      const selected=nodeFor(state.selected)?.closest('[data-page-section]')?.dataset.pageSection;
      order.splice(selected?order.indexOf(selected)+1:order.length,0,value.id);
      state.doc.sections.push(value);
      state.doc.order=order;
    }else destination.blocks.splice(found?found.index+1:destination.blocks.length,0,value);
    state.selected=value.id;
  });
  return true;
}
function duplicateSelection(){
  pasteSelection(snapshotSelection());
}
function cutSelection(){
  if(!selectedManaged()||isLocked(nodeFor(state.selected))||!copySelection())return false;
  return removeSelection();
}
function componentMenu(x,y){
  if(!state.selected||state.preview)return;
  const menu=$('component-menu');
  menu.style.left=Math.max(3,Math.min(x,innerWidth-211))+'px';
  menu.style.top=Math.max(3,Math.min(y,innerHeight-252))+'px';
  menu.showPopover();
  menu.querySelector('button:not(:disabled)')?.focus();
}
$('layer-menu').addEventListener('click',()=>{
  const bounds=$('layer-menu').getBoundingClientRect();
  componentMenu(bounds.left,bounds.bottom+4);
});
$('layer-menu').addEventListener('keydown',event=>{
  if(event.shiftKey&&event.key==='F10'){event.preventDefault();$('layer-menu').click();}
});
$('component-menu').addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button||button.disabled)return;
  $('component-menu').hidePopover();
  if(state.selected)$('layer-menu').focus({preventScroll:true});
});
$('component-menu').addEventListener('keydown',event=>{
  if(event.key==='Escape'){
    event.preventDefault();
    event.stopPropagation();
    $('component-menu').hidePopover();
    if($('right-panel').hidden)$('canvas').focus();
    else $('layer-menu').focus({preventScroll:true});
    return;
  }
  if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
  const items=[...$('component-menu').querySelectorAll('button:not(:disabled)')];
  if(!items.length)return;
  event.preventDefault();
  const index=items.indexOf(document.activeElement);
  items[event.key==='Home'?0:event.key==='End'?items.length-1:(index+(event.key==='ArrowUp'?-1:1)+items.length)%items.length].focus();
});
$('copy').addEventListener('click',()=>{if(copySelection())setStatus('Copied selection');});
$('cut').addEventListener('click',cutSelection);
$('paste').addEventListener('click',()=>pasteSelection());
$('duplicate').addEventListener('click',duplicateSelection);
$('style-copy').addEventListener('click',()=>{
  const styles=layerPatch(nodeFor(state.selected))?.styles?.[state.view];
  if(!styles)return;
  const {hidden:_hidden,...appearance}=styles;
  styleClipboard=structuredClone(appearance);
  setStatus('Copied viewport appearance');
  showProperties();
});
$('style-paste').addEventListener('click',()=>{
  if(!styleClipboard||isLocked(nodeFor(state.selected)))return;
  edit(()=>{
    const styles=getPatch().styles??={};
    Object.assign(styles[state.view]??={},styleClipboard);
  });
});
for(const [id,direction] of [['block-up',-1],['block-down',1]]){
  $(id).addEventListener('click',()=>{
    const found=findBlock(state.selected);
    if(!found||isLocked(nodeFor(state.selected)))return;
    const {section,index}=found,blocks=section.blocks;
    if(!blocks[index+direction])return;
    edit(()=>{
      [blocks[index+direction],blocks[index]]=[blocks[index],blocks[index+direction]];
    });
  });
}
function assetOptions(input,kind,selected,placeholder){
  const options=assetList.filter(item=>item.kind===kind&&(!item.archived||item.path===selected));
  input.replaceChildren(option(placeholder,''),...options.map(item=>option(item.name,item.path)));
  input.value=selected??'';
}
async function reloadMedia(){
  const result=await request('media-library');
  assetList=result.assets;
  $('media-upload-field').hidden=!result.uploads;
  assetOptions($('article-cover'),'image',$('article-cover').value,'No cover image');
  showAssetList();
}
function showAssetList(){
  const query=$('media-filter').value.trim().toLowerCase(),kind=$('media-kind').value;
  const list=assetList.filter(item=>(kind==='archived'?item.archived:!item.archived&&(!kind||item.kind===kind))&&
    (!query||(item.name+' '+item.alt).toLowerCase().includes(query)));
  $('media-results').replaceChildren(...list.map(item=>{
    const control=button(item.name,()=>showAsset(item.file));
    const icon=document.createElement(item.kind==='image'&&!item.archived?'img':'span');
    if(icon.tagName==='IMG'){
      icon.src=mediaUrl(item.path);
      icon.loading='lazy';icon.decoding='async';icon.alt='';
    }else{icon.textContent=item.kind==='video'?'▷':'◫';icon.setAttribute('aria-hidden','true');}
    icon.className='media-thumb';
    control.prepend(icon);
    if(item.file===selectedAsset)control.setAttribute('aria-pressed','true');
    return control;
  }));
}
function showAsset(file){
  selectedAsset=file;
  const asset=assetList.find(item=>item.file===file);
  $('media-selection').hidden=!asset;
  if(!asset)return;
  showAssetList();
  $('media-details').textContent=[asset.kind==='video'?'Video':'Image',asset.width&&asset.height?asset.width+' × '+asset.height:'',
    asset.bytes?(asset.bytes/1024).toFixed(1)+' KB':'',asset.archived?'Archived':''].filter(Boolean).join(' · ');
  $('media-name').value=asset.name;
  $('media-alt').value=asset.alt;
  $('media-name').disabled=$('media-alt').disabled=$('media-save').disabled=$('media-archive').disabled=asset.bundled;
  $('media-use').disabled=asset.archived||isLocked(nodeFor(state.selected))||!nodeFor(state.selected)?.matches(asset.kind==='video'?'video':'img');
  $('media-archive').textContent=asset.archived?'Restore to library':'Archive';
}
$('media-open').addEventListener('click',()=>{
  $('media-status').textContent='';
  $('media-dialog').showModal();
  showAsset(null);
  task(reloadMedia);
});
$('media-close').addEventListener('click',()=>$('media-dialog').close());
$('media-filter').addEventListener('input',showAssetList);
$('media-kind').addEventListener('change',showAssetList);
$('media-file').addEventListener('change',()=>{
  const file=$('media-file').files[0];
  if(!file)return;
  task(async()=>{
    try{
      $('media-status').textContent='Processing upload…';
      const response=await fetch('./upload',{method:'POST',body:file,signal:AbortSignal.timeout(55000),
        headers:{'Content-Type':file.type,'X-TMC-Media-Name':encodeURIComponent(file.name)}});
      const result=await response.json().catch(()=>null);
      if(!response.ok)throw Error(result?.error||'Upload failed.');
      await reloadMedia();
      showAsset(result.file);
      $('media-status').textContent='Asset ready.';
    }catch(error){$('media-status').textContent=error.message;}
    finally{$('media-file').value='';}
  });
});
$('media-use').addEventListener('click',()=>{
  const asset=assetList.find(item=>item.file===selectedAsset);
  if(!asset)return;
  edit(()=>{const patch=getPatch();patch.src=asset.path;if(asset.alt)patch.alt=asset.alt;});
  $('media-dialog').close();
});
for(const id of ['media-save','media-archive']){
  $(id).addEventListener('click',()=>task(async()=>{
    const asset=assetList.find(item=>item.file===selectedAsset);
    if(!asset)return;
    try{
      await request('media-library',{file:asset.file,name:$('media-name').value.trim(),alt:$('media-alt').value,
        archived:id==='media-archive'?!asset.archived:asset.archived});
      await reloadMedia();
      showAsset(asset.file);
      $('media-status').textContent='Asset updated.';
    }catch(error){$('media-status').textContent=error.message;}
  }));
}
let globalVersion=0,globalRevision=0;
const globalFields=['header','footer','brand','surface','text','headings','body','radius','spacing','navigation','logo'];
const socials=['facebook','youtube','x','tiktok','discord','reddit'];
function getGlobal(){
  const settings={};
  for(const name of globalFields){
    const input=$('global-'+name);
    if(!input.value.trim())continue;
    if(name==='navigation'){
      const navigation=[];
      for(const line of input.value.split('\n')){
        if(!line.trim())continue;
        const separator=line.indexOf('|');
        if(separator===-1)throw Error('Enter each menu label and URL separated by |.');
        const entry={label:line.slice(0,separator).trim(),href:line.slice(separator+1).trim()};
        if(/^\s/.test(line)){
          if(!navigation.length)throw Error('A dropdown link needs a parent link.');
          navigation.at(-1).children.push(entry);
        }else navigation.push({...entry,children:[]});
      }
      settings.navigation=navigation;
    }else settings[name]=input.type==='number'?Number(input.value):input.value.trim();
  }
  const social=Object.fromEntries(socials.map(name=>[name,$('social-'+name).value.trim()]).filter(([,url])=>url));
  if(Object.keys(social).length)settings.socials=social;
  return settings;
}
function setGlobal(settings){
  assetOptions($('global-logo'),'image',settings.logo,'Site default');
  for(const name of globalFields){
    const input=$('global-'+name),property=settings[name];
    input.value=name==='navigation'?(property??[]).flatMap(entry=>[entry.label+' | '+entry.href,
      ...entry.children.map(child=>'  '+child.label+' | '+child.href)]).join('\n'):property??'';
  }
  for(const name of socials)$('social-'+name).value=settings.socials?.[name]??'';
}
async function saveGlobal(){
  const result=await request('site-settings',{version:globalVersion,settings:getGlobal()});
  globalVersion=result.version;
  $('global-status').textContent='Site settings draft saved.';
}
function openSiteDesign(section){
  return task(async()=>{
    const data=await request('site-settings');
    globalVersion=data.version;globalRevision=data.revision;setGlobal(data.settings);
    $('global-status').textContent='';
    if(section)$('design-'+section).open=true;
    $('global-dialog').showModal();
    if(section)$('global-'+section).focus();
  });
}
$('global-open').addEventListener('click',()=>openSiteDesign());
$('global-close').addEventListener('click',()=>$('global-dialog').close());
$('global-save').addEventListener('click',()=>task(async()=>{
  try{
    await saveGlobal();
    $('global-dialog').close();
    setStatus('Site settings draft saved');
    openFrame();
  }catch(error){$('global-status').textContent=error.message;}
}));
$('global-publish').addEventListener('click',()=>task(async()=>{
  if(!confirm('Publish these settings across the website?'))return;
  try{
    await saveGlobal();
    const result=await request('site-settings',{version:globalVersion,revision:globalRevision});
    state.revision=globalRevision=result.id;
    $('global-status').textContent='Site settings published.';
    openFrame();
  }catch(error){$('global-status').textContent=error.message;}
}));
document.addEventListener('keydown',keyboard);
window.addEventListener('beforeunload',event => { if (state.dirty) event.preventDefault(); });
task(async () => {
  const index=await request('index');
  Object.assign(state,index);
  pageOptions();
  await reloadMedia();
  $('article-categories').append(...state.categories.map(category=>option(category.label,category.slug)));
  sectionSortable=window.Sortable.create($('sections'),{
    handle:'.sort-handle', animation:160,
    onMove:event=>!isLocked(nodeFor(event.related.dataset.id)),
    onEnd:() => edit(() => { state.doc.order=sectionSortable.toArray(); })
  });
  if(matchMedia('(max-width:760px)').matches)setupViewport('mobile');
  await loadPage('/');
});

const toolLabels={layers:'Layers',pages:'Pages and articles',insert:'Insert',history:'Publishing history'};
function chooseTool(tool){
  if($('left-panel').hidden)$('toggle-left').click();
  for(const control of document.querySelectorAll('[data-tool]')){
    const active=control.dataset.tool===tool;
    control.setAttribute('aria-pressed',String(active));
    $('tool-'+control.dataset.tool).hidden=!active;
  }
  $('tool-heading').textContent=toolLabels[tool];
}
for(const control of document.querySelectorAll('[data-tool]'))control.addEventListener('click',()=>chooseTool(control.dataset.tool));

for(const side of ['left','right']){
  const toggle=$('toggle-'+side), panel=$(side+'-panel');
  toggle.addEventListener('click',()=>{
    panel.hidden=!panel.hidden;
    toggle.setAttribute('aria-expanded',String(!panel.hidden));
    document.querySelector('.workspace').classList.toggle(side+'-collapsed',panel.hidden);
  });
}
