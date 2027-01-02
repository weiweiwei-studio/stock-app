import test from 'node:test';
import assert from 'node:assert/strict';
import {monthRange,shiftMonth,monthWeeks,normalizeCalendarEvent,entriesOnDay,weekSpans,workOrderEntries,filterCalendarEntries,plannedCompletion} from './studio-calendar-utils.js';
test('month boundaries and Malaysia event times preserve all-day exclusive ends',()=>{
 assert.equal(shiftMonth('2027-01',1),'2027-02');assert.equal(shiftMonth('2027-12',1),'2028-01');assert.equal(monthRange('2028-02').last,'2028-02-29');
 const event=normalizeCalendarEvent({id:'a',summary:'Popup',start:{date:'2027-01-30'},end:{date:'2027-02-02'}},{id:'c'});
 assert.equal(event.last,'2027-02-01');assert.equal(entriesOnDay([event],'2027-02-02').length,0);
 const timed=normalizeCalendarEvent({id:'b',start:{dateTime:'2026-12-31T16:30:00Z'},end:{dateTime:'2026-12-31T17:00:00Z'}},{id:'c'});
 assert.equal(timed.start,'2027-01-01');assert.equal(timed.time,'00:30');
 const midnight=normalizeCalendarEvent({id:'c',start:{dateTime:'2027-01-01T20:00:00+08:00'},end:{dateTime:'2027-01-02T00:00:00+08:00'}},{id:'c'});assert.equal(midnight.last,'2027-01-01');
 assert.equal(normalizeCalendarEvent({status:'cancelled'},{id:'c'}),null);
});
test('multi-day segments clip across weeks and never overlap within one row',()=>{
 const entries=[{id:'a',source:'google',start:'2027-01-01',last:'2027-01-12'},{id:'b',source:'google',start:'2027-01-05',last:'2027-01-07'}];
 const spans=weekSpans(entries,monthWeeks('2027-01')[1]);assert.equal(spans.length,2);assert.equal(spans[0].from,0);assert.equal(spans[0].to,6);assert.notEqual(spans[0].row,spans[1].row);
});
test('planned completion remains separate from actual completion and archives',()=>{
 const items=[{id:'a',maker:'Eunice',status:'Making',makingAt:'2027-01-03',plannedDueDate:'2027-01-06',quantity:5},{id:'b',archived:true,makingAt:'2027-01-03'},{id:'c',status:'Ready',completedAt:'2027-01-06',plannedDueDate:'2027-01-06'}];
 const entries=workOrderEntries(items);assert.equal(entries.length,2);assert.equal(entries[1].label,'預計完成');
 assert.equal(filterCalendarEntries(entries,'work','Lijin').length,0);assert.equal(filterCalendarEntries(entries,'google').length,0);
 assert.throws(()=>plannedCompletion('2027-02-30'));assert.throws(()=>plannedCompletion('2027-01-02','2027-01-03'));assert.equal(plannedCompletion('2027-01-05','2027-01-03'),'2027-01-05');
});
