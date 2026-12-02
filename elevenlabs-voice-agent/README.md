# Agente de voz ElevenLabs

Conversa por voz em português pelo navegador, com a voz definida em `ELEVENLABS_VOICE_ID`.

## Uso local

Requer Node.js 22.12 ou superior e uma chave da ElevenLabs com acesso ao ElevenAgents.

```sh
cd elevenlabs-voice-agent
npm install
cp -n .env.example .env
```

Preencha `ELEVENLABS_API_KEY` e `ELEVENLABS_VOICE_ID` no `.env` do projeto. Você pode usar os valores de `../elevenlabs/.env`.

```sh
npm run setup
npm start
```

Abra [a página local](http://127.0.0.1:3000), clique em **Iniciar conversa** e permita o acesso ao microfone.

O setup cadastra um agente privado e salva o ID em `.agent.json`. Se trocar a voz no `.env`, rode `npm run setup` novamente e reinicie o servidor. O navegador recebe um token temporário para cada conversa WebRTC.

[Documentação do SDK da ElevenLabs para o navegador](https://elevenlabs.io/docs/eleven-agents/libraries/java-script)
