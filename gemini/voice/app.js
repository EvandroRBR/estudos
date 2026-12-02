import {
    addAudioDuration,
    applyUsageMetadata,
    commitTurnUsage,
    createUsage,
    finalizeUsage,
    summarizeUsage,
} from "./usage.js";

const fields = Object.fromEntries([
    "settings", "options", "model", "voice", "model-description", "start", "stop", "status",
    "recordings", "model-recording", "model-audio", "model-download",
    "user-recording", "user-audio", "user-download",
    "total", "measurement", "input-cost", "output-cost", "audio-duration", "tokens",
    "rates", "pricing-link",
    "copy-transcript", "clear-transcript", "transcript-empty", "transcript",
    "session-total", "empty", "history",
].map((id) => [id, document.getElementById(id)]));

const usd = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
});
const integer = new Intl.NumberFormat("pt-BR");
const decimal = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dollars = (value) => (value === null ? "—" : usd.format(value));
const seconds = (value) => `${decimal.format(value)} s`;

let config;
let active;
let cumulativeSpent = 0;
let transcriptEntries = [];
let activeTranscriptRole = null;
let modelAudioUrl = null;
let userAudioUrl = null;

function setStatus(message, error = false) {
    fields.status.textContent = message;
    fields.status.dataset.error = String(error);
}

function updateControls() {
    fields.options.disabled = !config || Boolean(active);
    fields.start.disabled = fields.options.disabled;
    fields.stop.disabled = !active || active.closing;
    fields.stop.textContent = active && !active.ready ? "Cancelar" : "Encerrar";
}

function updateTranscriptButtons() {
    const hasEntries = transcriptEntries.length > 0;
    fields["copy-transcript"].disabled = !hasEntries;
    fields["clear-transcript"].disabled = !hasEntries || Boolean(active);
    fields["transcript-empty"].hidden = hasEntries;
}

function clearTranscript() {
    transcriptEntries = [];
    activeTranscriptRole = null;
    fields.transcript.replaceChildren();
    updateTranscriptButtons();
}

function appendTranscript(role, chunk, finished = false) {
    if (!chunk) return;

    const last = transcriptEntries[transcriptEntries.length - 1];
    if (last && activeTranscriptRole === role) {
        last.text += chunk;
        last.textEl.textContent = last.text;
    } else {
        const container = document.createElement("div");
        container.className = "turn";
        container.dataset.role = role;

        const speaker = document.createElement("span");
        speaker.className = "turn-speaker";
        speaker.textContent = role === "user" ? "Você" : "Gemini";

        const textEl = document.createElement("div");
        textEl.className = "turn-text";
        textEl.textContent = chunk;

        container.append(speaker, textEl);
        fields.transcript.append(container);

        transcriptEntries.push({ role, text: chunk, textEl });
        activeTranscriptRole = role;
    }

    if (finished) {
        activeTranscriptRole = null;
    }

    fields.transcript.scrollTop = fields.transcript.scrollHeight;
    updateTranscriptButtons();
}

function closeTranscriptTurn() {
    activeTranscriptRole = null;
}

function base64ToBytes(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

function parseSampleRate(mimeType, fallback) {
    const match = typeof mimeType === "string" ? /rate=(\d+)/i.exec(mimeType) : null;
    const rate = match ? Number.parseInt(match[1], 10) : NaN;
    return Number.isFinite(rate) && rate > 0 ? rate : fallback;
}

function buildWavBlob(chunks, sampleRate) {
    const dataLength = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
    const header = new ArrayBuffer(44);
    const view = new DataView(header);
    const writeString = (offset, value) => {
        for (let i = 0; i < value.length; i += 1) {
            view.setUint8(offset + i, value.charCodeAt(i));
        }
    };

    writeString(0, "RIFF");
    view.setUint32(4, 36 + dataLength, true);
    writeString(8, "WAVE");
    writeString(12, "fmt ");
    view.setUint32(16, 16, true); // PCM header size
    view.setUint16(20, 1, true); // Linear PCM
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true); // Byte rate
    view.setUint16(32, 2, true); // Block align
    view.setUint16(34, 16, true); // Bits per sample
    writeString(36, "data");
    view.setUint32(40, dataLength, true);

    return new Blob([header, ...chunks], { type: "audio/wav" });
}

