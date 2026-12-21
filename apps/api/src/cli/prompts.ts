// Reutilizado de Betech (apps/api/src/cli/prompts.ts): lectura interactiva sin eco para contraseñas.
import { emitKeypressEvents } from "node:readline";
import { createInterface } from "node:readline/promises";

export class PromptError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export async function readValue(
  prompt: string,
  environmentValue?: string
): Promise<string> {
  if (environmentValue?.trim()) {
    return environmentValue.trim();
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new PromptError("INTERACTIVE_INPUT_REQUIRED");
  }
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await terminal.question(prompt)).trim();
  } finally {
    terminal.close();
  }
}

export function readSecret(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      reject(new PromptError("INTERACTIVE_PASSWORD_REQUIRED"));
      return;
    }

    const input = process.stdin;
    const wasRaw = input.isRaw;
    emitKeypressEvents(input);
    input.setRawMode(true);
    input.resume();
    process.stdout.write(prompt);
    let value = "";

    const finish = (error?: Error) => {
      input.removeListener("keypress", onKeypress);
      input.setRawMode(wasRaw ?? false);
      input.pause();
      process.stdout.write("\n");
      if (error) {
        reject(error);
      } else {
        resolve(value);
      }
    };

    const onKeypress = (character: string, key: { name?: string; ctrl?: boolean }) => {
      if (key.ctrl && key.name === "c") {
        finish(new PromptError("PROMPT_CANCELLED"));
      } else if (key.name === "return" || key.name === "enter") {
        finish();
      } else if (key.name === "backspace") {
        value = value.slice(0, -1);
      } else if (!key.ctrl && character) {
        value += character;
      }
    };

    input.on("keypress", onKeypress);
  });
}
