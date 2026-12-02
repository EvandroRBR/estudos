import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { rename, unlink, writeFile } from "node:fs/promises";
import { agentStateFile, elevenLabsError, readAgentState, readConfig } from "./config.js";

const lockFile = new URL("../.agent.json.lock", import.meta.url);
const temporaryStateFile = new URL("../.agent.json.tmp", import.meta.url);

async function configureAgent() {
  const { apiKey, voiceId } = readConfig();
  try {
    await writeFile(lockFile, "", { flag: "wx" });
  } catch (error) {
    if (error.code === "EEXIST") {
      throw new Error("Já existe um setup em andamento. Se ele foi interrompido, remova .agent.json.lock antes de tentar novamente.");
    }
    throw error;
  }

  try {
    const savedAgent = await readAgentState();
    if (savedAgent?.voiceId === voiceId) {
      console.log(`Agente já configurado: ${savedAgent.agentId}`);
      return;
    }

    const client = new ElevenLabsClient({ apiKey });
    const agents = client.conversationalAi.agents;
    let agentId = savedAgent?.agentId;

    try {
      if (agentId) {
        await agents.update(agentId, {
          conversationConfig: { tts: { voiceId } },
        });
      } else {
        const agent = await agents.create({
          name: "Agente de voz local",
          conversationConfig: {
            agent: {
              language: "pt",
              firstMessage: "Olá! Sobre o que você gostaria de conversar?",
              prompt: {
                prompt: "Você é um assistente de voz. Converse em português do Brasil, com respostas claras, naturais e curtas.",
              },
            },
            tts: { voiceId, modelId: "eleven_flash_v2_5" },
          },
          platformSettings: { auth: { enableAuth: true } },
        }, { maxRetries: 0 });
        agentId = agent.agentId;
        console.log(`Agente criado na ElevenLabs: ${agentId}`);
      }
    } catch (error) {
      throw new Error(elevenLabsError(error));
    }

    await writeFile(temporaryStateFile, JSON.stringify({ agentId, voiceId }, null, 2) + "\n");
    await rename(temporaryStateFile, agentStateFile);
    console.log("Agente pronto. Execute npm start para abrir a página.");
  } finally {
    await unlink(lockFile);
  }
}

configureAgent().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
