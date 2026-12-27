(() => {
  const page = document.documentElement;
  let theme;
  try { theme = localStorage.getItem("whitey.theme"); } catch {}
  if (theme === "day" || theme === "night") page.dataset.skyChoice = "manual";
  else theme = matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "day";
  page.dataset.theme = theme;
})();
