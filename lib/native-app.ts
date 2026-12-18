declare global {interface Window {ReactNativeWebView?:{postMessage:(message:string)=>void};addisNativeVisible?:boolean}}
export function nativeApp(){return typeof window!=='undefined'&&!!window.ReactNativeWebView;}
export function notifyNative(value:Record<string,unknown>){if(nativeApp())window.ReactNativeWebView!.postMessage(JSON.stringify(value));}
export function requestNativeSignOut(){
 if(!nativeApp())return false;
 window.dispatchEvent(new Event('addis-native-signout'));
 notifyNative({type:'signedOut'});
 return true;
}
