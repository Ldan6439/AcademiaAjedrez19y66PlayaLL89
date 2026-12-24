# Formato de ejercicios de la Academia

Este formato es propio y abierto. Permite reproducir patrones didácticos equivalentes sin copiar internamente el banco de datos cifrado o propietario de otra aplicación.

## Campos comunes

```json
{
  "id": "identificador-unico",
  "course": "fundamentos",
  "lesson": "nombre-de-leccion",
  "title": "Título visible",
  "instructions": "Qué debe hacer el alumno",
  "explanation": "Explicación antes o después de responder",
  "type": "move",
  "fen": "posición FEN",
  "hints": ["Primera pista", "Segunda pista"],
  "points": 1,
  "difficulty": 1
}
```

## Tipos previstos

| Tipo | Respuesta del alumno |
|---|---|
| `text` | Escribir una palabra o respuesta breve |
| `piece-name` | Escribir el nombre de una pieza |
| `square-name` | Escribir una casilla, por ejemplo e4 |
| `multiple-choice` | Elegir una opción |
| `single-square` | Identificar una casilla |
| `smart-square` | Identificar casillas con retroalimentación |
| `select-squares` | Seleccionar una o varias casillas |
| `move` / `play-move` | Ejecutar un movimiento legal en el tablero |
| `sequence` | Completar una secuencia de movimientos |
| `setup-position` | Construir una posición en el tablero |
| `arrows` | Dibujar flechas entre casillas |
| `markers` | Marcar casillas objetivo |

## Ejemplo: escribir el nombre de una pieza

```json
{
  "id": "fund-001",
  "course": "fundamentos",
  "lesson": "las-piezas",
  "title": "Identifica la pieza",
  "instructions": "Escribe el nombre de esta pieza.",
  "type": "piece-name",
  "piece": "n",
  "acceptedAnswers": ["caballo", "knight"],
  "explanation": "El caballo se mueve en forma de L.",
  "points": 1
}
```

## Ejemplo: resolver una posición

```json
{
  "id": "tact-001",
  "course": "tactica",
  "lesson": "jaque-mate-en-uno",
  "title": "Encuentra el mejor movimiento",
  "instructions": "Juegan blancas. Encuentra el movimiento ganador.",
  "type": "play-move",
  "fen": "FEN_DE_LA_POSICION",
  "acceptedMoves": ["SAN", "UCI"],
  "explanation": "Explicación pedagógica de la solución.",
  "points": 2
}
```

## Importación y evaluación

- PGN sirve para cargar partidas y secuencias de jugadas.
- FEN sirve para definir la posición de partida.
- Las respuestas esperadas se almacenan separadas de la explicación que ve el alumno.
- La evaluación debe guardar alumno, ejercicio, intento, respuesta, puntuación y fecha.
- El administrador podrá revisar los intentos y cambiar el estado de publicación.
- No se debe guardar la respuesta correcta en datos públicos que el navegador pueda descargar antes de responder; la validación final de evaluaciones calificadas debe hacerse en backend.

## Nota de compatibilidad

Los nombres de tipos son extensibles. Antes de afirmar compatibilidad total con Chess Tutor 1 hay que inventariar todos los formatos que aparecen en las lecciones originales y mapear cada uno a este esquema.
