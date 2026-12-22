import { getSupabaseClient, hasSupabaseEnv } from "@/lib/supabase";
import { requireSession } from "@/lib/auth";
import { PrintControls } from "./print-controls";
import { rotuloFormaPagamento } from "@/lib/forma-pagamento";
import { formatarNumeroPedido } from "@/lib/numero-pedido";
import { formatarData, formatarDataCurta } from "@/lib/datas";
import { faltaPesar, formatarPeso } from "@/lib/travessa";

type PedidoDetalhe = {
  id: string;
  numero: number;
  created_at: string;
  data_entrega_prevista: string | null;
  data_entrega: string | null;
  forma_pagamento: string | null;
  total: number;
  clientes: { nome: string; endereco: string | null } | { nome: string; endereco: string | null }[] | null;
  pedido_itens: {
    id: string;
    quantidade: number;
    subtotal: number;
    peso_travessa: number | null;
    peso_total: number | null;
    preco_kg: number | null;
    produtos: { nome: string } | { nome: string }[] | null;
  }[];
};

type PageProps = {
  params: Promise<{ id: string }>;
};

function formatarMoeda(valor: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(valor);
}

function extrairNomeRelacao(
  relacao: { nome: string } | { nome: string }[] | null | undefined,
  fallback: string,
) {
  if (!relacao) return fallback;
  if (Array.isArray(relacao)) return relacao[0]?.nome ?? fallback;
  return relacao.nome ?? fallback;
}

function extrairEnderecoRelacao(
  relacao:
    | { nome: string; endereco: string | null }
    | { nome: string; endereco: string | null }[]
    | null
    | undefined,
  fallback: string,
) {
  if (!relacao) return fallback;
  if (Array.isArray(relacao)) return relacao[0]?.endereco ?? fallback;
  return relacao.endereco ?? fallback;
}

export default async function ImprimirPedidoPage({ params }: PageProps) {
  const { id } = await params;
  const sessao = await requireSession();

  if (!hasSupabaseEnv()) {
    return <main className="p-4">Supabase nao configurado.</main>;
  }

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("pedidos")
    .select(
      "id, numero, created_at, data_entrega_prevista, data_entrega, forma_pagamento, total, clientes(nome, endereco), pedido_itens(id, quantidade, subtotal, peso_travessa, peso_total, preco_kg, produtos(nome))",
    )
    .eq("tenant_id", sessao.tenantId)
    .eq("id", id)
    .single();

  if (error || !data) {
    return <main className="p-4">Pedido nao encontrado.</main>;
  }

  const pedido = data as PedidoDetalhe;
  const pesagemPendente = pedido.pedido_itens.some(faltaPesar);
  const nomeCliente = extrairNomeRelacao(pedido.clientes, "Nao informado");
  const codigoPedido = formatarNumeroPedido(pedido.numero);
  const nomeArquivo = `comanda-${nomeCliente
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}-${codigoPedido}.png`;

  return (
    <main className="mx-auto max-w-md p-4 text-sm text-black">
      <style>{`
        @media print {
          @page { size: 80mm auto; margin: 4mm; }
          body { background: white; }
        }
      `}</style>

      <PrintControls comandaId="comanda" nomeArquivo={nomeArquivo} />

      <section id="comanda" className="rounded border border-black/20 p-3 font-bold">
        <h1 className="text-center text-base font-semibold">Comanda do Pedido</h1>
        <p className="mt-1 text-center text-xs">Pedido #{codigoPedido}</p>

        <hr className="my-3 border-dashed border-black/30" />

        <p>
          <strong>Cliente:</strong> {nomeCliente}
        </p>
        <p>
          <strong>Endereco:</strong> {extrairEnderecoRelacao(pedido.clientes, "Nao informado")}
        </p>
        <p>
          <strong>Criado em:</strong> {formatarData(pedido.created_at)}
        </p>
        {pedido.data_entrega_prevista ? (
          <p>
            <strong>Data de Entrega:</strong> {formatarDataCurta(pedido.data_entrega_prevista)}
          </p>
        ) : null}
        {pedido.data_entrega ? (
          <p>
            <strong>Entregue em:</strong> {formatarData(pedido.data_entrega)}
          </p>
        ) : null}

        <hr className="my-3 border-dashed border-black/30" />

        <ul className="space-y-1">
          {pedido.pedido_itens.map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-2">
              <span>
                {extrairNomeRelacao(item.produtos, "Produto")} x{item.quantidade}
                {item.peso_travessa && item.peso_total && item.preco_kg ? (
                  <span className="block text-xs">
                    {formatarPeso(item.peso_total - item.peso_travessa)} x {formatarMoeda(item.preco_kg)}/kg
                  </span>
                ) : null}
                {faltaPesar(item) && item.peso_travessa && item.preco_kg ? (
                  <span className="block text-xs">
                    Travessa: {formatarPeso(item.peso_travessa)} | {formatarMoeda(item.preco_kg)}/kg
                  </span>
                ) : null}
              </span>
              <span className="shrink-0">{faltaPesar(item) ? "A pesar" : formatarMoeda(item.subtotal)}</span>
            </li>
          ))}
        </ul>

        <hr className="my-3 border-dashed border-black/30" />

        <p className="flex items-center justify-between text-base font-bold">
          <span>{pesagemPendente ? "Total sem a travessa" : "Total"}</span>
          <span>{formatarMoeda(pedido.total)}</span>
        </p>
        <p className="mt-1">
          <strong>Pagamento:</strong> {rotuloFormaPagamento(pedido.forma_pagamento) || "Nao informado"}
        </p>
      </section>
    </main>
  );
}
