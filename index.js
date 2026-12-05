const {
    Client, GatewayIntentBits, Events, REST, Routes, MessageFlags,
    EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
    ModalBuilder, TextInputBuilder, TextInputStyle, StringSelectMenuBuilder,
    SlashCommandBuilder, PermissionFlagsBits, ChannelType, ActivityType, AttachmentBuilder,
    ChannelSelectMenuBuilder, RoleSelectMenuBuilder, UserSelectMenuBuilder
    , AuditLogEvent, Partials
} = require('discord.js');
const { randomInt, randomBytes, createHash } = require('crypto');
const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');
const { fork } = require('child_process');
const { createCipheriv, createDecipheriv } = require('crypto');
const { installFounderFeatures } = require('./founder_features');

// Identidade visual Founder: alfabeto completo (A-Z / a-z) e símbolos disponíveis.
const FONTE_FOUNDER = Object.freeze({
    maiusculas: '𝐀𝐁𝐂𝐃𝐄𝐅𝐆𝐇𝐈𝐉𝐊𝐋𝐌𝐍𝐎𝐏𝐐𝐑𝐒𝐓𝐔𝐕𝐖𝐗𝐘𝐙',
    minusculas: '𝐚𝐛𝐜𝐝𝐞𝐟𝐠𝐡𝐢𝐣𝐤𝐥𝐦𝐧𝐨𝐩𝐪𝐫𝐬𝐭𝐮𝐯𝐰𝐱𝐲𝐳',
    simbolos: [
        // Combate / competitivo
        '⚔︎・', '⚔️・', '🗡・', '⛓・', '☠︎・', '༒・', '♛・', '♜・', '♞・', '♟・', '🛡・', '🏹・', '𖤍・',
        // Elegante
        '✧・', '✦・', '✩・', '✯・', '✵・', '✶・', '✷・', '✹・', '❖・', '⟡・', '⋆・', '࿐・', 'ೃ・',
        // Real / nobre
        '♛・', '♕・', '♚・', '♔・', '♜・', '♝・', '♞・', '♟・', '⚜︎・', '👑・',
        // Misterioso
        '☯︎・', '☽・', '☾・', '𖤐・', '𖣔・', '𖠌・', '༺・', '༻・', '⛧・', '†・',
        // Premium
        '◇・', '◆・', '◈・', '❈・', '❉・', '❋・', '💎・', '💠・', '🔱・', '♢・',
        // Delicado
        '❀・', '✿・', '❁・', '✾・', '❃・', '❋・', '♡・', 'ღ・', 'ꕤ・', '୨୧・',
        // Gamer
        '🎮・', '🎯・', '🕹・', '⚡・', '🔥・', '💀・', '👾・', '🎧・', '🚀・', '🌀・',
        // Outros símbolos já usados no servidor
        '♠︎・', '♦︎・', '♣︎・'
    ]
});
const founder = texto => [...String(texto)].map(c => {
    const n = c.codePointAt(0);
    if (n >= 65 && n <= 90) return String.fromCodePoint(0x1D400 + n - 65);
    if (n >= 97 && n <= 122) return String.fromCodePoint(0x1D41A + n - 97);
    return c;
}).join('');

// =====================================================================
// 1. VARIÁVEIS DA RAILWAY
// =====================================================================
const ENV = {
    token: process.env.DISCORD_TOKEN,
    clientId: process.env.CLIENT_ID,
    donoId: process.env.DONO_ID,
    guildId: process.env.GUILD_ID, // servidor principal do proprietário
    centralMode: process.env.DJCS_CENTRAL_MODE === '1',
    tenantMode: process.env.DJCS_TENANT_MODE === '1',
    tenantGuildId: process.env.DJCS_TENANT_GUILD_ID || '',
    tenantExpiresAt: Number(process.env.DJCS_LICENSE_EXPIRES_AT || 0)
};

