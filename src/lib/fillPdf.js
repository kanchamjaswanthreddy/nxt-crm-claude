import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { readFile } from 'fs/promises';
import { join } from 'path';
import { AGREEMENT_TIME_ZONE, PRINTED_EFFECTIVE_DATE } from './agreements.js';

const NAVY = rgb(0.06, 0.16, 0.32); // brand-navy
const GRAY = rgb(0.1, 0.1, 0.1);

/**
 * Signature field coordinates for each document.
 * Y is from the bottom of the page (PDF coordinate system).
 * All pages are 612x792 (US Letter).
 */
const FIELD_MAP = {
  ica: {
    sigPage: 5, // page 6 (0-indexed)
    company: {
      signatureLine: { x: 82, y: 655, label: 'By' },
      date: { x: 100, y: 575 },
    },
    agent: {
      signatureLine: { x: 82, y: 515 },
      printName: { x: 155, y: 480 },
      date: { x: 100, y: 465 },
    },
    entity: {
      signatureLine: { x: 82, y: 385 },
      printName: { x: 155, y: 355 },
      date: { x: 100, y: 340 },
    },
  },
  aoa: {
    sigPage: 17, // page 18 (0-indexed)
    company: {
      signatureLine: { x: 82, y: 285, label: 'By' },
      date: { x: 100, y: 205 },
    },
    agent: {
      signatureLine: { x: 82, y: 150 },
      printName: { x: 135, y: 115 },
      assignedLevel: { x: 250, y: 97.5 },
      date: { x: 100, y: 80 },
    },
  },
  businessStandards: {
    sigPage: 2, // page 3 (0-indexed)
    agent: {
      signatureLine: { x: 82, y: 152 },
      printName: { x: 155, y: 115 },
      date: { x: 100, y: 90 },
    },
  },
};

// Path segments from the project root. The ICA and AOA use the copies without the printed
// Effective Date (see below); the Business Standards has no date and is used as published.
const PDF_FILES = {
  ica: ['agreement-templates', 'ica.pdf'],
  aoa: ['agreement-templates', 'aoa.pdf'],
  businessStandards: ['public', 'documents', 'NXT_Business_Standards_Revised.pdf'],
};

/**
 * Effective Date of the ICA and AOA.
 *
 * The original PDFs have "21 OCTOBER, 2026" printed in their opening sentence. The copies in
 * /agreement-templates have that date (and the rest of its second line) removed from page 1,
 * and applyEffectiveDate() sets it again here. Which date an agreement gets is decided by
 * effectiveDateFor() in src/lib/agreements.js.
 */
// Page 1, 11pt Times. dayX is where the day number sits at the end of line 1 ("... as of 21").
const EFFECTIVE_DATE_MAP = {
  ica: { dayX: 475.2 },
  aoa: { dayX: 499.1 },
};
const ED_SIZE = 11;
const ED_LEFT = 72.025;
const ED_RIGHT = 536.4;    // right edge of the paragraph's widest line
const ED_LINE1_Y = 656.95; // baseline of line 1
const ED_LINE2_Y = 644.45; // baseline of line 2
const BLACK = rgb(0, 0, 0);

/** Day, month name and year of a date in the agreements' time zone. */
export function effectiveDateParts(date, timeZone = AGREEMENT_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(date);
  const get = (type) => parts.find(p => p.type === type)?.value || '';
  return { day: get('day'), month: get('month').toUpperCase(), year: get('year') };
}

// Width as the text is actually drawn. widthOfTextAtSize() on a whole string subtracts
// kerning that drawText() does not apply, so measure glyph by glyph.
function drawnWidth(text, font, size) {
  let w = 0;
  for (const ch of text) w += font.widthOfTextAtSize(ch, size);
  return w;
}

/**
 * Write the Effective Date into the opening sentence on page 1 of the ICA or AOA template:
 * the day number at the end of line 1, then line 2 in full, in the document's face and size.
 * Does nothing for documents without an Effective Date.
 */
export async function applyEffectiveDate(pdfDoc, docType, date) {
  const map = EFFECTIVE_DATE_MAP[docType];
  if (!map || !date) return;
  const page = pdfDoc.getPage(0);
  const regular = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const bold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const { day, month, year } = effectiveDateParts(date);

  page.drawText(day, { x: map.dayX, y: ED_LINE1_Y, size: ED_SIZE, font: regular, color: BLACK });

  // Line 2. Each word is a list of [text, font] runs.
  const words = [
    [[`${month},`, regular]], [[year, regular]], [['(the', regular]],
    [['"Effective', bold]], [['Date"', bold], ['),', regular]],
    [['by', regular]], [['and', regular]], [['between', regular]],
    [['NXT', bold]], [['WORLD', bold]], [['HOLDINGS', bold]], [['INC.', bold], [',', regular]],
    [['a', regular]], [['Florida', regular]],
  ];
  const widthOf = (word) => word.reduce((w, [text, font]) => w + drawnWidth(text, font, ED_SIZE), 0);
  const total = words.reduce((w, word) => w + widthOf(word), 0);
  const gaps = words.length - 1;
  let space = regular.widthOfTextAtSize(' ', ED_SIZE);
  const room = ED_RIGHT - ED_LEFT;
  if (total + gaps * space > room) space = (room - total) / gaps; // a long month name tightens the word spacing slightly

  let x = ED_LEFT;
  for (const word of words) {
    for (const [text, font] of word) {
      page.drawText(text, { x, y: ED_LINE2_Y, size: ED_SIZE, font, color: BLACK });
      x += drawnWidth(text, font, ED_SIZE);
    }
    x += space;
  }
}

