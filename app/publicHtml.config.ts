import type { Plugin } from 'vite';

/**
 * Phase 8 S3 (ops PRE-BUILD D6, D12, D14): what the anonymous (public) build adds to index.html.
 *
 * - the access-mode marker `<meta name="tbi-access-mode" content="anonymous">`. Only the anonymous
 *   build has it: scripts/check-public-dist.mjs fails a public bundle without it, and the signed-in
 *   deploy scripts (deploy/release/signed-in-guard.mjs) refuse to copy a build that has it;
 * - the Content-Security-Policy as a `<meta>` (a host that cannot set headers still gets it) and a
 *   no-referrer policy. deploy/static-public/headers carries the very same string as a header
 *   (a test compares them) plus the header-only `frame-ancestors 'none'` (PUBLIC_CSP_HEADER).
 *
 * No `unsafe-eval`; styles only from the bundle's own CSS file plus style attributes; `blob:` only
 * where measured (the 3D view's textures and the engine's module Worker are blob/same-origin).
 */
export const PUBLIC_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "style-src-attr 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
].join('; ');

/**
 * Phase 8 S4 (ops PRE-BUILD R1): the header value. `frame-ancestors` is ignored in a `<meta>` policy, so it is
 * header-only: deploy/static-public/{headers,Caddyfile.sample} carry this string (tests compare), the built
 * index.html meta stays PUBLIC_CSP. X-Frame-Options DENY stays next to it for older browsers.
 */
export const PUBLIC_CSP_HEADER = `${PUBLIC_CSP}; frame-ancestors 'none'`;

const esc = (v: string) =>
  v.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

export function publicHtmlPlugin(anonymous: boolean): Plugin {
  return {
    name: 'tbi-public-html',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        if (!anonymous) return html;
        // Right after the charset (which must stay within the first 1024 bytes), before any script.
        const meta = [
          `<meta name="tbi-access-mode" content="anonymous" />`,
          `<meta http-equiv="Content-Security-Policy" content="${esc(PUBLIC_CSP)}" />`,
          `<meta name="referrer" content="no-referrer" />`,
        ].join('\n    ');
        const charset = '<meta charset="UTF-8" />';
        if (!html.includes(charset))
          throw new Error('index.html: no charset meta to anchor the CSP');
        return html.replace(charset, `${charset}\n    ${meta}`);
      },
    },
  };
}
