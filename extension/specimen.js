import { computeCheckDigit } from './mrz.js';

export function buildSpecimenMrz() {
  const line1 = 'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<';
  const ppt = 'L898902C3';
  const pptCd = computeCheckDigit(ppt);
  const nat = 'UTO';
  const dob = '880812';
  const dobCd = computeCheckDigit(dob);
  const sex = 'F';
  const exp = '310415';
  const expCd = computeCheckDigit(exp);
  const opt = 'ZE184226B<<<<<';
  const optCd = computeCheckDigit(opt);
  const compCd = computeCheckDigit(ppt + pptCd + dob + dobCd + exp + expCd + opt + optCd);
  const line2 = `${ppt}${pptCd}${nat}${dob}${dobCd}${sex}${exp}${expCd}${opt}${optCd}${compCd}`;
  return { line1, line2 };
}

/**
 * Generates a clearly-watermarked synthetic ICAO 9303 specimen passport image
 * as a PNG Blob for safe local OCR testing (NOT a real document).
 */
export function generateSpecimenPassportCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 880;
  const ctx = canvas.getContext('2d');

  // Card background
  ctx.fillStyle = '#f7f8fa';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle top header bar
  ctx.fillStyle = '#1e3a5f';
  ctx.fillRect(0, 0, canvas.width, 96);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText('REPUBLIC OF UTOPIA  /  SPECIMEN PASSPORT', 48, 60);

  // Synthetic photo placeholder box
  ctx.fillStyle = '#dde4ee';
  ctx.fillRect(52, 136, 260, 330);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.strokeRect(52, 136, 260, 330);
  ctx.fillStyle = '#475569';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('TEST SPECIMEN', 102, 295);
  ctx.font = '16px sans-serif';
  ctx.fillText('(ICAO Doc 9303)', 118, 325);

  // Visual inspection zone fields
  const fields = [
    ['Type / Type', 'P', 360, 165],
    ['Country Code', 'UTO', 540, 165],
    ['Passport No.', 'L898902C3', 780, 165],
    ['Surname / Nom', 'ERIKSSON', 360, 245],
    ['Given names / Prenoms', 'ANNA MARIA', 360, 325],
    ['Nationality', 'UTOPIAN (UTO)', 360, 405],
    ['Date of birth', '12 AUG 1988', 780, 245],
    ['Sex', 'F', 780, 325],
    ['Date of expiry', '15 APR 2031', 780, 405],
    ['Place of birth', 'UTOPIA CITY', 360, 485],
    ['Date of issue', '15 APR 2021', 780, 485],
  ];

  for (const [label, value, x, y] of fields) {
    ctx.fillStyle = '#64748b';
    ctx.font = '15px sans-serif';
    ctx.fillText(label, x, y - 24);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(value, x, y + 6);
  }

  // Clear watermark across visual zone (kept ABOVE the MRZ strip so OCR reads MRZ cleanly)
  ctx.save();
  ctx.translate(640, 340);
  ctx.rotate(-0.22);
  ctx.fillStyle = 'rgba(220, 38, 38, 0.16)';
  ctx.font = 'bold 68px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SPECIMEN — TEST ONLY', 0, 0);
  ctx.restore();

  // Clean white MRZ zone at bottom (~24% height)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 640, canvas.width, 240);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 640);
  ctx.lineTo(canvas.width, 640);
  ctx.stroke();

  const { line1, line2 } = buildSpecimenMrz();
  ctx.fillStyle = '#000000';
  // Crisp monospace rendering for high-accuracy OCR
  ctx.font = '600 41px "Consolas", "Courier New", monospace';
  ctx.fillText(line1, 56, 732);
  ctx.fillText(line2, 56, 808);

  return canvas;
}
