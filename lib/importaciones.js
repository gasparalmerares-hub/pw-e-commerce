// Importaciones de camisetas por encargo (Admin → Encargos → Importaciones).
//
// Cada vez que se marcan camisetas como encargadas al proveedor, quedan
// guardadas juntas con un nombre correlativo: BIO47277 ZEUS 5, 6, 7...
// Cada importación es una fila de `configuracion` con la clave
// "importacion_encargo:<número>" (privada en /api/config: tiene nombres de
// clientes) y este JSON:
//   { numero, creada, observacion, costos, camisetas: [{ pedidoId, index, id,
//     nombre, talle, cantidad, imagen, parches, cliente, fecha }] }
// `costos` son los del día en que se encargó, así el monto a separar no cambia
// si después se actualizan. Es una copia: sigue completa aunque el pedido se
// envíe. Cada item del pedido guarda además su número en encargo.importacion.

import { usdFletePorCamiseta } from "@/lib/encargoCostos";

export const PREFIJO_IMPORTACION  = "BIO47277 ZEUS";
export const PRIMERA_IMPORTACION  = 5; // las cuatro anteriores se hicieron sin la web
export const CLAVE_IMPORTACION    = "importacion_encargo:";
export const MAX_OBSERVACION      = 5000;

export const nombreImportacion = (numero) => `${PREFIJO_IMPORTACION} ${numero}`;

export const siguienteNumero = (importaciones) =>
  Math.max(PRIMERA_IMPORTACION - 1, ...importaciones.map((i) => i.numero)) + 1;

// La misma camiseta de un pedido (el id y el talle confirman que la posición
// sigue apuntando a la misma)
export const mismaCamiseta = (a, b) =>
  a.pedidoId === b.pedidoId && a.index === b.index &&
  String(a.id) === String(b.id) && String(a.talle ?? "") === String(b.talle ?? "");

// Dólares a separar: lo que se paga en 1688 más el flete que se paga al llegar
export function dolaresImportacion({ camisetas, costos }) {
  const unidades  = camisetas.reduce((s, c) => s + c.cantidad, 0);
  const flete1    = usdFletePorCamiseta(costos);
  const porUnidad = costos.usdCamiseta + flete1;
  return {
    unidades, porUnidad,
    proveedor: unidades * costos.usdCamiseta,
    flete:     unidades * flete1,
    total:     unidades * porUnidad,
  };
}

// ─── Base de datos (solo servidor: `db` = supabaseAdmin()) ───────────────────

const claveDe = (numero) => `${CLAVE_IMPORTACION}${numero}`;

export async function leerImportaciones(db) {
  const { data, error } = await db.from("configuracion").select("clave, valor").like("clave", `${CLAVE_IMPORTACION}%`);
  if (error) throw error;
  return (data ?? []).map(({ valor }) => JSON.parse(valor)).sort((a, b) => b.numero - a.numero);
}

export async function leerImportacion(db, numero) {
  const { data, error } = await db.from("configuracion").select("valor").eq("clave", claveDe(numero)).maybeSingle();
  if (error) throw error;
  return data ? JSON.parse(data.valor) : null;
}

export async function guardarImportacion(db, importacion) {
  const { error } = await db.from("configuracion")
    .update({ valor: JSON.stringify(importacion) }).eq("clave", claveDe(importacion.numero));
  if (error) throw error;
}

export async function crearImportacion(db, { camisetas, costos }) {
  let numero = siguienteNumero(await leerImportaciones(db));
  for (let intento = 0; intento < 3; intento++, numero++) {
    const importacion = { numero, creada: new Date().toISOString(), observacion: "", costos, camisetas };
    const { error } = await db.from("configuracion")
      .insert({ clave: claveDe(numero), valor: JSON.stringify(importacion) });
    if (!error) return importacion;
    if (error.code !== "23505") throw error; // 23505 = ese número ya existe: se prueba el siguiente
  }
  throw new Error("No se pudo numerar la importación. Probá de nuevo.");
}

// Saca camisetas de una importación. Si queda vacía y sin observación se borra,
// y el próximo encargo vuelve a usar ese número.
export async function sacarDeImportacion(db, numero, camisetas) {
  const importacion = await leerImportacion(db, numero);
  if (!importacion) return;
  importacion.camisetas = importacion.camisetas.filter((c) => !camisetas.some((s) => mismaCamiseta(c, s)));
  if (importacion.camisetas.length || importacion.observacion) return guardarImportacion(db, importacion);
  const { error } = await db.from("configuracion").delete().eq("clave", claveDe(numero));
  if (error) throw error;
}
