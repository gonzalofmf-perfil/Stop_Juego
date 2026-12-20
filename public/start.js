import { isPhone } from './device.js';

if (isPhone(navigator.userAgent)) {
  configureInstall();
  await import('./app.js');
} else {
  document.querySelector('.brand').disabled = true;
  document.querySelector('#app').innerHTML = `
    <section class="panel device-notice">
      <h1>Abre STOP en tu móvil</h1>
      <p>Envíate este enlace y ábrelo desde tu teléfono para jugar o unirte a la sala.</p>
    </section>`;
}

function configureInstall() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // The game can still run online if service workers are unavailable.
    });
  }
  const button = document.querySelector('#install-app');
  const help = document.querySelector('#install-help');
  const standalone = matchMedia('(display-mode: standalone)');
  if (standalone.matches || navigator.standalone) return;

  button.hidden = false;
  let promptEvent;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    promptEvent = event;
  });
  window.addEventListener('appinstalled', () => {
    button.hidden = true;
    promptEvent = null;
  });
  button.addEventListener('click', async () => {
    if (promptEvent) {
      const current = promptEvent;
      promptEvent = null;
      const result = await current.prompt();
      if (result.outcome === 'accepted') button.hidden = true;
      return;
    }
    const instructions = help.querySelector('p');
    if (!isSecureContext) {
      instructions.textContent = 'Abre la dirección pública de STOP con HTTPS para instalarlo.';
    } else if (/Android/i.test(navigator.userAgent)) {
      instructions.textContent = 'Abre el menú ⋮ de Chrome y pulsa «Instalar aplicación» o «Añadir a pantalla de inicio».';
    } else {
      instructions.textContent = 'Abre STOP en Safari. Pulsa «Compartir» y después «Añadir a pantalla de inicio».';
    }
    help.showModal();
  });
}
