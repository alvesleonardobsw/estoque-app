import { contaDoGrupoTelegram } from "@/lib/auth";
import { lerFotoEstoque } from "@/lib/aviso-estoque-servidor";
import { mensagemEstoqueCompleto } from "@/lib/aviso-estoque";
import { formatarData } from "@/lib/datas";
import { hasSupabaseEnv } from "@/lib/supabase";
import { chatDoComandoEstoque, enviarTelegram, segredoWebhookValido } from "@/lib/telegram";

// Webhook do bot do Telegram (cadastrado com setWebhook + secret_token).
// Responde ao comando /estoque com o estoque completo, so nos grupos ligados a uma conta
// (TELEGRAM_CHAT_ID / TELEGRAM_CHAT_ID_2). Qualquer outra mensagem e ignorada.
// Sempre devolve 200 para requisicoes validas: erro aqui faria o Telegram reenviar o update.
export async function POST(request: Request) {
  const segredo = String(process.env.TELEGRAM_WEBHOOK_SECRET ?? "").trim();
  if (!segredoWebhookValido(request.headers.get("x-telegram-bot-api-secret-token"), segredo)) {
    return new Response(null, { status: 401 });
  }

  const update = await request.json().catch(() => null);
  const chatId = chatDoComandoEstoque(update);
  const conta = chatId ? contaDoGrupoTelegram(chatId) : null;
  const token = String(process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
  if (!chatId || !conta || !token || !hasSupabaseEnv()) {
    return Response.json({ ok: true });
  }

  try {
    const foto = await lerFotoEstoque(conta.tenantId);
    await enviarTelegram(token, chatId, mensagemEstoqueCompleto(foto, formatarData(new Date().toISOString())));
  } catch (erro) {
    console.error("Comando /estoque: falha ao ler o estoque:", erro);
    await enviarTelegram(token, chatId, "Não consegui ler o estoque agora. Tente de novo em alguns instantes.");
  }

  return Response.json({ ok: true });
}
