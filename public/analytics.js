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
  let choice=null, pageSent=false, changing=false;

  function emit(name){
    if(choice!=='allow')return;
    fetch('/analytics/event',{
      method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id:crypto.randomUUID(),name,page}),keepalive:true
    }).catch(()=>{});
  }
  function pageView(){
    if(pageSent||choice!=='allow')return;
    pageSent=true;
    emit('page_view');
  }
  fetch('/analytics/consent',{credentials:'same-origin',cache:'no-store'})
    .then(response=>response.ok?response.json():Promise.reject())
    .then(result=>{
      if(!changing&&choice===null){
        choice=result.choice;
        if(!choice)region.hidden=false;
        pageView();
      }
    }).catch(()=>{});

  options?.addEventListener('click',()=>{
    region.hidden=false;
    choiceStatus.textContent=choice==='blocked'?'Your browser requests no analytics. Analytics is off.':'';
    buttons[0]?.focus();
  });
  for(const button of buttons)button.addEventListener('click',async()=>{
    if(changing)return;
    changing=true;
    if(button.dataset.choice==='decline')choice='decline';
    for(const control of buttons)control.disabled=true;
    try{
      const response=await fetch('/analytics/consent',{
        method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({choice:button.dataset.choice})
      });
      if(!response.ok)throw Error('Consent could not be saved');
      choice=(await response.json()).choice;
      pageView();
      region.hidden=true;
      options?.focus();
    }catch{
      choiceStatus.textContent='Your choice could not be saved. Try again.';
    }finally{
      changing=false;
      for(const control of buttons)control.disabled=false;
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
