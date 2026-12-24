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
    const {error}=await supabase.from(table).upsert(rows.slice(i,i+75),{onConflict:conflict});
    if(error) throw new Error(table+': '+error.message);
  }
}
async function readImportFile(file) {
  const buffer=await file.arrayBuffer();
  let bytes=new Uint8Array(buffer);
  if(file.name.endsWith('.gz')) {
    if(!('DecompressionStream' in window)) throw new Error('Este navegador no admite la descompresión del paquete. Usa Chrome actualizado.');
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes=new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}
async function importCurriculum(pkg) {
  if(pkg.format!=='academia-chess-tutor-import-v1') throw new Error('El archivo no es un paquete válido de Chess Tutor.');
  const course={...pkg.course,is_published:false};
  await chunksUpsert('courses',[course]);
  await chunksUpsert('levels',pkg.levels.map(x=>({...x,is_published:true})));
  await chunksUpsert('lessons',pkg.lessons.map(x=>({...x,is_published:true})));
  await chunksUpsert('theory_slides',pkg.theorySlides);
  await chunksUpsert('exercises',pkg.exercises.map(x=>({...x,is_published:true})));
  await chunksUpsert('exercise_answer_keys',pkg.answerKeys,'exercise_id');
  const {error}=await supabase.from('courses').update({is_published:true}).eq('id',pkg.course.id);
  if(error) throw new Error('No se pudo publicar el curso: '+error.message);
  return pkg.sourceCounts;
}
function drawPosition(fen) {
  if(!fen) return null;
  try {
    const chess=new Chess(fen);
    const board=node('div','mini-board');
    chess.board().forEach((rank,r)=>rank.forEach((piece,c)=>{
      const sq=node('div','mini-square '+((r+c)%2?'dark':'light'),piece?PIECES[piece.color][piece.type]:'');
      board.appendChild(sq);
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
  if(!ex) { renderTopicFinish(); return; }
  const progress=node('p','eyebrow',`Ejercicio ${(currentEvaluation?.total_exercises||currentExercises.length)-currentExercises.length+currentIndex+1} de ${currentEvaluation?.total_exercises||currentExercises.length}`);
  const card=node('section','exercise-card');
  card.append(progress,node('h3','',ex.title||'Ejercicio'));
  if(ex.instructions) card.append(node('p','exercise-prompt',ex.instructions));
  if(ex.position_fen) {
    const board=drawPosition(ex.position_fen);
    if(board) card.append(board);
  }
  const data=ex.exercise_data||{};
  if(data.sourceType==='Opción múltiple' && data.optionsCount) {
    card.append(node('p','muted',`El archivo indica ${data.optionsCount} opciones, pero no incluye los textos de las alternativas. Por eso se conserva la pregunta y se solicita escribir la respuesta, sin inventar opciones.`));
  }
  if(data.hint) {
    const hint=node('details','exercise-hint'); hint.append(node('summary','','Pista'),node('p','',data.hint)); card.append(hint);
  }
  if(data.help) {
    const help=node('details','exercise-hint'); help.append(node('summary','','Ayuda'),node('p','',data.help)); card.append(help);
  }
  const form=node('form','answer-form');
  const entry=makeAnswerInput(ex);
  form.append(entry);
  const submit=node('button','btn primary','Comprobar respuesta'); submit.type='submit'; form.append(submit);
  const result=node('p','auth-message'); result.setAttribute('role','status'); form.append(result);
  form.addEventListener('submit',async ev=>{
    ev.preventDefault(); submit.disabled=true; result.textContent='Comprobando…';
    const raw=entry.input.value.trim();
    let answer={text:raw,choice:raw};
    if(ex.exercise_type==='select-squares') answer={squares:raw.split(/[\s,;]+/).filter(Boolean)};
    if(ex.exercise_type==='move') answer={move:raw};
    if(ex.exercise_type==='sequence') answer={moves:raw.split(/[\s,;]+/).filter(Boolean)};
    if(ex.exercise_type==='setup-position'||ex.exercise_type==='game') answer={fen:raw};
    const {data,error}=await supabase.functions.invoke('topic-exercise',{body:{action:'submit',evaluation_id:currentEvaluation.id,exercise_id:ex.id,answer}});
    if(error||data?.error) { result.textContent=data?.error||error.message; result.className='auth-message error'; submit.disabled=false; return; }
    answeredIds.add(ex.id);
    result.textContent=data.feedback+(data.explanation?' '+data.explanation:'');
    result.className='auth-message '+(data.correct?'success':'error');
    submit.remove();
    const next=node('button','btn primary',data.completed?'Ver resultado':'Siguiente ejercicio');
    next.type='button'; next.addEventListener('click',()=>{
      if(data.completed) renderTopicFinish(data.evaluation);
      else { currentIndex++; renderExercise(); }
    });
    form.append(next);
    if(data.completed) currentEvaluation=data.evaluation;
  });
  card.append(form);
  view.append(card);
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
async function openTopic(topic) {
  currentTopic=topic; currentIndex=0; answeredIds=new Set();
  const view=$('#topic-view'); view.replaceChildren(node('p','muted','Cargando teoría y ejercicios…'));
  const [{data:slides,error:sErr},{data:allExercises,error:eErr}]=await Promise.all([
    supabase.from('theory_slides').select('*').eq('lesson_id',topic.id).order('sort_order'),
    supabase.from('exercises').select('*').eq('lesson_id',topic.id).eq('is_published',true).order('sort_order')
  ]);
  if(sErr||eErr){view.replaceChildren(node('p','auth-message error',sErr?.message||eErr?.message));return;}
  view.replaceChildren();
  const heading=node('section','topic-heading'); heading.append(node('span','eyebrow',topic.source_folder||''),node('h2','',topic.title));
  if(topic.source_category) heading.append(node('p','muted',topic.source_category));
  view.append(heading);
  if(slides?.length) {
    const theory=node('section','theory-list'); theory.append(node('h3','','Lección explicativa'));
    slides.forEach(slide=>{
      const item=node('article','theory-slide'); item.append(node('h4','',slide.title));
      if(slide.position_fen) { const board=drawPosition(slide.position_fen); if(board)item.append(board); }
      item.append(node('p','theory-text',slide.content)); theory.append(item);
    });
    view.append(theory);
  }
  if(!allExercises?.length){view.append(node('p','muted','Este apartado no tiene ejercicios publicados.'));return;}
  const stage=node('section','exercise-stage'); stage.id='exercise-stage'; view.append(stage);
  const {data:startData,error:startError}=await supabase.functions.invoke('topic-exercise',{body:{action:'start',lesson_id:topic.id}});
  if(startError||startData?.error){view.append(node('p','auth-message error',startData?.error||startError.message));return;}
  currentEvaluation=startData.evaluation;
  const {data:attempts}=await supabase.from('exercise_attempts').select('exercise_id').eq('topic_evaluation_id',currentEvaluation.id);
  attempts?.forEach(a=>answeredIds.add(a.exercise_id));
  currentExercises=allExercises.filter(e=>!answeredIds.has(e.id));
  if(!currentExercises.length){renderTopicFinish(currentEvaluation);return;}
  view.append(node('p','muted',`La evaluación exige resolver los ${allExercises.length} ejercicios. Para aprobar necesitas al menos el 70 %.`));
  renderExercise();
}
async function loadCurriculum() {
  const nav=$('#curriculum-nav'); if(!nav)return;
  nav.replaceChildren(node('p','muted','Cargando temario…'));
  let query=supabase.from('courses').select('*').order('sort_order');
  if(!isAdmin) query=query.eq('is_published',true);
  const {data:courses,error}=await query;
  if(error){nav.replaceChildren(node('p','auth-message error',error.message));return;}
  nav.replaceChildren();
  if(!courses?.length){nav.append(node('p','muted','Todavía no hay cursos importados.'));return;}
  for(const course of courses) {
    const courseBox=node('section','course-group'); courseBox.append(node('h3','',course.title));
    const {data:levels}=await supabase.from('levels').select('*').eq('course_id',course.id).order('sort_order');
    for(const level of levels||[]) {
      const details=node('details','level-group'); details.open=false;
      details.append(node('summary','',level.title));
      const {data:lessons}=await supabase.from('lessons').select('*').eq('level_id',level.id).order('sort_order');
      (lessons||[]).forEach(topic=>{
        const button=node('button','topic-link',topic.title);
        button.type='button'; button.addEventListener('click',()=>openTopic(topic));
        details.append(button);
      });
      courseBox.append(details);
    }
    nav.append(courseBox);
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
}
export async function initAcademy(client,user,admin) {
  supabase=client; currentUser=user; isAdmin=admin;
  const adminBox=$('#admin-import'); if(adminBox) adminBox.hidden=!admin;
  const reports=$('#admin-reports'); if(reports) reports.hidden=!admin;
  if(admin) {
    $('#import-button')?.addEventListener('click',async()=>{
      const file=$('#import-file')?.files?.[0];
      if(!file){notice('#import-status','Selecciona el paquete chess-tutor-import.json.gz.','error');return;}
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
  await loadAdminReports();
}
