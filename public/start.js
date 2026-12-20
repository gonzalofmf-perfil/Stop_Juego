import { isPhone } from './device.js';

if ('serviceWorker' in navigator) {
  const previousWorker = new URL('/sw.js', location.origin).href;
  void navigator.serviceWorker.getRegistration('/').then(registration => {
    if (registration?.active?.scriptURL === previousWorker) return registration.update();
  }).catch(() => {});
}

if (isPhone(navigator.userAgent)) {
  await import('./app.js');
} else {
  document.querySelector('.brand').disabled = true;
  document.querySelector('#app').innerHTML = `
    <section class="panel device-notice">
      <h1>Abre STOP en tu móvil</h1>
      <p>Envíate este enlace y ábrelo desde tu teléfono para jugar o unirte a la sala.</p>
    </section>`;
}
