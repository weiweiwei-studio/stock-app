import test from 'node:test';
import assert from 'node:assert/strict';
import {computeHomeSummary} from './home-summary-utils.js';
const photos=item=>item.photos||[];
const now=new Date('2027-01-01T00:30:00+08:00');
test('home month uses Malaysia boundaries, explicit completion dates and separate currencies',()=>{
    const data=[
        {status:'Ready',createdAt:'2026-12-31T16:05:00Z',completedAt:{seconds:Date.parse('2026-12-31T16:10:00Z')/1000},photos:[{status:'Available',locations:['JB Studio']}]},
        {status:'Sold',archivedAt:now,createdAt:'2026-12-20T12:00:00Z',completedAt:'2026-12-31T16:15:00Z',photos:[{status:'Sold',soldAt:'2026-12-31T16:20:00Z',soldPrice:239,soldCurrency:'MYR',locations:['JB Studio']},{status:'Sold',soldAt:'2027-01-10T08:00:00Z',soldPrice:85,soldCurrency:'SGD',locations:['Pop Up']}]},
        {status:'Making',createdAt:now,completedAt:now,photos:[{status:'Available',locations:['JB Studio']}]},
        {status:'Ready',createdAt:now,photos:[{status:'Sold',soldAt:'2026-12-31T15:59:59Z',soldPrice:99},{status:'Sold',soldPrice:999}]}
    ];
    const result=computeHomeSummary(data,photos,now);
    assert.equal(result.month,'2027-01');assert.equal(result.startDate,'2027-01-01');assert.equal(result.endDate,'2027-01-31');
    assert.equal(result.newOrders,3);assert.equal(result.completedPieces,3);
    assert.equal(result.sales.count,2);assert.equal(result.sales.currencies.MYR.total,239);assert.equal(result.sales.currencies.SGD.total,85);
});
test('home tasks exclude archived, sold and production pieces and match inventory filter counts',()=>{
    const data=[
        {status:'QC',photos:[{status:'Available',locations:[]}]},
        {status:'Ready',photos:[{status:'Available',locations:[]},{status:'Available',locations:['PNG Studio']},{status:'Available',locations:['PNG Studio','Online']},{status:'Sold',locations:[]}]},
        {status:'Ready',archivedAt:now,photos:[{status:'Available',locations:[]}]},
        {status:'QC',archived:true,photos:[]}
    ];
    assert.deepEqual(computeHomeSummary(data,photos,now).todos,{qc:1,unallocated:1,notOnline:2});
    assert.equal(computeHomeSummary([],photos,new Date('2028-02-15T12:00:00+08:00')).endDate,'2028-02-29');
});
