import test from 'node:test';
import assert from 'node:assert/strict';
import { collectWorkspacePieces, parseWorkspaceSearch, prepareWorkspacePage } from './workspace-utils.js';

const items = [
    { id: 'a', status: 'Partial Sold', itemName: 'Demon Bonnet', category: 'ACCESSORY', styleSku: '2ACC013', photos: [
        { garmentId: '2ACC013-001', status: 'Sold', locations: ['JB Studio'] },
        { garmentId: '2ACC013-002', status: 'Available', locations: ['PNG Studio', 'Online'] },
        { garmentId: '2ACC013-003', status: 'Available', locations: ['JB Studio'] }
    ] },
    { id: 'b', status: 'Making', itemName: 'Demon Bonnet', category: 'ACCESSORY', styleSku: '2ACC013', photos: [
        { garmentId: '2ACC013-004', status: 'Available', locations: [] }
    ] },
    { id: 'c', status: 'Ready', itemName: 'Long Wrap Skirt', category: 'BOTTOM', styleSku: '2BTM005', photos: [
        { garmentId: '2BTM005-001', status: 'Available', locations: [] }
    ] }
];
const options = { items, query: '', categoryFilter: 'all', styleSkuFilter: 'all', locationFilter: 'all', onlineFilter: 'all', normalizePhotos: item => item.photos, resolveCategory: item => item.category };

test('name and style searches compose with filters while garment lookup remains explicit', () => {
    assert.deepEqual(parseWorkspaceSearch('demon bonnet'), { text: 'demon bonnet', garment: '' });
    assert.deepEqual(parseWorkspaceSearch('2ACC013'), { text: '2ACC013', garment: '' });
    assert.equal(parseWorkspaceSearch('2acc013-003').garment, '2ACC013-003');
    const rows = collectWorkspacePieces({ ...options, query: 'bonnet', locationFilter: 'JB Studio', onlineFilter: 'not-online' });
    assert.deepEqual(rows.map(row => row.photo.garmentId), ['2ACC013-003']);
    // Original index is essential: clicking the one filtered garment must never mutate photo zero.
    assert.equal(rows[0].photoIndex, 2);
    assert.equal(collectWorkspacePieces({ ...options, query: '2ACC013-004', locationFilter: 'Sold', categoryFilter: 'BOTTOM' }).length, 1);
    assert.equal(collectWorkspacePieces({ ...options, query: 'bonnet', categoryFilter: 'BOTTOM' }).length, 0);
});

test('available, sold and unallocated results contain the exact matching pieces without mutations', () => {
    const before = JSON.stringify(items);
    assert.equal(collectWorkspacePieces(options).length, 3);
    assert.equal(collectWorkspacePieces({ ...options, locationFilter: 'Sold' }).length, 1);
    assert.deepEqual(collectWorkspacePieces({ ...options, locationFilter: 'Unallocated' }).map(row => row.item.id), ['c']);
    assert.equal(JSON.stringify(items), before);
});

test('piece pagination limits a large single batch and preserves photo indices across pages', () => {
    const many = [{ ...items[0], photos: Array.from({ length: 55 }, (_, i) => ({ status: 'Available', locations: ['JB Studio'], garmentId: `2ACC013-${i}` })) }];
    const page = prepareWorkspacePage({ ...options, items: many, requestedPage: 2 });
    assert.equal(page.items.length, 24);
    assert.equal(page.totalMatchingPieces, 55);
    assert.equal(page.items[0].photoIndex, 24);
    assert.equal(prepareWorkspacePage({ ...options, items: many, requestedPage: 9 }).currentPage, 3);
});
