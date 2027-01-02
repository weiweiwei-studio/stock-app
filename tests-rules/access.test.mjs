import test from 'node:test';
import {readFile} from 'node:fs/promises';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,deleteDoc,serverTimestamp} from 'firebase/firestore';
import {initializeApp as initializeAdminApp,deleteApp as deleteAdminApp} from 'firebase-admin/app';
import {getFirestore as adminFirestore,FieldValue} from 'firebase-admin/firestore';
import {saveEmployeeOrder} from '../employee-work-order-service.js';
import {ref,uploadBytes,deleteObject,getMetadata} from 'firebase/storage';
const env=await initializeTestEnvironment({projectId:'demo-stock-access',firestore:{rules:await readFile('firestore.rules','utf8')},storage:{rules:await readFile('storage.rules','utf8')}});
const admin=env.authenticatedContext('admin',{email:'heyweiweiweimy@gmail.com'});
const staff=env.authenticatedContext('eunice',{email:'staff@example.test'});
const other=env.authenticatedContext('unknown',{email:'unknown@example.test'});
const disabled=env.authenticatedContext('disabled',{email:'disabled@example.test'});
await env.withSecurityRulesDisabled(async context=>{
 const db=context.firestore();
 await setDoc(doc(db,'staff_accounts/eunice'),{name:'Eunice',enabled:true});
 await setDoc(doc(db,'staff_accounts/disabled'),{name:'Disabled',enabled:false});
 await setDoc(doc(db,'stock_items/existing'),{_version:1,price:239,photos:[]});
 await setDoc(doc(db,'settings/config'),{skuPrices:{'2ACC013':239}});
 await setDoc(doc(db,'stock_items/existing/work_order_revisions/1'),{actor:{uid:'admin'},version:1});
});
test('OAuth connection data is denied to every browser role, including admin',async()=>{
 for(const context of [admin,staff,other,env.unauthenticatedContext()]) {
  await assertFails(getDoc(doc(context.firestore(),'_private_integrations/google_calendar')));
  await assertFails(setDoc(doc(context.firestore(),'_private_integrations/google_calendar'),{refreshToken:'test-only'}));
 }
});
test('staff can read own role but cannot grant or modify roles',async()=>{
 await assertSucceeds(getDoc(doc(staff.firestore(),'staff_accounts/eunice')));
 for(const operation of [()=>setDoc(doc(staff.firestore(),'staff_accounts/eunice'),{enabled:true,name:'Admin'}),()=>getDoc(doc(staff.firestore(),'staff_accounts/disabled')),()=>setDoc(doc(other.firestore(),'staff_accounts/unknown'),{enabled:true,name:'Unknown'})])await assertFails(operation());
});
test('all direct employee inventory, pricing and audit access is denied; callable backend mediates access',async()=>{
 for(const context of [staff,other,disabled,env.unauthenticatedContext()]){
  const db=context.firestore();
  await assertFails(getDoc(doc(db,'stock_items/existing')));
  await assertFails(setDoc(doc(db,'stock_items/new'),{_version:1,createdBy:{uid:'eunice'}}));
  await assertFails(updateDoc(doc(db,'stock_items/existing'),{price:1,_version:2}));
  await assertFails(deleteDoc(doc(db,'stock_items/existing')));
  await assertFails(updateDoc(doc(db,'settings/config'),{skuPrices:{}}));
  await assertFails(setDoc(doc(db,'stock_items/existing/work_order_revisions/2'),{actor:{uid:'admin'},at:serverTimestamp()}));
 }
});
test('admin keeps existing version protection and append-only audit',async()=>{
 const db=admin.firestore();await assertSucceeds(getDoc(doc(db,'stock_items/existing')));
 await assertFails(updateDoc(doc(db,'stock_items/existing'),{_version:1}));
 await assertSucceeds(updateDoc(doc(db,'stock_items/existing'),{_version:2}));
 await assertSucceeds(setDoc(doc(db,'stock_items/existing/work_order_revisions/2'),{version:2,actor:{uid:'admin',name:'Admin'},at:serverTimestamp()}));
 await assertFails(updateDoc(doc(db,'stock_items/existing/work_order_revisions/2'),{actor:{uid:'other'}}));
 await assertFails(deleteDoc(doc(db,'stock_items/existing/work_order_revisions/2')));
});
test('employee uploads are restricted to own new WebP objects and cannot overwrite or delete images',async()=>{
 const storage=staff.storage();const file=ref(storage,'photos/staff/eunice/full/test.webp');const bytes=new Uint8Array([1,2,3]);
 await assertSucceeds(uploadBytes(file,bytes,{contentType:'image/webp'}));
 await assertSucceeds(getMetadata(file));
 await assertFails(uploadBytes(file,bytes,{contentType:'image/webp'}));
 await assertFails(deleteObject(file));
 await assertFails(uploadBytes(ref(storage,'photos/staff/other/full/test.webp'),bytes,{contentType:'image/webp'}));
 await assertFails(uploadBytes(ref(storage,'photos/full/test.webp'),bytes,{contentType:'image/webp'}));
 await assertFails(uploadBytes(ref(storage,'photos/staff/eunice/full/test.html'),bytes,{contentType:'text/html'}));
 await assertFails(uploadBytes(ref(storage,'photos/staff/eunice/full/large.webp'),new Uint8Array(5*1024*1024),{contentType:'image/webp'}));
 await assertFails(uploadBytes(ref(disabled.storage(),'photos/staff/disabled/full/test.webp'),bytes,{contentType:'image/webp'}));
});
test('actual Firestore transactions allocate unique IDs and commit audit records under concurrent staff creation',async()=>{
 const app=initializeAdminApp({projectId:'demo-stock-access'},'service-test');
 const db=adminFirestore(app);
 try {
  await db.doc('settings/config').set({styleSkus:[{sku:'2ACC013',name:'Bonnet',category:'ACCESSORY'}],skuPrices:{'2ACC013':239}});
  const input={styleSku:'2ACC013',month:'Jan',maker:'Lijin',color:'',size:'F',quantity:2,originStudio:'JB Studio',status:'To Make',makingDate:'',completedDate:'',photos:[]};
  const results=await Promise.all(Array.from({length:6},(_,i)=>saveEmployeeOrder(db,{uid:'eunice',name:'Eunice'},{...input,requestId:`concurrent-request-${i}`},{serverTimestamp:()=>FieldValue.serverTimestamp(),bucket:'test-bucket'})));
  const items=await Promise.all(results.map(result=>db.doc('stock_items/'+result.id).get()));
  const ids=items.flatMap(doc=>doc.data().photos.map(photo=>photo.garmentId));
  if(new Set(ids).size!==12)throw new Error('Garment IDs must be unique');
  for(const item of items)await assertSucceeds(getDoc(doc(admin.firestore(),`stock_items/${item.id}/work_order_revisions/1`)));
 } finally {await deleteAdminApp(app);}
});
test.after(()=>env.cleanup());
