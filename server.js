const express = require('express');
const puppeteer = require('puppeteer');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// ══ MIDDLEWARES ══
app.use(cors({
  origin: '*',
  credentials: true
}));

// Limite aumentado para 100MB para suportar fotos em base64
app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ extended: true, limit: '100mb' }));

// ══ HEALTH CHECK ══
app.get('/', (req, res) => {
  res.json({ status: 'online', service: 'AllCar PDF Generator', version: '1.0.0' });
});

// ══ GERAR PDF ══
app.post('/gerar-pdf', async (req, res) => {
  const startTime = Date.now();
  let browser = null;

  try {
    const { html, nRel, placa, modelo } = req.body;
    if (!html) return res.status(400).json({ error: 'HTML é obrigatório' });

    console.log(`[PDF] Gerando: ${nRel} | ${placa} | ${modelo}`);

    const printCSS = `
      *, *::before, *::after { margin:0; padding:0; box-sizing:border-box; }
      html { -webkit-print-color-adjust:exact!important; print-color-adjust:exact!important; color-adjust:exact!important; }
      body { font-family:'Segoe UI',Arial,sans-serif; background:white; color:#1C2B42; font-size:10px; }
      table { table-layout:fixed!important; width:100%!important; border-collapse:collapse; }
      img { max-width:100%!important; height:auto; }
      button,input,select,textarea,label { display:none!important; }
      .ph { page-break-after:avoid!important; break-after:avoid!important; page-break-inside:avoid!important; break-inside:avoid!important; }
      .pi { page-break-inside:avoid!important; break-inside:avoid!important; }
      .pf { page-break-before:avoid!important; break-before:avoid!important; page-break-inside:avoid!important; break-inside:avoid!important; }
      .fi { page-break-inside:avoid!important; break-inside:avoid!important; }
      .ob { page-break-inside:avoid!important; break-inside:avoid!important; }
      .sc { display:grid!important; grid-template-columns:repeat(4,1fr)!important; gap:10px; margin-bottom:12px; }
      * { max-width:100%; word-wrap:break-word; overflow-wrap:break-word; orphans:4; widows:4; }
      [style*="page-break-after:always"],[style*="break-after:page"] { page-break-after:always!important; break-after:page!important; }
      [style*="grid-template-columns:repeat(4,1fr)"] { display:grid!important; grid-template-columns:repeat(4,1fr)!important; }
      [style*="grid-template-columns:1fr 1fr"] { display:grid!important; grid-template-columns:1fr 1fr!important; width:100%!important; }
    `;

    const fullHTML = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>Relatório ${nRel || ''}</title>
  <style>${printCSS}</style>
</head>
<body>${html}</body>
</html>`;

    browser = await puppeteer.launch({
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--no-first-run',
        '--no-zygote',
        '--single-process',
        '--disable-gpu',
        '--font-render-hinting=none'
      ]
    });

    const page = await browser.newPage();
    await page.setViewport({ width: 794, height: 1123 });
    await page.setContent(fullHTML, { waitUntil: ['networkidle0', 'load'], timeout: 30000 });

    // Aguardar imagens
    await page.evaluate(() => new Promise(resolve => {
      const imgs = document.querySelectorAll('img');
      if (!imgs.length) return resolve();
      let loaded = 0;
      imgs.forEach(img => {
        if (img.complete) { if (++loaded === imgs.length) resolve(); }
        else { img.onload = img.onerror = () => { if (++loaded === imgs.length) resolve(); }; }
      });
      setTimeout(resolve, 8000);
    }));

    const pdfBuffer = await page.pdf({
      format: 'A4',
      margin: { top: '12mm', right: '10mm', bottom: '14mm', left: '10mm' },
      printBackground: true,
      preferCSSPageSize: false,
      displayHeaderFooter: false,
      scale: 1.0
    });

    await browser.close();
    browser = null;

    const elapsed = Date.now() - startTime;
    console.log(`[PDF] OK em ${elapsed}ms | ${pdfBuffer.length} bytes`);

    const filename = [nRel, modelo, placa]
      .filter(Boolean).join('_')
      .replace(/[^a-zA-Z0-9_\-]/g, '_')
      .substring(0, 80) || 'relatorio_allcar';

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}.pdf"`,
      'Content-Length': pdfBuffer.length,
      'Access-Control-Allow-Origin': '*'
    });
    res.send(pdfBuffer);

  } catch (error) {
    console.error('[PDF] Erro:', error.message);
    if (browser) await browser.close().catch(() => {});
    res.status(500).json({ error: 'Erro ao gerar PDF', detail: error.message });
  }
});

app.listen(PORT, () => {
  console.log(`✅ AllCar PDF API rodando na porta ${PORT}`);
  console.log(`📄 Endpoint: POST /gerar-pdf`);
});
