# Academia Ajedrez 19 y 66 Playa LL89

Academia web independiente para cursos, lecciones y ejercicios interactivos de ajedrez.

## Motor y reglas
- **Stockfish 19 lite single-threaded (WASM):** análisis en segundo plano mediante Web Worker. El build ligero evita exigir SharedArrayBuffer/COOP/COEP y es adecuado para hosting estático y dispositivos móviles.
- **chess.js 1.4:** validación de movimientos legales, reglas, FEN y PGN.
- Stockfish se distribuye bajo GPL-3.0. El proceso de build copia los archivos oficiales del paquete y debe incluirse el texto de licencia correspondiente al publicar/distribuir la aplicación.

## Desarrollo local
```bash
npm install
npm run dev
```

## Construcción
```bash
npm run build
```
El motor se copia automáticamente desde el paquete npm a `public/engine` durante el build.

## Próximas etapas
1. Modelo de cursos, unidades, lecciones y tipos de ejercicios.
2. Editor administrativo de posiciones, FEN/PGN, respuestas esperadas y pistas.
3. Registro de alumnos, intentos, calificaciones y progreso en una instancia Supabase nueva.
4. Importador PGN con vista previa, validación y asignación de temas.
5. Panel de informes y evaluaciones.

**Aislamiento:** este repositorio no utiliza ni modifica el repositorio o la base de datos de otros proyectos.


## Chess Tutor 1 curriculum import
The administrator can import the original curriculum from the academy workspace using the compressed package generated from the source workbook:
- 2,062 exercise records
- 609 theory slides
- 33 lesson folders across the source steps
- 386 folder/section topic nodes

The import file is not committed to this public repository. It contains answer keys and must be uploaded only after signing in with the pre-authorized administrator account. Answer keys are stored in the protected `exercise_answer_keys` table and are never read by learner clients.

The `topic-exercise` Supabase Edge Function validates answers server-side and records each topic assessment. A topic is passed at 70% or higher; below 70%, the learner must repeat the whole topic. Exercises whose original success condition is not represented sufficiently in the workbook are flagged for administrator review rather than guessed.

## Deployment
The GitHub Actions workflow `.github/workflows/deploy.yml` builds the Vite app and publishes `dist` to GitHub Pages after pushes to `main`.


## Known source-data limits
The source workbook contains the correct answer for multiple-choice items and the number of choices, but not the text of the distractor options. The web exercise therefore asks learners to type the selected answer instead of fabricating choices. Some dynamic game and route conditions are not fully encoded as fixed answer keys in the workbook; these are sent to the administrator review queue and are not silently marked correct.
