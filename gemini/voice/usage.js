const isCount = (value) => Number.isSafeInteger(value) && value >= 0;

function sumByModality(details) {
    if (!Array.isArray(details) || details.length === 0) return null;
    let audio = 0;
    let text = 0;
    let valid = false;

    for (const item of details) {
        if (!item || !isCount(item.tokenCount)) continue;
        valid = true;
        const modality = String(item.modality ?? "").toUpperCase();
        if (modality === "AUDIO") {
            audio += item.tokenCount;
        } else {
            text += item.tokenCount;
        }
    }

    return valid ? { audio, text } : null;
}

function parseUsageSnapshot(metadata) {
    if (!metadata || typeof metadata !== "object") return null;

    const promptTotal = isCount(metadata.promptTokenCount) ? metadata.promptTokenCount : 0;
    const responseTotal = isCount(metadata.responseTokenCount)
        ? metadata.responseTokenCount
        : (isCount(metadata.candidatesTokenCount) ? metadata.candidatesTokenCount : 0);
    const thoughts = isCount(metadata.thoughtsTokenCount) ? metadata.thoughtsTokenCount : 0;
    const cachedTotal = isCount(metadata.cachedContentTokenCount) ? metadata.cachedContentTokenCount : 0;

    let inferredModality = false;

    const promptDetails = sumByModality(metadata.promptTokensDetails);
    let audioInput = 0;
    let textInput = 0;
    if (promptDetails) {
        audioInput = promptDetails.audio;
        textInput = promptDetails.text;
        const accounted = audioInput + textInput;
        if (promptTotal > accounted) {
            audioInput += promptTotal - accounted;
        }
    } else if (promptTotal > 0) {
        audioInput = promptTotal;
        inferredModality = true;
    }

    const cacheDetails = sumByModality(metadata.cacheTokensDetails);
    let cachedAudioInput = 0;
    let cachedTextInput = 0;
    if (cacheDetails) {
        cachedAudioInput = Math.min(cacheDetails.audio, audioInput);
        cachedTextInput = Math.min(cacheDetails.text, textInput);
    } else if (cachedTotal > 0) {
        cachedAudioInput = Math.min(cachedTotal, audioInput);
        cachedTextInput = Math.min(cachedTotal - cachedAudioInput, textInput);
    }
    audioInput = Math.max(0, audioInput - cachedAudioInput);
    textInput = Math.max(0, textInput - cachedTextInput);

    const outputDetails = sumByModality(metadata.responseTokensDetails ?? metadata.candidatesTokensDetails);
    let audioOutput = 0;
    let textOutput = 0;
    if (outputDetails) {
        audioOutput = outputDetails.audio;
        textOutput = outputDetails.text;
    } else if (responseTotal > 0) {
        audioOutput = responseTotal;
        inferredModality = true;
    }

    const hasAnyTokens =
        audioInput > 0 ||
        textInput > 0 ||
        cachedAudioInput > 0 ||
        cachedTextInput > 0 ||
        audioOutput > 0 ||
        textOutput > 0 ||
        thoughts > 0;

    if (!hasAnyTokens) return null;

    return {
        audioInput,
        textInput,
        cachedAudioInput,
        cachedTextInput,
        audioOutput,
        textOutput,
        thoughts,
        inferredModality,
    };
}

export function createUsage() {
    return {
        committedTurns: [],
        pendingTurn: null,
        inputAudioSeconds: 0,
        outputAudioSeconds: 0,
        finalized: false,
    };
}

export function applyUsageMetadata(usage, metadata) {
    const snapshot = parseUsageSnapshot(metadata);
    if (!snapshot) return false;
    usage.pendingTurn = snapshot;
    return true;
}

export function commitTurnUsage(usage) {
    if (!usage.pendingTurn) return false;
    usage.committedTurns.push(usage.pendingTurn);
    usage.pendingTurn = null;
    return true;
}

export function finalizeUsage(usage) {
    commitTurnUsage(usage);
    usage.finalized = true;
}

export function addAudioDuration(usage, direction, byteLength, sampleRate) {
    if (!Number.isFinite(byteLength) || byteLength <= 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
        return;
    }
    // PCM 16-bit mono = 2 bytes per sample
    const seconds = byteLength / (sampleRate * 2);
    if (direction === "input") {
        usage.inputAudioSeconds += seconds;
    } else {
        usage.outputAudioSeconds += seconds;
    }
}

export function summarizeUsage(usage, pricing) {
    const turns = usage.pendingTurn
        ? [...usage.committedTurns, usage.pendingTurn]
        : usage.committedTurns;

    const totals = {
        turns: turns.length,
        audioInput: 0,
        textInput: 0,
        cachedAudioInput: 0,
        cachedTextInput: 0,
        audioOutput: 0,
        textOutput: 0,
        thoughts: 0,
        inferredModality: false,
    };

    for (const turn of turns) {
        totals.audioInput += turn.audioInput;
        totals.textInput += turn.textInput;
        totals.cachedAudioInput += turn.cachedAudioInput;
        totals.cachedTextInput += turn.cachedTextInput;
        totals.audioOutput += turn.audioOutput;
        totals.textOutput += turn.textOutput;
        totals.thoughts += turn.thoughts;
        if (turn.inferredModality) totals.inferredModality = true;
    }

    const cachedMultiplier = pricing.cachedInputMultiplier ?? 0.1;
    const audioInputCost = (totals.audioInput * pricing.audioInputPerMillion) / 1_000_000;
    const textInputCost = (totals.textInput * pricing.textInputPerMillion) / 1_000_000;
    const cachedInputCost =
        ((totals.cachedAudioInput * pricing.audioInputPerMillion) +
            (totals.cachedTextInput * pricing.textInputPerMillion)) *
        cachedMultiplier /
        1_000_000;
    const audioOutputCost = (totals.audioOutput * pricing.audioOutputPerMillion) / 1_000_000;
    const textOutputCost = ((totals.textOutput + totals.thoughts) * pricing.textOutputPerMillion) / 1_000_000;

    const inputCost = audioInputCost + textInputCost + cachedInputCost;
    const outputCost = audioOutputCost + textOutputCost;
    const hasUsage = totals.turns > 0;
    const total = hasUsage ? inputCost + outputCost : null;

    return {
        ...totals,
        audioInputCost,
        textInputCost,
        cachedInputCost,
        audioOutputCost,
        textOutputCost,
        inputCost,
        outputCost,
        total,
        hasUsage,
        complete: usage.finalized && hasUsage,
        inputAudioSeconds: usage.inputAudioSeconds,
        outputAudioSeconds: usage.outputAudioSeconds,
    };
}
