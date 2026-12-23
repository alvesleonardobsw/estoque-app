import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { diaEmBrasilia } from "../../src/lib/financeiro";
import { apagarTenant, bancoServico, criarCliente, criarProduto, registrarPedido } from "../db/helpers";

const db = bancoServico();
const tenant = process.env.E2E_TENANT!;
const hoje = diaEmBrasilia(new Date().toISOString());

test.beforeAll(async () => {
  const cliente = await criarCliente(db, tenant, "Cliente Financeiro");
  const produto = await criarProduto(db, tenant, { nome: "Empadão de Frango 500g", preco: 33, estoque: 10 });
  const pedidoId = await registrarPedido(db, tenant, cliente, [{ produto_id: produto, quantidade: 2 }]);
  const { error } = await db.from("pedidos").update({ data_entrega_prevista: hoje }).eq("id", pedidoId);
  if (error) throw new Error(error.message);
});

test.afterAll(async () => {
  await apagarTenant(db, tenant);
});

async function entrar(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Login").fill(process.env.E2E_USUARIO!);
  await page.getByLabel("Senha").fill(process.env.E2E_SENHA!);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

const cartao = (page: Page, titulo: string) =>
  page.locator("article").filter({ has: page.getByRole("heading", { name: titulo, exact: true }) }).first();

test("sem login, a planilha nao e baixada", async ({ request }) => {
  const resposta = await request.get("/financeiro/planilha", { maxRedirects: 0 });
  expect(resposta.status()).toBe(307);
  expect(resposta.headers().location).toContain("/login");
});

test("saldo inicial, despesa, retirada e pedido pago fecham o mes e saem na planilha", async ({ page }) => {
  await entrar(page);

  await page.goto("/pedidos");
  await expect(page.getByText("Não pago", { exact: true })).toBeVisible();

  await page.goto("/financeiro");
  await page.getByLabel("Saldo inicial (R$)").fill("1.100,50");
  await page.getByRole("button", { name: "Salvar saldo" }).click();
  await expect(cartao(page, "Saldo anterior")).toContainText("R$ 1.100,50");
  await expect(cartao(page, "Vendas")).toContainText("R$ 66,00 ainda não pagos");

  await page.getByRole("link", { name: "Nova despesa" }).click();
  await page.getByLabel("Produto").fill("Manteiga E2E");
  await page.getByLabel("Quantidade").fill("2");
  await page.getByLabel("Valor unitário (R$)").fill("37,00");
  await page.getByRole("button", { name: "Salvar despesa" }).click();
  await expect(page.getByText("Despesa salva.")).toBeVisible();

  await page.getByRole("link", { name: "Nova retirada" }).click();
  await page.getByLabel("Motivo").fill("Feira E2E");
  await page.getByLabel("Valor (R$)").fill("20");
  await page.getByRole("button", { name: "Salvar retirada" }).click();
  await expect(page.getByText("Retirada salva.")).toBeVisible();

  await expect(cartao(page, "Lucro bruto")).toContainText("R$ 1.092,50");
  await expect(cartao(page, "Lucro líquido")).toContainText("R$ 1.072,50");

  await page.goto("/pedidos");
  await page.getByRole("button", { name: "Marcar como pago" }).click();
  await expect(page.getByText("Pago", { exact: true })).toBeVisible();

  await page.goto("/financeiro");
  await expect(cartao(page, "Vendas")).not.toContainText("ainda não pagos");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Baixar planilha" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`Empadas Geral ${hoje.slice(0, 7)}.xlsx`);
  const arquivos = unzipSync(readFileSync(await download.path()));
  const aba = strFromU8(arquivos["xl/worksheets/sheet1.xml"]);
  expect(strFromU8(arquivos["xl/worksheets/sheet3.xml"])).toContain("Empadão de Frango 500g");
  for (const texto of ["Cliente Financeiro", "Manteiga E2E", "Feira E2E", "<v>1072.5</v>"]) expect(aba).toContain(texto);

  await page.getByRole("link", { name: "Editar Manteiga E2E" }).click();
  await page.getByLabel("Valor unitário (R$)").fill("40,00");
  await page.getByRole("button", { name: "Salvar despesa" }).click();
  await expect(cartao(page, "Lucro bruto")).toContainText("R$ 1.086,50");

  page.on("dialog", (dialogo) => dialogo.accept());
  await page.getByRole("button", { name: "Excluir Manteiga E2E" }).click();
  await expect(page.getByText("Nenhuma despesa neste mês.")).toBeVisible();
});