function clearRecordings() {
    if (modelAudioUrl) {
        URL.revokeObjectURL(modelAudioUrl);
        modelAudioUrl = null;
    }
    if (userAudioUrl) {
        URL.revokeObjectURL(userAudioUrl);
        userAudioUrl = null;
    }
    fields["model-audio"].removeAttribute("src");
    fields["user-audio"].removeAttribute("src");
    fields["model-recording"].hidden = true;
    fields["user-recording"].hidden = true;
    fields.recordings.hidden = true;
}

function publishRecordings(session) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    let any = false;

    if (session.modelPcmChunks.length > 0) {
        if (modelAudioUrl) URL.revokeObjectURL(modelAudioUrl);
        modelAudioUrl = URL.createObjectURL(buildWavBlob(session.modelPcmChunks, session.outputSampleRate));
        fields["model-audio"].src = modelAudioUrl;
        fields["model-download"].href = modelAudioUrl;
        fields["model-download"].download = `gemini-${session.model.id}-${stamp}.wav`;
        fields["model-recording"].hidden = false;
        any = true;
    }

    if (session.userPcmChunks.length > 0) {
        if (userAudioUrl) URL.revokeObjectURL(userAudioUrl);
        userAudioUrl = URL.createObjectURL(buildWavBlob(session.userPcmChunks, config.inputSampleRate));
        fields["user-audio"].src = userAudioUrl;
        fields["user-download"].href = userAudioUrl;
        fields["user-download"].download = `microfone-${stamp}.wav`;
        fields["user-recording"].hidden = false;
        any = true;
    }

    fields.recordings.hidden = !any;
}

function createAudioPlayer() {
    const context = new AudioContext();
    const sources = new Set();
    let nextTime = 0;

    return {
        async resume() {
            if (context.state === "suspended") {
                await context.resume();
            }
        },
        enqueuePcm16(bytes, sampleRate) {
            const sampleCount = Math.floor(bytes.byteLength / 2);
            if (sampleCount === 0) return;

            const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
            const buffer = context.createBuffer(1, sampleCount, sampleRate);
            const channel = buffer.getChannelData(0);
            for (let i = 0; i < sampleCount; i += 1) {
                channel[i] = view.getInt16(i * 2, true) / 0x8000;
            }

            const source = context.createBufferSource();
            source.buffer = buffer;
            source.connect(context.destination);
            const startAt = Math.max(context.currentTime + 0.02, nextTime);
            nextTime = startAt + buffer.duration;
            sources.add(source);
            source.addEventListener("ended", () => sources.delete(source));
            source.start(startAt);
        },
        interrupt() {
            for (const source of sources) {
                try {
                    source.stop();
                } catch {
                    // Already stopped
                }
            }
            sources.clear();
            nextTime = 0;
        },
        close() {
            this.interrupt();
            void context.close().catch(() => {});
        },
    };
}

function renderCosts(session, ended = false) {
    const summary = summarizeUsage(session.usage, session.model.pricing);

    fields.total.textContent = dollars(summary.total);
    fields.measurement.textContent = ended
        ? (summary.hasUsage
            ? (summary.inferredModality
                ? "Estimativa final (modalidade inferida como áudio pela ausência de detalhamento)."
                : "Estimativa final baseada nos tokens informados pela API.")
            : "A conversa terminou antes de a API informar usageMetadata.")
        : (summary.hasUsage
            ? `Estimativa até agora (${summary.turns} ${summary.turns === 1 ? "turno" : "turnos"}).`
            : "Aguardando o primeiro retorno de usageMetadata do Gemini.");

    fields["input-cost"].textContent = summary.hasUsage ? dollars(summary.inputCost) : "—";
    fields["output-cost"].textContent = summary.hasUsage ? dollars(summary.outputCost) : "—";
    fields["audio-duration"].textContent =
        `Envio ${seconds(summary.inputAudioSeconds)} · Resposta ${seconds(summary.outputAudioSeconds)}`;

    const items = [];
    if (summary.hasUsage) {
        if (summary.audioInput > 0) {
            items.push(`Áudio entrada · ${integer.format(summary.audioInput)} tokens · ${dollars(summary.audioInputCost)}`);
        }
        if (summary.textInput > 0) {
            items.push(`Texto entrada · ${integer.format(summary.textInput)} tokens · ${dollars(summary.textInputCost)}`);
        }
        const cachedTokens = summary.cachedAudioInput + summary.cachedTextInput;
        if (cachedTokens > 0) {
            items.push(`Cache entrada · ${integer.format(cachedTokens)} tokens · ${dollars(summary.cachedInputCost)}`);
        }
        if (summary.audioOutput > 0) {
            items.push(`Áudio saída · ${integer.format(summary.audioOutput)} tokens · ${dollars(summary.audioOutputCost)}`);
        }
        const textAndThoughts = summary.textOutput + summary.thoughts;
        if (textAndThoughts > 0) {
            const label = summary.thoughts > 0 && summary.textOutput > 0
                ? "Texto + raciocínio saída"
                : (summary.thoughts > 0 ? "Raciocínio saída" : "Texto saída");
            items.push(`${label} · ${integer.format(textAndThoughts)} tokens · ${dollars(summary.textOutputCost)}`);
        }
        items.push(`Turnos contabilizados · ${integer.format(summary.turns)}`);
    }

    fields.tokens.hidden = items.length === 0;
    fields.tokens.replaceChildren(...items.map((text) => {
        const li = document.createElement("li");
        li.textContent = text;
        return li;
    }));

    return summary;
}

