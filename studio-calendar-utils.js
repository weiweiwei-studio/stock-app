import { malaysiaDate } from './work-order-utils.js';
import { isArchived } from './archive-utils.js';

export function addDays(day, amount) {
    return new Date(Date.parse(`${day}T00:00:00Z`) + amount * 86400000).toISOString().slice(0, 10);
}
export function monthRange(month) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('月份無效。');
    const start = `${month}-01`;
    const date = new Date(`${start}T00:00:00Z`);
    const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
    return { start, end: next, last: addDays(next, -1) };
}
export function shiftMonth(month, delta) {
    const {start} = monthRange(month);
    const date = new Date(`${start}T00:00:00Z`);
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + delta, 1)).toISOString().slice(0,7);
}
export function plannedCompletion(value, start = '') {
    if (!value) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || malaysiaDate(`${value}T00:00:00+08:00`) !== value) throw new Error('請填寫有效的預計完成日。');
    if (start && value < malaysiaDate(start)) throw new Error('預計完成日不可早於開始製作日。');
    return value;
}
export function normalizeCalendarEvent(event, calendar) {
    if (!event || event.status === 'cancelled' || event.eventType === 'workingLocation') return null;
    const allDay = Boolean(event.start?.date);
    const start = allDay ? event.start.date : malaysiaDate(event.start?.dateTime);
    const end = allDay ? event.end?.date : event.end?.dateTime;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start || '') || !end) return null;
    const last = allDay ? addDays(end, -1) : malaysiaDate(new Date(Date.parse(end) - 1));
    if (!last || last < start) return null;
    const time = allDay ? '' : new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kuala_Lumpur',hour:'2-digit',minute:'2-digit'}).format(new Date(event.start.dateTime));
    let link = '';
    try { const url = new URL(event.htmlLink); if (url.protocol === 'https:' && ['calendar.google.com','www.google.com'].includes(url.hostname) && url.pathname.startsWith('/calendar')) link = url.href; } catch {}
    return { id: `${calendar.id}:${event.id}`, source:'google', title:event.visibility === 'private' ? '私人活動' : String(event.summary || '未命名活動'), start, last, allDay, time,
        calendarName:calendar.summary || 'Google Calendar', location:event.visibility === 'private' ? '' : String(event.location || ''), link };
}
export function workOrderEntries(items) {
    return items.filter(item => !isArchived(item)).flatMap(item => {
        const entries = [];
        if (item.makingAt) entries.push({date:malaysiaDate(item.makingAt),label:item.status === 'To Make' || item.status === 'Pending' ? '預計開始' : '開始製作'});
        if (item.plannedDueDate && !item.completedAt && !['Ready','In Studio','Sold','Partial Sold'].includes(item.status)) entries.push({date:item.plannedDueDate,label:'預計完成'});
        return entries.filter(entry => /^\d{4}-\d{2}-\d{2}$/.test(entry.date)).map(entry => ({id:`${item.id}:${entry.label}`,itemId:item.id,source:'work',title:item.itemName || item.styleSku || '工單',maker:item.maker || '未指定',quantity:Number(item.quantity)||1,status:item.status,start:entry.date,last:entry.date,allDay:true,time:'',label:entry.label}));
    });
}
export function filterCalendarEntries(entries, source='all', maker='all') {
    return entries.filter(entry => (source === 'all' || entry.source === source) && (entry.source !== 'work' || maker === 'all' || entry.maker === maker));
}
export function entriesOnDay(entries, day) {
    return entries.filter(entry => entry.start <= day && entry.last >= day).sort((a,b) => Number(b.allDay)-Number(a.allDay) || a.time.localeCompare(b.time) || a.title.localeCompare(b.title));
}
export function monthWeeks(month) {
    const {start,last} = monthRange(month);
    const first = addDays(start,-new Date(`${start}T00:00:00Z`).getUTCDay());
    const weeks=[];
    for(let day=first;day<=last;day=addDays(day,7)) weeks.push(Array.from({length:7},(_,i)=>addDays(day,i)));
    return weeks;
}
export function weekSpans(entries, days) {
    const rows=[];
    return entries.filter(entry=>entry.source==='google' && entry.last>entry.start && entry.start<=days[6] && entry.last>=days[0])
        .sort((a,b)=>a.start.localeCompare(b.start)||b.last.localeCompare(a.last)||a.id.localeCompare(b.id)).map(entry=>{
            const from=entry.start<days[0]?0:days.indexOf(entry.start);
            const to=entry.last>days[6]?6:days.indexOf(entry.last);
            let row=rows.findIndex(taken=>!taken.some(([a,b])=>from<=b&&to>=a));
            if(row<0){row=rows.length;rows.push([]);} rows[row].push([from,to]);
            return {entry,from,to,row};
        });
}
