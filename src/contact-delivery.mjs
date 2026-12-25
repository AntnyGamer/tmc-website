const turnstileEndpoint='https://challenges.cloudflare.com/turnstile/v0/siteverify';
const resendEndpoint='https://api.resend.com/emails';
const emailPattern=/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/;

export function contactDelivery(env=process.env, fetcher=fetch) {
  const { TMC_CONTACT_SITE_KEY:siteKey, TMC_CONTACT_SECRET:secret, TMC_CONTACT_RESEND_KEY:key,
    TMC_CONTACT_FROM:from, TMC_CONTACT_TO:to }=env;
  if (!siteKey || !secret || !key || !emailPattern.test(from ?? '') || !emailPattern.test(to ?? '')) return null;
  return {
    siteKey,
    async verify(token, id, action='contact_submit') {
      if (typeof token!=='string' || !token || token.length>2048) return false;
      const response=await fetcher(turnstileEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({secret,response:token,idempotency_key:id}),redirect:'error',signal:AbortSignal.timeout(8000)});
      if (!response.ok) {
        await response.body?.cancel().catch(()=>{});
        return false;
      }
      const result=await response.json();
      return result.success===true && result.action===action && ['www.themoralcoalition.org','themoralcoalition.org'].includes(result.hostname);
    },
    async notify(item) {
      const data=JSON.parse(item.data);
      const custom=item.kind==='custom-notify';
      const message=custom?{
        subject:'TMC website form submission',
        text:[data.title,data.route,'',...data.answers.map(answer=>answer.label+': '+answer.value),
          ...(data.consent?['','Consent accepted: '+data.consent]:[])].join('\n')
      }:{
        reply_to:data.email,subject:'TMC contact form submission',
        text:['Name: '+data.firstName+' '+data.lastName,'Email: '+data.email,'Inquiry: '+data.inquiry,'',data.message].join('\n')
      };
      const response=await fetcher(resendEndpoint,{method:'POST',headers:{Authorization:'Bearer '+key,
        'Content-Type':'application/json','Idempotency-Key':'tmc-contact-'+item.id},redirect:'error',signal:AbortSignal.timeout(12000),
        body:JSON.stringify({from,to:[to],...message})});
      if (!response.ok) {
        await response.body?.cancel().catch(()=>{});
        throw Error('Contact provider returned ' + response.status);
      }
      await response.body?.cancel().catch(()=>{});
    }
  };
}

export function contactWorker(store, service, stopping = () => false) {
  let working=false;
  return async function deliver() {
    if (!service || working) return;
    working=true;
    try {
      const now=Date.now();
      for (const item of store.pendingContact(now)) {
        if (stopping()) break;
        try {
          await service.notify(item);
          store.completeContact(item.id,Date.now());
        } catch (error) {
          store.retryContact(item.id,Date.now()+60_000*Math.min(360,2**item.attempts));
          console.error('Contact notification pending:',error.name);
        }
      }
    } finally { working=false; }
  };
}
