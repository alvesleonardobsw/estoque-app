import { diaEmBrasilia, fecharMeses, vendasDosPedidos, type Lancamento, type PedidoVenda } from "./financeiro";
import { getSupabaseClient, mensagemErro } from "./supabase";

type Relacao<T> = T | T[] | null;

type PedidoBanco = Omit<PedidoVenda, "cliente" | "itens"> & {
  clientes: Relacao<{ nome: string }>;
  pedido_itens: {
    quantidade: number;
    subtotal: number;
    produtos: Relacao<PedidoVenda["itens"][number]["produto"]>;
  }[];
};

const TAMANHO_PAGINA = 1000;

function primeiro<T>(relacao: Relacao<T>) {
  return Array.isArray(relacao) ? (relacao[0] ?? null) : relacao;
}

// O Supabase devolve no maximo 1000 linhas por consulta; sem paginar, os totais sairiam
// errados (sem erro nenhum) quando o historico crescesse.
async function lerTudo<T>(
  consultar: (de: number, ate: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
) {
  const linhas: T[] = [];
  for (;;) {
    const { data, error } = await consultar(linhas.length, linhas.length + TAMANHO_PAGINA - 1);
    if (error) throw new Error(mensagemErro(error));
    const pagina = (data ?? []) as T[];
    linhas.push(...pagina);
    if (pagina.length < TAMANHO_PAGINA) return linhas;
  }
}

export async function carregarFinanceiro(tenantId: string) {
  const supabase = getSupabaseClient();
  const mesAtual = diaEmBrasilia(new Date().toISOString()).slice(0, 7);

  const { data: config, error } = await supabase
    .from("financeiro_config")
    .select("mes_inicial, saldo_inicial")
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (error) throw new Error(mensagemErro(error));

  const mesInicial = config ? String(config.mes_inicial).slice(0, 7) : mesAtual;
  const saldoInicial = config ? Number(config.saldo_inicial) : 0;
  const primeiroDia = `${mesInicial}-01`;

  // Pedidos de todo o historico: os anteriores ao mes inicial so entram nas estatisticas.
  const [pedidos, lancamentos] = await Promise.all([
    lerTudo<PedidoBanco>((de, ate) =>
      supabase
        .from("pedidos")
        .select(
          "status, pago, forma_pagamento, data_entrega_prevista, data_entrega, created_at, clientes(nome), pedido_itens(quantidade, subtotal, produtos(nome, sabor, preco_variavel))",
        )
        .eq("tenant_id", tenantId)
        .order("created_at")
        .order("id")
        .range(de, ate),
    ),
    lerTudo<Lancamento>((de, ate) =>
      supabase
        .from("financeiro_lancamentos")
        .select("id, tipo, descricao, data, forma_pagamento, quantidade, valor_unitario, valor_total")
        .eq("tenant_id", tenantId)
        .gte("data", primeiroDia)
        .order("created_at")
        .order("id")
        .range(de, ate),
    ),
  ]);

  const vendas = vendasDosPedidos(
    pedidos.map((pedido) => ({
      ...pedido,
      cliente: primeiro(pedido.clientes)?.nome ?? "Cliente não encontrado",
      itens: pedido.pedido_itens.flatMap((item) => {
        const produto = primeiro(item.produtos);
        return produto ? [{ produto, quantidade: item.quantidade, subtotal: item.subtotal }] : [];
      }),
    })),
  );

  return {
    configurado: Boolean(config),
    mesInicial,
    mesAtual,
    saldoInicial,
    vendas,
    meses: fecharMeses({ mesInicial, mesAtual, saldoInicial, vendas, lancamentos }),
  };
}
