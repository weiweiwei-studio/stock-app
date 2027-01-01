import { productionStatusLabel } from './production-view-utils.js';

export function installProductionUI({ escapeHtml: esc, inlineString: arg, safeImageUrl, normalizePhotos, malaysiaDate }) {
    const byId = id => document.getElementById(id);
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
            return `<article class="production-work-card"><div class="production-work-card-main"><div class="production-work-image">${image ? `<img src="${esc(image)}" alt="${esc(item.itemName || '工單照片')}" loading="lazy" width="72" height="90">` : '<span>無照片</span>'}</div><div class="production-work-info"><span class="production-work-status production-work-status-${status}">${esc(productionStatusLabel(item.status))}</span><h3>${esc(item.itemName || item.styleSku || '未命名商品')}</h3><p class="workspace-piece-id">${esc(item.styleSku || '尚未編號')}</p><p>${esc(item.color || '—')} · ${esc(item.size || '—')}</p></div></div><dl><div><dt>數量</dt><dd>${esc(item.quantity ?? photos.length)} 件</dd></div><div><dt>製作人</dt><dd>${esc(item.maker || '未指派')}</dd></div><div><dt>工單月份</dt><dd>${esc(item.month || '未設定')}</dd></div><div><dt>開始製作</dt><dd>${item.makingAt ? esc(malaysiaDate(item.makingAt)) : '未排日期'}</dd></div></dl><div class="production-work-footer"><strong>${esc(price)}</strong><button type="button" aria-label="編輯 ${esc(item.itemName || item.styleSku || '商品')} 工單" onclick="window.openEditModal(${arg(item.id)})">編輯工單</button></div></article>`;
        }).join('') : '<div class="workspace-empty"><h3>沒有符合條件的工單</h3><p>可修改搜尋或清除篩選。</p><button type="button" onclick="window.clearProductionFilters()">清除全部篩選</button></div>';
    };
}
