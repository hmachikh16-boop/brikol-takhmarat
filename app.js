(() => {
  "use strict";

  const clockEl = document.getElementById("clock");
  const dateEl = document.getElementById("date");
  const greetingEl = document.getElementById("greeting");
  const themeEl = document.getElementById("theme-note");
  const yearEl = document.getElementById("year");

  const timeFmt = new Intl.DateTimeFormat("ar", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  const dateFmt = new Intl.DateTimeFormat("ar", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

  function greetingFor(hour) {
    if (hour >= 5 && hour < 12) return "صباح الخير";
    if (hour >= 12 && hour < 17) return "نهارك سعيد";
    if (hour >= 17 && hour < 22) return "مساء الخير";
    return "ليلة هادئة";
  }

  function renderTheme() {
    const dark = darkQuery.matches;
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    if (themeEl) {
      themeEl.textContent = dark
        ? "الوضع الداكن · حسب إعدادات جهازك"
        : "الوضع الفاتح · حسب إعدادات جهازك";
    }
  }

  function tick() {
    const now = new Date();
    if (clockEl) clockEl.textContent = timeFmt.format(now);
    if (dateEl) dateEl.textContent = dateFmt.format(now);
    if (greetingEl) greetingEl.textContent = greetingFor(now.getHours());
    if (yearEl) yearEl.textContent = String(now.getFullYear());
  }

  renderTheme();
  tick();
  window.setInterval(tick, 1000);

  if (typeof darkQuery.addEventListener === "function") {
    darkQuery.addEventListener("change", renderTheme);
  } else if (typeof darkQuery.addListener === "function") {
    darkQuery.addListener(renderTheme);
  }
})();
