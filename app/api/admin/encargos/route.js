import { supabaseAdmin } from "@/lib/supabase";
import { unstable_noStore as noStore } from "next/cache";
import { leerCostos } from "@/lib/encargoCostos";
import { personalizacionesDe } from "@/lib/personalizacion";
import { crearImportacion, sacarDeImportacion } from "@/lib/importaciones";

export const dynamic = "force-dynamic";

// Estado de cada camiseta por encargo frente al proveedor. Se guarda dentro del
// item del pedido (item.encargo = { estado, encargadoEl, llegoEl, importacion }),
// así no hace falta tocar el esquema de la base. Sin item.encargo = todavía por
// encargar. `importacion` es el número de la importación (ver lib/importaciones.js).
const ESTADOS = ["por_encargar", "encargado", "llego"];

function encargoNuevo(previo, estado, ahora, importacion) {
  const numero = importacion ?? previo?.importacion;
  return {
    encargadoEl: previo?.encargadoEl ?? ahora,
    ...(estado === "llego" ? { llegoEl: ahora } : {}),
    estado,
    ...(numero ? { importacion: numero } : {}),
  };
}

// body: { cambios: [{ pedidoId, index, id, talle, estado }], nuevaImportacion }
// `index` es la posición del item en pedido.items; `id` y `talle` se usan para
// confirmar que el índice sigue apuntando a la misma camiseta.
// Con `nuevaImportacion` las camisetas pasan a encargadas y quedan guardadas
// juntas como la importación siguiente. (La carga mayorista no lo manda.)
export async function PATCH(request) {
  noStore();
  try {
    const { cambios, nuevaImportacion } = await request.json();
    if (!Array.isArray(cambios) || cambios.length === 0) {
      return Response.json({ error: "Sin cambios" }, { status: 400 });
    }

    const porPedido = new Map();
    for (const c of cambios) {
      if (!ESTADOS.includes(c?.estado) || !Number.isInteger(c?.index) || !c?.pedidoId || (nuevaImportacion && c.estado !== "encargado")) {
        return Response.json({ error: "Cambio inválido" }, { status: 400 });
      }
      if (!porPedido.has(c.pedidoId)) porPedido.set(c.pedidoId, []);
      porPedido.get(c.pedidoId).push(c);
    }

    const db    = supabaseAdmin();
    const ahora = new Date().toISOString();

    // Los pedidos con sus camisetas a cambiar, ya confirmadas contra la base
    const pedidos = [];
    for (const [pedidoId, lista] of porPedido) {
      const { data: pedido, error } = await db.from("pedidos")
        .select("id, nombre, created_at, observaciones, items").eq("id", pedidoId).single();
      if (error || !pedido) continue;
      const validos = lista.filter((c) => {
        const it = pedido.items?.[c.index];
        return it && it.tabla === "productos_catalogo" &&
          String(it.id) === String(c.id) && String(it.talle ?? "") === String(c.talle ?? "") &&
          !(nuevaImportacion && it.encargo); // ya encargada (en otra pestaña): no va dos veces
      });
      if (validos.length) pedidos.push({ pedido, validos });
    }

    // Primero la importación y después los pedidos: si algo falla a la mitad,
    // las camisetas que faltaron siguen en "Por encargar" y se reintenta.
    let importacion = null;
    if (nuevaImportacion) {
      const camisetas = pedidos.flatMap(({ pedido, validos }) => validos.map(({ index }) => {
        const it = pedido.items[index];
        return {
          pedidoId: pedido.id, index, id: it.id, nombre: it.nombre, talle: it.talle,
          cantidad: Number(it.cantidad) || 1, imagen: it.imagen ?? null,
          parches:  personalizacionesDe(pedido, it).map((p) => p?.texto ?? null),
          cliente:  pedido.nombre ?? "", fecha: pedido.created_at,
        };
      })).sort((a, b) => new Date(a.fecha) - new Date(b.fecha));
      if (!camisetas.length) {
        return Response.json({ error: "Esas camisetas ya estaban encargadas. Actualizá la página." }, { status: 409 });
      }
      const { data: cfg, error } = await db.from("configuracion").select("valor").eq("clave", "costos_encargo").maybeSingle();
      if (error) throw error;
      importacion = await crearImportacion(db, { camisetas, costos: leerCostos(cfg?.valor) });
    }

    let actualizados = 0;
    for (const [n, { pedido, validos }] of pedidos.entries()) {
      try {
        // Al volver a "Por encargar" la camiseta sale de su importación
        for (const c of validos) {
          const numero = pedido.items[c.index].encargo?.importacion;
          if (c.estado === "por_encargar" && numero) await sacarDeImportacion(db, numero, [{ ...c, pedidoId: pedido.id }]);
        }

        const items = [...pedido.items];
        for (const c of validos) {
          const { encargo, ...resto } = items[c.index];
          items[c.index] = c.estado === "por_encargar"
            ? resto
            : { ...resto, encargo: encargoNuevo(encargo, c.estado, ahora, importacion?.numero) };
        }
        const { error: errUpd } = await db.from("pedidos").update({ items }).eq("id", pedido.id);
        if (errUpd) throw errUpd;
        actualizados += validos.length;
      } catch (err) {
        if (importacion) {
          const sinMarcar = pedidos.slice(n).flatMap((p) => p.validos.map((c) => ({ ...c, pedidoId: p.pedido.id })));
          await sacarDeImportacion(db, importacion.numero, sinMarcar);
        }
        throw err;
      }
    }

    return Response.json({ ok: true, actualizados, importacion: importacion?.numero ?? null });
  } catch (err) {
    console.error("[encargos] Error:", err);
    return Response.json({ error: err.message ?? "Error al guardar" }, { status: 500 });
  }
}
