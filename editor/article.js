import {Schema,DOMParser,Slice,Fragment} from 'prosemirror-model';
import {EditorState,TextSelection} from 'prosemirror-state';
import {EditorView} from 'prosemirror-view';
import {baseKeymap,chainCommands,splitBlockKeepMarks} from 'prosemirror-commands';
import {keymap} from 'prosemirror-keymap';
import {splitListItemKeepMarks,liftListItem} from 'prosemirror-schema-list';
import {safeLink,fontAlias,articleFonts,inlineStyles,lineStyle,proseMarkup} from './components.js';

const $=id=>document.getElementById(id);
const kinds=['p','h2','h3','h4','blockquote'];
const attrs={kind:{default:'p'},align:{default:null},lineHeight:{default:null},before:{default:null},after:{default:null}};
const markTags={strong:['strong','b'],em:['em','i'],s:['s','strike','del'],u:['u']};
const marks={};
for(const [name,tags] of Object.entries(markTags))marks[name]={parseDOM:tags.map(tag=>({tag})),toDOM:()=>[name,0]};
marks.strong.parseDOM.push({style:'font-weight',getAttrs:value=>/^(bold|[6-9]00)$/.test(value)?{}:false});
marks.em.parseDOM.push({style:'font-style=italic'});
for(const [name,value] of [['s','line-through'],['u','underline']]){
  marks[name].parseDOM.push({style:'text-decoration',consuming:false,getAttrs:v=>v.includes(value)?{}:false});
}
marks.href={attrs:{value:{}},inclusive:false,parseDOM:[{tag:'a[href]',getAttrs:node=>{
  const value=safeLink(node.getAttribute('href'));
  return value&&value.length<=1800?{value}:false;
}}],toDOM:mark=>['a',{href:mark.attrs.value},0]};
function color(value){
  const rgb=/^rgb\((\d+), (\d+), (\d+)\)$/.exec(value);
  if(rgb)return '#'+rgb.slice(1).map(n=>Number(n).toString(16).padStart(2,'0')).join('');
  return /^#[\da-f]{6}$/i.test(value)?value:null;
}
const bounded=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max?value:null;
const pixels=value=>value.endsWith('px')?parseFloat(value):NaN;
const uploadedFonts=new Map();
const readers={
  fontSize:value=>bounded(Math.round(pixels(value)),8,144),
  letterSpacing:value=>bounded(pixels(value),-4,12),
  fontFamily:value=>Object.hasOwn(articleFonts,value)?value:uploadedFonts.get(value),
  color,highlight:color
};
for(const [name,format] of Object.entries(inlineStyles)){
  const style=format('').split(':')[0];
  marks[name]={attrs:{value:{}},parseDOM:[{style,getAttrs:raw=>{
    const value=readers[name](raw);
    return value==null?false:{value};
  }}],toDOM:mark=>['span',{style:format(mark.attrs.value)},0]};
}
function readBlock(node){
  const style=node.style;
  return {kind:node.matches('div')?'p':node.localName,
    align:['center','right','justify','left'].includes(style.textAlign)?style.textAlign:null,
    lineHeight:bounded(Number(style.lineHeight),1,3),
    before:bounded(Math.round(pixels(style.marginTop)),0,120),after:bounded(Math.round(pixels(style.marginBottom)),0,120)};
}
const schema=new Schema({nodes:{
  doc:{content:'flowItem+'},
  region:{group:'flowItem',content:'block+',attrs:{id:{default:null}},toDOM:()=>['div',0]},
  flow:{group:'flowItem',content:'flowItem+',attrs:{id:{default:null}},toDOM:()=>['div',0]},
  embedded:{group:'flowItem',atom:true,selectable:false,attrs:{id:{default:null}},toDOM:()=>['div']},
  paragraph:{group:'block',content:'inline*',attrs,
    parseDOM:[...kinds,'div[id^=viewer-]'].map(tag=>({tag,getAttrs:readBlock})),
    toDOM:node=>[node.attrs.kind,{style:lineStyle(node.attrs)},0]},
  ...Object.fromEntries(['ul','ol'].map(tag=>[tag,{group:'block',content:'item+',parseDOM:[{tag}],toDOM:()=>[tag,0]}])),
  item:{content:'paragraph+',parseDOM:[{tag:'li'}],toDOM:()=>['li',0]},
  text:{group:'inline'},br:{group:'inline',inline:true,selectable:false,parseDOM:[{tag:'br'}],toDOM:()=>['br']}
},marks});
const {paragraph,item,br,region,flow,embedded}=schema.nodes;
const emptyLine=()=>paragraph.create();
const parser=DOMParser.fromSchema(schema);

