import * as XLSX from 'xlsx';
import { agendaPdfRows } from './preparation-pdf-import';

export async function readPreparationRows(file: File): Promise<unknown[][]> {
  if (file.size > 20 * 1024 * 1024) throw new Error('O arquivo deve ter no máximo 20 MB.');
  const data = await file.arrayBuffer();
  if (/\.pdf$/i.test(file.name)) {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString();
    const task = pdfjs.getDocument({data: new Uint8Array(data)});
    try {
      const document = await task.promise;
      if (document.numPages > 100) throw new Error('Importe um PDF com até 100 páginas.');
      const lines: string[] = [];
      for (let index=1; index<=document.numPages; index++) {
        const page = await document.getPage(index);
        const viewport = page.getViewport({scale: 1});
        const content = await page.getTextContent();
        const items = content.items.flatMap(item => {
          if (!('str' in item) || !item.str.trim()) return [];
          const transform = pdfjs.Util.transform(viewport.transform, item.transform);
          return [{text: item.str, x: transform[4], y: transform[5]}];
        }).sort((a,b) => a.y-b.y || a.x-b.x);
        if (!items.length) throw new Error(`Página ${index} sem texto legível. Utilize o PDF original do Syonet ou XLS/XLSX; PDFs digitalizados não são suportados.`);
        const grouped: {y:number; items: typeof items}[] = [];
        for (const item of items) {
          let group=grouped.at(-1);
          if (!group || Math.abs(group.y-item.y)>2) {group={y:item.y,items:[]};grouped.push(group);}
          group.items.push(item);
        }
        lines.push(...grouped.map(group=>group.items.sort((a,b)=>a.x-b.x).map(item=>item.text).join(' ')));
        page.cleanup();
      }
      return agendaPdfRows(lines);
    } catch (error) {
      if (error instanceof Error && error.name === 'PasswordException') throw new Error('PDF protegido por senha. Exporte uma cópia sem senha ou utilize XLS/XLSX.');
      throw error;
    } finally { await task.destroy(); }
  }
  if (!/\.xlsx?$/i.test(file.name)) throw new Error('Selecione um arquivo PDF, XLS ou XLSX.');
  const workbook=XLSX.read(data,{type:'array',cellDates:true});
  return XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]],{header:1,defval:'',raw:false});
}
