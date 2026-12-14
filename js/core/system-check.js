import {FIREBASE_CONFIG} from '../config/firebase-config.js';

const KEY = 'jmbhub-system-check-v2';
const errors = [];
const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// Prevent browsers restoring a stale scroll offset behind the startup overlay.
try { history.scrollRestoration = 'manual'; } catch {}
window.scrollTo(0, 0);
window.addEventListener('error', event => errors.push(event.message || 'Page error'));
window.addEventListener('unhandledrejection', event => errors.push(String(event.reason || 'Unhandled promise rejection')));

const assetBase = location.pathname.indexOf('/pages/') >= 0 ? '../assets/' : 'assets/';
const esc = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function wasChecked() {
  try { return localStorage.getItem(KEY) === '1'; } catch {
    try { return sessionStorage.getItem(KEY) === '1'; } catch { return false; }
  }
}
function markChecked() {
  try { localStorage.setItem(KEY, '1'); } catch {
    try { sessionStorage.setItem(KEY, '1'); } catch {}
  }
}
function runChecks() {
  let storage = false;
  try { localStorage.setItem('__jmbhub_check__', '1'); localStorage.removeItem('__jmbhub_check__'); storage = true; } catch {}
  const config = FIREBASE_CONFIG || {};
  const configured = ['apiKey','authDomain','projectId','appId'].every(key =>
    typeof config[key] === 'string' && config[key].trim() && !/YOUR_|PASTE_|REPLACE_ME/i.test(config[key])
  );
  const resources = performance.getEntriesByType ? performance.getEntriesByType('resource') : [];
  const mixed = resources.filter(item => /^http:/.test(item.name) && location.protocol === 'https:').length;
  return [
    {name:'Secure connection',state:location.protocol === 'https:' ? 'pass' : 'warn',detail:location.protocol === 'https:' ? 'This page is using HTTPS.' : 'This page is not using HTTPS.'},
    {name:'Browser security',state:window.isSecureContext ? 'pass' : 'warn',detail:window.isSecureContext ? 'Secure browser features are available.' : 'Some browser security features may be limited.'},
    {name:'JMB HUB configuration',state:configured ? 'pass' : 'warn',detail:configured ? 'Required Firebase web configuration fields are present.' : 'Some Firebase configuration fields are missing or contain placeholders.'},
    {name:'Firebase App Check',state:String(config.appCheckSiteKey || '').trim() ? 'info' : 'warn',detail:String(config.appCheckSiteKey || '').trim() ? 'A public App Check site key is configured. Confirm App Check enforcement is enabled in Firebase Console.' : 'App Check is not configured yet. Firebase abuse protection is therefore not fully enabled.'},
    {name:'Local storage',state:storage ? 'pass' : 'warn',detail:storage ? 'Browser storage is available.' : 'Browser storage is blocked or unavailable.'},
    {name:'Network connection',state:navigator.onLine === false ? 'warn' : 'pass',detail:navigator.onLine === false ? 'The browser reports that it is offline.' : 'The browser reports an active network connection.'},
    {name:'Page resources',state:mixed ? 'warn' : 'pass',detail:mixed ? mixed + ' insecure resource(s) were detected on this page.' : 'No insecure HTTP resources were detected by this browser check.'},
    {name:'Page runtime',state:errors.length ? 'warn' : 'pass',detail:errors.length ? errors.slice(0,3).join(' · ') : 'No startup JavaScript errors were captured.'},
    {name:'Server-side permissions',state:'info',detail:'Firebase rules, OAuth settings, hosting headers and private-call signaling need separate server-side checks.'}
  ];
}

