function drinkSurface(cup) {
  const milk = cup.milkPoured && cup.milk !== 'none' ? cup.milk : null;
  return [cup.base, milk].filter(Boolean).join('-') || 'empty';
}

export function cupArtPath(cup) {
  const surface = drinkSurface(cup);
  if (!cup.iced && surface === 'empty') return '/art/cup-empty.webp';
  if (!cup.iced && surface === 'kopi') return '/art/cup-full.webp';
  return '/art/cups/' + surface + (cup.iced ? '-iced' : '') + '.webp';
}

export function renderCupArt(img, cup) {
  const surface = drinkSurface(cup);
  const path = cupArtPath(cup);
  const oldPath = img.getAttribute('src');
  const previous = img.dataset.surface;
  img.dataset.surface = surface;
  img.dataset.iced = String(cup.iced);
  if (path === oldPath) return;

  const holder = img.parentElement;
  holder.querySelector('.cup-milk-blend')?.remove();
  const milkChanged = cup.milkPoured && cup.milk !== 'none' && previous && surface !== previous;
  if (milkChanged && oldPath && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    // Fade just the old liquid into the new one. The steam, rim and spoon
    // counter keep their positions throughout the pour.
    const overlay = document.createElement('span');
    overlay.className = 'cup-milk-blend';
    overlay.setAttribute('aria-hidden', 'true');
    Object.assign(overlay.style, {
      left: img.offsetLeft + 'px', top: img.offsetTop + 'px',
      width: img.offsetWidth + 'px', height: img.offsetHeight + 'px',
      backgroundImage: 'url("' + oldPath + '")',
    });
    holder.append(overlay);
    overlay.addEventListener('animationend', () => overlay.remove(), { once: true });
  }
  img.src = path;
}
