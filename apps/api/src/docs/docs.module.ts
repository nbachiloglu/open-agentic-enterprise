import { Controller, Get, Module, Param, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import openApiSpec from './openapi.json' with { type: 'json' };

/**
 * Serves the hand-written OpenAPI spec and a Swagger UI over it.
 * @nestjs/swagger is not an option (no NestJS 10 compatible release), so the
 * spec lives in openapi.json and the UI bundle comes from swagger-ui-dist.
 */

const require = createRequire(import.meta.url);
// Directory of the swagger-ui-dist package (resolve returns a file path).
const swaggerUiDir = dirname(require.resolve('swagger-ui-dist/swagger-ui-bundle.js'));

@Controller('docs')
export class DocsController {
  /** OpenAPI 3.0 document consumed by the UI and by external tools. */
  @Get('json')
  spec(): unknown {
    return openApiSpec;
  }

  /** Swagger UI. Assets are served from the swagger-ui-dist package directory. */
  @Get()
  ui(@Res({ passthrough: true }) reply: FastifyReply): void {
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Relay API — Swagger UI</title>
  <link rel="stylesheet" href="/api/docs/assets/swagger-ui.css" />
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="/api/docs/assets/swagger-ui-bundle.js" charset="UTF-8"></script>
  <script src="/api/docs/assets/swagger-ui-standalone-preset.js" charset="UTF-8"></script>
  <script>
    window.onload = () => {
      window.ui = SwaggerUIBundle({
        url: '/api/docs/json',
        dom_id: '#swagger-ui',
        presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset],
        layout: 'StandaloneLayout',
      });
    };
  </script>
</body>
</html>`;
    reply.type('text/html').send(html);
  }

  /** Swagger UI static assets, read from the installed swagger-ui-dist package. */
  @Get('assets/:file')
  async asset(@Param('file') file: string, @Res({ passthrough: true }) reply: FastifyReply): Promise<unknown> {
    // Only whitelisted asset names are readable — no path traversal.
    const allowed = new Set([
      'swagger-ui.css',
      'swagger-ui-bundle.js',
      'swagger-ui-standalone-preset.js',
      'favicon-32x32.png',
    ]);
    if (!allowed.has(file)) {
      reply.code(404).type('text/plain').send('not found');
      return;
    }
    const fs = await import('node:fs/promises');
    const body = await fs.readFile(`${swaggerUiDir}/${file}`);
    if (file.endsWith('.css')) reply.type('text/css');
    else if (file.endsWith('.js')) reply.type('application/javascript');
    else if (file.endsWith('.png')) reply.type('image/png');
    reply.send(body);
  }
}

@Module({ controllers: [DocsController] })
export class DocsModule {}