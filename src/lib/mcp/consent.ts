import { noStore } from "./config";

export function escapeHtml(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

// Isolate the confirmation screen from third-party scripts and analytics.
export function screen(title: string, content: string, status = 200) {
  return new Response(`<!doctype html><html lang="de"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} · Ordilo</title>
  <style>body{background:#f7f5f1;color:#262421;font:17px/1.5 system-ui;margin:0;padding:24px}
  main{background:#fdfcfa;margin:8vh auto;max-width:440px;padding:28px;border-radius:20px;overflow-wrap:anywhere}
  strong,a{color:#305460}h1{font-size:24px;line-height:1.25}small{color:#625d54}
  button{font:inherit;border:0;border-radius:12px;padding:12px 16px;cursor:pointer;margin:8px 6px 0 0;background:#305460;color:white}
  button:last-child{background:#efe8dc;color:#262421}label{display:block;padding:10px 0}</style></head>
  <body><main><strong>Ordilo</strong><h1>${escapeHtml(title)}</h1>${content}</main></body></html>`, {
    status, headers: {
      ...noStore, "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

export function signIn() {
  return screen("Melde dich bei Ordilo an", '<p>Öffne die Anmeldung in einem neuen Tab. Komm danach hierher zurück und lade diese Seite neu.</p><a href="/login" target="_blank" rel="noopener">Anmelden</a>');
}
