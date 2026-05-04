const express = require('express');
const puppeteer = require('puppeteer');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ extended: true, limit: '100mb' }));

app.get('/', (req, res) => {
  res.json({ status: 'online', service: 'AllCar PDF Generator', version: '2.0.0' });
});

app.post('/gerar-pdf', async (req, res) => {
  const startTime = Date.now();
  let browser = null;
  try {
    const { html, nRel, placa, modelo } = req.body;
    if (!html) return res.status(400).json({ error: 'HTML obrigatorio' });
    console.log(`[PDF] ${nRel} | ${placa} | ${Math.round(html.length/1024)}KB`);

    const css = `
      *,*::before,*::after{margin:0;padding:0;box-sizing:border-box}
      html{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
      body{font-family:'Segoe UI',Arial,sans-serif;background:white;color:#1C2B42;font-size:10px}
      table{table-layout:fixed!important;width:100%!important;border-collapse:collapse}
      img{max-width:100%!important;height:auto}
      button,input,select,textarea,label{display:none!important}
      .ph{page-break-after:avoid!important;break-after:avoid!important;page-break-inside:avoid!important;break-inside:avoid!important}
      .pi{page-break-inside:avoid!important;break-inside:avoid!important}
      .pf{page-break-before:avoid!important;break-before:avoid!important;page-break-inside:avoid!important;break-inside:avoid!important}
      .fi,.ob{page-break-inside:avoid!important;break-inside:avoid!important}
      .sc{display:grid!important;grid-template-columns:repeat(4,1fr)!important;gap:10px;margin-bottom:12px}
      *{max-width:100%;word-wrap:break-word;overflow-wrap:break-word;orphans:4;widows:4}
      [style*="page-break-after:always"],[style*="break-after:page"]{page-break-after:always!important;break-after:page!important}
      [style*="grid-template-columns:repeat(4,1fr)"]{display:grid!important;grid-template-columns:repeat(4,1fr)!important}
      [style*="grid-template-columns:1fr 1fr"]{display:grid!important;grid-template-columns:1fr 1fr!important;width:100%!important}
    `;

    const fullHTML = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Relatorio ${nRel||''}</title><style>${css}</style></head><body>${html}</body></html>`;

    browser = await puppeteer.launch({
      headless: 'new',
      args: [
        '--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas','--disable-gpu','--no-first-run',
        '--no-zygote','--single-process','--disable-extensions',
        '--disable-background-networking','--disable-default-apps',
        '--js-flags=--max-old-space-size=256','--hide-scrollbars',
        '--disable-features=TranslateUI,BlinkGenPropertyTrees'
      ]
    });

    const page = await browser.newPage();

    // Bloquear recursos desnecessários
    await page.setRequestInterception(true);
    page.on('request', req => {
      const t = req.resourceType();
      if (['stylesheet','font','media','websocket','other'].includes(t)) req.abort();
      else req.continue();
    });

    await page.setViewport({ width: 794, height: 1123, deviceScaleFactor: 1 });
    await page.setContent(fullHTML, { waitUntil: 'domcontentloaded', timeout: 25000 });

    // Aguardar imagens
    await page.evaluate(() => new Promise(resolve => {
      const imgs = Array.from(document.querySelectorAll('img'));
      if (!imgs.length) return resolve();
      let p = imgs.length;
      const done = () => { if (--p <= 0) resolve(); };
      imgs.forEach(i => { if (i.complete) done(); else { i.onload = done; i.onerror = done; } });
      setTimeout(resolve, 5000);
    }));

    const pdf = await page.pdf({
      format: 'A4',
      margin: { top: '12mm', right: '10mm', bottom: '14mm', left: '10mm' },
      printBackground: true,
      preferCSSPageSize: false,
      displayHeaderFooter: false,
      timeout: 25000
    });

    await browser.close();
    browser = null;

    const ms = Date.now() - startTime;
    console.log(`[PDF] OK ${ms}ms | ${Math.round(pdf.length/1024)}KB`);

    const fname = [nRel, modelo, placa].filter(Boolean).join('_').replace(/[^a-zA-Z0-9_\-]/g,'_').substring(0,80) || 'relatorio_allcar';

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${fname}.pdf"`,
      'Content-Length': pdf.length,
      'Access-Control-Allow-Origin': '*'
    });
    res.send(pdf);

  } catch(e) {
    console.error('[PDF] ERRO:', e.message, e.stack);
    if (browser) try { await browser.close(); } catch(_) {}
    res.status(500).json({ error: 'Erro ao gerar PDF', detail: e.message });
  }
});

app.listen(PORT, () => {
  console.log(`✅ AllCar PDF API v2 na porta ${PORT}`);
  console.log(`📄 POST /gerar-pdf`);
});
