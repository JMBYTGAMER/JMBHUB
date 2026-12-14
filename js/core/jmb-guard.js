import {FIREBASE_CONFIG} from '../config/firebase-config.js';
import {appCheck,backendReady} from './firebase.js';

const $=selector=>document.querySelector(selector);
const grid=$('#guardChecks');
const scanButton=$('#guardScan');
const updated=$('#guardUpdated');
const runtimeErrors=[];
const policyViolations=[];
window.addEventListener('error',event=>{
  if(event.message)runtimeErrors.push(String(event.message).slice(0,180));
});
window.addEventListener('unhandledrejection',event=>{
  runtimeErrors.push(String(event.reason?.message||event.reason||'Unhandled promise rejection').slice(0,180));
});
window.addEventListener('securitypolicyviolation',event=>{
  policyViolations.push({
    directive:String(event.effectiveDirective||'unknown').slice(0,80),
    blocked:String(event.blockedURI||'unknown').slice(0,160)
  });
});

const checks=[
  {id:'https',name:'HTTPS connection',run(){
    const ok=location.protocol==='https:';
    return result(ok?'pass':'fail',ok?'This page is loaded over HTTPS.':'This page is not using HTTPS.',ok?'No action needed.':'Open JMB HUB using its HTTPS address and verify the domain certificate.');
  }},
  {id:'context',name:'Secure browser context',run(){
    const ok=window.isSecureContext===true;
    return result(ok?'pass':'warn',ok?'The browser exposes secure web platform features.':'Some secure browser APIs may be unavailable.',ok?'Keep using a current browser.':'Use the official HTTPS website in an up-to-date browser.');
  }},
  {id:'firebase',name:'Firebase configuration',run(){
    const keys=['apiKey','authDomain','projectId','appId'];
    const missing=keys.filter(key=>typeof FIREBASE_CONFIG?.[key]!=='string'||!FIREBASE_CONFIG[key].trim());
    return result(missing.length?'fail':'pass',missing.length?'Required Firebase settings are missing: '+missing.join(', '):'Required Firebase web configuration fields are present.',missing.length?'Check the public Firebase web-app configuration.':'This only checks that configuration values exist; it does not verify database permissions.');
  }},
  {id:'firebase-sdk',name:'Firebase SDK initialization',run(){\n    return result(backendReady?'pass':'fail',backendReady?'The Firebase web app initialized with the required public configuration.':'Firebase could not initialize because required configuration is unavailable.',backendReady?'Continue monitoring authentication and database requests.':'Check the Firebase web-app configuration before using account features.');\n  }},\n  {id:'appcheck',name:'Firebase App Check',run(){
    if(!String(FIREBASE_CONFIG?.appCheckSiteKey||'').trim())return result('warn','App Check is not configured in this website build.','Register the site in Firebase App Check, add its public site key, then test and enable enforcement in Firebase Console.');
    if(!appCheck)return result('fail','A site key exists, but the App Check client did not initialize.','Review the reCAPTCHA Enterprise provider configuration and browser console.');
    return result('info','App Check client initialized.','Confirm enforcement is enabled for Firestore, Storage and other supported Firebase services in Firebase Console. Initialization alone does not prove enforcement.');
  }},
  {id:'webcrypto',name:'Web Crypto availability',run(){
    const ok=Boolean(window.crypto?.subtle&&window.crypto?.getRandomValues);
    return result(ok?'pass':'warn',ok?'Cryptographic browser APIs are available.':'Web Crypto APIs are unavailable in this browser context.',ok?'Use the Security Lab only on the official HTTPS domain.':'Update the browser and use HTTPS.');
  }},
  {id:'storage',name:'Browser storage',run(){
    try{const key='__jmb_guard_test__';localStorage.setItem(key,'1');localStorage.removeItem(key);return result('pass','Local storage can be accessed.','Do not use shared or public devices to keep your account signed in.');}
    catch{return result('warn','Local storage is blocked or unavailable.','Allow site storage for JMB HUB if you want browser preferences to be remembered.');}
  }},
  {id:'network',name:'Network status',run(){
    const ok=navigator.onLine!==false;
    return result(ok?'pass':'warn',ok?'The browser reports an active network connection.':'The browser reports that it is offline.','A browser online indicator cannot guarantee that Firebase or other services are reachable.');
  }},
  {id:'mixed',name:'Mixed-content resources',run(){
    const resources=performance.getEntriesByType?.('resource')||[];
    const count=resources.filter(entry=>entry.name.startsWith('http:')&&location.protocol==='https:').length;
    return result(count?'warn':'pass',count?count+' insecure HTTP resource request(s) were seen in this page load.':'No insecure HTTP resource requests were observed in the current page load.',count?'Change these resource URLs to HTTPS or remove the insecure resource.':'This is a browser-side check for the current page only.');
  }},
  {id:'runtime',name:'Page runtime errors',run(){
    const count=runtimeErrors.length;
    return result(count?'warn':'pass',count?count+' JavaScript error or rejected promise event(s) were captured.':'No JavaScript error events have been captured since this monitor started.',count?runtimeErrors.slice(0,3).join(' · '):'Keep the browser console clear and test important account flows.');
  }},
  {id:'csp',name:'Content Security Policy events',run(){
    const count=policyViolations.length;
    return result(count?'warn':'info',count?count+' browser CSP violation event(s) were observed.':'No CSP violation events were observed in this page session.','This browser cannot confirm whether the hosting server sends a strong CSP header. Hosting configuration must be checked separately.');
  }},
  {id:'rules',name:'Firestore security rules',run(){
    return result('info','The repository contains account-scoped Firestore rules and a deny-by-default catch-all.','Confirm the latest rules are deployed in Firebase Console. Repository files do not prove what is currently live.');
  }},
  {id:'storageRules',name:'Firebase Storage rules',run(){
    return result('info','The repository Storage rules currently deny all reads and writes.','This is restrictive, but it also means uploads are unavailable. Confirm the deployed rules before relying on this status.');
  }}
];

