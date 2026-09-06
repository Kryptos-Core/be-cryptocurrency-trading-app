# 2026-09-06 — Go services removed (archive)

This folder contains historical documentation for the Go services that lived
inside `be-cryptocurrency-trading-app/go-services/`:

- `market-aggregator`
- `matching-engine` (with shadow-mode and reconciliation tooling)
- `public-ws-gateway`

These services (and their NestJS-side integration glue: `GoRolloutReadinessService`,
`PublicWsPayloadParityService`, `GoAggregatorPriceFeedService`,
`MatchingShadowReconciliationUseCase`, `MatchingEngineRoutingPolicy`,
`OrdersMatchingShadowMetricsCollectorService`, etc.) were intentionally removed
on 2026-09-06. The matching engine, ticker aggregator and public WebSocket are
now served exclusively by the NestJS TypeScript codebase.

The documents in this folder are kept only for historical reference and should
not be used to drive new decisions. The rollout, traffic and matching
guardrails described here are obsolete.

## Files in this archive

- `GO_SERVICES_PRODUCTION_ROLLOUT.md` — phased rollout plan
- `GO_REAL_TRAFFIC_AND_MUTATION_PLAN.md` — real-traffic validation plan
- `GO_PUBLIC_WS_ROLLOUT_RUNBOOK.md` — public WebSocket rollout runbook
- `2026-07-28-MULTI_DATABASE_TS_GO_ROADMAP.md` — multi-database TS/Go roadmap
- `2026-07-28-GO_SHADOW_MATCHING_PLAN.md` — shadow matching plan
