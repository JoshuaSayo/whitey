// Send an idea without leaving the page. The plain form works if this file doesn't load.
(() => {
  const form = document.querySelector("#idea-form");
  const status = form.querySelector("[role=status]");
  const fallback = form.querySelector(".idea-fallback");
  const send = form.querySelector("button");
  const thanks = document.querySelector("#idea-thanks");

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (send.disabled) return;
    send.disabled = true;
    fallback.hidden = true;
    status.textContent = "Sending…";
    let problem = "Your idea didn’t send. Check your connection and try again.";
    let broken = true;
    try {
      const response = await fetch(form.action, {
        method: "POST",
        headers: { Accept: "application/json" },
        body: new URLSearchParams(new FormData(form)),
      });
      const result = await response.json();
      if (result.ok) {
        form.reset();
        status.textContent = "";
        form.hidden = true;
        thanks.hidden = false;
        thanks.focus();
        return;
      }
      problem = result.message;
      broken = response.status >= 500;
    } catch {
      // What they wrote stays in the form.
    } finally {
      send.disabled = false;
    }
    status.textContent = problem;
    fallback.hidden = !broken;
  });

  thanks.querySelector("button").addEventListener("click", () => {
    thanks.hidden = true;
    form.hidden = false;
    form.elements.idea.focus();
  });
})();
