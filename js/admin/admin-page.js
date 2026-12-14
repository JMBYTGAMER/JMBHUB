import {guard} from '../core/auth-guard.js?v=20261214-rbac-roles-5';
import {app,db,backendReady} from '../core/firebase.js';
import {
  collection,getDocs,query,orderBy,limit,doc,updateDoc,serverTimestamp,
  arrayUnion,setDoc,getDoc,addDoc,where
} from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js';
import {toast,esc} from '../core/ui.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
document.querySelector('main.page')?.classList.add('admin-console-page');

let user;
let owner = false;
let primaryOwner = false;
let cachedLogs = [];
let cachedServices = {};
let functionsModule = null;

const ROLE_LABELS = {
  owner:'Owner','co-owner':'Co-owner',admin:'Administrator',
  'junior-admin':'Junior Admin','sub-admin':'Sub-admin',manager:'Manager',
  'senior-staff':'Senior Staff','it-staff':'IT Staff',staff:'Staff',
  'junior-staff':'Junior Staff','trial-staff':'Trial Staff',member:'Member'
};
const ROLE_KEYS=Object.keys(ROLE_LABELS);
const ROLE_PERMISSIONS={
  owner:{adminConsole:true,ticketsRead:true,ticketsManage:true,suggestionsRead:true,suggestionsManage:true,logsRead:true,usersRead:true,servicesManage:true,securityManage:true,coinsManage:true,birthdayManage:true,notificationsManage:true,contentManage:true},
  'co-owner':{adminConsole:true,ticketsRead:true,ticketsManage:true,suggestionsRead:true,suggestionsManage:true,logsRead:true,usersRead:true,servicesManage:true,securityManage:true,coinsManage:true,birthdayManage:true,notificationsManage:true,contentManage:true},
  admin:{adminConsole:true,ticketsRead:true,ticketsManage:true,suggestionsRead:true,suggestionsManage:true,logsRead:true,coinsManage:true,notificationsManage:true},
  'junior-admin':{adminConsole:true,ticketsRead:true,suggestionsRead:true,logsRead:true},
  'sub-admin':{adminConsole:true,ticketsRead:true,ticketsManage:true,suggestionsRead:true,suggestionsManage:true,logsRead:true},
  manager:{adminConsole:true,ticketsRead:true,ticketsManage:true,suggestionsRead:true,suggestionsManage:true},
  'senior-staff':{adminConsole:true,ticketsRead:true,ticketsManage:true,suggestionsRead:true},
  'it-staff':{adminConsole:true,logsRead:true},
  staff:{adminConsole:true,ticketsRead:true},
  'junior-staff':{adminConsole:true,ticketsRead:true},
  'trial-staff':{adminConsole:true,ticketsRead:true},
  member:{}
};
const can=permission=>Boolean(owner||user?.permissions?.[permission]===true);
const PERMISSION_LABELS={
 ticketsRead:'View support tickets',ticketsManage:'Reply and update tickets',
 suggestionsRead:'View suggestions',suggestionsManage:'Review suggestions',
 logsRead:'View activity and advanced logs',usersRead:'View account directory',
 servicesManage:'Manage services and maintenance',securityManage:'Manage security settings',
 coinsManage:'Manage JMB Coins and perks',birthdayManage:'Manage birthday settings',
 notificationsManage:'Send broadcast and personal notifications',contentManage:'Manage global site content',
 adminConsole:'Open Admin Console'
};
function roleOptions(selected){
  return ROLE_KEYS.map(key=>'<option value="'+key+'" '+(key===selected?'selected':'')+'>'+ROLE_LABELS[key]+'</option>').join('');
}
function renderPermissionControls(uid,role,stored={}){
  if(['owner','co-owner'].includes(role))return '<small class="muted">Owner-level role: full access.</small>';
  return '<details class="role-permissions"><summary>Customize permissions</summary><div class="role-permission-grid">'+
    Object.entries(PERMISSION_LABELS).map(([key,label])=>{
      const checked=Object.prototype.hasOwnProperty.call(stored,key)?stored[key]===true:ROLE_PERMISSIONS[role]?.[key]===true;
      return '<label><input type="checkbox" data-role-permission="'+key+'" data-uid="'+esc(uid)+'" '+(checked?'checked':'')+'><span>'+label+'</span></label>';
    }).join('')+'</div></details>';
}

function setHTML(selector, html){
  const el = $(selector);
  if(el) el.innerHTML = html;
}
function setText(selector, value){
  const el = $(selector);
  if(el) el.textContent = value;
}
function showSection(id){
  $$('.admin-section').forEach(s => s.classList.add('hide'));
  const section = $(id);
  if(section) section.classList.remove('hide');
}
function errorText(e){
  return esc(e?.message || 'Unknown error');
}

