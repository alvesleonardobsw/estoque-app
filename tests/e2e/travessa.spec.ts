import { expect, test } from "@playwright/test";
import { apagarTenant, bancoServico, criarCliente, criarProduto } from "../db/helpers";

const db = bancoServico();
const tenant = process.env.E2E_TENANT!;

test.afterAll(async () => {
  await apagarTenant(db, tenant);
});

test("travessa: calcula o valor pelos pesos e nao salva sem eles", async ({ page }) => {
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

  await pesoTravessa.fill("1,250");
  await criar.click();
  expect(await pesoTotal.evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);

  await pesoTotal.fill("1,000");
  await expect(page.getByText("O peso total precisa ser maior que o peso da travessa.")).toBeVisible();
  await criar.click();
  await expect(page.getByText(/Erro ao salvar pedido: O peso total/)).toBeVisible();

  await pesoTotal.fill("3,750");
  await expect(page.getByText("Peso liquido: 2,500 kg")).toContainText("187,50");
  await expect(page.getByText("Total estimado:")).toContainText("187,50");
  await page.screenshot({ path: "test-results/travessa-form.png", fullPage: true });
  await criar.click();
  await expect(page.getByText("Pedido salvo com sucesso.")).toBeVisible();

  const { data } = await db.from("pedidos").select("id, total").eq("tenant_id", tenant).eq("cliente_id", clienteId);
  expect(data).toEqual([expect.objectContaining({ total: 187.5 })]);

  await page.goto(`/pedidos?editar=${data![0].id}`);
  await expect(pesoTravessa).toHaveValue("1,250");
  await expect(pesoTotal).toHaveValue("3,750");

  await page.goto(`/imprimir/pedidos/${data![0].id}`);
  await expect(page.locator("#comanda")).toContainText("2,500 kg x R$ 75,00/kg");
  await page.screenshot({ path: "test-results/travessa-comanda.png" });

  await page.goto("/produtos");
  await expect(page.getByRole("row").filter({ hasText: "Carne na Travessa" })).toContainText("R$ 75,00/kg");
});
