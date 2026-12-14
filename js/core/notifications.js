import {auth,db} from './firebase.js';
import {onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js';
import {
  collection,query,where,limit,onSnapshot,doc,updateDoc,serverTimestamp,getDoc
} from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[char]));
const timestamp=value=>value?.toMillis?.()||value?.seconds*1000||0;
const seenKey=uid=>'jmbhub.broadcast-seen.v1.'+(uid||'visitor');
const readSeen=()=>{
  try{return new Set(JSON.parse(localStorage.getItem(seenKey(currentUid))||'[]'))}
  catch{return new Set()}
};
let currentUid='';
let broadcasts=[];
let personal=[];
let seenBroadcasts=new Set();
let stopBroadcasts=null;
let stopPersonal=null;
let firstBroadcast=true;
let firstPersonal=true;
let broadcastsStarted=false;
let uiReady=false;

function installStyles(){
  if(document.querySelector('[data-jmb-notification-css]'))return;
  const link=document.createElement('link');
  link.rel='stylesheet';
  link.href=new URL('../../css/notifications.css',import.meta.url).href;
  link.dataset.jmbNotificationCss='true';
  document.head.append(link);
}

function buildUI(){
  if(uiReady)return;
  uiReady=true;
  const shell=document.createElement('div');
  shell.className='jmb-notification-shell';
  shell.innerHTML='<button class="jmb-notification-bell" id="jmbNotificationBell" type="button" aria-expanded="false" aria-controls="jmbNotificationPanel" aria-label="Notifications"><span aria-hidden="true">🔔</span><span class="jmb-notification-bell-label">Notifications</span><span class="jmb-notification-count" id="jmbNotificationCount" hidden>0</span></button>';
  const candidates=[...document.querySelectorAll('.topnav,.portal-top-actions,.page-head,.topbar')];
  const host=candidates.find(element=>{
    const style=getComputedStyle(element);
    return style.display!=='none'&&style.visibility!=='hidden'&&element.getClientRects().length>0;
  });
  if(host){
    shell.classList.add('jmb-notification-in-header');
    host.prepend(shell);
  }else{
    shell.classList.add('jmb-notification-floating');
    document.body.append(shell);
  }

  const panel=document.createElement('section');
  panel.className='jmb-notification-panel';
  panel.id='jmbNotificationPanel';
  panel.hidden=true;
  panel.setAttribute('aria-label','JMB HUB notifications');
  panel.innerHTML='<header class="jmb-notification-panel-head"><div><span class="jmb-notification-eyebrow">JMB HUB • INBOX</span><b>Notifications</b><small id="jmbNotificationSummary">Your updates and announcements.</small></div><button type="button" class="jmb-notification-close" aria-label="Close notifications">×</button></header><div class="jmb-notification-toolbar"><span id="jmbNotificationUnread">You are all caught up.</span><button type="button" id="jmbMarkAllRead">Mark all read</button></div><div class="jmb-notification-list" id="jmbNotificationList"><div class="jmb-notification-empty">Loading your updates…</div></div>';
  document.body.append(panel);

  const toast=document.createElement('aside');
  toast.className='jmb-notification-toast';
  toast.id='jmbNotificationToast';
  toast.hidden=true;
  toast.setAttribute('role','status');
  toast.setAttribute('aria-live','polite');
  document.body.append(toast);

  const button=shell.querySelector('#jmbNotificationBell');
  const close=()=>{panel.hidden=true;button.setAttribute('aria-expanded','false')};
  button.addEventListener('click',()=>{
    panel.hidden=!panel.hidden;
    button.setAttribute('aria-expanded',String(!panel.hidden));
    if(!panel.hidden)render();
  });
  panel.querySelector('.jmb-notification-close').addEventListener('click',close);
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!panel.hidden){close();button.focus({preventScroll:true})}
  });
  panel.addEventListener('click',async event=>{
    const action=event.target.closest('[data-notice-action]');
    if(!action)return;
    const kind=action.dataset.kind;
    const id=action.dataset.id;
    action.disabled=true;
    if(kind==='personal'){
      try{
        await updateDoc(doc(db,'userNotifications',currentUid,'items',id),{
          status:'read',readAt:serverTimestamp()
        });
      }catch(error){
        console.warn('[JMBHUB] Could not mark notification as read.',error?.code||error?.message||error);
        action.disabled=false;
      }
    }else{
      seenBroadcasts.add(id);
      persistSeen();
      render();
    }
  });
  panel.querySelector('#jmbMarkAllRead').addEventListener('click',markAllRead);
  render();
}

function persistSeen(){
  try{localStorage.setItem(seenKey(currentUid),JSON.stringify([...seenBroadcasts].slice(-100)))}
  catch{}
}

