'use strict';
const storage = (globalThis.browser ?? chrome).storage.local;
const delay = document.querySelector('#delay');
const statusText = document.querySelector('output');
let saved = delay.value;

storage.get('intervalMs').then(({intervalMs}) => {
  const preference = intervalMs === 3000 ? 2200 : intervalMs;
  if ([1000, 1510, 2200].includes(preference)) saved = String(preference);
  delay.value = saved;
  delay.disabled = false;
}).catch(() => { statusText.textContent = 'Could not load setting.'; });

delay.addEventListener('change', async () => {
  delay.disabled = true;
  try {
    await storage.set({intervalMs:Number(delay.value)});
    saved = delay.value;
    statusText.textContent = 'Saved on this device.';
  } catch {
    delay.value = saved;
    statusText.textContent = 'Could not save setting.';
  } finally {
    delay.disabled = false;
  }
});
