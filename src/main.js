import { Chess } from 'chess.js';
import './style.css';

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
