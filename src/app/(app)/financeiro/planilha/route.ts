import { requireSession } from "@/lib/auth";
import { carregarFinanceiro } from "@/lib/financeiro-servidor";
import { montarPlanilha } from "@/lib/planilha";
import { hasSupabaseEnv } from "@/lib/supabase";
import { gerarXlsx } from "@/lib/xlsx";

// Baixa a planilha com todos os meses do controle. O layout de (app) nao protege rotas,
// entao a sessao e conferida aqui.
export async function GET() {
  const sessao = await requireSession();
  if (!hasSupabaseEnv()) {
    return new Response("Configure o Supabase antes de baixar a planilha.", { status: 503 });
  }

  try {
    const { meses, vendas, mesAtual } = await carregarFinanceiro(sessao.tenantId);
    // Abre na aba do mes atual (ou na ultima, se o controle comecar mais para frente).
    const aba = Math.max(0, meses.findIndex((item) => item.mes === mesAtual));
    return new Response(gerarXlsx(montarPlanilha(meses, vendas, mesAtual), aba), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Empadas Geral ${mesAtual}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (erro) {
    console.error("[financeiro] falha ao gerar a planilha:", erro);
    return new Response("Não foi possível gerar a planilha agora. Tente de novo em alguns instantes.", {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}
