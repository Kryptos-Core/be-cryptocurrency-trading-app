# Worker pool inventory (CPU-bound tasks)

> Last reviewed: 2026-09-07 — verified against `src/modules/`, `src/common/outbox/`, `src/ai-assistant/`, `src/blockchain/deposit-watcher/`, `src/system-config/`.

| Area | Task | Today | Recommendation |
|------|------|-------|------------------|
| Treasury | Ed25519 / secp256k1 key generation | Offloaded via Piscina (`crypto-account.worker`) | Keep; monitor `WorkerPool.run` span + `queueSize` |
| AI Assistant | Vilao LLM HTTP call (chat completions, embeddings) | Main thread (HTTP client); tokens streamed inline | Pool nếu p95 > 800ms trên prompt dài; cache theo `conversationId+messageHash` |
| Outbox | Relay `flushOnce` + `OutboxIntegrationSyncService` (read model + notifications, per-row tx) | Bull `outbox-relay` + Redis `outbox:relay:lock` | Scale consumers; idempotent side-effects; [ARCHITECTURE.md](ARCHITECTURE.md), [ARCHITECTURE_FULL_ROLLOUT.md](ARCHITECTURE_FULL_ROLLOUT.md) |
| Blockchain deposit watcher | Cursor-based on-chain poll (TronScan/Etherscan) + Postgres read model write | Bull `deposit-watcher` worker, single instance via Redis lock | Idempotent cursor bump; replay-safe |
| System config invalidation | Pub/sub `system-config:invalidate` handler | In-process subscriber | Single-flight reload; verify cache hit ratio > 80% |

Horizontal scale: prefer multiple Nest/Bull workers behind Redis-backed queues instead of Node `cluster` in-process when deploying containers.
