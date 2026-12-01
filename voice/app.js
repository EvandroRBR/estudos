import { applyUsageEvent, createUsage, summarizeUsage } from "./usage.js";

const fields = Object.fromEntries([
    "settings", "options", "model", "voice", "delegate", "example", "start", "stop", "status",
    "playback", "total", "measurement", "voice-duration", "voice-cost", "backend-cost", "tokens",
    "rates", "backend-rates", "empty", "history",
].map((id) => [id, document.getElementById(id)]));

const usd = new Intl.NumberFormat("pt-BR", {
    style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 9,
});
const integer = new Intl.NumberFormat("pt-BR");
const dollars = (value) => value === null ? "—" : usd.format(value);
const seconds = (value) => `${integer.format(value)} s`;

let config;
let active;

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

function renderCosts(test, ended = false) {
    const { usage, model, delegate } = test;
    const { voice, backend, total, complete } = summarizeUsage(usage, model.activeUsdPerMinute, config.backend);

    fields.total.textContent = dollars(total);
    fields.measurement.textContent = ended
        ? (complete ? "Estimativa final do teste." : "Estimativa parcial. Há dados de consumo pendentes.")
        : (total === null ? "Aguardando o consumo informado pela OpenAI." : "Estimativa até agora.");
    fields["voice-duration"].textContent = usage.voiceSeconds === null ? "Voz" : `Voz · ${seconds(usage.voiceSeconds)}`;
    fields["voice-cost"].textContent = dollars(voice);
    fields["backend-cost"].textContent = !delegate
        ? "Desligada"
        : (backend.responses ? dollars(backend.amount) : (ended && !backend.partial && complete ? "Sem chamadas" : "—"));

    fields.tokens.hidden = !backend.responses && !backend.partial;
    const items = [];
    if (backend.responses) {
        items.push(
            `Entrada · ${integer.format(backend.uncached)} tokens · ${dollars(backend.inputCost)}`,
            `Cache · ${integer.format(backend.cached)} lidos, ${integer.format(backend.written)} gravados · ${dollars(backend.cacheCost)}`,
            `Saída · ${integer.format(backend.output)} tokens · ${dollars(backend.outputCost)}`,
        );
    }
    if (backend.partial) items.push(ended ? "Dados de uma resposta delegada ficaram pendentes." : "Aguardando dados de uma resposta delegada.");
    fields.tokens.replaceChildren(...items.map((item) => {
        const row = document.createElement("li");
        row.textContent = item;
        return row;
    }));
    return { voice, backend, total, complete };
}

function addToHistory(test, { voice, backend, total, complete }) {
    const entry = document.createElement("li");
    const title = document.createElement("span");
    const amount = document.createElement("strong");
    const detail = document.createElement("span");
    title.textContent = `${test.model.label} · ${test.voice.label}`;
    amount.textContent = dollars(total);
    detail.className = "hint";
    const duration = test.usage.voiceSeconds === null ? "" : ` · ${seconds(test.usage.voiceSeconds)}`;
    const delegation = !test.delegate ? "desligada" : (
        backend.responses ? dollars(backend.amount) : (complete ? "sem chamadas" : "—")
    );
    detail.textContent = `Voz ${dollars(voice)}${duration} · Delegação ${delegation} · ${complete ? "Final" : "Parcial"}`;
    entry.append(title, amount, detail);
    fields.empty.hidden = true;
    fields.history.prepend(entry);
}

function finish(test, status, error = false) {
    if (active !== test) return;
    active = undefined;
    clearTimeout(test.connectionTimer);
    clearTimeout(test.closeTimer);
    test.controller.abort();
    test.stream?.getTracks().forEach((track) => track.stop());
    test.channel?.close();
    test.peer?.close();
    fields.playback.srcObject = null;
    fields.playback.hidden = true;
    updateControls();
    setStatus(status, error);

    if (test.requestSent) {
        addToHistory(test, renderCosts(test, true));
    } else {
        fields.measurement.textContent = "Inicie um teste para medir o consumo.";
    }
}

function receiveEvent(test, raw) {
    if (active !== test) return;
    let event;
    try {
        event = JSON.parse(raw);
    } catch {
        return;
    }
    if (!event || typeof event.type !== "string") return;

    const changed = applyUsageEvent(test.usage, event);
    if (event.type === "session.started" && !test.ready) {
        test.ready = true;
        clearTimeout(test.connectionTimer);
        test.stream.getAudioTracks().forEach((track) => { track.enabled = true; });
        updateControls();
        setStatus("Conectado. Fale no microfone, ouça a resposta e encerre o teste.");
    } else if (event.type === "session.closed") {
        const message = test.usage.voiceFinal ? "Teste encerrado." : "Teste encerrado sem o consumo final de voz.";
        finish(test, message, !test.usage.voiceFinal);
    } else if (event.type === "error") {
        const message = event.error?.message || "A OpenAI sinalizou um erro na sessão.";
        if (test.closing && event.error?.client_event_id === test.closeEventId) {
            finish(test, message, true);
        } else {
            setStatus(message, true);
        }
    } else if (changed) {
        renderCosts(test);
    }
}

