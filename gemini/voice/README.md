# Laboratório de voz — Google Gemini Live API

Painel local para conversar por voz com os modelos da **Gemini Live API**, acompanhar a transcrição em tempo real, ouvir/baixar o áudio da conversa e estimar o custo consumido na sua chave de API.

## Como usar

1. Instale as dependências (no WSL):
   ```bash
   cd gemini/voice
   npm install
   ```

2. Crie sua chave em [Google AI Studio](https://aistudio.google.com/apikey) e coloque no arquivo `.env`:
   ```env
   GEMINI_API_KEY=sua_chave_aqui
   ```

3. Inicie o servidor local:
   ```bash
   npm run voice
   ```

4. Abra `http://127.0.0.1:3334` no navegador, escolha o modelo e a voz e clique em **Iniciar conversa**.

## Modelos incluídos

- `gemini-3.8-live` — Gemini 3.8 Live (principal, baixa latência)
- `gemini-3.8-live-extended-thinking` — Gemini 3.8 Live Extended Thinking (raciocínio aprofundado)
- `gemini-3.1-flash-live-preview` — Gemini 3.1 Flash Live (preview)
- `gemini-2.5-flash-native-audio-preview-12-2025` — Gemini 2.5 Flash Native Audio (preview)

## O que o painel oferece

- Conversa por voz em tempo real via WebSocket (`BidiGenerateContent`, PCM 16 kHz entrada / 24 kHz saída) com suporte a interrupção (*barge-in*).
- Transcrição em tempo real da sua fala e da resposta do Gemini, com botão para copiar.
- Reprodução ao vivo e gravação em WAV (player + download) do áudio do Gemini e do seu microfone ao encerrar a sessão.
- Estimativa de custo por sessão e acumulado total com base no `usageMetadata` informado pela API e nas tarifas oficiais por milhão de tokens da tier paga.
