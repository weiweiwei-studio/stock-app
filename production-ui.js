import { productionStatusLabel } from './production-view-utils.js';

export function installProductionUI({ escapeHtml: esc, inlineString: arg, safeImageUrl, normalizePhotos, malaysiaDate, getItems }) {
    const byId = id => document.getElementById(id);
    let returnFocus = null;
    window.closeProductionPieces = () => {
        byId('production-pieces-modal').classList.add('hidden');
        returnFocus?.focus();
    };
    window.openProductionPieces = id => {
        const item = getItems().find(item => item.id === id);
        if (!item) return;
        returnFocus = document.activeElement;
        byId('production-pieces-title').textContent = `${item.itemName || item.styleSku || '商品'} · 單件與位置`;
        byId('production-pieces-list').innerHTML = normalizePhotos(item).map((photo, index) => {
            const image = safeImageUrl(photo.thumbnailUrl) || safeImageUrl(photo.url);
            const identity = photo.garmentId || `${item.styleSku || '未編號'} · 第 ${index + 1} 件`;
            const physical = photo.locations.filter(location => location.toUpperCase() !== 'ONLINE');
            const amount = photo.specificPrice ?? item.price;
            return `<article class="production-piece-detail">${image ? `<img src="${esc(image)}" alt="${esc(identity)}" loading="lazy">` : '<div class="production-piece-no-image">尚無照片</div>'}<h3>${esc(identity)}</h3><p>實體位置：${esc(physical.join(' · ') || '未設定')}</p><p>Online：${photo.locations.some(location => location.toUpperCase() === 'ONLINE') ? '已標記上架' : '未標記上架'}</p><p>${photo.status === 'Sold' ? '已售出' : '未售出'} · ${amount !== null && amount !== undefined && amount !== '' ? `RM ${esc(Number(amount).toFixed(2))}` : '未定價'}</p></article>`;
        }).join('') || '<p>尚無單件資料。</p>';
        byId('production-pieces-modal').classList.remove('hidden');
        byId('production-pieces-close').focus();
    };
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !byId('production-pieces-modal').classList.contains('hidden')) window.closeProductionPieces();
    });
    const openNewOrder = window.openModal;
    window.openModal = () => {
        const month = byId('form-month-input');
        if (!month.value.trim()) month.value = new Date().toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' });
        openNewOrder();
    };
    window.setProductionStatusFilter = status => {
        byId('prod-filter-status').value = status;
        window.resetProductionPage();
    };
    window.clearProductionFilters = () => {
        byId('production-search').value = '';
        ['prod-filter-maker', 'prod-filter-status', 'prod-filter-category', 'prod-filter-style-sku'].forEach(id => { byId(id).value = 'all'; });
        window.handleCategoryFilterChange('prod');
        window.resetProductionPage();
    };
    window.renderProductionCards = (items, page) => {
        byId('production-result-count').textContent = `共 ${page.totalItems} 張工單 · 第 ${page.currentPage} / ${page.totalPages} 頁`;
        document.querySelectorAll('[data-production-status]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.productionStatus === byId('prod-filter-status').value)));
        byId('production-mobile-list').innerHTML = items.length ? items.map(item => {
            const photos = normalizePhotos(item);
            const first = photos.find(photo => safeImageUrl(photo.thumbnailUrl) || safeImageUrl(photo.url));
            const image = first ? safeImageUrl(first.thumbnailUrl) || safeImageUrl(first.url) : '';
            const status = ['Pending', 'To Make', 'Making', 'QC', 'Ready'].includes(item.status) ? item.status.replace(' ', '-').toLowerCase() : 'other';
            const price = item.price !== undefined && item.price !== null && item.price !== '' ? `RM ${Number(item.price).toFixed(2)}` : '未定價';
            return `<article class="production-work-card"><div class="production-work-card-main"><button type="button" class="production-work-image" aria-label="查看 ${esc(item.itemName || item.styleSku || '商品')} 單件與位置" onclick="window.openProductionPieces(${arg(item.id)})">${image ? `<img src="${esc(image)}" alt="${esc(item.itemName || '工單照片')}" loading="lazy" width="72" height="90">` : '<span>無照片</span>'}</button><div class="production-work-info"><span class="production-work-status production-work-status-${status}">${esc(productionStatusLabel(item.status))}</span><h3>${esc(item.itemName || item.styleSku || '未命名商品')}</h3><button type="button" class="production-sku-link" onclick="window.openProductionPieces(${arg(item.id)})">${esc(item.styleSku || '尚未編號')} · 查看位置</button><p>${esc(item.color || '—')} · ${esc(item.size || '—')}</p></div></div><dl><div><dt>數量</dt><dd>${esc(item.quantity ?? photos.length)} 件</dd></div><div><dt>製作人</dt><dd>${esc(item.maker || '未指派')}</dd></div><div><dt>工單月份</dt><dd>${esc(item.month || '未設定')}</dd></div><div><dt>開始製作</dt><dd>${item.makingAt ? esc(malaysiaDate(item.makingAt)) : '未排日期'}</dd></div></dl><p class="production-order-attribution">${esc(window.workOrderAttributionText?.(item) || '建立／修改人：舊資料未記錄')}</p><div class="production-work-footer"><strong>${esc(price)}</strong><button type="button" ${window.canManageInventory?.() === false && !item.employeeEditable ? 'disabled title="此工單需由管理員修改"' : ''} aria-label="編輯 ${esc(item.itemName || item.styleSku || '商品')} 工單" onclick="window.openEditModal(${arg(item.id)})">編輯工單</button></div></article>`;
        }).join('') : '<div class="workspace-empty"><h3>沒有符合條件的工單</h3><p>可修改搜尋或清除篩選。</p><button type="button" onclick="window.clearProductionFilters()">清除全部篩選</button></div>';
    };
}
