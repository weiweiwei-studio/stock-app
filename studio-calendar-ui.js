import { malaysiaDate } from './work-order-utils.js';
import { monthRange,shiftMonth,monthWeeks,weekSpans,workOrderEntries,filterCalendarEntries,entriesOnDay } from './studio-calendar-utils.js';

let identityScript;
function loadIdentity() {
    if(window.google?.accounts?.oauth2)return Promise.resolve();
    identityScript ||= new Promise((resolve,reject)=>{
        const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;
        script.onload=()=>window.google?.accounts?.oauth2?resolve():reject(Error('Google 授權元件無法載入。'));
        script.onerror=()=>reject(Error('Google 授權元件無法載入。'));document.head.append(script);
    }).catch(error=>{identityScript=null;throw error;});
    return identityScript;
}
export function installStudioCalendar({getItems,isAdmin,call,escapeHtml:esc,inlineString:arg}) {
    const byId=id=>document.getElementById(id);
    let month=malaysiaDate().slice(0,7),selected=malaysiaDate(),source='all',maker='all',events=[],configured=true,connected=false,calendars=[],available=[],status='尚未連結 Google Calendar。工單安排可直接查看。',error=false;
    let checked=false,statusPending=false,busy=false,fetching=false,requestVersion=0,session=0,loadedMonth='',loadedAt=0,codeClient=null,draftIds=null;
    const fail=exception=>{error=true;status=['functions/not-found','functions/internal'].includes(exception.code)?'Google Calendar 尚未完成連結設定，工單安排可直接查看。':exception.message || '日曆載入失敗，請重試。';};
    function renderConnection() {
        byId('studio-calendar-status').textContent=status;
        byId('studio-calendar-status').classList.toggle('planner-error',error);
        byId('studio-calendar-connect').textContent=!configured?'Google 日曆待設定':codeClient?'使用 Google 帳號繼續':connected?'重新連結 Google':'連結 Google 行事曆';
        byId('studio-calendar-connect').disabled=busy || statusPending || !configured;
        byId('studio-calendar-refresh').disabled=busy || fetching;
        byId('studio-calendar-disconnect').hidden=!connected;
        byId('studio-calendar-disconnect').disabled=busy;
        byId('studio-calendar-manage').hidden=!connected;
        byId('studio-calendar-sources').textContent=calendars.map(item=>item.summary).join(' · ') || '尚未選擇日曆';
        byId('studio-calendar-options').innerHTML=available.map((item,index)=>`<label><input type="checkbox" value="${index}" ${(draftIds || calendars.map(calendar=>calendar.id)).includes(item.id)?'checked':''}>${esc(item.summary)}</label>`).join('');
        byId('studio-calendar-select').hidden=!available.length;
        byId('studio-calendar-select').disabled=busy;
    }
    async function readStatus() {
        if(checked || statusPending || !isAdmin())return;
        checked=true;statusPending=true; const version=session;
        try {
            const result=await call({action:'status'});if(version!==session || !isAdmin())return;
            configured=result.configured!==false;connected=Boolean(result.connected && configured);calendars=result.calendars || [];
            status=!configured?'Google Calendar 尚未完成設定；工單安排可直接查看。':connected?'已連結 Google Calendar，正在載入活動…':'尚未連結 Google Calendar。工單安排可直接查看。';
            if(connected)await fetchEvents(true);
        }catch(exception){if(version===session)fail(exception);}
        if(version===session){statusPending=false;render();}
    }
    async function fetchEvents(force=false) {
        if(!isAdmin())return;
        if(!connected){if(force)checked=false;await readStatus();return;}
        if(!force && loadedMonth===month && Date.now()-loadedAt<300000)return;
        const version=++requestVersion,account=session,target=month;
        fetching=true;events=[];loadedMonth='';error=false;status='正在更新 Google 活動…';render();
        try {
            const result=await call({action:'events',month:target});
            if(version!==requestVersion || account!==session || !isAdmin())return;
            events=result.events || [];calendars=result.calendars || [];loadedMonth=target;loadedAt=Date.now();
            status=calendars.length?`活動已更新 · ${new Date(result.fetchedAt).toLocaleTimeString('zh-TW',{timeZone:'Asia/Kuala_Lumpur',hour:'2-digit',minute:'2-digit'})} · 僅管理員可見`:'已連結，請選擇要顯示的日曆。';
        }catch(exception){if(version!==requestVersion || account!==session)return;events=[];fail(exception);status+=' Google 活動尚未載入；工單仍可查看。';}
        finally{if(version===requestVersion && account===session){fetching=false;render();}}
    }
    function entryButton(entry, extra='') {
        const title=entry.source==='work'?`${entry.maker} · ${entry.title} × ${entry.quantity}`:`${entry.time?entry.time+' ':''}${entry.title}`;
        return `<button type="button" class="planner-entry planner-entry-${entry.source} ${extra}" onclick="${entry.source==='work'?`window.openEditModal(${arg(entry.itemId)})`:`window.selectStudioDay(${arg(selected)})`}" title="${esc(title)}">${esc(title)}</button>`;
    }
    function render() {
        if(!isAdmin())return;
        byId('studio-calendar-month').textContent=month.replace('-',' 年 ')+' 月';
        const makers=[...new Set(getItems().map(item=>item.maker).filter(Boolean))].sort();
        byId('studio-calendar-maker').innerHTML='<option value="all">全部製作人</option>'+makers.map(name=>`<option value="${esc(name)}">${esc(name)}</option>`).join('');
        if(!makers.includes(maker))maker='all';byId('studio-calendar-maker').value=maker;
        const all=filterCalendarEntries([...workOrderEntries(getItems()),...(loadedMonth===month?events:[])],source,maker);
        byId('studio-calendar-grid').innerHTML=monthWeeks(month).map(days=>{
            const spans=weekSpans(all,days),rows=Math.min(3,Math.max(0,...spans.map(span=>span.row+1)));
            const bars=spans.filter(span=>span.row<3).map(({entry,from,to,row})=>`<button type="button" class="planner-span" style="grid-column:${from+1}/${to+2};grid-row:${row+1}" onclick="window.selectStudioDay(${arg(entry.start<days[0]?days[0]:entry.start)})" title="${esc(entry.title)}">${esc(entry.title)}</button>`).join('');
            return `<div class="planner-week"><div class="planner-days">${days.map(day=>{
                const entries=entriesOnDay(all,day),single=entries.filter(entry=>entry.source==='work'||entry.last===entry.start);
                const preview=single.slice(0,3).map(entry=>`<span class="planner-mini planner-entry-${entry.source}">${esc(entry.source==='work'?`${entry.maker} · ${entry.title} × ${entry.quantity}`:`${entry.time?entry.time+' ':''}${entry.title}`)}</span>`).join('');
                return `<button type="button" class="planner-day ${day.slice(0,7)!==month?'planner-outside':''} ${day===malaysiaDate()?'planner-today':''}" aria-label="${day}，${entries.length} 項安排" aria-pressed="${day===selected}" onclick="window.selectStudioDay(${arg(day)})"><span class="planner-day-number">${Number(day.slice(-2))}</span><span class="planner-mobile-count">${entries.length?`${entries.length} 項`:''}</span><span class="planner-previews">${preview}${single.length>3?`<small>＋${single.length-3} 項</small>`:''}</span></button>`;
            }).join('')}</div>${rows?`<div class="planner-spans" style="grid-template-rows:repeat(${rows},24px)">${bars}</div>`:''}</div>`;
        }).join('');
        byId('studio-calendar-day-label').textContent=`${selected} · 當日安排`;
        const today=entriesOnDay(all,selected);
        byId('studio-calendar-day-list').innerHTML=today.length?today.map(entry=>entry.source==='work'?`<article class="planner-agenda planner-entry-work"><span>${esc(entry.label)} · ${esc(entry.status || '')}</span>${entryButton(entry)}<small>${esc(entry.maker)} · ${entry.quantity} 件</small></article>`:`<article class="planner-agenda planner-entry-google"><span>${entry.allDay?'全天':esc(entry.time)}${entry.last>entry.start?` · ${esc(entry.start)} 至 ${esc(entry.last)}`:''} · ${esc(entry.calendarName)}</span><strong>${esc(entry.title)}</strong>${entry.location?`<p>${esc(entry.location)}</p>`:''}${entry.link?`<a href="${esc(entry.link)}" target="_blank" rel="noopener noreferrer">在 Google Calendar 查看 ↗</a>`:''}</article>`).join(''):'<p class="planner-empty">這一天沒有符合篩選的安排。</p>';
        const unscheduled=getItems().filter(item=>['Pending','To Make','Making','QC'].includes(item.status) && !item.makingAt && !item.plannedDueDate && (maker==='all'||item.maker===maker));
        byId('studio-calendar-unscheduled').innerHTML=source==='google'?'':`<summary>未排日期工單 · ${unscheduled.length} 張</summary><div>${unscheduled.map(item=>`<button type="button" onclick="window.openEditModal(${arg(item.id)})">${esc(item.maker || '未指定')} · ${esc(item.itemName || item.styleSku)} × ${Number(item.quantity)||1}</button>`).join('')||'<p>全部工單均已有排程。</p>'}</div>`;
        renderConnection();void readStatus();
    }
    window.selectStudioDay=day=>{selected=day;if(day.slice(0,7)!==month){month=day.slice(0,7);render();void fetchEvents();}else render();};
    window.changeStudioMonth=delta=>{month=shiftMonth(month,delta);selected=`${month}-01`;events=[];render();void fetchEvents();};
    window.studioCalendarToday=()=>{month=malaysiaDate().slice(0,7);selected=malaysiaDate();render();void fetchEvents();};
    window.filterStudioCalendar=()=>{source=byId('studio-calendar-filter').value;maker=byId('studio-calendar-maker').value;render();};
    window.refreshStudioCalendar=()=>void fetchEvents(true);
    window.connectStudioCalendar=async()=>{
        if(busy || statusPending || !isAdmin())return;
        if(codeClient){codeClient.requestCode();return;}
        const account=session;busy=true;error=false;status='正在準備 Google 連結…';renderConnection();
        try {
            const [begin]=await Promise.all([call({action:'begin'}),loadIdentity()]);
            if(account!==session || !isAdmin())return;
            codeClient=window.google.accounts.oauth2.initCodeClient({client_id:begin.clientId,scope:'https://www.googleapis.com/auth/calendar.events.readonly https://www.googleapis.com/auth/calendar.calendarlist.readonly',ux_mode:'popup',select_account:true,
                error_callback:()=>{status='連結尚未完成，可再次點擊繼續。';renderConnection();},callback:async response=>{
                    if(account!==session || !isAdmin())return;
                    codeClient=null;busy=true;renderConnection();
                    try {
                        if(response.error || !response.code)throw Error('Google 未完成授權，尚未連結。');
                        await call({action:'connect',code:response.code,state:begin.state});
                        if(account!==session || !isAdmin())return;
                        connected=true;calendars=[];events=[];loadedMonth='';
                        const result=await call({action:'calendars'});if(account!==session)return;
                        available=result.calendars;draftIds=null;status='請勾選要顯示的日曆，再按「儲存日曆來源」。';
                    }catch(exception){if(account===session)fail(exception);}
                    finally{if(account===session){busy=false;render();}}
                }});
            status='已準備完成，請按「使用 Google 帳號繼續」允許日曆唯讀權限。';
        }catch(exception){if(account===session)fail(exception);}
        finally{if(account===session){busy=false;renderConnection();}}
    };
    window.manageStudioCalendars=async()=>{
        if(busy || !isAdmin())return;const account=session;busy=true;renderConnection();
        try{const result=await call({action:'calendars'});if(account!==session)return;available=result.calendars;calendars=result.selected;draftIds=null;status='選擇要顯示的日曆。';error=false;}
        catch(exception){if(account===session)fail(exception);}finally{if(account===session){busy=false;renderConnection();}}
    };
    window.saveStudioCalendars=async()=>{
        if(busy || !isAdmin())return;
        const ids=Array.from(byId('studio-calendar-options').querySelectorAll('input:checked')).map(input=>available[Number(input.value)]?.id).filter(Boolean);
        if(!ids.length){status='請至少選擇一個日曆。';error=true;renderConnection();return;}
        const account=session;busy=true;renderConnection();
        try{const result=await call({action:'select',ids});if(account!==session)return;calendars=result.calendars;available=[];draftIds=null;++requestVersion;await fetchEvents(true);}
        catch(exception){if(account===session)fail(exception);}finally{if(account===session){busy=false;render();}}
    };
    window.disconnectStudioCalendar=async()=>{
        if(busy || !isAdmin() || !confirm('解除工作室的 Google 日曆連結？工單排程會保留。'))return;
        const account=session;busy=true;renderConnection();
        try{await call({action:'disconnect'});if(account!==session)return;window.resetStudioCalendar();checked=true;status='Google 日曆已解除連結。';render();return;}
        catch(exception){if(account===session)fail(exception);}finally{if(account===session){busy=false;render();}}
    };
    window.resetStudioCalendar=()=>{++session;++requestVersion;events=[];configured=true;connected=false;calendars=[];available=[];draftIds=null;checked=false;statusPending=false;busy=false;fetching=false;loadedMonth='';codeClient=null;error=false;status='尚未連結 Google Calendar。工單安排可直接查看。';};
    byId('studio-calendar-options').addEventListener('change',()=>{draftIds=Array.from(byId('studio-calendar-options').querySelectorAll('input:checked')).map(input=>available[Number(input.value)]?.id).filter(Boolean);});
    window.renderStudioCalendar=render;
    setInterval(()=>{if(isAdmin() && !document.hidden && connected && !busy)void fetchEvents();},300000);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden && isAdmin() && connected && !busy)void fetchEvents();});
}
