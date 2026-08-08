import { Express, Request, Response } from 'express';
import { generateOpenApiDocument } from './openapi';

export function setupSwagger(app: Express): void {
  const openApiDocument = generateOpenApiDocument();

  // Serve raw OpenAPI JSON spec endpoint at /docs/json, /openapi.json, /docs/openapi.json, and /api-docs/json
  app.get(['/docs/json', '/openapi.json', '/docs/openapi.json', '/api-docs/json'], (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/json');
    res.json(openApiDocument);
  });

  // Serve modern interactive OpenAPI Scalar UI at /docs and /api-docs
  app.get(['/docs', '/api-docs'], (_req: Request, res: Response) => {
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Eturf BD — OpenAPI Documentation</title>
  <style>
    body {
      margin: 0;
      padding: 0;
      background-color: #0f172a;
    }
  </style>
</head>
<body>
  <script
    id="api-reference"
    data-url="/openapi.json"
    data-configuration='{
      "theme": "purple",
      "layout": "modern",
      "showSidebar": true,
      "searchHotKey": "k",
      "metaData": {
        "title": "Eturf BD API Documentation"
      }
    }'
    src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
</body>
</html>`;
    res.setHeader('Content-Type', 'text/html');
    res.send(html);
  });
}