/**
 * dependency-cruiser config for the kryptos-core trading backend.
 *
 * Enforces DDD/EDA layered architecture:
 *   - Domain layer MUST NOT depend on infrastructure, NestJS, or TypeORM.
 *   - Application layer MUST NOT depend on another context's application layer.
 *   - Common infrastructure MUST NOT depend on bounded-context modules.
 *   - Presentation layer (controllers) MUST NOT import across contexts.
 *
 * See docs/LINTING_RULES.md for the rationale and the rule catalogue.
 *
 * Run via:
 *   npm run lint:depcruise              # fail on any forbidden dep
 *   npm run lint:depcruise:graph        # generate reports/depcruise-graph.html
 */
'use strict';

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    // ====================================================================
    // Domain layer purity
    // ====================================================================
    {
      name: 'no-domain-import-typeorm-entities',
      severity: 'error',
      comment:
        'Domain layer MUST NOT import TypeORM entities from src/entities/. ' +
        'Define a pure-TS domain entity instead.',
      from: { path: '^src/modules/[^/]+/domain/' },
      to: { path: '^src/entities(/|$)' },
    },
    {
      name: 'no-domain-import-other-domain',
      severity: 'error',
      comment:
        'Domain layer MUST NOT depend on another bounded context domain. ' +
        'Cross-context communication goes through domain/ports/ interfaces or ' +
        'integration events via the outbox.',
      from: { path: '^src/modules/[^/]+/domain/' },
      to: {
        path: '^src/modules/[^/]+/domain/',
        pathNot: '^src/modules/[^/]+/domain/',
      },
    },
    {
      name: 'no-domain-import-application',
      severity: 'error',
      comment:
        'Domain layer MUST NOT depend on application layer (Hexagonal Architecture).',
      from: { path: '^src/modules/[^/]+/domain/' },
      to: { path: '^src/modules/[^/]+/application/' },
    },
    {
      name: 'no-domain-import-infrastructure',
      severity: 'error',
      comment:
        'Domain layer MUST NOT depend on infrastructure layer (TypeORM, Redis, Kafka).',
      from: { path: '^src/modules/[^/]+/domain/' },
      to: { path: '^src/modules/[^/]+/infrastructure/' },
    },
    {
      name: 'no-domain-import-controllers',
      severity: 'error',
      comment: 'Domain layer MUST NOT depend on presentation/controllers.',
      from: { path: '^src/modules/[^/]+/domain/' },
      to: { path: '^src/modules/[^/]+/controllers/' },
    },
    {
      name: 'no-domain-import-nestjs-decorators',
      severity: 'error',
      comment: 'Domain layer MUST NOT depend on NestJS framework.',
      from: { path: '^src/modules/[^/]+/domain/' },
      to: {
        path: '@nestjs/(common|core|platform-.*|typeorm|config|cqrs|event-emitter|websockets|bull|schedule|jwt|passport|swagger|terminus|throttler|microservices|testing)',
      },
    },
    {
      name: 'no-domain-import-typeorm',
      severity: 'error',
      comment: 'Domain layer MUST NOT depend on typeorm package.',
      from: { path: '^src/modules/[^/]+/domain/' },
      to: { path: '^typeorm$|^typeorm/.*' },
    },
    {
      name: 'no-domain-import-drizzle',
      severity: 'error',
      comment:
        'Domain layer MUST NOT depend on drizzle-orm. ' +
        'Repositories live in the infrastructure layer and implement domain/ports interfaces.',
      from: { path: '^src/modules/[^/]+/domain/' },
      to: { path: '^drizzle-orm$|^drizzle-orm/.*' },
    },

    // ====================================================================
    // Application layer
    // ====================================================================
    {
      name: 'no-application-import-other-application',
      severity: 'error',
      comment:
        'Application layer of one context MUST NOT directly depend on ' +
        "another context's application layer. Use domain/ports/ or integration events.",
      from: { path: '^src/modules/[^/]+/application/' },
      to: {
        path: '^src/modules/[^/]+/application/',
        pathNot: '^src/modules/[^/]+/application/',
      },
    },
    {
      name: 'no-application-import-infrastructure-of-other-context',
      severity: 'error',
      comment: 'Application layer MUST NOT use another context infrastructure.',
      from: { path: '^src/modules/[^/]+/application/' },
      to: {
        path: '^src/modules/[^/]+/infrastructure/',
        pathNot: '^src/modules/[^/]+/infrastructure/',
      },
    },

    // ====================================================================
    // Presentation / Controllers
    // ====================================================================
    {
      name: 'no-controller-import-other-controller',
      severity: 'error',
      comment: 'Controllers MUST NOT depend on other controllers.',
      from: { path: '^src/modules/[^/]+/controllers/' },
      to: { path: '^src/modules/[^/]+/controllers/' },
    },

    // ====================================================================
    // Common / shared infrastructure
    // ====================================================================
    {
      name: 'no-common-import-modules',
      severity: 'error',
      comment:
        'src/common/ provides shared infrastructure for bounded contexts. ' +
        'It MUST NOT depend on any context-specific module. ' +
        'Exceptions: bull-board (queue constants), outbox (port wiring).',
      from: {
        path: '^src/common/',
        pathNot: '^src/common/(bull-board|outbox)/',
      },
      to: { path: '^src/modules/' },
    },

    // ====================================================================
    // TypeORM entities must not bleed into other places
    // ====================================================================
    {
      name: 'no-typeorm-entity-import-in-application-or-controllers',
      severity: 'warn',
      comment:
        'Application services and controllers should depend on domain ' +
        'models, not TypeORM entities. Domain port should expose domain types.',
      from: {
        path: '^src/modules/[^/]+/(application|controllers)/',
      },
      to: { path: '^src/entities/[^/]+\\.entity\\.ts$' },
    },
  ],

  options: {
    doNotFollow: {
      path: 'node_modules',
    },
    // `tsc` parser understands TypeScript syntax (including `import type`).
    // The default `acorn` parser silently drops type-only imports, which means
    // every rule guarding domain purity would never fire for type-only edges.
    parser: 'tsc',
    tsConfig: {
      fileName: 'tsconfig.json',
    },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
    },
  },
};
