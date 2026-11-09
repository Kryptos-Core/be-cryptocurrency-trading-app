/**
 * Jest-only CJS shim for `@nestjs/terminus`.
 *
 * `@nestjs/terminus@12` ships an ESM-only build (`"type": "module"`). Jest's
 * runtime decides whether a `.js` file is ESM or CommonJS from the nearest
 * `package.json` `type` field, so the package is parsed as ESM while `ts-jest`
 * emits CommonJS — producing
 * `SyntaxError: Identifier 'require' has already been declared`.
 *
 * The root cause is a single upstream file,
 * `dist/health-check/health-check.decorator.js`:
 *
 *   import { createRequire } from 'node:module';
 *   const require = createRequire(import.meta.url);
 *
 * `const require = ...` collides with the `require` that CommonJS already
 * provides, so the transpiled module declares it twice.
 *
 * The production build is unaffected: `nest build` bundles with webpack, which
 * handles the ESM package natively. Only the CommonJS Jest runtime needs this
 * shim, and Jest maps the offending file here via `moduleNameMapper`.
 *
 * The optional `@nestjs/swagger` lookup keeps the upstream behaviour: it is
 * loaded when available and silently skipped when it is not.
 */

import { Header } from '@nestjs/common';
import { getHealthCheckSchema } from '@nestjs/terminus/dist/health-check/health-check.schema';

type SwaggerModule = typeof import('@nestjs/swagger');

/**
 * The upstream decorator applies itself to a method descriptor. Swagger's
 * response decorators and Nest's `Header()` are all method/property
 * decorators, so a uniform 3-argument signature is enough here.
 */
type AuditDecorator = (
  target: object,
  key: string | symbol,
  descriptor: TypedPropertyDescriptor<unknown>,
) => void;

export const HealthCheck = (
  {
    noCache = true,
    swaggerDocumentation = true,
  }: {
    noCache?: boolean;
    swaggerDocumentation?: boolean;
  } = { noCache: true, swaggerDocumentation: true },
) => {
  const decorators: AuditDecorator[] = [];

  if (swaggerDocumentation) {
    let swagger: SwaggerModule | null = null;
    try {
      swagger = require('@nestjs/swagger');
    } catch {
      swagger = null;
    }
    if (swagger) {
      decorators.push(...getSwaggerDefinitions(swagger));
    }
  }

  if (noCache) {
    const CacheControl = Header('Cache-Control', 'no-cache, no-store, must-revalidate');
    decorators.push(CacheControl as AuditDecorator);
  }

  return (target: object, key: string | symbol, descriptor: TypedPropertyDescriptor<unknown>) => {
    for (const decorator of decorators) {
      decorator(target, key, descriptor);
    }
  };
};

function getSwaggerDefinitions(swagger: SwaggerModule): AuditDecorator[] {
  const { ApiOkResponse, ApiServiceUnavailableResponse } = swagger;

  const ServiceUnavailable = ApiServiceUnavailableResponse({
    description: 'The Health Check is not successful',
    schema: getHealthCheckSchema('error'),
  });
  const Ok = ApiOkResponse({
    description: 'The Health Check is successful',
    schema: getHealthCheckSchema('ok'),
  });

  return [ServiceUnavailable, Ok] as AuditDecorator[];
}
