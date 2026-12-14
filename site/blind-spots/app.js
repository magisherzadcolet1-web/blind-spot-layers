// Blind Spot Layers demo page. Reads window.BSL_DATA (precomputed by validacion/tools/blind_spots_export.mjs).
(() => {
  const DATA = window.BSL_DATA;
  const $ = (id) => document.getElementById(id);
  const fmt = (n) => Math.round(n).toLocaleString("en-GB");

  // agreement classes: bit 1 = official, 2 = satellite, 4 = model
  const CLS = {
    7: { c: "#1a9850", t: "All three" },
    5: { c: "#fdae61", t: "Official + model (no satellite pixel)" },
    3: { c: "#66c2a5", t: "Official + satellite (model misses)" },
    6: { c: "#c51b7d", t: "Satellite + model (outside official)" },
    1: { c: "#2c7fb8", t: "Official only" },
    2: { c: "#8073ac", t: "Satellite only" },
    4: { c: "#d7301f", t: "Model only" },
  };
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

  // ---- map
  const map = L.map("map", { zoomControl: true, preferCanvas: true });
  const esri = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 18, attribution: "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community" });
  const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19, attribution: "&copy; <a href=\"https://www.openstreetmap.org/copyright\">OpenStreetMap contributors</a>" });
  esri.addTo(map);
  L.control.layers({ "Satellite imagery (Esri)": esri, "OpenStreetMap": osm }, null, { position: "topright" }).addTo(map);
  L.control.scale({ imperial: false }).addTo(map);
  map.attributionControl.addAttribution("Perimeters: Generalitat de Catalunya | Hotspots: NASA LANCE FIRMS | Model inputs: EU-DEM, Esri Land Cover, Open-Meteo (see credits)");

  const groups = { off: L.layerGroup(), sat: L.layerGroup(), mod: L.layerGroup(), ann: L.layerGroup(), dis: L.layerGroup() };
  let fi = 0, si = 0;

  function raster(fire, snap, colorOf) {
    const { x0, y0, w, h, b64 } = snap.crop, g = fire.grid;
    const bin = atob(b64), cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d"), img = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const rgba = colorOf(bin.charCodeAt(i)); if (!rgba) continue;
      img.data.set(rgba, 4 * i);
    }
    ctx.putImageData(img, 0, 0);
    const dLat = (g.north - g.south) / g.ny, dLon = (g.east - g.west) / g.nx;
    const b = [[g.north - (y0 + h) * dLat, g.west + x0 * dLon], [g.north - y0 * dLat, g.west + (x0 + w) * dLon]];
    return L.imageOverlay(cv.toDataURL(), b, { className: "pix", interactive: false });
  }

  function footprint(p) {
    const hLat = (p.track * 500) / 111320, hLon = (p.scan * 500) / (111320 * Math.cos((p.lat * Math.PI) / 180));
    return [[p.lat - hLat, p.lon - hLon], [p.lat + hLat, p.lon + hLon]];
  }

  function northmost(fire) {
    let best = null;
    for (const ring of fire.perimeter.geometry.coordinates) for (const [lon, lat] of ring) if (!best || lat > best[0]) best = [lat, lon];
    return best;
  }

  function draw() {
    const fire = DATA.fires[fi], snap = fire.snaps[si];
    Object.values(groups).forEach((g) => g.clearLayers());
    const css = getComputedStyle(document.documentElement);
    const col = (v) => css.getPropertyValue(v).trim();

    // (1) official perimeter
    L.geoJSON(fire.perimeter, { style: { color: col("--off"), weight: 2.5, fill: false } })
      .bindTooltip(`Official final perimeter · ${fmt(fire.officialHa)} ha (mapped after the fire)`, { sticky: true }).addTo(groups.off);

    // (2) satellite: VIIRS up to the selected time (MODIS 1 km detections listed in popups only)
    for (const p of fire.detections.filter((d) => d.inst === "VIIRS" && d.min <= snap.min)) {
      const tip = `<b>VIIRS ${p.sat === "N" ? "Suomi-NPP" : p.sat === "N20" ? "NOAA-20" : p.sat}</b><br>${p.utc.replace("T", " ")} UTC (+${(p.min / 60).toFixed(1)} h after start)<br>pixel ≈ ${Math.round(p.scan * 1000)} × ${Math.round(p.track * 1000)} m · confidence ${p.conf} · FRP ${p.frp} MW<br><i>Heat somewhere in this pixel, not a burned area.</i>`;
      L.rectangle(footprint(p), { color: col("--sat"), weight: 1, fillOpacity: 0.12 }).bindPopup(tip).addTo(groups.sat);
      L.circleMarker([p.lat, p.lon], { radius: 2.5, color: col("--sat"), weight: 1, fillOpacity: 1 }).bindPopup(tip).addTo(groups.sat);
    }

    // (3) model burned cells at the same time
    const red = [220, 38, 38, 150];
    raster(fire, snap, (k) => (k & 4 ? red : null)).addTo(groups.mod);
    L.circleMarker(fire.ign, { radius: 6, color: "#fff", weight: 2.5, fill: false })
      .bindTooltip(`Ignition used by the model: ${fire.ignNote}`).addTo(groups.mod);

    // (4) annotations: a single invented example
    const at = northmost(fire);
    L.marker(at, { icon: L.divIcon({ className: "ann-pin", iconSize: [16, 16] }), title: "Example annotation (not real)" })
      .bindPopup(`<div class="ann-pop"><b class="ex">EXAMPLE — not real community data</b><br>
        <i>“Here a resident could record what they saw, for example where smoke was first visible or which track was cut off, with a time and how sure they are.”</i><br>
        This note is invented to show the format. Nobody wrote it, and it says nothing about this fire.<br>
        <small>Kind of knowledge: situated (format only) · Author: none (demo) · Date: none</small></div>`)
      .bindTooltip("EXAMPLE note (fictional)", { direction: "top", offset: [0, -8] }).addTo(groups.ann);

    // agreement raster
    const pal = Object.fromEntries(Object.entries(CLS).map(([k, v]) => [k, [...hex(v.c), 185]]));
    raster(fire, snap, (k) => pal[k] || null).addTo(groups.dis);

    syncLayers();
    panel(fire, snap);
  }

  function syncLayers() {
    const dis = $("L_dis").checked;
    for (const [k, g] of Object.entries(groups)) {
      const on = k === "dis" ? dis : k === "ann" ? $("L_ann").checked : !dis && $("L_" + k).checked;
      if (on) g.addTo(map); else map.removeLayer(g);
    }
    for (const k of ["off", "sat", "mod"]) $("L_" + k).disabled = dis;
  }

  function panel(fire, snap) {
    $("fireInfo").innerHTML = `${fire.date}, start ${fire.start.slice(11)} local time. Role in validation: <b>${fire.role}</b>. Official final perimeter: <b>${fmt(fire.officialHa)} ha</b>. Ignition: ${fire.ignNote}.`;
    $("snapInfo").innerHTML = `<b>${snap.local}</b> local (CEST), ${snap.h} h after start: ${snap.why}. VIIRS detections up to this time: <b>${snap.viirsUsed}</b> from ${snap.passesUsed.length} overpass${snap.passesUsed.length === 1 ? "" : "es"}.`;
    const order = [7, 5, 3, 6, 1, 2, 4];
    const dots = (k) => `${k & 1 ? "O" : "·"}${k & 2 ? "S" : "·"}${k & 4 ? "M" : "·"}`;
    $("agreeTbl").innerHTML = order.map((k) => `<tr><td><i style="background:${CLS[k].c}"></i>${CLS[k].t}</td><td class="dots">${dots(k)}</td><td class="n">${fmt(snap.combos[k])} ha</td></tr>`).join("");
    const a = snap.areas;
    $("totals").innerHTML = `<div>Official<b>${fmt(a.official)} ha</b></div><div>Satellite pixels<b>${fmt(a.satellite)} ha</b></div><div>Model<b>${fmt(a.model)} ha</b></div>`;
    const inOff = snap.combos[5] + snap.combos[7];
    $("agreeNote").innerHTML = `O = official, S = satellite, M = model. Of the model's ${fmt(a.model)} ha, ${fmt(inOff)} ha (${Math.round((100 * inOff) / Math.max(1, a.model))} %) fall inside the official final perimeter. Model vs official overlap score (Sørensen) at this hour: ${snap.sorensenModelOfficial}. Satellite area is the area of whole pixels, so it overstates what burned. Areas are rounded and the official area here is counted on the 30 m grid.`;
  }

  function buttons(el, items, cur, onPick) {
    el.innerHTML = "";
    items.forEach((t, i) => {
      const b = document.createElement("button"); b.type = "button"; b.textContent = t; b.setAttribute("aria-pressed", String(i === cur));
      b.onclick = () => onPick(i); el.appendChild(b);
    });
  }
  function ui(fit) {
    const fire = DATA.fires[fi];
    buttons($("fireSel"), DATA.fires.map((f) => `${f.name} ${f.date.slice(-4)}`), fi, (i) => { fi = i; si = 0; ui(true); });
    buttons($("snapSel"), fire.snaps.map((s) => `${s.local.slice(5).replace("-", "/").replace(/^(\d+)\/(\d+)/, "$2/$1")}`), si, (i) => { si = i; ui(false); });
    draw();
    if (fit) { const s = fire.snaps[0], g = fire.grid, dLat = (g.north - g.south) / g.ny, dLon = (g.east - g.west) / g.nx;
      map.fitBounds(L.latLngBounds([[g.north - (s.crop.y0 + s.crop.h) * dLat, g.west + s.crop.x0 * dLon], [g.north - s.crop.y0 * dLat, g.west + (s.crop.x0 + s.crop.w) * dLon]]).extend(L.geoJSON(fire.perimeter).getBounds()).pad(0.05)); }
  }
  for (const k of ["off", "sat", "mod", "ann", "dis"]) $("L_" + k).addEventListener("change", syncLayers);
  ui(true);
})();