async function init(){
  user = await guard();
  owner = Boolean(user?.owner);
  primaryOwner = Boolean(user?.emailMatchesOwner && user?.emailVerified);

  if(!user?.admin){
    if(user?.emailMatchesOwner&&!user?.emailVerified){
      alert('JMB HUB recognised the owner email, but Firebase says it is not verified yet. Open Firebase Authentication, verify jobinmathewbiju@gmail.com, then sign out and sign in again.');
    }else if(!user?.emailMatchesOwner){
      alert('Owner access was not detected. The account currently signed in is: '+(user?.email||'unknown')+'. Sign out and choose '+(user?.configuredOwnerEmail||'the configured owner email')+' when signing in.');
    }else{
      alert('This account does not currently have JMB HUB admin permissions.');
    }
    location.replace('dashboard.html');
    return;
  }

  const gate = $('#ownerGate');
  if(gate){
    gate.textContent = owner
      ? 'Owner access recognized — full console enabled.'
      : 'Admin access recognized — support console enabled.';
    gate.className = 'notice online';
  }

  setText('#adminRole', ROLE_LABELS[user.role] || (owner ? 'Owner' : 'Admin'));
  const tabPermissions={tickets:'ticketsRead',suggestions:'suggestionsRead',logs:'logsRead',users:'usersRead',services:'servicesManage',security:'securityManage',coins:'coinsManage',birthday:'birthdayManage',notifications:'notificationsManage'};
  document.querySelectorAll('.admin-tab').forEach(el=>{
    const permission=tabPermissions[el.dataset.tab];
    el.classList.toggle('hide',!owner&&(!permission||!can(permission)));
  });
  document.querySelectorAll('[data-owner-tab]').forEach(el=>el.classList.toggle('hide',!owner&&!can(el.dataset.tab==='services'?'servicesManage':el.dataset.tab==='security'?'securityManage':'birthdayManage')));

  bindUI();
  await Promise.allSettled([
    loadTickets(),
    loadSuggestions(),
    loadServices(),
    loadBirthdayAnnouncement()
  ]);
}

function bindUI(){
  $('#closeModal')?.addEventListener('click', closeModal);
  $('#adminModal')?.addEventListener('click', e => {
    if(e.target.id === 'adminModal') closeModal();
  });

  $('#refreshTickets')?.addEventListener('click', loadTickets);
  $('#refreshSuggestions')?.addEventListener('click', loadSuggestions);
  $('#refreshLogs')?.addEventListener('click', loadLogs);
  $('#refreshUsers')?.addEventListener('click', loadUsers);
  $('#replayLogs')?.addEventListener('click', replayLogs);
  $('#logFilter')?.addEventListener('change', renderLogs);
  $('#saveTelemetry')?.addEventListener('click', saveTelemetry);
  $('#save')?.addEventListener('click', saveServices);
  $('#saveBirthdayAnnouncement')?.addEventListener('click', saveBirthdayAnnouncement);
  $('#giveCoins')?.addEventListener('click', giveCoins);
  $('#sendAdminNotification')?.addEventListener('click',sendAdminNotification);
  $('#notificationAudience')?.addEventListener('change',()=>{
    $('#notificationRecipientWrap')?.classList.toggle('hide',$('#notificationAudience').value!=='user');
  });
  $('#notificationRecipientWrap')?.classList.add('hide');
  const personalOption=$('#notificationAudience option[value="user"]');
  if(personalOption)personalOption.disabled=!can('usersRead');
  document.querySelector('.admin-site-content')?.classList.toggle('hide',!can('contentManage'));
  $('#saveSiteContent')?.addEventListener('click',saveSiteContent);
  $('#refreshAnnouncements')?.addEventListener('click',loadAdminAnnouncements);
  loadSiteContent();
  bindBirthdayControls();

  $$('.admin-tab').forEach(button => {
    button.addEventListener('click', async () => {
      const tab = button.dataset.tab;
      const required={tickets:'ticketsRead',suggestions:'suggestionsRead',logs:'logsRead',users:'usersRead',services:'servicesManage',security:'securityManage',coins:'coinsManage',birthday:'birthdayManage',notifications:'notificationsManage'}[tab];
      if(!owner&&(!required||!can(required))){
        toast('Your assigned JMB HUB role does not have permission for this section.');
        return;
      }

      $$('.admin-tab').forEach(x => x.classList.remove('btn-primary'));
      $$('.admin-tab').forEach(x => x.classList.add('btn-ghost'));
      button.classList.remove('btn-ghost');
      button.classList.add('btn-primary');

      const map = {
        tickets:'#adminTickets',
        suggestions:'#adminSuggestions',
        logs:'#adminLogs',
        users:'#adminUsers',
        services:'#adminServices',
        security:'#adminSecurity',
        coins:'#adminCoins',
        birthday:'#adminBirthday',
        notifications:'#adminNotifications'
      };
      showSection(map[tab]);

      if(tab === 'logs') await loadLogs();
      if(tab === 'users') await loadUsers();
      if(tab === 'security') await loadTelemetry();
      if(tab === 'services') await loadServices();
      if(tab === 'notifications') await loadAdminAnnouncements();
    });
  });
}