function result(state,detail,next){return{state,detail,next};}
function esc(value){return String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));}
function label(state){return({pass:'PASS',warn:'ATTENTION',fail:'ACTION NEEDED',info:'INFO'})[state]||'INFO';}
function paint(items){
  grid.innerHTML=items.map(item=>'<article class="guard-check"><div class="guard-check-top"><h3>'+esc(item.name)+'</h3><span class="guard-status '+item.state+'">'+label(item.state)+'</span></div><p>'+esc(item.detail)+'</p><div class="guard-next"><b>Next step:</b> '+esc(item.next)+'</div></article>').join('');
  const count=items.reduce((acc,item)=>(acc[item.state]=(acc[item.state]||0)+1,acc),{});
  $('#guardPassed').textContent=count.pass||0;
  $('#guardAttention').textContent=(count.warn||0)+(count.fail||0);
  $('#guardInfo').textContent=count.info||0;
  const urgent=(count.fail||0)+(count.warn||0);
  $('#guardOverall').textContent=urgent?'Review recommended':'No browser warnings';
  $('#guardOverallText').textContent=urgent?'Some checks need attention. Open each card for the recommended next step.':'No browser warning was found in the checks that can run on this device.';
  updated.textContent='Last checked: '+new Date().toLocaleString();
}
function scan(){
  scanButton.disabled=true;
  scanButton.textContent='Scanning…';
  try{paint(checks.map(check=>({name:check.name,...check.run()})));}
  catch(error){grid.innerHTML='<article class="guard-check"><h3>Scan interrupted</h3><p>'+esc(error?.message||'An unexpected error occurred.')+'</p></article>';}
  finally{scanButton.disabled=false;scanButton.textContent='↻ Scan again';}
}
scanButton.addEventListener('click',scan);
scan();
