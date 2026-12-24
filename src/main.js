import { Chess } from 'chess.js';
import { createClient } from '@supabase/supabase-js';
import './style.css';
import { initAcademy } from './academy.js';

const game = new Chess();
const $ = (selector) => document.querySelector(selector);
const boardEl = $('#board');
const statusEl = $('#status');
const evalEl = $('#evaluation');
const moveListEl = $('#move-list');
const engineStatusEl = $('#engine-status');
let selected = null;
let flipped = false;
let engine = null;
let engineReady = false;
let latestScore = null;
let analysisTimer = null;
let engineStarted = false;
let academySessionKey = null;

const symbols = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
};
const files = ['a','b','c','d','e','f','g','h'];
const pieceNames = { k: 'Rey', q: 'Dama', r: 'Torre', b: 'Alfil', n: 'Caballo', p: 'Peón' };

function renderBoard() {
  boardEl.innerHTML = '';
  const legal = selected ? game.moves({ square: selected, verbose: true }) : [];
  const targets = new Set(legal.map(move => move.to));
  const rows = flipped ? [7,6,5,4,3,2,1,0] : [0,1,2,3,4,5,6,7];
  const cols = flipped ? [7,6,5,4,3,2,1,0] : [0,1,2,3,4,5,6,7];

  rows.forEach((rankIndex, rowPosition) => cols.forEach((fileIndex, colPosition) => {
    const square = files[fileIndex] + (8 - rankIndex);
    const piece = game.get(square);
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'square ' + ((rankIndex + fileIndex) % 2 ? 'dark' : 'light');
    cell.setAttribute('aria-label', square + (piece ? ', ' + (piece.color === 'w' ? 'blancas ' : 'negras ') + pieceNames[piece.type] : ''));
    cell.dataset.square = square;
    if (rowPosition === 7) cell.dataset.file = files[fileIndex];
    if (colPosition === 0) cell.dataset.rank = String(8-rankIndex);
    if (selected === square) cell.classList.add('selected');
    if (targets.has(square)) cell.classList.add('legal-target');
    if (piece) {
      const glyph = document.createElement('span');
      glyph.className = 'piece ' + (piece.color === 'w' ? 'white-piece' : 'black-piece');
      glyph.textContent = symbols[piece.color][piece.type];
      cell.appendChild(glyph);
    }
    cell.addEventListener('click', () => onSquareClick(square));
    boardEl.appendChild(cell);
  }));
}

function onSquareClick(square) {
  const piece = game.get(square);
  if (selected) {
    const options = game.moves({ square: selected, verbose: true }).filter(move => move.to === square);
    if (options.length) {
      let promotion = 'q';
      if (options.some(move => move.promotion)) {
        const choice = window.prompt('Promoción: escribe q (dama), r (torre), b (alfil) o n (caballo).', 'q');
        promotion = ['q','r','b','n'].includes((choice || 'q').toLowerCase()) ? choice.toLowerCase() : 'q';
      }
      tryMove(selected, square, promotion);
      return;
    }
  }
  if (piece && piece.color === game.turn()) selected = square;
  else selected = null;
  renderBoard();
}

function tryMove(from, to, promotion = 'q') {
  try {
    const move = game.move({ from, to, promotion });
    if (!move) return;
    selected = null;
    renderAll();
    setStatus('Movimiento: ' + move.san);
    scheduleAnalysis();
  } catch {
    selected = null;
    renderBoard();
  }
}

function renderMoves() {
  const history = game.history();
  moveListEl.innerHTML = '';
  for (let i = 0; i < history.length; i += 2) {
    const row = document.createElement('div');
    row.className = 'move-row';
    const number = document.createElement('span');
    number.className = 'move-number';
    number.textContent = (i / 2 + 1) + '.';
    const white = document.createElement('span');
    white.textContent = history[i] || '';
    const black = document.createElement('span');
    black.textContent = history[i + 1] || '';
    row.append(number, white, black);
    moveListEl.appendChild(row);
  }
  moveListEl.scrollTop = moveListEl.scrollHeight;
}

function renderStatus() {
  if (game.isCheckmate()) setStatus('Jaque mate. Ganan las ' + (game.turn() === 'w' ? 'negras' : 'blancas') + '.');
  else if (game.isDraw()) setStatus('Partida tablas.');
  else if (game.isCheck()) setStatus('Jaque. Juegan ' + (game.turn() === 'w' ? 'blancas' : 'negras') + '.');
  else setStatus('Juegan ' + (game.turn() === 'w' ? 'blancas' : 'negras') + '.');
}
function setStatus(text) { statusEl.textContent = text; }
function renderAll() { renderBoard(); renderMoves(); renderStatus(); }

function startEngine() {
  if (engineStarted) return;
  engineStarted = true;
  const workerUrl = new URL('engine/stockfish-19-lite-single.js', document.baseURI);
  try {
    engine = new Worker(workerUrl);
    engine.onmessage = ({ data }) => {
      const line = String(data);
      if (line === 'uciok') engine.postMessage('isready');
      if (line === 'readyok') {
        engineReady = true;
        engineStatusEl.textContent = 'Stockfish listo';
        scheduleAnalysis();
      }
      if (line.startsWith('info ') && line.includes(' score ')) {
        const cp = line.match(/score cp (-?\d+)/);
        const mate = line.match(/score mate (-?\d+)/);
        if (cp) latestScore = Number(cp[1]) / 100;
        if (mate) latestScore = 'M' + mate[1];
        if (latestScore !== null) evalEl.textContent = typeof latestScore === 'number' ? (latestScore > 0 ? '+' : '') + latestScore.toFixed(2) : latestScore;
      }
      if (line.startsWith('bestmove ')) {
        const best = line.split(/\s+/)[1];
        $('#best-move').textContent = best && best !== '(none)' ? best : '—';
      }
    };
    engine.onerror = () => { engineStatusEl.textContent = 'Motor no disponible'; };
    engine.postMessage('uci');
    engine.postMessage('setoption name Threads value 1');
    engine.postMessage('setoption name Hash value 32');
  } catch {
    engineStatusEl.textContent = 'No se pudo iniciar Stockfish';
  }
}

