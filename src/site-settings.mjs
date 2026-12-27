import { z } from 'zod';
import { address,picture } from './html.mjs';
import {fontAlias,fontFace,fontPath} from './fonts.mjs';

export const siteSettingsId='@site-settings';
const title=z.string().trim().min(1).max(100);
const href=z.string().max(1800).refine(value=>address(value,'https://www.themoralcoalition.org'));
const colour=z.string().regex(/^#[a-f0-9]{6}$/i);
const font=z.union([z.enum(['gloock','instrument-sans','system-ui']),fontPath]);
const imagePath=z.string().regex(/^\/(?:media|uploads)\/[a-z0-9_~.-]+\.(?:png|avif|gif|jpe?g|svg|webp)$/i);
const typePreset=z.strictObject({
  size:z.number().int().min(12).max(96).optional(),weight:z.number().int().min(100).max(900).multipleOf(100).optional(),
  leading:z.number().min(1).max(3).optional(),spacing:z.number().min(-3).max(8).optional()
});
const regionBlock=z.discriminatedUnion('type',[
  z.strictObject({type:z.enum(['logo','menu','socials']),align:z.enum(['start','center','end'])}),
  z.strictObject({type:z.literal('text'),align:z.enum(['start','center','end']),text:z.string().trim().min(1).max(500)}),
  z.strictObject({type:z.literal('link'),align:z.enum(['start','center','end']),text:title,href}),
  z.strictObject({type:z.literal('image'),align:z.enum(['start','center','end']),src:imagePath,alt:z.string().max(350)})
]);
const region=z.strictObject({
  layout:z.enum(['row','column']),mobile:z.enum(['stack','wrap']),align:z.enum(['start','center','end','space-between']),
  width:z.number().int().min(360).max(2000),padding:z.number().int().min(0).max(96),gap:z.number().int().min(0).max(96),
  color:colour.optional(),background:colour.optional(),blocks:z.array(regionBlock).min(1).max(18)
});
const child=z.strictObject({label:title,href});
const item=z.strictObject({label:title,href,children:z.array(child).max(12)});
import {socialLinks,socialHost} from './socials.mjs';
import {youtubeId,blockMarkup,footerDefaults,footerNewsletterId} from '../editor/components.js';
import {widgetCopyDefaults} from './widgets.mjs';
const widgetCopySchema=z.strictObject(Object.fromEntries(Object.entries(widgetCopyDefaults).map(([group,fields])=>[group,z.strictObject(Object.fromEntries(Object.keys(fields).map(key=>[key,z.string().max(600).optional()]))).optional()])));
const socialUrl=z.string().trim().max(1800).refine(value=>{
  const url=URL.parse(value);
  return value.startsWith('https://')&&url?.protocol==='https:'&&!url.username&&!url.password&&address(value,'https://www.themoralcoalition.org');
});
const socialList=z.array(z.strictObject({label:title.refine(value=>!/[|\r\n]/.test(value)),href:socialUrl})).max(20).refine(links=>new Set(links.map(link=>URL.parse(link.href)?.href)).size===links.length,'Duplicate social URLs');
const faqQuestion=z.strictObject({
  title:z.string().trim().min(1).max(1000),
  answer:z.string().trim().min(1).max(10000),
  homePosition:z.number().int().positive().optional()
});
const faqCategories=z.array(z.strictObject({
  id:z.string().regex(/^[a-z0-9-]{1,80}$/i),
  label:title,
  questions:z.array(faqQuestion).min(1,'Add a question to each FAQ category.').max(200)
})).min(1).max(50).refine(groups=>new Set(groups.map(group=>group.id)).size===groups.length,'Duplicate FAQ category ID')
  .refine(groups=>{
    const positions=groups.flatMap(group=>group.questions.map(question=>question.homePosition).filter(Boolean));
    return new Set(positions).size===positions.length;
  },'Duplicate homepage FAQ positions');
export const siteSettingsSchema=z.strictObject({
  faq:faqCategories.optional(),
  donation:child.optional(),
  join:child.optional(),
  featuredVideos:z.array(z.strictObject({
    title:z.string().trim().min(1).max(250),
    videoUrl:z.string().trim().max(1800).refine(value=>Boolean(youtubeId(value)),'Enter a valid YouTube video URL.')
  })).min(1).max(100).optional(),
  albumEvents:z.record(z.string().min(1).max(250),z.string().regex(/^[1-9]\d{0,17}$/))
    .refine(map=>Object.keys(map).length<=100&&new Set(Object.values(map)).size===Object.keys(map).length,
      'Assign each Portal event to one album.').optional(),
  albums:z.array(z.array(z.strictObject({
    gallery:z.string().trim().min(1).max(250),photo:imagePath,altText:z.string().max(350),
    caption:z.string().max(500),description:z.string().max(3000)
  })).min(1).max(300)).max(100).optional(),
  widgetCopy:widgetCopySchema.optional(),
  eventCard:z.strictObject({
    background:colour.optional(),text:colour.optional(),titleColor:colour.optional(),border:colour.optional(),borderWidth:z.number().int().min(0).max(12).optional(),
    radius:z.number().int().min(0).max(40).optional(),padding:z.number().int().min(0).max(48).optional(),
    shadow:z.enum(['none','subtle','medium','strong']).optional(),hoverLift:z.number().int().min(0).max(12).optional(),
    imageFit:z.enum(['contain','cover']).optional(),imageRatio:z.enum(['auto','1 / 1','4 / 3','16 / 9','3 / 2']).optional(),
    titleFont:z.enum(['gloock','instrument-sans','system-ui']).optional(),titleSize:z.number().int().min(14).max(48).optional(),titleWeight:z.number().int().min(300).max(900).multipleOf(100).optional(),descriptionSize:z.number().int().min(12).max(24).optional(),
    buttonBackground:colour.optional(),buttonText:colour.optional(),buttonRadius:z.number().int().min(0).max(50).optional(),buttonTextSize:z.number().int().min(12).max(24).optional()
  }).optional(),
  header:z.string().trim().max(240).optional(),
  footer:z.string().trim().max(240).optional(),
  brand:colour.optional(), surface:colour.optional(), text:colour.optional(),
  headings:font.optional(), body:font.optional(),
  radius:z.number().int().min(0).max(100).optional(),
  spacing:z.number().int().min(4).max(96).optional(),
  navigation:z.array(item).max(18).optional(),
  logo:imagePath.optional(),
  stickyHeader:z.boolean().optional(),
  headerDesktopPadding:z.number().int().min(0).max(48).optional(),
  headerMobilePadding:z.number().int().min(0).max(48).optional(),
  headerLayout:region.optional(),footerLayout:region.optional(),
  typography:z.strictObject({heading:typePreset.optional(),body:typePreset.optional(),button:typePreset.optional(),link:typePreset.optional()}).optional(),
  socials:socialList.optional()
});

export function validateSiteAssets(settings,library){
  if(settings.albums?.some(album=>album.some(item=>!library.isImage(item.photo))))throw Error('Choose an available gallery image.');
  if(settings.logo&&!library.isImage(settings.logo))throw Error('The shared logo is unavailable.');
  for(const font of [settings.headings,settings.body]){
    if(fontPath.safeParse(font).success&&!library.isFont(font))throw Error('The selected font is unavailable.');
  }
  for(const region of [settings.headerLayout,settings.footerLayout]){
    if(region?.blocks.some(block=>block.type==='image'&&!library.isImage(block.src)))throw Error('A layout image is unavailable.');
  }
}
function renderRegions($,settings,variants,path){
  let styled=false;
  const siteLogo=$('header img').first().attr('src');
  const sourceNav=$('header nav[aria-label="Site"] a[href]').toArray();
  for(const position of ['header','footer']){
    const region=settings[position+'Layout'];
    if(!region)continue;
    const current=$('#main_MF').find(position).first();
    if(!current.length)continue;
    styled=true;
    const wrapper=$('<'+position+'>').attr('data-managed-region',position);
    const inner=$('<div>').attr({'data-region-inner':'','data-layout':region.layout,'data-mobile':region.mobile,
      style:'--region-width:'+region.width+'px;--region-gap:'+region.gap+'px;--region-padding:'+region.padding+'px;--region-align:'+region.align});
    wrapper.append(inner);
    if(region.color||region.background)wrapper.attr('style',
      (region.color?'color:'+region.color+';':'')+(region.background?'background:'+region.background:''));
    const logo=settings.logo||siteLogo;
    const links=settings.navigation??sourceNav.map(node=>({label:$(node).text().trim(),href:$(node).attr('href'),children:[]}))
      .filter(item=>item.label&&address(item.href,'https://www.themoralcoalition.org'));
    function linkFor(href,label){
      const link=$('<a>').attr('href',href).text(label);
      if(href===path)link.attr('aria-current','page');
      return link;
    }
    function nav(){
      const node=$('<nav>').attr('aria-label',position==='header'?'Site navigation':'Footer navigation');
      for(const {href,label,children} of links){
        const link=linkFor(href,label);
        if(!children?.length){node.append(link);continue;}
        const details=$('<details>').append($('<summary>').text(label));
        details.append($('<div>').append(link,...children.map(item=>linkFor(item.href,item.label))));
        node.append(details);
      }
      return node;
    }
    for(const [index,block] of region.blocks.entries()){
      const item=$('<div>').attr({'data-region-item':block.align,'data-region-index':index});
      if(block.type==='logo'&&logo)item.append($('<a href="/">').append($(picture(logo,'The Moral Coalition home',variants,{sizes:'160px',lazy:position==='footer'}))));
      if(block.type==='text')item.append($('<p>').text(block.text));
      if(block.type==='link')item.append(linkFor(block.href,block.text));
      if(block.type==='image')item.append($(picture(block.src,block.alt,variants,{sizes:'(max-width:600px) 90vw, 320px',lazy:position==='footer'})));
      if(block.type==='menu')item.append(nav());
      if(block.type==='socials'){
        const links=socialLinks(settings.socials);
        if(!links.length)continue;
        const socials=$('<nav aria-label="Social links">');
        for(const {href,label} of links)socials.append(linkFor(href,label));
        item.append(socials);
      }
      inner.append(item);
    }
    current.replaceWith(wrapper);
  }
  if(settings.stickyHeader)$('#main_MF header').first().attr('data-managed-sticky','');
  return styled||settings.stickyHeader;
}
function renderDefaultFooter($,settings,options){
  const footer=$('footer#comp-kbgakxmn').first();
  if(!footer.length)return;
  const copy={...footerDefaults,...settings.widgetCopy?.footer};
  const link=(href,label)=>$('<a>').attr('href',href).text(label);
  const copyNode=(tag,key)=>$('<'+tag+'>').attr('data-footer-copy',key).text(copy[key]);
  const column=key=>$('<div class="tmc-footer-column">').append(copyNode('h2',key));
  const logo=footer.find('img[alt="The Moral Coalition logo"]').first();
  const tagline=footer.find('[id$="_r_comp-mu4d6v7e"]').first().removeAttr('class');
  const copyright=$('<p>').append('© ', $('<span data-copyright-year>').text(new Date().getUTCFullYear()), ' The Moral Coalition. All rights reserved.');
  const socials=footer.find('nav[aria-label="Social Bar"]').first();
  const email=footer.find('a[href^="mailto:"]').first();
  const contactLink=footer.find('a[href$="#contact"]').first();
  const privacy=footer.find('a[href="/privacy-policy"]').first().attr('href')??'/privacy-policy';
  const terms=footer.find('a[href="/terms-conditions"]').first().attr('href')??'/terms-conditions';
  const brand=$('<div class="tmc-footer-brand">');
  if(logo.length)brand.append($('<a class="tmc-footer-logo" href="/">').append(logo.removeAttr('class style').attr('sizes','240px')));
  brand.append(tagline.attr('data-footer-tagline',''));
  if(socials.find('a').length)brand.append(socials);
  const navigation=$('<nav aria-label="Footer navigation">');
  $('header nav[aria-label="Site"]').first().find('a[href]').each((_,node)=>{
    const item=$(node),href=item.attr('href'),label=item.text().trim();
    if(!label||href===privacy||href===terms)return;
    const entry=link(href,label);
    if(href===options.path)entry.attr('aria-current','page');
    navigation.append(entry);
  });
  if(!navigation.find('a[href="/faq"]').length){
    const faq=link('/faq',settings.widgetCopy?.faq?.footerLink?.trim()||widgetCopyDefaults.faq.footerLink).attr('data-faq-link','');
    if(options.path==='/faq')faq.attr('aria-current','page');
    navigation.append(faq);
  }
  const contact=$('<div class="tmc-footer-contact">');
  for(const [key,suffix] of [['join','mx8czv1rb5ed'],['donation','mu4obubs']]){
    const item=$('header a[id$="_r_comp-'+suffix+'"]');
    if(item.attr('href'))contact.append(link(item.attr('href'),item.text().trim()).attr('data-footer-action',key));
  }
  contact.append(link(options.portal,copy.portalLabel).attr('data-footer-copy','portalLabel'));
  contact.append(link(contactLink.attr('href')??'/events#contact',copy.contactLabel).attr('data-footer-copy','contactLabel'));
  if(email.length)contact.append($('<p>').append('Email: ',email));
  for(const social of socialLinks(settings.socials)){
    if(socialHost(social.href)!=='tiktok.com')continue;
    const handle=URL.parse(social.href)?.pathname.split('/').filter(Boolean);
    const label=handle?.length===1?'@'+handle[0].replace(/^@/,''):social.label;
    const entry=link(social.href,label).attr('data-footer-social','');
    contact.append(handle?.length===1?$('<p>').append('TikTok: ',entry):entry);
  }
  const newsletter=column('newsletterHeading').addClass('tmc-footer-newsletter').append(copyNode('p','newsletterDescription'));
  newsletter.append($(blockMarkup({id:footerNewsletterId,type:'newsletter',config:{
    title:'',formLabel:copy.newsletterHeading,emailLabel:copy.emailLabel,emailPlaceholder:copy.emailPlaceholder,
    consent:copy.consent,button:copy.subscribe
  }},{route:'/',contactKey:options.contactKey,preview:options.preview,showPrivacyLink:false})).attr({'data-shared-copy':'','data-footer-newsletter':''}));
  const legal=$('<div class="tmc-footer-legal">').append(copyNode('p','nonprofitStatus').addClass('tmc-footer-status'),$('<div class="tmc-footer-policies">').append(
    link('/transparency',copy.transparencyLabel).attr('data-footer-copy','transparencyLabel'),
    link(privacy,copy.privacyLabel).attr('data-footer-copy','privacyLabel'),
    link(terms,copy.termsLabel).attr('data-footer-copy','termsLabel')),copyright);
  footer.empty().attr({'data-tmc-footer':'','data-shared-copy':''}).append($('<div class="tmc-footer-inner">').append(
    $('<div class="tmc-footer-columns">').append(brand,column('explore').append(navigation),column('involvement').append(contact),newsletter),legal));
}

export function applySiteSettings($,settings={},variants={},options={}){
  const giving=options.path==='/donate'?'/donate#ways-to-give':'/donate';
  const donation=$('header a[id$="_r_comp-mu4obubs"]');
  const label=settings.donation?.label;
  donation.attr({'href':giving,'data-shared-copy':''}).removeAttr('target rel');
  donation.find('.label').text(label&&label!=='Donate to our GoFundMe'?label:'Donate');
  if(settings.join){
    const link=$('header a[id$="_r_comp-mx8czv1rb5ed"]');
    link.attr('href',settings.join.href).attr('data-shared-copy','');
    link.find('.label').text(settings.join.label);
    if(settings.join.href.startsWith('/'))link.removeAttr('target rel');
  }
  if(settings.navigation)$('header nav').attr('data-shared-copy','');
  if(settings.header!==undefined){
    $('header [id$="_r_comp-mu4obuao"] p').attr('data-shared-copy','').text(settings.header);
  }
  if(settings.footer!==undefined){
    $('footer [id$="_r_comp-mu4d6v7e"] p').attr('data-shared-copy','').text(settings.footer);
  }
  if(settings.logo){
    $('header img[alt="The Moral Coalition home"],footer img[alt="The Moral Coalition logo"]').each((_,element)=>{
      const node=$(element);
      const image=picture(settings.logo,node.attr('alt'),variants,{sizes:'320px',lazy:node.closest('footer').length>0});
      const attributes=$(image).attr();
      if(!attributes)return;
      for(const name of ['srcset','sizes','width','height'])node.removeAttr(name);
      node.attr(attributes);
    });
  }
  const list=$('footer nav[aria-label="Social Bar"] ul');
  if(list.length){
    const templates=new Map(list.children('li').toArray().map(node=>[$(node).attr('data-social-host')??socialHost($(node).find('a').attr('href')),$(node)]));
    list.empty();
    const links=socialLinks(settings.socials);
    if(!links.length)list.closest('nav').remove();
    for(const {href,label} of links){
      const template=templates.get(socialHost(href));
      const item=template?template.clone():$('<li class="_listItem_nclkt_22">').append(
        $('<a class="_link_nclkt_28" target="_blank" rel="noopener noreferrer">').append(
          $('<div class="_svgWrapper_nclkt_2" aria-hidden="true">').append(
            $('<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="12" fill="#555"/><path d="M8 12h8m-4-4 4 4-4 4" stroke="white" stroke-width="2" fill="none"/></svg>'))));
      item.removeAttr('data-social-host');
      item.find('a').attr({href,'aria-label':label});
      list.append(item);
    }
  }
  const roots=[];
  for(const [input,variable] of [['brand','--wst-accent-1-color'],['surface','--wst-base-1-color'],['text','--wst-base-2-color']]){
    if(settings[input])roots.push(variable+':'+settings[input]+'!important');
  }
  if(settings.spacing!==undefined)roots.push('--managed-spacing:'+settings.spacing+'px');
  if(settings.headerDesktopPadding!==undefined){
    roots.push('--managed-header-desktop-padding:'+settings.headerDesktopPadding+'px');
    $('#main_MF header').first().attr('data-managed-header-desktop-padding','');
  }
  if(settings.headerMobilePadding!==undefined){
    roots.push('--managed-header-mobile-padding:'+settings.headerMobilePadding+'px');
    $('#main_MF header').first().attr('data-managed-header-mobile-padding','');
  }
  const card=settings.eventCard??{};
  const cardRules=[];
  const cardSelector='#main_MF .comp-mx25f1zi';
  const cardProps={background:['background','background'],color:['text','color'],borderColor:['border','border-color'],borderWidth:['borderWidth','border-width'],borderRadius:['radius','border-radius'],padding:['padding','padding']};
  for(const [key,[source,property]] of Object.entries(cardProps))if(card[source]!==undefined)cardRules.push(property+':'+(key==='background'||key==='color'||key==='borderColor'?card[source]:card[source]+'px')+'!important');
  const shadows={none:'none',subtle:'0 3px 12px #29213b0d',medium:'0 5px 18px #29213b12',strong:'0 9px 28px #29213b24'};
  if(card.shadow)cardRules.push('box-shadow:'+shadows[card.shadow]+'!important');
  const cardCss=cardRules.length?cardSelector+'{'+cardRules.join(';')+'}':'';
  const textCss=card.text?cardSelector+' :is(.comp-mx25f2021,.comp-mx25f21b time){color:'+card.text+'!important}':'';
  const titleRules=[];
  if(card.titleColor)titleRules.push('color:'+card.titleColor);
  if(card.titleFont)titleRules.push('font-family:'+card.titleFont);
  if(card.titleSize!==undefined)titleRules.push('font-size:'+card.titleSize+'px');
  if(card.titleWeight!==undefined)titleRules.push('font-weight:'+card.titleWeight);
  const titleCss=titleRules.length?cardSelector+' .comp-mx25f20z h3{'+titleRules.join(';')+'!important}':'';
  const descriptionCss=card.descriptionSize===undefined?'':cardSelector+' .comp-mx25f2021 p{font-size:'+card.descriptionSize+'px!important}';
  const imageRules=[];
  if(card.imageFit)imageRules.push('object-fit:'+card.imageFit+'!important');
  if(card.imageRatio)imageRules.push('aspect-ratio:'+card.imageRatio+';height:auto!important');
  const imageCss=imageRules.length?cardSelector+' .comp-mx25f1zj img{'+imageRules.join(';')+'}':'';
  const buttonRules=[];
  if(card.buttonBackground)buttonRules.push('background:'+card.buttonBackground,'border-color:'+card.buttonBackground);
  if(card.buttonText)buttonRules.push('color:'+card.buttonText);
  if(card.buttonRadius!==undefined)buttonRules.push('border-radius:'+card.buttonRadius+'px');
  if(card.buttonTextSize!==undefined)buttonRules.push('font-size:'+card.buttonTextSize+'px');
  const buttonCss=buttonRules.length?cardSelector+' .event-card-btn{'+buttonRules.join(';')+'!important}':'';
  const hoverCss=card.hoverLift===undefined?'':'@media(prefers-reduced-motion:no-preference){'+cardSelector+':hover{transform:translateY(-'+card.hoverLift+'px)!important}}';
  const css=roots.length?'#main_MF,#main_MF .theme-vars{'+roots.join(';')+'}':'';
  const fonts=new Set();
  const family=value=>{
    if(!fontPath.safeParse(value).success)return value;
    fonts.add(value);
    return fontAlias(value)+',sans-serif';
  };
  const headings=settings.headings?family(settings.headings):null;
  const body=settings.body?family(settings.body):null;
  const typography=Object.entries(settings.typography??{}).map(([role,values])=>{
    const selector={heading:'h1,h2,h3,h4,h5,h6',body:'p,li,label',button:'button,a.button',link:'a:not(.button)'}[role];
    const rules=Object.entries(values).map(([name,value])=>{
      const [property,unit]={size:['font-size','px'],weight:['font-weight',''],leading:['line-height',''],spacing:['letter-spacing','px']}[name];
      return property+':'+value+unit+'!important';
    }).join(';');
    return '#main_MF :is('+selector+'){'+rules+'}';
  }).join('');
  if(!settings.footerLayout)renderDefaultFooter($,settings,options);
  const enhanced=renderRegions($,settings,variants,options.path);
  // Older saved layouts may still point at the original fundraiser.
  $('header a,footer a,a.comp-mu4d6qn3').each((_,node)=>{
    const link=$(node),href=link.attr('href');
    if(!href||![options.donationHref,'/donate'].includes(href))return;
    link.attr('href',giving).removeAttr('target rel');
    if(link.text().trim()==='Donate to our GoFundMe')link.text('Donate');
  });
  const footer=$('footer').first();
  if(settings.footerLayout){
    const copy={...footerDefaults,...settings.widgetCopy?.footer};
    const resources=$('<div data-region-item="start" class="footer-resources">');
    const destinations=new Set(footer.find('a[href]').toArray().map(node=>node.attribs.href.replace(/\/$/,'')));
    for(const [href,key] of [['/faq','footerLink'],['/transparency','transparencyLabel'],[options.portal,'portalLabel']]){
      if(destinations.has(href.replace(/\/$/,'')))continue;
      const link=$('<a>').attr('href',href);
      if(href==='/faq')link.attr('data-faq-link','').text(settings.widgetCopy?.faq?.footerLink?.trim()||widgetCopyDefaults.faq.footerLink);
      else link.attr('data-footer-copy',key).text(copy[key]);
      if(options.path===href)link.attr('aria-current','page');
      resources.append(link);
    }
    if(resources.children().length)footer.find('[data-region-inner]').append(resources);
  }
  return {enhanced,css:
    [...fonts].map(path=>fontFace(path,options.assetBase)).join('')+css+cardCss+textCss+titleCss+descriptionCss+imageCss+buttonCss+hoverCss+typography+
    (headings?'#main_MF :is(h1,h2,h3,h4,h5,h6){font-family:'+headings+'!important}':'')+
    (body?'#main_MF :is(p,li,button,.form-grid label){font-family:'+body+'!important}':'')+
    (settings.radius===undefined?'':'#main_MF :is(a.button,button.button,.site-form-wrap button){border-radius:'+settings.radius+'px!important}')};
}