async function loadTemplate(docType) {
  return PDFDocument.load(await readFile(join(process.cwd(), ...PDF_FILES[docType])));
}

/**
 * The unsigned document an agent reads before signing. For the ICA and AOA the
 * Effective Date is the given day (today by default).
 */
export async function fillPreviewPdf(docType, date = new Date()) {
  const pdfDoc = await loadTemplate(docType);
  await applyEffectiveDate(pdfDoc, docType, date);
  return pdfDoc.save();
}

/**
 * Fill a PDF with signature data and return the modified PDF bytes.
 * @param {'ica'|'aoa'|'businessStandards'} docType
 * @param {object} sigData - signature data from Firestore agreement object
 * @param {string} signedDate - formatted date string
 * @param {Date} [effectiveDate] - Effective Date for the ICA and AOA; the originally printed date when omitted
 */
export async function fillSignedPdf(docType, sigData, signedDate, effectiveDate) {
  const pdfDoc = await loadTemplate(docType);
  await applyEffectiveDate(pdfDoc, docType, effectiveDate || PRINTED_EFFECTIVE_DATE);

  const fields = FIELD_MAP[docType];
  const page = pdfDoc.getPage(fields.sigPage);

  // Embed fonts
  const timesItalic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);
  const timesRoman = await pdfDoc.embedFont(StandardFonts.TimesRoman);

  const sigFont = timesItalic;
  const textFont = timesRoman;
  const sigSize = 20;
  const textSize = 12;

  // --- Company signature (ICA and AOA only) ---
  if (fields.company) {
    const companyName = sigData.company_signee || 'Shiv Thakur';
    const { signatureLine, date } = fields.company;

    // Signature on the "By:" line
    page.drawText(companyName, {
      x: signatureLine.x + 25,
      y: signatureLine.y,
      size: sigSize,
      font: sigFont,
      color: NAVY,
    });

    // Date
    page.drawText(signedDate, {
      x: date.x,
      y: date.y,
      size: textSize,
      font: textFont,
      color: GRAY,
    });
  }

  // --- Agent / Contractor / Associate signature ---
  if (fields.agent && sigData.signatureName) {
    const { signatureLine, printName, date, assignedLevel } = fields.agent;

    // Signature (italic, larger)
    page.drawText(sigData.signatureName, {
      x: signatureLine.x,
      y: signatureLine.y,
      size: sigSize,
      font: sigFont,
      color: NAVY,
    });

    // Print name
    if (printName && sigData.printName) {
      page.drawText(sigData.printName, {
        x: printName.x,
        y: printName.y,
        size: textSize,
        font: textFont,
        color: GRAY,
      });
    }

    // Assigned level (AOA only)
    if (assignedLevel && sigData.assignedLevel) {
      page.drawText(`Level ${sigData.assignedLevel}`, {
        x: assignedLevel.x,
        y: assignedLevel.y,
        size: textSize,
        font: textFont,
        color: GRAY,
      });
    }

    // Date
    if (date) {
      page.drawText(signedDate, {
        x: date.x,
        y: date.y,
        size: textSize,
        font: textFont,
        color: GRAY,
      });
    }
  }

  // --- Entity / Individual Producer acknowledgment (ICA only) ---
  // Always fill the Individual Producer Signature section with the agent's
  // signature. If an entityName is provided, use it for Print Name; otherwise
  // fall back to the agent's printName.
  if (fields.entity && sigData.signatureName) {
    const { signatureLine, printName, date } = fields.entity;

    page.drawText(sigData.signatureName, {
      x: signatureLine.x,
      y: signatureLine.y,
      size: sigSize,
      font: sigFont,
      color: NAVY,
    });

    if (printName) {
      const entityPrintName = sigData.entityName || sigData.printName;
      if (entityPrintName) {
        page.drawText(entityPrintName, {
          x: printName.x,
          y: printName.y,
          size: textSize,
          font: textFont,
          color: GRAY,
        });
      }
    }

    if (date) {
      page.drawText(signedDate, {
        x: date.x,
        y: date.y,
        size: textSize,
        font: textFont,
        color: GRAY,
      });
    }
  }

  return pdfDoc.save();
}