function gatherIce(peer, signal) {
    if (peer.iceGatheringState === "complete") return Promise.resolve();
    return new Promise((resolve, reject) => {
        const cleanup = () => {
            clearTimeout(timeout);
            peer.removeEventListener("icegatheringstatechange", onState);
            signal.removeEventListener("abort", onAbort);
        };
        const onState = () => {
            if (peer.iceGatheringState !== "complete") return;
            cleanup();
            resolve();
        };
        const onAbort = () => {
            cleanup();
            reject(signal.reason);
        };
        const timeout = setTimeout(() => {
            cleanup();
            reject(new Error("A preparação da conexão WebRTC demorou demais."));
        }, 10_000);
        peer.addEventListener("icegatheringstatechange", onState);
        signal.addEventListener("abort", onAbort, { once: true });
        if (signal.aborted) onAbort();
        else onState();
    });
}

async function startTest(event) {
    event.preventDefault();
    if (!config || active) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") {
        return setStatus("Abra o painel em um navegador com suporte a microfone e WebRTC.", true);
    }

    const test = {
        model: config.models.find(({ id }) => id === fields.model.value),
        voice: config.voices.find(({ id }) => id === fields.voice.value),
        delegate: fields.delegate.checked,
        usage: createUsage(),
        controller: new AbortController(),
        requestSent: false,
        ready: false,
        closing: false,
    };
    active = test;
    updateControls();
    renderCosts(test);
    setStatus("Aguardando permissão para usar o microfone…");

    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (active !== test) {
            stream.getTracks().forEach((track) => track.stop());
            return;
        }

        test.stream = stream;
        setStatus("Conectando à OpenAI…");
        test.connectionTimer = setTimeout(() => finish(test, "A conexão demorou demais.", true), 35_000);
        const peer = new RTCPeerConnection();
        test.peer = peer;
        peer.addEventListener("track", ({ track }) => {
            if (active !== test) return;
            fields.playback.srcObject = new MediaStream([track]);
            fields.playback.hidden = false;
            void fields.playback.play().catch(() => {});
        });
        peer.addEventListener("connectionstatechange", () => {
            if (peer.connectionState === "failed") finish(test, "A conexão de áudio caiu.", true);
        });
        for (const track of stream.getAudioTracks()) {
            track.enabled = false;
            peer.addTrack(track, stream);
            track.addEventListener("ended", () => finish(test, "O microfone foi desconectado.", true));
        }

        const channel = peer.createDataChannel("oai-events");
        test.channel = channel;
        channel.addEventListener("message", ({ data }) => receiveEvent(test, data));
        channel.addEventListener("close", () => finish(test, "A conexão foi encerrada antes da confirmação do consumo.", true));

        await peer.setLocalDescription(await peer.createOffer());
        await gatherIce(peer, test.controller.signal);
        if (active !== test) return;

        test.requestSent = true;
        const response = await fetch("/api/voice/session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                model: test.model.id, voice: test.voice.id, delegate: test.delegate, sdp: peer.localDescription.sdp,
            }),
            signal: test.controller.signal,
        });
        const result = await response.json();
        if (!response.ok) {
            test.requestSent = response.status === 502 && !result.sessionRejected;
            throw new Error(result.error || "Não foi possível abrir a sessão.");
        }
        if (active !== test) return;
        await peer.setRemoteDescription({ type: "answer", sdp: result.sdp });
    } catch (error) {
        let message = error.message || "Não foi possível iniciar o teste.";
        if (error.name === "NotAllowedError") message = "Acesso ao microfone negado. Permita o acesso no navegador e tente de novo.";
        if (error.name === "NotFoundError") message = "Nenhum microfone foi encontrado.";
        finish(test, message, true);
    }
}

fields.settings.addEventListener("submit", startTest);
fields.stop.addEventListener("click", () => {
    const test = active;
    if (!test || test.closing) return;
    if (!test.ready) return finish(test, "Teste cancelado.");
    if (test.channel.readyState !== "open") return finish(test, "A conexão já foi fechada.", true);

    test.closing = true;
    test.stream.getAudioTracks().forEach((track) => { track.enabled = false; });
    test.closeEventId = crypto.randomUUID();
    updateControls();
    setStatus("Encerrando e aguardando o consumo final…");
    try {
        test.channel.send(JSON.stringify({ type: "session.close", event_id: test.closeEventId }));
        test.closeTimer = setTimeout(() => finish(test, "O consumo final não chegou a tempo.", true), 15_000);
    } catch {
        finish(test, "A conexão caiu durante o encerramento.", true);
    }
});

function showRates() {
    const model = config.models.find(({ id }) => id === fields.model.value);
    fields.rates.textContent = `A voz custa ${dollars(model.activeUsdPerMinute)} por minuto ativo, cobrado por segundo. O silêncio conta. Os ${config.initializationSeconds} segundos cobrados na abertura são creditados na duração da sessão.`;
    const { input, cachedInput, cacheWrite30m, cacheWrite12h, output } = config.backend;
    fields["backend-rates"].textContent = `Luna, por milhão de tokens em contexto curto · ${dollars(input)} entrada · ${dollars(cachedInput)} leitura de cache · ${dollars(cacheWrite30m)} gravação por 30 min · ${dollars(cacheWrite12h)} gravação por 12 h · ${dollars(output)} saída.`;
}

fields.delegate.addEventListener("change", () => { fields.example.hidden = !fields.delegate.checked; });
fields.model.addEventListener("change", showRates);

try {
    const response = await fetch("/api/voice/config");
    if (!response.ok) throw new Error();
    config = await response.json();
    fields.model.replaceChildren(...config.models.map(({ id, label }) => new Option(label, id)));
    fields.voice.replaceChildren(...config.voices.map(({ id, label }) => new Option(label, id)));
    showRates();
    updateControls();
    setStatus("Escolha uma voz e inicie o teste.");
} catch {
    setStatus("Não foi possível carregar a configuração. Recarregue a página para tentar de novo.", true);
}
