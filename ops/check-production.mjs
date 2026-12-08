import { contactDelivery } from '../src/contact-delivery.mjs';

const config=process.env;
const failures=[];
if(config.NODE_ENV!=='production'||config.TMC_WEBSITE_MODE!=='production'||config.TMC_WEBSITE_MANAGED!=='true'){
  failures.push('Production mode, managed mode, and NODE_ENV=production are required.');
}
if(config.PORT!=='4174'||config.TMC_WEBSITE_DATABASE!=='/var/lib/tmc-website/website.sqlite'){
  failures.push('Use the independent production loopback port and state directory from the service example.');
}
if(!['true','false'].includes(config.TMC_CONTACT_DELIVERY_ENABLED??'')){
  failures.push('Choose whether production accepts contact inquiries. This setting is independent of newsletter delivery.');
}
if((config.TMC_WEBSITE_EDITOR_KEY??'').length<32)failures.push('The portal integration service key is missing or too short.');
if(!contactDelivery(config))failures.push('The production contact Turnstile or Resend configuration is incomplete.');
if(config.TMC_CONTACT_TO!=='themoralcoalition@gmail.com')failures.push('The contact destination differs from the verified organization inbox.');
if(config.TMC_GA4_ENABLED!=='true')console.log('The standard Google tag is disabled in this environment.');
if(failures.length){
  for(const failure of failures)console.error(failure);
  process.exitCode=1;
}else console.log('Production configuration shape passed. No provider requests were made.');
