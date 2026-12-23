import { supabaseAdmin } from "@/lib/supabase";
import { unstable_noStore as noStore } from "next/cache";
import { leerImportaciones, leerImportacion, guardarImportacion, MAX_OBSERVACION } from "@/lib/importaciones";

export const dynamic = "force-dynamic";

const NO_CACHE = { "Cache-Control": "no-store" };

// Las importaciones guardadas, la más nueva primero (ver lib/importaciones.js)
export async function GET() {
  noStore();
  try {
    return Response.json(await leerImportaciones(supabaseAdmin()), { headers: NO_CACHE });
  } catch (err) {
    console.error("[importaciones] GET error:", err?.message);
    return Response.json({ error: err.message }, { status: 500, headers: NO_CACHE });
  }
}

// Guarda la observación de una importación. body: { numero, observacion }
export async function PATCH(request) {
  noStore();
  try {
    const { numero, observacion } = await request.json();
    if (!Number.isInteger(numero) || typeof observacion !== "string" || observacion.length > MAX_OBSERVACION) {
      return Response.json({ error: "Observación inválida" }, { status: 400 });
    }
    const db = supabaseAdmin();
    const importacion = await leerImportacion(db, numero);
    if (!importacion) return Response.json({ error: "Esa importación ya no existe. Actualizá la página." }, { status: 404 });
    await guardarImportacion(db, { ...importacion, observacion: observacion.trim() });
    return Response.json({ ok: true });
  } catch (err) {
    console.error("[importaciones] PATCH error:", err?.message);
    return Response.json({ error: err.message ?? "Error al guardar" }, { status: 500 });
  }
}