function bindBirthdayControls(){
  const music=window.JMBMusic;
  const slider=$('#birthdayVolume');
  const value=$('#birthdayVolumeValue');
  const status=$('#birthdaySoundStatus');
  if(!slider||!music)return;

  const renderVolume=()=>{
    const percent=Math.round(music.volume*100);
    slider.value=String(percent);
    if(value)value.textContent=percent+'%';
  };
  const setVolume=percent=>{
    music.setVolume(Math.max(0,Math.min(100,Number(percent)))/100);
    renderVolume();
    if(status)status.textContent='Volume set to '+Math.round(music.volume*100)+'% on this device.';
  };

  slider.addEventListener('input',()=>setVolume(slider.value));
  $$('[data-volume-preset]').forEach(button=>{
    button.addEventListener('click',()=>setVolume(button.dataset.volumePreset));
  });
  $('#birthdayVolumeDown')?.addEventListener('click',()=>setVolume(Math.round(music.volume*100)-5));
  $('#birthdayVolumeUp')?.addEventListener('click',()=>setVolume(Math.round(music.volume*100)+5));

  $('#birthdayPlay')?.addEventListener('click',()=>{
    const started=music.birthdaySong();
    if(status)status.textContent=started
      ?'🎶 Happy Birthday is playing. Use Stop whenever you want to end it.'
      :'This browser could not start audio. Check its sound settings and try again.';
  });
  $('#birthdayStop')?.addEventListener('click',()=>{
    music.stopBirthday();
    if(status)status.textContent='Birthday music stopped.';
  });
  $('#birthdayTest')?.addEventListener('click',()=>{
    music.notify();
    if(status)status.textContent='Sound test played at '+Math.round(music.volume*100)+'% volume.';
  });
  renderVolume();
}

async function loadTickets(){
  const rows = $('#adminTicketRows');
  if(!rows) return;
  if(!can('ticketsRead')){rows.innerHTML='<tr><td colspan="6" class="empty">Your role does not include ticket access.</td></tr>';return;}

  if(!backendReady || !db){
    rows.innerHTML = '<tr><td colspan="6" class="empty">Firebase is unavailable.</td></tr>';
    return;
  }

  try{
    const snap = await getDocs(
      query(collection(db,'tickets'), orderBy('createdAt','desc'), limit(100))
    );

    const openCount = snap.docs.filter(d => (d.data().status || 'open') !== 'closed').length;
    setText('#ticketCount', String(openCount));

    if(snap.empty){
      rows.innerHTML = '<tr><td colspan="6" class="empty">No tickets yet.</td></tr>';
      return;
    }

    rows.innerHTML = snap.docs.map(d => {
      const x = d.data();
      return `<tr>
        <td>${esc(d.id.slice(0,8))}</td>
        <td>${esc(x.email || x.uid || 'User')}</td>
        <td>${esc(x.subject || '')}</td>
        <td><span class="pill">${esc(x.status || 'open')}</span></td>
        <td>${x.createdAt?.toDate ? esc(x.createdAt.toDate().toLocaleString()) : '—'}</td>
        <td><button class="btn btn-ghost ticket-open" data-id="${esc(d.id)}">Open</button></td>
      </tr>`;
    }).join('');

    $$('.ticket-open').forEach(button => {
      button.addEventListener('click', () => {
        const snapDoc = snap.docs.find(d => d.id === button.dataset.id);
        if(snapDoc) openTicket(snapDoc.id, snapDoc);
      });
    });
  }catch(e){
    rows.innerHTML = `<tr><td colspan="6" class="empty">Could not load tickets: ${errorText(e)}</td></tr>`;
  }
}

function openTicket(id, snapDoc){
  const x=snapDoc.data();
  const modal=$('#adminModal');
  const body=$('#modalBody');
  if(!modal||!body)return;
  const replies=Array.isArray(x.replies)?x.replies:[];
  const history=replies.length
    ?replies.map(r=>`<div class="card" style="margin-top:8px"><b>${esc(r.from||'Admin')}</b><p class="muted">${esc(r.message||'')}</p></div>`).join('')
    :'<p class="muted">No replies yet.</p>';
  let markup=`<div class="notice"><b>${esc(x.email||'User')}</b><p>${esc(x.message||'')}</p></div>
    <div style="margin-top:12px"><div class="eyebrow">REPLIES</div>${history}</div>`;
  if(can('ticketsManage')){
    markup+=`<div class="form-grid" style="margin-top:12px">
      <div class="field"><label>Status</label><select id="ticketStatus"><option value="open">Open</option><option value="pending">Pending</option><option value="closed">Closed</option></select></div>
      <div class="field"><label>Reply</label><input id="ticketReply" maxlength="1000" placeholder="Write a reply to the user"></div>
    </div><div class="actions"><button class="btn btn-primary" id="saveTicket">Save Ticket</button></div>`;
  }else{
    markup+='<div class="notice">Read-only ticket access. Your role cannot change status or send replies.</div>';
  }
  body.innerHTML=markup;
  setText('#modalTitle',x.subject||'Support ticket');
  if($('#ticketStatus'))$('#ticketStatus').value=x.status||'open';
  modal.classList.remove('hide');
  if(!can('ticketsManage'))return;
  $('#saveTicket')?.addEventListener('click',async()=>{
    const button=$('#saveTicket');
    button.disabled=true;
    try{
      const status=$('#ticketStatus').value;
      const reply=$('#ticketReply').value.trim();
      const data={status,updatedAt:serverTimestamp(),updatedBy:user.uid};
      if(reply)data.replies=arrayUnion({
        from:user.email||(owner?'Owner':'Admin'),
        message:reply.slice(0,1000),
        createdAt:new Date().toISOString()
      });
      await updateDoc(doc(db,'tickets',id),data);
      closeModal();
      toast('Ticket updated','good');
      await loadTickets();
    }catch(e){
      toast('Could not update ticket: '+(e?.message||'Unknown error'));
    }finally{button.disabled=false}
  });
}
function closeModal(){
  $('#adminModal')?.classList.add('hide');
}

