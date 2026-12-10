// Simulador de la flota: reemplaza al equipo telemático (GPS + CAN J1939 + 4G) que va instalado en cada camión.
// Mueve cada unidad por calles reales (rutas de OSRM sobre OpenStreetMap, como en RepartoJS-Demo), arma los
// datos del motor según lo que está haciendo el camión (como el escáner simulado de Luciano-Cars) y genera
// las alertas y fallas que vería el encargado de flota.
(function () {
  'use strict';
  const { SPN, SPN_TABLERO, SPN_RESUMEN, armarTramas, decodificar, leerDM1, enAlerta, info } = window.J1939;
  const F = window.FLOTA;

  // ---------- utilidades
  const hav = (a, b) => { const R = 6371, t = Math.PI / 180, dl = (b[0] - a[0]) * t, dg = (b[1] - a[1]) * t, x = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.sin(dg / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
  const hm = (m) => { m = Math.round(m); m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const litros = (n) => Math.round(n).toLocaleString('es-AR') + ' L';
  const lugarFin = (u) => F.LUGARES[u.def.fin];

  // ---------- rutas reales (OSRM) con respaldo en línea recta
  const OSRM = 'https://router.project-osrm.org';
  const CACHE = 'pampapozo-osrm-v1';
  const VMAX = 80; // km/h, máximo para camiones con cargas peligrosas en ruta
  async function getJSON(u, ms) {
    const c = new AbortController(), tm = setTimeout(() => c.abort(), ms);
    try { const r = await fetch(u, { signal: c.signal }); if (!r.ok) throw new Error('http ' + r.status); const j = await r.json(); if (j.code !== 'Ok') throw new Error(j.code); return j; }
    finally { clearTimeout(tm); }
  }
  const cs = (ps) => ps.map((p) => p[1].toFixed(6) + ',' + p[0].toFixed(6)).join(';');

  // Convierte un tramo de OSRM en puntos con tiempo y distancia acumulados, ajustando la velocidad a la de un camión.
  function tramoOSRM(leg) {
    const g = [], tt = [], dd = [], nn = [];
    let t = 0, d = 0;
    leg.steps.forEach((st) => {
      const pts = st.geometry.coordinates.map((c) => [c[1], c[0]]);
      const km = st.distance / 1000;
      const min = Math.max((st.duration / 60) * 1.2, (km / VMAX) * 60);
      let largo = 0; for (let i = 1; i < pts.length; i++) largo += hav(pts[i - 1], pts[i]);
      pts.forEach((p, i) => {
        if (i > 0) { const k = hav(pts[i - 1], p); d += km * (largo ? k / largo : 0); t += min * (largo ? k / largo : 0); }
        const l = g[g.length - 1];
        if (!l || l[0] !== p[0] || l[1] !== p[1]) { g.push(p); tt.push(t); dd.push(d); nn.push(st.name || st.ref || ''); }
      });
    });
    return { g, tt, dd, nn, dur: t, km: d };
  }
  function tramoRecto(a, b) {
    const km = hav(a, b) * 1.3, dur = (km / 45) * 60, g = [], tt = [], dd = [], nn = [];
    for (let i = 0; i <= 20; i++) { const f = i / 20; g.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); tt.push(dur * f); dd.push(km * f); nn.push(''); }
    return { g, tt, dd, nn, dur, km };
  }
  const puntos = (d) => [F.LUGARES.planta.p, ...d.paradas.map((p) => p.p), F.LUGARES[d.fin].p];
  const RUTAS = {};
  async function cargarRutas() {
    let C = null;
    try { C = JSON.parse(localStorage.getItem(CACHE) || 'null'); } catch (e) { /* sin caché */ }
    if (!C) {
      C = {};
      for (const d of F.UNIDADES) {
        if (!d.paradas.length) continue;
        const r = await getJSON(`${OSRM}/route/v1/driving/${cs(puntos(d))}?overview=false&steps=true&geometries=geojson`, 9000);
        C[d.id] = { legs: r.routes[0].legs.map(tramoOSRM), wp: r.waypoints.map((w) => w.location) };
      }
      try { localStorage.setItem(CACHE, JSON.stringify(C)); } catch (e) { /* sin espacio */ }
    }
    Object.assign(RUTAS, C);
  }

  // ---------- estado de la simulación
  let S = null;
  const INICIO = 5 * 60 + 45;
  const tCarga = (l) => 20 + l / 2000;
  const tDescarga = (l) => 10 + l / 700;
  const FACT_CHOFER = { 'Ramón Giménez': 0.6, 'Claudio Benítez': 0.8, 'Walter Ibarra': 1.6, 'Diego Sosa': 0.5, 'Sergio Ledesma': 1.1, 'Hugo Martínez': 0.7 };

  function armarUnidad(d) {
    const r = RUTAS[d.id];
    const pts = puntos(d);
    const legs = d.paradas.length ? (r ? r.legs : pts.slice(0, -1).map((p, i) => tramoRecto(p, pts[i + 1]))) : [];
    if (r) r.wp.forEach((w, i) => { if (i > 0 && i <= d.paradas.length) d.paradas[i - 1].p = [w[1], w[0]]; });
    const carga = d.paradas.reduce((a, p) => a + p.l, 0);
    // línea de tiempo del día: carga en planta, viajes, esperas y descargas
    const segs = [];
    if (d.sale != null) {
      let t = d.sale;
      segs.push({ k: 'carga', t0: t, t1: (t += tCarga(carga)) });
      legs.forEach((L, i) => {
        segs.push({ k: 'viaje', t0: t, t1: (t += L.dur), leg: i });
        const p = d.paradas[i];
        if (!p) return;
        if (t < p.v[0] * 60) segs.push({ k: 'espera', t0: t, t1: (t = p.v[0] * 60), parada: i });
        segs.push({ k: 'descarga', t0: t, t1: (t += tDescarga(p.l)), parada: i });
      });
      segs.push({ k: 'fin', t0: t, t1: 1e9 });
    }
    const u = {
      def: d, id: d.id, legs, segs, carga, delay: 0, pausa: null, fase: d.taller ? 'taller' : 'previa',
      pos: d.taller ? [...F.LUGARES.base.p] : [...F.LUGARES.planta.p], vel: 0, rumbo: 0, calle: '', motor: false, tMotor: 0,
      abordo: 0, entregado: 0, paradas: d.paradas.map((p) => ({ ...p, st: 'pend', llegada: null, fin: null, avisado: false })),
      fallas: (F.FALLAS_INICIALES[d.id] || []).map((f) => ({ ...f, t: null })),
      x: { refr: 24, aceiteT: 26, bat: 25.1, aire: 7.9, gasoilL: (d.gasoil / 100) * d.tanque, adblue: d.adblue, odo: d.odo, horas: d.horas, gasoilTot: d.horas * 14.2, gasoilRuta: 0, lvl: d.aceite },
      val: {}, tramas: [], serie: {}, stats: {}, bajo: {}, kmHoy: 0, litrosHoy: 0, frenadas: 0, excesos: 0, ralenti: 0, ralentiAcc: 0, escen: {}, acel: 0, velPrev: 0, bandeja: [], pantalla: null,
    };
    SPN_TABLERO.forEach((s) => (u.serie[s] = []));
    return u;
  }

  function iniciar() {
    S = { t: INICIO, run: S ? S.run : true, speed: S ? S.speed : 1, sel: S ? S.sel : 'U03', mod: S ? S.mod : 'vivo', unidades: F.UNIDADES.map((d) => armarUnidad(JSON.parse(JSON.stringify(d)))), feed: [], alertas: [], ultMin: INICIO, nAlerta: 0, nMsg: 0, vista: S ? S.vista : 'panel', chofer: S ? S.chofer : 'U03', tab: S ? S.tab : 'ruta' };
    S.unidades.forEach((u) => { telemetria(u, 0); });
    log(null, null, 'Arranca la jornada. 5 unidades programadas desde Planta Dock Sud; la U06 está en el taller.', 'inf');
    return S;
  }

  // ---------- registro y alertas
  function log(t, u, txt, k) { S.feed.unshift({ t: t == null ? S.t : t, u: u ? u.id : null, txt, k: k || 'inf' }); S.feed = S.feed.slice(0, 80); }
  function alerta(u, clave, a) {
    const ya = S.alertas.find((x) => x.u === u.id && x.clave === clave && x.activa);
    if (ya) return ya;
    const al = { id: ++S.nAlerta, u: u.id, clave, t: S.t, activa: true, vista: false, ...a };
    S.alertas.unshift(al);
    log(null, u, a.titulo + '. ' + a.txt, a.sev === 'alta' ? 'bad' : 'wn');
    const c = paraChofer(u, al);
    if (c) avisarChofer(u, { ...c, sev: al.sev, tipo: al.tipo, alerta: al.id });
    return al;
  }
  // Lo que ve el chofer en el celular cuando se genera una alerta de su camión, en palabras simples.
  function paraChofer(u, a) {
    if (a.tipo === 'falla') { const i = info(a.spn, a.fmi); return { titulo: (i.sev === 'alta' ? 'Detené el camión: ' : 'Aviso del motor: ') + i.d.charAt(0).toLowerCase() + i.d.slice(1), txt: i.q }; }
    if (a.tipo === 'velocidad') return { titulo: 'Bajá la velocidad', txt: `Ibas a ${Math.round(u.vel)} km/h. El máximo con carga peligrosa es 80 km/h.` };
    if (a.tipo === 'detencion') return { titulo: 'La base ve que estás detenido', txt: 'Si tenés un problema, mandá una novedad desde la app o llamá a la base.' };
    if (a.tipo === 'panico') return { titulo: 'Alerta de pánico enviada', txt: 'La base ya ve tu ubicación y te va a llamar. Si podés, quedate en un lugar seguro.' };
    if (a.tipo === 'valor') return { titulo: a.titulo, txt: a.txt };
    return null;
  }
  // Bandeja de mensajes de la app del chofer. Los graves se muestran a pantalla completa hasta que el chofer los confirma.
  function avisarChofer(u, m) {
    const msg = { id: ++S.nMsg, t: S.t, leido: false, ...m };
    u.bandeja.unshift(msg); u.bandeja = u.bandeja.slice(0, 30);
    if (m.sev === 'alta' || m.tipo === 'velocidad' || m.tipo === 'central') u.pantalla = msg;
    return msg;
  }
  function cerrarAlerta(u, clave) { S.alertas.forEach((a) => { if (a.u === u.id && a.clave === clave && a.activa) { a.activa = false; a.fin = S.t; } }); }
  function agregarFalla(u, spn, fmi) {
    if (u.fallas.some((f) => f.spn === spn && f.fmi === fmi)) return;
    u.fallas.push({ spn, fmi, oc: 1, desde: new Date(), t: S.t });
    const i = info(spn, fmi);
    alerta(u, 'dtc-' + spn + '-' + fmi, { tipo: 'falla', spn, fmi, sev: i.sev, titulo: `Falla nueva en ${u.id}: SPN ${spn} FMI ${fmi}`, txt: i.d + ' ' + i.q });
  }
  function quitarFalla(u, spn, fmi) { u.fallas = u.fallas.filter((f) => !(f.spn === spn && (fmi == null || f.fmi === fmi))); cerrarAlerta(u, 'dtc-' + spn + '-' + fmi); }

  // ---------- movimiento
  const tau = (u) => S.t - u.delay;
  function segActual(u) { const t = tau(u); return u.segs.find((s) => t >= s.t0 && t < s.t1) || null; }
  function sobreTramo(L, x) {
    const tt = L.tt; let i = 1;
    while (i < tt.length - 1 && tt[i] < x) i++;
    const span = tt[i] - tt[i - 1] || 1e-6, r = clamp((x - tt[i - 1]) / span, 0, 1), a = L.g[i - 1], b = L.g[i];
    const v = span > 1e-6 ? ((L.dd[i] - L.dd[i - 1]) / span) * 60 : 0;
    return { p: [a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r], km: L.dd[i - 1] + (L.dd[i] - L.dd[i - 1]) * r, v, calle: L.nn[i] || L.nn[i - 1] || '', rumbo: Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI };
  }

  // Hora estimada de llegada a cada parada pendiente (con las demoras acumuladas).
  function eta(u, i) {
    const s = u.segs.find((x) => x.k === 'viaje' && x.leg === i);
    return s ? s.t1 + u.delay : null;
  }
  function etaFin(u) { const s = u.segs.find((x) => x.k === 'fin'); return s ? s.t0 + u.delay : null; }

  function paso(u, dt) {
    const d = u.def;
    if (u.fase === 'taller') { telemetria(u, dt); return; }
    if (u.pausa) u.delay += dt;
    const s = segActual(u), t = tau(u);
    const antes = u.fase;
    let vObj = 0;
    if (!s) {
      u.fase = d.sale != null && t < d.sale ? 'previa' : 'fin';
    } else if (s.k === 'carga') {
      u.fase = 'carga'; u.pos = [...F.LUGARES.planta.p];
      u.abordo = u.carga * clamp((t - s.t0 - 8) / (s.t1 - s.t0 - 12), 0, 1);
    } else if (s.k === 'viaje') {
      u.fase = s.leg < d.paradas.length ? 'ruta' : 'vuelta';
      const L = u.legs[s.leg], q = sobreTramo(L, t - s.t0);
      const km0 = u.kmLeg && u.kmLeg.leg === s.leg ? u.kmLeg.km : 0;
      if (!u.pausa) { u.kmHoy += Math.max(0, q.km - km0); u.x.odo += Math.max(0, q.km - km0); }
      u.kmLeg = { leg: s.leg, km: q.km };
      u.pos = q.p; u.calle = q.calle; u.rumbo = q.rumbo;
      const borde = Math.min(t - s.t0, s.t1 - t);
      vObj = u.pausa ? 0 : q.v * clamp(borde / 1.2, 0.25, 1);
      if (u.escen.velocidad && S.t < u.escen.velocidad) vObj = Math.max(vObj, 94);
      const p = d.paradas[s.leg];
      if (p) {
        const st = u.paradas[s.leg];
        st.st = 'camino';
        const falta = s.t1 - t;
        if (!st.avisado && falta <= 20 && falta > 0 && !u.pausa) { st.avisado = true; log(null, u, `Aviso automático a ${p.n}: el camión llega en unos 20 minutos.`, 'rt'); }
      }
    } else if (s.k === 'espera') {
      u.fase = 'espera'; const p = d.paradas[s.parada]; u.pos = [...p.p]; llegar(u, s.parada);
    } else if (s.k === 'descarga') {
      u.fase = 'descarga'; const p = d.paradas[s.parada], st = u.paradas[s.parada]; u.pos = [...p.p]; llegar(u, s.parada);
      st.st = 'descarga';
      const f = clamp((t - s.t0 - 5) / (s.t1 - s.t0 - 8), 0, 1);
      st.desc = p.l * f;
    }
    if (s && s.k === 'fin' || (!s && u.fase === 'fin')) {
      u.fase = 'fin'; u.pos = [...lugarFin(u).p];
      if (antes !== 'fin' && antes !== 'previa') log(null, u, `${u.id} llegó a ${lugarFin(u).corto}. Recorrió ${u.kmHoy.toFixed(0)} km y entregó ${litros(u.litrosHoy)}.`, 'ok');
    }
    // terminar descargas que ya pasaron
    u.paradas.forEach((st, i) => {
      const sd = u.segs.find((x) => x.k === 'descarga' && x.parada === i);
      if (sd && t >= sd.t1 && st.st !== 'hecha') {
        st.st = 'hecha'; st.fin = sd.t1 + u.delay; st.desc = st.l; u.litrosHoy += st.l; u.abordo = Math.max(0, u.abordo - st.l);
        log(null, u, `${u.id} terminó la descarga en ${st.n}: ${litros(st.l)} en ${Math.round(sd.t1 - sd.t0)} min. Remito firmado.`, 'ok');
        avisarChofer(u, { tipo: 'ruta', sev: 'baja', titulo: `Entrega confirmada en ${st.n}`, txt: `${litros(st.l)} despachados. El remito firmado ya está en la base.` });
      }
    });
    if (antes === 'carga' && u.fase === 'ruta') { u.abordo = u.carga; log(null, u, `${u.id} salió de Planta Dock Sud con ${litros(u.carga)} para ${d.paradas.length} clientes.`, 'rt'); }
    if (antes === 'previa' && u.fase === 'carga') log(null, u, `${u.id} entró a cargar en Planta Dock Sud (${d.chofer}).`, 'inf');
    // velocidad suavizada y aceleración
    const k = 1 - Math.exp(-dt * 4);
    const ruido = vObj > 5 ? Math.sin(S.t * 2.3 + d.sale) * 2.2 : 0;
    const vPrev = u.vel;
    u.vel = Math.max(0, u.vel + (vObj + ruido - u.vel) * k);
    if (vObj === 0 && u.vel < 0.8) u.vel = 0;
    u.acel = dt > 0 ? (u.vel - vPrev) / dt : 0; // km/h por minuto
    telemetria(u, dt);
  }

  function llegar(u, i) {
    const st = u.paradas[i];
    if (st.llegada == null) {
      st.llegada = S.t; const tarde = S.t > st.v[1] * 60;
      log(null, u, `${u.id} llegó a ${st.n} (${st.dir})${tarde ? ', fuera de la ventana del cliente' : ''}.`, tarde ? 'wn' : 'ok');
    }
  }

  // ---------- datos del motor según lo que hace el camión
  function telemetria(u, dt) {
    const d = u.def, x = u.x, f = u.fase;
    const enRuta = (f === 'ruta' || f === 'vuelta');
    const pto = f === 'descarga';
    const motor = f === 'carga' || pto || (enRuta && !(u.pausa && u.pausa.apagado)) || (f === 'fin' && tau(u) < etaFin(u) - u.delay + 4) || (f === 'previa' && d.sale != null && tau(u) > d.sale - 6);
    if (motor && !u.motor) { u.tMotor = S.t; u.stats = {}; }
    u.motor = motor;
    const hora = S.t / 60, amb = 24 + 7 * Math.sin(Math.PI * (hora - 9) / 12);
    const lleno = u.carga ? u.abordo / Math.max(1, d.cap) : 0;
    const chico = d.cap <= 17000;
    let rpm = 0, carga = 0, acel = 0, cons = 0, turbo = 0;
    if (motor) {
      if (enRuta && u.vel > 2) {
        const B = [0, 7, 13, 19, 26, 33, 41, 50, 59, 68, 77, 86, 140];
        let g = 0; while (g < B.length - 2 && u.vel >= B[g + 1]) g++;
        rpm = 1050 + 650 * ((u.vel - B[g]) / (B[g + 1] - B[g])) + (u.acel > 3 ? 120 : 0);
        carga = clamp(12 + 22 * lleno + u.vel * 0.25 + (u.acel > 3 ? 30 : u.acel < -3 ? -20 : 6) + 4 * Math.sin(S.t * 3.1), 4, 98);
        acel = u.acel < -3 ? 0 : clamp(carga * 0.85 + 3 * Math.sin(S.t * 5), 0, 100);
        cons = (3 + carga * 0.36) * (chico ? 0.62 : 1);
      } else if (pto) { rpm = 1040 + 15 * Math.sin(S.t * 7); carga = 34; acel = 0; cons = chico ? 4.2 : 5.8; }
      else { rpm = 640 + 14 * Math.sin(S.t * 9); carga = 11; acel = 0; cons = chico ? 2.1 : 2.7; }
      turbo = clamp(0.05 + (carga / 100) * 2.1 * (rpm > 900 ? 1 : 0.2), 0, 2.6);
    }
    // temperaturas
    let objRefr = motor ? (enRuta ? 86 + lleno * 3 : 82) : amb;
    if (u.escen.recal && motor) objRefr = 113;
    const vRefr = motor ? (u.escen.recal ? 0.55 : 2.2) : 0.09;
    x.refr += clamp(objRefr - x.refr, -vRefr * dt, vRefr * dt);
    const objAc = motor ? x.refr + 9 : amb;
    x.aceiteT += clamp(objAc - x.aceiteT, -1.2 * dt, 1.2 * dt);
    // presión de aceite
    let pres = motor ? (1.5 + ((rpm - 640) / 1000) * 2.5) * (1 - 0.004 * (x.aceiteT - 90)) : 0;
    if (u.escen.aceite && motor) { u.escen.aceiteF = Math.max(0.12, (u.escen.aceiteF || 1) - dt * 0.12); pres *= u.escen.aceiteF; }
    // eléctrico
    let objBat = motor ? 27.9 : 25.1;
    if (u.escen.alternador) objBat = motor ? 23.4 : 23.0;
    x.bat += clamp(objBat - x.bat, -(u.escen.alternador ? 0.05 : 1.5) * dt, 1.5 * dt);
    // aire de frenos
    if (motor) x.aire += clamp(8.6 - x.aire, -2 * dt, 0.8 * dt); else x.aire += clamp(7.6 - x.aire, -0.02 * dt, 0);
    if (enRuta && u.acel < -6) x.aire = Math.max(6.6, x.aire - 0.3 * dt * 4);
    // consumos y contadores
    x.gasoilL = Math.max(0, x.gasoilL - (cons * dt) / 60);
    x.gasoilTot += (cons * dt) / 60;
    if (enRuta && u.vel > 2) x.gasoilRuta += (cons * dt) / 60;
    x.adblue = Math.max(0, x.adblue - ((cons * 0.05 * dt) / 60 / 60) * 100);
    if (motor) x.horas += dt / 60;
    // conducción: frenadas bruscas y ralentí
    if (enRuta && u.vel > 15 && u.vel < 60 && !u.pausa && Math.random() < dt * 0.012 * (FACT_CHOFER[d.chofer] || 1)) {
      u.frenadas++; log(null, u, `Frenada brusca de ${u.id} (${d.chofer})${u.calle ? ' en ' + u.calle : ''}.`, 'wn');
    }
    if (motor && !enRuta && !pto && f !== 'carga') { u.ralentiAcc += dt; if (u.ralentiAcc > 10) u.ralenti += dt; } else u.ralentiAcc = 0;

    const ruido = (a, s) => a * Math.sin(S.t * s + d.cap);
    const fis = {
      190: rpm, 513: motor ? carga * 0.9 : 0, 91: acel, 92: carga, 84: u.vel, 110: x.refr + ruido(0.3, 2.1), 175: x.aceiteT, 98: x.lvl,
      100: pres + (motor ? ruido(0.05, 6) : 0), 102: turbo, 168: x.bat + ruido(0.04, 4.4), 96: (x.gasoilL / d.tanque) * 100, 183: cons,
      1087: x.aire, 1761: x.adblue, 171: amb, 247: x.horas, 250: x.gasoilTot, 917: x.odo,
    };
    // lo que llega al servidor: tramas CAN armadas con los valores y decodificadas otra vez
    u.tramas = armarTramas(fis, u.fallas);
    const val = {};
    u.tramas.forEach((tr) => { if (tr.pgn === 65226) { u.dm1 = leerDM1(tr.data); return; } Object.keys(SPN).forEach((k) => { if (SPN[k].pgn === tr.pgn) val[k] = decodificar(+k, tr.data); }); });
    u.val = val;
    if (dt > 0) reglas(u, dt);
  }

  // ---------- reglas: valores fuera de rango, fallas y alertas de seguridad
  function reglas(u, dt) {
    const v = u.val, enRuta = u.fase === 'ruta' || u.fase === 'vuelta';
    const dur = (k, cond) => { u.bajo[k] = cond ? (u.bajo[k] || 0) + dt : 0; return u.bajo[k]; };
    if (u.motor) {
      // temperatura del motor
      if (v[110] >= 101) agregarFalla(u, 110, 16);
      if (v[110] >= 106 && !u.fallas.some((f) => f.spn === 110 && f.fmi === 0)) {
        quitarFalla(u, 110, 16); agregarFalla(u, 110, 0);
        if (enRuta) parar(u, 'falla', 'Detenido por recalentamiento', true);
      }
      // presión de aceite
      if (dur('aceite', v[100] != null && v[100] < 1.0 && v[190] > 500) > 0.4 && !u.fallas.some((f) => f.spn === 100)) {
        agregarFalla(u, 100, 1); if (enRuta) parar(u, 'falla', 'Detenido por baja presión de aceite', true);
      }
      // batería
      if (dur('bat', v[168] < 24.4) > 1.5) agregarFalla(u, 168, 18);
      if (v[168] < 23.8) { quitarFalla(u, 168, 18); agregarFalla(u, 168, 1); }
    }
    if (v[1761] <= 10 && !u.fallas.some((f) => f.spn === 1761)) agregarFalla(u, 1761, 17);
    if (v[1761] <= 5 && !u.fallas.some((f) => f.spn === 1761 && f.fmi === 1)) { quitarFalla(u, 1761, 17); agregarFalla(u, 1761, 1); }
    if (v[96] <= 15) alerta(u, 'gasoil', { tipo: 'valor', sev: 'media', titulo: `Poco gasoil en ${u.id}`, txt: `Queda ${Math.round(v[96])}% en el tanque del camión.` });
    // exceso de velocidad
    if (dur('vel', v[84] > 81) > 0.3) {
      const a = S.alertas.find((x) => x.u === u.id && x.clave === 'vel' && x.activa);
      if (!a) { u.excesos++; alerta(u, 'vel', { tipo: 'velocidad', sev: 'alta', titulo: `Exceso de velocidad en ${u.id}`, txt: `${Math.round(v[84])} km/h${u.calle ? ' en ' + u.calle : ''}. Máximo 80 km/h para cargas peligrosas.` }); }
    } else if (v[84] < 78) cerrarAlerta(u, 'vel');
    // detención no prevista
    if (u.pausa && !u.pausa.falla && dur('det', true) > 8) alerta(u, 'det', { tipo: 'detencion', sev: 'media', titulo: `Detención no prevista de ${u.id}`, txt: `Lleva ${Math.round(u.bajo.det)} min parado${u.calle ? ' en ' + u.calle : ''}, fuera de un cliente o de la planta.` });
  }

  function parar(u, tipo, txt, falla) { if (u.pausa) return; u.pausa = { tipo, txt, falla: !!falla, apagado: !!falla, t: S.t }; log(null, u, `${u.id}: ${txt}${u.calle ? ' en ' + u.calle : ''}.`, 'bad'); }
  function reanudar(u, txt) {
    if (!u.pausa) return;
    const min = Math.round(S.t - u.pausa.t);
    u.pausa = null; u.bajo.det = 0; cerrarAlerta(u, 'det');
    log(null, u, `${u.id} retomó el viaje después de ${min} min. ${txt || ''}`.trim(), 'rt');
  }

  // ---------- escenarios para probar en la demo
  const elegir = (pref) => { const u = S.unidades.find((x) => x.id === pref); const anda = (x) => (x.fase === 'ruta' || x.fase === 'vuelta') && !x.pausa; if (u && anda(u)) return u; return S.unidades.find(anda) || u; };
  const ESCENARIOS = {
    recal: { n: 'Recalentamiento en ruta', fn(p) { const u = elegir(p || 'U03'); u.escen.recal = true; log(null, u, `${u.id}: empieza a subir la temperatura del motor (escenario de prueba).`, 'inf'); return u; } },
    aceite: { n: 'Baja presión de aceite', fn(p) { const u = elegir(p || 'U02'); u.escen.aceite = true; u.escen.aceiteF = 1; log(null, u, `${u.id}: baja la presión de aceite (escenario de prueba).`, 'inf'); return u; } },
    alternador: { n: 'Alternador que no carga', fn(p) { const u = elegir(p || 'U05'); u.escen.alternador = true; log(null, u, `${u.id}: el alternador deja de cargar (escenario de prueba).`, 'inf'); return u; } },
    velocidad: { n: 'Exceso de velocidad', fn(p) { const u = elegir(p || 'U04'); u.escen.velocidad = S.t + 8; return u; } },
    detencion: { n: 'Detención no prevista', fn(p) { const u = elegir(p || 'U01'); parar(u, 'detencion', 'Se detuvo fuera de la ruta prevista'); return u; } },
    panico: { n: 'Botón de pánico', fn(p) { const u = elegir(p || 'U05'); alerta(u, 'panico', { tipo: 'panico', sev: 'alta', titulo: `Botón de pánico en ${u.id}`, txt: `${u.def.chofer} pidió ayuda${u.calle ? ' en ' + u.calle : ''}. Llamar al chofer y, si no responde, a la policía con la ubicación.` }); return u; } },
  };

  // Resolver una situación desde el panel (lo que haría el encargado de flota).
  function resolver(uId, que) {
    const u = S.unidades.find((x) => x.id === uId);
    if (!u) return;
    if (que === 'falla') {
      u.escen.recal = false; u.escen.aceite = false; u.escen.alternador = false; u.escen.aceiteF = 1;
      [110, 100, 168].forEach((s) => quitarFalla(u, s));
      u.x.refr = Math.min(u.x.refr, 90); u.x.bat = Math.max(u.x.bat, 27.5);
      reanudar(u, 'Auxilio mecánico en el lugar, falla resuelta.');
    } else if (que === 'det') reanudar(u, 'El chofer informó el motivo por la app.');
    else if (que === 'panico') { cerrarAlerta(u, 'panico'); log(null, u, `Botón de pánico de ${u.id}: el chofer confirmó que está bien (falsa alarma).`, 'ok'); }
    else if (que === 'auxilio') { log(null, u, `Se pidió auxilio mecánico para ${u.id}${u.calle ? ' en ' + u.calle : ''}. Se avisó a los clientes pendientes de la demora.`, 'rt'); avisarChofer(u, { tipo: 'central', sev: 'media', titulo: 'Auxilio en camino', txt: 'El auxilio mecánico va hacia tu ubicación. No muevas el camión.' }); }
    else if (que === 'taller') { log(null, u, `Turno de taller programado para ${u.id} al terminar la jornada.`, 'ok'); avisarChofer(u, { tipo: 'central', sev: 'baja', titulo: 'Turno de taller', txt: 'Al terminar el recorrido, dejá el camión en el taller de la base.' }); }
    else if (que === 'aviso') { u.escen.velocidad = 0; u.bajo.vel = 0; u.vel = Math.min(u.vel, 76); cerrarAlerta(u, 'vel'); log(null, u, `Se le avisó a ${u.def.chofer} por la app del chofer que baje la velocidad.`, 'rt'); avisarChofer(u, { tipo: 'central', sev: 'media', titulo: 'Mensaje de la base', txt: 'Respetá el máximo de 80 km/h. Gracias.' }); }
    else if (que === 'llamar') { log(null, u, `Llamada a ${u.def.chofer} (${u.id}) desde el panel.`, 'rt'); avisarChofer(u, { tipo: 'central', sev: 'media', titulo: 'La base te está llamando', txt: 'Atendé cuando estés detenido en un lugar seguro.' }); }
    else if (que === 'adblue') { u.x.adblue = 92; quitarFalla(u, 1761); log(null, u, `${u.id} cargó AdBlue.`, 'ok'); }
  }

  // Lo que hace el chofer desde su app.
  const NOVEDADES = { demora: 'Demora en el cliente', transito: 'Corte o tránsito en la ruta', mecanica: 'Ruido o problema mecánico', cliente: 'El cliente no está o no recibe' };
  function chofer(uId, que, k) {
    const u = S.unidades.find((x) => x.id === uId);
    if (!u) return;
    if (que === 'ok') { const m = u.bandeja.find((x) => x.id === k); if (m) m.leido = true; if (u.pantalla && u.pantalla.id === k) u.pantalla = null; }
    else if (que === 'leer') u.bandeja.forEach((m) => (m.leido = true));
    else if (que === 'panico') alerta(u, 'panico', { tipo: 'panico', sev: 'alta', titulo: `Botón de pánico en ${u.id}`, txt: `${u.def.chofer} pidió ayuda desde la app${u.calle ? ' en ' + u.calle : ''}. Llamar al chofer y, si no responde, a la policía con la ubicación.` });
    else if (NOVEDADES[que]) { log(null, u, `Novedad de ${u.def.chofer} (${u.id}): ${NOVEDADES[que]}.`, 'wn'); avisarChofer(u, { tipo: 'enviado', sev: 'baja', titulo: 'Novedad enviada a la base', txt: NOVEDADES[que] + '.' }); }
  }

  // ---------- avance del tiempo
  function avanzar(dtMin) {
    let m = dtMin;
    while (m > 0) {
      const dt = Math.min(m, 0.1);
      S.t += dt;
      S.unidades.forEach((u) => paso(u, dt));
      m -= dt;
      if (S.t - S.ultMin >= 1) { S.ultMin = Math.floor(S.t); muestrear(); }
    }
  }
  // una vez por minuto simulado: historial para los gráficos y estadísticas del tramo (mín., prom., máx.)
  function muestrear() {
    S.unidades.forEach((u) => {
      SPN_TABLERO.forEach((k) => { const a = u.serie[k]; a.push(u.val[k] == null ? null : u.val[k]); if (a.length > 90) a.shift(); });
      if (!u.motor) return;
      SPN_RESUMEN.forEach((k) => {
        const v = u.val[k]; if (v == null) return;
        const s = u.stats[k] || (u.stats[k] = { min: v, max: v, suma: 0, n: 0, alertas: 0, ult: v, desde: S.t });
        s.min = Math.min(s.min, v); s.max = Math.max(s.max, v); s.suma += v; s.n++; s.ult = v; if (enAlerta(k, v)) s.alertas++;
      });
    });
  }

  window.SIM = {
    get S() { return S; }, iniciar, avanzar, cargarRutas, ESCENARIOS, resolver, eta, etaFin, tau, segActual, hm, hav, litros, INICIO,
    escenario(k, pref) { return ESCENARIOS[k].fn(pref); }, chofer, NOVEDADES,
  };
})();
