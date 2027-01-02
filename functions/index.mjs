import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldPath, FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { saveEmployeeOrder, publicEmployeeItem, requireEmployeeActor } from '../employee-work-order-service.js';
import { DEFAULT_STYLE_SKUS, normalizeStyleSkuCatalog } from '../sku-utils.js';
import { isArchived } from '../archive-utils.js';
initializeApp();
function wire(value) {
    if (value?.toMillis) return { seconds: Math.floor(value.toMillis() / 1000), nanoseconds: 0 };
    if (value instanceof Date) return { seconds: Math.floor(value.getTime() / 1000), nanoseconds: 0 };
    if (Array.isArray(value)) return value.map(wire);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, wire(item)]));
    return value;
}
const db = getFirestore();
const options = { region: 'asia-southeast1', maxInstances: 5, timeoutSeconds: 60, cors: ['https://weiweiwei-studio.github.io'] };
async function employee(request) {
    if (!request.auth) throw new HttpsError('unauthenticated', '請先登入。');
    const profile = await db.collection('staff_accounts').doc(request.auth.uid).get();
    try { return requireEmployeeActor(request.auth, profile.exists ? profile.data() : null); }
    catch { throw new HttpsError('permission-denied', '此帳號沒有員工權限。'); }
}
export const employeeWorkspace = onCall(options, async request => {
    await employee(request);
    const cursor = request.data?.cursor;
    if (cursor && (typeof cursor !== 'string' || !/^[a-zA-Z0-9_-]{1,200}$/.test(cursor))) throw new HttpsError('invalid-argument', '分頁編號無效。');
    let query = db.collection('stock_items').orderBy(FieldPath.documentId()).limit(100);
    if (cursor) query = query.startAfter(cursor);
    const result = await query.get();
    const items = result.docs.filter(doc => !isArchived(doc.data())).map(doc => publicEmployeeItem(doc.id, doc.data()));
    let settings;
    if (!cursor) {
        const raw = (await db.collection('settings').doc('config').get()).data() || {};
        settings = { makers: [...new Set([...(raw.makers || []), 'Eunice', 'Lijin'])], locations: raw.locations || ['JB Studio','PNG Studio','Online'],
            styleSkus: normalizeStyleSkuCatalog([...(raw.styleSkus || []), ...DEFAULT_STYLE_SKUS]), skuPrices: raw.skuPrices || {}, categories: raw.categories || [] };
    }
    return wire({ items, ...(settings ? {settings} : {}), cursor: result.size === 100 ? result.docs.at(-1).id : null });
});
export const employeeSaveWorkOrder = onCall(options, async request => {
    const actor = await employee(request);
    try {
        return await saveEmployeeOrder(db, actor, request.data, { serverTimestamp: () => FieldValue.serverTimestamp(), bucket: 'stock-planner-7ca50.firebasestorage.app' });
    } catch (error) {
        if (error.code === 'edit-conflict') throw new HttpsError('aborted', error.message);
        throw new HttpsError('failed-precondition', error.message || '工單儲存失敗，請稍後重試。');
    }
});

export { studioCalendar } from './studio-calendar.mjs';
