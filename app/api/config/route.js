import { supabaseAdmin } from "@/lib/supabase";
import { CLAVE_IMPORTACION } from "@/lib/importaciones";

// Cacheamos 5 minutos en el edge + browser. La config (precio de envio,
// precio de estampa) casi nunca cambia, asi que evitamos miles de hits
// por dia a Supabase y reducimos Edge Requests.
const CACHE = { "Cache-Control": "public, s-maxage=300, max-age=300, stale-while-revalidate=600" };

// Sin esto Next.js arma la respuesta una sola vez al publicar y los cambios
// de Admin → Configuración no llegaban a la web hasta el siguiente deploy.
export const revalidate = 300;

// Datos internos del panel que también viven en configuracion y no son públicos
const CLAVES_PRIVADAS = ["carritos_contactados", "carritos_mail_enviado", "codigos_descuento", "costos_encargo", "dolar_naranjax", "micorreo_cuenta", "micorreo_envios"];
const esPrivada = (clave) => CLAVES_PRIVADAS.includes(clave) || clave.startsWith(CLAVE_IMPORTACION);

export async function GET() {
  const { data, error } = await supabaseAdmin()
    .from("configuracion")
    .select("clave, valor");

  if (error) {
    console.error("[config público] Error:", error.message);
    return Response.json({ precio_envio: "0" }, { headers: { "Cache-Control": "no-store" } });
  }

  const config = Object.fromEntries((data ?? [])
    .filter(({ clave }) => !esPrivada(clave))
    .map(({ clave, valor }) => [clave, valor]));
  return Response.json(config, { headers: CACHE });
}
