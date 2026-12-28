import {sectionOrder,widgetCopyDefaults,fontAlias,isFont,safeLink,blockMarkup,faqDefaults,footerDefaults,homepageQuestions,formDefaults,galleryDefaults,newsletterDefaults,maxTeamMembers,teamDefaults,teamMarkup,teamPageId,teamSlideSize,canvasCopyEntries,canvasCopyKey,textWidthWrapper,textWidthRules,layoutMarker,orderedSectionComponents,expandedTextAt,appendArticleBody,proseMarkup} from './components.js';

import {createCanvasTools} from './editor.js?canvas=tools';

const $ = id => document.getElementById(id);
let composer,typing;
const widths = { desktop: 1440, tablet: 768, mobile: 390 };
const styleGroups = [
  ['Typography','textAlign fontFamily fontSize fontWeight fontStyle textTransform textDecoration lineHeight letterSpacing color'],
  ['Appearance','backgroundColor borderRadius borderWidth borderTopWidth borderBottomWidth borderLeftWidth borderRightWidth borderStyle borderColor boxShadow opacity objectFit objectPosition'],
  ['Layout and spacing','display flexDirection columns gap order alignSelf justifySelf alignItems justifyContent padding paddingTop paddingBottom paddingLeft paddingRight margin marginTop marginBottom marginLeft marginRight'],
  ['Size','width height minWidth maxWidth minHeight maxHeight aspectRatio'],
  ['Position and stacking','translate position top left right bottom zIndex overflow'],
  ['Responsive visibility','hidden']
];
const styleFields = [
  ['translate','Position offset','0px 0px'],['width','Width','320px, 75%, auto'],['height','Height','240px, auto'],['minWidth','Min width','0, 220px'],
  ['maxWidth','Max width','100%, 800px'],['minHeight','Min height','0, 160px'],['maxHeight','Max height','600px, auto'],
  ['margin','Margin','16px'],['marginTop','Top margin','16px'],['marginBottom','Bottom margin','16px'],['marginLeft','Left margin','16px'],['marginRight','Right margin','16px'],
  ['padding','Padding','16px'],['paddingTop','Top padding','16px'],['paddingBottom','Bottom padding','16px'],['paddingLeft','Left padding','16px'],['paddingRight','Right padding','16px'],
  ['gap','Gap','12px'],['order','Display order','-10 to 20'],['borderRadius','Corners','10px'],
  ['display','Display',['block','flex','grid']],['flexDirection','Layout direction',['row','row-reverse','column','column-reverse']],['columns','Grid columns',['1','2','3','4','5','6','7','8']],
  ['textAlign','Text alignment',['start','center','end']],['fontFamily','Font',['inherit','gloock','instrument-sans']],
  ['fontSize','Font size','22px'],['fontWeight','Weight',['400','500','600','700']],
  ['fontStyle','Font style',['normal','italic']],['textTransform','Case',['none','uppercase','lowercase','capitalize']],['textDecoration','Decoration',['none','underline','line-through']],
  ['lineHeight','Line height','1.5'],['letterSpacing','Letter spacing','1px'],['color','Text color','#2d2d3d'],
  ['backgroundColor','Background','#f8f7fa'],['opacity','Opacity','0 to 1'],['alignSelf','Align',['start','center','end','stretch']],
  ['justifySelf','Justify',['start','center','end','stretch']],['objectFit','Image fit',['cover','contain','fill','scale-down']],
  ['aspectRatio','Aspect ratio',['auto','1 / 1','4 / 3','16 / 9','3 / 2']],['hidden','Visibility',['show','hide']],
  ['objectPosition','Image focal point',['center','center top','center bottom','left center','right center']],
  ['position','Position mode',['static','relative','absolute','sticky','fixed']],['top','Top offset','0px'],['left','Left offset','0px'],['right','Right offset','0px'],['bottom','Bottom offset','0px'],
  ['zIndex','Stack order','0'],['overflow','Overflow',['visible','hidden','clip','auto']],
  ['borderWidth','Border width','1px'],['borderTopWidth','Top border','2px'],['borderBottomWidth','Bottom border','0px'],['borderLeftWidth','Left border','0px'],['borderRightWidth','Right border','0px'],
  ['borderStyle','Border style',['none','solid','dashed','dotted']],['borderColor','Border color','#808080'],
  ['boxShadow','Shadow',['none','0 2px 8px #00000022','0 6px 20px #00000033','0 12px 36px #00000040']],
  ['alignItems','Align items',['start','center','end','stretch']],
  ['justifyContent','Distribute items',['start','center','end','space-between','space-around','space-evenly']]
];
const shadowLabels=['None','Subtle','Medium','Strong'];
const supportedStyles=new Set(styleFields.map(([name])=>name));
const textStyleNames=new Set(['textAlign','fontFamily','fontSize','fontWeight','fontStyle','textTransform','textDecoration','lineHeight','letterSpacing','color']);
const cssName = name => name.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
const colorFields=new Set(['color','backgroundColor','borderColor']);
function hexColor(value){
  const hex=value.trim().replace(/^#/,'');
  if(!/^[0-9a-f]{6}$/i.test(hex))throw Error('Enter a six-digit hex color, with or without #.');
  return '#'+hex.toLowerCase();
}
function renderedColor(value){
  const match=value.match(/^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)$/);
  if(!match||Number(match[4]??1)!==1)return value;
  return '#'+match.slice(1,4).map(channel=>Number(channel).toString(16).padStart(2,'0')).join('');
}
function renderedStyle(name,style,node){
  if(colorFields.has(name))return renderedColor(style[name]);
  if(name==='hidden')return node.hidden||style.display==='none'?'hide':'show';
  if(name==='fontFamily'){
    const family=style.fontFamily.split(',')[0].trim().replace(/^['"]|['"]$/g,'');
    const asset=assetList.find(item=>item.kind==='font'&&fontAlias(item.path)===family);
    return asset?.path??(['gloock','instrument-sans'].includes(family.toLowerCase())?family.toLowerCase():style.fontFamily);
  }
  if(name==='lineHeight'&&style.lineHeight.endsWith('px')){
    const ratio=parseFloat(style.lineHeight)/parseFloat(style.fontSize);
    if(Number.isFinite(ratio))return String(Number(ratio.toFixed(3)));
  }
  if(name==='columns'){
    if(style.display!=='grid')return '';
    const tracks=style.gridTemplateColumns.trim();
    if(/^\d+(?:\.\d+)?px(?: \d+(?:\.\d+)?px)*$/.test(tracks))return String(tracks.split(' ').length);
    return tracks;
  }
  if(['textAlign','alignItems','alignSelf','justifyContent','justifySelf'].includes(name)){
    if(style[name]==='flex-start')return 'start';
    if(style[name]==='flex-end')return 'end';
  }
  if(name==='objectPosition'&&style.objectPosition==='50% 50%')return 'center';
  return style[name]??'';
}
function validStyleInput(name,value,control){
  // Match the editable document's supported values, not arbitrary computed CSS.
  if(colorFields.has(name))return /^#[0-9a-f]{6}$/i.test(value);
  if(name==='fontFamily')return control.includes(value)||isFont(value);
  if(name==='objectPosition')return control.includes(value)||/^(?:\d{1,2}|100)% (?:\d{1,2}|100)%$/.test(value);
  if(Array.isArray(control))return control.includes(value);
  if(['lineHeight','opacity','zIndex','order'].includes(name)){
    if(!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value))return false;
    const number=Number(value);
    return name==='zIndex'?Number.isInteger(number)&&number>=-10&&number<=100:
      name==='order'?Number.isInteger(number)&&number>=-10&&number<=20:
      number>=(name==='opacity'?0:1)&&number<=(name==='opacity'?1:3);
  }
  if(name==='translate')return /^-?\d{1,4}px -?\d{1,4}px$/.test(value);
  if(name==='letterSpacing')return /^(?:0|-?[0-4](?:\.[05])?px)$/.test(value);
  if(['width','height','minWidth','maxWidth','minHeight','maxHeight','top','right','bottom','left'].includes(name))
    return /^(?:auto|0|(?:[0-9]|[1-9][0-9]{1,3})(?:px|%))$/.test(value);
  return /^(?:0|(?:[0-9]|[1-9][0-9]{1,3})px)$/.test(value);
}
const state = { path:'/', doc:null, version:0, revision:0, pages:[], pageSettings:null, categories:[], selected:null, history:[], redo:[], saved:'', dirty:false, pagePending:false, sharedPending:false, view:'desktop', preview:false, busy:false };
let creationKind,creationSource,selectedAsset,assetList=[],insertingMedia=false,mediaPicker=null;
const bulkAssets=new Set();
let canvasStyle, resizeHandle, widthHandle, heightHandle, moveHandle, selectionBadge, readoutBadge, hover, baseline, baselineSections, canvasDoc, sectionSortable, layerSortable, arrangedSections;
let publishResetTimer = null;
let lastPublishedAt = null;
const collapsedLayers = new Set();
const selection = new Set();
const importSources = new Map();
const renderedTeams = new WeakMap();
const groupState = new Map();
const copyOriginals=new WeakMap();
let copyEntries=[],copyByNode=new WeakMap(),copyParents=new Set(),activeTextEdit=null,copyOptionMenu=null;
const renderedSections=new WeakMap();
const assetOptionCache=new WeakMap();
const copyAdapter={
  children:node=>node.childNodes,tag:node=>node.localName,
  attr:(node,name)=>node.getAttribute(name)??undefined,text:node=>node.nodeType===3,
  read:node=>node.data,write:(node,value)=>{node.data=value;},
  setAttr:(node,name,value)=>node.setAttribute(name,value)
};
function refreshCanvasCopy(){
  const root=canvasDoc.querySelector('#main_MF');
  if(!root)return;
  const nextParents=new Set();
  copyByNode=new WeakMap();
  copyEntries=canvasCopyEntries(root,copyAdapter,(node,current)=>{
    const stored=copyOriginals.get(node);
    return stored&&current===stored.applied?stored.source:current;
  });
  for(const entry of copyEntries){
    const value=state.doc.canvasCopy?.[entry.key]??entry.source;
    if(entry.read()!==value)entry.write(value);
    copyOriginals.set(entry.node,{source:entry.source,applied:value});
    copyByNode.set(entry.node,entry);
    if(!state.preview)nextParents.add(entry.parent);
  }
  for(const parent of copyParents)if(!nextParents.has(parent))parent.classList.remove('editor-copy-target');
  for(const parent of nextParents)if(!copyParents.has(parent))parent.classList.add('editor-copy-target');
  copyParents=nextParents;
}
function clickedCopy(event,element=event.target){
  if(!element||element.closest('[data-counter],[data-slide-status],svg,[aria-hidden=true]:not([data-slide])'))return null;
  const range=canvasDoc.caretRangeFromPoint?.(event.clientX,event.clientY);
  const position=canvasDoc.caretPositionFromPoint?.(event.clientX,event.clientY);
  const caret=range?.startContainer??position?.offsetNode;
  const offset=range?.startOffset??position?.offset??null;
  const component=element.closest('[data-component]');
  const bounds=component?.getBoundingClientRect();
  if(bounds&&(event.clientX<bounds.left-2||event.clientX>bounds.right+2||event.clientY<bounds.top-2||event.clientY>bounds.bottom+2))return null;
  const belongs=entry=>entry.parent===element||element.contains(entry.parent)||entry.parent.contains(element);
  const rects=entry=>{
    if(entry.attribute||!entry.node.isConnected)return [];
    const textRange=canvasDoc.createRange();textRange.selectNodeContents(entry.node);
    return [...textRange.getClientRects()];
  };
  const distance=entry=>{
    const boxes=rects(entry);
    if(!boxes.length)return Infinity;
    return Math.min(...boxes.map(box=>{
      const dx=Math.max(box.left-event.clientX,0,event.clientX-box.right);
      const dy=Math.max(box.top-event.clientY,0,event.clientY-box.bottom);
      return dx*dx+dy*dy;
    }));
  };
  const offsetAt=entry=>{
    if(entry.node!==caret&&entry.node.nodeType!==3)return 0;
    const node=entry.node;
    let nearest={offset:0,distance:Infinity};
    for(let i=0;i<node.length;i++){
      const charRange=canvasDoc.createRange();charRange.setStart(node,i);charRange.setEnd(node,i+1);
      const box=charRange.getBoundingClientRect();
      const dx=event.clientX<box.left?box.left-event.clientX:event.clientX>box.right?event.clientX-box.right:0;
      const dy=Math.max(box.top-event.clientY,0,event.clientY-box.bottom);
      const d=dx*dx+dy*dy;
      if(d<nearest.distance)nearest={offset:event.clientX>(box.left+box.right)/2?i+1:i,distance:d};
    }
    return nearest.offset;
  };
  const exact=caret&&copyByNode.get(caret);
  if(exact&&distance(exact)<=4)return {...exact,caretOffset:offset??offsetAt(exact)};
  const candidates=copyEntries.filter(entry=>!entry.attribute&&(!component||entry.parent.closest('[data-component]')===component));
  const measured=candidates.map(entry=>({entry,distance:distance(entry)})).filter(item=>Number.isFinite(item.distance));
  const direct=measured.filter(item=>belongs(item.entry)&&item.distance<=4).sort((a,b)=>a.distance-b.distance)[0];
  const nearest=direct??measured.sort((a,b)=>a.distance-b.distance)[0];
  if(nearest&&nearest.distance<=(direct?4:144))return {...nearest.entry,caretOffset:caret===nearest.entry.node&&offset!==null?offset:offsetAt(nearest.entry)};
  return null;
}
function closeCopyOptions(){
  copyOptionMenu?.remove();copyOptionMenu=null;
}
function editSelectOptions(select){
  closeCopyOptions();
  const choices=copyEntries.filter(entry=>entry.parent.closest('select')===select);
  if(!choices.length)return;
  const box=select.getBoundingClientRect();
  const menu=canvasDoc.createElement('div');menu.className='editor-option-menu';
  menu.style.cssText='left:'+box.left+'px;top:'+Math.min(box.bottom,Math.max(0,canvasDoc.defaultView.innerHeight-220))+'px;width:'+box.width+'px';
  menu.setAttribute('aria-label','Edit option labels');
  menu.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeCopyOptions();select.focus({preventScroll:true});}});
  for(const entry of choices){
    const item=canvasDoc.createElement('button');item.type='button';item.textContent=entry.read()||entry.source;
    item.onclick=event=>{event.stopPropagation();closeCopyOptions();startCopyEdit(entry);};
    menu.append(item);
  }
  canvasDoc.body.append(menu);copyOptionMenu=menu;menu.firstElementChild?.focus({preventScroll:true});
}
function showFaqControl(button){
  const faq=button.closest('[data-faq]');
  if(!faq)return;
  if(button.matches('[data-faq-category]')){
    for(const tab of faq.querySelectorAll('[data-faq-category]')){
      const active=tab===button;tab.setAttribute('aria-pressed',String(active));
      const panel=canvasDoc.getElementById(tab.getAttribute('aria-controls'));
      if(panel)panel.hidden=!active;
    }
  }else{
    const expanded=button.getAttribute('aria-expanded')==='true';
    for(const question of button.closest('.faq-questions').querySelectorAll('button[aria-expanded]')){
      const active=question===button&&!expanded;question.setAttribute('aria-expanded',String(active));
      canvasDoc.getElementById(question.getAttribute('aria-controls'))?.setAttribute('aria-hidden',String(!active));
    }
  }
}
function stepCanvasGallery(button){
  const gallery=button.closest('[data-gallery]');
  if(!gallery)return;
  if(gallery.matches('[data-managed-gallery]')){
    const track=gallery.querySelector('.managed-photos'),slides=[...track.children],status=gallery.querySelector('[data-slide-status]');
    if(!slides.length)return;
    const index=slides.map(slide=>Math.abs(slide.offsetLeft-slides[0].offsetLeft-track.scrollLeft));
    const next=(index.indexOf(Math.min(...index))+Number(button.dataset.slideBy)+slides.length)%slides.length;
    track.scrollLeft=slides[next].offsetLeft-slides[0].offsetLeft;
    if(status)status.textContent=(next+1)+' / '+slides.length;
  }else{
    const slides=[...gallery.querySelectorAll('[data-slide]')];
    if(!slides.length)return;
    const next=(Math.max(0,slides.findIndex(slide=>!slide.hidden))+Number(button.dataset.step)+slides.length)%slides.length;
    slides.forEach((slide,index)=>slide.hidden=index!==next);
    const counter=gallery.querySelector('[data-counter]');
    if(counter)counter.textContent=(next+1)+' / '+slides.length;
  }
}
// Keep structured blocks and their existing settings in sync with direct editing.
function structuredCopyTarget(entry,block){
  const parent=entry.parent;
  const property=(object,key,limit,required=false,trim=false)=>({limit,required,trim,set:value=>{object[key]=value;}});
  if(parent.matches('[data-page-name]')){
    return {limit:180,trim:true,required:true,set:value=>{
      editablePage().title=value;
      const patch=layerPatch(parent);
      if(patch){delete patch.text;delete patch.richText;}
    }};
  }
  if(block?.type==='newsletter'){
    const config=()=>block.config??={};
    let key,limit,required=true;
    if(parent.matches('h3')){key='title';limit=120;required=false;}
    else if(entry.attribute&&parent.matches('input[name=email]')){key='emailPlaceholder';limit=140;required=false;}
    else if(parent.matches('label:has(input[name=email])')){key='emailLabel';limit=140;}
    else if(parent.matches('label:has(input[name=consent])')){key='consent';limit=500;}
    else if(parent.matches('a')){key='privacyLabel';limit=100;}
    else if(parent.matches('button[type=submit]')){key='button';limit=100;}
    if(key)return {limit,required,trim:key!=='emailPlaceholder',set:value=>{config()[key]=value;}};
  }
  if(block?.type==='popup'){
    if(parent.matches('[data-popup-open]'))return property(block.config,'button',80,true,true);
    if(parent.matches('dialog h2'))return property(block.config,'title',120,true,true);
    if(parent.matches('dialog > p')&&!parent.querySelector('a'))return property(block.config,'text',1800);
    if(parent.matches('dialog a')&&block.config.action)return property(block.config.action,'label',100,true,true);
  }
  if(block?.type==='form'){
    const config=block.config;
    if(parent.matches('h3'))return property(config,'title',120,true,true);
    if(parent.matches('button[type=submit]'))return property(config,'submitLabel',100,true,true);
    if(parent.matches('label.managed-check:has(input[name=consent])'))return property(config,'consent',500,true,true);
    if(parent.matches('.managed-required'))return property(config,'requiredLabel',100);
    const label=parent.closest('label');
    const field=label&&config.fields.find(field=>field.id===label.querySelector('[name]')?.name);
    if(field){
      if(entry.attribute||parent.matches('option[value=""]'))return property(field,'placeholder',140);
      if(parent===label.querySelector(':scope > span'))return property(field,'label',140,true,true);
      // Edited choice labels must not change the underlying submitted choice value.
    }
  }
  if(block?.type==='list'&&parent.matches('li')){
    const index=[...parent.parentElement.children].indexOf(parent);
    if(index>=0)return property(block.items,index,350);
  }
  if(block?.type==='gallery'&&parent.matches('[data-autoplay]')){
    return {limit:100,required:true,trim:true,set:value=>{block.display={...galleryDefaults,...block.display,pauseLabel:value};}};
  }
  const card=parent.closest('[data-team-member]');
  if(card&&state.path===teamPageId){
    const key=parent.matches('.team-name')?'title':parent.matches('.team-role')?'role':parent.matches('.team-description')?'description':null;
    if(key)return {limit:key==='description'?2500:120,required:key==='title',trim:key!=='description',set:value=>{
      const roster=state.doc.teamMembers??=structuredClone(state.originalTeam);
      const member=roster.find(member=>member._id===card.dataset.teamMember);
      if(member)member[key]=value;
    }};
  }
  return null;
}
// Inline editing for standalone text blocks on ordinary pages.
function startParagraphEdit(node,event){
  const id=node.dataset.component;
  if(!node.children.length){
    node.normalize();
    const entry=node.firstChild??node.appendChild(canvasDoc.createTextNode(''));
    const caret=canvasDoc.caretRangeFromPoint?.(event.clientX,event.clientY);
    const offset=caret?.startContainer===entry?caret.startOffset:entry.length;
    startCopyEdit({parent:node,node:entry,read:()=>entry.data},offset);
    return;
  }
  // Only managed paragraphs reach this branch; imported markup retains fragment editing.
  const original=node.innerHTML, initial=toJson(richRuns(node));
  const listeners=new AbortController(), {signal}=listeners;
  select(id);
  node.contentEditable='true';
  node.setAttribute('role','textbox');
  node.setAttribute('aria-multiline','true');
  node.setAttribute('aria-label','Edit paragraph');
  node.classList.add('editor-rich-paragraph');
  function finish(discard=false){
    if(activeTextEdit?.control!==node)return;
    activeTextEdit=null;
    const changed=node.innerHTML!==original;
    const runs=!discard&&changed?richRuns(node):null;
    listeners.abort();
    for(const name of ['contenteditable','role','aria-multiline','aria-label'])node.removeAttribute(name);
    node.classList.remove('editor-rich-paragraph');
    if(changed)node.innerHTML=original;
    if(!runs||toJson(runs)===initial)return;
    if(runs.length>160||runs.reduce((total,run)=>total+run.text.length,0)>10000){
      setStatus('Reduce the length or number of formatting changes.',true);return;
    }
    edit(()=>{const patch=state.doc.changes[id]??={};patch.richText=runs;delete patch.text;});
  }
  activeTextEdit=()=>finish();activeTextEdit.control=node;
  activeTextEdit.changed=()=>node.innerHTML!==original;
  node.addEventListener('blur',activeTextEdit,{signal});
  node.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();finish(true);}},{signal});
  node.addEventListener('paste',e=>{e.preventDefault();canvasDoc.execCommand('insertText',false,e.clipboardData.getData('text/plain'));},{signal});
  node.addEventListener('drop',e=>e.preventDefault(),{signal});
  node.focus({preventScroll:true});
  const range=canvasDoc.caretRangeFromPoint?.(event.clientX,event.clientY);
  const selection=canvasDoc.getSelection();
  if(range&&node.contains(range.startContainer)){selection.removeAllRanges();selection.addRange(range);}
}
function startCopyEdit(entry,caretOffset=null){
  if(activeTextEdit)activeTextEdit();
  if(!entry.parent.isConnected)return;
  const component=entry.parent.closest('[data-component]');
  if(isLocked(component))return;
  if(component)select(component.dataset.component);
  else select(null);
  const initial=entry.read();
  const managed=component&&findBlock(component.dataset.component);
  const block=managed?.section.blocks[managed.index];
  const structured=structuredCopyTarget(entry,block);
  const ordinary=component&&editable(component)&&target(component)===entry.parent&&
    !entry.attribute&&entry.parent.childNodes.length===1;
  let control,restore,value;
  const multiline=ordinary&&component.matches('p')&&block?.type==='paragraph';
  if(multiline){
    control=canvasDoc.createElement('textarea');
    control.className='editor-article-text';
    control.setAttribute('aria-label','Edit paragraph');
    control.maxLength=10000;
    control.value=initial;
    entry.node.replaceWith(control);
    const resize=()=>{control.style.height='0px';control.style.height=control.scrollHeight+'px';};
    control.addEventListener('input',resize);
    resize();
    restore=()=>{if(initial)control.replaceWith(entry.node);else control.remove();};
    value=()=>control.value;
  }else if(entry.attribute){
    control=entry.parent;
    const old=control.value,oldType=control.getAttribute('type');
    if(control.matches('input'))control.type='text';
    control.value=initial;
    restore=()=>{if(control.matches('input')){if(oldType===null)control.removeAttribute('type');else control.type=oldType;}control.value=old;};
    value=()=>control.value;
  }else if(entry.parent.matches('option')){
    const select=entry.parent.closest('select'),box=select.getBoundingClientRect();
    control=canvasDoc.createElement('input');control.type='text';control.value=initial;
    control.style.cssText='position:fixed;z-index:10002;left:'+box.left+'px;top:'+box.top+'px;width:'+box.width+'px;height:'+box.height+'px';
    canvasDoc.body.append(control);restore=()=>control.remove();value=()=>control.value;
  }else{
    control=canvasDoc.createElement('span');
    control.className='editor-inline-text';
    control.contentEditable='plaintext-only';
    control.textContent=initial;
    entry.node.replaceWith(control);
    restore=()=>control.replaceWith(entry.node);
    value=()=>control.textContent;
  }
  let finished=false;
  function finish(discard=false){
    if(finished)return;
    finished=true;
    activeTextEdit=null;
    const next=value();
    control.removeEventListener('blur',blur);
    control.removeEventListener('keydown',keydown);
    restore();
    if(discard||next===initial)return;
    let nextValue=structured?.trim?next.trim():next;
    if(!structured&&!ordinary&&!entry.attribute&&nextValue){
      // Retain the spacing around inline labels and links when replacing their wording.
      if(/^\s/.test(initial)&&!/^\s/.test(nextValue))nextValue=initial.match(/^\s+/)[0]+nextValue;
      if(/\s$/.test(initial)&&!/\s$/.test(nextValue))nextValue+=initial.match(/\s+$/)[0];
    }
    if(nextValue.length>(structured?.limit??10000)){setStatus('Text is too long.',true);return;}
    if(structured?.required&&!nextValue){setStatus('This field needs text.',true);return;}
    edit(()=>{
      if(structured){
        structured.set(nextValue);
        if(state.doc.canvasCopy)delete state.doc.canvasCopy[entry.key];
        return;
      }
      if(ordinary){
        const patch=state.doc.changes[component.dataset.component]??={};
        patch.text=nextValue;delete patch.richText;
      }else{
        const copy=state.doc.canvasCopy??={};
        if(nextValue===entry.source)delete copy[entry.key];
        else copy[entry.key]=nextValue;
      }
    });
  }
  function blur(){finish();}
  function keydown(event){
    if(multiline&&event.key!=='Escape'){event.stopPropagation();return;}
    if(event.key==='Enter'&&control.isContentEditable){
      event.preventDefault();event.stopPropagation();
      const selected=canvasDoc.getSelection();
      if(selected?.rangeCount){
        const range=selected.getRangeAt(0);range.deleteContents();
        const newline=canvasDoc.createTextNode(String.fromCharCode(10));range.insertNode(newline);
        range.setStartAfter(newline);range.collapse(true);
        selected.removeAllRanges();selected.addRange(range);
      }
      return;
    }
    if(event.key!=='Escape'&&event.key!=='Enter')return;
    event.preventDefault();event.stopPropagation();
    finish(event.key==='Escape');
    control.blur();
  }
  activeTextEdit=()=>finish();
  activeTextEdit.control=control;
  activeTextEdit.changed=()=>value()!==initial;
  control.addEventListener('blur',blur);
  control.addEventListener('keydown',keydown);
  control.focus({preventScroll:true});
  if(control.matches('input,textarea')){
    if(control.matches('textarea'))control.setSelectionRange(caretOffset??0,caretOffset??0);
    else control.select();
  }
  else{
    const range=canvasDoc.createRange();
    const textNode=control.firstChild;
    if(textNode?.nodeType===3){
      range.setStart(textNode,Math.min(caretOffset??0,textNode.length));range.collapse(true);
    }else range.selectNodeContents(control);
    const selected=canvasDoc.getSelection();selected.removeAllRanges();selected.addRange(range);
  }
}

