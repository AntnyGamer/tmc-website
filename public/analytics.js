'use strict';

(() => {
  const script=document.currentScript;
  const path=script?.dataset.gaPath;
  if(!path||document.querySelector('script[data-tmc-google-tag]'))return;
  const consent=document.querySelector('[data-ga-consent]');
  const prompt=document.querySelector('[data-ga-prompt]');
  let preferences;
  // Some privacy-restricted browser contexts block BroadcastChannel.
  try{if(typeof BroadcastChannel==='function')preferences=new BroadcastChannel('tmc-ga4-choice');}catch{}
  const status=consent?.querySelector('[role=status]');
  const buttons=consent?[...consent.querySelectorAll('button[data-choice]')]:[];
  const verification=script.dataset.verification;
  const measurement='G-ZEL3RRECJP';
  const ads='AW-18654893410';
  const cookiePrefix='tmc_site';
  const disable='ga-disable-'+measurement;
  const adsDisable='ga-disable-'+ads;
  const adsPage=!verification&&path!=='/apply';
  const tagBase='https://www.googletagmanager.com/gtag/js?id=';
  const sources=new Set(['google','bing','duckduckgo','yahoo','youtube','facebook','instagram','linkedin','tiktok','x','newsletter','tmc','wix','resend']);
  const mediums=new Set(['email','organic','social','referral','cpc','paid_social','qr','print']);
  const campaigns=new Set((script.dataset.campaigns||'').split(',').filter(Boolean));
  // Keep validated ad-click parameters out of our explicit page URL. Google may
  // still process those identifiers from the actual landing URL for measurement.
  const clickIds=new Set(['gclid','gbraid','wbraid','dclid']);
  const clickMetadata=new Set(['gad_source','gad_campaignid','gclsrc']);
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
  let choice='decline',adAllowed=false,activePage=null,tagSettings=null,adsStarted=false,
    scrolled=false,changing=false,checking=false,recheckPending=false,preferenceRequest=0;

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
      const seen=new Set();
      for(const [name,value] of visited.searchParams){
        if(seen.has(name))return null;
        seen.add(name);
        if(clickIds.has(name)){
          if(!/^[a-zA-Z0-9._~-]{1,512}$/.test(value))return null;
          continue;
        }
        if(clickMetadata.has(name)){
          const valid=name==='gclsrc'?/^[a-z.]{1,16}$/.test(value):/^\d{1,20}$/.test(value);
          if(!valid)return null;
          continue;
        }
        if(!Object.hasOwn(allowed,name)||!allowed[name].has(value))return null;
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

  function clearCookies(adsOnly=false){
    for(const item of document.cookie.split(';')){
      const name=item.split('=')[0].trim();
      if(/^[a-zA-Z0-9_]+$/.test(name)&&(
        (!adsOnly&&name.startsWith(cookiePrefix+'_'))||name.startsWith('_gcl_')||name.startsWith('_gac_')||
        name==='__gads'||name==='__gpi')){
        document.cookie=name+'=; Max-Age=0; Path=/; Secure; SameSite=Lax';
        document.cookie=name+'=; Max-Age=0; Path=/; Domain=themoralcoalition.org; Secure; SameSite=Lax';
      }
    }
  }

  function gtag(){ window.dataLayer.push(arguments); }

  function consentUpdate(allowed){
    return {analytics_storage:allowed?'granted':'denied',
      ad_storage:allowed&&adAllowed?'granted':'denied',
      ad_user_data:allowed&&adAllowed?'granted':'denied',ad_personalization:'denied'};
  }

  function registerAds(){
    if(!adAllowed||adsStarted||!tagSettings||!activePage)return;
    const landing=new URL(activePage.page_location);
    // Ads attribution receives only explicitly validated click IDs and metadata.
    for(const [name,value] of new URL(location.href).searchParams){
      if(clickIds.has(name)||clickMetadata.has(name))landing.searchParams.set(name,value);
    }
    gtag('config',ads,{...tagSettings,page_location:landing.href,send_page_view:true,
      allow_ad_personalization_signals:false});
    adsStarted=true;
  }

  function start(){
    const page=context();
    if(activePage||choice!=='allow'||!page||navigator.globalPrivacyControl===true)return;
    activePage=page;
    window[disable]=false;
    window[adsDisable]=!adAllowed;
    window.dataLayer=window.dataLayer||[];
    gtag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
    gtag('consent','update',consentUpdate(true));
    const settings={...page,send_page_view:false,allow_google_signals:false,
      allow_ad_personalization_signals:false,cookie_domain:'none',cookie_prefix:cookiePrefix};
    tagSettings=settings;
    // Apply the protected context to destination initialization as well as explicit events.
    gtag('set',settings);
    gtag('js',new Date());
    gtag('config',measurement,settings);
    // Never register Ads on membership/verification pages or without advertising
    // measurement permission. The Ads page hit is not a conversion.
    registerAds();
    const loader=document.createElement('script');
    loader.src=tagBase+(adAllowed?ads:measurement);
    loader.async=true;
    loader.referrerPolicy='no-referrer';
    loader.dataset.tmcGoogleTag='';
    document.head.append(loader);
    if(verification){
      if(verification!=='standalone-newsletter')emit('membership_application_completed');
      if(verification==='newsletter'||verification==='standalone-newsletter')emit('newsletter_subscription_confirmed');
    }else{
      emit('page_view');
      window.addEventListener('scroll',observeScroll,{passive:true});
    }
  }

  function observeScroll(){
    if(scrolled||checking||choice!=='allow')return;
    const height=document.documentElement.scrollHeight;
    if(height>innerHeight&&scrollY+innerHeight>=height*.9){
      scrolled=true;
      emit('scroll',{percent_scrolled:90});
      window.removeEventListener('scroll',observeScroll);
    }
  }

  function emit(name,parameters={}){
    if(activePage&&!checking&&choice==='allow'&&navigator.globalPrivacyControl!==true){
      gtag('event',name,{send_to:measurement,...activePage,...parameters});
    }
  }

  function show(){
    if(!status)return;
    status.textContent=choice==='blocked'?'Website measurement is off because your browser sends Global Privacy Control.':
      choice==='allow'?(adAllowed?'Website measurement is allowed on this browser.':
        'Analytics is allowed; advertising measurement is off.'):
        'Website measurement is off on this browser.';
    buttons.forEach(button=>{button.disabled=choice==='blocked';});
  }

  function apply(response){
    const previouslyAllowedAds=adAllowed;
    choice=navigator.globalPrivacyControl===true?'blocked':
      path==='/apply'&&response.automatic?'decline':response.choice;
    adAllowed=choice==='allow'&&adsPage&&response.ads===true;
    if(previouslyAllowedAds&&!adAllowed)clearCookies(true);
    if(prompt)prompt.hidden=choice!=='decline'||response.offer!==true;
    window[disable]=choice!=='allow';
    window[adsDisable]=!adAllowed;
    if(choice==='allow'){
      if(activePage){
        gtag('consent','update',consentUpdate(true));
        registerAds();
      }else start();
    }else{
      if(activePage)gtag('consent','update',consentUpdate(false));
      if(response.explicit||choice==='blocked')clearCookies();
    }
    show();
  }

  if(verification){
    apply({choice:'allow'});
    return;
  }

  function loadPreference(){
    // Pause explicit measurement while refreshing a possibly changed consent choice.
    if(changing){recheckPending=true;return;}
    const request=++preferenceRequest;
    checking=true;
    return fetch('/analytics/consent',{credentials:'same-origin',cache:'no-store'})
      .then(response=>response.ok?response.json():Promise.reject())
      .then(result=>{
        if(changing||request!==preferenceRequest)return;
        checking=false;
        apply(result);
      })
      .catch(()=>{
        if(changing||request!==preferenceRequest)return;
        checking=false;
        apply({choice:'decline'});
        if(status)status.textContent='Measurement preferences are temporarily unavailable.';
      });
  }
  void loadPreference();
  window.addEventListener('pageshow',event=>{if(event.persisted)void loadPreference();});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void loadPreference();});
  preferences?.addEventListener('message',()=>{void loadPreference();});
  for(const button of buttons)button.addEventListener('click',async()=>{
    if(changing)return;
    changing=true;
    ++preferenceRequest; // A response started before this choice must never overwrite it.
    checking=false;
    const selecting=button.dataset.choice;
    if(selecting==='decline'){
      choice='decline';
      adAllowed=false;
      window[disable]=true;
      window[adsDisable]=true;
      if(activePage)gtag('consent','update',consentUpdate(false));
      clearCookies();
    }else if(selecting==='analytics'){
      adAllowed=false;
      window[adsDisable]=true;
      if(activePage)gtag('consent','update',consentUpdate(true));
      clearCookies(true);
    }
    buttons.forEach(control=>{control.disabled=true;});
    try{
      const response=await fetch('/analytics/consent',{method:'POST',credentials:'same-origin',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({choice:selecting})});
      if(!response.ok)throw Error('Preference could not be saved');
      apply(await response.json());
      try{preferences?.postMessage('changed');}catch{}
    }catch{
      show();
      if(status)status.textContent='Your choice could not be saved. Try again.';
    }finally{
      changing=false;
      if(recheckPending){recheckPending=false;void loadPreference();}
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
