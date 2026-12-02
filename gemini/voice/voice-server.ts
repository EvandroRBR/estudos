import { createServer, type IncomingMessage } from "node:http";
import { fileURLToPath } from "node:url";
import express from "express";
import WebSocket, { WebSocketServer, type RawData } from "ws";
import {
    buildLiveSetupMessage,
    buildLiveWsUrl,
    createAudioChunkMessage,
    createAudioStreamEndMessage,
    getApiKey,
    voiceConfig,
} from "./live.ts";

const app = express();
const parsedPort = Number.parseInt(process.env.PORT ?? "3334", 10);
const port = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort < 65536 ? parsedPort : 3334;
const address = `http://127.0.0.1:${port}`;
const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);

const assets = new Map([
    ["/", "index.html"],
    ["/style.css", "style.css"],
    ["/app.js", "app.js"],
    ["/usage.js", "usage.js"],
    ["/pcm-processor.js", "pcm-processor.js"],
]);
const assetDirectory = fileURLToPath(new URL("./", import.meta.url));

app.disable("x-powered-by");
app.use((request, response, next) => {
    response.set("Cache-Control", "no-store");
    const host = request.get("host");
    if (!host || !allowedHosts.has(host)) {
        response.status(403).json({ error: "Acesse o painel pelo endereço local." });
        return;
    }
    next();
});

for (const [routePath, file] of assets) {
    app.get(routePath, (_request, response) => {
        response.sendFile(file, { root: assetDirectory, cacheControl: false });
    });
}

app.get("/api/voice/config", (_request, response) => {
    response.json({
        ...voiceConfig,
        hasApiKey: Boolean(getApiKey()),
    });
});

app.use((_request, response) => {
    response.status(404).json({ error: "Página ou rota indisponível." });
});

function rawDataToBuffer(data: RawData): Buffer {
    if (Buffer.isBuffer(data)) return data;
    if (Array.isArray(data)) return Buffer.concat(data);
    return Buffer.from(data);
}

function sendJson(socket: WebSocket, payload: unknown) {
    if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(payload));
    }
}

function formatCloseError(code: number, reason: string): string {
    const cleanReason = reason.trim();
    if (code === 1008 || /api key|permission|unauthenticated|forbidden/i.test(cleanReason)) {
        return cleanReason
            ? `A Google recusou a sessão (${cleanReason}). Confira GEMINI_API_KEY e se o modelo está liberado na sua conta.`
            : "A Google recusou a sessão (código 1008). Confira GEMINI_API_KEY e se o modelo escolhido está disponível.";
    }
    if (code === 1007) {
        return cleanReason
            ? `Configuração rejeitada pela Gemini Live API (${cleanReason}).`
            : "Configuração rejeitada pela Gemini Live API (código 1007).";
    }
    if (cleanReason) {
        return `Sessão encerrada pela Google (código ${code}): ${cleanReason}`;
    }
    return `Conexão com a Gemini Live API encerrada inesperadamente (código ${code}).`;
}

interface GeminiServerMessage {
    setupComplete?: Record<string, unknown>;
    usageMetadata?: Record<string, unknown>;
    goAway?: { timeLeft?: string };
    serverContent?: {
        interrupted?: boolean;
        turnComplete?: boolean;
        generationComplete?: boolean;
        inputTranscription?: { text?: string; finished?: boolean };
        outputTranscription?: { text?: string; finished?: boolean };
        modelTurn?: {
            parts?: Array<{
                text?: string;
                inlineData?: { mimeType?: string; data?: string };
            }>;
        };
    };
}