function addToHistory(session, summary) {
    if (summary.total !== null) {
        cumulativeSpent += summary.total;
        fields["session-total"].textContent = dollars(cumulativeSpent);
    }

    const entry = document.createElement("li");
    const title = document.createElement("span");
    const amount = document.createElement("strong");
    const detail = document.createElement("span");

    title.textContent = `${session.model.label} · ${session.voice.label}`;
    amount.textContent = dollars(summary.total);
    detail.className = "hint";
    const statusLabel = summary.hasUsage ? `${summary.turns} ${summary.turns === 1 ? "turno" : "turnos"} · Final` : "Sem usageMetadata";
    detail.textContent =
        `Entrada ${dollars(summary.hasUsage ? summary.inputCost : null)} · ` +
        `Saída ${dollars(summary.hasUsage ? summary.outputCost : null)} · ` +
        `Áudio ${seconds(summary.inputAudioSeconds)} / ${seconds(summary.outputAudioSeconds)} · ${statusLabel}`;

    entry.append(title, amount, detail);
    fields.empty.hidden = true;
    fields.history.prepend(entry);
}

function finish(session, message, error = false) {
    if (active !== session) return;
    active = undefined;

    clearTimeout(session.connectTimer);
    clearTimeout(session.closeTimer);

    if (session.ws && (session.ws.readyState === WebSocket.OPEN || session.ws.readyState === WebSocket.CONNECTING)) {
        session.ws.close();
    }
    session.workletNode?.disconnect();
    session.sourceNode?.disconnect();
    session.silentGain?.disconnect();
    void session.captureContext?.close().catch(() => {});
    session.stream?.getTracks().forEach((track) => track.stop());
    session.player?.close();

    closeTranscriptTurn();
    publishRecordings(session);
    updateControls();
    updateTranscriptButtons();
    setStatus(message, error);

    if (session.connected) {
        finalizeUsage(session.usage);
        addToHistory(session, renderCosts(session, true));
    } else {
        fields.measurement.textContent = "Inicie uma conversa para medir o consumo.";
    }
}

