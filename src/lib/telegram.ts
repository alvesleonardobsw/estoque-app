// Envio de mensagem por bot do Telegram (API HTTP oficial, sem biblioteca).
// Nunca lanca erro: o aviso e um extra e nao pode derrubar a operacao que o disparou.
// O texto vai com parse_mode HTML (<b>, <i>...): quem monta precisa escapar &, < e >.

import { timingSafeEqual } from "node:crypto";

type Fetch = typeof fetch;

export async function enviarTelegram(
  token: string,
  chatId: string,
  texto: string,
  fetchFn: Fetch = fetch,
): Promise<boolean> {
  if (!token || !chatId || !texto) return false;

  try {
    const resposta = await fetchFn(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: texto, parse_mode: "HTML", disable_web_page_preview: true }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!resposta.ok) {
      // O corpo traz a descricao do erro do Telegram; a URL (com o token) nao vai para o log.
      console.error(`Telegram respondeu ${resposta.status}: ${await resposta.text()}`);
      return false;
    }
    return true;
  } catch (erro) {
    console.error("Falha ao enviar mensagem no Telegram:", erro instanceof Error ? erro.message : erro);
    return false;
  }
}

// Webhook: o Telegram manda o segredo cadastrado no setWebhook no cabecalho
// X-Telegram-Bot-Api-Secret-Token. Sem segredo configurado, recusa tudo.
export function segredoWebhookValido(recebido: string | null, esperado: string) {
  if (!esperado || !recebido) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

// "/estoque" ou "/estoque@nome_do_bot" (o Telegram completa assim ao tocar no comando no grupo),
// ou so a palavra "estoque" sozinha na mensagem. Frases como "o estoque acabou?" sao ignoradas.
// A palavra sem barra so chega se o modo de privacidade do bot estiver desligado no BotFather.
export function chatDoComandoEstoque(update: unknown): string | null {
  const mensagem = (update as { message?: { text?: unknown; chat?: { id?: unknown } } } | null)?.message;
  const texto = typeof mensagem?.text === "string" ? mensagem.text.trim() : "";
  const comando = /^\/estoque(@\w+)?(\s|$)/i.test(texto) || /^estoque[\s!?.]*$/i.test(texto);
  if (!comando) return null;

  const chatId = mensagem?.chat?.id;
  return typeof chatId === "number" || typeof chatId === "string" ? String(chatId) : null;
}