async function loadSuggestions(){
  const list = $('#suggestionRows');
  if(!list) return;
  if(!can('suggestionsRead')){list.innerHTML='<div class="empty">Your role does not include suggestion access.</div>';return;}

  if(!backendReady || !db){
    list.innerHTML = '<div class="notice">Firebase is unavailable.</div>';
    return;
  }

  try{
    const snap = await getDocs(
      query(collection(db,'suggestions'), orderBy('createdAt','desc'), limit(100))
    );

    if(snap.empty){
      list.innerHTML = '<div class="empty">No suggestions yet.</div>';
      return;
    }

    list.innerHTML = snap.docs.map(d => {
      const x = d.data();
      return `<article class="card" style="margin-top:10px">
        <div class="section-title">
          <div>
            <b>${esc(x.email || 'User')}</b>
            <p class="muted">${x.createdAt?.toDate ? esc(x.createdAt.toDate().toLocaleString()) : '—'}</p>
          </div>
          <span class="pill">${esc(x.status || 'new')}</span>
        </div>
        <p>${esc(x.text || '')}</p>
        ${x.status === 'reviewed'
          ? '<span class="pill">✓ Reviewed</span>'
          : (can('suggestionsManage')?`<button class="btn btn-ghost suggestion-done" data-id="${esc(d.id)}">Mark reviewed</button>`:'<span class="pill">Read only</span>')}
      </article>`;
    }).join('');

    $$('.suggestion-done').forEach(button => {
      button.addEventListener('click', async () => {
        button.disabled = true;
        try{
          await updateDoc(doc(db,'suggestions',button.dataset.id),{
            status:'reviewed',
            reviewedBy:user.uid,
            reviewedAt:serverTimestamp()
          });
          toast('Suggestion marked reviewed','good');
          await loadSuggestions();
        }catch(e){
          button.disabled = false;
          toast('Could not update suggestion: ' + (e?.message || 'Unknown error'));
        }
      });
    });
  }catch(e){
    list.innerHTML = `<div class="notice">Could not load suggestions: ${errorText(e)}</div>`;
  }
}

async function loadLogs(){
  if(!can('logsRead')){setHTML('#logRows','<tr><td colspan="6" class="empty">Your role does not include log access.</td></tr>');return;}
  if(!backendReady || !db){
    setHTML('#logRows','<tr><td colspan="6" class="empty">Firebase is unavailable.</td></tr>');
    return;
  }

  try{
    const snap = await getDocs(
      query(collection(db,'logs'), orderBy('createdAt','desc'), limit(250))
    );
    cachedLogs = snap.docs.map(d => ({id:d.id,...d.data()}));
    setText('#logCount', String(cachedLogs.length));
    renderLogs();
  }catch(e){
    setHTML('#logRows', `<tr><td colspan="6" class="empty">Could not load logs: ${errorText(e)}</td></tr>`);
  }
}

function renderLogs(){
  const filter = $('#logFilter')?.value || '';
  const rows = filter ? cachedLogs.filter(x => x.event === filter) : cachedLogs;

  setHTML('#logRows', rows.length
    ? rows.slice(0,150).map(x => `<tr>
        <td>${x.createdAt?.toDate ? esc(x.createdAt.toDate().toLocaleString()) : '—'}</td>
        <td>${esc(x.uid || '')}</td>
        <td>${esc(x.event || '')}</td>
        <td>${esc(x.page || '')}</td>
        <td>${esc(x.target || x.game || '')}</td>
        <td><span class="pill">${esc(x.mode || 'normal')}</span></td>
      </tr>`).join('')
    : '<tr><td colspan="6" class="empty">No logs for this filter.</td></tr>');
}

function replayLogs(){
  const canvas = $('#replayCanvas');
  if(!canvas) return;
  const ctx = canvas.getContext('2d');
  const points = cachedLogs.filter(
    x => x.event === 'pointer_click' && Number.isFinite(x.x) && Number.isFinite(x.y)
  );

  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle = '#090d18';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.strokeStyle = 'rgba(255,255,255,.07)';

  for(let x=0;x<canvas.width;x+=45){
    ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,canvas.height);ctx.stroke();
  }
  for(let y=0;y<canvas.height;y+=45){
    ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(canvas.width,y);ctx.stroke();
  }

  if(!points.length){
    setText('#replayStatus','No extreme click points found. Set Extreme mode first.');
    return;
  }

  setText('#replayStatus',`Replaying ${points.length} normalized click points — visual map only.`);
  let i=0;

  const step=()=>{
    if(i>=points.length) return;
    const p=points[i++];
    const x=p.x*canvas.width;
    const y=p.y*canvas.height;

    ctx.beginPath();
    ctx.arc(x,y,9,0,Math.PI*2);
    ctx.fillStyle='rgba(124,92,255,.8)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x,y,22,0,Math.PI*2);
    ctx.strokeStyle='rgba(0,212,255,.3)';
    ctx.stroke();

    const next=points[i];
    const delay=next ? Math.max(25,Math.min(180,(next.at||p.at)-p.at||60)) : 80;
    setTimeout(step,delay);
  };
  step();
}

