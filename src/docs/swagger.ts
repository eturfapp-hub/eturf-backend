import { Express, Request, Response } from 'express';
import swaggerUi from 'swagger-ui-express';
import { generateOpenApiDocument } from './openapi';

const customCss = `
  /* =========================================================
     Eturf BD — Premium Balanced Light Theme
     -----------------------------------------------------------
     Color system
     Every color used below is a token, not a one-off hex value.
     The brand primary is a deep "pitch green" (#0B6E4F) — it ties
     the identity to a football turf platform instead of the
     generic SaaS blue/indigo default. POST, Authentication, the
     Authorize button and the primary "Try it out" action all share
     this one green family so the doc reads as one product instead.
     ========================================================= */
  :root {
    color-scheme: light;

    /* Brand — pitch green (primary actions, POST, Auth module) */
    --brand-50:  #ECFDF5;
    --brand-100: #D1FAE5;
    --brand-300: #86EFAC;
    --brand-600: #0B6E4F;
    --brand-700: #085239;

    /* Neutrals */
    --ink-900:    #0F172A;
    --ink-700:    #334155;
    --ink-500:    #64748B;
    --surface:       #FFFFFF;
    --surface-muted: #F8FAFC;
    --surface-alt:   #F1F5F9;
    --border-soft:   #E2E8F0;
    --border-strong: #CBD5E1;

    /* HTTP method semantics */
    --get-600: #0284C7;  --get-bg: #F0F9FF;  --get-border: #BAE6FD;
    --put-600: #D97706;  --put-bg: #FFFBEB;  --put-border: #FDE68A;
    --del-600: #DC2626;  --del-bg: #FEF2F2;  --del-border: #FECACA;

    /* Module accents — deliberately spread apart from brand green */
    --mod-player-600: #2563EB; --mod-player-bg: #EFF6FF; --mod-player-border: #BFDBFE;
    --mod-owner-600:  #7C3AED; --mod-owner-bg:  #F5F3FF; --mod-owner-border:  #DDD6FE;
    --mod-admin-600:  #B45309; --mod-admin-bg:  #FFFBEB; --mod-admin-border:  #FDE68A;
  }

  /* 1. Global Page Background */
  html, body, .swagger-ui, .swagger-ui .wrapper {
    background-color: var(--surface-muted) !important;
    background: var(--surface-muted) !important;
    color: var(--ink-700) !important;
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
  }

  /* 2. Text Color & Contrast Control */
  .swagger-ui .info .title,
  .swagger-ui h1, .swagger-ui h2, .swagger-ui h3, .swagger-ui h4, .swagger-ui h5, .swagger-ui h6,
  .swagger-ui .opblock-tag,
  .swagger-ui .opblock-summary-path,
  .swagger-ui .parameter__name,
  .swagger-ui .parameter__in {
    color: var(--ink-900) !important;
    font-weight: 700 !important;
  }

  .swagger-ui p, .swagger-ui li, .swagger-ui label, .swagger-ui td, .swagger-ui th,
  .swagger-ui .opblock-summary-description,
  .swagger-ui .opblock-tag small,
  .swagger-ui .renderedMarkdown,
  .swagger-ui .renderedMarkdown p {
    color: var(--ink-700) !important;
    opacity: 1 !important;
  }

  /* Ensure secondary parameter details (type, format, constraints, checkboxes) are legible */
  .swagger-ui .parameter__type,
  .swagger-ui .parameter__type *,
  .swagger-ui .parameter__format,
  .swagger-ui .parameter__format *,
  .swagger-ui .parameter__in,
  .swagger-ui .parameter__extension,
  .swagger-ui .parameter__extension *,
  .swagger-ui .prop-type,
  .swagger-ui .prop-format,
  .swagger-ui .parameter__empty_value_toggle,
  .swagger-ui .parameter__empty_value_toggle * {
    color: var(--ink-500) !important;
    opacity: 1 !important;
  }

  /* 3. Header Topbar Navigation */
  .swagger-ui .topbar {
    background-color: var(--surface) !important;
    border-bottom: 1px solid var(--border-soft) !important;
    border-top: 3px solid var(--brand-600) !important;
    padding: 14px 0 !important;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05) !important;
  }

  .swagger-ui .topbar a span {
    color: var(--ink-900) !important;
    font-weight: 800 !important;
    font-size: 1.35rem !important;
  }

  /* Invert Swagger Logo text for Light Theme Visibility */
  .swagger-ui .topbar a svg {
    filter: grayscale(1) invert(1) contrast(2) !important;
    opacity: 0.8 !important;
  }

  /* 4. FIX: Parameters, Request Body, and Responses Header Bars */
  .swagger-ui .opblock-section-header {
    background-color: var(--surface-alt) !important;
    background: var(--surface-alt) !important;
    border: 1px solid var(--border-strong) !important;
    border-radius: 6px !important;
    padding: 8px 16px !important;
    margin: 12px 0 !important;
  }

  .swagger-ui .opblock-section-header h4,
  .swagger-ui .opblock-section-header h4 span,
  .swagger-ui .opblock-section-header .opblock-title,
  .swagger-ui .opblock-section-header .opblock-title span {
    color: var(--ink-900) !important;
    font-weight: 700 !important;
  }

  /* Fix Try it Out Button — brand green, matches Authorize + POST */
  .swagger-ui .btn.try-out__btn {
    background-color: var(--brand-600) !important;
    color: #ffffff !important;
    border: 1px solid var(--brand-600) !important;
    font-weight: 700 !important;
    border-radius: 6px !important;
  }

  .swagger-ui .btn.try-out__btn:hover {
    background-color: var(--brand-700) !important;
  }

  /* Fix Content Type Tab Headers */
  .swagger-ui .tabli .tab-btn {
    color: var(--ink-500) !important;
    font-weight: 700 !important;
  }

  .swagger-ui .tabli.active .tab-btn {
    color: var(--brand-600) !important;
    border-bottom-color: var(--brand-600) !important;
  }

  /* 5. Block Code Snippets & Syntax Highlighter Reset (Ensures white text on dark background) */
  .swagger-ui pre,
  .swagger-ui code,
  .swagger-ui .hljs,
  .swagger-ui .opblock-body pre,
  .swagger-ui .highlight-code,
  .swagger-ui .highlight-code pre,
  .swagger-ui .model-example,
  .swagger-ui .model-example pre,
  .swagger-ui .microlight,
  .swagger-ui .body-param__text,
  .swagger-ui .body-param__text pre,
  .swagger-ui .curl-command,
  .swagger-ui .request-url,
  .swagger-ui .responses-wrapper pre,
  .swagger-ui .response-col_description pre,
  .swagger-ui .responses-table pre {
    background-color: #2b2b2b !important;
    background: #2b2b2b !important;
    color: #ffffff !important;
    border: 1px solid var(--border-strong) !important;
    border-radius: 8px !important;
    padding: 16px !important;
    overflow-x: auto !important;
    box-shadow: none !important;
  }

  /* Ensure all nested token text inside code blocks and response bodies is pure white */
  .swagger-ui pre *,
  .swagger-ui code *,
  .swagger-ui .hljs *,
  .swagger-ui .highlight-code *,
  .swagger-ui .model-example *,
  .swagger-ui .body-param__text *,
  .swagger-ui .curl-command *,
  .swagger-ui .request-url *,
  .swagger-ui .responses-wrapper pre *,
  .swagger-ui .response-col_description pre *,
  .swagger-ui .responses-table pre * {
    color: #ffffff !important;
    background-color: transparent !important;
    text-shadow: none !important;
    text-decoration: none !important;
    border: none !important;
    box-shadow: none !important;
  }

  /* Inline Code Elements Wrap Fix */
  .swagger-ui code {
    display: inline !important;
    padding: 2px 6px !important;
    background-color: var(--surface-alt) !important;
    color: var(--ink-700) !important;
    border: 1px solid var(--border-strong) !important;
    border-radius: 4px !important;
    font-family: monospace !important;
    font-size: 0.9em !important;
  }

  /* 6. Form Inputs & Select Boxes Styles (Always Dark Text on White Bg) */
  .swagger-ui select,
  .swagger-ui input[type=text],
  .swagger-ui input[type=password],
  .swagger-ui textarea {
    background-color: var(--surface) !important;
    background: var(--surface) !important;
    border: 1px solid var(--border-strong) !important;
    color: var(--ink-900) !important;
    border-radius: 6px !important;
    padding: 8px 12px !important;
    font-weight: 500 !important;
  }

  .swagger-ui select:focus,
  .swagger-ui input[type=text]:focus,
  .swagger-ui input[type=password]:focus,
  .swagger-ui textarea:focus {
    border-color: var(--brand-600) !important;
    outline: none !important;
    box-shadow: 0 0 0 3px var(--brand-100) !important;
  }

  /* 7. Authorize Dialog Popup UX */
  .swagger-ui .dialog-ux .modal-ux {
    background-color: var(--surface) !important;
    background: var(--surface) !important;
    border: 1px solid var(--border-strong) !important;
    box-shadow: 0 20px 40px rgba(15, 23, 42, 0.1) !important;
    border-radius: 12px !important;
  }

  .swagger-ui .dialog-ux .modal-ux-header {
    border-bottom: 1px solid var(--border-strong) !important;
    background-color: var(--surface-muted) !important;
    padding: 16px 24px !important;
  }

  .swagger-ui .dialog-ux .modal-ux-header h3 {
    color: var(--ink-900) !important;
    font-weight: 800 !important;
  }

  .swagger-ui .dialog-ux .modal-ux-content {
    background-color: var(--surface) !important;
    background: var(--surface) !important;
    padding: 24px !important;
  }

  .swagger-ui .auth-container {
    background-color: var(--surface-muted) !important;
    background: var(--surface-muted) !important;
    border: 1px solid var(--border-strong) !important;
    border-radius: 8px !important;
    padding: 18px !important;
    margin-bottom: 18px !important;
  }

  .swagger-ui .auth-container p,
  .swagger-ui .auth-container label,
  .swagger-ui .auth-container h4,
  .swagger-ui .auth-container .key {
    color: var(--ink-900) !important;
    opacity: 1 !important;
  }

  .swagger-ui .btn.modal-btn {
    border-radius: 6px !important;
    padding: 8px 16px !important;
    font-weight: 700 !important;
  }

  .swagger-ui .btn.modal-btn.auth {
    color: #ffffff !important;
    background-color: var(--brand-600) !important;
    border: 1px solid var(--brand-600) !important;
  }

  .swagger-ui .btn.modal-btn.auth:hover {
    background-color: var(--brand-700) !important;
  }

  .swagger-ui .btn.modal-btn.btn-done {
    background-color: var(--border-soft) !important;
    color: var(--ink-700) !important;
    border: 1px solid var(--border-strong) !important;
  }

  /* 8. Tag Section Headers & Module Accents */
  .swagger-ui .opblock-tag-section {
    margin-bottom: 24px !important;
    background-color: var(--surface) !important;
    background: var(--surface) !important;
    border: 1px solid var(--border-strong) !important;
    border-radius: 12px !important;
    padding: 14px 20px !important;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.02) !important;
  }

  .swagger-ui .opblock-tag {
    border-bottom: 2px solid var(--border-soft) !important;
    padding-bottom: 12px !important;
  }

  /* Module Accent Borders — one token per module, reused in the banners below */
  .swagger-ui .opblock-tag-section[id*="tag-Authentication"] { border-left: 6px solid var(--brand-600) !important; }
  .swagger-ui .opblock-tag-section[id*="tag-Player"] { border-left: 6px solid var(--mod-player-600) !important; }
  .swagger-ui .opblock-tag-section[id*="tag-Owner"] { border-left: 6px solid var(--mod-owner-600) !important; }
  .swagger-ui .opblock-tag-section[id*="tag-Admin"] { border-left: 6px solid var(--mod-admin-600) !important; }

  /* Banners — bg/border/text triads pulled from the same module tokens as the accent borders above */
  .swagger-ui .opblock-tag-section[id*="tag-Player---Venues"]::before {
    content: "⚽ PLAYER APIS & SERVICES";
    display: block;
    font-size: 0.85rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: var(--mod-player-600) !important;
    background: var(--mod-player-bg);
    padding: 8px 16px;
    border-radius: 6px;
    margin-bottom: 16px;
    border: 1px solid var(--mod-player-border);
  }

  .swagger-ui .opblock-tag-section[id*="tag-Owner---Grounds"]::before {
    content: "🏟️ TURF OWNER APIS & MANAGEMENT";
    display: block;
    font-size: 0.85rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: var(--mod-owner-600) !important;
    background: var(--mod-owner-bg);
    padding: 8px 16px;
    border-radius: 6px;
    margin-bottom: 16px;
    border: 1px solid var(--mod-owner-border);
  }

  .swagger-ui .opblock-tag-section[id*="tag-Admin---Dashboard"]::before {
    content: "🛡️ SUPER ADMIN APIS & GOVERNANCE";
    display: block;
    font-size: 0.85rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: var(--mod-admin-600) !important;
    background: var(--mod-admin-bg);
    padding: 8px 16px;
    border-radius: 6px;
    margin-bottom: 16px;
    border: 1px solid var(--mod-admin-border);
  }

  /* 9. Operation Cards Summary Styles */
  .swagger-ui .opblock {
    border-radius: 8px !important;
    border: 1px solid var(--border-soft) !important;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02) !important;
    background: var(--surface) !important;
    margin-bottom: 10px !important;
  }

  .swagger-ui .opblock-get { background: var(--get-bg) !important; border-color: var(--get-border) !important; }
  .swagger-ui .opblock-get .opblock-summary-method { background: var(--get-600) !important; color: #ffffff !important; }

  /* POST uses the brand green — same family as Authorize/Try it out/Authentication */
  .swagger-ui .opblock-post { background: var(--brand-50) !important; border-color: var(--brand-300) !important; }
  .swagger-ui .opblock-post .opblock-summary-method { background: var(--brand-600) !important; color: #ffffff !important; }

  .swagger-ui .opblock-put { background: var(--put-bg) !important; border-color: var(--put-border) !important; }
  .swagger-ui .opblock-put .opblock-summary-method { background: var(--put-600) !important; color: #ffffff !important; }

  .swagger-ui .opblock-delete { background: var(--del-bg) !important; border-color: var(--del-border) !important; }
  .swagger-ui .opblock-delete .opblock-summary-method { background: var(--del-600) !important; color: #ffffff !important; }

  /* 10. Scheme Container & Main Authorize Button — unified brand green (previously a mismatched #10b981) */
  .swagger-ui .scheme-container {
    background: var(--surface) !important;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04) !important;
    border: 1px solid var(--border-strong) !important;
    border-radius: 12px !important;
    padding: 18px 24px !important;
    margin-bottom: 28px !important;
  }

  .swagger-ui .btn.authorize {
    color: var(--brand-700) !important;
    border: 2px solid var(--brand-600) !important;
    background: var(--brand-50) !important;
    font-weight: 700 !important;
    border-radius: 8px !important;
    padding: 8px 18px !important;
  }

  .swagger-ui .btn.authorize:hover {
    background: var(--brand-100) !important;
  }

  /* 11. Models / Schemas Panel */
  .swagger-ui section.models {
    background: var(--surface) !important;
    border: 1px solid var(--border-strong) !important;
    border-radius: 12px !important;
  }

  .swagger-ui section.models h4 {
    color: var(--ink-900) !important;
    border-bottom: 2px solid var(--border-soft) !important;
  }

  .swagger-ui .model-box {
    background: var(--surface-muted) !important;
    border-radius: 6px !important;
    border: 1px solid var(--border-soft) !important;
  }

  /* 12. Operation Summary Path Description Layout Fix */
  .swagger-ui .opblock .opblock-summary-path-description-wrapper {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 0 10px;
    padding: 0 10px;
    width: 100%;
  }

  /* Hide any theme toggle button if injected */
  .dark-mode-toggle,
  .theme-toggle,
  .theme-switch,
  #theme-toggle,
  #dark-mode-toggle {
    display: none !important;
  }
`;

