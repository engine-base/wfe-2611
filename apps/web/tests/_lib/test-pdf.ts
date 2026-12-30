// 試験の PDF（K-2065）：本文に「試験用」と書いた 1 頁の最小の物を、その場で作る（置き場にも repo にも実物を置かない）。
//   字体は入れず、PDF の決まりの日本語の字体の名前（UniJIS-UTF16-H）で「試験用」を書く。mark は本文の 2 行目に英数字で入り、中身の違う PDF を作り分ける
export interface TestPdf {
  name: string;
  mimeType: "application/pdf";
  buffer: Buffer;
}

/** 「試験用」の UTF-16BE */
const FOR_TEST = Buffer.from("試験用", "utf16le").swap16().toString("hex").toUpperCase();

/** padTo を渡すと、PDF の注の行（% で始まる・読む側は飛ばす）を足してその大きさより少し大きくする（分けて上げる道を通す） */
export function testPdf(name: string, mark: string, padTo = 0): TestPdf {
  if (!/^[A-Za-z0-9 -]+$/.test(mark)) throw new Error(`試験の PDF の目印は英数字だけ：${mark}`);
  const text = `BT /J 32 Tf 40 120 Td <${FOR_TEST}> Tj ET\nBT /L 12 Tf 40 80 Td (${mark}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /J 5 0 R /L 6 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type0 /BaseFont /HeiseiKakuGo-W5 /Encoding /UniJIS-UTF16-H /DescendantFonts [7 0 R] >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HeiseiKakuGo-W5 /CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 6 >> /FontDescriptor 8 0 R >>",
    "<< /Type /FontDescriptor /FontName /HeiseiKakuGo-W5 /Flags 4 /FontBBox [-92 -250 1010 922] /ItalicAngle 0 /Ascent 752 /Descent -221 /CapHeight 737 /StemV 114 >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((o, i) => {
    const at = Buffer.byteLength(body);
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return at;
  });
  const line = `%${"0".repeat(98)}\n`;
  body += line.repeat(Math.ceil(padTo / line.length));
  const xref = Buffer.byteLength(body);
  const rows = offsets.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("");
  const size = objects.length + 1;
  body += `xref\n0 ${size}\n0000000000 65535 f \n${rows}trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return { name, mimeType: "application/pdf", buffer: Buffer.from(body, "utf8") };
}
