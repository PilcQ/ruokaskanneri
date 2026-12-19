// Regenerates the app icon PNGs (run from this folder: node generate-icons.js, needs Playwright).
// Shapes are defined here; copy the outputs to assets/images and the two SVG layers to assets/expo.icon/Assets.
const { chromium } = require('playwright');
const fs = require('fs');
const SHIELD = 'M512 168 L784 262 V500 C784 690 660 800 512 862 C364 800 240 690 240 500 V262 Z';
const BG = `<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1565C0"/><stop offset="1" stop-color="#0A3F80"/></linearGradient></defs><rect width="1024" height="1024" fill="url(#bg)"/>`;
const shield = (fill='#fff') => `<path d="${SHIELD}" fill="${fill}"/>`;
const dots = `
  <circle cx="512" cy="372" r="62" fill="#E53935"/>
  <circle cx="512" cy="530" r="62" fill="#FB8C00"/>
  <circle cx="512" cy="688" r="62" fill="#2E9E44"/>
  <path d="M482 690 L503 711 L545 667" fill="none" stroke="#fff" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/>`;
const shieldShadow = `<path d="${SHIELD}" fill="#000" opacity="0.18" transform="translate(0 14)"/>`;
const svg = (inner, scale=1) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><g transform="translate(512 512) scale(${scale}) translate(-512 -515)">${inner}</g></svg>`;
const full = (s=1) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${BG}<g transform="translate(512 512) scale(${s}) translate(-512 -515)">${shieldShadow}${shield()}${dots}</g></svg>`;
const mono = `<defs><mask id="m"><path d="${SHIELD}" fill="#fff"/><circle cx="512" cy="372" r="62" fill="#000"/><circle cx="512" cy="530" r="62" fill="#000"/><circle cx="512" cy="688" r="62" fill="#000"/></mask></defs><rect width="1024" height="1024" fill="#fff" mask="url(#m)"/>`;
const out = {
  'icon.png': [full(1), 1024, false],
  'android-icon-foreground.png': [svg(shieldShadow + shield() + dots, 0.66), 1024, true],
  'android-icon-background.png': [`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">${BG}</svg>`, 1024, false],
  'android-icon-monochrome.png': [svg(mono, 0.66), 1024, true],
  'splash-icon.png': [svg(shield() + dots, 1), 1024, true],
  'favicon.png': [full(1.08), 1024, false, 48],
};
fs.writeFileSync('shield.svg', svg(shield(), 1));
fs.writeFileSync('lights.svg', svg(dots, 1));
fs.writeFileSync('icon-master.svg', full(1));
(async () => {
  const b = await chromium.launch();
  for (const [name, [content, size, transparent, outSize]] of Object.entries(out)) {
    const target = outSize || size;
    const p = await b.newPage({ viewport: { width: target, height: target } });
    await p.setContent(`<html><body style="margin:0;background:transparent">${content.replace('<svg ', `<svg style="width:${target}px;height:${target}px;display:block" `)}</body></html>`);
    await p.screenshot({ path: name, omitBackground: transparent, clip: { x: 0, y: 0, width: target, height: target } });
    await p.close();
  }
  // preview: icon at several sizes with iOS-like mask
  const p = await b.newPage({ viewport: { width: 900, height: 320 } });
  const img = fs.readFileSync('icon.png').toString('base64');
  const fg = fs.readFileSync('android-icon-foreground.png').toString('base64');
  const bgp = fs.readFileSync('android-icon-background.png').toString('base64');
  await p.setContent(`<body style="margin:0;background:#e9e9ee;display:flex;gap:28px;align-items:center;padding:30px;font-family:sans-serif">
   ${[180,120,60,29].map(s=>`<img src="data:image/png;base64,${img}" style="width:${s}px;border-radius:${s*0.225}px">`).join('')}
   <div style="width:140px;height:140px;border-radius:50%;background:url(data:image/png;base64,${bgp}) center/cover;overflow:hidden"><img src="data:image/png;base64,${fg}" style="width:210px;margin:-35px"></div>
   <div style="width:180px;height:260px;background:#0B4F9C;display:flex;align-items:center;justify-content:center;border-radius:20px"><img src="data:image/png;base64,${fs.readFileSync('splash-icon.png').toString('base64')}" style="width:76px"></div></body>`);
  await p.screenshot({ path: 'preview.png' });
  await b.close();
})();
