// Text size control ("Aa" in the top bar): overall text and original-language text.
// The saved values are also applied by an inline script in index.html before first
// paint, so pages never flash at the default size.
import { h, save, store } from "./util.js";

const KEY = "text-size";
const LIMITS = { ui: [0.8, 1.6], orig: [0.8, 2.0] };
const STEP = 0.05;
const clamp = (k, v) => Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], Math.round(v / STEP) * STEP));

export function getTextSize() {
  const s = store(KEY, {});
  return { ui: clamp("ui", s.ui ?? 1), orig: clamp("orig", s.orig ?? 1) };
}

export function applyTextSize(size) {
  const root = document.documentElement.style;
  root.setProperty("--ui-scale", size.ui);
  root.setProperty("--orig-scale", size.orig);
}

export function initTextSize() {
  let size = getTextSize();
  applyTextSize(size);
  trackTopbar();

  const outputs = {};
  const ranges = {};
  const set = (k, v) => {
    size = { ...size, [k]: clamp(k, v) };
    applyTextSize(size);
    save(KEY, size);
    ranges[k].value = size[k];
    outputs[k].textContent = `${Math.round(size[k] * 100)}%`;
  };
  const row = (k, label) => {
    ranges[k] = h("input", { type: "range", min: LIMITS[k][0], max: LIMITS[k][1], step: STEP, value: size[k],
      "aria-label": label, oninput: (e) => set(k, Number(e.target.value)) });
    outputs[k] = h("output", {}, `${Math.round(size[k] * 100)}%`);
    return h("div", { class: "ts-row" },
      h("label", {}, label), outputs[k],
      h("div", { class: "ctl" },
        h("button", { class: "btn small", type: "button", "aria-label": `Smaller ${label.toLowerCase()}`, onclick: () => set(k, size[k] - STEP) }, "−"),
        ranges[k],
        h("button", { class: "btn small", type: "button", "aria-label": `Larger ${label.toLowerCase()}`, onclick: () => set(k, size[k] + STEP) }, "+")));
  };

  const pop = h("div", { class: "ts-pop", hidden: true, role: "dialog", "aria-label": "Text size" },
    row("ui", "Text size"),
    row("orig", "Hebrew & Greek size"),
    h("p", { class: "ts-sample" }, h("bdi", {}, h("span", { lang: "he" }, "בְּרֵאשִׁית")), " · ", h("bdi", {}, h("span", { lang: "grc" }, "Ἐν ἀρχῇ"))),
    h("button", { class: "btn small", type: "button", onclick: () => { set("ui", 1); set("orig", 1); } }, "Reset"));
  const btn = h("button", { class: "btn small", type: "button", title: "Text size", "aria-label": "Text size", "aria-expanded": "false",
    onclick: (e) => {
      e.stopPropagation();
      pop.hidden = !pop.hidden;
      btn.setAttribute("aria-expanded", String(!pop.hidden));
    } }, "Aa");
  const wrap = h("div", { class: "textsize" }, btn, pop);
  document.querySelector(".topnav").append(wrap);
  document.addEventListener("click", (e) => {
    if (!pop.hidden && !wrap.contains(e.target)) {
      pop.hidden = true;
      btn.setAttribute("aria-expanded", "false");
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !pop.hidden) {
      pop.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      btn.focus();
    }
  });
}

// The word panel sits below the top bar, whose height grows with the text size.
function trackTopbar() {
  const bar = document.querySelector(".topbar");
  const update = () => document.documentElement.style.setProperty("--topbar-h", `${bar.offsetHeight}px`);
  update();
  if ("ResizeObserver" in window) new ResizeObserver(update).observe(bar);
}
