import OpenAI from "openai";

const client = new OpenAI();

const gpt6LunaInputPrice = 0.10 / 1_000_000;
const gpt6LunaOutputPrice = 0.50 / 1_000_000;

const gpt56LunaInputPrice = 0.20 / 1_000_000;
const gpt56LunaOutputPrice = 1.20 / 1_000_000;

const gpt61TerraInputPrice = 1.00 / 1_000_000;
const gpt61TerraOutputPrice = 5.00 / 1_000_000;

const gpt62SolInputPrice = 2.00 / 1_000_000;
const gpt62SolOutputPrice = 10.00 / 1_000_000;

const input = `Escreva um texto longo, em português, sobre a importância de aprender ao longo da vida. 
Desenvolva as ideias com exemplos do cotidiano, explique como a curiosidade, a leitura, a prática e a troca de experiências ajudam as pessoas a crescer, e conclua com uma reflexão inspiradora. Não use tópicos: escreva em parágrafos bem desenvolvidos.`;

const response = await client.responses.create({
  model: "gpt-6.1-terra",
  input,
  reasoning: {
    effort: "none",
  },
  temperature: 2,
});



  const inputCost = response.usage!.input_tokens * gpt6LunaInputPrice;
const outputCost = response.usage!.output_tokens * gpt6LunaOutputPrice;

const totalCost = inputCost + outputCost;

console.log(response.output_text);
console.log("\ninputTokens: ", response.usage!.input_tokens);
console.log("outputTokens: ", response.usage!.output_tokens);
console.log("totalCost: ", totalCost.toFixed(10));
