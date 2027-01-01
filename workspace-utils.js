import { prepareAllocationPage, photoMatchesAllocationFilter, photoMatchesOnlineFilter, photoMatchesGarmentSearch, paginate } from './view-utils.js';

export function parseWorkspaceSearch(value) {
    const query = String(value || '').trim();
    // Only a garment-shaped identifier bypasses browsing filters. Product names and SKUs compose with them.
    return /^[a-z0-9]+-\d*$/i.test(query)
        ? { garment: query.toUpperCase(), text: '' }
        : { garment: '', text: query };
}

export function itemMatchesWorkspaceSearch(item, query) {
    const text = String(query || '').trim().toLocaleLowerCase();
    return !text || [item.itemName, item.styleSku].some(value => String(value || '').toLocaleLowerCase().includes(text));
}

export function collectWorkspacePieces(options) {
    const { garment, text } = parseWorkspaceSearch(options.query);
    const items = garment ? options.items : options.items.filter(item => itemMatchesWorkspaceSearch(item, text));
    const page = prepareAllocationPage({ ...options, items, garmentIdSearch: garment, requestedPage: 1, pageSize: Number.MAX_SAFE_INTEGER });
    return page.items.flatMap(item => options.normalizePhotos(item).flatMap((photo, photoIndex) => {
        const matches = garment ? photoMatchesGarmentSearch(photo, garment)
            : photoMatchesAllocationFilter(photo, options.locationFilter) && photoMatchesOnlineFilter(photo, options.onlineFilter);
        return matches ? [{ item, photo, photoIndex }] : [];
    }));
}

export function prepareWorkspacePage(options) {
    const pieces = collectWorkspacePieces(options);
    return { ...paginate(pieces, options.requestedPage, 24), totalMatchingPieces: pieces.length };
}
