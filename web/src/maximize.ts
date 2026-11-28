// Click a panel title to maximize it; click again or press Escape to restore.
export function setupMaximize(): void {
  document.addEventListener("click", (e) => {
    const title = (e.target as HTMLElement).closest(".panel h2");
    if (!title) return;
    const panel = title.closest(".panel");
    if (!panel) return;
    const opening = !panel.classList.contains("max");
    document.querySelectorAll(".panel.max").forEach((p) => p.classList.remove("max"));
    if (opening) panel.classList.add("max");
    window.dispatchEvent(new Event("resize")); // lets charts redraw at the new size
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      document.querySelectorAll(".panel.max").forEach((p) => p.classList.remove("max"));
      window.dispatchEvent(new Event("resize"));
    }
  });
}
