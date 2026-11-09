/**
 * Jest-only CJS shim for `@nestjs/terminus/dist/health-indicator/microservice/grpc.health.js`.
 *
 * The upstream module reads `import.meta.dirname` to build the default gRPC
 * health-check `protoPath`. `import.meta` is a parse-time `SyntaxError` once the
 * ESM-only `@nestjs/terminus` package is transpiled to CommonJS for the Jest
 * runtime, so the module cannot be loaded at all.
 *
 * `import.meta.dirname` is the directory of the importing module, so the shim
 * resolves it to the real `grpc.health.js` directory instead of its own. The
 * bundled `protos/health.proto` therefore keeps resolving correctly.
 *
 * The behaviour mirrors the upstream module exactly; only `import.meta.dirname`
 * is substituted.
 *
 * The production build is unaffected: `nest build` bundles with webpack, which
 * handles the ESM package natively.
 */

import { join } from 'node:path';
import { Injectable, type OnApplicationShutdown, Scope } from '@nestjs/common';
import type { HealthIndicatorService } from '@nestjs/terminus';
import { assertPackages, loadPackage } from '@nestjs/terminus/dist/utils/checkPackage.util';
import { lastValueFrom } from 'rxjs';

/** Directory of the upstream `grpc.health.js` module. */
const UPSTREAM_DIR = join(
  __dirname,
  '..',
  '..',
  '..',
  'node_modules',
  '@nestjs',
  'terminus',
  'dist',
  'health-indicator',
  'microservice',
);

/**
 * The function to check whether the service is up or down
 */
export type HealthServiceCheck = (healthService: any, service: string) => Promise<any>;

export interface CheckGRPCServiceOptions {
  timeout?: number;
  healthServiceName?: string;
  healthServiceCheck?: HealthServiceCheck;
  [key: string]: unknown;
}

/**
 * The status of the request service
 * @internal
 */
export enum ServingStatus {
  UNKNOWN = 0,
  SERVING = 1,
  NOT_SERVING = 2,
  SERVICE_UNKNOWN = 3,
}

@Injectable({ scope: Scope.TRANSIENT })
export class GRPCHealthIndicator implements OnApplicationShutdown {
  /**
   * One client per result key, kept open across probes: a gRPC channel
   * references itself through its timers, so a new one per check leaks.
   */
  private readonly clients = new Map<string, any>();

  constructor(private readonly healthIndicatorService: HealthIndicatorService) {
    assertPackages(
      ['@nestjs/microservices', '@grpc/grpc-js', '@grpc/proto-loader'],
      this.constructor.name,
    );
  }

  onApplicationShutdown(): void {
    for (const client of this.clients.values()) {
      client.close();
    }
    this.clients.clear();
  }

  private async getClient(key: string, options: any): Promise<any> {
    let client = this.clients.get(key);
    if (!client) {
      const { ClientProxyFactory, Transport } = await loadPackage('@nestjs/microservices');
      const {
        timeout: _t,
        healthServiceName: _hS,
        healthServiceCheck: _hSC,
        ...grpcOptions
      } = options;
      client = ClientProxyFactory.create({
        transport: Transport.GRPC,
        options: grpcOptions,
      });
      this.clients.set(key, client);
    }
    return client;
  }

  checkService<Key extends string = string>(
    key: Key,
    service: string,
    options: CheckGRPCServiceOptions = {},
  ): any {
    const settings = {
      package: 'grpc.health.v1',
      protoPath: join(UPSTREAM_DIR, './protos/health.proto'),
      healthServiceCheck: (healthService: any, svc: string) =>
        lastValueFrom(healthService.check({ service: svc })),
      timeout: 1000,
      healthServiceName: 'Health',
      ...options,
    };
    return this.healthIndicatorService
      .check(key)
      .attempt(async () => {
        const client = await this.getClient(key, settings);
        const healthService = client.getService(settings.healthServiceName);
        const response = await settings.healthServiceCheck(healthService, service);
        const servingStatus = ServingStatus[response.status] ?? response.status;
        if (response.status !== ServingStatus.SERVING) {
          throw new Error(`serving status: ${servingStatus}`);
        }
        return { statusCode: response.status, servingStatus };
      })
      .withTimeout(settings.timeout);
  }
}
