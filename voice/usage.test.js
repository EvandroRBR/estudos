import assert from "node:assert/strict";
import test from "node:test";
import { voiceConfig } from "../audio.ts";
import { applyUsageEvent, createUsage, summarizeUsage } from "./usage.js";

const modelRate = voiceConfig.models[0].activeUsdPerMinute;
const summarize = (usage) => summarizeUsage(usage, modelRate, voiceConfig.backend);
const voiceUpdate = (seconds) => ({ type: "session.usage.updated", usage: { seconds } });
const voiceClosed = (seconds) => ({ type: "session.closed", usage: { seconds } });

function delegated(type, usage, overrides) {
    return {
        type: "response.event",
        delegation_id: "delegation-1",
        event: {
            type,
            response: { id: "response-1", model: "gpt-6-luna", service_tier: "default", usage, ...overrides },
        },
    };
}

test("uses the latest cumulative duration and locks the final value", () => {
    const usage = createUsage();
    assert.equal(summarize(usage).total, null);
    applyUsageEvent(usage, voiceUpdate(15));
    assert.equal(summarize(usage).voice, 0.0125);
    applyUsageEvent(usage, voiceUpdate(24));
    applyUsageEvent(usage, voiceClosed(30));
    applyUsageEvent(usage, voiceUpdate(40));
    assert.equal(summarize(usage).total, 0.025);
    assert.equal(summarize(usage).complete, true);
});

test("keeps reported usage partial when the connection closes without a final duration", () => {
    const usage = createUsage();
    applyUsageEvent(usage, voiceUpdate(24));
    applyUsageEvent(usage, { type: "session.closed" });
    assert.ok(Math.abs(summarize(usage).total - 0.02) < 1e-12);
    assert.equal(summarize(usage).complete, false);
});

test("prices cached, uncached and output tokens and deduplicates terminal responses", () => {
    const usage = createUsage();
    applyUsageEvent(usage, {
        type: "session.delegation.created", delegation: { target: "responses", id: "delegation-1" },
    });
    applyUsageEvent(usage, delegated("response.created"));
    assert.equal(summarize(usage).backend.partial, true);
    const response = delegated("response.completed", {
        input_tokens: 2_000,
        input_tokens_details: { cached_tokens: 1_000, cache_write_tokens: 200 },
        output_tokens: 200,
        output_tokens_details: { reasoning_tokens: 50 },
    });
    applyUsageEvent(usage, response);
    applyUsageEvent(usage, response);
    applyUsageEvent(usage, voiceClosed(30));
    const { backend, total, complete } = summarize(usage);
    assert.equal(backend.responses, 1);
    assert.equal(backend.uncached, 800);
    assert.equal(backend.cached, 1_000);
    assert.equal(backend.written, 200);
    assert.equal(backend.output, 200);
    assert.ok(Math.abs(backend.amount - 0.000215) < 1e-12);
    assert.ok(Math.abs(total - 0.025215) < 1e-12);
    assert.equal(complete, true);
});

test("keeps unsettled delegations partial even after receiving final voice usage", () => {
    const usage = createUsage();
    applyUsageEvent(usage, delegated("response.incomplete"));
    applyUsageEvent(usage, voiceClosed(30));
    assert.equal(summarize(usage).backend.partial, true);
    assert.equal(summarize(usage).complete, false);
});

test("uses the documented long-context and cache lifetime rates", () => {
    const usage = createUsage();
    applyUsageEvent(usage, delegated("response.incomplete", {
        input_tokens: 300_000,
        input_tokens_details: {
            cached_tokens: 200_000,
            cache_write_tokens: 40_000,
            cache_write_tokens_details: { ttl_30m_tokens: 20_000, ttl_12h_tokens: 20_000 },
        },
        output_tokens: 1_000,
    }));
    const { backend } = summarize(usage);
    assert.equal(backend.inputCost, 0.012);
    assert.equal(backend.cacheCost, 0.019);
    assert.equal(backend.outputCost, 0.00075);
});
