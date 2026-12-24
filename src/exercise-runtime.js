import { Chess } from 'chess.js';

const clean = value => String(value ?? '').trim().toLocaleLowerCase('es')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function sameSet(a = [], b = []) {
  const left = [...new Set(a)].sort();
  const right = [...new Set(b)].sort();
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function moveMatches(chess, expected) {
  const legal = chess.moves({ verbose: true });
  return legal.some(move =>
    [move.san, move.lan, move.from + move.to + (move.promotion || '')]
      .some(value => clean(value) === clean(expected))
  );
}

/**
 * Validates student input against an authored exercise definition.
 * Returns { correct, feedback, normalizedAnswer }.
 */
export function validateExerciseResponse(exercise, response) {
  if (!exercise || !exercise.type) {
    return { correct: false, feedback: 'Ejercicio incompleto.' };
  }
  const answer = response ?? {};

  switch (exercise.type) {
    case 'text':
    case 'piece-name':
    case 'square-name': {
      const accepted = (exercise.acceptedAnswers || [exercise.answer || ''])
        .map(clean).filter(Boolean);
      const value = clean(answer.text);
      const correct = accepted.includes(value);
      return { correct, normalizedAnswer: value, feedback: correct ? '¡Correcto!' : 'Vuelve a intentarlo.' };
    }
    case 'multiple-choice': {
      const correct = String(answer.choice) === String(exercise.correctOptionId);
      return { correct, normalizedAnswer: answer.choice, feedback: correct ? '¡Correcto!' : 'Esa no es la respuesta correcta.' };
    }
    case 'single-square':
    case 'smart-square': {
      const value = clean(answer.square);
      const correct = (exercise.correctSquares || [exercise.square]).map(clean).includes(value);
      return { correct, normalizedAnswer: value, feedback: correct ? '¡Casilla correcta!' : 'Prueba con otra casilla.' };
    }
    case 'select-squares': {
      const selected = (answer.squares || []).map(clean);
      const expected = (exercise.correctSquares || []).map(clean);
      const correct = sameSet(selected, expected);
      return { correct, normalizedAnswer: selected, feedback: correct ? '¡Selección correcta!' : 'Revisa las casillas seleccionadas.' };
    }
    case 'move':
    case 'play-move': {
      try {
        const chess = new Chess(exercise.fen);
        const correct = (exercise.acceptedMoves || [exercise.answerMove]).filter(Boolean)
          .some(move => moveMatches(chess, move));
        const attempted = answer.move || '';
        const normalized = clean(attempted).replace(/0-0/g, 'o-o');
        const accepted = (exercise.acceptedMoves || [exercise.answerMove]).filter(Boolean)
          .map(value => clean(value).replace(/0-0/g, 'o-o'));
        const isCorrect = correct && accepted.includes(normalized);
        return { correct: isCorrect, normalizedAnswer: attempted, feedback: isCorrect ? '¡Buen movimiento!' : 'Ese movimiento no resuelve el ejercicio.' };
      } catch {
        return { correct: false, feedback: 'La posición inicial del ejercicio no es válida.' };
      }
    }
    case 'sequence': {
      const expected = exercise.moves || [];
      const actual = answer.moves || [];
      const correct = expected.length === actual.length &&
        expected.every((move, index) => clean(move) === clean(actual[index]));
      return { correct, normalizedAnswer: actual, feedback: correct ? '¡Secuencia completa!' : 'La secuencia todavía no es correcta.' };
    }
    case 'setup-position': {
      try {
        const target = new Chess(exercise.fen);
        const attempt = new Chess(answer.fen);
        const correct = target.fen().split(' ').slice(0, 4).join(' ') === attempt.fen().split(' ').slice(0, 4).join(' ');
        return { correct, normalizedAnswer: answer.fen, feedback: correct ? '¡Posición correcta!' : 'La posición no coincide todavía.' };
      } catch {
        return { correct: false, feedback: 'No se pudo validar la posición.' };
      }
    }
    case 'arrows': {
      const expected = (exercise.arrows || []).map(a => a.from + a.to).sort();
      const actual = (answer.arrows || []).map(a => a.from + a.to).sort();
      const correct = sameSet(actual, expected);
      return { correct, normalizedAnswer: actual, feedback: correct ? '¡Flechas correctas!' : 'Comprueba las relaciones entre las casillas.' };
    }
    case 'markers': {
      const correct = sameSet(answer.squares || [], exercise.correctSquares || []);
      return { correct, normalizedAnswer: answer.squares || [], feedback: correct ? '¡Marcadores correctos!' : 'Revisa los marcadores.' };
    }
    default:
      return { correct: false, feedback: 'Tipo de ejercicio aún no habilitado: ' + exercise.type };
  }
}

export const EXERCISE_TYPES = [
  'text', 'piece-name', 'square-name', 'multiple-choice',
  'single-square', 'smart-square', 'select-squares',
  'move', 'play-move', 'sequence', 'setup-position',
  'arrows', 'markers'
];
