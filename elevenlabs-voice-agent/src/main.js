import { Conversation } from "@elevenlabs/client";

const button = document.querySelector("#conversation-button");
const status = document.querySelector("#conversation-status");
let currentSession = null;

function showStatus(state, message) {
  status.dataset.state = state;
  status.textContent = message;
}

function finish(session, state, message) {
  if (currentSession !== session) return;

  currentSession = null;
  button.textContent = "Iniciar conversa";
  button.disabled = false;
  showStatus(state, message);
}

function connectionError(error) {
  switch (error?.name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "Permita o acesso ao microfone no navegador e tente novamente.";
    case "NotFoundError":
    case "NotReadableError":
      return "Verifique se o microfone está conectado e disponível.";
    default:
      return "Não foi possível conectar ao agente. Tente novamente.";
  }
}

async function startConversation() {
  if (!navigator.mediaDevices?.getUserMedia) {
    showStatus("error", "Abra o endereço local do projeto em um navegador com acesso ao microfone.");
    return;
  }

  const session = { conversation: null, mode: "listening", closing: false, disconnected: false };
  currentSession = session;
  button.disabled = true;
  showStatus("busy", "Conectando ao agente…");

  const showMode = () => {
    showStatus("connected", session.mode === "speaking" ? "O agente está falando." : "O agente está ouvindo.");
  };

  try {
    const response = await fetch("/api/conversation-token", { method: "POST" });
    const data = await response.json();
    if (!response.ok) {
      finish(session, "error", data.error ?? "Não foi possível obter o token da conversa.");
      return;
    }

    session.conversation = await Conversation.startSession({
      conversationToken: data.token,
      connectionType: "webrtc",
      onModeChange: ({ mode }) => {
        session.mode = mode;
        if (currentSession === session && session.conversation && !session.closing) showMode();
      },
      onDisconnect: (details) => {
        session.disconnected = true;
        if (!session.conversation || session.closing) return;

        if (details?.reason === "error") {
          finish(session, "error", "A conexão caiu. Inicie uma nova conversa.");
        } else {
          finish(session, "idle", "Conversa encerrada.");
        }
      },
      onError: () => {
        if (currentSession === session && session.conversation && !session.closing) {
          showStatus("error", "Ocorreu um erro na conversa.");
        }
      },
    });

    if (session.disconnected) {
      finish(session, "error", "A conexão foi encerrada antes de iniciar a conversa. Tente novamente.");
      return;
    }

    button.textContent = "Encerrar conversa";
    button.disabled = false;
    showMode();
  } catch (error) {
    finish(session, "error", connectionError(error));
  }
}

async function endConversation(session) {
  session.closing = true;
  button.disabled = true;
  showStatus("busy", "Encerrando a conversa…");

  try {
    await session.conversation.endSession();
    finish(session, "idle", "Conversa encerrada.");
  } catch {
    if (session.disconnected) {
      finish(session, "idle", "Conversa encerrada.");
      return;
    }
    session.closing = false;
    button.disabled = false;
    showStatus("error", "Não foi possível encerrar a conversa. Tente novamente.");
  }
}

button.addEventListener("click", () => {
  if (currentSession) {
    void endConversation(currentSession);
  } else {
    void startConversation();
  }
});
button.disabled = false;
