import { Injectable } from '@nestjs/common';

/**
 * Stub MetricsService for development.
 * All methods are no-ops that store metrics in memory for debugging.
 * 
 * TODO: Implement real metrics collection in production
 */
@Injectable()
export class MetricsService {
    private metrics = new Map<string, number>();

    incrementCounter(name: string, value = 1, tags?: Record<string, string>): void {
        const key = `${name}:${JSON.stringify(tags || {})}`;
        this.metrics.set(key, (this.metrics.get(key) || 0) + value);
    }

    setGauge(name: string, value: number, tags?: Record<string, string>): void {
        const key = `${name}:${JSON.stringify(tags || {})}`;
        this.metrics.set(key, value);
    }

    recordHistogram(name: string, value: number, tags?: Record<string, string>): void {
        const key = `${name}:${JSON.stringify(tags || {})}`;
        this.metrics.set(key, value);
    }

    async getAllMetrics(): Promise<Record<string, number>> {
        return Object.fromEntries(this.metrics);
    }
}
