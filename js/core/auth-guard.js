import {auth,app,backendReady,db} from './firebase.js';
import {onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js';
import {doc,getDoc,setDoc,serverTimestamp} from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js';
import {APP_CONFIG} from '../config/app-config.js';
import {$,setText} from './ui.js';

async function applyUser(u){
  // Refresh the Firebase profile first. A user may have verified their email
  // after signing in, in which case the cached User object can be stale.
  try{await u.reload()}catch(error){console.warn('[JMBHUB] Could not refresh account profile.',error?.code||error?.message||error)}
  if(app){
    try{
      const {getFunctions,httpsCallable}=await import('https://www.gstatic.com/firebasejs/12.1.0/firebase-functions.js');
      const status=(await httpsCallable(getFunctions(app,'asia-south1'),'getMyAccountStatus')({})).data||{};
      const primaryOwnerSession=Boolean(u.emailVerified&&String(u.email||'').trim().toLowerCase()===String(APP_CONFIG.OWNER_EMAIL||'').trim().toLowerCase());
      if(status.disabled===true&&!primaryOwnerSession){await signOut(auth);location.replace('login.html?blocked=1');return null;}
    }catch(error){console.warn('[JMBHUB] Account status check unavailable.',error?.code||error?.message||error)}
  }
  let claims={};
  try{claims=(await u.getIdTokenResult(true)).claims||{}}catch{}
  // A visible admin menu is only a UI convenience. Firestore Rules and Cloud
  // Functions independently verify the identity on the server.
  const actualEmail=String(u.email||'').trim().toLowerCase();
  const configuredOwnerEmail=String(APP_CONFIG.OWNER_EMAIL||'').trim().toLowerCase();
  const emailMatchesOwner=Boolean(actualEmail&&configuredOwnerEmail&&actualEmail===configuredOwnerEmail);
  const verified=Boolean(u.emailVerified||claims.email_verified===true);
  let roleRecord={};
  if(db&&verified){
    try{
      const roleSnap=await getDoc(doc(db,'staffRoles',u.uid));
      if(roleSnap.exists())roleRecord=roleSnap.data()||{};
    }catch(error){
      console.warn('[JMBHUB] Staff role lookup unavailable.',error?.code||error?.message||error);
    }
  }
  const role=String(roleRecord.role||claims.role||(emailMatchesOwner?'owner':claims.admin===true?'admin':'member'));
  const hasStaffRole=Object.keys(roleRecord).length>0;
  const legacyAdmin=!hasStaffRole&&Boolean(claims.admin===true||claims.role==='admin');
  const storedPermissions=roleRecord.permissions&&typeof roleRecord.permissions==='object'?roleRecord.permissions:{};
  const permissions=hasStaffRole?storedPermissions:(legacyAdmin?{
    adminConsole:true,ticketsRead:true,ticketsManage:true,
    suggestionsRead:true,suggestionsManage:true,logsRead:true,
    coinsManage:true,notificationsManage:true
  }:storedPermissions);
  const owner=(emailMatchesOwner&&verified)||(verified&&['owner','co-owner'].includes(role));
  const admin=verified&&Boolean(owner||legacyAdmin||permissions.adminConsole===true);

  setText('userName',u.displayName||u.email?.split('@')[0]||'JMB User');
  setText('userEmail',u.email||'');
  const av=$('#userAvatar');
  if(av)av.textContent=(u.displayName||u.email||'J')[0].toUpperCase();

  document.querySelectorAll('[data-owner-only]').forEach(e=>e.classList.toggle('hide',!owner));
  document.querySelectorAll('[data-admin-only]').forEach(e=>e.classList.toggle('hide',!admin));

  if(db){
    setDoc(doc(db,'profiles',u.uid),{
      uid:u.uid,
      email:u.email||'',
      displayName:u.displayName||'',
      photoURL:u.photoURL||'',
      emailVerified:Boolean(u.emailVerified),
      lastSeenAt:serverTimestamp()
    },{merge:true}).catch(()=>{});
  }

  return {...u,owner,admin,role,permissions,legacyAdmin,claims,emailMatchesOwner,emailVerified:verified,configuredOwnerEmail};
}

export function guard(){
  if(!backendReady){
    location.replace('login.html');
    return new Promise(()=>{});
  }
  return new Promise(resolve=>{
    onAuthStateChanged(auth,async u=>{
      if(!u){const next=location.pathname.split('/').pop()+location.search+location.hash;location.href='login.html?next='+encodeURIComponent(next);return}
      const result=await applyUser(u);
      if(result)resolve(result);
    });
  });
}

export async function logout(){
  if(backendReady&&auth?.currentUser)await signOut(auth);
  localStorage.removeItem('jmb-demo-user');
  location.href='login.html';
}