function unreadCount(){
  return personal.filter(item=>item.status!=='read').length+
    broadcasts.filter(item=>!seenBroadcasts.has(item.id)).length;
}

function formatDate(item){
  const ms=timestamp(item.createdAt);
  return ms?new Date(ms).toLocaleString():'Just now';
}

function render(){
  if(!uiReady)return;
  const count=unreadCount();
  const badge=document.getElementById('jmbNotificationCount');
  const button=document.getElementById('jmbNotificationBell');
  const list=document.getElementById('jmbNotificationList');
  const unread=document.getElementById('jmbNotificationUnread');
  const summary=document.getElementById('jmbNotificationSummary');
  if(!badge||!button||!list)return;
  badge.textContent=count>99?'99+':String(count);
  badge.hidden=count===0;
  button.setAttribute('aria-label',count?count+' unread JMB HUB notifications':'JMB HUB notifications');
  if(unread)unread.textContent=count?count+' unread update'+(count===1?'':'s'):'You are all caught up.';
  if(summary)summary.textContent=personal.length+' personal · '+broadcasts.length+' announcements';

  const items=[
    ...personal.map(item=>({...item,kind:'personal'})),
    ...broadcasts.map(item=>({...item,kind:'broadcast'}))
  ].sort((a,b)=>timestamp(b.createdAt)-timestamp(a.createdAt)).slice(0,40);
  if(!items.length){
    list.innerHTML='<div class="jmb-notification-empty"><span>✦</span><b>No notifications yet</b><p>Admin updates and important JMB HUB announcements will appear here.</p></div>';
    return;
  }
  list.innerHTML=items.map(item=>{
    const isUnread=item.kind==='personal'?item.status!=='read':!seenBroadcasts.has(item.id);
    const type=['success','warning','update','event'].includes(item.type)?item.type:'info';
    const icon={success:'✓',warning:'!',update:'↻',event:'✦',info:'i'}[type];
    const action=item.kind==='personal'
      ?(isUnread?'<button type="button" data-notice-action data-kind="personal" data-id="'+esc(item.id)+'">Mark read</button>':'<span class="jmb-notification-read">Read</span>')
      :(isUnread?'<button type="button" data-notice-action data-kind="broadcast" data-id="'+esc(item.id)+'">Dismiss</button>':'<span class="jmb-notification-read">Seen</span>');
    return '<article class="jmb-notification-item '+(isUnread?'is-unread':'')+'"><span class="jmb-notification-icon type-'+type+'">'+icon+'</span><div class="jmb-notification-content"><b>'+esc(item.title||'JMB HUB update')+'</b><p>'+esc(item.message||'You have a new JMB HUB update.')+'</p><small>'+esc(formatDate(item))+(item.kind==='broadcast'?' · Everyone':' · Personal')+'</small><div class="jmb-notification-item-action">'+action+'</div></div></article>';
  }).join('');
}

async function markAllRead(){
  const unread=personal.filter(item=>item.status!=='read');
  try{
    await Promise.all(unread.map(item=>updateDoc(doc(db,'userNotifications',currentUid,'items',item.id),{
      status:'read',readAt:serverTimestamp()
    })));
    broadcasts.forEach(item=>seenBroadcasts.add(item.id));
    persistSeen();
    render();
  }catch(error){
    console.warn('[JMBHUB] Mark-all-read failed.',error?.code||error?.message||error);
  }
}

let toastTimer=null;
function showToast(item,kind){
  const node=document.getElementById('jmbNotificationToast');
  if(!node||!item)return;
  clearTimeout(toastTimer);
  node.innerHTML='';
  const icon=document.createElement('span');
  icon.className='jmb-notification-toast-icon';
  icon.textContent=kind==='personal'?'✉':'🔔';
  const copy=document.createElement('div');
  copy.className='jmb-notification-toast-copy';
  const label=document.createElement('small');
  label.textContent=kind==='personal'?'NOTIFICATION FROM ADMIN':'JMB HUB ANNOUNCEMENT';
  const title=document.createElement('b');
  title.textContent=item.title||'JMB HUB update';
  const message=document.createElement('p');
  message.textContent=item.message||'You have a new update.';
  copy.append(label,title,message);
  const actions=document.createElement('div');
  actions.className='jmb-notification-toast-actions';
  const view=document.createElement('button');
  view.type='button';view.textContent='View';
  view.addEventListener('click',()=>{
    const panel=document.getElementById('jmbNotificationPanel');
    const bell=document.getElementById('jmbNotificationBell');
    if(panel&&bell){panel.hidden=false;bell.setAttribute('aria-expanded','true');render()}
    node.hidden=true;
  });
  const dismiss=document.createElement('button');
  dismiss.type='button';dismiss.textContent='×';dismiss.setAttribute('aria-label','Dismiss notification');
  dismiss.addEventListener('click',()=>{node.hidden=true});
  actions.append(view,dismiss);
  node.append(icon,copy,actions);
  node.hidden=false;
  toastTimer=setTimeout(()=>{node.hidden=true},9000);
}

