const express = require('express');
const puppeteer = require('puppeteer');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// ══ MIDDLEWARES ══
app.use(cors({
  origin: [
    'https://allcarconsultoria.com.br',
    'https://www.allcarconsultoria.com.br',
    'https://allcarconsultoria.edilbertosegundo86.workers.dev',
    /\.workers\.dev$/,
    /\.pages\.dev$/,
    'http://localhost:3000',
    'null' // Para testes locais
  ],
  credentials: true
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// ══ HEALTH CHECK ══
app.get('/', (req, res) => {
  res.json({ 
    status: 'online', 
    service: 'AllCar PDF Generator',
    version: '1.0.0'
  });
});

// ══ GERAR PDF ══
app.post('/gerar-pdf', async (req, res) => {
  const startTime = Date.now();
  let browser = null;

  try {
    const { html, nRel, placa, modelo } = req.body;

    if (!html) {
      return res.status(400).json({ error: 'HTML é obrigatório' });
    }

    console.log(`[PDF] Gerando: ${nRel} | ${placa} | ${modelo}`);

    // CSS profissional para impressão A4
    const printCSS = `
      *, *::before, *::after {
        margin: 0;
        padding: 0;
        box-sizing: border-box;
      }

      html {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
      }

      body {
        font-family: 'Segoe UI', Arial, sans-serif;
        background: white;
        color: #1C2B42;
        font-size: 10px;
        width: 210mm;
        margin: 0 auto;
      }

      /* TABELAS */
      table {
        table-layout: fixed !important;
        width: 100% !important;
        border-collapse: collapse;
      }

      img {
        max-width: 100% !important;
        height: auto;
      }

      /* OCULTAR CONTROLES */
      button, input, select, textarea, label {
        display: none !important;
      }

      /* ══ REGRAS DE QUEBRA DE PÁGINA PROFISSIONAL ══ */

      /* Cabeçalho de seção: NUNCA fica sozinho */
      .ph {
        page-break-after: avoid !important;
        break-after: avoid !important;
        page-break-inside: avoid !important;
        break-inside: avoid !important;
      }

      /* Item: NUNCA corta no meio */
      .pi {
        page-break-inside: avoid !important;
        break-inside: avoid !important;
      }

      /* Rodapé: NUNCA fica sozinho em nova página */
      .pf {
        page-break-before: avoid !important;
        break-before: avoid !important;
        page-break-inside: avoid !important;
        break-inside: avoid !important;
      }

      /* Foto: NUNCA corta */
      .fi {
        page-break-inside: avoid !important;
        break-inside: avoid !important;
      }

      /* Bloco de orientações: NUNCA corta */
      .ob {
        page-break-inside: avoid !important;
        break-inside: avoid !important;
      }

      /* CARDS DE STATUS */
      .sc {
        display: grid !important;
        grid-template-columns: repeat(4, 1fr) !important;
        gap: 10px;
        margin-bottom: 12px;
      }

      * {
        max-width: 100%;
        word-wrap: break-word;
        overflow-wrap: break-word;
        orphans: 4;
        widows: 4;
      }

      /* CAPA: página inteira */
      [style*="page-break-after:always"],
      [style*="break-after:page"] {
        page-break-after: always !important;
        break-after: page !important;
      }

      /* HEADER compacto: não quebra */
      [style*="margin-bottom:10px;display:flex;align-items:center;justify-content:space-between"] {
        page-break-inside: avoid !important;
        break-inside: avoid !important;
        page-break-after: avoid !important;
        break-after: avoid !important;
      }

      /* BLOCO DE ASSINATURA: nunca fica sozinho */
      .pf > * {
        page-break-inside: avoid !important;
        break-inside: avoid !important;
      }

      /* GRIDS */
      [style*="grid-template-columns:repeat(4,1fr)"] {
        display: grid !important;
        grid-template-columns: repeat(4, 1fr) !important;
      }

      [style*="grid-template-columns:1fr 1fr"] {
        display: grid !important;
        grid-template-columns: 1fr 1fr !important;
        width: 100% !important;
      }

      /* COMPACTAR ESPAÇOS DESNECESSÁRIOS */
      [style*="margin-bottom:20px"] { margin-bottom: 10px !important; }
      [style*="margin-bottom:16px"] { margin-bottom: 8px !important; }
      [style*="padding:20px"] { padding: 12px !important; }
      [style*="padding:16px"] { padding: 10px !important; }
    `;

    // HTML completo para o Puppeteer renderizar
    const fullHTML = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Relatório ${nRel || ''}</title>
  <style>${printCSS}</style>
</head>
<body>
  ${html}
</body>
</html>`;

    // Iniciar Puppeteer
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

    // Configurar viewport A4
    await page.setViewport({ width: 794, height: 1123 });

    // Carregar HTML
    await page.setContent(fullHTML, { 
      waitUntil: ['networkidle0', 'load'],
      timeout: 30000
    });

    // Aguardar imagens carregarem
    await page.evaluate(() => {
      return new Promise((resolve) => {
        const imgs = document.querySelectorAll('img');
        if (imgs.length === 0) return resolve();
        let loaded = 0;
        imgs.forEach(img => {
          if (img.complete) {
            loaded++;
            if (loaded === imgs.length) resolve();
          } else {
            img.onload = img.onerror = () => {
              loaded++;
              if (loaded === imgs.length) resolve();
            };
          }
        });
        // Timeout de segurança
        setTimeout(resolve, 5000);
      });
    });

    // Gerar PDF com configurações profissionais A4
    const pdfBuffer = await page.pdf({
      format: 'A4',
      margin: {
        top: '12mm',
        right: '10mm',
        bottom: '14mm',
        left: '10mm'
      },
      printBackground: true,
      preferCSSPageSize: false,
      displayHeaderFooter: false,
      scale: 1.0
    });

    await browser.close();
    browser = null;

    const elapsed = Date.now() - startTime;
    console.log(`[PDF] Gerado em ${elapsed}ms | ${pdfBuffer.length} bytes | ${nRel}`);

    // Nome do arquivo
    const filename = [nRel, modelo, placa]
      .filter(Boolean)
      .join('_')
      .replace(/[^a-zA-Z0-9_\-]/g, '_')
      .substring(0, 80) || 'relatorio_allcar';

    // Enviar PDF
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}.pdf"`,
      'Content-Length': pdfBuffer.length,
      'X-Generation-Time': `${elapsed}ms`
    });
    res.send(pdfBuffer);

  } catch (error) {
    console.error('[PDF] Erro:', error.message);
    if (browser) {
      await browser.close().catch(() => {});
    }
    res.status(500).json({ 
      error: 'Erro ao gerar PDF', 
      detail: error.message 
    });
  }
});

// ══ INICIAR SERVIDOR ══
app.listen(PORT, () => {
  console.log(`✅ AllCar PDF API rodando na porta ${PORT}`);
  console.log(`📄 Endpoint: POST /gerar-pdf`);
});

module.exports = app;