async function loadUsers(){
  const rows = $('#userRows');
  if(!rows) return;

  if(!can('usersRead')){
    rows.innerHTML='<tr><td colspan="6" class="empty">Your role does not include account-directory access.</td></tr>';
    return;
  }

  /* First try the secure server-side Auth directory. It needs Cloud Functions. */
  if(app){
    try{
      if(!functionsModule){
        functionsModule = await import('https://www.gstatic.com/firebasejs/12.1.0/firebase-functions.js');
      }
      const fn = functionsModule.getFunctions(app,'asia-south1');
      const call = functionsModule.httpsCallable(fn,'listUsers');
      const res = await call({});
      const users = res.data?.users || [];
      await attachStaffRoles(users);
      renderUsers(users);
      return;
    }catch(e){
      /* Functions are optional on Spark. Fall back to the secure Firestore profile directory. */
      console.info('[JMBHUB] Auth user list unavailable; using profile directory.',e?.message||e);
    }
  }

  try{
    const snap=await getDocs(query(collection(db,'profiles'),orderBy('lastSeenAt','desc'),limit(200)));
    const users=snap.docs.map(d=>{
      const x=d.data();
      return {
        uid:d.id,
        email:x.email||'',
        displayName:x.displayName||'',
        photoURL:x.photoURL||'',
        emailVerified:Boolean(x.emailVerified),
        lastSignInAt:x.lastSeenAt?.toDate?.()?.toISOString?.()||'',
        admin:false
      };
    });
    await attachStaffRoles(users);
    setText('#userCount',String(users.length));
    if(!users.length){
      rows.innerHTML='<tr><td colspan="6" class="empty">No portal profiles yet. Users appear here after they sign in.</td></tr>';
      return;
    }
    rows.innerHTML=users.map(x=>`<tr>
      <td data-label="Email">${esc(x.email||'—')}</td>
      <td data-label="Name">${esc(x.displayName||'—')}</td>
      <td data-label="Verified">${x.emailVerified?'✓':'—'}</td>
      <td data-label="Last sign-in">${esc(x.lastSignInAt?new Date(x.lastSignInAt).toLocaleString():'—')}</td>
      <td data-label="Role"><span class="pill">${x.uid===user.uid?'Owner':'Member'}</span></td>
      <td data-label="Status"><span class="pill">Unknown</span><span class="pill">Server account controls unavailable</span></td>
    </tr>`).join('');
  }catch(e){
    rows.innerHTML=`<tr><td colspan="6" class="empty">Could not load the account directory: ${errorText(e)}</td></tr>`;
    setText('#userCount','—');
  }
}

async function attachStaffRoles(users){
  if(!can('usersRead')||!db)return;
  try{
    const snap=await getDocs(collection(db,'staffRoles'));
    const roles=new Map(snap.docs.map(d=>[d.id,d.data()||{}]));
    users.forEach(item=>{
      const data=roles.get(item.uid)||{};
      item.staffRole=data.role||'';
      item.staffPermissions=data.permissions&&typeof data.permissions==='object'?data.permissions:{};
    });
  }catch(error){
    console.warn('[JMBHUB] Could not read the staff role directory.',error?.code||error?.message||error);
  }
}

function renderUsers(users){
  const rows=$('#userRows');if(!rows)return;
  setText('#userCount',String(users.length));
  rows.innerHTML=users.length?users.map(x=>{
   const self=x.uid===user.uid,blocked=x.disabled===true;
   const selectedRole=self?(user.role||'owner'):(x.staffRole||(x.role&&ROLE_LABELS[x.role]?x.role:x.admin?'admin':'member'));
   const label=ROLE_LABELS[selectedRole]||'Member';
   return `<tr>
    <td data-label="Email">${esc(x.email||'—')}</td>
    <td data-label="Name">${esc(x.displayName||'—')}</td>
    <td data-label="Verified">${x.emailVerified?'✓ Verified':'Not verified'}</td>
    <td data-label="Last sign-in">${esc(x.lastSignInAt?new Date(x.lastSignInAt).toLocaleString():'—')}</td>
    <td data-label="Role"><span class="pill">${esc(label)}</span>${self?'':(primaryOwner?'<div class="admin-user-actions"><select class="tool-input role-select" data-uid="'+esc(x.uid)+'">'+roleOptions(selectedRole)+'</select><button class="btn btn-primary save-role-btn" data-uid="'+esc(x.uid)+'">Save role</button></div>'+renderPermissionControls(x.uid,selectedRole,x.staffPermissions||{}):'<small class="muted">Role: '+esc(label)+'</small>')}</td>
    <td data-label="Status"><span class="pill ${blocked?'account-blocked':'account-active'}">${blocked?'⛔ Blocked':'● Active'}</span>
      ${self||!owner?'':'<div class="admin-user-actions"><button class="btn '+(blocked?'btn-primary':'danger-btn')+' block-user-btn" data-uid="'+esc(x.uid)+'" data-blocked="'+(blocked?'false':'true')+'">'+(blocked?'Unblock':'Block account')+'</button></div>'}
    </td>
   </tr>`;
  }).join(''):'<tr><td colspan="6" class="empty">No accounts returned.</td></tr>';
  document.querySelectorAll('.role-select').forEach(select=>select.addEventListener('change',()=>{
    const template=ROLE_PERMISSIONS[select.value]||{};
    document.querySelectorAll('.role-permission-grid input[data-uid="'+select.dataset.uid+'"]').forEach(input=>{
      input.checked=template[input.dataset.rolePermission]===true;
    });
  }));
  $('.save-role-btn').forEach(button=>button.addEventListener('click',()=>setRole(button.dataset.uid,$('.role-select[data-uid="'+button.dataset.uid+'"]')?.value||'member')));
  $('.block-user-btn').forEach(button=>button.addEventListener('click',()=>setUserBlocked(button.dataset.uid,button.dataset.blocked==='true')));
}

