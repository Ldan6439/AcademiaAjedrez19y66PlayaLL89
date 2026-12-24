import { Chess } from 'chess.js';

const $ = (s) => document.querySelector(s);
const PIECES = { w:{k:'♔',q:'♕',r:'♖',b:'♗',n:'♘',p:'♙'}, b:{k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'} };
let supabase, currentUser, isAdmin=false, currentTopic=null, currentExercises=[], currentEvaluation=null, currentIndex=0, answeredIds=new Set();

function node(tag, cls, value) {
  const n=document.createElement(tag);
  if(cls) n.className=cls;
  if(value!==undefined) n.textContent=value;
  return n;
}
function notice(target, message, kind='') {
  const n=$(target); if(!n) return;
  n.textContent=message; n.className='auth-message'+(kind?' '+kind:'');
}
async function chunksUpsert(table, rows, conflict='id') {
  for(let i=0;i<rows.length;i+=75) {
    const batch=rows.slice(i,i+75);
    let result=await supabase.from(table).upsert(batch,{onConflict:conflict});
    if(result.error && (result.error.code==='42501' || result.error.status===401 || result.error.status===403)) {
      const {data,error:refreshError}=await supabase.auth.refreshSession();
      if(refreshError || !data.session || data.session.user.id!==currentUser?.id) {
        throw new Error(table+': se perdió la sesión de administrador durante la importación. Inicia sesión otra vez y reanuda la importación; los lotes ya guardados se conservarán.');
      }
      result=await supabase.from(table).upsert(batch,{onConflict:conflict});
    }
    if(result.error) throw new Error(table+': '+result.error.message);
  }
}
async function readImportFile(file) {
  const buffer=await file.arrayBuffer();
  let bytes=new Uint8Array(buffer);
  const isGzip=bytes.length>=2 && bytes[0]===0x1f && bytes[1]===0x8b;
  if(isGzip) {
    if(!('DecompressionStream' in window)) throw new Error('Este navegador no admite la descompresión del paquete. Actualiza Chrome e inténtalo de nuevo.');
    try {
      const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      bytes=new Uint8Array(await new Response(stream).arrayBuffer());
    } catch(err) {
      throw new Error('No se pudo descomprimir el paquete. Vuelve a descargar chess-academy-content-import.json.gz y selecciónalo sin abrirlo ni extraerlo.');
    }
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch(err) {
    throw new Error('El archivo seleccionado no contiene un paquete JSON válido. Selecciona directamente chess-academy-content-import.json.gz desde Descargas; no lo abras ni lo extraigas antes.');
  }
}
async function importCurriculum(pkg) {
  if(pkg.format!=='academia-chess-tutor-import-v1') throw new Error('El archivo no es un paquete de contenido válido para la academia.');
  const {data:{session},error:sessionError}=await supabase.auth.getSession();
  if(sessionError || !session || session.user.id!==currentUser?.id) throw new Error('La sesión de administrador no está disponible. Vuelve a iniciar sesión antes de importar.');
  const {data:adminRow,error:adminError}=await supabase.from('admin_users').select('role').eq('user_id',session.user.id).maybeSingle();
  if(adminError || adminRow?.role!=='admin') throw new Error('La base de datos no reconoce esta sesión como administradora. No se modificó el contenido.');

  const course={...pkg.course,title:'Academia de Ajedrez 19 y 66 Playa LL89',description:'Programa progresivo de ajedrez con lecciones ilustradas, demostraciones en tablero y ejercicios interactivos.',is_published:false};
  await chunksUpsert('courses',[course]);
  await chunksUpsert('levels',pkg.levels.map(x=>({...x,is_published:true})));
  await chunksUpsert('lessons',pkg.lessons.map(x=>({...x,is_published:true})));
  await chunksUpsert('theory_slides',pkg.theorySlides);
  const sourceCounts=new Map();
  for(const x of pkg.exercises) sourceCounts.set(String(x.source_id), (sourceCounts.get(String(x.source_id))||0)+1);
  const exercises=pkg.exercises.map(x=>({...x,source_id:sourceCounts.get(String(x.source_id))>1 ? `${x.source_id}:${x.id}` : x.source_id,is_published:true}));
  await chunksUpsert('exercises',exercises);
  await chunksUpsert('exercise_answer_keys',pkg.answerKeys,'exercise_id');
  const {error}=await supabase.from('courses').update({is_published:true}).eq('id',pkg.course.id);
  if(error) throw new Error('No se pudo publicar el curso: '+error.message);
  return pkg.sourceCounts;
}
function drawPosition(fen,onSquare=null,selectedSquare=null,markers={},selectedSquares=[],targets=[]) {
  if(!fen) return null;
  try {
    const chess=new Chess(fen);
    const board=node('div','mini-board');
    const files='abcdefgh';
    chess.board().forEach((rank,r)=>rank.forEach((piece,c)=>{
      const square=files[c]+(8-r);
      const classes=['mini-square',(r+c)%2?'dark':'light'];
      if(square===selectedSquare) classes.push('selected');
      if(selectedSquares.includes(square)) classes.push('square-picked');
      if(targets.includes(square)) classes.push('move-target');
      const cell=node(onSquare?'button':'div',classes.join(' '));
      if(onSquare) { cell.type='button'; cell.setAttribute('aria-label',square); cell.title=square; }
      if(piece) cell.append(node('span','mini-piece',PIECES[piece.color][piece.type]));
      if(markers[square]) { cell.dataset.marker=markers[square]; }
      if(onSquare) cell.addEventListener('click',()=>onSquare(square));
      board.appendChild(cell);
    }));
    return board;
  } catch { return node('p','muted','Posición FEN: '+fen); }
}
function makeAnswerInput(ex) {
  const wrap=node('div','answer-entry');
  const label=node('label','', 'Tu respuesta');
  const input=node('input','answer-input');
  input.autocomplete='off';
  input.required=true;
  const type=ex.exercise_type;
  if(type==='select-squares') input.placeholder='Ej.: e4 f6';
  else if(type==='move') input.placeholder='Movimiento SAN o UCI (ej.: Rd6 o d4d6)';
  else if(type==='sequence') input.placeholder='Movimientos separados por espacios (ej.: c4c8 c8a8)';
  else if(type==='setup-position'||type==='game') input.placeholder='FEN de la posición final';
  else if(type==='markers') input.placeholder='Casillas y signo: d6:+ d7:- b5:+';
  else if(type==='multiple-choice') input.placeholder='Escribe la opción elegida';
  else input.placeholder='Escribe tu respuesta';
  wrap.append(label,input);
  wrap.input=input;
  return wrap;
}
function renderExercise() {
  const view=$('#exercise-stage')||$('#topic-view');
  view.replaceChildren();
  const ex=currentExercises[currentIndex];
  if(!ex) { if(currentEvaluation?.status==='in_progress') renderPendingReview(); else renderTopicFinish(); return; }
  const total=currentEvaluation?.total_exercises||currentExercises.length;
  const alreadyAnswered=total-currentExercises.length;
  const progress=node('p','eyebrow',`Ejercicio ${alreadyAnswered+currentIndex+1} de ${total}`);
  const card=node('section','exercise-card');
  card.append(progress,node('h3','',ex.title||'Ejercicio'));
  if(ex.instructions) card.append(node('p','exercise-prompt',ex.instructions));

  const form=node('form','answer-form');
  const entry=makeAnswerInput(ex);
  const type=ex.exercise_type;
  const ctml=ex.exercise_data?.ctml;
  const ctmlAll=ctmlWalk({children:ctml?.frames||[]},[]);
  const sourceOptions=ctmlAll.filter(x=>x.tag==='options').flatMap(x=>(x.children||[]).filter(y=>y.tag==='option'));
  if(type==='multiple-choice' && sourceOptions.length) {
    const select=node('select','answer-input');
    const empty=node('option',''); empty.value=''; empty.textContent='Selecciona una respuesta'; select.append(empty);
    sourceOptions.forEach(x=>{const option=node('option','',x.text||''); option.value=x.text||''; select.append(option);});
    select.required=true; entry.input.replaceWith(select); entry.input=select;
  }
  const chosenSquares=[];
  const markerState={};
  let moveGame=null,selectedSquare=null,playedMoves=[];
  try { if(ex.position_fen && ['move','sequence','game'].includes(type)) moveGame=new Chess(ex.position_fen); } catch {}
  const interactive=['select-squares','markers','move','sequence','game'].includes(type);
  let boardHost=null;
  const promotionHost=node('div','promotion-choice');
  const updateMarkerInput=()=>{entry.input.value=Object.entries(markerState).map(([sq,mark])=>sq+':'+mark).join(' ');};
  const finishBoardMove=(to,promotion=null)=>{
    try {
      const args={from:selectedSquare,to};
      if(promotion) args.promotion=promotion;
      const move=moveGame.move(args);
      playedMoves.push(move.from+move.to+(move.promotion||''));
      if(type==='move') entry.input.value=move.san;
      if(type==='sequence') entry.input.value=playedMoves.join(' ');
      if(type==='game') entry.input.value=moveGame.fen();
      selectedSquare=null;
      promotionHost.replaceChildren();
      redrawBoard();
    } catch {}
  };
  const redrawBoard=()=>{
    if(!boardHost||!ex.position_fen)return;
    const targets=moveGame&&selectedSquare?moveGame.moves({square:selectedSquare,verbose:true}).map(m=>m.to):[];
    const board=drawPosition(moveGame?moveGame.fen():ex.position_fen,(square)=>{
      if(type==='select-squares'){
        const at=chosenSquares.indexOf(square);
        if(at>=0) chosenSquares.splice(at,1); else chosenSquares.push(square);
        entry.input.value=chosenSquares.join(' ');
        redrawBoard(); return;
      }
      if(type==='markers'){
        markerState[square]=markerState[square]==='+'?'-':markerState[square]==='-'?undefined:'+';
        if(!markerState[square]) delete markerState[square];
        updateMarkerInput(); redrawBoard(); return;
      }
      if(moveGame){
        const piece=moveGame.get(square);
        if(!selectedSquare){
          if(piece&&piece.color===moveGame.turn()) selectedSquare=square;
        } else {
          const legal=moveGame.moves({square:selectedSquare,verbose:true}).filter(m=>m.to===square);
          const promotions=legal.filter(m=>m.promotion);
          if(promotions.length) {
            promotionHost.replaceChildren(node('p','muted','Elige la pieza para coronar:'));
            [['q','Dama','♕'],['r','Torre','♖'],['b','Alfil','♗'],['n','Caballo','♘']].forEach(([code,label,symbol])=>{
              const choice=node('button','btn',symbol+' '+label);
              choice.type='button';
              choice.addEventListener('click',()=>finishBoardMove(square,code));
              promotionHost.append(choice);
            });
            return;
          }
          if(legal.length) finishBoardMove(square);
          else selectedSquare=piece&&piece.color===moveGame.turn()?square:null;
        }
        redrawBoard();
      }
    },selectedSquare,markerState,chosenSquares,targets);
    if(board) boardHost.replaceChildren(board);
  };
  if(ex.position_fen){
    boardHost=node('div','exercise-board-host');
    if(interactive) {
      card.append(boardHost);
      redrawBoard();
    } else {
      const board=drawPosition(ex.position_fen);
      if(board) card.append(board);
    }
  }
  const data=ex.exercise_data||{};
  if(ctml?.dialogue) {
    const intro=node('details','exercise-hint'); intro.append(node('summary','','Instrucciones originales'),node('p','',ctml.dialogue)); card.append(intro);
  }
  if(data.sourceType==='Opción múltiple' && data.optionsCount && !sourceOptions.length) {
    card.append(node('p','muted',`El archivo indica ${data.optionsCount} opciones, pero no se recuperaron sus alternativas.`));
  }
  if(data.hint) {
    const hint=node('details','exercise-hint'); hint.append(node('summary','','Pista'),node('p','',data.hint)); card.append(hint);
  }
  if(data.help) {
    const help=node('details','exercise-hint'); help.append(node('summary','','Ayuda'),node('p','',data.help)); card.append(help);
  }
  const sourceActionFrames=(action)=>ctmlAll.filter(x=>x.tag==='frame'&&x.attributes?.onbutton===action);
  sourceActionFrames('hint').forEach(frame=>{
    const detail=node('details','exercise-hint'); detail.append(node('summary','','Pista original de Chess Tutor')); renderCtmlBoardFrame(detail,frame); card.append(detail);
  });
  sourceActionFrames('help').forEach(frame=>{
    const detail=node('details','exercise-hint'); detail.append(node('summary','','Ayuda original de Chess Tutor')); renderCtmlBoardFrame(detail,frame); card.append(detail);
  });
  sourceActionFrames('answer').forEach(frame=>{
    const detail=node('details','exercise-hint'); detail.append(node('summary','','Ver solución original')); renderCtmlBoardFrame(detail,frame); card.append(detail);
  });
  if(ctmlAll.some(x=>x.tag==='board'&&x.attributes?.promotiongame==='true')) {
    card.append(node('p','muted','Ejercicio original de coronación: al llegar a la última fila puedes elegir dama, torre, alfil o caballo.'));
  }
  form.append(entry);
  form.append(promotionHost);
  if(interactive && ['select-squares','markers'].includes(type)) form.append(node('p','muted',type==='select-squares'?'Toca las casillas en el tablero o escribe sus nombres.':'Toca las casillas para alternar entre segura (+), no segura (-) y sin marca.'));
  if(['move','sequence','game'].includes(type) && moveGame) form.append(node('p','muted','Puedes resolverlo moviendo las piezas en el tablero. También puedes escribir la respuesta en el campo.'));
  const submit=node('button','btn primary','Comprobar respuesta'); submit.type='submit'; form.append(submit);
  const result=node('p','auth-message'); result.setAttribute('role','status'); form.append(result);
  form.addEventListener('submit',async ev=>{
    ev.preventDefault(); submit.disabled=true; result.textContent='Comprobando…';
    const raw=entry.input.value.trim();
    let answer={text:raw,choice:raw};
    if(type==='select-squares') answer={squares:raw.split(/[\s,;]+/).filter(Boolean)};
    if(type==='move') answer={move:raw,uci:playedMoves.at(-1)||''};
    if(type==='sequence') answer={moves:raw.split(/[\s,;]+/).filter(Boolean)};
    if(type==='setup-position') answer={fen:raw};
    if(type==='game') answer={fen:moveGame?moveGame.fen():raw,moves:playedMoves};
    if(type==='markers') answer={markers:raw.split(/[\s,;]+/).filter(Boolean).map(v=>({square:v.split(':')[0],mark:v.split(':')[1]||'+'}))};
    const {data,error}=await supabase.functions.invoke('topic-exercise',{body:{action:'submit',evaluation_id:currentEvaluation.id,exercise_id:ex.id,answer}});
    if(error||data?.error) { result.textContent=data?.error||error.message; result.className='auth-message error'; submit.disabled=false; return; }
    result.textContent=data.feedback+(data.explanation?' '+data.explanation:'');
    result.className='auth-message '+(data.correct?'success':'error');
    if(!data.correct && !data.skipped && !data.awaitingReview) {
      submit.disabled=false;
      let skip=form.querySelector('[data-skip-exercise]');
      if(!skip) {
        skip=node('button','btn','Pasar al siguiente ejercicio');
        skip.type='button'; skip.dataset.skipExercise='true';
        skip.addEventListener('click',async()=>{
          skip.disabled=true; submit.disabled=true; result.textContent='Registrando ejercicio omitido…';
          const {data:skipped,error:skipError}=await supabase.functions.invoke('topic-exercise',{body:{action:'submit',evaluation_id:currentEvaluation.id,exercise_id:ex.id,answer:{},skip:true}});
          if(skipError||skipped?.error){result.textContent=skipped?.error||skipError.message;result.className='auth-message error';skip.disabled=false;submit.disabled=false;return;}
          advanceExercise(skipped);
        });
        form.append(skip);
      }
      return;
    }
    advanceExercise(data);
  });
  function advanceExercise(data) {
    answeredIds.add(ex.id);
    currentEvaluation=data.evaluation || currentEvaluation;
    submit.remove();
    form.querySelector('[data-skip-exercise]')?.remove();
    const next=node('button','btn primary',data.completed?'Ver resultado':(currentIndex+1>=currentExercises.length?'Ver estado de revisión':'Siguiente ejercicio'));
    next.type='button'; next.addEventListener('click',()=>{
      if(data.completed) renderTopicFinish(data.evaluation);
      else { currentIndex++; renderExercise(); }
    });
    form.append(next);
  });
  card.append(form);
  view.append(card);
}
function renderPendingReview() {
  const view=$('#exercise-stage')||$('#topic-view'); view.replaceChildren();
  const box=node('section','panel result-panel');
  box.append(node('span','eyebrow','Respuestas enviadas'),node('h2','','Pendiente de revisión'));
  box.append(node('p','','Has terminado de responder los ejercicios de este tema. Algunas respuestas necesitan revisión del administrador antes de calcular la nota final.'));
  const btn=node('button','btn','Actualizar estado');
  btn.addEventListener('click',()=>openTopic(currentTopic));
  box.append(btn); view.append(box);
}
function renderTopicFinish(evaluation=currentEvaluation) {
  const view=$('#exercise-stage')||$('#topic-view'); view.replaceChildren();
  const passed=!!evaluation?.passed;
  const box=node('section','panel result-panel');
  box.append(node('span','eyebrow','Evaluación del tema'),node('h2','',passed?'Tema superado':'Debes repetir el tema'));
  box.append(node('p','score-large',`${evaluation?.percentage??0}%`));
  box.append(node('p','',`${evaluation?.correct_exercises??0} respuestas correctas de ${evaluation?.total_exercises??currentExercises.length}.`));
  box.append(node('p','',passed?'Has alcanzado el mínimo del 70 %. Puedes continuar al siguiente tema.':'No alcanzaste el 70 %. Debes volver a resolver todos los ejercicios de este tema.'));
  const btn=node('button','btn primary',passed?'Volver a los temas':'Repetir todo el tema');
  btn.addEventListener('click',()=>passed?loadCurriculum():openTopic(currentTopic));
  box.append(btn); view.append(box);
}
function unpackCtmlContent(content) {
  const open='[[CHESS_TUTOR_FRAMES]]', close='[[/CHESS_TUTOR_FRAMES]]';
  const a=(content||'').indexOf(open), b=(content||'').indexOf(close,a+open.length);
  if(a<0||b<0) return {text:content||'',frames:[]};
  try { return {text:content.slice(0,a).trim(),frames:JSON.parse(content.slice(a+open.length,b))}; }
  catch { return {text:content||'',frames:[]}; }
}
function ctmlWalk(item,out=[]) {
  if(!item)return out;
  out.push(item);
  (item.children||[]).forEach(x=>ctmlWalk(x,out));
  return out;
}
function renderCtmlBoardFrame(host,frame) {
  const all=ctmlWalk(frame,[]);
  all.filter(x=>x.tag==='board'&&x.text).forEach(x=>{
    const board=drawPosition(x.text);
    if(board) host.append(board);
  });
  all.filter(x=>['info','text'].includes(x.tag)&&x.text).forEach(x=>host.append(node('p',x.tag==='info'?'theory-text':'exercise-prompt',x.text)));
  all.filter(x=>x.tag==='markers'&&x.text).forEach(x=>{
    const kind=x.attributes?.type||'marca';
    const value=x.text.replace(/\s+/g,' ').trim();
    if(kind==='arrow') {
      const route=value.split(',').filter(Boolean).map(v=>v.match(/.{1,2}/g)?.join(' → ')||v).join(' · ');
      host.append(node('p','muted','Recorrido demostrado: '+route));
    } else host.append(node('p','muted',(kind==='text'?'Referencias del tablero: ':'Casillas marcadas: ')+value));
  });
  all.filter(x=>x.tag==='action'&&x.attributes?.type==='move'&&x.text).forEach(x=>host.append(node('p','muted','Movimiento demostrado: '+x.text)));
}
function renderCtmlLessonExtras(host,frames) {
  const nested=[];
  (frames||[]).forEach(f=>ctmlWalk(f,[]).filter(x=>x.tag==='frame'&&x.attributes?.onbutton).forEach(x=>nested.push(x)));
  const unique=new Set();
  nested.forEach(frame=>{
    const action=frame.attributes.onbutton;
    if(!['hint','help','answer','solution'].includes(action))return;
    const key=action+JSON.stringify(frame);
    if(unique.has(key))return; unique.add(key);
    const details=node('details','ctml-source-detail');
    details.append(node('summary','',action==='hint'?'Pista original':action==='help'?'Ayuda original':'Demostración de la solución'));
    renderCtmlBoardFrame(details,frame);
    host.append(details);
  });
}
async function openTopic(topic) {
  currentTopic=topic; currentIndex=0; answeredIds=new Set();
  const view=$('#topic-view'); view.replaceChildren(node('p','muted','Cargando teoría y ejercicios…'));
  const parentCategory=(topic.source_category||'').split(' > ').slice(0,2).join(' > ');
  const [{data:ownSlides,error:sErr},{data:allExercises,error:eErr},{data:theoryLessons,error:tErr}]=await Promise.all([
    supabase.from('theory_slides').select('*').eq('lesson_id',topic.id).order('sort_order'),
    supabase.from('exercises').select('*').eq('lesson_id',topic.id).eq('is_published',true).order('sort_order'),
    parentCategory ? supabase.from('lessons').select('id,title,source_category').like('source_category',parentCategory+'%') : Promise.resolve({data:[],error:null})
  ]);
  if(sErr||eErr||tErr){view.replaceChildren(node('p','auth-message error',sErr?.message||eErr?.message||tErr?.message));return;}
  const theoryIds=(theoryLessons||[]).filter(x=>/^AA Instructie/.test(x.title||'')).map(x=>x.id);
  let sharedSlides=[];
  if(theoryIds.length) {
    const {data,error}=await supabase.from('theory_slides').select('*').in('lesson_id',theoryIds).order('sort_order');
    if(error){view.replaceChildren(node('p','auth-message error',error.message));return;}
    sharedSlides=data||[];
  }
  const slideMap=new Map([...(sharedSlides||[]),...(ownSlides||[])].map(x=>[x.id,x]));
  const slides=Array.from(slideMap.values()).sort((a,b)=>(a.sort_order||0)-(b.sort_order||0));
  view.replaceChildren();
  const heading=node('section','topic-heading'); heading.append(node('span','eyebrow',topic.source_folder||''),node('h2','',topic.title));
  if(topic.source_category) heading.append(node('p','muted',topic.source_category));
  view.append(heading);
  if(slides?.length) {
    const theory=node('section','theory-list'); theory.append(node('h3','','Lección explicativa'));
    slides.forEach(slide=>{
      const item=node('article','theory-slide'); item.append(node('h4','',slide.title));
      const unpacked=unpackCtmlContent(slide.content||'');
      if(slide.position_fen) { const board=drawPosition(slide.position_fen); if(board)item.append(board); }
      if(unpacked.text) item.append(node('p','theory-text',unpacked.text));
      if(unpacked.frames.length) renderCtmlLessonExtras(item,unpacked.frames);
      theory.append(item);
    });
    view.append(theory);
  }
  if(!allExercises?.length){view.append(node('p','muted','Este apartado no tiene ejercicios publicados.'));return;}
  const stage=node('section','exercise-stage'); stage.id='exercise-stage'; view.append(stage);
  const {data:startData,error:startError}=await supabase.functions.invoke('topic-exercise',{body:{action:'start',lesson_id:topic.id}});
  if(startError||startData?.error){view.append(node('p','auth-message error',startData?.error||startError.message));return;}
  currentEvaluation=startData.evaluation;
  if(startData.alreadyPassed){renderTopicFinish(currentEvaluation);return;}
  const {data:attempts}=await supabase.from('exercise_attempts').select('exercise_id').eq('topic_evaluation_id',currentEvaluation.id);
  attempts?.forEach(a=>answeredIds.add(a.exercise_id));
  currentExercises=allExercises.filter(e=>!answeredIds.has(e.id));
  if(!currentExercises.length){
    if(currentEvaluation.status==='in_progress') renderPendingReview();
    else renderTopicFinish(currentEvaluation);
    return;
  }
  view.append(node('p','muted',`La evaluación exige resolver los ${allExercises.length} ejercicios. Para aprobar necesitas al menos el 70 %.`));
  renderExercise();
}
async function loadCurriculum() {
  const nav=$('#curriculum-nav'); if(!nav)return;
  nav.replaceChildren(node('p','muted','Cargando temario…'));
  try {
    let query=supabase.from('courses').select('*').order('sort_order');
    if(!isAdmin) query=query.eq('is_published',true);
    const {data:courses,error:courseError}=await query;
    if(courseError) throw courseError;
    if(!courses?.length){nav.replaceChildren(node('p','muted','Todavía no hay cursos importados.'));return;}

    const courseIds=courses.map(c=>c.id);
    const {data:levels,error:levelError}=await supabase.from('levels').select('*').in('course_id',courseIds).order('sort_order');
    if(levelError) throw levelError;
    const levelIds=(levels||[]).map(l=>l.id);
    let lessons=[];
    if(levelIds.length) {
      const {data,error}=await supabase.from('lessons').select('*').in('level_id',levelIds).order('sort_order');
      if(error) throw error;
      lessons=data||[];
    }

    const levelsByCourse=new Map();
    for(const level of levels||[]) {
      if(!levelsByCourse.has(level.course_id)) levelsByCourse.set(level.course_id,[]);
      levelsByCourse.get(level.course_id).push(level);
    }
    const lessonsByLevel=new Map();
    for(const lesson of lessons) {
      if(!lessonsByLevel.has(lesson.level_id)) lessonsByLevel.set(lesson.level_id,[]);
      lessonsByLevel.get(lesson.level_id).push(lesson);
    }

    nav.replaceChildren();
    for(const course of courses) {
      const courseBox=node('section','course-group');
      courseBox.append(node('h3','',course.title));
      for(const level of levelsByCourse.get(course.id)||[]) {
        const details=node('details','level-group'); details.open=false;
        details.append(node('summary','',level.title));
        for(const topic of lessonsByLevel.get(level.id)||[]) {
          const button=node('button','topic-link',topic.title);
          button.type='button'; button.addEventListener('click',()=>openTopic(topic));
          details.append(button);
        }
        courseBox.append(details);
      }
      nav.append(courseBox);
    }
  } catch(error) {
    nav.replaceChildren(node('p','auth-message error','No se pudo cargar el temario: '+error.message));
    throw error;
  }
}
async function loadAdminReports() {
  if(!isAdmin)return;
  const box=$('#admin-reports'); box.hidden=false; box.replaceChildren(node('h3','','Evaluaciones de alumnos'));
  const {data:evals,error}=await supabase.from('topic_evaluations').select('*').order('completed_at',{ascending:false}).limit(100);
  if(error){box.append(node('p','auth-message error',error.message));return;}
  if(!evals?.length){box.append(node('p','muted','Todavía no hay evaluaciones.'));return;}
  const ids=[...new Set(evals.map(e=>e.user_id))], lessonIds=[...new Set(evals.map(e=>e.lesson_id))];
  const [{data:profiles},{data:lessons}]=await Promise.all([
    supabase.from('profiles').select('user_id,display_name').in('user_id',ids),
    supabase.from('lessons').select('id,title').in('id',lessonIds)
  ]);
  const pmap=new Map((profiles||[]).map(x=>[x.user_id,x.display_name]));
  const lmap=new Map((lessons||[]).map(x=>[x.id,x.title]));
  const table=node('div','report-list');
  evals.forEach(e=>{
    const row=node('div','report-row');
    row.append(node('strong','',pmap.get(e.user_id)||e.user_id.slice(0,8)),node('span','',lmap.get(e.lesson_id)||'Tema'),node('span','',`${e.percentage}% · ${e.passed?'Aprobado':'No aprobado'}`),node('small','',`Intento ${e.attempt_number}`));
    table.append(row);
  });
  box.append(table);

  const {data:pending,error:pendingError}=await supabase.from('exercise_attempts')
    .select('id,user_id,exercise_id,topic_evaluation_id,submitted_answer')
    .is('is_correct',null).limit(100);
  const reviewBox=node('section','review-queue');
  reviewBox.append(node('h3','','Respuestas pendientes de revisión'));
  if(pendingError) reviewBox.append(node('p','auth-message error',pendingError.message));
  else if(!pending?.length) reviewBox.append(node('p','muted','No hay respuestas pendientes.'));
  else {
    const pids=[...new Set(pending.map(x=>x.user_id))], eids=[...new Set(pending.map(x=>x.exercise_id))];
    const [{data:reviewProfiles},{data:reviewExercises}]=await Promise.all([
      supabase.from('profiles').select('user_id,display_name').in('user_id',pids),
      supabase.from('exercises').select('id,title').in('id',eids)
    ]);
    const pn=new Map((reviewProfiles||[]).map(x=>[x.user_id,x.display_name]));
    const en=new Map((reviewExercises||[]).map(x=>[x.id,x.title]));
    pending.forEach(item=>{
      const row=node('div','review-row');
      row.append(node('strong','',pn.get(item.user_id)||item.user_id.slice(0,8)));
      row.append(node('span','',en.get(item.exercise_id)||'Ejercicio'));
      row.append(node('small','',JSON.stringify(item.submitted_answer)));
      const yes=node('button','btn','Correcta'); yes.type='button';
      const no=node('button','btn','Incorrecta'); no.type='button';
      yes.addEventListener('click',async()=>{yes.disabled=true;const {error}=await supabase.functions.invoke('topic-exercise',{body:{action:'review',attempt_id:item.id,correct:true}});if(error){notice('#import-status',error.message,'error');yes.disabled=false;}else await loadAdminReports();});
      no.addEventListener('click',async()=>{no.disabled=true;const {error}=await supabase.functions.invoke('topic-exercise',{body:{action:'review',attempt_id:item.id,correct:false}});if(error){notice('#import-status',error.message,'error');no.disabled=false;}else await loadAdminReports();});
      row.append(yes,no); reviewBox.append(row);
    });
  }
  box.append(reviewBox);
}
export async function initAcademy(client,user,admin) {
  supabase=client; currentUser=user; isAdmin=admin;
  const adminBox=$('#admin-import'); if(adminBox) adminBox.hidden=!admin;
  const reports=$('#admin-reports'); if(reports) reports.hidden=!admin;
  if(admin) {
    $('#import-button')?.addEventListener('click',async()=>{
      const file=$('#import-file')?.files?.[0];
      if(!file){notice('#import-status','Selecciona el paquete de contenido de la academia.','error');return;}
      const btn=$('#import-button'); btn.disabled=true;
      try {
        notice('#import-status','Leyendo el paquete…');
        const pkg=await readImportFile(file);
        notice('#import-status','Importando estructura, teoría, ejercicios y claves protegidas…');
        const counts=await importCurriculum(pkg);
        notice('#import-status',`Importación completada: ${counts.exerciseRows} ejercicios, ${counts.theorySlides} pantallas teóricas, ${counts.levels} carpetas y ${counts.topics} temas.`,'success');
        await loadCurriculum(); await loadAdminReports();
      } catch(err) { notice('#import-status',err.message,'error'); }
      finally { btn.disabled=false; }
    });
  }
  await loadCurriculum();
  if(admin) loadAdminReports().catch(error=>notice('#import-status','No se pudieron cargar los informes: '+error.message,'error'));
}
