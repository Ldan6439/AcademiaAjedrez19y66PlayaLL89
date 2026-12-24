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