// =====================================================================
// 2. BANCO DE DADOS (volume da Railway em /app/database)
// =====================================================================
const DB_PATH = process.env.DJCS_DB_PATH || './database/joryel_pro.db';
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS usuarios (id TEXT PRIMARY KEY, wins INTEGER DEFAULT 0, loses INTEGER DEFAULT 0, streak INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS ajustes (chave TEXT PRIMARY KEY, valor TEXT);
CREATE TABLE IF NOT EXISTS mediadores (id TEXT PRIMARY KEY, ativo INTEGER DEFAULT 0, ultima INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS filas (id INTEGER PRIMARY KEY AUTOINCREMENT, titulo TEXT, modo TEXT, plataforma TEXT, valor INTEGER, regras TEXT, canal TEXT, mensagem TEXT);
CREATE TABLE IF NOT EXISTS partidas (canal TEXT PRIMARY KEY, p1 TEXT, p2 TEXT, mediador TEXT, modo TEXT, plataforma TEXT, regra TEXT,
    valor INTEGER, taxa INTEGER DEFAULT 0, c1 INTEGER DEFAULT 0, c2 INTEGER DEFAULT 0, estado TEXT, vencedor TEXT);
CREATE TABLE IF NOT EXISTS loja (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT, descricao TEXT, preco INTEGER, cargo_id TEXT, estoque INTEGER DEFAULT -1, emoji TEXT);
CREATE TABLE IF NOT EXISTS premios (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT, peso INTEGER, moedas INTEGER DEFAULT 0, cargo_id TEXT, emoji TEXT);
CREATE TABLE IF NOT EXISTS transferencias (id INTEGER PRIMARY KEY AUTOINCREMENT, de TEXT, para TEXT, valor INTEGER, data INTEGER);
CREATE TABLE IF NOT EXISTS ranks (vitorias INTEGER PRIMARY KEY, nome TEXT, cargo_id TEXT, emoji TEXT);
CREATE TABLE IF NOT EXISTS pix_adm (id TEXT PRIMARY KEY, apelido TEXT NOT NULL, tipo TEXT DEFAULT 'cpf', chave TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS historico_servidores (guild_id TEXT PRIMARY KEY, nome TEXT NOT NULL, entrou_em INTEGER NOT NULL, saiu_em INTEGER, ativo INTEGER DEFAULT 1, atualizado_por TEXT, atualizado_em INTEGER);
CREATE TABLE IF NOT EXISTS eventos_servidores (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, evento TEXT NOT NULL, autor_id TEXT, data INTEGER NOT NULL, detalhes TEXT);
CREATE TABLE IF NOT EXISTS chaves_licenca (id INTEGER PRIMARY KEY AUTOINCREMENT, hash TEXT UNIQUE NOT NULL, dono_id TEXT NOT NULL, guild_id TEXT NOT NULL, dias INTEGER NOT NULL, criada_em INTEGER NOT NULL, usada_em INTEGER, revogada INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS licencas (guild_id TEXT PRIMARY KEY, dono_id TEXT NOT NULL, chave_id INTEGER NOT NULL, ativada_em INTEGER NOT NULL, expira_em INTEGER NOT NULL, ativa INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS clientes_bots (guild_id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, app_id TEXT NOT NULL, token_enc TEXT NOT NULL, expires_at INTEGER NOT NULL, active INTEGER DEFAULT 1, key_id INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ia_provedores (guild_id TEXT NOT NULL, provedor TEXT NOT NULL, chave TEXT NOT NULL, modelo TEXT NOT NULL, ativo INTEGER DEFAULT 1, criado_em INTEGER NOT NULL, PRIMARY KEY (guild_id, provedor));
CREATE TABLE IF NOT EXISTS ia_config (guild_id TEXT PRIMARY KEY, provedor_padrao TEXT NOT NULL);
`);
db.exec(`
CREATE TABLE IF NOT EXISTS permissoes (cargo_id TEXT, perm TEXT, PRIMARY KEY (cargo_id, perm));
CREATE TABLE IF NOT EXISTS tickets (canal TEXT PRIMARY KEY, autor TEXT, tipo TEXT, assumido TEXT, aberto INTEGER, estado TEXT);
CREATE TABLE IF NOT EXISTS paineis_publicados (guild_id TEXT NOT NULL, tipo TEXT NOT NULL, canal_id TEXT NOT NULL, mensagem_id TEXT NOT NULL, atualizado_em INTEGER NOT NULL, PRIMARY KEY (guild_id, tipo));
CREATE TABLE IF NOT EXISTS avisos (id INTEGER PRIMARY KEY AUTOINCREMENT, usuario TEXT, moderador TEXT, motivo TEXT, data INTEGER);
`);
// Migração do banco antigo (mantém o ranking que você já tem)
// Completa colunas que faltem em bancos criados por versões anteriores
for (const [tabela, lista] of Object.entries({
    usuarios: ['wins INTEGER DEFAULT 0', 'loses INTEGER DEFAULT 0', 'streak INTEGER DEFAULT 0'],
    mediadores: ['ativo INTEGER DEFAULT 0', 'ultima INTEGER DEFAULT 0'],
    filas: ['titulo TEXT', 'modo TEXT', 'plataforma TEXT', 'valor INTEGER', 'regras TEXT', 'canal TEXT', 'mensagem TEXT'],
    partidas: ['p1 TEXT', 'p2 TEXT', 'mediador TEXT', 'modo TEXT', 'plataforma TEXT', 'regra TEXT', 'valor INTEGER', 'taxa INTEGER DEFAULT 0', 'c1 INTEGER DEFAULT 0', 'c2 INTEGER DEFAULT 0', 'estado TEXT', 'vencedor TEXT']
})) {
    const existentes = db.prepare(`PRAGMA table_info(${tabela})`).all().map(c => c.name);
    for (const def of lista) if (!existentes.includes(def.split(' ')[0])) db.exec(`ALTER TABLE ${tabela} ADD COLUMN ${def}`);
}
const colunas = db.prepare('PRAGMA table_info(usuarios)').all().map(c => c.name);
const colunasPartida = db.prepare('PRAGMA table_info(partidas)').all().map(c => c.name);
for (const [nome, def] of [['pix_liberado', 'INTEGER DEFAULT 0'], ['sala_id', 'TEXT'], ['sala_senha', 'TEXT']]) {
    if (!colunasPartida.includes(nome)) db.exec(`ALTER TABLE partidas ADD COLUMN ${nome} ${def}`);
}
for (const [nome, def] of [['moedas', 'INTEGER'], ['diario', 'INTEGER DEFAULT 0'], ['roleta', 'INTEGER DEFAULT 0']]) {
    if (!colunas.includes(nome)) db.exec(`ALTER TABLE usuarios ADD COLUMN ${nome} ${def}`);
}
const colunasPix = db.prepare('PRAGMA table_info(pix_adm)').all().map(c => c.name);
for (const [nome, def] of [['tipo', "TEXT DEFAULT 'cpf'"], ['chave', "TEXT DEFAULT ''"]]) {
    if (!colunasPix.includes(nome)) db.exec(`ALTER TABLE pix_adm ADD COLUMN ${nome} ${def}`);
}

// =====================================================================
// 3. CONFIGURAÇÕES EDITÁVEIS PELO /painel
// [chave, rótulo, tipo, padrão]
// =====================================================================
const GRUPOS = {
    identidade: { nome: '🪪 Identidade', campos: [
        ['nome_org', 'Nome da org', 'texto', 'DJ-CS'],
        ['rodape', 'Rodapé dos painéis', 'texto', 'DJ-CS'],
        ['status_texto', 'Status do bot', 'texto', 'DJ-CS'],
        ['imagem_logo', 'Logo (link https)', 'url', 'https://cdn.discordapp.com/attachments/1576343455913877736/1577204715148541992/file_0000000085b4820ea4564270935443ca.png?ex=6b0fb5db&is=6b0e645b&hm=3b663d39f88eabb1dcdbacff19f3810e31062fe93092180ab1ba57b68d8f9ab4&'],
        ['imagem_banner', 'Banner (link https)', 'url', 'https://cdn.discordapp.com/attachments/1576343455913877736/1577204725030330490/file_000000008bf8820eb1a6af2c61b10a45.png?ex=6b0fb5dd&is=6b0e645d&hm=176c6d529f9dadbf88e094fc94bbc3733487527c9f1b0080bff7ccb1b99394a3&']] },
    visual: { nome: '🎨 Cores e status', campos: [
        ['cor_principal', 'Cor principal (#RRGGBB)', 'cor', '#E50914'],
        ['cor_sucesso', 'Cor de sucesso', 'cor', '#FFFFFF'],
        ['cor_erro', 'Cor de erro', 'cor', '#B00020'],
        ['cor_destaque', 'Cor de destaque', 'cor', '#FFFFFF'],
        ['status_tipo', 'Tipo: jogando/assistindo/ouvindo/competindo', 'status', 'competindo']] },
    canais: { nome: '📁 Canais e cargos (IDs)', campos: [
        ['categoria_id', 'ID da categoria das arenas', 'id', process.env.ID_CATEGORIA_DESAFIO || ''],
        ['canal_logs_id', 'ID do canal de logs', 'id', ''],
        ['cargo_admin_id', 'ID do cargo de ADM', 'id', ''],
        ['cargo_mediador_id', 'ID do cargo de mediador', 'id', '']] },
    economia: { nome: '🪙 Economia', campos: [
        ['moeda_nome', 'Nome da moeda', 'texto', 'coins'],
        ['moeda_emoji', 'Emoji da moeda', 'texto', '🪙'],
        ['saldo_inicial', 'Saldo inicial', 'num', '100'],
        ['diario_valor', 'Valor do /diario', 'num', '50'],
        ['taxa', 'Taxa por jogador em cada arena', 'num', '0']] },
    premios: { nome: '⚔︎ Prêmios e tempos', campos: [
        ['bonus_vitoria', 'Bônus extra por vitória', 'num', '5'],
        ['roleta_custo', 'Custo do giro da roleta', 'num', '25'],
        ['roleta_espera', 'Espera entre giros (minutos)', 'num', '5'],
        ['apagar_segundos', 'Apagar arena após (segundos)', 'num', '30'],
        ['ranking_pagina', 'Jogadores por página (1 a 20)', 'num', '10']] },
    sistemas: { nome: '⚙️ Ligar/desligar (sim ou não)', campos: [
        ['filas_ativas', 'Filas', 'bool', 'sim'],
        ['loja_ativa', 'Lojinha', 'bool', 'sim'],
        ['roleta_ativa', 'Roleta', 'bool', 'sim'],
        ['resgate_ativo', 'Resgate de cargos', 'bool', 'sim'],
        ['diario_ativo', 'Recompensa diária', 'bool', 'sim']] },
    regras: { nome: '📜 Botões de regras (separe com ;)', campos: [
        ['regras_1v1', 'Regras 1v1 (até 4)', 'regras', '❄️ Gelo Infinito; 🧊 Gelo Normal'],
        ['regras_equipe', 'Regras de equipe (até 4)', 'regras', '🔫 Full UMP/XM8; 🎯 Somente Desert'],
        ['regras_misto', 'Regras do Misto (até 4)', 'regras', '🖱️ 1 Emu; 🖱️ 2 Emu; 🖱️ 3 Emu']] },
    textos_fila: { nome: '💬 Textos da fila', campos: [
        ['fila_titulo', 'Título ({org} {modo} {valor})', 'texto', '🦅 {org}'],
        ['fila_descricao', 'Descrição', 'longo', '🎮 **MODO:** {modo} {plataforma}\n💰 **ENTRADA:** {valor}'],
        ['fila_vazia', 'Texto de fila vazia', 'texto', 'Nenhum jogador na fila.'],
        ['btn_sair', 'Texto do botão sair', 'curto', 'Sair'],
        ['msg_manutencao', 'Mensagem de sistema desligado', 'texto', '🛑 Sistema em manutenção.']] },
    textos_arena: { nome: '⚔️ Textos da arena', campos: [
        ['arena_titulo', 'Título da arena', 'texto', '🦅 ARENA FORMADA!'],
        ['arena_mensagem', 'Instrução aos jogadores', 'longo', 'Os dois precisam clicar em **CONFIRMAR**.'],
        ['canal_aguardando', 'Nome do canal: aguardando', 'curto', '⏳-aguardando-{valor}'],
        ['canal_andamento', 'Nome do canal: em jogo', 'curto', '⚔️-em-jogo-{valor}'],
        ['canal_fim', 'Nome do canal: finalizada', 'curto', '✅-finalizada']] },
    textos_loja: { nome: '🛒 Textos de loja e resgate', campos: [
        ['loja_titulo', 'Título da loja', 'texto', '🛒 Lojinha'],
        ['loja_descricao', 'Descrição da loja', 'longo', 'Troque suas moedas por cargos exclusivos.'],
        ['roleta_titulo', 'Título da roleta', 'texto', '🎰 Roleta'],
        ['resgate_titulo', 'Título do resgate', 'texto', '🎁 Central de Mérito'],
        ['resgate_descricao', 'Descrição do resgate', 'longo', 'Resgate cargos pela sua sequência de vitórias.']] },
    textos_staff: { nome: '🛡️ Textos dos mediadores', campos: [
        ['mediador_titulo', 'Título do painel', 'texto', '🛡️ Rodízio de Mediadores'],
        ['mediador_descricao', 'Descrição', 'longo', '> Entre para receber arenas e saia quando for pausar.'],
        ['btn_confirmar', 'Texto do botão confirmar', 'curto', 'CONFIRMAR'],
        ['btn_cancelar', 'Texto do botão cancelar', 'curto', 'CANCELAR'],
        ['btn_vitoria', 'Texto do botão vitória', 'curto', 'VITÓRIA']] },
    central: { nome: '🏠 Central dos jogadores', campos: [
        ['central_titulo', 'Título ({org})', 'texto', '🏠 Central {org}'],
        ['central_descricao', 'Descrição', 'longo', '> Bem-vindo à **{org}**!\n> Use os botões abaixo para acessar tudo.'],
        ['imagem_central', 'Banner da central (https)', 'url', ''],
        ['imagem_fila', 'Banner das filas (https)', 'url', ''],
        ['imagem_loja', 'Banner da loja e roleta (https)', 'url', '']] },
    botoes_central: { nome: '🔘 Botões da central (emoji texto)', campos: [
        ['btn_perfil', 'Perfil', 'curto', '👤 Perfil'],
        ['btn_ranking', 'Ranking', 'curto', '⚔︎ Ranking'],
        ['btn_diario', 'Diário', 'curto', '🎁 Diário'],
        ['btn_loja', 'Loja', 'curto', '🛒 Lojinha'],
        ['btn_roleta', 'Roleta', 'curto', '🎰 Roleta']] },
    botoes_extra: { nome: '🔘 Outros botões (emoji texto)', campos: [
        ['btn_resgate', 'Resgate', 'curto', '🏅 Resgatar'],
        ['btn_girar', 'Girar roleta', 'curto', '🎰 GIRAR'],
        ['btn_med_entrar', 'Mediador: entrar', 'curto', '✅ ENTRAR'],
        ['btn_med_sair', 'Mediador: sair', 'curto', '💤 SAIR'],
        ['btn_sala', 'Postar sala', 'curto', '📍 POSTAR SALA']] },
    textos_perfil: { nome: '👤 Perfil e ranking', campos: [
        ['perfil_titulo', 'Título do perfil ({nome})', 'texto', '👤 Perfil de {nome}'],
        ['ranking_titulo', 'Título do ranking ({tipo})', 'texto', '⚔︎ Ranking • {tipo}'],
        ['ranking_vazio', 'Ranking vazio', 'texto', 'Ninguém por aqui ainda.'],
        ['diario_mensagem', 'Diário recebido ({premio})', 'texto', '🎁 Você recebeu **{premio}**!'],
        ['compra_mensagem', 'Compra feita ({item})', 'texto', '✨ Compra feita: **{item}**!']] },
    textos_resultado: { nome: '🏁 Resultado e sala', campos: [
        ['resultado_titulo', 'Título do resultado', 'texto', '🏁 Arena finalizada'],
        ['resultado_mensagem', 'Texto ({vencedor} {premio})', 'longo', '👑 Vencedor: {vencedor}\n💰 Prêmio: **{premio}**'],
        ['sala_titulo', 'Título dos dados da sala', 'texto', '📍 Sala criada'],
        ['cancelada_mensagem', 'Arena cancelada', 'texto', '❌ **Arena cancelada.** Moedas devolvidas.'],
        ['gestao_titulo', 'Título da gestão da arena', 'texto', '🛠️ Gestão da arena']] },
    extras_arena: { nome: '🔎 Perfil na arena e Copiar ID', campos: [
        ['perfil_arena_ativo', 'Comando de perfil ligado (sim ou não)', 'bool', 'sim'],
        ['cmd_perfil', 'Comando de perfil na arena', 'curto', '.p'],
        ['perfil_dica', 'Dica na arena ({comando})', 'texto', 'Use `{comando} @adversário` para ver o perfil dele.'],
        ['perfil_antes', 'Aviso antes da confirmação', 'texto', '⏳ O perfil é liberado depois que os dois confirmarem.'],
        ['btn_copiar', 'Botão Copiar ID (emoji texto)', 'curto', '📋 Copiar ID']] },
    pix: { nome: '💸 PIX', campos: [
        ['pix_ativo', 'Transferências ligadas (sim ou não)', 'bool', 'sim'],
        ['pix_nome', 'Nome da transferência', 'curto', 'PIX'],
        ['pix_limite', 'Limite em 24h (máximo 100)', 'num', '100'],
        ['btn_pix', 'Botão de transferir (emoji texto)', 'curto', '💸 PIX'],
        ['btn_pix_liberar', 'Botão do ADM (emoji texto)', 'curto', '🔓 Liberar PIX do ADM']] },
    pix_registro: { nome: '🏷️ Painel de PIX dos ADMs', campos: [
        ['pix_reg_titulo', 'Título do painel', 'texto', '🏷️ PIX dos ADMs'],
        ['pix_reg_descricao', 'Descrição', 'longo', '> Registre o nome que aparece nas suas arenas.'],
        ['btn_pix_registrar', 'Botão registrar (emoji texto)', 'curto', '📝 Registrar meu PIX'],
        ['btn_pix_remover', 'Botão remover (emoji texto)', 'curto', '🗑️ Remover meu PIX']] },
    verificacao: { nome: '✅ Verificação', secao: 'verificacao', campos: [
        ['verif_titulo', 'Título', 'texto', '✅ Verificação'],
        ['verif_descricao', 'Descrição', 'longo', 'Bem-vindo(a) ao **DJ-CS**!\nLeia as regras do servidor antes de continuar.\nClique em **Verificar** para confirmar sua entrada.\nConclua a etapa solicitada pelo bot.\nApós a confirmação, seu cargo será liberado.\nSe tiver problemas, abra um ticket com a equipe.'],
        ['verif_botao', 'Botão (emoji texto)', 'curto', '✅ Verificar'],
        ['verif_captcha', 'Pedir código? (sim ou não)', 'bool', 'sim'],
        ['verif_idade_min', 'Idade mínima da conta (dias)', 'num', '0']] },
    ticket: { nome: '✧ Tickets', secao: 'tickets', campos: [
        ['ticket_titulo', 'Título', 'texto', '✧ Atendimento'],
        ['ticket_descricao', 'Descrição', 'longo', 'Precisa de ajuda? Abra um atendimento.\nEscolha abaixo o assunto correto.\nExplique sua situação com clareza.\nEnvie prints ou informações úteis, se necessário.\nA equipe responderá assim que possível.\nNão abra vários tickets para o mesmo assunto.'],
        ['ticket_categorias', 'Assuntos com ; (até 4)', 'regras', '🛠️ Suporte; 🪙 Moedas; 🚨 Denúncia'],
        ['ticket_abertura', 'Mensagem dentro do ticket', 'longo', 'Olá! Seu atendimento foi criado.\nDescreva o que aconteceu e informe os detalhes.\nAnexe imagens se ajudarem a explicar.\nAguarde a resposta de um membro da equipe.\nNão marque toda a equipe sem necessidade.\nUse **Fechar** quando o atendimento terminar.'],
        ['ticket_max', 'Tickets abertos por pessoa', 'num', '1']] },
    moderacao: { nome: '🔨 Moderação', secao: 'moderacao', campos: [
        ['mod_avisos_limite', 'Avisos para castigo (0 desliga)', 'num', '3'],
        ['mod_avisos_minutos', 'Minutos do castigo', 'num', '60']] },
    antiraid: { nome: '🚨 Anti-raid', secao: 'protecao', campos: [
        ['raid_entradas', 'Entradas que indicam raid', 'num', '8'],
        ['raid_segundos', 'Dentro de quantos segundos', 'num', '10'],
        ['raid_duracao', 'Duração do modo raid (minutos)', 'num', '10'],
        ['raid_acao', 'Ação: expulsar ou silenciar', 'acao', 'silenciar'],
        ['raid_idade_min', 'Idade mínima da conta em dias (0 = off)', 'num', '0']] },
    automod: { nome: '🧱 Filtro e spam', secao: 'protecao', campos: [
        ['spam_msgs', 'Mensagens para spam (0 desliga)', 'num', '6'],
        ['spam_segundos', 'Dentro de quantos segundos', 'num', '5'],
        ['spam_minutos', 'Minutos de silêncio', 'num', '5'],
        ['mencoes_max', 'Máximo de menções (0 desliga)', 'num', '6'],
        ['palavras_proibidas', 'Palavras proibidas separadas por ;', 'longo', '']] },
    antinuke: { nome: '☢️ Anti-nuke', secao: 'protecao', campos: [
        ['nuke_limite', 'Ações destrutivas para bloquear', 'num', '4'],
        ['nuke_segundos', 'Dentro de quantos segundos', 'num', '30']] },
    boasvindas: { nome: '👋 Entrada e saída', secao: 'boasvindas', campos: [
        ['bv_titulo', 'Título', 'texto', '👋 Olá!'],
        ['bv_mensagem', 'Entrada ({membro} {servidor} {total})', 'longo', 'Boas-vindas, {membro}, ao **{servidor}**!'],
        ['saida_mensagem', 'Saída ({nome} {total})', 'longo', '**{nome}** saiu. Agora somos {total}.']] }
};
const PADROES = Object.fromEntries(Object.values(GRUPOS).flatMap(g => g.campos.map(c => [c[0], c[3]])));

Object.assign(PADROES, {
    verif_ativa: 'sim', ticket_ativo: 'sim', mod_dm: 'sim', antiraid_ativo: 'sim', automod_ativo: 'sim',
    antiinvite_ativo: 'sim', antilink_ativo: 'não', antinuke_ativo: 'sim', antibot_ativo: 'não', boasvindas_ativa: 'não'
});

const cfg = chave => db.prepare('SELECT valor FROM ajustes WHERE chave = ?').get(chave)?.valor ?? PADROES[chave];
const num = chave => Number(cfg(chave)) || 0;
const ativo = chave => cfg(chave) === 'sim';
// Migra apenas os textos antigos padrão; personalizações próprias do servidor são preservadas.
for (const chave of ['nome_org', 'rodape', 'status_texto']) {
    db.prepare("UPDATE ajustes SET valor = 'DJ-CS' WHERE chave = ? AND UPPER(valor) IN ('JORYEL ORG','JORYEL')").run(chave);
}
for (const [chave, url] of [['imagem_logo', 'https://cdn.discordapp.com/attachments/1576343455913877736/1577204715148541992/file_0000000085b4820ea4564270935443ca.png?ex=6b0fb5db&is=6b0e645b&hm=3b663d39f88eabb1dcdbacff19f3810e31062fe93092180ab1ba57b68d8f9ab4&'], ['imagem_banner', 'https://cdn.discordapp.com/attachments/1576343455913877736/1577204725030330490/file_000000008bf8820eb1a6af2c61b10a45.png?ex=6b0fb5dd&is=6b0e645d&hm=176c6d529f9dadbf88e094fc94bbc3733487527c9f1b0080bff7ccb1b99394a3&']]) {
    db.prepare("INSERT INTO ajustes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = CASE WHEN ajustes.valor IS NULL OR ajustes.valor = '' THEN excluded.valor ELSE ajustes.valor END").run(chave, url);
}
// Aplica a identidade DJ-CS uma única vez na base existente, sem sobrescrever futuras edições do painel.
if (!cfg('djcs_brand_migrated')) {
    const identidadeInicial = {
        nome_org: 'DJ-CS', rodape: 'DJ-CS', status_texto: 'DJ-CS',
        imagem_logo: 'https://cdn.discordapp.com/attachments/1576343455913877736/1577204715148541992/file_0000000085b4820ea4564270935443ca.png?ex=6b0fb5db&is=6b0e645b&hm=3b663d39f88eabb1dcdbacff19f3810e31062fe93092180ab1ba57b68d8f9ab4&',
        imagem_banner: 'https://cdn.discordapp.com/attachments/1576343455913877736/1577204725030330490/file_000000008bf8820eb1a6af2c61b10a45.png?ex=6b0fb5dd&is=6b0e645d&hm=176c6d529f9dadbf88e094fc94bbc3733487527c9f1b0080bff7ccb1b99394a3&',
        verif_descricao: 'Bem-vindo(a) ao **DJ-CS**!\nLeia as regras do servidor antes de continuar.\nClique em **Verificar** para confirmar sua entrada.\nConclua a etapa solicitada pelo bot.\nApós a confirmação, seu cargo será liberado.\nSe tiver problemas, abra um ticket com a equipe.',
        ticket_descricao: 'Precisa de ajuda? Abra um atendimento.\nEscolha abaixo o assunto correto.\nExplique sua situação com clareza.\nEnvie prints ou informações úteis, se necessário.\nA equipe responderá assim que possível.\nNão abra vários tickets para o mesmo assunto.',
        ticket_abertura: 'Olá! Seu atendimento foi criado.\nDescreva o que aconteceu e informe os detalhes.\nAnexe imagens se ajudarem a explicar.\nAguarde a resposta de um membro da equipe.\nNão marque toda a equipe sem necessidade.\nUse **Fechar** quando o atendimento terminar.'
    };
    const salvarInicial = db.prepare('INSERT INTO ajustes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor');
    for (const [chave, valor] of Object.entries(identidadeInicial)) salvarInicial.run(chave, valor);
    salvarInicial.run('djcs_brand_migrated', '1');
}

// Dados iniciais (só na primeira execução)
if (!cfg('semeado')) {
    const premio = db.prepare('INSERT INTO premios (nome, peso, moedas) VALUES (?, ?, ?)');
    [['Nada desta vez', 40, 0], ['10 moedas', 30, 10], ['25 moedas', 18, 25], ['50 moedas', 9, 50], ['JACKPOT', 3, 150]].forEach(p => premio.run(...p));
    const rank = db.prepare('INSERT OR IGNORE INTO ranks (vitorias, nome, cargo_id) VALUES (?, ?, ?)');
    [[5, '✨ Aquecendo'], [10, '🔥 Em Chamas'], [20, '⚡ Imparável'], [50, '😈 Fenômeno'], [100, '💎 Deus da Fila']]
        .forEach(([v, n]) => { if (process.env[`RANK_${v}`]) rank.run(v, n, process.env[`RANK_${v}`]); });
    db.prepare("INSERT INTO ajustes (chave, valor) VALUES ('semeado', '1')").run();
}

// =====================================================================
// 4. FUNÇÕES AUXILIARES
// =====================================================================
// MessageContent precisa estar ligado no portal do Discord (usado pelo comando .p)
// GuildMembers também precisa estar ligado no portal (Server Members Intent)
const bot = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildModeration, GatewayIntentBits.GuildVoiceStates], partials: [Partials.GuildMember] });
const founderFeatures = installFounderFeatures(db, bot);
const jogadoresNaFila = new Map(); // filaId -> [{ id, regra }]
const criando = new Set();         // jogadores com arena sendo criada
const exclusoes = new Map();       // canalId -> timer

const preencher = (texto, vars = {}) => String(texto).replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
const moeda = v => `${cfg('moeda_emoji')} ${v} ${cfg('moeda_nome')}`;
const privado = (i, content, extra = {}) => {
    const dados = { content, flags: MessageFlags.Ephemeral, ...extra };
    return i.deferred || i.replied ? i.followUp(dados) : i.reply(dados);
};
// Identidade visual global Founder: todos os embeds seguem o mesmo padrão.
const ORNAMENTO = '✧━━━━━━━━━━━━━━━━━━━━━━✧';
const tituloVisual = texto => {
    const t = String(texto || 'PAINEL');
    // Mantém emojis existentes e acrescenta o símbolo principal sem duplicar prefixos.
    return (/^(⚔︎|⚔️|✧|♛|༒|💎|⛧|𖤐|🎮)・/.test(t) ? t : `⚔︎・${t}`).slice(0, 256);
};
function painel(titulo, descricao, cor = 'cor_principal') {
    const e = new EmbedBuilder().setColor(cfg(cor)).setTitle(tituloVisual(titulo)).setTimestamp();
    const logo = cfg('imagem_logo') || null;
    const organizacao = founder(cfg('nome_org') || 'FOUNDER');
    e.setAuthor({ name: `♛・${organizacao}`.slice(0, 256), iconURL: logo ?? undefined });
    if (descricao) e.setDescription(`${ORNAMENTO}\n${String(descricao).slice(0, 3900)}\n${ORNAMENTO}`);
    const rodape = cfg('rodape') || '・𝐅𝐎𝐔𝐍𝐃𝐄𝐑';
    e.setFooter({ text: `✧・${rodape}`.slice(0, 2048), iconURL: logo ?? undefined });
    if (logo) e.setThumbnail(logo);
    return e;
}
function comBanner(e, chave) {
    const url = (chave && cfg(chave)) || cfg('imagem_banner');
    if (url) e.setImage(url);
    return e;
}
function emojiDoBotao(id, texto) {
    const t = `${id} ${texto}`.toLowerCase();
    const regras = [
        [/pix|pagar|pagamento|chave/, '💠'], [/arena|partida|jogar|fila|entrar/, '⚔️'],
        [/mediador|equipe|staff/, '♛'], [/loja|comprar|produto|estoque/, '💎'],
        [/perfil|jogador|usuario|membro/, '✧'], [/ranking|rank|vitoria/, '🏆'],
        [/ticket|suporte|ajuda/, '🎧'], [/config|editar|alterar|painel/, '⚙️'],
        [/excluir|apagar|remover|cancelar/, '🗑️'], [/confirmar|liberar|aprovar|salvar/, '✅'],
        [/voltar|fechar|sair/, '↩️'], [/copiar|id|senha/, '📋'], [/roleta|girar|premio/, '🎯']
    ];
    return regras.find(([re]) => re.test(t))?.[1] || '✧';
}
function emojiSeguro(valor) {
    if (!valor) return null;
    const e = String(valor).trim().replace(/\uFE0E/g, '');
    // Emojis customizados precisam ter o formato completo; emojis Unicode precisam
    // conter apenas caracteres de emoji (evita enviar "⚔︎・" como nome de emoji).
    if (/^<a?:[A-Za-z0-9_]{2,32}:\d{17,20}>$/.test(e)) return e;
    if (/^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\uFE0F|\u200D|[0-9#*]\uFE0F?\u20E3)+$/u.test(e)) return e;
    return null;
}
function botao(id, texto, estilo = ButtonStyle.Secondary, emoji) {
    const b = new ButtonBuilder().setCustomId(id).setLabel(String(texto).slice(0, 80) || '-').setStyle(estilo);
    const seguro = emojiSeguro(emoji) || emojiSeguro(emojiDoBotao(id, texto));
    if (seguro) b.setEmoji(seguro);
    return b;
}
// Botão cujo emoji e texto vêm das configurações ("🎰 GIRAR")
function botaoCfg(id, chave, estilo) {
    const r = lerRegras(cfg(chave))[0] ?? { nome: '-' };
    return botao(id, r.nome, estilo, r.emoji);
}
const linha = (...itens) => new ActionRowBuilder().addComponents(...itens);
const campo = (name, value, inline = true) => ({ name, value: String(value).slice(0, 1024) || '—', inline });

function usuario(id) {
    db.prepare('INSERT OR IGNORE INTO usuarios (id) VALUES (?)').run(id);
    db.prepare('UPDATE usuarios SET moedas = ? WHERE id = ? AND moedas IS NULL').run(num('saldo_inicial'), id);
    return db.prepare('SELECT * FROM usuarios WHERE id = ?').get(id);
}
// Só debita se houver saldo. Retorna true/false.
function debitar(id, valor) {
    usuario(id);
    return db.prepare('UPDATE usuarios SET moedas = moedas - ? WHERE id = ? AND moedas >= ?').run(valor, id, valor).changes === 1;
}
const creditar = (id, valor) => { usuario(id); db.prepare('UPDATE usuarios SET moedas = moedas + ? WHERE id = ?').run(valor, id); };

const ehDono = i => !!ENV.donoId && i.user.id === ENV.donoId;
// No modo central, ações de fundador só podem ser executadas pelo dono global
// dentro do servidor principal explicitamente configurado na Railway.
// O DONO_ID é a identidade do proprietário global do DJ-CS.
// Ele pode administrar o servidor principal configurado em GUILD_ID mesmo
// que o Discord mostre outro usuário como proprietário formal da guilda.
const ehDonoPrincipal = i => !ENV.centralMode
    ? ehDono(i)
    : !!(ENV.guildId && i.guild?.id === ENV.guildId && ehDono(i));
const temCargo = (i, chave) => !!cfg(chave) && !!i.member?.roles?.cache?.has(cfg(chave));
const ehAdmin = i => ehDono(i) || i.user.id === i.guild?.ownerId || !!i.memberPermissions?.has(PermissionFlagsBits.Administrator) || temCargo(i, 'cargo_admin_id');
const ehMediador = i => ehAdmin(i) || pode(i, 'mediador') || !!db.prepare('SELECT 1 FROM mediadores WHERE id = ?').get(i.user.id) || !!db.prepare('SELECT 1 FROM f2_mediadores WHERE guild_id = ? AND user_id = ?').get(i.guild?.id, i.user.id);

async function log(guild, texto, embed) {
    const id = cfg('canal_logs_id');
    if (!id) return;
    const canal = await guild.channels.fetch(id).catch(() => null);
    await canal?.send({ content: texto, embeds: embed ? [embed] : [], allowedMentions: { parse: [] } }).catch(() => {});
}

function lerRegras(texto) {
    return String(texto).split(';').map(s => s.trim()).filter(Boolean).slice(0, 4).map(item => {
        const [primeiro, ...resto] = item.split(' ');
        const ehEmoji = /^(<a?:\w+:\d+>|\p{Extended_Pictographic}[\p{Extended_Pictographic}‍️]*)$/u.test(primeiro);
        return ehEmoji && resto.length ? { emoji: primeiro, nome: resto.join(' ') } : { nome: item };
    });
}

function validar(tipo, v) {
    if (tipo === 'num') return /^\d{1,9}$/.test(v);
    if (tipo === 'cor') return /^#[0-9a-f]{6}$/i.test(v);
    if (tipo === 'url') return /^https?:\/\/\S+\.\S+$/.test(v) && URL.canParse(v);
    if (tipo === 'id') return /^\d{17,20}$/.test(v);
    if (tipo === 'bool') return ['sim', 'não'].includes(v);
    if (tipo === 'status') return ['jogando', 'assistindo', 'ouvindo', 'competindo'].includes(v);
    if (tipo === 'regras') return lerRegras(v).length > 0;
    if (tipo === 'acao') return ['expulsar', 'silenciar'].includes(v);
    return true;
}

function atualizarStatus() {
    const tipos = { jogando: ActivityType.Playing, assistindo: ActivityType.Watching, ouvindo: ActivityType.Listening, competindo: ActivityType.Competing };
    bot.user?.setActivity(cfg('status_texto') || cfg('nome_org'), { type: tipos[cfg('status_tipo')] });
}

// =====================================================================
// 5. COMANDOS SLASH
// =====================================================================
const cmd = (nome, desc) => new SlashCommandBuilder().setName(nome).setDescription(desc).setDMPermission(false);

const comandos = [
    cmd('perfil', '👤 Estatísticas e saldo').addUserOption(o => o.setName('jogador').setDescription('Outro jogador')),
    cmd('ranking', '⚔︎ Ranking do servidor'),
    cmd('diario', '🎁 Pegue suas moedas diárias'),
    cmd('loja', '🛒 Abrir a lojinha'),
    cmd('roleta', '🎰 Girar a roleta'),
    cmd('resgatar', '🏅 Resgatar cargos por sequência de vitórias'),
    cmd('pix', '💸 Transferir moedas do jogo')
        .addUserOption(o => o.setName('jogador').setDescription('Quem recebe'))
        .addIntegerOption(o => o.setName('valor').setDescription('Quantidade de moedas').setMinValue(1).setMaxValue(9999999)),
    cmd('painel', '⚙️ [ADM] Painel completo de controle do bot'),
    cmd('servidores', '✧ [DONO] Histórico e controle dos servidores do bot'),
    cmd('enviar', '📢 [ADM] Enviar uma mensagem personalizada para um canal')
      .addChannelOption(o => o.setName('canal').setDescription('Canal de destino').addChannelTypes(ChannelType.GuildText).setRequired(true))
      .addStringOption(o => o.setName('mensagem').setDescription('Texto que o bot vai publicar').setRequired(true).setMaxLength(2000)),
    cmd('key_gerar', '🔑 [DONO] Gerar uma licença vinculada a um dono e servidor')
      .addUserOption(o => o.setName('dono').setDescription('Dono do servidor autorizado').setRequired(true))
      .addStringOption(o => o.setName('servidor_id').setDescription('ID exato do servidor autorizado').setRequired(true).setMinLength(17).setMaxLength(20))
      .addIntegerOption(o => o.setName('dias').setDescription('Validade da licença em dias').setRequired(true).setMinValue(1).setMaxValue(3650)),
    cmd('ativar_key', '🔐 Ativar a licença deste servidor')
      .addStringOption(o => o.setName('key').setDescription('Informe sua KEY de ativação').setRequired(true).setMinLength(1).setMaxLength(100)),
    cmd('minha_key', '⏳ Consultar a validade da licença deste servidor'),
    cmd('renovar_key', '♻️ [CENTRAL] Renovar a licença do seu bot').addStringOption(o => o.setName('key').setDescription('KEY de renovação').setRequired(true).setMinLength(1).setMaxLength(100)),
    cmd('ia', '🤖 Conversar com a inteligência artificial do DJ-CS')
      .addStringOption(o => o.setName('pergunta').setDescription('O que você quer perguntar para a IA?').setRequired(true).setMaxLength(1500)),
    cmd('ia_limpar', '🧹 Limpar seu histórico privado de conversa com a IA'),
    cmd('ia_status', '📡 Verificar se a IA está configurada e disponível'),
    cmd('ia_api_adicionar', '🔐 [ADM] Cadastrar uma API de IA neste servidor')
      .addStringOption(o => o.setName('provedor').setDescription('Provedor da IA').setRequired(true).addChoices(
        { name: 'Groq', value: 'groq' }, { name: 'OpenRouter', value: 'openrouter' },
        { name: 'Together AI', value: 'together' }, { name: 'Cerebras', value: 'cerebras' },
        { name: 'Google Gemini', value: 'gemini' }, { name: 'Mistral AI', value: 'mistral' }))
      .addStringOption(o => o.setName('chave').setDescription('Chave privada da API (não será exibida)').setRequired(true).setMinLength(10).setMaxLength(300))
      .addStringOption(o => o.setName('modelo').setDescription('ID do modelo habilitado na sua conta').setRequired(true).setMaxLength(120)),
    cmd('ia_api_remover', '🗑️ [ADM] Remover uma API deste servidor')
      .addStringOption(o => o.setName('provedor').setDescription('Provedor a remover').setRequired(true).addChoices(
        { name: 'Groq', value: 'groq' }, { name: 'OpenRouter', value: 'openrouter' },
        { name: 'Together AI', value: 'together' }, { name: 'Cerebras', value: 'cerebras' },
        { name: 'Google Gemini', value: 'gemini' }, { name: 'Mistral AI', value: 'mistral' })),
    cmd('ia_api_lista', '📋 [ADM] Listar as APIs configuradas neste servidor'),
    cmd('ia_api_padrao', '⭐ [ADM] Escolher a API principal deste servidor')
      .addStringOption(o => o.setName('provedor').setDescription('Provedor principal').setRequired(true).addChoices(
        { name: 'Groq', value: 'groq' }, { name: 'OpenRouter', value: 'openrouter' },
        { name: 'Together AI', value: 'together' }, { name: 'Cerebras', value: 'cerebras' },
        { name: 'Google Gemini', value: 'gemini' }, { name: 'Mistral AI', value: 'mistral' }))
];

// =====================================================================
// 6. PERFIL, RANKING E DIÁRIO
// =====================================================================
function embedPerfil(alvo) {
    const u = usuario(alvo.id);
    const pos = db.prepare('SELECT COUNT(*) + 1 AS p FROM usuarios WHERE wins > ?').get(u.wins).p;
    const total = u.wins + u.loses;
    const nome = alvo.displayName ?? alvo.username;
    const e = painel(preencher(cfg('perfil_titulo'), { nome }), `<@${alvo.id}>`).addFields(
        campo('💰 Saldo', moeda(u.moedas)), campo('🏅 Posição', `\`${pos}º\``), campo('🔥 Sequência', `\`${u.streak}\``),
        campo('⚔︎ Vitórias', `\`${u.wins}\``), campo('💀 Derrotas', `\`${u.loses}\``),
        campo('📊 Aproveitamento', `\`${total ? Math.round(u.wins * 100 / total) : 0}%\``));
    return e.setThumbnail(alvo.displayAvatarURL());
}
const perfil = async (i, alvo = i.user) => privado(i, undefined, { embeds: [embedPerfil(alvo)] });

const COLUNAS = { wins: '⚔︎ Vitórias', streak: '🔥 Sequência', moedas: '💰 Saldo', loses: '💀 Derrotas' };
function ranking(coluna = 'wins', pagina = 0) {
    if (!COLUNAS[coluna]) coluna = 'wins';
    const limite = Math.min(Math.max(num('ranking_pagina'), 1), 20);
    const rows = db.prepare(`SELECT id, COALESCE(${coluna}, 0) AS v FROM usuarios ORDER BY v DESC, id LIMIT ? OFFSET ?`).all(limite + 1, pagina * limite);
    const lista = rows.slice(0, limite).map((r, n) => {
        const pos = pagina * limite + n;
        return `${['⚔︎・', '✧・', '✦・'][pos] ?? `\`${pos + 1}º\``} <@${r.id}> — **${r.v}**`;
    }).join('\n') || `*${cfg('ranking_vazio')}*`;
    const e = painel(preencher(cfg('ranking_titulo'), { tipo: COLUNAS[coluna] }), lista).setFooter({ text: `${cfg('rodape')} • Página ${pagina + 1}` });
    return {
        embeds: [e],
        components: [
            linha(...Object.entries(COLUNAS).map(([k, n]) => botao(`rk:${k}:0:aba`, n, k === coluna ? ButtonStyle.Success : ButtonStyle.Secondary))),
            linha(botao(`rk:${coluna}:${pagina - 1}:ant`, '⬅️', ButtonStyle.Primary).setDisabled(pagina === 0),
                botao(`rk:${coluna}:${pagina + 1}:prox`, '➡️', ButtonStyle.Primary).setDisabled(rows.length <= limite))
        ]
    };
}

function diario(i) {
    if (!ativo('diario_ativo')) return privado(i, cfg('msg_manutencao'));
    const u = usuario(i.user.id), agora = Date.now(), proximo = (u.diario || 0) + 86400000;
    if (agora < proximo) return privado(i, `⏳ Volte <t:${Math.ceil(proximo / 1000)}:R>.`);
    db.prepare('UPDATE usuarios SET moedas = moedas + ?, diario = ? WHERE id = ?').run(num('diario_valor'), agora, i.user.id);
    return privado(i, preencher(cfg('diario_mensagem'), { premio: moeda(num('diario_valor')) }));
}

// =====================================================================
// 7. LOJINHA, ROLETA E RESGATE
// =====================================================================
async function darCargo(i, cargoId) {
    const membro = await i.guild.members.fetch({ user: i.user.id, force: true });
    if (membro.roles.cache.has(cargoId)) return 'ja_tem';
    return membro.roles.add(cargoId).then(() => 'ok').catch(() => 'erro');
}
const ERRO_CARGO = '❌ Não consegui entregar o cargo. O cargo do bot precisa estar **acima** dele e o bot precisa de **Gerenciar Cargos**.';

function abrirLoja(i) {
    if (!ativo('loja_ativa')) return privado(i, cfg('msg_manutencao'));
    const itens = db.prepare('SELECT * FROM loja WHERE estoque != 0 ORDER BY preco LIMIT 25').all();
    const lista = itens.map(x => `${x.emoji || '▫️'} **${x.nome}** — ${moeda(x.preco)}\n> <@&${x.cargo_id}>${x.estoque > 0 ? ` • restam ${x.estoque}` : ''}`).join('\n\n');
    const e = comBanner(painel(cfg('loja_titulo'), `${cfg('loja_descricao')}\n\n${lista || '*A loja está vazia.*'}\n\n💰 Seu saldo: **${moeda(usuario(i.user.id).moedas)}**`), 'imagem_loja');
    const menu = itens.length ? [linha(new StringSelectMenuBuilder().setCustomId('loja').setPlaceholder('Escolha um item')
        .addOptions(itens.map(x => ({ label: x.nome, value: String(x.id), description: (x.descricao || `${x.preco} ${cfg('moeda_nome')}`).slice(0, 100) }))))] : [];
    return privado(i, undefined, { embeds: [e], components: menu });
}

async function comprar(i) {
    if (!ativo('loja_ativa')) return privado(i, cfg('msg_manutencao'));
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const item = db.prepare('SELECT * FROM loja WHERE id = ?').get(i.values[0]);
    if (!item) return i.editReply('❌ Item indisponível.');
    const membro = await i.guild.members.fetch({ user: i.user.id, force: true });
    if (membro.roles.cache.has(item.cargo_id)) return i.editReply('✅ Você já tem esse cargo.');

    const falha = db.transaction(() => {
        const atual = db.prepare('SELECT * FROM loja WHERE id = ?').get(item.id);
        if (!atual || atual.estoque === 0) return '❌ Item esgotado.';
        if (!debitar(i.user.id, atual.preco)) return '❌ Saldo insuficiente.';
        if (atual.estoque > 0) db.prepare('UPDATE loja SET estoque = estoque - 1 WHERE id = ?').run(item.id);
    })();
    if (falha) return i.editReply(falha);

    const r = await darCargo(i, item.cargo_id).catch(() => 'erro');
    if (r !== 'ok') { // devolve moedas e estoque
        creditar(i.user.id, item.preco);
        db.prepare('UPDATE loja SET estoque = estoque + 1 WHERE id = ? AND estoque >= 0').run(item.id);
        return i.editReply(r === 'ja_tem' ? '✅ Você já tem esse cargo. Moedas devolvidas.' : ERRO_CARGO);
    }
    log(i.guild, `🛒 <@${i.user.id}> comprou **${item.nome}** por ${item.preco}.`);
    return i.editReply(preencher(cfg('compra_mensagem'), { item: item.nome }));
}

function painelRoleta(i) {
    if (!ativo('roleta_ativa')) return privado(i, cfg('msg_manutencao'));
    const premios = db.prepare('SELECT * FROM premios ORDER BY peso DESC').all();
    const soma = premios.reduce((s, p) => s + p.peso, 0);
    const chances = premios.map(p => `${p.emoji || '▫️'} ${p.nome} — \`${(p.peso * 100 / soma).toFixed(1)}%\``).join('\n') || '*Sem prêmios cadastrados.*';
    const e = comBanner(painel(cfg('roleta_titulo'),
        `Custo: **${moeda(num('roleta_custo'))}**\nSeu saldo: **${moeda(usuario(i.user.id).moedas)}**\n\n**Chances:**\n${chances}`, 'cor_destaque'), 'imagem_loja');
    return privado(i, undefined, { embeds: [e], components: [linha(botaoCfg('girar', 'btn_girar', ButtonStyle.Success))] });
}

async function girar(i) {
    if (!ativo('roleta_ativa')) return privado(i, cfg('msg_manutencao'));
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const premios = db.prepare('SELECT * FROM premios').all();
    if (!premios.length) return i.editReply('❌ A roleta não tem prêmios.');
    const resultado = db.transaction(() => {
        const u = usuario(i.user.id), libera = (u.roleta || 0) + num('roleta_espera') * 60000;
        if (Date.now() < libera) return { erro: `⏳ Próximo giro <t:${Math.ceil(libera / 1000)}:R>.` };
        if (!debitar(i.user.id, num('roleta_custo'))) return { erro: '❌ Saldo insuficiente.' };
        let sorte = Math.random() * premios.reduce((s, p) => s + p.peso, 0);
        const premio = premios.find(p => (sorte -= p.peso) < 0) ?? premios.at(-1);
        creditar(i.user.id, premio.moedas);
        db.prepare('UPDATE usuarios SET roleta = ? WHERE id = ?').run(Date.now(), i.user.id);
        return { premio };
    })();
    if (resultado.erro) return i.editReply(resultado.erro);
    const { premio } = resultado;
    let extra = premio.moedas ? `\n+ ${moeda(premio.moedas)}` : '';
    if (premio.cargo_id) {
        const r = await darCargo(i, premio.cargo_id).catch(() => 'erro');
        extra += r === 'ok' ? `\nCargo <@&${premio.cargo_id}> entregue!` : r === 'ja_tem' ? '\nVocê já tinha esse cargo.' : `\n${ERRO_CARGO}`;
    }
    log(i.guild, `🎰 <@${i.user.id}> girou a roleta: **${premio.nome}**.`);
    return i.editReply(`🎰 Resultado: **${premio.nome}**${extra}`);
}

function abrirResgate(i) {
    if (!ativo('resgate_ativo') && !ehDono(i)) return privado(i, cfg('msg_manutencao'));
    const ranks = db.prepare('SELECT * FROM ranks ORDER BY vitorias LIMIT 25').all();
    if (!ranks.length) return privado(i, '❌ Nenhum cargo configurado. Um ADM precisa cadastrar em `/painel`.');
    const e = comBanner(painel(cfg('resgate_titulo'),
        `${cfg('resgate_descricao')}\n\n${ranks.map(r => `${r.emoji || '▫️'} <@&${r.cargo_id}> — **${r.vitorias}** vitórias seguidas`).join('\n')}`));
    return privado(i, undefined, { embeds: [e], components: [linha(new StringSelectMenuBuilder().setCustomId('resgate').setPlaceholder('Escolha o cargo')
        .addOptions(ranks.map(r => ({ label: r.nome, value: String(r.vitorias), description: `Requisito: ${r.vitorias} vitórias seguidas` }))))] });
}

async function resgatar(i) {
    if (!ativo('resgate_ativo') && !ehDono(i)) return privado(i, cfg('msg_manutencao'));
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const rank = db.prepare('SELECT * FROM ranks WHERE vitorias = ?').get(i.values[0]);
    if (!rank) return i.editReply('❌ Cargo não encontrado.');
    const { streak } = usuario(i.user.id);
    if (streak < rank.vitorias) return i.editReply(`❌ Sua sequência é \`${streak}\`. Precisa de \`${rank.vitorias}\`.`);
    const r = await darCargo(i, rank.cargo_id).catch(() => 'erro');
    return i.editReply(r === 'ok' ? `✨ Conquista liberada: **${rank.nome}**!` : r === 'ja_tem' ? '✅ Você já tem esse cargo.' : ERRO_CARGO);
}

// =====================================================================
// 7B. "PIX" FICTÍCIO: transferência de moedas do jogo (sem valor real)
// =====================================================================
const rascunhos = new Map(); // quem envia -> { para, valor }
const limitePix = () => Math.min(num('pix_limite'), 100); // nunca passa de 100 moedas em 24h
const enviadoHoje = id => db.prepare('SELECT COALESCE(SUM(valor), 0) AS t FROM transferencias WHERE de = ? AND data > ?').get(id, Date.now() - 86400000).t;

function telaPix(id, aviso) {
    const r = rascunhos.get(id) ?? {};
    const e = painel(`💸 ${cfg('pix_nome')}`,
        `${aviso ? `${aviso}\n\n` : ''}Transferência de moedas do jogo.`, 'cor_destaque').addFields(
        campo('📤 De', `<@${id}>`), campo('📥 Para', r.para ? `<@${r.para}>` : '*não escolhido*'), campo('💰 Valor', r.valor ? moeda(r.valor) : '*não definido*'),
        campo('👛 Seu saldo', moeda(usuario(id).moedas)), campo('📊 Limite restante (24h)', moeda(Math.max(limitePix() - enviadoHoje(id), 0))));
    return {
        content: '', embeds: [e], components: [
            linha(new UserSelectMenuBuilder().setCustomId('x:para').setPlaceholder('Quem vai receber?')),
            linha(botao('x:valor', 'Definir valor', ButtonStyle.Primary, '✏️'),
                botao('x:confirmar', 'Confirmar', ButtonStyle.Success, '✅').setDisabled(!r.para || !r.valor))
        ]
    };
}

const transferir = db.transaction((de, para, valor) => {
    // Para o ADM da própria arena, só depois da liberação
    const travado = db.prepare("SELECT 1 FROM partidas WHERE mediador = ? AND (p1 = ? OR p2 = ?) AND estado IN ('aguardando', 'andamento') AND pix_liberado = 0").get(para, de, de);
    if (travado) return '🔒 O administrador ainda não liberou o PIX desta arena.';
    if (enviadoHoje(de) + valor > limitePix()) return `❌ Passa do limite de ${limitePix()} moedas em 24h.`;
    if (!debitar(de, valor)) return '❌ Saldo insuficiente.';
    creditar(para, valor);
    db.prepare('INSERT INTO transferencias (de, para, valor, data) VALUES (?, ?, ?, ?)').run(de, para, valor, Date.now());
});

async function comandoPix(i) {
    if (!ativo('pix_ativo')) return privado(i, cfg('msg_manutencao'));
    const alvo = i.options.getUser('jogador'), valor = i.options.getInteger('valor');
    if (alvo && (alvo.bot || alvo.id === i.user.id)) return privado(i, '❌ Escolha outro jogador.');
    const r = { ...rascunhos.get(i.user.id) };
    if (alvo) r.para = alvo.id;
    if (valor) r.valor = valor;
    rascunhos.set(i.user.id, r);
    return privado(i, undefined, telaPix(i.user.id));
}

async function acaoPix(i, acao) {
    if (!ativo('pix_ativo')) return privado(i, cfg('msg_manutencao'));
    const id = i.user.id;
    // Dentro do painel privado a tela é atualizada; a partir de um painel público abre uma cópia privada
    const mostrar = aviso => i.message?.flags.has(MessageFlags.Ephemeral) ? i.update(telaPix(id, aviso)) : privado(i, undefined, telaPix(id, aviso));
    const r = { ...rascunhos.get(id) };

    if (acao === 'abrir') return mostrar();
    if (acao === 'para') {
        const para = i.values[0];
        if (para === id || i.users?.get(para)?.bot) return mostrar('❌ Escolha outro jogador.');
        rascunhos.set(id, { ...r, para });
        return mostrar();
    }
    if (acao === 'valor') return i.showModal(modal('x:salvarvalor', 'Valor da transferência', [['valor', 'Quantidade de moedas', { valor: r.valor, max: 7 }]]));
    if (acao === 'salvarvalor') {
        const v = i.fields.getTextInputValue('valor').trim();
        if (!/^[1-9]\d{0,6}$/.test(v)) return mostrar('❌ Digite um número inteiro maior que zero.');
        rascunhos.set(id, { ...r, valor: Number(v) });
        return mostrar();
    }
    if (acao === 'confirmar') {
        if (!r.para || !r.valor) return mostrar('⚠️ Escolha o jogador e o valor.');
        const erro = transferir(id, r.para, r.valor);
        if (erro) return mostrar(erro);
        rascunhos.delete(id);
        log(i.guild, undefined, painel(`🧾 Comprovante • ${cfg('pix_nome')}`, 'Moedas do jogo.', 'cor_sucesso').addFields(
            campo('📤 Remetente', `<@${id}>`), campo('📥 Destinatário', `<@${r.para}>`), campo('💰 Valor', moeda(r.valor)),
            campo('🕒 Horário', `<t:${Math.floor(Date.now() / 1000)}:F>`, false)));
        return mostrar(`✅ **${moeda(r.valor)}** enviados para <@${r.para}>.`);
    }
}

// =====================================================================
// 7C. REGISTRO DE CHAVE PIX DOS ADMs
// =====================================================================
const buscarPixAdm = id => db.prepare('SELECT * FROM pix_adm WHERE id = ?').get(id);
const tiposPix = {
    cpf: 'CPF', telefone: 'Telefone', email: 'E-mail', aleatoria: 'Chave aleatória', cnpj: 'CNPJ'
};
const tipoPixSelecionado = new Map();
function validarChavePix(tipo, chave) {
    const v = String(chave || '').trim();
    if (!tiposPix[tipo] || !v) return false;
    if (tipo === 'cpf') return /^\d{11}$/.test(v.replace(/[.\-]/g, ''));
    if (tipo === 'cnpj') return /^\d{14}$/.test(v.replace(/[.\/\-]/g, ''));
    if (tipo === 'telefone') return /^\+?\d{10,13}$/.test(v.replace(/[()\s-]/g, ''));
    if (tipo === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
    if (tipo === 'aleatoria') return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
    return false;
}
function painelRegistroPix() {
    const lista = db.prepare('SELECT * FROM pix_adm ORDER BY apelido LIMIT 50').all()
        .map(r => `👤 **${r.apelido}** — ${tiposPix[r.tipo] || 'PIX'} — \`${r.chave}\` — <@${r.id}>`).join('\n') || '*Ninguém registrado.*';
    const opcoes = Object.entries(tiposPix).map(([value, label]) => ({ label, value, description: `Cadastrar uma chave do tipo ${label}` }));
    return {
        embeds: [comBanner(painel(cfg('pix_reg_titulo'), `${cfg('pix_reg_descricao')}\n\n**Chaves cadastradas:**\n${lista}\n\nSelecione o tipo da chave e depois clique em **Registrar/editar meu PIX**.`, 'cor_destaque'))],
        components: [
            linha(new StringSelectMenuBuilder().setCustomId('r:tipo').setPlaceholder('Escolha o tipo da chave PIX').addOptions(opcoes)),
            linha(botaoCfg('r:registrar', 'btn_pix_registrar', ButtonStyle.Success), botaoCfg('r:remover', 'btn_pix_remover', ButtonStyle.Danger))
        ]
    };
}

async function acaoRegistroPix(i, acao) {
    if (!ehMediador(i) && !pode(i, 'pix')) return privado(i, '❌ Apenas a equipe de ADMs e mediadores.');
    if (acao === 'tipo') {
        const tipo = i.values[0];
        if (!tiposPix[tipo]) return privado(i, '❌ Tipo de chave inválido.');
        tipoPixSelecionado.set(i.user.id, tipo);
        return privado(i, `✅ Tipo selecionado: **${tiposPix[tipo]}**. Agora clique em Registrar/editar meu PIX.`);
    }
    if (acao === 'registrar') {
        const tipo = tipoPixSelecionado.get(i.user.id) || buscarPixAdm(i.user.id)?.tipo || 'cpf';
        const atual = buscarPixAdm(i.user.id);
        return i.showModal(modal('r:salvar', `Registrar PIX • ${tiposPix[tipo]}`, [
            ['apelido', 'Nome completo do titular da conta', { valor: atual?.apelido, max: 80 }],
            ['chave', 'Digite sua chave PIX', { valor: atual?.chave, max: 100 }]
        ]));
    }
    if (acao === 'salvar') {
        const apelido = i.fields.getTextInputValue('apelido').trim();
        const chave = i.fields.getTextInputValue('chave').trim();
        const tipo = tipoPixSelecionado.get(i.user.id) || buscarPixAdm(i.user.id)?.tipo || 'cpf';
        if (!/^(?=.{2,30}$)\p{L}[\p{L} '-]*$/u.test(apelido)) return privado(i, '❌ O nome deve ter de 2 a 30 caracteres e conter letras.');
        if (!validarChavePix(tipo, chave)) {
            const exemplo = { cpf: '11 números', telefone: 'DDD + número (10 a 13 dígitos)', email: 'nome@exemplo.com', aleatoria: 'UUID no formato  xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', cnpj: '14 números' }[tipo];
            return privado(i, `❌ Chave inválida para **${tiposPix[tipo]}**. Formato esperado: ${exemplo}.`);
        }
        db.prepare(`INSERT INTO pix_adm (id, apelido, tipo, chave) VALUES (?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET apelido = excluded.apelido, tipo = excluded.tipo, chave = excluded.chave`)
            .run(i.user.id, apelido, tipo, chave);
        tipoPixSelecionado.delete(i.user.id);
        return privado(i, `✅ PIX cadastrado/atualizado como **${apelido}** (${tiposPix[tipo]}).`);
    }
    if (acao === 'remover') {
        if (!db.prepare('DELETE FROM pix_adm WHERE id = ?').run(i.user.id).changes) return privado(i, '⚠️ Você não tem registro.');
        tipoPixSelecionado.delete(i.user.id);
        return privado(i, '🗑️ Seu registro PIX foi removido.');
    }
}

// =====================================================================
// 8. MEDIADORES (RODÍZIO)
// =====================================================================
function painelMediadores() {
    const lista = db.prepare('SELECT id FROM mediadores WHERE ativo = 1').all().map(m => `🟢 <@${m.id}>`).join('\n') || '*Ninguém online.*';
    return {
        embeds: [comBanner(painel(cfg('mediador_titulo'), `${cfg('mediador_descricao')}\n\n**Ativos:**\n${lista}`))],
        components: [linha(botaoCfg('med:1', 'btn_med_entrar', ButtonStyle.Success), botaoCfg('med:0', 'btn_med_sair', ButtonStyle.Danger))]
    };
}
async function alternarMediador(i, valor) {
    if (!ehMediador(i)) return privado(i, '❌ Apenas a equipe de mediadores.');
    db.prepare('INSERT INTO mediadores (id, ativo) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET ativo = excluded.ativo').run(i.user.id, valor);
    await i.update(painelMediadores());
}

// =====================================================================
// 9. FILAS
// =====================================================================
const buscarFila = id => db.prepare('SELECT * FROM filas WHERE id = ?').get(id);

function painelFila(fila) {
    const regras = JSON.parse(fila.regras);
    const vars = { org: cfg('nome_org'), modo: fila.modo, plataforma: fila.plataforma, valor: moeda(fila.valor) };
    const jogadores = (jogadoresNaFila.get(fila.id) || []).map(j => `🔹 **${regras[j.regra].nome}:** <@${j.id}>`).join('\n') || cfg('fila_vazia');
    const taxa = num('taxa') ? `\n🧾 **Taxa:** ${moeda(num('taxa'))}` : '';
    const e = comBanner(painel(preencher(fila.titulo || cfg('fila_titulo'), vars),
        `${preencher(cfg('fila_descricao'), vars)}${taxa}\n\n👤 **JOGADORES:**\n${jogadores}`), 'imagem_fila');
    return {
        embeds: [e],
        components: [linha(
            ...regras.map((r, n) => botao(`f:${fila.id}:${n}`, r.nome, ButtonStyle.Secondary, r.emoji)),
            botao(`f:${fila.id}:sair`, cfg('btn_sair'), ButtonStyle.Danger, '❌'))]
    };
}

const emPartida = id => !!db.prepare("SELECT 1 FROM partidas WHERE (p1 = ? OR p2 = ?) AND estado IN ('aguardando', 'andamento')").get(id, id);

async function clicarFila(i, filaId, acao) {
    const fila = buscarFila(filaId);
    if (!fila) return privado(i, '❌ Essa fila não existe mais.');
    const lista = jogadoresNaFila.get(fila.id) || [];
    jogadoresNaFila.set(fila.id, lista);
    const meu = lista.findIndex(j => j.id === i.user.id);

    if (acao === 'sair') {
        if (meu < 0) return privado(i, '⚠️ Você não está na fila.');
        lista.splice(meu, 1);
        return i.update(painelFila(fila));
    }
    if (!ativo('filas_ativas')) return privado(i, cfg('msg_manutencao'));
    if (meu >= 0) return privado(i, '⚠️ Você já está nesta fila. Saia para trocar de regra.');
    if ([...jogadoresNaFila.values()].some(l => l.some(j => j.id === i.user.id))) return privado(i, '⚠️ Você já está em outra fila. Saia dela primeiro.');
    if (criando.has(i.user.id) || emPartida(i.user.id)) return privado(i, '⚠️ Termine sua arena atual primeiro.');
    const custo = fila.valor + num('taxa');
    if (usuario(i.user.id).moedas < custo) return privado(i, `❌ Você precisa de **${moeda(custo)}**.`);

    const regra = Number(acao);
    const rival = lista.find(j => j.regra === regra && !criando.has(j.id) && !emPartida(j.id));
    if (!rival) {
        lista.push({ id: i.user.id, regra });
        return i.update(painelFila(fila));
    }

    // Migra mediadores autorizados pelo painel antigo para o rodízio isolado deste servidor.
    db.prepare('INSERT OR IGNORE INTO f2_mediadores(guild_id,user_id,disponivel,ultima_atividade) SELECT ?,id,ativo,ultima FROM mediadores').run(i.guild.id);
    // Com PIX ativo, só atribui a arena a um mediador que já cadastrou a própria chave.
    // Assim o painel nunca aponta para um ADM diferente do titular do PIX exibido.
    const mediador = ativo('pix_ativo')
        ? db.prepare(`SELECT f.user_id AS id FROM f2_mediadores f
            INNER JOIN pix_adm px ON px.id = f.user_id
            WHERE f.guild_id = ? AND f.disponivel = 1 AND f.user_id NOT IN (?, ?)
            ORDER BY f.ultima_atividade ASC, f.user_id ASC LIMIT 1`).get(i.guild.id, rival.id, i.user.id)
        : db.prepare('SELECT user_id AS id FROM f2_mediadores WHERE guild_id = ? AND disponivel = 1 AND user_id NOT IN (?, ?) ORDER BY ultima_atividade ASC, user_id ASC LIMIT 1').get(i.guild.id, rival.id, i.user.id);
    if (!mediador) return privado(i, ativo('pix_ativo')
        ? '⚠️ Nenhum mediador disponível com PIX cadastrado. Peça aos mediadores para registrar a chave no painel **PIX dos ADMs** e ficarem disponíveis.'
        : '⚠️ Nenhum mediador disponível agora. Tente novamente em instantes.');

    const dupla = [rival.id, i.user.id];
    dupla.forEach(id => criando.add(id));
    lista.splice(lista.indexOf(rival), 1);
    try {
        await i.update(painelFila(fila));
        const canal = await criarArena(i.guild, dupla, mediador.id, fila, JSON.parse(fila.regras)[regra].nome);
        await privado(i, `✅ Arena criada: <#${canal.id}>`);
    } catch (e) {
        console.error('Erro ao criar arena:', e);
        await privado(i, '❌ Não consegui criar a arena. Confira a categoria e a permissão **Gerenciar Canais**, depois entrem na fila de novo.');
    } finally {
        dupla.forEach(id => criando.delete(id));
    }
}

// =====================================================================
// 10. ARENAS
// =====================================================================
const buscarPartida = canal => db.prepare('SELECT * FROM partidas WHERE canal = ?').get(canal);
const nomeCanal = (chave, valor) => preencher(cfg(chave), { valor }).slice(0, 100) || 'arena';
// O Discord limita renomeações; por isso não esperamos a resposta.
const renomear = (canal, chave, valor) => { canal.setName(nomeCanal(chave, valor)).catch(() => {}); };

function painelArena(p) {
    const lado = (id, ok) => `<@${id}>\n${ok ? '✅ Confirmado' : '⏳ Aguardando'}`;
    const e = painel(cfg('arena_titulo'), `${cfg('arena_mensagem')}\n\n**Jogo:** ${p.plataforma}\n**Modo:** ${p.modo}\n**Regras:** ${p.regra}`)
        .addFields(
            campo('🔵 Jogador 1', lado(p.p1, p.c1)),
            campo('⚔️', '**VS**'),
            campo('🔴 Jogador 2', lado(p.p2, p.c2)),
            campo('💰 Entrada', moeda(p.valor)),
            campo('🧾 Taxa da sala', moeda(p.taxa))
        );
    // Antes da confirmação dos dois jogadores, só existem os botões Confirmar e Cancelar.
    return {
        embeds: [e],
        components: p.estado === 'aguardando'
            ? [linha(botao('a:confirmar', cfg('btn_confirmar'), ButtonStyle.Success, '✅'), botao('a:cancelar', cfg('btn_cancelar'), ButtonStyle.Danger, '❌'))]
            : []
    };
}

// Informações públicas da partida depois que ambos confirmam; sem controles administrativos.
function painelInfoJogadores(p) {
    const e = painel('⚔︎・ARENA CONFIRMADA', 'Os dois jogadores aceitaram as regras. A partida está em andamento.')
        .addFields(
            campo('🎮 Jogo', p.plataforma),
            campo('⚙️ Modo', p.modo),
            campo('📜 Regras combinadas', p.regra),
            campo('🔵 Jogador 1', `<@${p.p1}>`),
            campo('🔴 Jogador 2', `<@${p.p2}>`),
            campo('💰 Valor', moeda(p.valor)),
            campo('🧾 Taxa', moeda(p.taxa)),
            campo('🛡️ ADM responsável', `<@${p.mediador}>`)
        );
    return { embeds: [e], components: [] };
}

// Painel separado, publicado somente quando os dois jogadores confirmam.
// Os botões são validados no servidor para aceitar apenas o ADM designado.
function painelAdminArena(p) {
    const registro = buscarPixAdm(p.mediador);
    const e = painel('🛡️ Painel exclusivo do ADM', 'Somente o administrador designado para esta arena pode usar os controles abaixo.').addFields(
        campo('⚔️ Arena', `<@${p.p1}> vs <@${p.p2}>`),
        campo('🎮 Jogo / modo', `${p.plataforma} • ${p.modo}`),
        campo('📜 Regras', p.regra),
        campo('💰 Valor da arena', moeda(p.valor)),
        campo('👤 Administrador', `<@${p.mediador}>`),
        campo('💸 PIX', `${p.pix_liberado ? '✅ Liberado' : '🔒 Aguardando liberação'}\n${p.pix_liberado && registro ? `👤 Titular: **${registro.apelido}**\n🏷️ Tipo: **${tiposPix[registro.tipo] || 'PIX'}**\n🔑 Chave: \`${registro.chave}\`\n👤 Discord: <@${p.mediador}>` : (registro ? '✅ Chave cadastrada. Os dados ficam ocultos até o ADM liberar.' : '⚠️ Você ainda não cadastrou uma chave PIX.')}`),
        campo('🎮 Sala', p.sala_id ? '✅ Dados cadastrados' : '⏳ Aguardando ID e senha'));
    const controles = [
        botao('a:sala', 'CADASTRAR SALA', ButtonStyle.Primary, '🎮'),
        botao('a:vitoria', 'REGISTRAR RESULTADO', ButtonStyle.Success, '⚔️'),
        botao('a:wo', 'REGISTRAR W.O.', ButtonStyle.Secondary, '🏳️'),
        botao('a:cancelar', 'CANCELAR ARENA', ButtonStyle.Danger, '❌')
    ];
    if (ativo('pix_ativo')) controles.push(botaoCfg('a:liberar', 'btn_pix_liberar', ButtonStyle.Primary).setDisabled(!!p.pix_liberado || !registro));
    return { embeds: [e], components: [linha(...controles.slice(0, 5))] };
}

async function criarArena(guild, [p1, p2], mediador, fila, regra) {
    const ver = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles];
    const permissoes = [
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        ...[p1, p2, mediador].map(id => ({ id, type: 1, allow: ver })), // type 1 = membro
        { id: bot.user.id, type: 1, allow: [...ver, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.EmbedLinks] }
    ];
    if (cfg('cargo_admin_id') && guild.roles.cache.has(cfg('cargo_admin_id'))) permissoes.push({ id: cfg('cargo_admin_id'), allow: ver });

    const canal = await guild.channels.create({
        name: nomeCanal('canal_aguardando', fila.valor), type: ChannelType.GuildText,
        parent: cfg('categoria_id') || undefined, permissionOverwrites: permissoes
    });
    db.prepare("INSERT INTO partidas (canal, p1, p2, mediador, modo, plataforma, regra, valor, taxa, estado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'aguardando')")
        .run(canal.id, p1, p2, mediador, fila.modo, fila.plataforma, regra, fila.valor, num('taxa'));
    db.prepare('UPDATE f2_mediadores SET ultima_atividade = ?, partidas = partidas + 1 WHERE guild_id = ? AND user_id = ?').run(Date.now(), guild.id, mediador);
    await canal.send({ content: `🔔 <@${p1}> <@${p2}> <@${mediador}>`, ...painelArena(buscarPartida(canal.id)) });
    return canal;
}

// Todas as mudanças de saldo da arena passam por estas três transações.
const confirmar = db.transaction((canal, id) => {
    const p = buscarPartida(canal);
    if (p?.estado !== 'aguardando') return { erro: 'Essa arena não está aguardando confirmação.' };
    const campo = id === p.p1 ? 'c1' : 'c2';
    if (p[campo]) return { erro: 'Você já confirmou.' };
    p[campo] = 1;
    if (p.c1 && p.c2) {
        const custo = p.valor + p.taxa;
        const semSaldo = [p.p1, p.p2].find(j => usuario(j).moedas < custo);
        if (semSaldo) return { erro: `<@${semSaldo}> não tem saldo suficiente. Cancelem a arena.` };
        [p.p1, p.p2].forEach(j => debitar(j, custo));
        p.estado = 'andamento';
    }
    db.prepare('UPDATE partidas SET c1 = ?, c2 = ?, estado = ? WHERE canal = ?').run(p.c1, p.c2, p.estado, canal);
    return { p };
});
const cancelar = db.transaction(canal => {
    const p = buscarPartida(canal);
    if (!p || !['aguardando', 'andamento'].includes(p.estado)) return false;
    if (p.estado === 'andamento') [p.p1, p.p2].forEach(j => creditar(j, p.valor + p.taxa));
    db.prepare("UPDATE partidas SET estado = 'cancelada' WHERE canal = ?").run(canal);
    return true;
});
const finalizar = db.transaction((canal, vencedor) => {
    const p = buscarPartida(canal);
    if (p?.estado !== 'andamento' || ![p.p1, p.p2].includes(vencedor)) return null;
    const perdedor = vencedor === p.p1 ? p.p2 : p.p1;
    const premio = p.valor * 2 + num('bonus_vitoria');
    creditar(vencedor, premio);
    usuario(perdedor);
    db.prepare('UPDATE usuarios SET wins = wins + 1, streak = streak + 1 WHERE id = ?').run(vencedor);
    db.prepare('UPDATE usuarios SET loses = loses + 1, streak = 0 WHERE id = ?').run(perdedor);
    db.prepare("UPDATE partidas SET estado = 'finalizada', vencedor = ? WHERE canal = ?").run(vencedor, canal);
    return { ...p, premio };
});

function agendarExclusao(canal, segundos) {
    clearTimeout(exclusoes.get(canal.id));
    exclusoes.set(canal.id, setTimeout(() => canal.delete().catch(() => {}), segundos * 1000));
}

async function acaoArena(i, acao, arg) {
    const p = buscarPartida(i.channelId);
    if (!p) return privado(i, '❌ Arena não encontrada.');
    const jogador = [p.p1, p.p2].includes(i.user.id);
    const gestor = i.user.id === p.mediador && !jogador; // somente o ADM designado controla a arena

    // ID e senha em mensagens privadas separadas, para facilitar a cópia
    if (acao === 'copiar') {
        if (!jogador && i.user.id !== p.mediador && !ehAdmin(i)) return privado(i, '🚫 Apenas quem está nesta arena pode ver a sala.');
        if (!['aguardando', 'andamento'].includes(p.estado)) return privado(i, '⚠️ Essa arena já foi encerrada.');
        if (!p.sala_id) return privado(i, 'O ID da sala ainda não foi postado.');
        const semMencao = { allowedMentions: { parse: [] } };
        // Letras e números vão puros; com símbolos, em bloco de código para o Discord não alterar
        const paraCopiar = t => /^[a-z0-9]+$/i.test(t) ? t : `\`\`\`\n${t}\n\`\`\``;
        await privado(i, paraCopiar(p.sala_id), semMencao);
        return privado(i, paraCopiar(p.sala_senha), semMencao);
    }
    if (acao === 'liberar') {
        if (i.user.id !== p.mediador) return privado(i, '🚫 Somente o ADM designado para esta arena pode liberar o PIX.');
        if (!ativo('pix_ativo')) return privado(i, cfg('msg_manutencao'));
        if (p.estado !== 'andamento') return privado(i, '⚠️ O PIX só pode ser liberado depois que os dois jogadores confirmarem.');
        if (!buscarPixAdm(p.mediador)) return privado(i, '⚠️ Cadastre sua chave PIX antes de liberar.');
        if (p.pix_liberado) return privado(i, '✅ O PIX já está liberado.');
        const pix = buscarPixAdm(p.mediador);
        db.prepare('UPDATE partidas SET pix_liberado = 1 WHERE canal = ?').run(p.canal);
        await i.update(painelAdminArena(buscarPartida(p.canal)));
        const aviso = `✅ **PIX LIBERADO PELO ADM**\n\n👤 **Titular:** ${pix.apelido}\n🏷️ **Tipo de chave:** ${tiposPix[pix.tipo] || 'PIX'}\n🔑 **Chave PIX:** \`${pix.chave}\`\n💰 **Valor da arena:** ${moeda(p.valor)}\n🛡️ **ADM responsável:** <@${p.mediador}>\n\n<@${p.p1}> <@${p.p2}>, os dados para pagamento estão acima.`;
        await i.channel.send({ content: aviso, allowedMentions: { users: [p.p1, p.p2, p.mediador] } });
        return i.followUp({ content: '✅ PIX liberado. Enviei o nome do titular, tipo, chave e valor no canal da arena.' });
    }
    if (acao === 'pagar') {
        if (!jogador) return privado(i, '❌ Apenas os jogadores desta arena.');
        if (!ativo('pix_ativo')) return privado(i, cfg('msg_manutencao'));
        if (!p.pix_liberado || !['aguardando', 'andamento'].includes(p.estado)) return privado(i, '🔒 O PIX não está liberado.');
        rascunhos.set(i.user.id, { para: p.mediador });
        return privado(i, undefined, telaPix(i.user.id));
    }
    if (acao === 'confirmar') {
        if (!jogador) return privado(i, '❌ Você não é jogador desta arena.');
        const r = confirmar(i.channelId, i.user.id);
        if (r.erro) return privado(i, `⚠️ ${r.erro}`);
        if (r.p.estado !== 'andamento') {
            await i.update(painelArena(r.p));
            return;
        }
        // Na segunda confirmação, remove o painel de espera e publica dois painéis distintos.
        await i.deferUpdate();
        await i.message.delete().catch(() => {});
        await i.channel.send({
            content: `<@${r.p.p1}> <@${r.p.p2}>`,
            ...painelInfoJogadores(r.p),
            allowedMentions: { users: [r.p.p1, r.p.p2] }
        });
        await i.channel.send({
            content: `📢 <@${r.p.mediador}> os dois jogadores confirmaram. Este é o seu painel administrativo exclusivo.`,
            ...painelAdminArena(r.p),
            allowedMentions: { users: [r.p.mediador] }
        });
        return;
    }
    if (acao === 'cancelar') {
        // Na etapa de espera, somente os dois jogadores podem cancelar. Depois, somente o ADM designado.
        if (p.estado === 'aguardando' && !jogador) return privado(i, '🚫 Enquanto aguarda, somente os dois jogadores podem cancelar.');
        if (p.estado === 'andamento' && !gestor) return privado(i, '🚫 Depois das confirmações, somente o ADM designado pode cancelar.');
        if (!cancelar(i.channelId)) return privado(i, '⚠️ Essa arena já foi encerrada.');
        await i.reply(`${cfg('cancelada_mensagem')}\nO canal será apagado em 10 segundos.`);
        log(i.guild, `❌ Arena de <@${p.p1}> vs <@${p.p2}> cancelada por <@${i.user.id}>.`);
        return agendarExclusao(i.channel, 10);
    }
    if (!gestor) return privado(i, `🚫 Ação restrita ao mediador <@${p.mediador}>.`);

    // Depois do resultado
    if (acao === 'fechar') {
        if (p.estado !== 'finalizada') return privado(i, '⚠️ A arena ainda está ativa.');
        await i.reply('🗑️ Fechando...');
        return agendarExclusao(i.channel, 2);
    }
    if (acao === 'novarev') {
        if (p.estado !== 'finalizada') return privado(i, '⚠️ A revanche só vale após o resultado.');
        clearTimeout(exclusoes.get(i.channelId));
        return i.showModal(modal('m:revanche', '🔄 Revanche', [['valor', 'Valor da entrada', { valor: String(p.valor), max: 7 }]]));
    }

    if (acao === 'sala') {
        if (p.estado !== 'andamento') return privado(i, '⚠️ Aguarde as confirmações.');
        return i.showModal(modal('m:sala', '🎮 Dados da sala', [['id', 'ID da sala', { max: 30 }], ['senha', 'Senha', { max: 30 }]]));
    }
    if (acao === 'revanche') {
        if (p.estado !== 'andamento') return privado(i, '⚠️ Indisponível agora.');
        return i.showModal(modal('m:revanche', '🔄 Mudar valor', [['valor', 'Novo valor da entrada', { max: 7 }]]));
    }
    if (acao === 'vitoria' || acao === 'wo') {
        if (p.estado !== 'andamento') return privado(i, '⚠️ Essa arena não está em jogo.');
        await i.deferReply({ flags: MessageFlags.Ephemeral });
        const botoes = await Promise.all([p.p1, p.p2].map(async (id, n) => {
            const m = await i.guild.members.fetch(id).catch(() => null);
            return botao(`a:venceu:${id}`, m?.displayName ?? `Jogador ${n + 1}`, ButtonStyle.Success);
        }));
        return i.editReply({ content: '❓ **Quem venceu?**', components: [linha(...botoes)] });
    }
    if (acao === 'venceu') {
        const r = finalizar(i.channelId, arg);
        if (!r) return privado(i, '⚠️ Resultado já registrado ou arena encerrada.');
        await i.update({ content: '✅ Resultado gravado.', components: [] });
        const segundos = Math.max(num('apagar_segundos'), 5);
        await i.channel.send({
            embeds: [painel(cfg('resultado_titulo'), `${preencher(cfg('resultado_mensagem'), { vencedor: `<@${arg}>`, premio: moeda(r.premio) })}\n\n-# O canal será apagado em ${segundos}s.`, 'cor_sucesso')],
            components: [linha(botao('a:novarev', 'REVANCHE', ButtonStyle.Primary, '🔄'), botao('a:fechar', 'FECHAR AGORA', ButtonStyle.Danger))]
        });
        renomear(i.channel, 'canal_fim', r.valor);
        log(i.guild, `⚔︎ <@${arg}> venceu <@${arg === r.p1 ? r.p2 : r.p1}> (${r.valor}). Mediador: <@${r.mediador}>.`);
        return agendarExclusao(i.channel, segundos);
    }
}

async function modalArena(i, tipo) {
    const p = buscarPartida(i.channelId);
    if (!p || i.user.id !== p.mediador) return privado(i, '🚫 Somente o ADM designado pode usar este painel.');
    if (tipo === 'sala') {
        if (p.estado !== 'andamento') return privado(i, '⚠️ Arena encerrada.');
        const limpo = c => i.fields.getTextInputValue(c).replace(/`/g, '').trim();
        const idSala = limpo('id'), senha = limpo('senha');
        if (!idSala || !senha) return privado(i, '❌ Preencha o ID e a senha.');
        db.prepare('UPDATE partidas SET sala_id = ?, sala_senha = ? WHERE canal = ?').run(idSala, senha, p.canal);
        await i.update(painelAdminArena(buscarPartida(p.canal)));
        await i.followUp({ content: `📍 <@${p.p1}> <@${p.p2}> **${cfg('sala_titulo')}!** Toquem no botão abaixo para receber o ID e a senha de forma privada.`, components: [linha(botao('a:copiar', 'VER ID E SENHA', ButtonStyle.Primary, '📋'))], allowedMentions: { users: [p.p1, p.p2] } });
        return renomear(i.channel, 'canal_andamento', p.valor);
    }
    if (tipo === 'revanche') {
        const valor = i.fields.getTextInputValue('valor').trim();
        if (!/^\d{1,7}$/.test(valor)) return privado(i, '❌ Digite um número inteiro.');
        if (p.estado === 'cancelada') return privado(i, '⚠️ Arena cancelada.');
        if (p.estado === 'finalizada' && (emPartida(p.p1) || emPartida(p.p2))) return privado(i, '⚠️ Um dos jogadores já está em outra arena.');
        db.transaction(() => {
            if (p.estado === 'andamento') cancelar(p.canal); // devolve as moedas travadas
            db.prepare("UPDATE partidas SET valor = ?, taxa = ?, c1 = 0, c2 = 0, vencedor = NULL, pix_liberado = 0, sala_id = NULL, sala_senha = NULL, estado = 'aguardando' WHERE canal = ?")
                .run(Number(valor), num('taxa'), p.canal);
        })();
        clearTimeout(exclusoes.get(p.canal));
        const aviso = `🔄 <@${p.p1}> <@${p.p2}> novo valor, confirmem de novo.`;
        if (p.estado === 'finalizada') await i.reply({ content: aviso, ...painelArena(buscarPartida(p.canal)) });
        else { // atualiza a própria mensagem principal
            await i.update(painelArena(buscarPartida(p.canal)));
            await i.followUp({ content: aviso });
        }
        return renomear(i.channel, 'canal_aguardando', valor);
    }
}

// =====================================================================
// 11. PAINEL DE CONTROLE (/painel)
// =====================================================================
const SECOES = [
    ['textos', '📝 Textos, visual e valores', 'Nome, cores, imagens, textos, botões e economia'],
    ['sistemas', '⚙️ Sistemas', 'Ligar e desligar cada função'],
    ['canais', '📁 Canais e cargos', 'Categoria, logs, ADM e mediador'],
    ['filas', '⚔️ Filas', 'Criar, editar e apagar filas'],
    ['loja', '🛒 Lojinha', 'Itens, preços e estoque'],
    ['premios', '🎰 Roleta', 'Prêmios e chances'],
    ['ranks', '🏅 Cargos de sequência', 'Metas de vitórias seguidas'],
    ['mediadores', '🛡️ Mediadores', 'Autorizar e pausar a equipe'],
    ['pixadm', '🏷️ PIX dos ADMs', 'Registro, canal e publicação'],
    ['permissoes', '🔐 Permissões por cargo', 'O que cada cargo pode fazer'],
    ['verificacao', '✅ Verificação', 'Cargo, captcha e painel'],
    ['tickets', '✧ Tickets', 'Categoria, transcrições e painel'],
    ['moderacao', '🔨 Moderação', 'Registros e avisos'],
    ['protecao', '🚨 Proteção', 'Anti-raid, filtro e anti-nuke'],
    ['boasvindas', '👋 Entrada e saída', 'Boas-vindas e cargo automático'],
    ['diagnostico', '🩺 Diagnóstico', 'O que falta configurar'],
    ['publicar', '📢 Publicar painéis', 'Enviar painéis para os canais'],
    ['dados', '💾 Dados', 'Backup e reinício do ranking']
];

// Itens editáveis (loja, roleta e ranks usam a mesma tela)
const ENTIDADES = {
    loja: { titulo: '🛒 Lojinha', cargoObrigatorio: true, ordem: 'preco', campos: [
        ['nome', 'Nome do item', 'texto', true], ['preco', 'Preço em moedas', 'num', true], ['descricao', 'Descrição', 'texto', false],
        ['estoque', 'Estoque (-1 = ilimitado)', 'estoque', false, -1], ['emoji', 'Emoji', 'texto', false]],
        resumo: x => `${x.preco} moedas • estoque ${x.estoque < 0 ? '∞' : x.estoque}` },
    premios: { titulo: '🎰 Prêmios da roleta', cargoObrigatorio: false, ordem: 'peso DESC', campos: [
        ['nome', 'Nome do prêmio', 'texto', true], ['peso', 'Peso (maior = mais comum)', 'peso', true],
        ['moedas', 'Moedas ganhas', 'num', false, 0], ['emoji', 'Emoji', 'texto', false]],
        resumo: x => `peso ${x.peso} • ${x.moedas} moedas` },
    ranks: { titulo: '🏅 Cargos de sequência', cargoObrigatorio: true, ordem: 'vitorias', campos: [
        ['vitorias', 'Vitórias seguidas', 'peso', true], ['nome', 'Nome exibido', 'texto', true], ['emoji', 'Emoji', 'texto', false]],
        resumo: x => `${x.vitorias} vitórias seguidas` }
};

const voltar = (destino = 'inicio') => botao(`p:ir:${destino}`, 'Voltar', ButtonStyle.Secondary, '↩️');
// Garante IDs exclusivos em todos os componentes da mesma mensagem.
// Usa setCustomId() dos builders do discord.js para atualizar o dado serializado.
function garantirCustomIdsUnicos(componentes = []) {
    const vistos = new Set();
    const visitar = comp => {
        if (!comp) return;
        const dados = comp.data || comp;
        const original = dados.custom_id ?? dados.customId;
        if (typeof original === 'string' && original) {
            let id = original, n = 1;
            while (vistos.has(id)) id = `${original.slice(0, 85)}__fix${n++}`;
            if (id !== original) {
                if (typeof comp.setCustomId === 'function') comp.setCustomId(id);
                else if (comp.data) comp.data.custom_id = id;
                else comp.custom_id = id;
            }
            vistos.add(id);
        }
        const filhos = comp.components || comp.data?.components || dados.components || [];
        for (const filho of filhos) visitar(filho);
    };
    for (const componente of componentes) visitar(componente);
    return componentes;
}
const tela = (titulo, descricao, componentes = [], aviso) => ({
    content: '', embeds: [painel(titulo, `${aviso ? `${aviso}\n\n` : ''}${descricao}`)], components: garantirCustomIdsUnicos(componentes)
});
const menu = (id, texto, opcoes) => linha(new StringSelectMenuBuilder().setCustomId(id).setPlaceholder(texto).addOptions(opcoes));
const seletorCanal = (id, texto, tipo = ChannelType.GuildText, min = 1) =>
    linha(new ChannelSelectMenuBuilder().setCustomId(id).setPlaceholder(texto).setChannelTypes(tipo).setMinValues(min).setMaxValues(1));
const seletorCargo = (id, texto, min = 1) =>
    linha(new RoleSelectMenuBuilder().setCustomId(id).setPlaceholder(texto).setMinValues(min).setMaxValues(1));
const contar = (sql) => db.prepare(`SELECT COUNT(*) AS n FROM ${sql}`).get().n;
const gravar = (chave, valor) => db.prepare('INSERT INTO ajustes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor').run(chave, valor);
const apagarAjuste = chave => db.prepare('DELETE FROM ajustes WHERE chave = ?').run(chave);

function telaInicio(aviso, mostrarExtras = false) {
    // Painel compacto para celular: oito atalhos principais e ferramentas secundárias no botão +.
    const atalhos = [
        ['filas', 'Arena', '⚔︎'],
        ['loja', 'Lojinha', '✧'],
        ['mediadores', 'Mediadores', '♛'],
        ['pixadm', 'PIX dos ADMs', '◇'],
        ['ranks', 'Cargos / Ranking', '✦'],
        ['canais', 'Canais e cargos', '⌘'],
        ['permissoes', 'Permissões', '🔐'],
        ['publicar', 'Publicar painéis', '📢']
    ];
    const botoes = atalhos.map(([secao, nome, emoji]) =>
        botao(`p:ir:${secao}`, nome, ButtonStyle.Secondary, emoji));
    const componentes = [
        linha(...botoes.slice(0, 4)),
        linha(...botoes.slice(4, 8)),
        linha(botao(mostrarExtras ? 'p:menos' : 'p:mais', mostrarExtras ? 'Ocultar opções' : '＋ Outras opções', ButtonStyle.Primary, mostrarExtras ? '−' : '＋'))
    ];
    if (mostrarExtras) {
        const principais = new Set(atalhos.map(x => x[0]));
        const extras = SECOES.filter(([value]) => !principais.has(value));
        componentes.push(menu('p:ir', '✧・Outras ferramentas do DJ-CS', extras.map(([value, label, description]) => ({ value, label, description }))));
    }
    const descricao = `**・𝐅𝐎𝐔𝐍𝐃𝐄𝐑 | CENTRAL DJ-CS**\nGerencie arenas, loja, equipe, PIX e configurações do servidor.\n-# ⚔︎・Escolha uma área abaixo. Use **＋ Outras opções** para acessar todas as ferramentas.`;
    const t = tela('⚔︎・Painel ADM', descricao, componentes, aviso);
    t.embeds[0].addFields(
        campo('✧・Jogadores', contar('usuarios')),
        campo('⚔︎・Filas', contar('filas')),
        campo('✧・Arenas ativas', contar("partidas WHERE estado IN ('aguardando', 'andamento')")),
        campo('♛・Mediadores online', contar('mediadores WHERE ativo = 1'))
    );
    // Banner configurável em /painel > Textos, visual e valores.
    comBanner(t.embeds[0], 'imagem_banner');
    return t;
}

function telaGrupo(grupo, aviso) {
    const g = GRUPOS[grupo];
    const t = tela(g.nome, 'Valores atuais abaixo. Em **Editar**, apague um campo para voltar ao padrão.',
        [linha(botao(`p:editar:${grupo}`, 'Editar', ButtonStyle.Primary, '✏️'), botao(`p:padrao:${grupo}`, 'Restaurar padrão', ButtonStyle.Danger, '♻️'), voltar(g.secao ?? 'textos'))], aviso);
    t.embeds[0].addFields(g.campos.map(([k, r]) => campo(r, cfg(k).slice(0, 200) || '*vazio*', false)));
    return t;
}

function telaEntidade(ent, aviso) {
    const e = ENTIDADES[ent];
    const itens = db.prepare(`SELECT rowid AS rid, * FROM ${ent} ORDER BY ${e.ordem} LIMIT 25`).all();
    const lista = itens.map(x => `${x.emoji || '▫️'} **${x.nome}** — ${e.resumo(x)}${x.cargo_id ? ` • <@&${x.cargo_id}>` : ''}`).join('\n') || '*Nada cadastrado.*';
    return tela(e.titulo, lista, [
        ...(itens.length ? [menu(`p:abrir:${ent}`, '✏️ Escolha para editar ou remover', itens.map(x => ({ label: x.nome.slice(0, 100), value: String(x.rid), description: e.resumo(x).slice(0, 100) })))] : []),
        linha(botao(`p:novo:${ent}`, 'Adicionar', ButtonStyle.Success, '➕').setDisabled(itens.length >= 25), voltar())], aviso);
}

function telaItem(ent, id, aviso) {
    const e = ENTIDADES[ent], x = db.prepare(`SELECT rowid AS rid, * FROM ${ent} WHERE rowid = ?`).get(id);
    if (!x) return telaEntidade(ent, '⚠️ Item não encontrado.');
    const t = tela(`${e.titulo} • ${x.nome}`, 'Edite os dados, troque o cargo ou remova.', [
        seletorCargo(`p:cargo:${ent}:${id}`, e.cargoObrigatorio ? 'Trocar cargo' : 'Cargo do prêmio (desmarque para nenhum)', e.cargoObrigatorio ? 1 : 0),
        linha(botao(`p:alterar:${ent}:${id}`, 'Editar', ButtonStyle.Primary, '✏️'), botao(`p:remover:${ent}:${id}`, 'Remover', ButtonStyle.Danger, '🗑️'), voltar(ent))], aviso);
    t.embeds[0].addFields(...e.campos.map(([k, r]) => campo(r, x[k] ?? '—')), campo('Cargo', x.cargo_id ? `<@&${x.cargo_id}>` : '—'));
    return t;
}

function telaFilas(aviso) {
    const filas = db.prepare('SELECT * FROM filas ORDER BY id DESC LIMIT 25').all();
    return tela('⚔️ Filas', filas.map(f => `\`#${f.id}\` **${f.modo} ${f.plataforma}** — ${moeda(f.valor)}${f.canal ? ` • <#${f.canal}>` : ''}`).join('\n') || '*Nenhuma fila criada.*', [
        ...(filas.length ? [menu('p:fila', '✏️ Escolha uma fila', filas.map(f => ({ label: `#${f.id} ${f.modo} ${f.plataforma}`, value: String(f.id), description: `Entrada: ${f.valor}` })))] : []),
        seletorCanal('p:novafila', '➕ Criar filas em qual canal?'),
        linha(voltar())], aviso);
}

function telaFila(id, aviso) {
    const f = buscarFila(id);
    if (!f) return telaFilas('⚠️ Fila não encontrada.');
    const t = tela(`⚔️ Fila #${f.id}`, 'Ao editar, a mensagem publicada é atualizada.', [
        seletorCanal(`p:mover:${id}`, '📢 Republicar em outro canal'),
        linha(botao(`p:editarfila:${id}`, 'Editar', ButtonStyle.Primary, '✏️'), botao(`p:apagarfila:${id}`, 'Apagar', ButtonStyle.Danger, '🗑️'), voltar('filas'))], aviso);
    t.embeds[0].addFields(campo('Modo', f.modo), campo('Plataforma', f.plataforma), campo('Entrada', moeda(f.valor)),
        campo('Canal', f.canal ? `<#${f.canal}>` : '—'), campo('Regras', JSON.parse(f.regras).map(r => `${r.emoji ?? ''} ${r.nome}`).join('\n'), false));
    return t;
}

function telaSecao(secao, aviso, i) {
    const nova = telaNova(secao, aviso, i);
    if (nova) return nova;
    if (secao === 'textos') return tela('📝 Textos, visual e valores', 'Escolha a categoria.', [
        menu('p:grupo', 'Categoria', Object.entries(GRUPOS).filter(([k, g]) => !g.secao && !['sistemas', 'canais'].includes(k)).map(([value, g]) => ({ value, label: g.nome }))),
        linha(voltar())], aviso);
    if (secao === 'sistemas') return tela('⚙️ Sistemas', 'Clique para ligar ou desligar.', [
        linha(...GRUPOS.sistemas.campos.map(([k, r]) => botao(`p:ligar:${k}`, r, ativo(k) ? ButtonStyle.Success : ButtonStyle.Danger, ativo(k) ? '🟢' : '🔴'))),
        linha(voltar())], aviso);
    if (secao === 'canais') {
        const mostrar = (k, p) => cfg(k) ? `<${p}${cfg(k)}>` : '*não definido*';
        return tela('📁 Canais e cargos', `📂 **Categoria das arenas:** ${mostrar('categoria_id', '#')}\n📜 **Logs:** ${mostrar('canal_logs_id', '#')}\n` +
            `👑 **Cargo ADM:** ${mostrar('cargo_admin_id', '@&')}\n🛡️ **Cargo mediador:** ${mostrar('cargo_mediador_id', '@&')}\n\n-# Desmarque para limpar. Só o dono ou quem tem Administrador altera.`, [
            seletorCanal('p:definir:categoria_id', 'Categoria das arenas', ChannelType.GuildCategory, 0),
            seletorCanal('p:definir:canal_logs_id', 'Canal de logs', ChannelType.GuildText, 0),
            seletorCargo('p:definir:cargo_admin_id', 'Cargo de ADM', 0),
            seletorCargo('p:definir:cargo_mediador_id', 'Cargo de mediador', 0),
            linha(voltar())], aviso);
    }
    if (ENTIDADES[secao]) return telaEntidade(secao, aviso);
    if (secao === 'filas') return telaFilas(aviso);
    if (secao === 'mediadores') {
        const lista = db.prepare('SELECT * FROM mediadores').all().map(m => `${m.ativo ? '🟢' : '⚪'} <@${m.id}>`).join('\n') || '*Ninguém cadastrado.*';
        return tela('🛡️ Mediadores', lista, [
            linha(new UserSelectMenuBuilder().setCustomId('p:mediador').setPlaceholder('Adicionar ou remover um mediador')),
            linha(botao('p:pausar', 'Pausar todos', ButtonStyle.Danger, '💤'), voltar())], aviso);
    }
    if (secao === 'pixadm') {
        const canal = cfg('canal_adm_id');
        const lista = db.prepare('SELECT * FROM pix_adm ORDER BY apelido LIMIT 50').all()
            .map(r => `🏷️ **${r.apelido}** — <@${r.id}>`).join('\n') || '*Ninguém registrado.*';
        return tela('🏷️ PIX dos ADMs', `📢 **Canal dos ADMs:** ${canal ? `<#${canal}>` : '*não definido*'}\n\n${lista}`, [
            seletorCanal('p:canalpix', 'Escolher o canal dos ADMs'),
            linha(new UserSelectMenuBuilder().setCustomId('p:tirarpix').setPlaceholder('Remover o registro de um ADM')),
            linha(botao('p:pubpix', 'Publicar no canal dos ADMs', ButtonStyle.Success, '📢').setDisabled(!canal),
                botao('p:editar:pix_registro', 'Editar textos', ButtonStyle.Primary, '✏️'), voltar())], aviso);
    }
    if (secao === 'publicar') return tela('📢 Publicar painéis', 'Escolha o canal de cada painel.', [
        seletorCanal('p:enviar:central', '🏠 Central dos jogadores'),
        seletorCanal('p:enviar:mediadores', '🛡️ Painel dos mediadores'),
        seletorCanal('p:enviar:ranking', '⚔︎ Ranking'),
        linha(voltar())], aviso);
    if (secao === 'dados') return tela('💾 Dados', 'Baixe um backup das configurações ou reinicie o ranking (os saldos são mantidos).', [
        linha(botao('p:backup', 'Baixar backup', ButtonStyle.Primary, '📥'), botao('p:zerar', 'Zerar ranking', ButtonStyle.Danger, '⚠️'), voltar())], aviso);
    return telaInicio(aviso);
}

function painelCentral() {
    const vars = { org: cfg('nome_org') };
    return {
        embeds: [comBanner(painel(preencher(cfg('central_titulo'), vars), preencher(cfg('central_descricao'), vars)), 'imagem_central')],
        components: [
            linha(botaoCfg('c:perfil', 'btn_perfil', ButtonStyle.Primary), botaoCfg('c:ranking', 'btn_ranking', ButtonStyle.Primary), botaoCfg('c:diario', 'btn_diario', ButtonStyle.Success)),
            linha(botaoCfg('c:loja', 'btn_loja'), botaoCfg('c:roleta', 'btn_roleta'), botaoCfg('c:resgate', 'btn_resgate')),
            ...(ativo('pix_ativo') ? [linha(botaoCfg('x:abrir', 'btn_pix', ButtonStyle.Success))] : [])
        ]
    };
}

function modal(id, titulo, campos) {
    return new ModalBuilder().setCustomId(id).setTitle(titulo.slice(0, 45)).addComponents(campos.map(([cid, rotulo, extra = {}]) => {
        const t = new TextInputBuilder().setCustomId(cid).setLabel(rotulo.slice(0, 45))
            .setStyle(extra.longo ? TextInputStyle.Paragraph : TextInputStyle.Short)
            .setRequired(extra.obrigatorio ?? true).setMaxLength(extra.max ?? 100);
        if (extra.valor !== undefined && extra.valor !== null && extra.valor !== '') t.setValue(String(extra.valor).slice(0, extra.max ?? 100));
        return linha(t);
    }));
}
const modalGrupo = grupo => modal(`m:grupo:${grupo}`, GRUPOS[grupo].nome, GRUPOS[grupo].campos.map(([chave, rotulo, tipo]) =>
    [chave, rotulo, { valor: cfg(chave), obrigatorio: false, longo: tipo === 'longo' || tipo === 'regras', max: tipo === 'longo' ? 1000 : tipo === 'curto' ? 80 : 300 }]));
const modalItem = (id, ent, atual = {}) => modal(id, ENTIDADES[ent].titulo, ENTIDADES[ent].campos.map(([k, r, , obrigatorio]) =>
    [k, r, { valor: atual[k], obrigatorio, max: k === 'emoji' ? 60 : 80 }]));

function cargoValido(i, id) {
    // Permite selecionar qualquer cargo existente, inclusive o cargo de verificado.
    // @everyone continua bloqueado porque não pode ser atribuído individualmente.
    const cargo = i.guild.roles.cache.get(id);
    return Boolean(cargo && cargo.id !== i.guild.id);
}
const CARGO_RECUSADO = '❌ Selecione um cargo válido. O @everyone não pode ser distribuído.';

// Atualiza (ou republica) a mensagem de uma fila
async function publicarFila(guild, id, novoCanal) {
    const f = buscarFila(id);
    const antigo = f.canal ? await guild.channels.fetch(f.canal).catch(() => null) : null;
    const msg = antigo && f.mensagem ? await antigo.messages.fetch(f.mensagem).catch(() => null) : null;
    if (msg && (!novoCanal || novoCanal === f.canal)) return msg.edit(painelFila(f));
    const destino = await guild.channels.fetch(novoCanal || f.canal);
    const nova = await destino.send(painelFila(f));
    db.prepare('UPDATE filas SET canal = ?, mensagem = ? WHERE id = ?').run(destino.id, nova.id, id);
    await msg?.delete().catch(() => {});
}

async function acaoPainel(i, acao, a, b) {
    const valor = i.values?.[0];
    const mostrar = t => i.update(t);
    switch (acao) {
        case 'ir': return mostrar(telaSecao(a ?? valor, undefined, i));
        case 'mais': return mostrar(telaInicio(undefined, true));
        case 'menos': return mostrar(telaInicio());
        case 'permcargo': case 'permsalvar': case 'sel': case 'alternar': case 'raidmanual': case 'postar':
            return acaoNova(i, acao, a, b);
        case 'grupo': return mostrar(telaGrupo(valor));
        case 'editar': return i.showModal(modalGrupo(a));
        case 'padrao':
            GRUPOS[a].campos.forEach(([k]) => apagarAjuste(k));
            atualizarStatus();
            return mostrar(telaGrupo(a, '♻️ Padrão restaurado.'));
        case 'ligar':
            gravar(a, ativo(a) ? 'não' : 'sim');
            return mostrar(telaSecao('sistemas'));
        case 'definir':
            if (!ehSuper(i)) return privado(i, '❌ Só o dono ou um Administrador.');
            gravar(a, valor ?? ''); // vazio = não definido (ignora a variável da Railway)
            return mostrar(telaSecao('canais', '✅ Salvo.'));
        case 'abrir': return mostrar(telaItem(a, valor));
        case 'novo':
            if (!ENTIDADES[a].cargoObrigatorio) return i.showModal(modalItem(`m:novo:${a}:0`, a));
            return mostrar(tela(ENTIDADES[a].titulo, 'Primeiro escolha o **cargo** que será entregue.', [seletorCargo(`p:escolhido:${a}`, 'Cargo'), linha(voltar(a))]));
        case 'escolhido':
            if (!cargoValido(i, valor)) return privado(i, CARGO_RECUSADO);
            return i.showModal(modalItem(`m:novo:${a}:${valor}`, a));
        case 'alterar': {
            const x = db.prepare(`SELECT * FROM ${a} WHERE rowid = ?`).get(b);
            return x ? i.showModal(modalItem(`m:alterar:${a}:${b}`, a, x)) : mostrar(telaEntidade(a));
        }
        case 'cargo':
            if (valor && !cargoValido(i, valor)) return privado(i, CARGO_RECUSADO);
            db.prepare(`UPDATE ${a} SET cargo_id = ? WHERE rowid = ?`).run(valor ?? null, b);
            return mostrar(telaItem(a, b, '✅ Cargo atualizado.'));
        case 'remover':
            db.prepare(`DELETE FROM ${a} WHERE rowid = ?`).run(b);
            return mostrar(telaEntidade(a, '🗑️ Removido.'));
        case 'fila': return mostrar(telaFila(valor));
        case 'novafila':
            return i.showModal(modal(`m:novafila:${valor}`, '➕ Criar filas', [
                ['modo', 'Modo (ex: 1v1, 4v4)', { max: 20 }], ['plataforma', 'Plataforma (Mobile, Emulador, Misto)', { max: 20 }],
                ['valores', 'Entradas separadas por vírgula', { valor: '10,25,50' }],
                ['titulo', 'Título (opcional)', { obrigatorio: false }],
                ['regras', 'Regras com ; (vazio = padrão)', { obrigatorio: false, max: 300 }]]));
        case 'editarfila': {
            const f = buscarFila(a);
            if (!f) return mostrar(telaFilas());
            return i.showModal(modal(`m:editarfila:${a}`, `Fila #${a}`, [
                ['modo', 'Modo', { valor: f.modo, max: 20 }], ['plataforma', 'Plataforma', { valor: f.plataforma, max: 20 }],
                ['valores', 'Entrada em moedas', { valor: f.valor, max: 7 }],
                ['titulo', 'Título (opcional)', { valor: f.titulo, obrigatorio: false }],
                ['regras', 'Regras separadas por ;', { valor: JSON.parse(f.regras).map(r => `${r.emoji ? `${r.emoji} ` : ''}${r.nome}`).join('; '), max: 400 }]]));
        }
        case 'mover':
            await i.deferUpdate();
            jogadoresNaFila.delete(Number(a));
            await publicarFila(i.guild, a, valor);
            return i.editReply(telaFila(a, '📢 Fila publicada.'));
        case 'apagarfila': {
            await i.deferUpdate();
            const f = buscarFila(a);
            if (f?.canal) {
                const canal = await i.guild.channels.fetch(f.canal).catch(() => null);
                const msg = await canal?.messages.fetch(f.mensagem).catch(() => null);
                await msg?.delete().catch(() => {});
            }
            db.prepare('DELETE FROM filas WHERE id = ?').run(a);
            jogadoresNaFila.delete(Number(a));
            return i.editReply(telaFilas('🗑️ Fila apagada.'));
        }
        case 'mediador': {
            const removido = db.prepare('DELETE FROM mediadores WHERE id = ?').run(valor).changes;
            if (!removido) db.prepare('INSERT INTO mediadores (id) VALUES (?)').run(valor);
            return mostrar(telaSecao('mediadores', removido ? `➖ <@${valor}> removido.` : `➕ <@${valor}> autorizado. Falta clicar em ENTRAR no painel.`));
        }
        case 'pausar':
            db.prepare('UPDATE mediadores SET ativo = 0').run();
            return mostrar(telaSecao('mediadores', '💤 Todos pausados.'));
        case 'canalpix':
            gravar('canal_adm_id', valor);
            return mostrar(telaSecao('pixadm', '✅ Canal salvo. Agora clique em publicar.'));
        case 'tirarpix': {
            const removido = db.prepare('DELETE FROM pix_adm WHERE id = ?').run(valor).changes;
            return mostrar(telaSecao('pixadm', removido ? `🗑️ Registro de <@${valor}> removido.` : '⚠️ Essa pessoa não tem registro.'));
        }
        case 'pubpix': {
            await i.deferUpdate();
            const id = cfg('canal_adm_id');
            const canal = id ? await i.guild.channels.fetch(id).catch(() => null) : null;
            const enviado = await canal?.send(painelRegistroPix()).catch(() => null);
            return i.editReply(telaSecao('pixadm', enviado ? `✅ Painel publicado em <#${id}>.`
                : '❌ Não consegui publicar. Confira o canal e se o bot pode ver, enviar mensagens e inserir links nele.'));
        }
        case 'enviar': {
            await i.deferUpdate();
            const paineis = { central: painelCentral, mediadores: painelMediadores, ranking: () => ranking() };
            const canal = await i.guild.channels.fetch(valor);
            await canal.send(paineis[a]());
            return i.editReply(telaSecao('publicar', `✅ Enviado em <#${valor}>.`));
        }
        case 'backup': {
            const dados = Object.fromEntries(['ajustes', 'loja', 'premios', 'ranks', 'filas', 'pix_adm', 'permissoes', 'avisos'].map(t => [t, db.prepare(`SELECT * FROM ${t}`).all()]));
            return privado(i, '📥 Backup das configurações:', { files: [new AttachmentBuilder(Buffer.from(JSON.stringify(dados, null, 2)), { name: 'backup.json' })] });
        }
        case 'zerar':
            return mostrar(tela('⚠️ Zerar ranking?', 'Vitórias, derrotas e sequências de **todos** voltam a zero. Não tem como desfazer.',
                [linha(botao('p:confirmarzerar', 'Sim, zerar', ButtonStyle.Danger), voltar('dados'))]));
        case 'confirmarzerar':
            if (!ehDono(i)) return privado(i, '❌ Só o dono pode zerar o ranking.');
            db.prepare('UPDATE usuarios SET wins = 0, loses = 0, streak = 0').run();
            return mostrar(telaSecao('dados', '✅ Ranking zerado.'));
    }
}

async function modalPainel(i, tipo, a, b) {
    const ler = c => i.fields.getTextInputValue(c).trim();

    if (tipo === 'grupo') {
        const erros = [];
        for (const [chave, rotulo, t] of GRUPOS[a].campos) {
            let v = ler(chave);
            if (['bool', 'status', 'acao'].includes(t)) v = v.toLowerCase().replace(/^nao$/, 'não');
            if (!v) apagarAjuste(chave);
            else if (!validar(t, v)) erros.push(rotulo);
            else gravar(chave, v);
        }
        atualizarStatus();
        return i.update(telaGrupo(a, erros.length ? `⚠️ Salvo, menos os campos inválidos: **${erros.join(', ')}**` : '✅ Salvo!'));
    }

    if (tipo === 'novo' || tipo === 'alterar') {
        const dados = {};
        for (const [k, rotulo, t, obrigatorio, padrao] of ENTIDADES[a].campos) {
            const v = ler(k);
            if (!v && !obrigatorio) { dados[k] = padrao ?? null; continue; }
            const ok = t === 'num' ? /^\d{1,7}$/.test(v) : t === 'peso' ? /^[1-9]\d{0,6}$/.test(v) : t === 'estoque' ? /^(-1|\d{1,7})$/.test(v) : !!v;
            if (!ok) return privado(i, `❌ Valor inválido em **${rotulo}**.`);
            dados[k] = t === 'texto' ? v : Number(v);
        }
        if (a === 'ranks') {
            const outro = db.prepare('SELECT rowid AS rid FROM ranks WHERE vitorias = ?').get(dados.vitorias);
            if (outro && (tipo === 'novo' || String(outro.rid) !== b)) return privado(i, '❌ Já existe um cargo para essa quantidade de vitórias.');
        }
        if (tipo === 'novo') {
            if (b !== '0') { if (!cargoValido(i, b)) return privado(i, CARGO_RECUSADO); dados.cargo_id = b; }
            const chaves = Object.keys(dados);
            const { lastInsertRowid } = db.prepare(`INSERT INTO ${a} (${chaves.join(', ')}) VALUES (${chaves.map(() => '?').join(', ')})`).run(...Object.values(dados));
            // rank usa "vitorias" como chave, que é o próprio rowid
            return i.update(telaItem(a, lastInsertRowid, '✅ Adicionado!'));
        }
        db.prepare(`UPDATE ${a} SET ${Object.keys(dados).map(k => `${k} = ?`).join(', ')} WHERE rowid = ?`).run(...Object.values(dados), b);
        return i.update(telaItem(a, a === 'ranks' ? dados.vitorias : b, '✅ Atualizado!'));
    }

    if (tipo === 'novafila' || tipo === 'editarfila') {
        const modo = ler('modo'), plataforma = ler('plataforma'), titulo = ler('titulo') || null;
        const valores = ler('valores').split(',').map(v => v.trim());
        if (valores.length > (tipo === 'novafila' ? 10 : 1) || !valores.every(v => /^\d{1,7}$/.test(v))) return privado(i, '❌ Use números inteiros (até 10). Ex: `10,25,50`');
        const chave = /misto/i.test(plataforma) ? 'regras_misto' : /^1\s*[vx]\s*1$/i.test(modo) ? 'regras_1v1' : 'regras_equipe';
        const regras = JSON.stringify(lerRegras(ler('regras') || cfg(chave)));
        if (regras === '[]') return privado(i, '❌ Informe ao menos uma regra.');
        await i.deferUpdate();
        if (tipo === 'novafila') {
            for (const v of valores) {
                const { lastInsertRowid } = db.prepare('INSERT INTO filas (titulo, modo, plataforma, valor, regras) VALUES (?, ?, ?, ?, ?)').run(titulo, modo, plataforma, Number(v), regras);
                try { await publicarFila(i.guild, lastInsertRowid, a); }
                catch (e) { db.prepare('DELETE FROM filas WHERE id = ?').run(lastInsertRowid); throw e; }
            }
            return i.editReply(telaFilas(`✨ Filas publicadas em <#${a}>.`));
        }
        db.prepare('UPDATE filas SET titulo = ?, modo = ?, plataforma = ?, valor = ?, regras = ? WHERE id = ?').run(titulo, modo, plataforma, Number(valores[0]), regras, a);
        jogadoresNaFila.delete(Number(a));
        await publicarFila(i.guild, a);
        return i.editReply(telaFila(a, '✅ Fila atualizada.'));
    }
}

// =====================================================================
// 13. PERMISSÕES POR CARGO
// =====================================================================
const PERMISSOES = {
    painel: '⚙️ Usar o /painel', mediador: '🛡️ Mediar arenas', pix: '🏷️ Registrar PIX', ticket: '✧ Atender tickets',
    banir: '🔨 Banir e desbanir', expulsar: '👢 Expulsar', silenciar: '🔇 Silenciar', avisar: '⚠️ Avisar',
    limpar: '🧹 Limpar mensagens', canais: '🔒 Trancar canal e modo lento', raid: '🚨 Controlar modo raid',
    imune: '🧿 Ignorar filtro de spam e links', confiavel: '🤝 Confiável no anti-nuke'
};
// Dono do bot, dono do servidor, Administrador e cargo de ADM podem tudo
function membroPode(guild, userId, membro, perm) {
    if (userId === ENV.donoId || userId === guild?.ownerId) return true;
    if (membro?.permissions?.has?.(PermissionFlagsBits.Administrator)) return true;
    const cargos = membro?.roles?.cache;
    if (!cargos) return false;
    if (cfg('cargo_admin_id') && cargos.has(cfg('cargo_admin_id'))) return true;
    if (['mediador', 'pix'].includes(perm) && cfg('cargo_mediador_id') && cargos.has(cfg('cargo_mediador_id'))) return true;
    return db.prepare('SELECT cargo_id FROM permissoes WHERE perm = ?').all(perm).some(r => cargos.has(r.cargo_id));
}
const pode = (i, perm) => ehAdmin(i) || membroPode(i.guild, i.user.id, i.member, perm);
// Mudanças sensíveis (permissões, canais e cargos) ficam só com quem manda no servidor
const ehSuper = i => ehDono(i) || i.user.id === i.guild?.ownerId || !!i.memberPermissions?.has(PermissionFlagsBits.Administrator);
const cargosCom = perm => db.prepare('SELECT cargo_id FROM permissoes WHERE perm = ?').all(perm).map(r => r.cargo_id);

async function registrarModeracao(guild, titulo, descricao, cor = 'cor_destaque') {
    const id = cfg('canal_mod_id') || cfg('canal_logs_id');
    if (!id) return;
    const canal = await guild.channels.fetch(id).catch(() => null);
    await canal?.send({ embeds: [painel(titulo, descricao, cor)], allowedMentions: { parse: [] } }).catch(() => {});
}

// =====================================================================
// 14. VERIFICAÇÃO
// =====================================================================
const codigos = new Map(); // userId -> { codigo, expira }
const diasDeConta = u => (Date.now() - (u.createdTimestamp ?? 0)) / 86400000;

function idsDoPainel(mensagem) {
    return (mensagem.components || []).flatMap(linha => (linha.components || []).map(c => c.customId || c.custom_id).filter(Boolean));
}
function mensagemEhPainel(mensagem, tipo) {
    if (!mensagem || mensagem.author?.id !== bot.user?.id) return false;
    const ids = idsDoPainel(mensagem);
    return tipo === 'tickets' ? ids.some(id => id.startsWith('t:abrir:')) : ids.includes('v:verificar');
}
async function localizarPainelNoCanal(canal, tipo) {
    const mensagens = await canal.messages.fetch({ limit: 100 }).catch(() => null);
    if (!mensagens) return null;
    return mensagens.find(m => mensagemEhPainel(m, tipo)) || null;
}
async function publicarOuAtualizarPainel(guild, canal, tipo, payload) {
    const salvo = db.prepare('SELECT * FROM paineis_publicados WHERE guild_id = ? AND tipo = ?').get(guild.id, tipo);
    let canalAntigo = null, mensagemAntiga = null;
    if (salvo) {
        canalAntigo = await guild.channels.fetch(salvo.canal_id).catch(() => null);
        if (canalAntigo?.isTextBased?.()) mensagemAntiga = await canalAntigo.messages.fetch(salvo.mensagem_id).catch(() => null);
    }
    // Migra automaticamente painéis publicados por versões anteriores, que ainda não tinham registro.
    if (!mensagemAntiga) mensagemAntiga = await localizarPainelNoCanal(canal, tipo);
    if (mensagemAntiga && mensagemAntiga.channelId === canal.id) {
        const atualizada = await mensagemAntiga.edit({ ...payload, content: '' });
        db.prepare(`INSERT INTO paineis_publicados (guild_id, tipo, canal_id, mensagem_id, atualizado_em)
            VALUES (?, ?, ?, ?, ?) ON CONFLICT(guild_id, tipo) DO UPDATE SET canal_id=excluded.canal_id,
            mensagem_id=excluded.mensagem_id, atualizado_em=excluded.atualizado_em`)
            .run(guild.id, tipo, canal.id, atualizada.id, Date.now());
        return { mensagem: atualizada, atualizou: true };
    }
    const enviada = await canal.send({ ...payload, content: '' });
    db.prepare(`INSERT INTO paineis_publicados (guild_id, tipo, canal_id, mensagem_id, atualizado_em)
        VALUES (?, ?, ?, ?, ?) ON CONFLICT(guild_id, tipo) DO UPDATE SET canal_id=excluded.canal_id,
        mensagem_id=excluded.mensagem_id, atualizado_em=excluded.atualizado_em`)
        .run(guild.id, tipo, canal.id, enviada.id, Date.now());
    // Só remove o painel antigo depois que a nova publicação foi enviada e registrada.
    if (mensagemAntiga && mensagemAntiga.channelId !== canal.id) await mensagemAntiga.delete().catch(() => {});
    else if (salvo && canalAntigo && canalAntigo.id !== canal.id) {
        const antiga = await canalAntigo.messages.fetch(salvo.mensagem_id).catch(() => null);
        if (antiga) await antiga.delete().catch(() => {});
    }
    return { mensagem: enviada, atualizou: false };
}

function painelVerificacao() {
    return {
        embeds: [comBanner(painel(cfg('verif_titulo'), cfg('verif_descricao'), 'cor_sucesso'))],
        components: garantirCustomIdsUnicos([linha(botaoCfg('v:verificar', 'verif_botao', ButtonStyle.Success))])
    };
}

async function entregarVerificacao(i) {
    const cargo = cfg('cargo_verificado_id');
    if (!cargoValido(i, cargo)) return privado(i, '❌ O cargo de verificado não está configurado ou não é seguro. Avise um ADM.');
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const r = await darCargo(i, cargo);
    if (r === 'erro') return i.editReply(ERRO_CARGO);
    const antigo = cfg('cargo_naoverificado_id');
    if (antigo) {
        const membro = await i.guild.members.fetch({ user: i.user.id, force: true });
        if (membro.roles.cache.has(antigo)) await membro.roles.remove(antigo).catch(() => {});
    }
    if (r === 'ok') registrarModeracao(i.guild, '✅ Membro verificado', `<@${i.user.id}>`, 'cor_sucesso');
    return i.editReply(r === 'ok' ? '✅ Verificação concluída!' : '✅ Você já está verificado.');
}

async function acaoVerificacao(i, acao) {
    if (!ativo('verif_ativa')) return privado(i, cfg('msg_manutencao'));
    const minimo = num('verif_idade_min');
    if (diasDeConta(i.user) < minimo) return privado(i, `❌ Sua conta precisa ter pelo menos ${minimo} dia(s).`);
    if (acao === 'verificar') {
        if (!ativo('verif_captcha')) return entregarVerificacao(i);
        const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        const codigo = Array.from({ length: 5 }, () => letras[randomInt(letras.length)]).join('');
        codigos.set(i.user.id, { codigo, expira: Date.now() + 120000 });
        return i.showModal(modal('v:codigo', 'Verificação', [['codigo', `Digite o código: ${codigo}`, { max: 5 }]]));
    }
    if (acao === 'codigo') {
        const salvo = codigos.get(i.user.id);
        codigos.delete(i.user.id);
        if (!salvo || Date.now() > salvo.expira || i.fields.getTextInputValue('codigo').trim().toUpperCase() !== salvo.codigo) {
            return privado(i, '❌ Código errado ou expirado. Clique no botão novamente.');
        }
        return entregarVerificacao(i);
    }
}

// =====================================================================
// 15. TICKETS
// =====================================================================
const abrindoTicket = new Set();
const buscarTicket = canal => db.prepare("SELECT * FROM tickets WHERE canal = ? AND estado = 'aberto'").get(canal);
const fecharRegistro = canal => db.prepare("UPDATE tickets SET estado = 'fechado' WHERE canal = ?").run(canal);

function painelTickets() {
    return {
        embeds: [comBanner(painel(cfg('ticket_titulo'), cfg('ticket_descricao')))],
        components: garantirCustomIdsUnicos([linha(...lerRegras(cfg('ticket_categorias')).map((c, n) => botao(`t:abrir:${n}`, c.nome, ButtonStyle.Primary, c.emoji)))])
    };
}

async function abrirTicket(i, indice) {
    if (!ativo('ticket_ativo')) return privado(i, cfg('msg_manutencao'));
    const tipo = lerRegras(cfg('ticket_categorias'))[indice];
    if (!tipo) return privado(i, '❌ Essa opção mudou. Peça a um ADM para publicar o painel novamente.');
    if (abrindoTicket.has(i.user.id)) return privado(i, '⏳ Seu ticket está sendo criado.');
    abrindoTicket.add(i.user.id);
    try {
        await i.deferReply({ flags: MessageFlags.Ephemeral });
        const abertos = [];
        for (const t of db.prepare("SELECT canal FROM tickets WHERE autor = ? AND estado = 'aberto'").all(i.user.id)) {
            // Só considera fechado se o Discord disser que o canal não existe
            const existe = await i.guild.channels.fetch(t.canal).catch(e => e.code === 10003 ? null : true);
            if (existe) abertos.push(t.canal); else fecharRegistro(t.canal);
        }
        if (abertos.length >= Math.max(num('ticket_max'), 1)) return await i.editReply(`⚠️ Você já tem ticket aberto: <#${abertos[0]}>`);

        const eu = await i.guild.members.fetchMe();
        if (!eu.permissions.has(PermissionFlagsBits.ManageChannels))
            return await i.editReply('❌ Não consigo criar o ticket: dê ao cargo do bot a permissão **Gerenciar canais** no servidor.');
        const categoriaId = cfg('ticket_categoria_id') || undefined;
        if (categoriaId) {
            const categoria = await i.guild.channels.fetch(categoriaId).catch(() => null);
            if (!categoria || categoria.type !== ChannelType.GuildCategory)
                return await i.editReply('❌ A categoria configurada para tickets não existe ou não é uma categoria. Selecione-a novamente no /painel.');
            const categoriaPerms = categoria.permissionsFor(bot.user);
            if (!categoriaPerms?.has(PermissionFlagsBits.ViewChannel) || !categoriaPerms?.has(PermissionFlagsBits.ManageChannels))
                return await i.editReply('❌ O bot precisa de **Ver canal** e **Gerenciar canais** na categoria de tickets.');
        }
        const ver = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks];
        const equipe = [...new Set([cfg('cargo_admin_id'), ...cargosCom('ticket')])].filter(id => id && id !== i.guild.id && i.guild.roles.cache.has(id)).slice(0, 20);
        let canal;
        try { canal = await i.guild.channels.create({
            name: `ticket-${i.user.username ?? i.user.id}`.slice(0, 100), type: ChannelType.GuildText,
            parent: categoriaId,
            permissionOverwrites: [
                { id: i.guild.id, deny: [PermissionFlagsBits.ViewChannel] },
                { id: i.user.id, type: 1, allow: ver },
                ...equipe.map(id => ({ id, allow: ver })),
                { id: bot.user.id, type: 1, allow: [...ver, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.EmbedLinks] }
            ]
        }); } catch (e) {
            console.error('Falha ao criar ticket DJ-CS:', e);
            return await i.editReply(e.code === 50013
                ? '❌ O Discord negou a criação do canal. Confira **Gerenciar canais** e as permissões da categoria de tickets.'
                : `❌ Não consegui criar o canal do ticket (erro Discord ${e.code || 'desconhecido'}). Confira a categoria e as permissões do bot.`);
        }
        db.prepare("INSERT INTO tickets (canal, autor, tipo, aberto, estado) VALUES (?, ?, ?, ?, 'aberto')").run(canal.id, i.user.id, tipo.nome, Date.now());
        await canal.send({
            content: `<@${i.user.id}> ${equipe.map(id => `<@&${id}>`).join(' ')}`.slice(0, 2000),
            embeds: [painel(`✧ ${tipo.nome}`, cfg('ticket_abertura'))],
            components: garantirCustomIdsUnicos([
                linha(botao('t:assumir', 'Assumir', ButtonStyle.Success, '🙋'), botao('t:fechar', 'Fechar', ButtonStyle.Danger, '🔒')),
                linha(new UserSelectMenuBuilder().setCustomId('t:add').setPlaceholder('Equipe: adicionar alguém ao ticket'))
            ])
        });
        return await i.editReply(`✅ Ticket criado: <#${canal.id}>`);
    } finally { abrindoTicket.delete(i.user.id); }
}

async function gerarTranscricao(canal) {
    const todas = [];
    let antes;
    while (todas.length < 1000) {
        const lote = [...(await canal.messages.fetch({ limit: 100, before: antes })).values()];
        todas.push(...lote);
        if (lote.length < 100) break;
        antes = lote.at(-1).id;
    }
    return todas.reverse().map(m => `[${new Date(m.createdTimestamp).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}] ${m.author?.tag ?? '?'}: ${m.content || ''}${[...(m.attachments?.values() ?? [])].map(a => ` ${a.url}`).join('')}`).join('\n') || 'Sem mensagens.';
}

async function acaoTicket(i, acao, arg) {
    if (acao === 'abrir') return abrirTicket(i, Number(arg));
    const t = buscarTicket(i.channelId);
    if (!t) return privado(i, '❌ Este ticket já foi fechado.');
    const equipe = pode(i, 'ticket');
    if (acao === 'fechar') {
        if (!equipe && i.user.id !== t.autor) return privado(i, '🚫 Sem permissão.');
        return privado(i, 'Fechar este ticket? O canal será apagado.', { components: [linha(botao('t:confirmar', 'Sim, fechar', ButtonStyle.Danger, '🔒'))] });
    }
    if (acao === 'confirmar') {
        if (!equipe && i.user.id !== t.autor) return privado(i, '🚫 Sem permissão.');
        await i.deferReply({ flags: MessageFlags.Ephemeral });
        const destino = cfg('ticket_logs_id') || cfg('canal_logs_id');
        if (destino) {
            try {
                const texto = await gerarTranscricao(i.channel);
                const canal = await i.guild.channels.fetch(destino);
                await canal.send({
                    content: `✧ Ticket de <@${t.autor}> (${t.tipo}) fechado por <@${i.user.id}>.`, allowedMentions: { parse: [] },
                    files: [new AttachmentBuilder(Buffer.from(texto), { name: `ticket-${t.autor}.txt` })]
                });
            } catch (e) {
                console.error('Erro na transcrição:', e);
                return i.editReply('❌ Não consegui salvar a transcrição, então o ticket continua aberto. Confira o canal de logs e as permissões do bot.');
            }
        }
        fecharRegistro(t.canal);
        await i.editReply('🔒 Fechando em 5 segundos.');
        return agendarExclusao(i.channel, 5);
    }
    if (!equipe) return privado(i, '🚫 Apenas a equipe de atendimento.');
    if (acao === 'assumir') {
        if (t.assumido) return privado(i, `⚠️ Já assumido por <@${t.assumido}>.`);
        db.prepare('UPDATE tickets SET assumido = ? WHERE canal = ?').run(i.user.id, t.canal);
        return i.reply({ content: `🙋 <@${i.user.id}> assumiu este atendimento.` });
    }
    if (acao === 'add') {
        await i.channel.permissionOverwrites.edit(i.users?.get(i.values[0]) ?? i.values[0], { ViewChannel: true, SendMessages: true, ReadMessageHistory: true });
        return i.reply({ content: `➕ <@${i.values[0]}> foi adicionado ao ticket.` });
    }
}

// =====================================================================
// 16. MODERAÇÃO
// =====================================================================
const mod = (nome, desc) => cmd(nome, desc);
const comUsuario = (c, obrigatorio = true) => c.addUserOption(o => o.setName('usuario').setDescription('Quem').setRequired(obrigatorio));
const comMotivo = c => c.addStringOption(o => o.setName('motivo').setDescription('Motivo').setMaxLength(400));
const COMANDOS_MOD = [
    comMotivo(comUsuario(mod('banir', '🔨 Banir um usuário'))).addIntegerOption(o => o.setName('apagar_dias').setDescription('Apagar mensagens dos últimos dias (0 a 7)').setMinValue(0).setMaxValue(7)),
    comMotivo(mod('desbanir', '🔓 Desbanir pelo ID').addStringOption(o => o.setName('id').setDescription('ID do usuário').setRequired(true))),
    comMotivo(comUsuario(mod('expulsar', '👢 Expulsar um membro'))),
    comMotivo(comUsuario(mod('silenciar', '🔇 Silenciar um membro'))
        .addStringOption(o => o.setName('tempo').setDescription('Ex: 10m, 2h, 7d (máximo 28d)').setRequired(true))),
    comMotivo(comUsuario(mod('dessilenciar', '🔊 Remover o silêncio'))),
    comMotivo(comUsuario(mod('avisar', '⚠️ Dar um aviso'))),
    comUsuario(mod('avisos', '📋 Ver os avisos de um membro')),
    comUsuario(mod('limparavisos', '♻️ Apagar os avisos de um membro')),
    comUsuario(mod('limpar', '🧹 Apagar mensagens deste canal')
        .addIntegerOption(o => o.setName('quantidade').setDescription('1 a 100').setRequired(true).setMinValue(1).setMaxValue(100)), false),
    mod('trancar', '🔒 Trancar este canal'),
    mod('destrancar', '🔓 Destrancar este canal'),
    mod('lento', '🐢 Modo lento neste canal').addIntegerOption(o => o.setName('segundos').setDescription('0 desliga').setRequired(true).setMinValue(0).setMaxValue(21600)),
    mod('modraid', '🚨 Ligar ou desligar o modo raid').addStringOption(o => o.setName('estado').setDescription('Ligar ou desligar').setRequired(true)
        .addChoices({ name: 'ligar', value: 'ligar' }, { name: 'desligar', value: 'desligar' }))
];
const PERM_DO_COMANDO = {
    banir: 'banir', desbanir: 'banir', expulsar: 'expulsar', silenciar: 'silenciar', dessilenciar: 'silenciar',
    avisar: 'avisar', avisos: 'avisar', limparavisos: 'avisar', limpar: 'limpar', trancar: 'canais', destrancar: 'canais', lento: 'canais', modraid: 'raid'
};
function lerTempo(texto) {
    const m = /^(\d{1,5})\s*([smhd])$/i.exec(String(texto).trim());
    if (!m) return null;
    const ms = Number(m[1]) * { s: 1000, m: 60000, h: 3600000, d: 86400000 }[m[2].toLowerCase()];
    return ms > 0 && ms <= 28 * 86400000 ? ms : null;
}
// Respeita a hierarquia: ninguém pune cargo igual ou acima do seu
function bloqueio(i, id, membro) {
    if (id === i.user.id) return '❌ Você não pode usar isso em si mesmo.';
    if (id === bot.user?.id || id === ENV.donoId || id === i.guild.ownerId) return '❌ Esse usuário é protegido.';
    if (membro && i.user.id !== ENV.donoId && i.user.id !== i.guild.ownerId
        && i.member.roles.highest.comparePositionTo(membro.roles.highest) <= 0) return '❌ Esse membro tem cargo igual ou acima do seu.';
    return null;
}

const punicoes = new Map(); // moderador -> [timestamps]
function excedeuLimite(i) {
    if (i.user.id === ENV.donoId || i.user.id === i.guild.ownerId || cargosCom('confiavel').some(c => i.member?.roles?.cache?.has(c))) return false;
    const agora = Date.now(), janela = Math.max(num('nuke_segundos'), 1) * 1000;
    const lista = (punicoes.get(i.user.id) || []).filter(t => agora - t <= janela);
    if (lista.length >= Math.max(num('nuke_limite'), 2) - 1) return true;
    punicoes.set(i.user.id, [...lista, agora]);
    return false;
}

async function comandoModeracao(i) {
    const nome = i.commandName;
    if (!pode(i, PERM_DO_COMANDO[nome])) return privado(i, '🚫 Seu cargo não tem permissão para este comando.');
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const fim = texto => i.editReply({ content: texto, allowedMentions: { parse: [] } });
    const autor = `<@${i.user.id}>`;

    if (nome === 'modraid') {
        const ligar = i.options.getString('estado') === 'ligar';
        definirRaid(ligar);
        registrarModeracao(i.guild, ligar ? '🚨 Modo raid ligado' : '✅ Modo raid desligado', autor, ligar ? 'cor_erro' : 'cor_sucesso');
        return fim(ligar ? `🚨 Modo raid ligado por ${Math.max(num('raid_duracao'), 1)} minuto(s).` : '✅ Modo raid desligado.');
    }
    if (nome === 'trancar' || nome === 'destrancar') {
        if (!i.channel.permissionOverwrites) return fim('❌ Use em um canal de texto comum.');
        await i.channel.permissionOverwrites.edit(i.guild.id, { SendMessages: nome === 'trancar' ? false : null });
        registrarModeracao(i.guild, nome === 'trancar' ? '🔒 Canal trancado' : '🔓 Canal destrancado', `<#${i.channelId}> por ${autor}`);
        return fim(nome === 'trancar' ? '🔒 Canal trancado.' : '🔓 Canal destrancado.');
    }
    if (nome === 'lento') {
        const s = i.options.getInteger('segundos');
        await i.channel.setRateLimitPerUser(s);
        return fim(s ? `🐢 Modo lento: ${s}s.` : '✅ Modo lento desligado.');
    }
    if (nome === 'limpar') {
        const quantidade = i.options.getInteger('quantidade'), de = i.options.getUser('usuario');
        let msgs = [...(await i.channel.messages.fetch({ limit: 100 })).values()].filter(m => !m.pinned);
        if (de) msgs = msgs.filter(m => m.author.id === de.id);
        const apagadas = await i.channel.bulkDelete(msgs.slice(0, quantidade), true);
        registrarModeracao(i.guild, '🧹 Mensagens apagadas', `${apagadas.size} em <#${i.channelId}> por ${autor}`);
        return fim(`🧹 ${apagadas.size} mensagem(ns) apagada(s). Mensagens com mais de 14 dias não podem ser apagadas assim.`);
    }

    const motivo = i.options.getString('motivo') || 'Sem motivo informado';
    const registro = `${motivo} (por ${i.user.tag ?? i.user.id})`.slice(0, 500);
    if (nome === 'desbanir') {
        const id = i.options.getString('id').trim();
        if (!/^\d{17,20}$/.test(id)) return fim('❌ ID inválido.');
        const ok = await i.guild.bans.remove(id, registro).then(() => true).catch(() => false);
        if (ok) registrarModeracao(i.guild, '🔓 Usuário desbanido', `<@${id}> por ${autor}\n**Motivo:** ${motivo}`);
        return fim(ok ? '✅ Desbanido.' : '❌ Não consegui desbanir. Confira o ID e minhas permissões.');
    }
    const alvo = i.options.getUser('usuario');
    if (nome === 'avisos') {
        const lista = db.prepare('SELECT * FROM avisos WHERE usuario = ? ORDER BY id DESC LIMIT 15').all(alvo.id);
        return fim(lista.map(a => `<t:${Math.floor(a.data / 1000)}:d> <@${a.moderador}>: ${a.motivo.slice(0, 80)}`).join('\n') || '✅ Nenhum aviso.');
    }
    const membro = await i.guild.members.fetch(alvo.id).catch(() => null);
    const erro = bloqueio(i, alvo.id, membro);
    if (erro) return fim(erro);
    if (nome === 'limparavisos') {
        const n = db.prepare('DELETE FROM avisos WHERE usuario = ?').run(alvo.id).changes;
        registrarModeracao(i.guild, '♻️ Avisos apagados', `<@${alvo.id}>: ${n}, por ${autor}`);
        return fim(`♻️ ${n} aviso(s) apagado(s).`);
    }
    if (!membro && nome !== 'banir') return fim('❌ Essa pessoa não está no servidor.');
    const avisarDM = texto => ativo('mod_dm') ? alvo.send?.(texto).catch(() => {}) : undefined;
    // O anti-nuke não enxerga o que o bot faz a pedido de alguém, então o limite vale aqui também
    if ((nome === 'banir' || nome === 'expulsar') && ativo('antinuke_ativo') && excedeuLimite(i)) {
        registrarModeracao(i.guild, '☢️ Limite de punições', `${autor} tentou passar do limite de banimentos e expulsões.`, 'cor_erro');
        return fim('🚫 Muitas punições em pouco tempo. Aguarde. Cargos "confiáveis no anti-nuke" não têm esse limite.');
    }
    let feito;
    if (nome === 'banir') {
        if (membro && !membro.bannable) return fim('❌ Meu cargo precisa estar acima do dele, com permissão de Banir.');
        await avisarDM(`🔨 Você foi banido de **${i.guild.name}**. Motivo: ${motivo}`);
        await i.guild.bans.create(alvo.id, { reason: registro, deleteMessageSeconds: (i.options.getInteger('apagar_dias') ?? 0) * 86400 });
        feito = '🔨 Banido';
    } else if (nome === 'expulsar') {
        if (!membro.kickable) return fim('❌ Meu cargo precisa estar acima do dele, com permissão de Expulsar.');
        await avisarDM(`👢 Você foi expulso de **${i.guild.name}**. Motivo: ${motivo}`);
        await membro.kick(registro);
        feito = '👢 Expulso';
    } else if (nome === 'silenciar' || nome === 'dessilenciar') {
        const ms = nome === 'silenciar' ? lerTempo(i.options.getString('tempo')) : null;
        if (nome === 'silenciar' && !ms) return fim('❌ Tempo inválido. Use `10m`, `2h` ou `7d` (máximo 28d).');
        if (!membro.moderatable) return fim('❌ Não posso moderar esse membro (cargo acima do meu, Administrador ou falta de permissão).');
        await membro.timeout(ms, registro);
        feito = ms ? `🔇 Silenciado (${i.options.getString('tempo')})` : '🔊 Silêncio removido';
    } else if (nome === 'avisar') {
        db.prepare('INSERT INTO avisos (usuario, moderador, motivo, data) VALUES (?, ?, ?, ?)').run(alvo.id, i.user.id, motivo, Date.now());
        const total = db.prepare('SELECT COUNT(*) AS n FROM avisos WHERE usuario = ?').get(alvo.id).n;
        const limite = num('mod_avisos_limite');
        feito = `⚠️ Aviso nº ${total}`;
        await avisarDM(`⚠️ Você recebeu um aviso em **${i.guild.name}**: ${motivo}`);
        if (limite && total % limite === 0 && membro.moderatable) {
            const minutos = Math.min(Math.max(num('mod_avisos_minutos'), 1), 40320);
            const ok = await membro.timeout(minutos * 60000, `Atingiu ${total} avisos`).then(() => true).catch(() => false);
            if (ok) feito += ` • silenciado por ${minutos} min`;
        }
    }
    registrarModeracao(i.guild, feito, `**Membro:** <@${alvo.id}>\n**Responsável:** ${autor}\n**Motivo:** ${motivo}`, 'cor_erro');
    return fim(`${feito}: <@${alvo.id}>`);
}

// =====================================================================
// 17. PROTEÇÃO: ANTI-RAID, FILTRO DE MENSAGENS E ANTI-NUKE
// =====================================================================
const entradas = [];            // { membro, quando }
const mensagens = new Map();    // userId -> [{ msg, quando }]
const acoesNuke = new Map();    // userId -> [timestamps]
const emRaid = () => Number(cfg('raid_ate') || 0) > Date.now();
function definirRaid(ligar) {
    gravar('raid_ate', String(ligar ? Date.now() + Math.max(num('raid_duracao'), 1) * 60000 : 0));
    if (!ligar) entradas.length = 0;
}
async function punirEntrada(membro, motivo) {
    const silenciar = cfg('raid_acao') === 'silenciar';
    const ok = await (silenciar ? membro.timeout(Math.min(Math.max(num('raid_duracao'), 1), 40320) * 60000, motivo) : membro.kick(motivo))
        .then(() => true).catch(() => false);
    // Quem só foi silenciado continua no servidor, então precisa do cargo de não verificado
    const cargo = cfg('cargo_naoverificado_id');
    if (silenciar && cargo && cargoValido({ guild: membro.guild }, cargo)) await membro.roles.add(cargo).catch(() => {});
    registrarModeracao(membro.guild, '🚨 Anti-raid', `<@${membro.id}> ${ok ? (silenciar ? 'silenciado' : 'expulso') : '**não pôde ser punido** (confira meu cargo e permissões)'}: ${motivo}`, 'cor_erro');
}

async function entrouMembro(membro) {
    const guild = membro.guild;
    if (membro.user.bot) {
        if (!ativo('antibot_ativo')) return;
        const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.BotAdd, limit: 5 }).catch(() => null);
        const quem = logs?.entries.find(e => e.targetId === membro.id)?.executorId;
        if (!quem) return registrarModeracao(guild, '⚠️ Anti-bot', `Não descobri quem adicionou <@${membro.id}>. Confira a permissão **Ver registro de auditoria**.`);
        const autor = await guild.members.fetch(quem).catch(() => null);
        if (membroPode(guild, quem, autor, 'confiavel')) return;
        const ok = await membro.kick('Anti-bot: adicionado sem autorização').then(() => true).catch(() => false);
        return registrarModeracao(guild, '🤖 Anti-bot', `Bot <@${membro.id}> adicionado por <@${quem}> ${ok ? 'foi expulso' : '**não pôde ser expulso**'}.`, 'cor_erro');
    }
    if (ativo('antiraid_ativo')) {
        if (diasDeConta(membro.user) < num('raid_idade_min')) return punirEntrada(membro, 'Conta nova demais');
        if (emRaid()) return punirEntrada(membro, 'Entrada durante o modo raid');
        const agora = Date.now(), janela = Math.max(num('raid_segundos'), 1) * 1000;
        while (entradas.length && agora - entradas[0].quando > janela) entradas.shift();
        entradas.push({ membro, quando: agora });
        if (entradas.length >= Math.max(num('raid_entradas'), 2)) {
            definirRaid(true);
            const grupo = entradas.splice(0);
            registrarModeracao(guild, '🚨 RAID DETECTADA', `${grupo.length} entradas em ${janela / 1000}s. Modo raid ligado. Desligue com \`/modraid\`.`, 'cor_erro');
            for (const e of grupo) await punirEntrada(e.membro, 'Entrada em massa');
            return;
        }
    }
    // Cargos ao entrar (sempre conferindo se são seguros)
    for (const chave of ['autorole_id', 'cargo_naoverificado_id']) {
        const cargo = cfg(chave);
        if (cargo && cargoValido({ guild }, cargo)) await membro.roles.add(cargo).catch(e => console.error('Cargo de entrada:', e.message));
    }
    await mensagemMembro(membro, 'canal_boasvindas_id', 'bv_mensagem');
}

async function mensagemMembro(membro, chaveCanal, chaveTexto) {
    if (!ativo('boasvindas_ativa') || !cfg(chaveCanal)) return;
    const canal = await membro.guild.channels.fetch(cfg(chaveCanal)).catch(() => null);
    const texto = preencher(cfg(chaveTexto), { membro: `<@${membro.id}>`, nome: membro.user?.username ?? '', servidor: membro.guild.name, total: membro.guild.memberCount });
    await canal?.send({ embeds: [painel(cfg('bv_titulo'), texto)], content: `<@${membro.id}>`, allowedMentions: { users: chaveTexto === 'bv_mensagem' ? [membro.id] : [] } }).catch(() => {});
}

function motivoFiltro(m) {
    const texto = m.content.toLowerCase();
    if (ativo('antiinvite_ativo') && /(discord\.gg|discord(app)?\.com\/invite|dsc\.gg)\/\s*[\w-]+/i.test(texto)) return 'convite de outro servidor';
    if (ativo('antilink_ativo') && /(https?:\/\/|www\.)\S+/i.test(texto)) return 'link não permitido';
    const mencoes = (texto.match(/<@[!&]?\d+>/g) || []).length;
    if (num('mencoes_max') && mencoes > num('mencoes_max')) return 'excesso de menções';
    const palavras = cfg('palavras_proibidas').split(';').map(p => p.trim().toLowerCase()).filter(Boolean);
    const proibida = palavras.some(p => new RegExp(`(?<![\\p{L}\\p{N}])${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(texto));
    return proibida ? 'palavra proibida' : null;
}

// Devolve true quando a mensagem foi bloqueada
async function filtrarMensagem(m, contarSpam = true) {
    if (!m.guild || !m.author || m.author.bot || m.system || !ativo('automod_ativo')) return false;
    if (m.member?.permissions?.has(PermissionFlagsBits.ManageMessages) || membroPode(m.guild, m.author.id, m.member, 'imune') || membroPode(m.guild, m.author.id, m.member, 'painel')) return false;
    const motivo = motivoFiltro(m);
    if (motivo) {
        const apagou = await m.delete().then(() => true).catch(() => false);
        registrarModeracao(m.guild, '🧱 Filtro', `<@${m.author.id}> em <#${m.channelId}>: ${motivo}${apagou ? '' : ' (**não consegui apagar**)'}`);
        return true;
    }
    const limite = num('spam_msgs');
    if (!contarSpam || limite < 2) return false;
    const agora = Date.now(), janela = Math.max(num('spam_segundos'), 1) * 1000;
    const lista = (mensagens.get(m.author.id) || []).filter(x => agora - x.quando <= janela);
    lista.push({ msg: m, quando: agora });
    mensagens.set(m.author.id, lista);
    if (lista.length < limite) return false;
    mensagens.delete(m.author.id);
    for (const x of lista) await x.msg.delete().catch(() => {});
    const minutos = Math.min(Math.max(num('spam_minutos'), 1), 40320);
    const ok = await m.member?.timeout(minutos * 60000, 'Spam').then(() => true).catch(() => false);
    registrarModeracao(m.guild, '🌊 Anti-spam', `<@${m.author.id}> ${ok ? `silenciado por ${minutos} min` : '**não pôde ser silenciado**'}.`, 'cor_erro');
    return true;
}

const ACOES_NUKE = [AuditLogEvent.ChannelDelete, AuditLogEvent.RoleDelete, AuditLogEvent.MemberBanAdd, AuditLogEvent.MemberKick, AuditLogEvent.WebhookCreate];
async function auditoria(entry, guild) {
    if (!ativo('antinuke_ativo') || !ACOES_NUKE.includes(entry.action)) return;
    const id = entry.executorId;
    if (!id || id === bot.user?.id || id === guild.ownerId || id === ENV.donoId) return;
    const agora = Date.now(), janela = Math.max(num('nuke_segundos'), 1) * 1000;
    const lista = (acoesNuke.get(id) || []).filter(t => agora - t <= janela);
    lista.push(agora);
    acoesNuke.set(id, lista);
    if (lista.length < Math.max(num('nuke_limite'), 2)) return;
    const membro = await guild.members.fetch(id).catch(() => null);
    // Cargo de ADM não livra ninguém aqui: só quem recebeu "confiável"
    if (!membro || cargosCom('confiavel').some(c => membro.roles.cache.has(c))) return;
    acoesNuke.delete(id);
    let resultado;
    if (membro.user.bot) {
        resultado = await membro.kick('Anti-nuke').then(() => 'bot expulso').catch(() => null);
    }
    if (!resultado) {
        const perigosos = membro.roles.cache.filter(r => r.id !== guild.id && r.editable && PERMISSOES_PERIGOSAS.some(p => r.permissions.has(p)));
        const sobrou = membro.roles.cache.some(r => r.id !== guild.id && !r.editable && PERMISSOES_PERIGOSAS.some(p => r.permissions.has(p)));
        const ok = !perigosos.size || await membro.roles.remove([...perigosos.keys()], 'Anti-nuke').then(() => true).catch(() => false);
        resultado = ok && !sobrou ? `${perigosos.size} cargo(s) de risco removido(s)` : '**não consegui remover todos os cargos**: suba meu cargo e confira Gerenciar Cargos';
    }
    await registrarModeracao(guild, '☢️ ANTI-NUKE', `<@${id}> fez ${lista.length} ações destrutivas em ${janela / 1000}s.\n${resultado}. <@${guild.ownerId}>, verifique o servidor.`, 'cor_erro');
}

// =====================================================================
// 18. TELAS NOVAS DO /painel
// =====================================================================
const alternador = (chave, rotulo, secao) => botao(`p:alternar:${chave}:${secao}`, rotulo, ativo(chave) ? ButtonStyle.Success : ButtonStyle.Danger, ativo(chave) ? '🟢' : '🔴');
const atual = (chave, prefixo) => cfg(chave) ? `<${prefixo}${cfg(chave)}>` : '*não definido*';
const escolherCanal = (chave, secao, texto, tipo) => seletorCanal(`p:sel:${chave}:${secao}`, texto, tipo, 0);
const escolherCargo = (chave, secao, texto) => seletorCargo(`p:sel:${chave}:${secao}`, texto, 0);

function diagnostico(guild) {
    const eu = guild?.members?.me;
    const itens = [];
    const precisa = [['ViewChannel', 'Ver canais'], ['SendMessages', 'Enviar mensagens'], ['EmbedLinks', 'Inserir links'], ['AttachFiles', 'Anexar arquivos'],
        ['ReadMessageHistory', 'Ver histórico'], ['ManageChannels', 'Gerenciar canais'], ['ManageRoles', 'Gerenciar cargos'], ['ManageMessages', 'Gerenciar mensagens'],
        ['BanMembers', 'Banir'], ['KickMembers', 'Expulsar'], ['ModerateMembers', 'Castigar membros'], ['ViewAuditLog', 'Ver registro de auditoria']];
    if (eu) {
        const faltam = precisa.filter(([p]) => !eu.permissions.has(PermissionFlagsBits[p])).map(p => p[1]);
        itens.push(faltam.length ? `🔴 Permissões que faltam: ${faltam.join(', ')}` : '🟢 Permissões do bot completas');
        for (const [chave, nome] of [['cargo_verificado_id', 'verificado'], ['cargo_naoverificado_id', 'não verificado'], ['autorole_id', 'de entrada']]) {
            const cargo = cfg(chave) && guild.roles.cache.get(cfg(chave));
            if (cargo && cargo.position >= eu.roles.highest.position) itens.push(`🔴 Suba o cargo do bot acima do cargo ${nome}`);
        }
    }
    for (const [chave, nome] of [['canal_logs_id', 'Canal de logs'], ['categoria_id', 'Categoria das arenas'], ['ticket_categoria_id', 'Categoria dos tickets'], ['cargo_verificado_id', 'Cargo verificado']]) {
        if (!cfg(chave)) itens.push(`🟡 Falta definir: ${nome}`);
    }
    return itens.join('\n') || '🟢 Tudo certo.';
}

function telaNova(secao, aviso, i) {
    const botoesTexto = (grupo, chave, rotulo) => linha(alternador(chave, rotulo, secao), botao(`p:editar:${grupo}`, 'Editar textos e valores', ButtonStyle.Primary, '✏️'), voltar());
    if (secao === 'permissoes') {
        const mapa = {};
        db.prepare('SELECT * FROM permissoes').all().forEach(r => (mapa[r.cargo_id] ??= []).push(PERMISSOES[r.perm] ?? r.perm));
        const lista = Object.entries(mapa).map(([c, p]) => `<@&${c}>: ${p.join(', ')}`).join('\n') || '*Nenhuma permissão extra.*';
        return tela('🔐 Permissões por cargo', `Escolha um cargo para marcar o que ele pode fazer.\nCargo de ADM e Administradores já podem tudo.\n\n${lista}`.slice(0, 3800),
            [seletorCargo('p:permcargo', 'Escolher cargo'), linha(voltar())], aviso);
    }
    if (secao === 'verificacao') return tela('✅ Verificação', `**Cargo verificado:** ${atual('cargo_verificado_id', '@&')}\n**Cargo não verificado (opcional):** ${atual('cargo_naoverificado_id', '@&')}\n**Captcha:** ${cfg('verif_captcha')} • **Idade mínima da conta:** ${num('verif_idade_min')} dia(s)`, [
        escolherCargo('cargo_verificado_id', secao, 'Cargo entregue ao verificar'),
        escolherCargo('cargo_naoverificado_id', secao, 'Cargo ao entrar, removido ao verificar'),
        seletorCanal('p:postar:verificacao', '📢 Publicar o painel em qual canal?'),
        botoesTexto('verificacao', 'verif_ativa', 'Verificação')], aviso);
    if (secao === 'tickets') return tela('✧ Tickets', `**Categoria:** ${atual('ticket_categoria_id', '#')}\n**Transcrições:** ${atual('ticket_logs_id', '#')}\nQuem atende: cargo de ADM e cargos com a permissão **Atender tickets**.`, [
        escolherCanal('ticket_categoria_id', secao, 'Categoria dos tickets', ChannelType.GuildCategory),
        escolherCanal('ticket_logs_id', secao, 'Canal das transcrições'),
        seletorCanal('p:postar:tickets', '📢 Publicar o painel em qual canal?'),
        botoesTexto('ticket', 'ticket_ativo', 'Tickets')], aviso);
    if (secao === 'moderacao') return tela('🔨 Moderação', `**Canal de registros:** ${atual('canal_mod_id', '#')}\n**Avisos para castigo:** ${num('mod_avisos_limite')} → ${num('mod_avisos_minutos')} min\n\nComandos: /banir /desbanir /expulsar /silenciar /dessilenciar /avisar /avisos /limparavisos /limpar /trancar /destrancar /lento`, [
        escolherCanal('canal_mod_id', secao, 'Canal de registros da moderação'),
        botoesTexto('moderacao', 'mod_dm', 'Avisar por DM')], aviso);
    if (secao === 'protecao') return tela('🚨 Proteção', `**Modo raid:** ${emRaid() ? `🚨 ligado até <t:${Math.floor(Number(cfg('raid_ate')) / 1000)}:t>` : 'desligado'}\n**Raid:** ${num('raid_entradas')} entradas em ${num('raid_segundos')}s → ${cfg('raid_acao')}\n**Spam:** ${num('spam_msgs')} mensagens em ${num('spam_segundos')}s\n**Anti-nuke:** ${num('nuke_limite')} ações em ${num('nuke_segundos')}s`, [
        linha(alternador('antiraid_ativo', 'Anti-raid', secao), alternador('automod_ativo', 'Filtro e spam', secao), alternador('antiinvite_ativo', 'Anti-convite', secao), alternador('antilink_ativo', 'Anti-link', secao)),
        linha(alternador('antinuke_ativo', 'Anti-nuke', secao), alternador('antibot_ativo', 'Anti-bot', secao), botao('p:raidmanual', emRaid() ? 'Desligar modo raid' : 'Ligar modo raid', ButtonStyle.Danger, '🚨')),
        linha(botao('p:editar:antiraid', 'Anti-raid', ButtonStyle.Primary, '✏️'), botao('p:editar:automod', 'Filtro', ButtonStyle.Primary, '✏️'), botao('p:editar:antinuke', 'Anti-nuke', ButtonStyle.Primary, '✏️'), voltar())], aviso);
    if (secao === 'boasvindas') return tela('👋 Entrada e saída', `**Cargo automático:** ${atual('autorole_id', '@&')}\n**Boas-vindas:** ${atual('canal_boasvindas_id', '#')}\n**Saídas:** ${atual('canal_saida_id', '#')}`, [
        escolherCargo('autorole_id', secao, 'Cargo automático ao entrar'),
        escolherCanal('canal_boasvindas_id', secao, 'Canal de boas-vindas'),
        escolherCanal('canal_saida_id', secao, 'Canal de saídas'),
        botoesTexto('boasvindas', 'boasvindas_ativa', 'Mensagens')], aviso);
    if (secao === 'diagnostico') return tela('🩺 Diagnóstico', diagnostico(i?.guild), [linha(botao('p:ir:diagnostico', 'Atualizar', ButtonStyle.Primary, '🔄'), voltar())], aviso);
    return null;
}

async function acaoNova(i, acao, a, b) {
    const valor = i.values?.[0];
    const SO_SUPER = '❌ Só o dono ou um Administrador pode alterar isso.';
    if (acao === 'permcargo' || acao === 'permsalvar') {
        if (!ehSuper(i)) return privado(i, SO_SUPER);
        const cargo = acao === 'permcargo' ? valor : a;
        if (cargo === i.guild.id) return privado(i, '❌ Não é possível dar permissões ao @everyone.');
        if (acao === 'permsalvar') {
            db.transaction(() => {
                db.prepare('DELETE FROM permissoes WHERE cargo_id = ?').run(cargo);
                i.values.filter(p => PERMISSOES[p]).forEach(p => db.prepare('INSERT INTO permissoes (cargo_id, perm) VALUES (?, ?)').run(cargo, p));
            })();
            return i.update(telaNova('permissoes', `✅ Permissões de <@&${cargo}> salvas.`, i));
        }
        const marcadas = new Set(db.prepare('SELECT perm FROM permissoes WHERE cargo_id = ?').all(cargo).map(r => r.perm));
        return i.update(tela('🔐 Permissões do cargo', `Cargo: <@&${cargo}>\nMarque tudo o que ele pode fazer. Desmarque tudo para remover.`, [
            linha(new StringSelectMenuBuilder().setCustomId(`p:permsalvar:${cargo}`).setPlaceholder('Escolha as permissões').setMinValues(0).setMaxValues(Object.keys(PERMISSOES).length)
                .addOptions(Object.entries(PERMISSOES).map(([value, label]) => ({ value, label, default: marcadas.has(value) })))),
            linha(voltar('permissoes'))]));
    }
    if (acao === 'sel') {
        if (!ehSuper(i)) return privado(i, SO_SUPER);
        if (a.includes('cargo') || a === 'autorole_id') { if (valor && !cargoValido(i, valor)) return privado(i, CARGO_RECUSADO); }
        gravar(a, valor ?? '');
        return i.update(telaNova(b, '✅ Salvo.', i));
    }
    if (acao === 'alternar') {
        gravar(a, ativo(a) ? 'não' : 'sim');
        return i.update(telaNova(b, undefined, i));
    }
    if (acao === 'raidmanual') {
        if (!pode(i, 'raid')) return privado(i, '🚫 Seu cargo não controla o modo raid.');
        definirRaid(!emRaid());
        return i.update(telaNova('protecao', undefined, i));
    }
    if (acao === 'postar') {
        await i.deferUpdate();
        const canal = await i.guild.channels.fetch(valor).catch(() => null);
        if (!canal || !canal.isTextBased() || typeof canal.send !== 'function')
            return i.editReply(telaNova(a, '❌ Selecione um canal de texto válido deste servidor.', i));
        const perms = canal.permissionsFor(bot.user);
        const necessarias = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks];
        const faltam = necessarias.filter(p => !perms?.has(p));
        if (faltam.length) {
            const nomes = faltam.map(p => p === PermissionFlagsBits.ViewChannel ? 'Ver canal' : p === PermissionFlagsBits.SendMessages ? 'Enviar mensagens' : 'Inserir links/embeds');
            return i.editReply(telaNova(a, `❌ Não consigo publicar em <#${valor}>. Dê ao cargo do bot estas permissões nesse canal: **${nomes.join(', ')}**. Confira também se uma negação em @everyone ou em outro cargo não está bloqueando o acesso.`, i));
        }
        try {
            const payload = a === 'tickets' ? painelTickets() : painelVerificacao();
            // Atualiza o painel existente em vez de acumular mensagens antigas no canal.
            const resultado = await publicarOuAtualizarPainel(i.guild, canal, a, payload);
            const acaoPainel = resultado.atualizou ? 'atualizado' : 'publicado';
            return i.editReply(telaNova(a, `✅ Painel ${acaoPainel} em <#${valor}>. Os botões antigos foram substituídos pelos atuais.`, i));
        } catch (e) {
            console.error('Falha ao publicar/atualizar painel DJ-CS:', e, e.rawError?.errors || '');
            const detalhe = e.code === 50013 ? 'Falta permissão no canal.' : e.code === 50001 ? 'O bot não tem acesso ao canal.' : e.code === 50035 ? `A API recusou um componente (50035). Detalhe: ${JSON.stringify(e.rawError?.errors || e.message).slice(0, 700)}` : `Erro Discord ${e.code || 'desconhecido'}.`;
            return i.editReply(telaNova(a, `❌ ${detalhe} Confira as permissões e tente novamente.`, i));
        }
    }
}

// =====================================================================
// 12. OUVIDOR ÚNICO DE INTERAÇÕES
// =====================================================================
const ATALHOS = {
    perfil: i => perfil(i), ranking: i => privado(i, undefined, ranking()), diario,
    loja: abrirLoja, roleta: painelRoleta, resgate: abrirResgate
};

function registrarServidor(guild) {
    const agora = Date.now();
    const antigo = db.prepare('SELECT * FROM historico_servidores WHERE guild_id = ?').get(guild.id);
    if (!antigo) {
        db.prepare('INSERT INTO historico_servidores (guild_id,nome,entrou_em,ativo) VALUES (?,?,?,1)').run(guild.id, guild.name, agora);
        db.prepare('INSERT INTO eventos_servidores (guild_id,evento,data,detalhes) VALUES (?,?,?,?)').run(guild.id, 'ENTROU', agora, `Bot adicionado a ${guild.name}`);
    } else {
        db.prepare('UPDATE historico_servidores SET nome=?, saiu_em=NULL WHERE guild_id=?').run(guild.name, guild.id);
    }
}
function formatarDuracao(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const dias = Math.floor(total / 86400);
    const horas = Math.floor((total % 86400) / 3600);
    const minutos = Math.floor((total % 3600) / 60);
    return `${dias}d ${horas}h ${minutos}min`;
}

function telaServidores(pagina=0) {
    const lista = db.prepare('SELECT * FROM historico_servidores ORDER BY COALESCE(saiu_em,entrou_em) DESC').all();
    const porPagina = 6, total = Math.max(1, Math.ceil(lista.length / porPagina));
    pagina = Math.max(0, Math.min(pagina, total - 1));
    const itens = lista.slice(pagina * porPagina, (pagina + 1) * porPagina);
    const embed = new EmbedBuilder().setColor(0xE50914).setTitle('✧・𝐅𝐎𝐔𝐍𝐃𝐄𝐑 | 𝐒𝐄𝐑𝐕𝐈𝐃𝐎𝐑𝐄𝐒')
      .setDescription(`Central global de servidores. O controle liga/desliga as operações do bot sem expulsá-lo.\n\n[＋ Adicionar DJ-CS a outro servidor](https://discord.com/oauth2/authorize?client_id=${ENV.clientId}&scope=bot%20applications.commands&permissions=0)`)
      .addFields({name:'Servidores conectados',value:`**${bot.guilds.cache.size}**`,inline:true},{name:'Registros históricos',value:`**${lista.length}**`,inline:true},{name:'Página',value:`**${pagina+1}/${total}**`,inline:true});
    for (const g of itens) {
      const conectado = bot.guilds.cache.has(g.guild_id);
      const ativo = conectado && g.ativo === 1;
      const licenca = db.prepare('SELECT * FROM licencas WHERE guild_id=?').get(g.guild_id);
      const restante = licenca ? Math.max(0, licenca.expira_em - Date.now()) : 0;
      const statusKey = !licenca ? 'Não ativada' : (licenca.ativa && restante > 0 ? 'Válida' : 'Expirada');
      const validade = licenca ? `
Expira em: <t:${Math.floor(licenca.expira_em/1000)}:F> (<t:${Math.floor(licenca.expira_em/1000)}:R>)
Tempo restante: **${restante > 0 ? formatarDuracao(restante) : '0 — expirada'}**
Dono autorizado: <@${licenca.dono_id}>` : '\nExpiração: —';
      embed.addFields({name:`${ativo?'🟢':'🔴'} ${g.nome}`.slice(0,256),value:`ID: \`${g.guild_id}\`\nEstado: **${!conectado?'Fora do bot':ativo?'Ligado':'Desligado'}**\nLicença: **${statusKey}**${validade}\nEntrada: <t:${Math.floor(g.entrou_em/1000)}:d>${g.saiu_em?` • Saída: <t:${Math.floor(g.saiu_em/1000)}:d`:''}`,inline:false});
    }
    if (!itens.length) embed.setDescription('Nenhum servidor registrado ainda.');
    const rows=[];
    for(let i=0;i<itens.length;i+=2){
      const botoes=[];
      for(const g of itens.slice(i,i+2)){
        botoes.push(new ButtonBuilder().setCustomId(`sv:${g.guild_id}:${g.ativo===1?'off':'on'}:${pagina}`).setLabel(g.ativo===1?'⏻ Desligar':'⏻ Ligar').setStyle(g.ativo===1?ButtonStyle.Danger:ButtonStyle.Success).setDisabled(!bot.guilds.cache.has(g.guild_id)));
        botoes.push(new ButtonBuilder().setCustomId(`svhist:${g.guild_id}:${pagina}`).setLabel('◷ Histórico').setStyle(ButtonStyle.Secondary));
      }
      rows.push(new ActionRowBuilder().addComponents(...botoes));
    }
    rows.push(new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`svpage:prev:${Math.max(0,pagina-1)}`).setLabel('◀ Anterior').setStyle(ButtonStyle.Secondary).setDisabled(pagina===0),new ButtonBuilder().setCustomId(`svpage:next:${Math.min(total-1,pagina+1)}`).setLabel('Próxima ▶').setStyle(ButtonStyle.Secondary).setDisabled(pagina>=total-1)));
    return {embeds:[embed],components:rows};
}
function telaHistoricoServidor(id,pagina=0){
    const g=db.prepare('SELECT * FROM historico_servidores WHERE guild_id=?').get(id);
    if(!g) return {content:'Servidor não encontrado no histórico.',embeds:[],components:[]};
    const eventos=db.prepare('SELECT * FROM eventos_servidores WHERE guild_id=? ORDER BY data DESC LIMIT 15').all(id);
    const descricao=eventos.map(e=>`• <t:${Math.floor(e.data/1000)}:f> — **${e.evento}**${e.autor_id?` por <@${e.autor_id}>`:''}\n  ${e.detalhes||''}`).join('\n')||'*Nenhuma movimentação registrada.*';
    const embed=new EmbedBuilder().setColor(0xE50914).setTitle(`◷・𝐇𝐈𝐒𝐓Ó𝐑𝐈𝐂𝐎 | ${g.nome}`.slice(0,256)).setDescription(`ID: \`${id}\`\n\n${descricao}`.slice(0,4000));
    return {embeds:[embed],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`svpage:back:${Number(pagina)||0}`).setLabel('↩ Voltar aos servidores').setStyle(ButtonStyle.Secondary))]};
}
async function controlarServidores(i, id, acao, pagina) {
    if (!ehDono(i)) return privado(i,'🚫 Apenas o dono global do bot pode controlar os servidores.');
    const guild = bot.guilds.cache.get(id);
    if (!guild) return privado(i,'⚠️ O bot não está mais nesse servidor.');
    const ativo = acao === 'on' ? 1 : 0;
    db.prepare('UPDATE historico_servidores SET ativo=?,nome=?,atualizado_por=?,atualizado_em=? WHERE guild_id=?').run(ativo,guild.name,i.user.id,Date.now(),id);
    db.prepare('INSERT INTO eventos_servidores (guild_id,evento,autor_id,data,detalhes) VALUES (?,?,?,?,?)').run(id,ativo?'BOT_LIGADO':'BOT_DESLIGADO',i.user.id,Date.now(),`Controle alterado por ${i.user.tag}`);
    return i.update(telaServidores(Number(pagina)||0));
}

