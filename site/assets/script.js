// Atualiza o ano no rodapé automaticamente
document.addEventListener('DOMContentLoaded', function () {
    const yearEl = document.getElementById('year');
    if (yearEl) yearEl.textContent = new Date().getFullYear();
});

// Captura do identificador de clique do Google Ads, para importar de volta ao
// Ads quais cliques viraram clientes reais (Conversion Import). Guardado por
// até 90 dias, mesma janela de conversão usada na conta.
//
// Normalmente vem como "gclid". Em parte dos cliques de iPhone o Google manda
// "gbraid" ou "wbraid" no lugar: esses não servem para o import por GCLID, mas
// são registrados para a contagem de cliques bater com a do Ads.
var GCLID_STORAGE_KEY = 'acsa_gclid'; // formato antigo, só GCLID (ainda lido)
var AD_CLICK_STORAGE_KEY = 'acsa_ad_click';
var GCLID_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;
var AD_CLICK_PARAMS = ['gclid', 'gbraid', 'wbraid']; // ordem de preferência

function readStoredAdClick(key) {
    try {
        var parsed = JSON.parse(localStorage.getItem(key));
        if (!parsed || !parsed.value || (Date.now() - parsed.ts) > GCLID_MAX_AGE_MS) return null;
        return { tipo: parsed.tipo || 'gclid', value: parsed.value };
    } catch (e) {
        return null;
    }
}

// Devolve { tipo, value } do clique de anúncio mais recente, ou null.
function captureAdClick() {
    try {
        var params = new URLSearchParams(window.location.search);
        for (var i = 0; i < AD_CLICK_PARAMS.length; i++) {
            var value = params.get(AD_CLICK_PARAMS[i]);
            if (!value) continue;
            try {
                localStorage.setItem(AD_CLICK_STORAGE_KEY, JSON.stringify({
                    tipo: AD_CLICK_PARAMS[i], value: value, ts: Date.now(),
                }));
            } catch (e) {
                // armazenamento bloqueado (modo privado) — ainda vale para esta página
            }
            return { tipo: AD_CLICK_PARAMS[i], value: value };
        }
    } catch (e) {
        return null;
    }
    return readStoredAdClick(AD_CLICK_STORAGE_KEY) || readStoredAdClick(GCLID_STORAGE_KEY);
}

function captureGclid() {
    var click = captureAdClick();
    return click && click.tipo === 'gclid' ? click.value : null;
}

// Precisa rodar já na chegada: o código só está na URL da primeira página. Se
// fosse lido apenas no clique do WhatsApp, quem navega para outra página antes
// de clicar ficaria sem registro (bug corrigido em 18/12/2026).
captureAdClick();
window.acsaGetGclid = captureGclid;

// Registra o GCLID automaticamente numa planilha (aba "Cliques (Auto)"),
// em vez de anexá-lo como texto visível na mensagem do WhatsApp — evita que
// o cliente veja um código longo e "de máquina" no meio da conversa.
// Envio "fire and forget": não bloqueia nem atrasa a abertura do WhatsApp.
var GCLID_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbz1JQdcPWL3WZeJTnfyIUbVg8BgMgghi6C8lGud80Mlt9zmdHt49xEl_hylh0GmjWHy/exec';

function reportGclidClick(source) {
    try {
        var click = captureAdClick();
        if (!click) return;
        var url = GCLID_WEBHOOK_URL + '?' + click.tipo + '=' + encodeURIComponent(click.value) + '&origem=' + encodeURIComponent(source || 'unknown');
        if (navigator.sendBeacon) {
            navigator.sendBeacon(url);
        } else {
            fetch(url, { mode: 'no-cors', keepalive: true });
        }
    } catch (e) {
        // silencioso — não interrompe o redirecionamento ao WhatsApp
    }
}

