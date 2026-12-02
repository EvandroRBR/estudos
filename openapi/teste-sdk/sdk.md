A documentação que você está procurando é a **API Reference**, especificamente a versão TypeScript. Ela é diferente dos guias de aprendizado, pois descreve os métodos, parâmetros, tipos e valores aceitos pelo SDK.

## **1. Documentação do&#x20;**`reasoning`

[**Reasoning models**](https://developers.openai.com/api/docs/guides/reasoning?utm_source=chatgpt.com)

Explica o funcionamento do raciocínio dos modelos.

[**GPT-6 Luna**](https://developers.openai.com/api/docs/models/gpt-6-luna?utm_source=chatgpt.com)

Parâmetros e funcionalidades suportados pelo modelo que você está utilizando.

No GPT-6 Luna, atualmente você pode utilizar os seguintes valores para `reasoning.effort`:

| Valor    | Esforço de raciocínio |
| -------- | --------------------- |
| `none`   | Desativado            |
| `low`    | Baixo                 |
| `medium` | Médio (padrão)        |
| `high`   | Alto                  |
| `xhigh`  | Muito alto            |
| `max`    | Máximo                |

[image](https://www.google.com/s2/favicons?domain=https://developers.openai.com\&sz=32)

OpenAI API

```
const response = await client.responses.create({
  model: "gpt-6-luna",
  input: "Return 'Hello, World!'",
  reasoning: {
    effort: "none",
  },
});
```

## **2. Documentação dos parâmetros do&#x20;**`responses.create()`

[**Create a model response — TypeScript**](https://developers.openai.com/api/reference/typescript/resources/responses/methods/create?utm_source=chatgpt.com)

Essa é a referência do método que você está utilizando. Nela você poderá explorar parâmetros como `model`, `input`, `reasoning`, `tools`, `temperature`, `instructions`, `stream` e outros.

A disponibilidade de alguns parâmetros depende do modelo escolhido.

## **3. Outros métodos além do&#x20;**`client.responses.create()`

O SDK possui diversos recursos, organizados por responsabilidade. Estes são alguns dos principais, sem pretensão de listar todos:

| Método                                 | Finalidade                         |
| -------------------------------------- | ---------------------------------- |
| `client.responses.create()`            | Gerar respostas                    |
| `client.responses.retrieve()`          | Recuperar uma resposta existente   |
| `client.responses.delete()`            | Excluir uma resposta               |
| `client.responses.cancel()`            | Cancelar uma geração em background |
| `client.responses.inputTokens.count()` | Contar tokens de entrada           |
| `client.conversations.create()`        | Criar uma conversa persistente     |
| `client.images.generate()`             | Gerar imagens                      |
| `client.images.edit()`                 | Editar imagens                     |
| `client.audio.speech.create()`         | Transformar texto em áudio         |
| `client.audio.transcriptions.create()` | Transformar áudio em texto         |
| `client.embeddings.create()`           | Gerar vetores de embeddings        |
| `client.models.list()`                 | Listar modelos disponíveis         |
| `client.files.create()`                | Enviar arquivos                    |
| `client.vectorStores.create()`         | Criar armazenamento vetorial       |
| `client.moderations.create()`          | Analisar conteúdo                  |
| `client.batches.create()`              | Processar requisições em lote      |
| `client.agents.create()`               | Criar agentes                      |

Todos esses recursos estão organizados no menu lateral da [**API Reference — TypeScript**](https://developers.openai.com/api/reference/typescript?utm_source=chatgpt.com).

## **4. Explorando o SDK pelo VS Code**

Como você está programando em TypeScript, existe uma maneira bastante prática de descobrir esses recursos sem precisar sair do editor.

Digite:

```
client.
```

E pressione `Ctrl + Espaço` para visualizar os recursos disponíveis.

Você também pode importar o tipo utilizado pelo método `responses.create()`:

```
import type { ResponseCreateParams } from "openai/resources/responses/responses";
```

E declarar os parâmetros separadamente:

```
const params: ResponseCreateParams = {
  model: "gpt-6-luna",
  input: "Hello, World!",
  reasoning: {
    effort: "none",
  },
};

const response = await client.responses.create(params);
```

Assim, você consegue explorar as propriedades disponíveis pelo IntelliSense e utilizar `F12` para navegar até suas definições.

**Sugiro favoritar a API Reference do TypeScript.** Ela será sua principal fonte de consulta durante o desenvolvimento, enquanto os guias da documentação servirão para entender os conceitos e exemplos de utilização.A documentação que você está procurando é a **API Reference**, especificamente a versão TypeScript. Ela é diferente dos guias de aprendizado, pois descreve os métodos, parâmetros, tipos e valores aceitos pelo SDK.

## **1. Documentação do&#x20;**`reasoning`

[**Reasoning models**](https://developers.openai.com/api/docs/guides/reasoning?utm_source=chatgpt.com)

Explica o funcionamento do raciocínio dos modelos.

[**GPT-6 Luna**](https://developers.openai.com/api/docs/models/gpt-6-luna?utm_source=chatgpt.com)

Parâmetros e funcionalidades suportados pelo modelo que você está utilizando.

No GPT-6 Luna, atualmente você pode utilizar os seguintes valores para `reasoning.effort`:

| Valor    | Esforço de raciocínio |
| -------- | --------------------- |
| `none`   | Desativado            |
| `low`    | Baixo                 |
| `medium` | Médio (padrão)        |
| `high`   | Alto                  |
| `xhigh`  | Muito alto            |
| `max`    | Máximo                |

[image](https://www.google.com/s2/favicons?domain=https://developers.openai.com\&sz=32)

OpenAI API

```
const response = await client.responses.create({
  model: "gpt-6-luna",
  input: "Return 'Hello, World!'",
  reasoning: {
    effort: "none",
  },
});
```

## **2. Documentação dos parâmetros do&#x20;**`responses.create()`

[**Create a model response — TypeScript**](https://developers.openai.com/api/reference/typescript/resources/responses/methods/create?utm_source=chatgpt.com)

Essa é a referência do método que você está utilizando. Nela você poderá explorar parâmetros como `model`, `input`, `reasoning`, `tools`, `temperature`, `instructions`, `stream` e outros.

A disponibilidade de alguns parâmetros depende do modelo escolhido.

## **3. Outros métodos além do&#x20;**`client.responses.create()`

O SDK possui diversos recursos, organizados por responsabilidade. Estes são alguns dos principais, sem pretensão de listar todos:

| Método                                 | Finalidade                         |
| -------------------------------------- | ---------------------------------- |
| `client.responses.create()`            | Gerar respostas                    |
| `client.responses.retrieve()`          | Recuperar uma resposta existente   |
| `client.responses.delete()`            | Excluir uma resposta               |
| `client.responses.cancel()`            | Cancelar uma geração em background |
| `client.responses.inputTokens.count()` | Contar tokens de entrada           |
| `client.conversations.create()`        | Criar uma conversa persistente     |
| `client.images.generate()`             | Gerar imagens                      |
| `client.images.edit()`                 | Editar imagens                     |
| `client.audio.speech.create()`         | Transformar texto em áudio         |
| `client.audio.transcriptions.create()` | Transformar áudio em texto         |
| `client.embeddings.create()`           | Gerar vetores de embeddings        |
| `client.models.list()`                 | Listar modelos disponíveis         |
| `client.files.create()`                | Enviar arquivos                    |
| `client.vectorStores.create()`         | Criar armazenamento vetorial       |
| `client.moderations.create()`          | Analisar conteúdo                  |
| `client.batches.create()`              | Processar requisições em lote      |
| `client.agents.create()`               | Criar agentes                      |

Todos esses recursos estão organizados no menu lateral da [**API Reference — TypeScript**](https://developers.openai.com/api/reference/typescript?utm_source=chatgpt.com).

## **4. Explorando o SDK pelo VS Code**

Como você está programando em TypeScript, existe uma maneira bastante prática de descobrir esses recursos sem precisar sair do editor.

Digite:

```
client.
```

E pressione `Ctrl + Espaço` para visualizar os recursos disponíveis.

Você também pode importar o tipo utilizado pelo método `responses.create()`:

```
import type { ResponseCreateParams } from "openai/resources/responses/responses";
```

E declarar os parâmetros separadamente:

```
const params: ResponseCreateParams = {
  model: "gpt-6-luna",
  input: "Hello, World!",
  reasoning: {
    effort: "none",
  },
};

const response = await client.responses.create(params);
```

Assim, você consegue explorar as propriedades disponíveis pelo IntelliSense e utilizar `F12` para navegar até suas definições.

**Sugiro favoritar a API Reference do TypeScript.** Ela será sua principal fonte de consulta durante o desenvolvimento, enquanto os guias da documentação servirão para entender os conceitos e exemplos de utilização.