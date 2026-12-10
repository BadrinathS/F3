/* F3 project page: interactive dial, symmetric-learning explainer, charts, tables. No dependencies. */
(() => {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const fracLabel = (r) => {
    const lg = Math.log2(r), k = Math.round(lg);
    if (Math.abs(lg - k) < 1e-3) return k === 0 ? "1" : `1/${2 ** -k}`;
    return r.toFixed(2);
  };

  /* ===================================================================== dial */
  async function initDial() {
    const root = $("#dial");
    if (!root) return;
    // dial.js sets window.DIAL_DATA so the page also works when opened from disk (file://)
    const data = window.DIAL_DATA || await (await fetch("static/data/dial.json")).json();
    // data.models: [{id, label, base, layout ("wide" | "square"), blockNote, h: [hidden width per block],
    //                cost: {pA, pB, gA, gB}, scenes: [{id, label, thumb, units: {pretrained, ours},
    //                video: {base, fps, duration, widths: [{k, ratio}]}}]}]
    const models = data.models;
    let model = models[0], scene = model.scenes[0], widths = scene.video.widths;
    let logs = widths.map((w) => Math.log2(w.ratio));
    const slider = $("#cap"), status = $("#load-status");

    // ---- looping clips: two stacked <video>s per row, swapped on width change, shared clock ----
    const EXT = document.createElement("video").canPlayType('video/webm; codecs="vp9"') ? "webm" : "mp4";
    const players = {};
    ["pretrained", "ours"].forEach((m) => {
      const box = $(`#render-${m}`);
      const vids = [0, 1].map(() => {
        const v = document.createElement("video");
        v.muted = true; v.playsInline = true; v.loop = true; v.preload = "auto"; v.className = "vid";
        v.setAttribute("aria-hidden", "true");
        box.prepend(v);
        return v;
      });
      players[m] = { vids, on: 0, url: null, token: 0 };
    });
    const blobs = new Map();
    const clipUrl = (m, k, sc = scene) => `${sc.video.base}/${m}_${String(k).padStart(2, "0")}.${EXT}`;
    let clock0 = performance.now();
    const masterTime = () => ((performance.now() - clock0) / 1000) % scene.video.duration;
    const DBG = new URLSearchParams(location.search).has("debug");
    const dlog = (...a) => { if (DBG) console.log(`[dial ${performance.now().toFixed(0)}]`, ...a); };
    function showClip(m, url) {
      const P = players[m];
      if (P.url === url) return;
      P.url = url;
      dlog(m, "request", url.split("/").pop(), "blob:", blobs.has(url));
      const token = ++P.token, next = P.vids[1 - P.on], cur = P.vids[P.on];
      let done = false;
      const reveal = () => {          // swap only once the new clip has a painted frame -> no blank flash
        if (done || token !== P.token) return;
        done = true;
        dlog(m, "reveal", url.split("/").pop(), "readyState", next.readyState, "seeking", next.seeking, "t", next.currentTime.toFixed(2));
        next.classList.add("on"); cur.classList.remove("on");
        P.on = 1 - P.on;
        setTimeout(() => { if (token === P.token) cur.pause(); }, 250);
      };
      const whenPainted = () => {
        if (token !== P.token) return;
        if (next.requestVideoFrameCallback) next.requestVideoFrameCallback(() => { dlog(m, "frame-callback"); reveal(); });
        else requestAnimationFrame(() => requestAnimationFrame(reveal));
        // safety net if no frame callback arrives: reveal only once a frame is actually decoded
        const safety = () => {
          if (done || token !== P.token) return;
          if (next.readyState >= 2 && !next.seeking) reveal(); else setTimeout(safety, 200);
        };
        setTimeout(safety, 600);
      };
      const seek = () => {
        if (token !== P.token) return;
        next.addEventListener("seeked", () => { next.play().then(whenPainted, whenPainted); }, { once: true });
        try { next.currentTime = masterTime(); } catch (e) { whenPainted(); }
      };
      next.src = blobs.get(url) || url;
      if (next.readyState >= 1) seek(); else next.addEventListener("loadedmetadata", seek, { once: true });
    }
    setInterval(() => {
      const t = masterTime(), dur = scene.video.duration;
      Object.values(players).forEach((P) => {
        const v = P.vids[P.on];
        if (v.readyState < 2 || v.paused) return;
        const d = Math.abs(v.currentTime - t);
        if (d > 0.15 && d < dur - 0.15) { dlog("sync-seek", d.toFixed(2)); v.currentTime = t; }
      });
    }, 400);
    const preloaded = new Set();
    function preload(sc) {
      if (new URLSearchParams(location.search).has("nopreload")) return;  // debugging aid
      if (preloaded.has(sc.video.base)) return;
      preloaded.add(sc.video.base);
      const urls = sc.video.widths.flatMap((w) => ["pretrained", "ours"].map((m) => clipUrl(m, w.k, sc)));
      let done = 0;
      urls.forEach((u) => fetch(u).then((r) => (r.ok ? r.blob() : Promise.reject()))
        .then((b) => blobs.set(u, URL.createObjectURL(b))).catch(() => {})
        .finally(() => {
          done++;
          if (sc === scene) status.textContent = done < urls.length ? `Loading videos… ${Math.round((100 * done) / urls.length)}%.` : "";
        }));
    }

    // ---- network panels (canvas): one column per MLP block, cut at r ----
    const LOW = [236, 231, 249], HIGH = [40, 20, 100], PANEL = [247, 245, 252];
    const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
    const colour = (v) => mix(LOW, HIGH, Math.pow(Math.min(Math.max((v - 0.5) / 1.2, 0), 1), 0.9));
    const canvases = $$("canvas.net", root);
    function drawNet(cv, ratio) {
      const blocks = scene.units[cv.dataset.model].blocks, nb = blocks.length;
      const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      }
      const g = cv.getContext("2d");
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const pad = 4, colW = (w - 2 * pad) / nb, barW = Math.max(2, colW * (nb > 24 ? 0.72 : 0.62));
      const attH = nb > 24 ? 6 : 9, top = attH + 6, barH = h - top - 4;
      const cut = Math.max(1, Math.round(barH * ratio));
      for (let b = 0; b < nb; b++) {
        const x = pad + b * colW + (colW - barW) / 2;
        g.fillStyle = "#d6d2e2";
        g.fillRect(x, 0, barW, attH);
        const bins = blocks[b], n = bins.length, dense = nb > 24;
        for (let y = 0; y < barH; y++) {
          const v = bins[Math.min(n - 1, Math.floor((y / barH) * n))];
          let c = dense ? mix(LOW, HIGH, Math.min(1, Math.max(0.35, (v - 0.75) / 0.55))) : colour(v);
          if (y >= cut) c = mix(PANEL, c, dense ? 0.1 : 0.28);
          g.fillStyle = `rgb(${c})`;
          g.fillRect(x, top + y, barW, 1.02);
        }
        if (barW > 4) { g.strokeStyle = css("--purple-dark"); g.lineWidth = 1.2; g.strokeRect(x + 0.6, top + 0.6, barW - 1.2, cut - 1.2); }
        else { g.fillStyle = css("--purple"); g.fillRect(x - 1, top + cut - 1.5, barW + 2, 3); }
      }
      g.strokeStyle = css("--purple"); g.lineWidth = 2; g.setLineDash([6, 5]);
      g.beginPath(); g.moveTo(0, top + cut); g.lineTo(w, top + cut); g.stroke(); g.setLineDash([]);
    }

    // ---- model switch + scene picker ----
    const picker = $("#scene-picker"), switcher = $("#model-switch");
    function buildPicker() {
      picker.innerHTML = model.scenes.map((sc, k) =>
        `<button class="scene-chip${sc === scene ? " active" : ""}" data-k="${k}" aria-label="${sc.label}">` +
        `<img src="${sc.thumb}" alt=""><span>${sc.label}</span></button>`).join("");
      $$(".scene-chip", picker).forEach((b) => b.addEventListener("click", () => setScene(+b.dataset.k)));
    }
    function setScene(i) {
      scene = model.scenes[i]; widths = scene.video.widths; logs = widths.map((w) => Math.log2(w.ratio));
      // drop the previous scene's video at once and show this scene's thumbnail until its first frame is painted
      Object.values(players).forEach((P) => { P.url = null; P.token++; P.vids.forEach((v) => { v.classList.remove("on"); v.pause(); }); });
      ["pretrained", "ours"].forEach((m) => { $(`#render-${m}`).style.backgroundImage = `url("${scene.thumb}")`; });
      clock0 = performance.now();
      preload(scene);
      buildPicker();
      current = -1; update();
    }
    function setModel(i) {
      model = models[i];
      root.classList.toggle("square", model.layout === "square");
      $$("[data-role=base-title]", root).forEach((e) => { e.textContent = `${model.base} · MLP units`; });
      $$("[data-role=base-pill]", root).forEach((e) => { e.textContent = `${model.base} · naïve truncation`; });
      $$("[data-role=blocks]", root).forEach((e) => { e.textContent = model.blockNote; });
      $$(".seg-btn", switcher).forEach((b, k) => b.classList.toggle("active", k === i));
      setScene(0);
    }
    if (switcher) {
      switcher.innerHTML = models.map((m, k) => `<button class="seg-btn${k === 0 ? " active" : ""}" role="tab">${m.label}</button>`).join("");
      $$(".seg-btn", switcher).forEach((b, k) => b.addEventListener("click", () => setModel(k)));
    }

    // ---- slider -> clip, panels, readout ----
    let current = -1;
    function update() {
      const v = +slider.value;
      slider.style.setProperty("--fill", `${v / 10}%`);
      const target = -5 * (1 - v / 1000); // slider left = 1/32, right = 1
      let best = 0;
      logs.forEach((l, i) => { if (Math.abs(l - target) < Math.abs(logs[best] - target)) best = i; });
      if (best === current) return;
      current = best;
      const f = widths[best], r = f.ratio;
      showClip("pretrained", clipUrl("pretrained", f.k));
      showClip("ours", clipUrl("ours", f.k));
      $("#r-val").textContent = `r = ${fracLabel(r)}`;
      const hs = [...new Set(model.h)].sort((a, b) => b - a);
      $("#r-units").innerHTML = hs.length === 1
        ? `<i>m</i> = ${Math.round(hs[0] * r)} of <i>h</i> = ${hs[0]} hidden units per block`
        : `<i>m</i> = ${hs.map((x) => Math.round(x * r)).join(" / ")} of <i>h</i> = ${hs.join(" / ")} (encoder / decoder)`;
      const c = model.cost, p = c.pA + c.pB * r, p1 = c.pA + c.pB;
      $("#r-cost").textContent = `${p.toFixed(1)}M params (${Math.round(100 * (p / p1 - 1))}%) · ${((c.gA + c.gB * r) / 1000).toFixed(2)} TFLOPs`;
      canvases.forEach((cv) => drawNet(cv, r));
    }
    slider.addEventListener("input", () => { stop(); update(); });
    addEventListener("resize", () => { const f = widths[current]; if (f) canvases.forEach((cv) => drawNet(cv, f.ratio)); });
    // ?model=nopo&scene=1 opens a specific view (for sharing)
    const qp = new URLSearchParams(location.search);
    const qm = Math.max(0, models.findIndex((m) => m.id === qp.get("model")));
    model = models[qm];
    setModel(qm);
    const qs = +qp.get("scene");
    if (qs > 0 && qs < model.scenes.length) setScene(qs);

    // ---- play sweep ----
    // On first view: one automatic sweep (1 -> 1/32 -> 1), then park at r = 1/8 and show a hint
    // inviting the visitor to drag. The hint disappears on the first interaction.
    let raf = null, t0 = 0, intro = false;
    const PERIOD = 8000, PARK = 400; // slider value 400 <=> r = 2^(-5 * 0.6) = 1/8
    const btn = $("#play"), hint = $("#slider-hint");
    function stop() { if (raf) cancelAnimationFrame(raf); raf = null; intro = false; btn.textContent = "▶ Play sweep"; }
    function showHint() {
      if (!hint) return;
      const v = +slider.value / 1000;
      hint.style.left = `calc(${v * 100}% + ${(0.5 - v) * 30}px)`; // follow the thumb (30px wide)
      hint.hidden = false;
      slider.classList.add("pulse");
    }
    function hideHint() { if (hint) hint.hidden = true; slider.classList.remove("pulse"); }
    function tick(t) {
      const e = t - t0;
      if (intro && e >= PERIOD + 900) {            // finish the sweep, then ease down to 1/8
        stop(); slider.value = PARK; update(); showHint(); return;
      }
      const x = intro && e >= PERIOD ? 1 : (e % PERIOD) / PERIOD;
      let v = 1000 * (0.5 + 0.5 * Math.cos(2 * Math.PI * x));
      if (intro && e >= PERIOD) v = 1000 + (PARK - 1000) * (0.5 - 0.5 * Math.cos(Math.PI * (e - PERIOD) / 900));
      slider.value = Math.round(v);
      update();
      raf = requestAnimationFrame(tick);
    }
    function play(asIntro) {
      hideHint();
      intro = asIntro;
      t0 = performance.now() - PERIOD * (Math.acos(2 * (+slider.value / 1000) - 1) / (2 * Math.PI));
      btn.textContent = "❚❚ Pause";
      raf = requestAnimationFrame(tick);
    }
    btn.addEventListener("click", () => (raf ? stop() : play(false)));
    ["pointerdown", "keydown", "input"].forEach((ev) => slider.addEventListener(ev, hideHint));
    // intro sweep once, when the demo scrolls into view
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((es) => {
        if (es[0].isIntersecting) { io.disconnect(); if (!raf) play(true); }
      }, { threshold: 0.5 });
      io.observe(root);
    }
    return data;
  }

  /* ================================================== symmetric-learning explainer */
  function initExplainer() {
    const box = $("#explainer");
    if (!box) return;
    const names = ["1/32", "1/16", "1/8", "1/4", "1/2", "1"];
    const K = names.length;
    const segRow = $("#segments"), countRow = $("#counts");
    // segment widths drawn ∝ sqrt(units) so the tiny coarse segments stay visible
    const units = [96, 96, 192, 384, 768, 1536];
    const segs = units.map((u, k) => {
      const d = document.createElement("div");
      d.className = "seg"; d.style.flex = `${Math.sqrt(u)} 1 0`;
      d.textContent = `S${k + 1}`;
      d.title = `Segment S${k + 1}: units ${units.slice(0, k).reduce((a, b) => a + b, 0)}–${units.slice(0, k + 1).reduce((a, b) => a + b, 0)}`;
      segRow.appendChild(d);
      return d;
    });
    const cols = units.map((u) => {
      const c = document.createElement("div");
      c.className = "count-col"; c.style.flex = `${Math.sqrt(u)} 1 0`;
      c.innerHTML = `<span class="count-num">0</span><div class="count-bar" style="height:0"></div>`;
      countRow.appendChild(c);
      return c;
    });
    let mode = "sym", counts = Array(K).fill(0), steps = 0, timer = null;
    const note = $("#ex-note");
    function render() {
      const mx = Math.max(1, ...counts);
      cols.forEach((c, k) => {
        $(".count-num", c).textContent = counts[k];
        $(".count-bar", c).style.height = `${Math.round((92 * counts[k]) / mx)}px`;
      });
      if (steps < 6) { note.textContent = ""; return; }
      const ratio = counts[0] / Math.max(1, counts[K - 1]);
      note.textContent = mode === "sym"
        ? "Every segment is trained about equally often, so fine segments learn standalone features."
        : `The coarse segment has received ${ratio.toFixed(1)}× more updates than the finest one (→ K× in expectation).`;
    }
    function step() {
      const k = Math.floor(Math.random() * K); // uniform width sampling
      segs.forEach((s, j) => {
        s.className = "seg";
        if (j <= k) s.classList.add("fwd");
        if (mode === "matformer" ? j <= k : j === k) s.classList.add("grad");
        else if (j < k && mode === "sym") s.classList.add("frozen");
      });
      for (let j = 0; j <= k; j++) if (mode === "matformer" || j === k) counts[j]++;
      steps++;
      $("#ex-step").textContent = `Step ${steps} · sampled width m = ${names[k]}`;
      render();
    }
    function reset() { counts = Array(K).fill(0); steps = 0; render(); }
    $$(".seg-btn", box).forEach((b) => b.addEventListener("click", () => {
      $$(".seg-btn", box).forEach((x) => x.classList.toggle("active", x === b));
      mode = b.dataset.mode; reset();
    }));
    const start = () => { if (!timer) timer = setInterval(step, reduceMotion ? 1400 : 650); };
    if ("IntersectionObserver" in window) {
      new IntersectionObserver((es) => {
        if (es[0].isIntersecting) start(); else { clearInterval(timer); timer = null; }
      }, { threshold: 0.3 }).observe(box);
    } else start();
    render();
  }

  /* ================================================================ line chart */
  // series: [{key, name, color, pts: [[x, y], ...]}]; x is plotted as given (pass log2 values for log axes)
  function lineChart(el, opt) {
    const W = Math.max(320, el.clientWidth), H = opt.height || Math.round(Math.min(420, Math.max(260, W * 0.42)));
    const narrow = W < 560;
    const m = { t: 14, r: narrow ? 14 : (opt.labelRoom ?? 120), b: 44, l: narrow ? 44 : 54 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const [x0, x1] = opt.xDomain, [y0, y1] = opt.yDomain;
    const sx = (x) => m.l + ((x - x0) / (x1 - x0)) * iw;
    const sy = (y) => m.t + (1 - (y - y0) / (y1 - y0)) * ih;
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", opt.aria || "line chart");
    const add = (tag, attrs, parent = svg) => {
      const e = document.createElementNS(NS, tag);
      for (const k in attrs) e.setAttribute(k, attrs[k]);
      parent.appendChild(e);
      return e;
    };
    // grid + axes
    const grid = add("g", { class: "grid" }), axis = add("g", { class: "axis" });
    opt.yTicks.forEach((y) => {
      add("line", { x1: m.l, x2: m.l + iw, y1: sy(y), y2: sy(y), "stroke-width": 1 }, grid);
      add("text", { x: m.l - 10, y: sy(y) + 4, "text-anchor": "end" }, axis).textContent = opt.fmtY(y);
    });
    opt.xTicks.forEach((x) => {
      add("text", { x: sx(x), y: m.t + ih + 22, "text-anchor": "middle" }, axis).textContent = opt.fmtX(x);
    });
    add("text", { class: "axis-title", x: m.l + iw / 2, y: H - 4, "text-anchor": "middle" }).textContent = opt.xTitle;
    add("text", { class: "axis-title", x: 14, y: m.t + ih / 2, transform: `rotate(-90 14 ${m.t + ih / 2})`, "text-anchor": "middle" }).textContent = opt.yTitle;
    // lines + markers
    opt.series.forEach((s) => {
      const d = s.pts.map(([x, y], i) => `${i ? "L" : "M"}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join("");
      add("path", { d, fill: "none", stroke: s.color, "stroke-width": s.key === "ours" ? 3 : 2, "stroke-linejoin": "round", "stroke-linecap": "round" });
      if (opt.markers) s.pts.forEach(([x, y]) => add("circle", { cx: sx(x), cy: sy(y), r: 4.5, fill: s.color, stroke: "#fff", "stroke-width": 2 }));
    });
    // coinciding points (e.g. Pretrained = Retrained at r = 1, which is the same model): one split marker
    const same = [];
    if (opt.markers) {
      // points closer than 5 px on screen would hide each other
      const seen = [];
      opt.series.forEach((s) => s.pts.forEach(([x, y]) => {
        const hit = seen.find((q) => q.x === x && Math.abs(sy(q.y) - sy(y)) < 5);
        if (hit) same.push({ x, y: (hit.y + y) / 2, a: hit.s, b: s, exact: Math.abs(hit.y - y) < 1e-6 });
        else seen.push({ x, y, s });
      }));
      same.forEach(({ x, y, a, b }) => {
        const cx = sx(x), cy = sy(y), r = 6.5;
        add("circle", { cx, cy, r: r + 2, fill: "#fff" });
        add("path", { d: `M${cx},${cy - r} A${r},${r} 0 0 0 ${cx},${cy + r} Z`, fill: a.color });
        add("path", { d: `M${cx},${cy - r} A${r},${r} 0 0 1 ${cx},${cy + r} Z`, fill: b.color });
      });
    }
    // direct labels at the line ends, nudged apart
    let labels = opt.series.map((s) => { const [x, y] = s.pts[s.pts.length - 1]; return { s, name: s.name, x: sx(x), y: sy(y) }; });
    same.filter((q) => q.exact).forEach(({ x, a, b }) => {     // merge end labels of series ending on the same value
      const la = labels.find((l) => l.s === a), lb = labels.find((l) => l.s === b);
      if (la && lb && a.pts[a.pts.length - 1][0] === x && b.pts[b.pts.length - 1][0] === x) {
        la.name = `${a.name} = ${b.name}`; la.sub = `(same model at r = ${opt.fmtX(x)})`;
        labels = labels.filter((l) => l !== lb);
      }
    });
    labels.sort((a, b) => a.y - b.y);
    for (let i = 1; i < labels.length; i++) {
      const gap = labels[i - 1].sub ? 31 : 17;
      if (labels[i].y - labels[i - 1].y < gap) labels[i].y = labels[i - 1].y + gap;
    }
    if (!narrow) labels.forEach((l) => {
      const t = add("text", { class: "dlabel", x: l.x + 12, y: l.y + 4 });
      t.textContent = l.name;
      if (l.sub) {
        const ts = document.createElementNS(NS, "tspan");
        ts.setAttribute("x", l.x + 12); ts.setAttribute("dy", 14); ts.setAttribute("class", "dsub");
        ts.textContent = l.sub;
        t.appendChild(ts);
      }
    });
    // hover: crosshair + tooltip
    const xs = [...new Set(opt.series.flatMap((s) => s.pts.map((p) => p[0])))].sort((a, b) => a - b);
    const xh = add("line", { class: "xhair", y1: m.t, y2: m.t + ih, opacity: 0 });
    const dots = opt.series.map((s) => add("circle", { r: 5, fill: s.color, stroke: "#fff", "stroke-width": 2, opacity: 0 }));
    const hit = add("rect", { x: m.l, y: m.t, width: iw, height: ih, fill: "transparent" });
    el.innerHTML = ""; el.appendChild(svg);
    const tip = document.createElement("div"); tip.className = "tip"; tip.hidden = true; el.appendChild(tip);
    function show(evt) {
      const r = svg.getBoundingClientRect(), k = W / r.width;
      const px = (evt.clientX - r.left) * k;
      const xv = x0 + ((px - m.l) / iw) * (x1 - x0);
      const xn = xs.reduce((a, b) => (Math.abs(b - xv) < Math.abs(a - xv) ? b : a));
      xh.setAttribute("x1", sx(xn)); xh.setAttribute("x2", sx(xn)); xh.setAttribute("opacity", 1);
      const rows = [];
      opt.series.forEach((s, i) => {
        const p = s.pts.reduce((a, b) => (Math.abs(b[0] - xn) < Math.abs(a[0] - xn) ? b : a));
        const on = Math.abs(p[0] - xn) < 1e-9;
        dots[i].setAttribute("opacity", on ? 1 : 0);
        if (on) { dots[i].setAttribute("cx", sx(p[0])); dots[i].setAttribute("cy", sy(p[1])); rows.push([s, p[1]]); }
      });
      rows.sort((a, b) => (opt.higherBetter === false ? a[1] - b[1] : b[1] - a[1]));
      tip.innerHTML = `<b>${opt.fmtXTip(xn)}</b>` + rows.map(([s, v]) =>
        `<div class="row"><span><i style="background:${s.color}"></i>${s.name}</span><span>${opt.fmtV(v)}</span></div>`).join("");
      tip.hidden = false;
      const top = Math.min(...rows.map(([, v]) => sy(v)));
      tip.style.left = `${Math.min(Math.max(sx(xn) / k, 90), r.width - 90)}px`;
      tip.style.top = `${top / k - 12}px`;
    }
    function hide() { tip.hidden = true; xh.setAttribute("opacity", 0); dots.forEach((d) => d.setAttribute("opacity", 0)); }
    hit.addEventListener("pointermove", show);
    hit.addEventListener("pointerdown", show);
    hit.addEventListener("pointerleave", hide);
  }

  function legend(el, series) {
    el.innerHTML = series.map((s) => `<span><i style="background:${s.color}"></i>${s.name}</span>`).join("");
  }

  /* ============================================================ results data */
  // Paper numbers. STORM: Tab. 1 (r = 1/32, 1/8, 1/2) + Tab. 6 (r = 1). NoPoSplat: Tab. 3. MVSplat: Tab. 4.
  const METHODS = [
    { key: "pretrained", name: "Pretrained", color: css("--s-pretrained") },
    { key: "retrained", name: "Retrained", color: css("--s-retrained") },
    { key: "matformer", name: "MatFormer", color: css("--s-matformer") },
    { key: "ours", name: "F³ (ours)", color: css("--s-ours") },
  ];
  const PSNR = {
    storm: { x: [-5, -3, -1, 0], pretrained: [13.06, 16.11, 21.22, 27.11], retrained: [23.77, 24.82, 25.44, 27.11],
             matformer: [24.13, 24.81, 24.92, 24.74], ours: [24.93, 26.04, 26.92, 26.33] },
    nopo: { x: [-5, -3, -1], pretrained: [10.55, 11.26, 13.61], retrained: [17.66, 19.75, 22.13],
            matformer: [17.50, 19.92, 21.77], ours: [19.05, 21.49, 22.25] },
    mvsplat: { x: [-5, -3, -1], pretrained: [10.23, 11.21, 22.11], retrained: [22.49, 22.96, 24.35],
               matformer: [22.93, 23.19, 23.19], ours: [23.82, 23.95, 24.04] },
  };
  const rLabel = (x) => (x === 0 ? "1" : `1/${2 ** -x}`);

  function initPsnr() {
    const el = $("#psnr-chart"), tbl = $("#psnr-table"), tbtn = $("#chart-table-toggle");
    let ds = "storm";
    const draw = () => {
      const D = PSNR[ds];
      const series = METHODS.map((mt) => ({ ...mt, pts: D.x.map((x, i) => [x, D[mt.key][i]]) }));
      const ys = series.flatMap((s) => s.pts.map((p) => p[1]));
      const lo = Math.floor(Math.min(...ys) / 2) * 2, hi = Math.ceil(Math.max(...ys) / 2) * 2;
      const step = hi - lo > 12 ? 4 : 2;
      const yTicks = []; for (let y = lo; y <= hi; y += step) yTicks.push(y);
      legend($("#psnr-legend"), series);
      lineChart(el, {
        series, markers: true, xDomain: [-5, 0], yDomain: [lo, hi], yTicks, xTicks: [-5, -4, -3, -2, -1, 0],
        fmtX: rLabel, fmtY: (y) => y, fmtXTip: (x) => `Width r = ${rLabel(x)}`, fmtV: (v) => `${v.toFixed(2)} dB`,
        xTitle: "MLP width ratio r (log scale)", yTitle: "PSNR (dB)", aria: `PSNR versus width for ${ds}`, labelRoom: 170,
      });
      tbl.innerHTML = `<table><thead><tr><th>Method</th>${D.x.map((x) => `<th>r = ${rLabel(x)}</th>`).join("")}</tr></thead><tbody>` +
        METHODS.map((mt) => `<tr class="${mt.key === "ours" ? "ours" : ""}"><td>${mt.name}</td>${D[mt.key].map((v) => `<td>${v.toFixed(2)}</td>`).join("")}</tr>`).join("") +
        "</tbody></table>";
    };
    $$("#chart-ds .seg-btn").forEach((b) => b.addEventListener("click", () => {
      $$("#chart-ds .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
      ds = b.dataset.ds; draw();
    }));
    tbtn.addEventListener("click", () => {
      const showTable = tbl.hidden;
      tbl.hidden = !showTable; el.hidden = showTable;
      tbtn.textContent = showTable ? "Show as chart" : "Show as table";
    });
    draw();
    let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(draw, 150); });
  }

  /* ============================================================ mix & match playlist */
  function initMix() {
    const v = $("#mix-video"), label = $("#mix-scene"), sw = $("#mix-switch");
    if (!v) return;
    const sets = [
      { label: "STORM · Waymo Open", base: "STORM",
        clips: [["s25", "Residential street"], ["s246", "Street with truck"], ["s439", "Parking lot"]] },
      { label: "NoPoSplat · RealEstate10K", base: "NoPoSplat",
        clips: [["nopo_hallway", "Hallway"], ["nopo_living", "Living room"], ["nopo_bedroom", "Bedroom"]] },
    ];
    let s = 0, k = 0;
    const load = () => {
      const [id, name] = sets[s].clips[k];
      v.poster = `static/media/mix/${id}_poster.jpg`;
      v.src = `static/media/mix/${id}_1920.mp4`;
      label.textContent = `${sets[s].base} · ${name}`;
      v.play().catch(() => {});
    };
    v.addEventListener("ended", () => { k = (k + 1) % sets[s].clips.length; load(); });
    v.addEventListener("click", () => {
      if (innerWidth > 900) return;
      if (v.requestFullscreen) v.requestFullscreen().catch(() => {});
      else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen(); // iOS Safari
    });
    if (sw) {
      sw.innerHTML = sets.map((x, i) => `<button class="seg-btn${i === 0 ? " active" : ""}" role="tab">${x.label}</button>`).join("");
      $$(".seg-btn", sw).forEach((b, i) => b.addEventListener("click", () => {
        if (i === s) return;
        $$(".seg-btn", sw).forEach((x, j) => x.classList.toggle("active", j === i));
        s = i; k = 0; load();
      }));
    }
    load();
  }

  /* ==================================================================== misc */
  function initCopy() {
    const b = $("#copy-bib");
    b?.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText($("#bib-text").textContent); b.textContent = "Copied ✓"; }
      catch { b.textContent = "Select & copy"; }
      setTimeout(() => (b.textContent = "Copy"), 1600);
    });
  }

  initExplainer();
  initMix();
  initPsnr();
  initCopy();
  initDial().catch((e) => {
    console.error(e);
    const s = $("#load-status");
    if (s) s.textContent = "Could not load the demo data. Serve this folder over HTTP (e.g. python -m http.server).";
  });
})();
