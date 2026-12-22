"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { ehData, ehMes, lerQuantidade, lerValor } from "@/lib/financeiro";
import { ehFormaPagamento } from "@/lib/forma-pagamento";
import { getSupabaseClient, hasSupabaseEnv, mensagemErro } from "@/lib/supabase";

type ActionState = {
  ok: boolean;
  message: string;
};

const SEM_BANCO = { ok: false, message: "Configure o Supabase antes de usar o financeiro." };

function campo(formData: FormData, nome: string) {
  return String(formData.get(nome) ?? "").trim();
}

export async function salvarLancamento(_: ActionState, formData: FormData): Promise<ActionState> {
  if (!hasSupabaseEnv()) return SEM_BANCO;
  const sessao = await requireSession();

  const id = campo(formData, "id");
  const tipo = campo(formData, "tipo");
  const descricao = campo(formData, "descricao");
  const data = campo(formData, "data");
  const formaPagamento = campo(formData, "forma_pagamento");
  // Retirada nao tem quantidade no formulario.
  const quantidade = tipo === "retirada" ? 1 : lerQuantidade(campo(formData, "quantidade"));
  const valor = lerValor(campo(formData, "valor"));

  if (tipo !== "despesa" && tipo !== "retirada") return { ok: false, message: "Tipo inválido." };
  if (!descricao) return { ok: false, message: "Informe a descrição." };
  if (!ehData(data)) return { ok: false, message: "Informe uma data válida." };
  if (formaPagamento && !ehFormaPagamento(formaPagamento)) {
    return { ok: false, message: "Forma de pagamento inválida." };
  }
  if (quantidade === null) return { ok: false, message: "Quantidade inválida (ex.: 2 ou 1,350)." };
  if (valor === null || valor <= 0) return { ok: false, message: "Valor inválido (ex.: 37,00)." };

  const supabase = getSupabaseClient();
  const linha = {
    tipo,
    descricao,
    data,
    forma_pagamento: formaPagamento || null,
    quantidade,
    valor_unitario: valor,
  };
  const { error } = id
    ? await supabase.from("financeiro_lancamentos").update(linha).eq("id", id).eq("tenant_id", sessao.tenantId)
    : await supabase.from("financeiro_lancamentos").insert({ ...linha, tenant_id: sessao.tenantId });

  if (error) return { ok: false, message: `Erro ao salvar: ${mensagemErro(error)}` };

  revalidatePath("/financeiro");
  if (id) redirect(`/financeiro?mes=${data.slice(0, 7)}`);
  return { ok: true, message: tipo === "despesa" ? "Despesa salva." : "Retirada salva." };
}

export async function excluirLancamento(formData: FormData) {
  if (!hasSupabaseEnv()) return;
  const sessao = await requireSession();
  const id = campo(formData, "id");
  if (!id) return;

  await getSupabaseClient().from("financeiro_lancamentos").delete().eq("id", id).eq("tenant_id", sessao.tenantId);
  revalidatePath("/financeiro");
}

export async function salvarConfig(_: ActionState, formData: FormData): Promise<ActionState> {
  if (!hasSupabaseEnv()) return SEM_BANCO;
  const sessao = await requireSession();

  const mes = campo(formData, "mes_inicial");
  const saldo = lerValor(campo(formData, "saldo_inicial"));
  if (!ehMes(mes)) return { ok: false, message: "Informe o mês inicial." };
  if (saldo === null) return { ok: false, message: "Saldo inválido (ex.: 1.250,00)." };

  const { error } = await getSupabaseClient()
    .from("financeiro_config")
    .upsert({ tenant_id: sessao.tenantId, mes_inicial: `${mes}-01`, saldo_inicial: saldo });
  if (error) return { ok: false, message: `Erro ao salvar: ${mensagemErro(error)}` };

  revalidatePath("/financeiro");
  return { ok: true, message: "Saldo inicial salvo." };
}
