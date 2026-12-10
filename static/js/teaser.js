/* Fully animated version of the F3 paper teaser (3DV_Teaser.pdf), drawn as SVG in the PDF's own
   coordinate space (1509 x 619 pt). A fixed timeline builds the figure panel by panel, sweeps the
   capacity, holds, fades out and loops. No user interaction.
   Capacity c in [0, 1] maps to the MLP width ratio r = 2^(-5 (1 - c)), i.e. 1/32 ... 1. */
(() => {
  "use strict";
  const host = document.getElementById("teaser");
  if (!host) return;
  const NS = "http://www.w3.org/2000/svg";
  const M = "static/media/teaser/";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const C = {
    ink: "#1c1b22", sub: "#4f4d63", red: "#d93025", darkred: "#b3261e", blue: "#1f5bd8",
    purple: "#5b3fa8", line: "#9a96a8", f3: "#1f5bd8", retr: "#e8590c", pre: "#6b7a8f",
  };
  // NoPoSplat on RealEstate10K (NoPoSplat/plot_quality_vs_latency.py; same data as the paper teaser)
  const F3 = [[1 / 32, 19.057], [3 / 64, 19.948], [1 / 16, 20.766], [3 / 32, 21.067], [1 / 8, 21.495],
    [3 / 16, 21.588], [1 / 4, 21.950], [3 / 8, 21.990], [1 / 2, 22.257], [1, 22.012]];
  const RETR = [[1 / 32, 17.664], [1 / 16, 18.113], [1 / 8, 19.751], [1 / 4, 20.979], [1 / 2, 22.132], [1, 23.186]];
  const PRE = [[1 / 32, 10.550], [1 / 16, 10.782], [1 / 8, 11.263], [1 / 4, 12.338], [1 / 2, 13.613]];

  // ------------------------------------------------------------------ timeline (seconds)
  const LOOP = 22;
  const T = {
    left: 0.2, rowA: 0.6, rowStep: 0.85, dots: 3.2, note: 3.5,
    center: 4.1, inputs: 4.4, inArrow: 5.0, slices: 5.3, f3: 6.2, single: 6.4,
    track: 6.7, thumb: 7.1, trunc: 7.4, fullBar: 7.5, ftArrow: 8.2, truncBar: 8.4, cutStart: 8.7, cutEnd: 9.9, caption: 9.6,
    right: 10.1, axes: 10.2, line: 10.4, points: 11.3, legend: 11.6, tiles: 11.7, edge: 12.3, cloud: 12.7, marker: 12.9,
    fadeOut: 21.1,
  };
  const CUT = 0.55; // capacity shown after the "cut" (as in the paper figure)
  // capacity schedule: [time, value] keyframes, eased between them
  const CK = [[0, 1], [T.cutStart, 1], [T.cutEnd, CUT], [13.2, CUT], [14.6, 0], [15.2, 0], [18.2, 1], [18.8, 1],
    [19.8, CUT], [LOOP, CUT]];

  const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)));
  const prog = (t, s, d) => ease((t - s) / d);
  const capAt = (t) => {
    for (let i = 1; i < CK.length; i++) {
      if (t <= CK[i][0]) {
        const [t0, v0] = CK[i - 1], [t1, v1] = CK[i];
        return v0 + (v1 - v0) * ease((t - t0) / (t1 - t0 || 1));
      }
    }
    return CK[CK.length - 1][1];
  };

  // ------------------------------------------------------------------ svg helpers
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 1509 619");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Animated F3 overview. Existing feed-forward models must be retrained for every compute budget. " +
    "F3 trains a single model whose latents are ordered coarse to fine, so capacity is set at inference by truncation. " +
    "On NoPoSplat, reconstruction quality changes smoothly with capacity, from edge to cloud devices.");
  host.appendChild(svg);
  const el = (tag, a = {}, parent = svg, text) => {
    const e = document.createElementNS(NS, tag);
    for (const k in a) e.setAttribute(k, a[k]);
    if (text != null) e.textContent = text;
    parent.appendChild(e);
    return e;
  };
  const txt = (x, y, s, size, fill, opt = {}, parent) =>
    el("text", { x, y, "font-size": size, fill, "text-anchor": opt.anchor || "middle", "font-weight": opt.weight || 500,
      ...(opt.attrs || {}) }, parent, s);
  const img = (href, x, y, w, h, parent, a = {}) =>
    el("image", { href: M + href, x, y, width: w, height: h, preserveAspectRatio: "xMidYMid slice", ...a }, parent);

  const defs = el("defs");
  const grad = (id, stops) => {
    const g = el("linearGradient", { id, x1: 0, y1: 0, x2: 1, y2: 0 }, defs);
    stops.forEach(([o, c]) => el("stop", { offset: o, "stop-color": c }, g));
  };
  grad("g-redarrow", [[0, "#f6b4b4"], [1, "#e85a5a"]]);
  grad("g-purparrow", [[0, "#c9bdea"], [1, "#4b2a96"]]);
  grad("g-bluearrow", [[0, "#a9c2f5"], [1, "#1f5bd8"]]);
  grad("g-slider", [[0, "#3b1f7d"], [0.55, "#a596d6"], [1, "#ffffff"]]);
  const clip = (id, w, h, r) => { const c = el("clipPath", { id }, defs); el("rect", { x: 0, y: 0, width: w, height: h, rx: r }, c); };
  const shadow = el("filter", { id: "f-shadow", x: "-20%", y: "-20%", width: "140%", height: "140%" }, defs);
  el("feDropShadow", { dx: 0, dy: 2, stdDeviation: 3, "flood-color": "#2e1a6b", "flood-opacity": 0.18 }, shadow);

  const root = el("g", { id: "t-root" });
  // tracks: animated groups. kind: fade | up | left | growX | pop | draw
  const tracks = [];
  const G = (s, d, kind = "fade", o = {}) => {
    const g = el("g", { opacity: 0 }, o.parent || root);
    tracks.push({ g, s, d, kind, ...o });
    return g;
  };
  const arrowPath = (x1, x2, y, h, fill, parent) => {
    const head = h * 1.1;
    el("path", { d: `M${x1},${y - h / 4} L${x2 - head},${y - h / 4} L${x2 - head},${y - h / 2} L${x2},${y} ` +
      `L${x2 - head},${y + h / 2} L${x2 - head},${y + h / 4} L${x1},${y + h / 4} Z`, fill }, parent);
  };
  const arrow = (s, x1, x2, y, h, fill) => arrowPath(x1, x2, y, h, fill, G(s, 0.45, "growX", { ox: x1, oy: y }));

  // ------------------------------------------------------------------ dividers
  [387, 1097].forEach((x, k) => el("line", { x1: x, x2: x, y1: 78, y2: 610, stroke: C.line, "stroke-dasharray": "4 5",
    "stroke-width": 1.2 }, G(k ? T.right - 0.2 : T.center - 0.2, 0.5)));

  // ------------------------------------------------------------------ LEFT
  let g = G(T.left, 0.5, "up");
  txt(183, 50, "Existing Models: Fixed Capacity", 21, C.red, {}, g);
  g = G(T.left + 0.25, 0.5, "up");
  txt(186, 99, "Different Model Sizes", 16.5, C.ink, {}, g);
  txt(186, 121, "Retrain for every computational resource", 16.5, C.red, { weight: 700 }, g);
  const stack = (x, y, w, n, col, side, parent) => {
    for (let i = n - 1; i >= 0; i--) {
      const yy = y + i * 14;
      el("path", { d: `M${x + w},${yy} l7,-5 l0,14 l-7,5 Z`, fill: side, stroke: "#fff", "stroke-width": 0.8 }, parent);
      el("rect", { x, y: yy, width: w, height: 14, fill: col, stroke: "#fff", "stroke-width": 0.8 }, parent);
      if (i === 0) el("path", { d: `M${x},${yy} l7,-5 l${w},0 l-7,5 Z`, fill: side, stroke: "#fff", "stroke-width": 0.8 }, parent);
    }
  };
  const spins = [];
  [["Model A", 197, 48, "#e3ddf3", "#cfc6ea"], ["Model B", 308, 80, "#a898d6", "#9384c9"],
    ["Model C", 415, 110, "#6a4cb3", "#563b9c"]].forEach(([name, y, w, col, side], k) => {
    const s = T.rowA + k * T.rowStep;
    txt(50, y + 5, name, 15.5, C.ink, {}, G(s, 0.4, "left"));
    stack(99, y - 27, w, 4, col, side, G(s, 0.5, "left"));
    arrow(s + 0.25, 228, 278, y, 22, "url(#g-redarrow)");
    const rg = G(s + 0.5, 0.35, "pop", { ox: 317, oy: y - 1 });
    spins.push({ node: img("retrain.png", 287, y - 31, 60, 60, rg), s: s + 0.5, cx: 317, cy: y - 1 });
    txt(318, y + 33, "Retrain", 12, C.ink, {}, rg);
    img("cross.png", 327, y - 1, 24, 24, G(s + 1.0, 0.3, "pop", { ox: 339, oy: y + 11 }));
  });
  [492, 514, 536].forEach((y, k) => el("circle", { cx: 179, cy: y, r: 4, fill: C.ink }, G(T.dots + k * 0.12, 0.3, "pop", { ox: 179, oy: y })));
  g = G(T.note, 0.5, "up");
  img("cross_circle.png", 6, 566, 34, 34, g);
  txt(50, 576, "K compute settings ⇒ K runs ⇒ K checkpoints", 13.5, C.darkred, { anchor: "start" }, g);
  txt(50, 593, "Inefficient & Inflexible", 13.5, C.darkred, { anchor: "start" }, g);

  // ------------------------------------------------------------------ CENTER
  g = G(T.center, 0.6, "up");
  txt(742, 38, "", 29, C.purple, { weight: 700 }, g).innerHTML = 'F<tspan baseline-shift="super" font-size="18">3</tspan>: Train Once, Adapt at Inference';
  txt(558, 148, "Input Views", 15, C.ink, {}, G(T.inputs, 0.4));
  clip("c-in", 104, 104, 9);
  [[516, 164], [509, 158], [502, 152]].forEach(([x, y], k) => {
    const cg = G(T.inputs + k * 0.15, 0.45, "up");
    const card = el("g", { transform: `translate(${x},${y})`, filter: "url(#f-shadow)" }, cg);
    el("rect", { x: -2, y: -2, width: 108, height: 108, rx: 10, fill: "#fff" }, card);
    img(`input_${2 - k}.jpg`, 0, 0, 104, 104, card, { "clip-path": "url(#c-in)" });
  });
  arrow(T.inArrow, 623, 676, 213, 26, "url(#g-purparrow)");

  const BX0 = 703, BX1 = 945, BY0 = 140, BY1 = 278, DX = 20, DY = -20;
  [[BX0, 753, "#dcd5f0", "#cdc4ea"], [753, 820, "#a897d8", "#9886cf"], [820, BX1, "#6f50b8", "#5d42a3"]].forEach(([a, b, f, t], k) => {
    const sg = G(T.slices + k * 0.28, 0.35, "growX", { ox: a, oy: BY1 });
    el("path", { d: `M${a},${BY0} l${DX},${DY} L${b + DX},${BY0 + DY} L${b},${BY0} Z`, fill: t, stroke: "#fff", "stroke-width": 1 }, sg);
    el("rect", { x: a, y: BY0, width: b - a, height: BY1 - BY0, fill: f }, sg);
    if (k === 2) el("path", { d: `M${BX1},${BY0} l${DX},${DY} l0,${BY1 - BY0} l${-DX},${-DY} Z`, fill: "#4e3591" }, sg);
  });
  g = G(T.f3 - 0.1, 0.4);
  for (let i = 1; i < 5; i++) {
    const y = BY0 + (i * (BY1 - BY0)) / 5;
    el("line", { x1: BX0, x2: BX1, y1: y, y2: y, stroke: "#fff", "stroke-opacity": 0.55, "stroke-width": 1.2 }, g);
    el("line", { x1: BX1, x2: BX1 + DX, y1: y, y2: y + DY, stroke: "#fff", "stroke-opacity": 0.35, "stroke-width": 1 }, g);
  }
  [[753, "A"], [820, "B"], [BX1, "C"]].forEach(([x, l]) => {
    el("line", { x1: x, x2: x + DX, y1: BY0, y2: BY0 + DY, stroke: "#2e1a6b", "stroke-dasharray": "3 3", "stroke-width": 1.2 }, g);
    if (x < BX1) el("line", { x1: x, x2: x, y1: BY0, y2: BY1, stroke: "#2e1a6b", "stroke-dasharray": "3 3", "stroke-width": 1.2 }, g);
    txt(x + DX + 2, BY0 + DY - 8, l, 15, C.ink, {}, g);
  });
  txt(805, 238, "", 74, "#fff", { weight: 800 }, G(T.f3, 0.45, "pop", { ox: 815, oy: 210 })).innerHTML =
    'F<tspan baseline-shift="super" font-size="42">3</tspan>';
  const blockGhost = el("path", { fill: "#fff", "fill-opacity": 0.74, stroke: "#8a85a0", "stroke-width": 1.2,
    "stroke-dasharray": "4 3", "stroke-linejoin": "round" }, root);
  // exposed cross-section where the block is cut (shaded like the slice being cut)
  const blockCut = el("path", { stroke: "#2e1a6b", "stroke-width": 1.6, "stroke-linejoin": "round", opacity: 0 }, root);
  txt(803, 310, "Single Trained Model", 19, C.ink, {}, G(T.single, 0.4, "up"));

  const SX0 = 507, SX1 = 987, SY = 339;
  el("rect", { x: SX0, y: SY - 8, width: SX1 - SX0, height: 16, rx: 8, fill: "url(#g-slider)", stroke: "#2e1a6b", "stroke-width": 1 },
    G(T.track, 0.5, "growX", { ox: SX0, oy: SY }));
  g = G(T.thumb, 0.4, "up");
  [[533, "Minimum", "Capacity"], [948, "Maximum", "Capacity"]].forEach(([x, a, b]) => {
    el("line", { x1: x, x2: x, y1: SY + 10, y2: SY + 26, stroke: C.ink, "stroke-dasharray": "2 2" }, g);
    txt(x, SY + 44, a, 14.5, C.purple, { weight: 600 }, g);
    txt(x, SY + 62, b, 14.5, C.purple, { weight: 600 }, g);
  });
  const thumbWrap = G(T.thumb, 0.3);
  const thumb = el("g", {}, thumbWrap);
  el("circle", { r: 12, fill: "#fff", stroke: "#2e1a6b", "stroke-width": 1.5 }, thumb);
  el("circle", { r: 8, fill: "#8f7bcf" }, thumb);

  g = G(T.trunc, 0.5);
  el("line", { x1: 413, x2: 588, y1: 437, y2: 437, stroke: C.line }, g);
  el("line", { x1: 900, x2: 1076, y1: 437, y2: 437, stroke: C.line }, g);
  txt(745, 443, "Coarse-to-Fine Latent Truncation", 17.5, C.ink, {}, g);
  const NSEG = 10, SW = 257 / NSEG;
  const segCol = (i) => {
    const a = [75, 42, 150], b = [236, 232, 247], t = i / (NSEG - 1);
    return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * t))})`;
  };
  const seg = (x0, i, parent) => {
    el("path", { d: `M${x0 + i * SW},490 l6,-6 l${SW},0 l-6,6 Z`, fill: segCol(i), "fill-opacity": 0.8 }, parent);
    el("rect", { x: x0 + i * SW, y: 490, width: SW, height: 40, fill: segCol(i), stroke: "#fff", "stroke-width": 0.8 }, parent);
  };
  const capEnd = (x0, parent) => el("path", { d: `M${x0 + 257},490 l6,-6 l0,40 l-6,6 Z`, fill: "#c9c3d9" }, parent);
  txt(523, 476, "Full (Max Capacity)", 15, C.ink, {}, G(T.fullBar, 0.4));
  for (let i = 0; i < NSEG; i++) seg(426, i, G(T.fullBar + 0.1 + i * 0.06, 0.25, "left"));
  capEnd(426, G(T.fullBar + 0.7, 0.2));
  g = G(T.fullBar + 0.6, 0.4);
  txt(447, 553, "Coarse", 14.5, C.ink, {}, g);
  txt(672, 553, "Fine", 14.5, C.ink, {}, g);
  arrow(T.ftArrow, 723, 777, 511, 24, "url(#g-purparrow)");
  txt(935, 476, "Truncated", 15, C.ink, {}, G(T.truncBar, 0.4));
  g = G(T.truncBar, 0.45, "left");
  for (let i = 0; i < NSEG; i++) seg(802, i, g);
  capEnd(802, g);
  const ghosts = [];
  for (let i = 0; i < NSEG; i++) ghosts.push(el("rect", { x: 802 + i * SW + 1, y: 491, width: SW - 2, height: 38, fill: "#fff",
    "fill-opacity": 0.78, stroke: "#7d7890", "stroke-dasharray": "3 2", "stroke-width": 1, opacity: 0 }, root));
  const scissorsWrap = G(T.cutStart - 0.2, 0.3);
  const scissors = img("scissors.png", 0, 538, 26, 22, scissorsWrap);
  txt(742, 593, "Adapt capacity instantly at inference-time via simple truncation", 15.5, C.ink, {}, G(T.caption, 0.5, "up"));

  // ------------------------------------------------------------------ RIGHT
  txt(1300, 56, "Flexible Inference", 21, C.blue, {}, G(T.right, 0.5, "up"));
  const PX0 = 1150, PX1 = 1445, PY0 = 92, PY1 = 290, Y0 = 9.5, Y1 = 24.5;
  const cx = (r) => PX0 + ((Math.log2(r) + 5) / 5) * (PX1 - PX0);
  const cy = (v) => PY1 - ((v - Y0) / (Y1 - Y0)) * (PY1 - PY0);
  g = G(T.axes, 0.5);
  [12, 16, 20, 24].forEach((v) => {
    el("line", { x1: PX0 - 6, x2: PX1 + 8, y1: cy(v), y2: cy(v), stroke: "#e7e3f1" }, g);
    txt(PX0 - 12, cy(v) + 4, String(v), 11.5, C.sub, { anchor: "end" }, g);
  });
  el("line", { x1: PX0 - 6, x2: PX1 + 8, y1: PY1, y2: PY1, stroke: "#9a96a8" }, g);
  txt(1112, (PY0 + PY1) / 2, "Reconstruction Quality (PSNR)", 12, C.ink, { attrs: { transform: `rotate(-90 1112 ${(PY0 + PY1) / 2})` } }, g);
  txt(PX0 + 22, PY1 + 37, "Low Capacity", 11.5, C.ink, {}, g);
  txt(PX1 - 4, PY1 + 37, "High Capacity", 11.5, C.ink, {}, g);
  txt((PX0 + PX1) / 2, PY1 + 37, "Model Capacity", 12, C.ink, { weight: 600 }, g);
  const lineG = G(T.line, 1.0, "draw");
  lineG.drawNode = el("polyline", { points: F3.map(([r, v]) => `${cx(r)},${cy(v)}`).join(" "), fill: "none", stroke: C.f3,
    "stroke-width": 3, "stroke-linejoin": "round", pathLength: 1, "stroke-dasharray": 1, "stroke-dashoffset": 1 }, lineG);
  F3.forEach(([r, v], k) => el("circle", { cx: cx(r), cy: cy(v), r: 3.6, fill: C.f3, stroke: "#fff", "stroke-width": 1.2 },
    G(T.line + 0.1 * k, 0.25, "pop", { ox: cx(r), oy: cy(v) })));
  [[1 / 32, "1/32"], [1 / 16, "1/16"], [1 / 8, "1/8"], [1 / 4, "1/4"], [1 / 2, "1/2"], [1, "1/1"]].forEach(([r, l], k) => {
    const v = F3.find((p) => p[0] === r)[1], x = cx(r);
    const above = RETR.some(([rr, vv]) => rr === r && vv > v && cy(v) - cy(vv) < 30);
    const y = above ? cy(v) + 22 : cy(v) - 16;
    const bg = G(T.points + k * 0.06, 0.3, "pop", { ox: x, oy: y });
    el("rect", { x: x - 13, y: y - 9, width: 26, height: 13, rx: 2, fill: "#eef3ff", stroke: "#a9c2f5", "stroke-width": 0.8 }, bg);
    txt(x, y + 1, l, 8.5, C.f3, { weight: 600 }, bg);
  });
  g = G(T.points + 0.2, 0.4);
  RETR.forEach(([r, v]) => el("rect", { x: cx(r) - 4.5, y: cy(v) - 4.5, width: 9, height: 9, fill: C.retr, transform: `rotate(45 ${cx(r)} ${cy(v)})` }, g));
  PRE.forEach(([r, v]) => el("path", { d: `M${cx(r) - 4.5},${cy(v) - 3.5} h9 l-4.5,8 Z`, fill: C.pre }, g));
  const LX = 1158, LY = 80;
  g = G(T.legend, 0.4);
  el("line", { x1: LX, x2: LX + 16, y1: LY - 4, y2: LY - 4, stroke: C.f3, "stroke-width": 3 }, g);
  txt(LX + 21, LY, "", 10.5, C.ink, { anchor: "start", weight: 700 }, g).innerHTML = 'F<tspan baseline-shift="super" font-size="7">3</tspan> (Ours)';
  el("rect", { x: LX + 100, y: LY - 8, width: 7, height: 7, fill: C.retr, transform: `rotate(45 ${LX + 103.5} ${LY - 4.5})` }, g);
  txt(LX + 113, LY, "Retrained", 10.5, C.ink, { anchor: "start" }, g);
  el("path", { d: `M${LX + 190},${LY - 8} h8 l-4,7 Z`, fill: C.pre }, g);
  txt(LX + 203, LY, "Pretrained", 10.5, C.ink, { anchor: "start" }, g);
  const markWrap = G(T.marker, 0.4);
  const markLineWrap = G(T.marker, 0.4);
  root.insertBefore(markLineWrap, lineG);
  const markLine = el("line", { y1: PY0 - 4, y2: PY1 + 4, stroke: C.purple, "stroke-dasharray": "3 3", "stroke-width": 1.2 }, markLineWrap);
  const markDot = el("circle", { r: 7, fill: C.purple, stroke: "#fff", "stroke-width": 2.5 }, markWrap);
  const markBox = el("rect", { width: 116, height: 20, rx: 10, fill: C.purple }, markWrap);
  const markTxt = txt(0, 0, "", 11.5, "#fff", { weight: 700 }, markWrap);

  clip("c-tile", 124, 128, 12);
  const tiles = [["render_low.jpg", "Low Capacity", 1115], ["render_mid.jpg", "Medium Capacity", 1245], ["render_high.jpg", "High Capacity", 1376]]
    .map(([f, l, x], k) => {
      const wrap = G(T.tiles + k * 0.15, 0.45, "up");
      const inner = el("g", { transform: `translate(${x},344)` }, wrap);
      img(f, 0, 0, 124, 128, inner, { "clip-path": "url(#c-tile)" });
      const ring = el("rect", { x: -3, y: -3, width: 130, height: 134, rx: 14, fill: "none", stroke: C.purple, "stroke-width": 3.5, opacity: 0 }, inner);
      const pill = el("rect", { x: 10, y: 140, width: 104, height: 21, rx: 3, fill: "#5b3fa8" }, inner);
      txt(62, 155, l, 11.5, "#fff", { weight: 500 }, inner);
      return { inner, ring, pill };
    });
  const edgeWrap = G(T.edge, 0.4, "up");
  const edgeImg = img("edge.png", 1186, 520, 60, 60, edgeWrap);
  txt(1216, 595, "Edge", 15, C.ink, {}, edgeWrap);
  arrow(T.edge + 0.25, 1284, 1342, 549, 18, "url(#g-bluearrow)");
  const cloudWrap = G(T.cloud, 0.4, "up");
  const cloudImg = img("cloud.png", 1366, 520, 62, 62, cloudWrap);
  txt(1397, 595, "Cloud", 15, C.ink, {}, cloudWrap);

  // ------------------------------------------------------------------ frame update
  const ratio = (c) => 2 ** (-5 * (1 - c));
  const frac = (r) => {
    const lg = Math.log2(r), k = Math.round(lg);
    return Math.abs(lg - k) < 0.04 ? (k === 0 ? "1" : `1/${2 ** -k}`) : r.toFixed(2);
  };
  const psnrAt = (r) => {
    const x = Math.log2(r);
    for (let i = 1; i < F3.length; i++) {
      const a = Math.log2(F3[i - 1][0]), b = Math.log2(F3[i][0]);
      if (x <= b + 1e-9) return F3[i - 1][1] + ((x - a) / (b - a)) * (F3[i][1] - F3[i - 1][1]);
    }
    return F3[F3.length - 1][1];
  };

  function render(t) {
    // build-up tracks
    for (const k of tracks) {
      const p = prog(t, k.s, k.d);
      const o = k.ox ?? 0, q = k.oy ?? 0;
      switch (k.kind) {
        case "fade": k.g.setAttribute("opacity", p); break;
        case "up": k.g.setAttribute("opacity", p); k.g.setAttribute("transform", `translate(0 ${(1 - p) * 14})`); break;
        case "left": k.g.setAttribute("opacity", p); k.g.setAttribute("transform", `translate(${(p - 1) * 24} 0)`); break;
        case "growX":
          k.g.setAttribute("opacity", p > 0 ? 1 : 0);
          k.g.setAttribute("transform", `translate(${o} ${q}) scale(${Math.max(p, 0.001)} 1) translate(${-o} ${-q})`); break;
        case "pop":
          k.g.setAttribute("opacity", p);
          k.g.setAttribute("transform", `translate(${o} ${q}) scale(${0.6 + 0.4 * p}) translate(${-o} ${-q})`); break;
        case "draw":
          k.g.setAttribute("opacity", p > 0 ? 1 : 0);
          k.g.drawNode.setAttribute("stroke-dashoffset", 1 - p); break;
      }
    }
    // retrain icons: one full turn as each appears, and again every few seconds
    for (const s of spins) {
      const local = t - s.s;
      const turn = local < 0 ? 0 : ease(local / 0.9) + Math.floor(Math.max(0, local - 0.9) / 5) +
        ease(((Math.max(0, local - 0.9)) % 5 - 4.1) / 0.9);
      s.node.setAttribute("transform", `rotate(${360 * turn} ${s.cx} ${s.cy})`);
    }
    // capacity-driven parts
    const c = capAt(t), r = ratio(c);
    thumb.setAttribute("transform", `translate(${SX0 + c * (SX1 - SX0)},${SY})`);
    const built = t > T.f3;
    const xc = BX0 + Math.max(0.06, c) * (BX1 - BX0);
    const cutOn = built && c < 0.999;
    blockGhost.setAttribute("d", cutOn ?
      `M${xc},${BY0} L${BX1},${BY0} L${BX1},${BY1} L${xc},${BY1} Z M${xc},${BY0} l${DX},${DY} L${BX1 + DX},${BY0 + DY} L${BX1},${BY0} Z ` +
      `M${BX1},${BY0} l${DX},${DY} l0,${BY1 - BY0} l${-DX},${-DY} Z` : "");
    blockCut.setAttribute("d", `M${xc},${BY0} L${xc + DX},${BY0 + DY} L${xc + DX},${BY1 + DY} L${xc},${BY1} Z`);
    blockCut.setAttribute("fill", xc < 753 ? "#b9ade2" : xc < 820 ? "#8470c4" : "#4a3289");
    blockCut.setAttribute("opacity", cutOn ? 1 : 0);
    const k = Math.max(1, Math.round(c * NSEG));
    const barOn = t > T.truncBar + 0.3;
    ghosts.forEach((gh, i) => gh.setAttribute("opacity", barOn && i >= k ? 1 : 0));
    scissors.setAttribute("x", 802 + k * SW - 13);
    scissors.setAttribute("opacity", k === NSEG ? 0 : 1);
    const v = psnrAt(r), mx = cx(r), my = cy(v);
    markLine.setAttribute("x1", mx); markLine.setAttribute("x2", mx);
    markDot.setAttribute("cx", mx); markDot.setAttribute("cy", my);
    const bx = Math.min(Math.max(mx - 58, PX0 - 40), PX1 - 84), by = PY1 + 4;
    markBox.setAttribute("x", bx); markBox.setAttribute("y", by);
    markTxt.setAttribute("x", bx + 58); markTxt.setAttribute("y", by + 14);
    markTxt.textContent = `r = ${frac(r)} · ${v.toFixed(1)} dB`;
    const linked = t > T.marker;
    const active = c < 1 / 3 ? 0 : c < 2 / 3 ? 1 : 2;
    tiles.forEach((tl, i) => {
      const on = !linked || i === active;
      tl.inner.setAttribute("opacity", on ? 1 : 0.45);
      tl.ring.setAttribute("opacity", linked && i === active ? 1 : 0);
      tl.pill.setAttribute("fill", on ? "#5b3fa8" : "#8f84b5");
    });
    edgeImg.setAttribute("opacity", linked ? (1 - 0.65 * c).toFixed(3) : 1);
    cloudImg.setAttribute("opacity", linked ? (0.35 + 0.65 * c).toFixed(3) : 1);
    // loop fade-out
    root.setAttribute("opacity", 1 - prog(t, T.fadeOut, LOOP - T.fadeOut - 0.1));
  }

  // ------------------------------------------------------------------ run
  // ?teaser_t=12.5 freezes the timeline at a given time (stills / exports)
  // The teaser always plays (site owner's choice), even when the OS asks for reduced motion.
  // ------------------------------------------------------------------ small screens
  // Stacked, zoomed panel views of the same animated figure (SVG <use> of #t-root), shown by CSS on
  // tablets / phones instead of the full-width figure, whose text would be too small there.
  const XL = "http://www.w3.org/1999/xlink";
  const views = document.createElement("div");
  views.className = "teaser-stack";
  views.setAttribute("aria-hidden", "true");
  [["v-left", 0, 0, 385, 619], ["v-center", 390, 0, 708, 619], ["v-center-top", 478, 0, 534, 420],
    ["v-center-bottom", 400, 412, 690, 207], ["v-right", 1100, 0, 409, 619]].forEach(([cls, x, y, w, h]) => {
    const v = document.createElementNS(NS, "svg");
    v.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
    v.setAttribute("class", cls);
    v.style.maxWidth = `${Math.round(w * 1.15)}px`;
    const u = document.createElementNS(NS, "use");
    u.setAttribute("href", "#t-root");
    u.setAttributeNS(XL, "xlink:href", "#t-root");
    v.appendChild(u);
    views.appendChild(v);
  });
  host.appendChild(views);

  const frozen = new URLSearchParams(location.search).get("teaser_t");
  if (frozen != null) { render(+frozen); return; }
  let start = null, raf = null, pausedAt = 0;
  const frame = (now) => {
    if (start === null) start = now - pausedAt * 1000;
    render(((now - start) / 1000) % LOOP);
    raf = requestAnimationFrame(frame);
  };
  render(0);
  raf = requestAnimationFrame(frame);
  // pause while scrolled out of view, resume where it left off
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !raf) { start = null; raf = requestAnimationFrame(frame); }
      else if (!e.isIntersecting && raf) {
        cancelAnimationFrame(raf); raf = null;
        pausedAt = start === null ? pausedAt : ((performance.now() - start) / 1000) % LOOP;
      }
    }).observe(host);
  }
})();
