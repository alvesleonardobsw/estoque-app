"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getSupabaseClient, hasSupabaseEnv, mensagemErro } from "@/lib/supabase";
import { ehMes } from "@/lib/financeiro";
import { lerFiltroStatus, urlPedidos } from "@/lib/url-pedidos";
import { ehFormaPagamento } from "@/lib/forma-pagamento";
import { lerPeso, pesoInvalido } from "@/lib/travessa";
import { avisarEstoque, fotoEstoqueParaAviso } from "@/lib/aviso-estoque-servidor";

type ActionState = {
  ok: boolean;
  message: string;
};

type PedidoItemInput = {
  produto_id: string;
  quantidade: number;
  // Em kg; so usados na travessa (o banco calcula o valor e ignora nos demais).
  peso_travessa: number | null;
  peso_total: number | null;
};

export async function salvarPedido(_: ActionState, formData: FormData): Promise<ActionState> {
  if (!hasSupabaseEnv()) {
    return { ok: false, message: "Configure o Supabase antes de criar pedidos." };
  }

  const sessao = await requireSession();
  const pedidoId = String(formData.get("pedido_id") ?? "").trim();
  const clienteId = String(formData.get("cliente_id") ?? "").trim();
  const dataEntregaPrevistaRaw = String(formData.get("data_entrega_prevista") ?? "").trim();
  const itensBrutos = String(formData.get("itens") ?? "[]");

  if (dataEntregaPrevistaRaw && !/^\d{4}-\d{2}-\d{2}$/.test(dataEntregaPrevistaRaw)) {
    return { ok: false, message: "Data de entrega invalida." };
  }

  if (!clienteId) {
    return { ok: false, message: "Selecione um cliente." };
  }

  let itens: PedidoItemInput[] = [];

  try {
    const parsed = JSON.parse(itensBrutos);
    if (!Array.isArray(parsed)) {
      return { ok: false, message: "Itens invalidos no pedido." };
    }

    // Sem isto, um peso total digitado errado viraria "ainda nao pesou" e salvaria com valor 0.
    const pesos = parsed.flatMap((item) => [item?.peso_travessa, item?.peso_total]);
    if (pesos.some((peso) => pesoInvalido(String(peso ?? "")))) {
      return { ok: false, message: "Informe os pesos em kg, com ate 3 casas (ex.: 3,750)." };
    }

    itens = parsed
      .map((item) => ({
        produto_id: String(item?.produto_id ?? "").trim(),
        quantidade: Number(item?.quantidade ?? 0),
        peso_travessa: lerPeso(String(item?.peso_travessa ?? "")),
        peso_total: lerPeso(String(item?.peso_total ?? "")),
      }))
      .filter((item) => item.produto_id && Number.isInteger(item.quantidade) && item.quantidade > 0);
  } catch {
    return { ok: false, message: "Nao foi possivel ler os itens do pedido." };
  }

  if (itens.length === 0) {
    return { ok: false, message: "Adicione pelo menos um item ao pedido." };
  }

  const supabase = getSupabaseClient();
  const estoqueAntes = await fotoEstoqueParaAviso(sessao);
  const { data, error } = pedidoId
    ? await supabase.rpc("atualizar_pedido", {
        p_tenant_id: sessao.tenantId,
        p_pedido_id: pedidoId,
        p_cliente_id: clienteId,
        p_itens: itens,
      })
    : await supabase.rpc("registrar_pedido", {
        p_tenant_id: sessao.tenantId,
        p_cliente_id: clienteId,
        p_itens: itens,
      });

  if (error) {
    return { ok: false, message: `Erro ao salvar pedido: ${mensagemErro(error)}` };
  }

  const pedidoPersistidoId = pedidoId || (typeof data === "string" ? data : "");
  if (pedidoPersistidoId) {
    const { error: erroDataEntrega } = await supabase.rpc("atualizar_data_entrega_prevista_pedido", {
      p_tenant_id: sessao.tenantId,
      p_pedido_id: pedidoPersistidoId,
      p_data_entrega_prevista: dataEntregaPrevistaRaw || null,
    });

    if (erroDataEntrega) {
      return {
        ok: false,
        message: `Pedido salvo, mas falhou ao salvar data de entrega: ${mensagemErro(erroDataEntrega)}`,
      };
    }
  }

  avisarEstoque(sessao, estoqueAntes, pedidoId ? "pedido editado" : "novo pedido");

  revalidatePath("/pedidos");
  revalidatePath("/produtos");
  revalidatePath("/");

  if (pedidoId) {
    const mes = formData.get("mes_filtro");
    redirect(urlPedidos(lerFiltroStatus(formData.get("status_filtro")), ehMes(mes) ? mes : ""));
  }

  return { ok: true, message: "Pedido salvo com sucesso." };
}

