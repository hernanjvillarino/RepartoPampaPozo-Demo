// Pantallas de la demo: operación en vivo, recorridos, telemetría, fallas, mantenimiento y reportes.
// El esquema de consola (barra de módulos, mapas Leaflet, actividad en tiempo real) viene de RepartoJS-Demo;
// los medidores, la tabla de datos del tramo, el diccionario de fallas y el estado de los services vienen de Luciano-Cars.
(function () {
  'use strict';
  const { SPN, SPN_TABLERO, SPN_RESUMEN, FMI, PGN, formatear, enAlerta, info, tramaTxt, decodificar } = window.J1939;
  const F = window.FLOTA;
  const SIM = window.SIM;
  const { hm, litros } = SIM;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = (n, d = 0) => (n == null || Number.isNaN(n) ? '—' : Number(n).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const plata = (n) => '$ ' + Math.round(n).toLocaleString('es-AR');
  const fecha = (d) => d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const dias = (d) => Math.round((d - F.hoy) / 864e5);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const U = (id) => SIM.S.unidades.find((u) => u.id === id);
  const cache = {};
  // en el celular con el dedo se desplaza la pantalla: el mapa no se arrastra (como en RepartoJS)
  const TOUCH = matchMedia('(pointer:coarse)').matches;
  const setHTML = (id, h) => { if (cache[id] !== h) { cache[id] = h; $(id).innerHTML = h; } };
  // listas que se actualizan seguido (monitor CAN): se cambia solo la fila que cambió, sin reescribir todo el bloque
  const setFilas = (id, filas) => {
    const el = $(id);
    if (el.children.length !== filas.length) { cache[id] = null; el.innerHTML = filas.join(''); return; }
    filas.forEach((h, i) => { const c = el.children[i]; if (c._h !== h) { const t = document.createElement('template'); t.innerHTML = h; const n = t.content.firstElementChild; n._h = h; el.replaceChild(n, c); } });
  };
  const setTxt = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
  const dot = (u) => `<i class="dot" style="background:${u.def.color}"></i>`;

  // ---------- estado de cada unidad en palabras
  function estado(u) {
    const d = u.def;
    if (u.pausa) return u.pausa.falla ? ['Detenido por falla', 'c-bad'] : ['Detenido', 'c-wn'];
    return ({
      previa: ['En planta', 'c-off'], carga: ['Cargando en planta', 'c-go'], ruta: ['En ruta', 'c-go'], espera: ['Esperando al cliente', 'c-wn'],
      descarga: ['Descargando', 'c-ok'], vuelta: ['Volviendo', 'c-go'], fin: ['En ' + F.LUGARES[d.fin].corto, 'c-off'], taller: ['En taller', 'c-wn'],
    })[u.fase] || ['—', 'c-off'];
  }
  const proxIdx = (u) => u.paradas.findIndex((p) => p.st !== 'hecha');
  function detalle(u) {
    const d = u.def, i = proxIdx(u), s = SIM.segActual(u);
    if (u.fase === 'taller') return d.taller;
    if (u.pausa) return u.pausa.txt + (u.calle ? ' en ' + u.calle : '') + ` · hace ${Math.round(SIM.S.t - u.pausa.t)} min`;
    if (u.fase === 'previa') return `Entra a cargar a las ${hm(d.sale)}`;
    if (u.fase === 'carga') return `Carga ${litros(u.carga)} · sale ${hm(s.t1 + u.delay)}`;
    if (u.fase === 'ruta') return `Hacia ${d.paradas[s.leg].n} · llega ${hm(SIM.eta(u, s.leg))}`;
    if (u.fase === 'espera') return `En ${d.paradas[s.parada].n} · el cliente recibe desde las ${hm(d.paradas[s.parada].v[0] * 60)}`;
    if (u.fase === 'descarga') { const p = u.paradas[s.parada]; return `En ${p.n} · ${litros(p.desc || 0)} de ${litros(p.l)}`; }
    if (u.fase === 'vuelta') return `Vuelve a ${F.LUGARES[d.fin].corto} · llega ${hm(SIM.etaFin(u))}`;
    if (u.fase === 'fin') return `Terminó · ${litros(u.litrosHoy)} entregados en ${i < 0 ? d.paradas.length : i} clientes`;
    return '';
  }
  // consumo en marcha: el gasoil gastado con el camión andando sobre los km recorridos
  const consumoHoy = (u) => (u.kmHoy > 5 ? (u.x.gasoilRuta / u.kmHoy) * 100 : null);

  // ---------- módulos
  const IC = {
    vivo: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    rec: '<path d="M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"/><path d="M8 17h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6"/>',
    tel: '<path d="M4 15a8 8 0 1 1 16 0"/><path d="m12 15 4-5"/><path d="M4 19h16"/>',
    fal: '<path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17v.5"/>',
    man: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4 2.5-2.5z"/>',
    rep: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  };
  const MODS = [
    ['vivo', 'Operación', 'Operación en vivo'], ['rec', 'Recorridos', 'Recorridos y entregas'], ['tel', 'Telemetría', 'Telemetría del motor'],
    ['fal', 'Fallas', 'Códigos de falla'], ['man', 'Mantenimiento', 'Mantenimiento y vencimientos'], ['rep', 'Reportes', 'Reportes'],
  ];

  // ---------- mapas (Leaflet sobre Esri / OpenStreetMap, como en RepartoJS-Demo)
  const TRUCK = '<svg viewBox="0 0 24 24"><path d="M2 7h11v9H2zM13 10h4l3 3v3h-7"/><circle cx="6" cy="17.5" r="1.6"/><circle cx="17" cy="17.5" r="1.6"/></svg>';
  const TILES = [
    ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 18, maxZoom: 19, attribution: 'Mapa © Esri, HERE, Garmin · datos © OpenStreetMap' }],
    ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }],
  ];
  let tileIx = 0;
  function addTiles(m) { let err = 0; const t = L.tileLayer(TILES[tileIx][0], TILES[tileIx][1]).addTo(m); t.on('tileerror', () => { if (++err === 4 && tileIx < TILES.length - 1) { tileIx++; m.removeLayer(t); addTiles(m); } }); }
  const dIcon = (html, sz) => L.divIcon({ className: '', html, iconSize: [sz, sz], iconAnchor: [sz / 2, sz / 2] });
  const tIcon = (u, mal) => L.divIcon({ className: '', html: `<div class="tk${mal ? ' mal' : ''}"><i style="background:${u.def.color}">${TRUCK}</i><b>${u.id}</b></div>`, iconSize: [30, 30], iconAnchor: [15, 15] });
  const sIcon = (u, i, hecha) => dIcon(`<div class="mk${hecha ? ' hecha' : ''}" style="width:20px;height:20px;background:${hecha ? '#9AA9B8' : u.def.color}">${hecha ? '✓' : i + 1}</div>`, 20);
  const LUG_IC = { planta: '<div class="dep pl"><svg viewBox="0 0 24 24"><path d="M4 21V10l5 3V10l5 3V6h6v15H4z"/></svg></div>', base: '<div class="dep"><svg viewBox="0 0 24 24"><path d="M3 21V9l9-6 9 6v12M9 21v-6h6v6"/></svg></div>' };
  const MAPS = {};
  const mal = (u) => !!u.pausa || SIM.S.alertas.some((a) => a.u === u.id && a.activa && a.sev === 'alta');
  const ruta = (u) => u.legs.flatMap((L) => L.g);

  function mkMap(id) {
    const m = L.map($(id), { zoomControl: true, scrollWheelZoom: false, dragging: !TOUCH, tap: false, attributionControl: true, zoomSnap: 0.25 });
    m.attributionControl.setPrefix(false);
    addTiles(m);
    const V = { id, m, mk: {}, key: {} };
    Object.keys(F.LUGARES).forEach((k) => {
      const l = F.LUGARES[k];
      L.circle(l.p, { radius: l.radio, color: k === 'planta' ? '#F59F00' : '#0E1F33', weight: 1.5, fillOpacity: 0.08, dashArray: '4 4' }).addTo(m).bindTooltip('Geocerca · ' + l.n);
      L.marker(l.p, { icon: dIcon(LUG_IC[k], 28), zIndexOffset: -100 }).addTo(m).bindTooltip(l.n);
    });
    MAPS[id] = V;
    return V;
  }
  function vivoMap() {
    let V = MAPS.vMap;
    if (!V) {
      V = mkMap('vMap');
      V.trucks = {};
      SIM.S.unidades.forEach((u) => {
        if (u.legs.length) L.polyline(ruta(u), { color: u.def.color, weight: 4, opacity: 0.45 }).addTo(V.m);
        u.paradas.forEach((p, i) => { V.mk[u.id + i] = L.marker(p.p, { icon: sIcon(u, i, false) }).addTo(V.m).bindTooltip(`<b>${esc(p.n)}</b><br>${esc(p.dir)} · ${litros(p.l)}<br>${u.id} · ventana ${p.v[0]} a ${p.v[1]} h`); });
        V.trucks[u.id] = L.marker(u.pos, { icon: tIcon(u, false), zIndexOffset: 1000 }).addTo(V.m).on('click', () => { SIM.S.sel = u.id; irA('tel'); });
      });
      V.m.fitBounds(L.latLngBounds([F.LUGARES.planta.p, F.LUGARES.base.p, ...SIM.S.unidades.flatMap((u) => u.paradas.map((p) => p.p))]).pad(0.05));
    } else if (V.oculto) { V.m.invalidateSize(); }
    V.oculto = false;
    SIM.S.unidades.forEach((u) => {
      const tk = V.trucks[u.id]; tk.setLatLng(u.pos);
      const k = mal(u) ? 'm' : 'b'; if (V.key[u.id] !== k) { V.key[u.id] = k; tk.setIcon(tIcon(u, k === 'm')); }
      const e = estado(u);
      tk.bindTooltip(`<b>${u.id} · ${esc(u.def.chofer)}</b><br>${e[0]} · ${num(u.val[84])} km/h${u.calle ? '<br>' + esc(u.calle) : ''}`);
      u.paradas.forEach((p, i) => { const kk = p.st === 'hecha'; if (V.key[u.id + i] !== kk) { V.key[u.id + i] = kk; V.mk[u.id + i].setIcon(sIcon(u, i, kk)); } });
    });
  }
  function recMap() {
    const u = U(SIM.S.sel);
    let V = MAPS.rMap;
    if (!V) V = mkMap('rMap');
    else if (V.oculto) V.m.invalidateSize();
    V.oculto = false;
    if (V.u !== u.id) {
      if (V.capa) V.m.removeLayer(V.capa);
      V.capa = L.layerGroup().addTo(V.m); V.u = u.id; V.mk = {}; V.key = {};
      if (u.legs.length) { L.polyline(ruta(u), { color: '#fff', weight: 9, opacity: 0.9 }).addTo(V.capa); L.polyline(ruta(u), { color: u.def.color, weight: 5, opacity: 0.9 }).addTo(V.capa); }
      u.paradas.forEach((p, i) => { V.mk[i] = L.marker(p.p, { icon: sIcon(u, i, false) }).addTo(V.capa).bindTooltip(`<b>${esc(p.n)}</b><br>${esc(p.dir)} · ${litros(p.l)}`); });
      V.tk = L.marker(u.pos, { icon: tIcon(u, false), zIndexOffset: 1000 }).addTo(V.capa);
      const pts = u.legs.length ? ruta(u) : [u.pos];
      V.m.fitBounds(L.latLngBounds([...pts, u.pos]).pad(0.08), { maxZoom: 14 });
    }
    V.tk.setLatLng(u.pos);
    const k = mal(u) ? 'm' : 'b'; if (V.key.tk !== k) { V.key.tk = k; V.tk.setIcon(tIcon(u, k === 'm')); }
    u.paradas.forEach((p, i) => { const kk = p.st === 'hecha'; if (V.key[i] !== kk) { V.key[i] = kk; V.mk[i].setIcon(sIcon(u, i, kk)); } });
  }
  function cliMap() {
    const c = SIM.S.cli; if (!c) return;
    const u = U(c.u), p = u.paradas[c.i];
    let V = MAPS.cMap;
    if (!V || V.k !== c.u + c.i) {
      if (V) { V.m.remove(); delete MAPS.cMap; }
      V = mkMap('cMap'); V.k = c.u + c.i;
      L.marker(p.p, { icon: dIcon('<div class="dep" style="background:#12B886"><svg viewBox="0 0 24 24"><path d="M3 21V9l9-6 9 6v12"/></svg></div>', 28) }).addTo(V.m);
      V.tk = L.marker(u.pos, { icon: tIcon(u, false), zIndexOffset: 1000 }).addTo(V.m);
      V.m.fitBounds(L.latLngBounds([p.p, u.pos]).pad(0.25), { maxZoom: 15 });
    }
    V.tk.setLatLng(u.pos);
  }
  function resetMaps() { Object.keys(MAPS).forEach((k) => { MAPS[k].m.remove(); delete MAPS[k]; }); }
  function mapas() {
    const m = SIM.S.mod;
    if (MAPS.vMap && m !== 'vivo') MAPS.vMap.oculto = true;
    if (MAPS.rMap && m !== 'rec') MAPS.rMap.oculto = true;
    if (m === 'vivo') vivoMap();
    if (m === 'rec') recMap();
    if (SIM.S.cli) cliMap();
  }

  // ---------- medidor del tablero en vivo (port del componente medidor de Luciano-Cars)
  function spark(vals, cls) {
    const v = vals.filter((x) => x != null);
    if (v.length < 2) return '';
    let lo = Math.min(...v), hi = Math.max(...v); if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
    const pts = v.map((x, i) => (i * 100 / (v.length - 1)).toFixed(2) + ',' + (26 - ((x - lo) * 24) / (hi - lo)).toFixed(2)).join(' ');
    return `<svg class="${cls || 'spark'}" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" vector-effect="non-scaling-stroke"/></svg>`;
  }
  const SIEMPRE = [168, 96, 1761, 98, 171, 247, 250, 917, 1087];
  function medidor(u, k) {
    const d = SPN[k], v = u.val[k], pct = v == null ? 0 : clamp((v - d.min) / (d.max - d.min), 0, 1);
    const activo = u.motor || SIEMPRE.includes(k);
    const al = activo && enAlerta(k, v);
    const val = `${formatear(k, v)}<small>${d.unidad}</small>`;
    let h = `<span class="label">${d.corto}</span>`;
    if (d.tipo === 'reloj') {
      const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, r = 40, pt = (a, rr = 40) => (50 + rr * Math.cos(a)).toFixed(2) + ' ' + (50 + rr * Math.sin(a)).toFixed(2);
      const ang = a0 + (a1 - a0) * pct;
      h += `<svg class="reloj" viewBox="0 0 100 86" aria-hidden="true"><path d="M ${pt(a0)} A ${r} ${r} 0 1 1 ${pt(a1)}" class="pista"/>${pct > 0.003 ? `<path d="M ${pt(a0)} A ${r} ${r} 0 ${ang - a0 > Math.PI ? 1 : 0} 1 ${pt(ang)}" class="lleno"/>` : ''}<line x1="50" y1="50" x2="${(50 + 31 * Math.cos(ang)).toFixed(2)}" y2="${(50 + 31 * Math.sin(ang)).toFixed(2)}" class="aguja"/><circle cx="50" cy="50" r="3" class="eje"/></svg><b class="centro">${val}</b>`;
    } else if (d.tipo === 'porcentaje') {
      const c = 2 * Math.PI * 36;
      h += `<svg class="anillo" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="36" class="pista"/><circle cx="50" cy="50" r="36" class="lleno" stroke-dasharray="${(c * pct).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 50 50)"/><text x="50" y="56" text-anchor="middle">${Math.round(pct * 100)}%</text></svg>`;
    } else if (d.tipo === 'grafico') {
      h += `<b>${val}</b>${spark(u.serie[k] || [])}`;
    } else if (d.tipo === 'barra') {
      h += `<b>${val}</b><span class="barra"><i style="width:${(pct * 100).toFixed(1)}%"></i></span><span class="rango"><span>${num(d.min)}</span><span>${num(d.max)}</span></span>`;
    } else h += `<b class="grande">${val}</b>`;
    return `<div class="vd${al ? ' alerta' : ''}${activo ? '' : ' apagado'}" title="${esc(d.nombre)} · SPN ${k}">${h}</div>`;
  }

  // ---------- 1. operación en vivo
  function kpi(l, v, s, cls) { return `<div class="kpi${cls ? ' ' + cls : ''}"><div class="kl">${l}</div><div class="kv">${v}</div><div class="ks">${s}</div></div>`; }
  function vivo() {
    const S = SIM.S, us = S.unidades;
    const enCalle = us.filter((u) => ['ruta', 'vuelta', 'espera', 'descarga'].includes(u.fase)).length;
    const cargando = us.filter((u) => u.fase === 'carga').length;
    const total = us.reduce((a, u) => a + u.carga, 0);
    const entregado = us.reduce((a, u) => a + u.litrosHoy + u.paradas.reduce((b, p) => b + (p.st === 'descarga' ? p.desc || 0 : 0), 0), 0);
    const nPar = us.reduce((a, u) => a + u.paradas.length, 0), hechas = us.reduce((a, u) => a + u.paradas.filter((p) => p.st === 'hecha').length, 0);
    const desc = us.filter((u) => u.fase === 'descarga').length, tarde = us.reduce((a, u) => a + u.paradas.filter((p) => p.llegada != null && p.llegada > p.v[1] * 60).length, 0);
    const km = us.reduce((a, u) => a + u.kmHoy, 0), gas = us.reduce((a, u) => a + u.x.gasoilRuta, 0);
    const al = S.alertas.filter((a) => a.activa), graves = al.filter((a) => a.sev === 'alta').length;
    const nf = us.reduce((a, u) => a + u.fallas.length, 0), oper = us.filter((u) => u.fase !== 'taller' && !(u.pausa && u.pausa.falla)).length;
    setHTML('vKpi', [
      kpi('Unidades en la calle', `${enCalle}<small>/ ${us.length}</small>`, `${cargando} cargando en planta · 1 en taller`),
      kpi('Litros entregados', `${num(entregado / 1000, 1)}<small>m³</small>`, `<span class="bar"><i style="width:${(entregado / total * 100).toFixed(1)}%;background:#F59F00"></i></span>de ${num(total / 1000, 0)} m³ programados hoy`),
      kpi('Entregas', `${hechas}<small>/ ${nPar}</small>`, `${desc} descargando ahora${tarde ? ` · <b style="color:#C2333A">${tarde} fuera de ventana</b>` : ''}`),
      kpi('Km recorridos hoy', `${num(km)}<small>km</small>`, km > 20 ? `Consumo promedio ${num(gas / km * 100, 1)} L cada 100 km` : 'Consumo promedio: todavía sin datos'),
      kpi('Alertas activas', `${al.length}`, graves ? `<b style="color:#C2333A">${graves} graves</b>` : 'Ninguna grave', al.length ? (graves ? 'bad' : 'alert') : ''),
      kpi('Flota operativa', `${oper}<small>/ ${us.length}</small>`, `${nf} fallas activas en la flota`),
    ].join(''));
    // alertas
    const vis = S.alertas.filter(pendiente);
    setTxt($('vAlCnt'), vis.length ? `${vis.length} sin atender` : 'Todo en orden');
    setHTML('vAl', vis.length ? vis.slice(0, 6).map(alertaHtml).join('') : '<div class="empty">No hay alertas sin atender. Usá los botones de <b>Probar</b> para simular una.</div>');
    // actividad
    setHTML('vFeed', S.feed.slice(0, 40).map((f) => `<div class="fi"><em class="f-${f.k}">${f.u ? f.u.slice(1) : '•'}</em><span>${esc(f.txt)}</span><i>${hm(f.t)}</i></div>`).join(''));
    // unidades
    setHTML('vFleet', us.map((u) => {
      const e = estado(u), v = u.val, p = u.carga ? (u.litrosHoy + u.paradas.reduce((b, x) => b + (x.st === 'descarga' ? x.desc || 0 : 0), 0)) / u.carga : 0;
      const b = (k, t) => `<span class="${u.motor || SIEMPRE.includes(k) ? (enAlerta(k, v[k]) ? 'b' : '') : ''}">${t}</span>`;
      return `<button class="trk${S.sel === u.id ? ' me' : ''}" data-act="sel" data-k="${u.id}" data-go="tel">
        <div class="row"><b class="id">${dot(u)}${u.id} <span class="who" style="font-weight:500">${esc(u.def.tipo)}</span></b><span class="chip ${e[1]}">${e[0]}</span></div>
        <div class="row"><span class="who">${esc(u.def.chofer)} · ${esc(u.def.pat)}</span><b style="font-variant-numeric:tabular-nums">${num(v[84])} km/h</b></div>
        <div style="font-size:12px;line-height:1.35">${esc(detalle(u))}</div>
        <div class="prog"><i style="width:${(p * 100).toFixed(1)}%;background:${u.def.color}"></i></div>
        <div class="hl">${b(110, num(v[110]) + ' °C')}${b(100, 'Aceite ' + num(v[100], 1) + ' bar')}${b(168, num(v[168], 1) + ' V')}${b(96, 'Gasoil ' + num(v[96]) + '%')}<span class="${u.fallas.length ? (u.fallas.some((f) => info(f.spn, f.fmi).sev === 'alta') ? 'b' : 'w') : ''}">${u.fallas.length ? u.fallas.length + (u.fallas.length > 1 ? ' fallas' : ' falla') : 'Sin fallas'}</span></div>
      </button>`;
    }).join(''));
  }
  // una alerta sigue a la vista hasta que el encargado la atiende; los excesos de velocidad quedan aunque ya hayan terminado
  const pendiente = (a) => !a.vista && (a.activa || a.tipo === 'velocidad');
  function accionesAlerta(a, u) {
    const acc = [];
    if (a.tipo === 'falla') {
      if (u.pausa && u.pausa.falla) acc.push(['auxilio', 'Pedir auxilio', 'bl'], ['falla', 'Resuelta: retomar viaje', 'ok']);
      else if (a.clave.startsWith('dtc-1761')) acc.push(['adblue', 'Ya cargó AdBlue', 'ok']);
      else if (a.clave.startsWith('dtc-168')) acc.push(['taller', 'Programar taller', 'bl'], ['falla', 'Resuelta', 'ok']);
      else acc.push(['taller', 'Programar taller', 'bl']);
    } else if (a.tipo === 'velocidad') acc.push(['aviso', 'Avisar al chofer', 'bl']);
    else if (a.tipo === 'detencion') acc.push(['llamar', 'Llamar al chofer', 'bl'], ['det', 'Retomó el viaje', 'ok']);
    else if (a.tipo === 'panico') acc.push(['llamar', 'Llamar al chofer', 'rd'], ['panico', 'Falsa alarma', 'ok']);
    return acc;
  }
  function alertaHtml(a) {
    const u = U(a.u);
    return `<div class="al ${a.sev}"><b>${esc(a.titulo)}</b><span>${esc(a.txt)}</span><br><small>${hm(a.t)}${a.activa ? '' : ' a ' + hm(a.fin)} · ${esc(u.def.chofer)} · ${esc(u.def.pat)}</small>
      <div class="acts">${accionesAlerta(a, u).map((x) => `<button class="sm ${x[2]}" data-act="res" data-k="${u.id}" data-q="${x[0]}" data-a="${a.id}">${x[1]}</button>`).join('')}<button class="sm no" data-act="vista" data-a="${a.id}">Vista</button><button class="sm no" data-act="sel" data-k="${u.id}" data-go="tel">Ver motor</button></div></div>`;
  }

  // ---------- 2. recorridos
  const pick = (id, act) => `${SIM.S.unidades.map((u) => `<button class="${SIM.S.sel === u.id ? 'on' : ''}" data-act="${act || 'sel'}" data-k="${u.id}">${dot(u)}${u.id} · ${esc(u.def.chofer.split(' ')[1])}</button>`).join('')}`;
  function rec() {
    const S = SIM.S, u = U(S.sel), d = u.def;
    setHTML('rPick', pick());
    setTxt($('rTit'), `Recorrido de la ${u.id} · ${d.zona}`);
    setTxt($('rSub'), `${d.modelo} · ${d.tipo} · ${d.pat}`);
    if (!d.paradas.length) { setHTML('rTl', `<div class="empty">${esc(d.taller)}</div>`); setHTML('rKpi', ''); return; }
    const segs = u.segs, carga = segs.find((s) => s.k === 'carga'), fin = segs.find((s) => s.k === 'fin'), i0 = proxIdx(u);
    let h = `<div class="tli ${['previa', 'carga'].includes(u.fase) ? 'nx' : 'ok'}"><div class="tt">${hm(carga.t0 + (u.fase === 'previa' || u.fase === 'carga' ? u.delay : 0))}</div><div class="ax"><i></i></div><div class="tb"><b>${F.LUGARES.planta.n}</b><small>Carga de ${litros(u.carga)} · sale ${hm(carga.t1 + (['previa', 'carga'].includes(u.fase) ? u.delay : 0))}</small></div></div>`;
    u.paradas.forEach((p, i) => {
      const hecha = p.st === 'hecha', nx = i === i0 && !['previa', 'carga'].includes(u.fase);
      const t = hecha ? p.llegada : p.llegada != null ? p.llegada : SIM.eta(u, i);
      const tarde = t > p.v[1] * 60;
      const st = hecha ? `<span class="st s-ok">Entregado ${hm(p.fin)}</span>` : p.st === 'descarga' ? `<span class="st s-ok">Descargando · ${litros(p.desc || 0)}</span>` : p.llegada != null ? '<span class="st s-wn">En el cliente</span>' : nx ? '<span class="st s-go">En camino</span>' : '<span class="st s-pend">Pendiente</span>';
      h += `<div class="tli ${hecha ? 'ok' : nx ? 'nx' : ''}"><div class="tt">${hm(t)}</div><div class="ax"><i></i></div><div class="tb"><b>${i + 1}. ${esc(p.n)}</b> ${st}<small>${esc(p.dir)} · ${litros(p.l)} · recibe de ${p.v[0]} a ${p.v[1]} h${hecha ? '' : p.llegada != null ? ' · llegó ' + hm(p.llegada) : ' · llegada estimada'}</small>${tarde && !hecha ? '<span class="late">Llegaría fuera de la ventana del cliente</span>' : ''}<button class="sm no" data-act="cli" data-k="${u.id}" data-i="${i}">Ver lo que ve el cliente</button></div></div>`;
    });
    h += `<div class="tli ${u.fase === 'fin' ? 'ok' : u.fase === 'vuelta' ? 'nx' : ''}"><div class="tt">${hm(fin.t0 + u.delay)}</div><div class="ax"><i></i></div><div class="tb"><b>${F.LUGARES[d.fin].n}</b><small>Fin del recorrido</small></div></div>`;
    setHTML('rTl', h);
    const kmTot = u.legs.reduce((a, L) => a + L.km, 0), enPlanta = carga.t1 - carga.t0, enCli = segs.filter((s) => s.k === 'descarga' || s.k === 'espera').reduce((a, s) => a + s.t1 - s.t0, 0);
    setHTML('rKpi', [
      kpi('Km recorridos', `${num(u.kmHoy)}<small>/ ${num(kmTot)} km</small>`, `<span class="bar"><i style="width:${clamp(u.kmHoy / kmTot * 100, 0, 100).toFixed(1)}%;background:${d.color}"></i></span>`),
      kpi('Litros entregados', `${num(u.litrosHoy)}<small>/ ${num(u.carga)} L</small>`, `${u.paradas.filter((p) => p.st === 'hecha').length} de ${u.paradas.length} clientes`),
      kpi('Tiempo en planta', `${Math.round(enPlanta)}<small>min</small>`, 'Carga y documentación'),
      kpi('Tiempo en clientes (con esperas)', `${Math.round(enCli)}<small>min</small>`, `Demoras del día: ${Math.round(u.delay)} min`, u.delay > 5 ? 'alert' : ''),
    ].join(''));
  }

  // ---------- 3. telemetría
  function tel() {
    const S = SIM.S, u = U(S.sel), d = u.def, v = u.val;
    setHTML('tPick', pick());
    setTxt($('tTit'), `Motor en vivo · ${u.id} · ${d.modelo}`);
    const enAl = SPN_TABLERO.filter((k) => (u.motor || SIEMPRE.includes(k)) && enAlerta(k, v[k]));
    setHTML('tCab', `<div class="vcab">${u.motor ? '<span class="sem ok latido">Motor encendido · transmitiendo</span>' : '<span class="sem off">Motor apagado</span>'}<span>${esc(d.chofer)} · ${esc(d.pat)} · ${estado(u)[0]}</span><span class="tag">Equipo telemático · GPS + CAN J1939 + 4G</span><span class="tag">Datos simulados</span></div>${enAl.length ? `<p class="valerta" role="alert">Atención: ${enAl.map((k) => SPN[k].corto + ' ' + formatear(k, v[k]) + ' ' + SPN[k].unidad).join(' · ')}</p>` : ''}`);
    setHTML('tGauges', SPN_TABLERO.map((k) => medidor(u, k)).join(''));
    const ch = consumoHoy(u);
    const ub = u.fase === 'ruta' || u.fase === 'vuelta' ? (u.calle || 'En ruta') : u.fase === 'taller' ? F.LUGARES.base.n : (['previa', 'carga'].includes(u.fase) ? F.LUGARES.planta.n : u.fase === 'fin' ? F.LUGARES[d.fin].n : (u.paradas[proxIdx(u)] || {}).n || '—');
    setHTML('tEst', [
      ['Ubicación', esc(ub)], ['Velocidad', num(v[84]) + ' km/h'], ['Odómetro', num(v[917]) + ' km'], ['Horas de motor', num(v[247]) + ' h'],
      ['Km hoy', num(u.kmHoy, 1) + ' km'], ['Consumo hoy', ch == null ? '—' : num(ch, 1) + ' L/100 km'], ['Gasoil consumido (total)', num(v[250]) + ' L'],
      ['A bordo', litros(u.abordo)], ['Entregado hoy', litros(u.litrosHoy)], ['Frenadas bruscas hoy', num(u.frenadas)], ['Temp. exterior', num(v[171]) + ' °C'],
    ].map((x) => `<span>${x[0]}</span><b>${x[1]}</b>`).join(''));
    const dm = u.dm1 || { mil: 0, rojo: 0, ambar: 0, prot: 0 };
    setHTML('tLamps', `<span class="lamp rojo${dm.rojo ? ' on' : ''}">Parada (rojo)</span><span class="lamp ambar${dm.ambar ? ' on' : ''}">Advertencia (ámbar)</span><span class="lamp mil${dm.mil ? ' on' : ''}">Emisiones (MIL)</span><span class="lamp prot${dm.prot ? ' on' : ''}">Protección</span>`);
    setTxt($('tFalCnt'), u.fallas.length ? `${u.fallas.length} activa${u.fallas.length > 1 ? 's' : ''}` : 'Ninguna');
    setHTML('tFal', u.fallas.length ? `<div class="als">${u.fallas.map((f) => { const i = info(f.spn, f.fmi); return `<div class="al ${i.sev}"><b>SPN ${f.spn} · FMI ${f.fmi} · ${esc(i.s)} <span class="sev ${i.sev}">${i.sev}</span></b>${esc(i.d)}<br><small>${esc(i.q)}</small><br><small>Desde ${f.t != null ? 'hoy ' + hm(f.t) : fecha(new Date(f.desde))} · ${f.oc} ${f.oc > 1 ? 'ocurrencias' : 'ocurrencia'}</small></div>`; }).join('')}</div>` : '<div class="empty">La computadora del camión no informa fallas.</div>');
    // monitor del bus CAN: tramas tal como llegan, con lo que se decodifica de cada una
    const filas = u.tramas.map((t) => {
      const x = tramaTxt(t);
      const dec = t.pgn === 65226 ? (u.fallas.length ? `SPN ${u.dm1.spn} FMI ${u.dm1.fmi} · ${u.fallas.length} activa${u.fallas.length > 1 ? 's' : ''}` : 'sin fallas activas')
        : Object.keys(SPN).filter((k) => SPN[k].pgn === t.pgn).map((k) => `${SPN[k].corto} ${formatear(+k, decodificar(+k, t.data))} ${SPN[k].unidad}`).join(' · ');
      return `<div><span>${x.id}</span><span class="h">${x.pgn}</span><span class="s">${x.sigla} · ${esc(x.nombre)}</span><span>${x.datos} <span class="d">→ ${esc(dec)}</span></span></div>`;
    });
    setFilas('tCan', [`<div class="h"><span>ID CAN</span><span>PGN</span><span>Mensaje</span><span>Datos (8 bytes) → valor decodificado</span></div>`, ...filas]);
    const st = u.stats, ks = SPN_RESUMEN.filter((k) => st[k]);
    setTxt($('tStatsSub'), ks.length ? `Desde que se encendió el motor a las ${hm(u.tMotor)} · una lectura por minuto · «Último» es el valor actual` : '');
    setHTML('tStats', ks.length ? `<table><thead><tr><th>Dato</th><th>Mínimo</th><th>Promedio</th><th>Máximo</th><th>Último</th><th>Alertas</th></tr></thead><tbody>${ks.map((k) => { const s = st[k], un = ' ' + SPN[k].unidad; return `<tr><td>${SPN[k].nombre}</td><td class="t">${formatear(k, s.min)}${un}</td><td class="t">${formatear(k, s.suma / s.n)}${un}</td><td class="t">${formatear(k, s.max)}${un}</td><td class="t">${formatear(k, s.ult)}${un}</td><td>${s.alertas ? `<span class="sev media">${s.alertas}</span>` : '—'}</td></tr>`; }).join('')}</tbody></table>` : '<div class="empty">Todavía no hay lecturas: el motor no se encendió.</div>');
  }

  // ---------- 4. fallas
  function fal() {
    const S = SIM.S, us = S.unidades;
    const act = us.flatMap((u) => u.fallas.map((f) => ({ u, f, i: info(f.spn, f.fmi) })));
    const graves = act.filter((x) => x.i.sev === 'alta').length, afect = new Set(act.map((x) => x.u.id)).size;
    const rep = F.FALLAS_ANTERIORES.filter((x) => x.oc >= 3).length;
    setHTML('fKpi', [
      kpi('Fallas activas', `${act.length}`, 'Leídas en vivo del CAN', act.length ? 'alert' : ''),
      kpi('Graves', `${graves}`, graves ? 'Requieren detener o revisar ya' : 'Ninguna grave', graves ? 'bad' : ''),
      kpi('Unidades afectadas', `${afect}<small>/ ${us.length}</small>`, 'Con al menos una falla activa'),
      kpi('Fallas que se repiten', `${rep}`, 'Tres o más ocurrencias (DM2)'),
    ].join(''));
    setHTML('fAct', act.length ? `<table><thead><tr><th>Unidad</th><th>Código</th><th>Sistema</th><th>Qué pasa</th><th>Qué hacer</th><th>Gravedad</th><th>Desde</th><th></th></tr></thead><tbody>${act.map(({ u, f, i }) => `<tr><td><b>${dot(u)} ${u.id}</b></td><td class="mono">SPN ${f.spn} · FMI ${f.fmi}</td><td>${esc(i.s)}</td><td>${esc(i.d)}</td><td style="min-width:240px">${esc(i.q)}</td><td><span class="sev ${i.sev}">${i.sev}</span></td><td class="t">${f.t != null ? 'Hoy ' + hm(f.t) : fecha(new Date(f.desde))}</td><td>${u.fase === 'taller' ? '<span class="st s-wn">En taller</span>' : `<button class="sm no" data-act="res" data-k="${u.id}" data-q="taller">Programar taller</button>`}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No hay fallas activas en la flota.</div>');
    setHTML('fHist', `<table><thead><tr><th>Unidad</th><th>Código</th><th>Qué fue</th><th>Ocurrencias</th><th>Última vez</th><th></th></tr></thead><tbody>${F.FALLAS_ANTERIORES.slice().sort((a, b) => b.ultima - a.ultima).map((x) => { const u = U(x.u), i = info(x.spn, x.fmi); return `<tr><td><b>${dot(u)} ${u.id}</b></td><td class="mono">SPN ${x.spn} · FMI ${x.fmi}</td><td>${esc(i.d)}</td><td class="num">${x.oc}</td><td class="t">${fecha(x.ultima)}</td><td>${x.oc >= 3 ? '<span class="st s-wn">Se repite</span>' : ''}</td></tr>`; }).join('')}</tbody></table>`);
    setHTML('fFmi', Object.keys(FMI).map((k) => `<div><b>FMI ${k}</b> · ${FMI[k]}</div>`).join(''));
  }

  // ---------- 5. mantenimiento
  const KM_DIA = { U01: 146, U02: 171, U03: 255, U04: 274, U05: 231, U06: 114 };
  function man() {
    const S = SIM.S, filtro = S.mf || 'todas';
    const us = S.unidades.filter((u) => filtro === 'todas' || u.id === filtro);
    setHTML('mPick', `<button class="${filtro === 'todas' ? 'on' : ''}" data-act="mf" data-k="todas">Toda la flota</button>` + S.unidades.map((u) => `<button class="${filtro === u.id ? 'on' : ''}" data-act="mf" data-k="${u.id}">${dot(u)}${u.id}</button>`).join(''));
    const srv = us.flatMap((u) => F.SERVICES.map((s) => {
      const odo = u.val[917] || u.x.odo, ult = F.ULTIMO_SERVICE[u.id][s.k], prox = ult + s.km, falta = prox - odo;
      return { u, s, odo, ult, prox, falta, pct: clamp((odo - ult) / s.km, 0, 1) };
    })).sort((a, b) => a.falta - b.falta);
    const ven = F.VENCIMIENTOS.map((x) => ({ ...x, uid: x.u || (S.unidades.find((u) => u.def.chofer === x.c) || {}).id, d: dias(x.f) }))
      .filter((x) => filtro === 'todas' || x.uid === filtro).sort((a, b) => a.d - b.d);
    const hist = F.HISTORIAL.filter((x) => filtro === 'todas' || x.u === filtro);
    const costo = hist.reduce((a, x) => a + x.costo, 0);
    setHTML('mKpi', [
      kpi('Services vencidos', `${srv.filter((x) => x.falta <= 0).length}`, 'Pasaron los km del plan', srv.some((x) => x.falta <= 0) ? 'bad' : ''),
      kpi('Services próximos', `${srv.filter((x) => x.falta > 0 && x.falta <= x.s.km * 0.1).length}`, 'Falta menos del 10% del intervalo', srv.some((x) => x.falta > 0 && x.falta <= x.s.km * 0.1) ? 'alert' : ''),
      kpi('Vencimientos en 30 días', `${ven.filter((x) => x.d >= 0 && x.d <= 30).length}`, `${ven.filter((x) => x.d < 0).length} ya vencidos`, ven.some((x) => x.d < 0) ? 'bad' : ''),
      kpi('Gasto en taller', plata(costo), `${hist.length} ingresos en los últimos 7 meses`),
    ].join(''));
    const est = (f, c) => (f <= 0 ? '<span class="st s-bad">Vencido</span>' : f <= c * 0.1 ? '<span class="st s-wn">Próximo</span>' : '<span class="st s-ok">Al día</span>');
    setHTML('mSrv', `<table><thead><tr><th>Unidad</th><th>Service</th><th>Cada</th><th>Último</th><th>Próximo</th><th style="min-width:160px">Avance</th><th>Falta</th><th>Fecha estimada</th><th>Estado</th></tr></thead><tbody>${srv.map((x) => {
      const fd = new Date(F.hoy.getTime() + Math.max(0, x.falta) / KM_DIA[x.u.id] * 864e5);
      const col = x.falta <= 0 ? '#E5484D' : x.falta <= x.s.km * 0.1 ? '#F59F00' : '#12B886';
      return `<tr><td><b>${dot(x.u)} ${x.u.id}</b></td><td>${x.s.n}</td><td class="t">${num(x.s.km)} km</td><td class="t">${num(x.ult)} km</td><td class="t">${num(x.prox)} km</td><td><div class="prog"><i style="width:${(x.pct * 100).toFixed(1)}%;background:${col}"></i></div></td><td class="t">${x.falta <= 0 ? `<b style="color:#C2333A">pasado ${num(-x.falta)} km</b>` : num(x.falta) + ' km'}</td><td class="t">${x.falta <= 0 ? 'Ya' : fecha(fd)}</td><td>${est(x.falta, x.s.km)}</td></tr>`;
    }).join('')}</tbody></table>`);
    setHTML('mVen', `<table><thead><tr><th>Unidad / chofer</th><th>Documento</th><th>Vence</th><th>Estado</th></tr></thead><tbody>${ven.map((x) => {
      const u = U(x.uid);
      const st = x.d < 0 ? `<span class="st s-bad">Vencido hace ${-x.d} día${x.d === -1 ? '' : 's'}</span>` : x.d <= 30 ? `<span class="st s-wn">${x.d === 0 ? 'Vence hoy' : `Vence en ${x.d} día${x.d === 1 ? '' : 's'}`}</span>` : '<span class="st s-ok">Vigente</span>';
      return `<tr><td><b>${u ? dot(u) : ''} ${x.u ? x.u : esc(x.c)}</b>${x.c ? ` <span class="csub">(${x.uid})</span>` : ''}</td><td>${esc(x.t)}</td><td class="t">${fecha(x.f)}</td><td>${st}</td></tr>`;
    }).join('')}</tbody></table>`);
    setTxt($('mHistSub'), `${hist.length} ingresos · ${plata(costo)} en total`);
    setHTML('mHist', `<table><thead><tr><th>Fecha</th><th>Unidad</th><th>Km</th><th>Taller</th><th>Trabajo</th><th>Repuestos</th><th>Costo</th></tr></thead><tbody>${hist.map((x) => { const u = U(x.u); return `<tr><td class="t">${fecha(x.f)}</td><td><b>${dot(u)} ${u.id}</b></td><td class="t">${num(x.km)}</td><td>${esc(x.taller)}${x.abierto ? ' <span class="st s-wn">Abierto</span>' : ''}</td><td style="min-width:260px">${esc(x.trabajo)}</td><td>${esc(x.rep)}</td><td class="num">${plata(x.costo)}</td></tr>`; }).join('')}</tbody></table>`);
  }

  // ---------- 6. reportes (últimos 30 días de ejemplo más lo que va de hoy)
  const R30 = {
    U01: { km: 4380, cons: 27.8, disp: 98, fren: 11, exc: 2, ral: 6.5 }, U02: { km: 5120, cons: 31.5, disp: 95, fren: 16, exc: 4, ral: 9.0 },
    U03: { km: 7650, cons: 39.2, disp: 93, fren: 41, exc: 13, ral: 14.5 }, U04: { km: 8210, cons: 37.6, disp: 100, fren: 9, exc: 1, ral: 4.0 },
    U05: { km: 6930, cons: 43.1, disp: 87, fren: 27, exc: 7, ral: 18.0 }, U06: { km: 3410, cons: 28.4, disp: 81, fren: 12, exc: 3, ral: 7.5 },
  };
  const hb = (l, v, max, txt, col) => `<div class="hb"><span>${l}</span><span class="tr"><i style="width:${clamp(v / max * 100, 0, 100).toFixed(1)}%;background:${col}"></i></span><b>${txt}</b></div>`;
  function rep() {
    const us = SIM.S.unidades;
    setHTML('pDisp', us.map((u) => hb(`${dot(u)} ${u.id} · ${u.def.tipo.split(' ')[0]}`, R30[u.id].disp, 100, R30[u.id].disp + '%', R30[u.id].disp < 90 ? '#F59F00' : '#12B886')).join(''));
    setHTML('pCons', us.map((u) => { const h = consumoHoy(u); return hb(`${dot(u)} ${u.id} · ${u.def.cap / 1000} m³`, R30[u.id].cons, 50, num(R30[u.id].cons, 1) + ' L', u.def.color) + (h ? `<div class="csub" style="margin:-3px 0 4px 160px">Hoy: ${num(h, 1)} L cada 100 km</div>` : ''); }).join(''));
    const cpk = us.map((u) => ({ u, v: F.HISTORIAL.filter((x) => x.u === u.id).reduce((a, x) => a + x.costo, 0) / (R30[u.id].km * 7) }));
    const mx = Math.max(...cpk.map((x) => x.v));
    setHTML('pCost', cpk.map((x) => hb(`${dot(x.u)} ${x.u.id}`, x.v, mx, plata(x.v) + '/km', x.u.def.color)).join('') + '<p class="csub" style="margin:8px 0 0">Suma del historial de taller dividida por los km estimados del período.</p>');
    const fr = {};
    F.FALLAS_ANTERIORES.forEach((x) => { const k = x.spn + '-' + x.fmi; fr[k] = (fr[k] || 0) + x.oc; });
    us.forEach((u) => u.fallas.forEach((f) => { const k = f.spn + '-' + f.fmi; fr[k] = (fr[k] || 0) + (f.oc || 1); }));
    const top = Object.entries(fr).sort((a, b) => b[1] - a[1]).slice(0, 7), m2 = top.length ? top[0][1] : 1;
    setHTML('pFreq', top.map(([k, n]) => { const [s, f] = k.split('-').map(Number); return hb(`SPN ${s} · FMI ${f}`, n, m2, n + ' veces', '#E5484D') + `<div class="csub" style="margin:-3px 0 4px 160px">${esc(info(s, f).d)}</div>`; }).join(''));
    setHTML('pCond', `<table><thead><tr><th>Chofer</th><th>Unidad</th><th>Km</th><th>Frenadas bruscas</th><th>Excesos de velocidad</th><th>Ralentí</th><th>Cada 1.000 km</th><th>Puntaje</th></tr></thead><tbody>${us.map((u) => {
      const r = R30[u.id], km = r.km + u.kmHoy, fren = r.fren + u.frenadas, exc = r.exc + u.excesos, ral = r.ral + u.ralenti / 60;
      const ev = (fren + exc * 3) / km * 1000, pts = Math.round(clamp(100 - ev * 6 - ral * 0.6, 0, 100));
      return `<tr><td><b>${esc(u.def.chofer)}</b></td><td>${dot(u)} ${u.id}</td><td class="num">${num(km)}</td><td class="num">${fren}${u.frenadas ? ` <span class="csub">(${u.frenadas} hoy)</span>` : ''}</td><td class="num">${exc}${u.excesos ? ` <span class="csub">(${u.excesos} hoy)</span>` : ''}</td><td class="num">${num(ral, 1)} h</td><td class="num">${num(ev, 1)} eventos</td><td><span class="st ${pts >= 80 ? 's-ok' : pts >= 60 ? 's-wn' : 's-bad'}">${pts} / 100</span></td></tr>`;
    }).join('')}</tbody></table>`);
  }

  // ---------- vista del cliente (link de seguimiento)
  function cliente() {
    const c = SIM.S.cli; if (!c) return;
    const u = U(c.u), p = u.paradas[c.i], d = u.def;
    setTxt($('cHora'), hm(SIM.S.t));
    let h = `<p class="sub">Pampa Pozo · seguimiento de tu entrega</p><p class="h1">${esc(p.n)}</p><p class="sub">${esc(p.dir)} · ${litros(p.l)} de gasoil</p>`;
    if (p.st === 'hecha') h += `<div class="note n-ok"><b>Entregado a las ${hm(p.fin)}.</b> Se descargaron ${litros(p.l)}. El remito firmado queda en la app.</div>`;
    else if (p.st === 'descarga') h += `<div class="card"><div class="sub" style="color:#0C8A62;font-weight:700">El camión está descargando</div><div class="eta">${num((p.desc || 0) / 1000, 1)}<span>de ${num(p.l / 1000, 1)} m³</span></div></div>`;
    else if (p.llegada != null) h += `<div class="card"><div class="sub" style="font-weight:700">El camión ya está en tu puerta</div><div class="eta">Llegó<span>${hm(p.llegada)}</span></div></div>`;
    else if (['previa', 'carga'].includes(u.fase)) h += `<div class="card"><div class="sub" style="font-weight:700">Tu entrega está programada para hoy</div><div class="eta">${hm(SIM.eta(u, c.i))}<span>aprox.</span></div><div class="sub">El camión está ${u.fase === 'carga' ? 'cargando' : 'por cargar'} en la planta.</div></div>`;
    else { const m = Math.max(1, Math.round(SIM.eta(u, c.i) - SIM.S.t)); h += `<div class="card"><div class="sub" style="color:#1A4FC4;font-weight:700">${proxIdx(u) === c.i ? 'Sos la próxima entrega' : 'El camión está en camino'}</div><div class="eta">${m > 90 ? hm(SIM.eta(u, c.i)) + '<span>aprox.</span>' : m + '<span>min</span>'}</div><div class="sub">Llegada estimada ${hm(SIM.eta(u, c.i))} · recibís de ${p.v[0]} a ${p.v[1]} h</div></div>`; }
    if (u.pausa && p.st !== 'hecha') h += '<div class="note n-warn">El camión tuvo una demora en el camino. La hora de llegada ya está actualizada.</div>';
    h += `<div class="lbl">EL CAMIÓN</div><div style="font-size:13px">${esc(d.tipo)} · ${esc(d.pat)}<br>Chofer: ${esc(d.chofer.split(' ')[0])}</div><div class="note n-info">Por seguridad, el camión no supera los 80 km/h y su recorrido se controla en vivo.</div>`;
    const msgs = [`Tu pedido de ${litros(p.l)} está programado para hoy, de ${p.v[0]} a ${p.v[1]} h.`];
    if (!['previa', 'carga'].includes(u.fase)) msgs.push('El camión salió de la planta.');
    if (p.avisado) msgs.push('El camión llega en unos 20 minutos.');
    if (p.st === 'hecha') msgs.push('Descarga terminada. Remito firmado.');
    h += `<div class="lbl">MENSAJES</div>${msgs.reverse().map((x) => `<div class="sub" style="padding:6px 0;border-top:1px solid #EEF2F6;color:#13233A">${x}</div>`).join('')}`;
    setHTML('cUi', h);
  }

  // ---------- app del chofer (celular en el camión)
  const ICH = {
    ruta: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    camion: '<path d="M2 7h11v9H2zM13 10h4l3 3v3h-7"/><circle cx="6" cy="17.5" r="1.6"/><circle cx="17" cy="17.5" r="1.6"/>',
    avisos: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  };
  const ALERTA_SVG = '<svg viewBox="0 0 24 24"><path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17v.5"/></svg>';
  const FLECHA = '<svg viewBox="0 0 24 24"><path d="M12 20V5M6 11l6-6 6 6"/></svg>';
  let panicoArmado = 0;
  function tv(u, k, etiqueta, dec, wn) {
    const v = u.val[k], activo = u.motor || SIEMPRE.includes(k) || k === 84, al = activo && enAlerta(k, v);
    const cls = !activo ? 'off' : al ? 'bad' : wn && wn(v) ? 'wn' : '';
    return `<div class="tv ${cls}"><span>${etiqueta}<i></i></span><b>${activo || SIEMPRE.includes(k) ? num(v, dec) : '—'}<small>${SPN[k].unidad}</small></b></div>`;
  }
  function choferRuta(u) {
    const d = u.def, s = SIM.segActual(u), i0 = proxIdx(u);
    let h = '';
    if (u.fase === 'taller') return `<div class="cc wn"><div class="lb">Unidad en taller</div><h5>Hoy no tenés recorrido</h5><p>${esc(d.taller)}</p></div>`;
    if (u.pausa) h += `<div class="cc bad"><div class="lb">Camión detenido</div><h5>${esc(u.pausa.txt)}</h5><p>La base ya está al tanto. ${u.pausa.falla ? 'No muevas el camión hasta que llegue el auxilio.' : 'Si es un problema, mandá una novedad desde Avisos.'}</p></div>`;
    if (u.fase === 'previa') h += `<div class="cc"><div class="lb">Recorrido de hoy</div><h5>Cargás a las ${hm(d.sale)} en ${F.LUGARES.planta.corto}</h5><p>${d.paradas.length} entregas · ${litros(u.carga)} · ${esc(d.zona)}</p></div>`;
    else if (u.fase === 'carga') h += `<div class="cc"><div class="lb">Cargando en planta</div><div class="row"><div class="big">${num(u.abordo / 1000, 1)}<small>de ${num(u.carga / 1000, 1)} m³</small></div><p>Salís ${hm(s.t1 + u.delay)}</p></div><div class="prog" style="margin-top:8px;background:#22355A"><i style="width:${(u.abordo / u.carga * 100).toFixed(1)}%;background:var(--cyan)"></i></div></div>`;
    else if (u.fase === 'ruta' && !u.pausa) {
      const p = d.paradas[s.leg], L = u.legs[s.leg], km = Math.max(0, L.km - (u.kmLeg ? u.kmLeg.km : 0)), m = Math.max(1, Math.round(SIM.eta(u, s.leg) - SIM.S.t));
      h += `<div class="nav">${FLECHA}<span>Seguí por<b>${esc(u.calle || 'la ruta indicada')}</b></span></div>`;
      h += `<div class="cc"><div class="lb">Próxima entrega · ${s.leg + 1} de ${d.paradas.length}</div><h5>${esc(p.n)}</h5><p>${esc(p.dir)} · ${litros(p.l)} · recibe de ${p.v[0]} a ${p.v[1]} h · ${esc(p.contacto)}</p><div class="row"><div class="big">${m}<small>min</small></div><p style="text-align:right">${num(km, 1)} km<br>llegás ${hm(SIM.eta(u, s.leg))}</p></div></div>`;
    } else if (u.fase === 'espera') { const p = d.paradas[s.parada]; h += `<div class="cc wn"><div class="lb">En el cliente</div><h5>${esc(p.n)}</h5><p>Recibe desde las ${hm(p.v[0] * 60)}. Esperá el permiso del encargado antes de conectar la manguera.</p></div>`; }
    else if (u.fase === 'descarga') { const p = u.paradas[s.parada]; h += `<div class="cc ok"><div class="lb">Descargando · bomba encendida</div><h5>${esc(p.n)}</h5><div class="row"><div class="big">${num(p.desc || 0)}<small>de ${num(p.l)} L</small></div></div><div class="prog" style="margin-top:8px;background:#1D3F37"><i style="width:${((p.desc || 0) / p.l * 100).toFixed(1)}%;background:var(--grn)"></i></div><p style="margin-top:8px">Al terminar se cargan la foto del remito y la firma del cliente.</p></div>`; }
    else if (u.fase === 'vuelta' && !u.pausa) h += `<div class="nav">${FLECHA}<span>Seguí por<b>${esc(u.calle || 'la ruta indicada')}</b></span></div><div class="cc"><div class="lb">Entregas terminadas</div><h5>Volvé a ${F.LUGARES[d.fin].corto}</h5><p>Llegás ${hm(SIM.etaFin(u))} · ${litros(u.litrosHoy)} entregados</p></div>`;
    else if (u.fase === 'fin') h += `<div class="cc ok"><div class="lb">Recorrido terminado</div><h5>¡Buen trabajo!</h5><p>${litros(u.litrosHoy)} entregados en ${d.paradas.length} clientes · ${num(u.kmHoy)} km</p></div>`;
    h += `<div class="lb" style="font-size:10.5px;font-weight:700;letter-spacing:.07em;color:#7FA8E0;margin:14px 0 4px">HOJA DE RUTA</div>`;
    h += u.paradas.map((p, i) => {
      const ok = p.st === 'hecha', nx = !ok && i === i0 && !['previa', 'carga'].includes(u.fase);
      return `<div class="sl2 ${ok ? 'ok' : nx ? 'nx' : ''}"><em>${ok ? '✓' : i + 1}</em><span>${esc(p.n)}<small>${esc(p.dir)} · ${litros(p.l)}</small></span><span class="t">${ok ? hm(p.fin) : hm(p.llegada != null ? p.llegada : SIM.eta(u, i))}</span></div>`;
    }).join('') + `<div class="sl2"><em>⌂</em><span>${F.LUGARES[d.fin].corto}<small>Fin del recorrido</small></span><span class="t">${hm(SIM.etaFin(u))}</span></div>`;
    return h;
  }
  function choferCamion(u) {
    const v = u.val;
    let h = '';
    if (u.fallas.length) h += u.fallas.map((f) => { const i = info(f.spn, f.fmi); return `<div class="cc ${i.sev === 'alta' ? 'bad' : 'wn'}"><div class="lb">${i.sev === 'alta' ? 'Falla grave' : 'Aviso del motor'} · ${esc(i.s)}</div><h5>${esc(i.d)}</h5><p>${esc(i.q)}</p></div>`; }).join('');
    else h += `<div class="cc ok"><div class="lb">Estado del camión</div><h5>Sin fallas</h5><p>La computadora del motor no informa problemas.</p></div>`;
    h += '<div class="tg">' + [
      tv(u, 84, 'Velocidad', 0), tv(u, 110, 'Temp. motor', 0, (x) => x >= 97), tv(u, 100, 'Presión aceite', 1, (x) => x < 1.4), tv(u, 168, 'Batería', 1, (x) => x < 25),
      tv(u, 96, 'Gasoil', 0, (x) => x < 25), tv(u, 1761, 'AdBlue', 0, (x) => x < 20), tv(u, 1087, 'Aire frenos', 1, (x) => x < 7), tv(u, 190, 'RPM', 0),
    ].join('') + '</div>';
    const prox = F.SERVICES.map((s) => ({ s, f: F.ULTIMO_SERVICE[u.id][s.k] + s.km - (v[917] || u.x.odo) })).sort((a, b) => a.f - b.f)[0];
    h += `<div class="cc"><div class="lb">Próximo service</div><h5>${esc(prox.s.n)}</h5><p>${prox.f <= 0 ? 'Vencido: avisá en la base' : 'En ' + num(prox.f) + ' km'} · odómetro ${num(v[917])} km</p></div>`;
    return h;
  }
  function choferAvisos(u) {
    let h = `<div class="lb" style="font-size:10.5px;font-weight:700;letter-spacing:.07em;color:#7FA8E0;margin:0 0 6px">MANDAR UNA NOVEDAD A LA BASE</div><div class="nov">${Object.keys(SIM.NOVEDADES).map((k) => `<button data-act="chnov" data-q="${k}">${SIM.NOVEDADES[k]}</button>`).join('')}</div>`;
    const armado = performance.now() - panicoArmado < 4000;
    h += `<button class="cbtn red" data-act="chpan">${armado ? 'Tocá de nuevo para confirmar' : 'Botón de pánico'}</button>`;
    h += `<div class="lb" style="font-size:10.5px;font-weight:700;letter-spacing:.07em;color:#7FA8E0;margin:16px 0 6px">AVISOS</div>`;
    h += u.bandeja.length ? u.bandeja.map((m) => `<div class="av2 ${m.tipo === 'central' ? 'central' : m.sev}${m.leido ? '' : ' nuevo'}"><b>${esc(m.titulo)}</b>${esc(m.txt)}<br><small>${hm(m.t)}</small></div>`).join('') : '<p style="color:#93A6C4;font-size:12.5px">No hay avisos. Si el camión tiene una falla, te avisamos acá.</p>';
    return h;
  }
  function chofer() {
    const S = SIM.S, u = U(S.chofer), d = u.def, tab = S.tab;
    setHTML('chPick', S.unidades.map((x) => `<button class="${x.id === u.id ? 'on' : ''}" data-act="chsel" data-k="${x.id}">${dot(x)}${esc(x.def.chofer)}</button>`).join(''));
    setTxt($('chHora'), hm(S.t));
    setHTML('chTop', `<img src="img/logo-pampapozo.png" alt="Pampa Pozo"><span class="who"><b>${esc(d.chofer)}</b><span>${u.id} · ${esc(d.pat)}</span></span><span class="vel${v84mal(u) ? ' mal' : ''}">${num(u.val[84])}<small>km/h · máx 80</small></span>`);
    const sinLeer = u.bandeja.filter((m) => !m.leido).length;
    setHTML('chTabs', [['ruta', 'Ruta'], ['camion', 'Camión'], ['avisos', 'Avisos']].map((t) => `<button class="${tab === t[0] ? 'on' : ''}" data-act="chtab" data-k="${t[0]}"><svg viewBox="0 0 24 24">${ICH[t[0]]}</svg>${t[1]}${t[0] === 'avisos' ? `<em>${sinLeer || ''}</em>` : t[0] === 'camion' && u.fallas.length ? `<em>${u.fallas.length}</em>` : ''}</button>`).join(''));
    $('chMap').hidden = tab !== 'ruta' || !u.legs.length;
    if (tab === 'avisos' && sinLeer) SIM.chofer(u.id, 'leer');
    const cb = $('chApp').querySelector('.ch-body'), y = cb.scrollTop;
    setHTML('chUi', tab === 'ruta' ? choferRuta(u) : tab === 'camion' ? choferCamion(u) : choferAvisos(u));
    if (cb.scrollTop !== y) cb.scrollTop = y;
    const m = u.pantalla, full = $('chFull');
    if (m) { full.hidden = false; full.className = 'ch-full ' + (m.tipo === 'central' ? 'central' : m.sev); setHTML('chFull', `${ALERTA_SVG}<h3>${esc(m.titulo)}</h3><p>${esc(m.txt)}</p><button class="cbtn" data-act="chok" data-k="${m.id}">Entendido</button>`); }
    else if (!full.hidden) { full.hidden = true; }
    setHTML('chFeed', S.feed.filter((f) => f.u === u.id).slice(0, 6).map((f) => `<div class="fi"><em class="f-${f.k}">${u.id.slice(1)}</em><span>${esc(f.txt)}</span><i>${hm(f.t)}</i></div>`).join('') || '<div class="empty">Sin movimientos todavía.</div>');
  }
  // al cambiar de pestaña: arriba de todo dentro del celular y, si el celular quedó arriba de la pantalla, se lo muestra entero
  function arribaDelCelular() {
    $('chApp').querySelector('.ch-body').scrollTop = 0;
    const r = document.querySelector('.phone.drv').getBoundingClientRect();
    if (r.top < 0) scrollBy({ top: r.top - 12 });
  }
  const v84mal = (u) => (u.val[84] || 0) > 81;
  function choferMap() {
    const u = U(SIM.S.chofer);
    let V = MAPS.chMap;
    if ($('chMap').hidden) { if (V) V.oculto = true; return; }
    if (!V || V.u !== u.id) {
      if (V) { V.m.remove(); delete MAPS.chMap; }
      V = mkMap('chMap'); V.u = u.id; V.mk = {}; V.key = {};
      if (u.legs.length) { L.polyline(ruta(u), { color: '#fff', weight: 9, opacity: 0.9 }).addTo(V.m); L.polyline(ruta(u), { color: '#1E56C4', weight: 5 }).addTo(V.m); }
      u.paradas.forEach((p, i) => { V.mk[i] = L.marker(p.p, { icon: sIcon(u, i, false) }).addTo(V.m); });
      V.tk = L.marker(u.pos, { icon: tIcon(u, false), zIndexOffset: 1000 }).addTo(V.m);
      V.m.setView(u.pos, 14);
    } else if (V.oculto) { V.m.invalidateSize(); V.oculto = false; }
    V.tk.setLatLng(u.pos);
    if (!V.m.getBounds().pad(-0.2).contains(u.pos)) V.m.panTo(u.pos, { animate: true });
    u.paradas.forEach((p, i) => { const kk = p.st === 'hecha'; if (V.key[i] !== kk) { V.key[i] = kk; V.mk[i].setIcon(sIcon(u, i, kk)); } });
  }

  // ---------- render general
  const TIT = Object.fromEntries(MODS.map((m) => [m[0], m[2]]));
  // Ancla del scroll: antes de redibujar se toma el bloque fijo que está arriba en la pantalla y después se corrige
  // el desplazamiento para que quede en el mismo lugar. Safari y Chrome del iPhone (WebKit) no lo hacen solos:
  // si crece una lista de más arriba (alertas, actividad), todo lo de abajo se corre y parece que la pantalla salta.
  // cómo volver a encontrar el elemento después de redibujar (las tarjetas se reemplazan, sus contenedores no)
  function clave(e) {
    if (e.id) return '#' + e.id;
    if (e.dataset.k) { const c = e.parentElement.closest('[id]'); if (c) return `#${c.id} [data-act="${e.dataset.act}"][data-k="${e.dataset.k}"]`; }
    return null;
  }
  function tomarAncla() {
    const vh = innerHeight;
    let mejor = null, mt = Infinity, cubre = null, ct = -Infinity;
    document.querySelectorAll('.cen .panel, .cen .kpis, .cen [id], .cen [data-k], .chofer [id], .chofer [data-k]').forEach((e) => {
      if (e.closest('.leaflet-container')) return;
      const r = e.getBoundingClientRect();
      if (!r.height || r.bottom <= 0 || r.top >= vh) return;
      if (r.top >= 0) { if (r.top < mt) { mt = r.top; mejor = e; } }
      else if (r.top > ct) { ct = r.top; cubre = e; }
    });
    const e = mejor || cubre;
    return e && { e, k: clave(e), top: e.getBoundingClientRect().top };
  }
  function soltarAncla(a) {
    if (!a) return;
    const e = a.e.isConnected ? a.e : a.k && document.querySelector(a.k);
    if (!e) return;
    const d = e.getBoundingClientRect().top - a.top;
    if (Math.abs(d) >= 1) scrollBy(0, d);
  }
  function render() { const a = tomarAncla(); pintar(); soltarAncla(a); }
  function pintar() {
    const S = SIM.S;
    const dd = F.hoy.toLocaleDateString('es-AR', { weekday: 'long' }) + ' ' + F.hoy.getDate() + '/' + (F.hoy.getMonth() + 1);
    setTxt($('clock').firstChild, hm(S.t));
    setTxt($('fecha'), dd.charAt(0).toUpperCase() + dd.slice(1) + ' · simulación');
    setTxt($('play'), S.run ? 'Pausar' : 'Reanudar');
    document.querySelectorAll('#speed button').forEach((b) => b.classList.toggle('on', +b.dataset.s === S.speed));
    document.querySelectorAll('#rail button').forEach((b) => b.classList.toggle('on', b.dataset.k === S.mod));
    document.querySelectorAll('.mod').forEach((m) => m.classList.toggle('on', m.id === 'm-' + S.mod));
    setTxt($('modTit'), TIT[S.mod]);
    const nAl = S.alertas.filter(pendiente).length;
    setTxt($('rb-vivo'), nAl ? String(nAl) : '');
    const nF = S.unidades.reduce((a, u) => a + u.fallas.length, 0);
    setTxt($('rb-fal'), nF ? String(nF) : '');
    const enCalle = S.unidades.filter((u) => ['ruta', 'vuelta', 'espera', 'descarga'].includes(u.fase)).length;
    setTxt($('modSub'), `${enCalle} unidades en la calle · ${S.unidades.reduce((a, u) => a + u.paradas.filter((p) => p.st === 'hecha').length, 0)} entregas hechas`);
    const ch = S.vista === 'chofer';
    $('vChofer').hidden = !ch; document.querySelector('.cen').hidden = ch;
    document.querySelectorAll('#vistas button').forEach((b) => b.classList.toggle('on', b.dataset.v === S.vista));
    if (ch && $('toast')) $('toast').remove();
    if (ch) { ['vMap', 'rMap'].forEach((k) => { if (MAPS[k]) MAPS[k].oculto = true; }); chofer(); choferMap(); return; }
    if (MAPS.chMap) MAPS.chMap.oculto = true;
    ({ vivo, rec, tel, fal, man, rep })[S.mod]();
    if (S.cli) cliente();
    toast();
    mapas();
  }

  // aviso flotante para alertas graves nuevas
  let ultToast = 0, toastHasta = 0;
  function toast() {
    const S = SIM.S, a = S.alertas.find((x) => x.activa && x.sev === 'alta' && x.id > ultToast);
    let el = $('toast');
    if (a) {
      ultToast = a.id; toastHasta = performance.now() + 7000;
      if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'alert'); document.body.appendChild(el); }
      el.innerHTML = `<b>${esc(a.titulo)}</b>${esc(a.txt)}<br><small>${hm(a.t)} · tocá para verla</small>`;
      el.onclick = () => { irA('vivo'); el.remove(); };
    } else if (el && performance.now() > toastHasta) el.remove();
  }

  function irA(m) { SIM.S.mod = m; render(); if (m !== 'vivo') window.scrollTo({ top: Math.min(window.scrollY, $('rail').getBoundingClientRect().top + window.scrollY - 70) }); }

  // ---------- acciones
  function act(b) {
    const S = SIM.S, a = b.dataset.act, k = b.dataset.k;
    if (a === 'mod') irA(k);
    else if (a === 'sel') { S.sel = k; if (b.dataset.go) irA(b.dataset.go); else render(); }
    else if (a === 'res') { SIM.resolver(k, b.dataset.q); const al = S.alertas.find((x) => x.id === +b.dataset.a); if (al && ['aviso', 'llamar', 'auxilio', 'taller'].includes(b.dataset.q) && b.dataset.q !== 'llamar') al.vista = true; render(); }
    else if (a === 'vista') { const al = S.alertas.find((x) => x.id === +b.dataset.a); if (al) al.vista = true; render(); }
    else if (a === 'cli') { S.cli = { u: k, i: +b.dataset.i }; $('modal').hidden = false; render(); }
    else if (a === 'cerrar') { S.cli = null; $('modal').hidden = true; if (MAPS.cMap) { MAPS.cMap.m.remove(); delete MAPS.cMap; } }
    else if (a === 'mf') { S.mf = k; render(); }
    else if (a === 'chsel') { S.chofer = k; render(); }
    else if (a === 'chtab') { S.tab = k; render(); arribaDelCelular(); }
    else if (a === 'chok') { SIM.chofer(S.chofer, 'ok', +k); render(); }
    else if (a === 'chnov') { SIM.chofer(S.chofer, b.dataset.q); render(); }
    else if (a === 'chpan') { if (performance.now() - panicoArmado < 4000) { panicoArmado = 0; SIM.chofer(S.chofer, 'panico'); } else panicoArmado = performance.now(); render(); }
  }
  // mientras se toca o se desplaza la pantalla del celular no se reescribe el contenido (la simulación sigue)
  let tocando = false, quieto = 0, mouse = false;
  addEventListener('touchcancel', () => { tocando = false; quieto = performance.now() + 350; }, { passive: true, capture: true });
  addEventListener('wheel', () => { quieto = performance.now() + 250; }, { passive: true, capture: true });
  const ocupado = () => tocando || performance.now() < quieto;
  addEventListener('touchstart', () => { tocando = true; }, { passive: true, capture: true });
  addEventListener('touchend', (e) => { if (!e.touches.length) { tocando = false; quieto = performance.now() + 350; } }, { passive: true, capture: true });
  document.addEventListener('scroll', () => { quieto = performance.now() + 250; }, { passive: true, capture: true });
  // con mouse se actúa al apretar (el contenido se redibuja seguido y un click podría perderse)
  document.addEventListener('pointerdown', (e) => { mouse = e.pointerType === 'mouse'; const b = e.target.closest('[data-act]'); if (mouse && b && !b.disabled && e.button === 0) { e.preventDefault(); act(b); } });
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled && !(mouse && e.detail > 0)) act(b); });
  $('modal').addEventListener('click', (e) => { if (e.target.id === 'modal') act({ dataset: { act: 'cerrar' } }); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && SIM.S.cli) act({ dataset: { act: 'cerrar' } }); });

  // ---------- arranque
  $('rail').innerHTML = MODS.map((m) => `<button data-act="mod" data-k="${m[0]}"><svg viewBox="0 0 24 24">${IC[m[0]]}</svg>${m[1]}<em id="rb-${m[0]}"></em></button>`).join('');
  $('scen').insertAdjacentHTML('beforeend', Object.keys(SIM.ESCENARIOS).map((k) => `<button data-sc="${k}">${SIM.ESCENARIOS[k].n}</button>`).join(''));
  $('scen').addEventListener('click', (e) => { const b = e.target.closest('[data-sc]'); if (!b) return; const ch = SIM.S.vista === 'chofer'; const u = SIM.escenario(b.dataset.sc, ch ? SIM.S.chofer : null); if (u) { SIM.S.sel = u.id; if (ch) SIM.S.chofer = u.id; } if (!SIM.S.run) SIM.S.run = true; render(); });
  document.querySelectorAll('#vistas button').forEach((b) => (b.onclick = () => { SIM.S.vista = b.dataset.v; render(); }));
  $('play').onclick = () => { SIM.S.run = !SIM.S.run; render(); };
  $('reset').onclick = () => { SIM.iniciar(); resetMaps(); ultToast = 0; render(); };
  document.querySelectorAll('#speed button').forEach((b) => (b.onclick = () => { SIM.S.speed = +b.dataset.s; render(); }));

  SIM.iniciar(); SIM.S.run = false; render();
  const listo = () => { $('load').remove(); SIM.iniciar(); SIM.S.run = true; resetMaps(); render(); };
  Promise.race([SIM.cargarRutas(), new Promise((_, r) => setTimeout(() => r(new Error('tiempo agotado')), 25000))])
    .then(listo, (e) => { console.warn('Rutas reales no disponibles, uso línea recta:', e && e.message); listo(); });

  let ultimo = performance.now(), ultPint = 0;
  function loop(now) {
    const dt = Math.min(0.5, (now - ultimo) / 1000); ultimo = now;
    if (SIM.S.run) SIM.avanzar(dt * SIM.S.speed);
    if (!ocupado() && now - ultPint > (TOUCH ? 500 : 200)) { ultPint = now; render(); }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
