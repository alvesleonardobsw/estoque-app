import { after } from "next/server";
import type { AuthSession } from "@/lib/auth";
import { getSupabaseClient } from "@/lib/supabase";
import { mensagemAvisoEstoque, montarFotoEstoque, mudancasEstoque, type FotoEstoque } from "@/lib/aviso-estoque";
import { enviarTelegram } from "@/lib/telegram";

// Uso nas server actions que mexem no estoque:
//   const antes = await fotoEstoqueParaAviso(sessao);   // antes da operacao
//   ...operacao...
//   avisarEstoque(sessao, antes, "pedido entregue");    // depois, se deu certo
// Sem TELEGRAM_BOT_TOKEN ou sem grupo na conta, nao faz nada (nem a consulta extra).

function tokenBot() {
  return String(process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
}

export async function lerFotoEstoque(tenantId: string): Promise<FotoEstoque> {
  const supabase = getSupabaseClient();
  const [produtosResp, pendentesResp] = await Promise.all([
    supabase
      .from("produtos")
      .select("id, nome, estoque_atual")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .eq("preco_variavel", false),
    supabase
      .from("pedido_itens")
      .select("produto_id, quantidade, pedidos!inner(status)")
      .eq("tenant_id", tenantId)
      .eq("pedidos.status", "pendente"),
  ]);

  const erro = produtosResp.error ?? pendentesResp.error;
  if (erro) throw new Error(erro.message);

  return montarFotoEstoque(produtosResp.data ?? [], pendentesResp.data ?? []);
}

export async function fotoEstoqueParaAviso(sessao: AuthSession): Promise<FotoEstoque | null> {
  if (!tokenBot() || !sessao.telegramChatId) return null;
  try {
    return await lerFotoEstoque(sessao.tenantId);
  } catch (erro) {
    console.error("Aviso de estoque: falha ao ler o estoque antes da operacao:", erro);
    return null;
  }
}

// Le o estoque de novo e manda a mensagem depois da resposta (after), sem atrasar a tela.
export function avisarEstoque(sessao: AuthSession, antes: FotoEstoque | null, motivo: string) {
  if (!antes) return;
  const token = tokenBot();
  const { tenantId, telegramChatId } = sessao;

  after(async () => {
    try {
      const depois = await lerFotoEstoque(tenantId);
      const texto = mensagemAvisoEstoque(motivo, mudancasEstoque(antes, depois));
      if (texto) await enviarTelegram(token, telegramChatId, texto);
    } catch (erro) {
      console.error("Aviso de estoque: falha ao montar ou enviar:", erro);
    }
  });
}