export const CSS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.0.0/swagger-ui.min.css';

export function setupSwagger(app: Express): void {
  const openApiDocument = generateOpenApiDocument();

  // Serve raw JSON spec endpoint at /docs/json, /openapi.json, /docs/openapi.json, and /api-docs/json
  app.get(['/docs/json', '/openapi.json', '/docs/openapi.json', '/api-docs/json'], (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/json');
    res.send(openApiDocument);
  });

  // Redirect static asset requests to CDNJS to prevent Vercel serverless missing node_modules/swagger-ui-dist MIME 404 errors
  app.get(['/docs/swagger-ui.css', '/api-docs/swagger-ui.css'], (_req: Request, res: Response) => {
    res.redirect('https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.0.0/swagger-ui.min.css');
  });
  app.get(['/docs/swagger-ui-bundle.js', '/api-docs/swagger-ui-bundle.js'], (_req: Request, res: Response) => {
    res.redirect('https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.0.0/swagger-ui-bundle.min.js');
  });
  app.get(['/docs/swagger-ui-standalone-preset.js', '/api-docs/swagger-ui-standalone-preset.js'], (_req: Request, res: Response) => {
    res.redirect('https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.0.0/swagger-ui-standalone-preset.min.js');
  });

  // Serve custom auto-authorize JavaScript
  app.get(['/docs/custom.js', '/api-docs/custom.js'], (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/javascript');
    res.send(`
      (function() {
        console.log('🔑 [Swagger Auth] Auto-Authorize plugin loaded.');
        const originalFetch = window.fetch;
        window.fetch = async function(...args) {
          const response = await originalFetch(...args);
          const url = args[0];
          if (typeof url === 'string' && (url.includes('/api/v1/auth/verify-otp') || url.includes('/api/v1/auth/phone/verify-otp'))) {
            const clone = response.clone();
            try {
              const data = await clone.json();
              const token = data?.accessToken || data?.data?.accessToken || data?.data?.token || data?.token;
              if (token) {
                console.log('🔑 [Swagger Auth] Intercepted token! Auto-authorizing...');
                const ui = window.ui;
                if (ui) {
                  ui.preauthorizeApiKey("bearerAuth", token);
                  console.log('✅ [Swagger Auth] Successfully authorized bearerAuth!');
                }
              }
            } catch (e) {
              console.error('❌ [Swagger Auth] Failed to parse intercepted token:', e);
            }
          }
          return response;
        };
      })();
    `);
  });

  // Serve interactive Swagger UI at /docs and /api-docs
  app.use(
    ['/docs', '/api-docs'],
    swaggerUi.serveFiles(openApiDocument),
    swaggerUi.setup(openApiDocument, {
      customSiteTitle: 'Eturf BD API Documentation',
      customCss,
      customCssUrl: CSS_URL,
      customJs: '/docs/custom.js',
      swaggerOptions: {
        persistAuthorization: true,
        displayRequestDuration: true,
        docExpansion: 'none',
        filter: true,
        showExtensions: true,
        showCommonExtensions: true,
        tagsSorter: 'alpha',
        operationsSorter: 'alpha',
      },
    })
  );
}