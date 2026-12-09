import { supabaseAdmin } from "@/lib/supabase";
import { unstable_noStore as noStore } from "next/cache";
import { esPedidoMayorista } from "@/lib/mayorista";
import { getDolarMayorista } from "@/lib/dolar";
import { leerCostos, leerCalibracion, dolarNaranjaX, MP_COMISION, MP_DIAS } from "@/lib/encargoCostos";

export const dynamic = "force-dynamic";

const NO_CACHE = { "Cache-Control": "no-store" };

const TIPOS_PAGO = {
  credit_card:   "Tarjeta de crédito",
  debit_card:    "Tarjeta de débito",
  prepaid_card:  "Tarjeta prepaga",
  account_money: "Dinero en Mercado Pago",
  ticket:        "Efectivo (Mercado Pago)",
};

// Lo que informa Mercado Pago de cada pago no cambia una vez aprobado: se
// guarda mientras el servidor sigue prendido para no pedirlo en cada visita.
const cacheMP = new Map();

async function pagoMP(paymentId) {
  if (cacheMP.has(paymentId)) return cacheMP.get(paymentId);
  if (!process.env.MP_ACCESS_TOKEN) return null;
  try {
    const res = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const p = await res.json();
    const dato = {
      tipo:       p.payment_type_id,
      cuotas:     Number(p.installments) || 1,
      neto:       Number(p.transaction_details?.net_received_amount) || null,
      liberacion: p.money_release_date ?? null,
      liberado:   p.money_release_status === "released",
    };
    cacheMP.set(paymentId, dato);
    return dato;
  } catch {
    return null;
  }
}

const esTransferencia = (p) =>
  p.metodo_pago === "transferencia" || (p.observaciones ?? "").includes("[TRANSFERENCIA]");

// Admin → Encargos: para cada pedido minorista pagado con camisetas por
// encargo, cuánto pagó el cliente, cuánto se deposita, cuándo y cómo pagó;
// además el dólar de Naranja X estimado de hoy y los costos por camiseta.
export async function GET() {
  noStore();
  try {
    const db = supabaseAdmin();
    const [{ data: pedidos, error }, { data: config }, mayorista] = await Promise.all([
      db.from("pedidos").select("id, created_at, total, observaciones, metodo_pago, payment_id, items").eq("estado", "pagado"),
      db.from("configuracion").select("clave, valor").in("clave", ["costos_encargo", "dolar_naranjax"]),
      getDolarMayorista().catch(() => null),
    ]);
    if (error) throw error;

    const cfg = Object.fromEntries((config ?? []).map(({ clave, valor }) => [clave, valor]));
    const costos = leerCostos(cfg.costos_encargo);
    const calibracion = leerCalibracion(cfg.dolar_naranjax);

    const conEncargo = (pedidos ?? []).filter((p) =>
      !esPedidoMayorista(p) && (p.items ?? []).some((i) => i.tabla === "productos_catalogo"));

    const ahora = Date.now();
    const plata = {};
    await Promise.all(conEncargo.map(async (p) => {
      const total = Number(p.total) || 0;
      if (esTransferencia(p)) {
        plata[p.id] = { metodo: "Transferencia", total, neto: total, acreditacion: null, acreditado: true, estimado: false };
        return;
      }
      const mp = p.payment_id ? await pagoMP(p.payment_id) : null;
      if (mp?.neto) {
        plata[p.id] = {
          metodo:       (TIPOS_PAGO[mp.tipo] ?? "Mercado Pago") + (mp.cuotas > 1 ? ` en ${mp.cuotas} cuotas` : ""),
          total,
          neto:         mp.neto,
          acreditacion: mp.liberacion,
          acreditado:   mp.liberado || (mp.liberacion ? new Date(mp.liberacion).getTime() <= ahora : false),
          estimado:     false,
        };
        return;
      }
      // Sin datos de Mercado Pago: se estima con la comisión y el plazo de la cuenta
      const liberacion = new Date(new Date(p.created_at).getTime() + MP_DIAS * 864e5).toISOString();
      plata[p.id] = {
        metodo: "Mercado Pago", total,
        neto: Math.round(total * (1 - MP_COMISION)),
        acreditacion: liberacion,
        acreditado: new Date(liberacion).getTime() <= ahora,
        estimado: true,
      };
    }));

    return Response.json({
      dolar: mayorista ? {
        naranjax:    dolarNaranjaX(mayorista.venta, calibracion),
        mayorista:   mayorista.venta,
        actualizado: mayorista.actualizado,
      } : null,
      calibracion,
      costos,
      pedidos: plata,
    }, { headers: NO_CACHE });
  } catch (err) {
    console.error("[encargos plata] Error:", err?.message);
    return Response.json({ error: err.message }, { status: 500, headers: NO_CACHE });
  }
}
