import { expect, test } from "@playwright/test";
import { apagarTenant, bancoServico, criarCliente, criarProduto } from "../db/helpers";

const db = bancoServico();
const tenant = process.env.E2E_TENANT!;

test.afterAll(async () => {
  await apagarTenant(db, tenant);
});

test("travessa: salva sem o peso total, imprime a comanda e calcula o valor ao editar", async ({ page }) => {
  const clienteId = await criarCliente(db, tenant, "Cliente Travessa E2E");
  await criarProduto(db, tenant, { nome: "Empadão de Carne 1kg", preco: 75 });
  const travessaId = await criarProduto(db, tenant, {
    nome: "Empadão de Carne na Travessa",
    preco: 0,
    precoVariavel: true,
  });

  await page.goto("/login");
  await page.getByLabel("Login").fill(process.env.E2E_USUARIO!);
  await page.getByLabel("Senha").fill(process.env.E2E_SENHA!);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).not.toHaveURL(/\/login/);

  await page.goto("/pedidos?novo=1");
  const campo = (rotulo: string) =>
    page.locator("label").filter({ hasText: new RegExp(`^${rotulo}`) }).locator("select");
  await page.locator('select[name="cliente_id"]').selectOption(clienteId);
  await campo("Sabor").selectOption("carne");
  await campo("Produto").selectOption(travessaId);

  const pesoTravessa = page.getByLabel("Peso da travessa (kg)");
  const pesoTotal = page.getByLabel("Peso total (kg)");
  const criar = page.getByRole("button", { name: "Criar pedido" });

  await criar.click();
  expect(await pesoTravessa.evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
  await pesoTravessa.fill("1,250");

  // Peso digitado errado nao pode virar "ainda nao pesou".
  await pesoTotal.fill("abc");
  await criar.click();
  await expect(page.locator("p.bg-red-100")).toContainText("Informe os pesos em kg");

  await pesoTotal.fill("1,000");
  await expect(page.getByText("O peso total precisa ser maior que o peso da travessa.")).toBeVisible();
  await criar.click();
  await expect(page.getByText(/Erro ao salvar pedido: O peso total/)).toBeVisible();

  await pesoTotal.fill("");
  await expect(page.getByText("Ainda nao pesou?")).toBeVisible();
  await criar.click();
  await expect(page.getByText("Pedido salvo com sucesso.")).toBeVisible();

  const lerPedidos = async () =>
    (await db.from("pedidos").select("id, total").eq("tenant_id", tenant).eq("cliente_id", clienteId)).data!;
  const pedidos = await lerPedidos();
  expect(pedidos).toEqual([expect.objectContaining({ total: 0 })]);
  const pedidoId = pedidos[0].id;

  await page.goto("/pedidos");
  await expect(page.getByText("Falta o peso total da travessa.")).toBeVisible();
  await page.screenshot({ path: "test-results/travessa-lista.png", fullPage: true });
  await page.goto(`/imprimir/pedidos/${pedidoId}`);
  await expect(page.locator("#comanda")).toContainText("A pesar");
  await page.screenshot({ path: "test-results/travessa-a-pesar.png" });

  await page.goto(`/pedidos?editar=${pedidoId}`);
  await expect(pesoTravessa).toHaveValue("1,250");
  await expect(pesoTotal).toHaveValue("");
  await pesoTotal.fill("3,750");
  await expect(page.getByText("Peso liquido: 2,500 kg")).toContainText("187,50");
  await expect(page.getByText("Valor total:")).toContainText("187,50");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page).not.toHaveURL(/editar=/);
  expect(await lerPedidos()).toEqual([expect.objectContaining({ id: pedidoId, total: 187.5 })]);
  await expect(page.getByText("Falta o peso total da travessa.")).toHaveCount(0);

  await page.goto(`/pedidos?editar=${pedidoId}`);
  await expect(pesoTravessa).toHaveValue("1,250");
  await expect(pesoTotal).toHaveValue("3,750");

  await page.goto(`/imprimir/pedidos/${pedidoId}`);
  await expect(page.locator("#comanda")).toContainText("2,500 kg x R$ 75,00/kg");
  await expect(page.locator("#comanda")).not.toContainText("A pesar");
  await page.screenshot({ path: "test-results/travessa-comanda.png" });

  await page.goto("/produtos");
  await expect(page.getByRole("row").filter({ hasText: "Carne na Travessa" })).toContainText("R$ 75,00/kg");
});
