import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { ClickHouseAuditConsumerService } from './clickhouse-audit-consumer.service';
import { IntegrationOutbox } from '@/entities/integration-outbox.entity';
import { MetricsService } from '@/telemetry/metrics.service';
import { CircuitBreakerState } from '@/common/outbox/circuit-breaker';

function makeRow(overrides: Partial<IntegrationOutbox> = {}): IntegrationOutbox {
  const row = new IntegrationOutbox();
  row.id = 'test-event-id';
  row.aggregate_type = 'TestAggregate';
  row.aggregate_id = 'test-agg-id';
  row.event_type = 'TestEventType';
  row.payload = { key: 'value' };
  row.occurred_at = new Date('2026-01-01T00:00:00.000Z');
  row.published_at = new Date('2026-01-01T00:01:00.000Z');
  row.schema_version = 1;
  row.correlation_id = null;
  row.partition_key = null;
  Object.assign(row, overrides);
  return row;
}

describe('ClickHouseAuditConsumerService', () => {
  let service: ClickHouseAuditConsumerService;
  let metricsService: { [key: string]: jest.Mock };
  let fetchMock: jest.Mock;

  /**
   * Build a fetch Response mock.
   * ClickHouse returns an EMPTY body for INSERT/DDL and a plain-text body for
   * SELECT, so the service reads `text()` and parses it only when non-empty.
   */
  const okResponse = (body = '') =>
    ({
      ok: true,
      status: 200,
      text: async () => body,
      json: async () => (body.trim() === '' ? null : JSON.parse(body)),
    }) as unknown as Response;

  const errorResponse = (status: number, body: string) =>
    ({
      ok: false,
      status,
      text: async () => body,
    }) as unknown as Response;

  const buildDataSource = (rows: IntegrationOutbox[] = []) =>
    ({
      transaction: jest.fn(async (fn: (em: unknown) => Promise<unknown>) => {
        const em = {
          createQueryBuilder: () => ({
            where: () => ({
              andWhere: () => ({
                orderBy: () => ({
                  take: () => ({
                    getMany: async () => rows,
                  }),
                }),
              }),
            }),
          }),
        };
        return fn(em);
      }),
    }) as unknown as DataSource;

  const configService = {
    get: jest.fn((key: string) => {
      switch (key) {
        case 'ANALYTICS_ENABLED':
          return 'true';
        case 'CLICKHOUSE_URL':
          return 'http://localhost:8123';
        case 'CLICKHOUSE_USER':
          return 'default';
        case 'CLICKHOUSE_PASSWORD':
          return '';
        case 'CLICKHOUSE_DB':
          return 'analytics';
        default:
          return undefined;
      }
    }),
  };

  beforeEach(() => {
    fetchMock = jest.fn();
    global.fetch = fetchMock;

    metricsService = {
      incrementClickHouseAuditProcessed: jest.fn(),
      incrementClickHouseAuditFailed: jest.fn(),
    };
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const createService = async (ds: DataSource) => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        ClickHouseAuditConsumerService,
        { provide: DataSource, useValue: ds },
        { provide: ConfigService, useValue: configService },
        { provide: MetricsService, useValue: metricsService },
      ],
    }).compile();

    return moduleRef.get(ClickHouseAuditConsumerService);
  };

  describe('transformToAuditEvent', () => {
    it('serializes object payload to JSON string', async () => {
      const ds = buildDataSource();
      service = await createService(ds);

      const row = makeRow({ payload: { nested: { data: true } } });
      const result = service['transformToAuditEvent'](row);

      expect(result.payload).toBe('{"nested":{"data":true}}');
    });

    it('keeps string payload as-is', async () => {
      const ds = buildDataSource();
      service = await createService(ds);

      // Simulate a scenario where payload is stored as pre-serialized string
      // (edge case for backward compatibility)
      const row = makeRow({
        payload: '{"already":"serialized"}' as unknown as Record<string, unknown>,
      });
      const result = service['transformToAuditEvent'](row);

      expect(result.payload).toBe('{"already":"serialized"}');
    });

    it('maps all fields correctly', async () => {
      const ds = buildDataSource();
      service = await createService(ds);

      const row = makeRow({
        id: 'evt-123',
        aggregate_type: 'Order',
        aggregate_id: 'order-456',
        event_type: 'OrderPlaced',
        schema_version: 2,
        correlation_id: 'corr-789',
        partition_key: 'user-001',
        payload: '{"amount":100}' as unknown as Record<string, unknown>,
      });
      const result = service['transformToAuditEvent'](row);

      expect(result.event_id).toBe('evt-123');
      expect(result.aggregate_type).toBe('Order');
      expect(result.aggregate_id).toBe('order-456');
      expect(result.event_type).toBe('OrderPlaced');
      expect(result.schema_version).toBe(2);
      expect(result.correlation_id).toBe('corr-789');
      expect(result.partition_key).toBe('user-001');
      expect(result.payload).toBe('{"amount":100}');
      expect(result.producer).toBe('be-cryptocurrency-trading-app');
      expect(result.occurred_at).toEqual(new Date('2026-01-01T00:00:00.000Z'));
      expect(result.ingested_at).toBeInstanceOf(Date);
    });
  });

  describe('isEnabled', () => {
    it('returns true when ANALYTICS_ENABLED=true and ClickHouse is configured', async () => {
      const ds = buildDataSource();
      service = await createService(ds);

      expect(service.isEnabled()).toBe(true);
    });

    it('returns false when ANALYTICS_ENABLED is not true', async () => {
      const localConfig = {
        get: jest.fn((key: string) => {
          if (key === 'ANALYTICS_ENABLED') return 'false';
          if (key === 'CLICKHOUSE_URL') return 'http://localhost:8123';
          if (key === 'CLICKHOUSE_USER') return 'default';
          return undefined;
        }),
      };
      const moduleRef = await Test.createTestingModule({
        providers: [
          ClickHouseAuditConsumerService,
          { provide: DataSource, useValue: buildDataSource() },
          { provide: ConfigService, useValue: localConfig },
          { provide: MetricsService, useValue: metricsService },
        ],
      }).compile();
      service = moduleRef.get(ClickHouseAuditConsumerService);

      expect(service.isEnabled()).toBe(false);
    });

    it('returns false when ClickHouse URL is missing', async () => {
      const localConfig = {
        get: jest.fn((key: string) => {
          if (key === 'ANALYTICS_ENABLED') return 'true';
          if (key === 'CLICKHOUSE_URL') return undefined;
          return undefined;
        }),
      };
      const moduleRef = await Test.createTestingModule({
        providers: [
          ClickHouseAuditConsumerService,
          { provide: DataSource, useValue: buildDataSource() },
          { provide: ConfigService, useValue: localConfig },
          { provide: MetricsService, useValue: metricsService },
        ],
      }).compile();
      service = moduleRef.get(ClickHouseAuditConsumerService);

      expect(service.isEnabled()).toBe(false);
    });

    it('returns false when CLICKHOUSE_DB is missing (no wrong-database fallback)', async () => {
      const localConfig = {
        get: jest.fn((key: string) => {
          if (key === 'ANALYTICS_ENABLED') return 'true';
          if (key === 'CLICKHOUSE_URL') return 'http://localhost:8123';
          if (key === 'CLICKHOUSE_USER') return 'default';
          if (key === 'CLICKHOUSE_DB') return undefined;
          return undefined;
        }),
      };
      const moduleRef = await Test.createTestingModule({
        providers: [
          ClickHouseAuditConsumerService,
          { provide: DataSource, useValue: buildDataSource() },
          { provide: ConfigService, useValue: localConfig },
          { provide: MetricsService, useValue: metricsService },
        ],
      }).compile();
      service = moduleRef.get(ClickHouseAuditConsumerService);

      expect(service.isEnabled()).toBe(false);
    });
  });

  describe('DateTime64 wire format', () => {
    it('formats occurred_at and ingested_at without the ISO trailing Z', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse());

      const row = makeRow({ occurred_at: new Date('2026-01-01T00:00:00.000Z') });
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      const [, opts] = fetchMock.mock.calls[0];
      // ClickHouse's JSONEachRow parser rejects the trailing 'Z' with Code: 27.
      expect(opts.body).toContain('"occurred_at":"2026-01-01 00:00:00.000"');
      expect(opts.body).not.toContain('"occurred_at":"2026-01-01T00:00:00.000Z"');
      expect(opts.body).toMatch(/"ingested_at":"\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}"/);
    });
  });

  describe('insertToClickHouse - SQL injection prevention', () => {
    it('escapes single quote in payload via JSON.stringify', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse());

      const row = makeRow({ payload: { sql: "test'; DROP TABLE users; --" } });
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      const [, opts] = fetchMock.mock.calls[0];
      expect(opts.body).toContain("test'; DROP TABLE users; --");
      expect(opts.body).not.toContain("test''; DROP TABLE users; --"); // JSON.stringify escapes differently
    });

    it('escapes double quote in payload via JSON.stringify', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse());

      const row = makeRow({ payload: { sql: 'test" OR 1=1 --' } });
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      const [, opts] = fetchMock.mock.calls[0];
      // JSON.stringify escapes " as \"
      expect(opts.body).toContain('\\"');
    });

    it('escapes backslash in payload via JSON.stringify', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse());

      const row = makeRow({ payload: { path: 'C:\\Windows\\System32' } });
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      const [, opts] = fetchMock.mock.calls[0];
      // JSON.stringify escapes \ as \\
      expect(opts.body).toContain('\\\\');
    });

    it('escapes newline characters in payload via JSON.stringify', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse());

      const row = makeRow({ payload: { multiline: 'line1\nline2\rline3' } });
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      const [, opts] = fetchMock.mock.calls[0];
      expect(opts.body).toContain('\\n');
      expect(opts.body).toContain('\\r');
    });

    it('escapes unicode and emoji characters correctly', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse());

      const row = makeRow({ payload: { emoji: '🎉', chinese: '中文测试', arabic: 'مرحبا' } });
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      const [, opts] = fetchMock.mock.calls[0];
      expect(opts.body).toContain('🎉');
      expect(opts.body).toContain('中文测试');
      expect(opts.body).toContain('مرحبا');
    });

    it('escapes SQL injection attempt in event_type field', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse());

      const row = makeRow({ event_type: "'; DELETE FROM users; --" });
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      const [, opts] = fetchMock.mock.calls[0];
      expect(opts.body).toContain("'; DELETE FROM users; --");
    });

    it('escapes SQL injection attempt in aggregate_id field', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse());

      const row = makeRow({ aggregate_id: "agg' UNION SELECT * FROM secrets--" });
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      const [, opts] = fetchMock.mock.calls[0];
      expect(opts.body).toContain("agg' UNION SELECT * FROM secrets--");
    });

    it('escapes control characters (null bytes) via JSON.stringify', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse());

      const row = makeRow({ payload: { data: 'before\0after' } });
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      const [, opts] = fetchMock.mock.calls[0];
      // JSON.stringify escapes \0 as \\u0000
      expect(opts.body).toContain('\\u0000');
    });

    it('handles empty string payload correctly', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse());

      const row = makeRow({ payload: '' as unknown as Record<string, unknown> });
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      const [, opts] = fetchMock.mock.calls[0];
      expect(opts.body).toContain('payload');
      expect(opts.body).toContain('""');
    });

    it('handles deeply nested object payload', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse());

      const nestedPayload = {
        level1: {
          level2: {
            level3: {
              value: "'; DROP TABLE --",
            },
          },
        },
      };
      const row = makeRow({ payload: nestedPayload });
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      const [, opts] = fetchMock.mock.calls[0];
      expect(opts.body).toContain("'; DROP TABLE --");
    });
  });

  describe('insertToClickHouse - data integrity', () => {
    it('uses JSONEachRow format for ClickHouse insert', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse());

      const row = makeRow({ id: 'evt-001', event_type: 'TestEvent' });
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      const [url, opts] = fetchMock.mock.calls[0];
      // Query should be in URL (URL-encoded), body contains the JSON data
      expect(url).toContain('INSERT%20INTO%20analytics.event_audit_log%20FORMAT%20JSONEachRow');
      expect(opts.body).toContain('{"event_id":"evt-001"');
      expect(opts.body).toContain('"event_type":"TestEvent"');
    });

    it('sends multiple rows as newline-delimited JSON', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse());

      const row1 = service['transformToAuditEvent'](makeRow({ id: 'evt-001' }));
      const row2 = service['transformToAuditEvent'](makeRow({ id: 'evt-002' }));
      await service['insertToClickHouse']([row1, row2]);

      const [, opts] = fetchMock.mock.calls[0];
      const lines = opts.body.split('\n');
      expect(lines).toHaveLength(2);
      expect(lines[0]).toContain('"event_id":"evt-001"');
      expect(lines[1]).toContain('"event_id":"evt-002"');
    });

    it('returns early with zero counts when events array is empty', async () => {
      const ds = buildDataSource();
      service = await createService(ds);

      const result = await service['insertToClickHouse']([]);

      expect(result).toEqual({ processed: 0, failed: 0 });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('increments processed metric on success', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse());

      const row = makeRow();
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      expect(metricsService.incrementClickHouseAuditProcessed).toHaveBeenCalledWith(1);
    });

    it('increments failed metric on HTTP error', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(errorResponse(500, 'Server error'));

      const row = makeRow();
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      expect(metricsService.incrementClickHouseAuditFailed).toHaveBeenCalledWith(1);
    });

    it('does not make HTTP request when clickhouseConfig is null', async () => {
      const localConfig = {
        get: jest.fn((key: string) => {
          if (key === 'ANALYTICS_ENABLED') return 'true';
          if (key === 'CLICKHOUSE_URL') return undefined; // Missing config
          return undefined;
        }),
      };
      const moduleRef = await Test.createTestingModule({
        providers: [
          ClickHouseAuditConsumerService,
          { provide: DataSource, useValue: buildDataSource() },
          { provide: ConfigService, useValue: localConfig },
          { provide: MetricsService, useValue: metricsService },
        ],
      }).compile();
      service = moduleRef.get(ClickHouseAuditConsumerService);

      const row = makeRow();
      // With null config, insertToClickHouse returns { processed: 0, failed: 0 }
      // (early return guard, no HTTP request made)
      const result = await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      expect(result.processed).toBe(0);
      expect(result.failed).toBe(0);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('insertToClickHouse - circuit breaker', () => {
    it('logs the first failure with an error and suppresses repeats with a warning', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      const errorSpy = jest.spyOn(service['logger'], 'error').mockImplementation(() => undefined);
      const warnSpy = jest.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);
      fetchMock.mockResolvedValue(errorResponse(500, 'Server error'));

      const row = makeRow();
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      // First failure is a full error; the repeat is downgraded to a warning
      // so a down ClickHouse does not flood the log on every poll.
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalled();
      expect(warnSpy.mock.calls[0][0]).toContain('failure #2');
    });

    it('records success and resets the failure counter', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      jest.spyOn(service['logger'], 'error').mockImplementation(() => undefined);
      jest.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);
      fetchMock.mockResolvedValueOnce(errorResponse(500, 'Server error'));
      fetchMock.mockResolvedValueOnce(okResponse());

      const row = makeRow();
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      expect(service['circuitBreaker'].getState()).toBe(CircuitBreakerState.CLOSED);
    });

    it('surfaces error.cause so network failures are diagnosable', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      const errorSpy = jest.spyOn(service['logger'], 'error').mockImplementation(() => undefined);
      // Node's fetch() rejects with a generic TypeError("fetch failed"); the
      // actionable detail (ECONNREFUSED, ETIMEDOUT, ...) is only in `cause`.
      fetchMock.mockRejectedValue(
        Object.assign(new TypeError('fetch failed'), {
          cause: new Error('connect ECONNREFUSED 127.0.0.1:8123'),
        }),
      );

      const row = makeRow();
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy.mock.calls[0][0]).toContain('fetch failed');
      expect(errorSpy.mock.calls[0][0]).toContain('connect ECONNREFUSED 127.0.0.1:8123');
    });

    it('includes the cause in the suppressed warning as well', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      jest.spyOn(service['logger'], 'error').mockImplementation(() => undefined);
      const warnSpy = jest.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);
      fetchMock.mockRejectedValue(
        Object.assign(new TypeError('fetch failed'), {
          cause: new Error('connect ECONNREFUSED 127.0.0.1:8123'),
        }),
      );

      const row = makeRow();
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      expect(warnSpy.mock.calls[0][0]).toContain('failure #2');
      expect(warnSpy.mock.calls[0][0]).toContain('connect ECONNREFUSED 127.0.0.1:8123');
    });

    it('omits the cause segment when the error carries no cause', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      const errorSpy = jest.spyOn(service['logger'], 'error').mockImplementation(() => undefined);
      fetchMock.mockRejectedValue(new Error('boom'));

      const row = makeRow();
      await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      expect(errorSpy.mock.calls[0][0]).toBe('ClickHouse insert failed: boom');
    });
  });

  describe('queryClickHouse', () => {
    it('sends query in body when no body parameter provided (SELECT)', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse('1'));

      await service['queryClickHouse']('SELECT 1');

      const [url, opts] = fetchMock.mock.calls[0];
      // Query is carried in the `query` URL parameter; the body mirrors it.
      expect(url).toContain('query=SELECT%201');
      expect(opts.body).toBe('SELECT 1');
    });

    it('sends query in URL and body separately when body parameter provided (INSERT)', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse());

      await service['queryClickHouse']('INSERT INTO test FORMAT JSONEachRow', '{"a":1}');

      const [url, opts] = fetchMock.mock.calls[0];
      // Query should be in URL (URL-encoded), body contains JSON data
      expect(url).toContain('INSERT%20INTO%20test%20FORMAT%20JSONEachRow');
      expect(opts.body).toBe('{"a":1}');
    });

    it('does not send the unsupported default_database URL parameter', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse('1'));

      await service['queryClickHouse']('SELECT 1');

      const [url] = fetchMock.mock.calls[0];
      // ClickHouse rejects `default_database` with UNKNOWN_SETTING (Code: 115).
      expect(url).not.toContain('default_database');
    });

    it('selects the database via the X-ClickHouse-Database header', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse('1'));

      await service['queryClickHouse']('SELECT 1');

      const [, opts] = fetchMock.mock.calls[0];
      expect(opts.headers['X-ClickHouse-Database']).toBe('analytics');
    });

    it('does not throw on the empty response body returned by INSERT', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      // ClickHouse answers INSERT ... FORMAT JSONEachRow with HTTP 200 and an
      // EMPTY body. Parsing it as JSON would throw "Unexpected end of JSON input".
      fetchMock.mockResolvedValueOnce(okResponse(''));

      await expect(
        service['queryClickHouse']('INSERT INTO t FORMAT JSONEachRow', '{"a":1}'),
      ).resolves.toBeNull();
    });

    it('treats a successful INSERT as processed', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse(''));

      const row = makeRow();
      const result = await service['insertToClickHouse']([service['transformToAuditEvent'](row)]);

      expect(result).toEqual({ processed: 1, failed: 0 });
      expect(metricsService.incrementClickHouseAuditProcessed).toHaveBeenCalledWith(1);
    });

    it('throws error when HTTP response is not ok', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(errorResponse(400, 'Syntax error'));

      await expect(service['queryClickHouse']('INVALID QUERY')).rejects.toThrow(
        'ClickHouse query failed: 400 Syntax error',
      );
    });

    it('throws error when clickhouseConfig is null', async () => {
      const ds = buildDataSource();
      const localConfig = {
        get: jest.fn((key: string) => {
          if (key === 'ANALYTICS_ENABLED') return 'true';
          if (key === 'CLICKHOUSE_URL') return undefined;
          return undefined;
        }),
      };
      const moduleRef = await Test.createTestingModule({
        providers: [
          ClickHouseAuditConsumerService,
          { provide: DataSource, useValue: ds },
          { provide: ConfigService, useValue: localConfig },
          { provide: MetricsService, useValue: metricsService },
        ],
      }).compile();
      service = moduleRef.get(ClickHouseAuditConsumerService);

      await expect(service['queryClickHouse']('SELECT 1')).rejects.toThrow(
        'ClickHouse not configured',
      );
    });
  });

  describe('processAuditEvents', () => {
    it('returns early when disabled', async () => {
      const localConfig = {
        get: jest.fn((key: string) => {
          if (key === 'ANALYTICS_ENABLED') return 'false';
          return undefined;
        }),
      };
      const moduleRef = await Test.createTestingModule({
        providers: [
          ClickHouseAuditConsumerService,
          { provide: DataSource, useValue: buildDataSource() },
          { provide: ConfigService, useValue: localConfig },
          { provide: MetricsService, useValue: metricsService },
        ],
      }).compile();
      service = moduleRef.get(ClickHouseAuditConsumerService);

      const result = await service.processAuditEvents();

      expect(result).toEqual({ processed: 0, failed: 0 });
    });

    it('returns early when no events found', async () => {
      const ds = buildDataSource([]);
      service = await createService(ds);

      const result = await service.processAuditEvents();

      expect(result).toEqual({ processed: 0, failed: 0 });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('processes events successfully', async () => {
      const row = makeRow({ id: 'evt-processed' });
      const ds = buildDataSource([row]);
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse());

      const result = await service.processAuditEvents(100);

      expect(result.processed).toBe(1);
      expect(result.failed).toBe(0);
      expect(metricsService.incrementClickHouseAuditProcessed).toHaveBeenCalledWith(1);
    });
  });

  describe('getHealth', () => {
    it('returns healthy when ClickHouse is configured', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce(okResponse('1'));

      const result = await service.getHealth();

      expect(result).toEqual({ healthy: true });
    });

    it('returns unhealthy when disabled', async () => {
      const localConfig = {
        get: jest.fn((key: string) => {
          if (key === 'ANALYTICS_ENABLED') return 'false';
          return undefined;
        }),
      };
      const moduleRef = await Test.createTestingModule({
        providers: [
          ClickHouseAuditConsumerService,
          { provide: DataSource, useValue: buildDataSource() },
          { provide: ConfigService, useValue: localConfig },
          { provide: MetricsService, useValue: metricsService },
        ],
      }).compile();
      service = moduleRef.get(ClickHouseAuditConsumerService);

      const result = await service.getHealth();

      expect(result).toEqual({ healthy: false, error: 'ClickHouse not enabled' });
    });

    it('returns unhealthy with error message when query fails', async () => {
      const ds = buildDataSource();
      service = await createService(ds);
      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: async () => 'Connection refused',
      });

      const result = await service.getHealth();

      expect(result).toEqual({
        healthy: false,
        error: 'ClickHouse query failed: 500 Connection refused',
      });
    });
  });
});
