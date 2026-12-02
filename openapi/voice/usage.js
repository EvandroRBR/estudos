const responseEndEvents = new Set(["response.completed", "response.incomplete", "response.failed"]);
const isCount = (value) => Number.isSafeInteger(value) && value >= 0;

export function createUsage() {
    return {
        voiceSeconds: null,
        voiceFinal: false,
        awaitingResponses: new Set(),
        responses: new Map(),
        unmatchedResponse: false,
    };
}

export function applyUsageEvent(usage, event) {
    if (event.type === "session.usage.updated" || event.type === "session.closed") {
        if (!usage.voiceFinal && isCount(event.usage?.seconds)) {
            usage.voiceSeconds = event.usage.seconds;
            usage.voiceFinal = event.type === "session.closed";
            return true;
        }
    }

    if (event.type === "session.delegation.created" && event.delegation?.target === "responses") {
        usage.awaitingResponses.add(event.delegation.id);
        return true;
    }

    if (event.type !== "response.event") return false;
    const nested = event.event;
    const terminal = responseEndEvents.has(nested?.type);
    if (!terminal && nested?.type !== "response.created") return false;

    const response = nested.response;
    if (!response?.id) {
        usage.unmatchedResponse = true;
        return true;
    }
    usage.awaitingResponses.delete(event.delegation_id);
    const previous = usage.responses.get(response.id);
    if (!previous || (terminal && !previous.usage)) {
        usage.responses.set(response.id, {
            model: response.model,
            tier: response.service_tier,
            usage: terminal ? response.usage : null,
        });
    }
    return true;
}

function priceResponse(response, rates) {
    const { usage, model, tier } = response;
    if (!usage || !model || (model !== rates.model && !model.startsWith(`${rates.model}-`))) return null;
    if (tier && tier !== "default") return null;

    const { input_tokens: input, output_tokens: output, input_tokens_details: details } = usage;
    const cached = details?.cached_tokens ?? 0;
    const writes = details?.cache_write_tokens_details;
    const written = details?.cache_write_tokens ?? (writes ? writes.ttl_30m_tokens + writes.ttl_12h_tokens : 0);
    const written12h = writes?.ttl_12h_tokens ?? 0;
    const written30m = writes?.ttl_30m_tokens ?? written;
    const uncached = input - cached - written;
    if (![input, output, cached, written, written12h, written30m, uncached].every(isCount) ||
        written !== written30m + written12h) return null;

    const longContext = input > rates.longContextThreshold;
    const inputMultiplier = longContext ? rates.longContextInputMultiplier : 1;
    const outputMultiplier = longContext ? rates.longContextOutputMultiplier : 1;
    const inputCost = uncached * rates.input * inputMultiplier / 1_000_000;
    const cacheCost = (cached * rates.cachedInput + written30m * rates.cacheWrite30m + written12h * rates.cacheWrite12h)
        * inputMultiplier / 1_000_000;
    const outputCost = output * rates.output * outputMultiplier / 1_000_000;
    return { uncached, cached, written, output, inputCost, cacheCost, outputCost };
}

export function summarizeUsage(usage, usdPerMinute, backendRates) {
    const backend = {
        responses: 0,
        uncached: 0,
        cached: 0,
        written: 0,
        output: 0,
        inputCost: 0,
        cacheCost: 0,
        outputCost: 0,
        partial: usage.awaitingResponses.size > 0 || usage.unmatchedResponse,
    };

    for (const response of usage.responses.values()) {
        const priced = priceResponse(response, backendRates);
        if (!priced) {
            backend.partial = true;
            continue;
        }
        backend.responses += 1;
        for (const key of Object.keys(priced)) backend[key] += priced[key];
    }

    backend.amount = backend.inputCost + backend.cacheCost + backend.outputCost;
    const voice = usage.voiceSeconds === null ? null : usage.voiceSeconds * usdPerMinute / 60;
    const total = voice === null && !backend.responses ? null : (voice ?? 0) + backend.amount;
    return { voice, backend, total, complete: usage.voiceFinal && !backend.partial };
}
