/* Method figure: one MLP layer's hidden units split into nested segments S1..S6. Each training step
   (1) samples a width m_k, (2) truncates the layer at m_k (forward), (3) runs the backward pass:
   MatFormer-style updates every active segment, F3 (symmetric learning) only the newly added one.
   Bars beside each segment show the share of steps that updated it. All changes are animated with
   CSS transitions; the figure autoplays and needs no interaction. */
(() => {
  "use strict";
  const host = document.getElementById("method-fig");
  if (!host) return;
  const NS = "http://www.w3.org/2000/svg";
  const K = 6;
  const NAMES = ["1/32", "1/16", "1/8", "1/4", "1/2", "1"];
  const UNITS = [96, 96, 192, 384, 768, 1536];
  const FILL = ["#3f2385", "#55389f", "#7559b8", "#9a84cf", "#c0b3e3", "#e4def4"];
  const INK = ["#fff", "#fff", "#fff", "#1c1b22", "#1c1b22", "#1c1b22"];
  const PURPLE = "#5b3fa8", MUTED = "#8a879c", INK0 = "#1c1b22", SUB = "#4f4d63";
  const EASE = "cubic-bezier(.45,0,.25,1)";

  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 1000 400");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Animated comparison of MatFormer-style training and F3 symmetric learning. Each step samples a width, " +
    "truncates the MLP at that width, and updates either every active segment (MatFormer) or only the newly added segment (F3). " +
    "MatFormer updates coarse segments far more often than fine ones; F3 updates all segments equally often.");
  host.appendChild(svg);
  const el = (tag, a = {}, parent = svg, text) => {
    const e = document.createElementNS(NS, tag);
    for (const k in a) e.setAttribute(k, a[k]);
    if (text != null) e.textContent = text;
    parent.appendChild(e);
    return e;
  };
  // Text with $...$ math (small TeX subset: letters italic, digits/operators upright, _{} ^{} \\mathrm{}
  // \\dots \\nabla \\geq \\, ) rendered as <tspan>s in the KaTeX fonts, so symbols match LaTeX.
  const SYM = { dots: "…", ldots: "…", cdots: "⋯", nabla: "∇", geq: "≥", leq: "≤", in: "∈", cdot: "·", ",": "\u2009" };
  function texSpans(src, size, out, dy0 = 0, upright = false) {
    let i = 0, cur = dy0;
    const push = (text, it, sz, off) => out.push({ text, it, sz, off });
    const group = () => {
      if (src[i] === "{") { let d = 1, j = i + 1; while (j < src.length && d) { if (src[j] === "{") d++; if (src[j] === "}") d--; j++; } const g = src.slice(i + 1, j - 1); i = j; return g; }
      return src[i++];
    };
    while (i < src.length) {
      const c = src[i];
      if (c === "\\") {
        let j = i + 1, name = "";
        if (/[a-zA-Z]/.test(src[j])) { while (j < src.length && /[a-zA-Z]/.test(src[j])) name += src[j++]; } else name = src[j++];
        i = j;
        if (name === "mathrm" || name === "text") { texSpans(group(), size, out, cur, true); continue; }
        push(SYM[name] ?? name, false, size, cur);
      } else if (c === "_" || c === "^") {
        i++;
        texSpans(group(), size * 0.72, out, cur + (c === "_" ? 0.24 : -0.42) * size, upright);
      } else if (c === " ") { i++; }
      else if (c === "{" || c === "}") { i++; }
      else {
        i++;
        const t = c === "-" ? "−" : c;
        push(/[=+−()<>,·≥≤]/.test(t) ? `\u2009${t}\u2009`.replace(/\u2009([,(])\u2009?/, "$1").replace(/\u2009\)/, ")") : t,
             !upright && /[a-zA-Z]/.test(t), size, cur);
      }
    }
    return out;
  }
  const mtxt = (x, y, src, size, fill, opt = {}, parent = svg) => {
    const t = el("text", { x, y, "font-size": size, fill, "text-anchor": opt.anchor || "start", "font-weight": opt.weight || 500 }, parent);
    src.split("$").forEach((seg, k) => {
      if (!seg) return;
      if (k % 2 === 0) { const ts = el("tspan", {}, t); ts.textContent = seg; return; }
      let base = 0;
      texSpans(seg, size * 1.12, []).forEach((p) => {
        const ts = el("tspan", { "font-family": p.it ? "KaTeX_Math, 'Times New Roman', serif" : "KaTeX_Main, 'Times New Roman', serif",
          "font-style": p.it ? "italic" : "normal", "font-weight": 400, "font-size": p.sz.toFixed(2), dy: (p.off - base).toFixed(2) }, t);
        ts.textContent = p.text;
        base = p.off;
      });
      if (base) { const z = el("tspan", { dy: (-base).toFixed(2) }, t); z.textContent = ""; }
    });
    return t;
  };
  const txt = (x, y, s, size, fill, opt = {}, parent = svg) =>
    el("text", { x, y, "font-size": size, fill, "text-anchor": opt.anchor || "start", "font-weight": opt.weight || 500 }, parent, s);
  const fadeable = (node, dur = 0.5) => { node.style.transition = `opacity ${dur}s ${EASE}`; return node; };
  const setO = (node, v) => { node.style.opacity = v; };

  const defs = el("defs");
  const pat = el("pattern", { id: "m-hatch", width: 7, height: 7, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, defs);
  el("rect", { width: 7, height: 7, fill: "#f3f1f8" }, pat);
  el("line", { x1: 0, y1: 0, x2: 0, y2: 7, stroke: "#cfc9de", "stroke-width": 3 }, pat);
  const glow = el("filter", { id: "m-glow", x: "-30%", y: "-60%", width: "160%", height: "220%" }, defs);
  el("feGaussianBlur", { stdDeviation: 5 }, glow);

  // geometry: segment heights ∝ sqrt(units) so the small coarse segments stay visible
  const MY0 = 92, MH = 270, BW = 130, MX = 64, MW = 170, BX = 300;
  const w = UNITS.map(Math.sqrt), tot = w.reduce((a, b) => a + b, 0);
  const segY = [];
  let acc = MY0;
  w.forEach((v) => { const h = (v / tot) * MH; segY.push([acc, h]); acc += h; });
  const cutY = (k) => segY[k][0] + segY[k][1] - 1;
  const cumUnits = UNITS.map((_, k) => UNITS.slice(0, k + 1).reduce((a, b) => a + b, 0));

  function panel(x0, title, subtitle, mode) {
    const g = el("g", { transform: `translate(${x0},0)` });
    txt(0, 26, title, 19, INK0, { weight: 700 }, g);
    mtxt(0, 48, subtitle, 13.5, SUB, {}, g);
    mtxt(MX + MW / 2, 80, "hidden units ($h = 3072$)", 11.5, MUTED, { anchor: "middle" }, g);
    mtxt(BX, 80, mode === "matformer" ? "update frequency $f(S_k)$" : "update frequency $f_{\\mathrm{sym}}(S_k)$", 11.5, MUTED, {}, g);
    const P = { mode, glows: [], ghosts: [], frozen: [], locks: [], grads: [], bars: [], vals: [], ticks: [] };
    segY.forEach(([y, h], k) => {
      // soft glow behind the segment (fades in when it receives a gradient)
      P.glows.push(fadeable(el("rect", { x: MX - 4, y: y - 3, width: MW + 8, height: h + 4, rx: 6, fill: "#8b6ce0",
        filter: "url(#m-glow)", style: "opacity:0" }, g), 0.45));
      el("rect", { x: MX, y, width: MW, height: h - 2, rx: 3, fill: FILL[k] }, g);
      P.frozen.push(fadeable(el("rect", { x: MX, y, width: MW, height: h - 2, rx: 3, fill: "url(#m-hatch)", style: "opacity:0" }, g)));
      P.ghosts.push(fadeable(el("rect", { x: MX, y, width: MW, height: h - 2, rx: 3, fill: "#fff", "fill-opacity": 0.84,
        stroke: "#b9b4c8", "stroke-dasharray": "4 3", style: "opacity:0" }, g), 0.6));
      mtxt(MX - 10, y + h / 2 + 4, `$S_{${k + 1}}$`, 13, INK0, { anchor: "end" }, g);
      if (k >= 2) txt(MX + MW / 2, y + h / 2 + 4, `${UNITS[k]} units`, 11, INK[k], { anchor: "middle" }, g).setAttribute("opacity", 0.85);
      // gradient arrow sliding into the segment
      const ga = el("g", { style: "opacity:0" }, g);
      ga.style.transition = `opacity .45s ${EASE}, transform .55s ${EASE}`;
      ga.style.transform = "translateX(14px)";
      el("path", { d: `M${MX + MW + 34},${y + h / 2} L${MX + MW + 10},${y + h / 2}`, stroke: PURPLE, "stroke-width": 2.5 }, ga);
      el("path", { d: `M${MX + MW + 8},${y + h / 2} l9,-5.5 l0,11 Z`, fill: PURPLE }, ga);
      txt(MX + MW + 38, y + h / 2 + 5, "∇", 14, PURPLE, { weight: 700 }, ga);
      P.grads.push(ga);
      // lock (stop-gradient)
      const lk = fadeable(el("g", { style: "opacity:0", transform: `translate(${MX + MW + 14},${y + h / 2 - 9})` }, g));
      el("path", { d: "M3,7 v-3 a5,5 0 0 1 10,0 v3", fill: "none", stroke: SUB, "stroke-width": 2 }, lk);
      el("rect", { x: 0, y: 7, width: 16, height: 11, rx: 2, fill: SUB }, lk);
      P.locks.push(lk);
      // share-of-steps bar (scaled with a CSS transform so it grows smoothly)
      const bh = Math.min(16, h - 6), by = y + (h - 2) / 2 - bh / 2;
      el("rect", { x: BX, y: by, width: BW, height: bh, rx: 3, fill: "#f1eef9" }, g);
      const bar = el("rect", { x: BX, y: by, width: BW, height: bh, rx: 3, fill: PURPLE });
      g.appendChild(bar);
      Object.assign(bar.style, { transformBox: "fill-box", transformOrigin: "left center", transform: "scaleX(0)",
        transition: `transform .8s ${EASE}` });
      P.bars.push(bar);
      P.ticks.push(el("line", { x1: BX, x2: BX, y1: by - 3, y2: by + bh + 3, stroke: INK0, "stroke-width": 1.5 }, g));
      P.vals.push(txt(BX + BW + 6, by + bh / 2 + 4, "0%", 11.5, SUB, {}, g));
    });
    // cut line + scissors, sliding between widths
    P.cut = el("g", {}, g);
    P.cut.style.transition = `transform .9s ${EASE}, opacity .4s`;
    P.cut.style.transform = `translateY(${cutY(K - 1)}px)`;
    el("line", { x1: MX - 30, x2: MX + MW + 6, y1: 0, y2: 0, stroke: INK0, "stroke-width": 2, "stroke-dasharray": "6 4" }, P.cut);
    const sc = el("g", { transform: `translate(${MX - 46},-9)` }, P.cut);
    el("circle", { cx: 4, cy: 4, r: 4, fill: "none", stroke: INK0, "stroke-width": 2 }, sc);
    el("circle", { cx: 4, cy: 14, r: 4, fill: "none", stroke: INK0, "stroke-width": 2 }, sc);
    el("path", { d: "M7,6 L20,12 M7,12 L20,6", stroke: INK0, "stroke-width": 2 }, sc);
    const lg = el("g", { transform: `translate(${BX},${MY0 + MH + 22})` }, g);
    el("line", { x1: 0, x2: 0, y1: -9, y2: 3, stroke: INK0, "stroke-width": 1.5 }, lg);
    mtxt(7, 1, mode === "matformer" ? "expected $(K - k + 1)/K$" : "expected $p(m_k) = 1/K$", 11, MUTED, {}, lg);
    return P;
  }
  const A = panel(0, "MatFormer-style training", "Gradient reaches every active segment $S_1, \\dots, S_k$", "matformer");
  const B = panel(520, "F³ symmetric learning", "Gradient reaches only the new segment $S_k$", "sym");
  el("line", { x1: 500, x2: 500, y1: 10, y2: 395, stroke: "#e7e3f1" });

  // phase indicator (HTML so it wraps on small screens): ① sample → ② truncate → ③ update
  // KaTeX (vendored) renders $...$ in HTML text; falls back to plain text if unavailable
  const tex = (node) => { if (window.renderMathInElement) window.renderMathInElement(node, { delimiters: [{ left: "$", right: "$", display: false }], throwOnError: false }); };
  const PH = ["① Sample a width $m_k$", "② Truncate (forward pass)", "③ Update (backward pass)"];
  const phaseRow = document.createElement("div");
  phaseRow.className = "m-phases";
  const chips = PH.map((label, i) => {
    const c = document.createElement("span");
    c.className = "m-chip";
    c.textContent = label;
    tex(c);
    phaseRow.appendChild(c);
    if (i < 2) {
      const a = document.createElement("span");
      a.className = "m-arrow";
      a.textContent = "→";
      phaseRow.appendChild(a);
    }
    return c;
  });
  const stepTxt = document.createElement("p");
  stepTxt.className = "m-step";
  stepTxt.style.transition = `opacity .35s ${EASE}`;
  const setPhase = (i) => chips.forEach((c, j) => c.classList.toggle("on", j === i));

  // group everything for <use>, then add stacked per-panel views (shown by CSS on phones)
  const mroot = el("g", { id: "m-root" });
  [...svg.childNodes].forEach((n) => { if (n !== defs && n !== mroot) mroot.appendChild(n); });
  const XL = "http://www.w3.org/1999/xlink";
  const mviews = document.createElement("div");
  mviews.className = "method-stack";
  mviews.setAttribute("aria-hidden", "true");
  [[0, 0, 495, 400], [515, 0, 485, 400]].forEach(([x, y, w, h]) => {
    const v = document.createElementNS(NS, "svg");
    v.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
    const u = document.createElementNS(NS, "use");
    u.setAttribute("href", "#m-root");
    u.setAttributeNS(XL, "xlink:href", "#m-root");
    v.appendChild(u);
    mviews.appendChild(v);
  });
  host.appendChild(mviews);
  host.appendChild(phaseRow);
  host.appendChild(stepTxt);

  // ------------------------------------------------------------------ state
  const expected = (P, j) => (P.mode === "matformer" ? (K - j) / K : 1 / K);
  // start from the expected tallies of 36 steps so the pattern is visible immediately
  const PRE = 36;
  let steps = PRE, k = K - 1;
  A.counts = Array.from({ length: K }, (_, j) => Math.round(PRE * expected(A, j)));
  B.counts = Array.from({ length: K }, (_, j) => Math.round(PRE * expected(B, j)));
  [A, B].forEach((P) => P.ticks.forEach((t, j) => {
    const ex = BX + BW * expected(P, j);
    t.setAttribute("x1", ex); t.setAttribute("x2", ex);
  }));
  function drawBars() {
    [A, B].forEach((P) => P.counts.forEach((c, j) => {
      const f = c / steps;
      P.bars[j].style.transform = `scaleX(${f.toFixed(3)})`;
      P.vals[j].textContent = `${Math.round(100 * f)}%`;
    }));
  }
  function showCut() {
    [A, B].forEach((P) => {
      P.cut.style.transform = `translateY(${cutY(k)}px)`;
      P.ghosts.forEach((gh, j) => setO(gh, j > k ? 1 : 0));
    });
  }
  function showGrad(on) {
    [A, B].forEach((P) => segY.forEach((_, j) => {
      const g = on && (P.mode === "matformer" ? j <= k : j === k);
      const fr = on && P.mode === "sym" && j < k;
      setO(P.glows[j], g ? 0.9 : 0);
      setO(P.grads[j], g ? 1 : 0);
      P.grads[j].style.transform = g ? "translateX(0px)" : "translateX(14px)";
      setO(P.frozen[j], fr ? 0.9 : 0);
      setO(P.locks[j], fr ? 1 : 0);
    }));
  }

  // ------------------------------------------------------------------ timeline (one step ≈ 3.6 s)
  let n = 0;
  const PHASES = [
    [() => {                                   // ① sample
      showGrad(false);
      k = Math.floor(Math.random() * K);
      setPhase(0);
      setO(stepTxt, 0);
      setTimeout(() => {
        stepTxt.textContent = `Step ${++n} · sampled $r = ${NAMES[k]}$, i.e. $m_k = ${cumUnits[k]}$ of $h = 3072$ · ${k === 0 ? "active segment $S_1$" : k === 1 ? "active segments $S_1, S_2$" : `active segments $S_1, \\dots, S_{${k + 1}}$`}`;
        tex(stepTxt);
        setO(stepTxt, 1);
      }, 250);
    }, 900],
    [() => { setPhase(1); showCut(); }, 1100], // ② truncate
    [() => {                                   // ③ update
      setPhase(2); showGrad(true);
      for (let j = 0; j <= k; j++) A.counts[j]++;
      B.counts[k]++;
      steps++;
      setTimeout(drawBars, 350);
    }, 1600],
  ];
  drawBars();
  setPhase(-1);
  let timer = null, running = false, ph = 0;
  const loop = () => { const [fn, d] = PHASES[ph]; fn(); ph = (ph + 1) % PHASES.length; timer = setTimeout(loop, d); };
  const start = () => { if (!running) { running = true; loop(); } };
  const pause = () => { running = false; clearTimeout(timer); };
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([e]) => (e.isIntersecting ? start() : pause()), { threshold: 0.25 }).observe(host);
  } else start();
  // render the method section's prose math too
  tex(document.getElementById("method"));
})();
