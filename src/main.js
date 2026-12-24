import { createClient } from '@supabase/supabase-js';
import './style.css';
import { initAcademy } from './academy.js';

const supabase=createClient('https://nscdpfmgceoknrkjcoic.supabase.co','sb_publishable_v4H4lOrYqDXKI3gbbmZprw_k5cYLF5c');
const authForms=document.querySelector('#auth-forms');
const authMessage=document.querySelector('#auth-message');
const accountPanel=document.querySelector('#account-panel');
const workspace=document.querySelector('#workspace');
let academySessionKey=null;

function authNotice(message,kind=''){
  authMessage.textContent=message;
  authMessage.className='auth-message'+(kind?' '+kind:'');
}
async function renderAccount(session){
  if(!session?.user){
    authForms.hidden=false; accountPanel.hidden=true; workspace.hidden=true;
    academySessionKey=null;
    authNotice('Conéctate o crea una cuenta nueva.');
    return;
  }
  const user=session.user;
  const {data:member,error}=await supabase.from('admin_users').select('role').eq('user_id',user.id).maybeSingle();
  if(error){authNotice('No se pudo consultar el perfil. Actualiza la página.','error');return;}
  const admin=member?.role==='admin';
  authForms.hidden=true; accountPanel.hidden=false; workspace.hidden=false;
  document.querySelector('#account-title').textContent=(user.user_metadata?.display_name||user.email)+(admin?' · Administrador':'');
  document.querySelector('#account-description').textContent=admin?'Cuenta administradora activa. El registro de alumnos está habilitado.':'Cuenta de alumno activa.';
  authNotice(admin?'Acceso de administración confirmado.':'Sesión iniciada correctamente.','success');
  const sessionKey=user.id+':'+admin;
  if(academySessionKey!==sessionKey){
    academySessionKey=sessionKey;
    await initAcademy(supabase,user,admin);
  }
}
document.querySelector('#login-form').addEventListener('submit',async event=>{
  event.preventDefault(); authNotice('Comprobando…');
  const {data,error}=await supabase.auth.signInWithPassword({
    email:document.querySelector('#login-email').value.trim(),
    password:document.querySelector('#login-password').value
  });
  if(error){authNotice(error.message,'error');return;}
  await renderAccount(data.session);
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
  if(data.session) await renderAccount(data.session);
  else {authNotice('Registro recibido. Revisa tu correo y confirma la dirección. Después vuelve e inicia sesión.','success');document.querySelector('#signup-form').reset();}
});
document.querySelector('#logout').addEventListener('click',async()=>{
  const {error}=await supabase.auth.signOut();
  if(error){authNotice(error.message,'error');return;}
  await renderAccount(null);
});
supabase.auth.onAuthStateChange((_event,session)=>{queueMicrotask(()=>renderAccount(session));});
supabase.auth.getSession().then(({data,error})=>{
  if(error) authNotice('No se pudo recuperar la sesión.','error');
  else renderAccount(data.session);
});
