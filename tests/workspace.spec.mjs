import { expect, test } from '@playwright/test';

async function fixture(page) {
    await page.route(/^https:\/\//, route => route.abort());
    await page.goto('/index.html');
    await page.evaluate(async () => {
        const { installWorkspaceUI } = await import('/workspace-ui.js');
        const { escapeHtml, inlineString, safeImageUrl } = await import('/security-utils.js');
        document.getElementById('auth-screen').classList.add('hidden');
        document.body.classList.remove('auth-pending');
        document.getElementById('view-dashboard').classList.add('hidden');
        document.getElementById('view-allocation').classList.remove('hidden');
        document.getElementById('alloc-filter-location').innerHTML = '<option value="all">全部可售</option><option>JB Studio</option><option>PNG Studio</option><option value="Sold">已售出</option><option value="Unallocated">無地點</option>';
        const item = { id: 'batch-a', status: 'Partial Sold', itemName: 'Demon Bonnet', styleSku: '2ACC013', category: 'ACCESSORY', size: 'F', price: 239, photos: [
            { status: 'Sold', locations: ['JB Studio'], garmentId: '2ACC013-001', soldPrice: 139 },
            { status: 'Available', locations: ['PNG Studio', 'Online'], garmentId: '2ACC013-002' },
            { status: 'Available', locations: ['JB Studio'], garmentId: '2ACC013-003' }
        ] };
        const settings = { locations: ['JB Studio', 'PNG Studio', 'Online'], skuPrices: { '2ACC013': 239 } };
        let pageNumber = 1;
        window.workspaceCalls = [];
        window.quickStartSold = (_, id, index) => window.workspaceCalls.push(['sold', id, index]);
        window.quickDispatch = (_, id, index, value) => window.workspaceCalls.push(['dispatch', id, index, value]);
        window.openDetailModal = (id, index) => { window.workspaceCalls.push(['detail', id, index]); document.getElementById('detail-modal').classList.remove('hidden'); };
        window.closeDetailModal = () => { if (window.confirmWorkspaceClose('detail-modal')) document.getElementById('detail-modal').classList.add('hidden'); };
        window.renderAllocationBatches = () => { document.getElementById('allocation-table-body').innerHTML = '<tr><td>按工單檢視</td></tr>'; };
        window.handleCategoryFilterChange = () => {};
        window.resetAllocationPage = () => { pageNumber = 1; window.renderAllocationList(); };
        window.handleGarmentSearchInput = () => { pageNumber = 1; window.renderAllocationList(); };
        window.clearGarmentSearch = () => { document.getElementById('allocation-garment-search').value = ''; window.renderAllocationList(); };
        installWorkspaceUI({ getItems: () => [item], getSettings: () => settings, normalizePhotos: item => item.photos,
            getCatalogContext: () => ({ catalog: [{ sku: '2ACC013', name: 'Demon Bonnet', category: 'ACCESSORY' }], resolveCategory: item => item.category }),
            getPage: () => pageNumber, setPage: value => { pageNumber = value; },
            updatePaginationControls: (_, page, total, count) => { document.getElementById('allocation-page-info').textContent = `${page}/${total} · ${count}`; },
            escapeHtml, inlineString, safeImageUrl, formatSoldMoney: (v, c) => `${c} ${v}` });
        window.renderAllocationList();
    });
}

for (const width of [390, 1280]) {
    test(`inventory workspace actions and filters at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await fixture(page);
        await expect(page.locator('.workspace-piece')).toHaveCount(2);
        if (width === 390) {
            await expect(page.locator('#inventory-advanced-filters')).not.toHaveAttribute('open');
            await page.locator('#inventory-advanced-filters > summary').click();
            expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
            await page.locator('#inventory-advanced-filters > summary').click();
        }
        await page.getByRole('button', { name: '未上架 Online', exact: true }).click();
        await expect(page.locator('.workspace-piece')).toHaveCount(1);
        await expect(page.locator('.workspace-piece-id').first()).toHaveText('2ACC013-003');
        await page.locator('.workspace-sale-button').click();
        expect(await page.evaluate(() => window.workspaceCalls.at(-1))).toEqual(['sold', 'batch-a', 2]);
        await page.locator('.workspace-piece select').first().selectOption('PNG Studio');
        expect(await page.evaluate(() => window.workspaceCalls.at(-1))).toEqual(['dispatch', 'batch-a', 2, 'PNG Studio']);
        await page.locator('#allocation-garment-search').fill('bonnet');
        await expect(page.locator('.workspace-piece')).toHaveCount(1);
        await page.locator('#allocation-garment-search').fill('2ACC013-001');
        await expect(page.locator('.workspace-piece')).toHaveCount(1);
        await expect(page.locator('.workspace-sold-tag')).toBeVisible();
        await expect(page.locator('#inventory-filter-chips')).toContainText('暫停套用');
        await page.getByRole('button', { name: '按工單', exact: true }).click();
        await expect(page.locator('#inventory-batch-table')).toBeVisible();
        await expect(page.locator('#inventory-piece-grid')).toBeHidden();
        await page.getByRole('button', { name: '單件卡片', exact: true }).click();
        await expect(page.locator('#allocation-garment-search')).toHaveValue('2ACC013-001');
        expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
    });
}

test('catalog search retains dirty price drafts and details warn before closing', async ({ page }) => {
    await fixture(page);
    await page.evaluate(() => {
        document.getElementById('view-allocation').classList.add('hidden');
        document.getElementById('view-settings').classList.remove('hidden');
        window.renderCatalogWorkspace();
    });
    const price = page.locator('#sku-price-2ACC013');
    await price.fill('249');
    await page.evaluate(() => window.renderCatalogWorkspace());
    await expect(price).toHaveValue('249');
    await page.locator('#catalog-search').fill('no match');
    await expect(page.locator('#catalog-empty')).toBeVisible();
    await page.locator('#catalog-search').fill('bonnet');
    await expect(price).toHaveValue('249');
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
    await page.evaluate(() => window.openDetailModal('batch-a', 2));
    await page.locator('#detail-notes').fill('unsaved');
    page.once('dialog', dialog => dialog.dismiss());
    await page.getByRole('button', { name: '關閉商品詳情', exact: true }).click();
    await expect(page.locator('#detail-modal')).toBeVisible();
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: '關閉商品詳情', exact: true }).click();
    await expect(page.locator('#detail-modal')).toBeHidden();
});
