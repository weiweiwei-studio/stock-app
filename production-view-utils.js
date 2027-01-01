export function matchesProductionSearch(item, value, normalizePhotos = item => item.photos || []) {
    const query = String(value || '').trim().toLocaleLowerCase();
    if (!query) return true;
    return [item.itemName, item.styleSku, item.maker].some(text => String(text || '').toLocaleLowerCase().includes(query))
        || normalizePhotos(item).some(photo => String(photo.garmentId || '').toLocaleLowerCase().includes(query));
}

export function productionStatusLabel(status) {
    return ({ Pending: '待確認', 'To Make': '待製作', Making: '製作中', QC: '待品檢', Ready: '已完工', 'In Studio': '工作室庫存', 'Partial Sold': '部分售出', Sold: '已售完' })[status] || String(status || '未設定');
}