// Envia todo uso da calculadora pra mesma planilha do GCLID, numa aba
// separada ("Leads Calculadora") — reaproveita o mesmo webhook/Apps Script
// já usado pro registro automático de cliques em vez de criar um serviço
// novo. Dispara sempre, mesmo quando a pessoa não deixa nome/telefone (fica
// como lead anônimo, útil pra ver volume de uso da calculadora); quando
// preenche nome ou telefone, o próprio formulário deixa explícito que isso
// já vale como aceite de contato (sem checkbox separado).
function reportCalculadoraLead(data) {
    try {
        if (!data) return;
        var params = new URLSearchParams();
        params.set('lead', 'calculadora');
        params.set('nome', data.nome || '');
        params.set('telefone', data.telefone || '');
        params.set('consentiu', (data.nome || data.telefone) ? 'sim' : '');
        params.set('salario', data.salario || '');
        params.set('admissao', data.admissao || '');
        params.set('demissao', data.demissao || '');
        params.set('tipo', data.tipo || '');
        params.set('fgts_informado', data.fgtsInformado || '');
        params.set('dias_falta', data.diasFalta || '');
        params.set('outros_descontos', data.outrosDescontos || '');
        params.set('ferias_vencidas', data.feriasVencidas || '');
        params.set('total_estimado', data.totalEstimado || '');
        params.set('pagina_origem', document.referrer || '(sem referrer)');
        var gclid = captureGclid();
        if (gclid) params.set('gclid', gclid);
        // Canal é sempre binário: só existem duas perguntas relevantes aqui —
        // "tem clique de anúncio salvo (veio de anúncio em algum momento nos últimos 90
        // dias)" ou não. "Página de origem" (acima) é quem registra se ESSA
        // visita específica teve referrer — são perguntas diferentes; não usar
        // a mesma palavra ("direto") nas duas colunas pra não parecer a mesma
        // coisa numa leitura rápida da planilha.
        params.set('canal', captureAdClick() ? 'ads' : 'nao-ads');
        var url = GCLID_WEBHOOK_URL + '?' + params.toString();
        if (navigator.sendBeacon) {
            navigator.sendBeacon(url);
        } else {
            fetch(url, { mode: 'no-cors', keepalive: true });
        }
    } catch (e) {
        // silencioso — não interrompe a exibição do resultado
    }
}
window.acsaReportCalculadoraLead = reportCalculadoraLead;

// Tracking de conversão para Google Ads.
// Conversão "WhatsApp Empresas" (secundária, não usada para lances) — dispara
// além da conversão principal sempre que a origem do clique for da página de
// empresas (prefixo "empresas_" nos data-source usados em empresas.html).
var GADS_SEND_TO_EMPRESAS = 'AW-18169591826/YLRuCPml7uwcEJLw99dD';

function trackConversion(source) {
    try {
        if (typeof gtag === 'function' && window.__GADS_SEND_TO__) {
            gtag('event', 'conversion', {
                send_to: window.__GADS_SEND_TO__,
                event_category: 'whatsapp',
                event_label: source || 'unknown',
            });
        }
        if (typeof gtag === 'function' && source && source.indexOf('empresas_') === 0) {
            gtag('event', 'conversion', {
                send_to: GADS_SEND_TO_EMPRESAS,
                event_category: 'whatsapp_empresas',
                event_label: source,
            });
        }
        if (typeof window.dataLayer !== 'undefined') {
            window.dataLayer.push({
                event: 'whatsapp_click',
                cta_origem: source || 'unknown',
            });
        }
        registerPendingWhatsappReturn(source);
        reportGclidClick(source);
    } catch (e) {
        // silencioso — não interrompe o redirecionamento ao WhatsApp
    }
}
window.trackConversion = trackConversion;