function scheduleAnalysis() {
  clearTimeout(analysisTimer);
  if (!engineReady || !engine) return;
  analysisTimer = setTimeout(() => {
    latestScore = null;
    $('#best-move').textContent = '…';
    engine.postMessage('stop');
    engine.postMessage('position fen ' + game.fen());
    engine.postMessage('go movetime 650');
  }, 250);
}

$('#new-game').addEventListener('click', () => { game.reset(); selected = null; renderAll(); scheduleAnalysis(); });
$('#undo').addEventListener('click', () => { game.undo(); selected = null; renderAll(); scheduleAnalysis(); });
$('#flip').addEventListener('click', () => { flipped = !flipped; renderBoard(); });
$('#analyze').addEventListener('click', () => {
  if (!engineReady) return;
  engine.postMessage('stop');
  engine.postMessage('position fen ' + game.fen());
  engine.postMessage('go depth 16');
  engineStatusEl.textContent = 'Analizando…';
});
$('#load-fen').addEventListener('click', () => {
  const fen = window.prompt('Pega aquí una posición FEN:');
  if (!fen) return;
  try { game.load(fen); selected = null; renderAll(); scheduleAnalysis(); }
  catch { window.alert('La posición FEN no es válida.'); }
});
$('#load-pgn').addEventListener('click', () => {
  const pgn = window.prompt('Pega aquí el contenido PGN:');
  if (!pgn) return;
  try { game.loadPgn(pgn); selected = null; renderAll(); scheduleAnalysis(); }
  catch { window.alert('No se pudo leer el PGN. Comprueba su formato.'); }
});

renderAll();
startEngine();

const supabase=createClient('https://nscdpfmgceoknrkjcoic.supabase.co','sb_publishable_v4H4lOrYqDXKI3gbbmZprw_k5cYLF5c');
const authForms=document.querySelector('#auth-forms'),authMessage=document.querySelector('#auth-message'),accountPanel=document.querySelector('#account-panel'),workspace=document.querySelector('#workspace');
function authNotice(t,k=''){authMessage.textContent=t;authMessage.className='auth-message'+(k?' '+k:'');}
async function renderAccount(session){
 if(!session?.user){authForms.hidden=false;accountPanel.hidden=true;workspace.hidden=true;authNotice('Conéctate o crea una cuenta nueva.');return;}
 const u=session.user,{data:member,error}=await supabase.from('admin_users').select('role').eq('user_id',u.id).maybeSingle();
 if(error){authNotice('No se pudo consultar el perfil. Actualiza la página.','error');return;}
 const admin=member?.role==='admin';authForms.hidden=true;accountPanel.hidden=false;workspace.hidden=false;
 document.querySelector('#account-title').textContent=(u.user_metadata?.display_name||u.email)+(admin?' · Administrador':'');
 document.querySelector('#account-description').textContent=admin?'Cuenta administradora activa. El registro de alumnos está habilitado.':'Cuenta de alumno activa.';
 authNotice(admin?'Acceso de administración confirmado.':'Sesión iniciada correctamente.','success');
 if(!window.__chessEngineStarted){window.__chessEngineStarted=true;startEngine();}
 const sessionKey=u.id+':'+admin;
 if(academySessionKey!==sessionKey){academySessionKey=sessionKey;await initAcademy(supabase,u,admin);}
}
document.querySelector('#login-form').addEventListener('submit',async e=>{e.preventDefault();authNotice('Comprobando…');const {data,error}=await supabase.auth.signInWithPassword({email:document.querySelector('#login-email').value.trim(),password:document.querySelector('#login-password').value});if(error){authNotice(error.message,'error');return;}await renderAccount(data.session);});
document.querySelector('#signup-form').addEventListener('submit',async e=>{e.preventDefault();const display_name=document.querySelector('#signup-name').value.trim(),email=document.querySelector('#signup-email').value.trim(),password=document.querySelector('#signup-password').value;if(password.length<8){authNotice('La contraseña debe tener al menos 8 caracteres.','error');return;}authNotice('Creando tu cuenta…');const {data,error}=await supabase.auth.signUp({email,password,options:{data:{display_name},emailRedirectTo:location.origin+location.pathname}});if(error){authNotice(error.message,'error');return;}if(data.session)await renderAccount(data.session);else{authNotice('Registro recibido. Revisa tu correo y confirma la dirección. Después vuelve e inicia sesión.','success');document.querySelector('#signup-form').reset();}});
document.querySelector('#logout').addEventListener('click',async()=>{const {error}=await supabase.auth.signOut();if(error){authNotice(error.message,'error');return;}await renderAccount(null);});
supabase.auth.onAuthStateChange((_e,session)=>{queueMicrotask(()=>renderAccount(session));});
supabase.auth.getSession().then(({data,error})=>{if(error)authNotice('No se pudo recuperar la sesión.','error');else renderAccount(data.session);});
