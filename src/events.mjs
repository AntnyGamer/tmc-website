const eventText=value=>(value||'').replace(/\*\*|__/g,'').trim();

export function eventHasPublicPage(event, now = Date.now()) {
  return Date.parse(event.end||event.start)>=now||Boolean(eventText(event.recap));
}

export function pageEvents(rows, now = Date.now()) {
  const upcoming = [], past = [];
  for (const event of rows) {
    if(!eventHasPublicPage(event,now))continue;
    const started=Date.parse(event.start)<=now;
    const visible=started&&(event.registration||event.registrationRequired)?{...event,registration:false,registrationRequired:false}:event;
    (Date.parse(event.end||event.start)>=now?upcoming:past).push(visible);
  }
  upcoming.sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)||a.id.localeCompare(b.id));
  past.sort((a,b)=>Date.parse(b.start)-Date.parse(a.start)||a.id.localeCompare(b.id));
  // The homepage skips events already in progress, even if registration was never open.
  return { upcoming, past, next:upcoming.find(event=>Date.parse(event.start)>now && event.title.trim()) };
}

export function feedDependencies(page,document) {
  const sections=document?.sections??[];
  const uses=(source,component)=>page.key===source||
    sections.some(({imported})=>imported?.source===source&&imported.component===component);
  const impact=uses('home','p-our-impact-section-1');
  if(uses('events','p-comp-mukkyv65-section-1'))return {events:'full',impact};
  if(impact||uses('home','p-next-event-section-1'))return {events:'preview',impact};
}

// Give both homepage feeds the same time budget. The refresh continues for later requests.
export async function waitForPreview(refresh) {
  let timer;
  try{
    return await Promise.race([refresh,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),150);})]);
  }finally{clearTimeout(timer);}
}

export async function eventsForPage(getEvents,feeds) {
  if(!feeds)return {};
  const rows=feeds.events==='full'?await getEvents():await waitForPreview(getEvents());
  return {...pageEvents(rows??[]),eventsUnavailable:!rows||!getEvents.ready};
}

function ordinalDay(day) {
  const n = Number(day);
  if (!Number.isInteger(n)) return day;
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return n + 'th';
  return n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
}

function formatEventDate(formatter, date) {
  return formatter.formatToParts(date).map(part => part.type === 'day' ? ordinalDay(part.value) : part.value).join('');
}

export const isVirtualEvent = event => event?.mode === 'remote' || event?.mode === 'hybrid';

export function eventActions(event, now = Date.now()) {
  const pending = Date.parse(event.start) > now;
  const registrationOpen = Boolean(event.registration && pending);
  const active = Date.parse(event.end || event.start) >= now;
  const showJoin = isVirtualEvent(event) && active;
  return {pending, active, registrationOpen, showJoin, registrationUrl: portal + '/event-registration/' + event.id,
    portalUrl: portal + '/events#event-' + event.id};
}

export function eventJoinNote({showJoin, registrationOpen}) {
  return showJoin ? (registrationOpen ? 'Register for event details. Members can check the TMC Portal for joining information.' : 'Members can check the TMC Portal for joining information.') : '';
}

export function eventLocationLabel(event) {
  const location = (event?.location || '').trim();
  if (event?.mode === 'remote') return location ? 'Online · ' + location : 'Online';
  if (event?.mode === 'hybrid') return location ? location + ' & Online' : 'In-person & Online';
  return location;
}

function eventDateFormatter(event, style) {
  try { return new Intl.DateTimeFormat('en-US',{...style,timeZone:event.timeZone||'America/New_York'}); }
  catch { return new Intl.DateTimeFormat('en-US',{...style,timeZone:'America/New_York'}); }
}

export function eventLocalDay(event) {
  const formatter=eventDateFormatter(event,{year:'numeric',month:'2-digit',day:'2-digit'});
  const parts=Object.fromEntries(formatter.formatToParts(new Date(event.start)).map(({type,value})=>[type,value]));
  return [parts.year,parts.month,parts.day].join('-');
}

export function pastEventDate(event) {
  return formatEventDate(eventDateFormatter(event,{month:'long',day:'numeric',year:'numeric'}),new Date(event.start));
}

export function eventDateRange(event, style = {dateStyle:'full',timeStyle:'short'}) {
  const format = eventDateFormatter(event,style);
  const start = new Date(event.start), end = new Date(event.end);
  const range=end>start?format.formatRangeToParts(start,end)
    .map(part=>part.type==='day'?ordinalDay(part.value):part.value).join(''):formatEventDate(format,start);
  const zone=eventDateFormatter(event,{timeZoneName:'shortGeneric'}).formatToParts(start)
    .find(part=>part.type==='timeZoneName');
  return zone?range+' '+zone.value:range;
}

