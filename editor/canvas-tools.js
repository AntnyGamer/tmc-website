import {footerDefaults,homepageQuestions,safeLink} from './components.js';

const indexOf=(node,selector)=>[...node.parentElement.querySelectorAll(':scope > '+selector)].indexOf(node);
function move(items,from,to){
  items.splice(to,0,...items.splice(from,1));
}

export function createCanvasTools({
  $,state,button,control,task,request,saveDesign,reloadDesign,edit,select,isLocked,findBlock,showFaqControl,
  openTeam,openSiteDesign,openArticle,assetOptions,assetThumbnail,openMedia,mediaUrl,setStatus,sections,assets,getDocument,finishText,editText,teamPageId,
  labelFor,canEditText,openFormat,moveBlock,duplicateNode,toggleHidden,removeNode,addSection,focusInspector,canDuplicate
}){
  const bar=$('canvas-actions'),dialog=$('quick-edit'),form=$('quick-form'),fields=$('quick-fields');
  let anchor,sorter,editing;
  // A click away from shared text saves its own draft before changing context.
  document.addEventListener('click',event=>{
    // These actions wait for this edit and then finish their own work.
    if(!editing||bar.contains(event.target)||event.target.closest('#save,#publish,#preview'))return;
    if(editing()){
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },true);
  window.addEventListener('beforeunload',event=>{if(editing?.changed())event.preventDefault();});
  function hide(){
    anchor=null;
    bar.hidden=true;
    bar.replaceChildren();
  }
  function bounds(node){
    const frame=$('canvas'),box=frame.getBoundingClientRect(),scale=box.width/frame.offsetWidth;
    const rect=node.getBoundingClientRect();
    return {left:box.left+rect.left*scale,top:box.top+rect.top*scale,bottom:box.top+rect.bottom*scale,
      right:box.left+rect.right*scale,scale,box};
  }
  function position(){
    if(!anchor)return;
    if(!anchor.isConnected||state.preview)return hide();
    const {left,top,bottom,right,box}=bounds(anchor);
    bar.hidden=bottom<box.top||top>box.bottom||right<box.left||left>box.right;
    if(bar.hidden)return;
    const x=Math.max(8,Math.min(left,innerWidth-bar.offsetWidth-8));
    const y=top-bar.offsetHeight-8>=Math.max(8,box.top)?top-bar.offsetHeight-8:bottom+8;
    bar.style.left=x+'px';
    bar.style.top=Math.max(6,Math.min(y,innerHeight-bar.offsetHeight-8))+'px';
  }
  function toolbar(node,shared,...items){
    hide();
    anchor=node;
    if(shared){
      const scope=document.createElement('span');
      scope.textContent='Shared across all pages';
      bar.append(scope);
    }
    bar.append(...items.filter(Boolean));
    bar.title='Alt+F10 to focus these tools';
    position();
  }
  $('stage').addEventListener('scroll',position);
  window.addEventListener('resize',position);
  // Keep the current text selection alive until an action takes over.
  bar.addEventListener('mousedown',event=>event.preventDefault());
  bar.addEventListener('keydown',event=>{
    if(event.key==='Escape'){
      event.preventDefault();
      const owner=anchor;
      if(editing?.(true))return;
      hide();
      owner?.focus({preventScroll:true});
    }
  });
  dialog.addEventListener('cancel',event=>{if(form.inert)event.preventDefault();});
  dialog.addEventListener('close',()=>{
    sorter?.destroy();
    sorter=null;
    form.onsubmit=null;
    fields.replaceChildren();
  });

  function panel(node,title,shared,build){
    hide();
    $('quick-title').textContent=title;
    $('quick-scope').hidden=!shared;
    $('quick-error').textContent='';
    const apply=form.querySelector('[type=submit]');
    apply.textContent=shared?'Save shared draft':'Apply';
    fields.replaceChildren();
    const read=build(fields);
    form.onsubmit=event=>{
      event.preventDefault();
      task(async()=>{
        const cancel=dialog.querySelector('[data-close-dialog]');
        form.inert=cancel.disabled=apply.disabled=true;
        try{await read();dialog.close();}
        catch(error){$('quick-error').textContent=error.message;}
        finally{form.inert=cancel.disabled=apply.disabled=false;}
      });
    };
    dialog.removeAttribute('style');
    dialog.showModal();
    if(node.isConnected&&!matchMedia('(max-width:760px), (pointer:coarse)').matches){
      const {left,top,bottom}=bounds(node);
      const y=bottom+8+dialog.offsetHeight<innerHeight?bottom+8:top-dialog.offsetHeight-8;
      dialog.style.margin='0';
      dialog.style.left=Math.max(8,Math.min(left,innerWidth-dialog.offsetWidth-8))+'px';
      const offset=Math.max(8,Math.min(y,innerHeight-dialog.offsetHeight-8));
      dialog.style.top=offset+'px';
      dialog.style.maxHeight='calc(100dvh - '+(offset+8)+'px)';
    }
    fields.querySelector('input,textarea,select')?.focus();
  }

  function shared(node,run,media=''){
    return task(async()=>{
      const draft=await request('site-settings'+(media?'?media='+media:''));
      if(!node.isConnected||node.ownerDocument!==getDocument())return;
      if(draft.version!==Number(getDocument().body.dataset.designVersion)){
        if(editing)editing.conflict();
        else reloadDesign('Another edit changed the shared draft. Review it and try again.');
        return;
      }
      const settings=structuredClone(draft.settings);
      if(media)settings[media]??=draft.defaults[media];
      await run(settings,async()=>{
        await saveDesign(draft,settings);
        reloadDesign();
      });
    });
  }
  function sharedPanel(node,title,build,media){
    shared(node,(settings,save)=>panel(node,title,true,root=>{
      const read=build(root,settings);
      return async()=>{read?.();await save();};
    }),media);
  }

  function inline(node,label,limit,write,multiline=false){
    const doc=node.ownerDocument,style=doc.defaultView.getComputedStyle(node);
    const input=doc.createElement('textarea');
    input.className='editor-shared-text';
    input.setAttribute('aria-label',label);
    input.value=node.textContent.trim();
    input.maxLength=limit;
    input.rows=1;
    const original=input.value;
    const parent=node.closest('button,a')??node;
    const box=parent.getBoundingClientRect(),view=doc.defaultView;
    const scale=bounds(parent).scale;
    const width=Math.min(view.innerWidth-20,Math.max(box.width,260/scale));
    const left=Math.max(10,Math.min(box.left,view.innerWidth-width-10));
    input.style.cssText='position:absolute;z-index:100005;box-sizing:border-box;padding:6px;resize:none;outline:2px solid #2457c5;border:0;background:white;color:#20222b;';
    Object.assign(input.style,{left:left+view.scrollX+'px',top:box.top+view.scrollY+'px',width:width+'px',
      fontFamily:style.fontFamily,fontSize:Math.max(15/scale,parseFloat(style.fontSize))+'px',fontWeight:style.fontWeight,lineHeight:'1.45'});
    const opacity=parent.style.opacity;
    parent.style.opacity='0';
    doc.body.append(input);
    function size(){
      input.style.height='auto';
      input.style.height=Math.min(view.innerHeight*.55,Math.max(box.height,input.scrollHeight+2))+'px';
      position();
    }
    const saveButton=button('Save draft',()=>finish()),cancelButton=button('Cancel',()=>finish(true));
    let conflict=false;
    function finish(cancel=false){
      if(!input.isConnected)return false;
      if(cancelButton.disabled||conflict&&!cancel)return true;
      const text=input.value.trim();
      if(cancel||text===original){
        editing=null;
        editText(null);
        parent.style.opacity=opacity;
        input.remove();
        hide();
        if(conflict)reloadDesign('Loaded the latest shared draft.');
        return false;
      }
      if(!text){setStatus(label+' needs text.',true);input.focus();return true;}
      if(!state.busy){
        input.readOnly=saveButton.disabled=cancelButton.disabled=true;
        finish.pending=shared(node,async(settings,save)=>{
          write(settings,text);
          try{await save();}
          catch(error){
            if(error.status===409)return finish.conflict();
            throw error;
          }
          cancelButton.disabled=false;
          finish(true);
        }).finally(()=>{
          finish.pending=undefined;
          cancelButton.disabled=false;
          input.readOnly=saveButton.disabled=conflict;
        });
      }
      return true;
    }
    editing=finish;
    finish.conflict=()=>{
      conflict=true;
      bar.querySelector('span').textContent='Draft changed. Copy your text before reloading.';
      cancelButton.textContent='Reload draft';
      saveButton.hidden=true;
      position();
      input.focus();
      input.select();
      setStatus('Another edit changed the shared draft. Copy your text, then reload and review the changes.',true);
    };
    finish.changed=()=>input.value.trim()!==original;
    finish.control=input;
    editText(finish);
    input.onkeydown=event=>{
      event.stopPropagation();
      if(event.isComposing||input.readOnly)return;
      if(event.key==='Escape'){event.preventDefault();finish(true);parent.focus({preventScroll:true});}
      if(event.key==='Enter'&&(!multiline||event.ctrlKey||event.metaKey)){event.preventDefault();finish();}
    };
    input.oninput=size;
    size();
    toolbar(input,true,saveButton,cancelButton);
    input.focus({preventScroll:true});
    input.select();
  }

  function reorder(node,items,commit){
    const from=items.indexOf(node);
    if(from<0||items.length<2)return [];
    const controls=[-1,1].map(step=>{
      const action=button(step<0?'Earlier':'Later',()=>commit(from,from+step));
      action.disabled=!items[from+step]||isLocked(items[from+step]);
      return action;
    });
    const grip=button('Drag',()=>{});
    grip.dataset.grip='';
    grip.title='Drag to reorder or use Earlier and Later';
    grip.onpointerdown=event=>{
      if(event.button!==0)return;
      event.preventDefault();
      const id=event.pointerId;
      grip.setPointerCapture(id);
      let dest=-1;
      function clear(){
        items[dest]?.classList.remove('editor-drop');
        grip.onpointerup=grip.onpointermove=grip.onlostpointercapture=null;
        document.removeEventListener('keydown',cancel,true);
        node.ownerDocument.removeEventListener('keydown',cancel,true);
        if(grip.hasPointerCapture(id))grip.releasePointerCapture(id);
      }
      function cancel(e){
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();clear();}
      }
      document.addEventListener('keydown',cancel,true);
      node.ownerDocument.addEventListener('keydown',cancel,true);
      grip.onlostpointercapture=clear;
      grip.onpointermove=e=>{
        items[dest]?.classList.remove('editor-drop');
        const {box,scale}=bounds(node);
        const x=(e.clientX-box.left)/scale,y=(e.clientY-box.top)/scale;
        const view=node.ownerDocument.defaultView;
        if(y<32||y>view.innerHeight-32)view.scrollBy(0,y<32?-32:32);
        dest=items.findIndex(item=>{
          const r=item.getBoundingClientRect();
          return x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom;
        });
        if(dest!==from&&dest>=0&&!isLocked(items[dest]))items[dest].classList.add('editor-drop');
      };
      grip.onpointerup=()=>{
        clear();
        if(dest>=0&&dest!==from&&!isLocked(items[dest]))commit(from,dest);
      };
    };
    return [grip,...controls];
  }

  function faqValue(node,settings){
    const root=node.closest('[data-faq]');
    if(!root.querySelector('[data-faq-category]'))return {questions:homepageQuestions(settings.faq),home:true};
    const tab=node.matches('[data-faq-category]')?node:
      root.querySelector('[aria-controls="'+CSS.escape(node.closest('.faq-questions').id)+'"]');
    const group=settings.faq.find(item=>item.id===tab?.dataset.faqCategory);
    if(!group)throw Error('Reload the FAQ to edit this category.');
    return {group,questions:group.questions};
  }
  function faq(node,event){
    const tab=node.closest('[data-faq-category]');
    const row=node.closest('.faq-question');
    const more=node.closest('[data-faq-link]')?'footerLink':node.closest('.faq-more')?'homeButton':null;
    const manage=button('Manage FAQs',()=>openSiteDesign('faq',row?.querySelector('button').textContent));
    if(more){
      inline(node.closest('a'),'Link label',600,(settings,text)=>{
        ((settings.widgetCopy??={}).faq??={})[more]=text;
      });
    }else if(tab){
      const active=tab.getAttribute('aria-pressed')==='true';
      showFaqControl(tab);
      const rename=()=>inline(tab,'Category name',100,(settings,text)=>{faqValue(tab,settings).group.label=text;});
      if(active&&event.detail)return rename();
      const tabs=[...tab.parentElement.children];
      toolbar(tab,true,button('Rename',rename),...reorder(tab,tabs,(from,to)=>
        shared(tab,async(settings,save)=>{move(settings.faq,from,to);await save();})),manage);
    }else if(row){
      const toggle=row.querySelector('button');
      const index=indexOf(row,'.faq-question');
      const update=key=> (settings,value)=>{faqValue(row,settings).questions[index][key]=value;};
      const question=()=>inline(toggle.querySelector('span'),'Question',1000,update('title'));
      if(node.closest('.faq-answer'))return inline(row.querySelector('.faq-answer'),'Answer',10000,update('answer'),true);
      if(node.matches('button span')&&event.detail)return question();
      showFaqControl(toggle);
      const rows=[...row.parentElement.querySelectorAll(':scope > .faq-question')];
      const moveCategory = !row.closest('[data-faq]').querySelector('[data-faq-category]') ? null :
        button('Move to category',()=>sharedPanel(row,'Move question',(root,settings)=>{
          const {group,questions}=faqValue(row,settings);
          const targets=settings.faq.filter(item=>item!==group && item.questions.length<200);
          if(questions.length===1)throw Error('Keep at least one question in each category. Add another question before moving this one.');
          if(!targets.length)throw Error('Add another category with room for this question first.');
          const destination=control(root,'Destination category',targets[0].id,{values:targets.map(item=>[item.label,item.id])});
          return ()=>{
            const target=targets.find(item=>item.id===destination.value);
            if(!target)throw Error('Choose a destination category.');
            target.questions.push(...questions.splice(index,1));
          };
        }));
      toolbar(toggle,true,button('Edit question',question),moveCategory,...reorder(row,rows,(from,to)=>
        shared(row,async(settings,save)=>{
          const {questions,home}=faqValue(row,settings);
          move(questions,from,to);
          if(home)questions.forEach((item,i)=>item.homePosition=i+1);
          await save();
        })),manage);
    }else openSiteDesign('faq');
  }

  function linkFields(root,item,list=false){
    const label=control(root,'Label',item.label,{length:100,required:true});
    const href=control(root,'Destination',item.href,{length:1800,required:true});
    return ()=>{
      const url=safeLink(href.value.trim());
      if(!label.value.trim()||!url)throw Error('Enter a label and a valid URL or page path.');
      if(list&&label.value.includes('|'))throw Error('Remove the | character from the label. Site design uses it to separate labels and URLs.');
      item.label=label.value.trim();
      item.href=url;
    };
  }
  function navigation(node){
    sharedPanel(node,'Navigation link',(root,settings)=>{
      const menu=node.ownerDocument.querySelector('header nav[aria-label="Site"],header nav[aria-label="Site navigation"]')??node.closest('nav');
      if(!settings.navigation){
        settings.navigation=[...menu.querySelectorAll('a[href]')].map(a=>({
          label:a.textContent.trim(),href:a.getAttribute('href'),children:[]
        }));
        const note=document.createElement('p');
        note.textContent='Saving creates a custom menu. Turn off the custom menu in Site design to return to automatic page links.';
        root.append(note);
      }
      // Every menu renders the parent link followed by its dropdown links.
      const link=node.closest('a');
      const index=[...link.closest('nav').querySelectorAll('a[href]')].indexOf(link);
      const entries=settings.navigation.flatMap(group=>[group,...group.children].map(item=>({group,item})));
      const {group,item}=entries[index]??{};
      if(!group||item.href!==link.getAttribute('href'))throw Error('Open Site design to edit this menu.');
      const read=linkFields(root,item,true);
      if(item!==group)return read;
      const list=document.createElement('div');
      list.className='fields';
      const rows=[];
      function add(item){
        const row=document.createElement('fieldset');
        const legend=document.createElement('legend');
        legend.textContent='Dropdown item';
        row.append(legend);
        const get=linkFields(row,item,true);
        row.append(button('Remove item',()=>row.remove()));
        list.append(row);
        rows.push({row,get,item});
      }
      group.children.forEach(add);
      root.append(list,button('Add dropdown item',()=>{add({label:'',href:''});list.lastChild.querySelector('input').focus();}));
      return ()=>{
        read();
        group.children=rows.filter(({row})=>row.isConnected).map(({get,item})=>{get();return item;});
      };
    });
  }
  function imageChoice(root,label,src){
    const input=control(root,label,src,{values:[],required:true});
    assetOptions(input,'image',src,'Choose an image');
    return input;
  }
  function region(node){
    const parent=node.closest('header,footer'),position=parent.localName;
    const link=node.closest('a'),block=node.closest('[data-region-index]');
    const getBlock=settings=>settings[position+'Layout'].blocks[Number(block.dataset.regionIndex)];
    const summary=node.closest('details > summary');
    const footerCopy=node.closest('[data-footer-copy]');
    const newsletter=node.closest('[data-footer-newsletter]');
    if(footerCopy){
      inline(footerCopy,'Footer text',600,(settings,text)=>{
        ((settings.widgetCopy??={}).footer??={})[footerCopy.dataset.footerCopy]=text;
      });
    }else if(newsletter){
      sharedPanel(newsletter,'Newsletter form',(root,settings)=>{
        const copy={...footerDefaults,...settings.widgetCopy?.footer};
        const keys=['emailLabel','emailPlaceholder','consent','subscribe'];
        const fields=keys.map(key=>[key,control(root,key.replace(/([A-Z])/g,' $1').replace(/^./,char=>char.toUpperCase()),copy[key],{length:600,required:key!=='emailPlaceholder'})]);
        return ()=>{
          const overrides=((settings.widgetCopy??={}).footer??={});
          for(const [key,input] of fields){
            const value=input.value.trim();
            if(key!=='emailPlaceholder'&&!value)throw Error('Complete the newsletter labels.');
            overrides[key]=value;
          }
        };
      });
    }else if(summary){
      summary.parentElement.open=!summary.parentElement.open;
    }else if(node.closest('nav[aria-label="Social Bar"],nav[aria-label="Social links"],[data-footer-social]')&&link){
      sharedPanel(link,'Social link',(root,settings)=>{
        const social=settings.socials.find(item=>item.href===link.getAttribute('href'));
        if(!social)throw Error('This social link was changed. Reopen Site design.');
        return linkFields(root,social,true);
      });
    }else if(node.closest('nav')&&link){
      navigation(node);
    }else if(node.closest('img')||link?.querySelector('img')){
      sharedPanel(node,'Choose image',(root,settings)=>{
        const custom=block&&getBlock(settings);
        const image=custom?.type==='image';
        const pick=imageChoice(root,image?'Layout image':'Shared logo',image?custom.src:settings.logo);
        const alt=image&&control(root,'Alt text',custom.alt,{length:350});
        if(!image){
          pick.required=false;
          pick.options[0].textContent='Site default';
        }
        const preview=document.createElement('img');
        preview.className='choice-preview';
        preview.alt='Selected image';
        const original=node.closest('img')??link.querySelector('img');
        const show=()=>{preview.src=pick.value?mediaUrl(pick.value):original.src;};
        pick.onchange=show;
        show();
        root.prepend(preview);
        return ()=>{
          if(image){custom.src=pick.value;custom.alt=alt.value;}
          else if(pick.value)settings.logo=pick.value;
          else delete settings.logo;
        };
      });
    }else if(block&&link){
      sharedPanel(link,'Layout link',(root,settings)=>{
        const item=getBlock(settings);
        const data={label:item.text,href:item.href};
        const read=linkFields(root,data);
        return ()=>{read();item.text=data.label;item.href=data.href;};
      });
    }else if(link?.matches('[id$="mu4obubs"],[id$="mx8czv1rb5ed"],[data-footer-action]')){
      const key=link.dataset.footerAction??(link.id.endsWith('mu4obubs')?'donation':'join');
      sharedPanel(link,key==='join'?'Join button':'Donation button',(root,settings)=>{
        const item=settings[key]??={label:link.querySelector('.label')?.textContent??link.textContent,href:link.getAttribute('href')};
        if(key==='donation'){
          const label=control(root,'Label',item.label,{length:100,required:true});
          const note=document.createElement('p');
          note.textContent='Edit the payment links on the Donate page.';
          root.append(note);
          return ()=>{
            if(!label.value.trim())throw Error('Enter a donation button label.');
            item.label=label.value.trim();
          };
        }
        return linkFields(root,item);
      });
    }else if(node.closest('p')&&(block||node.closest('[id$="mu4obuao"],[id$="mu4d6v7e"]'))){
      inline(node.closest('p'),'Message',block?500:240,(settings,text)=>{
        if(block)getBlock(settings).text=text;
        else settings[position]=text;
      });
    }else if(!link)openSiteDesign(position);
    else return false;
    return true;
  }
  function video(tile){
    sharedPanel(tile,'Featured video',(root,settings)=>{
      const index=indexOf(tile,'.video-tile');
      const item=settings.featuredVideos[index];
      const title=control(root,'Video title',item.title,{length:250,required:true});
      const url=control(root,'YouTube URL',item.videoUrl,{length:1800,required:true});
      return ()=>{item.title=title.value.trim();item.videoUrl=url.value.trim();};
    },'featuredVideos');
  }

  function photos(root,items,current,album){
    const strip=document.createElement('div');
    strip.className='photo-order';
    root.append(strip);
    const src=album?'photo':'src',alt=album?'altText':'alt';
    const photo=imageChoice(root,'Replace photo',items[current][src]);
    const description=control(root,'Alt text',items[current][alt],{length:350});
    const actions=document.createElement('div');actions.className='inline';
    function shift(index){
      move(items,current,index);
      current=index;
      render();
    }
    const prev=button('Earlier',()=>shift(current-1)),next=button('Later',()=>shift(current+1));
    const remove=button('Remove photo',()=>{
      items.splice(current,1);
      current=Math.min(current,items.length-1);
      render();
    });
    actions.append(prev,next,remove);
    root.append(actions);
    function render(){
      strip.replaceChildren(...items.map((item,i)=>{
        const thumb=button('',()=>{current=i;render();strip.children[i].focus();});
        const image=assetThumbnail(assets().find(asset=>asset.path===item[src])??{kind:'image',path:item[src]});
        image.alt='Photo '+(i+1);
        thumb.append(image);
        thumb.setAttribute('aria-pressed',String(i===current));
        return thumb;
      }));
      const item=items[current];
      prev.disabled=current<=0;
      next.disabled=current>=items.length-1;
      remove.disabled=!item||album&&items.length===1;
      photo.disabled=description.disabled=!item;
      assetOptions(photo,'image',item?.[src]??'','Choose an image');
      description.value=item?.[alt]??'';
      strip.children[current]?.scrollIntoView({block:'nearest',inline:'nearest'});
    }
    photo.onchange=()=>{
      const item=items[current];
      item[src]=photo.value;
      item[alt]=assets().find(asset=>asset.path===photo.value)?.alt??'';
      if(album){item.caption='';item.description='';}
      render();
    };
    description.oninput=()=>{items[current][alt]=description.value;};
    render();
    sorter=window.Sortable.create(strip,{animation:120,delay:160,delayOnTouchOnly:true,onEnd:({oldIndex,newIndex})=>{
      current=oldIndex;shift(newIndex);
    }});
    requestAnimationFrame(()=>strip.children[current]?.scrollIntoView({block:'nearest',inline:'nearest'}));
  }
  function albumPhoto(node){
    const album=node.closest('.album-album');
    const index=indexOf(album,'.album-album');
    const slide=node.closest('[data-slide]');
    sharedPanel(node,'Event photos',(root,settings)=>{
      const items=settings.albums[index];
      const name=items[0].gallery;
      const event=control(root,'Portal event ID for this album (optional)',settings.albumEvents?.[name]??'',{length:18});
      event.inputMode='numeric';
      photos(root,items,indexOf(slide,'[data-slide]'),true);
      return ()=>{
        const id=event.value.trim();
        if(id&&!/^[1-9]\d{0,17}$/.test(id))throw Error('Enter the number from the public event URL.');
        if(id)(settings.albumEvents??={})[name]=id;
        else if(settings.albumEvents)delete settings.albumEvents[name];
      };
    },'albums');
  }

  function localField(node,label,property){
    finishText();
    const id=node.dataset.component;
    panel(node,label,false,root=>{
      const link=property==='href';
      const isText=property==='text';
      const current=isText?node.textContent:(node.getAttribute(property)??(node.matches('video')?node.getAttribute('aria-label'):'')??'');
      const input=control(root,label,current,{length:link?1800:isText?10000:350,required:link,multiline:isText});
      return ()=>{
        const value=link?safeLink(input.value.trim()):input.value;
        if(link&&!value)throw Error('Enter a valid URL or page path.');
        edit(()=>{
          const patch=state.doc.changes[id]??={};
          patch[property]=value;
          if(isText)delete patch.richText;
        });
      };
    });
  }
  function link(element){
    const node=element.closest('a[data-component]');
    if(node&&!isLocked(node))toolbar(node,false,button('Edit link',()=>localField(node,'Destination','href')));
  }
  function selected(node){
    const tagPill=label=>{
      const pill=document.createElement('span');
      pill.className='canvas-action-label';
      pill.textContent=label;
      return pill;
    };
    const kindLabel=labelFor?labelFor(node).slice(0,22):node.localName;
    if(node.matches('img,video')){
      toolbar(node,false,
        tagPill(node.localName==='img'?'Image':'Video'),
        button('Replace',()=>{openMedia(null,'',node.localName==='img'?'image':'video');}),
        !$('crop-open').hidden&&button('Crop',()=>$('crop-open').click()),
        button('Alt text',()=>localField(node,'Alt text','alt')),
        button('Style',()=>focusInspector?.('Appearance')),
        canDuplicate?.()&&button('Duplicate',()=>duplicateNode?.()),
        button(node.hidden?'Show':'Hide',()=>toggleHidden?.()),
        button('Delete',()=>removeNode?.()));
    }else if(node.matches('a')){
      toolbar(node,false,
        tagPill(node.matches('.button,.site-action')?'Button':'Link'),
        canEditText?.(node)&&button('Edit text',()=>localField(node,'Text','text')),
        button('Link',()=>localField(node,'Destination','href')),
        button('Style',()=>focusInspector?.('Typography')),
        canDuplicate?.()&&button('Duplicate',()=>duplicateNode?.()),
        button('Delete',()=>removeNode?.()));
    }else if(node.matches('main > [data-page-section]')){
      const items=sections();
      const controls=reorder(node,items,(from,to)=>{
        const order=items.map(item=>item.dataset.pageSection);
        move(order,from,to);
        edit(()=>{state.doc.order=order;});
      });
      toolbar(node,false,
        tagPill(kindLabel||'Section'),
        ...controls,
        button('+ Section',()=>addSection?.()),
        button('Style',()=>focusInspector?.('Appearance')),
        canDuplicate?.()&&button('Duplicate',()=>duplicateNode?.()),
        button('Hide',()=>toggleHidden?.()),
        button('Delete',()=>removeNode?.()));
    }else{
      const found=findBlock(node.dataset.component);
      const isText=canEditText?.(node);
      toolbar(node,false,
        tagPill(kindLabel||'Element'),
        isText&&button('Edit text',()=>localField(node,'Text','text')),
        isText&&!node.matches('a')&&button('Format',()=>openFormat?.()),
        button('Style',()=>focusInspector?.(isText?'Typography':'Appearance')),
        found&&button('Up',()=>moveBlock?.(-1)),
        found&&button('Down',()=>moveBlock?.(1)),
        canDuplicate?.()&&button('Duplicate',()=>duplicateNode?.()),
        button('Hide',()=>toggleHidden?.()),
        button('Delete',()=>removeNode?.()));
    }
  }
  function managedPhoto(node){
    const gallery=node.closest('[data-gallery-block]');
    const found=findBlock(gallery.dataset.component);
    const block=found.section.blocks[found.index];
    const item=node.closest('li'),items=[...item.parentElement.children];
    select(gallery.dataset.component);
    toolbar(node,false,button('Edit photos',()=>panel(node,'Gallery photos',false,root=>{
      const list=structuredClone(block.images);
      photos(root,list,items.indexOf(item),false);
      return ()=>edit(()=>{block.images=list;});
    })),...reorder(item,items,(from,to)=>edit(()=>move(block.images,from,to))),
    button('Remove',()=>edit(()=>block.images.splice(items.indexOf(item),1))));
  }

  const target=node=>node.closest('[data-faq-category],.faq-question button,.faq-answer,.faq-more,[data-article-id] :is(h2,p,img),[data-team-member] img,.video-tile,.album-photoButton,[data-gallery-block] img,header a,footer a,header p,footer p,footer [data-footer-copy],footer [data-footer-newsletter]');
  function click(node,event){
    const card=node.closest('[data-article-id]');
    const portrait=node.closest('.team-portrait');
    if(node.closest('[data-faq],[data-faq-link]'))faq(node,event);
    else if(node.closest('header,footer'))return region(node);
    else if(card&&node.closest('h2,p,img,a')){
      const focus=node.closest('p')?'article-summary':node.closest('img')?'article-cover':null;
      openArticle({id:card.dataset.articleId},()=>{
        if(focus){$('article-settings').click();$(focus).focus();}
        else $('canvas').addEventListener('load',()=>getDocument().querySelector('main h1')?.focus(),{once:true});
      });
    }else if(portrait&&state.path===teamPageId){
      select(portrait.closest('[data-component]')?.dataset.component);
      openTeam(portrait.closest('[data-team-member]').dataset.teamMember);
    }else if(node.closest('.video-tile'))video(node.closest('.video-tile'));
    else if(node.closest('.album-photoButton'))albumPhoto(node);
    else if(node.matches('[data-gallery-block] li img'))managedPhoto(node);
    else return false;
    return true;
  }
  return {position,hide,target,click,link,selected};
}
