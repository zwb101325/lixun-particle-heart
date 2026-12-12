(() => {
  const layer = document.querySelector('#floating-dust');
  const slider = document.querySelector('#particle-count');
  const toggle = document.querySelector('#show-dust');
  const baseCount = 200; // Grains at 100% on the shared slider.
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const key = 'particle-heart-show-dust';
  let preference = null;
  try {
    const saved = localStorage.getItem(key);
    if (saved !== null) preference = saved === 'true';
    else {
      // Keep the old visibility choice while letting the shared slider set density.
      const previous = localStorage.getItem('particle-heart-floating-dust');
      if (previous === 'off' || previous === '0') preference = false;
      else if (previous === 'on' || Number(previous) > 0) preference = true;
    }
  } catch { /* Storage is optional. */ }

  function update() {
    toggle.checked = preference ?? !reducedMotion.matches;
    layer.hidden = !toggle.checked || document.hidden;
    if (layer.hidden) return;

    const count = Math.round(baseCount * slider.valueAsNumber / 100);
    while (layer.childElementCount > count) layer.lastElementChild.remove();
    if (layer.childElementCount === count) return;

    const particles = document.createDocumentFragment();
    for (let i = layer.childElementCount; i < count; i++) {
      const dot = document.createElement('span');
      const seconds = 3.5 + Math.random() * 5;
      dot.style.setProperty('--origin', (Math.random() * 100) + '%');
      const sizeClass = randomInt(1, Math.random() < .15 ? 3 : 2);
      dot.style.setProperty('--logical-side', 'var(--grain-' + sizeClass + ', 1)');
      dot.style.setProperty('--brightness', .66 + Math.random() * .30);
      dot.style.setProperty('--duration', seconds + 's');
      dot.style.setProperty('--delay', (-Math.random() * seconds) + 's');
      dot.style.setProperty('--rise', (-seconds * (16 + Math.random() * 32)) + 'px');
      dot.style.setProperty('--drift', (seconds * (Math.random() - .5) * 16) + 'px');
      particles.append(dot);
    }
    layer.append(particles);
  }

  slider.addEventListener('input', update);
  toggle.form.addEventListener('settingsreset', () => {
    preference = null;
    update();
  });
  toggle.addEventListener('change', () => {
    preference = toggle.checked;
    try { localStorage.setItem(key, String(preference)); } catch { /* Keep the session choice. */ }
    update();
  });
  document.addEventListener('visibilitychange', update);
  reducedMotion.addEventListener('change', update);
  update();
})();