async function setRole(uid,role){
  if(!primaryOwner||!db||uid===user.uid)return;
  if(!ROLE_PERMISSIONS[role]){toast('Choose a valid JMB HUB role.');return}
  const button=$$('.save-role-btn').find(el=>el.dataset.uid===uid);
  if(button){button.disabled=true;button.textContent='Saving…'}
  try{
    if(!primaryOwner)throw new Error('Only the primary owner can change staff roles.');
    const profile=await getDoc(doc(db,'profiles',uid));
    const p=profile.exists()?profile.data():{};
    const selectedPermissions={};
    if(['owner','co-owner'].includes(role)){
      Object.keys(PERMISSION_LABELS).forEach(key=>selectedPermissions[key]=true);
    }else{
      document.querySelectorAll('.role-permission-grid input[data-uid="'+uid+'"]').forEach(input=>{selectedPermissions[input.dataset.rolePermission]=input.checked});
      if(!Object.keys(selectedPermissions).length)Object.assign(selectedPermissions,ROLE_PERMISSIONS[role]||{});
    }
    await setDoc(doc(db,'staffRoles',uid),{
      uid,email:String(p.email||'').slice(0,254),displayName:String(p.displayName||'').slice(0,80),
      role,permissions:selectedPermissions,updatedBy:user.uid,updatedAt:serverTimestamp()
    },{merge:true});
    toast((ROLE_LABELS[role]||role)+' role saved. Ask the user to refresh JMB HUB.','good');
    await loadUsers();
  }catch(e){
    console.error('[JMBHUB] Role update failed',e);
    toast('Could not save role ('+(e?.code||'unknown')+'): '+(e?.message||'Check Firestore role permissions.'));
  }finally{if(button){button.disabled=false;button.textContent='Save role'}}
}
async function setUserBlocked(uid,blocked){
 if(!owner||!app)return;
 const message=blocked
  ?'Block this JMB HUB account? Firebase sign-in will be disabled and Firestore access will be denied.'
  :'Restore this JMB HUB account? The user will need to sign in again.';
 if(!confirm(message))return;
 let reason='Account access updated by the owner.';
 if(blocked){
  const entered=prompt('Optional reason for this block (not shown publicly):','Community safety or account protection');
  if(entered===null)return;
  reason=entered.trim().slice(0,180)||reason;
 }
 try{
  if(!functionsModule)functionsModule=await import('https://www.gstatic.com/firebasejs/12.1.0/firebase-functions.js');
  const fn=functionsModule.getFunctions(app,'asia-south1');
  const result=await functionsModule.httpsCallable(fn,'setUserBlocked')({uid,blocked,reason});
  toast(result.data?.disabled?'Account blocked. Database access is denied too.':'Account restored. The user must sign in again.','good');
  await loadUsers();
 }catch(e){toast('Could not update account access: '+(e?.message||'Deploy the latest Firebase Functions and rules.'))}
}

async function giveCoins(){
  if(!can('coinsManage')||!app){toast('Your JMB HUB role does not have coin-management access.');return}
  const email=$('#coinTargetEmail')?.value.trim();
  const amount=Number($('#coinGrantAmount')?.value);
  const reason=($('#coinGrantReason')?.value||'Admin reward').trim();
  const status=$('#coinGrantStatus');
  const button=$('#giveCoins');
  if(!email||!email.includes('@')){toast('Enter the user account email.');return}
  if(!Number.isFinite(amount)||amount<=0){toast('Enter a positive coin amount.');return}
  button.disabled=true;
  try{
    if(!functionsModule)functionsModule=await import('https://www.gstatic.com/firebasejs/12.1.0/firebase-functions.js');
    const fnc=functionsModule.getFunctions(app,'asia-south1');
    const res=await functionsModule.httpsCallable(fnc,'adminGiveCoins')({email,amount,reason});
    if(status){status.textContent=`Gift notification sent to ${res.data?.email||email}. They must open their inbox and collect ${res.data?.amount||amount} virtual JMB Coins.`;status.classList.remove('hide')}
    window.JMBMusic?.notify?.();
    toast('Reward notification sent','good');
    $('#coinGrantAmount').value='';
  }catch(e){console.error('[JMBHUB] adminGiveCoins failed',e);toast('Could not give coins ('+(e?.code||'unknown')+'): '+(e?.message||'Check Firebase Functions logs.'))}
  finally{button.disabled=false}
}

