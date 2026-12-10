# RepartoPampaPozo-Demo

Demo interactiva de la propuesta de **seguimiento y telemetría de flota para Pampa Pozo S.A.**
(camiones cisterna de combustible, Dock Sud y San Fernando). Funciona sin hardware: la posición GPS y los
datos del motor (CAN J1939) están simulados.

## Cómo abrirla

Abrir `index.html` en el navegador (doble clic alcanza) o publicarla con GitHub Pages
(Settings → Pages → rama `main`, carpeta raíz). Necesita internet para el mapa y las rutas reales;
sin conexión los camiones se mueven en línea recta.

## Qué muestra

| Módulo | Qué se ve |
| --- | --- |
| Operación en vivo | Mapa con las 6 unidades, geocercas de la planta y la base, KPIs del día, alertas con acciones y actividad en tiempo real |
| Recorridos | Hoja de ruta de cada unidad con horas estimadas, ventanas de los clientes y **la vista del cliente** (link de seguimiento) |
| Telemetría | Tablero del motor en vivo (RPM, temperaturas, presión de aceite, batería, gasoil, AdBlue, consumo, aire de frenos), testigos del tablero, **monitor del bus CAN** con las tramas J1939 decodificadas y datos del tramo (mín., prom., máx.) |
| Fallas | Fallas activas (DM1) y anteriores (DM2) con SPN, FMI, explicación en castellano, qué hacer y gravedad |
| Mantenimiento | Services por km con el odómetro del camión, vencimientos de unidades y choferes, historial de taller con costos |
| Reportes | Disponibilidad, consumo, costo de taller por km, fallas más frecuentes y conducción por chofer |
| App del chofer | Botón **Chofer** arriba: el celular del chofer con su recorrido del día (mapa y paradas), datos importantes del camión (temperatura, aceite, batería, gasoil, AdBlue, aire de frenos), fallas activas con qué hacer, avisos de la central a pantalla completa, envío de novedades y botón de pánico que llegan al panel |

Con los botones **Probar** se simulan: recalentamiento en ruta, baja presión de aceite, alternador que no carga,
exceso de velocidad, detención no prevista y botón de pánico. Las alertas se pueden atender desde el panel.

## De dónde sale cada parte

- **[RepartoJS-Demo](https://github.com/hernanjvillarino/RepartoJS-Demo):** consola de operación, mapas Leaflet
  (Esri / OpenStreetMap), rutas por calles reales con OSRM y caché local, movimiento sobre la geometría y vista del cliente.
  Leaflet 1.9.4 está en `vendor/` (licencia BSD-2).
- **[Luciano-Cars](https://github.com/hernanjvillarino/Luciano-Cars):** formato de la tabla de parámetros con umbrales
  (`pids.js` → `js/j1939.js`), diccionario de fallas con sistema, explicación, qué hacer y gravedad (`dtc.js`),
  escáner simulado (`simulador.js`), medidores del "En vivo" (reloj, barra, porcentaje, gráfico), tabla de datos del
  tramo y estado de services y vencimientos.

## Archivos

- `js/j1939.js`: mensajes PGN y parámetros SPN (resolución y desplazamiento de SAE J1939-71), FMI, diccionario de
  fallas, armado y decodificación de tramas CAN y del DM1.
- `js/flota.js`: datos de ejemplo (unidades, choferes, entregas, services, vencimientos, historial). Todo es ficticio.
- `js/simulador.js`: reloj de la simulación, recorridos, datos del motor según lo que hace el camión, reglas de alertas
  y escenarios.
- `js/app.js`: pantallas del panel y de la app del chofer.
- `img/logo-pampapozo.png`: logo tomado del sitio pampapozo.com.ar (conviene reemplazarlo por el archivo original).
