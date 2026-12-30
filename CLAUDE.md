# Portfolio — contexto para sesiones nuevas

Lee esto antes de tocar nada. Resume lo que se decidió en sesiones anteriores.

## Qué es

- PWA estática (sin backend, sin build, módulos ES) que valora posiciones a
  precio de mercado en vivo: crypto, acciones/ETFs de EE. UU., metales, Cash,
  cuentas de retiro y activos propios.
- Publicada con GitHub Pages desde `main` (raíz): https://ferglitch7.github.io/Portfolio-Tracker/
- El dueño la usa instalada en su iPhone. Los datos viven solo en cada
  dispositivo (localStorage + IndexedDB); no hay servidor ni cuentas.
- **Es un proyecto independiente.** No tiene nada que ver con
  `claude-usage-widget`; no mezclar.

## Reglas del dueño (no negociables)

- **Nada que ejecute código descargado en su PC** (ni tareas programadas que
  bajen y corran scripts, ni `irm | iex` automáticos). La app no depende de su PC.
- No guardar llaves de API en el repo ni en las copias exportadas.
- Hablar en español, claro y directo; con datos, sin endulzar. Antes de tareas
  grandes: tiempo estimado y modelo/effort recomendados.

## Cómo publicar un cambio

1. Versión en **números**: 1.0, 1.1 … 1.9, luego 2.0. Subir el mismo número en
   `version.json` y `APP_VERSION` de `js/update.js`, y subir `CACHE` en `sw.js`
   (`portfolio-vN`). Nunca reutilizar un número.
2. Si la versión trae algo que contar, añadir arriba de `NOTES` en
   `js/whatsnew.js` (máx. 3 puntos) y sus textos en inglés en `js/i18n.js`.
3. Correr **todas** las pruebas y publicar solo si pasan:
   `node --test` y `node --test 'tests/e2e/*.e2e.cjs'` (necesita Playwright + Chromium).
4. `git add -A` (no olvidar archivos) → commit → push a `main`. Pages publica
   en 1–2 min; la app instalada se actualiza sola al abrirla.

## Convenciones

- Interfaz escrita en español; `js/i18n.js` traduce al inglés en pantalla
  (diccionario + patrones). Texto nuevo ⇒ entrada en el diccionario; la prueba
  `tests/e2e/english.e2e.cjs` lista lo que quede en español.
- Letra: **Inter** (`fonts/inter.woff2`, licencia OFL), servida desde el repo; elegida por el
  dueño (12/2026). Cifras grandes en peso 600, con `$` y centavos al mismo tamaño. El dueño
  descartó tres rediseños completos (estado de cuenta, mesa de trading, mapa de áreas).
- Fechas siempre **MM/DD/YYYY**. Números: ajuste del usuario (1.234,50 o 1,234.50).
- Temas: Auto, Claro, Oscuro y Azul (`data-theme` en `<html>`). El diseño
  anterior al tema Azul es el commit `f3774b3` (versión 1.7).
- Tamaños de pantalla (final de `styles.css`): se decide por el espacio, nunca por el
  modelo. iPhone Duo: cerrado 466×678 (Safari 382), abierto 669×951 y 951×669. Con dos
  paneles, `.pane-a` y `.pane-b` quedan a cada lado del pliegue y las hojas usan la mitad
  derecha. Prueba: `tests/e2e/duo.e2e.cjs`. Cerrado e instalada, la cámara, la hora y la
  batería van en una franja a la derecha (84 px, hasta y≈152; visto en captura del dueño,
  12/2026): nada que se toque puede quedar ahí. Otras veces iOS las pone en una banda
  arriba (82 px, clase `top-band`): ahí va el balance al bajar. Con una llamada o el GPS
  activos la franja derecha crece hasta y≈250 y la web no puede saberlo: por eso el gráfico
  termina antes de ella. Cerrado, los cuatro primeros activos caben sin bajar (prueba en `duo`).
- Safari redondea los anchos de texto hacia abajo: al medir texto con `scrollWidth`, dejar 2 px.
- Distribución: Barra (por defecto), Anillo o Lista (Ajustes). En el anillo, «Objetivo» se abre
  tocando el total del centro. Abierto en vertical, iOS a veces reserva 84 px a la derecha (la
  lista mide 537 en vez de 621): probar los dos anchos.
- Lista de activos: la tendencia va centrada entre el nombre y el importe, y mide el 14 % del
  ancho de la lista (42–88 px). El dueño descartó estirarla a todo el hueco y también una
  columna con el % del total. La regla es una sola para todos los tamaños (`alignColumns`).
- El rango «Real» del gráfico se quitó en la 3.3 a petición del dueño; `js/snapshots.js` sigue
  registrando el balance (no se puede reconstruir después).
- Pruebas de navegador con mercado simulado: `tests/e2e/harness.cjs`.

## Dónde está cada cosa

- `README.md`: funciones, fuentes de datos, estructura de archivos.
- `.github/workflows/ranking.yml` (aprobado por el dueño, 12/2026): GitHub Action diaria que
  actualiza `data/ranking.json` (ranking de companiesmarketcap.com, que no se puede leer desde
  el navegador). Corre en GitHub, no en la PC del dueño; hace un commit al día en `main`.
  Antes de publicar, `git pull` para traer esos commits.
- Meta con históricos (12/2026): `js/plan-math.js` (simulación, sin navegador), `js/plan.js`
  (reparto del aporte y sección de la hoja) y `data/monthly.json` (cierres mensuales de 10 años
  de 86 activos: Yahoo Finance y, antes de 12/2017, Coin Metrics). Lo actualiza la Action mensual
  `.github/workflows/monthly.yml` (aprobada por el dueño, 12/2026) con `tools/make-monthly.mjs`. La app
  **nunca elige el reparto**: lo pone el dueño. XRP empieza fuera del plan porque él lo pidió.
  La meta cuenta la inflación (3 % al año, se cambia o se apaga): el gráfico va en dinero de hoy.
- `PENDIENTES.md`: ideas acordadas que faltan (p. ej. Crédito) y otras propuestas.
- `promo/`: video 3D promocional (vertical 1080×1920) y su imagen fija, con un
  portfolio de ejemplo. `tools/promo/`: scripts que los generan (capturas en
  tema Azul + render cuadro a cuadro con Playwright y ffmpeg).
- Figma: archivo «Portfolio — 3D y Motion» (https://www.figma.com/design/7j6ZlWuoIjD5OxYh71QqyG)
  con la pantalla de inicio Azul en capas editables (componente «Fila de activo»)
  y una «Escena 3D» animada con Motion. Hallazgo (11/2026): el lienzo muestra el
  3D, pero `export_video` de Figma lo exporta plano. `promo/figma/` tiene la
  comparación cuadro a cuadro y una captura del lienzo 3D.