const style = document.createElement('style');
style.textContent = [
'#jmb-loader{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:18px;background:radial-gradient(ellipse at 18% 10%,rgba(124,92,255,.25),transparent 38%),radial-gradient(ellipse at 88% 84%,rgba(0,198,234,.17),transparent 38%),rgba(5,7,18,.97);backdrop-filter:blur(22px);color:#f5f7ff;font:14px/1.5 Inter,ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;opacity:1;visibility:visible;transition:opacity .42s ease,visibility .42s ease}',
'#jmb-loader.jmb-hide{opacity:0;visibility:hidden;pointer-events:none}',
'#jmb-loader .jmb-load-card{width:min(470px,100%);max-height:88vh;overflow:auto;text-align:center;padding:30px 24px 24px;border:1px solid rgba(190,190,255,.18);border-radius:28px;background:linear-gradient(150deg,rgba(26,30,55,.96),rgba(8,12,25,.98));box-shadow:0 30px 100px rgba(0,0,0,.58),inset 0 1px 0 rgba(255,255,255,.06)}',
'#jmb-loader .jmb-brand-orbit{width:92px;height:92px;margin:0 auto 18px;position:relative;display:grid;place-items:center;border-radius:50%;background:radial-gradient(circle,rgba(124,92,255,.24),rgba(0,198,234,.05) 68%,transparent 70%)}',
'#jmb-loader .jmb-brand-orbit:before,#jmb-loader .jmb-brand-orbit:after{content:"";position:absolute;inset:2px;border:2px solid transparent;border-top-color:#a99aff;border-right-color:#42dfff;border-radius:50%;animation:jmbOrbit 1.6s linear infinite}',
'#jmb-loader .jmb-brand-orbit:after{inset:9px;border-top-color:#42dfff;border-right-color:#9e8aff;animation-duration:2.1s;animation-direction:reverse}',
'#jmb-loader .jmb-brand-orbit img{width:58px;height:58px;object-fit:contain;border-radius:17px;filter:drop-shadow(0 0 18px rgba(124,92,255,.5));animation:jmbLogoFloat 2.4s ease-in-out infinite}',
'#jmb-loader .jmb-kicker{font-size:10px;font-weight:900;letter-spacing:2.7px;color:#b9adff}',
'#jmb-loader h1{font-size:clamp(25px,6vw,34px);line-height:1.14;letter-spacing:-1.1px;margin:10px 0 8px;font-weight:850}',
'#jmb-loader .jmb-sub{max-width:345px;margin:0 auto;color:#aab3ce;font-size:13px;line-height:1.65}',
'#jmb-loader .jmb-progress{height:7px;margin:22px 0 16px;border-radius:99px;overflow:hidden;background:rgba(255,255,255,.08)}',
'#jmb-loader .jmb-progress span{display:block;width:0;height:100%;border-radius:inherit;background:linear-gradient(90deg,#805cff,#4d9dff,#4ce5e5);box-shadow:0 0 20px rgba(95,135,255,.45);transition:width .42s ease}',
'#jmb-loader .jmb-status{min-height:24px;color:#d6dcf5;font-size:12px;font-weight:700}',
'#jmb-loader .jmb-step-list{display:grid;gap:7px;margin:17px 0;text-align:left}',
'#jmb-loader .jmb-step{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid rgba(255,255,255,.08);border-radius:12px;background:rgba(255,255,255,.025);color:#aab3ce;font-size:12px}',
'#jmb-loader .jmb-step i{width:19px;height:19px;display:grid;place-items:center;border-radius:50%;font-style:normal;background:rgba(255,255,255,.08);color:#aab3ce;font-size:11px;flex:none}',
'#jmb-loader .jmb-step.done{color:#eefcf8;border-color:rgba(67,239,189,.2)}#jmb-loader .jmb-step.done i{background:rgba(67,239,189,.16);color:#5df0ba}',
'#jmb-loader .jmb-step.warn{color:#ffdf9c;border-color:rgba(255,210,124,.2)}#jmb-loader .jmb-step.warn i{background:rgba(255,210,124,.14);color:#ffd27c}',
'#jmb-loader .jmb-step.info{color:#cbd8ff}#jmb-loader .jmb-step.info i{background:rgba(112,151,255,.15);color:#9dbbff}',
'#jmb-loader .jmb-note{margin:15px 0 0;color:#7f8aa9;font-size:10px;line-height:1.55}',
'#jmb-loader .jmb-enter{width:100%;margin-top:14px;padding:14px 16px;border:0;border-radius:14px;color:white;font-size:14px;font-weight:850;background:linear-gradient(110deg,#805cff,#467dff);box-shadow:0 12px 28px rgba(86,91,255,.3);cursor:pointer;transition:transform .18s,box-shadow .18s}',
'#jmb-loader .jmb-enter:hover{transform:translateY(-2px);box-shadow:0 16px 34px rgba(86,91,255,.4)}',
'#jmb-loader .jmb-enter[hidden],#jmb-loader .jmb-step-list[hidden]{display:none!important}',
'@keyframes jmbOrbit{to{transform:rotate(360deg)}}@keyframes jmbLogoFloat{50%{transform:translateY(-3px) scale(1.035)}}',
'@media(prefers-reduced-motion:reduce){#jmb-loader *,#jmb-loader *:before,#jmb-loader *:after{animation:none!important;transition:none!important}}',
'@media(max-width:420px){#jmb-loader .jmb-load-card{padding:26px 17px 20px;border-radius:23px}#jmb-loader .jmb-brand-orbit{width:80px;height:80px}}'
].join('');
document.head.appendChild(style);