function hashKey(key) { return createHash('sha256').update(String(key).trim()).digest('hex'); }
function licencaValida(guildId, ownerId) {
    const l = db.prepare('SELECT * FROM licencas WHERE guild_id=? AND ativa=1').get(guildId);
    return !!(l && l.dono_id === ownerId && l.expira_em > Date.now());
}
async function gerarKey(i) {
    if (!ehDonoPrincipal(i)) return privado(i, '🚫 A geração de Keys é exclusiva do dono global dentro do servidor principal configurado em GUILD_ID.');
    const dono = i.options.getUser('dono', true);
    const guildId = i.options.getString('servidor_id', true).trim();
    const dias = i.options.getInteger('dias', true);
    if (!/^\d{17,20}$/.test(guildId)) return privado(i, '❌ ID de servidor inválido.');
    const key = `DJCS-${randomBytes(18).toString('hex').toUpperCase()}`;
    const agora = Date.now();
    db.prepare('INSERT INTO chaves_licenca (hash,dono_id,guild_id,dias,criada_em) VALUES (?,?,?,?,?)')
      .run(hashKey(key), dono.id, guildId, dias, agora);
    return privado(i, `🔑 **KEY GERADA**\n\n\`${key}\`\n\n**Dono autorizado:** <@${dono.id}> (\`${dono.id}\`)\n**Servidor autorizado:** \`${guildId}\`\n**Validade:** ${dias} dia(s)\n\nA chave só pode ser ativada pelo dono indicado, dentro do servidor indicado. Ela não pode ser transferida. Guarde-a: ela não será exibida novamente.`);
}
async function ativarKey(i) {
    // Responde imediatamente para evitar timeout da interação do Discord.
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const responder = content => i.editReply({ content });
    if (!i.guild) return responder('❌ Use /ativar_key dentro de um servidor Discord.');

    const key = i.options.getString('key', true).trim();
    const donoServidorId = i.guild.ownerId;

    // KEY especial do fundador: valida exclusivamente DONO_ID + GUILD_ID.
    // Não exige que DONO_ID também seja o ownerId formal retornado pelo Discord.
    // A senha do fundador vem SOMENTE da variável FOUNDER_ACTIVATION_KEY (Railway). Nunca fica no código/GitHub.
    const senhaFundador = String(process.env.FOUNDER_ACTIVATION_KEY || '').trim();
    if (senhaFundador && key.trim() === senhaFundador) {
      const centralAtivo = ENV.centralMode === true;
      const servidorConfere = !!ENV.guildId && i.guild.id === ENV.guildId;
      const usuarioConfere = !!ENV.donoId && i.user.id === ENV.donoId;
      if (!centralAtivo || !servidorConfere || !usuarioConfere) {
        const motivos = [];
        if (!centralAtivo) motivos.push('DJCS_CENTRAL_MODE precisa ser 1');
        if (!servidorConfere) motivos.push('GUILD_ID não corresponde ao ID deste servidor');
        if (!usuarioConfere) motivos.push('DONO_ID não corresponde ao ID da sua conta');
        return responder(`🚫 A KEY do fundador não foi autorizada.

Verificação: ${motivos.join('; ')}.

Confira os valores na Railway (sem espaços extras) e reinicie o serviço.`);
      }
      const agora = Date.now();
      db.prepare(`INSERT INTO licencas (guild_id,dono_id,chave_id,ativada_em,expira_em,ativa)
        VALUES (?,?,0,?,?,1)
        ON CONFLICT(guild_id) DO UPDATE SET dono_id=excluded.dono_id,chave_id=0,
        ativada_em=excluded.ativada_em,expira_em=excluded.expira_em,ativa=1`)
        .run(i.guild.id, donoServidorId, agora, 8640000000000000);
      db.prepare('INSERT INTO eventos_servidores (guild_id,evento,autor_id,data,detalhes) VALUES (?,?,?,?,?)')
        .run(i.guild.id, 'LICENCA_PERMANENTE_ATIVADA', i.user.id, agora, 'Ativação pela KEY permanente');
      try {
        await sincronizarComandosGuilda(i.guild.id);
        return responder(`✅ **DJ-CS ativado permanentemente!**\n\nServidor: **${i.guild.name}**\nValidade: **Permanente**\n\nTodos os comandos permitidos ao dono global foram publicados. Se não aparecerem imediatamente, feche e abra novamente o menu de comandos /.`);
      } catch (e) {
        console.error(`Falha ao publicar comandos em ${i.guild.id}:`, e);
        return responder(`⚠️ A KEY do fundador foi validada e a licença permanente foi gravada, mas a publicação dos comandos falhou.\n\nErro: ${String(e.message).slice(0,250)}\nConfira CLIENT_ID, DISCORD_TOKEN e as permissões da aplicação.`);
      }
    }

    // Keys normais continuam restritas ao dono oficial do servidor.
    if (i.user.id !== donoServidorId) return responder('🚫 Somente o dono oficial deste servidor pode ativar uma licença comum.');
    const registro = db.prepare('SELECT * FROM chaves_licenca WHERE hash=? AND usada_em IS NULL AND revogada=0').get(hashKey(key));
    if (!registro) return responder('❌ KEY inválida, já utilizada ou revogada.');
    if (registro.guild_id !== i.guild.id || registro.dono_id !== donoServidorId) return responder('⛔ Esta KEY pertence a outro dono ou a outro servidor. Não é possível transferi-la.');
    const agora = Date.now();
    const expira = agora + registro.dias * 86400000;
    const tx = db.transaction(() => {
      const consumo = db.prepare('UPDATE chaves_licenca SET usada_em=? WHERE id=? AND usada_em IS NULL AND revogada=0').run(agora, registro.id);
      if (consumo.changes !== 1) throw new Error('A KEY já foi utilizada ou revogada por outra operação.');
      db.prepare('INSERT INTO licencas (guild_id,dono_id,chave_id,ativada_em,expira_em,ativa) VALUES (?,?,?,?,?,1) ON CONFLICT(guild_id) DO UPDATE SET dono_id=excluded.dono_id,chave_id=excluded.chave_id,ativada_em=excluded.ativada_em,expira_em=excluded.expira_em,ativa=1').run(i.guild.id, donoServidorId, registro.id, agora, expira);
    });
    try {
      tx();
      await sincronizarComandosGuilda(i.guild.id);
      return responder(`✅ **DJ-CS ativado!**\n\nServidor: **${i.guild.name}**\nValidade: <t:${Math.floor(expira/1000)}:F>\n\nOs comandos disponíveis para este servidor foram publicados.`);
    } catch (e) {
      console.error(`Falha ao ativar/sincronizar licença em ${i.guild.id}:`, e);
      return responder(`⚠️ A licença foi processada, mas houve falha ao publicar os comandos.\nErro: ${String(e.message).slice(0,250)}`);
    }
}

