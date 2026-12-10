// Decodificador J1939 de la demo.
// Es la versión para camiones de lo que en Luciano-Cars hacen app/src/lib/obd/pids.js (tabla de datos con
// unidad, rango y umbrales de alerta) y app/src/lib/dtc.js (diccionario de fallas con sistema, explicación,
// qué hacer y gravedad). En vez de PIDs OBD2 que se preguntan uno por uno, un camión transmite solo por el
// bus CAN mensajes PGN con varios parámetros SPN adentro. Acá se arman esos mensajes con los datos simulados
// y se vuelven a decodificar, igual que lo haría el servidor con los datos del equipo telemático.
(function () {
  'use strict';

  // Mensajes (PGN) que publica la computadora del camión. id: identificador CAN de 29 bits (prioridad + PGN + dirección de origen).
  const PGN = {
    61444: { sigla: 'EEC1', nombre: 'Control electrónico del motor 1', id: 0x0CF00400 },
    61443: { sigla: 'EEC2', nombre: 'Control electrónico del motor 2', id: 0x0CF00300 },
    65265: { sigla: 'CCVS', nombre: 'Velocidad del vehículo', id: 0x18FEF100 },
    65262: { sigla: 'ET1', nombre: 'Temperaturas del motor', id: 0x18FEEE00 },
    65263: { sigla: 'EFL/P1', nombre: 'Niveles y presiones del motor', id: 0x18FEEF00 },
    65270: { sigla: 'IC1', nombre: 'Admisión y turbo', id: 0x18FEF600 },
    65271: { sigla: 'VEP1', nombre: 'Tensión eléctrica', id: 0x18FEF700 },
    65276: { sigla: 'DD', nombre: 'Tablero', id: 0x18FEFC17 },
    65266: { sigla: 'LFE', nombre: 'Consumo de combustible', id: 0x18FEF200 },
    65198: { sigla: 'AIR1', nombre: 'Presión de aire de frenos', id: 0x18FEAE30 },
    65110: { sigla: 'AT1T1I', nombre: 'Tanque de AdBlue', id: 0x18FE563D },
    65269: { sigla: 'AMB', nombre: 'Condiciones ambientales', id: 0x18FEF500 },
    65253: { sigla: 'HOURS', nombre: 'Horas de motor', id: 0x18FEE500 },
    65257: { sigla: 'LFC', nombre: 'Combustible total consumido', id: 0x18FEE900 },
    65217: { sigla: 'VDHR', nombre: 'Distancia total (odómetro)', id: 0x18FEC1EE },
    65226: { sigla: 'DM1', nombre: 'Fallas activas', id: 0x18FECA00 },
    65227: { sigla: 'DM2', nombre: 'Fallas anteriores', id: 0x18FECB00 },
  };

  // Parámetros (SPN). Mismo formato que PIDS de Luciano-Cars: nombre, corto, unidad, min, max, dec, alerta { alto, bajo }.
  // Además: pgn, byte de inicio (desde 0), largo en bytes, resolución y desplazamiento según SAE J1939-71.
  // tipo: forma del medidor en el tablero en vivo (reloj, barra, porcentaje, grafico, numero), como en Luciano-Cars.
  const SPN = {
    190: { nombre: 'Régimen del motor', corto: 'RPM', unidad: 'rpm', min: 0, max: 2800, dec: 0, pgn: 61444, b: 3, n: 2, res: 0.125, off: 0, tipo: 'reloj', alerta: { alto: 2300 } },
    513: { nombre: 'Torque real del motor', corto: 'Torque', unidad: '%', min: 0, max: 100, dec: 0, pgn: 61444, b: 2, n: 1, res: 1, off: -125, tipo: 'barra' },
    91: { nombre: 'Posición del acelerador', corto: 'Acelerador', unidad: '%', min: 0, max: 100, dec: 0, pgn: 61443, b: 1, n: 1, res: 0.4, off: 0, tipo: 'barra' },
    92: { nombre: 'Carga del motor', corto: 'Carga', unidad: '%', min: 0, max: 100, dec: 0, pgn: 61443, b: 2, n: 1, res: 1, off: 0, tipo: 'barra' },
    84: { nombre: 'Velocidad del vehículo', corto: 'Velocidad', unidad: 'km/h', min: 0, max: 120, dec: 0, pgn: 65265, b: 1, n: 2, res: 1 / 256, off: 0, tipo: 'reloj', alerta: { alto: 81 } },
    110: { nombre: 'Temperatura del refrigerante', corto: 'Temp. motor', unidad: '°C', min: 20, max: 120, dec: 0, pgn: 65262, b: 0, n: 1, res: 1, off: -40, tipo: 'reloj', alerta: { alto: 102 } },
    175: { nombre: 'Temperatura del aceite', corto: 'Temp. aceite', unidad: '°C', min: 20, max: 140, dec: 0, pgn: 65262, b: 2, n: 2, res: 0.03125, off: -273, tipo: 'barra', alerta: { alto: 120 } },
    98: { nombre: 'Nivel de aceite', corto: 'Nivel aceite', unidad: '%', min: 0, max: 100, dec: 0, pgn: 65263, b: 2, n: 1, res: 0.4, off: 0, tipo: 'porcentaje', alerta: { bajo: 55 } },
    100: { nombre: 'Presión de aceite', corto: 'Presión aceite', unidad: 'bar', min: 0, max: 6, dec: 1, pgn: 65263, b: 3, n: 1, res: 0.04, off: 0, tipo: 'barra', alerta: { bajo: 1.0 } },
    102: { nombre: 'Presión del turbo', corto: 'Turbo', unidad: 'bar', min: 0, max: 3, dec: 2, pgn: 65270, b: 1, n: 1, res: 0.02, off: 0, tipo: 'grafico' },
    168: { nombre: 'Tensión de batería', corto: 'Batería', unidad: 'V', min: 20, max: 32, dec: 1, pgn: 65271, b: 6, n: 2, res: 0.05, off: 0, tipo: 'grafico', alerta: { bajo: 24.4, alto: 29.8 } },
    96: { nombre: 'Nivel de combustible', corto: 'Gasoil', unidad: '%', min: 0, max: 100, dec: 0, pgn: 65276, b: 1, n: 1, res: 0.4, off: 0, tipo: 'porcentaje', alerta: { bajo: 15 } },
    183: { nombre: 'Consumo instantáneo', corto: 'Consumo', unidad: 'L/h', min: 0, max: 80, dec: 1, pgn: 65266, b: 0, n: 2, res: 0.05, off: 0, tipo: 'grafico' },
    1087: { nombre: 'Aire de frenos (circuito 1)', corto: 'Aire frenos', unidad: 'bar', min: 0, max: 12, dec: 1, pgn: 65198, b: 2, n: 1, res: 0.08, off: 0, tipo: 'barra', alerta: { bajo: 6.0 } },
    1761: { nombre: 'Nivel de AdBlue', corto: 'AdBlue', unidad: '%', min: 0, max: 100, dec: 0, pgn: 65110, b: 0, n: 1, res: 0.4, off: 0, tipo: 'porcentaje', alerta: { bajo: 10 } },
    171: { nombre: 'Temperatura exterior', corto: 'Temp. exterior', unidad: '°C', min: -10, max: 50, dec: 0, pgn: 65269, b: 3, n: 2, res: 0.03125, off: -273, tipo: 'numero' },
    247: { nombre: 'Horas de motor', corto: 'Horas motor', unidad: 'h', min: 0, max: 1e6, dec: 0, pgn: 65253, b: 0, n: 4, res: 0.05, off: 0, tipo: 'numero' },
    250: { nombre: 'Combustible total consumido', corto: 'Gasoil total', unidad: 'L', min: 0, max: 1e8, dec: 0, pgn: 65257, b: 4, n: 4, res: 0.5, off: 0, tipo: 'numero' },
    917: { nombre: 'Odómetro', corto: 'Odómetro', unidad: 'km', min: 0, max: 1e7, dec: 0, pgn: 65217, b: 0, n: 4, res: 0.005, off: 0, tipo: 'numero' },
  };

  // Lo que se ve en el tablero en vivo, en este orden (como PIDS_TALLER).
  const SPN_TABLERO = [84, 190, 110, 100, 175, 168, 96, 1761, 183, 92, 91, 1087, 102, 98];
  // Lo que se resume por tramo (mínimo, promedio, máximo), como PIDS_RESUMEN.
  const SPN_RESUMEN = [84, 190, 110, 175, 100, 168, 183, 92, 1087];

  // Modo de falla (FMI) según SAE J1939-73.
  const FMI = {
    0: 'Valor por encima del rango normal (grave)', 1: 'Valor por debajo del rango normal (grave)', 2: 'Dato errático, intermitente o incorrecto',
    3: 'Tensión alta o corto a positivo', 4: 'Tensión baja o corto a masa', 5: 'Corriente baja o circuito abierto', 6: 'Corriente alta o circuito a masa',
    7: 'El sistema mecánico no responde', 8: 'Frecuencia o pulso anormal', 9: 'Frecuencia de actualización anormal', 10: 'Velocidad de cambio anormal',
    11: 'Causa desconocida', 12: 'Componente defectuoso', 13: 'Fuera de calibración', 14: 'Instrucciones especiales', 15: 'Por encima de lo normal (leve)',
    16: 'Por encima de lo normal (moderado)', 17: 'Por debajo de lo normal (leve)', 18: 'Por debajo de lo normal (moderado)', 19: 'Error en el dato recibido de la red',
    31: 'Condición presente',
  };

  // Diccionario de fallas J1939, mismo formato que DTC de Luciano-Cars: s (sistema), d (qué es), q (qué hacer), sev (baja, media, alta).
  // La clave es SPN-FMI.
  const DTC = {
    '110-0': { s: 'Refrigeración', d: 'Temperatura del refrigerante demasiado alta.', q: 'Detener el camión en un lugar seguro y apagar el motor. Seguir andando puede dañar la junta de tapa de cilindros.', sev: 'alta' },
    '110-16': { s: 'Refrigeración', d: 'Temperatura del refrigerante por encima de lo normal.', q: 'Revisar nivel de refrigerante, correa y electroventilador en la próxima parada.', sev: 'media' },
    '100-1': { s: 'Lubricación', d: 'Presión de aceite del motor muy baja.', q: 'Detener el motor de inmediato. Sin presión de aceite el motor se funde en minutos.', sev: 'alta' },
    '100-18': { s: 'Lubricación', d: 'Presión de aceite por debajo de lo normal.', q: 'Controlar nivel de aceite y fugas. Programar revisión de bomba y sensor.', sev: 'media' },
    '98-1': { s: 'Lubricación', d: 'Nivel de aceite del motor muy bajo.', q: 'Completar aceite antes de seguir y buscar la pérdida o el consumo.', sev: 'alta' },
    '98-17': { s: 'Lubricación', d: 'Nivel de aceite del motor algo bajo.', q: 'Completar aceite en la base. Si se repite, revisar consumo de aceite.', sev: 'baja' },
    '175-0': { s: 'Lubricación', d: 'Temperatura del aceite demasiado alta.', q: 'Bajar la carga del motor y revisar el enfriador de aceite.', sev: 'alta' },
    '168-1': { s: 'Eléctrico', d: 'Tensión de batería muy baja.', q: 'El alternador no está cargando. Puede no volver a arrancar: no apagar el motor hasta llegar a la base.', sev: 'media' },
    '168-18': { s: 'Eléctrico', d: 'Tensión de batería por debajo de lo normal.', q: 'Revisar alternador, correa y bornes en la próxima parada.', sev: 'media' },
    '97-0': { s: 'Combustible', d: 'Agua en el gasoil (separador lleno).', q: 'Purgar el filtro separador de agua. Si se repite, revisar el tanque.', sev: 'media' },
    '94-18': { s: 'Combustible', d: 'Presión de alimentación de gasoil baja.', q: 'Filtro de gasoil tapado o bomba de alimentación gastada.', sev: 'media' },
    '102-18': { s: 'Admisión', d: 'Presión del turbo por debajo de lo normal.', q: 'Pérdida de potencia. Revisar mangueras del intercooler y el turbo.', sev: 'media' },
    '1761-1': { s: 'Emisiones', d: 'Nivel de AdBlue muy bajo.', q: 'Cargar AdBlue. Si se vacía, el motor reduce la potencia.', sev: 'media' },
    '1761-17': { s: 'Emisiones', d: 'Nivel de AdBlue bajo.', q: 'Cargar AdBlue en la próxima parada.', sev: 'baja' },
    '3216-2': { s: 'Emisiones', d: 'Sensor de NOx de entrada del catalizador con señal errática.', q: 'No afecta la marcha por ahora. Programar el cambio del sensor.', sev: 'baja' },
    '4364-18': { s: 'Emisiones', d: 'Baja eficiencia del catalizador SCR.', q: 'AdBlue de mala calidad o dosificador con problemas. Puede reducir la potencia.', sev: 'media' },
    '1569-31': { s: 'Motor', d: 'Motor con potencia reducida por protección.', q: 'La computadora limitó el torque por otra falla. Ver las demás fallas activas.', sev: 'alta' },
    '1087-1': { s: 'Frenos', d: 'Presión de aire del circuito de frenos 1 muy baja.', q: 'Detenerse: el freno de servicio puede no responder. Revisar compresor y pérdidas.', sev: 'alta' },
    '651-5': { s: 'Inyección', d: 'Inyector del cilindro 1 con circuito abierto.', q: 'El motor tironea y pierde potencia. Revisar conector y bobina del inyector.', sev: 'alta' },
    '629-12': { s: 'Electrónica', d: 'Falla interna de la computadora del motor.', q: 'Llevar al taller oficial para diagnóstico de la ECU.', sev: 'alta' },
    '639-2': { s: 'Red CAN', d: 'Errores de comunicación en la red CAN del camión.', q: 'Cableado o conector con problema. Puede afectar la lectura de otros datos.', sev: 'media' },
    '84-2': { s: 'Transmisión', d: 'Señal de velocidad del vehículo errática.', q: 'Revisar el sensor de velocidad y el tacógrafo.', sev: 'media' },
  };

  const hex2 = (n) => n.toString(16).toUpperCase().padStart(2, '0');
  const hexId = (id) => id.toString(16).toUpperCase().padStart(8, '0');

  // Valor físico -> bytes dentro del mensaje (little endian, como manda J1939).
  function codificar(spn, valor, data) {
    const d = SPN[spn];
    const maxRaw = d.n === 1 ? 0xFA : d.n === 2 ? 0xFAFF : 0xFAFFFFFF;
    let raw = Math.round((valor - d.off) / d.res);
    raw = Math.max(0, Math.min(maxRaw, raw));
    for (let i = 0; i < d.n; i++) data[d.b + i] = Math.floor(raw / 256 ** i) % 256;
  }

  // Bytes del mensaje -> valor físico. null si el parámetro no está disponible (0xFF...).
  function decodificar(spn, data) {
    const d = SPN[spn];
    let raw = 0;
    for (let i = 0; i < d.n; i++) raw += data[d.b + i] * 256 ** i;
    const noDisp = d.n === 1 ? raw >= 0xFE : d.n === 2 ? raw >= 0xFE00 : raw >= 0xFE000000;
    return noDisp ? null : raw * d.res + d.off;
  }

  // Arma todos los mensajes del bus para un juego de valores. Devuelve [{ pgn, id, data: [8 bytes] }].
  function armarTramas(valores, fallas) {
    const porPgn = {};
    Object.keys(SPN).forEach((k) => {
      const d = SPN[k];
      if (valores[k] == null) return;
      const m = porPgn[d.pgn] || (porPgn[d.pgn] = new Array(8).fill(0xFF));
      codificar(+k, valores[k], m);
    });
    const tramas = Object.keys(porPgn).map((p) => ({ pgn: +p, id: PGN[p].id, data: porPgn[p] }));
    tramas.push({ pgn: 65226, id: PGN[65226].id, data: armarDM1(fallas || []) });
    return tramas;
  }

  // DM1: byte 1 testigos (MIL, rojo de parada, ámbar de advertencia, protección), byte 2 intermitencia,
  // bytes 3 a 6 la primera falla: SPN de 19 bits, FMI de 5 bits y cantidad de ocurrencias.
  function armarDM1(fallas) {
    const t = testigos(fallas);
    const b1 = (t.mil << 6) | (t.rojo << 4) | (t.ambar << 2) | t.prot;
    const f = fallas[0];
    if (!f) return [b1, 0xFF, 0, 0, 0, 0, 0xFF, 0xFF];
    return [b1, 0xFF, f.spn & 0xFF, (f.spn >> 8) & 0xFF, (((f.spn >> 16) & 0x7) << 5) | (f.fmi & 0x1F), Math.min(126, f.oc || 1) & 0x7F, 0xFF, 0xFF];
  }

  function leerDM1(data) {
    const spn = data[2] + (data[3] << 8) + ((data[4] >> 5) << 16);
    return { mil: (data[0] >> 6) & 3, rojo: (data[0] >> 4) & 3, ambar: (data[0] >> 2) & 3, prot: data[0] & 3, spn, fmi: data[4] & 0x1F, oc: data[5] & 0x7F };
  }

  // Qué testigos del tablero se encienden según la gravedad de las fallas activas.
  function testigos(fallas) {
    const t = { mil: 0, rojo: 0, ambar: 0, prot: 0 };
    fallas.forEach((f) => {
      const sev = info(f.spn, f.fmi).sev;
      if (sev === 'alta') t.rojo = 1;
      else t.ambar = 1;
      if (DTC[f.spn + '-' + f.fmi] && DTC[f.spn + '-' + f.fmi].s === 'Emisiones') t.mil = 1;
    });
    return t;
  }

  // Explicación de una falla: la del diccionario o, si no está, una armada con el nombre del SPN y el FMI.
  function info(spn, fmi) {
    const k = spn + '-' + fmi;
    if (DTC[k]) return DTC[k];
    const d = SPN[spn];
    return { s: 'Otro', d: (d ? d.nombre : 'Parámetro SPN ' + spn) + ': ' + (FMI[fmi] || 'FMI ' + fmi).toLowerCase() + '.', q: 'Consultar con el taller.', sev: fmi === 0 || fmi === 1 ? 'alta' : 'media' };
  }

  function formatear(spn, v) {
    const d = SPN[spn];
    if (v == null || Number.isNaN(v)) return '—';
    return Number(v).toLocaleString('es-AR', { minimumFractionDigits: d.dec, maximumFractionDigits: d.dec });
  }

  function enAlerta(spn, v) {
    const a = SPN[spn] && SPN[spn].alerta;
    if (!a || v == null) return false;
    return (a.alto != null && v >= a.alto) || (a.bajo != null && v <= a.bajo);
  }

  // Texto de la trama tal como la mostraría un monitor del bus CAN.
  function tramaTxt(t) {
    return { id: hexId(t.id), datos: t.data.map(hex2).join(' '), pgn: t.pgn, sigla: PGN[t.pgn].sigla, nombre: PGN[t.pgn].nombre };
  }

  window.J1939 = { PGN, SPN, SPN_TABLERO, SPN_RESUMEN, FMI, DTC, codificar, decodificar, armarTramas, leerDM1, testigos, info, formatear, enAlerta, tramaTxt };
})();
