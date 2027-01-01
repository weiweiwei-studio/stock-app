import { isArchived } from './archive-utils.js';
import { malaysiaDate } from './work-order-utils.js';
import { collectAllSales, filterSales, summarizeSalesByCurrency } from './popup-report-utils.js';

const inventoryStages = new Set(['Ready', 'In Studio', 'Sold', 'Partial Sold']);

export function computeHomeSummary(items, normalizePhotos, now = new Date()) {
    const month = malaysiaDate(now).slice(0, 7);
    const [year, number] = month.split('-').map(Number);
    const range = { startDate: `${month}-01`, endDate: new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10) };
    const summary = { month, ...range, newOrders: 0, completedPieces: 0, todos: { qc: 0, unallocated: 0, notOnline: 0 } };
    for (const item of items) {
        if (item.createdAt && malaysiaDate(item.createdAt).startsWith(month)) summary.newOrders++;
        const photos = normalizePhotos(item);
        if (inventoryStages.has(item.status) && item.completedAt && malaysiaDate(item.completedAt).startsWith(month)) {
            summary.completedPieces += photos.length;
        }
        if (isArchived(item)) continue;
        if (item.status === 'QC') summary.todos.qc++;
        if (!inventoryStages.has(item.status)) continue;
        for (const photo of photos) {
            if (photo.status === 'Sold') continue;
            const locations = Array.isArray(photo.locations) ? photo.locations : [];
            if (locations.length === 0) summary.todos.unallocated++;
            if (!locations.some(location => String(location).toUpperCase() === 'ONLINE')) summary.todos.notOnline++;
        }
    }
    summary.sales = summarizeSalesByCurrency(filterSales(collectAllSales(items, normalizePhotos), { scope: 'all', ...range }));
    return summary;
}