function handleServerEvent(session, raw) {
    if (active !== session) return;

    let event;
    try {
        event = JSON.parse(raw);
    } catch {
        return;
    }
    if (!event || typeof event.type !== "string") return;

    if (event.type === "session.started" && !session.ready) {
        session.ready = true;
        session.connected = true;
        clearTimeout(session.connectTimer);
        updateControls();
        setStatus("Conectado ao Gemini. Fale no microfone, acompanhe a transcrição e clique em Encerrar quando terminar.");
        return;
    }

    if (event.type === "audio.output" && typeof event.data === "string") {
        const bytes = base64ToBytes(event.data);
        const sampleRate = parseSampleRate(event.mimeType, config.outputSampleRate);
        session.outputSampleRate = sampleRate;
        session.modelPcmChunks.push(bytes);
        addAudioDuration(session.usage, "output", bytes.byteLength, sampleRate);
        session.player.enqueuePcm16(bytes, sampleRate);
        renderCosts(session);
        return;
    }

    if (event.type === "transcript.input") {
        appendTranscript("user", event.text, Boolean(event.finished));
        return;
    }

    if (event.type === "transcript.output") {
        appendTranscript("model", event.text, Boolean(event.finished));
        return;
    }

    if (event.type === "interrupted") {
        session.player.interrupt();
        closeTranscriptTurn();
        if (commitTurnUsage(session.usage)) {
            renderCosts(session);
        }
        return;
    }

    if (event.type === "usage") {
        if (applyUsageMetadata(session.usage, event.usageMetadata)) {
            renderCosts(session);
        }
        return;
    }

    if (event.type === "turn.complete") {
        closeTranscriptTurn();
        commitTurnUsage(session.usage);
        publishRecordings(session);
        renderCosts(session);
        return;
    }

    if (event.type === "goAway") {
        setStatus("O Gemini avisou que a sessão será encerrada em breve.");
        return;
    }

    if (event.type === "session.closed") {
        finish(session, "Conversa encerrada.");
        return;
    }

    if (event.type === "error") {
        finish(session, event.message || "A Gemini Live API sinalizou um erro na sessão.", true);
    }
}

async function startConversation(event) {
    event.preventDefault();
    if (!config || active) return;

    if (!config.hasApiKey) {
        try {
            const refreshed = await fetch("/api/voice/config");
            if (refreshed.ok) config = await refreshed.json();
        } catch {
            // Keep current config
        }
        if (!config.hasApiKey) {
            setStatus("Configure GEMINI_API_KEY no arquivo gemini/voice/.env e reinicie o servidor antes de iniciar a conversa.", true);
            return;
        }
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === "undefined" || !AudioWorkletNode) {
        setStatus("Abra o painel em um navegador moderno com suporte a microfone e AudioWorklet.", true);
        return;
    }

    const session = {
        model: config.models.find(({ id }) => id === fields.model.value),
        voice: config.voices.find(({ id }) => id === fields.voice.value),
        usage: createUsage(),
        outputSampleRate: config.outputSampleRate,
        modelPcmChunks: [],
        userPcmChunks: [],
        ready: false,
        connected: false,
        closing: false,
    };

    active = session;
    clearTranscript();
    clearRecordings();
    updateControls();
    updateTranscriptButtons();
    renderCosts(session);
    setStatus("Aguardando permissão para usar o microfone…");

    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
                channelCount: 1,
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
            },
        });
        if (active !== session) {
            stream.getTracks().forEach((track) => track.stop());
            return;
        }
        session.stream = stream;

        for (const track of stream.getAudioTracks()) {
            track.addEventListener("ended", () => finish(session, "O microfone foi desconectado.", true));
        }

        const captureContext = new AudioContext();
        session.captureContext = captureContext;
        await captureContext.audioWorklet.addModule("/pcm-processor.js");
        if (active !== session) return;

        const sourceNode = captureContext.createMediaStreamSource(stream);
        const workletNode = new AudioWorkletNode(captureContext, "pcm-capture-processor", {
            processorOptions: { targetSampleRate: config.inputSampleRate },
        });
        const silentGain = captureContext.createGain();
        silentGain.gain.value = 0;

        sourceNode.connect(workletNode);
        workletNode.connect(silentGain);
        silentGain.connect(captureContext.destination);

        session.sourceNode = sourceNode;
        session.workletNode = workletNode;
        session.silentGain = silentGain;

        const player = createAudioPlayer();
        await player.resume();
        session.player = player;

        setStatus("Conectando à Gemini Live API…");
        session.connectTimer = setTimeout(() => {
            finish(session, "A conexão com o Gemini demorou demais.", true);
        }, 25_000);

        const wsProtocol = location.protocol === "https:" ? "wss:" : "ws:";
        const wsUrl = new URL(`${wsProtocol}//${location.host}/api/voice/ws`);
        wsUrl.searchParams.set("model", session.model.id);
        wsUrl.searchParams.set("voice", session.voice.id);

        const ws = new WebSocket(wsUrl);
        ws.binaryType = "arraybuffer";
        session.ws = ws;

        let sentChunks = 0;
        workletNode.port.onmessage = ({ data }) => {
            if (active !== session || !session.ready || session.closing) return;
            if (ws.readyState !== WebSocket.OPEN) return;

            const bytes = new Uint8Array(data);
            session.userPcmChunks.push(bytes);
            addAudioDuration(session.usage, "input", bytes.byteLength, config.inputSampleRate);
            ws.send(bytes);
            sentChunks += 1;
            if (sentChunks % 5 === 0) {
                fields["audio-duration"].textContent =
                    `Envio ${seconds(session.usage.inputAudioSeconds)} · Resposta ${seconds(session.usage.outputAudioSeconds)}`;
            }
        };

        ws.addEventListener("message", ({ data }) => {
            if (typeof data === "string") {
                handleServerEvent(session, data);
            }
        });

        ws.addEventListener("error", () => {
            finish(session, "Não foi possível conectar ao servidor local de voz.", true);
        });

        ws.addEventListener("close", () => {
            if (active === session) {
                const msg = session.closing ? "Conversa encerrada." : "A conexão com o Gemini foi fechada.";
                finish(session, msg, !session.closing);
            }
        });
    } catch (error) {
        let message = error?.message || "Não foi possível iniciar a conversa.";
        if (error?.name === "NotAllowedError") {
            message = "Acesso ao microfone negado. Permita o microfone no navegador e tente novamente.";
        } else if (error?.name === "NotFoundError") {
            message = "Nenhum microfone foi encontrado.";
        }
        finish(session, message, true);
    }
}

