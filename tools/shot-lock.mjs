// Screenshot of the PIN lock screen and the desktop layout in headless Chrome.
import { launch, openPage, sleep } from './cdp.mjs';
const out = process.argv[2] || '.';
const b = await launch();
try {
  const p = await openPage(b, 'lock', 'http://localhost:5180/', 'phone');
  await p.eval(`localStorage.setItem('lembar.welcomed','1'); localStorage.setItem('lembar.theme','light'); await (await import('/src/pin.js')).setPin('1234'); return 1`);
  await p.go('http://localhost:5180/');
  await sleep(800);
  await p.shot(`${out}/lock-phone.png`);
  await p.eval(`for (const k of '1234') { document.querySelector('.keypad [data-k="'+k+'"]').click(); await new Promise(r=>setTimeout(r,60)); } await new Promise(r=>setTimeout(r,800)); return 1`);
  await p.setView('desktop');
  await sleep(500);
  await p.shot(`${out}/home-desktop.png`);
  console.log('ok');
} finally {
  b.close();
}
