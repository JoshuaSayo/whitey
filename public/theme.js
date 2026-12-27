// Runs before the first paint, so Whitey never flashes white in dark mode. src/ui/theme.ts takes over from here.
(() => {
  try {
    const mode = localStorage.getItem("whitey.theme");
    const device = () => (window.WhiteyTheme ? window.WhiteyTheme.deviceDark() : matchMedia("(prefers-color-scheme: dark)").matches);
    if (mode === "dark" || (mode === "device" && device())) document.documentElement.dataset.theme = "dark";
  } catch {
    // Without storage, Whitey starts light.
  }
})();
