// Empadao na travessa: cobrado pelo peso liquido (peso total - peso da travessa) x preco do
// quilo, que e o preco do produto de 1kg do mesmo sabor. Esta conta alimenta a previa do
// formulario; o valor gravado e calculado no banco (funcao SQL calcular_travessa).

type ProdutoPreco = { nome: string; preco: number; preco_variavel: boolean };

// "3,750", "3.75" ou "3" (em kg, ate 3 casas) -> numero; qualquer outra coisa -> null.
export function lerPeso(texto: string) {
  const limpo = texto.trim();
  if (!/^\d+(?:[.,]\d{1,3})?$/.test(limpo)) return null;
  const peso = Number(limpo.replace(",", "."));
  return peso > 0 ? peso : null;
}

// Campo de peso preenchido com algo que nao e um peso ("abc", "0"); vazio nao conta.
export function pesoInvalido(texto: string) {
  return texto.trim() !== "" && lerPeso(texto) === null;
}

// Item de travessa salvo so com o peso da travessa: o valor fica 0 ate o pedido ser editado.
export function faltaPesar(item: { peso_travessa: number | null; peso_total: number | null }) {
  return item.peso_travessa !== null && item.peso_total === null;
}

export function formatarPeso(kg: number) {
  return `${kg.toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} kg`;
}

// "Empadão de Carne na Travessa" -> "Empadão de Carne 1kg".
export function nomeProdutoKg(nomeTravessa: string) {
  return `${nomeTravessa.trim().replace(/\s+na\s+travessa$/i, "")} 1kg`;
}

function normalizarNome(nome: string) {
  return nome.trim().replace(/\s+/g, " ").toLowerCase();
}

export function precoKgTravessa(nomeTravessa: string, produtos: ProdutoPreco[]) {
  const alvo = normalizarNome(nomeProdutoKg(nomeTravessa));
  const produto = produtos.find((p) => !p.preco_variavel && p.preco > 0 && normalizarNome(p.nome) === alvo);
  return produto?.preco ?? null;
}

// Conta em gramas e centavos inteiros, para arredondar igual ao numeric do banco.
export function calcularTravessa(pesoTravessa: number, pesoTotal: number, precoKg: number) {
  const gramas = Math.round(pesoTotal * 1000) - Math.round(pesoTravessa * 1000);
  if (gramas <= 0) return null;
  return {
    pesoLiquido: gramas / 1000,
    valor: Math.round((gramas * Math.round(precoKg * 100)) / 1000) / 100,
  };
}
