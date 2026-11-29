import sharp from "sharp";

// Sample documents and images for `npm run seed`, drawn in code so the repo
// carries no binary files. They're illustrations, not real plans.

const svgToPng = async (svg: string) => new Uint8Array(await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer());

function tree(x: number, y: number, r: number) {
  return `<rect x="${x - 6}" y="${y}" width="12" height="${r * 1.2}" fill="#6b4a2b"/>
  <circle cx="${x}" cy="${y - r * 0.2}" r="${r}" fill="#2f8f5b"/><circle cx="${x - r * 0.45}" cy="${y + r * 0.1}" r="${r * 0.7}" fill="#27794c"/>`;
}

/** A painterly concept view of the pocket park. */
export function conceptRendering() {
  const trees = [150, 380, 610, 990, 1220, 1450].map((x, i) => tree(x, 470 + (i % 2) * 30, 95 + (i % 3) * 12)).join("\n");
  return svgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" viewBox="0 0 1600 1000">
  <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bfe0f2"/><stop offset="1" stop-color="#eef6f1"/></linearGradient></defs>
  <rect width="1600" height="1000" fill="url(#sky)"/>
  <rect y="560" width="1600" height="440" fill="#8cc084"/>
  <path d="M0 1000 C 500 760, 1000 760, 1600 620 L1600 700 C 1000 840, 600 840, 160 1000 Z" fill="#e4d9c3"/>
  ${trees}
  <g fill="#7a5230"><rect x="520" y="760" width="190" height="18" rx="4"/><rect x="535" y="778" width="12" height="40"/><rect x="683" y="778" width="12" height="40"/></g>
  <g fill="#7a5230"><rect x="1010" y="700" width="190" height="18" rx="4"/><rect x="1025" y="718" width="12" height="40"/><rect x="1173" y="718" width="12" height="40"/></g>
  <g><rect x="300" y="690" width="90" height="80" rx="6" fill="#0a6b4e"/><polygon points="290,690 345,650 400,690" fill="#172033"/><rect x="335" y="770" width="20" height="90" fill="#4e5a66"/></g>
  <g fill="#ffc72c"><circle cx="1320" cy="860" r="14"/><circle cx="1360" cy="880" r="12"/><circle cx="1290" cy="895" r="13"/><circle cx="1400" cy="850" r="11"/></g>
  <g fill="#f58220"><circle cx="1340" cy="905" r="10"/><circle cx="1385" cy="915" r="12"/></g>
</svg>`);
}

/** A simple plan view of the lot. */
export function sitePlan() {
  const grid = Array.from({ length: 15 }, (_, i) => `<line x1="${100 + i * 100}" y1="80" x2="${100 + i * 100}" y2="920" stroke="#dce2df"/>`).join("");
  return svgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" viewBox="0 0 1600 1000">
  <rect width="1600" height="1000" fill="#ffffff"/>${grid}
  <rect x="200" y="160" width="1200" height="680" fill="#e3f1eb" stroke="#0a6b4e" stroke-width="6"/>
  <rect x="0" y="860" width="1600" height="90" fill="#bcc5c1"/><rect x="0" y="0" width="1600" height="70" fill="#bcc5c1"/>
  <path d="M260 840 C 600 600, 1000 600, 1340 220" fill="none" stroke="#c9b48f" stroke-width="40" stroke-linecap="round"/>
  ${[300, 520, 740, 960, 1180].map((x) => `<circle cx="${x}" cy="230" r="55" fill="#2f8f5b" opacity="0.85"/>`).join("")}
  <rect x="640" y="560" width="160" height="30" fill="#7a5230"/><rect x="980" y="430" width="160" height="30" fill="#7a5230"/>
  <rect x="300" y="700" width="70" height="70" fill="#0a6b4e"/>
  <ellipse cx="1180" cy="700" rx="150" ry="90" fill="#ffc72c" opacity="0.7"/>
</svg>`);
}

/** The lot as it is today, as a neighbor might photograph it. */
export function lotToday() {
  return svgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="1000" viewBox="0 0 1400 1000">
  <rect width="1400" height="1000" fill="#cfd8dc"/>
  <rect y="540" width="1400" height="460" fill="#9e9a6e"/>
  <rect y="880" width="1400" height="120" fill="#8a9691"/>
  <g fill="#b0a58a">${Array.from({ length: 40 }, (_, i) => `<circle cx="${(i * 97) % 1400}" cy="${600 + ((i * 53) % 260)}" r="${6 + (i % 5)}"/>`).join("")}</g>
  <rect x="80" y="300" width="300" height="240" fill="#a1887f"/><rect x="1030" y="260" width="320" height="280" fill="#8d6e63"/>
  <g stroke="#4e5a66" stroke-width="6">${Array.from({ length: 14 }, (_, i) => `<line x1="${60 + i * 95}" y1="760" x2="${60 + i * 95}" y2="880"/>`).join("")}<line x1="40" y1="780" x2="1360" y2="780"/></g>
</svg>`);
}

/** A one-page PDF with a title and lines of text. */
export function simplePdf(title: string, lines: string[]): Uint8Array {
  const escape = (value: string) => value.replace(/[\\()]/g, (char) => `\\${char}`);
  const body = [`/F1 20 Tf (${escape(title)}) Tj`, "/F1 12 Tf", ...lines.map((line) => `0 -20 Td (${escape(line)}) Tj`)].join("\n");
  const stream = `BT 72 720 Td\n${body}\nET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((objectBody, index) => {
    offsets.push(out.length);
    out += `${index + 1} 0 obj\n${objectBody}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}
