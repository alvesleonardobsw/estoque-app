import { expect, test } from "@playwright/test";
import { apagarTenant, bancoServico, criarCliente, criarProduto, registrarPedido } from "../db/helpers";

const db = bancoServico();
const tenant = process.env.E2E_TENANT!;

test.afterAll(async () => {
  await apagarTenant(db, tenant);
});

test("a lista mostra estoque, reservado e livre", async ({ page }) => {
  const clienteId = await criarCliente(db, tenant, "Cliente Produtos E2E");
  const palmito = await criarProduto(db, tenant, { nome: "Empadão de Palmito E2E 500g", preco: 30, estoque: 6 });
  const frango = await criarProduto(db, tenant, { nome: "Empadão de Frango E2E 1kg", preco: 60, estoque: 1 });
  await registrarPedido(db, tenant, clienteId, [
    { produto_id: palmito, quantidade: 2 },
    { produto_id: frango, quantidade: 8 },
  ]);

  await page.goto("/login");
  await page.getByLabel("Login").fill(process.env.E2E_USUARIO!);
  await page.getByLabel("Senha").fill(process.env.E2E_SENHA!);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await page.goto("/produtos");

  const celulas = (nome: string) => page.getByRole("row").filter({ hasText: nome }).getByRole("cell");
  await expect(celulas("Empadão de Palmito E2E 500g").nth(3)).toHaveText("6");
  await expect(celulas("Empadão de Palmito E2E 500g").nth(4)).toHaveText("2");
  await expect(celulas("Empadão de Palmito E2E 500g").nth(5)).toHaveText("4");
  await expect(celulas("Empadão de Frango E2E 1kg").nth(5)).toHaveText("Faltam 7");
  await page.screenshot({ path: "test-results/produtos-livre.png", fullPage: true });

  await page.getByRole("button", { name: "Gerar imagem do estoque" }).click();
  await expect(page.getByText("Mostra so o estoque livre")).toBeVisible();
  await expect(page.getByAltText("Imagem 1 do cardapio")).toBeVisible();
});