async function loadTelemetry(){
  if(!can('securityManage') || !backendReady || !db) return;
  try{
    const snap=await getDoc(doc(db,'settings','telemetry'));
    const mode=snap.exists()?snap.data().mode:'normal';
    if(['low','normal','extreme'].includes(mode)) $('#telemetryMode').value=mode;
  }catch(e){
    toast('Could not load logging settings');
  }
}

async function saveTelemetry(){
  if(!can('securityManage') || !db) return;
  const mode=$('#telemetryMode')?.value || 'normal';
  try{
    await setDoc(doc(db,'settings','telemetry'),{
      mode,
      updatedBy:user.uid,
      updatedAt:serverTimestamp()
    },{merge:true});
    sessionStorage.setItem('jmb-telemetry-mode',mode);
    toast('Logging mode saved','good');
  }catch(e){
    toast('Could not save logging mode: ' + (e?.message || 'Unknown error'));
  }
}

async function sendAdminNotification(){
  if(!can('notificationsManage')||!db){toast('Your role cannot send notifications.');return}
  const title=($('#notificationTitle')?.value||'').trim().slice(0,90);
  const message=($('#notificationMessage')?.value||'').trim().slice(0,700);
  const type=$('#notificationType')?.value||'info';
  const audience=$('#notificationAudience')?.value||'all';
  const status=$('#notificationSendStatus');
  const button=$('#sendAdminNotification');
  if(!title||!message){toast('Add a title and message first.');return}
  if(audience==='user'&&!can('usersRead')){toast('Your role also needs account-directory permission to message one user.');return}
  button.disabled=true;button.textContent='Sending…';
  try{
    if(audience==='all'){
      await addDoc(collection(db,'announcements'),{
        title,message,type,audience:'all',status:'published',
        createdBy:user.uid,createdAt:serverTimestamp()
      });
      if(status)status.textContent='Broadcast published. Signed-in users and visitors will see it in JMB HUB.';
      toast('Announcement sent to everyone.','good');
    }else{
      const email=($('#notificationRecipient')?.value||'').trim().toLowerCase();
      if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email))throw new Error('Enter a valid registered user email.');
      const matches=await getDocs(query(collection(db,'profiles'),where('email','==',email),limit(2)));
      if(matches.empty)throw new Error('No registered JMB HUB profile was found for that email.');
      if(matches.size>1)throw new Error('More than one profile matched. Please contact support.');
      const target=matches.docs[0];
      await addDoc(collection(db,'userNotifications',target.id,'items'),{
        uid:target.id,title,message,type,status:'unread',
        createdAt:serverTimestamp(),fromEmail:user.email||''
      });
      if(status)status.textContent='Personal notification sent to '+email+'.';
      toast('Personal notification sent.','good');
    }
    $('#notificationTitle').value='';
    $('#notificationMessage').value='';
    await loadAdminAnnouncements();
  }catch(error){
    console.error('[JMBHUB] Notification send failed',error);
    if(status)status.textContent='Could not send: '+(error?.message||'Unknown error');
    toast('Could not send notification: '+(error?.message||'Check Firestore rules.'));
  }finally{button.disabled=false;button.textContent='Send notification'}
}

async function loadAdminAnnouncements(){
  const box=$('#adminAnnouncementHistory');
  if(!box||!db)return;
  if(!can('notificationsManage')){box.textContent='Your role does not include notification management.';return}
  try{
    const snap=await getDocs(query(collection(db,'announcements'),where('status','==','published'),limit(30)));
    if(snap.empty){box.innerHTML='<p class="muted">No announcements have been published yet.</p>';return}
    const recent=[...snap.docs].sort((a,b)=>(b.data().createdAt?.toMillis?.()||0)-(a.data().createdAt?.toMillis?.()||0)).slice(0,15);
    box.innerHTML=recent.map(d=>{
      const x=d.data();
      const date=x.createdAt?.toDate?.()?.toLocaleString?.()||'Recently';
      return '<article class="admin-announcement-row"><div><b>'+esc(x.title||'JMB HUB update')+'</b><p>'+esc(x.message||'')+'</p><small>'+esc(date)+' · '+esc(x.type||'info')+'</small></div><span class="pill">Published</span></article>';
    }).join('');
  }catch(error){
    box.textContent='Could not load announcement history: '+(error?.message||'Check notification permissions.');
  }
}

async function loadSiteContent(){
  const fields=['#siteContentEnabled','#siteContentTitle','#siteContentMessage','#siteContentTone'];
  if(!db||!fields.every(selector=>$(selector)))return;
  try{
    const snap=await getDoc(doc(db,'settings','siteContent'));
    const x=snap.exists()?snap.data():{};
    $('#siteContentEnabled').value=x.enabled?'on':'off';
    $('#siteContentTitle').value=x.title||'JMB HUB notice';
    $('#siteContentMessage').value=x.message||'';
    $('#siteContentTone').value=['info','success','warning'].includes(x.tone)?x.tone:'info';
  }catch(error){toast('Could not load global site content: '+(error?.message||'Check Firestore rules.'))}
}

