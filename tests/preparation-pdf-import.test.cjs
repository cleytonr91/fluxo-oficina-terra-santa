const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const mod={exports:{}};
new Function('module','exports',ts.transpileModule(fs.readFileSync('src/lib/preparation-pdf-import.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(mod,mod.exports);
const {agendaPdfRows}=mod.exports;
const lines=['Consultor: CONSULTOR TESTE','Cliente: CLIENTE TESTE Data: 04/12/2026 07:30 Evento: 123456 (ATIVO )','Servico: REVISAO 05 Modelo: HB20 Cor: BRANCO','Chassi: CHASSITESTE Placa: ABC1D23 Ano: 2025','F.Comercial: F.Residencial: 123 Celular: 456','Operador: OPERADOR Vendedor: VENDEDOR','Serviços Adicionais','Verificar barulho','Página 1 de 2','SAINT LAND COMERCIO DE VEICULOS LTDA','Empresa: Terra Santa - Aracaju','Data: 04/12/2026','ao frear'];
test('maps detailed PDF to XLS fields, preserving multiline notes across page headers',()=>{
 const rows=agendaPdfRows(lines);
 assert.equal(rows.length,5);
 assert.deepEqual(rows[1],['Cliente: CLIENTE TESTE','Data Agendamento: 04/12/2026 07:30','Modelo: HB20','Placa: ABC1D23','Ano Modelo: 2025']);
 assert.deepEqual(rows[3],['Celular: 456']);
 assert.deepEqual(rows[4],['Serviços Adicionais: Verificar barulho ao frear']);
});
test('keeps consultant attached to each appointment',()=>{
 const rows=agendaPdfRows([...lines,'Consultor: SEGUNDO',...lines.slice(1,5).map(l=>l.replace('123456','789012'))]);
 assert.equal(rows.length,10);assert.equal(rows[0][0],'Consultor: CONSULTOR TESTE');assert.equal(rows[5][0],'Consultor: SEGUNDO');
});
test('rejects incomplete records rather than silently importing part of the file',()=>{
 assert.throws(()=>agendaPdfRows([...lines,'Cliente: OUTRO Data: 04/12/2026']),/incompleto/);
 assert.throws(()=>agendaPdfRows(['Relatório resumido']),/Nenhum agendamento/);
});
