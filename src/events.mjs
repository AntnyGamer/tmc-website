export function pageEvents(rows, now = Date.now()) {
  const upcoming = [], past = [];
  for (const event of rows) (Date.parse(event.end) >= now ? upcoming : past).push(event);
  upcoming.sort((a, b) => a.start.localeCompare(b.start));
  past.sort((a, b) => b.start.localeCompare(a.start));
  return { upcoming, past };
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
        if (!response.ok) throw Error('HTTP ' + response.status);
        const { items } = await response.json();
        if (!Array.isArray(items) || items.length > 1000) throw Error('Unexpected public event feed');
        current = items.filter(item => /^\d{1,18}$/.test(item.id) && typeof item.title === 'string' &&
          Number.isFinite(Date.parse(item.starts_at)) && (!item.ends_at || Number.isFinite(Date.parse(item.ends_at))))
          .map(item => ({
            id: item.id, title: item.title, start: item.starts_at, end: item.ends_at || item.starts_at, timeZone:item.time_zone, description: item.description,
            location: item.location, photo: item.photo_url ? new URL(item.photo_url, portal).href : null,
            recap: item.recap_description, recapPhoto: item.recap_photo_url ? new URL(item.recap_photo_url, portal).href : null,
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
