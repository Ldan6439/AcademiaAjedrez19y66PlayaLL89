import { createClient } from '@supabase/supabase-js';
import './style.css';
import { initAcademy } from './academy.js';

// La sesión se conserva en el almacenamiento local del navegador.
const supabase=createClient(
  'https://nscdpfmgceoknrkjcoic.supabase.co',
  'sb_publishable_v4H4lOrYqDXKI3gbbmZprw_k5cYLF5c',
  {auth:{
    persistSession:true,
    autoRefreshToken:true,
    detectSessionInUrl:true,
    storage:window.localStorage
  }}
);
const authForms=document.querySelector('#auth-forms');
const authMessage=document.querySelector('#auth-message');
const accountPanel=document.querySelector('#account-panel');
const workspace=document.querySelector('#workspace');
let academySessionKey=null;
let renderQueue=Promise.resolve();
let renderGeneration=0;

function authNotice(message,kind=''){
  authMessage.textContent=message;
  authMessage.className='auth-message'+(kind?' '+kind:'');
}
async function renderAccount(session){
  const generation=++renderGeneration;
  if(!session?.user){
    authForms.hidden=false; accountPanel.hidden=true; workspace.hidden=true;
    academySessionKey=null;
    authNotice('Conéctate o crea una cuenta nueva.');
    return;
  }
  const user=session.user;
  const {data:member,error}=await supabase.from('admin_users').select('role').eq('user_id',user.id).maybeSingle();
  if(generation!==renderGeneration)return;
  if(error){authNotice('No se pudo consultar el perfil. Comprueba tu conexión e inténtalo de nuevo.','error');return;}
  const admin=member?.role==='admin';
  authForms.hidden=true; accountPanel.hidden=false; workspace.hidden=false;
  document.querySelector('#account-title').textContent=(user.user_metadata?.display_name||user.email)+(admin?' · Administrador':'');
  document.querySelector('#account-description').textContent=admin?'Cuenta administradora activa. Solo esta cuenta tiene permisos de administración.':'Cuenta de alumno activa.';
  authNotice(admin?'Acceso de administración confirmado.':'Sesión iniciada correctamente.','success');
  const sessionKey=user.id+':'+admin;
  if(academySessionKey!==sessionKey){
    academySessionKey=sessionKey;
    await initAcademy(supabase,user,admin);
  }
}
function queueSessionRender(session){
  renderQueue=renderQueue.then(()=>renderAccount(session)).catch(error=>{
    authNotice('No se pudo cargar la academia: '+error.message,'error');
  });
  return renderQueue;
}
document.querySelector('#login-form').addEventListener('submit',async event=>{
  event.preventDefault(); authNotice('Comprobando…');
  const {data,error}=await supabase.auth.signInWithPassword({
    email:document.querySelector('#login-email').value.trim(),
    password:document.querySelector('#login-password').value
  });
  if(error){authNotice(error.message,'error');return;}
  await queueSessionRender(data.session);
});
document.querySelector('#signup-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const display_name=document.querySelector('#signup-name').value.trim();
  const email=document.querySelector('#signup-email').value.trim();
  const password=document.querySelector('#signup-password').value;
  if(password.length<8){authNotice('La contraseña debe tener al menos 8 caracteres.','error');return;}
  authNotice('Creando tu cuenta…');
  const {data,error}=await supabase.auth.signUp({email,password,options:{data:{display_name},emailRedirectTo:location.origin+location.pathname}});
  if(error){authNotice(error.message,'error');return;}
  if(data.session) await queueSessionRender(data.session);
  else {authNotice('Registro recibido. Revisa tu correo y confirma la dirección. Después vuelve e inicia sesión.','success');document.querySelector('#signup-form').reset();}
});
document.querySelector('#logout').addEventListener('click',async()=>{
  const {error}=await supabase.auth.signOut();
  if(error){authNotice(error.message,'error');return;}
  academySessionKey=null;
  await queueSessionRender(null);
});

// Una sola fuente de verdad para la sesión: INITIAL_SESSION se emite
// cuando Supabase termina de restaurar el almacenamiento local. Evitamos
// competir con getSession() y renderizar dos estados iniciales distintos.
const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
  if(['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT','USER_UPDATED'].includes(event)){
    queueMicrotask(()=>queueSessionRender(session));
  }
});
window.addEventListener('pagehide',()=>subscription.unsubscribe(),{once:true});