// Sinal aproximado de que a mensagem provavelmente foi enviada no WhatsApp.
//
// Não temos como saber com certeza se o usuário digitou e enviou a mensagem
// (isso acontece fora do nosso site, dentro do app/WhatsApp Web). O que dá
// pra observar é: o usuário saiu da aba (clicou no CTA) e depois voltou a ela
// depois de um tempo mínimo — comportamento consistente com quem realmente
// abriu a conversa e mandou a mensagem, diferente de quem clicou e fechou/
// voltou instantaneamente (ex: clique acidental, ou desistiu ao ver o app não
// abrir). É uma aproximação, não uma prova — por isso o nome do evento deixa
// isso explícito ("provavel").
var WA_RETURN_STORAGE_KEY = 'acsa_wa_pending_return';
var WA_RETURN_MIN_AWAY_MS = 6 * 1000; // tempo mínimo fora da aba pra contar como "provável envio"
var WA_RETURN_MAX_WINDOW_MS = 30 * 60 * 1000; // além disso, considera clique "frio" e ignora

function registerPendingWhatsappReturn(source) {
    try {
        sessionStorage.setItem(WA_RETURN_STORAGE_KEY, JSON.stringify({
            ts: Date.now(),
            origem: source || 'unknown',
        }));
    } catch (e) {
        // localStorage/sessionStorage pode estar bloqueado (modo privado) — sem problema, só não mede esse sinal
    }
}

function checkWhatsappReturn() {
    try {
        if (document.visibilityState !== 'visible') return;
        var raw = sessionStorage.getItem(WA_RETURN_STORAGE_KEY);
        if (!raw) return;

        var pending = JSON.parse(raw);
        sessionStorage.removeItem(WA_RETURN_STORAGE_KEY); // dispara no máximo uma vez por clique

        var elapsed = Date.now() - pending.ts;
        if (elapsed < WA_RETURN_MIN_AWAY_MS || elapsed > WA_RETURN_MAX_WINDOW_MS) return;

        if (typeof window.dataLayer !== 'undefined') {
            window.dataLayer.push({
                event: 'whatsapp_retorno_provavel',
                cta_origem: pending.origem,
                tempo_fora_ms: elapsed,
            });
        }
    } catch (e) {
        // silencioso
    }
}

document.addEventListener('visibilitychange', checkWhatsappReturn);
// Cobre também o caso de foco de janela (alguns navegadores/mobile disparam
// isso em vez de visibilitychange em certas transições).
window.addEventListener('focus', checkWhatsappReturn);

// Menu hambúrguer (mobile)
document.addEventListener('DOMContentLoaded', function () {
    var toggle = document.getElementById('menu-toggle');
    var menu = document.getElementById('mobile-menu');
    if (!toggle || !menu) return;

    var iconOpen = document.getElementById('menu-icon-open');
    var iconClose = document.getElementById('menu-icon-close');

    function setOpen(open) {
        menu.classList.toggle('hidden', !open);
        if (iconOpen) iconOpen.classList.toggle('hidden', open);
        if (iconClose) iconClose.classList.toggle('hidden', !open);
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        toggle.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
    }

    toggle.addEventListener('click', function () {
        setOpen(menu.classList.contains('hidden'));
    });

    // Fecha o menu ao clicar em um link
    menu.querySelectorAll('[data-menu-link]').forEach(function (link) {
        link.addEventListener('click', function () { setOpen(false); });
    });
});

// Animação de entrada suave ao rolar.
// Os elementos só são ocultados via JS, então nada some se o script falhar
// ou se o usuário preferir movimento reduzido.
document.addEventListener('DOMContentLoaded', function () {
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || !('IntersectionObserver' in window)) return;

    var els = Array.prototype.slice.call(document.querySelectorAll('[data-reveal]'));
    els.forEach(function (el) { el.classList.add('reveal-init'); });

    var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
            if (!entry.isIntersecting) return;
            var el = entry.target;
            io.unobserve(el);
            el.classList.add('reveal-in');
            // Remove as classes após a animação para não interferir
            // nas transições de hover dos cards.
            setTimeout(function () {
                el.classList.remove('reveal-init');
                el.classList.remove('reveal-in');
            }, 800);
        });
    }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });

    els.forEach(function (el) { io.observe(el); });
});
