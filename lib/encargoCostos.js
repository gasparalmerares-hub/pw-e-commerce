// Costos de las camisetas por encargo y dólares que hay que comprar para
// pagarlas (Admin → Encargos). Se pueden cambiar desde esa pantalla; se
// guardan en configuracion.costos_encargo y configuracion.dolar_naranjax
// (claves que /api/config no expone).
//
// - usdCamiseta: lo que sale cada camiseta en 1688, con su comisión incluida
//   (pedido de 13: USD 121,65 + USD 3,65 de comisión = USD 125,30 → 9,64 c/u).
// - Flete: se paga por kilo cuando llega el pedido (USD 53 el kg, unos 0,3 kg
//   por camiseta). Se compran los dólares apenas se vende, así el cambio no
//   se come la ganancia mientras viaja.
export const COSTOS_ENCARGO_DEFAULT = { usdCamiseta: 9.64, usdKgFlete: 53, kgCamiseta: 0.3 };

// Naranja X no publica su cotización fuera de la app. Se estima con el dólar
// oficial mayorista y la diferencia que tenía con Naranja X la última vez que
// se cargó el precio de la app (9/12/2026: Naranja X $1.666, mayorista $1.625).
export const NARANJAX_DEFAULT = { precio: 1666, mayorista: 1625, fecha: "2026-12-09" };

// Si Mercado Pago no informa un pago, se estima con lo que de verdad descuenta
// en los cobros con tarjeta (7,3% entre comisión y retenciones, visto en los
// pedidos de septiembre a diciembre de 2026) y la plata disponible a los 18 días.
export const MP_COMISION = 0.073;
export const MP_DIAS = 18;

const numero = (v, def) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : def;
};

function leerJSON(valor) {
  try { return JSON.parse(valor || "{}") || {}; } catch { return {}; }
}

export function leerCostos(valor) {
  const c = leerJSON(valor);
  return {
    usdCamiseta: numero(c.usdCamiseta, COSTOS_ENCARGO_DEFAULT.usdCamiseta),
    usdKgFlete:  numero(c.usdKgFlete,  COSTOS_ENCARGO_DEFAULT.usdKgFlete),
    kgCamiseta:  numero(c.kgCamiseta,  COSTOS_ENCARGO_DEFAULT.kgCamiseta),
  };
}

export function leerCalibracion(valor) {
  const c = leerJSON(valor);
  return {
    precio:    numero(c.precio,    NARANJAX_DEFAULT.precio),
    mayorista: numero(c.mayorista, NARANJAX_DEFAULT.mayorista),
    fecha:     c.fecha || NARANJAX_DEFAULT.fecha,
  };
}

// Precio de hoy de Naranja X = mayorista de hoy × (Naranja X / mayorista del día calibrado)
export const dolarNaranjaX = (mayoristaHoy, calibracion) =>
  Math.round(mayoristaHoy * (calibracion.precio / calibracion.mayorista));

export const usdFletePorCamiseta = (costos) => costos.kgCamiseta * costos.usdKgFlete;

export const dolares = (n) =>
  "USD " + (Number(n) || 0).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const pesos = (n) => "$" + Math.round(Number(n) || 0).toLocaleString("es-AR");
