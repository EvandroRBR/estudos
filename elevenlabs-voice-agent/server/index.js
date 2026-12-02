import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import express from "express";
import { fileURLToPath } from "node:url";
import { elevenLabsError, readAgentState, readConfig } from "./config.js";

const host = "127.0.0.1";
const port = 3000;
const origin = `http://${host}:${port}`;
const dist = fileURLToPath(new URL("../dist/", import.meta.url));

async function startServer() {
  const { apiKey, voiceId } = readConfig();
  const agent = await readAgentState();
  if (!agent || agent.voiceId !== voiceId) {
    throw new Error("Execute npm run setup para cadastrar o agente com a voz do .env.");
  }

  const client = new ElevenLabsClient({ apiKey });
  const app = express();

  app.post("/api/conversation-token", async (request, response) => {
    response.set("Cache-Control", "no-store");
    if (request.get("origin") !== origin) {
      return response.status(403).json({ error: "Abra a página pelo endereço local do projeto." });
    }

    try {
      const { token } = await client.conversationalAi.conversations.getWebrtcToken(
        { agentId: agent.agentId },
        { timeoutInSeconds: 15, maxRetries: 0 },
      );
      return response.json({ token });
    } catch (error) {
      console.error(elevenLabsError(error));
      return response.status(502).json({
        error: "A ElevenLabs não conseguiu iniciar a conversa. Confira a chave e a configuração do agente.",
      });
    }
  });

  app.use(express.static(dist));
  const server = app.listen(port, host);
  server.once("listening", () => console.log(`Agente de voz disponível em ${origin}`));
  server.once("error", (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

startServer().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