async function renovarKey(i) {
    if (!i.guild || i.user.id !== i.guild.ownerId) return privado(i, '🚫 Somente o dono oficial deste servidor pode renovar a licença.');
    const atual = db.prepare('SELECT * FROM licencas WHERE guild_id=?').get(i.guild.id);
    if (!atual || atual.dono_id !== i.guild.ownerId) return privado(i, '🔒 Este servidor ainda não possui uma licença válida para renovar. Ative uma KEY primeiro.');
    const key = i.options.getString('key', true).trim();
    const registro = db.prepare('SELECT * FROM chaves_licenca WHERE hash=? AND usada_em IS NULL AND revogada=0').get(hashKey(key));
    if (!registro) return privado(i, '❌ KEY de renovação inválida, já utilizada ou revogada.');
    if (registro.guild_id !== i.guild.id || registro.dono_id !== i.guild.ownerId) return privado(i, '⛔ Esta KEY pertence a outro servidor ou dono.');
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const agora = Date.now();
    const expira = Math.max(agora, atual.expira_em) + registro.dias * 86400000;
    try {
        const tx = db.transaction(() => {
            const consumo = db.prepare('UPDATE chaves_licenca SET usada_em=? WHERE id=? AND usada_em IS NULL AND revogada=0').run(agora, registro.id);
            if (consumo.changes !== 1) throw new Error('A KEY já foi utilizada por outra operação.');
            db.prepare('UPDATE licencas SET chave_id=?,ativada_em=?,expira_em=?,ativa=1 WHERE guild_id=? AND dono_id=?')
              .run(registro.id, agora, expira, i.guild.id, i.guild.ownerId);
            db.prepare('INSERT INTO eventos_servidores (guild_id,evento,autor_id,data,detalhes) VALUES (?,?,?,?,?)')
              .run(i.guild.id, 'LICENCA_RENOVADA', i.user.id, agora, `Renovada por mais ${registro.dias} dia(s)`);
        });
        tx();
        const total = await sincronizarComandosGuilda(i.guild.id);
        return i.editReply({ content: `✅ **Licença renovada!**\nServidor: **${i.guild.name}**\nNova validade: <t:${Math.floor(expira/1000)}:F>\nComandos sincronizados: **${total}**.` });
    } catch (e) {
        console.error(`Falha ao renovar licença em ${i.guild.id}:`, e);
        return i.editReply({ content: `⚠️ A renovação foi registrada, mas a sincronização dos comandos falhou. O bot tentará sincronizar novamente no próximo início.\nErro: ${String(e.message).slice(0,220)}` });
    }
}

