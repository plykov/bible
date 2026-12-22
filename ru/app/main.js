// Вход в приложение. Если английское приложение уже установлено, его service worker
// (область действия шире, и она включает /ru/) отдаёт на первый заход свою HTML-страницу.
// Тогда здесь регистрируется русский service worker и страница перезагружается: его
// область уже, поэтому дальше браузер выбирает его.
if (document.documentElement.lang === "ru") {
  import("./app.js");
} else {
  document.title = "Библия: подстрочник";
  document.body.textContent = "Загружается русская версия…";
  const fail = () => (document.body.textContent = "Не удалось открыть русскую версию. Обновите страницу с Shift (или Ctrl+F5).");
  if (!("serviceWorker" in navigator) || sessionStorage.getItem("ru:boot")) fail();
  else {
    sessionStorage.setItem("ru:boot", "1");
    navigator.serviceWorker.register(new URL("../sw.js", import.meta.url)).then((reg) => {
      const worker = reg.installing || reg.waiting || reg.active;
      const go = () => worker.state === "activated" && location.reload();
      worker.addEventListener("statechange", go);
      go();
    }).catch(fail);
  }
}
