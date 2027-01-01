import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesProductionSearch, productionStatusLabel } from './production-view-utils.js';

test('production search finds names, makers, style and piece IDs without modifying the work order', () => {
    const item = { itemName: 'Demon Bonnet', maker: 'Kim', styleSku: '2ACC013', photos: [{ garmentId: '2ACC013-009', status: 'Sold' }] };
    const original = JSON.stringify(item);
    for (const query of ['', 'bonnet', 'kim', '2acc013', '2acc013-009']) assert.equal(matchesProductionSearch(item, query), true);
    assert.equal(matchesProductionSearch(item, 'Long Wrap'), false);
    assert.equal(JSON.stringify(item), original);
    assert.equal(matchesProductionSearch({itemName:'舊工單'}, '舊工單'), true);
});

test('production labels cover current stages and retain unknown legacy labels', () => {
    assert.equal(productionStatusLabel('Making'), '製作中');
    assert.equal(productionStatusLabel('QC'), '待品檢');
    assert.equal(productionStatusLabel('Sold'), '已售完');
    assert.equal(productionStatusLabel('Legacy'), 'Legacy');
});
