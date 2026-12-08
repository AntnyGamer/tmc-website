'use strict';

(() => {
  const region=document.querySelector('[data-analytics-panel]');
  if(!region||region.dataset.bound)return;
  region.dataset.bound='true';
  const options=document.querySelector('[data-analytics-options]');
  const choiceStatus=region.querySelector('[role=status]');
  const buttons=[...region.querySelectorAll('button[data-choice]')];
  const page=region.dataset.page;
  const donationPath='/f/support-the-moral-coalitions-mission';
  let choice=null, pageSent=false, changing=false, activeSince=null;

  function setPanel(open){
    region.hidden=!open;
    options.setAttribute('aria-expanded',String(open));
  }
  function referral(){
    if(!document.referrer)return undefined;
    const {origin,hostname}=new URL(document.referrer);
    if(origin===location.origin)return 'internal';
    if(/(^|\.)google\.com$/.test(hostname))return 'google';
    if(/(^|\.)bing\.com$/.test(hostname))return 'bing';
    if(/(^|\.)facebook\.com$/.test(hostname))return 'facebook';
    if(/(^|\.)instagram\.com$/.test(hostname))return 'instagram';
    if(/(^|\.)(?:linkedin\.com|lnkd\.in)$/.test(hostname))return 'linkedin';
    return 'other';
  }

  function emit(name,details={}){
    if(choice!=='allow')return;
    fetch('/analytics/event',{
      method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id:crypto.randomUUID(),name,page,...details}),keepalive:true
    }).catch(()=>{});
  }
  function pageView(){
    if(pageSent||choice!=='allow')return;
    pageSent=true;
    if(document.visibilityState==='visible')activeSince=performance.now();
    emit('page_view',{referrer:referral()});
  }
  fetch('/analytics/consent',{credentials:'same-origin',cache:'no-store'})
    .then(response=>response.ok?response.json():Promise.reject())
    .then(result=>{
      if(!changing&&choice===null){
        choice=result.choice;
        pageView();
      }
    }).catch(()=>{});

  options?.addEventListener('click',()=>{
    setPanel(region.hidden);
    if(region.hidden)return;
    choiceStatus.textContent=choice==='blocked'?'Your browser requests no analytics. Analytics is off.':'';
    buttons[0]?.focus();
  });
  for(const button of buttons)button.addEventListener('click',async()=>{
    if(changing)return;
    changing=true;
    if(button.dataset.choice==='decline'){choice='decline';activeSince=null;}
    for(const control of buttons)control.disabled=true;
    try{
      const response=await fetch('/analytics/consent',{
        method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({choice:button.dataset.choice})
      });
      if(!response.ok)throw Error('Consent could not be saved');
      choice=(await response.json()).choice;
      pageView();
      setPanel(false);
      options?.focus();
    }catch{
      choiceStatus.textContent='Your choice could not be saved. Try again.';
    }finally{
      changing=false;
      for(const control of buttons)control.disabled=false;
    }
  });
  region.addEventListener('keydown',event=>{
    if(event.key!=='Escape')return;
    setPanel(false);
    options.focus();
  });
  document.addEventListener('visibilitychange',()=>{
    if(choice!=='allow')return;
    if(document.visibilityState==='visible')activeSince=performance.now();
    else if(activeSince!==null){
      const engagement=Math.min(1_800_000,Math.round(performance.now()-activeSince));
      activeSince=null;
      if(engagement>=1000)emit('site_engagement',{engagement});
    }
  });
  function donation(event){
    if(event.type==='auxclick'&&event.button!==1)return;
    const anchor=event.target.closest('a[href]');
    if(!anchor)return;
    const link=new URL(anchor.href);
    if(link.protocol==='https:'&&['www.gofundme.com','gofundme.com'].includes(link.hostname)&&link.pathname===donationPath){
      emit('donation_link_clicked');
    }
  }
  document.addEventListener('click',donation);
  document.addEventListener('auxclick',donation);
})();
