// Build Nova mobile OTA bundle + manifest, and regenerate embedded hud-html.ts.
// Usage: node scripts/build-ota.mjs [version] [whatsNew]
// Requires: esbuild, react, react-dom (dev deps / CI installs them).
// Outputs: ota/hud.html, ota/manifest.json, src/hud-html.ts
// Publish: push ota/ to goldkid1000.github.io under nova-ota/ (public, no token
// on phone) and to nova-phone-app ota/ for helper history. Helpers
// (Muse / ChatGPT / Grok Bot) bump version + whatsNew, run this, publish.
import { build } from '../../nova-ui-run/node_modules/esbuild/lib/main.js';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const version = process.argv[2] || 'v5.1.1-ios';
const whatsNew =
  process.argv[3] ||
  'OTA updates live: Nova HUD updates now download and apply inside the installed app — no new IPA, no Sideloadly reinstall.';


// Hook-import guard: a hook used but not imported (e.g. useRef) compiles fine
// with esbuild but crashes the HUD at runtime with ReferenceError. Fail here.
{
  const src = readFileSync(join(root, 'src', 'nova-mobile-hud.tsx'), 'utf8');
  const m = src.match(/import React(?:,\s*\{([^}]*)\})?\s*from 'react'/);
  const imported = new Set((m?.[1] || '').split(',').map((x) => x.trim().split(/\s+as\s+/).pop()).filter(Boolean));
  const used = new Set([...src.matchAll(/\b(use[A-Z]\w*)\s*\(/g)].map((x) => x[1]));
  const missing = [...used].filter((h) => !imported.has(h));
  if (missing.length) throw new Error(`nova-mobile-hud.tsx uses hooks not imported from react: ${missing.join(', ')}`);
}

const entry = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './src/nova-mobile-hud.tsx';
createRoot(document.getElementById('root')).render(React.createElement(App));
`;

const result = await build({
  stdin: { contents: entry, resolveDir: root, loader: 'tsx' },
  bundle: true,
  minify: true,
  format: 'iife',
  platform: 'browser',
  jsx: 'automatic',
  write: false, nodePaths: [join(root, '..', 'nova-ui-run', 'node_modules')],
  logLevel: 'info',
});
const js = result.outputFiles[0].text;
// Inline Tailwind Play: the old parser-blocking CDN <script> in <head> left a
// black/navy screen when cdn.tailwindcss.com was slow/blocked in WKWebView
// (HUD text is styled only by Tailwind classes; unstyled = black on navy).
// No network needed to render now.
const twPath = join(root, 'scripts', 'tailwind-play.js');
if (!existsSync(twPath)) throw new Error('tailwind-play.js missing — refusing CDN fallback (black-screen risk)');
const tailwind = `<script>${readFileSync(twPath, 'utf8')}</script>`;
const boot = `<div id="nova-boot" style="color:#65F5C1;font-family:monospace;padding:48px 24px;text-align:center">NOVA<br/><span style="color:#94A3B8;font-size:12px">Loading HUD ${version}...</span></div>`;
const guard = `<script>function __novaPost(t){try{window.ReactNativeWebView.postMessage(JSON.stringify({type:t}))}catch(e){}}window.addEventListener('error',function(e){var r=document.getElementById('root');if(r&&!window.__NOVA_RENDERED__){var msg=String(e.message||e.error||'unknown').slice(0,300);__novaPost('hud-error');r.innerHTML='<div style="color:#FF806F;font-family:monospace;padding:48px 24px">NOVA HUD ERROR<br/><span style="color:#EDF8FF;font-size:12px">'+msg+'</span><br/><button onclick="__novaPost(\'ota-check\')" style="display:block;width:100%;margin:16px 0 0;padding:14px;border-radius:12px;border:1px solid #65F5C1;background:#102B40;color:#65F5C1;font-size:15px">Check for update</button><button onclick="__novaPost(\'ota-apply\')" style="display:block;width:100%;margin:12px 0 0;padding:14px;border-radius:12px;border:1px solid #65F5C1;background:#102B40;color:#65F5C1;font-size:15px">Apply downloaded update</button></div>';}});setTimeout(function(){var b=document.getElementById('nova-boot');if(b&&!window.__NOVA_RENDERED__){b.innerHTML='NOVA<br/><span style="color:#FF806F;font-size:12px">HUD did not start in 8s. Tap Check for update, then Apply downloaded update.</span><button onclick="__novaPost(\'ota-check\')" style="display:block;width:100%;margin:16px 0 0;padding:14px;border-radius:12px;border:1px solid #65F5C1;background:#102B40;color:#65F5C1;font-size:15px">Check for update</button><button onclick="__novaPost(\'ota-apply\')" style="display:block;width:100%;margin:12px 0 0;padding:14px;border-radius:12px;border:1px solid #65F5C1;background:#102B40;color:#65F5C1;font-size:15px">Apply downloaded update</button>';}},8000);</script>`;
const html = `<!doctype html><html><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover"/>
<title>NOVA</title>${tailwind}
<style>html,body,#root{height:100%;margin:0;background:#07121F;color:#EDF8FF;font-family:system-ui,sans-serif}body{-webkit-tap-highlight-color:transparent}</style>
</head><body><div id="root">${boot}</div>${guard}<script>${js}</script></body></html>`;


// Audit guards: version must match HUD source, no external scripts, key features present.
{
  const srcText = readFileSync(join(root, 'src/nova-mobile-hud.tsx'), 'utf8');
  if (!srcText.includes(version)) throw new Error(`HUD source does not contain version ${version} — bump source first`);
  if (/<script[^>]+src=/i.test(html)) throw new Error('bundle contains external <script src> — refusing');
  for (const marker of ['Activity Log', '/settings']) if (!html.includes(marker)) throw new Error(`bundle missing marker: ${marker}`);
}
const sha256 = createHash('sha256').update(html).digest('hex');
const manifest = {
  version,
  whatsNew,
  bundleUrl: 'https://goldkid1000.github.io/nova-ota/hud.html',
  sha256,
  sizeBytes: Buffer.byteLength(html),
  publishedAt: new Date().toISOString(),
  minNativeVersion: 'v5.1.0-ios',
  note: 'HUD/UI/logic OTA. Native module changes still need a new IPA.',
};

mkdirSync(join(root, 'ota'), { recursive: true });
writeFileSync(join(root, 'ota', 'hud.html'), html);
writeFileSync(join(root, 'ota', 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
writeFileSync(
  join(root, 'src', 'hud-html.ts'),
  `// Generated by scripts/build-ota.mjs from src/nova-mobile-hud.tsx. Do not hand-edit.\nexport const NOVA_HUD_HTML: string = ${JSON.stringify(html)};\n`,
);
console.log(`OTA ${version} hud.html ${manifest.sizeBytes} bytes sha256 ${sha256}`);
