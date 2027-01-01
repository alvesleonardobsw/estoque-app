import { expect, test, type Page } from "@playwright/test";
import {
  apagarTenant,
  atualizarStatus,
  bancoServico,
  criarCliente,
  criarProduto,
  lerPedido,
  registrarPedido,
} from "../db/helpers";
import { diaEmBrasilia, rotuloMes, somarMeses } from "../../src/lib/financeiro";

const db = bancoServico();
const tenant = process.env.E2E_TENANT!;

let clienteId: string;
let frangoId: string;
let carneId: string;

test.beforeAll(async () => {
  clienteId = await criarCliente(db, tenant, "Cliente E2E");
  frangoId = await criarProduto(db, tenant, { nome: "Empadão de Frango E2E 350g", preco: 20, estoque: 2 });
  carneId = await criarProduto(db, tenant, { nome: "Empadão de Carne E2E 350g", preco: 25, estoque: 10 });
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

// O nome acessivel dos <select> inclui a opcao escolhida, entao localiza pelo rotulo em volta.
function campo(page: Page, rotulo: string) {
  return page.locator("label").filter({ hasText: new RegExp(`^${rotulo}`) }).locator("select");
}

const cliente = (page: Page) => page.locator('select[name="cliente_id"]');

async function preencherItem(page: Page, sabor: string, produtoId: string, quantidade = 1) {
  await campo(page, "Sabor").first().selectOption(sabor);
  await campo(page, "Produto").first().selectOption(produtoId);
  for (let i = 1; i < quantidade; i++) {
    await page.getByRole("button", { name: "Aumentar quantidade" }).first().click();
  }
}

const mesAtual = () => diaEmBrasilia(new Date().toISOString()).slice(0, 7);

async function criarEm(pedidoId: string, criadoEm: string) {
  const { error } = await db.from("pedidos").update({ created_at: criadoEm }).eq("tenant_id", tenant).eq("id", pedidoId);
  if (error) throw new Error(error.message);
}

const linkEditar = (page: Page, pedidoId: string) =>
  page.locator(`a[title="Editar pedido"][href*="${pedidoId}"]`);

async function contarPedidos() {
  const { data, error } = await db
    .from("pedidos")
    .select("id, pedido_itens(produto_id, quantidade)")
    .eq("tenant_id", tenant)
    .order("created_at");
  if (error) throw new Error(error.message);
  return data;
}

test("sem login, as paginas mandam para o login", async ({ page }) => {
  await page.goto("/pedidos");
  await expect(page).toHaveURL(/\/login/);
});

// Regressao: fix(pedidos) 4b25f92. Depois de criar um pedido, a tela parecia limpa, mas os
// itens ficavam no estado: escolhendo so o cliente e salvando, o pedido anterior era repetido.
test("regressao: depois de criar um pedido, os itens anteriores nao vao junto no proximo", async ({
  page,
}) => {
  await entrar(page);
  await page.goto("/pedidos?novo=1");

  await cliente(page).selectOption(clienteId);
  await preencherItem(page, "carne", carneId, 2);
  await page.getByRole("button", { name: "Criar pedido" }).click();
  await expect(page.getByText("Pedido salvo com sucesso.")).toBeVisible();

  await expect(cliente(page)).toHaveValue("");
  await expect(campo(page, "Produto")).toHaveCount(1);
  await expect(campo(page, "Produto").first()).toHaveValue("");
  await expect(page.getByText("Valor total:")).toContainText("R$ 0,00");

  await cliente(page).selectOption(clienteId);
  await page.getByRole("button", { name: "Criar pedido" }).click();
  await expect(page.getByText("Adicione pelo menos um item ao pedido.")).toBeVisible();

  const pedidos = await contarPedidos();
  expect(pedidos.map((pedido) => pedido.pedido_itens)).toEqual([[{ produto_id: carneId, quantidade: 2 }]]);
});

test("avisa quando falta estoque, mas deixa salvar, e a lista mostra o que falta produzir", async ({
  page,
}) => {
  await entrar(page);
  await page.goto("/pedidos?novo=1");

  await cliente(page).selectOption(clienteId);
  await preencherItem(page, "frango", frangoId, 2);
  await expect(page.getByText("So tem")).toHaveCount(0);

  await page.getByRole("button", { name: "Aumentar quantidade" }).first().click();
  await expect(page.getByText("So tem 2 em estoque. Faltam 1.")).toBeVisible();
  await expect(page.getByText("O pedido pode ser salvo mesmo assim")).toBeVisible();

  await page.getByRole("button", { name: "Criar pedido" }).click();
  await expect(page.getByText("Pedido salvo com sucesso.")).toBeVisible();

  await page.goto("/pedidos");
  await expect(page.getByText("Falta estoque para os pedidos pendentes")).toBeVisible();
  await expect(
    page.getByText("Sem estoque para entregar: Empadão de Frango E2E 350g (faltam 1)"),
  ).toBeVisible();
});

// Regressao: fix(pedidos). No filtro "Pendentes", editar um pedido fora da lista
// voltava para "Todos" sem abrir o formulario, porque ele so era procurado entre os da lista.
test("regressao: editar um pedido antigo pelo filtro abre o formulario e mantem o filtro", async ({ page }) => {
  const clienteAntigo = await criarCliente(db, tenant, "Cliente Antigo E2E");
  const produto = await criarProduto(db, tenant, { nome: "Empadão de Palmito E2E 350g", preco: 30, estoque: 50 });
  const antigo = await registrarPedido(db, tenant, clienteAntigo, [{ produto_id: produto, quantidade: 1 }]);
  await criarEm(antigo, `${somarMeses(mesAtual(), -1)}-15T12:00:00-03:00`);

  await entrar(page);
  await page.goto("/pedidos?status=pendente");
  const editar = linkEditar(page, antigo);
  const formulario = page.getByRole("heading", { name: "Editar pedido" });

  await editar.click();
  await expect(formulario).toBeVisible();
  await expect(cliente(page)).toHaveValue(clienteAntigo);
  await expect(page).toHaveURL(/status=pendente/);

  await page.getByRole("link", { name: "Cancelar" }).click();
  await expect(formulario).toHaveCount(0);
  await expect(page).toHaveURL(/\/pedidos\?status=pendente$/);

  await editar.click();
  await page.getByRole("button", { name: "Aumentar quantidade" }).first().click();
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(formulario).toHaveCount(0);
  await expect(page).toHaveURL(/\/pedidos\?status=pendente$/);
  expect((await lerPedido(db, antigo))?.pedido_itens[0].quantidade).toBe(2);

  // Sem o filtro, a lista e a do mes atual e o pedido antigo nao esta nela.
  await page.goto(`/pedidos?editar=${antigo}`);
  await expect(formulario).toBeVisible();
  await expect(cliente(page)).toHaveValue(clienteAntigo);
});

test("a lista mostra todos os pedidos do mes e navega entre os meses", async ({ page }) => {
  const anterior = somarMeses(mesAtual(), -1);
  const produto = await criarProduto(db, tenant, { nome: "Empadão do Mês E2E 350g", preco: 30, estoque: 50 });
  const ids: string[] = [];
  for (let i = 0; i < 22; i++) {
    ids.push(await registrarPedido(db, tenant, clienteId, [{ produto_id: produto, quantidade: 1 }]));
  }
  // Ultimo minuto do mes anterior em Brasilia, que em UTC ja e o mes atual.
  const virada = ids[0];
  await criarEm(virada, new Date(Date.parse(`${mesAtual()}-01T00:00:00-03:00`) - 60_000).toISOString());
  await atualizarStatus(db, tenant, virada, "entregue");

  await entrar(page);
  await page.goto("/pedidos");
  for (const id of ids.slice(1)) await expect(linkEditar(page, id)).toHaveCount(1);
  await expect(linkEditar(page, virada)).toHaveCount(0);

  await page.getByRole("link", { name: rotuloMes(anterior) }).click();
  await expect(page).toHaveURL(new RegExp(`mes=${anterior}$`));
  await expect(linkEditar(page, virada)).toHaveCount(1);
  await expect(linkEditar(page, ids[1])).toHaveCount(0);

  await linkEditar(page, virada).click();
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page).toHaveURL(new RegExp(`/pedidos\\?mes=${anterior}$`));

  await page.getByRole("link", { name: rotuloMes(mesAtual()) }).click();
  await expect(page).toHaveURL(/\/pedidos$/);
  await expect(linkEditar(page, ids[1])).toHaveCount(1);
});

test("editar um pedido que nao existe mostra um aviso", async ({ page }) => {
  await entrar(page);
  for (const id of [crypto.randomUUID(), "invalido"]) {
    await page.goto(`/pedidos?editar=${id}`);
    await expect(page.getByText("Pedido nao encontrado.")).toBeVisible();
    await expect(page.getByText("Nao foi possivel carregar pedidos")).toHaveCount(0);
  }
});