const stamp=date=>new Date(date).toISOString().replace(/[-:]|\.\d{3}/g,'');
export function calendarTimes(event){
  const start=Date.parse(event.start),end=Date.parse(event.end);
  return {
    start:stamp(start),end:stamp(end>start?end:start+3_600_000),
    note:end>start?'':'End time not specified. The calendar shows a one-hour placeholder.'
  };
}

// RFC 5545 content lines fold at 75 octets, including continuation whitespace.
function foldLine(line){
  let result='',width=0;
  for(const character of line){
    const bytes=Buffer.byteLength(character);
    if(width+bytes>75){result+='\r\n ';width=1;}
    result+=character;
    width+=bytes;
  }
  return result;
}
export function eventCalendar(event){
  const escape=value=>value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'')
    .replace(/[\\;,]/g,'\\$&').replace(/\r\n?|\n/g,'\\n');
  const {start,end,note}=calendarTimes(event);
  const url='https://www.themoralcoalition.org/events/'+event.id;
  const notes=[eventText(event.description),note,url];
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//The Moral Coalition//Events//EN','BEGIN:VEVENT',
    'UID:event-'+event.id+'@themoralcoalition.org','DTSTAMP:'+stamp(Date.now()),'DTSTART:'+start,
    'DTEND:'+end,'SUMMARY:'+escape(event.title),
    'LOCATION:'+escape(eventLocationLabel(event)),'DESCRIPTION:'+escape(notes.filter(Boolean).join('\n\n')),
    'URL:'+url,'END:VEVENT','END:VCALENDAR',''].map(foldLine).join('\r\n');
}

export const eventPhoto=value=>/^https:\/\/portal\.themoralcoalition\.org\/tmc-event(?:-recap)?-photo\/\d+(?:\?v=\d+)?$/.test(value??'')?value:null;

export function eventPresentation(event, includeRecap = true) {
  const recap = includeRecap ? eventText(event.recap) : '';
  return {
    hasRecap:Boolean(recap),
    description:recap || eventText(event.description),
    photo:(includeRecap && eventPhoto(event.recapPhoto)) || eventPhoto(event.photo)
  };
}

const portal = 'https://portal.themoralcoalition.org';
export function publicEvents(fetcher = fetch) {
  let current = [];
  let fetched = 0;
  let update;
  async function refreshed(now = Date.now()) {
    if (now - fetched < 60_000) return current;
    update ??= (async () => {
      try {
        const response = await fetcher(portal + '/tmc-events.json', { signal: AbortSignal.timeout(3500), redirect: 'error' });
        if (!response.ok) {
          await response.body?.cancel().catch(()=>{});
          throw Error('HTTP ' + response.status);
        }
        const { items } = await response.json();
        if (!Array.isArray(items) || items.length > 1000) throw Error('Unexpected public event feed');
        const string=value=>typeof value==='string'?value:'';
        const timestamp=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
        const photo=value=>{
          const url=typeof value==='string'&&value&&URL.parse(value,portal);
          return url&&url.origin===portal&&!url.username&&!url.password?url.href:null;
        };
        const mode=value=>['in_person','remote','hybrid'].includes(value)?value:'';
        const ids=new Set();
        current = items.filter(item => item && typeof item==='object' &&
          (typeof item.id==='string'||Number.isSafeInteger(item.id)) && /^[1-9]\d{0,17}$/.test(item.id) &&
          string(item.title).trim() && timestamp(item.starts_at) &&
          (!item.ends_at || (timestamp(item.ends_at) && Date.parse(item.ends_at)>=Date.parse(item.starts_at))) &&
          !ids.has(String(item.id)) && ids.add(String(item.id)))
          .map(item => ({
            id: String(item.id), title: item.title, start: item.starts_at, end: item.ends_at || item.starts_at, timeZone:string(item.time_zone),
            description: string(item.description), location: string(item.location), mode: mode(item.mode), photo: photo(item.photo_url),
            recap: string(item.recap_description), recapPhoto: photo(item.recap_photo_url),
            registration:item.registration_open===true,registrationRequired:item.registration_required===true
          }));
        refreshed.ready=true;
      } catch (error) {
        current=[];
        refreshed.ready=false;
        console.error('Public event feed unavailable:', error.name);
      } finally {
        fetched = now;
      }
      return current;
    })();
    try { return await update; } finally { update = undefined; }
  }
  refreshed.ready=false;
  return refreshed;
}