function attachVoiceBridge(clientWs: WebSocket, request: IncomingMessage) {
    const url = new URL(request.url ?? "/", address);
    const modelId = url.searchParams.get("model");
    const voiceId = url.searchParams.get("voice");

    const model = voiceConfig.models.find(({ id }) => id === modelId);
    const voice = voiceConfig.voices.find(({ id }) => id === voiceId);
    if (!model || !voice) {
        sendJson(clientWs, { type: "error", message: "Modelo ou voz inválidos." });
        clientWs.close(1008, "Invalid model or voice");
        return;
    }

    const apiKey = getApiKey();
    if (!apiKey) {
        sendJson(clientWs, {
            type: "error",
            message: "Configure GEMINI_API_KEY no arquivo .env de gemini/voice e reinicie o servidor.",
        });
        clientWs.close(1008, "Missing GEMINI_API_KEY");
        return;
    }

    let setupReady = false;
    let clientRequestedClose = false;
    let closeSent = false;

    const upstream = new WebSocket(buildLiveWsUrl(apiKey));
    const setupTimeout = setTimeout(() => {
        if (!setupReady) {
            sendJson(clientWs, {
                type: "error",
                message: "A Gemini Live API demorou demais para confirmar a abertura da sessão.",
            });
            upstream.close();
            clientWs.close();
        }
    }, 20_000);

    let closeTimer: ReturnType<typeof setTimeout> | undefined;

    function cleanupTimers() {
        clearTimeout(setupTimeout);
        clearTimeout(closeTimer);
    }

    upstream.on("open", () => {
        upstream.send(JSON.stringify(buildLiveSetupMessage({ model: model.id, voice: voice.id })));
    });

    upstream.on("unexpected-response", (_req, res) => {
        cleanupTimers();
        const status = res.statusCode ?? 502;
        const message = status === 401 || status === 403
            ? `Falha na autenticação com a Google (HTTP ${status}). Confira GEMINI_API_KEY no .env.`
            : `A Gemini Live API recusou a conexão (HTTP ${status}).`;
        sendJson(clientWs, { type: "error", message });
        clientWs.close(1011, "Upstream HTTP error");
    });

    upstream.on("message", (raw) => {
        let message: GeminiServerMessage;
        try {
            message = JSON.parse(rawDataToBuffer(raw).toString("utf8")) as GeminiServerMessage;
        } catch {
            return;
        }

        if (message.setupComplete !== undefined && !setupReady) {
            setupReady = true;
            clearTimeout(setupTimeout);
            sendJson(clientWs, { type: "session.started", model: model.id, voice: voice.id });
        }

        if (message.usageMetadata) {
            sendJson(clientWs, { type: "usage", usageMetadata: message.usageMetadata });
        }

        const content = message.serverContent;
        if (content) {
            if (content.interrupted) {
                sendJson(clientWs, { type: "interrupted" });
            }
            if (content.inputTranscription?.text) {
                sendJson(clientWs, {
                    type: "transcript.input",
                    text: content.inputTranscription.text,
                    finished: Boolean(content.inputTranscription.finished),
                });
            }
            if (content.outputTranscription?.text) {
                sendJson(clientWs, {
                    type: "transcript.output",
                    text: content.outputTranscription.text,
                    finished: Boolean(content.outputTranscription.finished),
                });
            }
            if (Array.isArray(content.modelTurn?.parts)) {
                for (const part of content.modelTurn.parts) {
                    if (part.inlineData?.data && part.inlineData.mimeType?.startsWith("audio/")) {
                        sendJson(clientWs, {
                            type: "audio.output",
                            mimeType: part.inlineData.mimeType,
                            data: part.inlineData.data,
                        });
                    }
                }
            }
            if (content.generationComplete) {
                sendJson(clientWs, { type: "generation.complete" });
            }
            if (content.turnComplete) {
                sendJson(clientWs, { type: "turn.complete" });
            }
        }

        if (message.goAway) {
            sendJson(clientWs, { type: "goAway", timeLeft: message.goAway.timeLeft });
        }
    });

    upstream.on("error", () => {
        cleanupTimers();
        if (!clientRequestedClose) {
            sendJson(clientWs, {
                type: "error",
                message: "Erro de rede ao conectar na Gemini Live API.",
            });
        }
        if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.close(1011, "Upstream error");
        }
    });

    upstream.on("close", (code, reasonBuffer) => {
        cleanupTimers();
        if (closeSent) return;
        closeSent = true;

        if (clientRequestedClose || code === 1000) {
            sendJson(clientWs, { type: "session.closed" });
            clientWs.close(1000, "Session closed");
            return;
        }

        const reason = reasonBuffer.toString("utf8");
        sendJson(clientWs, { type: "error", message: formatCloseError(code, reason) });
        clientWs.close(1011, "Upstream closed");
    });

    clientWs.on("message", (data, isBinary) => {
        if (clientRequestedClose) return;

        if (isBinary) {
            if (!setupReady || upstream.readyState !== WebSocket.OPEN) return;
            const buffer = rawDataToBuffer(data);
            if (buffer.byteLength === 0) return;
            upstream.send(JSON.stringify(createAudioChunkMessage(buffer)));
            return;
        }

        let control: { type?: string };
        try {
            control = JSON.parse(rawDataToBuffer(data).toString("utf8")) as { type?: string };
        } catch {
            return;
        }

        if (control.type === "session.close") {
            clientRequestedClose = true;
            if (setupReady && upstream.readyState === WebSocket.OPEN) {
                upstream.send(JSON.stringify(createAudioStreamEndMessage()));
                closeTimer = setTimeout(() => {
                    if (upstream.readyState === WebSocket.OPEN || upstream.readyState === WebSocket.CONNECTING) {
                        upstream.close(1000, "Client closed");
                    }
                }, 400);
            } else if (upstream.readyState === WebSocket.OPEN || upstream.readyState === WebSocket.CONNECTING) {
                upstream.close(1000, "Client cancelled");
            }
        }
    });

    clientWs.on("close", () => {
        cleanupTimers();
        clientRequestedClose = true;
        if (upstream.readyState === WebSocket.OPEN || upstream.readyState === WebSocket.CONNECTING) {
            upstream.close(1000, "Client disconnected");
        }
    });
}

const server = createServer(app);
const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });

server.on("upgrade", (request, socket, head) => {
    const host = request.headers.host;
    const origin = request.headers.origin;
    if (!host || !allowedHosts.has(host) || origin !== `http://${host}`) {
        socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
    }

    const url = new URL(request.url ?? "/", address);
    if (url.pathname !== "/api/voice/ws") {
        socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
    }

    wss.handleUpgrade(request, socket, head, (clientWs) => {
        attachVoiceBridge(clientWs, request);
    });
});

server.on("error", (error: NodeJS.ErrnoException) => {
    console.error(error.code === "EADDRINUSE" ? `A porta ${port} já está em uso.` : error.message);
    process.exitCode = 1;
});

server.listen(port, "127.0.0.1", () => {
    const keyStatus = getApiKey() ? "GEMINI_API_KEY detectada" : "GEMINI_API_KEY ainda não configurada no .env";
    console.log(`Painel de voz Gemini em ${address} (${keyStatus})`);
});
