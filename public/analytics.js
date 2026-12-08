'use strict';

(() => {
  const script=document.currentScript;
  const path=script?.dataset.gaPath;
  if(!path||document.querySelector('script[data-tmc-google-tag]'))return;
  const consent=document.querySelector('[data-ga-consent]');
  const status=consent?.querySelector('[role=status]');
  const buttons=consent?[...consent.querySelectorAll('button[data-choice]')]:[];
  const verification=script.dataset.verification;
  const measurement='G-ZEL3RRECJP';
  const cookiePrefix='tmc_site';
  const disable='ga-disable-'+measurement;
  const tag='https://www.googletagmanager.com/gtag/js?id='+measurement;
  const sources=new Set(['google','bing','duckduckgo','yahoo','youtube','facebook','instagram','linkedin','tiktok','x','newsletter','tmc','wix','resend']);
  const mediums=new Set(['email','organic','social','referral','cpc','paid_social','qr','print']);
  const campaigns=new Set((script.dataset.campaigns||'').split(',').filter(Boolean));
  const referrals=[
    [/(^|\.)google\.(?:com|[a-z]{2}|co\.[a-z]{2})$/,'https://www.google.com'],
    [/(^|\.)bing\.com$/,'https://www.bing.com'],
    [/(^|\.)duckduckgo\.com$/,'https://duckduckgo.com'],
    [/(^|\.)yahoo\.com$/,'https://search.yahoo.com'],
    [/(^|\.)youtube\.com$/,'https://www.youtube.com'],
    [/(^|\.)facebook\.com$/,'https://www.facebook.com'],
    [/(^|\.)instagram\.com$/,'https://www.instagram.com'],
    [/(^|\.)(?:linkedin\.com|lnkd\.in)$/,'https://www.linkedin.com'],
    [/(^|\.)tiktok\.com$/,'https://www.tiktok.com'],
    [/(^|\.)(?:twitter\.com|x\.com|t\.co)$/,'https://x.com']
  ];
  let choice='decline',activePage=null;

  function context(){
    const url=new URL(path,location.origin);
    let referrer='';
    if(!verification&&document.referrer){
      const previous=new URL(document.referrer);
      if(previous.origin!==location.origin){
        referrer=referrals.find(([pattern])=>pattern.test(previous.hostname))?.[1]??'';
      }
    }
    if(!verification){
      const visited=new URL(location.href);
      if(visited.hash&&(!/^#[a-z][a-z0-9_-]{0,32}$/i.test(visited.hash)||path==='/apply'))return null;
      const allowed={utm_source:sources,utm_medium:mediums,utm_campaign:campaigns};
      for(const [name,value] of visited.searchParams){
        if(!Object.hasOwn(allowed,name)||!allowed[name].has(value)||url.searchParams.has(name))return null;
        url.searchParams.set(name,value);
      }
    }
    const name=path==='/'?'Home':path.slice(1).split('/').join(' ');
    const page={page_location:url.href,page_referrer:referrer,page_title:name};
    for(const [parameter,field] of [['utm_source','campaign_source'],['utm_medium','campaign_medium'],['utm_campaign','campaign_name']]){
      if(url.searchParams.has(parameter))page[field]=url.searchParams.get(parameter);
    }
    return page;
  }

  function clearCookies(){
    for(const item of document.cookie.split(';')){
      const name=item.split('=')[0].trim();
      if(/^[a-zA-Z0-9_]+$/.test(name)&&name.startsWith(cookiePrefix+'_')){
        document.cookie=name+'=; Max-Age=0; Path=/; Secure; SameSite=Lax';
      }
    }
  }

  function gtag(){ window.dataLayer.push(arguments); }

  function start(){
    const page=context();
    if(activePage||choice!=='allow'||!page||navigator.globalPrivacyControl===true)return;
    activePage=page;
    window[disable]=false;
    window.dataLayer=window.dataLayer||[];
    gtag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
    gtag('consent','update',{analytics_storage:'granted'});
    gtag('js',new Date());
    gtag('set',page);
    gtag('config',measurement,{...page,send_page_view:false,allow_google_signals:false,
      allow_ad_personalization_signals:false,cookie_domain:'none',cookie_prefix:cookiePrefix});
    const loader=document.createElement('script');
    loader.src=tag;
    loader.async=true;
    loader.referrerPolicy='no-referrer';
    loader.dataset.tmcGoogleTag='';
    document.head.append(loader);
    if(verification){
      emit('membership_application_completed');
      if(verification==='newsletter')emit('newsletter_subscription_confirmed');
    }else{
      emit('page_view');
    }
  }

  function emit(name){
    if(activePage&&choice==='allow'&&navigator.globalPrivacyControl!==true){
      gtag('event',name,{send_to:measurement,...activePage});
    }
  }

  function show(){
    if(!status)return;
    status.textContent=choice==='blocked'?'Analytics is off because your browser sends Global Privacy Control.':
      choice==='allow'?'Analytics is allowed on this browser.':'Analytics is off on this browser.';
    buttons.forEach(button=>{button.disabled=choice==='blocked';});
  }

  function apply(response){
    choice=navigator.globalPrivacyControl===true?'blocked':response.choice;
    window[disable]=choice!=='allow';
    if(choice==='allow'){
      if(activePage)gtag('consent','update',{analytics_storage:'granted'});
      else start();
    }else{
      if(activePage)gtag('consent','update',{analytics_storage:'denied'});
      clearCookies();
    }
    show();
  }

  if(verification){
    apply({choice:'allow'});
    return;
  }

  const preference=fetch('/analytics/consent',{credentials:'same-origin',cache:'no-store'})
    .then(response=>response.ok?response.json():Promise.reject())
    .then(apply).catch(()=>{if(status)status.textContent='Analytics preferences are temporarily unavailable.';});
  for(const button of buttons)button.addEventListener('click',async()=>{
    buttons.forEach(control=>{control.disabled=true;});
    await preference;
    if(button.dataset.choice==='decline')apply({choice:'decline'});
    try{
      const response=await fetch('/analytics/consent',{method:'POST',credentials:'same-origin',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({choice:button.dataset.choice})});
      if(!response.ok)throw Error('Preference could not be saved');
      apply(await response.json());
    }catch{
      show();
      status.textContent='Your choice could not be saved. Try again.';
    }
  });

  document.addEventListener('tmc:contact-stored',()=>emit('contact_submission_completed'));
  function donate(event){
    if(event.type==='auxclick'&&event.button!==1)return;
    const anchor=event.target.closest('a[href]');
    if(!anchor)return;
    const link=new URL(anchor.href);
    if(link.protocol==='https:'&&['www.gofundme.com','gofundme.com'].includes(link.hostname)&&
      link.pathname==='/f/support-the-moral-coalitions-mission'){
      emit('donation_link_clicked');
    }
  }
  document.addEventListener('click',donate);
  document.addEventListener('auxclick',donate);
})();
