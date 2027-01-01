import {expect,test} from '@playwright/test';
test('employees enter their own email and request their own initial password',async({page})=>{
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    const modules={
        'firebase-app.js':'export const initializeApp=()=>({});',
        'firebase-auth.js':`export const getAuth=()=>({});export const onAuthStateChanged=(_,callback)=>queueMicrotask(()=>callback(null));export const signOut=async()=>{};export const signInWithEmailAndPassword=async(_,email,password)=>{window.loginAttempt={email,password};};export const sendPasswordResetEmail=async(_,email)=>{window.resetEmail=email;};`,
        'firebase-firestore.js':'export const getFirestore=()=>({});export const collection=()=>({});export const doc=()=>({});export const updateDoc=async()=>{};export const getDoc=async()=>{};export const onSnapshot=()=>()=>{};export const runTransaction=async()=>{};export const serverTimestamp=()=>({});export const arrayUnion=()=>[];',
        'firebase-storage.js':'export const getStorage=()=>({});export const ref=()=>({});export const uploadBytes=async()=>{};export const getDownloadURL=async()=>"";'
    };
    await page.route(/^https:\/\//,route=>{
        const url=route.request().url();const key=Object.keys(modules).find(key=>url.endsWith('/'+key));
        if(key)return route.fulfill({contentType:'text/javascript',body:modules[key]});
        if(url.includes('lucide'))return route.fulfill({contentType:'text/javascript',body:'window.lucide={createIcons(){}};'});
        return route.abort();
    });
    await page.goto('/index.html');
    await expect(page.locator('#login-email')).toBeEditable();
    await page.locator('#login-email').fill('elcxing02@gmail.com');
    await page.getByRole('button',{name:'首次登入／重設密碼',exact:true}).click();
    await expect(page.locator('#login-reset-status')).toContainText('將收到設定密碼郵件');
    expect(await page.evaluate(()=>window.resetEmail)).toBe('elcxing02@gmail.com');
    await page.locator('#login-password').fill('test-only-password');
    await page.locator('#login-button').click();
    expect(await page.evaluate(()=>window.loginAttempt)).toEqual({email:'elcxing02@gmail.com',password:'test-only-password'});
    expect(errors).toEqual([]);
});
