import { plannedCompletion } from './studio-calendar-utils.js';
import { initialProductionFields } from './work-order-utils.js';
import { reconcileNewItemPhotos, resizeItemPhotos, createBlankPhoto } from './inventory-utils.js';
import { DEFAULT_STYLE_SKUS, assignMissingGarmentIds, normalizeStyleSkuCatalog, normalizeStyleSku } from './sku-utils.js';
import { assertVersion, nextVersion } from './data-integrity.js';
import { isArchived } from './archive-utils.js';

export function requireEmployeeActor(auth, profile) {
    if (!auth?.uid || profile?.enabled !== true || typeof profile.name !== 'string' || !profile.name.trim()) throw new Error('此帳號沒有員工權限。');
    return { uid: auth.uid, name: profile.name.trim().slice(0, 80) };
}
const stages = ['Pending', 'To Make', 'Making', 'QC', 'Ready', 'In Studio'];
const studios = ['JB Studio', 'PNG Studio'];
export function isReceivedWorkOrder(item) {
    return Boolean(item && (item.completedAt || ['Ready', 'In Studio'].includes(item.status)));
}
const text = (value, max = 120) => {
    if (typeof value !== 'string' || value.length > max) throw new Error('文字格式或長度無效。');
    return value.trim();
};
export function validateEmployeeOrder(input, settings, existing = null, now = new Date()) {
    const allowed = ['id', 'expectedVersion', 'requestId', 'styleSku', 'month', 'maker', 'color', 'size', 'quantity', 'originStudio', 'status', 'makingDate', 'completedDate', 'plannedDueDate', 'photos'];
    if (!input || typeof input !== 'object' || Object.keys(input).some(key => !allowed.includes(key))) throw new Error('包含不可修改的工單欄位。');
    const sku = normalizeStyleSku(input.styleSku);
    const entry = normalizeStyleSkuCatalog([...(settings.styleSkus || []), ...DEFAULT_STYLE_SKUS]).find(entry => entry.sku === sku);
    if (!entry) throw new Error('找不到商品 SKU，請聯絡管理員。');
    if (existing && sku !== existing.styleSku) throw new Error('既有工單的 SKU 不可更改。');
    const quantity = Number(input.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw new Error('每張工單數量須為 1–100 件。');
    if (!studios.includes(input.originStudio)) throw new Error('入庫地只能選工作室。');
    if (!stages.includes(input.status)) throw new Error('請選擇有效的生產狀態。');
    if (isReceivedWorkOrder(existing) && (input.originStudio !== existing.originStudio
        || quantity !== existing.photos.length || !['Ready', 'In Studio'].includes(input.status))) {
        throw new Error('已入庫工單的件數、入庫地點與入庫狀態須由管理員修改。');
    }
    const actualProduction = input.status === 'Making' || (input.makingDate && ['QC', 'Ready', 'In Studio'].includes(input.status));
    const production = initialProductionFields(actualProduction ? 'Making' : 'To Make', input.makingDate, now);
    let completedAt = null;
    if (input.completedDate) {
        completedAt = initialProductionFields('Making', input.completedDate, now).makingAt;
        if (production.makingAt && completedAt < production.makingAt) throw new Error('完成日不可早於開始製作日。');
    }
    if (['Ready', 'In Studio'].includes(input.status) && !completedAt) throw new Error('完成入庫請填寫完成日。');
    const maker = text(input.maker, 80);
    if (!maker) throw new Error('請選擇製作人。');
    const amount = settings.skuPrices?.[sku];
    if (!existing && (amount === '' || amount == null || !Number.isFinite(Number(amount)) || Number(amount) < 0)) throw new Error('此 SKU 尚未設定預設售價，請管理員先設定。');
    return { styleSku: sku, category: entry.category, itemName: entry.name || sku, month: text(input.month, 40), maker,
        color: text(input.color || '', 80), size: text(input.size || 'F', 40), quantity, originStudio: input.originStudio,
        status: input.status, makingAt: production.makingAt, completedAt, plannedDueDate: plannedCompletion(input.plannedDueDate ?? existing?.plannedDueDate ?? '', production.makingAt), price: existing?.price ?? String(amount) };
}
export function canEmployeeEditOrder(item) {
    return Boolean(item && !isArchived(item) && stages.includes(item.status) && Array.isArray(item.photos)
        && item.photos.length > 0 && item.photos.every(photo => photo && typeof photo === 'object'
            && photo.garmentId && photo.status === 'Available' && Array.isArray(photo.locations)
            && photo.locations.length === 1 && studios.includes(photo.locations[0])));
}
export function validateEmployeePhoto(photo, uid, bucket) {
    const prefix = `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/`;
    for (const key of ['url', 'thumbnailUrl']) {
        const value = photo?.[key] || '';
        if (!value) continue;
        if (typeof value !== 'string' || value.length > 2048 || !value.startsWith(prefix)) throw new Error('照片來源無效。');
        const url = new URL(value);
        const objectPath = decodeURIComponent(url.pathname.slice(new URL(prefix).pathname.length));
        if (!objectPath.startsWith(`photos/staff/${uid}/`) || !objectPath.endsWith('.webp') || url.searchParams.get('alt') !== 'media') throw new Error('只能使用自己上傳的工單照片。');
    }
    return { url: photo?.url || '', thumbnailUrl: photo?.thumbnailUrl || '' };
}
export function publicEmployeeItem(id, item) {
    const keys = ['itemName','styleSku','category','month','maker','color','size','originStudio','quantity','status','price','makingAt','completedAt','plannedDueDate','createdAt','updatedAt','workOrderUpdatedAt','createdBy','updatedBy','_version'];
    const result = Object.fromEntries(keys.filter(key => item[key] !== undefined).map(key => [key, item[key]]));
    result.id = id;
    const raw = Array.isArray(item.photos) ? item.photos : item.photo ? [item.photo] : [];
    result.photos = raw.map(photo => typeof photo === 'string' ? { url: photo } : Object.fromEntries(['garmentId','url','thumbnailUrl','status','locations','location','specificPrice'].filter(key => photo?.[key] !== undefined).map(key => [key, photo[key]])));
    result.employeeEditable = canEmployeeEditOrder(item);
    return result;
}
export async function saveEmployeeOrder(db, actor, input, { serverTimestamp, bucket, now = new Date() }) {
    const creating = !input.id;
    if (!actor?.uid || !actor?.name) throw new Error('請先登入。');
    if (creating && !/^[a-zA-Z0-9-]{16,80}$/.test(input.requestId || '')) throw new Error('新增請求編號無效，請重新開啟表單。');
    if (!creating && (typeof input.id !== 'string' || !/^[a-zA-Z0-9_-]{1,200}$/.test(input.id))) throw new Error('工單編號無效。');
    const itemRef = db.collection('stock_items').doc(creating ? `staff_${actor.uid}_${input.requestId}` : input.id);
    const settingsRef = db.collection('settings').doc('config');
    const counterRef = db.collection('settings').doc('garment_counters');
    return db.runTransaction(async transaction => {
        const snapshot = await transaction.get(itemRef);
        const existing = snapshot.exists ? snapshot.data() : null;
        if (creating && existing) {
            if (existing.createdBy?.uid !== actor.uid) throw new Error('新增請求編號已使用。');
            return { id: itemRef.id, replayed: true };
        }
        if (!creating && !existing) throw new Error('找不到工單。');
        if (existing) {
            assertVersion(existing, input.expectedVersion);
            if (!canEmployeeEditOrder(existing)) throw new Error('此工單已售出／調貨／上架，或需整理舊資料，請管理員協助修改。');
        }
        const settings = (await transaction.get(settingsRef)).data() || {};
        const countersDoc = await transaction.get(counterRef);
        const fields = validateEmployeeOrder(input, settings, existing, now);
        if (!Array.isArray(input.photos) || input.photos.length > 100) throw new Error('照片資料格式無效。');
        if (isReceivedWorkOrder(existing) && input.photos.length !== existing.photos.length) {
            throw new Error('已入庫工單不能透過新增照片變更庫存件數，請管理員協助。');
        }
        let photos;
        if (creating) {
            photos = reconcileNewItemPhotos(input.photos.map(photo => ({ ...createBlankPhoto(fields.originStudio), ...validateEmployeePhoto(photo, actor.uid, bucket) })), fields.quantity, fields.originStudio);
        } else {
            // Preserve every inventory/sales/history field on existing pieces. Only image URLs can change.
            photos = existing.photos.map((photo, index) => {
                const submitted = input.photos[index];
                if (!submitted) throw new Error('單件資料已變更，請重新開啟工單。');
                const changed = submitted.url !== (photo.url || '') || submitted.thumbnailUrl !== (photo.thumbnailUrl || '');
                const image = changed ? validateEmployeePhoto(submitted, actor.uid, bucket) : {};
                const locations = fields.originStudio === existing.originStudio
                    ? photo.locations
                    : photo.locations.map(location => location === existing.originStudio ? fields.originStudio : location);
                return { ...photo, ...image, locations };
            });
            for (const photo of input.photos.slice(existing.photos.length)) {
                photos.push({ ...createBlankPhoto(fields.originStudio), ...validateEmployeePhoto(photo, actor.uid, bucket) });
            }
            photos = resizeItemPhotos(photos, Math.max(fields.quantity, input.photos.length > existing.photos.length ? photos.length : 0), fields.originStudio);
        }
        const counters = { ...(countersDoc.data()?.counters || {}) };
        const allocation = assignMissingGarmentIds(photos, fields.styleSku, Number(counters[fields.styleSku]) || 0);
        const version = existing ? nextVersion(existing) : 1;
        const at = serverTimestamp();
        const attribution = { uid: actor.uid, name: actor.name };
        const next = { ...fields, quantity: allocation.photos.length, photos: allocation.photos, _version: version, updatedAt: at, workOrderUpdatedAt: at, updatedBy: attribution };
        if (creating) Object.assign(next, { cost: 0, createdAt: at, createdBy: attribution });
        counters[fields.styleSku] = allocation.nextCounter;
        transaction.set(counterRef, { counters, updatedAt: at }, { merge: true });
        if (creating) transaction.set(itemRef, next);
        else transaction.update(itemRef, next);
        transaction.set(itemRef.collection('work_order_revisions').doc(String(version)), {
            version, action: creating ? 'created' : 'updated', actor: attribution, at,
            fields: Object.fromEntries(Object.entries(fields).filter(([key]) => key !== 'price'))
        });
        return { id: itemRef.id, replayed: false };
    });
}
