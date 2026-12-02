export interface LiveModelPricing {
    audioInputPerMillion: number;
    textInputPerMillion: number;
    audioOutputPerMillion: number;
    textOutputPerMillion: number;
    cachedInputMultiplier: number;
}

export interface LiveModelConfig {
    id: string;
    label: string;
    description: string;
    pricing: LiveModelPricing;
}

export interface LiveVoiceConfig {
    id: string;
    label: string;
}

export interface LiveSessionOptions {
    model: string;
    voice: string;
}

export const GEMINI_LIVE_API_VERSION = "v1beta";
export const GEMINI_LIVE_WS_BASE =
    `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.${GEMINI_LIVE_API_VERSION}.GenerativeService.BidiGenerateContent`;

export const voiceConfig = {
    inputSampleRate: 16_000,
    outputSampleRate: 24_000,
    pricingReferenceUrl: "https://ai.google.dev/gemini-api/docs/pricing",
    models: [
        {
            id: "gemini-3.8-live",
            label: "Gemini 3.8 Live",
            description: "Modelo principal de áudio nativo com baixa latência.",
            pricing: {
                audioInputPerMillion: 3.00,
                textInputPerMillion: 0.75,
                audioOutputPerMillion: 12.00,
                textOutputPerMillion: 4.50,
                cachedInputMultiplier: 0.1,
            },
        },
        {
            id: "gemini-3.8-live-extended-thinking",
            label: "Gemini 3.8 Live Extended Thinking",
            description: "Áudio nativo com raciocínio aprofundado durante a conversa.",
            pricing: {
                audioInputPerMillion: 3.00,
                textInputPerMillion: 0.75,
                audioOutputPerMillion: 12.00,
                textOutputPerMillion: 4.50,
                cachedInputMultiplier: 0.1,
            },
        },
        {
            id: "gemini-3.1-flash-live-preview",
            label: "Gemini 3.1 Flash Live (preview)",
            description: "Modelo Flash Live da geração 3.1.",
            pricing: {
                audioInputPerMillion: 3.00,
                textInputPerMillion: 0.75,
                audioOutputPerMillion: 12.00,
                textOutputPerMillion: 4.50,
                cachedInputMultiplier: 0.1,
            },
        },
        {
            id: "gemini-2.5-flash-native-audio-preview-12-2025",
            label: "Gemini 2.5 Flash Native Audio (preview)",
            description: "Modelo nativo de áudio da geração 2.5.",
            pricing: {
                audioInputPerMillion: 3.00,
                textInputPerMillion: 0.50,
                audioOutputPerMillion: 12.00,
                textOutputPerMillion: 2.00,
                cachedInputMultiplier: 0.1,
            },
        },
    ] satisfies LiveModelConfig[],
    voices: [
        { id: "Puck", label: "Puck (animada)" },
        { id: "Charon", label: "Charon (grave)" },
        { id: "Kore", label: "Kore (firme)" },
        { id: "Fenrir", label: "Fenrir (expressiva)" },
        { id: "Aoede", label: "Aoede (natural)" },
        { id: "Zephyr", label: "Zephyr (clara)" },
        { id: "Leda", label: "Leda (suave)" },
        { id: "Orus", label: "Orus (nítida)" },
    ] satisfies LiveVoiceConfig[],
};

export function getApiKey(): string {
    return (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
}

export function buildLiveWsUrl(apiKey: string): string {
    const url = new URL(GEMINI_LIVE_WS_BASE);
    url.searchParams.set("key", apiKey);
    return url.toString();
}

export function buildLiveSetupMessage({ model, voice }: LiveSessionOptions) {
    return {
        setup: {
            model: `models/${model}`,
            generationConfig: {
                responseModalities: ["AUDIO"],
                speechConfig: {
                    voiceConfig: {
                        prebuiltVoiceConfig: {
                            voiceName: voice,
                        },
                    },
                },
            },
            systemInstruction: {
                parts: [
                    {
                        text: "Converse em português brasileiro, com respostas breves e naturais. Espere a pessoa falar antes de responder.",
                    },
                ],
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
        },
    };
}

export function createAudioChunkMessage(pcmBuffer: Buffer) {
    return {
        realtimeInput: {
            audio: {
                mimeType: `audio/pcm;rate=${voiceConfig.inputSampleRate}`,
                data: pcmBuffer.toString("base64"),
            },
        },
    };
}

export function createAudioStreamEndMessage() {
    return {
        realtimeInput: {
            audioStreamEnd: true,
        },
    };
}
