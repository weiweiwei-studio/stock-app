import test from 'node:test';
import assert from 'node:assert/strict';
import { requireCalendarAdmin,validateCalendarIds,calendarScopes } from './functions/studio-calendar.mjs';
test('calendar connection rejects unauthenticated and employee callers before data access',()=>{
 assert.throws(()=>requireCalendarAdmin(null),{code:'unauthenticated'});
 assert.throws(()=>requireCalendarAdmin({uid:'staff',token:{email:'staff@example.test'}}),{code:'permission-denied'});
 assert.doesNotThrow(()=>requireCalendarAdmin({uid:'admin',token:{email:'heyweiweiweimy@gmail.com'}}));
 assert(calendarScopes.every(scope=>scope.endsWith('.readonly')));
});
test('calendar selection is bounded and deduplicated',()=>{
 assert.deepEqual(validateCalendarIds(['a','a','b']),['a','b']);
 for(const ids of [[],null,[''],Array(9).fill('a'),[{}]])assert.throws(()=>validateCalendarIds(ids));
});

import {handleStudioCalendar} from './functions/studio-calendar.mjs';
function fakeStore(seed={}) {
 const records=new Map(Object.entries(seed));
 const ref=path=>({get:async()=>({data:()=>records.get(path)}),set:async data=>records.set(path,data),delete:async()=>records.delete(path),path});
 return {records,collection:name=>({doc:id=>ref(`${name}/${id}`)}),runTransaction:async callback=>callback({get:target=>target.get(),delete:target=>target.delete(),set:async(target,data)=>records.set(target.path,data),update:async(target,data)=>records.set(target.path,{...records.get(target.path),...data})})};
}
const auth={uid:'admin',token:{email:'heyweiweiweimy@gmail.com'}};
const request=data=>({auth,data,rawRequest:{headers:{origin:'https://weiweiwei-studio.github.io'}}});
const config={clientId:'test-client',clientSecret:'test-only-secret'};
const link='_private_integrations/google_calendar';
test('OAuth state binds to the signed-in admin and can only be consumed once',async()=>{
 const db=fakeStore(),calls=[];
 const requestJSON=async(url,options)=>{calls.push({url,options});return {refresh_token:'test-only-refresh',scope:calendarScopes.join(' ')}};
 const begin=await handleStudioCalendar(request({action:'begin'}),{db,config,requestJSON});
 await assert.rejects(()=>handleStudioCalendar(request({action:'connect',state:'wrong',code:'test-code'}),{db,config,requestJSON}),{code:'failed-precondition'});assert.equal(calls.length,0);
 await handleStudioCalendar(request({action:'connect',state:begin.state,code:'test-code'}),{db,config,requestJSON});
 assert.equal(db.records.get(link).refreshToken,'test-only-refresh');assert.deepEqual(db.records.get(link).calendars,[]);
 assert.equal(calls[0].options.body.get('redirect_uri'),'https://weiweiwei-studio.github.io');
 await assert.rejects(()=>handleStudioCalendar(request({action:'connect',state:begin.state,code:'test-code'}),{db,config,requestJSON}),{code:'failed-precondition'});
 const status=await handleStudioCalendar(request({action:'status'}),{db,config,requestJSON});assert(!JSON.stringify(status).includes('refresh'));
 await assert.rejects(()=>handleStudioCalendar({...request({action:'status'}),rawRequest:{headers:{origin:'https://other.example'}}},{db,config,requestJSON}),{code:'permission-denied'});
});
test('missing readonly consent never persists a refresh token',async()=>{
 const db=fakeStore();const requestJSON=async()=>({refresh_token:'test-only-refresh',scope:calendarScopes[0]});
 const begin=await handleStudioCalendar(request({action:'begin'}),{db,config,requestJSON});
 await assert.rejects(()=>handleStudioCalendar(request({action:'connect',state:begin.state,code:'test-code'}),{db,config,requestJSON}),{code:'failed-precondition'});assert.equal(db.records.has(link),false);
});
test('selected events expand recurrence and use Malaysia month bounds without exposing credentials',async()=>{
 const db=fakeStore({[link]:{refreshToken:'test-only-refresh',calendars:[{id:'calendar-a',summary:'Studio'}]}}),calls=[];
 const requestJSON=async url=>{calls.push(String(url));return String(url).includes('/token')?{access_token:'test-access'}:{items:[{id:'instance-a',summary:'Meeting',start:{date:'2027-01-10'},end:{date:'2027-01-11'}}]}};
 const data=await handleStudioCalendar(request({action:'events',month:'2027-01'}),{db,config,requestJSON});
 assert.equal(data.events.length,1);const url=new URL(calls[1]);assert.equal(url.searchParams.get('singleEvents'),'true');assert.equal(url.searchParams.get('timeMin'),'2027-01-01T00:00:00+08:00');assert.equal(url.searchParams.get('timeMax'),'2027-02-01T00:00:00+08:00');
 assert(!JSON.stringify(data).includes('test-access'));assert(!JSON.stringify(data).includes('test-only-refresh'));
});

test('disconnect cancels a pending token exchange so the link cannot reappear',async()=>{
 const db=fakeStore();let finish;const waiting=new Promise(resolve=>finish=resolve);
 const requestJSON=async()=>{await waiting;return {refresh_token:'test-only-refresh',scope:calendarScopes.join(' ')}};
 const begin=await handleStudioCalendar(request({action:'begin'}),{db,config,requestJSON});
 const connecting=handleStudioCalendar(request({action:'connect',state:begin.state,code:'test-code'}),{db,config,requestJSON});
 await new Promise(resolve=>setImmediate(resolve));
 await handleStudioCalendar(request({action:'disconnect'}),{db,config,requestJSON});finish();
 await assert.rejects(()=>connecting,{code:'aborted'});assert.equal(db.records.has(link),false);
});

test('unconfigured calendar returns an explicit disabled state without requesting Google access',async()=>{
 const {studioCalendar}=await import('./functions/studio-calendar.mjs');
 const previous=process.env.GOOGLE_CALENDAR_OAUTH;
 process.env.GOOGLE_CALENDAR_OAUTH=JSON.stringify({clientId:'',clientSecret:''});
 try {
  assert.deepEqual(await studioCalendar.run(request({action:'status'})),{configured:false,connected:false,calendars:[]});
  await assert.rejects(()=>studioCalendar.run(request({action:'begin'})),{code:'failed-precondition'});
  await assert.rejects(()=>studioCalendar.run({...request({action:'status'}),auth:null}),{code:'unauthenticated'});
 } finally {if(previous===undefined)delete process.env.GOOGLE_CALENDAR_OAUTH;else process.env.GOOGLE_CALENDAR_OAUTH=previous;}
});