// Keep the storage format independent of the browser and ProseMirror. Unchanged
// paragraphs share their serialized runs while the user types in a long document.
const cached=new WeakMap();
function linesFor(doc){
  const lines=[];
  doc.descendants((node,pos,parent)=>{
    if(!node.isTextblock)return;
    const type=parent.type===item?doc.resolve(pos).node(-1).type.name:node.attrs.kind;
    const existing=cached.get(node);
    if(existing?.type===type){lines.push(existing);return false;}
    const runs=[],line={type,runs};
    if(parent.type===item&&node.attrs.kind!=='p')line.kind=node.attrs.kind;
    for(const [key,value] of Object.entries(node.attrs))if(key!=='kind'&&value!=null)line[key]=value;
    node.forEach(child=>{
      const run={text:child.isText?child.text:'\n'};
      for(const mark of child.marks){
        const name=mark.type.name;
        if(markTags[name])(run.marks??=[]).push(name);
        else run[name]=mark.attrs.value;
      }
      runs.push(run);
    });
    cached.set(node,line);
    lines.push(line);
    return false;
  });
  return lines;
}
const valueMarks=['href',...Object.keys(inlineStyles)];
function readLines(lines){
  const nodes=[];
  let list='',items=[];
  for(const line of lines){
    const next=['ul','ol'].includes(line.type)?line.type:'';
    if(list!==next){
      if(list)nodes.push(schema.node(list,null,items));
      list=next;
      items=[];
    }
    const content=[];
    for(const run of line.runs){
      const marks=(run.marks??[]).map(name=>schema.mark(name));
      for(const name of valueMarks)if(run[name]!=null)marks.push(schema.mark(name,{value:run[name]}));
      run.text.split('\n').forEach((text,index)=>{
        if(index)content.push(br.create(null,null,marks));
        if(text)content.push(schema.text(text,marks));
      });
    }
    const node=paragraph.create({...line,kind:list?line.kind??'p':line.type},content);
    if(list)items.push(item.create(null,node));else nodes.push(node);
  }
  if(list)nodes.push(schema.node(list,null,items));
  return Fragment.fromArray(nodes.length?nodes:[emptyLine()]);
}
function legacyLines(type,runs){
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
function initialContent(node,patch){
  if(patch?.prose)return readLines(patch.prose);
  const copy=node.cloneNode(true);
  for(const hidden of copy.querySelectorAll('[hidden]'))hidden.remove();
  if(node.hasAttribute('data-article-source')){
    for(const blank of copy.querySelectorAll('div[id^=viewer-]')){
      if(blank.closest('li'))blank.remove();else blank.replaceChildren();
    }
    return parser.parse(copy,{topNode:region.create()}).content;
  }
  const legacy=node.hasAttribute('data-article-section-heading');
  if(legacy&&(patch?.richText||patch?.text))return readLines(legacyLines(node.localName,patch.richText??[{text:patch.text}]));
  if(patch?.richText)return readLines([{type:node.localName,runs:patch.richText}]);
  if(patch?.text?.includes('\n'))return readLines(
    node.textContent.split('\n').map(text=>({type:node.localName,runs:[{text}]}))
  );
  const wrap=node.ownerDocument.createElement('div');
  wrap.append(copy);
  return parser.parse(wrap,{topNode:region.create(),preserveWhitespace:true}).content;
}
function overlapsText(from,to,node,pos){
  const start=pos+1,end=pos+node.nodeSize-1;
  if(from===to)return start<=from&&from<=end;
  return start===end?from<=start&&start<=to:from<end&&to>start;
}
function textBlocks(node){
  const entries=[];
  node.descendants((child,pos)=>{
    if(child.isTextblock){entries.push({node:child,pos});return false;}
  });
  return entries;
}
function blocks(tr,updates){
  const {from,to}=tr.selection;
  tr.doc.nodesBetween(from,to,(node,pos)=>{
    if(node.isTextblock&&overlapsText(from,to,node,pos)&&Object.entries(updates).some(([key,value])=>node.attrs[key]!==value))
      tr.setNodeMarkup(pos,null,{...node.attrs,...updates});
  });
  return tr;
}
function inline(tr,name,value){
  const type=schema.marks[name],{from,to,empty}=tr.selection;
  if(empty)return value==null?tr.removeStoredMark(type):tr.addStoredMark(type.create({value}));
  tr.removeMark(from,to,type);
  return value==null?tr:tr.addMark(from,to,type.create({value}));
}
function selectText(state,dispatch){
  const {doc,tr}=state;
  dispatch(tr.setSelection(TextSelection.between(doc.resolve(0),doc.resolve(doc.content.size))));
  return true;
}
function listAt({selection:{$from}}){
  return $from.depth>=3&&$from.node(-1).type===item?$from.node(-2).type.name:null;
}
function enter(state,dispatch){
  if(listAt(state)){
    if(!state.selection.$from.parent.content.size)return liftListItem(item)(state,dispatch);
    return splitListItemKeepMarks(item)(state,dispatch);
  }
  const {$from}=state.selection;
  if($from.parent.isTextblock&&$from.parent.attrs.kind!=='p'&&$from.parentOffset===$from.parent.content.size){
    const tr=state.tr;
    if($from.parent.content.size)tr.deleteSelection().split(tr.selection.from);
    dispatch(blocks(tr,{kind:'p'}).scrollIntoView());
    return true;
  }
  return splitBlockKeepMarks(state,dispatch);
}
const activeMarks=state=>state.storedMarks??(state.selection.empty?state.selection.$from.marks():state.selection.$from.nodeAfter?.marks??[]);

const mixedOption=()=>{const option=new Option('Mixed','mixed');option.disabled=true;return option;};
const listTypes=['ul','ol'];
const sources='[data-article-source],[data-article-section-heading],.site-user-section :is(p,h3,ol,ul)[data-component^="new-"]';
function regions(doc){
  const entries=[];
  doc.descendants((node,pos)=>{
    if(node.type===region)entries.push({node,pos});
    if(node.type===region||node.type===embedded)return false;
  });
  return entries;
}
function topology(doc){
  const result=[];
  doc.descendants(node=>{
    if(!node.type.isInGroup('flowItem'))return false;
    result.push(node.type.name,node.attrs.id);
    return node.type===flow;
  });
  return result;
}
function sourceDepth($pos){
  for(let depth=$pos.depth;depth;depth--)if($pos.node(depth).type===region)return depth;
  return 0;
}
function sourceAt($pos){
  const depth=sourceDepth($pos);
  return depth?$pos.node(depth):null;
}
function selectionBookmark({$anchor,$head,anchor,head}){
  function point($pos){
    const depth=sourceDepth($pos);
    return depth?{id:$pos.node(depth).attrs.id,offset:$pos.pos-$pos.start(depth)}:null;
  }
  return {anchor,head,anchorSource:point($anchor),headSource:point($head)};
}
function restoreSelection(doc,caret){
  if(!caret)return;
  const entries=regions(doc);
  function resolve(point,position){
    const entry=point&&entries.find(({node})=>node.attrs.id===point.id);
    return doc.resolve(entry?entry.pos+1+Math.min(point.offset,entry.node.content.size):Math.min(position,doc.content.size));
  }
  return TextSelection.between(resolve(caret.anchorSource,caret.anchor),resolve(caret.headSource,caret.head));
}
function selectedBlocks(state){
  const values=[];
  const {from,to,empty,$from}=state.selection;
  if(empty)return $from.parent.isTextblock?[$from.parent]:[];
  state.doc.nodesBetween(from,to,(node,pos)=>{
    if(node.isTextblock&&overlapsText(from,to,node,pos))values.push(node);
  });
  return values;
}
const uniform=(values,fallback='')=>values.length?values.every(v=>v===values[0])?values[0]:'mixed':fallback;
function markCoverage(state,name,read){
  const mark=schema.marks[name],{from,to,empty}=state.selection;
  if(empty)return read(mark.isInSet(activeMarks(state)));
  const values=[];
  state.doc.nodesBetween(from,to,node=>{if(node.isInline)values.push(read(mark.isInSet(node.marks)));});
  return uniform(values);
}

// Cross-region replacement keeps each source and embedded block in its original
// position. The insertion goes at the start of the selection, as in one text block.
function replaceAcross(state,from,to,slice){
  const tr=state.tr;
  for(const {node,pos} of regions(state.doc).reverse()){
    const start=Math.max(from,pos+1),end=Math.min(to,pos+node.nodeSize-1);
    if(start>=end)continue;
    const $start=state.doc.resolve(start);
    const $end=state.doc.resolve(end);
    const first=TextSelection.findFrom($start,1,true)?.from;
    const last=TextSelection.findFrom($end,-1,true)?.to;
    if(first==null||last==null||first>=last||first>=pos+node.nodeSize||last<=pos)continue;
    tr.deleteRange(first,last);
  }
  tr.setSelection(TextSelection.near(tr.doc.resolve(tr.mapping.map(from,-1))));
  if(slice?.size)tr.replaceSelection(slice);
  return tr.scrollIntoView();
}
function breakAcross(state,dispatch,soft=false){
  const {empty,$from,$to}=state.selection;
  if(empty||sourceAt($from)===sourceAt($to))return false;
  const tr=replaceAcross(state,$from.pos,$to.pos);
  if(soft)tr.replaceSelectionWith(br.create());
  else chainCommands(enter,baseKeymap.Enter)(state.apply(tr),next=>{
    for(const step of next.steps)tr.step(step);
    const {$anchor,$head}=next.selection;
    tr.setSelection(TextSelection.between(tr.doc.resolve($anchor.pos),tr.doc.resolve($head.pos)));
    if(next.storedMarksSet)tr.setStoredMarks(next.storedMarks);
  });
  dispatch(tr.scrollIntoView());
  return true;
}
function joinAdjacentParagraph(direction){
  return (state,dispatch)=>{
    const {$cursor}=state.selection;
    if(!$cursor||$cursor.parent.type!==paragraph||$cursor.parent.attrs.kind!=='p')return false;
    const current=sourceAt($cursor);
    if(!current)return false;
    const depth=sourceDepth($cursor);
    if($cursor.depth!==depth+1)return false;
    const backward=direction<0;
    const atBoundary=backward?$cursor.parentOffset===0&&$cursor.index(depth)===0:
      $cursor.parentOffset===$cursor.parent.content.size&&$cursor.indexAfter(depth)===current.childCount;
    if(!atBoundary)return false;
    const pos=backward?$cursor.before(depth):$cursor.after(depth);
    const boundary=state.doc.resolve(pos),neighbor=backward?boundary.nodeBefore:boundary.nodeAfter;
    if(neighbor?.type!==region)return false;
    const other=backward?neighbor.lastChild:neighbor.firstChild;
    if(other.type!==paragraph||other.attrs.kind!=='p')return false;
    const left=backward?pos-2:$cursor.pos;
    const right=backward?$cursor.pos:pos+2;
    const content=backward?$cursor.parent.content:other.content;
    if(!content.size)return false;
    const tr=state.tr.delete(right,right+content.size).insert(left,content);
    dispatch(tr.setSelection(TextSelection.create(tr.doc,left)).scrollIntoView());
    return true;
  };
}
function fragmentForClipboard(fragment){
  const nodes=[];
  fragment.forEach(node=>{
    if(node.type===embedded)return;
    if(node.type===flow||node.type===region)nodes.push(...fragmentForClipboard(node.content));
    else nodes.push(node);
  });
  return nodes;
}

export function createComposer({state,select,locked,hidden,write,undo,redo,setStatus,fonts}){
  const bar=$('article-tools'),format=$('article-format'),link=$('article-link');
  const entries=new Map(),detached=[];
  let view,placeholder,host,layout;
  const sizes=[...Array.from({length:25},(_,i)=>i+8),34,36,40,44,48,56,64,72,96,120,144];
  $('article-size').replaceChildren(new Option('Auto',''),mixedOption(),...sizes.map(size=>new Option(size,size)),new Option('Custom…','custom'));
  for(const name of ['kind','align']){
    const field=$('article-'+name);
    if(!field.querySelector('[value=mixed]'))field.add(mixedOption());
  }

  function updateFonts(){
    const field=$('article-font'),value=field.value;
    const uploaded=fonts();
    uploadedFonts.clear();
    for(const option of uploaded)uploadedFonts.set(fontAlias(option.value),option.value);
    field.replaceChildren(new Option('Default',''),mixedOption(),...Object.entries(articleFonts).map(([key,name])=>new Option(name,key)),...uploaded);
    field.value=value;
  }
  const toggleNames=['ol','ul','blockquote',...Object.keys(markTags)];
  function selectedList(state){
    if(state.selection.empty)return listAt(state)??'';
    const values=[];
    state.doc.nodesBetween(state.selection.from,state.selection.to,(node,pos,parent)=>{
      if(node.isTextblock&&overlapsText(state.selection.from,state.selection.to,node,pos))
        values.push(parent.type===item?state.doc.resolve(pos).node(-1).type.name:'');
    });
    return uniform(values);
  }
  function sync(){
    if(!view)return;
    const {state}=view,blocks=selectedBlocks(state);
    const kind=uniform(blocks.map(node=>node.attrs.kind),'p');
    const list=selectedList(state);
    const tri=(value,expected)=>value==='mixed'?'mixed':String(value===expected);
    const pressed={ul:tri(list,'ul'),ol:tri(list,'ol'),blockquote:tri(kind,'blockquote')};
    for(const name in markTags)pressed[name]=String(markCoverage(state,name,Boolean)||false);
    for(const name of toggleNames)bar.querySelector('[data-action='+name+']')?.setAttribute('aria-pressed',pressed[name]);
    const attribute=name=>markCoverage(state,name,mark=>mark?.attrs.value??'');
    const values={kind,font:attribute('fontFamily'),size:attribute('fontSize'),
      align:uniform(blocks.map(node=>node.attrs.align??'left'),'left'),
      color:attribute('color'),highlight:attribute('highlight')};
    for(const [key,value] of Object.entries(values)){
      const field=$('article-'+key);
      if(key==='size'&&typeof value==='number'&&!sizes.includes(value)){
        sizes.push(value);
        field.add(new Option(value,value),field.options.length-1);
      }
      if(field.type==='color'){
        field.parentElement.classList.toggle('mixed-color',value==='mixed');
        if(value==='mixed')field.setAttribute('aria-description','Mixed values');else field.removeAttribute('aria-description');
        field.value=value&&value!=='mixed'?value:key==='color'?'#2d2d3d':'#fff0a6';
      }else if(field!==document.activeElement&&field.value!==String(value))field.value=value;
    }
  }
  function focus(id){
    if(!view)return;
    if(id){
      const entry=regions(view.state.doc).find(({node})=>node.attrs.id===id);
      if(entry)view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(entry.pos+1),1)));
    }
    view.focus();
    view.dispatch(view.state.tr.scrollIntoView());
  }
  function command(fn){
    if(!view)return;
    fn(view.state,view.dispatch);
    focus();
    sync();
  }
  function change(update){
    command((state,dispatch)=>dispatch(update(state.tr).setMeta('format',true)));
  }
  function toggle(name){
    const mark=schema.marks[name],remove=markCoverage(view.state,name,Boolean)===true;
    change(tr=>{
      const {from,to,empty}=tr.selection;
      if(empty)return remove?tr.removeStoredMark(mark):tr.addStoredMark(mark.create());
      return remove?tr.removeMark(from,to,mark):tr.addMark(from,to,mark.create());
    });
  }
  function list(name){
    const remove=selectedList(view.state)===name;
    change(tr=>{
      const {from,to,anchor,head}=tr.selection;
      const before=textBlocks(tr.doc);
      const point=position=>{
        const index=before.findIndex(({node,pos})=>overlapsText(position,position,node,pos));
        return index<0?null:{index,offset:position-before[index].pos-1};
      };
      const start=point(anchor),end=point(head);
      for(const {node,pos} of regions(tr.doc).reverse()){
        if(pos+node.nodeSize-1<from||pos+1>to)continue;
        const entries=textBlocks(node);
        const lines=linesFor(node);
        const next=lines.map((line,index)=>{
          const entry=entries[index];
          if(!overlapsText(from,to,entry.node,pos+1+entry.pos)||remove&&line.type!==name)return line;
          const kind=listTypes.includes(line.type)?line.kind??'p':line.type;
          const result={...line,type:remove?kind:name};
          delete result.kind;
          if(!remove&&kind!=='p')result.kind=kind;
          return result;
        });
        const content=readLines(next);
        if(!content.eq(node.content))tr.replaceWith(pos+1,pos+node.nodeSize-1,content);
      }
      if(tr.docChanged&&start&&end){
        const after=textBlocks(tr.doc);
        tr.setSelection(TextSelection.create(tr.doc,
          after[start.index].pos+1+start.offset,after[end.index].pos+1+end.offset));
      }
      return tr;
    });
  }
  function openLink(){
    if(!view)return;
    const {state}=view,selected=markCoverage(state,'href',mark=>mark?.attrs.value??'');
    const href=selected==='mixed'?'':selected;
    if(state.selection.empty&&href){
      const {$from}=state.selection;
      let start=0,end=0,range;
      const offset=$from.parentOffset;
      $from.parent.forEach((node,pos)=>{
        if(schema.marks.href.isInSet(node.marks)?.attrs.value!==href)return;
        if(pos!==end)start=pos;
        end=pos+node.nodeSize;
        if(start<=offset&&offset<=end)range=[start,end];
      });
      if(range)view.dispatch(state.tr.setSelection(TextSelection.create(state.doc,$from.start()+range[0],$from.start()+range[1])));
    }
    $('article-url').value=href??'';
    $('article-unlink').hidden=!href&&state.selection.empty;
    $('article-url').setCustomValidity('');
    link.showModal();
  }
  $('article-url').oninput=event=>event.target.setCustomValidity('');
  $('article-link-form').onsubmit=event=>{
    event.preventDefault();
    const field=$('article-url'),href=safeLink(field.value.trim());
    if(!href||href.length>1800){field.setCustomValidity('Enter an HTTPS link, email link or page path.');field.reportValidity();return;}
    link.close();
    change(tr=>{
      if(!tr.selection.empty)return inline(tr,'href',href);
      return tr.replaceSelectionWith(schema.text(href,[schema.mark('href',{value:href})]),false);
    });
  };
  $('article-unlink').onclick=()=>{link.close();change(tr=>inline(tr,'href',null));};
  $('link-cancel').onclick=()=>{link.close();focus();};
  function spacing(custom=false){
    const {state}=view;
    const selected=selectedBlocks(state);
    const attr=(key,fallback)=>uniform(selected.map(node=>node.attrs[key]??fallback(node)));
    const mark=(key,fallback)=>markCoverage(state,key,value=>value?.attrs.value??fallback);
    const values={
      lineHeight:attr('lineHeight',node=>node.attrs.kind==='p'?1.7:1.2),letterSpacing:mark('letterSpacing',0),
      before:attr('before',()=>0),after:attr('after',()=>12),
      fontSize:mark('fontSize',uniform(selected.map(node=>({h2:28,h3:23,h4:19}[node.attrs.kind]??16))))
    };
    for(const [key,value] of Object.entries(values)){
      const field=format.elements[key];
      field.placeholder=value==='mixed'?'Mixed':'';
      field.value=field.dataset.initial=value==='mixed'?'':value;
    }
    $('spacing-dialog').showModal();
    if(custom)format.elements.fontSize.select();
  }
  format.onsubmit=event=>{
    event.preventDefault();
    const values={};
    for(const field of format.querySelectorAll('input'))if(field.value&&field.value!==field.dataset.initial)values[field.name]=field.valueAsNumber;
    $('spacing-dialog').close();
    const {letterSpacing,fontSize,...paragraph}=values;
    change(tr=>{
      if(Object.keys(paragraph).length)blocks(tr,paragraph);
      if(letterSpacing!=null)inline(tr,'letterSpacing',letterSpacing);
      if(fontSize!=null)inline(tr,'fontSize',fontSize);
      return tr;
    });
  };
  $('spacing-cancel').onclick=()=>{$('spacing-dialog').close();focus();};
  function toggleMore(show){
    bar.classList.toggle('expanded',show);
    $('article-more').setAttribute('aria-expanded',String(show));
  }
  bar.onmousedown=e=>{if(e.target.closest('button'))e.preventDefault();};
  bar.onclick=event=>{
    const name=event.target.closest('button')?.dataset.action;
    if(!view||!name)return;
    if(name==='more'){toggleMore(!bar.classList.contains('expanded'));return;}
    toggleMore(false);
    if(markTags[name])toggle(name);
    else if(listTypes.includes(name))list(name);
    else if(name==='blockquote'){
      const remove=selectedBlocks(view.state).every(node=>node.attrs.kind==='blockquote');
      change(tr=>blocks(tr,{kind:remove?'p':'blockquote'}));
    }else if(name==='link')openLink();
    else if(name==='spacing')spacing();
    else if(name==='reset-color'||name==='reset-highlight')change(tr=>inline(tr,name.slice(6),null));
    else if(name==='clear')change(tr=>{
      const {from,to,empty}=tr.selection;
      if(!empty)tr.removeMark(from,to);
      return blocks(tr,{kind:'p',align:null,lineHeight:null,before:null,after:null}).setStoredMarks([]);
    });
    else if(name==='all')command(selectText);
    else if(name==='undo')undo();
    else if(name==='redo')redo();
  };
  bar.onchange=event=>{
    const field=event.target,key=field.dataset.field,value=field.value;
    if(!view||!key||value==='mixed')return;
    toggleMore(false);
    if(key==='fontSize'&&field.value==='custom'){
      field.value=String(markCoverage(view.state,key,mark=>mark?.attrs.value??''));
      spacing(true);return;
    }
    if(key==='kind'||key==='align')change(tr=>blocks(tr,{[key]:value}));
    else change(tr=>inline(tr,key,value?(key==='fontSize'?Number(value):value):null));
  };
  function shortcut(action){return ()=>{action();return true;};}
  const bindings=keymap({
    'Mod-a':selectText,'Mod-b':shortcut(()=>toggle('strong')),'Mod-i':shortcut(()=>toggle('em')),'Mod-u':shortcut(()=>toggle('u')),
    'Mod-Shift-x':shortcut(()=>toggle('s')),'Mod-k':shortcut(openLink),'Mod-s':shortcut(()=>$('save').click()),
    'Mod-z':shortcut(undo),'Mod-y':shortcut(redo),'Shift-Mod-z':shortcut(redo),
    'Shift-Mod-7':shortcut(()=>list('ol')),'Shift-Mod-8':shortcut(()=>list('ul')),
    Enter:chainCommands((state,dispatch)=>breakAcross(state,dispatch),enter,baseKeymap.Enter),
    'Shift-Enter':chainCommands((state,dispatch)=>breakAcross(state,dispatch,true),(state,dispatch)=>{
      dispatch(state.tr.replaceSelectionWith(br.create()).scrollIntoView());return true;
    }),
    Backspace:joinAdjacentParagraph(-1),Delete:joinAdjacentParagraph(1)
  });
  const base=keymap(baseKeymap);

  function adopt(node){
    const marker=node.ownerDocument.createComment('');
    node.replaceWith(marker);
    detached.push({node,marker});
    return node;
  }
  function buildTree(node,editable,paths){
    if(editable.has(node)){
      const id=node.dataset.articleSectionHeading??node.dataset.component;
      const patch=state.doc.changes[id];
      entries.set(id,node);
      return region.create({id},initialContent(node,patch));
    }
    const id='canvas-'+entries.size;
    if(!paths.has(node)){
      entries.set(id,adopt(node));
      return embedded.create({id});
    }
    const clone=node.cloneNode(false);
    entries.set(id,clone);
    return flow.create({id},[...node.children].filter(child=>!child.hidden).map(child=>buildTree(child,editable,paths)));
  }
  function selectedSource(){
    const {$head}=view.state.selection;
    const node=sourceAt($head),source=node&&entries.get(node.attrs.id);
    return source?.dataset.articleSectionHeading??source?.dataset.component??(node?.attrs.id===placeholder?placeholder:undefined);
  }
  function updateSelection(){
    const id=selectedSource();
    if(id&&id!==state.selected)select(id);
  }
  function paste(current,event){
    const html=event.clipboardData?.getData('text/html');
    if(!html)return false;
    const template=current.dom.ownerDocument.createElement('template');
    template.innerHTML=html;
    for(const node of template.content.querySelectorAll('script,style,iframe,object,img,video,svg,form'))node.remove();
    const slice=parser.parseSlice(template.content,{context:current.state.selection.$from,preserveWhitespace:true});
    event.preventDefault();
    if(slice.size)current.dispatch(current.state.tr.replaceSelection(slice).setMeta('paste',true).scrollIntoView());
    return true;
  }
  function renderReadOnly(main,editable=new Set()){
    for(const source of main.querySelectorAll(sources)){
      const patch=state.doc.changes[source.dataset.articleSectionHeading??source.dataset.component];
      if(editable.has(source)||!patch?.prose||source.closest('[hidden],[data-import-instance]'))continue;
      const replacement=source.ownerDocument.createElement('div');
      Object.assign(replacement.dataset,source.dataset);
      replacement.className='article-prose';
      replacement.innerHTML=proseMarkup(patch.prose);
      const marker=source.ownerDocument.createComment('');
      source.replaceWith(marker);
      marker.after(replacement);
      detached.push({node:source,marker,replacement});
    }
  }
  function mount(main,caret){
    if(state.preview){renderReadOnly(main);bar.hidden=true;return;}
    const canvas=main.ownerDocument;
    const visible=new Set([...main.querySelectorAll(sources)].filter(node=>{
      if(node.closest('[hidden],[data-import-instance]')||locked(node)||[...node.querySelectorAll('[data-component]')].some(locked))return false;
      for(let parent=node;parent!==main;parent=parent.parentElement)if(hidden(parent))return false;
      return true;
    }));
    renderReadOnly(main,visible);
    const paths=new Set();
    for(const source of visible)for(let node=source;node&&node!==main;node=node.parentElement)paths.add(node);
    const top=[...main.children].filter(node=>!node.hidden&&(paths.has(node)||node.matches('[data-page-section].site-user-section:not(.managed-intro)')));
    host=canvas.createElement('div');
    host.className='article-document';
    const share=main.querySelector(':scope > .tmc-share');
    main.insertBefore(host,top[0]??share);
    const elements=top.map(node=>{
      const start=canvas.createComment('');
      node.before(start);
      detached.push({node,marker:start});
      const result=buildTree(node,visible,paths);
      node.remove();
      return result;
    });
    if(!visible.size){
      placeholder=caret?.placeholder??'new-'+crypto.randomUUID();
      elements.push(region.create({id:placeholder},emptyLine()));
    }
    const doc=schema.node('doc',null,elements);
    layout=topology(doc).join('\n');
    const selection=restoreSelection(doc,caret);
    view=new EditorView({mount:host},{
      state:EditorState.create({doc,selection,plugins:[bindings,base]}),
      attributes:{role:'textbox','aria-label':'Article body','aria-multiline':'true',spellcheck:'true'},
      nodeViews:{
        flow:node=>{
          const dom=entries.get(node.attrs.id);
          return {dom,contentDOM:dom};
        },
        region:node=>{
          const source=entries.get(node.attrs.id),dom=canvas.createElement('div');
          if(source)Object.assign(dom.dataset,source.dataset);
          dom.className='article-prose';
          if(!source){
            dom.classList.add('article-empty-source');
            dom.dataset.component=node.attrs.id;
          }
          if(source?.hasAttribute('data-article-section-heading')&&!state.doc.changes[node.attrs.id]?.prose&&
            (source.textContent.length>220||source.querySelectorAll('br').length>2))dom.classList.add('legacy-body-heading');
          return {dom,contentDOM:dom};
        },
        embedded:node=>{
          const dom=canvas.createElement('div');
          dom.className='article-embed';
          dom.append(entries.get(node.attrs.id));
          return {dom,stopEvent:()=>true,ignoreMutation:()=>true};
        }
      },
      scrollMargin:32,scrollThreshold:20,
      clipboardTextParser(text,context){
        const marks=context.marks();
        const lines=text.replaceAll('\r\n','\n').split(/[\r\n]/).map(line=>paragraph.create(null,line?schema.text(line,marks):null));
        return Slice.maxOpen(Fragment.fromArray(lines));
      },
      transformCopied(slice){
        let openStart=slice.openStart,openEnd=slice.openEnd;
        for(let node=slice.content.firstChild;node&&(node.type===region||node.type===flow);node=node.firstChild)openStart=Math.max(0,openStart-1);
        for(let node=slice.content.lastChild;node&&(node.type===region||node.type===flow);node=node.lastChild)openEnd=Math.max(0,openEnd-1);
        return new Slice(Fragment.fromArray(fragmentForClipboard(slice.content)),openStart,openEnd);
      },
      handleTripleClick(current,pos){
        const $pos=current.state.doc.resolve(pos);
        if(!$pos.parent.isTextblock)return false;
        current.dispatch(current.state.tr.setSelection(TextSelection.create(current.state.doc,$pos.start(),$pos.end())));
        return true;
      },
      handleTextInput(current,from,to,text){
        const {state}=current;
        if(sourceAt(state.doc.resolve(from))===sourceAt(state.doc.resolve(to)))return false;
        const tr=replaceAcross(state,from,to,new Slice(Fragment.from(schema.text(text)),0,0));
        current.dispatch(tr.setMeta('articleInput',sourceAt(tr.selection.$head)?.attrs.id));
        return true;
      },
      handleDOMEvents:{
        paste,
        focus(){updateSelection();return false;},
        beforeinput(_view,event){
          if(['historyUndo','historyRedo'].includes(event.inputType)){
            event.preventDefault();(event.inputType==='historyUndo'?undo:redo)();return true;
          }
          return false;
        }
      },
      dispatchTransaction(transaction){
        const previous=view.state;
        let tr=transaction;
        if(tr.docChanged&&topology(tr.doc).join('\n')!==layout){
          const step=tr.steps[0];
          if(tr.steps.length!==1||step.from==null||step.from===step.to)return;
          const slice=step.slice?.size?Slice.maxOpen(Fragment.fromArray(fragmentForClipboard(step.slice.content))):null;
          tr=replaceAcross(previous,step.from,step.to,slice);
          if(topology(tr.doc).join('\n')!==layout)return;
        }
        if(tr.docChanged){
          const prior=new Map(regions(previous.doc).map(({node})=>[node.attrs.id,node]));
          const updates=[];
          for(const {node} of regions(tr.doc)){
            if(prior.get(node.attrs.id)?.eq(node))continue;
            const lines=linesFor(node);
            if(lines.length>4000||lines.some(line=>line.runs.length>4000||line.runs.some(run=>run.text.length>200000))){
              setStatus('This section is too long. Add another text section to continue.',true);return;
            }
            updates.push({id:node.attrs.id,lines});
          }
          if(updates.length)write(updates,{...selectionBookmark(previous.selection),placeholder},tr);
        }
        view.updateState(previous.apply(tr));
        if(view.hasFocus())updateSelection();
        sync();
      }
    });
    bar.hidden=false;
    sync();
  }
  function unmount(){
    view?.destroy();
    view=null;
    for(const {node,marker,replacement} of detached.reverse()){
      replacement?.remove();
      marker.replaceWith(node);
    }
    detached.length=0;
    entries.clear();
    host?.remove();
    host=null;placeholder=null;
    toggleMore(false);
  }
  function split(id){
    if(!view||selectedSource()!==id||!id.startsWith('new-'))return;
    const source=sourceAt(view.state.selection.$to);
    if(source?.attrs.id!==id)return;
    const {$to}=view.state.selection;
    const offset=$to.pos-$to.start(sourceDepth($to));
    if(offset<=0||offset>=source.content.size)return;
    const before=linesFor(source.cut(0,offset)),after=linesFor(source.cut(offset));
    const empty=[{type:'p',runs:[]}];
    return {before:before.length?before:empty,after:after.length?after:empty};
  }
  updateFonts();
  return {mount,unmount,updateFonts,focus,split,
    reveal(){if(view?.hasFocus())view.dispatch(view.state.tr.scrollIntoView());},
    get selection(){return view&&{...selectionBookmark(view.state.selection),placeholder};}
  };
}
