import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { readFile } from 'fs/promises';
import { join } from 'path';
import { AGREEMENT_TIME_ZONE, PRINTED_EFFECTIVE_DATE } from './agreements.js';
import { assignedLevelText } from './agreementLevels.js';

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
      assignedLevel: { x: 257, y: 97.5 },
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

// Path segments from the project root. The ICA and AOA use the copies without the blank
// Effective Date line (see below); the Business Standards has no date and is used as published.
const PDF_FILES = {
  ica: ['agreement-templates', 'ica.pdf'],
  aoa: ['agreement-templates', 'aoa.pdf'],
  businessStandards: ['public', 'documents', 'NXT_Business_Standards_Revised.pdf'],
};

/**
 * Effective Date of the ICA and AOA.
 *
 * The published PDFs leave the date blank in their opening sentence ("______________, 20____").
 * The copies in /agreement-templates have that whole second line removed from page 1, and
 * applyEffectiveDate() sets it again here with the date filled in. Which date an agreement
 * gets is decided by effectiveDateFor() in src/lib/agreements.js.
 */
// Page 1, 11pt Times, set flush left like the rest of the paragraph.
const EFFECTIVE_DATE_DOCS = ['ica', 'aoa'];
const ED_SIZE = 11;
const ED_LEFT = 72;
const ED_RIGHT = 539.6;    // right edge of the paragraph's widest line
const ED_LINE2_Y = 644.33; // baseline of line 2
const BLACK = rgb(0, 0, 0);

/** Day, month name and year of a date in the agreements' time zone. */
export function effectiveDateParts(date, timeZone = AGREEMENT_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(date);
  const get = (type) => parts.find(p => p.type === type)?.value || '';
  return { day: get('day'), month: get('month'), year: get('year') };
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
 * line 2 in full ("December 3, 2026 (the "Effective Date"), by and between ..."), in the
 * document's face and size. Does nothing for documents without an Effective Date.
 */
export async function applyEffectiveDate(pdfDoc, docType, date) {
  if (!EFFECTIVE_DATE_DOCS.includes(docType) || !date) return;
  const page = pdfDoc.getPage(0);
  const regular = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const bold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const { day, month, year } = effectiveDateParts(date);

  // Each word is a list of [text, font] runs.
  const words = [
    [[month, regular]], [[`${day},`, regular]], [[year, regular]], [['(the', regular]],
    [['"Effective', bold]], [['Date"', bold], ['),', regular]],
    [['by', regular]], [['and', regular]], [['between', regular]],
    [['NXT', bold]], [['WORLD', bold]], [['HOLDINGS', bold]], [['INC.', bold], [',', regular]],
    [['a', regular]],
  ];
  const widthOf = (word) => word.reduce((w, [text, font]) => w + drawnWidth(text, font, ED_SIZE), 0);
  const total = words.reduce((w, word) => w + widthOf(word), 0);
  const gaps = words.length - 1;
  let space = regular.widthOfTextAtSize(' ', ED_SIZE);
  const room = ED_RIGHT - ED_LEFT;
  if (total + gaps * space > room) space = (room - total) / gaps; // never runs past the margin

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

    // Assigned level (AOA only). Printed in the agreement's own numbering, which is not the
    // back office's: see src/lib/agreementLevels.js.
    const levelText = assignedLevelText(sigData.assignedLevel);
    if (assignedLevel && levelText) {
      page.drawText(levelText, {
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

  // --- Entity Contractor Acknowledgment (ICA only) ---
  // The ICA says this section is to be completed "only if the Contractor is a business entity",
  // so it is filled only when the agent contracted through one. An agent who signed as an
  // individual leaves it blank, as the document intends.
  const entityName = typeof sigData.entityName === 'string' ? sigData.entityName.trim() : '';
  if (fields.entity && entityName && sigData.signatureName) {
    const { signatureLine, printName, date } = fields.entity;

    page.drawText(sigData.signatureName, {
      x: signatureLine.x,
      y: signatureLine.y,
      size: sigSize,
      font: sigFont,
      color: NAVY,
    });

    if (printName) {
      const entityPrintName = entityName;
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
