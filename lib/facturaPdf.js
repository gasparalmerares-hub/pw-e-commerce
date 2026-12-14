// Factura simple para la pre-alerta de BIO Trade (Admin → Encargos): la misma
// tabla que el dueño hacía en Excel (descripción, cantidad, precio unitario y
// total en USD). Es un PDF de una página armado a mano, sin librerías, y se
// genera en el navegador.

const AZUL = "0.122 0.161 0.278"; // encabezado azul oscuro, como la de Excel

// Solo letras sin acento: las fuentes básicas del PDF no traen otras
const ascii = (s) => String(s).normalize("NFD").replace(/[^\x20-\x7E]/g, "");
const escapar = (s) => ascii(s).replace(/[\\()]/g, (c) => "\\" + c);
const numero = (n, dec) => n.toLocaleString("es-AR", { minimumFractionDigits: dec, maximumFractionDigits: dec });

// Ancho aproximado de un texto en Helvetica (para alinear los números a la derecha)
function ancho(texto, tam) {
  let w = 0;
  for (const c of ascii(texto)) w += /[0-9]/.test(c) ? 556 : /[.,\s]/.test(c) ? 278 : 600;
  return (w / 1000) * tam;
}

export function facturaPdf({ cantidad, totalUsd, descripcion = "Camiseta de rugby manga corta", fecha = new Date() }) {
  const unitario = totalUsd / cantidad;
  const c = []; // contenido de la página
  const texto = (x, y, s, { tam = 10, negrita = false, color = "0 0 0" } = {}) =>
    c.push(`BT /${negrita ? "F2" : "F1"} ${tam} Tf ${color} rg ${x.toFixed(1)} ${y.toFixed(1)} Td (${escapar(s)}) Tj ET`);
  const derecha = (xFin, y, s, opc = {}) => texto(xFin - 6 - ancho(s, opc.tam ?? 10), y, s, opc);
  const caja = (x, y, w, h, relleno) =>
    c.push(relleno ? `${AZUL} rg ${x} ${y} ${w} ${h} re f` : `0.6 0.6 0.6 RG 0.5 w ${x} ${y} ${w} ${h} re S`);

  texto(50, 780, "FACTURA", { tam: 20, negrita: true, color: AZUL });
  texto(50, 758, `Fecha: ${fecha.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" })}`);

  // Columnas: descripción | cantidad | precio unitario | precio total
  const cols = [50, 260, 330, 445, 560];
  const fila = 22;
  const y0 = 700;
  const titulos = ["Descripcion", "Cantidad", "Precio unitario (USD)", "Precio total (USD)"];
  for (let i = 0; i < 4; i++) {
    caja(cols[i], y0, cols[i + 1] - cols[i], fila, true);
    texto(cols[i] + 6, y0 + 7, titulos[i], { tam: 9, negrita: true, color: "1 1 1" });
  }
  const y1 = y0 - fila;
  for (let i = 0; i < 4; i++) caja(cols[i], y1, cols[i + 1] - cols[i], fila, false);
  texto(cols[0] + 6, y1 + 7, descripcion);
  derecha(cols[2], y1 + 7, String(cantidad));
  derecha(cols[3], y1 + 7, numero(unitario, 4));
  derecha(cols[4], y1 + 7, numero(totalUsd, 2));

  const y2 = y1 - fila;
  caja(cols[2], y2, cols[4] - cols[2], fila, true);
  texto(cols[2] + 6, y2 + 7, "TOTAL", { negrita: true, color: "1 1 1" });
  derecha(cols[4], y2 + 7, `USD ${numero(totalUsd, 2)}`, { negrita: true, color: "1 1 1" });

  const contenido = c.join("\n");
  const objetos = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const posiciones = [];
  objetos.forEach((o, i) => {
    posiciones.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  pdf += posiciones.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([pdf], { type: "application/pdf" });
}