async function saveSiteContent(){
  if(!can('contentManage')||!db){toast('Your role cannot manage global site content.');return}
  const enabled=$('#siteContentEnabled')?.value==='on';
  const title=($('#siteContentTitle')?.value||'JMB HUB notice').trim().slice(0,90);
  const message=($('#siteContentMessage')?.value||'').trim().slice(0,500);
  const tone=$('#siteContentTone')?.value||'info';
  try{
    await setDoc(doc(db,'settings','siteContent'),{
      enabled,title,message,tone,updatedBy:user.uid,updatedAt:serverTimestamp()
    },{merge:true});
    toast(enabled?'Global site message published.':'Global site message turned off.','good');
  }catch(error){toast('Could not save global site content: '+(error?.message||'Check Firestore rules.'))}
}

async function loadServices(){
  if(!can('servicesManage') || !db) return;

  try{
    const snap=await getDoc(doc(db,'settings','portal'));
    if(snap.exists() && snap.data().services){
      cachedServices=snap.data().services;
    }else{
      cachedServices={};
    }
  }catch{
    cachedServices={};
  }

  $$('.service-select').forEach(select=>{
    const item=cachedServices[select.dataset.key];
    select.value=item?.enabled === false ? 'off' : 'on';
  });

  $$('.service-message').forEach(input=>{
    const item=cachedServices[input.dataset.key];
    if(item?.message) input.value=item.message;
  });
  try{
    const portalSnap=await getDoc(doc(db,'settings','portal'));
    const m=portalSnap.exists()?portalSnap.data().maintenance:null;
    if($('#maintenanceEnabled')) $('#maintenanceEnabled').value=m?.enabled?'on':'off';
    if($('#maintenanceMessage')&&m?.message) $('#maintenanceMessage').value=m.message;
  }catch{}
}

async function loadBirthdayAnnouncement(){
  if(!db)return;
  try{
    const snap=await getDoc(doc(db,'settings','birthdayAnnouncement'));
    const x=snap.exists()?snap.data():{};
    if($('#birthdayAnnouncementEnabled'))$('#birthdayAnnouncementEnabled').value=x.enabled?'on':'off';
    if($('#birthdayAnnouncementDate'))$('#birthdayAnnouncementDate').value=x.date||'2026-10-29';
    if($('#birthdayAnnouncementTitle'))$('#birthdayAnnouncementTitle').value=x.title||'Happy Birthday! 🎉';
    if($('#birthdayAnnouncementMessage'))$('#birthdayAnnouncementMessage').value=x.message||'';
  }catch(e){console.warn('[JMBHUB] Birthday settings could not load',e?.message||e)}
}

async function saveBirthdayAnnouncement(){
  if(!can('birthdayManage')||!db)return;
  const enabled=$('#birthdayAnnouncementEnabled')?.value==='on';
  const date=$('#birthdayAnnouncementDate')?.value||'';
  const title=($('#birthdayAnnouncementTitle')?.value||'Happy Birthday! 🎉').trim().slice(0,90);
  const message=($('#birthdayAnnouncementMessage')?.value||'').trim().slice(0,400);
  if(enabled&&!/^\\d{4}-\\d{2}-\\d{2}$/.test(date)){toast('Choose a valid announcement date.');return}
  try{
    await setDoc(doc(db,'settings','birthdayAnnouncement'),{enabled,date,title,message,updatedBy:user.uid,updatedAt:serverTimestamp()},{merge:true});
    toast(enabled?'Birthday announcement saved. It will appear on the selected date.':'Birthday announcement turned off.','good');
  }catch(e){toast('Could not save birthday announcement: '+(e?.message||'Check Firestore rules.'))}
}

async function saveServices(){
  if(!can('servicesManage') || !db) return;

  const services={};
  $$('.service-select').forEach(select=>{
    const key=select.dataset.key;
    const input=document.querySelector(`.service-message[data-key="${key}"]`);
    services[key]={
      enabled:select.value==='on',
      message:(input?.value || '').trim().slice(0,180)
    };
  });

  try{
    const maintenance={
      enabled:$('#maintenanceEnabled')?.value==='on',
      message:($('#maintenanceMessage')?.value||'JMBHUB is temporarily in full maintenance mode. Please check back soon.').trim().slice(0,180)
    };
    await setDoc(doc(db,'settings','portal'),{
      services,
      maintenance,
      updatedBy:user.uid,
      updatedAt:serverTimestamp()
    },{merge:true});

    localStorage.setItem('jmb-service-settings',JSON.stringify(services));
    cachedServices=services;
    toast('Service settings saved','good');
  }catch(e){
    toast('Could not save service settings: ' + (e?.message || 'Unknown error'));
  }
}

init().catch(e=>{
  console.error('[JMBHUB admin]',e);
  const gate=$('#ownerGate');
  if(gate){
    gate.textContent='Admin console failed to initialize: ' + (e?.message || 'Unknown error');
    gate.className='notice danger';
  }
});