fields.settings.addEventListener("submit", startConversation);

fields.stop.addEventListener("click", () => {
    const session = active;
    if (!session || session.closing) return;
    if (!session.ready) {
        finish(session, "Conversa cancelada.");
        return;
    }

    session.closing = true;
    session.stream?.getAudioTracks().forEach((track) => { track.enabled = false; });
    updateControls();
    setStatus("Encerrando e consolidando o consumo…");

    if (session.ws?.readyState === WebSocket.OPEN) {
        try {
            session.ws.send(JSON.stringify({ type: "session.close" }));
            session.closeTimer = setTimeout(() => finish(session, "Conversa encerrada."), 4_000);
        } catch {
            finish(session, "Conversa encerrada.");
        }
    } else {
        finish(session, "Conversa encerrada.");
    }
});

fields["copy-transcript"].addEventListener("click", async () => {
    const text = transcriptEntries
        .map(({ role, text: body }) => `${role === "user" ? "Você" : "Gemini"}: ${body.trim()}`)
        .join("\n");
    try {
        await navigator.clipboard.writeText(text);
        setStatus("Transcrição copiada para a área de transferência.");
    } catch {
        setStatus("Não foi possível copiar automaticamente. Selecione o texto manualmente.", true);
    }
});

fields["clear-transcript"].addEventListener("click", () => {
    if (!active) clearTranscript();
});

function showModelInfo() {
    const model = config.models.find(({ id }) => id === fields.model.value);
    if (!model) return;
    fields["model-description"].textContent = model.description;
    const p = model.pricing;
    fields.rates.textContent =
        `${model.label} (por 1 milhão de tokens) · ` +
        `${dollars(p.audioInputPerMillion)} áudio entrada · ` +
        `${dollars(p.textInputPerMillion)} texto entrada · ` +
        `${dollars(p.audioOutputPerMillion)} áudio saída · ` +
        `${dollars(p.textOutputPerMillion)} texto/raciocínio saída.`;
}

fields.model.addEventListener("change", showModelInfo);

try {
    const response = await fetch("/api/voice/config");
    if (!response.ok) throw new Error();
    config = await response.json();

    fields.model.replaceChildren(...config.models.map(({ id, label }) => new Option(label, id)));
    fields.voice.replaceChildren(...config.voices.map(({ id, label }) => new Option(label, id)));
    fields["pricing-link"].href = config.pricingReferenceUrl;

    showModelInfo();
    updateControls();
    updateTranscriptButtons();

    if (config.hasApiKey) {
        setStatus("Escolha um modelo e uma voz e clique em Iniciar conversa.");
    } else {
        setStatus("GEMINI_API_KEY ainda não foi configurada em gemini/voice/.env. Adicione sua chave e reinicie o servidor para iniciar a conversa.", true);
    }
} catch {
    setStatus("Não foi possível carregar a configuração do servidor. Recarregue a página.", true);
}
