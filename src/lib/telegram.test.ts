import { afterEach, describe, expect, it, vi } from "vitest";
import { chatDoComandoEstoque, enviarTelegram, segredoWebhookValido } from "./telegram";

function respostaFalsa(ok: boolean, status = 200, corpo = "{}") {
  return vi.fn(async () => ({ ok, status, text: async () => corpo }) as Response);
}

describe("enviarTelegram", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("chama o sendMessage do bot com o grupo e o texto", async () => {
    const fetchFn = respostaFalsa(true);

    expect(await enviarTelegram("123:abc", "-500", "oi", fetchFn)).toBe(true);

    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.telegram.org/bot123:abc/sendMessage");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toMatchObject({ chat_id: "-500", text: "oi", parse_mode: "HTML" });
  });

  it("sem token ou sem grupo nao chama a API", async () => {
    const fetchFn = respostaFalsa(true);

    expect(await enviarTelegram("", "-500", "oi", fetchFn)).toBe(false);
    expect(await enviarTelegram("123:abc", "", "oi", fetchFn)).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("erro da API ou de rede devolve false sem lancar e sem expor o token no log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await enviarTelegram("123:abc", "-500", "oi", respostaFalsa(false, 400, "chat not found"))).toBe(false);
    const semRede = vi.fn(async () => {
      throw new Error("fetch failed");
    });
    expect(await enviarTelegram("123:abc", "-500", "oi", semRede)).toBe(false);

    expect(log).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(log.mock.calls)).not.toContain("123:abc");
  });
});

describe("segredoWebhookValido", () => {
  it("aceita so o segredo exato e recusa tudo quando nao ha segredo configurado", () => {
    expect(segredoWebhookValido("abc123", "abc123")).toBe(true);
    expect(segredoWebhookValido("abc124", "abc123")).toBe(false);
    expect(segredoWebhookValido(null, "abc123")).toBe(false);
    expect(segredoWebhookValido("", "")).toBe(false);
  });
});

describe("chatDoComandoEstoque", () => {
  const mensagem = (text: unknown) => ({ update_id: 1, message: { text, chat: { id: -5369635055 } } });

  it("reconhece /estoque, com ou sem o nome do bot, e devolve o grupo", () => {
    expect(chatDoComandoEstoque(mensagem("/estoque"))).toBe("-5369635055");
    expect(chatDoComandoEstoque(mensagem("/estoque@estoque_empada_bot"))).toBe("-5369635055");
    expect(chatDoComandoEstoque(mensagem(" /Estoque agora"))).toBe("-5369635055");
  });

  it("aceita a palavra estoque sozinha, sem barra", () => {
    expect(chatDoComandoEstoque(mensagem("estoque"))).toBe("-5369635055");
    expect(chatDoComandoEstoque(mensagem(" Estoque? "))).toBe("-5369635055");
    expect(chatDoComandoEstoque(mensagem("ESTOQUE!"))).toBe("-5369635055");
  });

  it("ignora outras mensagens e updates sem texto", () => {
    expect(chatDoComandoEstoque(mensagem("quanto tem de estoque?"))).toBeNull();
    expect(chatDoComandoEstoque(mensagem("estoque acabou"))).toBeNull();
    expect(chatDoComandoEstoque(mensagem("/estoques"))).toBeNull();
    expect(chatDoComandoEstoque(mensagem(undefined))).toBeNull();
    expect(chatDoComandoEstoque({ update_id: 2, my_chat_member: {} })).toBeNull();
    expect(chatDoComandoEstoque(null)).toBeNull();
  });
});