async function consultarMinhaKey(i) {
    if (!i.guild) return privado(i, '❌ Use este comando dentro do servidor que possui a licença.');
    if (i.user.id !== i.guild.ownerId) return privado(i, '🚫 Somente o dono oficial do servidor pode consultar a licença.');
    const licenca = db.prepare('SELECT * FROM licencas WHERE guild_id=?').get(i.guild.id);
    if (!licenca || licenca.dono_id !== i.guild.ownerId) return privado(i, '🔒 Este servidor não possui uma licença vinculada ao dono atual.');
    const restante = licenca.expira_em - Date.now();
    const expirada = !licenca.ativa || restante <= 0;
    const embed = new EmbedBuilder().setColor(expirada ? 0xE50914 : 0xFFFFFF)
      .setTitle('🔑・𝐌𝐈𝐍𝐇𝐀 𝐋𝐈𝐂𝐄𝐍Ç𝐀')
      .setDescription(`Servidor: **${i.guild.name}**\nID: \`${i.guild.id}\`\nStatus: **${expirada ? 'Expirada' : 'Ativa'}**\nExpira em: <t:${Math.floor(licenca.expira_em/1000)}:F> (<t:${Math.floor(licenca.expira_em/1000)}:R>)\nTempo restante: **${expirada ? '0 — licença expirada' : formatarDuracao(restante)}**`);
    const componentes = ENV.tenantMode ? [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('tenant_renew_info').setLabel('Como renovar').setEmoji('♻️').setStyle(ButtonStyle.Secondary))] : [];
    return privado(i, undefined, { embeds: [embed], components: componentes });
}


