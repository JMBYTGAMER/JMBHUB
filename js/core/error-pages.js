(()=>{'use strict';
const $=s=>document.querySelector(s);
const code=$('[data-error-code]')?.textContent?.trim()||'404';
const path=location.pathname+location.search;
const requested=$('#requestedPath');if(requested)requested.textContent='Requested address: '+path;
const year=$('#year');if(year)year.textContent=new Date().getFullYear();
const status=$('#connectionStatus');
if(status){status.textContent=navigator.onLine?'Your device reports that it is online. This does not guarantee the JMB HUB server is reachable.':'Your device appears to be offline. Check your internet connection and retry.';}
const title=$('[data-error-title]')?.textContent||'JMB HUB needs a moment';
const message=$('[data-error-message]')?.textContent||'Something prevented this page from opening.';
const detail='Error code: '+code+'\nPage: '+path+'\nTime: '+new Date().toISOString()+'\nDetails: '+title+' — '+message;
const ticketUrl='/pages/login.html?next='+encodeURIComponent('support.html?subject='+encodeURIComponent('JMB HUB website issue — '+code)+'&message='+encodeURIComponent('Please investigate this issue.\n\n'+detail+'\n\nWhat I was doing: '));
document.querySelectorAll('[data-support-link]').forEach(a=>a.href=ticketUrl);
document.querySelectorAll('[data-report-link]').forEach(a=>a.href='https://github.com/JMBYTGAMER/JMBHUB/issues/new?title='+encodeURIComponent('Website issue: '+code)+'&body='+encodeURIComponent(detail+'\n\nSteps to reproduce:\n1. '));
const retry=$('[data-retry]');if(retry)retry.addEventListener('click',()=>location.reload());
})();