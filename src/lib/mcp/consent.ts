import { noStore } from "./config";

export function escapeHtml(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

// Isolate the confirmation screen from third-party scripts and analytics.
export function screen(title: string, content: string, status = 200) {
  return new Response(`<!doctype html><html lang="de"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} · Ordilo</title>
  <style>@font-face{font-family:Figtree;src:url("/api/mcp/font") format("truetype");font-display:swap}
  body{background:#fdfcfa;color:#262421;font:1rem/1.5 Figtree,ui-sans-serif,system-ui,sans-serif;margin:0;padding:24px}
  main{background:#f7f5f1;margin:8vh auto;max-width:440px;padding:28px;border-radius:20px;overflow-wrap:anywhere}
  strong,a{color:#305460}h1{font-size:1.125rem;font-weight:600;line-height:1.3}small{color:#625d54}
  button{font:inherit;border:0;border-radius:12px;padding:12px 16px;cursor:pointer;margin:8px 6px 0 0;background:#305460;color:#fdfcfa}
  button:last-child{background:#efe8dc;color:#262421}label{display:block;padding:10px 0}</style></head>
  <body><main><strong>Ordilo</strong><h1>${escapeHtml(title)}</h1>${content}</main></body></html>`, {
    status, headers: {
      ...noStore, "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

export function signIn() {
  return screen("Melde dich bei Ordilo an", '<p>Öffne die Anmeldung in einem neuen Tab. Komm danach hierher zurück und lade diese Seite neu.</p><a href="/login" target="_blank" rel="noopener">Anmelden</a>');
}