// =====================================================================
//  LICENÇAS MULTI-BOT: um bot central gerencia vários bots independentes.
//  Tokens de clientes são armazenados criptografados e nunca registrados em logs.
// =====================================================================
const tenantChildren = new Map();
const tenantRestartAttempts = new Map();
const tenantStartedAt = new Map();
const intentionalTenantStops = new Set();
function chaveCriptografiaToken() {
    const segredo = process.env.TOKEN_ENCRYPTION_KEY;
    if (!segredo || segredo.length < 32) throw new Error('TOKEN_ENCRYPTION_KEY ausente ou menor que 32 caracteres.');
    return createHash('sha256').update(segredo).digest();
}
function criptografarToken(token) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', chaveCriptografiaToken(), iv);
    const cifrado = Buffer.concat([cipher.update(String(token), 'utf8'), cipher.final()]);
    return [iv.toString('hex'), cipher.getAuthTag().toString('hex'), cifrado.toString('hex')].join(':');
}
function descriptografarToken(payload) {
    const [ivHex, tagHex, dataHex] = String(payload).split(':');
    const decipher = createDecipheriv('aes-256-gcm', chaveCriptografiaToken(), Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]).toString('utf8');
}
function montarEnvTenant(registro, token) {
    // LISTA FECHADA: o processo do cliente NUNCA herda process.env do bot central.
    // Isso impede vazar SUPABASE_SERVICE_ROLE_KEY, TOKEN_ENCRYPTION_KEY, IA_ENCRYPTION_KEY
    // e as variáveis do dono (DISCORD_TOKEN, DONO_ID, GUILD_ID) para a instância do cliente.
    const dbTenant = path.resolve('./database/tenants', `${registro.guild_id}.db`);
    const base = {};
    for (const nome of ['PATH', 'HOME', 'TMPDIR', 'TEMP', 'TMP', 'NODE_ENV', 'TZ', 'LANG', 'SystemRoot']) {
        if (process.env[nome] !== undefined) base[nome] = process.env[nome];
    }
    return {
        ...base,
        DISCORD_TOKEN: token,
        CLIENT_ID: registro.app_id,
        DONO_ID: registro.owner_id,
        GUILD_ID: registro.guild_id,
        DJCS_CENTRAL_MODE: '0',
        DJCS_TENANT_MODE: '1',
        DJCS_TENANT_GUILD_ID: registro.guild_id,
        DJCS_LICENSE_EXPIRES_AT: String(registro.expires_at),
        DJCS_CENTRAL_CLIENT_ID: ENV.clientId,
        DJCS_DB_PATH: dbTenant,
        // Chave de IA derivada exclusivamente para este servidor; a mestra do dono não é repassada.
        IA_ENCRYPTION_KEY: derivarChaveIATenant(registro.guild_id)
    };
}
function derivarChaveIATenant(guildId) {
    const mestra = process.env.IA_ENCRYPTION_KEY;
    if (!mestra || mestra.length < 20) return '';
    return require('crypto').createHmac('sha256', mestra).update(`DJ-CS-IA-TENANT:${guildId}`).digest('hex');
}
function iniciarBotCliente(registro, token) {
    return new Promise((resolve, reject) => {
        const child = fork(__filename, [], { env: montarEnvTenant(registro, token), stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
        let finalizado = false;
        let readySuccessfully = false;
        const timeout = setTimeout(() => {
            if (!finalizado) { finalizado = true; child.kill(); reject(new Error('Tempo esgotado ao conectar o bot. Confira o token e se ele já foi convidado para o servidor informado.')); }
        }, 35000);
        timeout.unref?.();
        child.on('message', msg => {
            if (msg?.type === 'tenant_ready' && msg.guildId === registro.guild_id && msg.botId === registro.app_id) {
                if (finalizado) return;
                finalizado = true; readySuccessfully = true; clearTimeout(timeout);
                tenantChildren.set(registro.guild_id, child);
                tenantStartedAt.set(registro.guild_id, Date.now());
                resolve(child);
            } else if (msg?.type === 'tenant_error') {
                if (finalizado) return;
                finalizado = true; clearTimeout(timeout); child.kill(); reject(new Error(msg.message || 'Não foi possível iniciar o bot do cliente.'));
            }
        });
        child.once('error', err => {
            if (!finalizado) { finalizado = true; clearTimeout(timeout); reject(err); }
        });
        child.once('exit', code => {
            if (tenantChildren.get(registro.guild_id) === child) tenantChildren.delete(registro.guild_id);
            const iniciouEm = tenantStartedAt.get(registro.guild_id);
            tenantStartedAt.delete(registro.guild_id);
            if (iniciouEm && Date.now() - iniciouEm > 600000) tenantRestartAttempts.delete(registro.guild_id);
            const intencional = intentionalTenantStops.has(child);
            intentionalTenantStops.delete(child);
            if (!finalizado) { finalizado = true; clearTimeout(timeout); reject(new Error(`O processo do bot encerrou antes de ficar pronto (código ${code}).`)); }
            if (ENV.centralMode && readySuccessfully && !intencional && code !== 0) {
                const tentativas = (tenantRestartAttempts.get(registro.guild_id) || 0) + 1;
                tenantRestartAttempts.set(registro.guild_id, tentativas);
                if (tentativas > 5) { console.error(`Bot ${registro.guild_id}: limite de 5 tentativas automáticas atingido; confira o token/configuração.`); return; }
                setTimeout(async () => {
                    const atual = db.prepare('SELECT * FROM clientes_bots WHERE guild_id=? AND active=1 AND expires_at>?').get(registro.guild_id, Date.now());
                    if (!atual || tenantChildren.has(registro.guild_id)) return;
                    try { await iniciarBotCliente(atual, descriptografarToken(atual.token_enc)); console.log(`♻️ Bot do servidor ${atual.guild_id} reiniciado após falha.`); }
                    catch (e) { console.error(`Falha ao recuperar bot ${registro.guild_id}: ${e.message}`); }
                }, 5000).unref?.();
            }
        });
    });
}
function pararBotCliente(guildId) {
    const child = tenantChildren.get(guildId);
    if (child && !child.killed) { intentionalTenantStops.add(child); child.kill(); }
    tenantChildren.delete(guildId);
}
async function carregarBotsClientes() {
    const ativos = db.prepare('SELECT * FROM clientes_bots WHERE active=1 AND expires_at>?').all(Date.now());
    for (const registro of ativos) {
        try {
            const token = descriptografarToken(registro.token_enc);
            await iniciarBotCliente(registro, token);
            console.log(`🤖 Bot particular conectado para o servidor ${registro.guild_id}.`);
        } catch (e) {
            console.error(`Falha ao iniciar bot do servidor ${registro.guild_id}: ${e.message}`);
        }
    }
}
function abrirModalAtivacao(i) {
    if (!i.guild) return privado(i, 'Use este comando dentro do servidor do cliente.');
    if (i.user.id !== i.guild.ownerId) return privado(i, 'Somente o dono oficial do servidor pode ativar o bot.');
    const modal = new ModalBuilder().setCustomId('tenant_activate_modal').setTitle('Ativar seu bot DJ-CS');
    const campo = (id, label, style, required=true, max=100) => new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(required).setMaxLength(max));
    modal.addComponents(
        campo('key', 'KEY de ativação', TextInputStyle.Short, true, 100),
        campo('guild_id', 'ID do seu servidor Discord', TextInputStyle.Short, true, 20),
        campo('app_id', 'ID da aplicação do seu bot', TextInputStyle.Short, true, 20),
        campo('token', 'Token do bot particular', TextInputStyle.Paragraph, true, 1000)
    );
    return i.showModal(modal);
}
function montarPainelLicencaCentral(registro, guildName) {
    const restante = registro.expires_at - Date.now();
    const expirada = restante <= 0 || !registro.active;
    const embed = new EmbedBuilder().setColor(expirada ? 0xE50914 : 0xFFFFFF)
      .setTitle('🔑・𝐋𝐈𝐂𝐄𝐍Ç𝐀 𝐃𝐎 𝐃𝐉-𝐂𝐒')
      .setDescription(`Servidor: **${guildName}**\nID: \`${registro.guild_id}\`\nBot particular: \`${registro.app_id}\`\nStatus: **${expirada ? 'Expirada' : 'Ativa'}**\nExpira em: <t:${Math.floor(registro.expires_at/1000)}:F> (<t:${Math.floor(registro.expires_at/1000)}:R>)\nTempo restante: **${expirada ? '0 — licença expirada' : formatarDuracao(restante)}**`);
    const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('tenant_renew_button').setLabel('Renovar licença').setEmoji('♻️').setStyle(ButtonStyle.Success));
    return { embeds: [embed], components: [row] };
}
async function consultarLicencaCentral(i) {
    if (!i.guild) return privado(i, 'Use este comando no servidor vinculado à licença.');
    if (i.user.id !== i.guild.ownerId) return privado(i, 'Somente o dono oficial do servidor pode consultar a licença.');
    const registro = db.prepare('SELECT * FROM clientes_bots WHERE guild_id=? AND owner_id=?').get(i.guild.id, i.guild.ownerId);
    if (!registro) return privado(i, 'Este servidor ainda não conectou um bot particular. Use `/ativar_key`.');
    return privado(i, undefined, montarPainelLicencaCentral(registro, i.guild.name));
}
function abrirModalRenovacao(i) {
    const modal = new ModalBuilder().setCustomId('tenant_renew_modal').setTitle('Renovar licença DJ-CS');
    modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('key').setLabel('Digite sua KEY de renovação').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100)));
    return i.showModal(modal);
}
async function ativarBotClientePorModal(i) {
    if (!i.guild || i.user.id !== i.guild.ownerId) return privado(i, 'Somente o dono oficial do servidor pode ativar.');
    let tokenEnc;
    try { tokenEnc = criptografarToken(i.fields.getTextInputValue('token').trim()); }
    catch (e) { return privado(i, `❌ Segurança não configurada: ${e.message}`); }
    const key = i.fields.getTextInputValue('key').trim();
    const guildId = i.fields.getTextInputValue('guild_id').trim();
    const appId = i.fields.getTextInputValue('app_id').trim();
    if (guildId !== i.guild.id) return privado(i, '❌ O ID informado não corresponde ao servidor em que você está ativando.');
    if (!/^\d{17,20}$/.test(appId)) return privado(i, '❌ ID da aplicação inválido.');
    const registroKey = db.prepare('SELECT * FROM chaves_licenca WHERE hash=? AND usada_em IS NULL AND revogada=0').get(hashKey(key));
    if (!registroKey || registroKey.guild_id !== guildId || registroKey.dono_id !== i.guild.ownerId) return privado(i, '❌ KEY inválida, já utilizada ou não vinculada ao dono e servidor informados.');
    const token = i.fields.getTextInputValue('token').trim();
    const agora = Date.now();
    const expira = agora + registroKey.dias * 86400000;
    const novo = { guild_id: guildId, owner_id: i.guild.ownerId, app_id: appId, token_enc: tokenEnc, expires_at: expira, active: 1, key_id: registroKey.id };
    const anterior = db.prepare('SELECT * FROM clientes_bots WHERE guild_id=?').get(guildId);
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    try {
        // Se o cliente estiver trocando o próprio bot, encerra a instância antiga antes de validar a nova.
        if (anterior) pararBotCliente(guildId);
        // Primeiro valida o token de verdade e confirma que o bot está no servidor. Só depois consome a KEY.
        try { await iniciarBotCliente(novo, token); }
        catch (erroInicializacao) {
            if (anterior && anterior.expires_at > Date.now() && anterior.active) {
                try { await iniciarBotCliente(anterior, descriptografarToken(anterior.token_enc)); } catch (erroRestauro) { console.error(`Falha ao restaurar instância anterior ${guildId}: ${erroRestauro.message}`); }
            }
            throw erroInicializacao;
        }
        const tx = db.transaction(() => {
            db.prepare('UPDATE chaves_licenca SET usada_em=? WHERE id=? AND usada_em IS NULL').run(agora, registroKey.id);
            db.prepare('INSERT INTO licencas (guild_id,dono_id,chave_id,ativada_em,expira_em,ativa) VALUES (?,?,?,?,?,1) ON CONFLICT(guild_id) DO UPDATE SET dono_id=excluded.dono_id,chave_id=excluded.chave_id,ativada_em=excluded.ativada_em,expira_em=excluded.expira_em,ativa=1').run(guildId, i.guild.ownerId, registroKey.id, agora, expira);
            db.prepare('INSERT INTO clientes_bots (guild_id,owner_id,app_id,token_enc,expires_at,active,key_id,created_at,updated_at) VALUES (?,?,?,?,?,1,?,?,?) ON CONFLICT(guild_id) DO UPDATE SET owner_id=excluded.owner_id,app_id=excluded.app_id,token_enc=excluded.token_enc,expires_at=excluded.expires_at,active=1,key_id=excluded.key_id,updated_at=excluded.updated_at').run(guildId, i.guild.ownerId, appId, tokenEnc, expira, registroKey.id, agora, agora);
        });
        tx();
        return i.editReply({ content: `✅ **Seu bot particular está conectado e online!**\n\nServidor: **${i.guild.name}**\nBot: <@${appId}>\nValidade: <t:${Math.floor(expira/1000)}:F>\n\nOs dados e configurações deste bot ficam separados dos demais clientes. Use \/minha_key para consultar a validade.` });
    } catch (e) {
        return i.editReply({ content: `❌ Não consegui conectar seu bot. Confira se o token está correto, se o ID da aplicação corresponde ao token e se o bot já foi convidado para este servidor. Detalhe: ${String(e.message).slice(0,250)}` });
    }
}
async function renovarBotCliente(i, key) {
    if (!i.guild || i.user.id !== i.guild.ownerId) return privado(i, 'Somente o dono oficial do servidor pode renovar.');
    const atual = db.prepare('SELECT * FROM clientes_bots WHERE guild_id=? AND owner_id=?').get(i.guild.id, i.guild.ownerId);
    if (!atual) return privado(i, 'Nenhum bot particular está vinculado a este servidor.');
    const novaKey = db.prepare('SELECT * FROM chaves_licenca WHERE hash=? AND usada_em IS NULL AND revogada=0').get(hashKey(key));
    if (!novaKey || novaKey.guild_id !== i.guild.id || novaKey.dono_id !== i.guild.ownerId) return privado(i, 'KEY de renovação inválida ou vinculada a outro servidor/dono.');
    const agora = Date.now();
    const expira = Math.max(agora, atual.expires_at) + novaKey.dias * 86400000;
    const atualizado = { ...atual, expires_at: expira, active: 1, key_id: novaKey.id };
    const token = descriptografarToken(atual.token_enc);
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    pararBotCliente(i.guild.id);
    try {
        try { await iniciarBotCliente(atualizado, token); }
        catch (erroInicializacao) {
            if (atual.expires_at > Date.now() && atual.active) {
                try { await iniciarBotCliente(atual, token); } catch (erroRestauro) { console.error(`Falha ao restaurar bot após erro na renovação ${i.guild.id}: ${erroRestauro.message}`); }
            }
            throw erroInicializacao;
        }
        const tx = db.transaction(() => {
            db.prepare('UPDATE chaves_licenca SET usada_em=? WHERE id=? AND usada_em IS NULL').run(agora, novaKey.id);
            db.prepare('UPDATE clientes_bots SET expires_at=?,active=1,key_id=?,updated_at=? WHERE guild_id=?').run(expira, novaKey.id, agora, i.guild.id);
            db.prepare('INSERT INTO licencas (guild_id,dono_id,chave_id,ativada_em,expira_em,ativa) VALUES (?,?,?,?,?,1) ON CONFLICT(guild_id) DO UPDATE SET chave_id=excluded.chave_id,ativada_em=excluded.ativada_em,expira_em=excluded.expira_em,ativa=1').run(i.guild.id, i.guild.ownerId, novaKey.id, agora, expira);
        });
        tx();
        return i.editReply({ content: `✅ Licença renovada! Seu bot particular está online novamente.\nNova validade: <t:${Math.floor(expira/1000)}:F>.` });
    } catch (e) {
        return i.editReply({ content: `❌ A renovação foi validada, mas o bot não iniciou. Confira a configuração do bot. Detalhe: ${String(e.message).slice(0,200)}` });
    }
}
async function tratarCentral(i) {
    // Compatibilidade com telas antigas de renovação; o fluxo principal agora usa
    // a mesma instância do DJ-CS em cada servidor, sem exigir outro bot particular.
    if (i.isModalSubmit() && i.customId === 'tenant_renew_modal')
        return renovarBotCliente(i, i.fields.getTextInputValue('key').trim());
    if (i.isButton() && i.customId === 'tenant_renew_button')
        return abrirModalRenovacao(i);

    // O servidor definido em GUILD_ID é o servidor principal do proprietário.
    // Nos demais servidores, a validação de licença e as permissões existentes
    // continuam sendo aplicadas pelo roteador normal.
    return tratar(i, true);
}

