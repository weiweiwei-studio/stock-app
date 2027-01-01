import { expect, test } from '@playwright/test';

async function boot(page) {
    const modules = {
        'firebase-app.js': 'export const initializeApp=()=>({});',
        'firebase-auth.js': `export const getAuth=()=>({}); export const signOut=async()=>{}; export const signInWithEmailAndPassword=async()=>{}; export const onAuthStateChanged=(_,callback)=>queueMicrotask(()=>callback({email:'heyweiweiweimy@gmail.com'}));`,
        'firebase-storage.js': 'export const getStorage=()=>({}); export const ref=()=>({}); export const uploadBytes=async()=>{throw Error("Test must not upload")}; export const getDownloadURL=async()=>"";',
        'firebase-firestore.js': `
            export const getFirestore=()=>({}); export const collection=(_, ...path)=>({path:path.join('/')}); export const doc=(_, ...path)=>({path:path.join('/')});
            export const updateDoc=async()=>{throw Error('Test must not write')}; export const runTransaction=async()=>{throw Error('Test must not write')}; export const serverTimestamp=()=>({}); export const arrayUnion=(...values)=>values;
            const settings={locations:['JB Studio','PNG Studio','Online'],makers:['Kim'],skuPrices:{'2ACC013':239},styleSkus:[]};
            export const getDoc=async()=>({exists:()=>true,data:()=>settings});
            export const onSnapshot=(target,callback)=>{queueMicrotask(()=>{
                if(target.path==='settings/config') callback({exists:()=>true,data:()=>settings});
                else callback({docChanges:()=>[{type:'added',doc:{id:'batch-a',data:()=>({status:'Partial Sold',itemName:'Demon Bonnet',styleSku:'2ACC013',category:'ACCESSORY',month:'Jan',maker:'Kim',price:239,quantity:3,_version:1,photos:[
                    {status:'Sold',garmentId:'2ACC013-001',locations:['JB Studio'],soldPrice:139},
                    {status:'Available',garmentId:'2ACC013-002',locations:['PNG Studio','Online']},
                    {status:'Available',garmentId:'2ACC013-003',locations:['JB Studio']}
                ]})}}]});
            });return ()=>{}};
        `
    };
    await page.route(/^https:\/\//, async route => {
        const url = route.request().url();
        const key = Object.keys(modules).find(key => url.endsWith('/' + key));
        if (key) return route.fulfill({ contentType: 'text/javascript', body: modules[key] });
        if (url.includes('chart.umd.min.js')) return route.fulfill({ contentType:'text/javascript', body:'window.Chart=class {constructor(_,config){this.data=config.data}update(){}resize(){}};' });
        if (url.includes('lucide.min.js')) return route.fulfill({ contentType:'text/javascript', body:'window.lucide={createIcons(){}};' });
        if (url.includes('html2pdf')) return route.fulfill({ contentType:'text/javascript', body:'window.html2pdf=()=>({set(){return this},from(node){window.testPdfText=node.textContent;return this},save(){return Promise.resolve()}});' });
        return route.abort();
    });
    await page.goto('/index.html');
    await expect(page.locator('#auth-screen')).toBeHidden();
    await expect(page.locator('#kpi-available')).toHaveText('2');
}

