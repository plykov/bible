// Offline page: download data sets into the cache the service worker serves from.
import * as data from "../data.js";
import { canInstall, isIos, isStandalone, promptInstall } from "../pwa.js";
import { fill, h, save, store } from "../util.js";

const DATA_CACHE = "ru-data-v1";  // как в ru-версии sw.js
const BASE = new URL("../../", import.meta.url);
const mb = (b) => `${(b / 1e6).toFixed(1)} МБ`;

export async function renderOffline(app) {
  const sets = await data.getJSON("offline.json").catch(() => null);
  const supported = "caches" in window && "serviceWorker" in navigator;
  const storageLine = h("p", { class: "muted" });
  const status = store("offline-sets", {});

  async function refreshStorage() {
    if (!navigator.storage?.estimate) return;
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    const persisted = await navigator.storage.persisted?.();
    fill(storageLine, `Занято на устройстве (всеми приложениями этого сайта): ${mb(usage)} из доступных ${mb(quota)}`,
      persisted ? " · защищено от автоматической очистки" : " · браузер может очистить при нехватке места");
  }

  const actions = [];
  const rows = Object.entries(sets || {}).map(([id, set]) => {
    const bar = h("progress", { max: set.files.length, value: 0, hidden: true });
    const state = h("span", { class: "muted small" }, status[id] ? `загружено ${new Date(status[id]).toLocaleDateString("ru-RU")}` : "");
    const get = h("button", { class: "btn small primary", onclick: () => download(id, set, bar, state, get) }, status[id] ? "Обновить" : "Загрузить");
    const del = h("button", { class: "btn small", onclick: () => remove(id, set, state, get) }, "Удалить");
    actions.push(() => download(id, set, bar, state, get));
    return h("tr", {},
      h("td", {}, h("strong", {}, set.label), h("div", { class: "muted small" }, set.desc)),
      h("td", {}, mb(set.bytes)),
      h("td", {}, get, " ", del, " ", state, bar));
  });

  async function download(id, set, bar, state, btn) {
    if (navigator.storage?.persist) await navigator.storage.persist();
    btn.disabled = true;
    bar.hidden = false;
    bar.value = 0;
    const cache = await caches.open(DATA_CACHE);
    let done = 0, failed = 0;
    const queue = [...set.files];
    const worker = async () => {
      while (queue.length) {
        const f = queue.shift();
        try {
          const res = await fetch(new URL(f, BASE), { cache: "no-cache" });
          if (!res.ok) throw new Error(res.status);
          await cache.put(new URL(f, BASE), res);
        } catch {
          failed++;
        }
        bar.value = ++done;
        state.textContent = `${done} / ${set.files.length} файлов`;
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    btn.disabled = false;
    if (failed) {
      state.textContent = `Не загружено файлов: ${failed}; повторите при подключении`;
    } else {
      status[id] = Date.now();
      save("offline-sets", status);
      state.textContent = `загружено ${new Date().toLocaleDateString("ru-RU")}`;
      btn.textContent = "Обновить";
    }
    bar.hidden = true;
    refreshStorage();
  }

  async function remove(id, set, state, btn) {
    const cache = await caches.open(DATA_CACHE);
    await Promise.all(set.files.map((f) => cache.delete(new URL(f, BASE))));
    delete status[id];
    save("offline-sets", status);
    state.textContent = "удалено";
    btn.textContent = "Загрузить";
    refreshStorage();
  }

  const total = Object.values(sets || {}).reduce((s, x) => s + x.bytes, 0);
  const installBox = isStandalone() ? h("p", {}, "✓ Запущено как установленное приложение.")
    : isIos() ? h("p", {}, "Чтобы установить на iPhone или iPad: откройте эту страницу в Safari, нажмите «Поделиться», затем «На экран „Домой“».")
      : h("p", {}, canInstall()
        ? h("button", { class: "btn primary", onclick: () => promptInstall() }, "Установить")
        : "Чтобы установить, выберите в меню браузера «Установить приложение» или «Добавить на главный экран».");
  fill(app, h("section", { class: "offline-page" },
    h("h1", {}, "Установка и работа без сети"),
    h("h2", {}, "Установка"), installBox,
    h("h2", {}, "Без сети"),
    h("p", {}, "Само приложение после первого запуска работает без сети. Открытые главы, статьи и поиски сохраняются и тихо обновляются. Чтобы всё было под рукой, загрузите нужные наборы:"),
    !supported ? h("p", { class: "note" }, "Этот браузер не поддерживает хранение для работы без сети.") : null,
    sets ? h("table", { class: "lemma-table offline-sets" },
      h("thead", {}, h("tr", {}, h("th", {}, "Данные"), h("th", {}, "Размер"), h("th", {}))),
      h("tbody", {}, rows)) : h("p", {}, "Список наборов не найден (запустите ru/build/build_app.py)."),
    sets ? h("p", {},
      h("button", { class: "btn", onclick: async (e) => {
        e.target.disabled = true;
        for (const run of actions) await run();  // one set at a time
        e.target.disabled = false;
      } }, `Загрузить всё (${mb(total)})`),
      h("span", { class: "muted small" }, " Словари Sefaria работают только при подключении.")) : null,
    storageLine));
  refreshStorage();
}