async function enviarMensagem(i) {
    if (!ehAdmin(i)) return privado(i, '🚫 Você precisa ser administrador para usar este comando.');
    const canal = i.options.getChannel('canal', true);
    const mensagem = i.options.getString('mensagem', true);
    if (!canal.isTextBased() || !canal.send) return privado(i, '❌ Escolha um canal de texto válido.');
    const me = i.guild.members.me;
    const perms = canal.permissionsFor(me);
    if (!perms?.has(PermissionFlagsBits.ViewChannel) || !perms?.has(PermissionFlagsBits.SendMessages))
      return privado(i, '❌ Não tenho permissão para ver ou enviar mensagens nesse canal.');
    const enviada = await canal.send({ content: mensagem, allowedMentions: { parse: [] } });
    return privado(i, `✅ Mensagem enviada em <#${canal.id}>. [Ver mensagem](${enviada.url})`);
}

// =====================================================================
// IA DJ-CS — múltiplos provedores, configuração isolada por servidor
// Chaves criptografadas com AES-256-GCM; IA_ENCRYPTION_KEY deve ser definida na hospedagem.
// =====================================================================
const { scryptSync } = require('crypto');
const historicoIA = new Map();
const cooldownIA = new Map();
const SISTEMA_IA = 'Você é a assistente virtual do DJ-CS. Responda em português do Brasil, com clareza, educação e objetividade. Ajude com dúvidas gerais e com o funcionamento de servidores Discord e do bot DJ-CS. Não afirme que executou ações no Discord; você apenas orienta. Se não souber, diga que não sabe. Não peça senhas, tokens, chaves de API ou dados pessoais.';
const PROVEDORES_IA = {
    groq: { nome: 'Groq', url: 'https://api.groq.com/openai/v1/chat/completions', formato: 'openai' },
    openrouter: { nome: 'OpenRouter', url: 'https://openrouter.ai/api/v1/chat/completions', formato: 'openai' },
    together: { nome: 'Together AI', url: 'https://api.together.xyz/v1/chat/completions', formato: 'openai' },
    cerebras: { nome: 'Cerebras', url: 'https://api.cerebras.ai/v1/chat/completions', formato: 'openai' },
    mistral: { nome: 'Mistral AI', url: 'https://api.mistral.ai/v1/chat/completions', formato: 'openai' },
    gemini: { nome: 'Google Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/models/', formato: 'gemini' }
};
function chaveMestraIA() {
    const segredo = process.env.IA_ENCRYPTION_KEY;
    if (!segredo || segredo.length < 20) throw new Error('IA_ENCRYPTION_KEY ausente ou muito curta (mínimo 20 caracteres).');
    return scryptSync(segredo, 'DJ-CS-IA-KEYS-v1', 32);
}
function criptografarChaveIA(valor) {
    const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', chaveMestraIA(), iv);
    const dados = Buffer.concat([cipher.update(valor, 'utf8'), cipher.final()]);
    return [iv.toString('hex'), cipher.getAuthTag().toString('hex'), dados.toString('hex')].join(':');
}
function descriptografarChaveIA(valor) {
    const [iv, tag, dados] = valor.split(':');
    const decipher = createDecipheriv('aes-256-gcm', chaveMestraIA(), Buffer.from(iv, 'hex'));
    decipher.setAuthTag(Buffer.from(tag, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(dados, 'hex')), decipher.final()]).toString('utf8');
}
function exigirAdminIA(i) { return ehAdmin(i) || i.user.id === i.guild?.ownerId; }
function listarAPIsIA(guildId) { return db.prepare('SELECT provedor, modelo, ativo FROM ia_provedores WHERE guild_id=? ORDER BY provedor').all(guildId); }
function apiPadraoIA(guildId) {
    const cfg = db.prepare('SELECT provedor_padrao FROM ia_config WHERE guild_id=?').get(guildId);
    return cfg?.provedor_padrao || null;
}
async function adicionarAPIIA(i) {
    if (!exigirAdminIA(i)) return privado(i, '🚫 Somente administradores podem configurar APIs de IA.');
    let criptografada;
    try { criptografada = criptografarChaveIA(i.options.getString('chave', true).trim()); }
    catch (e) { return privado(i, `⚠️ ${e.message} Configure essa variável na hospedagem antes de cadastrar chaves.`); }
    const provedor = i.options.getString('provedor', true);
    const modelo = i.options.getString('modelo', true).trim();
    if (!PROVEDORES_IA[provedor] || !modelo) return privado(i, '❌ Provedor ou modelo inválido.');
    db.prepare('INSERT INTO ia_provedores (guild_id, provedor, chave, modelo, ativo, criado_em) VALUES (?, ?, ?, ?, 1, ?) ON CONFLICT(guild_id, provedor) DO UPDATE SET chave=excluded.chave, modelo=excluded.modelo, ativo=1, criado_em=excluded.criado_em')
      .run(i.guild.id, provedor, criptografada, modelo, Date.now());
    const atual = apiPadraoIA(i.guild.id);
    if (!atual) db.prepare('INSERT INTO ia_config (guild_id, provedor_padrao) VALUES (?, ?) ON CONFLICT(guild_id) DO UPDATE SET provedor_padrao=excluded.provedor_padrao').run(i.guild.id, provedor);
    return privado(i, `✅ API **${PROVEDORES_IA[provedor].nome}** cadastrada neste servidor.\nModelo: \`${modelo}\`\nA chave foi armazenada criptografada e não será mostrada novamente.`);
}
async function removerAPIIA(i) {
    if (!exigirAdminIA(i)) return privado(i, '🚫 Somente administradores podem configurar APIs de IA.');
    const provedor = i.options.getString('provedor', true);
    const r = db.prepare('DELETE FROM ia_provedores WHERE guild_id=? AND provedor=?').run(i.guild.id, provedor);
    if (!r.changes) return privado(i, 'ℹ️ Esse provedor não está cadastrado neste servidor.');
    if (apiPadraoIA(i.guild.id) === provedor) {
        const prox = db.prepare('SELECT provedor FROM ia_provedores WHERE guild_id=? AND ativo=1 ORDER BY criado_em LIMIT 1').get(i.guild.id);
        if (prox) db.prepare('UPDATE ia_config SET provedor_padrao=? WHERE guild_id=?').run(prox.provedor, i.guild.id);
        else db.prepare('DELETE FROM ia_config WHERE guild_id=?').run(i.guild.id);
    }
    return privado(i, `🗑️ API **${PROVEDORES_IA[provedor].nome}** removida deste servidor.`);
}
async function listarAPIsComandoIA(i) {
    if (!exigirAdminIA(i)) return privado(i, '🚫 Somente administradores podem consultar as configurações.');
    const lista = listarAPIsIA(i.guild.id);
    const padrao = apiPadraoIA(i.guild.id);
    const texto = lista.length ? lista.map(x => `${x.provedor === padrao ? '⭐' : '•'} **${PROVEDORES_IA[x.provedor]?.nome || x.provedor}** — modelo \`${x.modelo}\`${x.provedor === padrao ? ' *(principal)*' : ''}`).join('\n') : 'Nenhuma API cadastrada neste servidor.';
    return privado(i, `🤖 **DJ-CS • APIs deste servidor**\n${texto}\n\nAs chaves nunca são exibidas.`);
}
async function definirPadraoAPIIA(i) {
    if (!exigirAdminIA(i)) return privado(i, '🚫 Somente administradores podem configurar APIs de IA.');
    const provedor = i.options.getString('provedor', true);
    if (!db.prepare('SELECT 1 FROM ia_provedores WHERE guild_id=? AND provedor=? AND ativo=1').get(i.guild.id, provedor)) return privado(i, '❌ Cadastre esse provedor antes de defini-lo como principal.');
    db.prepare('INSERT INTO ia_config (guild_id, provedor_padrao) VALUES (?, ?) ON CONFLICT(guild_id) DO UPDATE SET provedor_padrao=excluded.provedor_padrao').run(i.guild.id, provedor);
    return privado(i, `⭐ **${PROVEDORES_IA[provedor].nome}** agora é a IA principal deste servidor.`);
}
async function chamarProvedorIA(api, mensagens) {
    const chave = descriptografarChaveIA(api.chave);
    let url, body, headers = { 'Content-Type': 'application/json' };
    if (PROVEDORES_IA[api.provedor]?.formato === 'gemini') {
        url = `${PROVEDORES_IA.gemini.url}${encodeURIComponent(api.modelo)}:generateContent?key=${encodeURIComponent(chave)}`;
        const system = mensagens.find(x => x.role === 'system')?.content || SISTEMA_IA;
        const contents = mensagens.filter(x => x.role !== 'system').map(x => ({
            role: x.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: String(x.content || '') }]
        }));
        body = { systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { temperature: 0.6, maxOutputTokens: 700 } };
    } else {
        url = PROVEDORES_IA[api.provedor].url;
        headers.Authorization = `Bearer ${chave}`;
        body = { model: api.modelo, messages: mensagens, temperature: 0.6, max_tokens: 700 };
    }
    const resposta = await fetch(url, {
        method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(30000)
    });
    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok) {
        const erro = new Error(dados?.error?.message || dados?.message || `HTTP ${resposta.status}`);
        erro.status = resposta.status; throw erro;
    }
    const texto = PROVEDORES_IA[api.provedor]?.formato === 'gemini'
        ? dados?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim()
        : dados?.choices?.[0]?.message?.content?.trim();
    if (!texto) throw new Error('Resposta vazia do provedor.');
    return texto;
}
async function gerarRespostaIA(guildId, userId, pergunta, contexto = 'privado') {
    // Contextos público e privado são separados para não levar perguntas privadas ao chat geral.
    const chaveHistorico = `${guildId}:${userId}:${contexto}`;
    const provedorPadrao = apiPadraoIA(guildId);
    const apis = listarAPIsIA(guildId).filter(x => x.ativo);
    if (!apis.length) throw new Error('IA_NAO_CONFIGURADA');
    const ordenadas = [...apis].sort((a,b) => (a.provedor === provedorPadrao ? -1 : b.provedor === provedorPadrao ? 1 : 0));
    const anteriores = historicoIA.get(chaveHistorico) || [];
    const mensagens = [{ role: 'system', content: SISTEMA_IA }, ...anteriores, { role: 'user', content: pergunta }];
    let ultimoErro;
    for (const api of ordenadas) {
        try {
            const texto = await chamarProvedorIA(api, mensagens);
            historicoIA.set(chaveHistorico, [...anteriores, { role: 'user', content: pergunta }, { role: 'assistant', content: texto }].slice(-8));
            return { texto, provedor: api.provedor, modelo: api.modelo };
        } catch (e) {
            ultimoErro = e;
            console.error(`[IA ${api.provedor}]`, e.status || '', e.message);
            if (e.status && ![408, 429, 500, 502, 503, 504].includes(e.status)) continue;
        }
    }
    throw ultimoErro || new Error('Nenhum provedor respondeu.');
}
async function responderIAQuandoMencionada(m) {
    if (!m.guild || !m.author || m.author.bot || !m.mentions.users.has(bot.user.id)) return false;
    // Mantém o acesso da IA restrito aos servidores licenciados e ao servidor principal.
    const principal = ENV.centralMode && ENV.guildId && m.guild.id === ENV.guildId;
    if (!principal && !licencaValida(m.guild.id, m.guild.ownerId)) return false;
    const pergunta = m.content.replace(new RegExp(`<@!?${bot.user.id}>`, 'g'), '').trim();
    if (!pergunta) {
        await m.reply({ content: 'Oi! 👋 Pode falar, estou ouvindo. O que você quer saber?', allowedMentions: { parse: [] } });
        return true;
    }
    const chaveHistorico = `${m.guild.id}:${m.author.id}`;
    const agora = Date.now(), ultima = cooldownIA.get(chaveHistorico) || 0;
    if (agora - ultima < 7000) {
        await m.reply({ content: `⏳ Me dá só ${Math.ceil((7000 - (agora - ultima)) / 1000)} segundos para responder novamente.`, allowedMentions: { parse: [] } });
        return true;
    }
    cooldownIA.set(chaveHistorico, agora);
    if (!listarAPIsIA(m.guild.id).some(x => x.ativo)) {
        await m.reply({ content: '⚠️ Ainda não configurei uma API de IA neste servidor. Um administrador pode usar `/ia_api_adicionar`.', allowedMentions: { parse: [] } });
        return true;
    }
    await m.channel.sendTyping().catch(() => {});
    try {
        const resultado = await gerarRespostaIA(m.guild.id, m.author.id, pergunta, 'publico');
        await m.reply({ content: `🤖 **DJ-CS**\n${resultado.texto.slice(0, 1850)}`, allowedMentions: { parse: [], repliedUser: false } });
    } catch (e) {
        const mensagem = e.status === 401 || e.status === 403
            ? '🔑 Uma API recusou a chave. Peça a um administrador para revisar o cadastro.'
            : e.status === 429 ? '⏳ Os provedores de IA atingiram seus limites. Tente novamente mais tarde.'
            : '❌ Não consegui obter uma resposta agora. Confira as APIs cadastradas e tente novamente.';
        await m.reply({ content: mensagem, allowedMentions: { parse: [] } });
    }
    return true;
}
async function consultarIA(i) {
    const agora = Date.now(), chaveHistorico = `${i.guild.id}:${i.user.id}`;
    const ultima = cooldownIA.get(chaveHistorico) || 0;
    if (agora - ultima < 7000) return privado(i, `⏳ Aguarde ${Math.ceil((7000 - (agora - ultima)) / 1000)} segundos antes de perguntar novamente.`);
    const pergunta = i.options.getString('pergunta', true).trim();
    if (!pergunta) return privado(i, 'Digite uma pergunta válida.');
    if (!listarAPIsIA(i.guild.id).some(x => x.ativo)) return privado(i, '⚠️ Nenhuma API de IA foi configurada neste servidor. Um administrador pode usar `/ia_api_adicionar`.');
    cooldownIA.set(chaveHistorico, agora);
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    try {
        const resultado = await gerarRespostaIA(i.guild.id, i.user.id, pergunta);
        return i.editReply({ content: `🤖 **DJ-CS • Inteligência Artificial**\n\n${resultado.texto.slice(0, 1850)}\n\n-# Provedor: ${PROVEDORES_IA[resultado.provedor].nome} • Modelo: ${resultado.modelo} • Histórico privado` });
    } catch (e) {
        if (e.status === 401 || e.status === 403) return i.editReply('🔑 Uma API recusou a chave. Peça a um administrador para revisar o cadastro.');
        if (e.status === 429) return i.editReply('⏳ Todas as APIs disponíveis atingiram seus limites. Tente novamente mais tarde.');
        return i.editReply('❌ Não consegui obter resposta das APIs cadastradas. Confira as chaves, modelos e disponibilidade dos provedores.');
    }
}
function limparHistoricoIA(i) {
    historicoIA.delete(`${i.guild.id}:${i.user.id}:privado`);
    return privado(i, '🧹 Seu histórico privado com a IA foi limpo.');
}
async function statusIA(i) {
    const apis = listarAPIsIA(i.guild.id), padrao = apiPadraoIA(i.guild.id);
    return privado(i, `🤖 **DJ-CS • Status da IA**\nAPIs cadastradas neste servidor: **${apis.length}**\nPrincipal: **${PROVEDORES_IA[padrao]?.nome || 'Não definida'}**\nProvedores: ${apis.map(x => PROVEDORES_IA[x.provedor]?.nome || x.provedor).join(', ') || 'Nenhum'}\nHistórico: privado por usuário e servidor\nAlternância: tenta outro provedor em caso de limite ou indisponibilidade.`);
}

