import { expect, test } from '@playwright/test';

async function boot(page, employeeName = null) {
    const modules = {
        'firebase-app.js': 'export const initializeApp=()=>({});',
        'firebase-auth.js': `export const getAuth=()=>({}); export const signOut=async()=>{}; export const signInWithEmailAndPassword=async()=>{}; export const sendPasswordResetEmail=async()=>{}; export const onAuthStateChanged=(_,callback)=>queueMicrotask(()=>callback({email:${JSON.stringify(employeeName ? 'staff@example.test' : 'heyweiweiweimy@gmail.com')},uid:'test-user'}));`,
        'firebase-functions.js': `export const getFunctions=()=>({});export const httpsCallable=(_,name)=>async data=>{if(name==='studioCalendar') {
            window.calendarCalls||=[];window.calendarCalls.push(data);
            if(data.action==='status')return {data:{configured:window.calendarConfigured!==false,connected:window.calendarConfigured!==false,calendars:[{id:'work',summary:'Studio'},{id:'leave',summary:'Leave'},{id:'holiday',summary:'Holidays in Malaysia'}]}};
            if(data.action==='events') {
                if(window.calendarFail)throw Error('Google 暫時無法連線');
                const events=[{id:'popup',source:'google',title:'Studio Popup',start:'2027-01-30',last:'2027-02-02',allDay:true,time:'',calendarName:'Studio',location:'KL',link:'https://calendar.google.com/calendar/event?eid=test'},{id:'meeting-1',source:'google',title:'Team meeting',start:'2027-01-15',last:'2027-01-15',time:'14:00',allDay:false,calendarName:'Studio'},{id:'meeting-2',source:'google',title:'Team meeting',start:'2027-01-22',last:'2027-01-22',time:'14:00',allDay:false,calendarName:'Studio'},{id:'leave',source:'google',title:'Leave day',start:'2027-01-15',last:'2027-01-15',time:'',allDay:true,calendarName:'Leave'}];
                return {data:{month:data.month,events:events.filter(event=>event.start.slice(0,7)<=data.month && event.last.slice(0,7)>=data.month),calendars:[{id:'work',summary:'Studio'},{id:'leave',summary:'Leave'},{id:'holiday',summary:'Holidays in Malaysia'}],fetchedAt:Date.now()}};
            }
            return {data:{}};
        }if(name==='employeeWorkspace')return {data:${JSON.stringify({settings:{makers:['Eunice','Lijin','Kim'],locations:['JB Studio','PNG Studio','Online'],skuPrices:{'2ACC013':239},styleSkus:[{sku:'2ACC013',name:'Demon Bonnet',category:'ACCESSORY'}]},items:[{id:'employee-order',itemName:'Demon Bonnet',styleSku:'2ACC013',category:'ACCESSORY',status:'Ready',maker:'Lijin',month:'Jan 2027',quantity:1,price:'239',_version:1,employeeEditable:true,createdBy:{uid:'other',name:'Lijin'},updatedBy:{uid:'other',name:'Lijin'},photos:[{garmentId:'2ACC013-004',url:'',thumbnailUrl:'',status:'Available',locations:['PNG Studio']}]}],cursor:null})}};window.employeeSaves||=[];window.employeeSaves.push(data);return {data:{id:'employee-order'}};};`,
        'firebase-storage.js': 'export const getStorage=()=>({}); export const ref=()=>({}); export const uploadBytes=async()=>{throw Error("Test must not upload")}; export const getDownloadURL=async()=>"";',
        'firebase-firestore.js': `
            export const getFirestore=()=>({}); export const collection=(_, ...path)=>({path:path.join('/')}); export const doc=(_, ...path)=>({path:path.join('/')});
            export const updateDoc=async()=>{throw Error('Test must not write')}; export const runTransaction=async()=>{throw Error('Test must not write')}; export const serverTimestamp=()=>({}); export const arrayUnion=(...values)=>values;
            const settings={locations:['JB Studio','PNG Studio','Online'],makers:['Kim'],skuPrices:{'2ACC013':239},styleSkus:[]};
            export const getDoc=async target=>({exists:()=>true,data:()=>target.path?.startsWith('staff_accounts/')?${JSON.stringify({name:employeeName,enabled:true})}:settings});
            export const onSnapshot=(target,callback)=>{if(target.path==='settings/config')window.emitSettings=patch=>{Object.assign(settings,patch);callback({exists:()=>true,data:()=>settings})};queueMicrotask(()=>{
                if(target.path==='settings/config') callback({exists:()=>true,data:()=>settings});
                else callback({docChanges:()=>[{type:'added',doc:{id:'batch-a',data:()=>({status:'Partial Sold',itemName:'Demon Bonnet',styleSku:'2ACC013',category:'ACCESSORY',month:'Jan',maker:'Kim',price:239,quantity:3,_version:1,makingAt:'2027-01-01',createdAt:'2026-12-31T16:05:00Z',completedAt:'2027-01-03T16:00:00Z',photos:[
                    {status:'Sold',garmentId:'2ACC013-001',locations:['JB Studio'],soldPrice:139,soldAt:'2027-01-02T04:00:00Z'},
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
    if (employeeName) await expect(page.locator('#production-result-count')).toContainText('共 1 張工單');
    else await expect(page.locator('#kpi-available')).toHaveText('2');
}

for (const width of [390, 1280]) {
    test(`full application boots and PDF agrees with inventory at ${width}px`, async ({ page }) => {
        test.setTimeout(60000);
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
        await page.locator(width === 390 ? '.production-work-info .production-sku-link' : '#production-table-body .production-sku-link').click();
        await expect(page.locator('#production-pieces-list article')).toHaveCount(3);
        await expect(page.locator('#production-pieces-list')).toContainText('2ACC013-002');
        await expect(page.locator('#production-pieces-list')).toContainText('PNG Studio');
        await expect(page.locator('#production-pieces-list')).toContainText('RM 239.00');
        await page.getByRole('button', {name:'關閉單件與位置',exact:true}).click();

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


for (const [name, width] of [['Eunice',390],['Lijin',1280]]) {
    test(`employee ${name} can manage another maker order and view read-only inventory at ${width}px`, async ({page}) => {
        test.setTimeout(60000);
        const errors=[]; page.on('pageerror',error=>errors.push(error.message));
        await page.setViewportSize({width,height:900});
        await boot(page,name);
        await expect(page.locator('#nav-settings')).toBeHidden();
        await expect(page.locator('#nav-dashboard')).toBeHidden();
        await expect(page.locator('#mobile-nav-dashboard')).toBeHidden();
        await page.evaluate(()=>window.switchView('settings'));
        await expect(page.locator('#view-settings')).toBeHidden();
        await page.getByRole('button',{name:'編輯 Demon Bonnet 工單',exact:true}).click();
        await expect(page.locator('#edit-order-attribution')).toContainText('Lijin');
        await expect(page.locator('#edit-price')).toBeDisabled();
        await expect(page.locator('#edit-itemName')).toBeDisabled();
        await expect(page.locator('#edit-originStudio')).toBeDisabled();
        await expect(page.locator('#edit-quantity')).toBeDisabled();
        await expect(page.locator('#edit-status option[value="Making"]')).toBeDisabled();
        await expect(page.getByRole('button',{name:'封存工單',exact:false})).toBeHidden();
        await page.locator('#edit-maker').selectOption(name==='Eunice'?'Lijin':'Eunice');
        await page.locator('#edit-status').selectOption('Ready');
        await page.locator('#edit-completedDate').fill('2027-01-01');
        await page.locator('#btn-edit-save').click();
        await expect(page.locator('#edit-modal')).toBeHidden();
        const saved=await page.evaluate(()=>window.employeeSaves[0]);
        expect(saved.status).toBe('Ready');expect(saved.expectedVersion).toBe(1);expect(saved.price).toBeUndefined();expect(saved.createdBy).toBeUndefined();
        await page.getByRole('button',{name:'新增工單',exact:false}).click();
        await page.locator('#new-item-category').selectOption('ACCESSORY');
        await page.locator('#new-item-styleSku').selectOption('2ACC013');
        await expect(page.locator('#new-item-price')).toBeDisabled();
        await page.locator('#new-item-maker').selectOption(name==='Eunice'?'Lijin':'Eunice');
        await page.locator('#btn-submit').click();
        await expect(page.locator('#add-modal')).toBeHidden();
        expect(await page.evaluate(()=>window.employeeSaves.length)).toBe(2);
        await page.evaluate(()=>window.switchView('allocation'));
        await expect(page.locator('.workspace-piece')).toHaveCount(1);
        await expect(page.locator('.workspace-piece select')).toHaveCount(0);
        await expect(page.locator('.workspace-sale-button')).toHaveCount(0);
        await page.getByRole('button',{name:'查看商品與位置',exact:true}).click();
        await expect(page.locator('#production-pieces-list')).toContainText('2ACC013-004');
        await expect(page.locator('#production-pieces-list')).toContainText('PNG Studio');
        expect(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBe(false);
        expect(errors).toEqual([]);
    });
}

for (const width of [390,1280]) {
    test(`home summary and ordered task links agree with their detail views at ${width}px`,async({page})=>{
        await page.clock.setFixedTime(new Date('2027-01-15T12:00:00+08:00'));
        await page.setViewportSize({width,height:900});
        await boot(page);
        await expect(page.locator('#home-summary-month')).toHaveText('2027 年 01 月 · 本月摘要');
        await expect(page.locator('#home-monthly-new-orders')).toHaveText('1');
        await expect(page.locator('#home-monthly-completed')).toHaveText('3');
        await expect(page.locator('#home-monthly-sold')).toHaveText('1');
        await expect(page.locator('#home-monthly-revenue')).toHaveText('RM 139.00');
        await expect(page.locator('#home-todo-not-online')).toHaveText('1 件');
        expect(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBe(false);
        await page.locator('#home-monthly-sales-button').click();
        await expect(page.locator('#popup-report-start-date')).toHaveValue('2027-01-01');
        await expect(page.locator('#popup-report-end-date')).toHaveValue('2027-01-31');
        await expect(page.locator('#popup-report-count')).toHaveText('1');
        await expect(page.locator('#popup-report-total')).toHaveText('RM 139.00');
        await page.evaluate(()=>window.closePopupSalesReport());
        await page.getByRole('button',{name:'待上架商品 →',exact:true}).click();
        await expect(page.locator('.workspace-piece')).toHaveCount(1);
        await expect(page.locator('.workspace-piece')).toContainText('2ACC013-003');
        await page.clock.setFixedTime(new Date('2027-02-01T00:01:00+08:00'));
        await page.evaluate(()=>window.switchView('dashboard'));
        await expect(page.locator('#home-summary-month')).toHaveText('2027 年 02 月 · 本月摘要');
        await expect(page.locator('#home-monthly-sold')).toHaveText('0');
        await page.locator('#home-monthly-sales-button').click();
        await expect(page.locator('#popup-report-start-date')).toHaveValue('2027-02-01');
        await expect(page.locator('#popup-report-end-date')).toHaveValue('2027-02-28');
        await expect(page.locator('#popup-report-count')).toHaveText('0');
    });
}

test('home month refreshes while idle and when returning to the tab', async ({page}) => {
    await page.clock.install({time:new Date('2027-01-31T23:59:30+08:00')});
    await boot(page);
    await expect(page.locator('#home-summary-month')).toHaveText('2027 年 01 月 · 本月摘要');
    await page.clock.fastForward(61000);
    await expect(page.locator('#home-summary-month')).toHaveText('2027 年 02 月 · 本月摘要');
    await expect(page.locator('#home-monthly-new-orders')).toHaveText('0');
    await expect(page.locator('#home-monthly-completed')).toHaveText('0');
    await expect(page.locator('#home-monthly-sold')).toHaveText('0');
    await page.clock.setFixedTime(new Date('2027-03-01T00:01:00+08:00'));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.locator('#home-summary-month')).toHaveText('2027 年 03 月 · 本月摘要');
    await page.locator('#home-monthly-sales-button').click();
    await expect(page.locator('#popup-report-start-date')).toHaveValue('2027-03-01');
    await expect(page.locator('#popup-report-end-date')).toHaveValue('2027-03-31');
});

for (const width of [390, 768, 1280]) {
    test(`settings workspace keeps catalog editing and navigation usable at ${width}px`, async ({page}) => {
        await page.setViewportSize({width,height:900});
        await boot(page);
        const prefix = width < 1024 ? '#mobile-nav-' : '#nav-';
        await page.locator(prefix+'settings').click();
        await expect(page.locator(prefix+'settings')).toHaveAttribute('aria-current','page');
        await expect(page.getByRole('heading',{name:'工作室設定',exact:true})).toBeVisible();
        await page.locator('#catalog-search').fill('2ACC013');
        const price = page.locator('#sku-price-2ACC013');
        await price.fill('249');
        await page.evaluate(() => window.renderCatalogWorkspace());
        await expect(price).toHaveValue('249');
        await page.locator('#catalog-search').fill('no-matching-product');
        await expect(page.locator('#catalog-empty')).toBeVisible();
        await page.locator('#catalog-search').fill('');
        await page.locator('.settings-add-product > summary').click();
        await expect(page.locator('#settings-catalog').getByLabel('Style SKU',{exact:true})).toBeVisible();
        await page.getByRole('link',{name:'製作人與地點',exact:true}).click();
        await expect(page.getByLabel('新增製作人名稱',{exact:true})).toBeInViewport();
        await expect(page.locator('#settings-locations-list .settings-fixed-tag')).toHaveCount(3);
        await expect(page.locator('#settings-locations-list button')).toHaveCount(0);
        await page.getByRole('link',{name:'備份與維護',exact:true}).click();
        await expect(page.locator('#system-backup-button')).toBeInViewport();
        await expect(page.locator('#data-maintenance-panel')).not.toHaveAttribute('open','');
        expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
        await page.locator(prefix+'allocation').click();
        await expect(page.locator(prefix+'allocation')).toHaveAttribute('aria-current','page');
        await expect(page.locator('.workspace-piece')).toHaveCount(2);
    });
}

 test('popup draft survives live updates and resumes syncing after its values are saved',async({page})=>{
    await boot(page);
    await page.evaluate(()=>window.switchView('settings'));
    const name=page.locator('#popup-event-name');
    const location=page.locator('#popup-event-location');
    const start=page.locator('#popup-event-start');
    const end=page.locator('#popup-event-end');
    await name.fill('Draft event');await location.fill('Draft location');
    await start.fill('2027-03-01');await end.fill('2027-03-03');
    const longName='Stockist'.repeat(20);
    await page.evaluate(longName=>window.emitSettings({makers:[longName],locations:['JB Studio','PNG Studio','Online',longName]}),longName);
    await expect(page.locator('#settings-makers-list')).toContainText(longName);
    await expect(name).toHaveValue('Draft event');await expect(location).toHaveValue('Draft location');
    await expect(start).toHaveValue('2027-03-01');await expect(end).toHaveValue('2027-03-03');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBe(false);
    await page.evaluate(()=>window.emitSettings({popupEvent:{name:'Draft event',location:'Draft location',startDate:'2027-03-01',endDate:'2027-03-03'}}));
    await expect(page.locator('.settings-popup-form')).not.toHaveAttribute('data-dirty','true');
    await page.evaluate(()=>window.emitSettings({popupEvent:{name:'Next event',location:'Next location',startDate:'2027-04-01',endDate:'2027-04-03'}}));
    await expect(name).toHaveValue('Next event');await expect(location).toHaveValue('Next location');
    await expect(start).toHaveValue('2027-04-01');await expect(end).toHaveValue('2027-04-03');
 });

 test('navigation stays available on both sides of its responsive breakpoints',async({page})=>{
    await boot(page);
    for(const width of [320,640,700,701,1023,1024]) {
        await page.setViewportSize({width,height:900});
        const prefix=width<1024?'#mobile-nav-':'#nav-';
        await page.locator(prefix+'settings').click();
        await expect(page.locator(prefix+'settings')).toHaveAttribute('aria-current','page');
        await expect(page.locator(width<1024?'#nav-settings':'#mobile-nav-settings')).toBeHidden();
        expect(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBe(false);
        await page.locator(prefix+'production').click();
        await expect(page.locator(prefix+'production')).toHaveAttribute('aria-current','page');
    }
 });

for(const width of [390,1280]) {
 test(`studio month combines events and orders with a complete daily list at ${width}px`,async({page})=>{
    await page.clock.setFixedTime(new Date('2027-01-15T12:00:00+08:00'));
    await page.setViewportSize({width,height:900});await boot(page);
    await expect(page.locator('#studio-calendar-status')).toContainText('活動已更新');
    await expect(page.locator('#studio-calendar-month')).toHaveText('2027 年 01 月');
    await expect(page.locator('#studio-calendar-day-list')).toContainText('Team meeting');
    await expect(page.locator('#studio-calendar-day-list')).toContainText('Leave day');
    await page.locator('#studio-calendar-filter').selectOption('work');
    await expect(page.locator('#studio-calendar-day-list')).not.toContainText('Team meeting');
    await page.evaluate(()=>window.selectStudioDay('2027-01-01'));
    await expect(page.locator('#studio-calendar-day-list')).toContainText('Demon Bonnet');
    await page.locator('#studio-calendar-maker').selectOption('Kim');
    await page.locator('#studio-calendar-filter').selectOption('all');
    await page.getByRole('button',{name:'行事曆下個月',exact:true}).click();
    await expect(page.locator('#studio-calendar-month')).toHaveText('2027 年 02 月');
    await expect(page.locator('#studio-calendar-status')).toContainText('活動已更新');
    await expect(page.locator('#studio-calendar-day-list')).toContainText('Studio Popup');
    await expect(page.locator('.planner-span').first()).toHaveText('Studio Popup');
    await page.getByRole('button',{name:'今天',exact:true}).click();
    await expect(page.locator('#studio-calendar-month')).toHaveText('2027 年 01 月');
    await expect(page.locator('#studio-calendar-status')).toContainText('活動已更新');
    await page.evaluate(()=>{window.calendarFail=true;});
    await page.locator('#studio-calendar-refresh').click();
    await expect(page.locator('#studio-calendar-status')).toContainText('Google 暫時無法連線');
    await expect(page.locator('#studio-calendar-day-list')).not.toContainText('Team meeting');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBe(false);
 });
}

test('work calendar remains usable when Google setup is not configured',async({page})=>{
    await page.addInitScript(()=>{window.calendarConfigured=false;});
    await page.clock.setFixedTime(new Date('2027-01-15T12:00:00+08:00'));
    await boot(page);
    await expect(page.locator('#studio-calendar-status')).toContainText('尚未完成設定');
    await page.locator('.planner-connection > summary').click();
    await expect(page.locator('#studio-calendar-connect')).toBeDisabled();
    await page.evaluate(()=>window.selectStudioDay('2027-01-01'));
    await expect(page.locator('#studio-calendar-day-list')).toContainText('Demon Bonnet');
    expect(await page.evaluate(()=>window.calendarCalls.some(call=>call.action==='events'))).toBe(false);
});
