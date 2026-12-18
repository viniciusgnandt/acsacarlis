/**
 * Google Apps Script — Webhook de registro automático de cliques no WhatsApp
 * e de leads da calculadora de rescisão
 *
 * O que faz: recebe uma chamada silenciosa (sendBeacon/fetch) disparada pelo
 * `script.js` (funções reportGclidClick e reportCalculadoraLead) e grava o
 * evento numa aba separada da planilha "Conversões Ads - Acsa Carlis" — SEM
 * mexer na aba "Página1" (que é só pra conversões confirmadas manualmente
 * pela Dra., usada pelo Conversion Import em
 * scripts/google-ads-conversion-import.js).
 *
 * Dois tipos de evento, duas abas:
 * - Clique no WhatsApp (sem parâmetro "lead"): grava em "Cliques (Auto)"
 *   como antes. Clique de anúncio sem GCLID (gbraid/wbraid, parte dos
 *   iPhones) entra como "SEM GCLID (...)", com o código na coluna D.
 * - Uso da calculadora (parâmetro lead=calculadora, disparado toda vez que
 *   alguém calcula a estimativa, mesmo sem preencher nome/telefone): grava
 *   em "Leads Calculadora", com o GCLID junto quando existir, pra poder
 *   cruzar com o Google Ads depois. Linhas sem nome/telefone servem só como
 *   volume de uso da ferramenta.
 *
 * Por quê aba separada: nem todo clique vira mensagem de verdade — a
 * Página1 só deve ter linhas confirmadas. As abas automáticas servem de
 * "cola" pra achar o horário do clique/lead quando a Dra. for confirmar
 * manualmente.
 *
 * IMPORTANTE — doGet E doPost: `navigator.sendBeacon` (usado no site pra não
 * bloquear a navegação ao WhatsApp) sempre manda o pedido como POST, nunca
 * GET. Sem um doPost implementado, todo clique real falha silenciosamente
 * (só um teste manual via URL no navegador, que é GET, funcionaria) — foi
 * exatamente esse bug que fez os cliques de 2026-09-07 sumirem sem deixar
 * rastro. Os dois métodos chamam a mesma lógica (handleClick).
 *
 * Instalação: colado direto no Apps Script vinculado à planilha (Extensões >
 * Apps Script), implantado como Web App ("Qualquer pessoa" pode acessar,
 * executa como o dono da planilha). A URL da implantação fica hardcoded em
 * `site/assets/script.js` (GCLID_WEBHOOK_URL) — mudou a implantação, muda lá
 * também. Editar aqui é só documentação; a versão que realmente roda é a
 * colada no editor do Apps Script (projeto "Registro automatico de GCLID
 * (cliques WhatsApp)").
 */

function handleClick(e) {
    try {
        var gclid = e.parameter.gclid || '';
        var lead = e.parameter.lead || '';
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var tz = ss.getSpreadsheetTimeZone();
        var ts = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm:ss');

        if (lead === 'calculadora') {
            var sheetLead = ss.getSheetByName('Leads Calculadora');
            if (!sheetLead) {
                sheetLead = ss.insertSheet('Leads Calculadora');
                sheetLead.appendRow(['Timestamp', 'Nome', 'Telefone', 'Salário informado', 'Data de admissão', 'Data de desligamento', 'Tipo de desligamento', 'FGTS informado', 'Dias de falta', 'Outros descontos', 'Férias vencidas', 'Total estimado', 'Canal', 'Página de origem', 'Google Click ID']);
            }
            var nome = e.parameter.nome || '';
            var telefone = e.parameter.telefone || '';
            // Campos numéricos precisam virar Number de verdade antes de gravar —
            // se forem gravados como string (ex. "6328.166666666667", ponto dos
            // EUA vindo do JS), a planilha (locale pt-BR, ponto = milhar) lê o
            // texto errado e infla o valor por engano. parseFloat() aqui evita
            // que a Sheets precise re-interpretar a string sozinha.
            var toNum = function (v) { var n = parseFloat(v); return isNaN(n) ? '' : n; };
            var salario = toNum(e.parameter.salario);
            var admissao = e.parameter.admissao || '';
            var demissao = e.parameter.demissao || '';
            var tipo = e.parameter.tipo || '';
            var fgtsInformado = toNum(e.parameter.fgts_informado);
            var diasFalta = toNum(e.parameter.dias_falta);
            var outrosDescontos = toNum(e.parameter.outros_descontos);
            var feriasVencidas = (e.parameter.ferias_vencidas === 'sim') ? 'Sim' : 'Não';
            var totalEstimado = toNum(e.parameter.total_estimado);
            var canal = e.parameter.canal || '';
            var paginaOrigem = e.parameter.pagina_origem || '';
            // Grava toda vez que a calculadora é usada, com ou sem nome/telefone
            // — linhas sem contato servem só como volume de uso da ferramenta.
            // Sem coluna de "aceite" separada: preencher nome/telefone já é o
            // aceite (texto do formulário deixa isso explícito ao usuário).
            sheetLead.appendRow([ts, nome, telefone, salario, admissao, demissao, tipo, fgtsInformado, diasFalta, outrosDescontos, feriasVencidas, totalEstimado, canal, paginaOrigem, gclid]);
        } else if (gclid || e.parameter.gbraid || e.parameter.wbraid) {
            var sheet = ss.getSheetByName('Cliques (Auto)');
            if (!sheet) {
                sheet = ss.insertSheet('Cliques (Auto)');
                sheet.appendRow(['Timestamp', 'Google Click ID', 'Origem']);
            }
            var origem = e.parameter.origem || '';
            if (gclid) {
                sheet.appendRow([ts, gclid, origem]);
            } else {
                // Parte dos cliques de iPhone chega com gbraid/wbraid em vez de
                // gclid. Não servem pro Conversion Import por GCLID: a coluna B
                // leva um aviso (que o script de import recusa por formato) e o
                // código original fica na coluna D.
                var tipoBraid = e.parameter.gbraid ? 'gbraid' : 'wbraid';
                sheet.appendRow([ts, 'SEM GCLID (' + tipoBraid + ')', origem, e.parameter[tipoBraid]]);
            }
        }
    } catch (err) {
        // silencioso — nunca deixa o webhook quebrar por erro de gravação
    }
    return ContentService.createTextOutput('ok').setMimeType(ContentService.MimeType.TEXT);
}

function doGet(e) { return handleClick(e); }
function doPost(e) { return handleClick(e); }
