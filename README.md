# Academia Ajedrez 19 y 66 Playa LL89

Plataforma web independiente para formación de ajedrez.

## Estado
Etapa inicial: estructura base de la aplicación. No contiene datos de alumnos ni ejercicios extraídos de Chess Tutor.

## Objetivos
- Cursos, niveles, módulos y lecciones explicativas.
- Tablero interactivo para resolver posiciones.
- Tipos de respuesta: mover piezas, escribir nombres de casillas/piezas, seleccionar casillas, colocar piezas y secuencias.
- Evaluaciones, intentos y seguimiento de progreso por alumno.
- Panel administrativo para crear contenidos y revisar resultados.
- Importación de ejercicios PGN y formatos propios autorizados.

## Arquitectura prevista
- Frontend web.
- Supabase independiente para autenticación, contenidos, intentos y evaluaciones.
- Banco de ejercicios en formato abierto y documentado.
- Nunca importar ni modificar datos del proyecto anterior.

## Desarrollo
Abrir `index.html` para ver la interfaz inicial. La persistencia multiusuario y el tablero con validación de reglas se implementarán en etapas posteriores.
