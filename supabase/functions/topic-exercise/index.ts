import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const norm = (v: unknown) => String(v ?? "").trim().toLocaleLowerCase("es")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/0-0/g, "o-o");
const sameSet = (a: unknown[] = [], b: unknown[] = []) => {
  const x = [...new Set(a.map(norm))].sort();
  const y = [...new Set(b.map(norm))].sort();
  return x.length === y.length && x.every((v, i) => v === y[i]);
};
const sameBoard = (a: string, b: string) => {
  const x = String(a || "").trim().split(" ")[0];
  const y = String(b || "").trim().split(" ")[0];
  return !!x && x === y;
};

function grade(type: string, key: Record<string, any>, answer: Record<string, any>) {
  if (key.manualReview) return { correct: null, feedback: "Respuesta recibida; queda pendiente de revisión del administrador." };
  if (["text", "piece-name", "square-name", "multiple-choice"].includes(type)) {
    const accepted = (key.acceptedAnswers || [key.answer]).filter((v: unknown) => v != null && String(v).trim());
    const correct = accepted.some((v: unknown) => norm(v) === norm(answer.text ?? answer.choice));
    return { correct, feedback: correct ? "¡Correcto!" : "Respuesta incorrecta." };
  }
  if (["single-square", "smart-square", "select-squares"].includes(type)) {
    const expected = key.correctSquares || (key.answer ? String(key.answer).split(/[,;\s]+/) : []);
    const actual = answer.squares || (answer.square ? [answer.square] : []);
    const correct = sameSet(actual, expected);
    return { correct, feedback: correct ? "¡Casilla correcta!" : "Las casillas no coinciden." };
  }
  if (["move", "play-move"].includes(type)) {
    const accepted = key.acceptedMoves || (key.answerMove ? [key.answerMove] : []);
    const actual = answer.move || answer.text || "";
    const correct = accepted.some((v: unknown) => norm(v) === norm(actual));
    return { correct, feedback: correct ? "¡Buen movimiento!" : "El movimiento no coincide con la solución." };
  }
  if (type === "sequence") {
    const routes = key.acceptedSequences?.length ? key.acceptedSequences : [key.moves || []];
    const actual = answer.moves || String(answer.text || "").trim().split(/\s+/).filter(Boolean);
    const correct = routes.some((expected: unknown[]) =>
      expected.length === actual.length && expected.every((v: unknown, i: number) => norm(v) === norm(actual[i]))
    );
    return { correct, feedback: correct ? "¡Secuencia correcta!" : "La ruta no coincide con la solución." };
  }
  if (["setup-position", "game"].includes(type)) {
    const correct = sameBoard(answer.fen || answer.position, key.fen || key.answer);
    return { correct, feedback: correct ? "¡Posición correcta!" : "La posición no coincide." };
  }
  if (type === "arrows") {
    const expected = (key.arrows || []).map((v: any) => String(v.from) + String(v.to));
    const actual = (answer.arrows || []).map((v: any) => String(v.from) + String(v.to));
    const correct = sameSet(actual, expected);
    return { correct, feedback: correct ? "¡Correcto!" : "Las flechas no coinciden." };
  }
  if (type === "markers") {
    const expected = key.correctMarkers || [];
    const actual = answer.markers || [];
    const canonical = (items: any[]) => items.map((v: any) => norm(v.square) + ":" + norm(v.mark)).sort();
    const left = canonical(actual), right = canonical(expected);
    const correct = left.length === right.length && left.every((v: string, i: number) => v === right[i]);
    return { correct, feedback: correct ? "¡Marcadores correctos!" : "Revisa las casillas seguras (+) y no seguras (-)." };
  }
  return { correct: false, feedback: "Tipo de ejercicio sin validador." };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Método no permitido." }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return reply({ error: "Sesión requerida." }, 401);

  const authClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
  const { data: authData, error: authError } = await authClient.auth.getUser();
  if (authError || !authData.user) return reply({ error: "Sesión no válida." }, 401);
  const userId = authData.user.id;
  const db = createClient(url, serviceKey, { auth: { persistSession: false } });

  let body: any;
  try { body = await req.json(); } catch { return reply({ error: "JSON no válido." }, 400); }

  if (body.action === "start") {
    const { lesson_id } = body;
    if (!lesson_id) return reply({ error: "Falta lesson_id." }, 400);
    const { data: lesson } = await db.from("lessons").select("id,is_published,level_id").eq("id", lesson_id).maybeSingle();
    if (!lesson || !lesson.is_published) return reply({ error: "Tema no disponible." }, 404);
    const { count } = await db.from("exercises").select("id", { count: "exact", head: true }).eq("lesson_id", lesson_id).eq("is_published", true);
    if (!count) return reply({ error: "Este tema no tiene ejercicios publicados." }, 400);
    const { data: latest } = await db.from("topic_evaluations").select("*").eq("user_id", userId).eq("lesson_id", lesson_id).order("attempt_number", { ascending: false }).limit(1).maybeSingle();
    if (latest?.status === "in_progress") return reply({ evaluation: latest, total: count });
    if (latest?.status === "completed" && latest.passed) return reply({ evaluation: latest, total: count, alreadyPassed: true });
    const { count: prior } = await db.from("topic_evaluations").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("lesson_id", lesson_id);
    const { data: evaluation, error } = await db.from("topic_evaluations").insert({
      user_id: userId, lesson_id, attempt_number: (prior || 0) + 1,
      total_exercises: count, correct_exercises: 0, percentage: 0,
      passed: false, status: "in_progress", completed_at: null
    }).select("*").single();
    if (error) return reply({ error: error.message }, 500);
    return reply({ evaluation, total: count });
  }

  if (body.action === "submit") {
    const { evaluation_id, exercise_id, answer } = body;
    if (!evaluation_id || !exercise_id || !answer) return reply({ error: "Faltan datos del ejercicio." }, 400);
    const { data: evaluation } = await db.from("topic_evaluations").select("*").eq("id", evaluation_id).eq("user_id", userId).maybeSingle();
    if (!evaluation || evaluation.status !== "in_progress") return reply({ error: "La evaluación ya terminó o no existe." }, 409);
    const { data: exercise } = await db.from("exercises").select("id,lesson_id,exercise_type,is_published").eq("id", exercise_id).maybeSingle();
    if (!exercise || exercise.lesson_id !== evaluation.lesson_id || !exercise.is_published) return reply({ error: "Ejercicio no válido para este tema." }, 404);
    const { data: priorAttempt } = await db.from("exercise_attempts").select("id").eq("topic_evaluation_id", evaluation_id).eq("exercise_id", exercise_id).limit(1).maybeSingle();
    if (priorAttempt) return reply({ error: "Este ejercicio ya fue respondido en este intento." }, 409);
    const { data: keyRow } = await db.from("exercise_answer_keys").select("answer_key,explanation").eq("exercise_id", exercise_id).maybeSingle();
    const key = keyRow?.answer_key || { manualReview: true };
    const result = grade(exercise.exercise_type, key, answer);
    const { error: insertError } = await db.from("exercise_attempts").insert({
      exercise_id, user_id: userId, topic_evaluation_id: evaluation_id,
      submitted_answer: answer, is_correct: result.correct,
      score: result.correct === null ? null : result.correct ? 1 : 0, feedback: result.feedback, status: "submitted"
    });
    if (insertError) return reply({ error: insertError.message }, 500);
    const { data: attempts, error: attemptsError } = await db.from("exercise_attempts").select("exercise_id,is_correct").eq("topic_evaluation_id", evaluation_id);
    if (attemptsError) return reply({ error: attemptsError.message }, 500);
    const answered = new Set((attempts || []).map((a: any) => a.exercise_id)).size;
    const correct = (attempts || []).filter((a: any) => a.is_correct).length;
    const pending = (attempts || []).filter((a: any) => a.is_correct === null).length;
    const completed = answered >= evaluation.total_exercises && pending === 0;
    const awaitingReview = answered >= evaluation.total_exercises && pending > 0;
    const percentage = Math.round((correct / evaluation.total_exercises) * 10000) / 100;
    let updated = evaluation;
    if (completed) {
      const { data: saved, error: updateError } = await db.from("topic_evaluations").update({
        correct_exercises: correct, percentage, passed: percentage >= 70,
        status: "completed", completed_at: new Date().toISOString()
      }).eq("id", evaluation_id).select("*").single();
      if (updateError) return reply({ error: updateError.message }, 500);
      updated = saved;
    } else {
      const { data: saved } = await db.from("topic_evaluations").update({
        correct_exercises: correct, percentage
      }).eq("id", evaluation_id).select("*").single();
      if (saved) updated = saved;
    }
    return reply({
      correct: result.correct, feedback: result.feedback,
      explanation: keyRow?.explanation || null,
      answered, total: evaluation.total_exercises, pendingReview: pending, awaitingReview,
      evaluation: updated, completed,
      passed: completed ? updated.passed : null
    });
  }

  if (body.action === "review") {
    const { data: admin } = await db.from("admin_users").select("user_id").eq("user_id", userId).maybeSingle();
    if (!admin) return reply({ error: "Solo el administrador puede revisar respuestas." }, 403);
    const { attempt_id, correct } = body;
    if (!attempt_id || typeof correct !== "boolean") return reply({ error: "Faltan datos de revisión." }, 400);
    const { data: attempt } = await db.from("exercise_attempts").select("id,topic_evaluation_id").eq("id", attempt_id).maybeSingle();
    if (!attempt) return reply({ error: "Respuesta no encontrada." }, 404);
    const { error: reviewError } = await db.from("exercise_attempts").update({
      is_correct: correct, score: correct ? 1 : 0,
      status: "reviewed", reviewed_at: new Date().toISOString(),
      feedback: correct ? "Respuesta validada por el administrador." : "Respuesta marcada incorrecta por el administrador."
    }).eq("id", attempt_id);
    if (reviewError) return reply({ error: reviewError.message }, 500);
    const { data: evaluation } = await db.from("topic_evaluations").select("*").eq("id", attempt.topic_evaluation_id).maybeSingle();
    if (!evaluation) return reply({ error: "Evaluación no encontrada." }, 404);
    const { data: attempts } = await db.from("exercise_attempts").select("exercise_id,is_correct").eq("topic_evaluation_id", evaluation.id);
    const answered = new Set((attempts || []).map((a: any) => a.exercise_id)).size;
    const pending = (attempts || []).filter((a: any) => a.is_correct === null).length;
    const correctCount = (attempts || []).filter((a: any) => a.is_correct === true).length;
    const percentage = Math.round((correctCount / evaluation.total_exercises) * 10000) / 100;
    let saved = evaluation;
    if (answered >= evaluation.total_exercises && pending === 0) {
      const { data } = await db.from("topic_evaluations").update({
        correct_exercises: correctCount, percentage, passed: percentage >= 70,
        status: "completed", completed_at: new Date().toISOString()
      }).eq("id", evaluation.id).select("*").single();
      if (data) saved = data;
    } else {
      const { data } = await db.from("topic_evaluations").update({
        correct_exercises: correctCount, percentage
      }).eq("id", evaluation.id).select("*").single();
      if (data) saved = data;
    }
    return reply({ success: true, evaluation: saved, pendingReview: pending });
  }

  return reply({ error: "Acción no reconocida." }, 400);
});