const overlay = document.createElement('div');
overlay.id = 'jmb-loader';
overlay.setAttribute('role','status');
overlay.setAttribute('aria-live','polite');
overlay.innerHTML =
  '<section class="jmb-load-card" aria-label="JMB HUB loading">' +
    '<div class="jmb-brand-orbit"><img src="' + assetBase + 'jmbhub-logo.png" alt="JMB HUB"></div>' +
    '<div class="jmb-kicker">JMB HUB • YOUR DIGITAL SPACE</div>' +
    '<h1 id="jmb-load-title">Preparing your JMB space</h1>' +
    '<p class="jmb-sub" id="jmb-load-sub">Getting everything ready for you.</p>' +
    '<div class="jmb-progress"><span id="jmb-load-bar"></span></div>' +
    '<div class="jmb-status" id="jmb-load-status">Starting up…</div>' +
    '<div class="jmb-step-list" id="jmb-load-steps" hidden></div>' +
    '<p class="jmb-note" id="jmb-load-note">A smooth, secure experience across JMB HUB.</p>' +
    '<button class="jmb-enter" id="jmb-load-enter" hidden type="button">Enter JMB HUB <span aria-hidden="true">→</span></button>' +
  '</section>';
document.body.appendChild(overlay);
const title = document.getElementById('jmb-load-title');
const subtitle = document.getElementById('jmb-load-sub');
const status = document.getElementById('jmb-load-status');
const bar = document.getElementById('jmb-load-bar');
const stepsBox = document.getElementById('jmb-load-steps');
const note = document.getElementById('jmb-load-note');
const enter = document.getElementById('jmb-load-enter');

