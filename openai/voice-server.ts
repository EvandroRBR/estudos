import { fileURLToPath } from "node:url";
import express, { type ErrorRequestHandler } from "express";
import OpenAI from "openai";
import { createVoiceSession, voiceConfig, type VoiceSessionOffer } from "../audio.ts";

const app = express();
const port = 3333;
const address = `http://127.0.0.1:${port}`;
const assets = new Map([
    ["/", "index.html"],
    ["/style.css", "style.css"],
    ["/app.js", "app.js"],
    ["/usage.js", "usage.js"],
]);
const assetDirectory = fileURLToPath(new URL("./voice/", import.meta.url));

app.disable("x-powered-by");
app.use((request, response, next) => {
    response.set("Cache-Control", "no-store");
    const host = request.get("host");
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) {
        response.status(403).json({ error: "Acesse o painel pelo endereço local." });
        return;
    }
    next();
});

for (const [path, file] of assets) {
    app.get(path, (_request, response) => {
        response.sendFile(file, { root: assetDirectory, cacheControl: false });
    });
}

app.get("/api/voice/config", (_request, response) => {
    response.json(voiceConfig);
});

function parseOffer(body: Partial<VoiceSessionOffer> | undefined): VoiceSessionOffer | undefined {
    const model = voiceConfig.models.find(({ id }) => id === body?.model)?.id;
    const voice = voiceConfig.voices.find(({ id }) => id === body?.voice)?.id;
    const { delegate, sdp } = body ?? {};
    if (!model || !voice || typeof delegate !== "boolean" || typeof sdp !== "string" || !sdp.startsWith("v=0")) {
        return;
    }
    return { model, voice, delegate, sdp };
}

app.post(
    "/api/voice/session",
    (request, response, next) => {
        if (request.get("origin") !== `http://${request.get("host")}`) {
            response.status(403).json({ error: "A oferta deve vir do painel local." });
            return;
        }
        if (request.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
            response.status(415).json({ error: "Envie a oferta em JSON." });
            return;
        }
        next();
    },
    express.json({ limit: 128 * 1024, inflate: false }),
    async (request, response) => {
        const offer = parseOffer(request.body);
        if (!offer) {
            response.status(400).json({ error: "Modelo, voz ou oferta WebRTC inválidos." });
            return;
        }
        if (!process.env.OPENAI_API_KEY) {
            response.status(503).json({ error: "Configure OPENAI_API_KEY no .env do servidor." });
            return;
        }

        const controller = new AbortController();
        response.once("close", () => controller.abort());
        const client = new OpenAI({ maxRetries: 0, timeout: 20_000 });
        response.status(201).json(await createVoiceSession(client, offer, controller.signal));
    },
);

app.use((_request, response) => {
    response.status(404).json({ error: "Página ou rota indisponível." });
});

const requestErrors = new Map([
    [400, "A oferta WebRTC contém JSON inválido."],
    [404, "Página ou rota indisponível."],
    [413, "A oferta WebRTC é grande demais."],
    [415, "Envie a oferta em JSON com codificação UTF-8."],
]);

const handleError: ErrorRequestHandler = (error: unknown, _request, response, next) => {
    if (response.destroyed || response.writableEnded) return;
    if (response.headersSent) return next(error);
    if (error instanceof OpenAI.APIError && error.status) {
        const message = error.status === 401
            ? "Falha na autenticação com a OpenAI (HTTP 401). Confira OPENAI_API_KEY no servidor."
            : `A OpenAI recusou a sessão (HTTP ${error.status}).`;
        response.status(502).json({
            error: message,
            sessionRejected: error.status >= 400 && error.status < 500,
        });
        return;
    }
    const status = (error as { status?: number } | null)?.status ?? 502;
    const message = requestErrors.get(status);
    if (message) {
        response.status(status).json({ error: message });
        return;
    }
    response.status(502).json({ error: "Não foi possível confirmar a abertura da sessão com a OpenAI." });
};
app.use(handleError);

app.listen(port, "127.0.0.1", (error?: NodeJS.ErrnoException) => {
    if (error) {
        console.error(error.code === "EADDRINUSE" ? `A porta ${port} já está em uso.` : error.message);
        process.exitCode = 1;
        return;
    }
    console.log(`Painel de voz em ${address}`);
});
