// Datos de ejemplo de la demo: lugares, unidades, choferes, entregas del día, plan de services,
// vencimientos, historial de taller y fallas anteriores. Clientes, choferes, patentes y montos son ficticios.
(function () {
  'use strict';

  const hoy = new Date(); hoy.setHours(12, 0, 0, 0);
  const dia = (n) => { const d = new Date(hoy); d.setDate(d.getDate() + n); return d; };

  const LUGARES = {
    planta: { n: 'Planta de carga Dock Sud', corto: 'Planta Dock Sud', p: [-34.6462, -58.3440], radio: 600, tipo: 'planta' },
    base: { n: 'Base San Fernando', corto: 'Base San Fernando', p: [-34.4446, -58.5662], radio: 350, tipo: 'base' },
  };

  // Entregas del día por unidad. v: ventana horaria del cliente (hora de inicio y fin), l: litros a descargar.
  const UNIDADES = [
    { id: 'U01', color: '#2563EB', modelo: 'Mercedes-Benz Atego 1726', tipo: 'Chasis cisterna 10 m³', cap: 10000, pat: 'AE 318 KT', anio: 2021,
      chofer: 'Ramón Giménez', zona: 'Zona norte · minorista', tanque: 300, sale: 6 * 60 + 40, fin: 'base',
      odo: 186420, horas: 7950, gasoil: 78, adblue: 71, aceite: 88,
      paradas: [
        { n: 'Obra Torres del Río', dir: 'Tigre', p: [-34.4235, -58.5800], l: 3000, v: [8, 11], contacto: 'Jefe de obra' },
        { n: 'Viveros Los Aromos', dir: 'Escobar', p: [-34.3480, -58.7930], l: 2500, v: [9, 13], contacto: 'Administración' },
        { n: 'Constructora Delta Norte', dir: 'Pilar', p: [-34.4500, -58.9000], l: 3500, v: [10, 14], contacto: 'Capataz' },
      ] },
    { id: 'U02', color: '#7C3AED', modelo: 'Mercedes-Benz Atego 1726', tipo: 'Chasis cisterna 17 m³', cap: 17000, pat: 'AD 742 PL', anio: 2019,
      chofer: 'Claudio Benítez', zona: 'Zona oeste · minorista', tanque: 300, sale: 6 * 60 + 25, fin: 'base',
      odo: 298115, horas: 11820, gasoil: 64, adblue: 58, aceite: 68,
      paradas: [
        { n: 'Transportes Arroyo', dir: 'Castelar', p: [-34.6500, -58.6450], l: 5000, v: [8, 10], contacto: 'Encargado de playa' },
        { n: 'Hormigonera La Reja', dir: 'Moreno', p: [-34.6380, -58.8200], l: 6000, v: [9, 12], contacto: 'Jefe de planta' },
        { n: 'Agropecuaria Los Talas', dir: 'Luján', p: [-34.5700, -59.1050], l: 6000, v: [10, 15], contacto: 'Encargado' },
      ] },
    { id: 'U03', color: '#0891B2', modelo: 'Mercedes-Benz Actros 2045', tipo: 'Semirremolque 29 m³', cap: 29000, pat: 'AC 105 RV', anio: 2018,
      chofer: 'Walter Ibarra', zona: 'Zárate y Campana · mayorista', tanque: 600, sale: 6 * 60 + 5, fin: 'planta',
      odo: 612880, horas: 19430, gasoil: 71, adblue: 64, aceite: 84,
      paradas: [
        { n: 'Estación de servicio Ruta 9 km 72', dir: 'Campana', p: [-34.1900, -58.9800], l: 14000, v: [8, 11], contacto: 'Playero a cargo' },
        { n: 'Estación de servicio Zárate Centro', dir: 'Zárate', p: [-34.0980, -59.0280], l: 15000, v: [9, 13], contacto: 'Encargada' },
      ] },
    { id: 'U04', color: '#D97706', modelo: 'Mercedes-Benz Actros 2046', tipo: 'Semirremolque 36 m³', cap: 36000, pat: 'AF 260 MN', anio: 2022,
      chofer: 'Diego Sosa', zona: 'Sur y La Plata · mayorista', tanque: 600, sale: 5 * 60 + 55, fin: 'planta',
      odo: 241300, horas: 6880, gasoil: 52, adblue: 12, aceite: 90,
      paradas: [
        { n: 'Estación de servicio Camino Belgrano', dir: 'Quilmes', p: [-34.7550, -58.2300], l: 12000, v: [7, 10], contacto: 'Encargado' },
        { n: 'Cooperativa de Transporte Ensenada', dir: 'Ensenada', p: [-34.8600, -57.9100], l: 12000, v: [8, 12], contacto: 'Jefe de taller' },
        { n: 'Estación de servicio La Plata Norte', dir: 'La Plata', p: [-34.8900, -57.9800], l: 12000, v: [9, 13], contacto: 'Encargada' },
      ] },
    { id: 'U05', color: '#059669', modelo: 'Mercedes-Benz Axor 2041', tipo: 'Semirremolque 36 m³', cap: 36000, pat: 'AA 884 QB', anio: 2016,
      chofer: 'Sergio Ledesma', zona: 'Cañuelas y San Vicente · mayorista', tanque: 600, sale: 6 * 60 + 15, fin: 'planta',
      odo: 805640, horas: 26110, gasoil: 40, adblue: 66, aceite: 82,
      paradas: [
        { n: 'Tambo La Martina', dir: 'Cañuelas', p: [-35.0500, -58.7600], l: 10000, v: [8, 12], contacto: 'Encargado del tambo' },
        { n: 'Estación de servicio Ruta 205', dir: 'Cañuelas', p: [-35.0400, -58.7300], l: 14000, v: [9, 13], contacto: 'Encargado' },
        { n: 'Agro San Vicente', dir: 'San Vicente', p: [-35.0250, -58.4200], l: 12000, v: [10, 15], contacto: 'Administración' },
      ] },
    { id: 'U06', color: '#64748B', modelo: 'Mercedes-Benz Atego 1726', tipo: 'Chasis cisterna 10 m³', cap: 10000, pat: 'AE 559 GH', anio: 2020,
      chofer: 'Hugo Martínez', zona: 'Zona norte · minorista', tanque: 300, sale: null, fin: 'base',
      odo: 241960, horas: 9410, gasoil: 35, adblue: 48, aceite: 86, taller: 'En taller: falla de inyector del cilindro 1 y service de 240.000 km. Sale mañana.',
      paradas: [] },
  ];

  // Fallas activas al empezar el día (DM1) y fallas anteriores guardadas en la computadora (DM2).
  const FALLAS_INICIALES = {
    U04: [{ spn: 3216, fmi: 2, oc: 4, desde: dia(-3) }],
    U06: [{ spn: 651, fmi: 5, oc: 9, desde: dia(-1) }, { spn: 1569, fmi: 31, oc: 9, desde: dia(-1) }],
  };
  const FALLAS_ANTERIORES = [
    { u: 'U01', spn: 98, fmi: 17, oc: 3, ultima: dia(-12) },
    { u: 'U02', spn: 100, fmi: 18, oc: 2, ultima: dia(-6) },
    { u: 'U02', spn: 98, fmi: 17, oc: 5, ultima: dia(-4) },
    { u: 'U03', spn: 110, fmi: 16, oc: 2, ultima: dia(-20) },
    { u: 'U03', spn: 97, fmi: 0, oc: 1, ultima: dia(-41) },
    { u: 'U04', spn: 1761, fmi: 17, oc: 3, ultima: dia(-9) },
    { u: 'U05', spn: 168, fmi: 18, oc: 4, ultima: dia(-15) },
    { u: 'U05', spn: 4364, fmi: 18, oc: 2, ultima: dia(-33) },
    { u: 'U05', spn: 102, fmi: 18, oc: 1, ultima: dia(-58) },
    { u: 'U06', spn: 651, fmi: 5, oc: 6, ultima: dia(-8) },
  ];

  // Plan de mantenimiento: cada cuántos km y cuándo se hizo por última vez en cada unidad.
  const SERVICES = [
    { k: 'motor', n: 'Service de motor: aceite y filtros', km: 30000 },
    { k: 'gasoil', n: 'Filtros de gasoil y separador de agua', km: 30000 },
    { k: 'aire', n: 'Filtro de aire', km: 60000 },
    { k: 'frenos', n: 'Frenos: cintas, campanas y regulación', km: 40000 },
    { k: 'caja', n: 'Aceite de caja y diferencial', km: 120000 },
    { k: 'engrase', n: 'Engrase general', km: 10000 },
  ];
  const ULTIMO_SERVICE = {
    U01: { motor: 158200, gasoil: 158200, aire: 152000, frenos: 149500, caja: 120400, engrase: 178900 },
    U02: { motor: 270400, gasoil: 270400, aire: 241000, frenos: 262300, caja: 182000, engrase: 287600 },
    U03: { motor: 584500, gasoil: 584500, aire: 556000, frenos: 571200, caja: 505000, engrase: 604300 },
    U04: { motor: 213600, gasoil: 213600, aire: 185000, frenos: 201400, caja: 125200, engrase: 232900 },
    U05: { motor: 779800, gasoil: 762100, aire: 748000, frenos: 771900, caja: 700300, engrase: 798200 },
    U06: { motor: 210300, gasoil: 210300, aire: 184000, frenos: 205800, caja: 128000, engrase: 233100 },
  };

  // Vencimientos de documentación de cada unidad y de cada chofer (días desde hoy).
  const VENCIMIENTOS = [
    { u: 'U01', t: 'RTO (revisión técnica obligatoria)', f: dia(142) }, { u: 'U01', t: 'Seguro', f: dia(48) }, { u: 'U01', t: 'Matafuegos (recarga)', f: dia(19) },
    { u: 'U01', t: 'Habilitación de cargas peligrosas', f: dia(201) }, { u: 'U01', t: 'Prueba hidráulica de la cisterna', f: dia(612) }, { u: 'U01', t: 'Verificación del caudalímetro', f: dia(88) },
    { u: 'U02', t: 'RTO (revisión técnica obligatoria)', f: dia(11) }, { u: 'U02', t: 'Seguro', f: dia(48) }, { u: 'U02', t: 'Matafuegos (recarga)', f: dia(97) },
    { u: 'U02', t: 'Habilitación de cargas peligrosas', f: dia(77) }, { u: 'U02', t: 'Prueba hidráulica de la cisterna', f: dia(-6) }, { u: 'U02', t: 'Verificación del caudalímetro', f: dia(155) },
    { u: 'U03', t: 'RTO (revisión técnica obligatoria)', f: dia(64) }, { u: 'U03', t: 'Seguro', f: dia(2) }, { u: 'U03', t: 'Matafuegos (recarga)', f: dia(130) },
    { u: 'U03', t: 'Habilitación de cargas peligrosas', f: dia(26) }, { u: 'U03', t: 'Prueba hidráulica de la cisterna', f: dia(301) },
    { u: 'U04', t: 'RTO (revisión técnica obligatoria)', f: dia(233) }, { u: 'U04', t: 'Seguro', f: dia(48) }, { u: 'U04', t: 'Matafuegos (recarga)', f: dia(57) },
    { u: 'U04', t: 'Habilitación de cargas peligrosas', f: dia(310) }, { u: 'U04', t: 'Prueba hidráulica de la cisterna', f: dia(1180) },
    { u: 'U05', t: 'RTO (revisión técnica obligatoria)', f: dia(-3) }, { u: 'U05', t: 'Seguro', f: dia(48) }, { u: 'U05', t: 'Matafuegos (recarga)', f: dia(8) },
    { u: 'U05', t: 'Habilitación de cargas peligrosas', f: dia(119) }, { u: 'U05', t: 'Prueba hidráulica de la cisterna', f: dia(45) },
    { u: 'U06', t: 'RTO (revisión técnica obligatoria)', f: dia(176) }, { u: 'U06', t: 'Seguro', f: dia(48) }, { u: 'U06', t: 'Matafuegos (recarga)', f: dia(204) },
    { c: 'Ramón Giménez', t: 'Licencia profesional (LiNTI)', f: dia(390) }, { c: 'Ramón Giménez', t: 'Curso de cargas peligrosas', f: dia(73) },
    { c: 'Claudio Benítez', t: 'Licencia profesional (LiNTI)', f: dia(22) }, { c: 'Claudio Benítez', t: 'Curso de cargas peligrosas', f: dia(140) },
    { c: 'Walter Ibarra', t: 'Licencia profesional (LiNTI)', f: dia(510) }, { c: 'Walter Ibarra', t: 'Curso de cargas peligrosas', f: dia(-12) },
    { c: 'Diego Sosa', t: 'Licencia profesional (LiNTI)', f: dia(260) }, { c: 'Diego Sosa', t: 'Curso de cargas peligrosas', f: dia(201) },
    { c: 'Sergio Ledesma', t: 'Licencia profesional (LiNTI)', f: dia(95) }, { c: 'Sergio Ledesma', t: 'Curso de cargas peligrosas', f: dia(14) },
    { c: 'Hugo Martínez', t: 'Licencia profesional (LiNTI)', f: dia(330) }, { c: 'Hugo Martínez', t: 'Curso de cargas peligrosas', f: dia(167) },
  ];

  // Historial de ingresos al taller (montos de ejemplo, en pesos).
  const HISTORIAL = [
    { u: 'U06', f: dia(-1), km: 241960, taller: 'Concesionario oficial', trabajo: 'Diagnóstico: inyector del cilindro 1 con circuito abierto (SPN 651 FMI 5). Pedido de inyector.', rep: 'Inyector (pedido)', costo: 185000, abierto: true },
    { u: 'U05', f: dia(-9), km: 798200, taller: 'Taller propio', trabajo: 'Engrase general y ajuste de quinta rueda.', rep: 'Grasa, pernos', costo: 96000 },
    { u: 'U02', f: dia(-14), km: 296300, taller: 'Taller propio', trabajo: 'Control por baja presión de aceite (SPN 100 FMI 18). Se cambió el sensor de presión.', rep: 'Sensor de presión de aceite', costo: 142000 },
    { u: 'U04', f: dia(-22), km: 232900, taller: 'Taller propio', trabajo: 'Engrase general. Cambio de 2 cubiertas del semi.', rep: '2 cubiertas 385/65 R22.5', costo: 1780000 },
    { u: 'U03', f: dia(-31), km: 604300, taller: 'Taller propio', trabajo: 'Engrase general. Reemplazo de manguera del intercooler.', rep: 'Manguera intercooler, abrazaderas', costo: 214000 },
    { u: 'U05', f: dia(-38), km: 791100, taller: 'Electricidad del automotor', trabajo: 'Alternador con carga baja (SPN 168 FMI 18). Reparación de alternador y correa nueva.', rep: 'Regulador, carbones, correa poly-V', costo: 395000 },
    { u: 'U01', f: dia(-44), km: 178900, taller: 'Taller propio', trabajo: 'Engrase general y control de la bomba del equipo distribuidor.', rep: 'Grasa, retén de bomba', costo: 88000 },
    { u: 'U03', f: dia(-63), km: 584500, taller: 'Concesionario oficial', trabajo: 'Service de motor de 585.000 km: aceite, filtros de aceite, gasoil y separador.', rep: 'Aceite 15W40 (40 L), 3 filtros', costo: 1650000 },
    { u: 'U02', f: dia(-71), km: 270400, taller: 'Concesionario oficial', trabajo: 'Service de motor de 270.000 km.', rep: 'Aceite 15W40 (24 L), 3 filtros', costo: 980000 },
    { u: 'U05', f: dia(-82), km: 779800, taller: 'Concesionario oficial', trabajo: 'Service de motor de 780.000 km. Cambio de filtro de aire.', rep: 'Aceite 15W40 (40 L), 4 filtros', costo: 1890000 },
    { u: 'U04', f: dia(-96), km: 213600, taller: 'Concesionario oficial', trabajo: 'Service de motor de 213.000 km dentro de garantía.', rep: 'Aceite 10W40 (40 L), 3 filtros', costo: 1420000 },
    { u: 'U06', f: dia(-104), km: 210300, taller: 'Concesionario oficial', trabajo: 'Service de motor de 210.000 km.', rep: 'Aceite 15W40 (24 L), 3 filtros', costo: 960000 },
    { u: 'U01', f: dia(-131), km: 158200, taller: 'Concesionario oficial', trabajo: 'Service de motor de 158.000 km.', rep: 'Aceite 15W40 (24 L), 3 filtros', costo: 940000 },
    { u: 'U03', f: dia(-150), km: 571200, taller: 'Taller propio', trabajo: 'Frenos: cambio de cintas del tractor y regulación del semi.', rep: 'Juego de cintas, 2 pulmones', costo: 1240000 },
    { u: 'U05', f: dia(-172), km: 771900, taller: 'Taller propio', trabajo: 'Frenos: cintas y campanas del semi.', rep: 'Cintas, 2 campanas', costo: 1580000 },
    { u: 'U02', f: dia(-205), km: 262300, taller: 'Taller propio', trabajo: 'Frenos: cambio de cintas delanteras.', rep: 'Juego de cintas', costo: 610000 },
  ];

  window.FLOTA = { hoy, dia, LUGARES, UNIDADES, FALLAS_INICIALES, FALLAS_ANTERIORES, SERVICES, ULTIMO_SERVICE, VENCIMIENTOS, HISTORIAL };
})();