function dismiss() {
  window.scrollTo({top:0,left:0,behavior:reducedMotion?'auto':'instant'});
  overlay.classList.add('jmb-hide');
  document.documentElement.style.overflow = '';
  window.setTimeout(() => overlay.remove(), 480);
}
function showPageLoader(label) {
  if (!document.body.contains(overlay)) document.body.appendChild(overlay);
  overlay.classList.remove('jmb-hide');
  title.textContent = label || 'Loading your JMB page';
  subtitle.textContent = 'Switching to your next JMB HUB experience.';
  status.textContent = 'Loading page…';
  bar.style.width = '78%';
  stepsBox.hidden = true;
  enter.hidden = true;
  note.textContent = 'JMB HUB • One portal. Many possibilities.';
  document.documentElement.style.overflow = 'hidden';
}
async function firstVisitCheck() {
  document.documentElement.style.overflow = 'hidden';
  title.textContent = 'Checking your JMB space';
  subtitle.textContent = 'A quick first-visit check is preparing your experience.';
  status.textContent = 'Starting security checks…';
  stepsBox.hidden = false;
  enter.hidden = true;
  note.textContent = 'This checks browser-visible settings. Server permissions and Firebase rules need separate review.';
  const scanSteps = [
    'Secure connection',
    'Browser security features',
    'JMB HUB configuration',
    'Firebase App Check configuration',
    'Local storage and network'
  ];
  stepsBox.innerHTML = scanSteps.map((label,index) => '<div class="jmb-step" id="jmb-step-' + index + '"><i>•</i><span>' + esc(label) + '</span></div>').join('');
  const checks = runChecks();
  for (let i = 0; i < scanSteps.length; i++) {
    status.textContent = scanSteps[i] + '…';
    await delay(reducedMotion ? 80 : 430);
    const step = document.getElementById('jmb-step-' + i);
    if (step) { step.classList.add('done'); step.querySelector('i').textContent = '✓'; }
    bar.style.width = ((i + 1) / scanSteps.length * 72 + 8) + '%';
  }
  await delay(reducedMotion ? 80 : 260);
  stepsBox.innerHTML = checks.map(check =>
    '<div class="jmb-step ' + check.state + '"><i>' +
    (check.state === 'pass' ? '✓' : check.state === 'warn' ? '!' : 'i') +
    '</i><span><b>' + esc(check.name) + '</b><br><span>' + esc(check.detail) + '</span></span></div>'
  ).join('');
  const warnings = checks.filter(check => check.state === 'warn').length;
  title.textContent = warnings ? 'Your check is complete' : 'JMB HUB is ready';
  subtitle.textContent = warnings ? 'A few items may need attention. You can still continue to JMB HUB.' : 'The browser checks are complete. Welcome to your JMB space!';
  status.textContent = warnings ? warnings + ' item(s) need attention' : 'All browser checks passed';
  bar.style.width = '100%';
  markChecked();
  enter.hidden = true;
  status.textContent = warnings ? warnings + ' item(s) noted · opening JMB HUB' : 'Checks complete · opening JMB HUB';
  await delay(reducedMotion ? 80 : 850);
  dismiss();
}
enter.addEventListener('click',dismiss);

document.addEventListener('click', event => {
  const anchor = event.target && event.target.closest ? event.target.closest('a[href]') : null;
  if (!anchor || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (anchor.target && anchor.target !== '_self') return;
  if (anchor.hasAttribute('download') || anchor.hasAttribute('data-no-loader')) return;
  let destination;
  try { destination = new URL(anchor.href, location.href); } catch { return; }
  if (destination.origin !== location.origin || destination.protocol !== location.protocol) return;
  if (destination.pathname === location.pathname && destination.search === location.search) return;
  event.preventDefault();
  showPageLoader('Opening your next page');
  window.setTimeout(() => { location.assign(destination.href); }, reducedMotion ? 60 : 220);
}, true);

if (wasChecked()) {
  title.textContent = 'Welcome back';
  subtitle.textContent = 'Your JMB HUB workspace is getting ready.';
  status.textContent = 'Loading your page…';
  bar.style.width = '72%';
  note.textContent = 'JMB HUB • Your tools. Your games. Your space.';
  window.setTimeout(dismiss, reducedMotion ? 80 : 760);
} else {
  firstVisitCheck().catch(error => {
    console.warn('[JMB HUB] First-visit check could not finish:', error);
    title.textContent = 'JMB HUB is ready to open';
    subtitle.textContent = 'The quick check was interrupted. Continue to your workspace.';
    status.textContent = 'Basic startup check';
    bar.style.width = '100%';
    markChecked();
    enter.hidden = true;
    window.setTimeout(dismiss, reducedMotion ? 80 : 700);
  });
}

window.addEventListener('pageshow', event => {
  if (!event.persisted) return;
  showPageLoader('Welcome back');
  window.setTimeout(dismiss, reducedMotion ? 80 : 520);
});
