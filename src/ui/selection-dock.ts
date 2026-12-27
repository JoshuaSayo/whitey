/** Remember the first action, not a pixel offset. Rotation and font changes
 * can move the same action onto a different page. */
export function dockPosition(bar: HTMLElement) {
  const row = bar.querySelector<HTMLElement>(".dock-scroll");
  if (!row?.clientWidth) return 0;
  const group = row.children[Math.round(row.scrollLeft / row.clientWidth)];
  const first = group?.querySelector("button");
  return first ? [...row.querySelectorAll("button")].indexOf(first) : 0;
}

/** Fit whole controls, including the text size stepper, on native swipe pages.
 * Read all the natural widths together before moving controls between groups. */
export function selectionDock(
  bar: HTMLElement, next: HTMLButtonElement, done: HTMLButtonElement,
  position = 0,
): void {
  const row = document.createElement("div");
  row.className = "dock-scroll";
  const group = () => {
    const div = document.createElement("div");
    div.className = "dock-set";
    row.append(div);
    return div;
  };
  const first = group();
  first.append(...bar.childNodes);
  next.hidden = true;
  bar.append(row, next, done);
  if (row.scrollWidth > row.clientWidth) {
    next.hidden = false;
    const width = row.getBoundingClientRect().width;
    const gap = parseFloat(getComputedStyle(first).columnGap);
    const sizes = Array.from(first.children, el => [el, el.getBoundingClientRect().width] as const);
    let current = first;
    let used = 0;
    for (const [el, size] of sizes) {
      if (!size) continue;
      if (used && used + size > width) {
        current = group();
        used = 0;
      }
      if (current !== first) current.append(el);
      used += size + gap;
    }
    next.hidden = row.childElementCount < 2;
  }
  const index = () => Math.round(row.scrollLeft / row.clientWidth);
  const last = () => index() >= row.childElementCount - 1;
  const update = () => {
    const label = last() ? "First selection tools" : "More selection tools";
    if (next.dataset.tip === label) return;
    next.setAttribute("aria-label", label);
    next.dataset.tip = label;
    next.style.transform = last() ? "rotate(180deg)" : "";
  };
  next.onclick = () => {
    row.scrollTo({
      left: last() ? 0 : row.clientWidth * (index() + 1),
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
    // An instant page change is visible before the browser sends scroll.
    update();
  };
  // Some WebViews stop between snap points after a fling and never send
  // scrollend. Give native momentum priority, then finish only an idle swipe.
  let settling: number | undefined;
  function settle() {
    window.clearTimeout(settling);
    settling = window.setTimeout(() => {
      settling = undefined;
      if (!row.isConnected || !row.clientWidth) return;
      const left = index() * row.clientWidth;
      if (Math.abs(left - row.scrollLeft) > 1) row.scrollTo({ left, behavior: "instant" });
    }, 140);
  }
  row.addEventListener("touchstart", () => {
    window.clearTimeout(settling);
    settling = undefined;
  }, { passive: true });
  row.addEventListener("touchend", e => {
    if (e.touches.length === 0) settle();
  }, { passive: true });
  row.onscroll = () => {
    update();
    if (settling !== undefined) settle();
  };
  function reveal(el: Element) {
    const set = el.closest<HTMLElement>(".dock-set");
    if (set) row.scrollLeft = set.offsetLeft;
  }
  row.addEventListener("focusin", e => reveal(e.target as Element));
  if (position) {
    const anchor = row.querySelectorAll("button")[position];
    if (anchor) reveal(anchor);
  }
  update();
}
