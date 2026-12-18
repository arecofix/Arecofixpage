import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import type { PDFFont } from 'pdf-lib';

export interface CertificateData {
  certificateId: string;
  studentName: string;
  courseTitle: string;
  instructorName?: string;
  issuedAt?: string | Date;
  tenantId?: string;
}

// Cache en memoria module-scope de la plantilla descargada de Storage.
// La clave es la URL de la plantilla para permitir invalidar/cambiar de origen.
const TEMPLATE_CACHE = new Map<string, Uint8Array>();

const DEFAULT_SUPABASE_URL = 'https://db.arecofix.com.ar';
const A4_WIDTH = 841.89;

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre'
];

function getTemplateUrl(): string {
  const explicit = process.env['CERTIFICATE_TEMPLATE_URL'];
  if (explicit) {
    return explicit;
  }
  const baseUrl = (process.env['SUPABASE_URL'] || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
  return `${baseUrl}/storage/v1/object/authenticated/academy_certificates/template/certificado.pdf`;
}

function getTemplateHeaders(): Record<string, string> {
  if (process.env['CERTIFICATE_TEMPLATE_URL']) {
    return {};
  }
  // Sprint 0.7: el bucket academy_certificates es privado; la descarga server-side
  // usa service_role para leer la plantilla oficial sin exponerla públicamente.
  const serviceKey = process.env['SUPABASE_SERVICE_ROLE_KEY'] || process.env['SUPABASE_KEY'];
  if (!serviceKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY requerido para descargar la plantilla privada del certificado.');
  }
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`
  };
}

/**
 * Descarga la plantilla oficial del bucket privado (service_role) y la cachea en memoria.
 */
async function getTemplateBytes(): Promise<Uint8Array> {
  const url = getTemplateUrl();
  const cached = TEMPLATE_CACHE.get(url);
  if (cached) {
    return cached;
  }

  const response = await fetch(url, {
    headers: getTemplateHeaders(),
    signal: AbortSignal.timeout(30_000)
  });
  if (!response.ok) {
    throw new Error(`No se pudo descargar la plantilla del certificado (HTTP ${response.status}).`);
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  TEMPLATE_CACHE.set(url, bytes);
  return bytes;
}

function fitFontSize(font: PDFFont, text: string, preferredSize: number, maxWidth: number): number {
  if (!text) {
    return preferredSize;
  }
  const width = font.widthOfTextAtSize(text, preferredSize);
  if (width <= maxWidth) {
    return preferredSize;
  }
  return preferredSize * (maxWidth / width);
}

function formatIssuedAtParts(issuedAt?: string | Date): { dia: string; mes: string; anio: string } {
  const dateObj = issuedAt ? new Date(issuedAt) : new Date();
  const validDate = Number.isNaN(dateObj.getTime()) ? new Date() : dateObj;
  return {
    dia: validDate.getDate().toString().padStart(2, '0'),
    mes: MESES[validDate.getMonth()] ?? '',
    anio: validDate.getFullYear().toString()
  };
}

/**
 * Genera el certificado oficial superponiendo los datos sobre la plantilla PDF
 * almacenada en Storage (`academy_certificates/template/certificado.pdf`).
 */
export async function generateCertificatePdf(data: CertificateData): Promise<Uint8Array> {
  const { certificateId, studentName, courseTitle, issuedAt } = data;

  const templateBytes = await getTemplateBytes();
  const pdfDoc = await PDFDocument.load(templateBytes, { updateMetadata: false });

  const pages = pdfDoc.getPages();
  const page = pages[0];
  if (!page) {
    throw new Error('La plantilla del certificado no contiene páginas.');
  }

  const width = page.getWidth();
  const height = page.getHeight();
  // Las posiciones validadas visualmente están en coordenadas A4 landscape;
  // la plantilla tiene mayor resolución, por lo que se escala todo proporcionalmente.
  const scale = width / A4_WIDTH;

  const textColor = rgb(0.1, 0.1, 0.1);
  const mutedColor = rgb(0.35, 0.4, 0.45);

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontScript = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);

  // Nombre del alumno (cursiva, centrado sobre la línea superior ~58% de altura)
  const cleanStudentName = (studentName || '').trim();
  const nameSize = fitFontSize(fontScript, cleanStudentName, 35 * scale, width * 0.72);
  const nameWidth = fontScript.widthOfTextAtSize(cleanStudentName, nameSize);
  page.drawText(cleanStudentName, {
    x: (width - nameWidth) / 2,
    y: height * 0.58,
    size: nameSize,
    font: fontScript,
    color: textColor
  });

  // Nombre del curso (centrado sobre la línea inferior ~38% de altura)
  const cleanCourseTitle = (courseTitle || '').trim();
  const courseSize = fitFontSize(fontBold, cleanCourseTitle, 23 * scale, width * 0.72);
  const courseWidth = fontBold.widthOfTextAtSize(cleanCourseTitle, courseSize);
  page.drawText(cleanCourseTitle, {
    x: (width - courseWidth) / 2,
    y: height * 0.38,
    size: courseSize,
    font: fontBold,
    color: textColor
  });

  // Fecha de emisión (la plantilla tiene tres blancos: día / mes / año, ~25% de altura)
  const { dia, mes, anio } = formatIssuedAtParts(issuedAt);
  const dateSize = 16.5 * scale;
  const dateY = height * 0.255;
  page.drawText(dia, {
    x: width * 0.425,
    y: dateY,
    size: dateSize,
    font: fontRegular,
    color: textColor
  });
  page.drawText(mes, {
    x: width * 0.515,
    y: dateY,
    size: dateSize,
    font: fontRegular,
    color: textColor
  });
  page.drawText(anio, {
    x: width * 0.645,
    y: dateY,
    size: dateSize,
    font: fontRegular,
    color: textColor
  });

  // ID de verificación en el footer (~30pt sobre A4, centrado)
  const certIdText = `ID de Verificación: ${certificateId}`;
  const certIdSize = 8 * scale;
  const certIdWidth = fontRegular.widthOfTextAtSize(certIdText, certIdSize);
  page.drawText(certIdText, {
    x: (width - certIdWidth) / 2,
    y: height * 0.05,
    size: certIdSize,
    font: fontRegular,
    color: mutedColor
  });

  return await pdfDoc.save();
}
