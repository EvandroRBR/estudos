import { readFile } from "node:fs/promises";

export const agentStateFile = new URL("../.agent.json", import.meta.url);

export function readConfig() {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  const voiceId = process.env.ELEVENLABS_VOICE_ID?.trim();

  if (!apiKey || !voiceId) {
    throw new Error("Preencha ELEVENLABS_API_KEY e ELEVENLABS_VOICE_ID no arquivo .env.");
  }

  return { apiKey, voiceId };
}

export async function readAgentState() {
  try {
    const state = JSON.parse(await readFile(agentStateFile, "utf8"));
    if (typeof state?.agentId !== "string" || !state.agentId ||
        typeof state.voiceId !== "string" || !state.voiceId) {
      throw new Error("O arquivo .agent.json precisa conter agentId e voiceId.");
    }
    return state;
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

export function elevenLabsError(error) {
  const status = Number.isInteger(error.statusCode) ? ` (HTTP ${error.statusCode})` : "";
  const code = error.body?.detail?.status;
  const detail = typeof code === "string" && /^[a-z0-9_-]{1,80}$/i.test(code) ? ` — ${code}` : "";
  return `A solicitação à ElevenLabs falhou${status}${detail}.`;
}
