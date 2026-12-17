declare global {interface Window {ReactNativeWebView?:{postMessage:(message:string)=>void};addisNativeVisible?:boolean}}
export function nativeApp(){return typeof window!=='undefined'&&!!window.ReactNativeWebView;}
export function notifyNative(value:Record<string,unknown>){if(nativeApp())window.ReactNativeWebView!.postMessage(JSON.stringify(value));}
