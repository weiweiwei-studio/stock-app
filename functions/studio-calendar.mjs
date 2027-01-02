import { randomUUID } from 'node:crypto';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { getFirestore } from 'firebase-admin/firestore';
import { isAuthorizedAdmin } from '../auth-utils.js';
import { monthRange, normalizeCalendarEvent } from '../studio-calendar-utils.js';

const oauth = defineSecret('GOOGLE_CALENDAR_OAUTH');
const origin = 'https://weiweiwei-studio.github.io';
export const calendarScopes = ['https://www.googleapis.com/auth/calendar.events.readonly','https://www.googleapis.com/auth/calendar.calendarlist.readonly'];
const apiRoot = 'https://www.googleapis.com/calendar/v3/';
export function requireCalendarAdmin(auth) {
    if (!auth) throw new HttpsError('unauthenticated','請先登入。');
    if (!isAuthorizedAdmin(auth.token)) throw new HttpsError('permission-denied','行事曆目前僅限管理員。');
}
async function jsonRequest(url, options = {}) {
    let response;
    try { response = await fetch(url,{...options,signal:AbortSignal.timeout(12000)}); }
    catch { throw new HttpsError('unavailable','Google 暫時無法連線，請稍後重試。'); }
    if (!response.ok) {
        if (response.status === 401 || response.status === 400) throw new HttpsError('failed-precondition','Google 連結已失效，請重新連結。');
        if (response.status === 403) throw new HttpsError('permission-denied','無法讀取日曆，請確認日曆權限及 Calendar API 設定。');
        throw new HttpsError('unavailable','Google 行事曆暫時無法讀取。');
    }
    return response.json();
}
export function validateCalendarIds(ids) {
    if (!Array.isArray(ids) || !ids.length || ids.length > 8 || ids.some(id=>typeof id !== 'string' || !id || id.length>1024)) throw new HttpsError('invalid-argument','請選擇 1–8 個日曆。');
    return [...new Set(ids)];
}
export async function handleStudioCalendar(request,{db,config,requestJSON=jsonRequest}) {
    requireCalendarAdmin(request.auth);
    if (request.rawRequest.headers.origin !== origin) throw new HttpsError('permission-denied','來源無效。');
    const data=request.data || {};
    const ref=db.collection('_private_integrations').doc('google_calendar');
    const pending=db.collection('_private_integrations').doc(`calendar_pending_${request.auth.uid}`);
    const token = values => requestJSON('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,...values})});
    const saved=(await ref.get()).data() || {};
    if (data.action === 'status') return {configured:true,clientId:config.clientId,connected:Boolean(saved.refreshToken),calendars:saved.calendars || []};
    if (data.action === 'begin') {
        const state=randomUUID();
        await pending.set({state,expiresAt:Date.now()+600000});
        return {state,clientId:config.clientId};
    }
    if (data.action === 'connect') {
        if (typeof data.code !== 'string' || data.code.length>4096 || typeof data.state !== 'string') throw new HttpsError('invalid-argument','授權資料無效。');
        await db.runTransaction(async transaction=>{
            const value=(await transaction.get(pending)).data();
            if (!value || value.state!==data.state || value.expiresAt<Date.now() || value.consumed) throw new HttpsError('failed-precondition','連結已逾時，請重新開始。');
            transaction.update(pending,{consumed:true});
        });
        const result=await token({code:data.code,grant_type:'authorization_code',redirect_uri:origin});
        const scopes=new Set(String(result.scope || '').split(' '));
        if (!result.refresh_token || !calendarScopes.every(scope=>scopes.has(scope))) throw new HttpsError('failed-precondition','需允許兩項日曆唯讀權限，請重新連結。');
        // Replace the link atomically; selections from a previous Google account must not carry over.
        await db.runTransaction(async transaction=>{
            const value=(await transaction.get(pending)).data();
            if(!value || value.state!==data.state || !value.consumed || value.expiresAt<Date.now()) throw new HttpsError('aborted','連結已取消或逾時，請重新開始。');
            transaction.set(ref,{refreshToken:result.refresh_token,calendars:[],linkedBy:request.auth.uid,linkedAt:Date.now()});
            transaction.delete(pending);
        });
        return {connected:true};
    }
    if (data.action === 'disconnect') {
        // Remove the local connection. The owner can also revoke Google access in their Google Account.
        await db.runTransaction(async transaction=>{transaction.delete(ref);transaction.delete(pending);});
        return {connected:false};
    }
    if (!saved.refreshToken) throw new HttpsError('failed-precondition','請先連結 Google Calendar。');
    const access=await token({refresh_token:saved.refreshToken,grant_type:'refresh_token'});
    const get=path=>requestJSON(apiRoot+path,{headers:{Authorization:`Bearer ${access.access_token}`}});
    async function calendars() {
        const items=[];let page='';
        do {
            const result=await get(`users/me/calendarList?maxResults=250${page?`&pageToken=${encodeURIComponent(page)}`:''}`);
            items.push(...(result.items||[]).filter(item=>['reader','writer','owner'].includes(item.accessRole)).map(item=>({id:item.id,summary:item.summary || item.id})));
            page=result.nextPageToken || '';
            if(items.length>1000) throw new HttpsError('resource-exhausted','日曆數量超過讀取上限。');
        }while(page);
        return items;
    }
    if (data.action === 'calendars') return {calendars:await calendars(),selected:saved.calendars || []};
    if (data.action === 'select') {
        const ids=validateCalendarIds(data.ids),available=await calendars();
        const selected=ids.map(id=>available.find(item=>item.id===id));
        if (selected.some(item=>!item)) throw new HttpsError('permission-denied','所選日曆無法讀取。');
        await db.runTransaction(async transaction=>{
            const latest=(await transaction.get(ref)).data();
            if (latest?.refreshToken!==saved.refreshToken) throw new HttpsError('aborted','Google 帳號已變更，請重新選擇日曆。');
            transaction.update(ref,{calendars:selected});
        });
        return {calendars:selected};
    }
    if (data.action !== 'events') throw new HttpsError('invalid-argument','操作無效。');
    let range;
    try { range=monthRange(data.month); } catch { throw new HttpsError('invalid-argument','月份無效。'); }
    const currentYear=new Date().getUTCFullYear();
    if(Number(data.month.slice(0,4))<currentYear-5 || Number(data.month.slice(0,4))>currentYear+5) throw new HttpsError('invalid-argument','請選擇前後五年內的月份。');
    const events=[];
    // Fail as a whole on partial errors so an unavailable calendar is never shown as an empty schedule.
    await Promise.all((saved.calendars || []).map(async calendar=>{
        let page='',count=0;
        do {
            const params=new URLSearchParams({singleEvents:'true',orderBy:'startTime',timeMin:`${range.start}T00:00:00+08:00`,timeMax:`${range.end}T00:00:00+08:00`,timeZone:'Asia/Kuala_Lumpur',maxResults:'250',showDeleted:'false'});
            if(page)params.set('pageToken',page);
            const result=await get(`calendars/${encodeURIComponent(calendar.id)}/events?${params}`);
            for(const raw of result.items || []) {const event=normalizeCalendarEvent(raw,calendar);if(event)events.push(event);if(events.length>2000)throw new HttpsError('resource-exhausted','此月份活動過多，請減少連結日曆。');}
            page=result.nextPageToken || '';count++;
            if(count>8)throw new HttpsError('resource-exhausted','此月份活動過多，請減少連結日曆。');
        }while(page);
    }));
    const latest=(await ref.get()).data();
    if (latest?.refreshToken!==saved.refreshToken || JSON.stringify(latest?.calendars)!==JSON.stringify(saved.calendars)) throw new HttpsError('aborted','日曆連結已變更，請重新載入。');
    return {month:data.month,events,calendars:saved.calendars || [],fetchedAt:Date.now()};

}
export const studioCalendar = onCall({region:'asia-southeast1',maxInstances:3,timeoutSeconds:60,cors:[origin],secrets:[oauth]},async request=>{
    requireCalendarAdmin(request.auth);
    if(request.rawRequest.headers.origin!==origin)throw new HttpsError('permission-denied','來源無效。');
    let config;
    try { config=JSON.parse(oauth.value()); if(!config.clientId || !config.clientSecret) throw Error(); }
    catch {
        if(request.data?.action==='status')return {configured:false,connected:false,calendars:[]};
        throw new HttpsError('failed-precondition','Google Calendar 尚未完成連結設定。');
    }
    return handleStudioCalendar(request,{db:getFirestore(),config});
});