const toJson = JSON.stringify;
const key = name => './' + name;
function livePageHref(){
  const page=state.pages.find(item=>item.id===state.path);
  const path=state.doc?.page?.slug||page?.path||state.path;
  if(!path||path==='/error404'||!path.startsWith('/'))return null;
  return location.pathname.startsWith('/api/website/')?'https://www.themoralcoalition.org'+path:new URL(path,location.origin).href;
}
function showToast(kind,title,detail='',link=null){
  const region=$('toast-region');
  if(!region)return;
  const card=document.createElement('div');
  card.className='toast-card toast-'+kind;
  card.setAttribute('role',kind==='error'?'alert':'status');
  const icon=document.createElement('span');
  icon.className='toast-icon';
  icon.setAttribute('aria-hidden','true');
  icon.textContent=kind==='success'?'✓':kind==='error'?'!':'•';
  const body=document.createElement('div');
  body.className='toast-body';
  const heading=document.createElement('strong');
  heading.textContent=title;
  body.append(heading);
  if(detail){
    const sub=document.createElement('p');
    sub.textContent=detail;
    body.append(sub);
  }
  if(link?.href){
    const a=document.createElement('a');
    a.className='toast-link';
    a.href=link.href;
    a.target='_blank';
    a.rel='noopener noreferrer';
    a.textContent=link.label||'View live page ↗';
    body.append(a);
  }
  const dismiss=button('×',()=>card.remove());
  dismiss.className='toast-dismiss';
  dismiss.setAttribute('aria-label','Dismiss notification');
  card.append(icon,body,dismiss);
  region.append(card);
  while(region.children.length>3)region.firstElementChild.remove();
  const timeout=kind==='success'?8000:kind==='error'?9000:4500;
  setTimeout(()=>{card.classList.add('toast-leaving');setTimeout(()=>card.remove(),260);},timeout);
}
function syncPublishState(){
  const pill=$('publish-state');
  if(!pill)return;
  if(state.dirty){
    pill.dataset.state='dirty';
    pill.textContent='Unsaved changes';
  }else if(state.pagePending||state.sharedPending){
    pill.dataset.state='draft';
    pill.textContent=state.pagePending&&state.sharedPending?'Draft & shared unpublished':state.pagePending?'Draft unpublished':'Shared settings unpublished';
  }else if(lastPublishedAt){
    pill.dataset.state='published';
    pill.textContent='Live · '+lastPublishedAt;
  }else{
    pill.dataset.state='live';
    pill.textContent='Up to date';
  }
}
function flashPublishedButton(){
  const btn=$('publish'),label=$('publish-label');
  if(!btn||!label)return;
  clearTimeout(publishResetTimer);
  btn.classList.add('published-flash');
  label.textContent='Published!';
  publishResetTimer=setTimeout(()=>{
    btn.classList.remove('published-flash');
    label.textContent='Publish';
  },3500);
}
const setStatus = (value, error = false) => {
  const pending=[state.pagePending&&!state.dirty?'Page':null,state.sharedPending?'Shared':null].filter(Boolean);
  $('status').textContent=value+(!error&&pending.length?' · '+pending.join(' and ')+' draft'+(pending.length>1?'s':'')+' unpublished':'');
  $('status').classList.toggle('error',error);
  syncPublishState();
  if(error)showToast('error','Action failed',value);
};
const withPath = (name, path = state.path) => name + '?path=' + encodeURIComponent(path);
function syncHistory(){
  for(const [id,entries] of [['undo',state.history],['redo',state.redo]]){
    $(id).disabled=!entries.length;
    document.querySelector('#article-tools [data-action='+id+']').disabled=!entries.length;
  }
}
const change=(serialized=toJson(state.doc))=>{state.dirty=state.saved!==serialized;syncHistory();syncPublishState();};
function remember(before,caret,shared){
  state.history.push({before,caret,shared});
  if(state.history.length>80)state.history.shift();
  state.redo.length=0;
}
function writeArticle(updates,caret,tr){
  const input=tr.getMeta('articleInput');
  const id=input??(updates.length===1?updates[0].id:null);
  const selection={...caret,empty:caret.anchor===caret.head};
  // Group adjacent keystrokes, but keep paste, formatting and paragraph breaks
  // independently undoable in the same history as media and page settings.
  const text=Boolean(input||tr.isGeneric&&tr.steps.length===1&&tr.steps[0].slice?.openStart===0&&
    (tr.steps[0].slice.size===0||tr.steps[0].slice.content.firstChild?.isText));
  if(!text||!id||typing?.id!==id||tr.time-typing.time>750||typing.head!==selection.head||!selection.empty){
    remember(toJson(state.doc),caret);
  }
  typing=text?{id,time:tr.time,head:tr.selection.head}:null;
  for(const {id,lines} of updates){
    if(id===caret.placeholder&&!findBlock(id))appendArticleBody(state.doc,id);
    const patch=state.doc.changes[id]??={};
    patch.prose=lines;
    delete patch.text;delete patch.richText;
  }
  if(!state.dirty||!$('redo').disabled||$('undo').disabled||$('status').classList.contains('error')){
    state.dirty=true;
    syncHistory();
    setStatus('Unsaved changes');
  }
}
function edit(mutator) {
  typing=null;
  const before = toJson(state.doc);
  mutator();
  const after = toJson(state.doc);
  if (before === after) return;
  remember(before);
  change(after);
  updateCanvas();
  setStatus(state.dirty ? 'Unsaved changes' : 'Draft up to date');
}
function travel(from, to) {
  if (!from.length || state.busy) return;
  if(from.at(-1).shared){
    return task(async()=>{
      const entry=from.at(-1);
      const {before,after}=entry.shared;
      const current=await request('site-settings');
      state.sharedPending=current.pending;
      function changed(){
        // The shared snapshots are stale, but page history is still valid.
        state.history=state.history.filter(item=>!item.shared);
        state.redo=state.redo.filter(item=>!item.shared);
        syncHistory();
        reloadDesign('Shared draft changed. Shared undo history cleared. Page history retained.');
      }
      if(current.version!==globalVersion||canonicalDraft(current.settings)!==canonicalDraft(after))return changed();
      let saved;
      try{saved=await request('site-settings',{version:current.version,settings:before});}
      catch(error){
        if(error.status===409)return changed();
        throw error;
      }
      globalVersion=saved.version;
      state.sharedPending=saved.pending;
      from.pop();
      to.push({shared:{before:after,after:before}});
      syncHistory();
      reloadDesign();
    });
  }
  typing=null;
  const {before,caret}=from.pop();
  to.push({before:toJson(state.doc),caret:caret&&composer?.selection});
  state.doc=JSON.parse(before);
  change();
  updateCanvas(caret);
  if(caret)composer.focus();
  setStatus(state.dirty ? 'Unsaved changes' : 'Draft up to date');
}
async function request(name, data) {
  const response = await fetch(key(name), data ? {
    method:'POST', headers:{'Content-Type':'application/json'}, body:toJson(data), signal:AbortSignal.timeout(35000)
  } : {signal:AbortSignal.timeout(35000)});
  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    throw Object.assign(Error(detail?.error || 'Website editor request failed (' + response.status + ').'),{status:response.status});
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
const editable = node => node.matches('.site-user-section[data-component^="new-"]:not([data-structured-heading])') ||
  (node.matches('h1,h2,h3,h4,h5,h6,p,blockquote,a,button')&&!node.querySelector('a,img,svg')) ||
  (node.matches('p[data-component^="new-"]')&&Boolean(findBlock(node.dataset.component)));
const target = node => node.matches('.site-user-section') ? (node.querySelector('h2') ?? node) : node;
const layerType = node => node.matches('.article-prose')?'Text': node.hasAttribute('data-popup-block')?'Popup':node.matches('[data-managed-form]')?'Form':node.matches('section')?'Section':node.matches('img')?'Image':node.matches('video')?'Video':
  node.matches('a')?(node.matches('.button,.site-action')?'Button':'Link'):node.matches('button')?'Button':node.matches('h1,h2,h3,h4,h5,h6')?'Heading':node.matches('blockquote')?'Quote':node.matches('p')?'Text':
  node.matches('hr')?'Divider':node.matches('ul,ol')?'List':node.hasAttribute('data-gallery-block')?'Gallery':
  node.hasAttribute('data-spacer')?'Spacer':node.matches('[data-testid="internal-container-root"]')?(node.querySelector('img,video,h1,h2,h3,h4,p')?'Box':'Divider / Box'):'Group';
const layerPatch = node => state.doc?.changes[node?.dataset.component];
const labelFor = node => layerPatch(node)?.layerName || (node.matches('section') ? node.querySelector('h1,h2,h3')?.textContent.trim() || 'Section' :
  node.matches('img') ? node.alt || 'Image' : node.matches('[data-managed-form],[data-popup-block]') ?
    node.querySelector('h2,h3')?.textContent || layerType(node) :
    node.matches('.category-header') ? 'Category header' : node.matches('.category-header + .wix-presets-wrapper > .repeater') ? 'Blog posts' :
    node.matches('[data-testid="internal-container-root"]') ? (node.querySelector('img,video,h1,h2,h3,h4,p')?'Box':'Divider / Box') :
    node.matches('div,video,hr,ul,ol') ? layerType(node) : node.textContent.trim() || layerType(node));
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
function assetThumbnail(item){
  if(item.kind!=='image'){
    const icon=document.createElement('span');
    icon.textContent=item.kind==='video'?'▷':'◫';
    icon.setAttribute('aria-hidden','true');
    icon.className='media-thumb';
    return icon;
  }
  const image=document.createElement('img');
  image.className='media-thumb';
  image.alt='';
  image.loading='lazy';image.decoding='async';
  const original=mediaUrl(item.path);
  image.src=mediaUrl(item.thumbnail??item.path);
  image.addEventListener('error',()=>{
    if(image.src!==original)image.src=original;
  },{once:true});
  return image;
}
const getPatch = () => state.doc.changes[state.selected] ??= {};

function setupViewport(view, value = widths[view]) {
  document.body.classList.remove('fluid-article');
  state.view = view;
  const width = Math.min(1920, Math.max(320, Number(value) || widths[view]));
  $('viewport').value = view;
  $('viewport-width').value = String(width);
  for(const pill of document.querySelectorAll('.viewport-pills button[data-viewport]'))pill.setAttribute('aria-pressed',String(pill.dataset.viewport===view));
  if($('canvas-size-readout'))$('canvas-size-readout').textContent=width+'px';
  $('canvas-holder').style.width = width + 'px';
  $('canvas-holder').dataset.view = view;
  zoomCanvas();
  showTree();
  showProperties();
}
function zoomCanvas() {
  const stage = $('stage');
  const holder = $('canvas-holder');
  const fluid=document.body.classList.contains('fluid-article');
  const style=getComputedStyle(stage);
  const availableWidth=stage.clientWidth-parseFloat(style.paddingInlineStart)-parseFloat(style.paddingInlineEnd);
  const availableHeight=stage.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom);
  const width=fluid?Math.max(1,Math.min(1060,Math.floor(availableWidth))):Number($('viewport-width').value);
  if(fluid){
    const view=width<=600?'mobile':width<=1023?'tablet':'desktop';
    holder.style.width=width+'px';
    holder.dataset.view=state.view=$('viewport').value=view;
    $('viewport-width').value=width;
    $('canvas-size-readout').textContent=width+'px';
    for(const pill of document.querySelectorAll('.viewport-pills button[data-viewport]'))pill.setAttribute('aria-pressed',String(pill.dataset.viewport===view));
  }
  const scale = fluid?1:$('zoom').value==='fit' ? Math.min(1,Math.max(.1,availableWidth/width)) : Number($('zoom').value);
  const height=Math.max(workspaceMode()?1:360,Math.floor(availableHeight/scale)-(fluid?holder.offsetHeight-holder.clientHeight:0));
  $('canvas').style.height=height+'px';
  holder.style.transform = 'scale('+scale+')';
  $('canvas-window').style.width = width*scale+'px';
  $('canvas-window').style.height = height*scale+'px';
}
const tools=createCanvasTools({
  $,state,button,control,task,request,saveDesign,reloadDesign,edit,select,isLocked,findBlock,showFaqControl,
  openTeam,openSiteDesign,openArticle,assetOptions,assetThumbnail,openMedia,mediaUrl,setStatus,sections,
  assets:()=>assetList,
  getDocument:()=>canvasDoc,
  finishText:()=>activeTextEdit?.(),
  editText:handler=>{activeTextEdit=handler;},
  teamPageId,
  labelFor:node=>layerType(node)+(node.matches('section')?' · '+labelFor(node).slice(0,18):''),
  canEditText:node=>Boolean(node&&editable(node)),
  openFormat:()=>$('text-format').click(),
  moveBlock:direction=>{
    const found=findBlock(state.selected);
    if(!found||isLocked(nodeFor(state.selected)))return;
    const {section,index}=found;
    const group=parentGroup(section,state.selected);
    const items=group?.members??section.blocks;
    const position=group?items.indexOf(state.selected):index;
    if(!items[position+direction])return;
    edit(()=>{[items[position+direction],items[position]]=[items[position],items[position+direction]];});
  },
  duplicateNode:()=>duplicateSelection(),
  canDuplicate:()=>!$('duplicate').disabled,
  toggleHidden:()=>$('layer-visibility').click(),
  removeNode:()=>removeSelection(),
  addSection:()=>$('section-add').click(),
  focusInspector:groupName=>{
    if($('right-panel').hidden)$('toggle-right').click();
    $('styles-panel').open=true;
    groupState.set(groupName,true);
    showProperties();
    $('right-panel').scrollTop=0;
  }
});
const movableTags=new Set(['DIV','SECTION','IMG','VIDEO','A','BUTTON','P','H1','H2','H3','H4','H5','H6','UL','OL','LI','HR','BLOCKQUOTE','FORM','FIGURE']);
function positionHandle() {
  tools.position();
  const node = nodeFor(state.selected);
  if (!resizeHandle || !node || state.preview || node.matches('.ProseMirror,.article-prose') || isLocked(node) || !movableTags.has(node.tagName)) {
    for(const el of [resizeHandle,widthHandle,heightHandle,moveHandle,selectionBadge])if(el)el.hidden=true;
    return;
  }
  const box = node.getBoundingClientRect();
  const {innerWidth,innerHeight}=canvasDoc.defaultView;
  resizeHandle.hidden = selection.size>1 || box.width < 10 || box.bottom < 8 || box.right < 8 || box.right > innerWidth+7 || box.bottom > innerHeight+7;
  resizeHandle.style.left = Math.max(0, box.right - 7) + 'px';
  resizeHandle.style.top = Math.max(0, box.bottom - 7) + 'px';
  widthHandle.hidden=selection.size>1||box.width<10||box.bottom<8||box.top>=innerHeight||box.right<8||box.right>innerWidth+7;
  widthHandle.style.left=Math.max(0,box.right-7)+'px';
  widthHandle.style.top=Math.max(0,Math.min(innerHeight-15,box.bottom-23,(box.top+box.bottom)/2-7))+'px';
  if(heightHandle){
    heightHandle.hidden=selection.size>1||box.width<24||box.bottom<8||box.bottom>innerHeight+7||box.left>=innerWidth||box.right<8;
    heightHandle.style.left=Math.max(0,Math.min(innerWidth-26,(box.left+box.right)/2-13))+'px';
    heightHandle.style.top=Math.max(0,box.bottom-5)+'px';
  }
  moveHandle.hidden = box.width < 10 || box.bottom < 8 || box.top >= innerHeight || box.left >= innerWidth || box.right < 8;
  moveHandle.style.left = Math.max(0, box.left) + 'px';
  moveHandle.style.top = Math.max(0, box.top) + 'px';
  if(selectionBadge){
    selectionBadge.hidden=box.width<10||box.bottom<8||box.top>=innerHeight||box.left>=innerWidth||box.right<8;
    selectionBadge.textContent=selection.size>1?selection.size+' selected':layerType(node);
    selectionBadge.style.left=Math.max(0,Math.min(innerWidth-90,box.left+26))+'px';
    selectionBadge.style.top=Math.max(0,box.top-21>=0?box.top-21:box.top)+'px';
  }
}
function select(id, scroll = false, mode = 'replace') {
  tools.hide();
  const node = nodeFor(id);
  if (mode === 'replace') selection.clear();
  if (mode === 'toggle' && node) {
    if (!selection.delete(id)) {
      // An ancestor and its descendant cannot both move in one operation.
      for (const other of selection) {
        const element=nodeFor(other);
        if (element?.contains(node) || node.contains(element)) selection.delete(other);
      }
      selection.add(id);
    }
  } else if (node) selection.add(id);
  for (const other of selection) if (!nodeFor(other)) selection.delete(other);
  state.selected=selection.has(id)?id:[...selection].at(-1)??null;
  for (const item of canvasDoc?.querySelectorAll('.editor-selected')??[]) item.classList.remove('editor-selected');
  if (!state.preview) {
    for (const other of selection) nodeFor(other)?.classList.add('editor-selected');
    if (scroll && node) node.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  positionHandle();
  showProperties();
  const focused = document.activeElement?.dataset.select;
  showTree();
  if (focused && focused === state.selected) document.querySelector('[data-select="' + CSS.escape(focused) + '"]')?.focus({preventScroll:true});
}
function declared(node) {
  if (node.dataset.component.startsWith('new-')) return node.dataset.originalText;
  return baseline.get(node.dataset.component)?.text ?? node.textContent;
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
  const fonts=new Set();
  for(const patch of Object.values(state.doc.changes)){
    for(const style of Object.values(patch.styles??{}))if(isFont(style.fontFamily))fonts.add(style.fontFamily);
    if(!composer)for(const line of patch.prose??[])for(const run of line.runs)if(isFont(run.fontFamily))fonts.add(run.fontFamily);
  }

  const faces=[...fonts].map(path=>'@font-face{font-family:'+fontAlias(path)+';src:url("'+mediaUrl(path)+'") format("woff2");font-weight:100 900;font-display:swap}');
  return faces.join('')+Object.entries(media).map(([view, condition]) => {
    const rules = Object.entries(state.doc.changes).map(([id, patch]) => {
      const styles=patch.styles?.[view]??{};
      const values=Object.entries(styles).map(([name,raw])=>{
        if(!supportedStyles.has(name))return '';
        if(name==='hidden')return raw?'display:none!important':'display:revert-layer!important';
        if(name==='columns')return Number.isInteger(raw)&&raw>=1&&raw<=8?'display:grid!important;grid-template-columns:repeat('+raw+',minmax(0,1fr))!important':'';
        if(!/^[-#\/.% \w]+$/.test(String(raw)))return '';
        if(name==='fontFamily'&&typeof raw==='string'&&isFont(raw))return 'font-family:'+fontAlias(raw)+',sans-serif!important';
        if(name==='width')return 'width:'+raw+'!important;max-width:100%';
        return cssName(name)+':'+raw+'!important';
      });
      // The redesign uses specific selectors and !important for responsive defaults.
      // Give editor overrides enough specificity to win, including nested text.
      const selector='#main_MF [data-component="'+CSS.escape(id)+'"]:not(#main_MF):not(#main_MF)';
      const width=styles.width;
      if(!values.some(Boolean))return '';
      const direct=selector+'{'+values.join(';')+'}';
      const textValues=Object.entries(styles).filter(([name])=>textStyleNames.has(name)).map(([name,raw])=>{
        if(!supportedStyles.has(name)||!/^[-#\/.% \w]+$/.test(String(raw)))return '';
        if(name==='fontFamily'&&typeof raw==='string'&&isFont(raw))return 'font-family:'+fontAlias(raw)+',sans-serif!important';
        return cssName(name)+':'+raw+'!important';
      }).filter(Boolean);
      const descendants=textValues.length?selector+' :is(h1,h2,h3,h4,h5,h6,p,span,a,li){'+textValues.join(';')+'}':'';
      return direct+descendants+(expandedTextAt(patch.styles,view)&&width!==undefined?textWidthRules(selector,width):'');
    }).join('\n');
    return condition ? '@media ' + condition + '{' + rules + '}' : rules;
  }).join('\n');
}
const importKey=({source,component,count})=>source+'|'+component+'|'+count;
function importNode(section){
  const key=importKey(section.imported);
  const fragment=importSources.get(key);
  if(!fragment){
    importSources.set(key,{pending:true});
    request('section-source?'+new URLSearchParams(section.imported)).then(result=>{
      importSources.set(key,result);
      updateCanvas();
    }).catch(error=>{
      importSources.set(key,{error:true});
      setStatus(error.message,true);
    });
    return null;
  }
  if(!fragment.html)return null;
  const token='00000000-0000-4000-8000-000000000000';
  const instance=section.id.slice(4);
  const template=canvasDoc.createElement('template');
  template.innerHTML=fragment.html.replaceAll(token,instance);
  const panel=template.content.firstElementChild;
  const components=orderedSectionComponents([panel,...panel.querySelectorAll('[data-component]')],node=>node.hasAttribute(layoutMarker));
  // Old copies predate the optional layout components; keep their original numbering.
  for(const node of components.slice(section.imported.count))if(node.hasAttribute(layoutMarker))node.removeAttribute('data-component');
  for(const node of [panel,...panel.querySelectorAll('[data-component]')]){
    node.dataset.originalText=node.textContent;
    const src=node.getAttribute('src');
    const media=src?.match(/\/(media|uploads)\/[a-z0-9_~.-]+$/i)?.[0];
    if(media)node.dataset.mediaSource=media;
  }
  return {panel,css:fragment.css.replaceAll(token,instance)};
}
function placeSections(main,nodes,anchor=null){
  for(let i=nodes.length-1;i>=0;i--){
    const node=nodes[i];
    if(node.nextElementSibling!==anchor||node.parentElement!==main)main.insertBefore(node,anchor);
    anchor=node;
  }
}
function managedSectionIds(section){
  return section.imported?Array.from({length:section.imported.count},(_,index)=>index?section.id+'-i'+index:section.id):
    [section.id,...section.blocks.map(block=>block.id),...(section.groups??[]).map(group=>group.id)];
}
function sectionSignature(section){
  return toJson([section,state.pageSettings.slug,managedSectionIds(section).map(id=>state.doc.changes[id])]);
}
function newElements(main,share) {
  const imports=[],panels=[],retained=new Set();
  const existing=new Map([...main.querySelectorAll(':scope > [data-page-section^="new-"]')].map(node=>[node.dataset.pageSection,node]));
  for (const section of state.doc.sections) {
    const prior=existing.get(section.id);
    existing.delete(section.id);
    const signature=sectionSignature(section);
    const source=section.imported?importSources.get(importKey(section.imported)):null;
    const cached=prior&&renderedSections.get(prior);
    if(cached?.signature===signature&&cached.source===source){
      panels.push(prior);retained.add(prior);if(cached.css)imports.push(cached.css);continue;
    }
    let rendered;
    if(section.imported)rendered=importNode(section);
    else rendered={panel:buildSection(section),css:''};
    if(!rendered){prior?.remove();continue;}
    const {panel,css}=rendered;
    if(prior)prior.replaceWith(panel);else main.insertBefore(panel,share);
    renderedSections.set(panel,{signature,source,css});
    panels.push(panel);if(css)imports.push(css);
  }
  for(const node of existing.values())node.remove();
  if(!state.doc.order.length&&!arrangedSections)placeSections(main,panels,share);
  return {css:imports.join('\n'),retained};
}
function buildSection(section){
  const make = (tag, text = '') => {
    const node = canvasDoc.createElement(tag); node.textContent = text; return node;
  };
  const panel = make('section');
  Object.assign(panel.dataset, {component:section.id,pageSection:section.id,originalText:section.title});
  panel.className = 'site-user-section';
  const structuredHeading=!composer&&state.doc.changes[section.id]?.prose;
  if(structuredHeading){
    const heading=make('div');
    heading.className='article-prose';
    heading.innerHTML=proseMarkup(structuredHeading);
    panel.dataset.structuredHeading='';
    panel.append(heading);
  }else panel.append(make('h2',section.title));
  for (const block of section.blocks) {
    const tag=block.type==='list'?(block.ordered?'ol':'ul'):
      {paragraph:'p',heading:'h3',link:'a',button:'a',image:'img',video:'video',divider:'hr',spacer:'div',gallery:'div'}[block.type];
    let node;
    const structured=!composer&&state.doc.changes[block.id]?.prose;
    if(structured){
      node=make('div');
      node.className='article-prose';
      node.innerHTML=proseMarkup(structured);
    }else if(['gallery','popup','form','newsletter'].includes(block.type)){
      const template=make('template');
      template.innerHTML=blockMarkup(block,{asset:mediaUrl,route:state.pageSettings.slug,preview:true,image:(src,alt,ratio)=>{
        const photo=make('img');
        photo.src=mediaUrl(src);photo.alt=alt;photo.loading='lazy';photo.style.aspectRatio=ratio;
        return photo.outerHTML;
      }});
      node=template.content.firstElementChild;
      if(block.type==='gallery')node.dataset.galleryBlock='';
      if(block.type==='gallery'&&!block.images.length){node.textContent='Add photos in Properties.';node.dataset.editorOnly='';}
    }else if(tag)node=make(tag,block.text);
    else continue;
    Object.assign(node.dataset, {component:block.id,originalText:block.text ?? ''});
    if (safeLink(block.href)) node.setAttribute('href', block.href);
    if(block.type==='button')node.className='button site-action';
    if(block.type==='spacer'){node.dataset.spacer='';node.style.height='24px';node.setAttribute('aria-hidden','true');}
    if(block.type==='list')node.append(...block.items.map(text=>make('li',text)));
    if(block.src){
      node.src=mediaUrl(block.src);node.dataset.mediaSource=block.src;
      if(block.type==='video'){node.controls=true;node.preload='metadata';node.setAttribute('playsinline','');node.setAttribute('aria-label',block.alt||'Video');}
      else node.alt=block.alt;
    }
    panel.append(node);
  }
  for (const group of section.groups ?? []) {
    const members=group.members.map(id=>panel.querySelector('[data-component="'+CSS.escape(id)+'"]'));
    const box=make('div');
    Object.assign(box.dataset,{component:group.id,layerGroup:''});
    members[0].before(box);
    box.append(...members);
  }
  return panel;
}
function teamSlides(carousel) {
  return [...(carousel?.querySelectorAll('.team-page')??[])];
}
function activeTeamSlide(carousel) {
  return Math.max(0,teamSlides(carousel).findIndex(slide=>slide.dataset.active==='true'));
}
function showTeamSlide(carousel, destination) {
  const slides=teamSlides(carousel);
  if(!slides.length)return;
  const current=(destination+slides.length)%slides.length;
  slides.forEach((slide,index)=>{
    slide.dataset.active=String(index===current);
    slide.setAttribute('aria-hidden',String(index!==current));
  });
  const counter=carousel.querySelector('[data-counter]');
  if(counter)counter.textContent=(current+1)+' / '+slides.length;
}
function updateTeamCanvas(main) {
  if(state.path!==teamPageId)return;
  const roster=state.doc.teamMembers??state.originalTeam;
  const teamKey=toJson([roster,state.doc.teamLabels]);
  for(const slot of main.querySelectorAll('[data-site-slot="team"]')){
    if(renderedTeams.get(slot)===teamKey||!state.doc.teamMembers&&!state.doc.teamLabels&&!renderedTeams.has(slot))continue;
    const previous=slot.querySelector('.team-carousel');
    const instance=slot.closest('[data-import-instance]')?.dataset.importInstance;
    const track=previous?.querySelector('.team-pages')?.id??(instance?instance+'-team-pages':'team-pages');
    const slide=activeTeamSlide(previous);
    slot.innerHTML=teamMarkup(roster,(src,alt)=>{
      const img=canvasDoc.createElement('img');
      img.src=mediaUrl(src);img.alt=alt;img.loading='lazy';img.decoding='async';
      return img.outerHTML;
    },track,state.doc.teamLabels);
    const carousel=slot.querySelector('.team-carousel');
    showTeamSlide(carousel,Math.min(slide,teamSlides(carousel).length-1));
    renderedTeams.set(slot,teamKey);
  }
}
function canvasDialogVisible(dialog){
  if(dialog.closest('[hidden]'))return false;
  for(let parent=dialog.parentElement;parent;parent=parent.parentElement){
    if(dialog.ownerDocument.defaultView.getComputedStyle(parent).display==='none')return false;
  }
  return true;
}
function articleDate(value){
  return new Date(value+'T00:00:00Z').toLocaleDateString('en-US',{dateStyle:'long',timeZone:'UTC'});
}
function syncArticleTags(container,tags){
  const existing=container.querySelector(':scope > .managed-tags');
  if(!tags.length){existing?.remove();return;}
  const list=existing??canvasDoc.createElement('ul');
  list.className='managed-tags';list.setAttribute('aria-label','Article tags');
  if(list.children.length!==tags.length||tags.some((tag,index)=>tag!==list.children[index].textContent)){
    list.replaceChildren(...tags.map(text=>{
      const li=canvasDoc.createElement('li');li.textContent=text;return li;
    }));
  }
  return list;
}
function syncImportedArticleIntro(main,article){
  const original=state.pageSettings.article;
  const author=main.querySelector('[data-hook="post-metadata-author"]');
  if(author){
    author.dataset.editorOriginalText??=author.textContent;
    const name=article.author===original.author?author.dataset.editorOriginalText:article.author;
    if(author.textContent!==name)author.textContent=name;
  }
  const date=main.querySelector('[data-hook="post-metadata-date"]');
  if(date){
    date.dataset.editorOriginalText??=date.textContent;
    date.dataset.editorOriginalDate??=date.getAttribute('datetime')??'';
    const changed=article.date!==original.date;
    const label=changed?articleDate(article.date):date.dataset.editorOriginalText;
    if(date.textContent!==label)date.textContent=label;
    const value=changed?article.date:date.dataset.editorOriginalDate;
    if(value&&date.getAttribute('datetime')!==value)date.setAttribute('datetime',value);
    else if(!value)date.removeAttribute('datetime');
  }
  const heading=main.querySelector('h1')?.parentElement,container=heading?.parentElement;
  if(!container||!main.contains(container))return;
  const tags=syncArticleTags(container,article.tags);
  if(tags&&!tags.isConnected)heading.after(tags);
}
function syncArticleIntro(main){
  const intro=main.querySelector('.managed-intro'),fields=state.doc.page??state.pageSettings;
  const article=fields.article;
  if(!article)return;
  if(!intro){syncImportedArticleIntro(main,article);return;}
  const byline=intro.querySelector('.managed-byline'),time=byline?.querySelector('time');
  if(time){
    if(byline.firstChild.nodeType===3)byline.firstChild.data=article.author+' · ';
    if(article.date&&time.dateTime!==article.date){
      time.dateTime=article.date;
      time.textContent=articleDate(article.date);
    }
  }
  const tags=syncArticleTags(intro,article.tags);
  if(tags&&!tags.isConnected)intro.append(tags);
  const summary=intro.querySelector('p:not(.managed-byline)')??canvasDoc.createElement('p');
  summary.textContent=article.summary;
  if(article.summary&&!summary.isConnected)intro.insertBefore(summary,tags??null);
  summary.hidden=!article.summary;
}
function updateCanvas(caret) {
  const main = canvasDoc?.querySelector('main');
  if (!main || !state.doc || !baseline) return;
  if(composer&&!caret)caret=composer.selection;
  composer?.unmount();
  const openDialogs=[...main.querySelectorAll('dialog[open][id]')].map(dialog=>({id:dialog.id,modal:dialog.matches(':modal')}));
  if(composer){
    const actions=main.querySelector('.tmc-share');
    if(actions&&actions.parentElement!==main)main.append(actions);
  }
  const share=main.querySelector(':scope > .tmc-share');
  const {css:imports,retained}=newElements(main,share);
  const managedHeading=main.querySelector('[data-page-name]');
  if(managedHeading&&state.doc.page&&managedHeading.textContent!==state.doc.page.title)managedHeading.textContent=state.doc.page.title;
  main.classList.toggle('site-flow', main.hasAttribute('data-site-flow') || main.classList.contains('managed-content') || Boolean(state.doc.order.length || state.doc.sections.length));
  if (state.doc.order.length || arrangedSections) {
    const ids = sectionOrder(state.doc.order,[...baselineSections,...state.doc.sections.map(section=>section.id)]);
    const anchor = share ?? (!state.doc.order.length ? main.querySelector(':scope > .blog-archive') : null);
    const nodes=ids.map(nodeFor).filter(node=>node?.parentElement===main&&node.dataset.pageSection);
    placeSections(main,nodes,anchor);
    arrangedSections = Boolean(state.doc.order.length);
  }
  for (const node of main.querySelectorAll('[data-component]')) {
    if(retained.has(node.closest('[data-page-section]')))continue;
    const previous = baseline.get(node.dataset.component);
    const patch = state.doc.changes[node.dataset.component] || {};
    const motion=patch.motion;
    if(motion){
      Object.assign(node.dataset,{motion:motion.animation,motionTrigger:motion.trigger,hoverEffect:motion.hover,
        duration:motion.duration,delay:motion.delay});
      node.style.setProperty('--motion-duration',motion.duration+'ms');
    }else if(!node.hasAttribute('data-wix-motion')){
      for(const attribute of ['motion','motionTrigger','hoverEffect','duration','delay','motionReady'])delete node.dataset[attribute];
      node.style.removeProperty('--motion-duration');
    }
    node.hidden = Boolean(patch.removed);
    if (editable(node)) {
      if(node.matches('p'))node.toggleAttribute('data-multiline-text',!patch.richText&&Boolean(patch.text?.includes('\n')));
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
  if(composer){
    syncArticleIntro(main);
    for(const section of state.doc.sections){
      if(section.imported)continue;
      const heading=nodeFor(section.id)?.querySelector(':scope > h2'),patch=state.doc.changes[section.id];
      if(!heading)continue;
      if(patch?.prose||heading.textContent.trim())heading.dataset.articleSectionHeading=section.id;
      heading.hidden=!heading.hasAttribute('data-article-section-heading');
    }
  }
  updateTeamCanvas(main);
  canvasDoc.dispatchEvent(new Event('tmc:canvas-update'));
  const css = imports+'\n'+appearanceRules()+(!state.preview?'\n.editor-drop{outline:3px solid #2457c5!important;outline-offset:-2px;background-color:#2457c51c!important}.editor-copy-target{cursor:text!important}.editor-option-menu{position:fixed;z-index:10003;max-height:220px;overflow:auto;background:white;border:1px solid #777;box-shadow:0 4px 14px #0003}.editor-option-menu button{width:100%;text-align:left;display:block;padding:8px;background:white;border:0;border-bottom:1px solid #ddd;cursor:text;color:#222}.editor-option-menu button:hover{background:#e8effd}.editor-inline-text{cursor:text!important;min-width:1ch;display:inline;white-space:pre-wrap}.editor-rich-paragraph{cursor:text!important}.editor-article-text{display:block;width:100%;min-height:1.8em;box-sizing:border-box;font:inherit;color:inherit;line-height:inherit;text-align:inherit;background:transparent;border:0;outline:0;padding:0;resize:none;overflow:hidden;overflow-wrap:anywhere}.managed-content p[data-component^=new-]:empty{min-height:1.8em;cursor:text;outline:1px dashed #999;outline-offset:4px}.managed-content p[data-component^=new-]:empty::before{content:"Write your article here…";color:#777;pointer-events:none}':'');
  if(canvasStyle.textContent!==css)canvasStyle.textContent=css;
  const titlePatch=layerPatch(managedHeading);
  if(managedHeading&&titlePatch?.text===undefined&&!titlePatch?.richText){
    const title=(state.doc.page??state.pageSettings).title;
    if(managedHeading.textContent!==title)managedHeading.textContent=title;
  }
  refreshCanvasCopy();
  syncCanvasTitle(main);
  composer?.mount(main,caret);
  const add=main.querySelector(':scope > [data-article-add]');
  if(composer&&!state.preview&&!add){
    const insert=canvasDoc.createElement('button');
    insert.type='button';
    insert.dataset.articleAdd='';
    insert.textContent='+ Add content';
    main.insertBefore(insert,share);
  }else if((!composer||state.preview)&&add)add.remove();
  if(!state.preview)for(const {id,modal} of openDialogs){
    const dialog=canvasDoc.getElementById(id);
    if(!dialog)continue;
    if(!canvasDialogVisible(dialog)){dialog.close();continue;}
    if(!dialog.open||modal&&!dialog.matches(':modal')){
      if(dialog.open)dialog.close();
      dialog.showModal();
    }
  }
  showPageSettings();
  if ($('seo-title') !== document.activeElement) $('seo-title').value = state.doc.seo.title ?? '';
  if ($('seo-description') !== document.activeElement) $('seo-description').value = state.doc.seo.description ?? '';
  $('seo-indexable').checked = state.doc.seo.indexable !== false;
  if(state.selected&&!nodeFor(state.selected)&&state.doc.sections.some(item=>item.id===state.selected&&item.imported))return;
  select(state.selected,false,state.selected?'retain':'replace');
}
function sections() {
  return [...(canvasDoc?.querySelectorAll('main > [data-page-section]:not([hidden]),.article-document > [data-page-section],.article-document > .article-embed > [data-page-section]') ?? [])];
}
// Only draggable entries exchange slots. Locked items and group members stay put.
function reorderSlots(current,ordered){
  const moving=new Set(ordered);
  if(moving.has(undefined)||moving.size!==ordered.length)return null;
  let index=0;
  const result=current.map(item=>moving.has(item)?ordered[index++]:item);
  return index===ordered.length&&result.some((item,i)=>item!==current[i])?result:null;
}
function showTree() {
  if(composer&&($('left-panel').hidden||$('tool-layers').hidden))return;
  const buttons = $('sections');
  buttons.replaceChildren();
  const query = $('layer-search').value.trim().toLowerCase();
  const visibleNodes = section => [...section.querySelectorAll('[data-component]:not([hidden])')].filter(node=>!node.closest('[hidden]'));
  const matches = node => (labelFor(node)+' '+layerType(node)).toLowerCase().includes(query);
  const glyphs = {Section:'▧',Group:'▦',Box:'□','Divider / Box':'─',Heading:'H',Quote:'❝',Button:'▭',Text:'T',Link:'↗',Image:'▣',Video:'▷',Divider:'─',Spacer:'↕',List:'≡',Gallery:'◫',Popup:'❐',Form:'▤'};
  function chooseLayer(node) {
    const id = node.dataset.component;
    const name = labelFor(node);
    const type = layerType(node);
    const chooser = button(name, event => select(id,true,selectMode(event)));
    chooser.className='layer-select';
    chooser.dataset.select=id;
    chooser.title=type+': '+name;
    chooser.setAttribute('aria-pressed',String(selection.has(id)));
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
  const sectionNodes=sections();
  for (const section of sectionNodes) {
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
  const section = nodeFor(state.selected)?.closest('[data-page-section]') || sectionNodes[0];
  $('component-label').textContent=query?'Matching elements':section?'Elements in '+labelFor(section):'Elements';
  const nodes=query?sectionNodes.flatMap(visibleNodes):section?visibleNodes(section):[];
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
    row.dataset.layerId=node.dataset.component;
    row.style.paddingInlineStart=query?'0':Math.min(depth,4)*10+'px';
    const id=node.dataset.component;
    const managedBlock=!query&&depth===0&&Boolean(findBlock(id))&&!isLocked(node);
    if(managedBlock){
      const grip=document.createElement('span');
      grip.className='layer-sort-handle';
      grip.textContent='⠿';
      grip.setAttribute('aria-hidden','true');
      row.dataset.blockId=id;
      row.append(grip);
    }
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
  layerSortable?.destroy();
  layerSortable=null;
  const activeSection=section&&state.doc?.sections.find(item=>item.id===section.dataset.pageSection&&!item.imported);
  if(!query&&activeSection&&layerBox.querySelector('[data-block-id]')){
    layerSortable=window.Sortable.create(layerBox,{
      handle:'.layer-sort-handle',
      draggable:'[data-block-id]',
      animation:140,
      onEnd:evt=>{
        if(evt.oldIndex===evt.newIndex)return;
        const byId=new Map(activeSection.blocks.map(block=>[block.id,block]));
        const ordered=[...layerBox.querySelectorAll('[data-block-id]')].map(el=>byId.get(el.dataset.blockId));
        const blocks=reorderSlots(activeSection.blocks,ordered);
        if(!blocks)return showTree();
        edit(()=>{activeSection.blocks=blocks;});
      }
    });
  }
}
function showProperties() {
  const node = nodeFor(state.selected);
  const patch = node ? state.doc.changes[state.selected] || {} : {};
  const locked = isLocked(node);
  const inspectionOnly = !node || locked || state.preview;
  $('team-open').hidden=inspectionOnly||state.path!==teamPageId||
    !node?.closest('[data-page-section]')?.querySelector('[data-site-slot="team"]');
  const multi=selection.size>1;
  $('individual-controls').hidden=multi;
  const name=node?labelFor(node).slice(0,100):'';
  $('selection').textContent=multi?selection.size+' selected':node?name:'Click to edit';
  $('selection-details').hidden=!node;
  const arranged=selectionNodes();
  const group=groupRecord(state.selected);
  const canSingleAlign=arranged.length===1&&selection.size===1&&!arranged[0].matches('main > section[data-page-section]');
  const canMultiAlign=multi&&arranged.length===selection.size;
  $('arrange-selection').hidden=state.preview||(!multi&&!group&&!canSingleAlign);
  $('group-selection').hidden=!multi;
  $('group-selection').disabled=!canGroup(arranged);
  $('ungroup-selection').hidden=multi||!group;
  $('ungroup-selection').disabled=inspectionOnly;
  $('alignment').hidden=!multi&&!canSingleAlign;
  for(const control of $('alignment').children){
    const isGap=control.dataset.align.startsWith('gap');
    control.disabled=isGap?(!canMultiAlign||arranged.length<3):(!canMultiAlign&&!canSingleAlign);
  }
  $('snap-field').hidden=!node||state.preview;
  $('extra-element-tools').hidden=inspectionOnly||multi;
  $('layer-actions').hidden=$('layer-name-field').hidden=!node||state.preview;
  $('layer-name').value=patch.layerName??'';
  $('layer-name').placeholder=name;
  $('layer-lock').textContent=patch.locked?'Unlock':'Lock';
  $('layer-lock').setAttribute('aria-pressed',String(Boolean(patch.locked)));
  $('layer-lock').disabled=locked&&!patch.locked;
  const hidden=Boolean(node&&hiddenInView(node));
  $('layer-visibility').textContent=hidden?'Show':'Hide';
  $('layer-visibility').setAttribute('aria-pressed',String(hidden));
  $('layer-visibility').disabled=inspectionOnly;
  const textEditable=Boolean(node&&editable(node));
  $('text-field').hidden = !textEditable;
  $('text-format').hidden=inspectionOnly||!textEditable||node.matches('a');
  $('url-field').hidden = !node?.matches('a');
  $('image-field').hidden=$('alt-field').hidden=!node?.matches('img,video');
  $('crop-open').hidden=inspectionOnly||multi||!node?.matches('img')||
    !/\.(?:jpe?g|png|webp|avif)$/i.test(patch.crop?.source??patch.src??node?.dataset.mediaSource??'');
  $('component-actions').hidden = !node;
  $('parent').disabled = !node?.parentElement.closest('[data-component]');
  $('delete').disabled = inspectionOnly;
  const imported=importedSection(node);
  const found=node&&findBlock(node.dataset.component);
  const managed=selectedManaged(found);
  $('duplicate').disabled=!node||multi||state.preview||(!managed&&!imported);
  $('copy').disabled=!node||multi||state.preview||(!managed&&!imported&&!importedBlock(node));
  $('cut').disabled=inspectionOnly||multi||!managed;
  $('style-copy').disabled=!node||state.preview||!Object.keys(patch.styles?.[state.view]??{}).length;
  $('style-paste').disabled=inspectionOnly||!styleClipboard;
  const pasteAllowed=canPaste(clipboard);
  $('paste').disabled=!pasteAllowed;
  $('paste-section').disabled=!clipboard?.section||!pasteAllowed;
  const section=node?.closest('.site-user-section[data-component^="new-"]');
  const destinations=found?(state.doc?.sections??[]).filter(item=>item!==found?.section&&item.blocks.length<50&&
    !item.imported).map(item=>({item,node:nodeFor(item.id)})).filter(({node})=>node&&!node.hidden&&!isLocked(node)):[];
  $('block-add').disabled=composer?locked||state.preview:!section||inspectionOnly;
  for(const tile of document.querySelectorAll('[data-add-block]'))tile.disabled=$('block-add').disabled;
  $('template-save').disabled=state.preview||multi||(!imported&&!state.doc?.sections.some(item=>item.id===state.selected));
  $('block-arrange').hidden=!found||inspectionOnly;
  showBlockContent(found&&!node?.matches('.article-prose')?found.section.blocks[found.index]:null,inspectionOnly);
  $('block-move-field').hidden=!found||inspectionOnly||!destinations.length||Boolean(parentGroup(found.section,state.selected));
  $('block-move').replaceChildren(option('Choose a section',''),...destinations.map(({item,node})=>option(labelFor(node),item.id)));
  $('styles-panel').hidden = !node || multi;
  for(const id of ['text','url','alt','image'])$(id).disabled=inspectionOnly;
  if (!node) return;
  if (document.activeElement !== $('text')) $('text').value = patch.text ?? (textEditable ? target(node).textContent : '');
  $('url').value = patch.href ?? node.getAttribute('href') ?? '';
   $('alt').value=patch.alt??node.getAttribute('alt')??node.getAttribute('aria-label')??'';
  assetOptions($('image'),node.matches('video')?'video':'image',patch.src??node.dataset.mediaSource??'','Current asset');
  const fields = $('styles');
  // Selection outlines temporarily change positioning in the canvas.
  const marked=[...canvasDoc.querySelectorAll('.editor-selected')];
  for(const item of marked)item.classList.remove('editor-selected');
  const rendered=new Map();
  try{
    const computedStyle=node.ownerDocument.defaultView.getComputedStyle(node);
    for(const [name] of styleFields)rendered.set(name,renderedStyle(name,computedStyle,node));
  }finally{
    for(const item of marked)item.classList.add('editor-selected');
  }
  fields.replaceChildren();
  const segmentedFields=new Set(['textAlign','fontStyle','textTransform','textDecoration','fontWeight']);
  const segmentedLabels={
    textAlign:{start:'Left',center:'Center',end:'Right'},
    fontStyle:{normal:'Normal',italic:'Italic'},
    textTransform:{none:'Aa',uppercase:'AA',lowercase:'aa',capitalize:'Tt'},
    textDecoration:{none:'None',underline:'U', 'line-through':'S'}
  };
  function makeField([name,title,control]){
    const label = document.createElement('label'); label.textContent = title;
    const input = document.createElement(Array.isArray(control) ? 'select' : 'input');
    const override=patch.styles?.[state.view]?.[name];
    let value=override??rendered.get(name);
    if (name === 'hidden' && typeof value === 'boolean') value = value ? 'hide' : 'show';
    value=String(value??'');
    const initial=value;
    const effective=rendered.get(name);
    input.title=override===undefined?'Current rendered value; changing it sets an override for this viewport.':'Override for this viewport. Rendered: '+effective;
    if (Array.isArray(control)) {
      input.append(option('Inherit',''), ...control.map((item,index) => option(name==='boxShadow'?shadowLabels[index]:item,item)));
      if(name==='fontFamily')input.append(...userFonts());
      if(value&&![...input.options].some(item=>item.value===value)){
        const current=option(value,value);
        current.disabled=!validStyleInput(name,value,control);
        input.append(current);
      }
    }
    else { input.placeholder = control; input.maxLength = Math.max(20,value.length); }
    input.disabled=inspectionOnly;
    if(['zIndex','opacity','lineHeight','order'].includes(name))input.inputMode=['zIndex','order'].includes(name)?'numeric':'decimal';
    input.value=value;
    input.addEventListener('change', () => {
      if(inspectionOnly)return;
      let value = input.value.trim();
      if(value===initial)return;
      if(value&&colorFields.has(name)){
        try{value=hexColor(value);}catch(error){input.value=initial;setStatus(error.message,true);return;}
      }
      if(value===initial||(!value&&override===undefined)){input.value=initial;return;}
      if(value&&!validStyleInput(name,value,control)){
        input.value=initial;setStatus('Enter a supported value for '+title.toLowerCase()+'.',true);return;
      }
      edit(() => {
        const styles = (getPatch().styles ??= {});
        const overrides = (styles[state.view] ??= {});
        if (!value) delete overrides[name];
        else if (name === 'hidden') overrides[name] = value === 'hide';
        else if (['lineHeight','opacity','columns','zIndex','order'].includes(name)) overrides[name] = Number(value);
        else overrides[name] = value;
        if(name==='width'){if(value&&resizeParent(node)!==node)overrides.expandText=true;else delete overrides.expandText;}
      });
    });
    if(segmentedFields.has(name)&&Array.isArray(control)){
      const wrap=document.createElement('div');
      wrap.className='segmented-field';
      const caption=document.createElement('span');
      caption.className='segmented-caption';
      caption.textContent=title;
      const group=document.createElement('div');
      group.className='segmented-buttons';
      group.setAttribute('role','group');
      group.setAttribute('aria-label',title);
      for(const choice of control){
        const text=segmentedLabels[name]?.[choice]??choice;
        const btn=button(text,()=>{
          if(inspectionOnly)return;
          const next=override===choice?'':choice;
          input.value=next;
          input.dispatchEvent(new Event('change'));
        });
        btn.disabled=inspectionOnly;
        btn.title=choice;
        btn.setAttribute('aria-pressed',String(value===choice));
        group.append(btn);
      }
      wrap.append(caption,group,input);
      input.hidden=true;
      return wrap;
    }
    if(colorFields.has(name)){
      const swatch=document.createElement('input');
      swatch.type='color';swatch.disabled=inspectionOnly;
      swatch.setAttribute('aria-label','Choose '+title.toLowerCase());
      const current=rendered.get(name);
      swatch.value=/^#[0-9a-f]{6}$/i.test(value)?value:/^#[0-9a-f]{6}$/i.test(current)?current:'#000000';
      if(!/^#[0-9a-f]{6}$/i.test(current))swatch.title='Current color: '+current;
      swatch.addEventListener('change',()=>{input.value=swatch.value;input.dispatchEvent(new Event('change'));});
      const picker=document.createElement('div');picker.className='style-control';
      label.append(input);picker.append(label,swatch);
      return picker;
    }else label.append(input);
    return label;
  }
  const isEmptyBox=node.matches('[data-testid="internal-container-root"]')&&!node.textContent.trim();
  const isTextNode=node.matches('a,h1,h2,h3,h4,h5,h6,p,blockquote,button');
  const isMediaNode=node.matches('img,video');
  const autoOpen=new Set(isTextNode?['Typography','Appearance']:isMediaNode?['Size','Appearance']:isEmptyBox?['Appearance','Size','Layout and spacing']:['Layout and spacing','Appearance']);
  for(const [title,keys] of styleGroups){
    if(title==='Typography'&&(isEmptyBox||!node.matches('a,h1,h2,h3,h4,h5,h6,p,blockquote,button,ol,ul,section,div:not([data-spacer],[data-gallery-block])')))continue;
    const keySet=keys.split(' ');
    const controls=styleFields.filter(([name])=>keySet.includes(name)&&(!['objectFit','objectPosition'].includes(name)||node.matches('img,video')));
    const group=document.createElement('details');
    group.open=groupState.has(title)?groupState.get(title):autoOpen.has(title);
    group.addEventListener('toggle',()=>groupState.set(title,group.open));
    const heading=document.createElement('summary');heading.textContent=title;
    const grid=document.createElement('div');grid.className='style-grid';grid.append(...controls.map(makeField));
    group.append(heading,grid);fields.append(group);
  }
  const reset = button('Reset this viewport', () => edit(() => { if (getPatch().styles) delete getPatch().styles[state.view]; }));
  reset.disabled=inspectionOnly||!Object.keys(patch.styles?.[state.view]??{}).length;
  reset.className = 'inline'; fields.append(reset);
}
function selectMode(event) {
  return event.shiftKey||event.ctrlKey||event.metaKey||$('select-multiple').checked?'toggle':'replace';
}
function selectionNodes() {
  return [...selection].map(nodeFor).filter(node=>node&&!node.hidden&&!isLocked(node));
}
const parentGroup=(section,id)=>section.groups?.find(group=>group.members.includes(id));
function groupRecord(id) {
  for (const section of state.doc?.sections??[]) {
    const group=section.groups?.find(item=>item.id===id);
    if(group)return {section,group};
  }
}
function canGroup(nodes) {
  const section=state.doc?.sections.find(item=>item.id===nodes[0]?.closest('[data-page-section]')?.dataset.component);
  if(!section||nodes.length<2||nodes.length!==selection.size||(section.groups?.length??0)>=24)return null;
  const parent=nodes[0].parentElement;
  if (!nodes.every(node=>node.parentElement===parent&&(findBlock(node.dataset.component)||groupRecord(node.dataset.component))))return null;
  const group=parentGroup(section,nodes[0].dataset.component);
  return group?.members.length===nodes.length?null:section;
}
$('group-selection').addEventListener('click',()=>{
  const nodes=selectionNodes(), section=canGroup(nodes);
  if(!section)return;
  const members=[...nodes[0].parentElement.children].filter(node=>nodes.includes(node)).map(node=>node.dataset.component);
  const id='new-'+crypto.randomUUID();
  edit(()=>{
    const groups=section.groups??=[];
    const parent=parentGroup(section,members[0]);
    groups.splice(parent?groups.indexOf(parent):groups.length,0,{id,members});
    if(parent)parent.members=parent.members.flatMap(member=>member===members[0]?[id]:members.includes(member)?[]:[member]);
    selection.clear();
    state.selected=id;
  });
});
$('ungroup-selection').addEventListener('click',()=>{
  const found=groupRecord(state.selected);
  if(!found||isLocked(nodeFor(state.selected)))return;
  const {section,group}=found;
  edit(()=>{
    const parent=parentGroup(section,group.id);
    if(parent)parent.members=parent.members.flatMap(id=>id===group.id?group.members:[id]);
    section.groups.splice(section.groups.indexOf(group),1);
    delete state.doc.changes[group.id];
    selection.clear();
    group.members.forEach(id=>selection.add(id));
    state.selected=group.members[0];
  });
});
function offset(node) {
  const value=canvasDoc.defaultView.getComputedStyle(node).translate;
  const [x=0,y=0]=value==='none'?[]:value.split(' ').map(parseFloat);
  return [x,blogPosts(node)?parseFloat(canvasDoc.defaultView.getComputedStyle(node).marginTop)||0:y];
}
const blogPosts=node=>node.matches('.category-header + .wix-presets-wrapper > .repeater');
const translation = (x,y) => [x,y].map(n=>Math.round(Math.max(-9999,Math.min(9999,n)))+'px').join(' ');
function setOffset(node,x,y) {
  const styles=(state.doc.changes[node.dataset.component]??={}).styles??={};
  const view=state.view;
  const order=['desktop','tablet','mobile'];
  let inherited='0px 0px';
  for (const viewport of order) {
    inherited=styles[viewport]?.translate??inherited;
    if(order.indexOf(viewport)>order.indexOf(view))(styles[viewport]??={}).translate??=inherited;
  }
  const style=styles[view]??={};
  if(blogPosts(node)){
    let margin='0px';
    for(const viewport of order){margin=styles[viewport]?.marginTop??margin;if(order.indexOf(viewport)>order.indexOf(view))(styles[viewport]??={}).marginTop??=margin;}
    style.marginTop=Math.max(0,Math.min(9999,Math.round(y)))+'px';
    style.translate=translation(x,0);
  }else style.translate=translation(x,y);
}
function alignSelection(command){
  if(!command)return;
  const horizontal=['left','right','centerX','gapX'].includes(command);
  const [start,end,dimension]=horizontal?['left','right','width']:['top','bottom','height'];
  const items=selectionNodes().map(node=>({node,box:node.getBoundingClientRect(),offset:offset(node)}))
    .sort((a,b)=>a.box[start]-b.box[start]);
  if(!items.length||items.length!==selection.size)return;
  if(items.length===1){
    if(command.startsWith('gap'))return;
    const {node,box,offset:[x,y]}=items[0];
    if(node.matches('main > section[data-page-section]'))return;
    const target=resizeParent(node);
    let container=target.parentElement;
    const win=node.ownerDocument.defaultView;
    while(container&&win.getComputedStyle(container).display==='contents')container=container.parentElement;
    if(!container)return;
    const cs=win.getComputedStyle(container),rect=container.getBoundingClientRect();
    const first=horizontal?rect.left+(parseFloat(cs.borderLeftWidth)||0)+(parseFloat(cs.paddingLeft)||0):rect.top+(parseFloat(cs.borderTopWidth)||0)+(parseFloat(cs.paddingTop)||0);
    const last=horizontal?rect.right-(parseFloat(cs.borderRightWidth)||0)-(parseFloat(cs.paddingRight)||0):rect.bottom-(parseFloat(cs.borderBottomWidth)||0)-(parseFloat(cs.paddingBottom)||0);
    const goal=command.startsWith('center')?(first+last-box[dimension])/2:command===start?first:last-box[dimension];
    const delta=goal-box[start];
    edit(()=>setOffset(node,horizontal?x+delta:x,horizontal?y:y+delta));
    return;
  }
  const first=items[0].box[start], last=Math.max(...items.map(item=>item.box[end]));
  let position=first;
  const gap=(last-first-items.reduce((total,{box})=>total+box[dimension],0))/(items.length-1);
  edit(()=>{
    for(const {node,box,offset:[x,y]} of items){
      const goal=command.startsWith('gap')?position:command.startsWith('center')?(first+last-box[dimension])/2:
        command===start?first:last-box[dimension];
      const delta=goal-box[start];
      setOffset(node,horizontal?x+delta:x,horizontal?y:y+delta);
      position+=box[dimension]+gap;
    }
  });
}
$('alignment').addEventListener('click',event=>alignSelection(event.target.closest('button')?.dataset.align));
function resizeParent(node){
  const parent=node?.parentElement;
  return parent&&(parent.matches(textWidthWrapper)&&parent.children.length===1||parent.matches('.category-header-content'))?parent:node;
}
function resizeWidth(node,width){
  const target=resizeParent(node);
  let container=target.parentElement;
  const win=node.ownerDocument.defaultView;
  while(container&&win.getComputedStyle(container).display==='contents')container=container.parentElement;
  let available=win.innerWidth;
  if(container){
    const style=win.getComputedStyle(container);
    const pad=(parseFloat(style.paddingLeft)||0)+(parseFloat(style.paddingRight)||0);
    const targetStyle=win.getComputedStyle(target);
    const marginLeft=Math.max(0,parseFloat(targetStyle.marginLeft)||0);
    const marginRight=Math.max(0,parseFloat(targetStyle.marginRight)||0);
    const offset=Math.abs(marginLeft-marginRight)<=2?0:marginLeft;
    const contentWidth=container.clientWidth-pad;
    available=Math.max(24,contentWidth>0?contentWidth-offset:container.clientWidth||win.innerWidth);
  }
  available=Math.min(9999,Math.floor(available));
  return Math.max(24,Math.min(available,Math.round(width/8)*8))+'px';
}
function resize(node,width,height){
  if(width==null&&height==null)return;
  edit(()=>{
    const view=((getPatch().styles??={})[state.view]??={});
    if(width!=null){view.width=resizeWidth(node,width);if(resizeParent(node)!==node)view.expandText=true;}
    if(height!=null&&node.ownerDocument.defaultView.getComputedStyle(node).aspectRatio==='auto')view.height=Math.max(24,Math.min(2000,Math.round(height/8)*8))+'px';
  });
}
function bindCanvas() {
  tools.hide();
  activeTextEdit=null;copyEntries=[];copyByNode=new WeakMap();copyParents.clear();copyOptionMenu=null;
  canvasDoc = $('canvas').contentDocument;
  const doc = canvasDoc;
  const main = doc?.querySelector('main');
  doc.body.toggleAttribute('data-writing',Boolean(composer&&!state.preview));
  if(composer)articleFonts();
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
  widthHandle=doc.createElement('button');widthHandle.type='button';widthHandle.className='editor-resize-width';widthHandle.hidden=true;
  widthHandle.setAttribute('aria-label','Resize width');widthHandle.setAttribute('aria-describedby','canvas-resize-hint');
  heightHandle=doc.createElement('button');heightHandle.type='button';heightHandle.className='editor-resize-height';heightHandle.hidden=true;
  heightHandle.setAttribute('aria-label','Resize height');heightHandle.setAttribute('aria-describedby','canvas-resize-hint');
  selectionBadge=doc.createElement('div');selectionBadge.className='editor-selection-badge';selectionBadge.hidden=true;selectionBadge.setAttribute('aria-hidden','true');
  readoutBadge=doc.createElement('div');readoutBadge.className='editor-readout-badge';readoutBadge.hidden=true;readoutBadge.setAttribute('aria-hidden','true');
  const hint = doc.createElement('div'); hint.id='canvas-resize-hint'; hint.hidden=true; hint.textContent=$('resize-hint').textContent;
  moveHandle = doc.createElement('button');
  moveHandle.type = 'button'; moveHandle.className = 'editor-move'; moveHandle.hidden = true;
  moveHandle.textContent = '\u2725'; moveHandle.setAttribute('aria-label','Move selected component');
  doc.body.append(resizeHandle,widthHandle,heightHandle,moveHandle,selectionBadge,readoutBadge,hint);
  const handleStyle=doc.createElement('style');
  handleStyle.textContent='.editor-resize-height{position:fixed;z-index:100000;width:26px;height:10px;border:2px solid #fff;border-radius:5px;background:#5e4d8b;cursor:ns-resize;touch-action:none;padding:0}.editor-resize-height[hidden]{display:none!important}.editor-resize,.editor-resize-width,.editor-move{background:#5e4d8b!important}.editor-selected{outline:none!important}.editor-hovered:not(.editor-selected){outline:1px dashed #7b66b3!important;outline-offset:1px}.editor-selection-badge{position:fixed;z-index:100000;pointer-events:none;background:#5e4d8b;color:#fff;font:600 10px/1 system-ui,sans-serif;padding:4px 7px;border-radius:4px 4px 0 0;letter-spacing:.02em;box-shadow:0 1px 4px #0003}.editor-readout-badge{position:fixed;z-index:100006;pointer-events:none;background:#1e182e;color:#fff;font:600 11px/1 system-ui,sans-serif;padding:4px 8px;border-radius:4px;box-shadow:0 2px 8px #0005;white-space:nowrap}';
  doc.head.append(handleStyle);
  const showReadout=(text,x,y)=>{
    readoutBadge.textContent=text;
    readoutBadge.hidden=false;
    readoutBadge.style.left=Math.max(6,Math.min(doc.defaultView.innerWidth-96,x+12))+'px';
    readoutBadge.style.top=Math.max(6,Math.min(doc.defaultView.innerHeight-28,y+14))+'px';
  };
  const hideReadout=()=>{readoutBadge.hidden=true;};
  const guide=axis=>{
    const node=doc.createElement('div');
    node.setAttribute('aria-hidden','true');
    node.style.cssText='display:none;position:fixed;pointer-events:none;z-index:10001;background:#6849ed;'+
      (axis==='x'?'top:0;bottom:0;width:1px':'left:0;right:0;height:1px');
    doc.body.append(node);return node;
  };
  const guides=[guide('x'),guide('y')];
  const startDragMove=(event,captureTarget,threshold=0)=>{
    if(event.button!==0) return;
    const nodes=selectionNodes();
    if(!nodes.length||nodes.length!==selection.size)return;
    const anchors=box=>[[box.left,(box.left+box.right)/2,box.right],[box.top,(box.top+box.bottom)/2,box.bottom]];
    const origin=anchors(nodeFor(state.selected).getBoundingClientRect());
    const candidates=[nodeFor(state.selected).parentElement,...nodeFor(state.selected).parentElement.children]
      .filter(node=>!nodes.includes(node)&&!node.hidden&&node.getBoundingClientRect().width)
      .map(node=>anchors(node.getBoundingClientRect()));
    const layers=nodes.map(node=>({node,offset:offset(node),value:node.style.getPropertyValue('translate'),
      priority:node.style.getPropertyPriority('translate'),margin:node.style.getPropertyValue('margin-top'),marginPriority:node.style.getPropertyPriority('margin-top')}));
    const start=[event.clientX,event.clientY];
    let started=threshold===0;
    const point=e=>[e.clientX-start[0],e.clientY-start[1]].map((delta,axis)=>{
      let snap;
      if($('snap').checked&&!e.altKey)for(const candidate of candidates.flatMap(item=>item[axis])) {
        for(const anchor of origin[axis]) {
          const distance=candidate-anchor-delta;
          if(Math.abs(distance)<=6&&(!snap||Math.abs(distance)<Math.abs(snap.distance)))snap={candidate,distance};
        }
      }
      const line=guides[axis];
      line.style.display=snap?'block':'none';
      if(snap)line.style[axis?'top':'left']=snap.candidate+'px';
      return delta+(snap?.distance??0);
    });
    if(started){event.preventDefault();event.stopPropagation();captureTarget.setPointerCapture(event.pointerId);}
    const move=e=>{
      if(!started){
        if(Math.hypot(e.clientX-start[0],e.clientY-start[1])<threshold)return;
        started=true;
        try{captureTarget.setPointerCapture(event.pointerId);}catch{}
      }
      const [dx,dy]=point(e);
      for(const {node,offset:[x,y]} of layers){
        node.style.setProperty('translate',translation(x+dx,blogPosts(node)?0:y+dy),'important');
        if(blogPosts(node))node.style.setProperty('margin-top',Math.max(0,y+dy)+'px','important');
      }
      showReadout('Δ '+Math.round(dx)+', '+Math.round(dy)+' px',e.clientX,e.clientY);
      positionHandle();
    };
    const cleanup=()=>{
      captureTarget.removeEventListener('pointermove',move);captureTarget.removeEventListener('pointerup',done);
      captureTarget.removeEventListener('pointercancel',cleanup);captureTarget.removeEventListener('lostpointercapture',cleanup);
      doc.removeEventListener('keydown',escape,true);
      for(const {node,value,priority,margin,marginPriority} of layers){node.style.setProperty('translate',value,priority);if(blogPosts(node))node.style.setProperty('margin-top',margin,marginPriority);}
      for(const line of guides)line.style.display='none';
      hideReadout();
      positionHandle();
    };
    const done=e=>{
      const didDrag=started;
      const [dx,dy]=didDrag?point(e):[0,0];
      cleanup();
      if(didDrag&&(e.clientX!==start[0]||e.clientY!==start[1])){
        // Suppress the trailing click after dragging an element directly.
        if(threshold>0)doc.addEventListener('click',ev=>{ev.preventDefault();ev.stopImmediatePropagation();},{capture:true,once:true});
        edit(()=>{
          for(const {node,offset:[x,y]} of layers)setOffset(node,x+dx,y+dy);
        });
      }
    };
    const escape=e=>{if(e.key==='Escape'){e.stopPropagation();cleanup();}};
    captureTarget.addEventListener('pointermove',move);captureTarget.addEventListener('pointerup',done);
    captureTarget.addEventListener('pointercancel',cleanup);captureTarget.addEventListener('lostpointercapture',cleanup);
    doc.addEventListener('keydown',escape,true);
  };
  moveHandle.addEventListener('pointerdown',event=>startDragMove(event,moveHandle,0));
  // Allow dragging any already-selected element directly on the canvas (Wix-style).
  doc.addEventListener('pointerdown',event=>{
    if(state.preview||event.button!==0||activeTextEdit||event.target.isContentEditable)return;
    if(event.target===resizeHandle||event.target===widthHandle||event.target===heightHandle||event.target===moveHandle)return;
    if(event.target.closest('select,input,textarea,.editor-option-menu'))return;
    const node=event.target.closest('[data-component]');
    if(!node||!selection.has(node.dataset.component)||isLocked(node))return;
    if(node.matches('p,h1,h2,h3,h4,h5,h6,li')||node.classList.contains('editor-copy-target'))return;
    if(node.matches('main > section[data-page-section]'))return;
    startDragMove(event,node,5);
  });
  moveHandle.addEventListener('keydown',event=>{
    const direction={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    const nodes=selectionNodes();if(!direction||nodes.length!==selection.size)return;
    event.preventDefault();event.stopPropagation();
    const step=event.shiftKey?25:10;
    edit(()=>{
      for(const node of nodes){
        const [x,y]=offset(node);
        setOffset(node,x+direction[0]*step,y+direction[1]*step);
      }
    });
  });
  for(const handle of [resizeHandle,widthHandle,heightHandle]){
  const widthOnly=handle===widthHandle;
  const heightOnly=handle===heightHandle;
  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.stopPropagation(); event.preventDefault();
    const node = nodeFor(state.selected);
    if (!node) return;
    const box = node.getBoundingClientRect();
    const start = [event.clientX,event.clientY];
    const dimensions = (x,y) => [box.width+x-start[0],box.height+y-start[1]];
    const parent=resizeParent(node);
    const inline=[...new Set([node,parent])].flatMap(n=>['width','height','max-width'].map(name=>[n,name,n.style.getPropertyValue(name),n.style.getPropertyPriority(name)]));
    let cancelled = false;
    handle.setPointerCapture(event.pointerId);
    const move = e => {
      const [width,height] = dimensions(e.clientX,e.clientY);
      for(const [element,name,value,priority] of inline)element.style.setProperty(name,value,priority);
      let shownW=Math.round(box.width),shownH=Math.round(box.height);
      if(!heightOnly&&e.clientX!==start[0]){
        const size=resizeWidth(node,width);
        shownW=parseInt(size,10);
        if(parent!==node){parent.style.setProperty('width',parent.matches('.category-header-content')?'100%':size,'important');parent.style.setProperty('max-width','100%','important');}
        node.style.setProperty('width',parent!==node&&parent.matches(textWidthWrapper)?'100%':size,'important');node.style.setProperty('max-width','100%','important');
      }
      if(!widthOnly&&e.clientY!==start[1]&&doc.defaultView.getComputedStyle(node).aspectRatio==='auto'){
        const nextH=Math.max(24,height);
        shownH=Math.round(nextH/8)*8;
        node.style.setProperty('height',nextH+'px','important');
      }
      showReadout(shownW+' × '+shownH+' px',e.clientX,e.clientY);
      positionHandle();
    };
    function cleanup() {
      handle.removeEventListener('pointermove',move);
      handle.removeEventListener('pointerup',complete);
      handle.removeEventListener('pointercancel',cancel);
      handle.removeEventListener('lostpointercapture',cancel);
      doc.removeEventListener('keydown',cancelKey,true);
      for(const [element,name,value,priority] of inline)element.style.setProperty(name,value,priority);
      hideReadout();
    }
    function complete(e){cleanup();if(cancelled)return;const [width,height]=dimensions(e.clientX,e.clientY);resize(node,!heightOnly&&e.clientX!==start[0]?width:null,!widthOnly&&e.clientY!==start[1]?height:null);}
    function cancel() { cancelled = true; cleanup(); positionHandle(); }
    function cancelKey(e) { if (e.key === 'Escape') { e.stopPropagation(); cancel(); } }
    handle.addEventListener('pointermove',move);
    handle.addEventListener('pointerup',complete);
    handle.addEventListener('pointercancel',cancel);
    handle.addEventListener('lostpointercapture',cancel);
    doc.addEventListener('keydown',cancelKey,true);
  });
  handle.addEventListener('keydown', event => {
    const direction = {ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    if (!direction||widthOnly&&!direction[0]||heightOnly&&!direction[1]) return;
    event.preventDefault(); event.stopPropagation();
    const node = nodeFor(state.selected);
    if (!node) return;
    const box = node.getBoundingClientRect(), step = event.shiftKey ? 25 : 10;
    resize(node,!heightOnly&&direction[0]?box.width+direction[0]*step:null,!widthOnly&&direction[1]?box.height+direction[1]*step:null);
  });
  }
  doc.addEventListener('scroll',positionHandle,true);
  doc.defaultView.addEventListener('resize',()=>{
    if(canvasDoc!==doc)return;
    composer?.reveal();
    if(!state.preview)for(const dialog of doc.querySelectorAll('dialog[open]')){
      if(!canvasDialogVisible(dialog))dialog.close();
    }
    positionHandle();
  });
  doc.addEventListener('pointerover',event => {
    if (state.preview) return;
    const node=event.target.isContentEditable?null:tools.target(event.target)??event.target.closest('[data-component]');
    if (hover !== node) { hover?.classList.remove('editor-hovered'); hover=node; hover?.classList.add('editor-hovered'); }
  });
  doc.addEventListener('mousedown',event=>{
    if(state.preview||event.button!==0)return;
    if(event.target.closest('.editor-option-menu'))return;
    if(event.target.isContentEditable){activeTextEdit?.();return;}
    if(event.target.matches('select')||activeTextEdit&&!activeTextEdit.control.contains(event.target))event.preventDefault();
  },true);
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
    if(compactWorkspace.matches&&!event.target.isContentEditable)closeWorkspacePanels();
    if(event.target.isContentEditable){if(event.target.closest('a[href]'))event.preventDefault();return;}
    if(event.target.closest('.editor-option-menu')||event.target===activeTextEdit?.control||event.target===resizeHandle||event.target===widthHandle||event.target===heightHandle||event.target===moveHandle)return;
    closeCopyOptions();
    if(activeTextEdit?.()){
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const element=event.target.isConnected?event.target:doc.elementFromPoint(event.clientX,event.clientY);
    if(!element)return;
    event.preventDefault();event.stopPropagation();
    if(composer&&element.closest('.managed-byline,.managed-tags,.managed-intro > p')){
      $('article-settings').click();return;
    }
    if(element.matches('[data-article-add]')){chooseTool('insert');return;}
    if(element.matches('select')&&!isLocked(element.closest('[data-component]'))){editSelectOptions(element);return;}
    const mode=selectMode(event), paragraph=element.closest('p[data-component]');
    if(!composer&&mode==='replace'&&paragraph&&!isLocked(paragraph)&&
      paragraph.matches('p[data-component^="new-"]')&&findBlock(paragraph.dataset.component)){
      startParagraphEdit(paragraph,event);return;
    }
    tools.hide();
    const copy=mode==='replace'&&!isLocked(element.closest('[data-component]'))?clickedCopy(event,element):null;
    if(copy&&!element.closest('[data-step],[data-slide-by]')){
      startCopyEdit(copy,copy.caretOffset);
      tools.link(element);
      return;
    }
    if(mode==='replace'&&!isLocked(element.closest('[data-component]'))&&tools.click(element,event))return;
    if(element.closest('dialog form[method=dialog] button')){element.closest('dialog')?.close();return;}
    const summary=element.closest('details > summary');
    if(summary&&!copy){summary.parentElement.open=!summary.parentElement.open;return;}
    const galleryStep=element.closest('[data-gallery] [data-step],[data-gallery] [data-slide-by]');
    if(galleryStep&&!galleryStep.closest('.team-carousel')){stepCanvasGallery(galleryStep);return;}
    const popup=element.closest('[data-popup-open]');
    if(popup){popup.closest('[data-popup-block]')?.querySelector('dialog')?.showModal();return;}
    const eventLink=element.closest('a[href^="#"]');
    const hash=eventLink?.getAttribute('href')?.slice(1);
    const eventDialog=hash&&doc.getElementById(hash);
    if(eventDialog?.matches('dialog')){eventDialog.showModal();return;}
    const teamStep=element.closest('[data-site-slot="team"] .team-carousel [data-step]');
    if(teamStep){
      event.preventDefault();
      event.stopPropagation();
      const carousel=teamStep.closest('.team-carousel');
      showTeamSlide(carousel,activeTeamSlide(carousel)+Number(teamStep.dataset.step));
      return;
    }
    if ((element === resizeHandle || element === widthHandle || element === heightHandle || element === moveHandle) || element.isContentEditable) return;
    event.preventDefault(); event.stopPropagation();
    const selected = element.closest('[data-component]');
    if (selected) {
      select(selected.dataset.component,false,mode);
      if(mode==='replace'&&!isLocked(selected))tools.selected(selected);
    }
    else if(element.closest('header,footer'))openSiteDesign(element.closest('footer')?'footer':'header');
    else select(null);

  },true);
  doc.addEventListener('contextmenu',event=>{
    if(state.preview||event.target.isContentEditable)return;
    const node=event.target.closest('[data-component]');
    if(!node)return;
    event.preventDefault();
    if(!selection.has(node.dataset.component))select(node.dataset.component);
    const frame=$('canvas').getBoundingClientRect();
    const scale=frame.width/$('canvas').offsetWidth;
    componentMenu(frame.left+event.clientX*scale,frame.top+event.clientY*scale);
  });
  doc.addEventListener('keydown',event=>{
    const carousel=event.target.closest?.('[data-site-slot="team"] .team-carousel');
    if(state.preview||!carousel||event.target.closest('input,textarea,[contenteditable]')||!['ArrowLeft','ArrowRight'].includes(event.key))return;
    event.preventDefault();
    showTeamSlide(carousel,activeTeamSlide(carousel)+(event.key==='ArrowRight'?1:-1));
  });
  doc.addEventListener('keydown',event=>{
    if(event.altKey&&event.key==='F10'&&!$('canvas-actions').hidden){
      event.preventDefault();
      $('canvas-actions').querySelector('button:not(:disabled)')?.focus();
    }
  },true);
  doc.addEventListener('keydown',saveShortcut,true);
  doc.addEventListener('keydown',keyboard);
  updateCanvas();
}
function saveShortcut(event){
  if(event.defaultPrevented||event.isComposing||event.altKey||event.shiftKey||
    !(event.ctrlKey||event.metaKey)||event.key.toLowerCase()!=='s')return;
  const dialog=document.activeElement?.closest('dialog[open]');
  if(dialog&&dialog!==mediaDialog&&dialog!==$('global-dialog'))return;
  event.preventDefault();
  event.stopPropagation();
  if(event.repeat||state.busy||!state.doc)return;
  // Inspector values are committed on change, which normally runs on blur.
  if(event.target.ownerDocument===document&&event.target.matches('input,textarea,select'))event.target.blur();
  if(mediaDialog.open){
    if(mediaDetailsChanged())$('media-save').click();
  }else $($('global-dialog').open?'global-save':'save').click();
}
function keyboard(event) {
  if(event.defaultPrevented||document.querySelector('dialog[open]'))return;
  if(workspaceMode()&&event.key==='Escape'&&!document.querySelector('dialog[open]')){
    const panelsOpen=!$('left-panel').hidden||!$('right-panel').hidden||$('more-tools').open;
    const formatOpen=$('article-more').getAttribute('aria-expanded')==='true';
    if(panelsOpen||formatOpen){
      closeWorkspacePanels();
      if(formatOpen)$('article-more').click();
      return;
    }
  }
  if(event.target.isContentEditable||event.target.closest?.('input,textarea,select'))return;
  if ((event.ctrlKey || event.metaKey) && !state.preview && state.doc) {
    const key=event.key.toLowerCase();
    if(key==='c'&&copySelection()){event.preventDefault();return;}
    if(key==='x'&&cutSelection()){event.preventDefault();return;}
    if(key==='v'&&pasteSelection()){event.preventDefault();return;}
    if(key==='d'&&!$('duplicate').disabled){event.preventDefault();duplicateSelection();return;}
  }
  const arrowDir={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
  const inEditorChrome=event.target.ownerDocument===document&&event.target.closest?.('header,aside,nav,#component-menu,#canvas-actions,#toast-region');
  if(arrowDir&&!inEditorChrome&&!state.preview&&!activeTextEdit&&state.selected){
    const nodes=selectionNodes();
    if(nodes.length&&nodes.length===selection.size&&!nodes.every(n=>n.matches('main > section[data-page-section]'))){
      event.preventDefault();
      const step=event.shiftKey?10:2;
      edit(()=>{
        for(const node of nodes){
          const [x,y]=offset(node);
          setOffset(node,x+arrowDir[0]*step,y+arrowDir[1]*step);
        }
      });
      return;
    }
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    if (event.shiftKey) travel(state.redo,state.history); else travel(state.history,state.redo);
  } else if (event.key==='Delete'&&removeSelection())event.preventDefault();
  else if (event.key === 'Escape') select(null);
}
function openFrame(){
  tools.hide();
  composer?.unmount();
  $('canvas').src=key(withPath('canvas')+'&base=true&interactive='+String(state.preview));
}
async function loadPage(path,{preserveEdits=false,editMode=false}={}) {
  const before = preserveEdits ? toJson(state.doc) : null;
  const draft = await request(withPath('draft',path));
  const article=Boolean((draft.document.page??draft.settings)?.article);
  const module=article?await import('./editor.js?article=writing'):null;
  if (preserveEdits && before !== toJson(state.doc)) {
    setStatus('Page not changed. New edits are unsaved.');
    return;
  }
  composer?.unmount();
  composer=module?.createComposer({state,select,locked:isLocked,hidden:hiddenInView,write:writeArticle,
    undo:()=>travel(state.history,state.redo),redo:()=>travel(state.redo,state.history),setStatus,fonts:userFonts});
  typing=null;
  articleLayout(article);
  selection.clear();
  Object.assign(state,{path,doc:draft.document,originalTeam:draft.originalTeam,pageSettings:draft.settings,version:draft.version,revision:draft.revision,pagePending:draft.pending,sharedPending:draft.sharedPending,selected:null,history:[],redo:[],saved:toJson(draft.document)});
  lastPublishedAt=null;
  state.hasPageFields=Boolean(draft.document.page);
  syncPageEntry(draft.settings);
  renderPageResults();
  const url=new URL(location.href);
  if(url.searchParams.get('page')!==path){
    if(path==='/')url.searchParams.delete('page');else url.searchParams.set('page',path);
    window.history.replaceState(window.history.state,'',url);
  }
  $('page').value=path;
  showPageSettings();
  change();
  if(editMode&&state.preview)setPreview(false);
  else openFrame();
  setStatus('Draft loaded');
}
function canonicalDraft(value){
  return JSON.stringify(value,(_key,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])):item);
}
async function saveDraft() {
  activeTextEdit?.();
  typing=null;
  const saved=toJson(state.doc), document=JSON.parse(saved), path=state.path, version=state.version;
  // Undoing the first metadata edit can remove the page object. The server
  // preserves omitted metadata, so explicitly send the original fields then.
  if(!document.page&&state.hasPageFields)document.page=originalPageFields();
  setStatus('Saving draft…');
  let result;
  try{result=await request('draft',{path,version,document});}
  catch(error){
    // A timeout can arrive after the server committed. Confirm that exact draft instead of overwriting another editor's changes.
    if(error.status&&error.status!==409&&error.status<500)throw error;
    const latest=await request(withPath('draft',path)).catch(()=>null);
    if(!latest||latest.version!==version+1||canonicalDraft(latest.document)!==canonicalDraft(document))throw error;
    result=latest;
  }
  state.version=result.version;
  state.pagePending=result.pending;
  if(state.path===teamPageId)for(const source of importSources.keys()){
    if(source.startsWith('our-team|'))importSources.delete(source);
  }
  state.saved=saved;
  state.hasPageFields=Boolean(document.page);
  if(document.page&&syncPageEntry(document.page))renderPageResults();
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
      state.revision=result.id; await reloadIndex();
      const draft=await request(withPath('draft'));
      state.pagePending=draft.pending;state.sharedPending=draft.sharedPending;
      setStatus('Published version restored'); await history();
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
document.addEventListener('pointerdown',()=>closeCopyOptions(),true);
for(const id of ['media-open','global-open'])$(id).addEventListener('click',()=>$('more-tools').open=false);
$('zoom').addEventListener('change',()=>{
  document.body.classList.toggle('fluid-article',Boolean(composer&&$('zoom').value==='fit'));
  zoomCanvas();
});
let resizeFrame=null;
const resizeStage = new ResizeObserver(()=>{
  if(resizeFrame)return;
  resizeFrame=requestAnimationFrame(()=>{resizeFrame=null;zoomCanvas();});
});
resizeStage.observe($('stage'));
resizeStage.observe($('canvas-holder'));
$('layer-search').addEventListener('input',showTree);
$('page-search').addEventListener('input',renderPageResults);
$('viewport').addEventListener('change',() => setupViewport($('viewport').value));
for(const pill of document.querySelectorAll('.viewport-pills button[data-viewport]')){
  pill.addEventListener('click',()=>setupViewport(pill.dataset.viewport));
}
if($('design-rail-open'))$('design-rail-open').addEventListener('click',()=>$('global-open').click());
if($('media-rail-open'))$('media-rail-open').addEventListener('click',()=>$('media-open').click());
for(const tile of document.querySelectorAll('[data-add-block]')){
  tile.addEventListener('click',()=>{
    const type=tile.dataset.addBlock;
    $('block-type').value=type;
    $('block-add').click();
  });
}
$('viewport-width').addEventListener('change',() => {
  const value=Number($('viewport-width').value);
  setupViewport(value <= 600 ? 'mobile' : value <= 1023 ? 'tablet' : 'desktop',value);
});
async function leavePage(){
  if(!state.dirty)return true;
  const choice=await confirmAction('Save before leaving?',
    'You have unsaved changes to “'+(state.doc.page??state.pageSettings).title+'”. Saving updates the draft only.',
    'Save and continue','Discard changes');
  if(choice==='alternate')return true;
  if(!choice)return false;
  await saveDraft();
  return !state.dirty;
}
function changePage(path) {
  if(state.busy){$('page').value=state.path;return;}
  if(activeTextEdit?.()){$('page').value=state.path;return;}
  return task(async () => {
    if(await leavePage())await loadPage(path,{preserveEdits:true});
  });
}
$('page').addEventListener('change',()=>changePage($('page').value));
$('undo').addEventListener('click',() => travel(state.history,state.redo));
$('redo').addEventListener('click',() => travel(state.redo,state.history));
async function finishInlineEdit(){
  const editing=activeTextEdit;
  if(!state.doc||(state.busy&&!editing?.pending))return false;
  if(!state.busy)editing?.();
  if(editing?.pending)await editing.pending;
  return !state.busy&&!activeTextEdit&&!(editing&&$('status').classList.contains('error'));
}
function setPreview(enabled){
  state.preview=enabled;
  if(workspaceMode())closeWorkspacePanels();
  document.body.classList.toggle('article-preview',Boolean(composer&&state.preview));
  $('article-tools').hidden=true;
  $('preview').setAttribute('aria-pressed',String(state.preview));
  $('preview').querySelector('span').textContent=state.preview?'Edit':'Preview';
  $('preview').setAttribute('aria-label',state.preview?'Edit page':'Preview');
  openFrame();
}
$('preview').addEventListener('click',async()=>{
  if(await finishInlineEdit())setPreview(!state.preview);
});
$('save').addEventListener('click',async()=>{
  if(!await finishInlineEdit())return;
  if(!state.dirty){
    if(!$('status').classList.contains('error'))setStatus('Draft up to date');
    return;
  }
  return task(saveDraft);
});
$('publish').addEventListener('click',async()=>{
  if(!await finishInlineEdit())return;
  return task(async()=>{
    const {title,slug,visibility}=state.doc.page??state.pageSettings;
    const removing=visibility==='trash'||visibility==='offline';
    const target='“'+title+'” ('+slug+')';
    const summary=removing?target+' will be removed from the website. Its draft will remain available.':
      target+(visibility==='unlisted'?' will be accessible by direct link.':' will be public.');
    let sharedVersion;
    if(composer){
      const proceed=await (removing?
        confirmAction('Remove article from the website?',summary,'Remove article'):
        confirmAction('Publish article?',summary+' Other drafts will stay unpublished.','Publish article'));
      if(!proceed)return;
    }else{
      const shared=await request('site-settings');
      state.sharedPending=shared.pending;
      if(shared.revision!==state.revision)throw Error('Content has changed. Reload before continuing.');
      if(shared.pending){
        const pageChanged=state.dirty||state.pagePending;
        const labels={faq:'FAQs',widgetCopy:'widget wording',socials:'social links',headerLayout:'header layout',
          footerLayout:'footer layout',featuredVideos:'featured videos',stickyHeader:'sticky header',
          headerDesktopPadding:'desktop header spacing',headerMobilePadding:'mobile header spacing'};
        const scope=shared.changedKeys?.map(key=>labels[key]??key).join(', ')||'site settings';
        const proceed=await confirmAction('Publish shared site settings?',
          (pageChanged?summary+' ':'')+'The following changes apply across the site — '+scope+'. Other drafts will stay unpublished.',
          pageChanged?(removing?'Remove page and publish shared':'Publish page and shared'):'Publish shared',
          pageChanged?(removing?'Remove page only':'Page only'):undefined);
        if(!proceed)return;
        if(proceed!=='alternate')sharedVersion=shared.version;
      }else if(!await confirmAction(removing?'Remove page from the website?':'Publish this page?',summary,removing?'Remove page':'Publish page'))return;
    }
    if(state.dirty)await saveDraft();
    if(state.dirty){setStatus('Save the newest changes before publishing.');return;}
    const result=await request('publish',{path:state.path,version:state.version,revision:state.revision,
      ...(sharedVersion===undefined?{}:{sharedVersion})});
    state.revision=result.id;state.pagePending=false;
    if(sharedVersion!==undefined)state.sharedPending=false;
    $('article-publish-dialog').close();
    const pagePublished=result.changed.includes(state.path),sharedPublished=result.changed.some(path=>path!==state.path);
    const pageMessage=(composer?'Article':'Page')+(removing?' removed from the website':' published');
    const message=pagePublished&&sharedPublished?pageMessage+' and shared settings published':
      sharedPublished?'Shared settings published':pagePublished?pageMessage:'No changes to publish';
    if(pagePublished||sharedPublished){
      const time=new Date().toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
      lastPublishedAt=time;
      flashPublishedButton();
      const liveUrl=removing?null:livePageHref();
      showToast('success',message,'Live on the connected site at '+time+'.',liveUrl?{href:liveUrl,label:'View live page ↗'}:null);
    }else{
      showToast('info','No changes to publish','Your live site already matches the saved draft.');
    }
    setStatus(message+(state.dirty?'. New changes are unsaved.':''));
  });
});
$('article-newsletter').addEventListener('click',()=>task(async()=>{
  if(state.dirty)await saveDraft();
  if(state.dirty){setStatus('Save the newest changes before preparing the campaign.',true);return;}
  location.assign('/website-management?article='+encodeURIComponent(state.path)+'#campaigns');
}));
$('discard').addEventListener('click',() => task(async () => {
  if(!await confirmAction('Discard draft?','This replaces the saved draft with the current published version.','Discard draft'))return;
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
      if(input==='image')delete patch.crop;
      if(input==='image'&&!$(input).value)delete patch.src;
      else patch[name]=$(input).value;
      if(name==='text')delete patch.richText;
    });
  });
}
function removeSelection() {
  const nodes=selectionNodes();
  if(state.preview||!nodes.length||nodes.length!==selection.size)return false;
  edit(() => {
    for (const node of nodes) (state.doc.changes[node.dataset.component]??={}).removed=true;
    state.selected=null;
  });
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
  if(!found||!destination||destination.imported||destination.blocks.length>=50||parentGroup(found.section,state.selected)||isLocked(node)||isLocked(nodeFor(destination.id)))return;
  edit(()=>destination.blocks.push(...found.section.blocks.splice(found.index,1)));
});
$('move-up').addEventListener('click',() => orderSection(-1));
$('move-down').addEventListener('click',() => orderSection(1));
$('section-add').addEventListener('click',() => {
  if(!state.doc||state.preview||state.doc.sections.length>=60)return;
  if(composer){
    let id;
    edit(()=>{id=state.selected=appendArticleBody(state.doc);});
    closeWorkspacePanels();select(id,true);composer.focus(id);
    return;
  }
  const id='new-' + crypto.randomUUID();
  edit(() => { state.doc.sections.push({id,title:'New section',blocks:[]}); state.selected=id; });
  select(id,true);
});
$('block-add').addEventListener('click',()=>{
  const type=$('block-type').value;
  if(['image','video'].includes(type))openMedia(null,type);else insertBlock(type);
});
function insertBlock(type){
  const target=nodeFor(state.selected);
  const sectionId=target?.closest('.site-user-section')?.dataset.component;
  const found=findBlock(state.selected);
  let section=found?.section??state.doc.sections.find(item=>item.id===sectionId);
  if(state.preview||isLocked(target)||!section&&!composer)return;
  const id='new-'+crypto.randomUUID();
  const asset=assetList.find(item=>!item.archived&&item.kind===type&&item.file===selectedAsset)??assetList.find(item=>!item.archived&&item.kind===type);
  if(['image','video'].includes(type)&&!asset){setStatus('Upload or select an asset in the media library first.',true);return;}
  const block=type==='list'?{id,type,ordered:false,items:['New item']}:
    type==='gallery'?{id,type,images:[]}:
    type==='popup'?{id,type,config:{title:'Announcement',text:'',button:'Read announcement',trigger:'click',threshold:5}}:
    type==='form'?{id,type,config:{title:'New form',destination:'inbox',consent:'',success:'Thank you. Your submission was received.',
      fields:[{id:'field-'+crypto.randomUUID(),type:'email',label:'Email address',required:true}]}}:
    ['divider','spacer','newsletter'].includes(type)?{id,type}:asset?{id,type,src:asset.path,alt:asset.alt}:
    ['link','button'].includes(type) ? {id,type,text:type==='button'?'New button':'New link',href:'/'} : {id,type,text:type==='heading'?'New heading':'New paragraph'};
  if(!composer){
    if(section.blocks.length>=50)return;
    edit(()=>{section.blocks.push(block);state.selected=id;});select(id,true);return;
  }
  const split=section&&composer.split(state.selected);
  if(section?section.blocks.length+(split?2:1)>50:state.doc.sections.length>=60){
    setStatus('Choose a section with room for another element.',true);return;
  }
  edit(()=>{
    if(!section){
      appendArticleBody(state.doc);
      section=state.doc.sections.at(-1);
      section.blocks.unshift(block);
    }else if(split){
      const next='new-'+crypto.randomUUID();
      const patch=getPatch();
      patch.prose=split.before;delete patch.richText;delete patch.text;
      state.doc.changes[next]=found?{prose:split.after,styles:structuredClone(patch.styles)}:{prose:split.after};
      section.blocks.splice((found?.index??-1)+1,0,block,{id:next,type:'paragraph',text:''});
    }else{
      const index=findBlock(state.selected)?.index;
      section.blocks.splice(index===undefined?section.blocks.length:index+1,0,block);
    }
    state.selected=id;
  });
  closeWorkspacePanels();
  select(id,true);
  if(['paragraph','heading','list'].includes(type))composer.focus(id);
  else if(!['divider','spacer'].includes(type))openWorkspaceSettings(true);
}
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
let sharedTemplates=[];
const templateValue=item=>item.id??item.value.id;
function showTemplates(){
  const current=$('template').value;
  $('saved-templates').replaceChildren(...sharedTemplates.map(item=>option(item.value.title,item.id)));
  $('legacy-templates').replaceChildren(...savedTemplates().map(item=>option(item.value.title,item.value.id)));
  if([...$('template').options].some(item=>item.value===current))$('template').value=current;
  $('template-remove').hidden=!sharedTemplates.some(item=>item.id===$('template').value);
}
async function loadTemplates(){
  sharedTemplates=await request('templates');
  showTemplates();
}
$('template').addEventListener('change',()=>{
  $('template-remove').hidden=!sharedTemplates.some(item=>item.id===$('template').value);
});
$('template-save').addEventListener('click',()=>task(async()=>{
  const snapshot=snapshotSelection();
  if(!snapshot?.section)return;
  snapshot.value.title=labelFor(nodeFor(state.selected)).slice(0,180);
  const {id}=await request('templates',snapshot);
  await loadTemplates();
  $('template').value=id;
  $('template-remove').hidden=false;
  setStatus('Section shared with administrators');
}));
$('template-remove').addEventListener('click',()=>task(async()=>{
  const id=$('template').value;
  if(!sharedTemplates.some(item=>item.id===id))return;
  await request('templates',{remove:id});
  await loadTemplates();
  setStatus('Shared template removed');
}));
$('template-add').addEventListener('click',()=>{
  const selected=$('template').value;
  const template=Object.hasOwn(templates,selected)?templates[selected]:null;
  const snapshot=template?{section:true,value:{id:'template',title:template.title,blocks:template.blocks.map((block,index)=>({...block,id:'template-'+index}))},changes:{}}:
    [...sharedTemplates,...savedTemplates()].find(item=>templateValue(item)===selected);
  if(pasteSelection(snapshot))chooseTool('layers');
});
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
function originalPageFields(){
  const {protected:_protected,...fields}=state.pageSettings;
  return structuredClone(fields);
}
function editablePage(){
  return state.doc.page??=originalPageFields();
}
function syncPageEntry(fields){
  const entry=state.pages.find(page=>page.id===state.path);
  if(!entry)return false;
  const title=fields.title+' | The Moral Coalition';
  const previousTitle=entry.title.replace(/\s*\|\s*The Moral Coalition\s*$/i,'');
  if(previousTitle===fields.title&&entry.path===fields.slug&&entry.visibility===fields.visibility)return false;
  Object.assign(entry,{title,path:fields.slug,visibility:fields.visibility});
  pageOptions();
  return true;
}
function pageOptions(){
  const names={'/':'Home','/our-mission':'Our Mission','/our-team':'Our Team','/our-team/anthony-bongiovanni':'Anthony Bongiovanni','/10-moral-points':'10 Moral Points','/events':'Events','/media':'Media','/blog':'Blog','/apply':'Apply to Join'};
  const menuOrder=['/','/our-mission','/our-team','/10-moral-points','/events','/media','/blog'];
  const rank=item=>menuOrder.includes(item.value)?menuOrder.indexOf(item.value):menuOrder.length;
  const groups=new Map();
  for(const page of state.pages){
    const group=page.visibility==='trash'?'Trash':page.path.startsWith('/blog/post/')?'Blog posts':page.path.startsWith('/blog/category/')?'Blog categories':page.path==='/error404'?'System pages':'Site pages';
    const heading=page.title.replace(/\s*\|\s*The Moral Coalition\s*$/i,'');
    const label=heading===page.defaultHeading?names[page.id]??heading:heading;
    const item=option(label,page.id);
    item.title=page.path;
    if(!groups.has(group))groups.set(group,[]);
    groups.get(group).push(item);
  }
  $('page').replaceChildren(...['Site pages','Blog categories','Blog posts','System pages','Trash'].filter(group=>groups.has(group)).map(group=>{
    const section=document.createElement('optgroup');
    section.label=group;
    section.append(...groups.get(group).sort((a,b)=>rank(a)-rank(b)||a.text.localeCompare(b.text)));
    return section;
  }));
  $('page').value=state.path;
}
function renderPageResults(){
  const query=$('page-search').value.trim().toLowerCase();
  const pages=new Map(state.pages.map(page=>[page.id,page]));
  const rows=[];
  for(const group of $('page').querySelectorAll('optgroup')){
    const matches=[...group.querySelectorAll('option')].filter(item=>{
      const page=pages.get(item.value);
      return page&&(item.text+' '+page.title+' '+page.path).toLowerCase().includes(query);
    });
    if(!matches.length)continue;
    const controls=matches.map(item=>{
      const page=pages.get(item.value);
      const row=button(item.text,()=>{if(page.id!==state.path)changePage(page.id);});
      row.title=page.path;
      if(page.id===state.path)row.setAttribute('aria-current','page');
      return row;
    });
    if(group.label==='Site pages')rows.push(...controls);
    else{
      const details=document.createElement('details');
      details.open=Boolean(query)||matches.some(item=>item.value===state.path);
      const summary=document.createElement('summary');
      summary.textContent=group.label==='Blog posts'?'Articles':group.label==='Blog categories'?'Categories':group.label;
      details.append(summary,...controls);rows.push(details);
    }
  }
  $('page-results').replaceChildren(...rows);
  if(!rows.length)$('page-results').textContent='No matching pages.';
}
async function reloadIndex(){
  const index=await request('index');
  state.pages=index.pages;
  pageOptions();
  renderPageResults();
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
  $('current-page').textContent=fields.article||fields.title!==state.pageSettings.title?fields.title:$('page').selectedOptions[0]?.text??fields.title;
  $('article-newsletter').hidden=!fields.article||fields.visibility!=='public'||!location.pathname.startsWith('/api/website/');
  $('schedule-current-article').disabled=!['public','unlisted'].includes(fields.visibility);
  $('article-publish-now').textContent=['trash','offline'].includes(fields.visibility)?'Remove from website':'Publish now';
  if(!fields.article)return;
  for(const [id,name] of Object.entries(articleControl)){
    const input=$(id);
    if(input===document.activeElement)continue;
    if(input.multiple)for(const item of input.options)item.selected=fields.article.categories.includes(item.value);
    else if(name==='cover')assetOptions(input,'image',fields.article.cover,'No cover image');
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
  return task(()=>showCreationDialog(kind,from));
}
async function showCreationDialog(kind,from){
  if(!await leavePage())return;
  creationKind=kind;
  // Match the metadata to the saved body, including after Discard changes.
  creationSource=from?{from,fromVersion:state.version,fields:JSON.parse(state.saved).page??state.pageSettings}:null;
  const name=from?creationSource.fields.title+' copy':'';
  suggestedSlug=name?slugFor(name,kind==='article'):'';
  $('new-page-title').textContent=from?(kind==='article'?'Duplicate article':'Duplicate page'):kind==='article'?'New article':'New page';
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
$('new-page-dialog').addEventListener('cancel',event=>{
  if($('new-page-form').inert)event.preventDefault();
});
$('new-page-form').addEventListener('submit',event=>{
  event.preventDefault();
  const form=event.currentTarget;
  task(async()=>{
    form.inert=true;
    let created;
    try{
      const page={title:$('new-page-name').value.trim(),slug:$('new-page-slug').value.trim(),visibility:'public',navigation:false,navOrder:100};
      if(creationKind==='article')page.article=creationSource?.fields.article??
        {author:'The Moral Coalition',date:wallTime(new Date(),'local').slice(0,10),summary:'',cover:'',categories:[],tags:[]};
      const {from,fromVersion}=creationSource??{};
      created=await request('page',{page,from,fromVersion});
      await reloadIndex();
      await loadPage(created.id,{editMode:true});
    }catch(error){
      if(created)throw Error('Draft created. Reload to open it. '+error.message);
      $('new-page-error').textContent=error.message;
    }finally{
      form.inert=false;
      if(created)$('new-page-dialog').close();
    }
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
    const block=node.matches('div,p');
    if(block&&node.previousSibling&&(node.previousSibling.matches?.('div,p')||!runs.at(-1)?.text.endsWith('\n')))add('\n',[],undefined);
    // Chromium uses a lone BR inside an empty editing block as a caret placeholder.
    if(block&&node.childNodes.length===1&&node.firstChild.nodeName==='BR')return;
    for(const child of node.childNodes)walk(child,[...next].sort(),link??undefined);
  }
  if(root.childNodes.length===1&&root.firstChild.nodeName==='BR')return runs;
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
  $('gallery-config').disabled=disabled;
  $('popup-preview').hidden=disabled||block?.type!=='popup';
  $('advanced-block').hidden=disabled||!['popup','form','newsletter'].includes(block?.type);
  $('advanced-block').textContent=block?.type==='form'?'Edit form fields':block?.type==='newsletter'?'Edit newsletter form':'Edit popup';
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
    label.append(alt);
    row.append(assetThumbnail(assetList.find(item=>item.path===photo.src)??{kind:'image',path:photo.src}),label);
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
$('pin-element').onclick=()=>{
  if(isLocked(nodeFor(state.selected)))return;
  edit(()=>{
    const styles=(getPatch().styles??={})[state.view]??={};
    if(styles.position==='fixed'){
      delete styles.position;delete styles.bottom;delete styles.right;delete styles.zIndex;
    }else Object.assign(styles,{position:'fixed',bottom:'24px',right:'24px',top:'auto',left:'auto',zIndex:30});
  });
};
const teamDialog=$('team-dialog');
const teamInputs={
  title:$('team-name'), role:$('team-position'), description:$('team-biography'),
  altText:$('team-alt'), photo:$('team-portrait-select')
};
let teamRoster=[],teamIndex=0;
const teamCopyFields=[['regionLabel','Carousel accessible label',100],['previousLabel','Previous button label',100],
  ['nextLabel','Next button label',100],['slideLabel','Slide label',100],['founderLabel','Founder biography link',100],['portraitPrefix','Portrait alt text prefix',100]];
const teamCopyContainer=document.createElement('fieldset');teamCopyContainer.className='fields';
const teamCopyLegend=document.createElement('legend');teamCopyLegend.textContent='Carousel labels';teamCopyContainer.append(teamCopyLegend);
const teamCopyInputs=Object.fromEntries(teamCopyFields.map(([key,label,length])=>[key,control(teamCopyContainer,label,teamDefaults[key],{
  length,required:key!=='portraitPrefix'
})]));
$('team-status').before(teamCopyContainer);
function updatePortrait(photo) {
  const preview=$('team-portrait-preview');
  preview.hidden=!photo;
  if(photo)preview.src=mediaUrl(photo);
  else preview.removeAttribute('src');
}
function showTeamMember() {
  const member=teamRoster[teamIndex];
  const picker=$('team-member');
  picker.replaceChildren(...teamRoster.map((row,index)=>option(row.title.trim()||'New member',String(index))));
  picker.disabled=!member;
  $('team-fields').hidden=!member;
  for(const input of Object.values(teamInputs))input.disabled=!member;
  $('team-add').disabled=teamRoster.length>=maxTeamMembers;
  $('team-up').disabled=teamIndex===0;
  $('team-down').disabled=teamIndex>=teamRoster.length-1;
  if(!member){
    $('team-status').textContent='No team members. Add a member to start the carousel.';
    return;
  }
  $('team-status').textContent='Slide '+(Math.floor(teamIndex/teamSlideSize)+1)+' of '+Math.ceil(teamRoster.length/teamSlideSize);
  picker.value=String(teamIndex);
  for(const [field,input] of Object.entries(teamInputs))input.value=member[field];
  assetOptions(teamInputs.photo,'image',member.photo,'Choose a portrait');
  updatePortrait(member.photo);
}
$('team-open').onclick=()=>openTeam();
function openTeam(memberId){
  if($('team-open').hidden)return;
  teamRoster=structuredClone(state.doc.teamMembers??state.originalTeam);
  for(const [key,input] of Object.entries(teamCopyInputs))input.value=state.doc.teamLabels?.[key]??teamDefaults[key];
  const carousel=nodeFor(state.selected).closest('[data-page-section]').querySelector('.team-carousel');
  teamIndex=memberId?teamRoster.findIndex(member=>member._id===memberId):activeTeamSlide(carousel)*teamSlideSize;
  if(teamIndex<0)return;
  showTeamMember();
  teamDialog.showModal();
  if(memberId)teamInputs.photo.focus();
}
$('team-cancel').onclick=()=>teamDialog.close();
$('team-member').onchange=()=>{
  teamIndex=Number($('team-member').value);
  showTeamMember();
};
$('team-add').onclick=()=>{
  if(teamRoster.length>=maxTeamMembers)return;
  teamIndex=teamRoster.push({_id:crypto.randomUUID(),title:'',role:'',description:'',altText:'',photo:''})-1;
  showTeamMember();
  teamInputs.title.focus();
};
$('team-remove').onclick=()=>{
  teamRoster.splice(teamIndex,1);
  teamIndex=Math.max(0,Math.min(teamIndex,teamRoster.length-1));
  showTeamMember();
  (teamRoster.length?$('team-member'):$('team-add')).focus();
};
for(const [id,step] of [['team-up',-1],['team-down',1]]){
  $(id).onclick=()=>{
    const next=teamIndex+step;
    if(!teamRoster[next])return;
    [teamRoster[teamIndex],teamRoster[next]]=[teamRoster[next],teamRoster[teamIndex]];
    teamIndex=next;
    showTeamMember();
    if($(id).disabled)$('team-member').focus();
  };
}
for(const [field,input] of Object.entries(teamInputs)){
  input.oninput=()=>{
    teamRoster[teamIndex][field]=input.value;
    if(field==='title')$('team-member').selectedOptions[0].textContent=input.value.trim()||'New member';
    if(field==='photo')updatePortrait(input.value);
  };
}
$('team-form').onsubmit=event=>{
  event.preventDefault();
  const incomplete=teamRoster.findIndex(member=>!member.title.trim()||!member.photo);
  if(incomplete>=0){
    teamIndex=incomplete;
    showTeamMember();
    $('team-status').textContent='Enter a name and choose a portrait for every member.';
    (teamRoster[incomplete].title.trim()?teamInputs.photo:teamInputs.title).focus();
    return;
  }
  const members=teamRoster.map(member=>({...member,title:member.title.trim(),role:member.role.trim(),altText:member.altText.trim()}));
  const labels=Object.fromEntries(teamCopyFields.map(([key])=>[key,key==='portraitPrefix'?teamCopyInputs[key].value:teamCopyInputs[key].value.trim()]));
  if(toJson(members)!==toJson(state.doc.teamMembers??state.originalTeam)||
      teamCopyFields.some(([key])=>labels[key]!== (state.doc.teamLabels?.[key]??teamDefaults[key]))){
    edit(()=>{state.doc.teamMembers=members;state.doc.teamLabels=labels;});
  }
  const carousel=nodeFor(state.selected)?.closest('[data-page-section]')?.querySelector('.team-carousel');
  showTeamSlide(carousel,Math.floor(teamIndex/teamSlideSize));
  teamDialog.close();
};
const blockDialog=$('block-dialog');
let blockEdit;
function control(parent,title,value,options={}){
  const label=document.createElement('label');
  const input=document.createElement(options.values?'select':options.multiline?'textarea':'input');
  if(options.values)input.append(...options.values.map(item=>typeof item==='string'?option(item):option(...item)));
  else if(!options.multiline)input.type=options.type??'text';
  if(options.min!==undefined)input.min=String(options.min);
  if(options.max!==undefined)input.max=String(options.max);
  if(options.length)input.maxLength=options.length;
  if(options.required)input.required=true;
  if(input.type==='checkbox'){
    input.checked=value;
    label.className='inline';
    label.append(input,title);
  }else{
    input.value=value??'';
    label.append(title,input);
  }
  parent.append(label);
  return input;
}
function configureGallery(parent,block){
  const value={...galleryDefaults,...block.display};
  const mode=control(parent,'Layout',value.mode,{values:[['Grid','grid'],['Carousel','carousel']]});
  const viewer=control(parent,'Photo interaction',value.viewer,{values:[['Open image file','link'],['Lightbox','lightbox'],['No interaction','none']]});
  const ratio=control(parent,'Image ratio',value.ratio,{values:['1 / 1','4 / 3','16 / 9']});
  const gap=control(parent,'Gap in pixels',value.gap,{type:'number',min:0,max:48,required:true});
  const interval=control(parent,'Autoplay seconds (0 or 5–30)',value.interval,{type:'number',min:0,max:30,required:true});
  const labels=[['previousLabel','Previous slide label'],['nextLabel','Next slide label'],
    ['pauseLabel','Pause slideshow label'],['playLabel','Play slideshow label'],
    ['galleryLabel','Gallery accessible label'],['carouselLabel','Carousel accessible label'],
    ['photoLabel','Open photo label']];
  const labelInputs=Object.fromEntries(labels.map(([key,title])=>[key,control(parent,title,value[key],{length:100,required:true})]));
  mode.onchange=()=>{interval.disabled=mode.value!=='carousel';};
  mode.onchange();
  return ()=>{
    const seconds=mode.value==='carousel'?Number(interval.value):0;
    if(seconds&&seconds<5)throw Error('Enter 0 or an interval of at least 5 seconds.');
    return {mode:mode.value,viewer:viewer.value,ratio:ratio.value,gap:Number(gap.value),interval:seconds,
      ...Object.fromEntries(labels.map(([key])=>[key,labelInputs[key].value.trim()]))};
  };
}
function configurePopup(parent,block){
  const value=block.config;
  const title=control(parent,'Title',value.title,{length:120,required:true});
  const text=control(parent,'Message',value.text,{multiline:true,length:1800});
  const button=control(parent,'Open button label',value.button,{length:80,required:true});
  const closeLabel=control(parent,'Close button label',value.closeLabel??'Close dialog',{length:100,required:true});
  const trigger=control(parent,'Trigger',value.trigger,{values:[['Button only','click'],['Delay in seconds','delay'],['Scroll percentage','scroll']]});
  const threshold=control(parent,'Trigger value',value.threshold,{type:'number',min:1,max:95,required:true});
  trigger.onchange=()=>{threshold.parentElement.hidden=threshold.disabled=trigger.value==='click';};
  trigger.onchange();
  const action=control(parent,'Optional action label',value.action?.label,{length:100});
  const url=control(parent,'Optional action link',value.action?.href,{length:1800});
  return ()=>{
    const href=safeLink(url.value.trim());
    if((url.value||action.value)&&(!href||!action.value.trim()))throw Error('Enter both an action label and a valid link.');
    return {title:title.value.trim(),text:text.value,button:button.value.trim(),closeLabel:closeLabel.value.trim(),
      trigger:trigger.value,threshold:Number(threshold.value),...(href?{action:{label:action.value.trim(),href}}:{})};
  };
}
function configureForm(parent,block){
  const value=block.config;
  const title=control(parent,'Form name',value.title,{length:120,required:true});
  const destination=control(parent,'Submission destination',value.destination,{values:[['Administrator inbox','inbox'],['Administrator inbox and configured contact email','notify']]});
  const consent=control(parent,'Required consent statement (optional)',value.consent,{multiline:true,length:500});
  const success=control(parent,'Success message',value.success,{length:300,required:true});
  const submitLabel=control(parent,'Submit button label',value.submitLabel??formDefaults.submitLabel,{length:100,required:true});
  const requiredLabel=control(parent,'Required field text',value.requiredLabel??formDefaults.requiredLabel,{length:100});
  const unavailableText=control(parent,'Unavailable message',value.unavailableText??formDefaults.unavailableText,{length:300,required:true});
  const feedback=[['progressText','Submitting message',200],['challengePrompt','Security check prompt',300],
    ['securityError','Security check failure message',300],['errorText','Error override (optional)',300]];
  const feedbackInputs=Object.fromEntries(feedback.map(([key,label,length])=>[key,control(parent,label,value[key]??formDefaults[key],{length,required:key!=='errorText'})]));
  const rows=document.createElement('div');rows.className='fields';parent.append(rows);
  const fields=structuredClone(value.fields);
  const add=button('Add field',()=>{fields.push({id:'field-'+crypto.randomUUID(),type:'text',label:'New field',required:false});render();});
  parent.append(add);
  function render(){
    rows.replaceChildren();add.disabled=fields.length>=20;
    fields.forEach((field,index)=>{
      const row=document.createElement('fieldset');row.className='fields';
      const legend=document.createElement('legend');legend.textContent=field.label||'Field';row.append(legend);
      const label=control(row,'Label',field.label,{length:140,required:true});
      label.oninput=()=>{field.label=label.value;legend.textContent=label.value||'Field';};
      const placeholder=control(row,'Placeholder / dropdown prompt',field.placeholder??(field.type==='select'?'Choose an option':''),{length:140});
      placeholder.parentElement.hidden=field.type==='checkbox';
      placeholder.oninput=()=>{field.placeholder=placeholder.value;};
      const type=control(row,'Type',field.type,{values:[['Text','text'],['Email','email'],['Phone','tel'],['Long text','textarea'],['Dropdown','select'],['Checkbox','checkbox']]});
      const required=control(row,'Required field',field.required,{type:'checkbox'});
      required.onchange=()=>{field.required=required.checked;};
      const choices=control(row,'Options, one per line',field.choices?.join('\n'),{multiline:true,length:1620});
      choices.parentElement.hidden=field.type!=='select';
      choices.oninput=()=>{field.choices=choices.value.split('\n').map(line=>line.trim()).filter(Boolean);};
      type.onchange=()=>{
        field.type=type.value;choices.parentElement.hidden=field.type!=='select';
        placeholder.parentElement.hidden=field.type==='checkbox';
        if(field.type==='select'&&!placeholder.value)placeholder.value='Choose an option';
      };
      const actions=document.createElement('div');actions.className='inline';
      for(const direction of [-1,1]){
        const step=button(direction<0?'Move field up':'Move field down',()=>{
          [fields[index],fields[index+direction]]=[fields[index+direction],fields[index]];
          render();rows.children[index+direction].querySelector('input').focus();
        });
        step.disabled=!fields[index+direction];actions.append(step);
      }
      const remove=button('Remove field',()=>{fields.splice(index,1);render();add.focus();});
      remove.disabled=fields.length===1;actions.append(remove);row.append(actions);rows.append(row);
    });
  }
  render();
  return ()=>{
    const cleaned=fields.map(({choices,...field})=>({...field,label:field.label.trim(),...(field.type==='select'?{choices:choices??[]}:{})}));
    if(cleaned.some(field=>!field.label||field.type==='select'&&(!field.choices.length||field.choices.length>20||field.choices.some(choice=>choice.length>80))))
      throw Error('Provide a label for each field and 1 to 20 short options for each dropdown.');
    return {title:title.value.trim(),destination:destination.value,consent:consent.value.trim(),success:success.value.trim(),
      submitLabel:submitLabel.value.trim(),requiredLabel:requiredLabel.value,unavailableText:unavailableText.value.trim(),
      ...Object.fromEntries(feedback.map(([key])=>[key,feedbackInputs[key].value.trim()])),fields:cleaned};
  };
}
function configureNewsletter(parent,block){
  const value={...newsletterDefaults,...block.config};
  const fields=[
    ['title','Form heading (optional)',120],['formLabel','Accessible form name',100],['emailLabel','Email field label',140],
    ['emailPlaceholder','Email placeholder (optional)',140],['consent','Consent statement',500],
    ['privacyLabel','Privacy link label',100],['privacyHref','Privacy link destination',1800],
    ['button','Subscribe button label',100],['unavailable','Unavailable message',300],
    ['progressText','Submitting message',200],['challengePrompt','Security check prompt',300],
    ['securityError','Security check failure message',300],['errorText','Error override (optional)',300],
    ['successText','Success override (optional)',300]
  ];
  const inputs=Object.fromEntries(fields.map(([key,title,length])=>[key,control(parent,title,value[key],{
    length,required:!['title','emailPlaceholder','errorText','successText'].includes(key),multiline:key==='consent'
  })]));
  return ()=>{
    const config=Object.fromEntries(fields.map(([key])=>[key,inputs[key].value.trim()]));
    config.privacyHref=safeLink(config.privacyHref);
    if(!config.privacyHref)throw Error('Enter a valid privacy policy link.');
    if(fields.some(([key])=>!['title','emailPlaceholder','errorText','successText'].includes(key)&&!config[key]))throw Error('Complete the required newsletter labels.');
    return config;
  };
}
function configureBlock(){
  const id=state.selected,found=findBlock(id);
  if(!found||isLocked(nodeFor(id)))return;
  const block=found.section.blocks[found.index];
  const render={gallery:configureGallery,popup:configurePopup,form:configureForm,newsletter:configureNewsletter}[block.type];
  if(!render)return;
  const parent=$('block-config-fields');
  parent.replaceChildren();$('block-config-error').textContent='';
  $('block-title').textContent={gallery:'Gallery display',popup:'Popup settings',form:'Form builder',newsletter:'Newsletter form text'}[block.type];
  blockEdit={id,property:block.type==='gallery'?'display':'config',read:render(parent,block)};
  blockDialog.showModal();
}
$('gallery-config').onclick=$('advanced-block').onclick=configureBlock;
$('popup-preview').onclick=()=>{const dialog=nodeFor(state.selected)?.querySelector('dialog');if(dialog&&!dialog.open&&canvasDialogVisible(dialog))dialog.showModal();};
$('motion-config').onclick=()=>{
  const id=state.selected, value=state.doc.changes[id]?.motion??{animation:'none',trigger:'scroll',hover:'none',duration:250,delay:0};
  const parent=$('block-config-fields');parent.replaceChildren();
  $('block-title').textContent='Motion and hover';$('block-config-error').textContent='';
  const animation=control(parent,'Entrance',value.animation,{values:['none','fade','rise','zoom']});
  const trigger=control(parent,'Start',value.trigger,{values:[['When visible','scroll'],['At page load','load']]});
  const hover=control(parent,'Hover and keyboard focus',value.hover,{values:['none','lift','dim','zoom']});
  const duration=control(parent,'Duration in milliseconds',value.duration,{type:'number',min:80,max:2000,required:true});
  const delay=control(parent,'Delay in milliseconds',value.delay,{type:'number',min:0,max:1800,required:true});
  blockEdit={id,property:'motion',read:()=>({animation:animation.value,trigger:trigger.value,hover:hover.value,
    duration:Number(duration.value),delay:Number(delay.value)})};
  blockDialog.showModal();
};
$('block-config-cancel').onclick=()=>blockDialog.close();
$('block-config-form').onsubmit=event=>{
  event.preventDefault();
  try{
    const node=nodeFor(blockEdit.id),found=findBlock(blockEdit.id);
    if(!node||isLocked(node)||(!found&&blockEdit.property!=='motion'))return;
    const value=blockEdit.read();
    edit(()=>{
      if(blockEdit.property==='motion')(state.doc.changes[blockEdit.id]??={}).motion=value;
      else found.section.blocks[found.index][blockEdit.property]=value;
    });
    blockDialog.close();
  }catch(error){$('block-config-error').textContent=error.message;}
};
let inboxCursor='';
async function loadInbox(){
  const query=new URLSearchParams(new FormData($('form-inbox-filter')));
  $('form-inbox-export').href='./form-inbox-export?'+query;
  if(inboxCursor)query.set('before',inboxCursor);
  const rows=await request('form-inbox?'+query);
  const content=$('form-inbox-content');
  $('form-inbox-status').textContent=!rows.length&&!inboxCursor?'No matching submissions.':'';
  for(const item of rows){
    const row=document.createElement('details'),head=document.createElement('summary'),body=document.createElement('dl');
    const update=()=>{head.textContent=item.title+' · '+new Date(item.receivedAt).toLocaleString()+' · '+(item.readAt?'Read':'Unread');};
    update();
    for(const {label,value} of [...item.answers,...(item.consent?[{label:'Accepted consent',value:item.consent}]:[])]){
      const term=document.createElement('dt'),answer=document.createElement('dd');
      term.textContent=label;answer.textContent=typeof value==='boolean'?(value?'Yes':'No'):value;body.append(term,answer);
    }
    const mark=button(item.readAt?'Mark unread':'Mark read',async()=>{
      try{
        const read=!item.readAt;
        await request('form-inbox',{id:item.id,read});
        item.readAt=read?new Date().toISOString():null;
        mark.textContent=read?'Mark unread':'Mark read';
        update();
      }catch(error){$('form-inbox-status').textContent=error.message;}
    });
    row.append(head,body,mark);
    if(item.notifiedAt){
      const notification=document.createElement('p');
      notification.textContent='Email notification accepted '+new Date(item.notifiedAt).toLocaleString();
      row.append(notification);
    }
    content.append(row);
    inboxCursor=item.receivedAt+item.id;
  }
  $('form-inbox-more').hidden=rows.length<20;
}
function refreshInbox(){
  $('form-inbox-content').replaceChildren();inboxCursor='';
  loadInbox().catch(error=>{$('form-inbox-status').textContent=error.message;});
}
function openInbox(){
  $('inbox-dialog').showModal();
  refreshInbox();
}
$('form-inbox-filter').onsubmit=event=>{event.preventDefault();refreshInbox();};
$('form-inbox-open').onclick=openInbox;
$('form-inbox-more').onclick=()=>loadInbox().catch(error=>{$('form-inbox-status').textContent=error.message;});
$('form-inbox-close').onclick=()=>$('inbox-dialog').close();
$('inbox-dialog').addEventListener('close',()=>$('form-inbox-content').replaceChildren());

let articles=[];
const articlesDialog=$('articles-dialog'),articleMenu=$('article-row-actions');
const articleRows=new Map();
const articleStatuses={published:'Published',draft:'Draft',modified:'Modified',scheduled:'Scheduled',trashed:'Trashed'};
const dateLabel=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeZone:'UTC'});
const dateTimeLabel=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
const icons={
  eye:'<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>',
  more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'
};
function articleIconButton(icon,label,action){
  const control=button('',action);
  control.className='article-icon-button';
  control.setAttribute('aria-label',label);
  control.title=label;
  control.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[icon]+'</svg>';
  return control;
}
function articleState(item){
  return item.state==='draft'&&item.published&&item.edited?'modified':item.state;
}
function siteArticleUrl(path){
  return new URL(path,location.pathname.startsWith('/api/website/')?'https://www.themoralcoalition.org':location.origin).href;
}
function savedArticlePreview(item){
  return withPath('canvas',item.id)+'&interactive=true';
}
function openArticle(item,action){
  task(async()=>{
    if(state.path!==item.id){
      if(!await leavePage())return;
      await loadPage(item.id,{preserveEdits:true,editMode:true});
      if(state.path!==item.id)return;
    }else if(state.preview)setPreview(false);
    articlesDialog.close();
    return action?.();
  });
}
function rowLink(label,href){
  const link=document.createElement('a');
  link.href=href;
  link.target='_blank';
  link.rel='noopener';
  link.textContent=label;
  return link;
}
function setArticleVisibility(item,visibility){
  return task(async()=>{
    try{
      if(state.path===item.id&&state.dirty)throw Error('Save the open article before changing its status.');
      if(visibility==='trash'&&!await confirmAction('Move article to trash?',
        'If this article is published, it stays on the website until you publish the change.','Move to trash'))return;
      const draft=await request(withPath('draft',item.id));
      if(draft.version!==item.version){
        await loadArticles('The article has newer changes. Choose the action again if you still want to change its status.');
        return;
      }
      const {protected:_protected,...page}=draft.document.page??draft.settings;
      await request('draft',{path:item.id,version:item.version,document:{...draft.document,page:{...page,visibility}}});
      await reloadIndex();
      if(state.path===item.id)await loadPage(item.id,{preserveEdits:true});
      await loadArticles(visibility==='trash'?'Moved to trash.':'Article restored.');
    }catch(error){articleError(error);}
  });
}
function showArticleActions(trigger,item){
  if(articleMenu.matches(':popover-open'))articleMenu.hidePopover();
  const action=(label,fn)=>button(label,()=>{articleMenu.hidePopover();fn();});
  const link=(label,href)=>{const control=rowLink(label,href);control.onclick=()=>articleMenu.hidePopover();return control;};
  articleMenu.replaceChildren(action('Edit article',()=>openArticle(item)),
    link('Preview saved draft',savedArticlePreview(item)));
  if(item.publishedPath)articleMenu.append(link('View published article',siteArticleUrl(item.publishedPath)));
  articleMenu.append(action('Publishing settings',()=>openArticle(item,openPublishing)));
  if(item.state!=='trashed'){
    if(item.schedule||canSchedule(item))articleMenu.append(action(item.schedule?'Manage schedule':'Schedule publication',()=>openSchedule(item)));
    if(item.visibility==='public'&&location.pathname.startsWith('/api/website/')){
      articleMenu.append(link('Prepare newsletter campaign','/website-management?article='+encodeURIComponent(item.id)+'#campaigns'));
    }
    articleMenu.append(action('Duplicate article',()=>openArticle(item,()=>showCreationDialog('article',item.id))));
  }
  articleMenu.append(action('Copy article link',async()=>{
    const url=siteArticleUrl(item.publishedPath??item.path);
    try{await navigator.clipboard.writeText(url);$('articles-status').textContent='Article link copied.';}
    catch{
      const field=document.createElement('input');field.value=url;field.readOnly=true;
      field.setAttribute('aria-label','Article link');$('articles-status').replaceChildren(field);field.focus();field.select();
    }
  }));
  articleMenu.append(item.state==='trashed'?action('Restore article',()=>setArticleVisibility(item,item.publishedVisibility??'public')):
    action('Move to trash',()=>setArticleVisibility(item,'trash')));
  articleMenuAnchor=trigger;
  articleMenu.showPopover({source:trigger});
  positionArticleMenu();
  articleMenu.querySelector('button')?.focus();
}
let articleMenuAnchor;
function positionArticleMenu(){
  if(!articleMenu.matches(':popover-open')||!articleMenuAnchor?.isConnected)return;
  const viewport=window.visualViewport;
  const top=(viewport?.offsetTop??0)+8,bottom=top+(viewport?.height??innerHeight)-16;
  const left=(viewport?.offsetLeft??0)+8,right=left+(viewport?.width??innerWidth)-16;
  articleMenu.style.maxHeight=Math.max(0,bottom-top)+'px';
  const box=articleMenuAnchor.getBoundingClientRect(),menu=articleMenu.getBoundingClientRect();
  articleMenu.style.left=Math.max(left,Math.min(right,box.right)-menu.width)+'px';
  const preferred=box.bottom+4+menu.height<=bottom?box.bottom+4:box.top-menu.height-4;
  articleMenu.style.top=Math.max(top,Math.min(bottom-menu.height,preferred))+'px';
}
window.visualViewport?.addEventListener('resize',positionArticleMenu);
window.visualViewport?.addEventListener('scroll',positionArticleMenu);
$('articles-content').closest('.articles-table-scroll').addEventListener('scroll',()=>{
  if(articleMenu.matches(':popover-open'))articleMenu.hidePopover();
});
function makeArticleRow(item){
  const row=document.createElement('tr');
  const title=row.insertCell(),status=row.insertCell(),date=row.insertCell(),actions=row.insertCell();
  title.className='article-row-title';
  const line=document.createElement('div');
  if(item.cover){
    const cover=document.createElement('img');
    cover.src=mediaUrl(item.cover);cover.alt='';cover.loading='lazy';
    cover.addEventListener('error',()=>cover.remove(),{once:true});
    line.append(cover);
  }
  const editArticle=button(item.title,()=>openArticle(item));
  editArticle.className='article-title-link';
  line.append(editArticle);
  title.append(line);
  const badge=document.createElement('span'),statusName=articleState(item);
  badge.className='article-status';
  badge.dataset.status=statusName;
  badge.textContent=articleStatuses[statusName];
  status.append(badge);
  if(item.schedule?.failure){
    const issue=document.createElement('small');issue.textContent='Schedule needs review';issue.title=item.schedule.failure;status.append(issue);
  }
  const time=document.createElement('time');
  time.dateTime=item.schedule?.due??item.date;
  time.textContent=item.schedule?dateTimeLabel.format(new Date(time.dateTime)):dateLabel.format(new Date(time.dateTime));
  date.append(time);
  if(item.schedule)date.title='Scheduled publication';
  const buttons=document.createElement('div');
  const preview=articleIconButton('eye',item.publishedPath?'View published article':'Preview saved draft',()=>{
    window.open(item.publishedPath?siteArticleUrl(item.publishedPath):savedArticlePreview(item),'_blank','noopener');
  });
  const overflow=articleIconButton('more','Actions for '+item.title,()=>showArticleActions(overflow,item));
  overflow.setAttribute('aria-controls',articleMenu.id);
  buttons.append(preview,overflow);actions.append(buttons);
  return row;
}
function renderArticles(){
  const content=$('articles-content'),query=$('articles-query').value.toLowerCase().trim();
  const filter=$('articles-filter').value,sort=$('articles-sort').value;
  const selected=articles.filter(item=>(!filter||articleState(item)===filter||filter==='draft'&&item.state==='draft')&&
    [item.title,item.path].some(value=>value.toLowerCase().includes(query)))
    .sort((a,b)=>sort==='title'?a.title.localeCompare(b.title):(sort==='oldest'?1:-1)*a.date.localeCompare(b.date)||a.title.localeCompare(b.title));
  $('articles-empty').hidden=selected.length>0;
  $('articles-count').textContent=(selected.length===articles.length?String(articles.length):selected.length+' of '+articles.length)+
    (articles.length===1?' article':' articles');
  const rows=selected.map(item=>{
    const signature=toJson(item);
    let entry=articleRows.get(item.id);
    if(entry?.signature!==signature){
      entry?.row.remove();
      entry={signature,row:makeArticleRow(item)};articleRows.set(item.id,entry);
    }
    return entry.row;
  });
  const visible=new Set(rows);
  for(const row of [...content.rows])if(!visible.has(row))row.remove();
  for(const [index,row] of rows.entries())if(content.rows[index]!==row)content.insertBefore(row,content.rows[index]??null);
}
async function loadArticles(message=''){
  $('articles-status').textContent='Loading articles…';
  articles=await request('articles');
  const ids=new Set(articles.map(item=>item.id));
  for(const id of articleRows.keys())if(!ids.has(id))articleRows.delete(id);
  $('articles-status').textContent=message;
  renderArticles();
}
function articleError(error){$('articles-status').textContent=error.message;}
function showArticles(){
  articlesDialog.showModal();
  loadArticles().catch(articleError);
}
$('articles-open').onclick=$('article-library').onclick=showArticles;
$('articles-close').onclick=()=>articlesDialog.close();
$('articles-new').onclick=()=>{
  articlesDialog.close();startPage('article');
};
for(const id of ['articles-query','articles-filter','articles-sort'])$(id).addEventListener('input',renderArticles);
articlesDialog.addEventListener('close',()=>{if(articleMenu.matches(':popover-open'))articleMenu.hidePopover();});

let scheduling;
const scheduleTime=$('article-schedule-time'),scheduleZone=$('article-schedule-zone');
scheduleZone.options[0].textContent=Intl.DateTimeFormat().resolvedOptions().timeZone.replaceAll('_',' ');
const canSchedule=item=>item.version>0&&item.edited&&['public','unlisted'].includes(item.visibility);
function wallTime(date,zone){
  const offset=zone==='local'?date.getTimezoneOffset()*60_000:0;
  return new Date(date.getTime()-offset).toISOString().slice(0,16);
}
function scheduleDate(value,zone){
  const due=scheduling?.schedule?.due;
  if(due&&value===wallTime(new Date(due),zone))return new Date(due);
  return new Date(zone==='utc'&&value?value+'Z':value);
}
let displayedZone=scheduleZone.value;
scheduleZone.onchange=()=>{
  const date=scheduleDate(scheduleTime.value,displayedZone);
  displayedZone=scheduleZone.value;
  scheduleTime.value=Number.isFinite(date.getTime())?wallTime(date,displayedZone):'';
  scheduleTime.min=wallTime(new Date(),displayedZone);
};
function openSchedule(item){
  scheduling=item;
  $('article-schedule-name').textContent=item.title;
  displayedZone=scheduleZone.value;
  scheduleTime.value=item.schedule?wallTime(new Date(item.schedule.due),displayedZone):'';
  scheduleTime.min=wallTime(new Date(),displayedZone);
  $('article-schedule-status').textContent=item.schedule?.failure??(canSchedule(item)?'':'Save a public or unlisted draft before scheduling.');
  $('article-schedule-submit').disabled=!canSchedule(item);
  $('article-schedule-cancel').hidden=!item.schedule;
  $('article-schedule-dialog').showModal();
}
async function changeSchedule(cancel){
  const item=scheduling,submit=$('article-schedule-submit'),remove=$('article-schedule-cancel');
  submit.disabled=remove.disabled=true;
  try{
    const value=scheduleTime.value,date=scheduleDate(value,displayedZone);
    if(!cancel&&(!Number.isFinite(date.getTime())||wallTime(date,displayedZone)!==value))
      throw Error('Choose a valid local time.');
    await request('article-schedule',cancel?
      {path:item.id,cancel:true,version:item.schedule.version,due:item.schedule.due}:
      {path:item.id,version:item.version,due:date.toISOString(),previousDue:item.schedule?.due??null});
    $('article-schedule-dialog').close();
    const message=cancel?'Schedule cancelled.':'Article scheduled.';
    if(articlesDialog.open)await loadArticles(message);else $('article-publish-note').textContent=message;
  }catch(error){$('article-schedule-status').textContent=error.message;}
  finally{submit.disabled=!canSchedule(item);remove.disabled=false;}
}
$('article-schedule-form').onsubmit=event=>{event.preventDefault();changeSchedule(false);};
$('article-schedule-cancel').onclick=()=>changeSchedule(true);
let clipboard,styleClipboard;
function selectedManaged(found=findBlock(state.selected)){
  return found?found.section.blocks[found.index]:state.doc?.sections.find(item=>item.id===state.selected);
}
function importedSection(node){
  if(!node?.matches('main > section[data-page-section]')||node.dataset.component.startsWith('new-'))return null;
  const source=node.parentElement.dataset.importSource;
  if(!source)return null;
  const keys=orderedSectionComponents([node,...node.querySelectorAll('[data-component]')],item=>item.hasAttribute(layoutMarker)).map(item=>item.dataset.component);
  return {keys, value:{id:node.dataset.component,title:labelFor(node).slice(0,180),blocks:[],
    imported:{source,component:node.dataset.component,count:keys.length}}};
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
function copiedCanvasText(node){
  if(!node||!state.doc.canvasCopy)return [];
  return copyEntries.filter(entry=>node.contains(entry.parent)&&Object.hasOwn(state.doc.canvasCopy,entry.key))
    .map(entry=>({path:entry.path,source:entry.source,text:state.doc.canvasCopy[entry.key]}));
}
function rekeyCanvasText(records,ids,oldImport,newImport){
  return records.map(record=>{
    const slash=record.path.indexOf('/');
    const anchor=slash===-1?record.path:record.path.slice(0,slash);
    const tail=slash===-1?'':record.path.slice(slash);
    let next=anchor;
    if(anchor.startsWith('component:')){
      const id=anchor.slice(10);
      if(ids.has(id))next='component:'+ids.get(id);
    }else if(anchor.startsWith('id:')){
      let id=anchor.slice(3);
      if(newImport){
        if(oldImport&&id.startsWith(oldImport+'-'))id=id.slice(oldImport.length+1);
        id=newImport+'-'+id;
      }else for(const [from,to] of ids)if(id.includes(from)){id=id.replaceAll(from,to);break;}
      next='id:'+id;
    }
    return {...record,path:next+tail};
  });
}
function snapshotSelection(){
  if(selection.size>1)return null;
  const selectedNode=nodeFor(state.selected);
  const original=importedSection(selectedNode);
  const managed=selectedManaged();
  const selected=managed??original?.value??importedBlock(selectedNode);
  if(!selected||state.preview)return null;
  const value=structuredClone(selected), section=Array.isArray(value.blocks);
  const ids=original?.keys??(section?managedSectionIds(value):[value.id]);
  const changes=Object.fromEntries(ids.filter(id=>state.doc.changes[id]).map(id=>[id,structuredClone(state.doc.changes[id])]));
  const canvasText=original||managed?copiedCanvasText(selectedNode):[];
  if(original){
    value.id='new-'+crypto.randomUUID();
    const mapped=new Map(ids.map((id,index)=>[id,index?value.id+'-i'+index:value.id]));
    return {section,value,changes:Object.fromEntries(ids.flatMap(id=>changes[id]?[[mapped.get(id),changes[id]]]:[])),
      ...(canvasText.length?{canvasText:rekeyCanvasText(canvasText,mapped,null,value.id.replace(/^new-/,'copy-'))}:{})};
  }
  if(!managed){
    const patch=changes[value.id]??={};
    delete patch.locked;
    if(!['link','button','image','video'].includes(value.type)&&!patch.richText){
      const runs=richRuns(selectedNode);
      if(runs.length<=160&&runs.some(run=>run.marks||run.href))patch.richText=runs;
    }
  }
  return {section,value,changes,...(canvasText.length?{canvasText}:{})};
}
function copySelection(){
  const snapshot=snapshotSelection();
  if(!snapshot)return false;
  clipboard=snapshot;
  const allowed=canPaste(clipboard);
  $('paste').disabled=!allowed;
  $('paste-section').disabled=!clipboard.section||!allowed;
  return true;
}
function canPaste(snapshot){
  if(!snapshot||!state.doc||state.preview)return false;
  if(Object.keys(state.doc.changes).length+Object.keys(snapshot.changes).length>900)return false;
  if(Object.keys(state.doc.canvasCopy??{}).length+(snapshot.canvasText?.length??0)>1500)return false;
  if(snapshot.section)return state.doc.sections.length<60&&sections().length<150;
  const destination=findBlock(state.selected)?.section??state.doc.sections.find(item=>item.id===state.selected);
  return Boolean(destination&&!destination.imported&&destination.blocks.length<50&&!isLocked(nodeFor(destination.id)));
}
function pasteSelection(snapshot=clipboard){
  if(!canPaste(snapshot))return false;
  const value=structuredClone(snapshot.value);
  const found=findBlock(state.selected);
  const destination=found?.section??state.doc.sections.find(item=>item.id===state.selected);
  edit(()=>{
    const copyIds=new Map();
    const rekey=item=>{
      const old=item.id;
      item.id='new-'+crypto.randomUUID();
      copyIds.set(old,item.id);
      if(snapshot.changes[old])state.doc.changes[item.id]=structuredClone(snapshot.changes[old]);
    };
    const oldRoot=value.id;
    rekey(value);
    if(value.imported){
      for(let index=1;index<value.imported.count;index++){
        copyIds.set(oldRoot+'-i'+index,value.id+'-i'+index);
        const prior=snapshot.changes[oldRoot+'-i'+index];
        if(prior)state.doc.changes[value.id+'-i'+index]=structuredClone(prior);
      }
    }
    if(snapshot.section){
      for(const item of [...value.blocks,...(value.groups??[])])rekey(item);
      for(const group of value.groups??[])group.members=group.members.map(id=>copyIds.get(id));
      const order=sections().map(node=>node.dataset.pageSection);
      const selected=nodeFor(state.selected)?.closest('[data-page-section]')?.dataset.pageSection;
      order.splice(selected?order.indexOf(selected)+1:order.length,0,value.id);
      state.doc.sections.push(value);
      state.doc.order=order;
    }else destination.blocks.splice(found?found.index+1:destination.blocks.length,0,value);
    if(Array.isArray(snapshot.canvasText)&&snapshot.canvasText.length){
      const prefix=id=>id.replace(/^new-/,'copy-');
      const copies=rekeyCanvasText(snapshot.canvasText,copyIds,value.imported?prefix(oldRoot):null,value.imported?prefix(value.id):null);
      const overrides=state.doc.canvasCopy??={};
      for(const record of copies)overrides[canvasCopyKey(record.path,record.source)]=record.text;
    }
    selection.clear();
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
  for(const item of menu.querySelectorAll('[data-layer-action]')){
    const control=$(item.dataset.layerAction);
    item.textContent=control.textContent;
    item.disabled=selection.size!==1||control.disabled;
  }
  const nodes=selectionNodes();
  const canMultiAlign=nodes.length>=2&&nodes.length===selection.size;
  const canGapAlign=nodes.length>=3&&nodes.length===selection.size;
  const canSingleAlign=nodes.length===1&&selection.size===1&&!nodes[0].matches('main > section[data-page-section]');
  for(const item of menu.querySelectorAll('[data-align-action]')){
    const isGap=item.dataset.alignAction.startsWith('gap');
    const enabled=isGap?canGapAlign:(canMultiAlign||canSingleAlign);
    item.disabled=!enabled;
    item.title=enabled?'':(isGap?'Select 3 or more elements to distribute':'Select an unlocked element to align');
  }
  menu.showPopover();
  menu.style.left=Math.max(4,Math.min(x,innerWidth-menu.offsetWidth-4))+'px';
  menu.style.top=Math.max(4,Math.min(y,innerHeight-menu.offsetHeight-4))+'px';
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
  if(button.dataset.layerAction)$(button.dataset.layerAction).click();
  else if(button.dataset.alignAction)alignSelection(button.dataset.alignAction);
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
$('paste-section').addEventListener('click',()=>{if(clipboard?.section&&pasteSelection())chooseTool('layers');});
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
    const {section,index}=found;
    const group=parentGroup(section,state.selected);
    const items=group?.members??section.blocks;
    const position=group?items.indexOf(state.selected):index;
    if(!items[position+direction])return;
    edit(()=>{
      [items[position+direction],items[position]]=[items[position],items[position+direction]];
    });
  });
}
function articleFonts(){
  // Adding an uploaded face must not rebuild the writing surface or move the caret.
  const faces=new Set([...canvasDoc.fonts].map(face=>face.family));
  for(const {kind,path} of assetList){
    if(kind!=='font'||!isFont(path)||faces.has(fontAlias(path)))continue;
    canvasDoc.fonts.add(new FontFace(fontAlias(path),'url("'+mediaUrl(path)+'")',{weight:'100 900',display:'swap'}));
  }
}
function userFonts(){return assetList.filter(item=>item.kind==='font'&&!item.archived).map(item=>option(item.name,item.path));}
function assetOptions(input,kind,selected,placeholder){
  const archived=assetList.find(item=>item.path===selected&&item.kind===kind&&item.archived)?.path;
  let cached=assetOptionCache.get(input);
  if(!cached){
    const label=input.closest('label');
    const title=label?.textContent.trim()||'Asset';
    const trigger=button('',()=>{if(!input.disabled)openMedia({input,kind:cached.kind,placeholder:cached.placeholder});});
    trigger.className='asset-choice';
    trigger.setAttribute('aria-haspopup','dialog');
    trigger.setAttribute('aria-controls','media-dialog');
    input.classList.add('visually-hidden');
    input.tabIndex=-1;
    input.after(trigger);
    input.addEventListener('focus',()=>trigger.focus());
    input.addEventListener('change',()=>renderAssetChoice(input));
    new MutationObserver(()=>{trigger.disabled=input.disabled;}).observe(input,{attributes:true,attributeFilter:['disabled']});
    cached={trigger,title};
    assetOptionCache.set(input,cached);
  }
  if(cached.assets!==assetList||cached.kind!==kind||cached.placeholder!==placeholder||cached.archived!==archived){
    const options=assetList.filter(item=>item.kind===kind&&(!item.archived||item.path===archived));
    input.replaceChildren(option(placeholder,''),...options.map(item=>option(item.name,item.path)));
    Object.assign(cached,{assets:assetList,kind,placeholder,archived});
  }
  // A slow or unavailable library must never clear an existing asset on save.
  if(selected&&![...input.options].some(item=>item.value===selected))input.append(option(selected,selected));
  input.value=selected??'';
  renderAssetChoice(input);
}
function renderAssetChoice(input){
  const cached=assetOptionCache.get(input);
  if(!cached)return;
  const item=assetList.find(asset=>asset.path===input.value);
  const title=item?.name??(input.value||cached.placeholder);
  cached.trigger.disabled=input.disabled;
  if(cached.shown===item&&cached.shownTitle===title)return;
  cached.shown=item;cached.shownTitle=title;
  const text=document.createElement('span');text.textContent=title;
  cached.trigger.replaceChildren(...(item?[assetThumbnail(item)]:[]),text);
  cached.trigger.setAttribute('aria-label',cached.title+': '+title);
}
const mediaDialog=$('media-dialog'),mediaBrowser=mediaDialog.querySelector('.media-browser');
const currentAsset=()=>assetList.find(item=>item.file===selectedAsset);
function mediaDetailsChanged(){
  if(!mediaDialog.open)return false;
  const asset=currentAsset();
  return Boolean(asset&&!asset.bundled&&($('media-name').value!==asset.name||$('media-alt').value!==asset.alt));
}
async function saveMediaDetails(archive=false){
  const asset=currentAsset();
  if(!asset||asset.bundled||mediaBrowser.inert||state.busy)return false;
  const name=$('media-name').value.trim();
  if(!name){
    $('media-status').textContent='Enter an asset name before saving.';
    $('media-metadata').open=true;
    $('media-name').focus();
    return false;
  }
  mediaBrowser.inert=true;
  $('media-status').textContent='Saving…';
  try{
    const updated=await request('media-library',{file:asset.file,name,alt:$('media-alt').value,
      archived:archive?!asset.archived:asset.archived});
    // Ignore a library read that started before this save.
    mediaRequest=null;
    setMediaAssets(assetList.map(item=>item.file===asset.file?{...item,...updated}:item));
    $('media-status').textContent='Asset updated.';
    return true;
  }catch(error){
    $('media-status').textContent=error.message;
    return false;
  }finally{mediaBrowser.inert=false;}
}
async function leaveMediaDetails(){
  if(mediaBrowser.inert)return false;
  if(!mediaDetailsChanged())return true;
  const choice=await confirmAction('Save asset details?',
    'You edited the name or description of “'+currentAsset().name+'”.','Save and continue','Discard changes');
  if(choice==='alternate'){showAsset(selectedAsset);return true;}
  return choice&&saveMediaDetails();
}
function setMediaAssets(assets,preserveEdits=false){
  assetList=assets;
  composer?.updateFonts();
  if(composer&&canvasDoc)articleFonts();
  assetOptions($('article-cover'),'image',$('article-cover').value,'No cover image');
  if(mediaDialog.open){
    showAssetList();
    if(!preserveEdits&&selectedAsset)showAsset(selectedAsset);
  }
}
let mediaRequest;
function reloadMedia(){
  if(mediaRequest)return mediaRequest;
  const pending=request('media-library').then(result=>{
    if(mediaRequest!==pending)return;
    $('media-upload-field').hidden=!result.uploads;
    $('media-retry').hidden=true;
    setMediaAssets(result.assets,mediaDetailsChanged());
  }).finally(()=>{if(mediaRequest===pending)mediaRequest=null;});
  mediaRequest=pending;
  return pending;
}
async function browseMedia(){
  $('media-retry').hidden=true;
  $('media-status').textContent='Loading media…';
  try{
    await reloadMedia();
    $('media-status').textContent='';
    if(mediaPicker&&!selectedAsset)showAsset(assetList.find(item=>item.path===mediaPicker.input.value)?.file);
  }catch{
    $('media-status').textContent='Could not load the media library. You can keep editing the page.';
    $('media-retry').hidden=false;
  }
}
$('media-retry').onclick=browseMedia;
function visibleAssets(){
  const query=$('media-filter').value.trim().toLowerCase(),kind=$('media-kind').value;
  const items=assetList.filter(item=>(kind==='archived'?item.archived:!item.archived&&(!kind||item.kind===kind))&&
    (!query||(item.name+' '+item.alt).toLowerCase().includes(query)));
  const sort=$('media-sort').value;
  if(sort==='name')items.sort((a,b)=>a.name.localeCompare(b.name));
  if(sort==='size')items.sort((a,b)=>(b.bytes??0)-(a.bytes??0));
  return items;
}
function showBulkCount(){
  $('media-bulk-count').textContent=bulkAssets.size?bulkAssets.size+' selected':'';
  for(const action of ['archive','restore'])$('media-bulk-'+action).disabled=!bulkAssets.size;
  $('media-clear').disabled=!bulkAssets.size;
}
$('media-select-visible').onclick=()=>{
  for(const item of visibleAssets())if(!item.bundled&&bulkAssets.size<100)bulkAssets.add(item.file);
  showAssetList();
};
$('media-clear').onclick=()=>{bulkAssets.clear();showAssetList();};
function showAssetList(){
  showBulkCount();
  const items=visibleAssets();
  if(!items.length){
    $('media-results').textContent=$('media-filter').value.trim()?'No matching assets.':'No assets in this view.';
    return;
  }
  $('media-results').replaceChildren(...items.map(item=>{
    const control=button(item.name,async()=>{
      if(item.file!==selectedAsset&&await leaveMediaDetails())showAsset(item.file);
    });
    control.dataset.mediaFile=item.file;
    control.prepend(assetThumbnail(item));
    if(item.file===selectedAsset)control.setAttribute('aria-pressed','true');
    if(mediaPicker||insertingMedia)return control;
    const row=document.createElement('div'), check=document.createElement('input');
    row.className='media-row';check.type='checkbox';check.checked=bulkAssets.has(item.file);
    check.disabled=Boolean(item.bundled);
    if(item.bundled)check.title='Built-in asset (cannot be archived)';
    check.setAttribute('aria-label','Select '+item.name);
    check.onchange=()=>{
      if(check.checked&&bulkAssets.size>=100){
        check.checked=false;
        $('media-status').textContent='Select up to 100 uploads per batch.';
      }else if(check.checked)bulkAssets.add(item.file);else bulkAssets.delete(item.file);
      showBulkCount();
    };
    row.append(check,control);return row;
  }));
}
function showAsset(file){
  const list=$('media-results');
  list.querySelector('button[aria-pressed=true]')?.removeAttribute('aria-pressed');
  if(file)list.querySelector('[data-media-file="'+CSS.escape(file)+'"]')?.setAttribute('aria-pressed','true');
  selectedAsset=file;
  const asset=currentAsset();
  $('media-selection').hidden=!asset;
  if(!asset)return;
  $('media-details').textContent=[{video:'Video',image:'Image',font:'WOFF2 font'}[asset.kind],asset.width&&asset.height?asset.width+' × '+asset.height:'',
    asset.bytes?(asset.bytes/1024).toFixed(1)+' KB':'',asset.archived?'Archived':''].filter(Boolean).join(' · ');
  $('media-name').value=asset.name;
  $('media-alt').value=asset.alt;
  $('media-name').disabled=$('media-alt').disabled=$('media-save').disabled=$('media-archive').disabled=asset.bundled;
  const insert=!state.preview&&asset.kind!=='font'&&(insertingMedia||composer&&!nodeFor(state.selected)?.matches('img,video'));
  $('media-use').textContent=mediaPicker?(mediaPicker.input.id==='article-cover'?'Set cover image':'Choose '+asset.kind):insert?'Insert '+asset.kind:'Use selected asset';
  $('media-use').disabled=asset.archived||(mediaPicker?asset.kind!==mediaPicker.kind||mediaPicker.input.disabled:
    asset.kind==='font'||isLocked(nodeFor(state.selected))||!insert&&!nodeFor(state.selected)?.matches(asset.kind==='video'?'video':'img'));
  $('media-archive').textContent=asset.archived?'Restore to library':'Archive';
}
function openMedia(picker=null,insertKind='',replaceKind=''){
  mediaPicker=picker;insertingMedia=Boolean(insertKind);
  const kind=picker?.kind??(insertKind||replaceKind);
  $('media-kind').value=kind;
  $('media-kind').disabled=Boolean(kind);
  $('media-title').textContent=picker?.input.id==='article-cover'?'Choose cover image':kind?'Choose '+kind:'Media library';
  $('media-clear-choice').hidden=!picker||picker.input.required||!picker.input.value||picker.input.id==='image';
  $('media-bulk-count').closest('details').hidden=Boolean(kind);
  $('media-file').accept=kind==='image'?'image/png,image/jpeg,image/webp,image/avif':kind==='video'?'video/mp4':'image/png,image/jpeg,image/webp,image/avif,video/mp4,font/woff2,.woff2';
  $('media-status').textContent='';
  $('media-filter').value='';
  bulkAssets.clear();
  $('media-metadata').open=false;
  mediaDialog.showModal();
  showAsset(picker?assetList.find(item=>item.path===picker.input.value)?.file:null);
  showAssetList();
  browseMedia();
}
function applyMediaChoice(path){
  const picker=mediaPicker;
  if(!picker||picker.input.disabled||!picker.input.isConnected)return;
  mediaDialog.close();
  assetOptions(picker.input,picker.kind,path,picker.placeholder);
  picker.input.dispatchEvent(new Event('change',{bubbles:true}));
}
$('media-open').addEventListener('click',()=>openMedia());
$('media-clear-choice').onclick=async()=>{if(await leaveMediaDetails())applyMediaChoice('');};
mediaDialog.addEventListener('close',()=>{
  if(!mediaDialog.open){insertingMedia=false;mediaPicker=null;}
});
async function closeMedia(){
  if(await leaveMediaDetails())mediaDialog.close();
}
$('media-close').onclick=closeMedia;
mediaDialog.addEventListener('cancel',event=>{event.preventDefault();closeMedia();});
$('media-filter').addEventListener('input',showAssetList);
$('media-kind').addEventListener('change',showAssetList);
$('media-sort').addEventListener('change',showAssetList);
for(const action of ['archive','restore'])$('media-bulk-'+action).onclick=async()=>{
  if(!await leaveMediaDetails())return;
  return task(async()=>{
    try{
      const {count}=await request('media-batch',{files:[...bulkAssets],archived:action==='archive'});
      bulkAssets.clear();await reloadMedia();
      $('media-status').textContent=count+(action==='archive'?' archived.':' restored.');
    }catch(error){$('media-status').textContent=error.message;}
  });
};
$('media-file').addEventListener('change',()=>{
  const files=[...$('media-file').files];
  if(!files.length)return;
  task(async()=>{
    const failures=[];
    const picker=mediaPicker;
    let last;
    for(const [index,file] of files.entries()){
      try{
        $('media-status').textContent='Uploading '+(index+1)+' of '+files.length+'…';
        const response=await fetch('./upload',{method:'POST',body:file,signal:AbortSignal.timeout(55000),
          headers:{'Content-Type':/\.woff2$/i.test(file.name)?'font/woff2':file.type||'application/octet-stream','X-TMC-Media-Name':encodeURIComponent(file.name)}});
        const result=await response.json().catch(()=>null);
        if(!response.ok)throw Error(result?.error||'Upload failed.');
        if(!picker||result.kind===picker.kind)last=result.file;
      }catch(error){failures.push(file.name+' ('+error.message+')');}
    }
    await reloadMedia();
    if(last&&mediaDialog.open&&mediaPicker===picker&&!mediaDetailsChanged())showAsset(last);
    $('media-status').textContent=failures.length?'Some files could not be uploaded. '+failures.join('; '):files.length+' uploaded.';
    $('media-file').value='';
  });
});
$('media-use').addEventListener('click',async()=>{
  if(!await leaveMediaDetails())return;
  const asset=currentAsset();
  if(!asset||$('media-use').disabled)return;
  if(mediaPicker){applyMediaChoice(asset.path);return;}
  if(insertingMedia||composer&&!nodeFor(state.selected)?.matches('img,video')){
    mediaDialog.close();
    insertBlock(asset.kind);
    return;
  }
  edit(()=>{const patch=getPatch();delete patch.crop;patch.src=asset.path;if(asset.alt)patch.alt=asset.alt;});
  mediaDialog.close();
});
$('media-save').onclick=()=>saveMediaDetails();
$('media-archive').onclick=()=>saveMediaDetails(true);
let cropEditor;
const cropDialog=$('crop-dialog'),cropStage=$('crop-stage');
const fullCrop={x:0,y:0,w:100,h:100,fx:50,fy:50};
const cropInputs=Object.fromEntries(Object.entries({x:'Left',y:'Top',w:'Width',h:'Height',fx:'Focal point X',fy:'Focal point Y'}).map(([key,title])=>{
  const label=document.createElement('label'), input=document.createElement('input');
  input.type='range';input.min=['w','h'].includes(key)?'5':'0';input.max='100';input.step='1';
  input.addEventListener('input',()=>{cropEditor.box[key]=Number(input.value);drawCrop();});
  label.append(title,input);
  $('crop-controls').append(label);
  return [key,input];
}));
const limit=(number,min,max)=>Math.max(min,Math.min(max,Math.round(number)));
function drawCrop(){
  const {box}=cropEditor;
  box.x=limit(box.x,0,95);box.y=limit(box.y,0,95);
  box.w=limit(box.w,5,100-box.x);box.h=limit(box.h,5,100-box.y);
  const frame=$('crop-box').style;
  for(const [property,key] of [['left','x'],['top','y'],['width','w'],['height','h']])frame[property]=box[key]+'%';
  $('focal-marker').style.left=box.fx+'%';$('focal-marker').style.top=box.fy+'%';
  for(const [key,input] of Object.entries(cropInputs))input.value=String(box[key]);
}
$('crop-open').onclick=()=>{
  const id=state.selected,patch=state.doc.changes[id];
  cropEditor={id,path:state.path,source:patch?.crop?.source??patch?.src??nodeFor(id).dataset.mediaSource,
    box:{...(patch?.crop?.box??fullCrop)}};
  cropStage.querySelector('img').src=mediaUrl(cropEditor.source);
  $('crop-status').textContent='';
  drawCrop();cropDialog.showModal();
};
$('crop-cancel').onclick=()=>cropDialog.close();
$('crop-reset').onclick=()=>{cropEditor.box={...fullCrop};drawCrop();};
cropStage.addEventListener('pointerdown',event=>{
  if(event.button!==0)return;
  event.preventDefault();
  const bounds=cropStage.getBoundingClientRect();
  const point=e=>[limit((e.clientX-bounds.left)/bounds.width*100,0,100),limit((e.clientY-bounds.top)/bounds.height*100,0,100)];
  const origin=point(event), prior={...cropEditor.box};
  const corner=event.target.dataset.corner;
  const moving=event.target===$('crop-box');
  cropStage.setPointerCapture(event.pointerId);
  const move=e=>{
    const [x,y]=point(e),b=cropEditor.box;
    if(corner){
      const right=prior.x+prior.w,bottom=prior.y+prior.h;
      b.x=corner.includes('w')?limit(x,0,right-5):prior.x;
      b.y=corner.includes('n')?limit(y,0,bottom-5):prior.y;
      b.w=corner.includes('e')?limit(x-prior.x,5,100-prior.x):right-b.x;
      b.h=corner.includes('s')?limit(y-prior.y,5,100-prior.y):bottom-b.y;
    }else if(moving){
      b.x=limit(prior.x+x-origin[0],0,100-prior.w);b.y=limit(prior.y+y-origin[1],0,100-prior.h);
    }else{
      b.fx=limit((x-b.x)*100/b.w,0,100);b.fy=limit((y-b.y)*100/b.h,0,100);
    }
    drawCrop();
  };
  if(!corner&&!moving)move(event);
  cropStage.addEventListener('pointermove',move);
  cropStage.addEventListener('lostpointercapture',()=>cropStage.removeEventListener('pointermove',move),{once:true});
});
$('crop-apply').onclick=()=>task(async()=>{
  try{
    const {id,path,source,box}=structuredClone(cropEditor);
    const cut=box.x||box.y||box.w<100||box.h<100;
    $('crop-status').textContent='Preparing image…';
    const asset=cut?await request('crop',{source,box}):null;
    if(asset)await reloadMedia();
    if(path!==state.path||isLocked(nodeFor(id)))return;
    edit(()=>{
      const patch=state.doc.changes[id]??={};
      const appearance=(patch.styles??={})[state.view]??={};
      if(asset||patch.crop)patch.src=asset?'/uploads/'+asset.file:source;
      if(cut||box.fx!==50||box.fy!==50){
        patch.crop={source,box};
        appearance.objectPosition=box.fx+'% '+box.fy+'%';
      }else{
        delete patch.crop;
        delete appearance.objectPosition;
      }
    });
    cropDialog.close();
  }catch(error){$('crop-status').textContent=error.message;}
});
let globalVersion=0,globalRevision=0,designDraft;
const globalFields=['header','footer','brand','surface','text','headings','body','radius','spacing','logo','headerDesktopPadding','headerMobilePadding'];

const fonts=['gloock','instrument-sans','system-ui'];
let readRegion={},readTypography,readWidgetCopy,readFaq,readNavigation,readEventCard;

function widgetCopyEditor(overrides={}){
  const root=$('global-widget-copy');root.replaceChildren();const groups=[];
  for(const [group,fields] of Object.entries(widgetCopyDefaults)){
    const details=document.createElement('details');details.className='fields';
    const summary=document.createElement('summary');summary.textContent={contact:'Contact form',application:'Membership application',faq:'FAQ labels',footer:'Footer content',galleries:'Event gallery labels',videos:'Video labels',home:'Homepage impact and next event',events:'Event links and dialogs',feedback:'Form feedback and security messages',measurement:'Website measurement and privacy',eventPage:'Public event pages'}[group];
    details.append(summary);root.append(details);const inputs=[];
    for(const [key,original] of Object.entries(fields)){
      const label=key.replace(/([A-Z])/g,' $1').replace(/^./,char=>char.toUpperCase());
      const input=control(details,label,overrides[group]?.[key]??original,{length:600});
      inputs.push([key,input,original]);
    }
    groups.push([group,inputs]);
  }
  return ()=>{const copy={};for(const [group,fields] of groups){
    const changes={};for(const [key,input,original] of fields)if(input.value!==original)changes[key]=input.value;
    if(Object.keys(changes).length)copy[group]=changes;
  }return Object.keys(copy).length?copy:undefined;};
}
function faqEditor(groups, selectedTitle, defaults){
  const root=$('global-faq');
  let home=homepageQuestions(groups);
  let restored=false;
  function unfeature(item){
    const index=home.indexOf(item);
    if(index>=0)home.splice(index,1);
  }
  let group=groups.find(group=>group.questions.some(item=>item.title===selectedTitle))??groups[0];
  let current=group.questions.find(item=>item.title===selectedTitle)??group.questions[0];

  function actions(...buttons){
    const row=document.createElement('div');
    row.className='inline';
    row.append(...buttons);
    root.append(row);
  }
  function moves(list,item,name,refresh){
    const index=list.indexOf(item);
    return [-1,1].map(step=>{
      const next=index+step;
      const move=button('Move '+name+(step<0?' up':' down'),()=>{
        [list[index],list[next]]=[list[next],item];
        refresh();
      });
      move.disabled=index<0||!list[next];
      return move;
    });
  }
  function render(focus='Category'){
    root.replaceChildren();
    const fields=new Map();
    function field(label,value,options){
      const input=control(root,label,value,options);
      fields.set(label,input);
      return input;
    }
    if(defaults?.faq){
      const status=document.createElement('p');
      status.textContent=(defaults.faqPublishedMatches?'Published FAQ matches repository defaults.':'Published FAQ differs from repository defaults.')+' '+
        (restored?'Repository defaults loaded into this unsaved draft. Save or publish to apply them.':
        defaults.faqDraftMatches?'Saved FAQ draft matches repository defaults.':'Saved FAQ draft differs from repository defaults.');
      root.append(status);
      const restore=button('Load repository FAQ defaults',()=>{
        if(!confirm('Replace the FAQ questions, answers, categories and homepage order in this draft with the repository defaults? Other site settings will not change. Nothing is published until you publish.'))return;
        groups.splice(0,groups.length,...structuredClone(defaults.faq));
        home=homepageQuestions(groups);
        group=groups[0];current=group.questions[0];restored=true;
        render();
      });
      root.append(restore);
    }
    const categoryOptions=groups.map(({id,label})=>[label||'New category',id]);
    const category=field('Category',group.id,{values:categoryOptions});
    category.onchange=()=>{
      group=groups[category.selectedIndex];
      current=group.questions[0];
      render();
    };
    const name=field('Category name',group.label,{length:100});
    name.oninput=()=>{
      group.label=name.value;
      category.selectedOptions[0].textContent=name.value||'New category';
      const destination=fields.get('Move to category');
      if(destination)destination.selectedOptions[0].textContent=category.selectedOptions[0].textContent;
    };
    const add=button('Add category',()=>{
      group={id:crypto.randomUUID(),label:'',questions:[]};
      groups.push(group);
      current=null;
      render('Category name');
    });
    add.disabled=groups.length>=50;
    const remove=button('Remove category',()=>{
      if(group.questions.length&&!confirm('Remove this category and all its questions from both pages?'))return;
      group.questions.forEach(unfeature);
      groups.splice(groups.indexOf(group),1);
      group=groups[0];
      current=group.questions[0];
      render();
    });
    remove.disabled=groups.length===1;
    actions(...moves(groups,group,'category',()=>render()),add,remove);

    const list=group.questions;
    const select=field('Questions in this category',list.indexOf(current),{
      values:list.map((item,i)=>[item.title||'New question',String(i)])
    });
    select.disabled=!list.length;
    select.onchange=()=>{current=list[select.selectedIndex];render('Questions in this category');};
    const create=button('Add question',()=>{
      current={title:'',answer:''};
      list.push(current);
      render('Question');
    });
    create.disabled=list.length>=200;
    const drop=button('Remove question',()=>{
      if(current.title&&!confirm('Remove this question from both pages?'))return;
      const index=list.indexOf(current);
      unfeature(current);
      list.splice(index,1);
      current=list[index]??list.at(-1);
      render('Questions in this category');
    });
    drop.disabled=!current;
    actions(...moves(list,current,'question',()=>render('Questions in this category')),create,drop);
    if(current){
      const title=field('Question',current.title,{multiline:true,length:1000});
      title.oninput=()=>{
        current.title=title.value;
        select.selectedOptions[0].textContent=current.title||'New question';
        if(home.includes(current))order.options[home.indexOf(current)].textContent=select.selectedOptions[0].textContent;
      };
      const answer=field('Answer',current.answer,{multiline:true,length:10000});
      answer.rows=6;
      answer.oninput=()=>{current.answer=answer.value;};
      const destination=field('Move to category',group.id,{values:categoryOptions});
      destination.onchange=()=>{
        list.splice(list.indexOf(current),1);
        group=groups[destination.selectedIndex];
        group.questions.push(current);
        render('Move to category');
      };
      const featured=field('Show on homepage',home.includes(current),{type:'checkbox'});
      featured.onchange=()=>{
        if(featured.checked)home.push(current);
        else unfeature(current);
        render('Show on homepage');
      };
    }
    const order=field('Homepage order',home.indexOf(current),{
      values:home.map((item,i)=>[item.title||'New question',String(i)])
    });
    order.size=Math.min(6,Math.max(2,home.length));
    order.disabled=!home.length;
    order.selectedIndex=home.indexOf(current);
    order.onchange=()=>{
      current=home[order.selectedIndex];
      group=groups.find(group=>group.questions.includes(current));
      render('Homepage order');
    };
    actions(...moves(home,current,'homepage question',()=>render('Homepage order')));
    if(focus)fields.get(focus)?.focus();
  }
  render(null);
  return ()=>{
    const positions=new Map(home.map((item,index)=>[item,index+1]));
    for(const group of groups){
      if(!group.label.trim()||!group.questions.length)throw Error('Give every FAQ category a name and at least one question.');
      for(const item of group.questions){
        if(!item.title.trim()||!item.answer.trim())throw Error('Complete the question and answer in '+group.label+'.');
        item.homePosition=positions.get(item);
      }
    }
    return groups;
  };
}
function navigationEditor(saved){
  const root=$('global-navigation');
  root.replaceChildren();
  const custom=control(root,'Use a custom menu',Boolean(saved),{type:'checkbox'});
  const hint=document.createElement('p');
  hint.textContent='Automatic links follow each page’s navigation settings. Turn on a custom menu to reorder links or add dropdowns.';
  const editor=document.createElement('div');
  editor.className='fields';
  root.append(hint,editor);
  const paths=$('navigation-paths');
  paths.replaceChildren(...state.pages.filter(page=>['public','unlisted'].includes(page.visibility)&&page.path!=='/error404')
    .map(page=>option(page.title,page.path)));
  const sorters=[];
  designDialog.addEventListener('close',()=>sorters.forEach(sorter=>sorter.destroy()),{once:true});
  function links(parent,items,nested){
    const list=document.createElement('ol');
    list.className='menu-links';
    const limit=nested?12:18;
    const add=button(nested?'Add dropdown link':'Add menu link',()=>append({label:'',href:''}).focus());
    parent.append(list,add);
    const refresh=()=>{
      add.disabled=list.children.length>=limit;
      for(const row of list.children){
        row.querySelector('[data-step="-1"]').disabled=!row.previousElementSibling;
        row.querySelector('[data-step="1"]').disabled=!row.nextElementSibling;
      }
    };
    function append(item){
      const row=document.createElement('li');
      const fields=document.createElement('div'),actions=document.createElement('div');
      fields.className='menu-fields';actions.className='inline';
      const label=control(fields,'Link text',item.label,{length:100,required:true});
      const href=control(fields,'Destination',item.href,{length:1800,required:true});
      href.placeholder='Choose page or enter URL';
      href.setAttribute('list',paths.id);
      const grip=document.createElement('span');
      grip.textContent='⠿';grip.className='menu-grip';grip.title='Drag to reorder';
      actions.append(grip);
      for(const step of [-1,1]){
        const move=button(step<0?'Up':'Down',()=>{
          if(step<0)row.previousElementSibling.before(row);
          else row.nextElementSibling.after(row);
          refresh();label.focus();
        });
        move.dataset.step=step;
        actions.append(move);
      }
      actions.append(button('Remove',()=>{
        if(row.querySelector('li')&&!confirm('Remove this link and its dropdown links?'))return;
        row.remove();refresh();add.focus();
      }));
      list.append(row);row.append(fields,actions);
      const children=nested?null:links(row,item.children??[],true);
      row.readLink=()=>{
        const text=label.value.trim(),url=href.value.trim();
        if(!text||!safeLink(url))throw Error('Enter link text and a valid destination for each menu item.');
        return {label:text,href:url,...(children?{children:children()}: {})};
      };
      refresh();
      return label;
    }
    for(const item of items)append(item);
    sorters.push(window.Sortable.create(list,{handle:'.menu-grip',animation:140,onEnd:refresh}));
    return ()=>[...list.children].map(row=>row.readLink());
  }
  let read;
  custom.onchange=()=>{
    editor.hidden=!custom.checked;
    if(!custom.checked||read)return;
    const menu=canvasDoc?.querySelector('header nav[aria-label="Site"],header nav[aria-label="Site navigation"]');
    const defaults=[...menu?.querySelectorAll('a[href]')??[]].map(link=>({label:link.textContent.trim(),href:link.getAttribute('href')}));
    read=links(editor,saved??defaults,false);
  };
  custom.onchange();
  return ()=>{
    if(!custom.checked)return;
    const items=read();
    if(!items.length)throw Error('Add a menu link or turn off the custom menu.');
    return items;
  };
}
function regionEditor(position,saved){
  const parent=$(position+'-layout');parent.replaceChildren();
  const blockTypes=[['Logo','logo'],['Navigation','menu'],['Social links','socials'],['Text','text'],['Link or button','link'],['Image','image']];
  const defaultBlocks=position==='header'?[{type:'logo',align:'start'},{type:'menu',align:'end'}]:
    [{type:'logo',align:'start'},{type:'menu',align:'start'},{type:'socials',align:'end'}];
  const value=saved??{layout:'row',mobile:'stack',align:'space-between',width:1200,padding:20,gap:12,blocks:defaultBlocks};
  const enabled=control(parent,'Use a custom '+position,Boolean(saved),{type:'checkbox'});
  const design=document.createElement('div');design.className='fields';parent.append(design);
  enabled.onchange=()=>{design.hidden=!enabled.checked;};enabled.onchange();
  const layout=control(design,'Direction',value.layout,{values:[['Horizontal','row'],['Vertical','column']]});
  const mobile=control(design,'Mobile layout',value.mobile,{values:[['Stack','stack'],['Wrap','wrap']]});
  const align=control(design,'Distribute space',value.align,{values:['start','center','end','space-between']});
  const width=control(design,'Maximum content width',value.width,{type:'number',min:360,max:2000});
  const padding=control(design,'Padding',value.padding,{type:'number',min:0,max:96});
  const gap=control(design,'Gap',value.gap,{type:'number',min:0,max:96});
  const color=control(design,'Text color (hex)',value.color);
  const background=control(design,'Background color (hex)',value.background);
  const rows=document.createElement('div');rows.className='fields';design.append(rows);
  const items=structuredClone(value.blocks);
  const kind=control(design,'New layout block','text',{values:blockTypes});
  const add=button('Add layout block',()=>{
    const type=kind.value;
    const defaults={text:{text:'New text'},link:{text:'New link',href:'/'},image:{src:'',alt:''}};
    items.push({type,align:'start',...defaults[type]});
    render();
  });
  design.append(add);
  function render(){
    rows.replaceChildren();
    add.disabled=items.length>=18;
    items.forEach((item,index)=>{
      const row=document.createElement('fieldset');row.className='fields';
      const legend=document.createElement('legend');
      legend.textContent=blockTypes.find(([,type])=>type===item.type)[0];row.append(legend);
      const alignment=control(row,'Block alignment',item.align,{values:['start','center','end']});
      alignment.onchange=()=>{item.align=alignment.value;};
      if(item.type==='text'||item.type==='link'){
        const text=control(row,'Text',item.text,{length:item.type==='link'?100:500});
        text.oninput=()=>{item.text=text.value;};
      }
      if(item.type==='link'){
        const href=control(row,'Destination',item.href,{length:1800});
        href.oninput=()=>{item.href=href.value;};
      }
      if(item.type==='image'){
        const src=control(row,'Image',item.src,{values:[]});
        assetOptions(src,'image',item.src,'Choose an image');
        src.onchange=()=>{item.src=src.value;};
        const alt=control(row,'Image description',item.alt,{length:350});
        alt.oninput=()=>{item.alt=alt.value;};
      }
      const actions=document.createElement('div');actions.className='inline';
      for(const direction of [-1,1]){
        const step=button(direction<0?'Move block up':'Move block down',()=>{
          [items[index],items[index+direction]]=[items[index+direction],item];render();
          rows.children[index+direction].querySelector('select').focus();
        });
        step.disabled=!items[index+direction];actions.append(step);
      }
      const remove=button('Remove layout block',()=>{items.splice(index,1);render();add.focus();});
      remove.disabled=items.length===1;actions.append(remove);row.append(actions);rows.append(row);
    });
  }
  render();
  return ()=>{
    if(!enabled.checked)return undefined;
    if([width,padding,gap].some(input=>!input.value||!input.checkValidity()))throw Error('Check the layout width and spacing.');
    return {layout:layout.value,mobile:mobile.value,align:align.value,width:Number(width.value),padding:Number(padding.value),gap:Number(gap.value),
      ...(color.value.trim()?{color:hexColor(color.value)}:{}),...(background.value.trim()?{background:hexColor(background.value)}:{}),blocks:items};
  };
}
function typographyEditor(value){
  const parent=$('global-typography');parent.replaceChildren();
  const groups=Object.entries({heading:'Headings',body:'Body',button:'Buttons',link:'Links'}).map(([role,title])=>{
    const details=document.createElement('details'),summary=document.createElement('summary');
    details.className='fields';summary.textContent=title;details.append(summary);parent.append(details);
    const settings=Object.entries({size:['Size in pixels',12,96,1],weight:['Weight',100,900,100],
      leading:['Line height',1,3,.05],spacing:['Letter spacing in pixels',-3,8,.1]}).map(([key,[title,min,max,step]])=>{
      const input=control(details,title,value?.[role]?.[key],{type:'number',min,max});input.step=String(step);
      return [key,input];
    });
    return [role,settings];
  });
  return ()=>{
    const presets={};
    for(const [role,fields] of groups){
      const rules={};
      for(const [key,input] of fields){
        if(!input.value)continue;
        if(!input.checkValidity())throw Error('Check the '+role+' typography settings.');
        rules[key]=Number(input.value);
      }
      if(Object.keys(rules).length)presets[role]=rules;
    }
    return Object.keys(presets).length?presets:undefined;
  };
}
function getGlobal(){
  const settings={};
  for(const key of ['donation','join','featuredVideos','albums','albumEvents']){
    if(designDraft[key])settings[key]=designDraft[key];
  }
  for(const name of globalFields){
    const input=$('global-'+name);
    if(!input.checkValidity())throw Error('Check the site appearance settings.');
    if(!input.value.trim())continue;
    settings[name]=['brand','surface','text'].includes(name)?hexColor(input.value):input.type==='number'?Number(input.value):input.value.trim();
  }
  const navigation=readNavigation();
  if(navigation)settings.navigation=navigation;
  settings.socials=$('social-links').value.split('\n').filter(line=>line.trim()).map(line=>{
    const separator=line.indexOf('|');
    if(separator===-1)throw Error('Enter each social label and URL separated by |.');
    return {label:line.slice(0,separator).trim(),href:line.slice(separator+1).trim()};
  });
  if($('global-sticky').checked)settings.stickyHeader=true;
  for(const position of ['header','footer']){
    const layout=readRegion[position]?.();
    if(layout)settings[position+'Layout']=layout;
  }
  settings.faq=readFaq();
  const widgetCopy=readWidgetCopy?.();
  if(widgetCopy)settings.widgetCopy=widgetCopy;
  const eventCard=readEventCard?.();
  if(eventCard)settings.eventCard=eventCard;
  const typography=readTypography?.();
  if(typography)settings.typography=typography;
  return settings;
}
function setGlobal(settings,selectedTitle,defaults){
  designDraft=structuredClone(settings);
  readNavigation=navigationEditor(settings.navigation);
  readFaq=faqEditor(settings.faq,selectedTitle,defaults);
  assetOptions($('global-logo'),'image',settings.logo,'Site default');
  for(const field of ['headings','body'])$('global-'+field).replaceChildren(
    option('Site default',''),...fonts.map(value=>option(value)),...userFonts());
  $('global-sticky').checked=Boolean(settings.stickyHeader);
  for(const position of ['header','footer'])readRegion[position]=regionEditor(position,settings[position+'Layout']);
  readTypography=typographyEditor(settings.typography);
  readWidgetCopy=widgetCopyEditor(settings.widgetCopy);
  const cardFields=['background','text','titleColor','border','borderWidth','radius','padding','shadow','hoverLift','imageFit','imageRatio','titleFont','titleSize','titleWeight','descriptionSize','buttonBackground','buttonText','buttonRadius','buttonTextSize'];
  readEventCard=()=>{
    const value={};
    for(const key of cardFields){
      const input=$('event-card-'+key);
      if(!input.value.trim())continue;
      if(['background','text','titleColor','border','buttonBackground','buttonText'].includes(key))value[key]=hexColor(input.value);
      else if(['borderWidth','radius','padding','hoverLift','buttonRadius','titleSize','titleWeight','descriptionSize','buttonTextSize'].includes(key)){
        if(!input.checkValidity())throw Error('Check the event card '+key+' setting.');
        value[key]=Number(input.value);
      }else value[key]=input.value;
    }
    return Object.keys(value).length?value:undefined;
  };
  for(const key of cardFields)$('event-card-'+key).value=settings.eventCard?.[key]??'';
  for(const name of globalFields){
    const input=$('global-'+name),property=settings[name];
    if(['headings','body'].includes(name)&&property&&![...input.options].some(item=>item.value===property)){
      input.append(option(property,property));
    }
    input.value=property??'';
  }
  $('social-links').value=(settings.socials??[]).map(({label,href})=>label+' | '+href).join('\n');
}
async function saveDesign(draft,settings){
  const result=await request('site-settings',{version:draft.version,settings});
  globalVersion=result.version;
  state.sharedPending=result.pending;
  designDraft=result.settings;
  if(canonicalDraft(draft.settings)!==canonicalDraft(result.settings)){
    remember(null,null,{before:draft.settings,after:result.settings});
    syncHistory();
  }
}

function reloadDesign(message='Shared draft saved'){
  const scroll=canvasDoc.defaultView.scrollY;
  const active=canvasDoc.querySelector('[data-faq-category][aria-pressed=true]')?.dataset.faqCategory;
  const list=canvasDoc.querySelector('.faq-questions:not([hidden])');
  const expanded=list?.querySelector('[aria-expanded=true]');
  const index=list&&[...list.querySelectorAll('[aria-expanded]')].indexOf(expanded);
  const root=canvasDoc.querySelector('main');
  const albums=[...root.querySelectorAll('.album-album')].map(album=>[...album.querySelectorAll('[data-slide]')].findIndex(item=>!item.hidden));
  importSources.clear();
  $('canvas').addEventListener('load',()=>{
    const tab=active&&canvasDoc.querySelector('[data-faq-category="'+CSS.escape(active)+'"]');
    if(tab&&!state.preview)showFaqControl(tab);
    const questions=canvasDoc.querySelector('.faq-questions:not([hidden])');
    if(!state.preview&&list&&questions&&(!active||tab)){
      const buttons=[...questions.querySelectorAll('[aria-expanded]')];
      const next=expanded?buttons.find(button=>button.textContent===expanded.textContent)??buttons[index]:null;
      const open=buttons.find(button=>button.getAttribute('aria-expanded')==='true');
      if(!expanded&&open)showFaqControl(open);
      else if(next&&next.getAttribute('aria-expanded')!=='true')showFaqControl(next);
    }
    canvasDoc.querySelectorAll('.album-album').forEach((album,i)=>{
      const slides=album.querySelectorAll('[data-slide]');
      const index=Math.min(albums[i]??0,slides.length-1);
      if(index<=0)return;
      slides.forEach((slide,j)=>slide.hidden=j!==index);
      album.querySelector('[data-counter]').textContent=(index+1)+' / '+slides.length;
    });
    canvasDoc.defaultView.scrollTo(0,scroll);
  },{once:true});
  openFrame();
  setStatus(message);
}

const designDialog=$('global-dialog');
let designBaseline;
function designChanged(){
  if(!designDialog.open)return false;
  try{return canonicalDraft(getGlobal())!==designBaseline;}
  catch{return true;} // Incomplete fields are also unsaved work.
}
async function closeDesign(){
  if(state.busy)return;
  if(designChanged()&&!await confirmAction('Discard site design changes?',
    'Your unsaved changes to shared settings will be lost.','Discard changes'))return;
  designDialog.close();
}
async function saveGlobal(){
  const settings=getGlobal();
  const fields=designDialog.querySelector('.fields');
  fields.inert=true;
  try{
    await saveDesign({version:globalVersion,settings:designDraft},settings);
    designBaseline=canonicalDraft(settings);
  }finally{fields.inert=false;}
  $('global-status').textContent='Site settings draft saved.';
}
function openSiteDesign(section,selectedTitle){
  return task(async()=>{
    const data=await request('site-settings?faq=true');
    globalVersion=data.version;globalRevision=data.revision;state.sharedPending=data.pending;setGlobal(data.settings,selectedTitle,data.defaults);
    $('global-status').textContent='';
    delete $('global-status').dataset.state;
    if(section)$('design-'+section).open=true;
    // Invalid legacy values must remain editable even if they would fail a new save.
    try{designBaseline=canonicalDraft(getGlobal());}catch{designBaseline=null;}
    designDialog.showModal();
    if(section==='faq')$('global-faq').querySelector(selectedTitle?'textarea':'select').focus();
    else if(section)$('global-'+section).focus();
  });
}
$('global-open').addEventListener('click',()=>openSiteDesign());
$('global-close').addEventListener('click',closeDesign);
designDialog.addEventListener('cancel',event=>{event.preventDefault();closeDesign();});
$('global-save').addEventListener('click',()=>task(async()=>{
  try{
    await saveGlobal();
    $('global-dialog').close();
    reloadDesign();
  }catch(error){$('global-status').textContent=error.message;}
}));
$('global-publish').addEventListener('click',()=>task(async()=>{
  if(!confirm('Publish these settings across the website?'))return;
  try{
    await saveGlobal();
    const result=await request('site-settings',{version:globalVersion,revision:globalRevision});
    state.revision=globalRevision=result.id;
    state.sharedPending=false;
    const message=result.changed.length?'Site settings published':'No shared changes to publish';
    $('global-status').textContent=message;
    $('global-status').dataset.state=result.changed.length?'success':'info';
    if(result.changed.length){
      lastPublishedAt=new Date().toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
      flashPublishedButton();
      const liveUrl=livePageHref();
      showToast('success','Site settings published','Changes are live across the website at '+lastPublishedAt+'.',liveUrl?{href:liveUrl,label:'View live site ↗'}:null);
    }
    reloadDesign(message);
  }catch(error){delete $('global-status').dataset.state;$('global-status').textContent=error.message;}
}));
document.addEventListener('keydown',saveShortcut,true);
document.addEventListener('keydown',keyboard);
window.addEventListener('beforeunload',event => { if (state.dirty||mediaDetailsChanged()||designChanged()||activeTextEdit?.changed?.()) event.preventDefault(); });
task(async () => {
  const index=await request('index');
  Object.assign(state,index);
  pageOptions();
  // The canvas can start without the library. Opening Media also retries a failed load.
  reloadMedia().catch(()=>{$('media-retry').hidden=false;});
  $('article-categories').append(...state.categories.map(category=>option(category.label,category.slug)));
  sectionSortable=window.Sortable.create($('sections'),{
    handle:'.sort-handle', animation:160,
    onMove:event=>!isLocked(nodeFor(event.related.dataset.id)),
    onEnd:()=>{
      const current=sections().map(node=>node.dataset.pageSection);
      const moving=sectionSortable.toArray().filter(id=>!isLocked(nodeFor(id)));
      const order=reorderSlots(current,moving);
      if(!order)return showTree();
      edit(()=>{state.doc.order=order;});
    }
  });
  if(matchMedia('(max-width:760px)').matches)setupViewport('mobile');
  else if(compactWorkspace.matches&&innerWidth<=1023)setupViewport('tablet');
  const requested=new URLSearchParams(location.search).get('page');
  await loadPage(state.pages.some(page=>page.id===requested)?requested:'/');
  const tool=new URLSearchParams(location.search).get('tool');
  if(tool==='articles')$('articles-open').click();
  if(tool==='forms')openInbox();
});

const toolLabels={layers:'Elements',pages:'Pages',insert:'Add',history:'History'};
function chooseTool(tool){
  if(workspaceMode()){
    const close=!$('left-panel').hidden&&!$('tool-'+tool).hidden;
    closeWorkspacePanels();
    if(close)return;
  }
  if(tool==='insert')loadTemplates().catch(error=>setStatus(error.message,true));
  if($('left-panel').hidden)$('toggle-left').click();
  for(const control of document.querySelectorAll('[data-tool]')){
    const active=control.dataset.tool===tool;
    control.setAttribute('aria-pressed',String(active));
    $('tool-'+control.dataset.tool).hidden=!active;
  }
  if(composer&&tool==='layers')showTree();
  $('tool-heading').textContent=toolLabels[tool];
  $('more-tools').open=false;
}
for(const control of document.querySelectorAll('[data-tool]'))control.addEventListener('click',()=>chooseTool(control.dataset.tool));

for(const side of ['left','right']){
  const toggle=$('toggle-'+side), panel=$(side+'-panel');
  toggle.addEventListener('click',()=>{
    panel.hidden=!panel.hidden;
    if(workspaceMode()){
      if(side==='right')$(composer?'article-properties-open':'article-settings').setAttribute('aria-expanded',String(!panel.hidden));
      else if(panel.hidden)for(const control of document.querySelectorAll('[data-tool]'))control.setAttribute('aria-pressed','false');
    }
    toggle.setAttribute('aria-expanded',String(!panel.hidden));
    document.querySelector('.workspace').classList.toggle(side+'-collapsed',panel.hidden);
  });
}

// Article mode shares the page, media, responsive design and publishing controls.
const viewportGroup=$('viewport').closest('.toolbar-group');
const compactWorkspace=matchMedia('(max-width:1023px), (pointer:coarse)');
const workspaceMode=()=>Boolean(composer)||compactWorkspace.matches;
function closeWorkspacePanels(){
  for(const side of ['left','right'])if(!$(side+'-panel').hidden)$('toggle-'+side).click();
  $('more-tools').open=false;
}
function openWorkspaceSettings(element=false){
  closeWorkspacePanels();
  $('toggle-right').click();
  $('selection').closest('details').open=!composer||element;
  $('right-panel').scrollTop=0;
}
const canvasTitle=()=>canvasDoc?.querySelector('main h1');
function syncCanvasTitle(main){
  const title=main.querySelector('h1');
  if(!composer||!title)return;
  const value=(state.doc.page??state.pageSettings).title;
  if(!state.preview&&title.dataset.titleEditor!==''){
    title.dataset.titleEditor='';
    title.setAttribute('contenteditable','plaintext-only');
    title.setAttribute('role','textbox');
    title.setAttribute('aria-label','Article title');
    let recorded=false;
    title.onfocus=()=>{recorded=false;};
    title.onkeydown=event=>{
      if(event.key==='Enter'){event.preventDefault();title.blur();}
    };
    title.oninput=()=>{
      const name=title.textContent.replace(/\s+/g,' ').trim().slice(0,180);
      if(!name||name===(state.doc.page??state.pageSettings).title)return;
      if(!recorded){remember(toJson(state.doc));recorded=true;}
      typing=null;
      editablePage().title=name;
      const patch=state.doc.changes[title.dataset.component];
      if(patch){delete patch.text;delete patch.richText;}
      change();
      showPageSettings();
      setStatus('Unsaved changes');
    };
    title.onblur=()=>{
      const patch=layerPatch(title);
      if(patch?.richText){appendRich(title,patch.richText);return;}
      const value=patch?.text??(state.doc.page??state.pageSettings).title;
      if(title.textContent!==value)title.textContent=value;
    };
  }
  const patch=layerPatch(title);
  if(state.doc.page&&patch?.text===undefined&&!patch?.richText&&title.textContent!==value&&title!==main.ownerDocument.activeElement)title.textContent=value;
}
function confirmAction(title,message,accept,alternate){
  const dialog=$('confirm-action');
  $('confirm-action-title').textContent=title;
  $('confirm-action-message').textContent=message;
  $('confirm-accept').textContent=accept;
  $('confirm-accept').onclick=()=>dialog.close('accepted');
  $('confirm-cancel').onclick=()=>dialog.close('cancelled');
  $('confirm-alternate').hidden=!alternate;
  $('confirm-alternate').textContent=alternate??'';
  $('confirm-alternate').onclick=()=>dialog.close('alternate');
  dialog.returnValue='';
  dialog.showModal();
  return new Promise(resolve=>dialog.addEventListener('close',()=>resolve(dialog.returnValue==='alternate'?'alternate':dialog.returnValue==='accepted'),{once:true}));
}
function dialogField(dialog,source){
  if(!dialog.contains(source)){
    const anchored=source.parentNode;
    const marker=document.createComment('');
    source.before(marker);dialog.append(source);
    dialog.addEventListener('close',()=>{if(marker.parentNode===anchored)marker.replaceWith(source);},{once:true});
  }
}
for(const control of document.querySelectorAll('[data-close-dialog]'))control.onclick=()=>control.closest('dialog').close();
function openPublishing(){
  closeWorkspacePanels();
  const dialog=$('article-publish-dialog');
  const visibility=$('page-visibility').closest('label');
  dialogField(dialog,visibility);
  dialog.prepend(dialog.querySelector('header'));
  $('article-publish-fields').before(visibility);
  $('article-publish-note').textContent=state.dirty?'There are unsaved changes.':'';
  showPageSettings();
  dialog.showModal();
}
$('article-publishing').onclick=openPublishing;
$('article-publish-now').onclick=()=>$('publish').click();
$('schedule-current-article').onclick=()=>task(async()=>{
  if(state.dirty||!state.version)await saveDraft();
  if(state.dirty)throw Error('Save the newest changes before scheduling.');
  const item=(await request('articles')).find(item=>item.id===state.path);
  if(item)openSchedule(item);
});
$('article-seo-open').onclick=()=>{
  closeWorkspacePanels();
  dialogField($('article-seo-dialog'),$('seo-panel').querySelector('.fields'));
  $('article-seo-dialog').showModal();
};
$('article-title-open').onclick=()=>{
  closeWorkspacePanels();
  const title=canvasTitle();
  if(!title?.dataset.component)return;
  const style=state.doc.changes[title.dataset.component]?.styles?.desktop??{};
  $('title-font').replaceChildren(option('Default',''),option('Gloock','gloock'),option('Instrument Sans','instrument-sans'),...userFonts());
  if(isFont(style.fontFamily)&&![...$('title-font').options].some(item=>item.value===style.fontFamily)){
    $('title-font').append(option(style.fontFamily,style.fontFamily));
  }
  $('title-font').value=style.fontFamily??'';
  $('title-font-size').value=style.fontSize?.replace(/px$/,'')??'';
  $('title-align').value=style.textAlign??'';
  $('article-title-dialog').showModal();
};
$('article-title-form').onsubmit=event=>{
  event.preventDefault();
  const title=canvasTitle();
  if(!title?.dataset.component)return;
  edit(()=>{
    const patch=state.doc.changes[title.dataset.component]??={};
    const style=(patch.styles??={}).desktop??={};
    const font=$('title-font').value,size=$('title-font-size').value,align=$('title-align').value;
    if(font)style.fontFamily=font;else delete style.fontFamily;
    if(size)style.fontSize=size+'px';else delete style.fontSize;
    if(align)style.textAlign=align;else delete style.textAlign;
    if(!Object.keys(style).length)delete patch.styles.desktop;
    if(!Object.keys(patch.styles).length)delete patch.styles;
    if(!Object.keys(patch).length)delete state.doc.changes[title.dataset.component];
  });
  $('article-title-dialog').close();
};
$('article-properties-open').onclick=()=>openWorkspaceSettings(true);
$('article-size-open').onclick=()=>{
  openWorkspaceSettings();
  $('article-view').closest('details').open=true;
};
function fitWorkspace(){
  if(!workspaceMode())return;
  const viewport=window.visualViewport;
  document.body.style.setProperty('--visible-height',(viewport?.height??innerHeight)+'px');
  document.body.style.setProperty('--visible-top',(viewport?.offsetTop??0)+'px');
  document.body.classList.toggle('short-screen',(viewport?.height??innerHeight)<500);
}
function articleLayout(enabled){
  const body=document.body;
  const compact=!enabled&&compactWorkspace.matches;
  const workspace=enabled||compact;
  body.classList.toggle('article-mode',enabled);
  body.classList.toggle('compact-workspace',compact);
  body.classList.toggle('workspace-mode',workspace);
  body.classList.toggle('fluid-article',enabled);
  body.classList.toggle('article-preview',enabled&&state.preview);
  $('article-tools').hidden=true;
  $('article-settings').removeAttribute('aria-expanded');
  if(enabled){
    $('article-settings').setAttribute('aria-haspopup','dialog');
    $('article-settings').setAttribute('aria-controls','article-details-dialog');
  }else{
    $('article-settings').removeAttribute('aria-haspopup');
    $('article-settings').setAttribute('aria-controls','right-panel');
  }
  $('toggle-left').setAttribute('aria-label',workspace?'Close tools':'Layers');
  $('toggle-right').setAttribute('aria-label',workspace?'Close settings':'Properties');
  if(workspace){
    closeWorkspacePanels();
    $('article-view').append(viewportGroup);
    if(enabled)$('zoom').value='fit';
    fitWorkspace();
  }else if($('article-view').contains(viewportGroup)){
    document.querySelector('.history-group').before(viewportGroup);
    for(const side of ['left','right'])if($(side+'-panel').hidden)$('toggle-'+side).click();
    $('selection').closest('details').open=true;
    chooseTool('pages');
    setupViewport(state.view);
  }
}
compactWorkspace.addEventListener('change',()=>{if(!composer)articleLayout(false);});
window.visualViewport?.addEventListener('resize',fitWorkspace);
window.visualViewport?.addEventListener('scroll',fitWorkspace);
$('fit-article').onclick=()=>{
  $('zoom').value='fit';
  document.body.classList.add('fluid-article');
  zoomCanvas();
};
$('article-settings').onclick=()=>{
  if(!composer){if($('right-panel').hidden)openWorkspaceSettings();else closeWorkspacePanels();return;}
  closeWorkspacePanels();
  dialogField($('article-details-dialog'),$('article-panel').querySelector('.fields'));
  $('article-details-dialog').showModal();
};
$('article-media').onclick=()=>$('media-open').click();
$('article-insert').onclick=e=>{
  const type=e.target.dataset.insert;
  if(!type)return;
  if(['image','video'].includes(type)){
    openMedia(null,type);
  }else insertBlock(type);
};
