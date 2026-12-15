'use strict';

(() => {
  const canvas=document.body.hasAttribute('data-canvas');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const carousels=new Map();
  const motionObserver='IntersectionObserver' in window?new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(!entry.isIntersecting)continue;
      animate(entry.target);
      motionObserver.unobserve(entry.target);
    }
  },{threshold:.12}):null;
  function animate(node){
    if(reduced.matches)return;
    const frames={
      fade:[{opacity:0},{opacity:1}],rise:[{opacity:0,transform:'translateY(18px)'},{opacity:1,transform:'none'}],
      zoom:[{opacity:.5,scale:'.96'},{opacity:1,scale:'1'}]
    }[node.dataset.motion];
    if(frames)node.animate(frames,{duration:Number(node.dataset.duration),delay:Number(node.dataset.delay),easing:'ease-out'});
  }
  function activate(){
    for(const [root,dispose] of carousels){
      if(!root.isConnected){dispose();carousels.delete(root);}
    }
    for(const root of document.querySelectorAll('[data-managed-gallery=carousel]')){
      if(carousels.has(root))continue;
      const track=root.querySelector('.managed-photos');
      const slides=[...track.children],status=root.querySelector('[data-slide-status]');
      if(slides.length<2)continue;
      let index=0,paused=reduced.matches;
      const toggle=root.querySelector('[data-autoplay]');
      const move=(next,manual)=>{
        index=(next+slides.length)%slides.length;
        track.scrollTo({left:slides[index].offsetLeft-slides[0].offsetLeft,behavior:reduced.matches?'instant':'smooth'});
        status.setAttribute('aria-live',manual?'polite':'off');
        status.textContent=(index+1)+' / '+slides.length;
      };
      let scroll;
      track.addEventListener('scroll',()=>{
        clearTimeout(scroll);
        scroll=setTimeout(()=>{
          const distances=slides.map(slide=>Math.abs(slide.offsetLeft-slides[0].offsetLeft-track.scrollLeft));
          index=distances.indexOf(Math.min(...distances));
          status.textContent=(index+1)+' / '+slides.length;
        },130);
      },{passive:true});
      root.addEventListener('click',event=>{
        const step=event.target.closest('[data-slide-by]');
        if(step){move(index+Number(step.dataset.slideBy),true);pause(true);}
        if(event.target.closest('[data-autoplay]'))pause(!paused);
      });
      root.addEventListener('keydown',event=>{
        if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
        event.preventDefault();
        move(index+(event.key==='ArrowRight'?1:-1),true);pause(true);
      });
      function pause(value){
        paused=value;
        if(toggle){
          toggle.textContent=paused?(toggle.dataset.playLabel||'Play slideshow'):(toggle.dataset.pauseLabel||'Pause slideshow');
          toggle.setAttribute('aria-pressed',String(!paused));
        }
      }
      pause(paused);
      const timer=toggle?setInterval(()=>{
        if(root.isConnected&&!paused&&!document.hidden&&!root.matches(':hover,:focus-within')&&!document.querySelector('dialog[open]'))move(index+1,false);
      },Number(root.dataset.interval)*1000):null;
      carousels.set(root,()=>{clearTimeout(scroll);clearInterval(timer);});
    }
    for(const node of document.querySelectorAll('[data-motion]:not([data-motion-ready])')){
      node.dataset.motionReady='';
      if(node.dataset.motionTrigger==='scroll'&&motionObserver)motionObserver.observe(node);
      else if(node.dataset.motionTrigger==='load')animate(node);
    }
  }
  function showPopup(root,automatic=false){
    const dialog=root.querySelector('dialog'),opener=root.querySelector('[data-popup-open]');
    if(!dialog||dialog.open||!root.getClientRects().length||document.querySelector('dialog[open]'))return;
    const key='tmc-popup-'+dialog.id;
    if(automatic){
      if(canvas||document.hidden||document.activeElement?.matches('input,textarea,select,[contenteditable]'))return;
      try{if(sessionStorage.getItem(key))return;sessionStorage.setItem(key,'1');}catch{}
    }
    const focus=document.activeElement;
    dialog.addEventListener('close',()=>{(focus&&focus!==document.body?focus:opener)?.focus({preventScroll:true});},{once:true});
    dialog.showModal();
  }
  document.addEventListener('click',event=>{
    const opener=event.target.closest('[data-popup-open]');
    if(opener)showPopup(opener.closest('[data-popup-block]'));
  });
  if(!canvas){
    const automatic=document.querySelector('[data-popup-trigger=delay],[data-popup-trigger=scroll]');
    if(automatic?.dataset.popupTrigger==='delay')setTimeout(()=>showPopup(automatic,true),Number(automatic.dataset.popupThreshold)*1000);
    else if(automatic){
      const scroll=()=>{
        const height=document.documentElement.scrollHeight-innerHeight;
        if(height>0&&100*scrollY/height>=Number(automatic.dataset.popupThreshold)){
          removeEventListener('scroll',scroll);
          showPopup(automatic,true);
        }
      };
      addEventListener('scroll',scroll,{passive:true});
    }
  }
  activate();
  if(canvas){document.addEventListener('tmc:canvas-update',activate);return;}

  let turnstile;
  function challengeScript(){
    return turnstile??=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.onload=()=>window.turnstile.ready(resolve);
      script.onerror=()=>{turnstile=null;script.remove();reject(Error('The security check could not load. Try again.'));};
      document.head.append(script);
    });
  }
  for(const form of document.querySelectorAll('[data-managed-form]')){
    let key,token='',widget,mounting=false,sending=false;
    const status=form.querySelector('[data-form-result]'),button=form.querySelector('[type=submit]');
    const sitekey=form.dataset.turnstileKey;
    const newsletter=form.hasAttribute('data-newsletter-form');
    async function mount(){
      if(!sitekey||mounting||widget!==undefined)return;
      mounting=true;
      try{
        await challengeScript();
        widget=window.turnstile.render(form.querySelector('[data-form-challenge]'),{
          sitekey,action:'custom_form','response-field':false,
          ...(form.hasAttribute('data-footer-newsletter')?{size:'compact'}:{}),
          callback:value=>{token=value;status.textContent='';},
          'expired-callback':()=>{token='';},
          'error-callback':()=>{token='';status.textContent=form.dataset.securityError||'The security check could not complete. Try again.';}
        });
      }catch(error){status.textContent=error.message;}
      finally{mounting=false;}
    }
    form.addEventListener('focusin',mount);
    form.addEventListener('input',()=>{if(!sending)key=undefined;});
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if(sending)return;
      if(sitekey&&!token){await mount();status.textContent=form.dataset.challengePrompt||'Complete the security check and submit again.';status.focus();return;}
      const values={},consent=form.elements.consent?.checked??false;
      for(const field of form.elements){
        if(!field.name.startsWith('field-'))continue;
        values[field.name]=field.type==='checkbox'?field.checked:field.value;
      }
      sending=true;button.disabled=true;status.textContent=form.dataset.progressText||'Submitting…';
      try{
        const response=await fetch(newsletter?'/submit/newsletter':'/submit/custom',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({key:key??=crypto.randomUUID(),route:form.dataset.pageRoute,id:form.dataset.managedForm,
            ...(newsletter?{email:form.elements.email.value}:{values}),consent,website:form.elements.website.value,captcha:token}),signal:AbortSignal.timeout(12000)});
        const result=await response.json();
        if(!response.ok)throw Error(result.error||'The form could not be submitted.');
        form.reset();key=undefined;status.textContent=form.dataset.successText||result.message;
      }catch(error){status.textContent=form.dataset.errorText||error.message||'The form could not be submitted.';}
      finally{
        sending=false;button.disabled=false;
        if(widget!==undefined){token='';window.turnstile.reset(widget);}
        status.focus();
      }
    });
  }
})();
