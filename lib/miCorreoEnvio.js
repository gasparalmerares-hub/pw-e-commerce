// Arma el envío de un pedido para la API de MiCorreo (Correo Argentino).
// Lo usan el panel (para avisar qué falta y mostrar qué se va a cargar) y el
// servidor (app/api/admin/pedidos/[id]/correo). No usa nada del servidor, así
// que se puede importar desde el navegador. La conexión está en lib/miCorreo.js.
import { whatsappDe } from "@/lib/carritos";

// Códigos de provincia de Correo Argentino (manual de la API MiCorreo)
const CODIGOS_PROVINCIA = {
  "salta": "A",
  "buenos aires": "B",
  "ciudad autonoma de buenos aires": "C",
  "san luis": "D",
  "entre rios": "E",
  "la rioja": "F",
  "santiago del estero": "G",
  "chaco": "H",
  "san juan": "J",
  "catamarca": "K",
  "la pampa": "L",
  "mendoza": "M",
  "misiones": "N",
  "formosa": "P",
  "neuquen": "Q",
  "rio negro": "R",
  "santa fe": "S",
  "tucuman": "T",
  "chubut": "U",
  "tierra del fuego": "V",
  "corrientes": "W",
  "cordoba": "X",
  "jujuy": "Y",
  "santa cruz": "Z",
  // Otras formas de escribir lo mismo
  "caba": "C",
  "capital federal": "C",
  "ciudad de buenos aires": "C",
  "provincia de buenos aires": "B",
  "bs as": "B",
};

const normalizar = (s) => String(s ?? "")
  .normalize("NFD").replace(/[̀-ͯ]/g, "")
  .toLowerCase().replace(/[^a-z]+/g, " ").trim();

export function codigoProvincia(provincia) {
  return CODIGOS_PROVINCIA[normalizar(provincia)] ?? null;
}

// MiCorreo pide el código postal de 4 números: "B1842ZAB" o "1842" → "1842"
export function codigoPostal4(cp) {
  return String(cp ?? "").match(/\d{4}/)?.[0] ?? null;
}

const esExtra = (i) => i.id === "envio" || i.id === "estampa";

// Paquete estándar de la tienda (lo decidió el dueño para MiCorreo): 100 g por
// camiseta, embolsada en unos 30 × 25 cm y 2 cm de alto por camiseta (4 cm como
// mínimo), y valor declarado fijo de $20.000 por envío.
export const PAQUETE = { gramosPorUnidad: 100, largo: 30, ancho: 25, altoPorUnidad: 2, altoMinimo: 4 };
export const VALOR_DECLARADO = 20000;

// Peso y medidas del paquete, y el valor declarado (siempre el mismo)
export function paqueteDelPedido(pedido) {
  const items = Array.isArray(pedido.items) ? pedido.items : [];
  const unidades = Math.max(1, items.filter((i) => !esExtra(i)).reduce((n, i) => n + (Number(i.cantidad) || 1), 0));
  return {
    unidades,
    peso: unidades * PAQUETE.gramosPorUnidad,
    largo: PAQUETE.largo,
    ancho: PAQUETE.ancho,
    alto: Math.max(PAQUETE.altoMinimo, unidades * PAQUETE.altoPorUnidad),
    valorDeclarado: VALOR_DECLARADO,
  };
}

// Número corto del pedido: es el que se ve en MiCorreo ("orderNumber")
export const numeroCorto = (id) => String(id ?? "").replace(/-/g, "").slice(0, 8).toUpperCase();

// MiCorreo acepta hasta 30 caracteres en observaciones, contando los espacios
// (lo midió el dueño el 14/12/2026). El checkout no deja escribir más.
export const MAX_OBSERVACIONES = 30;

// Lo que escribió el cliente en "Observaciones" al comprar ("dejar en
// portería"), sin las marcas que la web le suma adelante (transferencia,
// código, parches). La API de MiCorreo no tiene casillero para esto: el panel
// la muestra para copiarla y pegarla en MiCorreo antes de pagar.
export function notaDelCliente(pedido) {
  const obs = String(pedido?.observaciones ?? "");
  // Mayoristas, carritos y pedidos recuperados traen un texto de la web, no del cliente
  if (/\[(MAYORISTA|RECUPERADO|CARRITO)\]/.test(obs)) return "";
  return obs
    .replace(/\[META:[^\]]*\]/g, "")
    .replace(/\[PARCHES ESTAMPADOS → .*?\]/g, "")
    .replace(/\[CODIGO [^\]]*\]/g, "")
    .replace(/\[TRANSFERENCIA\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Datos que le faltan al pedido para poder cargarlo en MiCorreo
export function faltantesCorreo(pedido) {
  const vacio = (v) => !String(v ?? "").trim();
  const faltan = [];
  if (vacio(pedido.nombre)) faltan.push("nombre");
  if (!/\S+@\S+\.\S+/.test(String(pedido.email ?? ""))) faltan.push("email");
  if (vacio(pedido.calle)) faltan.push("calle");
  if (vacio(pedido.numero)) faltan.push("altura");
  if (vacio(pedido.localidad)) faltan.push("localidad");
  if (!codigoProvincia(pedido.provincia)) faltan.push("provincia");
  if (!codigoPostal4(pedido.codigo_postal)) faltan.push("código postal");
  return faltan;
}

const corto = (v, n) => String(v ?? "").trim().slice(0, n);

// Piso y depto: MiCorreo acepta hasta 3 letras, así que se saca la palabra
// ("Depto B" → "B", "Piso 10" → "10")
const unidad = (v) => corto(String(v ?? "").replace(/(departamento|depto|dpto|dto|piso)\.?/gi, "").replace(/[º°#:]/g, ""), 3);

// Cuerpo de POST /shipping/import: envío a domicilio ("D"), Correo Argentino
// Clásico ("CP"). El remitente va vacío: MiCorreo usa los datos de la cuenta.
export function envioParaCorreo(pedido, customerId) {
  const p = paqueteDelPedido(pedido);
  const telefono = whatsappDe(pedido.telefono)?.slice(-10) ?? String(pedido.telefono ?? "").replace(/\D/g, "").slice(-10);
  return {
    customerId,
    extOrderId: String(pedido.id),
    orderNumber: numeroCorto(pedido.id),
    sender: {
      name: null, phone: null, cellPhone: null, email: null,
      originAddress: { streetName: null, streetNumber: null, floor: null, apartment: null, city: null, provinceCode: null, postalCode: null },
    },
    recipient: {
      name: corto(pedido.nombre, 60),
      phone: telefono,
      cellPhone: telefono,
      email: String(pedido.email ?? "").trim(),
    },
    shipping: {
      deliveryType: "D",
      productType: "CP",
      agency: null,
      address: {
        streetName: corto(pedido.calle, 60),
        streetNumber: corto(pedido.numero, 10),
        floor: unidad(pedido.piso),
        apartment: unidad(pedido.departamento),
        city: corto(pedido.localidad, 60),
        provinceCode: codigoProvincia(pedido.provincia),
        postalCode: codigoPostal4(pedido.codigo_postal),
      },
      weight: p.peso,
      declaredValue: p.valorDeclarado,
      height: p.alto,
      length: p.largo,
      width: p.ancho,
    },
  };
}