async function tratar(i, ignorarModoCentral = false) {
    if (!i.guild) return;
    if (ENV.centralMode && !ignorarModoCentral) return tratarCentral(i);
    if (ENV.tenantMode && i.isButton() && i.customId === 'tenant_renew_info') return privado(i, `Para renovar, abra os comandos do bot central <@${process.env.DJCS_CENTRAL_CLIENT_ID || 'BOT CENTRAL'}> neste servidor, use \/minha_key e clique em **Renovar licença**. Seus dados serão preservados.`);
    const statusServidor = db.prepare('SELECT ativo FROM historico_servidores WHERE guild_id=?').get(i.guild.id);
    const nomeComando = i.isChatInputCommand() ? i.commandName : '';
    if (ENV.tenantMode && Date.now() >= ENV.tenantExpiresAt && nomeComando !== 'minha_key')
      return privado(i, '🔒 A licença deste bot expirou. Consulte `/minha_key` e faça a renovação pelo bot central DJ-CS.');
    const licenciada = ENV.tenantMode || licencaValida(i.guild.id, i.guild.ownerId);
    // Nenhum servidor, nem mesmo o principal, recebe os recursos antes da licença.
    if (!ENV.tenantMode && !licenciada && nomeComando !== 'ativar_key')
      return privado(i, '🔒 DJ-CS bloqueado: este servidor ainda não possui uma licença válida. O dono oficial deve usar `/ativar_key`.');
    if (['servidores','key_gerar'].includes(nomeComando) && !ehDonoPrincipal(i))
      return privado(i, '🚫 Esse comando é exclusivo do dono global no servidor principal.');
    if (statusServidor && statusServidor.ativo === 0 && !['servidores','ativar_key','key_gerar','minha_key'].includes(nomeComando)) return privado(i,'⏸️ O bot está temporariamente desligado neste servidor.');
    if (await founderFeatures.handle(i)) return;
    if (i.isChatInputCommand()) {
        switch (i.commandName) {
            case 'perfil': return perfil(i, i.options.getUser('jogador') ?? i.user);
            case 'ranking': return i.reply(ranking());
            case 'diario': return diario(i);
            case 'loja': return abrirLoja(i);
            case 'roleta': return painelRoleta(i);
            case 'resgatar': return abrirResgate(i);
            case 'pix': return comandoPix(i);
            case 'painel': return pode(i, 'painel') ? privado(i, undefined, telaInicio()) : privado(i, '❌ Seu cargo não tem acesso ao painel.');
            case 'servidores':
                if (!ehDonoPrincipal(i)) return privado(i, '🚫 Comando exclusivo do dono global no servidor principal.');
                return privado(i, undefined, telaServidores(0));
            case 'enviar': return enviarMensagem(i);
            case 'key_gerar': return gerarKey(i);
            case 'ativar_key': return ativarKey(i);
            case 'minha_key': return consultarMinhaKey(i);
            case 'renovar_key': return renovarKey(i);
            case 'ia': return consultarIA(i);
            case 'ia_limpar': return limparHistoricoIA(i);
            case 'ia_status': return statusIA(i);
            case 'ia_api_adicionar': return adicionarAPIIA(i);
            case 'ia_api_remover': return removerAPIIA(i);
            case 'ia_api_lista': return listarAPIsComandoIA(i);
            case 'ia_api_padrao': return definirPadraoAPIIA(i);
            default: return PERM_DO_COMANDO[i.commandName] ? comandoModeracao(i)
                : privado(i, '⚠️ Esse comando é de uma versão antiga do bot. Reinicie o Discord para atualizar a lista.');
        }
    }
    const [tipo, a, b, c] = i.customId.replace(/__(?:dup|fix)\d+$/, '').split(':');
    if (tipo === 'svpage' && i.isButton()) { if (!ehDono(i)) return privado(i,'🚫 Acesso exclusivo do dono.'); const pagina = ['prev','next','back'].includes(a) ? b : a; return i.update(telaServidores(Number(pagina)||0)); }
    if (tipo === 'svhist' && i.isButton()) { if (!ehDono(i)) return privado(i,'🚫 Acesso exclusivo do dono.'); return i.update(telaHistoricoServidor(a,Number(b)||0)); }
    if (tipo === 'sv' && i.isButton()) return controlarServidores(i,a,b,c);
    if (tipo === 'p') return pode(i, 'painel') ? acaoPainel(i, a, b, c) : privado(i, '❌ Seu cargo não tem acesso ao painel.');
    if (tipo === 'v') return acaoVerificacao(i, a);
    if (tipo === 't') return acaoTicket(i, a, b);
    if (tipo === 'x') return acaoPix(i, a);
    if (tipo === 'r') return acaoRegistroPix(i, a);
    if (i.isModalSubmit()) {
        if (tipo !== 'm') return;
        if (['sala', 'revanche'].includes(a)) return modalArena(i, a);
        return pode(i, 'painel') ? modalPainel(i, a, b, c) : privado(i, '❌ Seu cargo não tem acesso ao painel.');
    }
    if (i.isStringSelectMenu()) {
        if (tipo === 'loja') return comprar(i);
        if (tipo === 'resgate') return resgatar(i);
    }
    if (i.isButton()) {
        if (tipo === 'c') return ATALHOS[a]?.(i);
        if (tipo === 'girar') return girar(i);
        if (tipo === 'med') return alternarMediador(i, Number(a));
        if (tipo === 'f') return clicarFila(i, Number(a), b);
        if (tipo === 'a') return acaoArena(i, a, b);
        if (tipo === 'rk' && c) {
            const tela = ranking(a, Math.max(Number(b), 0));
            // No painel público cada pessoa navega numa cópia privada
            return i.message.flags.has(MessageFlags.Ephemeral) ? i.update(tela) : privado(i, undefined, tela);
        }
    }
}

bot.on(Events.InteractionCreate, async i => {
    try { await tratar(i); }
    catch (e) {
        console.error('Erro na interação:', e);
        const detalhe = ehAdmin(i) ? `\n-# Detalhe para o ADM: ${String(e.message).slice(0, 300)}` : '';
        await privado(i, `❌ Algo deu errado. Confira as permissões do bot e tente de novo.${detalhe}`).catch(() => {});
    }
});

// Comando ".p @jogador": só para os jogadores da arena, depois das duas confirmações
async function comandoPerfil(m) {
    if (!m.guild || m.author.bot || !ativo('perfil_arena_ativo')) return;
    const [comando, ...resto] = m.content.trim().split(/\s+/);
    if (comando.toLowerCase() !== cfg('cmd_perfil').toLowerCase()) return;
    const p = buscarPartida(m.channelId);
    if (!p || ![p.p1, p.p2].includes(m.author.id)) return;
    const responder = dados => m.reply({ ...dados, allowedMentions: { parse: [], repliedUser: false } });
    if (!['andamento', 'finalizada'].includes(p.estado)) return responder({ content: cfg('perfil_antes') });

    const adversario = m.author.id === p.p1 ? p.p2 : p.p1;
    const alvo = resto.length ? resto.join(' ').match(/<@!?(\d+)>/)?.[1] : adversario;
    if (![p.p1, p.p2].includes(alvo)) return responder({ content: `⚠️ Marque um jogador desta arena: \`${cfg('cmd_perfil')} @adversário\`` });
    const membro = await m.guild.members.fetch(alvo).catch(() => null);
    const usuarioAlvo = membro?.user ?? await bot.users.fetch(alvo);
    return responder({ embeds: [embedPerfil(usuarioAlvo)] });
}
const seguro = (nome, fn) => async (...args) => { try { await fn(...args); } catch (e) { console.error(`Erro em ${nome}:`, e); } };
bot.on(Events.MessageCreate, seguro('mensagem', async m => { if (!await filtrarMensagem(m)) { await comandoPerfil(m); await responderIAQuandoMencionada(m); } }));
bot.on(Events.MessageUpdate, seguro('edição', async (antiga, m) => { if (antiga.content !== m.content) await filtrarMensagem(m, false); }));
bot.on(Events.GuildCreate, seguro('registro de servidor', async guild => {
    if (ENV.tenantMode && guild.id !== ENV.tenantGuildId) { await guild.leave().catch(() => {}); return; }
    registrarServidor(guild); await sincronizarComandosGuilda(guild.id);
}));
bot.on(Events.GuildDelete, seguro('saída de servidor', guild => {
    if (ENV.tenantMode && guild.id === ENV.tenantGuildId) { console.log('Bot particular removido do servidor vinculado; encerrando instância.'); process.exit(0); }
    const agora=Date.now(); db.prepare('UPDATE historico_servidores SET saiu_em=?,nome=? WHERE guild_id=?').run(agora,guild.name,guild.id); db.prepare('INSERT INTO eventos_servidores (guild_id,evento,data,detalhes) VALUES (?,?,?,?)').run(guild.id,'SAIU',agora,`Bot removido de ${guild.name}`);
}));
bot.on(Events.GuildMemberAdd, seguro('entrada', entrouMembro));
bot.on(Events.GuildMemberRemove, seguro('saída', m => mensagemMembro(m, 'canal_saida_id', 'saida_mensagem')));
bot.on(Events.GuildAuditLogEntryCreate, seguro('anti-nuke', auditoria));

// Se apagarem o canal na mão, as moedas travadas voltam
bot.on(Events.ChannelDelete, canal => { clearTimeout(exclusoes.get(canal.id)); exclusoes.delete(canal.id); cancelar(canal.id); fecharRegistro(canal.id); });

const TODOS_COMANDOS = [...comandos, ...COMANDOS_MOD, ...founderFeatures.commands];
const COMANDOS_SEM_LICENCA = new Set(['ativar_key']);
const COMANDOS_SO_DONO_GLOBAL = new Set(['servidores', 'key_gerar']);

function validarCatalogoComandos() {
    const nomes = TODOS_COMANDOS.map(c => c.name);
    const duplicados = nomes.filter((nome, indice) => nomes.indexOf(nome) !== indice);
    if (duplicados.length) throw new Error(`Há comandos duplicados no projeto: ${[...new Set(duplicados)].join(', ')}`);
    if (TODOS_COMANDOS.length > 100) throw new Error(`O projeto possui ${TODOS_COMANDOS.length} comandos; o Discord permite no máximo 100 comandos de barra por aplicação.`);
}

async function sincronizarComandosGuilda(guildId) {
    const guild = bot.guilds.cache.get(guildId) || await bot.guilds.fetch(guildId).catch(() => null);
    if (!guild) throw new Error(`Servidor ${guildId} não está acessível pelo bot.`);
    const licenciada = ENV.tenantMode || licencaValida(guild.id, guild.ownerId);
    const servidorPrincipal = ENV.centralMode && !!ENV.guildId && guild.id === ENV.guildId;
    let lista;
    if (ENV.tenantMode) {
        const bloqueados = new Set(['ativar_key','renovar_key','key_gerar','servidores']);
        lista = TODOS_COMANDOS.filter(c => !bloqueados.has(c.name));
    } else if (!licenciada) {
        lista = TODOS_COMANDOS.filter(c => COMANDOS_SEM_LICENCA.has(c.name));
    } else if (servidorPrincipal) {
        // Após a KEY Rick, o servidor principal recebe inclusive os comandos de fundador.
        lista = TODOS_COMANDOS;
    } else {
        // Servidores licenciados recebem os recursos do produto, nunca a gestão global.
        lista = TODOS_COMANDOS.filter(c => !COMANDOS_SO_DONO_GLOBAL.has(c.name));
    }
    const rest = new REST().setToken(ENV.token);
    const publicados = await rest.put(Routes.applicationGuildCommands(ENV.clientId, guild.id), {
        body: lista.map(c => c.toJSON())
    });
    if (!Array.isArray(publicados) || publicados.length !== lista.length) {
        throw new Error(`Sincronização incompleta em ${guild.name}: esperados ${lista.length}, Discord retornou ${Array.isArray(publicados) ? publicados.length : 'resposta inválida'} comandos.`);
    }
    const nomesPublicados = new Set(publicados.map(c => c.name));
    const ausentes = lista.map(c => c.name).filter(nome => !nomesPublicados.has(nome));
    if (ausentes.length) throw new Error(`O Discord não confirmou estes comandos: ${ausentes.join(', ')}`);
    console.log(`✅ Sincronização confirmada: ${publicados.length}/${lista.length} comandos em ${guild.name} (${guild.id}) — ${licenciada ? (servidorPrincipal ? 'servidor principal/fundador' : 'licenciado') : 'aguardando KEY'}.`);
    return publicados.length;
}

bot.once(Events.ClientReady, async () => {
    console.log(`🚀 ONLINE: ${bot.user.tag}`);
    try { validarCatalogoComandos(); }
    catch (e) { console.error('❌ Catálogo de comandos inválido:', e.message); process.exit(1); return; }
    if (ENV.centralMode && (!/^\d{17,20}$/.test(String(ENV.guildId || '')) || !/^\d{17,20}$/.test(String(ENV.donoId || '')))) {
        console.error('❌ No modo central, GUILD_ID e DONO_ID devem ser IDs Discord válidos de 17 a 20 dígitos.');
        process.exit(1); return;
    }
    if (ENV.centralMode) {
        try {
            const { createCentralSync } = require('./src/services/central-sync');
            const centralSync = createCentralSync(db);
            const resultado = await centralSync.sync();
            console.log(`☁️ Supabase sincronizado: ${resultado.customers} clientes, ${resultado.keys} keys, ${resultado.bots} bots.`);
            const timerSupabase = setInterval(() => centralSync.sync()
                .then(r => console.log(`☁️ Supabase atualizado: ${r.bots} bots, ${r.events} eventos.`))
                .catch(e => console.error(`❌ Falha na sincronização Supabase: ${e.message}`)), 15000);
            timerSupabase.unref?.();
        } catch (e) {
            console.error(`❌ Não foi possível iniciar a integração com o Supabase: ${e.message}`);
            process.exit(1);
            return;
        }
    }
    atualizarStatus();
    if (ENV.tenantMode) {
        const guild = bot.guilds.cache.get(ENV.tenantGuildId);
        if (!guild) { process.send?.({ type: 'tenant_error', message: 'O bot ainda não foi convidado para o servidor informado.' }); bot.destroy(); process.exit(1); return; }
        if (bot.user.id !== ENV.clientId) { process.send?.({ type: 'tenant_error', message: 'O token pertence a uma aplicação diferente do ID informado.' }); bot.destroy(); process.exit(1); return; }
        const expira = ENV.tenantExpiresAt;
        db.prepare('INSERT INTO licencas (guild_id,dono_id,chave_id,ativada_em,expira_em,ativa) VALUES (?,?,0,?,?,1) ON CONFLICT(guild_id) DO UPDATE SET dono_id=excluded.dono_id,expira_em=excluded.expira_em,ativa=1').run(guild.id, ENV.donoId, Date.now(), expira);
        registrarServidor(guild);
        await sincronizarComandosGuilda(guild.id);
        process.send?.({ type: 'tenant_ready', guildId: guild.id, botId: bot.user.id });
        console.log(`🤖 Instância particular pronta para ${guild.id}; banco isolado: ${DB_PATH}`);
        const monitor = setInterval(() => { if (Date.now() >= expira) { console.log('⏰ Licença expirada; encerrando instância.'); process.exit(0); } }, 15000);
        monitor.unref?.();
        return;
    }
    if (ENV.centralMode) {
        await carregarBotsClientes();
    }
    const rest = new REST().setToken(ENV.token);
    try {
        // Remove o registro global antigo: cada servidor passa a receber apenas os comandos permitidos pela sua licença.
        await rest.put(Routes.applicationCommands(ENV.clientId), { body: [] });
        for (const guild of bot.guilds.cache.values()) {
            registrarServidor(guild);
            await sincronizarComandosGuilda(guild.id);
        }
        console.log('✅ Comandos sincronizados individualmente por servidor/licença!');
        // Cada cliente tem sua própria instância; o processo central apenas gerencia as instâncias e licenças.
    } catch (e) { console.error('❌ Erro ao registrar comandos:', e); }
});

process.on('unhandledRejection', e => console.error('Erro não tratado:', e));

if (require.main !== module) {
    module.exports = { tratar, comandoPerfil, filtrarMensagem, entrouMembro, auditoria, db, bot, comandos: [...comandos, ...COMANDOS_MOD, ...founderFeatures.commands], founderFeatures }; // usado apenas em testes
} else if (!ENV.token || !ENV.clientId || (ENV.centralMode && (!ENV.donoId || !process.env.TOKEN_ENCRYPTION_KEY || process.env.TOKEN_ENCRYPTION_KEY.length < 32 || !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY))) {
    console.error('❌ Defina DISCORD_TOKEN, CLIENT_ID, DONO_ID, TOKEN_ENCRYPTION_KEY (32+ caracteres), SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no modo central.');
    process.exit(1);
} else {
    bot.login(ENV.token).catch(e => {
        console.error(/disallowed intents/i.test(e.message)
            ? '❌ Ligue "Server Members Intent" e "Message Content Intent" em discord.com/developers > seu bot > Bot.'
            : `❌ Falha no login: ${e.message}`);
        process.exit(1);
    });
}
