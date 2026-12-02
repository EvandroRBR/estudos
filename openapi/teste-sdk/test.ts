import { createInterface } from "node:readline/promises";

const rl = createInterface({
  input: process.stdin,
  output: process.stdout,
});

while (true) {
  const input = await rl.question("Digite o que vc quer: ");

  if (input === "sair") break;
}

rl.close();