import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { esUUID } from "@/lib/carritosServidor";
import { ErrorCorreo, conectar, importarEnvio, leerCuenta, leerEnvios, marcarCargado } from "@/lib/miCorreo";
import { envioParaCorreo, faltantesCorreo } from "@/lib/miCorreoEnvio";

// POST: carga el envío del pedido en MiCorreo (botón "Enviar a MiCorreo" de
// Admin → Pedidos). Después se paga y se imprime la etiqueta en MiCorreo.
// Nunca se llama sola: lo decide el admin pedido por pedido.
export const dynamic = "force-dynamic";

const ESTADOS_PERMITIDOS = ["pagado", "enviado"];

export async function POST(_request, { params }) {
  const id = params.id;
  if (!esUUID(id)) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });

  try {
    const { data: pedido, error } = await supabaseAdmin().from("pedidos").select("*").eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!pedido) return NextResponse.json({ error: "No se encontró el pedido." }, { status: 404 });
    if (!ESTADOS_PERMITIDOS.includes(pedido.estado)) {
      return NextResponse.json({ error: "Solo se pueden mandar a MiCorreo los pedidos pagados." }, { status: 400 });
    }
    const faltan = faltantesCorreo(pedido);
    if (faltan.length) return NextResponse.json({ error: `Al pedido le falta: ${faltan.join(", ")}.` }, { status: 400 });

    const envios = await leerEnvios();
    if (envios[id]) return NextResponse.json({ ok: true, ...envios[id] });

    const cuenta = await leerCuenta();
    if (!cuenta.customerId) {
      return NextResponse.json({ error: "Primero conectá tu cuenta de MiCorreo en Configuración." }, { status: 400 });
    }
    const { ambiente } = await conectar();
    if (cuenta.ambiente && cuenta.ambiente !== ambiente) {
      return NextResponse.json({ error: "Cambiaron las claves de Correo: volvé a conectar tu cuenta de MiCorreo en Configuración." }, { status: 400 });
    }

    try {
      await importarEnvio(envioParaCorreo(pedido, cuenta.customerId));
    } catch (err) {
      // Si ya estaba cargado (por ejemplo, desde otra pestaña), queda marcado igual
      if (!/importada con anterioridad/i.test(err.message)) throw err;
    }
    const dato = { fecha: new Date().toISOString(), ambiente };
    await marcarCargado(id, dato);
    return NextResponse.json({ ok: true, ...dato });
  } catch (err) {
    console.error("[micorreo] cargar envío", id, err.message);
    const status = err instanceof ErrorCorreo ? err.status : 500;
    return NextResponse.json({ error: err.message }, { status: status === 404 ? 502 : status });
  }
}
