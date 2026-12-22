import { MoneyIcon } from "@/components/action-icons";
import { atualizarPagoPedido } from "./actions";

export function PagoButton({ pedidoId, pago }: { pedidoId: string; pago: boolean }) {
  const titulo = pago ? "Marcar como não pago" : "Marcar como pago";

  return (
    <form action={atualizarPagoPedido}>
      <input type="hidden" name="pedido_id" value={pedidoId} />
      <input type="hidden" name="pago" value={pago ? "nao" : "sim"} />
      <button
        type="submit"
        className={`rounded-md border p-2 text-xs ${pago ? "border-primary text-primary" : "border-black/20"}`}
        aria-label={titulo}
        title={titulo}
      >
        <MoneyIcon />
      </button>
    </form>
  );
}