export async function excluirPedido(formData: FormData) {
  if (!hasSupabaseEnv()) return;
  const sessao = await requireSession();

  const pedidoId = String(formData.get("pedido_id") ?? "").trim();
  if (!pedidoId) return;

  const supabase = getSupabaseClient();
  const estoqueAntes = await fotoEstoqueParaAviso(sessao);
  const { error } = await supabase.rpc("excluir_pedido", {
    p_tenant_id: sessao.tenantId,
    p_pedido_id: pedidoId,
  });
  if (!error) avisarEstoque(sessao, estoqueAntes, "pedido excluído");

  revalidatePath("/pedidos");
  revalidatePath("/produtos");
  revalidatePath("/");
}

export async function atualizarStatusPedido(formData: FormData) {
  if (!hasSupabaseEnv()) return;
  const sessao = await requireSession();

  const pedidoId = String(formData.get("pedido_id") ?? "").trim();
  const status = String(formData.get("status") ?? "").trim();
  if (!pedidoId) return;
  if (status !== "pendente" && status !== "entregue") return;

  const supabase = getSupabaseClient();
  const estoqueAntes = await fotoEstoqueParaAviso(sessao);
  const { error } = await supabase.rpc("atualizar_status_pedido", {
    p_tenant_id: sessao.tenantId,
    p_pedido_id: pedidoId,
    p_status: status,
  });
  if (!error) {
    avisarEstoque(sessao, estoqueAntes, status === "entregue" ? "pedido entregue" : "pedido voltou para pendente");
  }

  revalidatePath("/pedidos");
  revalidatePath("/");
}

export async function atualizarFormaPagamentoPedido(formData: FormData) {
  if (!hasSupabaseEnv()) return;
  const sessao = await requireSession();

  const pedidoId = String(formData.get("pedido_id") ?? "").trim();
  const formaPagamento = String(formData.get("forma_pagamento") ?? "").trim();
  if (!pedidoId) return;
  if (formaPagamento && !ehFormaPagamento(formaPagamento)) return;

  const supabase = getSupabaseClient();
  await supabase.rpc("atualizar_forma_pagamento_pedido", {
    p_tenant_id: sessao.tenantId,
    p_pedido_id: pedidoId,
    p_forma_pagamento: formaPagamento || null,
  });

  revalidatePath("/pedidos");
}

export async function atualizarPagoPedido(formData: FormData) {
  if (!hasSupabaseEnv()) return;
  const sessao = await requireSession();

  const pedidoId = String(formData.get("pedido_id") ?? "").trim();
  const pago = String(formData.get("pago") ?? "");
  if (!pedidoId) return;
  if (pago !== "sim" && pago !== "nao") return;

  const supabase = getSupabaseClient();
  await supabase.rpc("atualizar_pago_pedido", {
    p_tenant_id: sessao.tenantId,
    p_pedido_id: pedidoId,
    p_pago: pago === "sim",
  });

  revalidatePath("/pedidos");
}
