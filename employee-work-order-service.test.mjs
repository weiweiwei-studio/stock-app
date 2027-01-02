import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import { canEmployeeEditOrder, publicEmployeeItem, requireEmployeeActor, saveEmployeeOrder, validateEmployeeOrder, validateEmployeePhoto } from './employee-work-order-service.js';
const settings = { styleSkus: [{sku:'2ACC013',name:'Demon Bonnet',category:'ACCESSORY'}], skuPrices:{'2ACC013':239} };
const actor = {uid:'employee-a',name:'Eunice'};
const request = () => ({ requestId:'a-valid-request-id-001',styleSku:'2ACC013',month:'Jan 2027',maker:'Lijin',color:'White',size:'F',quantity:2,originStudio:'JB Studio',status:'Making',makingDate:'2027-01-01',completedDate:'',photos:[] });
const now = new Date('2027-01-01T12:00:00+08:00');
const bucket='stock-planner-7ca50.firebasestorage.app';
const options = {serverTimestamp:()=>now,bucket,now};
function fakeDb(seed={}) {
    const records = new Map(Object.entries(seed));
    const writes = [];
    const reference = path => ({path,id:path.split('/').at(-1),collection:name=>({doc:id=>reference(`${path}/${name}/${id}`)})});
    return {records,writes,collection:name=>({doc:id=>reference(`${name}/${id}`)}),runTransaction:async callback=>{
        const staged = [];
        const result = await callback({get:async ref=>({exists:records.has(ref.path),data:()=>structuredClone(records.get(ref.path))}),set:(ref,data,opts)=>staged.push([ref.path,data,opts?.merge]),update:(ref,data)=>staged.push([ref.path,data,true])});
        for(const [path,data,merge] of staged){records.set(path,merge?{...records.get(path),...data}:data);writes.push(path);}
        return result;
    }};
}
test('employee role requires an enabled server-side profile; payload cannot choose the actor',()=>{
    for(const [auth,profile] of [[null,{enabled:true,name:'Eunice'}],[{uid:'a'},null],[{uid:'a'},{enabled:false,name:'Eunice'}],[{uid:'a'},{enabled:true,name:''}]])assert.throws(()=>requireEmployeeActor(auth,profile));
    assert.deepEqual(requireEmployeeActor({uid:'a',name:'attacker'},{enabled:true,name:'Eunice'}),{uid:'a',name:'Eunice'});
});
test('new order has server-controlled pricing and validated production dates',()=>{
    const data = validateEmployeeOrder(request(),settings,null,now);
    assert.equal(data.price,'239');assert.equal(data.maker,'Lijin');
    for(const input of [{...request(),price:1},{...request(),status:'Sold'},{...request(),quantity:101},{...request(),makingDate:'2027-01-02'},{...request(),originStudio:'Online'},{...request(),status:'Ready'},{...request(),completedDate:'2026-12-31'}])assert.throws(()=>validateEmployeeOrder(input,settings,null,now));
    assert.throws(()=>validateEmployeeOrder(request(),{...settings,skuPrices:{}},null,now));
    assert.equal(validateEmployeeOrder({...request(),status:'Ready',completedDate:'2027-01-01'},settings,null,now).status,'Ready');
});
test('creation allocates unique IDs atomically, binds maker separately from actor, and retries idempotently',async()=>{
    const db=fakeDb({'settings/config':settings,'settings/garment_counters':{counters:{'2ACC013':8}}});
    const result=await saveEmployeeOrder(db,actor,request(),options);
    const item=db.records.get('stock_items/'+result.id);
    assert.deepEqual(item.photos.map(photo=>photo.garmentId),['2ACC013-009','2ACC013-010']);
    assert.equal(item.createdBy.name,'Eunice');assert.equal(item.maker,'Lijin');assert.equal(item.updatedBy.uid,actor.uid);
    assert.equal(db.records.get('stock_items/'+result.id+'/work_order_revisions/1').actor.uid,actor.uid);
    assert.equal((await saveEmployeeOrder(db,actor,request(),options)).replayed,true);
    assert.equal(db.records.get('settings/garment_counters').counters['2ACC013'],10);
    const second=await saveEmployeeOrder(db,{uid:'employee-b',name:'Lijin'},{...request(),requestId:'another-request-id-002'},options);
    assert.equal(db.records.get('stock_items/'+second.id).photos[0].garmentId,'2ACC013-011');
});
test('employees can complete another maker work order while preserving inventory IDs and retail price',async()=>{
    const db=fakeDb({'settings/config':settings});
    const {id}=await saveEmployeeOrder(db,actor,request(),options);
    const item=db.records.get('stock_items/'+id);
    const before=structuredClone(item.photos);
    const update={...request(),id,expectedVersion:1,status:'Ready',completedDate:'2027-01-01',photos:item.photos.map(({url,thumbnailUrl})=>({url,thumbnailUrl}))};
    await saveEmployeeOrder(db,{uid:'employee-b',name:'Lijin'},update,options);
    const after=db.records.get('stock_items/'+id);
    assert.equal(after.createdBy.name,'Eunice');assert.equal(after.updatedBy.name,'Lijin');assert.equal(after._version,2);assert.equal(after.price,'239');assert.deepEqual(after.photos,before);
    assert.equal(db.records.get('stock_items/'+id+'/work_order_revisions/2').action,'updated');
    const count=db.writes.length;
    await assert.rejects(saveEmployeeOrder(db,actor,update,options),/另一個使用者/);
    assert.equal(db.writes.length,count);
});
test('sold, dispatched, online, archived and unnumbered legacy pieces require admin edits',async()=>{
    const db=fakeDb({'settings/config':settings});const {id}=await saveEmployeeOrder(db,actor,request(),options);const original=structuredClone(db.records.get('stock_items/'+id));
    for(const mutate of [item=>item.photos[0].status='Sold',item=>item.photos[0].locations=['Stockist'],item=>item.photos[0].locations.push('Online'),item=>item.archived=true,item=>item.archivedAt=now,item=>delete item.photos[0].garmentId]){
        const item=structuredClone(original);mutate(item);assert.equal(canEmployeeEditOrder(item),false);db.records.set('stock_items/'+id,item);
        await assert.rejects(saveEmployeeOrder(db,actor,{...request(),id,expectedVersion:1,photos:original.photos},options),/管理員/);
    }
});
test('photo URLs are restricted to new employee upload namespace and preserve hidden inventory fields',async()=>{
    const url=`https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent('photos/staff/employee-a/full/photo.webp')}?alt=media&token=test`;
    assert.equal(validateEmployeePhoto({url},actor.uid,bucket).url,url);
    for(const value of [url.replace('employee-a','employee-b'),'javascript:alert(1)','https://evil.example/photo.webp']) assert.throws(()=>validateEmployeePhoto({url:value},actor.uid,bucket));
    const db=fakeDb({'settings/config':settings});const {id}=await saveEmployeeOrder(db,actor,request(),options);const item=db.records.get('stock_items/'+id);item.photos[0].notes='preserve';item.photos[0].history=[{action:'old'}];
    await saveEmployeeOrder(db,actor,{...request(),id,expectedVersion:1,photos:[{url,thumbnailUrl:'',locations:['Online'],soldPrice:1},{url:'',thumbnailUrl:''}]},options);
    const after=db.records.get('stock_items/'+id);assert.deepEqual(after.photos[0].locations,['JB Studio']);assert.equal(after.photos[0].notes,'preserve');assert.deepEqual(after.photos[0].history,[{action:'old'}]);assert.equal(after.photos[0].soldPrice,null);
});
test('employee workspace projection exposes product information and excludes sales and private fields',()=>{
    const raw={itemName:'Test',price:239,cost:999,salesNote:'private',photos:[{garmentId:'SKU-001',url:'',status:'Sold',locations:['JB Studio'],soldPrice:999,paymentMethod:'private',notes:'private',history:[{private:true}]}],createdBy:{uid:'a',name:'Eunice'}};
    const view=publicEmployeeItem('a',raw);assert.equal(view.price,239);assert.equal(view.cost,undefined);assert.equal(view.photos[0].soldPrice,undefined);assert.equal(view.photos[0].notes,undefined);assert.equal(view.photos[0].history,undefined);
});
test('editing a maker preserves each studio location and new uploaded pieces remain editable',async()=>{
    const db=fakeDb({'settings/config':settings});
    const {id}=await saveEmployeeOrder(db,actor,request(),options);
    const original=db.records.get('stock_items/'+id);
    original.photos[1].locations=['PNG Studio'];
    const url=`https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent('photos/staff/employee-a/full/extra.webp')}?alt=media&token=test`;
    await saveEmployeeOrder(db,actor,{...request(),id,expectedVersion:1,maker:'Kim',quantity:3,photos:[...original.photos,{url,thumbnailUrl:''}]},options);
    const updated=db.records.get('stock_items/'+id);
    assert.deepEqual(updated.photos.map(photo=>photo.locations),[['JB Studio'],['PNG Studio'],['JB Studio']]);
    assert.equal(updated.photos[2].status,'Available');
    assert.equal(updated.photos[2].url,url);
    assert.equal(updated.photos[2].garmentId,'2ACC013-003');
    assert.equal(canEmployeeEditOrder(updated),true);
    await saveEmployeeOrder(db,actor,{...request(),id,expectedVersion:2,originStudio:'PNG Studio',quantity:3,photos:updated.photos},options);
    assert.deepEqual(db.records.get('stock_items/'+id).photos.map(photo=>photo.locations),[['PNG Studio'],['PNG Studio'],['PNG Studio']]);
});
test('received work orders cannot transfer stock, change counts or return to production through employee edits',async()=>{
    const db=fakeDb({'settings/config':settings});
    const {id}=await saveEmployeeOrder(db,actor,request(),options);
    const original=db.records.get('stock_items/'+id);
    await saveEmployeeOrder(db,actor,{...request(),id,expectedVersion:1,status:'Ready',completedDate:'2027-01-01',photos:original.photos},options);
    const received=db.records.get('stock_items/'+id);
    const update={...request(),id,expectedVersion:2,status:'Ready',completedDate:'2027-01-01',photos:received.photos};
    const writes=db.writes.length;
    for(const change of [{originStudio:'PNG Studio'},{quantity:1},{quantity:3},{status:'Making',completedDate:''},{photos:[...received.photos,{url:'',thumbnailUrl:''}]}]) {
        await assert.rejects(saveEmployeeOrder(db,actor,{...update,...change},options),/管理員/);
        assert.equal(db.writes.length,writes);
    }
    await saveEmployeeOrder(db,{uid:'employee-b',name:'Lijin'},{...update,maker:'Kim'},options);
    const after=db.records.get('stock_items/'+id);
    assert.equal(after.maker,'Kim');assert.equal(after.updatedBy.name,'Lijin');
    assert.deepEqual(after.photos,received.photos);assert.equal(after.status,'Ready');
});
test('QC cannot use a future production date while future To Make scheduling remains valid',()=>{
    assert.throws(()=>validateEmployeeOrder({...request(),status:'QC',makingDate:'2027-01-02'},settings,null,now),/晚於今天/);
    assert.equal(validateEmployeeOrder({...request(),status:'To Make',makingDate:'2027-01-02'},settings,null,now).status,'To Make');
});
test('an account change during employee save preparation prevents the callable write',async()=>{
    const app=await readFile(new URL('./app.js',import.meta.url),'utf8');
    const source=app.slice(app.indexOf('async function saveEmployeeForm('),app.indexOf('function allocateGarmentIdsFromCounter('));
    for(const switchAccount of [false,true]) {
        const nodes=new Map();
        const values={'new-item-styleSku':'2ACC013','form-month-input':'Jan 2027','new-item-maker':'Lijin','new-item-color':'White','new-item-size':'F','new-item-quantity':'1','new-item-studio':'JB Studio','new-item-status':'Making','new-item-making-date':'2027-01-01'};
        const node=id=>{if(!nodes.has(id))nodes.set(id,{value:values[id]||'',disabled:false,textContent:'儲存',files:[]});return nodes.get(id);};
        let calls=0;const toasts=[];
        const context={authGeneration:1,signedInUser:{uid:'eunice'},isEmployee:()=>true,document:{getElementById:node},crypto:{randomUUID:()=> 'valid-request-id-001'},window:{closeModal(){},syncNewProductionFields(){}},refreshEmployeeWorkspace:async()=>{},showOperationToast:message=>toasts.push(message)};
        context.employeeApi=async()=>{
            if(switchAccount){context.authGeneration++;context.signedInUser={uid:'lijin'};}
            return {save:async()=>{calls++;return {data:{id:'saved'}};}};
        };
        const save=vm.runInNewContext(source+'\nsaveEmployeeForm',context);
        await save(false,{dataset:{},reset(){}});
        assert.equal(calls,switchAccount?0:1);
        assert.equal(node('btn-submit').disabled,false);
        assert.match(toasts[0],switchAccount?/帳號已變更/:/工單已儲存/);
    }
});

test('planned completion is validated separately and leaves actual completion unchanged',()=>{
 const data=validateEmployeeOrder({...request(),plannedDueDate:'2027-01-10'},settings,null,now);
 assert.equal(data.plannedDueDate,'2027-01-10');assert.equal(data.completedAt,null);
 assert.throws(()=>validateEmployeeOrder({...request(),plannedDueDate:'2026-12-31'},settings,null,now));
 assert.throws(()=>validateEmployeeOrder({...request(),plannedDueDate:'2027-02-30'},settings,null,now));
});
