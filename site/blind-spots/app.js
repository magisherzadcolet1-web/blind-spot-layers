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
  // Narrow screens (<=480 px, see style.css): the attribution is collapsed behind an "i" button so it does not cover the
  // scale bar. The full credits stay one tap away and in the "Data and credits" section of the page.
  const attrEl = map.attributionControl.getContainer();
  const AttrToggle = L.Control.extend({ options: { position: "bottomright" }, onAdd() {
    const b = L.DomUtil.create("button", "bsl-attr-btn"); b.type = "button"; b.textContent = "i";
    b.title = "Map credits"; b.setAttribute("aria-label", "Show map credits"); b.setAttribute("aria-expanded", "false");
    L.DomEvent.disableClickPropagation(b);
    L.DomEvent.on(b, "click", () => { const open = attrEl.classList.toggle("bsl-open"); b.setAttribute("aria-expanded", String(open)); b.setAttribute("aria-label", open ? "Hide map credits" : "Show map credits"); });
    return b; } });
  new AttrToggle().addTo(map);

  const groups = { off: L.layerGroup(), sat: L.layerGroup(), mod: L.layerGroup(), ann: L.layerGroup(), dis: L.layerGroup(), bio: L.layerGroup() };
  let fi = 0, si = 0, bp = 2; // bp: species period 0 = before, 1 = after, 2 = both

  // ---- small species records (GBIF), window.BSL_SPECIES from validacion/tools/gbif_species.mjs
  const SP = window.BSL_SPECIES;
  const BIO = {
    insects: { c: "#f2b705", t: "Insects" },
    plants: { c: "#22a052", t: "Plants" },
    fungi: { c: "#b5651d", t: "Fungi and lichens" },
    birds: { c: "#2b8cbe", t: "Birds" },
    other: { c: "#c7c7c7", t: "Other (mammals, reptiles, spiders, molluscs…)" },
  };
  const bioRenderer = L.canvas({ padding: 0.3 });
  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
  function drawSpecies(fire) {
    const S = SP && SP.fires.find((f) => f.id === fire.id); if (!S) return null;
    if (S.ringMask) { const m = S.ringMask, bin = atob(m.b64), cv = document.createElement("canvas"); cv.width = m.w; cv.height = m.h;
      const ctx = cv.getContext("2d"), img = ctx.createImageData(m.w, m.h);
      for (let i = 0; i < m.w * m.h; i++) if (bin.charCodeAt(i)) img.data.set([255, 255, 255, 46], 4 * i);
      ctx.putImageData(img, 0, 0);
      L.imageOverlay(cv.toDataURL(), [[m.south, m.west], [m.north, m.east]], { interactive: false }).addTo(groups.bio); }
    for (const p of S.points) {
      if (bp !== 2 && p.p !== bp) continue;
      const col = BIO[p.g].c, r = Math.min(9, 2.6 + 1.6 * Math.log2(p.n));
      const tip = `<b>${BIO[p.g].t}</b> · ${p.n} record${p.n > 1 ? "s" : ""} (${p.ns} taxon${p.ns > 1 ? "a" : ""})<br>${p.top.map((t) => "<i>" + esc(t) + "</i>").join("<br>")}${p.ns > 3 ? "<br>…" : ""}<br>${p.s ? "Inside the official perimeter" : "Ring 0–2 km outside"} · ${p.p ? "after" : "before"} the fire · ${p.yr}<br><small>Licence: ${p.lic} · source GBIF.org</small>`;
      L.circleMarker([p.lat, p.lon], { renderer: bioRenderer, radius: r, color: p.p ? "#fff" : col, weight: p.p ? 0.8 : 1.8, fillColor: col, fillOpacity: p.p ? 0.9 : 0.08 })
        .bindPopup(tip).addTo(groups.bio);
    }
    return S;
  }
  function speciesPanel(S) {
    const sec = $("bioSec");
    if (!S) { sec.hidden = true; return; } sec.hidden = false;
    buttons($("bioPer"), ["Before", "After", "Both"], bp, (i) => { bp = i; draw(); });
    $("bioLegend").innerHTML = Object.values(BIO).map((b) => `<span><i style="background:${b.c}"></i>${b.t.replace(/ \(.*/, "")}</span>`).join("") + `<span><i class="hollow"></i>before</span><span><i class="filled"></i>after</span>`;
    const G = Object.keys(BIO), c = S.counts, tot = (side, p) => G.reduce((a, g) => a + c[g][side][p], 0);
    const cell = (v, hi) => `<td class="n${hi ? " zero" : ""}">${fmt(v)}</td>`;
    const dens = (side, p) => (tot(side, p) / S.areaKm2[side]).toFixed(1);
    $("bioTbl").innerHTML = `<thead><tr><th rowspan="2">Group</th><th colspan="2">Inside perimeter<br><small>${S.areaKm2.inside} km²</small></th><th colspan="2">Ring 0–2 km<br><small>${S.areaKm2.ring} km²</small></th></tr>
      <tr><th>before</th><th>after</th><th>before</th><th>after</th></tr></thead><tbody>` +
      G.map((g) => `<tr><td><i style="background:${BIO[g].c}"></i>${BIO[g].t.replace(/ \(.*/, "")}</td>${["inside", "ring"].map((s) => ["before", "after"].map((p) => cell(c[g][s][p], c[g][s][p] === 0)).join("")).join("")}</tr>`).join("") +
      `<tr class="tot"><td>Total</td>${["inside", "ring"].map((s) => ["before", "after"].map((p) => cell(tot(s, p))).join("")).join("")}</tr>
      <tr class="dens"><td>Records per km²</td>${["inside", "ring"].map((s) => ["before", "after"].map((p) => `<td class="n">${dens(s, p)}</td>`).join("")).join("")}</tr></tbody>`;
    const trunc = Object.entries(S.truncated).filter(([, n]) => n).map(([p, n]) => `${p}: first ${fmt(S.cap)} of ${fmt(n)}`);
    $("bioNote").innerHTML = `Before = ${S.periods.before}; after = ${S.periods.after} (fire on ${S.fireDate}). The periods are not the same length and recording effort changes over time (more app users every year), so compare inside with the ring, not before with after alone. Zero cells are shaded. Ring = 0–2 km outside the official perimeter (light band on the map).
      ${trunc.length ? `<b>Partial counts:</b> GBIF has more records in this area than were downloaded for the demo (${trunc.join("; ")}, in GBIF's default order, not random), so the numbers are a lower bound. ` : "Counts are complete for this area and period. "}
      Only CC0 and CC BY records were downloaded and are used. CC BY-NC records were <b>excluded</b>: they are not downloaded, not stored in the repository and not shown (GBIF lists ${fmt(S.ncTotal)} of them in the same search box). Map: ${fmt(S.points.length)} dots${S.points.length < S.totalPoints ? ` (largest of ${fmt(S.totalPoints)})` : ""}; records within about 30 m are merged into one dot. Fetched ${S.fetched}.`;
    $("bioDs").innerHTML = `<ul>${S.datasets.map((d) => `<li>${esc(d.title)} — ${esc(d.publisher || "publisher not given")} · ${d.licence} · ${fmt(d.records)}</li>`).join("")}</ul><p>Licence shown is the dataset's. Every record used here carries its own CC0 or CC BY licence, also those from datasets marked CC BY-NC.</p>${S.otherDatasets ? `<p>…and ${S.otherDatasets} more datasets; full list with record counts in <code>data/gbif/${S.id}.json</code>.</p>` : ""}`;
    $("bioFetched").textContent = S.fetched;
  }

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

    // (5) small species records
    speciesPanel(drawSpecies(fire));

    syncLayers();
    panel(fire, snap);
  }

  function syncLayers() {
    const dis = $("L_dis").checked;
    for (const [k, g] of Object.entries(groups)) {
      const on = k === "dis" ? dis : k === "ann" || k === "bio" ? $("L_" + k).checked : !dis && $("L_" + k).checked;
      if (on) g.addTo(map); else map.removeLayer(g);
    }
    for (const k of ["off", "sat", "mod"]) $("L_" + k).disabled = dis;
  }

  function panel(fire, snap) {
    $("fireInfo").innerHTML = `${fire.date}, start ${fire.start.slice(11)} local time. Role in validation: <b>${fire.role}</b>. Official final perimeter: <b>${fmt(fire.officialHa)} ha</b>. Ignition: ${fire.ignNote}.`;
    $("snapInfo").innerHTML = `<b>${snap.local}</b> local (CEST), ${snap.h} h after start (${snap.why}). VIIRS detections up to this time: <b>${snap.viirsUsed}</b> from ${snap.passesUsed.length} overpass${snap.passesUsed.length === 1 ? "" : "es"}.`;
    const order = [7, 5, 3, 6, 1, 2, 4];
    const dots = (k) => [k & 1 ? "O" : "·", k & 2 ? "S" : "·", k & 4 ? "M" : "·"].join("\u2009");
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
  for (const k of ["off", "sat", "mod", "ann", "dis", "bio"]) $("L_" + k).addEventListener("change", syncLayers);
  ui(true);
})();
