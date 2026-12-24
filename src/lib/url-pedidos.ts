export type FiltroStatus = "todos" | "pendente" | "entregue";

export function lerFiltroStatus(valor: unknown): FiltroStatus {
  return valor === "pendente" || valor === "entregue" ? valor : "todos";
}

// Endereco da lista de pedidos, mantendo o filtro ao editar, salvar ou cancelar.
export function urlPedidos(filtro: FiltroStatus, editarId?: string) {
  const params = new URLSearchParams();
  if (filtro !== "todos") params.set("status", filtro);
  if (editarId) params.set("editar", editarId);
  const busca = params.toString();
  return busca ? `/pedidos?${busca}` : "/pedidos";
}

// O id vem da URL: um valor que nao e uuid faria a consulta no banco dar erro.
export function ehUuid(valor: string) {
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(valor);
}
