import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apagarTenant, bancoServico, criarCliente, criarProduto, novoTenant, registrarPedido, rpc } from "./helpers";

const db = bancoServico();
const tenant = novoTenant();
let pedidoId: string;

async function lerPago() {
  const { data, error } = await db.from("pedidos").select("pago, status, total").eq("id", pedidoId).single();
  if (error) throw new Error(error.message);
  return data;
}

beforeAll(async () => {
  const cliente = await criarCliente(db, tenant);
  const produto = await criarProduto(db, tenant, { nome: "Empadão de Frango 500g", preco: 33 });
  pedidoId = await registrarPedido(db, tenant, cliente, [{ produto_id: produto, quantidade: 1 }]);
});

afterAll(async () => {
  await apagarTenant(db, tenant);
});

describe("atualizar_pago_pedido", () => {
  it("pedido novo nasce nao pago, e pagar nao mexe no status nem no total", async () => {
    const antes = await lerPago();
    expect(antes.pago).toBe(false);
    await rpc(db, "atualizar_pago_pedido", { p_tenant_id: tenant, p_pedido_id: pedidoId, p_pago: true });
    expect(await lerPago()).toEqual({ ...antes, pago: true });
    await rpc(db, "atualizar_pago_pedido", { p_tenant_id: tenant, p_pedido_id: pedidoId, p_pago: false });
    expect(await lerPago()).toEqual(antes);
  });

  it("nao altera pedido de outra conta", async () => {
    await expect(
      rpc(db, "atualizar_pago_pedido", { p_tenant_id: novoTenant(), p_pedido_id: pedidoId, p_pago: true }),
    ).rejects.toThrow("Pedido nao encontrado.");
    expect((await lerPago()).pago).toBe(false);
  });
});

describe("financeiro_lancamentos", () => {
  const valido = { tenant_id: tenant, tipo: "despesa", descricao: "Carne", data: "2026-12-10", valor_unitario: 29.9 };

  it("calcula o total com quantidade fracionada, arredondado em centavos", async () => {
    const { data, error } = await db
      .from("financeiro_lancamentos")
      .insert({ ...valido, quantidade: 2.35 })
      .select("valor_total")
      .single();
    expect(error).toBeNull();
    expect(data?.valor_total).toBe(70.27);
  });

  it.each([
    ["tipo desconhecido", { tipo: "venda" }],
    ["descricao vazia", { descricao: "  " }],
    ["quantidade zero", { quantidade: 0 }],
    ["valor negativo", { valor_unitario: -1 }],
    ["pagamento desconhecido", { forma_pagamento: "cheque" }],
  ])("recusa %s", async (_, campos) => {
    const { error } = await db.from("financeiro_lancamentos").insert({ ...valido, ...campos });
    expect(error?.code).toBe("23514"); // check_violation
  });
});
