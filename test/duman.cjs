const { chromium } = require('playwright');
(async () => {
const b = await chromium.launch({ proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } });
const p = await b.newPage({ viewport: { width: 360, height: 740 } });
const hatalar = [];
p.on('console', (m) => { if (m.type() === 'error' || m.type()==='warning') hatalar.push(m.type()+': '+m.text()); });
p.on('pageerror', (e) => hatalar.push('pageerror: ' + e.message));
p.on('requestfailed', (r) => hatalar.push('reqfail: ' + r.url() + ' ' + r.failure()?.errorText));
await p.goto('http://localhost:8080/', { waitUntil: 'networkidle' });
await p.waitForTimeout(1500);
console.log('title', await p.title(), 'h1', await p.textContent('#baslik'));
console.log('scrollW', await p.evaluate(() => document.documentElement.scrollWidth));
console.log('mv defined', await p.evaluate(() => !!customElements.get('model-viewer')));
await p.screenshot({ path: 'sonuc/ana.png' });
console.log(hatalar.join('\n'));
await b.close();
})();
