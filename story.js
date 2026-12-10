// story.js: charts and scroll interactions for "Powering the Cloud"
// Colors follow the project design brief (theme_project.R): Prince William is the one
// highlighted area (signal blue); the other areas are context grays.
(function () {
  "use strict";
  const DATA = window.STORY;
  const sites = DATA.sites;
  const nova = sites.filter(s => s.a !== "O");
  const INK = "#1B1F24", SLATE = "#56606B", RULE = "#E4E7EB", CONTEXT = "#A7AFB8", SIGNAL = "#1F5FA6",
    MISSING = "#EEF0F2", PEAK = "#C43D2F", LIGHT = "#D3D8DE";
  const COL = { P: SIGNAL, L: SLATE, F: CONTEXT, O: LIGHT };
  const NAME = { L: "Loudoun", P: "Prince William", F: "Fairfax and Manassas", O: "Rest of Virginia" };
  const PER = ["2011 to 2015", "2016 to 2019", "2020 to 2024"];
  const period = y => (y <= 2015 ? 0 : y <= 2019 ? 1 : 2);
  const fmt = d3.format(",.0f");
  const pct = d3.format(".0%");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sum = (arr, f) => d3.sum(arr, f);
  const dur = ms => (reduce ? 0 : ms);

  // ---------- tooltip ----------
  const tip = d3.select("#tip");
  function siteHTML(s) {
    return `<b>${fmt(s.p)} MW</b> <span class="m">&plusmn; ${fmt(s.s)} MW</span><br>` +
      `${s.c} &middot; built about ${s.y}<br>` +
      `<span class="m">${s.t} &middot; ${fmt(s.ds)} m to a substation</span>`;
  }
  function showTip(evt, html) {
    tip.html(html).style("opacity", 1);
    const w = tip.node().offsetWidth, h = tip.node().offsetHeight;
    let x = evt.clientX + 14, y = evt.clientY + 14;
    if (x + w > window.innerWidth - 8) x = evt.clientX - w - 14;
    if (y + h > window.innerHeight - 8) y = evt.clientY - h - 14;
    tip.style("left", x + "px").style("top", y + "px");
  }
  const hideTip = () => tip.style("opacity", 0);

  // ---------- page chrome ----------
  const nav = document.getElementById("topnav");
  const bar = document.getElementById("progress");
  const navLinks = [...document.querySelectorAll(".topnav li a")];
  window.addEventListener("scroll", () => {
    const h = document.documentElement;
    bar.style.width = (100 * h.scrollTop / (h.scrollHeight - h.clientHeight)) + "%";
    nav.classList.toggle("solid", h.scrollTop > 40);
  }, { passive: true });
  const secObs = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) navLinks.forEach(a => a.classList.toggle("active", a.getAttribute("href") === "#" + e.target.id));
  }), { rootMargin: "-45% 0px -50% 0px" });
  ["fast", "spreading", "clock", "grid", "explore"].forEach(id => secObs.observe(document.getElementById(id)));

  function onVisible(el, fn, threshold = 0.25) {
    const o = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { fn(); o.disconnect(); } }), { threshold });
    o.observe(el);
  }
  document.querySelectorAll(".reveal").forEach(el => onVisible(el, () => el.classList.add("in"), 0.12));

  function scrolly(name, handler) {
    const root = document.querySelector(`.scrolly[data-chart="${name}"]`);
    const steps = [...root.querySelectorAll(".step")];
    let current = -1;
    const o = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return;
      const i = +e.target.dataset.step;
      steps.forEach(s => s.classList.toggle("is-active", s === e.target));
      if (i !== current) { current = i; handler(i); }
    }), { rootMargin: "-48% 0px -48% 0px" });
    steps.forEach(s => o.observe(s));
    handler(0);
  }
  function tweenNumber(el, to, format, ms = 900) {
    const from = +(el.dataset.v || 0);
    el.dataset.v = to;
    d3.select(el).transition().duration(dur(ms)).ease(d3.easeCubicOut)
      .tween("text", () => { const i = d3.interpolate(from, to); return t => { el.textContent = format(i(t)); }; });
  }
  // d3-geo expects clockwise outer rings; fix any ring that would fill the whole globe
  function rewind(fc) {
    fc.features.forEach(f => {
      if (d3.geoArea(f) > 2 * Math.PI) {
        const g = f.geometry;
        if (g.type === "Polygon") g.coordinates.forEach(r => r.reverse());
        else g.coordinates.forEach(p => p.forEach(r => r.reverse()));
      }
    });
    return fc;
  }
  rewind(DATA.counties);

  // =====================================================================
  // 01 BUILD-UP: each site a block, stacked by year
  // =====================================================================
  (function buildUp() {
    const frame = document.getElementById("build-frame");
    const W = 900, H = 600, m = { t: 96, r: 10, b: 34, l: 56 };
    const svg = d3.select(frame).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("preserveAspectRatio", "xMidYMid meet");
    const years = d3.range(2011, 2025);
    const x = d3.scaleBand(years, [m.l, W - m.r]).padding(0.24);
    const ord = { P: 0, L: 1, F: 2, O: 3 };
    const blocks = [];
    years.forEach(y => {
      let acc = 0;
      sites.filter(s => s.y === y).sort((a, b) => ord[a.a] - ord[b.a] || b.p - a.p)
        .forEach(s => { blocks.push({ s, y0: acc, y1: acc + s.p }); acc += s.p; });
    });
    const yMax = d3.max(years, y => sum(sites.filter(s => s.y === y), s => s.p));
    const yS = d3.scaleLinear([0, yMax * 1.05], [H - m.b, m.t]).nice();
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`)
      .call(d3.axisLeft(yS).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat(fmt))
      .call(g => g.select(".domain").remove());
    svg.append("text").attr("class", "axis-title").attr("x", 0).attr("y", m.t - 14).text("MW");
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
      .call(d3.axisBottom(x).tickSize(0).tickPadding(10).tickFormat(d => (d % 2 === 1 || d === 2024) ? d : ""))
      .call(g => g.select(".domain").attr("stroke", INK));
    const rects = svg.append("g").selectAll("rect").data(blocks).join("rect")
      .attr("x", d => x(d.s.y)).attr("width", x.bandwidth())
      .attr("y", d => yS(d.y1)).attr("height", d => Math.max(0.6, yS(d.y0) - yS(d.y1) - 0.8))
      .attr("fill", SIGNAL).attr("opacity", 0).attr("transform", "translate(0,-50)")
      .on("mousemove", (e, d) => showTip(e, siteHTML(d.s))).on("mouseleave", hideTip);
    const ann = svg.append("g").attr("opacity", 0);
    const x17 = x(2017) + x.bandwidth() / 2;
    const tot17 = sum(sites.filter(s => s.y === 2017), s => s.p);
    ann.append("line").attr("x1", x17).attr("x2", x17).attr("y1", yS(tot17) - 6).attr("y2", yS(tot17) - 26).attr("stroke", INK);
    ann.append("text").attr("class", "annot").attr("x", x17).attr("y", yS(tot17) - 32).attr("text-anchor", "middle")
      .text(`2017: ${fmt(tot17)} MW in one year`);
    const counter = document.getElementById("build-count");
    function show(maxYear, colored) {
      rects.transition().duration(dur(650))
        .delay((d, i) => reduce ? 0 : (d.s.y <= maxYear ? Math.min(900, (d.s.y - 2011) * 40 + (i % 40) * 5) : 0))
        .attr("opacity", d => d.s.y <= maxYear ? 1 : 0)
        .attr("transform", d => d.s.y <= maxYear ? "translate(0,0)" : "translate(0,-50)")
        .attr("fill", d => colored ? COL[d.s.a] : SIGNAL);
      tweenNumber(counter, sum(sites.filter(s => s.y <= maxYear), s => s.p), fmt);
    }
    scrolly("build", i => {
      if (i === 0) { show(2016, false); ann.transition().attr("opacity", 0); }
      if (i === 1) { show(2017, false); ann.transition().delay(500).attr("opacity", 1); }
      if (i === 2) { show(2024, false); ann.transition().attr("opacity", 1); }
      if (i === 3) { show(2024, false); ann.transition().attr("opacity", 0); }
    });
  })();

  // =====================================================================
  // 02 MAP: zooming map, one period at a time
  // =====================================================================
  (function map() {
    const frame = document.getElementById("map-frame");
    const W = 900, H = 640;
    const svg = d3.select(frame).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("preserveAspectRatio", "xMidYMid meet");
    const counties = DATA.counties;
    const proj = d3.geoMercator().fitExtent([[10, 90], [W - 10, H - 10]], counties);
    const path = d3.geoPath(proj);
    const g = svg.append("g");
    g.append("g").selectAll("path").data(counties.features).join("path")
      .attr("d", path).attr("fill", d => d.properties.nova ? "#F3F5F7" : "#FAFBFC")
      .attr("stroke", d => d.properties.nova ? CONTEXT : RULE).attr("stroke-width", 0.8)
      .attr("vector-effect", "non-scaling-stroke");
    const labels = g.append("g");
    const labelAt = (name, lon, lat) => {
      const [px, py] = proj([lon, lat]);
      labels.append("text").attr("class", "lab").attr("x", px).attr("y", py).attr("text-anchor", "middle")
        .style("paint-order", "stroke").style("stroke", "#fff").style("stroke-width", 3).text(name);
    };
    const r = d3.scaleSqrt([0, d3.max(sites, s => s.p)], [0, 12]);
    sites.forEach(s => { [s.px, s.py] = proj([s.lon, s.lat]); });
    const dots = g.append("g").selectAll("circle").data(sites.slice().sort((a, b) => b.p - a.p)).join("circle")
      .attr("cx", s => s.px).attr("cy", s => s.py).attr("r", s => r(s.p))
      .attr("fill", s => COL[s.a]).attr("stroke", "#fff").attr("stroke-width", 1)
      .attr("vector-effect", "non-scaling-stroke")
      .on("mousemove", (e, s) => showTip(e, siteHTML(s))).on("mouseleave", hideTip);
    const [ax, ay] = proj([-77.4874, 39.0438]);
    const ash = g.append("g").attr("opacity", 0);
    const ashD = ash.append("path").attr("d", d3.symbol(d3.symbolDiamond, 70)()).attr("fill", INK).attr("stroke", "#fff");
    const ashT = ash.append("text").attr("class", "lab-strong").style("paint-order", "stroke").style("stroke", "#fff").style("stroke-width", 3).text("Ashburn");
    labelAt("Loudoun", -77.72, 39.15); labelAt("Prince William", -77.66, 38.62);
    labelAt("Fairfax", -77.27, 38.85); labelAt("Mecklenburg", -78.36, 36.58);
    function zoomTo(bounds, ms, grow) {
      const [[x0, y0], [x1, y1]] = bounds;
      const k = Math.min(W / (x1 - x0), (H - 110) / (y1 - y0)) * 0.92;
      const tx = W / 2 - k * (x0 + x1) / 2, ty = (H + 80) / 2 - k * (y0 + y1) / 2;
      g.transition().duration(dur(ms)).ease(d3.easeCubicInOut).attr("transform", `translate(${tx},${ty}) scale(${k})`);
      dots.transition().duration(dur(ms)).attr("r", s => r(s.p) * grow / k);
      ashD.transition().duration(dur(ms)).attr("transform", `translate(${ax},${ay}) scale(${1.3 / k})`);
      ashT.transition().duration(dur(ms)).style("font-size", (15 / k) + "px").attr("x", ax + 10 / k).attr("y", ay - 9 / k);
      labels.selectAll("text").transition().duration(dur(ms)).style("font-size", (13 / k) + "px").style("stroke-width", 3 / k);
      return [k, tx, ty];
    }

    // ---- close-up: real building outlines around the largest new Prince William site ----
    const PERIOD_COL = ["#CFE6DF", "#7CB8A7", "#2E7564"];   // design brief pal_period, light = earlier
    const anchor = nova.filter(s => s.a === "P" && s.y >= 2020).sort((a, b) => b.p - a.p)[0];
    const countyLines = g.select("g").selectAll("path");
    const fp = g.insert("g", "g:nth-child(2)").attr("opacity", 0);
    fp.selectAll("path").data(sites).join("path")
      .attr("d", s => "M" + s.fp.map(c => proj(c).join(",")).join("L") + "Z")
      .attr("fill", s => PERIOD_COL[period(s.y)]).attr("stroke", INK).attr("stroke-width", 0.6).attr("vector-effect", "non-scaling-stroke")
      .on("mousemove", (e, s) => showTip(e, siteHTML(s) + `<br><span class="m">${fmt(s.ba)} sq ft of floor space</span>`)).on("mouseleave", hideTip);
    const [cx, cy] = proj([anchor.lon, anchor.lat]);
    const [ex] = proj([anchor.lon + 0.065, anchor.lat]);
    const [, ey] = proj([anchor.lon, anchor.lat + 0.05]);
    const closeB = [[cx - (ex - cx), cy - (cy - ey)], [cx + (ex - cx), cy + (cy - ey)]];
    // fixed overlay for the close-up: county names in view, scale bar, period key, locator map
    const over = svg.append("g").attr("opacity", 0).style("pointer-events", "none");
    const cLabels = over.append("g");
    const scale = over.append("g").attr("transform", `translate(${W - 200},${H - 30})`);
    const key = over.append("g").attr("transform", `translate(16,${H - 30})`);
    [["2011 to 2015", 0], ["2016 to 2019", 1], ["2020 to 2024", 2]].forEach(([n, k], i) => {
      key.append("rect").attr("x", i * 128).attr("y", -10).attr("width", 12).attr("height", 12).attr("fill", PERIOD_COL[k]).attr("stroke", INK).attr("stroke-width", 0.6);
      key.append("text").attr("class", "lab").attr("x", i * 128 + 18).attr("y", 0).text(n);
    });
    const loc = over.append("g").attr("transform", `translate(${W - 150},${100})`);
    const novaFeat = { type: "FeatureCollection", features: counties.features.filter(f => f.properties.nova) };
    const lp = d3.geoMercator().fitExtent([[0, 0], [130, 130]], novaFeat);
    loc.append("rect").attr("x", -8).attr("y", -24).attr("width", 146).attr("height", 162).attr("fill", "#fff").attr("stroke", RULE);
    loc.append("text").attr("class", "lab").attr("x", 0).attr("y", -9).style("font-size", "12px").text("Northern Virginia");
    loc.append("g").selectAll("path").data(novaFeat.features).join("path").attr("d", d3.geoPath(lp)).attr("fill", "#F3F5F7").attr("stroke", CONTEXT);
    const locBox = loc.append("rect").attr("fill", "none").attr("stroke", PEAK).attr("stroke-width", 2);
    function setCloseOverlay(k, tx, ty) {
      const inv = (sx, sy) => proj.invert([(sx - tx) / k, (sy - ty) / k]);
      // locator rectangle
      const a = lp(inv(0, 80)), b = lp(inv(W, H));
      locBox.attr("x", a[0]).attr("y", a[1]).attr("width", Math.max(3, b[0] - a[0])).attr("height", Math.max(3, b[1] - a[1]));
      // scale bar: 1 km
      const p0 = proj([anchor.lon, anchor.lat]);
      const kmLon = 1 / (111.32 * Math.cos(anchor.lat * Math.PI / 180));
      const px = (proj([anchor.lon + kmLon, anchor.lat])[0] - p0[0]) * k;
      scale.selectAll("*").remove();
      scale.append("rect").attr("width", px).attr("height", 4).attr("y", -6).attr("fill", INK);
      scale.append("text").attr("class", "lab").attr("x", px + 8).attr("y", 0).text("1 km");
      // label each county that covers part of the view, at the middle of its visible part
      const pts = {};
      for (let i = 1; i < 16; i++) for (let j = 1; j < 12; j++) {
        const sx = W * i / 16, sy = 80 + (H - 120) * j / 12, ll = inv(sx, sy);
        const f = counties.features.find(f => d3.geoContains(f, ll));
        if (f) (pts[f.properties.name] = pts[f.properties.name] || []).push([sx, sy]);
      }
      cLabels.selectAll("text").data(Object.entries(pts).filter(d => d[1].length > 6)).join("text")
        .attr("class", "lab-strong").attr("text-anchor", "middle")
        .style("paint-order", "stroke").style("stroke", "#fff").style("stroke-width", 4).style("fill", SLATE).style("font-size", "16px")
        .attr("x", d => d3.mean(d[1], p => p[0])).attr("y", d => d3.mean(d[1], p => p[1])).text(d => d[0]);
    }
    const novaB = path.bounds({ type: "FeatureCollection", features: counties.features.filter(f => f.properties.nova) });
    const stateB = path.bounds(counties);
    const share = document.getElementById("map-share");
    const shareL = document.getElementById("map-share-l");
    const title = document.getElementById("map-title"), sub = document.getElementById("map-sub");
    const inView = sites.filter(s => Math.abs(s.lat - anchor.lat) < 0.05 && Math.abs(s.lon - anchor.lon) < 0.065);
    const nums = { close3: inView.filter(s => s.y >= 2020).length };
    const cumShare = yr => sum(nova.filter(s => s.a === "P" && s.y <= yr), s => s.p) / sum(nova.filter(s => s.y <= yr), s => s.p);
    scrolly("map", i => {
      const close = i === 4;
      ash.transition().duration(400).attr("opacity", i >= 1 && !close ? 1 : 0);
      fp.transition().duration(dur(600)).attr("opacity", close ? 1 : 0);
      d3.select(frame.parentNode).select(".legend").style("opacity", close ? 0 : 1);
      over.transition().duration(dur(close ? 900 : 300)).delay(close ? dur(1200) : 0).attr("opacity", close ? 1 : 0);
      labels.transition().duration(300).attr("opacity", close ? 0 : 1);
      countyLines.transition().duration(600).attr("stroke", d => close ? SLATE : (d.properties.nova ? CONTEXT : RULE))
        .attr("stroke-width", close ? 1.6 : 0.8).attr("stroke-dasharray", close ? "6 4" : null);
      if (close) {
        const [k, tx, ty] = zoomTo(closeB, 1600, 1);
        dots.transition().duration(dur(500)).attr("opacity", 0);
        setCloseOverlay(k, tx, ty);
        title.textContent = "Data center buildings near Manassas, Prince William County";
        sub.textContent = "Real building outlines from satellite images, colored by period built. Dashed lines are county borders.";
        d3.select(share).interrupt(); share.dataset.v = 0;
        share.textContent = String(nums.close3);
        shareL.textContent = "buildings in this view went up in 2020 to 2024";
        return;
      }
      if (i === 0) {
        zoomTo(stateB, 1000, 1);
        dots.transition().duration(dur(600)).attr("opacity", 1).attr("fill", s => COL[s.a]).attr("stroke", "#fff");
        title.textContent = "Data centers in Virginia, all periods";
        sub.textContent = "Circle area shows predicted power.";
        tweenNumber(share, sum(nova, s => s.p) / sum(sites, s => s.p), pct);
        shareL.textContent = "of Virginia's predicted power is in Northern Virginia";
        return;
      }
      const [maxY, from] = [[2015, 2011], [2019, 2016], [2024, 2020]][i - 1];
      zoomTo(novaB, 1200, 1.2);
      title.textContent = `Northern Virginia data centers built through ${maxY}`;
      sub.textContent = `Filled: built ${from} to ${maxY}. Open circles: built earlier. Circle area shows predicted power.`;
      dots.transition().duration(dur(600)).delay(s => reduce ? 0 : (s.y >= from && s.y <= maxY ? (s.y - from) * 120 : 0))
        .attr("opacity", s => s.y <= maxY ? 1 : 0)
        .attr("fill", s => s.y >= from ? COL[s.a] : "none")
        .attr("stroke", s => s.y >= from ? "#fff" : CONTEXT);
      tweenNumber(share, cumShare(maxY), pct);
      shareL.textContent = `Prince William share of predicted power built through ${maxY}`;
    });
  })();

  // =====================================================================
  // 03 LOAD: always-on draw of the sites built so far, against in-state capacity
  // =====================================================================
  (function load() {
    const CAP = 29.147;   // GW, EIA State Electricity Profile 2024, net summer capacity
    const W = 720, H = 420, m = { t: 24, r: 16, b: 38, l: 48 };
    const svg = d3.select("#load-chart").append("svg").attr("viewBox", `0 0 ${W} ${H}`).style("width", "100%").style("height", "auto");
    const y0 = 2012;
    const rows = d3.range(y0, 2025).map(yr => {
      const built = sites.filter(s => s.y <= yr);
      const gw = sum(built, s => d3.mean(s.h)) / 1000;
      const it = sum(built, s => d3.mean(s.it)) / 1000;
      return { yr, gw, it, n: built.length };
    });
    const x = d3.scaleLinear([y0, 2024], [m.l, W - m.r]);
    const y = d3.scaleLinear([0, 32], [H - m.b, m.t]);
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`)
      .call(d3.axisLeft(y).tickValues([0, 5, 10, 15, 20, 25, 30]).tickSize(-(W - m.l - m.r))).call(g => g.select(".domain").remove());
    svg.append("text").attr("class", "axis-title").attr("x", 0).attr("y", m.t - 10).text("GW");
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
      .call(d3.axisBottom(x).ticks(7).tickFormat(d3.format("d")).tickSize(0).tickPadding(10))
      .call(g => g.select(".domain").attr("stroke", INK));
    // benchmark: Virginia in-state capacity (EIA), a dashed Ink reference line
    svg.append("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(CAP)).attr("y2", y(CAP)).attr("stroke", INK).attr("stroke-dasharray", "5 4");
    svg.append("text").attr("class", "lab").attr("x", m.l + 6).attr("y", y(CAP) - 8).style("fill", INK)
      .text(`All power plant capacity in Virginia, 2024: ${CAP.toFixed(1)} GW (EIA)`);
    const area = d3.area().x(d => x(d.yr)).y0(y(0)).curve(d3.curveMonotoneX);
    const itArea = svg.append("path").datum(rows).attr("fill", SIGNAL).attr("d", area.y1(y(0))(rows));
    const allArea = svg.append("path").datum(rows).attr("fill", CONTEXT).attr("d", d3.area().x(d => x(d.yr)).y0(y(0)).y1(y(0)).curve(d3.curveMonotoneX)(rows));
    itArea.raise();
    const labs = svg.append("g").attr("opacity", 0);
    const L = rows[rows.length - 1];
    labs.append("text").attr("class", "lab-strong").attr("x", x(2023)).attr("y", y(L.it / 2)).attr("text-anchor", "end").style("fill", "#fff").text("Servers");
    labs.append("text").attr("class", "lab-strong").attr("x", x(2023)).attr("y", y((L.it + L.gw) / 2) + 5).attr("text-anchor", "end").text("Cooling and other");
    labs.append("line").attr("x1", x(2024)).attr("x2", x(2024)).attr("y1", y(L.gw)).attr("y2", y(CAP)).attr("stroke", SLATE);
    labs.append("text").attr("class", "lab-strong").attr("x", x(2024) - 6).attr("y", y((L.gw + CAP) / 2)).attr("text-anchor", "end")
      .text(`${L.gw.toFixed(1)} GW = ${pct(L.gw / CAP)} of capacity`);
    // hover
    const hov = svg.append("g").attr("opacity", 0);
    const hLine = hov.append("line").attr("y1", m.t).attr("y2", H - m.b).attr("stroke", INK).attr("stroke-dasharray", "2 3");
    const hDot = hov.append("circle").attr("r", 5).attr("fill", INK).attr("stroke", "#fff").attr("stroke-width", 2);
    svg.append("rect").attr("x", m.l).attr("y", m.t).attr("width", W - m.l - m.r).attr("height", H - m.t - m.b).attr("fill", "transparent")
      .on("mousemove", e => {
        const yr = Math.max(y0, Math.min(2024, Math.round(x.invert(d3.pointer(e)[0]))));
        const d = rows[yr - y0];
        hov.attr("opacity", 1); hLine.attr("x1", x(yr)).attr("x2", x(yr)); hDot.attr("cx", x(yr)).attr("cy", y(d.gw));
        showTip(e, `<b>Sites built through ${yr}</b><br>${d.n} sites draw about <b style="font-size:14px">${d.gw.toFixed(1)} GW</b> every hour<br>` +
          `<span class="m">${pct(d.gw / CAP)} of 2024 in-state capacity &middot; about ${fmt(d.gw * 8.76)} TWh a year</span>`);
      })
      .on("mouseleave", () => { hov.attr("opacity", 0); hideTip(); });
    // reveal: grow the areas from zero, year by year, then show the labels
    onVisible(document.getElementById("load"), () => {
      const t = svg.transition().duration(dur(1600)).ease(d3.easeCubicOut);
      itArea.transition(t).attr("d", d3.area().x(d => x(d.yr)).y0(y(0)).y1(d => y(d.it)).curve(d3.curveMonotoneX)(rows));
      allArea.transition(t).attr("d", d3.area().x(d => x(d.yr)).y0(y(0)).y1(d => y(d.gw)).curve(d3.curveMonotoneX)(rows));
      labs.transition().delay(dur(1500)).duration(dur(400)).attr("opacity", 1);
      tweenNumber(document.getElementById("load-big"), L.gw / CAP, pct, 1600);
    }, 0.35);
  })();

  // =====================================================================
  // 04 GRID: beeswarm of distances, by period
  // =====================================================================
  (function swarm() {
    const W = 1100, H = 500, m = { t: 30, r: 30, b: 44, l: 120 };
    const svg = d3.select("#swarm-chart").append("svg").attr("viewBox", `0 0 ${W} ${H}`).style("width", "100%").style("height", "auto");
    const metrics = [
      { k: "ds", n: "substation", max: 6000, thr: 1000, thrL: "1 km", far: true },
      { k: "dt", n: "transmission line", max: 5000, thr: 1000, thrL: "1 km", far: true },
      { k: "dr", n: "homes (residential land)", max: 400, thr: 100, thrL: "100 m", far: false }
    ];
    const rowH = (H - m.t - m.b) / 3;
    const yC = k => m.t + rowH * (k + 0.5);
    const r = d3.scaleSqrt([0, d3.max(nova, s => s.p)], [1.5, 12]);
    const x = d3.scaleLinear().range([m.l, W - m.r]);
    const gx = svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`);
    const xTitle = svg.append("text").attr("class", "axis-title").attr("x", W - m.r).attr("y", H - 4).attr("text-anchor", "end");
    PER.forEach((p, k) => {
      svg.append("text").attr("class", "lab-strong").attr("x", 0).attr("y", yC(k) + 5).style("font-weight", 400).text(p);
      if (k < 2) svg.append("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", yC(k) + rowH / 2).attr("y2", yC(k) + rowH / 2).attr("stroke", RULE);
    });
    const thrLine = svg.append("line").attr("y1", m.t - 6).attr("y2", H - m.b).attr("stroke", INK).attr("stroke-dasharray", "4 4");
    const thrText = svg.append("text").attr("class", "lab").attr("y", m.t - 12).style("fill", INK);
    const pts = nova.map(s => ({ s, k: period(s.y) }));
    const circles = svg.append("g").selectAll("circle").data(pts).join("circle")
      .attr("r", d => r(d.s.p)).attr("fill", d => COL[d.s.a]).attr("stroke", "#fff").attr("stroke-width", 1)
      .attr("cx", m.l).attr("cy", d => yC(d.k))
      .on("mousemove", (e, d) => showTip(e, siteHTML(d.s) + `<br><span class="m">${fmt(d.s.dt)} m to a line &middot; ${fmt(d.s.dr)} m to homes</span>`))
      .on("mouseleave", hideTip);
    const readout = d3.select("#swarm-readout");
    function layout(mt) {
      x.domain([0, mt.max]);
      pts.forEach(d => { d.tx = x(Math.min(d.s[mt.k], mt.max)); d.x = d.tx; d.y = yC(d.k); });
      const sim = d3.forceSimulation(pts).force("x", d3.forceX(d => d.tx).strength(1))
        .force("y", d3.forceY(d => yC(d.k)).strength(0.08)).force("c", d3.forceCollide(d => r(d.s.p) + 0.7)).stop();
      for (let i = 0; i < 220; i++) sim.tick();
      pts.forEach(d => { d.y = Math.max(yC(d.k) - rowH / 2 + 4, Math.min(yC(d.k) + rowH / 2 - 4, d.y)); });
    }
    function show(mt) {
      layout(mt);
      gx.transition().duration(dur(600)).call(d3.axisBottom(x).ticks(6).tickFormat(v => v >= 1000 ? (v / 1000) + " km" : v + " m"))
        .call(g => g.select(".domain").attr("stroke", INK));
      xTitle.text(`Distance to the nearest ${mt.n}` + (mt.k === "ds" ? " (sites beyond 6 km shown at the edge)" : ""));
      thrLine.transition().duration(dur(800)).attr("x1", x(mt.thr)).attr("x2", x(mt.thr));
      thrText.transition().duration(dur(800)).attr("x", x(mt.thr) + 6).text(mt.thrL);
      const hit = d => mt.far ? d.s[mt.k] > mt.thr : d.s[mt.k] <= mt.thr;
      circles.transition().duration(dur(1100)).ease(d3.easeCubicInOut).delay(d => reduce ? 0 : d.k * 80)
        .attr("cx", d => d.x).attr("cy", d => d.y).attr("fill-opacity", d => hit(d) ? 1 : 0)
        .attr("stroke", d => hit(d) ? "#fff" : (d.s.a === "O" ? CONTEXT : COL[d.s.a]));
      const recent = pts.filter(d => d.k === 2), all = sum(recent, d => d.s.p), mw = sum(recent.filter(hit), d => d.s.p);
      const items = [{ v: pct(mw / all), l: mt.far ? `of 2020 to 2024 capacity is more than ${mt.thrL} from a ${mt.n}` : "of 2020 to 2024 capacity is within 100 m of homes" },
        { v: fmt(mw) + " MW", l: "in those sites" },
        { v: fmt(d3.median(recent, d => d.s[mt.k])) + " m", l: "median distance, 2020 to 2024" }];
      readout.selectAll("div.it").data(items).join("div").attr("class", "it").html(d => `<div class="v">${d.v}</div><div class="l">${d.l}</div>`);
    }
    const chips = d3.select("#swarm-chips");
    chips.selectAll("button").data(metrics).join("button").attr("class", (d, i) => "chip" + (i === 0 ? " on" : ""))
      .text(d => d.n.charAt(0).toUpperCase() + d.n.slice(1))
      .on("click", (e, d) => { chips.selectAll("button").classed("on", o => o === d); show(d); });
    x.domain([0, 6000]);
    onVisible(document.getElementById("swarm"), () => show(metrics[0]), 0.3);
  })();


  // =====================================================================
  // HEATMAP: predicted power added, area x year
  // =====================================================================
  (function heat() {
    const POWER = ["#FCE6AE", "#F4B13F", "#E06A2E", "#A42C68", "#4A2377"];   // design brief pal_power
    const areas = ["L", "P", "F", "O"], years = d3.range(2011, 2025);
    const cells = [];
    areas.forEach(a => years.forEach(y => {
      const ss = sites.filter(s => s.a === a && s.y === y);
      cells.push({ a, y, mw: sum(ss, s => s.p), n: ss.length });
    }));
    const W = 1100, H = 300, m = { t: 26, r: 10, b: 70, l: 170 };
    const svg = d3.select("#heat-chart").append("svg").attr("viewBox", `0 0 ${W} ${H}`).style("width", "100%").style("height", "auto");
    const x = d3.scaleBand(years, [m.l, W - m.r]).padding(0.06);
    const y = d3.scaleBand(areas, [m.t, H - m.b]).padding(0.08);
    const maxMW = d3.max(cells, c => c.mw);
    const color = d3.scaleLinear(d3.range(5).map(i => i / 4 * maxMW), POWER).interpolate(d3.interpolateLab);
    svg.append("g").selectAll("text").data(years).join("text").attr("class", "lab").attr("text-anchor", "middle")
      .attr("x", d => x(d) + x.bandwidth() / 2).attr("y", m.t - 8).text(d => d);
    const rowLab = svg.append("g").selectAll("text").data(areas).join("text").attr("class", "lab-strong")
      .attr("x", m.l - 12).attr("y", d => y(d) + y.bandwidth() / 2 + 5).attr("text-anchor", "end")
      .style("font-weight", d => d === "P" ? 700 : 400).style("fill", d => d === "P" ? SIGNAL : INK).text(d => NAME[d]);
    const rects = svg.append("g").selectAll("rect").data(cells).join("rect")
      .attr("x", c => x(c.y)).attr("y", c => y(c.a)).attr("width", x.bandwidth()).attr("height", y.bandwidth())
      .attr("fill", "#fff").attr("stroke", RULE)
      .on("mousemove", (e, c) => {
        rects.attr("opacity", d => d.a === c.a || d.y === c.y ? 1 : 0.45);
        showTip(e, `<b>${NAME[c.a]}, ${c.y}</b><br>${c.n ? `${fmt(c.mw)} MW predicted from ${c.n} site${c.n > 1 ? "s" : ""}` : "No sites built"}`);
      })
      .on("mouseleave", () => { rects.attr("opacity", 1); hideTip(); });
    const vals = svg.append("g").selectAll("text").data(cells.filter(c => c.mw >= 300)).join("text")
      .attr("x", c => x(c.y) + x.bandwidth() / 2).attr("y", c => y(c.a) + y.bandwidth() / 2 + 5).attr("text-anchor", "middle")
      .style("font-size", "13px").style("font-family", "var(--sans)").style("pointer-events", "none")
      .style("fill", c => c.mw > maxMW * 0.45 ? "#fff" : INK).attr("opacity", 0).text(c => fmt(c.mw));
    // legend: continuous ramp with ticks
    const lw = 280, lx = m.l, ly = H - 34;
    const grad = svg.append("defs").append("linearGradient").attr("id", "heat-grad");
    POWER.forEach((c, i) => grad.append("stop").attr("offset", `${i * 25}%`).attr("stop-color", c));
    svg.append("rect").attr("x", lx).attr("y", ly).attr("width", lw).attr("height", 10).attr("fill", "url(#heat-grad)");
    const ls = d3.scaleLinear([0, maxMW], [lx, lx + lw]);
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${ly + 10})`)
      .call(d3.axisBottom(ls).ticks(4).tickFormat(fmt).tickSize(4)).call(g => g.select(".domain").remove());
    svg.append("text").attr("class", "lab").attr("x", lx + lw + 12).attr("y", ly + 9).text("MW added (white = no sites built)");
    onVisible(document.getElementById("heat"), () => {
      rects.transition().duration(dur(500)).delay(c => dur((c.y - 2011) * 70 + areas.indexOf(c.a) * 25))
        .attr("fill", c => c.n ? color(c.mw) : "#fff").attr("stroke", c => c.n ? "#fff" : RULE);
      vals.transition().delay(c => dur((c.y - 2011) * 70 + 300)).duration(dur(300)).attr("opacity", 1);
    }, 0.3);
  })();

  // =====================================================================
  // WAFFLE: facility types, share of sites vs share of predicted power
  // =====================================================================
  (function waffle() {
    const TYPES = ["Enterprise", "Colocation", "Hyperscale", "Large Campus"];          // design brief fixed order
    // four clearly different hues (validated for color vision deficiency); Large Campus keeps Signal blue
    const TCOL = { "Enterprise": "#1FA38C", "Colocation": "#A42C68", "Hyperscale": "#E08A1E", "Large Campus": SIGNAL };
    const TTXT = { "Enterprise": "#147A68", "Colocation": "#8E1F62", "Hyperscale": "#A35F00", "Large Campus": SIGNAL };
    // round shares to 100 squares with the largest-remainder method, so each grid sums to 100
    function squares(val) {
      const tot = sum(TYPES, val), raw = TYPES.map(t => val(t) / tot * 100);
      const out = raw.map(Math.floor);
      let left = 100 - d3.sum(out);
      raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
      const cells = [];
      TYPES.forEach((t, i) => { for (let k = 0; k < out[i]; k++) cells.push(t); });
      return { cells, pcts: Object.fromEntries(TYPES.map((t, i) => [t, out[i]])) };
    }
    const bySites = squares(t => sites.filter(s => s.t === t).length);
    const byMW = squares(t => sum(sites.filter(s => s.t === t), s => s.p));
    const W = 1100, H = 470, size = 30, gap = 4, grid = 10 * (size + gap);
    const svg = d3.select("#waffle-chart").append("svg").attr("viewBox", `0 0 ${W} ${H}`).style("width", "100%").style("height", "auto");
    const gx = [60, W - 60 - grid];
    const panels = [{ name: "Share of sites", d: bySites }, { name: "Share of predicted power", d: byMW }];
    const all = [];
    panels.forEach((pnl, pi) => {
      const g = svg.append("g").attr("transform", `translate(${gx[pi]},40)`);
      g.append("text").attr("class", "lab-strong").attr("x", 0).attr("y", -14).style("font-size", "16px").text(pnl.name);
      // scale note: what one square stands for
      const key = g.append("g").attr("transform", `translate(0,${grid + 22})`);
      key.append("rect").attr("width", 14).attr("height", 14).attr("y", -11).attr("rx", 2).attr("fill", "none").attr("stroke", INK);
      key.append("text").attr("class", "lab").attr("x", 22).attr("y", 0).style("fill", INK)
        .text(pi === 0 ? `= 1% of sites, about ${Math.round(sites.length / 100)} data centers`
                       : `= 1% of predicted power, about ${fmt(sum(sites, s => s.p) / 100)} MW`);
      key.append("text").attr("class", "lab").attr("x", 0).attr("y", 20)
        .text(pi === 0 ? `100 squares = all ${sites.length} sites` : `100 squares = all ${fmt(sum(sites, s => s.p))} MW`);
      // fill row by row from the bottom left, so each type forms a block
      pnl.d.cells.forEach((t, i) => {
        const col = i % 10, row = 9 - Math.floor(i / 10);
        all.push(g.append("rect").datum({ t, i, pi }).attr("x", col * (size + gap)).attr("y", row * (size + gap))
          .attr("width", size).attr("height", size).attr("rx", 2).attr("fill", MISSING).node());
      });
    });
    const rects = d3.selectAll(all);
    // direct labels between the grids, in the fixed order, with both percentages
    const mid = svg.append("g").attr("transform", `translate(${W / 2},${40 + 40})`);
    TYPES.slice().reverse().forEach((t, i) => {
      const row = mid.append("g").attr("transform", `translate(0,${i * 80})`).style("cursor", "default").datum(t);
      const nm = row.append("text").attr("text-anchor", "middle").style("font-weight", 700).style("font-size", "16px");
      nm.append("tspan").style("fill", TCOL[t]).text("\u25A0 ");
      nm.append("tspan").style("fill", TTXT[t]).text(t);
      const nSites = sites.filter(s => s.t === t).length, mwT = sum(sites.filter(s => s.t === t), s => s.p);
      row.append("text").attr("class", "lab").attr("text-anchor", "middle").attr("y", 22)
        .text(`${bySites.pcts[t]}% of sites → ${byMW.pcts[t] || "under 1"}% of power`);
      row.append("text").attr("class", "lab").attr("text-anchor", "middle").attr("y", 40).style("font-size", "12px")
        .text(`${nSites} sites, ${fmt(mwT)} MW`);
      row.on("mouseenter", () => focus(t)).on("mouseleave", () => focus(null));
    });
    function focus(t) { rects.transition("focus").duration(200).attr("opacity", d => !t || d.t === t ? 1 : 0.15); }
    rects.on("mouseenter", (e, d) => { focus(d.t); showTip(e, `<b>${d.t}</b><br>${bySites.pcts[d.t]}% of sites, ${byMW.pcts[d.t]}% of predicted power`); })
      .on("mousemove", (e, d) => showTip(e, `<b>${d.t}</b><br>${bySites.pcts[d.t]}% of sites, ${byMW.pcts[d.t]}% of predicted power`))
      .on("mouseleave", () => { focus(null); hideTip(); });
    onVisible(document.getElementById("waffle"), () => {
      rects.transition("fill").duration(dur(250)).delay(d => dur(d.i * 8 + d.pi * 150)).attr("fill", d => TCOL[d.t]);
    }, 0.3);
  })();

  // =====================================================================
  // 05 EXPLORER
  // =====================================================================
  (function explorer() {
    const W = 640, H = 560;
    const novaGeo = { type: "FeatureCollection", features: DATA.counties.features.filter(f => f.properties.nova) };
    const proj = d3.geoMercator().fitExtent([[10, 10], [W - 10, H - 10]], novaGeo);
    const path = d3.geoPath(proj);
    const svg = d3.select("#ex-map").append("svg").attr("viewBox", `0 0 ${W} ${H}`);
    svg.append("g").selectAll("path").data(novaGeo.features).join("path").attr("d", path).attr("fill", "#F5F6F8").attr("stroke", CONTEXT);
    svg.append("g").selectAll("text").data(novaGeo.features.filter(f => f.properties.name !== "Manassas city")).join("text")
      .attr("class", "lab").attr("text-anchor", "middle")
      .attr("transform", f => { const [cx, cy] = path.centroid(f); return `translate(${cx},${cy + (f.properties.name.startsWith("Loudoun") ? -60 : 50)})`; })
      .text(f => f.properties.name.replace(" County", ""));
    const r = d3.scaleSqrt([0, d3.max(nova, s => s.p)], [2, 14]);
    const dots = svg.append("g").selectAll("circle").data(nova.slice().sort((a, b) => b.p - a.p)).join("circle")
      .attr("cx", s => proj([s.lon, s.lat])[0]).attr("cy", s => proj([s.lon, s.lat])[1]).attr("r", s => r(s.p))
      .attr("fill", s => COL[s.a]).attr("stroke", "#fff").attr("stroke-width", 1).style("cursor", "pointer")
      .on("mousemove", (e, s) => showTip(e, siteHTML(s))).on("mouseleave", hideTip).on("click", (e, s) => select(s));
    const ring = svg.append("circle").attr("fill", "none").attr("stroke", INK).attr("stroke-width", 2).attr("opacity", 0);
    const st = { areas: new Set(["L", "P", "F"]), per: new Set([0, 1, 2]), min: 0, sel: null };
    const areaChips = d3.select("#ex-area").selectAll("button").data(["P", "L", "F"]).join("button").attr("class", "chip on")
      .html(a => `<i style="background:${COL[a]}"></i>${NAME[a]}`)
      .on("click", (e, a) => { st.areas.has(a) && st.areas.size > 1 ? st.areas.delete(a) : st.areas.add(a); update(); });
    const perChips = d3.select("#ex-period").selectAll("button").data([0, 1, 2]).join("button").attr("class", "chip on").text(k => PER[k])
      .on("click", (e, k) => { st.per.has(k) && st.per.size > 1 ? st.per.delete(k) : st.per.add(k); update(); });
    const minIn = document.getElementById("ex-min"), minV = document.getElementById("ex-min-v");
    minIn.addEventListener("input", () => { st.min = +minIn.value; minV.textContent = st.min + " MW"; update(); });
    document.getElementById("ex-reset").addEventListener("click", () => {
      st.areas = new Set(["L", "P", "F"]); st.per = new Set([0, 1, 2]); st.min = 0; minIn.value = 0; minV.textContent = "0 MW"; update();
    });
    const pass = s => st.areas.has(s.a) && st.per.has(period(s.y)) && s.p >= st.min;
    const table = d3.select("#ex-table");
    table.append("thead").append("tr").selectAll("th").data(["MW", "&plusmn; MW", "Area", "Built", "To substation"]).join("th")
      .html(d => d).attr("class", (d, i) => i < 2 ? "n" : null);
    const tbody = table.append("tbody");
    let current = [];
    function update() {
      areaChips.classed("on", a => st.areas.has(a)); perChips.classed("on", k => st.per.has(k));
      current = nova.filter(pass).sort((a, b) => b.p - a.p);
      dots.transition().duration(300).attr("opacity", s => pass(s) ? 1 : 0.1);
      const mw = sum(current, s => s.p), sd = Math.sqrt(sum(current, s => s.s * s.s));
      const farMW = sum(current.filter(s => s.ds > 1000), s => s.p);
      d3.select("#ex-kpis").selectAll("div.kpi").data([
        { v: fmt(current.length), l: "sites" },
        { v: fmt(mw), l: `MW predicted (95% range ${fmt(Math.max(0, mw - 1.96 * sd))} to ${fmt(mw + 1.96 * sd)})` },
        { v: current.length ? pct(farMW / mw) : "n/a", l: `of it (${fmt(farMW)} MW) is more than 1 km from a substation` }
      ]).join("div").attr("class", "kpi").html(d => `<div class="v">${d.v}</div><div class="l">${d.l}</div>`);
      tbody.selectAll("tr").data(current.slice(0, 40), s => s.id).join("tr")
        .html(s => `<td class="n"><b>${fmt(s.p)}</b></td><td class="n">${fmt(s.s)}</td><td><span style="color:${COL[s.a]}">&#9632;</span> ${NAME[s.a]}</td><td>${s.y}</td><td>${fmt(s.ds)} m</td>`)
        .on("click", (e, s) => select(s));
      if (!st.sel || !pass(st.sel)) select(current[0] || null); else select(st.sel);
    }
    function select(s) {
      st.sel = s;
      tbody.selectAll("tr").classed("sel", d => s && d.id === s.id);
      const det = d3.select("#ex-detail").html("");
      if (!s) { ring.attr("opacity", 0); det.html('<div class="facts">No sites match these filters.</div>'); return; }
      const [px, py] = proj([s.lon, s.lat]);
      ring.attr("cx", px).attr("cy", py).attr("r", r(s.p) + 12).attr("opacity", 1).transition().duration(500).attr("r", r(s.p) + 4);
      const shape = det.append("div");
      const fs = shape.append("svg").attr("viewBox", "0 0 140 140");
      const merc = d3.geoMercator();
      const pts = s.fp.map(c => merc(c));
      const bx = d3.extent(pts, p => p[0]), by = d3.extent(pts, p => p[1]);
      const sc = 116 / Math.max(bx[1] - bx[0], by[1] - by[0]);
      const ox = 70 - sc * (bx[0] + bx[1]) / 2, oy = 70 - sc * (by[0] + by[1]) / 2;
      const outline = fs.append("path").attr("d", "M" + pts.map(p => [ox + sc * p[0], oy + sc * p[1]].join(",")).join("L") + "Z")
        .attr("fill", COL[s.a]).attr("fill-opacity", 0.15).attr("stroke", COL[s.a] === LIGHT ? SLATE : COL[s.a]).attr("stroke-width", 1.6);
      const len = outline.node().getTotalLength();
      outline.attr("stroke-dasharray", `${len} ${len}`).attr("stroke-dashoffset", len).transition().duration(dur(1000)).attr("stroke-dashoffset", 0);
      shape.append("div").attr("class", "facts").style("text-align", "center").text("building outline, north up");
      const right = det.append("div");
      right.append("h4").html(`${fmt(s.p)} MW <span style="color:${SLATE};font-size:15px;font-weight:400">&plusmn; ${fmt(s.s)} MW</span>`);
      right.append("div").attr("class", "facts").html(
        `${s.c} &middot; built about <b>${s.y}</b> &middot; ${s.t}<br>` +
        `<b>${fmt(s.ba)}</b> sq ft on ${s.fl} floor${s.fl > 1 ? "s" : ""}<br>` +
        `to substation <b>${fmt(s.ds)} m</b> &middot; line <b>${fmt(s.dt)} m</b> &middot; homes <b>${fmt(s.dr)} m</b>`);
      const sp = right.append("svg").attr("viewBox", "0 0 300 84");
      const xs = d3.scaleLinear([0, 23], [4, 296]);
      const ys = d3.scaleLinear([0, d3.max(s.k) * 1.1], [80, 22]);
      sp.append("path").attr("d", d3.area().x((d, i) => xs(i)).y0(80).y1(d => ys(d))(s.h)).attr("fill", "#E3EAF4");
      sp.append("path").attr("d", d3.line().x((d, i) => xs(i)).y(d => ys(d))(s.h)).attr("fill", "none").attr("stroke", SIGNAL).attr("stroke-width", 1.8);
      sp.append("text").attr("class", "lab").attr("x", 4).attr("y", 13).text(`24-hour load from 0 MW, typical day: ${fmt(d3.min(s.h))} to ${fmt(d3.max(s.h))} MW`);
    }
    document.getElementById("ex-dl").addEventListener("click", () => {
      const cols = ["lat", "lon", "c", "y", "t", "p", "s", "ds", "dt", "dr", "ba"];
      const head = ["lat", "lon", "county", "construction_year", "facility_type", "predicted_mw", "predicted_mw_sd",
        "m_to_substation", "m_to_transmission", "m_to_residential", "building_sqft"];
      const csv = [head.join(",")].concat(current.map(s => cols.map(c => JSON.stringify(s[c])).join(","))).join("\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
      a.download = "virginia_data_centers_selection.csv"; a.click();
    });
    update();
  })();
})();
