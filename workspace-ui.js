import { parseWorkspaceSearch, prepareWorkspacePage } from './workspace-utils.js';

export function installWorkspaceUI(context) {
    const { getItems, getSettings, normalizePhotos, getCatalogContext, getPage, setPage, updatePaginationControls, escapeHtml: esc, inlineString: arg, safeImageUrl, formatSoldMoney } = context;
    const byId = id => document.getElementById(id);
    const value = id => byId(id).value;
    let mode = 'pieces';
    byId('inventory-advanced-filters').open = window.matchMedia('(min-width: 701px)').matches;
    const controls = ['alloc-filter-location', 'alloc-filter-online', 'alloc-filter-category', 'alloc-filter-style-sku'];

    window.setInventoryView = next => {
        mode = next === 'batches' ? 'batches' : 'pieces';
        setPage(1);
        window.renderAllocationList();
    };
    window.clearWorkspaceFilter = key => {
        if (key === 'search') byId('allocation-garment-search').value = '';
        else {
            byId(key).value = 'all';
            if (key === 'alloc-filter-category') {
                byId('alloc-filter-style-sku').value = 'all';
                window.handleCategoryFilterChange('alloc');
            }
        }
        setPage(1);
        window.renderAllocationList();
    };
    window.applyInventoryPreset = preset => {
        byId('allocation-garment-search').value = '';
        controls.forEach(id => { byId(id).value = 'all'; });
        window.handleCategoryFilterChange('alloc');
        if (preset === 'not-online') byId('alloc-filter-online').value = 'not-online';
        else if (preset !== 'available') byId('alloc-filter-location').value = preset;
        setPage(1);
        window.renderAllocationList();
    };
    window.openQcWorkspace = () => {
        byId('production-search').value = '';
        byId('prod-filter-status').value = 'QC';
        ['prod-filter-maker', 'prod-filter-category', 'prod-filter-style-sku'].forEach(id => { byId(id).value = 'all'; });
        window.handleCategoryFilterChange('prod');
        window.switchView('production');
        window.resetProductionPage();
    };

    function renderFilterChips() {
        const direct = Boolean(parseWorkspaceSearch(value('allocation-garment-search')).garment);
        const labels = { 'alloc-filter-location': '地點', 'alloc-filter-online': '上架', 'alloc-filter-category': '類別', 'alloc-filter-style-sku': '商品' };
        const chips = controls.filter(id => value(id) !== 'all').map(id => {
            const select = byId(id);
            const label = select.options[select.selectedIndex]?.textContent || select.value;
            return `<button type="button" class="${direct ? 'workspace-filter-paused' : ''}" onclick="window.clearWorkspaceFilter(${arg(id)})" aria-label="清除${labels[id]}篩選">${esc(labels[id])}：${esc(label)}${direct ? '（暫停套用）' : ''} ×</button>`;
        });
        if (value('allocation-garment-search')) chips.unshift(`<button type="button" onclick="window.clearWorkspaceFilter('search')">搜尋：${esc(value('allocation-garment-search'))} ×</button>`);
        byId('inventory-filter-chips').innerHTML = chips.join('');
        document.querySelectorAll('[data-inventory-preset]').forEach(button => {
            const preset = button.dataset.inventoryPreset;
            const active = !value('allocation-garment-search') && value('alloc-filter-category') === 'all' && value('alloc-filter-style-sku') === 'all'
                && (preset === 'available' ? value('alloc-filter-location') === 'all' && value('alloc-filter-online') === 'all'
                    : preset === 'not-online' ? value('alloc-filter-online') === 'not-online' && value('alloc-filter-location') === 'all'
                        : value('alloc-filter-location') === preset && value('alloc-filter-online') === 'all');
            button.setAttribute('aria-pressed', String(active));
        });
    }

    function renderPiece({ item, photo, photoIndex }) {
        const readOnly = window.canManageInventory?.() === false;
        const sold = photo.status === 'Sold';
        const online = photo.locations.some(location => location.toUpperCase() === 'ONLINE');
        const physical = photo.locations.filter(location => location.toUpperCase() !== 'ONLINE');
        const identity = photo.garmentId || item.styleSku || '尚未編號';
        const image = safeImageUrl(photo.thumbnailUrl) || safeImageUrl(photo.url);
        const open = `window.openDetailModal(${arg(item.id)}, ${photoIndex})`;
        const amount = photo.specificPrice ?? item.price;
        const money = sold ? formatSoldMoney(photo.soldPrice, photo.soldCurrency || 'MYR')
            : amount !== null && amount !== undefined && amount !== '' ? `RM ${Number(amount).toFixed(2)}` : '未定價';
        const options = getSettings().locations.filter(location => location.toUpperCase() !== 'ONLINE' && !photo.locations.includes(location));
        const dispatch = options.length ? `<label class="workspace-label">變更實體地點<select aria-label="${esc(identity)} 調貨地點" onchange="window.quickDispatch(event, ${arg(item.id)}, ${photoIndex}, this.value)"><option value="" selected disabled>選擇調貨地點…</option>${options.map(location => `<option value="${esc(location)}">${esc(location)}</option>`).join('')}</select></label>` : '';
        return `<article class="workspace-piece ${sold ? 'workspace-piece-sold' : ''}">
            <button type="button" class="workspace-piece-image" aria-label="查看 ${esc(identity)} 詳情" onclick="${open}">${image ? `<img src="${esc(image)}" alt="${esc(item.itemName || identity)}" loading="lazy" decoding="async" width="240" height="300">` : '<span>尚無照片</span>'}${sold ? '<span class="workspace-sold-tag">已售出</span>' : ''}</button>
            <div class="workspace-piece-body"><div class="workspace-piece-title">${esc(item.itemName || item.styleSku || '未命名商品')}</div><div class="workspace-piece-id">${esc(identity)}</div>
            <div class="workspace-piece-meta"><span>${esc(item.size || '—')}${item.color ? ` · ${esc(item.color)}` : ''}</span><strong>${esc(money)}</strong></div>
            <div class="workspace-piece-location"><span>實體地點</span><strong>${esc(physical.join(' · ') || '無地點')}</strong></div>
            <div class="workspace-online-state">Online：${sold ? '已售出' : online ? '已標記上架' : '未標記上架'}${photo.notes ? ' · 有備註' : ''}</div>
            ${readOnly ? `<button type="button" onclick="${open}">查看商品與位置</button>` : sold ? `<button type="button" onclick="${open}">查看售出資料</button>` : `${dispatch}<div class="workspace-piece-actions"><button type="button" onclick="${open}">詳情</button><button type="button" class="workspace-sale-button" onclick="window.quickStartSold(event, ${arg(item.id)}, ${photoIndex})">售出</button></div>${online ? `<button type="button" class="workspace-online-action" onclick="${open}">管理上架標記</button>` : `<label class="workspace-label">Online 上架標記<select aria-label="${esc(identity)} 上架標記" onchange="window.quickDispatch(event, ${arg(item.id)}, ${photoIndex}, this.value)"><option value="" disabled selected>尚未標記上架</option><option value="Online">標記已上架 Online</option></select></label>`}`}
            </div></article>`;
    }

    window.renderAllocationList = () => {
        renderFilterChips();
        byId('inventory-piece-grid').classList.toggle('hidden', mode !== 'pieces');
        byId('inventory-batch-table').classList.toggle('hidden', mode !== 'batches');
        byId('inventory-pieces-button').setAttribute('aria-pressed', String(mode === 'pieces'));
        byId('inventory-batches-button').setAttribute('aria-pressed', String(mode === 'batches'));
        if (mode === 'batches') { window.renderAllocationBatches(); return; }
        const page = prepareWorkspacePage({
            items: getItems(), query: value('allocation-garment-search'), requestedPage: getPage(),
            categoryFilter: value('alloc-filter-category'), styleSkuFilter: value('alloc-filter-style-sku'),
            locationFilter: value('alloc-filter-location'), onlineFilter: value('alloc-filter-online'),
            normalizePhotos, resolveCategory: getCatalogContext().resolveCategory,
            normalizeSku: value => String(value || '').trim().toUpperCase()
        });
        setPage(page.currentPage);
        byId('inventory-piece-grid').innerHTML = page.items.length ? page.items.map(renderPiece).join('')
            : '<div class="workspace-empty"><h3>沒有符合條件的商品</h3><p>試試清除部分篩選，或輸入完整 Garment ID 尋找單件。</p><button type="button" onclick="window.applyInventoryPreset(\'available\')">清除全部篩選</button></div>';
        const direct = parseWorkspaceSearch(value('allocation-garment-search')).garment;
        byId('allocation-search-status').textContent = direct ? `編號搜尋中：${direct}。暫時忽略其他篩選，包含生產中與已售商品。` : '名稱／Style SKU 搜尋會套用下方篩選。Online 僅為系統內標記。';
        byId('alloc-summary-text').textContent = `${direct ? '編號搜尋結果' : value('alloc-filter-location') === 'Sold' ? '符合條件的已售商品' : '符合條件的未售商品'}：${page.totalMatchingPieces} 件`;
        updatePaginationControls('allocation', page.currentPage, page.totalPages, page.totalItems);
    };

    window.filterCatalogWorkspace = () => {
        const query = value('catalog-search').trim().toLocaleLowerCase();
        let count = 0;
        document.querySelectorAll('#settings-styleSkus-list [data-catalog-row]').forEach(row => {
            row.hidden = !row.dataset.catalogRow.includes(query);
            if (!row.hidden) count++;
        });
        byId('catalog-empty').hidden = count > 0;
    };
    window.renderCatalogWorkspace = () => {
        const drafts = new Map(Array.from(document.querySelectorAll('#settings-styleSkus-list input[data-dirty="true"]')).map(input => [input.id, input.value]));
        const settings = getSettings();
        const entries = getCatalogContext().catalog;
        byId('settings-styleSkus-list').innerHTML = `<div class="workspace-catalog-table"><div class="workspace-catalog-header"><span>商品 / SKU</span><span>RM 預設售價</span><span>操作</span></div>${entries.map(entry => `<div class="workspace-catalog-row" data-catalog-row="${esc(`${entry.name} ${entry.sku} ${entry.category}`.toLocaleLowerCase())}"><div><strong>${esc(entry.name || '未命名商品')}</strong><div class="workspace-piece-id">${esc(entry.sku)}</div><small>${esc(entry.category)}</small></div><label><span class="workspace-sr-only">${esc(entry.sku)} RM 預設售價</span><input id="sku-price-${esc(entry.sku)}" aria-label="${esc(entry.sku)} RM 預設售價" type="number" min="0" step="0.01" placeholder="未設定" value="${esc(settings.skuPrices?.[entry.sku] ?? '')}" oninput="this.dataset.dirty='true'"></label><div class="workspace-catalog-actions"><button type="button" onclick="window.saveSkuPrice(${arg(entry.sku)}, this)">儲存售價</button><details><summary>更多</summary><button type="button" class="workspace-danger" onclick="window.removeStyleSku(${arg(entry.sku)})">刪除 SKU</button></details></div></div>`).join('')}<p id="catalog-empty" class="workspace-help" hidden>找不到符合條件的商品。</p></div>`;
        drafts.forEach((draft, id) => {
            const input = byId(id);
            if (input) { input.value = draft; input.dataset.dirty = 'true'; }
        });
        window.filterCatalogWorkspace();
    };

    // Local dirty-state tracking does not participate in stock mutations.
    ['add-modal', 'edit-modal', 'detail-modal'].forEach(id => {
        const modal = byId(id);
        modal.addEventListener('input', () => { modal.dataset.dirty = 'true'; });
        modal.addEventListener('change', () => { modal.dataset.dirty = 'true'; });
        modal.addEventListener('click', event => {
            if (event.target.closest('#detail-location-options button, #detail-online-container button')) modal.dataset.dirty = 'true';
        }, true);
    });
    window.confirmWorkspaceClose = id => {
        const modal = byId(id);
        if (modal.dataset.dirty === 'true' && !confirm('尚有未儲存的修改，確定關閉？')) return false;
        modal.dataset.dirty = '';
        return true;
    };
}
