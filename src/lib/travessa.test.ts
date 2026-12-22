import { describe, expect, it } from "vitest";
import {
  calcularTravessa,
  faltaPesar,
  formatarPeso,
  lerPeso,
  nomeProdutoKg,
  pesoInvalido,
  precoKgTravessa,
} from "./travessa";

describe("lerPeso", () => {
  it("aceita virgula ou ponto, em kg, ate 3 casas", () => {
    expect(lerPeso("3,750")).toBe(3.75);
    expect(lerPeso(" 1.25 ")).toBe(1.25);
    expect(lerPeso("3")).toBe(3);
  });

  it("recusa vazio, zero, texto e casas demais", () => {
    for (const texto of ["", "0", "0,000", "abc", "-1", "1,2345", "1.234,5"]) expect(lerPeso(texto)).toBeNull();
  });
});

it("pesoInvalido: vazio pode, texto ou zero nao", () => {
  expect(["", " ", "3,750"].map(pesoInvalido)).toEqual([false, false, false]);
  expect(["abc", "0", "1,2345"].map(pesoInvalido)).toEqual([true, true, true]);
});

it("faltaPesar: so quando ha o peso da travessa e falta o total", () => {
  expect(faltaPesar({ peso_travessa: 1.25, peso_total: null })).toBe(true);
  expect(faltaPesar({ peso_travessa: 1.25, peso_total: 3.75 })).toBe(false);
  // Produto comum ou travessa antiga, com valor digitado.
  expect(faltaPesar({ peso_travessa: null, peso_total: null })).toBe(false);
});

describe("precoKgTravessa", () => {
  const produtos = [
    { nome: "Empadão de Carne na Travessa", preco: 0, preco_variavel: true },
    { nome: "Empadão de Frango 1kg", preco: 65, preco_variavel: false },
    { nome: "Empadão de Carne 500g", preco: 40, preco_variavel: false },
    { nome: "Empadão de  Carne 1KG", preco: 75, preco_variavel: false },
  ];

  it("usa o preco do 1kg do mesmo sabor", () => {
    expect(nomeProdutoKg("Empadão de Carne na Travessa")).toBe("Empadão de Carne 1kg");
    expect(precoKgTravessa("Empadão de Carne na Travessa", produtos)).toBe(75);
    expect(precoKgTravessa("Empadão de Frango na travessa ", produtos)).toBe(65);
  });

  it("sem produto de 1kg do sabor devolve null", () => {
    expect(precoKgTravessa("Empadão de Palmito na Travessa", produtos)).toBeNull();
  });
});

describe("calcularTravessa", () => {
  it("peso liquido x preco do quilo", () => {
    expect(calcularTravessa(1.25, 3.75, 65)).toEqual({ pesoLiquido: 2.5, valor: 162.5 });
  });

  it("arredonda para centavos, meio centavo para cima", () => {
    expect(calcularTravessa(1, 2.001, 65)).toEqual({ pesoLiquido: 1.001, valor: 65.07 });
    expect(calcularTravessa(1.1, 3.333, 75)).toEqual({ pesoLiquido: 2.233, valor: 167.48 });
  });

  it("peso total menor ou igual ao da travessa nao tem valor", () => {
    expect(calcularTravessa(2, 2, 65)).toBeNull();
    expect(calcularTravessa(3, 2, 65)).toBeNull();
  });
});

it("formatarPeso mostra 3 casas com virgula", () => {
  expect(formatarPeso(2.5)).toBe("2,500 kg");
});
