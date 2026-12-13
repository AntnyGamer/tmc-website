export function pageEvents(rows, now = Date.now()) {
  const upcoming = [], past = [];
  for (const event of rows) {
    const started=Date.parse(event.start)<=now;
    const visible=started&&(event.registration||event.registrationRequired)?{...event,registration:false,registrationRequired:false}:event;
    (Date.parse(event.end)>=now?upcoming:past).push(visible);
  }
  upcoming.sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)||a.id.localeCompare(b.id));
  past.sort((a,b)=>Date.parse(b.start)-Date.parse(a.start)||a.id.localeCompare(b.id));
  return { upcoming, past };
}

export function eventDateRange(event, style = {dateStyle:'full',timeStyle:'short'}) {
  let format;
  try { format = new Intl.DateTimeFormat('en-US',{...style,timeZone:event.timeZone||'America/New_York'}); }
  catch { format = new Intl.DateTimeFormat('en-US',{...style,timeZone:'America/New_York'}); }
  const start = new Date(event.start), end = new Date(event.end);
  return end > start ? format.formatRange(start,end) : format.format(start);
}

export const eventPhoto=value=>/^https:\/\/portal\.themoralcoalition\.org\/tmc-event(?:-recap)?-photo\/\d+(?:\?v=\d+)?$/.test(value??'')?value:null;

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
        if (!response.ok) throw Error('HTTP ' + response.status);
        const { items } = await response.json();
        if (!Array.isArray(items) || items.length > 1000) throw Error('Unexpected public event feed');
        const string=value=>typeof value==='string'?value:'';
        const timestamp=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
        const photo=value=>{
          const url=typeof value==='string'&&value&&URL.parse(value,portal);
          return url&&url.origin===portal&&!url.username&&!url.password?url.href:null;
        };
        const ids=new Set();
        current = items.filter(item => item && typeof item==='object' &&
          (typeof item.id==='string'||Number.isSafeInteger(item.id)) && /^[1-9]\d{0,17}$/.test(item.id) &&
          typeof item.title === 'string' && timestamp(item.starts_at) && (!item.ends_at || timestamp(item.ends_at)) &&
          !ids.has(String(item.id)) && ids.add(String(item.id)))
          .map(item => ({
            id: String(item.id), title: item.title, start: item.starts_at, end: item.ends_at || item.starts_at, timeZone:string(item.time_zone),
            description: string(item.description), location: string(item.location), photo: photo(item.photo_url),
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
