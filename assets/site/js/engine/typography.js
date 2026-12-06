// Typography module: font readiness and length-aware heading sizing.
export function initTypography() {
  const root = document.documentElement;
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => root.classList.add('fonts-loaded'));
  document.querySelectorAll('h1, .card__title').forEach((h) => {
    const n = h.textContent.trim().length;
    if (n > 22) h.classList.add('is-long');
  });
}
