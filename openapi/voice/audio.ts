import { readFile } from "node:fs/promises";
import OpenAI from "openai";
import type { MediaSessionConfig } from "openai/resources/live/live";

export const voiceConfig = {
    models: [
        { id: "gpt-live-1.1", label: "GPT-Live 1.1", activeUsdPerMinute: 0.05 },
        { id: "gpt-live-1", label: "GPT-Live 1 (legado)", activeUsdPerMinute: 0.05 },
    ],
    voices: [
        { id: "gleam", label: "Gleam" },
        { id: "bossa", label: "Bossa (português brasileiro)" },
        { id: "tempo", label: "Tempo (português brasileiro)" },
        { id: "marin", label: "Marin" },
        { id: "cedar", label: "Cedar" },
    ],
    backend: {
        model: "gpt-6-luna",
        input: 0.10,
        cachedInput: 0.01,
        cacheWrite30m: 0.125,
        cacheWrite12h: 0.25,
        output: 0.50,
        longContextThreshold: 272_000,
        longContextInputMultiplier: 2,
        longContextOutputMultiplier: 1.5,
    },
    initializationSeconds: 15,
};

export interface VoiceSessionOffer {
    model: string;
    voice: string;
    delegate: boolean;
    sdp: string;
}

export async function createVoiceSession(
    client: OpenAI,
    { model, voice, delegate, sdp }: VoiceSessionOffer,
    signal?: AbortSignal,
) {
    const conversationInstructions = "Converse em português brasileiro, com respostas breves e naturais. Espere a pessoa falar antes de responder.";
    const delegationInstructions = delegate
        ? " Quando a pessoa pedir para consultar o Luna, delegue a solicitação uma vez a Responses e aguarde o resultado antes de dar a resposta final."
        : " Responda diretamente e evite delegar tarefas.";
    const session: MediaSessionConfig = {
        model,
        instructions: conversationInstructions + delegationInstructions,
        audio: { output: { voice } },
        store: false,
        client: {
            data_channel: {
                allowed_client_events: ["session.close"],
                allowed_server_events: [
                    { type: "session.started" },
                    { type: "session.usage.updated" },
                    { type: "session.closed" },
                    { type: "error" },
                    { type: "session.delegation.created" },
                    { type: "response.event", response_event: "response.created" },
                    { type: "response.event", response_event: "response.completed" },
                    { type: "response.event", response_event: "response.incomplete" },
                    { type: "response.event", response_event: "response.failed" },
                ],
            },
        },
    };

    if (delegate) {
        session.delegation = {
            type: "responses",
            responses: {
                model: voiceConfig.backend.model,
                instructions: "Responda à tarefa delegada em português brasileiro de forma breve.",
                parallel_tool_calls: false,
                reasoning: { effort: "medium" },
                service_tier: "default",
                tools: [],
            },
        };
    }

    const result = await client.live.create({ session, transport: { type: "webrtc", sdp } }, { signal });
    return { sessionId: result.session.id, sdp: result.transport.sdp };
}

if (import.meta.main) {
    const result = await createVoiceSession(new OpenAI({ maxRetries: 0 }), {
        model: voiceConfig.models[0].id,
        voice: voiceConfig.voices[0].id,
        delegate: true,
        sdp: await readFile("offer.sdp", "utf8"),
    });
    console.log(result.sdp);
}
