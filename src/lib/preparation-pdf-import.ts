/** Convert the Syonet detailed PDF's visual lines to the existing XLS row format. */
export function agendaPdfRows(lines: string[]): string[][] {
  const rows: string[][] = [];
  let consultant = "";
  let fields: Record<string, string> | undefined;
  let notes: string[] = [];
  let readingNotes = false;
  const finish = () => {
    if (!fields) return;
    if (!fields.Cliente || !/^\d+/.test(fields.Evento || "") || !/^\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}$/.test(fields.Data || "")) {
      throw new Error("PDF com agendamento incompleto. Exporte o relatório detalhado do Syonet ou utilize XLS/XLSX.");
    }
    rows.push([`Consultor: ${fields.Consultor}`],
      [`Cliente: ${fields.Cliente}`, `Data Agendamento: ${fields.Data}`, `Modelo: ${fields.Modelo || ''}`, `Placa: ${fields.Placa || ''}`, `Ano Modelo: ${fields.Ano || ''}`],
      [`Evento: ${fields.Evento}`, `Servico: ${fields.Servico || fields['Serviço'] || ''}`, `Chassi: ${fields.Chassi || ''}`],
      [`Celular: ${fields.Celular || fields['F.Residencial'] || fields['F.Comercial'] || ''}`],
      [`Serviços Adicionais: ${notes.join(' ')}`]);
  };
  for (const raw of lines) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    if (/^Consultor\s*:/i.test(line)) { consultant = line.replace(/^Consultor\s*:\s*/i, ''); continue; }
    if (/^(Empresa:|Data:\s*\d{2}\/\d{2}\/\d{4}$|Página \d+ de|SAINT LAND|Lista Eventos Agendamento|Período:|Tipo Evento:|\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}$)/i.test(line)) continue;
    if (/^Cliente\s*:/i.test(line)) { finish(); fields = {Consultor: consultant}; notes = []; readingNotes = false; }
    if (!fields) continue;
    if (/^Servi[çc]os Adicionais\s*:?/i.test(line)) { readingNotes = true; const value=line.replace(/^Servi[çc]os Adicionais\s*:?\s*/i,''); if(value) notes.push(value); continue; }
    if (readingNotes) { notes.push(line); continue; }
    const matches = [...line.matchAll(/(Cliente|Data Agendamento|Data|Evento|Servico|Serviço|Modelo|Cor|Chassi|Placa|Ano Modelo|Ano|F\.Comercial|F\.Residencial|Celular|Operador|Vendedor)\s*:/g)];
    matches.forEach((match, index) => {
      const key = match[1] === 'Data Agendamento' ? 'Data' : match[1] === 'Ano Modelo' ? 'Ano' : match[1];
      fields![key] = line.slice(match.index! + match[0].length, matches[index + 1]?.index ?? line.length).trim();
    });
  }
  finish();
  if (!rows.length) throw new Error("Nenhum agendamento reconhecido no PDF. Use o relatório detalhado Lista Evento Agendamento do Syonet, com texto selecionável, ou XLS/XLSX.");
  return rows;
}
