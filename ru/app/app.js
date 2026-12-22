// Приложение: маршрутизация по #-адресам и главная страница.
import * as data from "./data.js";
import { closePanel } from "./panel.js";
import { fill, h, parseRef, setBooks } from "./util.js";
import { renderAbout } from "./views/about.js";
import { renderDssVariants } from "./views/dss.js";
import { renderOffline } from "./views/offline.js";
import { initPwa } from "./pwa.js";
import { initTextSize } from "./textsize.js";
import { renderReader } from "./views/reader.js";
import { renderSearch } from "./views/search.js";
import { renderWord } from "./views/word.js";

const app = document.getElementById("app");

async function route() {
  sessionStorage.removeItem("ru:boot");
  closePanel();
  const [path, qs] = location.hash.replace(/^#/, "").split("?");
  const params = Object.fromEntries(new URLSearchParams(qs || ""));
  const parts = path.split("/").filter(Boolean);
  try {
    if (parts[0] === "r") {
      const [book, ch, vs] = (parts[1] || "Gen.1").split(".");
      await renderReader(app, { book, ch: Number(ch) || 1, vs: Number(vs) || null, w: Number(params.w) || null, dss: params.dss === "1" });
    } else if (parts[0] === "w") {
      await renderWord(app, { strong: parts[1], en: params.en });
    } else if (parts[0] === "s") {
      await renderSearch(app, { q: params.q, scope: params.expand === "0" ? "direct" : params.scope });
    } else if (parts[0] === "dss") {
      await renderDssVariants(app, { book: parts[1] });
    } else if (parts[0] === "offline") {
      await renderOffline(app);
    } else if (parts[0] === "about") {
      await renderAbout(app);
    } else {
      await renderHome();
    }
  } catch (err) {
    console.error(err);
    if (!navigator.onLine || err instanceof TypeError) {
      // A network failure: this page's data hasn't been saved for offline use.
      document.body.classList.add("is-offline");
      fill(app, h("section", {},
        h("h1", {}, "Пока недоступно без сети"),
        h("p", {}, "Нужные данные ещё не сохранены на устройстве. Всё открытое при подключении сохраняется; чтобы заранее загрузить книги и словари, откройте ",
          h("a", { href: "#/offline" }, "«Без сети»"), "."),
        h("p", {}, h("button", { class: "btn", onclick: () => route() }, "Повторить"))));
      return;
    }
    fill(app, h("section", {}, h("h1", {}, "Что-то пошло не так"), h("p", {}, String(err.message || err))));
  }
}

async function renderHome() {
  const { books } = await data.books();
  const group = (t, title, note) => h("div", { class: "book-group" },
    h("h2", {}, title), h("p", { class: "muted" }, note),
    h("div", { class: "book-grid" }, books.filter((b) => b.t === t).map((b) => h("a", { href: `#/r/${b.id}.1` }, b.name))));
  const examples = ["любовь", "время", "во Христе", "милость и истина", "חסד", "λόγος", "H7225", "Ин 1:1"];
  fill(app, h("section", { class: "home" },
    h("h1", {}, "Библия: еврейский, арамейский и греческий подстрочник"),
    h("p", { class: "lead" }, "Читайте оригинал слово за словом с русскими соответствиями из Синодального перевода, грамматикой, разночтениями и словарями. Введите русское слово, чтобы увидеть все стоящие за ним слова оригинала и все их места."),
    h("p", { class: "examples" }, "Попробуйте: ", examples.map((e) => h("a", { href: `#/s?q=${encodeURIComponent(e)}`, class: "tag" }, e))),
    group("OT", "Ветхий Завет", "Ленинградский кодекс · кетив/кере, Алеппский кодекс, BHS · Септуагинта и свитки Мёртвого моря"),
    h("p", {}, h("a", { href: "#/dss" }, "Разночтения свитков Мёртвого моря: все стихи, где свиток отличается от масоретского текста →")),
    group("NT", "Новый Завет", "NA27/28 с чтениями TR, византийского текста, SBL, Весткотта–Хорта, Трегеллеса и Tyndale House"),
  ));
}

document.getElementById("searchForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = document.getElementById("searchInput").value.trim();
  if (!q) return;
  const ref = parseRef(q);
  location.hash = ref ? `#/r/${ref.book}.${ref.ch}${ref.vs ? "." + ref.vs : ""}` : `#/s?q=${encodeURIComponent(q)}`;
});

(async () => {
  const { books } = await data.books();
  setBooks(books);
  window.addEventListener("hashchange", route);
  route();
  initPwa();
})();

initTextSize();
