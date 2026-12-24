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
let renderGeneration=0;
let rendering=false;

function authNotice(message,kind=''){
  authMessage.textContent=message;
  authMessage.className='auth-message'+(kind?' '+kind:'');
}
function withTimeout(promise,label,ms=15000){
  let timer;
  return Promise.race([
    promise,
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label)),ms);})
  ]).finally(()=>clearTimeout(timer));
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
  authNotice('Acceso correcto. Cargando tu cuenta…');
  const result=await withTimeout(
    supabase.from('admin_users').select('role').eq('user_id',user.id).maybeSingle(),
    'La consulta de permisos no respondió. La sesión sigue guardada; vuelve a cargar la página.'
  );
  if(generation!==renderGeneration)return;
  if(result.error){
    authNotice('La sesión se inició, pero no se pudo consultar el rol: '+result.error.message,'error');
    return;
  }
  const admin=result.data?.role==='admin';
  authForms.hidden=true; accountPanel.hidden=false; workspace.hidden=false;
  document.querySelector('#account-title').textContent=(user.user_metadata?.display_name||user.email)+(admin?' · Administrador':'');
  document.querySelector('#account-description').textContent=admin?'Cuenta administradora activa. Solo esta cuenta tiene permisos de administración.':'Cuenta de alumno activa.';
  const sessionKey=user.id+':'+admin;
  if(academySessionKey!==sessionKey){
    academySessionKey=sessionKey;
    try{
      await withTimeout(initAcademy(supabase,user,admin),'La cuenta se abrió, pero el temario tardó demasiado en cargar.',25000);
    }catch(error){
      academySessionKey=null;
      authNotice('Sesión iniciada. Error al cargar el contenido: '+error.message,'error');
      return;
    }
  }
  if(generation===renderGeneration) authNotice(admin?'Acceso de administración confirmado.':'Sesión iniciada correctamente.','success');
}
async function renderSafely(session){
  if(rendering)return;
  rendering=true;
  try{await renderAccount(session);}
  catch(error){authNotice('No se pudo completar el acceso: '+error.message,'error');}
  finally{rendering=false;}
}
document.querySelector('#login-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const button=event.currentTarget.querySelector('button[type="submit"]');
  if(button)button.disabled=true;
  authNotice('Comprobando…');
  try{
    const {data,error}=await withTimeout(supabase.auth.signInWithPassword({
      email:document.querySelector('#login-email').value.trim(),
      password:document.querySelector('#login-password').value
    }),'La conexión con el servicio de acceso no respondió. Comprueba internet y vuelve a intentarlo.');
    if(error){authNotice(error.message,'error');return;}
    await renderSafely(data.session);
  }catch(error){authNotice(error.message,'error');}
  finally{if(button)button.disabled=false;}
});
document.querySelector('#signup-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const display_name=document.querySelector('#signup-name').value.trim();
  const email=document.querySelector('#signup-email').value.trim();
  const password=document.querySelector('#signup-password').value;
  if(password.length<8){authNotice('La contraseña debe tener al menos 8 caracteres.','error');return;}
  authNotice('Creando tu cuenta…');
  try{
    const {data,error}=await withTimeout(supabase.auth.signUp({email,password,options:{data:{display_name},emailRedirectTo:location.origin+location.pathname}}),'La conexión con el servicio de registro no respondió.');
    if(error){authNotice(error.message,'error');return;}
    if(data.session) await renderSafely(data.session);
    else {authNotice('Registro recibido. Revisa tu correo y confirma la dirección. Después vuelve e inicia sesión.','success');document.querySelector('#signup-form').reset();}
  }catch(error){authNotice(error.message,'error');}
});
document.querySelector('#logout').addEventListener('click',async()=>{
  try{
    const {error}=await supabase.auth.signOut();
    if(error){authNotice(error.message,'error');return;}
    academySessionKey=null;
    await renderSafely(null);
  }catch(error){authNotice(error.message,'error');}
});

// Restauramos la sesión fuera de onAuthStateChange. No hacemos consultas a
// Supabase desde el callback de Auth, para evitar bloqueos del mutex de sesión.
(async()=>{
  try{
    const {data,error}=await withTimeout(supabase.auth.getSession(),'No se pudo recuperar la sesión guardada. Recarga la página.');
    if(error)throw error;
    await renderSafely(data.session);
  }catch(error){
    authNotice('No se pudo recuperar la sesión: '+error.message,'error');
  }
})();
