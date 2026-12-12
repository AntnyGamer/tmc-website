import {Schema,DOMParser,Slice,Fragment} from 'prosemirror-model';
import {EditorState,TextSelection} from 'prosemirror-state';
import {EditorView} from 'prosemirror-view';
import {baseKeymap,chainCommands,toggleMark,splitBlockKeepMarks} from 'prosemirror-commands';
import {keymap} from 'prosemirror-keymap';
import {splitListItemKeepMarks,liftListItem,wrapInList} from 'prosemirror-schema-list';
import {safeLink,fontAlias} from './components.js';
import {articleFonts,inlineStyles,lineStyle,proseMarkup} from './prose.js';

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
  doc:{content:'block+'},
  paragraph:{group:'block',content:'inline*',attrs,
    parseDOM:[...kinds,'div[id^=viewer-]'].map(tag=>({tag,getAttrs:readBlock})),
    toDOM:node=>[node.attrs.kind,{style:lineStyle(node.attrs)},0]},
  ...Object.fromEntries(['ul','ol'].map(tag=>[tag,{group:'block',content:'item+',parseDOM:[{tag}],toDOM:()=>[tag,0]}])),
  item:{content:'paragraph+',parseDOM:[{tag:'li'}],toDOM:()=>['li',0]},
  text:{group:'inline'},br:{group:'inline',inline:true,selectable:false,parseDOM:[{tag:'br'}],toDOM:()=>['br']}
},marks});
const {paragraph,item,br}=schema.nodes;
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
  for(const line of lines){
    const list=line.type==='ul'||line.type==='ol';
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
    if(!list)nodes.push(node);
    else{
      const previous=nodes.at(-1);
      const entry=item.create(null,node);
      if(previous?.type.name===line.type)nodes[nodes.length-1]=previous.copy(previous.content.addToEnd(entry));
      else nodes.push(schema.node(line.type,null,entry));
    }
  }
  return schema.node('doc',null,nodes);
}
function initialDoc(node,patch){
  if(patch?.prose)return readLines(patch.prose);
  if(node.hasAttribute('data-article-source')){
    const copy=node.cloneNode(true);
    for(const hidden of copy.querySelectorAll('[hidden]'))hidden.remove();
    for(const blank of copy.querySelectorAll('div[id^=viewer-]')){
      if(blank.closest('li'))blank.remove();else blank.replaceChildren();
    }
    return parser.parse(copy);
  }
  if(node.matches('ul,ol')){
    if(!node.children.length)return schema.topNodeType.createAndFill();
    return readLines([...node.children].map(li=>({type:node.localName,runs:[{text:li.textContent}]})));
  }
  const type=node.matches('h3')?'h3':'p';
  if(patch?.richText)return readLines([{type,runs:patch.richText}]);
  return readLines(node.textContent.split('\n').map(text=>({type,runs:[{text}]})));
}
function blocks(tr,updates,filter=()=>true){
  const {from,to}=tr.selection;
  tr.doc.nodesBetween(from,to,(node,pos)=>{
    if(node.isTextblock&&filter(node)&&Object.entries(updates).some(([key,value])=>node.attrs[key]!==value))tr.setNodeMarkup(pos,null,{...node.attrs,...updates});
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
function listCommand(name){
  return (state,dispatch)=>{
    const list=listAt(state);
    if(!list)return wrapInList(schema.nodes[name])(state,dispatch);
    if(list===name)return liftListItem(item)(state,dispatch);
    const {from,to}=state.selection,tr=state.tr;
    state.doc.nodesBetween(from,to,(node,pos)=>{
      if(['ul','ol'].includes(node.type.name))tr.setNodeMarkup(pos,schema.nodes[name]);
    });
    dispatch(tr);
    return true;
  };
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
const markValue=(state,name)=>schema.marks[name].isInSet(activeMarks(state))?.attrs.value;
const mixedOption=()=>{const option=new Option('Mixed','mixed');option.disabled=true;return option;};
export function createComposer({state,select,locked,write,undo,redo,setStatus,fonts}){
  const bar=$('article-tools'),format=$('article-format'),link=$('article-link');
  const mounted=[];
  let view,wholeArticle=false;
  const all=bar.querySelector('[data-action=all]');
  const sizes=[...Array.from({length:25},(_,i)=>i+8),34,36,40,44,48,56,64,72,96,120,144];
  $('article-size').replaceChildren(new Option('Auto',''),mixedOption(),...sizes.map(size=>new Option(size,size)),new Option('Custom…','custom'));
  function updateFonts(){
    const field=$('article-font'),value=field.value;
    const uploaded=fonts();
    uploadedFonts.clear();
    for(const option of uploaded)uploadedFonts.set(fontAlias(option.value),option.value);
    field.replaceChildren(new Option('Default',''),mixedOption(),...Object.entries(articleFonts).map(([key,name])=>new Option(name,key)),...uploaded);
    field.value=value;
  }
  const toggles=[...bar.querySelectorAll('[data-action]')].filter(button=>['ol','ul','blockquote',...Object.keys(markTags)].includes(button.dataset.action));
  function selectionValue(name){
    const mark=schema.marks[name];
    let value,seen=false,mixed=false;
    for(const target of wholeArticle?mounted.map(entry=>entry.view).filter(Boolean):[view]){
      const {state}=target,{from,to,empty}=state.selection;
      if(!wholeArticle&&empty)return markValue(state,name)??'';
      state.doc.nodesBetween(wholeArticle?0:from,wholeArticle?state.doc.content.size:to,node=>{
        if(mixed)return false;
        if(node.isInline){
          const next=mark.isInSet(node.marks)?.attrs.value??'';
          if(seen&&value!==next)mixed=true;
          else{value=next;seen=true;}
        }
      });
      if(mixed)return 'mixed';
    }
    return value??'';
  }
  function sync(){
    if(!view)return;
    const state=view.state,attrs=state.selection.$from.parent.attrs;
    const list=listAt(state);
    const pressed={ul:list==='ul',ol:list==='ol',blockquote:attrs.kind==='blockquote'};
    for(const name in markTags)pressed[name]=Boolean(schema.marks[name].isInSet(activeMarks(state)));
    for(const button of toggles){
      const on=pressed[button.dataset.action];
      if(button.getAttribute('aria-pressed')!==String(on))button.setAttribute('aria-pressed',String(on));
    }
    const values={kind:attrs.kind||'p',font:selectionValue('fontFamily'),
      size:selectionValue('fontSize'),
      align:attrs.align??'left',color:markValue(state,'color')??'#2d2d3d',highlight:markValue(state,'highlight')??'#fff0a6'};
    for(const [key,value] of Object.entries(values)){
      const field=$('article-'+key);
      if(key==='size'&&typeof value==='number'&&!sizes.includes(value)){
        sizes.push(value);
        field.add(new Option(value,value),field.options.length-1);
      }
      if(field!==document.activeElement&&field.value!==String(value))field.value=value;
    }
  }
  function focus(){
    if(!view)return;
    view.focus();
    view.dispatch(view.state.tr.scrollIntoView());
  }
  function scope(active){
    wholeArticle=active;
    all.setAttribute('aria-pressed',String(active));
    for(const entry of mounted)entry.view?.dom.classList.toggle('article-scope',active);
    sync();
  }
  function command(fn){
    if(!view)return;
    if(!wholeArticle)fn(view.state,view.dispatch);
    else{
      // Format across media boundaries without putting media inside editable HTML.
      let changed=false;
      for(const {view:target} of mounted){
        if(!target)continue;
        selectText(target.state,target.dispatch);
        fn(target.state,tr=>{
          target.dispatch(tr.setMeta('continueArticleEdit',changed));
          changed||=tr.docChanged;
        });
      }
      scope(false);
    }
    focus();
  }
  function change(update){
    command((state,dispatch)=>dispatch(update(state.tr).setMeta('format',true)));
  }
  function openLink(){
    if(!view)return;
    scope(false);
    const {state}=view,href=markValue(state,'href');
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
    $('article-unlink').hidden=!href;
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
  function spacing(){
    const {state}=view,a=state.selection.$from.parent.attrs;
    const values={lineHeight:a.lineHeight??(a.kind==='p'?1.7:1.2),letterSpacing:markValue(state,'letterSpacing')??0,
      before:a.before??0,after:a.after??12,fontSize:markValue(state,'fontSize')??({h2:28,h3:23,h4:19}[a.kind]??16)};
    for(const [key,value] of Object.entries(values)){
      const field=format.elements[key];
      field.value=field.dataset.initial=value;
    }
    $('spacing-dialog').showModal();
  }
  format.onsubmit=event=>{
    event.preventDefault();
    const values={};
    for(const field of format.querySelectorAll('input'))if(field.value!==field.dataset.initial)values[field.name]=field.valueAsNumber;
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
    if(markTags[name]){
      const mark=schema.marks[name];
      if(!wholeArticle)command(toggleMark(mark));
      else{
        // One whole-article action must not independently invert each text region.
        const remove=mounted.some(({view})=>view?.state.doc.rangeHasMark(0,view.state.doc.content.size,mark));
        change(tr=>remove?tr.removeMark(tr.selection.from,tr.selection.to,mark):tr.addMark(tr.selection.from,tr.selection.to,mark.create()));
      }
    }
    if(name==='ul'||name==='ol'){
      if(!wholeArticle)command(listCommand(name));
      else{
        const remove=mounted.some(({view})=>view&&linesFor(view.state.doc).some(line=>line.type===name));
        change(tr=>{
          const lines=linesFor(tr.doc).map(line=>{
            if(remove&&line.type!==name)return line;
            const kind=['ul','ol'].includes(line.type)?line.kind??'p':line.type;
            const {kind:_,...rest}=line;
            return remove?{...rest,type:kind}:{...rest,type:name,...(kind!=='p'?{kind}:{})};
          });
          const content=readLines(lines).content;
          return tr.doc.content.eq(content)?tr:tr.replaceWith(0,tr.doc.content.size,content);
        });
      }
    }
    if(name==='blockquote'){
      const remove=wholeArticle?mounted.some(({view})=>view&&linesFor(view.state.doc).some(line=>line.type==='blockquote'||line.kind==='blockquote')):
        view.state.selection.$from.parent.attrs.kind==='blockquote';
      change(tr=>blocks(tr,{kind:remove?'p':'blockquote'},node=>!remove||node.attrs.kind==='blockquote'));
    }
    if(name==='link')openLink();
    if(name==='spacing')spacing();
    if(name==='clear')change(tr=>{
      const {from,to,empty}=tr.selection;
      if(!empty)tr.removeMark(from,to);
      if(empty||from===0||tr.selection.$from.parentOffset===0)blocks(tr,{kind:'p',align:null,lineHeight:null,before:null,after:null});
      return tr.setStoredMarks([]);
    });
    if(name==='all'){
      if(mounted.filter(entry=>entry.view).length>1)scope(!wholeArticle);
      else command(selectText);
    }
  };
  bar.onchange=event=>{
    const field=event.target,key=field.dataset.field,value=field.value;
    if(!view||!key||value==='mixed')return;
    toggleMore(false);
    if(key==='fontSize'&&field.value==='custom'){
      field.value=selectionValue('fontSize');
      spacing();
      format.elements.fontSize.select();
      return;
    }
    if(key==='kind'||key==='align')change(tr=>blocks(tr,{[key]:value}));
    else change(tr=>inline(tr,key,value?(key==='fontSize'?Number(value):value):null));
  };
  function shortcut(action){return ()=>{action();return true;};}
  const bindings=keymap({
    'Mod-a':selectText,'Mod-b':toggleMark(schema.marks.strong),'Mod-i':toggleMark(schema.marks.em),'Mod-u':toggleMark(schema.marks.u),
    'Mod-Shift-x':toggleMark(schema.marks.s),'Mod-k':shortcut(openLink),'Mod-s':shortcut(()=>$('save').click()),
    'Mod-z':shortcut(undo),'Mod-y':shortcut(redo),'Shift-Mod-z':shortcut(redo),
    'Shift-Mod-7':listCommand('ol'),'Shift-Mod-8':listCommand('ul'),
    Enter:chainCommands(enter,baseKeymap.Enter),
    'Shift-Enter':(state,dispatch)=>{dispatch(state.tr.replaceSelectionWith(br.create()).scrollIntoView());return true;}
  });
  const base=keymap(baseKeymap);
  function activate(current){
    if(view!==current){view=current;sync();}
    const id=current.dom.dataset.component;
    if(id!==state.selected)select(id);
    toggleMore(false);
  }
  // Parse clipboard HTML in an inert template owned by the canvas. Its styles
  // are readable there without relaxing the outer editor's Content Security Policy.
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
  function mount(main,caret){
    const canEdit=!state.preview;
    for(const source of main.querySelectorAll('[data-article-source],.site-user-section :is(p,h3,ol,ul)[data-component^="new-"]')){
      const id=source.dataset.component,patch=state.doc.changes[id];
      if(source.closest('[hidden]')||source.closest('[data-import-instance]'))continue;
      const readonly=!canEdit||locked(source)||[...source.querySelectorAll('[data-component]')].some(locked);
      if(readonly&&!patch?.prose)continue;
      const host=source.ownerDocument.createElement('div');
      Object.assign(host.dataset,source.dataset);
      host.className='article-prose';
      source.replaceWith(host);
      const record={host,source};
      mounted.push(record);
      if(readonly){host.innerHTML=proseMarkup(patch.prose);continue;}
      const doc=initialDoc(source,patch);
      const selection=caret?.id===id?selectionAt(doc,caret):undefined;
      const current=new EditorView({mount:host},{
        state:EditorState.create({doc,selection,plugins:[bindings,base]}),
        attributes:{role:'textbox','aria-label':'Article body','aria-multiline':'true',spellcheck:'true'},
        scrollMargin:32,scrollThreshold:20,
        clipboardTextParser(text,context){
          const marks=context.marks();
          const lines=text.replaceAll('\r\n','\n').split(/[\r\n]/).map(line=>paragraph.create(null,line?schema.text(line,marks):null));
          return Slice.maxOpen(Fragment.fromArray(lines));
        },
        handleDOMEvents:{
          paste,
          pointerdown(){if(wholeArticle)scope(false);return false;},
          focus(current){activate(current);return false;},
          beforeinput(_view,event){
            if(['historyUndo','historyRedo'].includes(event.inputType)){
              event.preventDefault();(event.inputType==='historyUndo'?undo:redo)();return true;
            }
            return false;
          }
        },
        dispatchTransaction(tr){
          const previous=current.state,next=previous.apply(tr);
          if(tr.docChanged){
            const lines=linesFor(next.doc);
            if(lines.length>4000||lines.some(line=>line.runs.length>4000||line.runs.some(run=>run.text.length>200000))){
              setStatus('This text is too long. Add another section to continue.',true);return;
            }
            write(id,lines,previous.selection,tr);
          }
          current.updateState(next);
          if(view===current)sync();
        }
      });
      record.view=current;
      if(!view||id===(caret?.id??state.selected))view=current;
    }
    const multiple=mounted.filter(entry=>entry.view).length>1;
    all.textContent=multiple?'Format all':'Select all';
    all.title=multiple?'Apply the next format to all article text':'Select all text';
    all.setAttribute('aria-label',all.title);
    bar.hidden=!view;
    sync();
  }
  function unmount(){
    for(const entry of mounted){
      entry.view?.destroy();
      entry.host.replaceWith(entry.source);
    }
    if(wholeArticle)scope(false);
    mounted.length=0;
    view=null;
    toggleMore(false);
  }
  function selectionAt(doc,{anchor,head}){
    if(anchor<=doc.content.size&&head<=doc.content.size)return TextSelection.between(doc.resolve(anchor),doc.resolve(head));
  }
  function split(id){
    if(!view||id!==view.dom.dataset.component||!id.startsWith('new-'))return;
    const {doc,selection}=view.state;
    const before=linesFor(doc.cut(0,selection.to)),after=linesFor(doc.cut(selection.to));
    const empty=[{type:'p',runs:[]}];
    return {before:before.length?before:empty,after:after.length?after:empty};
  }
  updateFonts();
  return {mount,unmount,updateFonts,focus,split,
    reveal(){if(view?.hasFocus())view.dispatch(view.state.tr.scrollIntoView());},
    get selection(){return view&&{id:view.dom.dataset.component,anchor:view.state.selection.anchor,head:view.state.selection.head};}
  };
}