function subscribeBroadcasts(){
  stopBroadcasts?.();stopBroadcasts=null;
  const q=query(collection(db,'announcements'),where('status','==','published'),limit(40));
  stopBroadcasts=onSnapshot(q,snapshot=>{
    const incoming=snapshot.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>timestamp(b.createdAt)-timestamp(a.createdAt));
    const previous=new Set(broadcasts.map(item=>item.id));
    broadcasts=incoming;
    const unseen=broadcasts.find(item=>!seenBroadcasts.has(item.id));
    if(!firstBroadcast&&unseen&&!previous.has(unseen.id)){
      seenBroadcasts.add(unseen.id);persistSeen();showToast(unseen,'broadcast');
    }else if(firstBroadcast&&unseen){
      // Show one latest unseen broadcast once on this browser/device.
      let last='';try{last=localStorage.getItem('jmbhub.broadcast-last-seen.'+(currentUid||'visitor'))||''}catch{}
      if(last&&last!==unseen.id){seenBroadcasts.add(unseen.id);persistSeen();showToast(unseen,'broadcast')}
      else if(!last&&unseen.createdAt&&Date.now()-timestamp(unseen.createdAt)<7*86400000){
        seenBroadcasts.add(unseen.id);persistSeen();showToast(unseen,'broadcast');
      }
      if(unseen.id){try{localStorage.setItem('jmbhub.broadcast-last-seen.'+(currentUid||'visitor'),unseen.id)}catch{}}
    }
    firstBroadcast=false;render();
  },error=>console.warn('[JMBHUB] Broadcast listener unavailable.',error?.code||error?.message||error));
}

function subscribePersonal(account){
  stopPersonal?.();stopPersonal=null;
  currentUid=account?.uid||'';
  seenBroadcasts=readSeen();
  personal=[];
  firstPersonal=true;
  if(account&&db){
    const q=query(collection(db,'userNotifications',account.uid,'items'),limit(40));
    stopPersonal=onSnapshot(q,snapshot=>{
      const incoming=snapshot.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>timestamp(b.createdAt)-timestamp(a.createdAt));
      const previous=new Set(personal.map(item=>item.id));
      personal=incoming;
      const latest=personal.find(item=>item.status!=='read'&&!previous.has(item.id));
      if(latest&&(!firstPersonal||Date.now()-timestamp(latest.createdAt)<7*86400000)){
        showToast(latest,'personal');
      }
      firstPersonal=false;render();
    },error=>console.warn('[JMBHUB] Personal notification listener unavailable.',error?.code||error?.message||error));
  }else{render()}
}

async function loadGlobalSiteContent(){
  if(!db||document.querySelector('.jmb-global-site-notice'))return;
  try{
    const snap=await getDoc(doc(db,'settings','siteContent'));
    if(!snap.exists())return;
    const data=snap.data()||{};
    if(data.enabled!==true||!String(data.message||'').trim())return;
    const version=timestamp(data.updatedAt)||String(data.message).length;
    const dismissKey='jmbhub.site-content-dismissed.'+version;
    try{if(sessionStorage.getItem(dismissKey)==='1')return}catch{}
    const banner=document.createElement('aside');
    banner.className='jmb-global-site-notice tone-'+(['success','warning'].includes(data.tone)?data.tone:'info');
    banner.setAttribute('role','status');
    const copy=document.createElement('div');
    const title=document.createElement('b');
    title.textContent=data.title||'JMB HUB notice';
    const message=document.createElement('p');
    message.textContent=data.message;
    copy.append(title,message);
    const close=document.createElement('button');
    close.type='button';close.textContent='×';close.setAttribute('aria-label','Dismiss site notice');
    close.addEventListener('click',()=>{
      try{sessionStorage.setItem(dismissKey,'1')}catch{}
      banner.remove();
    });
    banner.append(copy,close);
    document.body.prepend(banner);
  }catch(error){console.warn('[JMBHUB] Global site content unavailable.',error?.code||error?.message||error)}
}

function init(){
  if(!db)return;
  installStyles();
  buildUI();
  loadGlobalSiteContent();
  if(auth){
    onAuthStateChanged(auth,account=>{
      subscribePersonal(account);
      if(!broadcastsStarted){broadcastsStarted=true;subscribeBroadcasts()}
    });
  }else{
    broadcastsStarted=true;
    subscribeBroadcasts();
  }
}
init();