for (const width of [390, 1280]) {
    test(`full application boots and PDF agrees with inventory at ${width}px`, async ({ page }) => {
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.setViewportSize({width,height:900});
        await boot(page);
        await page.evaluate(() => window.switchView('allocation'));
        await expect(page.locator('.workspace-piece')).toHaveCount(2);
        expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
        await page.locator('#allocation-garment-search').fill('Bonnet');
        await expect(page.locator('#alloc-summary-text')).toHaveText('符合條件的未售商品：2 件');
        await page.locator('#btn-export-pdf').click();
        await expect.poll(() => page.evaluate(() => window.testPdfText)).toContain('2ACC013-003');
        expect(await page.evaluate(() => window.testPdfText)).not.toContain('2ACC013-001');
        await page.getByRole('button',{name:'按工單',exact:true}).click();
        await expect(page.locator('#allocation-table-body .dispatch-card')).toHaveCount(2);
        await page.locator('#allocation-garment-search').fill('2ACC013-001');
        await expect(page.locator('#allocation-table-body .dispatch-card')).toHaveCount(1);
        await page.getByRole('button',{name:'單件卡片',exact:true}).click();
        await expect(page.locator('.workspace-sold-tag')).toBeVisible();
        await page.locator('#btn-export-pdf').click();
        await expect.poll(() => page.evaluate(() => window.testPdfText)).toContain('2ACC013-001');
        expect(await page.evaluate(() => window.testPdfText)).not.toContain('2ACC013-003');
        await page.evaluate(() => window.applyInventoryPreset('available'));
        await page.getByRole('button',{name:'查看 2ACC013-003 詳情',exact:true}).click();
        await expect(page.locator('#detail-title')).toHaveText('Demon Bonnet');
        await expect(page.locator('#detail-sku')).toContainText('2ACC013-003');
        await page.getByRole('button',{name:'關閉商品詳情',exact:true}).click();
        await expect(page.locator('#detail-modal')).toBeHidden();
        await expect(page.locator('.workspace-piece')).toHaveCount(2);
        await page.evaluate(() => window.switchView('settings'));
        await page.locator('#catalog-search').fill('2ACC013');
        await expect(page.locator('#sku-price-2ACC013')).toHaveValue('239');
        expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
        await page.evaluate(() => window.switchView('production'));
        await expect(page.locator('#production-result-count')).toContainText('共 1 張工單');
        await page.getByRole('button', { name: '待品檢', exact: true }).click();
        await expect(page.locator('#production-result-count')).toContainText('共 0 張工單');
        await page.getByRole('button', { name: '清除篩選', exact: true }).click();
        await page.locator('#production-search').fill('2ACC013-003');
        await expect(page.locator('#production-result-count')).toContainText('共 1 張工單');
        await page.evaluate(() => window.switchView('dashboard'));
        await page.getByRole('button', { name: '待品檢工單 →', exact: true }).click();
        await expect(page.locator('#production-search')).toHaveValue('');
        await expect(page.locator('#prod-filter-status')).toHaveValue('QC');
        await expect(page.locator('#production-result-count')).toContainText('共 0 張工單');
        await page.getByRole('button', { name: '清除篩選', exact: true }).click();
        await expect(page.locator(width === 390 ? '#production-mobile-list' : '.production-desktop-table')).toBeVisible();
        await page.getByRole('button', { name: '編輯 Demon Bonnet 工單', exact: true }).click();
        await expect(page.locator('#edit-itemName')).toHaveValue('Demon Bonnet');
        await expect(page.locator('#edit-styleSku')).toBeDisabled();
        await page.locator('#edit-modal').getByRole('button', { name: '取消', exact: true }).click();
        await page.getByRole('button', { name: '新增工單', exact: false }).click();
        const modal = page.locator('#add-modal');
        await modal.getByLabel('類別', {exact:true}).selectOption('ACCESSORY');
        await modal.getByLabel('Style SKU / 商品', {exact:true}).selectOption('2ACC013');
        await expect(modal.getByLabel('主定價（RM）', {exact:true})).toHaveValue('239');
        await modal.getByLabel('初始狀態', {exact:true}).selectOption('Making');
        expect(await modal.getByLabel('開始製作日', {exact:true}).inputValue()).not.toBe('');
        expect(await page.evaluate(() => { const p=document.querySelector('#add-modal > div'); return p.scrollWidth > p.clientWidth; })).toBe(false);
        page.once('dialog', dialog => dialog.accept());
        await modal.getByRole('button', { name: '取消', exact:true }).click();
        await expect(modal).toBeHidden();
        expect(errors).toEqual([]);
    });
}

