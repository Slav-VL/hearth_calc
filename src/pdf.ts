/** A single landscape A4 page containing the same annotated scheme as PNG. */
export async function exportPdf(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(result => result ? resolve(result) : reject(new Error('Не удалось создать PDF.')), 'image/jpeg', 0.96);
  });
  const image = new Uint8Array(await blob.arrayBuffer());
  const encoder = new TextEncoder();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const offsets = [0];
  const add = (data: string | Uint8Array<ArrayBuffer>) => {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data;
    parts.push(bytes);
    size += bytes.byteLength;
  };
  const object = (id: number, content: string, stream?: Uint8Array<ArrayBuffer>) => {
    offsets[id] = size;
    add(id + ' 0 obj\n' + content);
    if (stream) { add('\nstream\n'); add(stream); add('\nendstream'); }
    add('\nendobj\n');
  };
  const pageWidth = 841.89, pageHeight = 595.28;
  const scale = Math.min((pageWidth - 36) / canvas.width, (pageHeight - 36) / canvas.height);
  const width = canvas.width * scale, height = canvas.height * scale;
  const commands = encoder.encode('q\n' + width + ' 0 0 ' + height + ' ' + (pageWidth - width) / 2 + ' ' + (pageHeight - height) / 2 + ' cm\n/Im0 Do\nQ');
  add('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pageWidth + ' ' + pageHeight + '] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>');
  object(4, '<< /Type /XObject /Subtype /Image /Width ' + canvas.width + ' /Height ' + canvas.height + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + image.byteLength + ' >>', image);
  object(5, '<< /Length ' + commands.byteLength + ' >>', commands);
  const xref = size;
  add('xref\n0 6\n0000000000 65535 f \n');
  for (const offset of offsets.slice(1)) add(String(offset).padStart(10, '0') + ' 00000 n \n');
  add('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  const url = URL.createObjectURL(new Blob(parts, { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url; link.download = 'hearth-cutting.pdf'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
