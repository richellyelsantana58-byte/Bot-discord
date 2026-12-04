'use strict';
const { SlashCommandBuilder, EmbedBuilder, AttachmentBuilder, PermissionFlagsBits, ChannelType, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const fs = require('fs');
const path = require('path');
const { joinVoiceChannel, getVoiceConnection } = require('@discordjs/voice');

// Extensão v2: todos os novos registros usam guild_id e nunca compartilham IDs entre servidores.
function installFounderFeatures(db, bot) {
  // O Discord aceita no máximo 5 botões por ActionRow.
  const linhasBotoes = botoes => {
    const linhas = [];
    for (let n = 0; n < botoes.length; n += 5) linhas.push(new ActionRowBuilder().addComponents(...botoes.slice(n, n + 5)));
    return linhas;
  };
  db.exec(`
    CREATE TABLE IF NOT EXISTS f2_arenas (
      guild_id TEXT NOT NULL, id INTEGER NOT NULL, nome TEXT NOT NULL, canal_id TEXT,
      status TEXT NOT NULL DEFAULT 'aberta', jogadores TEXT NOT NULL DEFAULT '[]', mediador_id TEXT,
      regras TEXT DEFAULT '', valor INTEGER DEFAULT 0, criada_em INTEGER NOT NULL, atualizada_em INTEGER NOT NULL,
      excluida_em INTEGER, PRIMARY KEY(guild_id,id)
    );
    CREATE TABLE IF NOT EXISTS f2_jogadores (
      guild_id TEXT NOT NULL, user_id TEXT NOT NULL, wins INTEGER DEFAULT 0, losses INTEGER DEFAULT 0,
      avisos INTEGER DEFAULT 0, suspenso_ate INTEGER DEFAULT 0, criado_em INTEGER NOT NULL,
      PRIMARY KEY(guild_id,user_id)
    );
    CREATE TABLE IF NOT EXISTS f2_partidas (
      guild_id TEXT NOT NULL, id INTEGER NOT NULL, arena_id INTEGER, p1 TEXT, p2 TEXT,
      mediador_id TEXT, vencedor_id TEXT, estado TEXT DEFAULT 'andamento', criada_em INTEGER NOT NULL,
      finalizada_em INTEGER, PRIMARY KEY(guild_id,id)
    );
    CREATE TABLE IF NOT EXISTS f2_mediadores (
      guild_id TEXT NOT NULL, user_id TEXT NOT NULL, disponivel INTEGER DEFAULT 1,
      partidas INTEGER DEFAULT 0, ultima_atividade INTEGER DEFAULT 0, PRIMARY KEY(guild_id,user_id)
    );
    CREATE TABLE IF NOT EXISTS f2_agendamentos (
      id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, canal_id TEXT NOT NULL,
      conteudo TEXT NOT NULL, enviar_em INTEGER NOT NULL, enviado_em INTEGER, criado_por TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS f2_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, ator_id TEXT,
      acao TEXT NOT NULL, detalhes TEXT, criado_em INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS f2_config (
      guild_id TEXT NOT NULL, chave TEXT NOT NULL, valor TEXT, PRIMARY KEY(guild_id,chave)
    );
    CREATE TABLE IF NOT EXISTS f2_rodizio_paineis (
      guild_id TEXT PRIMARY KEY, canal_id TEXT NOT NULL, mensagem_id TEXT NOT NULL, atualizado_em INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS f2_influ_filas (
      id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, influencer_id TEXT NOT NULL,
      jogo TEXT NOT NULL, nome TEXT NOT NULL, preco INTEGER NOT NULL DEFAULT 0, modo TEXT NOT NULL,
      regras TEXT NOT NULL, vagas INTEGER NOT NULL DEFAULT 20, canal_id TEXT NOT NULL, mensagem_id TEXT,
      status TEXT NOT NULL DEFAULT 'aberta', partida_ativa INTEGER, criada_em INTEGER NOT NULL, room_id TEXT
    );
    CREATE TABLE IF NOT EXISTS f2_influ_entradas (
      id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, fila_id INTEGER NOT NULL,
      user_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'aguardando', entrou_em INTEGER NOT NULL,
      chamado_em INTEGER, UNIQUE(fila_id,user_id)
    );
    CREATE TABLE IF NOT EXISTS f2_privacidade_dm (guild_id TEXT NOT NULL, user_id TEXT NOT NULL, aceitou INTEGER NOT NULL DEFAULT 0, atualizado_em INTEGER NOT NULL, PRIMARY KEY(guild_id,user_id));
    CREATE TABLE IF NOT EXISTS f2_parcerias (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, user_id TEXT NOT NULL, nome TEXT NOT NULL, convite TEXT NOT NULL, descricao TEXT NOT NULL, comprovante TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pendente', criado_em INTEGER NOT NULL, revisado_por TEXT, revisado_em INTEGER);
    CREATE TABLE IF NOT EXISTS f2_parceria_config (guild_id TEXT PRIMARY KEY, canal_revisao TEXT, canal_publicacao TEXT);
    CREATE TABLE IF NOT EXISTS f2_jogos (id TEXT PRIMARY KEY, guild_id TEXT NOT NULL, user_id TEXT NOT NULL, tipo TEXT NOT NULL, estado TEXT NOT NULL, dados TEXT, criado_em INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS f2_influ_partidas (
      id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, fila_id INTEGER NOT NULL,
      jogador_id TEXT NOT NULL, influencer_id TEXT NOT NULL, canal_id TEXT,
      status TEXT NOT NULL DEFAULT 'criando', criada_em INTEGER NOT NULL, finalizada_em INTEGER,
      finalizada_por TEXT, player_confirmed INTEGER NOT NULL DEFAULT 0, influencer_confirmed INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS f2_influ_queue_order ON f2_influ_entradas(fila_id,status,id);
    CREATE INDEX IF NOT EXISTS f2_logs_guild_date ON f2_logs(guild_id,criado_em);
    CREATE INDEX IF NOT EXISTS f2_agenda_due ON f2_agendamentos(enviado_em,enviar_em);
  `);

  // Migração segura para bancos já existentes.
  const influCols = db.prepare('PRAGMA table_info(f2_influ_filas)').all().map(c=>c.name);
  if (!influCols.includes('room_id')) db.exec('ALTER TABLE f2_influ_filas ADD COLUMN room_id TEXT');
  const partidaCols = db.prepare('PRAGMA table_info(f2_influ_partidas)').all().map(c=>c.name);
  if (!partidaCols.includes('player_confirmed')) db.exec('ALTER TABLE f2_influ_partidas ADD COLUMN player_confirmed INTEGER NOT NULL DEFAULT 0');
  if (!partidaCols.includes('influencer_confirmed')) db.exec('ALTER TABLE f2_influ_partidas ADD COLUMN influencer_confirmed INTEGER NOT NULL DEFAULT 0');

  const jogoCols=db.prepare('PRAGMA table_info(f2_jogos)').all().map(c=>c.name);
  if(!jogoCols.includes('dados')) db.exec('ALTER TABLE f2_jogos ADD COLUMN dados TEXT');
  if(!jogoCols.includes('player2_id')) db.exec('ALTER TABLE f2_jogos ADD COLUMN player2_id TEXT');

  const log = db.prepare('INSERT INTO f2_logs(guild_id,ator_id,acao,detalhes,criado_em) VALUES(?,?,?,?,?)');
  const audit = (g,u,a,d='') => log.run(g,u,a,String(d).slice(0,1500),Date.now());
  const nextId = table => db.prepare(`SELECT COALESCE(MAX(id),0)+1 n FROM ${table} WHERE guild_id=?`);
  const admin = i => i.memberPermissions?.has(PermissionFlagsBits.Administrator) || i.guild?.ownerId === i.user.id || i.user.id === process.env.DONO_ID;
  const voiceConnections = new Map();
  const cmds = [
    new SlashCommandBuilder().setName('arenaadm').setDescription('⚔︎・Administrar arenas deste servidor')
      .addSubcommand(s=>s.setName('criar').setDescription('Criar arena').addStringOption(o=>o.setName('nome').setDescription('Nome').setRequired(true)).addChannelOption(o=>o.setName('canal').setDescription('Canal da arena')).addStringOption(o=>o.setName('regras').setDescription('Regras')).addIntegerOption(o=>o.setName('valor').setDescription('Valor em moedas').setMinValue(0)))
      .addSubcommand(s=>s.setName('listar').setDescription('Listar arenas'))
      .addSubcommand(s=>s.setName('editar').setDescription('Editar arena').addIntegerOption(o=>o.setName('id').setDescription('ID').setRequired(true)).addStringOption(o=>o.setName('nome').setDescription('Novo nome')).addStringOption(o=>o.setName('status').setDescription('Status').addChoices({name:'Aberta',value:'aberta'},{name:'Em andamento',value:'andamento'},{name:'Finalizada',value:'finalizada'})).addStringOption(o=>o.setName('regras').setDescription('Novas regras')))
      .addSubcommand(s=>s.setName('excluir').setDescription('Excluir arena (recuperável por backup)').addIntegerOption(o=>o.setName('id').setDescription('ID').setRequired(true))),
    new SlashCommandBuilder().setName('jogadoradm').setDescription('✧・Cadastro e histórico de jogador')
      .addSubcommand(s=>s.setName('ver').setDescription('Ver perfil').addUserOption(o=>o.setName('jogador').setDescription('Jogador').setRequired(true)))
      .addSubcommand(s=>s.setName('aviso').setDescription('Registrar aviso').addUserOption(o=>o.setName('jogador').setDescription('Jogador').setRequired(true)))
      .addSubcommand(s=>s.setName('suspender').setDescription('Suspender por horas').addUserOption(o=>o.setName('jogador').setDescription('Jogador').setRequired(true)).addIntegerOption(o=>o.setName('horas').setDescription('Duração em horas').setMinValue(1).setMaxValue(720).setRequired(true))),
    new SlashCommandBuilder().setName('mediadoradm').setDescription('✧・Gerenciar mediadores')
      .addSubcommand(s=>s.setName('disponibilidade').setDescription('Alterar disponibilidade').addUserOption(o=>o.setName('mediador').setDescription('Mediador').setRequired(true)).addBooleanOption(o=>o.setName('disponivel').setDescription('Disponível?').setRequired(true)))
      .addSubcommand(s=>s.setName('relatorio').setDescription('Relatório de mediador').addUserOption(o=>o.setName('mediador').setDescription('Mediador').setRequired(true))),
    new SlashCommandBuilder().setName('agendar').setDescription('✧・Agendar mensagem neste servidor').addChannelOption(o=>o.setName('canal').setDescription('Canal').setRequired(true)).addStringOption(o=>o.setName('mensagem').setDescription('Mensagem').setRequired(true).setMaxLength(1900)).addStringOption(o=>o.setName('quando').setDescription('Data/hora ISO, ex.: 2026-12-15T18:30:00-03:00').setRequired(true)),
    new SlashCommandBuilder().setName('relatorio').setDescription('✧・Relatório administrativo deste servidor'),
    new SlashCommandBuilder().setName('backup').setDescription('✧・Baixar backup dos dados deste servidor'),
    new SlashCommandBuilder().setName('rodizio').setDescription('⚔︎・Painel administrativo do rodízio de mediadores')
      .addSubcommand(s=>s.setName('painel').setDescription('Publicar ou atualizar o painel do rodízio').addChannelOption(o=>o.setName('canal').setDescription('Canal para publicar o painel').addChannelTypes(ChannelType.GuildText).setRequired(true)))
      .addSubcommand(s=>s.setName('ver').setDescription('Ver a ordem atual do rodízio'))
      .addSubcommand(s=>s.setName('adicionar').setDescription('Adicionar mediador ao rodízio').addUserOption(o=>o.setName('mediador').setDescription('Mediador').setRequired(true)))
      .addSubcommand(s=>s.setName('remover').setDescription('Retirar mediador do rodízio').addUserOption(o=>o.setName('mediador').setDescription('Mediador').setRequired(true)))
      .addSubcommand(s=>s.setName('resetar').setDescription('Reiniciar a ordem de atendimento')),
    new SlashCommandBuilder().setName('voz').setDescription('✧・Conectar o bot silenciosamente a um canal de voz')
      .addSubcommand(s=>s.setName('entrar').setDescription('Entrar no seu canal de voz atual'))
      .addSubcommand(s=>s.setName('sair').setDescription('Sair do canal de voz')),
    new SlashCommandBuilder().setName('minijogo').setDescription('🎮・Abrir um minijogo interativo')
      .addStringOption(o=>o.setName('jogo').setDescription('Escolha o jogo').setRequired(true).addChoices({name:'Campo minado',value:'bomba'},{name:'Adivinhe o número',value:'numero'},{name:'Pedra, papel e tesoura',value:'ppt'},{name:'Quiz',value:'quiz'})),
    new SlashCommandBuilder().setName('parceria').setDescription('✧・Sistema de parcerias')
      .addSubcommand(s=>s.setName('configurar').setDescription('Configurar canais de revisão e publicação').addChannelOption(o=>o.setName('revisao').setDescription('Canal privado da equipe').addChannelTypes(ChannelType.GuildText).setRequired(true)).addChannelOption(o=>o.setName('publicacao').setDescription('Canal de parcerias aprovadas').addChannelTypes(ChannelType.GuildText).setRequired(true)))
      .addSubcommand(s=>s.setName('solicitar').setDescription('Enviar uma solicitação de parceria')),
    new SlashCommandBuilder().setName('mensagens_privadas').setDescription('✧・Controlar recebimento de campanhas do servidor')
      .addSubcommand(s=>s.setName('aceitar').setDescription('Aceitar receber novidades por DM'))
      .addSubcommand(s=>s.setName('recusar').setDescription('Parar de receber mensagens por DM')),
    new SlashCommandBuilder().setName('campanha').setDescription('✧・Enviar uma campanha somente a membros que aceitaram')
      .addStringOption(o=>o.setName('mensagem').setDescription('Texto da mensagem').setRequired(true).setMaxLength(1500)),
    new SlashCommandBuilder().setName('fila_influ').setDescription('✧・Criar e administrar fila para jogar com influenciador')
      .addSubcommand(s=>s.setName('criar').setDescription('Configurar uma nova fila de influenciador')
        .addStringOption(o=>o.setName('jogo').setDescription('Nome do jogo (primeiro passo)').setRequired(true).setMaxLength(60))
        .addStringOption(o=>o.setName('nome').setDescription('Nome/título da fila').setRequired(true).setMaxLength(80))
        .addNumberOption(o=>o.setName('preco').setDescription('Preço informado em reais (não processa pagamentos)').setRequired(true).setMinValue(0).setMaxValue(10000))
        .addStringOption(o=>o.setName('modo').setDescription('Modo de jogo').setRequired(true).setMaxLength(80))
        .addStringOption(o=>o.setName('regras').setDescription('Regras da fila').setRequired(true).setMaxLength(1000))
        .addIntegerOption(o=>o.setName('vagas').setDescription('Limite de pessoas na fila').setRequired(true).setMinValue(1).setMaxValue(100))
        .addChannelOption(o=>o.setName('canal').setDescription('Canal onde a fila será publicada').addChannelTypes(ChannelType.GuildText).setRequired(true))
        .addUserOption(o=>o.setName('influenciador').setDescription('Influenciador (opcional; outro usuário exige ADM)')))
      .addSubcommand(s=>s.setName('listar').setDescription('Listar suas filas de influenciador'))
      .addSubcommand(s=>s.setName('pausar').setDescription('Pausar novas entradas').addIntegerOption(o=>o.setName('id').setDescription('ID da fila').setRequired(true)))
      .addSubcommand(s=>s.setName('abrir').setDescription('Reabrir a fila').addIntegerOption(o=>o.setName('id').setDescription('ID da fila').setRequired(true)))
      .addSubcommand(s=>s.setName('encerrar').setDescription('Encerrar uma fila').addIntegerOption(o=>o.setName('id').setDescription('ID da fila').setRequired(true)))
  ];

  const mention = id => `<@${id}>`;
  const influFila = id => db.prepare('SELECT * FROM f2_influ_filas WHERE id=?').get(id);
  const influEntradas = id => db.prepare("SELECT * FROM f2_influ_entradas WHERE fila_id=? AND status IN ('aguardando','em_partida') ORDER BY id").all(id);
  const rodizioRows = guildId => db.prepare('SELECT user_id AS id,disponivel AS ativo,ultima_atividade AS ultima FROM f2_mediadores WHERE guild_id=? AND disponivel=1 ORDER BY ultima_atividade ASC,user_id ASC').all(guildId);
  const adminOnly = async i => { if (admin(i)) return true; await i.reply({content:'🚫 Apenas administradores podem usar esta função.',ephemeral:true}); return false; };
  const rodizioPayload = guildId => {
    const rows=rodizioRows(guildId);
    const desc=rows.length?rows.map((m,n)=>`${n===0?'➡️':'▫️'} **${n+1}.** <@${m.id}>`).join('\n'):'*Nenhum mediador disponível. Use /rodizio adicionar ou o botão Entrar.*';
    return {embeds:[new EmbedBuilder().setColor(0xE50914).setTitle('⚔︎・RODÍZIO DE MODERAÇÃO').setDescription(`A próxima arena será atribuída ao mediador disponível há mais tempo sem atendimento.\n\n${desc}`).setFooter({text:'DJ-CS • Controle administrativo'})],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('rz:entrar').setLabel('Entrar no rodízio').setEmoji('🟢').setStyle(ButtonStyle.Success),new ButtonBuilder().setCustomId('rz:sair').setLabel('Ficar indisponível').setEmoji('💤').setStyle(ButtonStyle.Secondary))]};
  };
  async function atualizarPainelRodizio(guildId) {
    const p=db.prepare('SELECT * FROM f2_rodizio_paineis WHERE guild_id=?').get(guildId); if(!p) return;
    const guild=bot.guilds.cache.get(guildId); const channel=guild&&await guild.channels.fetch(p.canal_id).catch(()=>null);
    const message=channel&&await channel.messages.fetch(p.mensagem_id).catch(()=>null);
    if(message) await message.edit(rodizioPayload(guildId)).catch(console.error);
  }
  const influPayload = fila => {
    const entradas=influEntradas(fila.id);
    const ativas=db.prepare("SELECT * FROM f2_influ_partidas WHERE fila_id=? AND status IN ('criando','aguardando_confirmacao','andamento') ORDER BY id DESC LIMIT 1").get(fila.id);
    const ocupado=!!ativas || fila.status==='ocupada';
    const status=fila.status==='encerrada'?'🔒 Encerrada':fila.status==='pausada'?'⏸️ Pausada':ocupado?'🎮 Influenciador em arena':'🟢 Aberta';
    const lista=entradas.map((e,n)=>`${e.status==='em_partida'?'🎮':n===0?'➡️':'▫️'} **${n+1}.** <@${e.user_id}>${e.status==='em_partida'?' — em partida':''}`).join('\n')||'*Ainda não há participantes.*';
    const embed=new EmbedBuilder().setColor(ocupado?0xFFFFFF:0xE50914).setTitle(`✧・${fila.nome}`.slice(0,256)).setDescription(`**Jogo:** ${fila.jogo}\n**Influenciador:** <@${fila.influencer_id}>\n**Modo:** ${fila.modo}\n**Preço informado:** ${fila.preco===0?'Gratuito':`R$ ${Number(fila.preco).toFixed(2)}`}\n**Vagas:** ${entradas.length}/${fila.vagas}\n**Status:** ${status}\n\n**Regras:**\n${fila.regras}\n\n**Fila:**\n${lista}\n\n**🆔 ID da sala:** ${fila.room_id ? `\`${fila.room_id}\`` : '*Ainda não informado*'}`.slice(0,4000));
    const disabled=!['aberta','ocupada'].includes(fila.status)||entradas.length>=fila.vagas;
    const label=ocupado?'Entrar como próximo':'Entrar na fila';
    return {embeds:[embed],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`if:entrar:${fila.id}`).setLabel(label).setEmoji('⚔️').setStyle(ButtonStyle.Success).setDisabled(disabled),new ButtonBuilder().setCustomId(`if:sair:${fila.id}`).setLabel('Sair da fila').setEmoji('↩️').setStyle(ButtonStyle.Secondary).setDisabled(fila.status==='encerrada'),new ButtonBuilder().setCustomId(`if:gear:${fila.id}`).setLabel('Configurações').setEmoji('⚙️').setStyle(ButtonStyle.Secondary))]};
  };
  async function atualizarPainelInflu(filaId) {
    const f=influFila(filaId); if(!f||!f.mensagem_id) return;
    const guild=bot.guilds.cache.get(f.guild_id); const channel=guild&&await guild.channels.fetch(f.canal_id).catch(()=>null);
    const message=channel&&await channel.messages.fetch(f.mensagem_id).catch(()=>null);
    if(message) await message.edit(influPayload(f)).catch(console.error);
  }
  async function iniciarProximo(filaId, guild) {
    const f=influFila(filaId); if(!f||!['aberta','ocupada'].includes(f.status)) return null;
    const ativa=db.prepare("SELECT id FROM f2_influ_partidas WHERE fila_id=? AND status IN ('criando','aguardando_confirmacao','andamento') LIMIT 1").get(filaId);
    if(ativa) { db.prepare("UPDATE f2_influ_filas SET status='ocupada',partida_ativa=? WHERE id=?").run(ativa.id,filaId); await atualizarPainelInflu(filaId); return ativa; }
    const prox=db.prepare("SELECT * FROM f2_influ_entradas WHERE fila_id=? AND status='aguardando' ORDER BY id LIMIT 1").get(filaId);
    if(!prox) { db.prepare("UPDATE f2_influ_filas SET status='aberta',partida_ativa=NULL WHERE id=? AND status!='encerrada'").run(filaId); await atualizarPainelInflu(filaId); return null; }
    const partidaId=db.prepare('INSERT INTO f2_influ_partidas(guild_id,fila_id,jogador_id,influencer_id,status,criada_em) VALUES(?,?,?,?,?,?)').run(f.guild_id,filaId,prox.user_id,f.influencer_id,'criando',Date.now()).lastInsertRowid;
    db.prepare("UPDATE f2_influ_entradas SET status='em_partida',chamado_em=? WHERE id=?").run(Date.now(),prox.id);
    db.prepare("UPDATE f2_influ_filas SET status='ocupada',partida_ativa=? WHERE id=?").run(partidaId,filaId);
    await atualizarPainelInflu(filaId);
    try {
      const channel=await guild.channels.create({name:`influ-${String(partidaId).slice(-5)}`,type:ChannelType.GuildText,parent:(await guild.channels.fetch(f.canal_id).catch(()=>null))?.parentId||undefined,permissionOverwrites:[
        {id:guild.roles.everyone.id,deny:[PermissionFlagsBits.ViewChannel]},
        {id:f.influencer_id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]},
        {id:prox.user_id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]},
        {id:bot.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.ManageChannels,PermissionFlagsBits.EmbedLinks]}
      ]});
      db.prepare("UPDATE f2_influ_partidas SET canal_id=?,status='aguardando_confirmacao' WHERE id=?").run(channel.id,partidaId);
      await channel.send(influMatchConfirmPayload(db.prepare('SELECT * FROM f2_influ_partidas WHERE id=?').get(partidaId), f));
      await atualizarPainelInflu(filaId); return {id:partidaId,channel};
    } catch(e) {
      console.error('Erro ao criar arena do influenciador:',e);
      db.prepare("UPDATE f2_influ_partidas SET status='falha',finalizada_em=? WHERE id=?").run(Date.now(),partidaId);
      db.prepare("UPDATE f2_influ_entradas SET status='aguardando',chamado_em=NULL WHERE id=?").run(prox.id);
      db.prepare("UPDATE f2_influ_filas SET status='aberta',partida_ativa=NULL WHERE id=?").run(filaId);
      await atualizarPainelInflu(filaId);
      return {error:e};
    }
  }
  const influPartida = id => db.prepare('SELECT * FROM f2_influ_partidas WHERE id=?').get(id);
  const influMatchConfirmPayload = (p, f) => ({
    embeds:[new EmbedBuilder().setColor(0xE50914).setTitle('🎮 ARENA COM INFLUENCIADOR')
      .setDescription(`**Jogo:** ${f.jogo}\n**Modo:** ${f.modo}\n**Influenciador:** <@${p.influencer_id}> ${p.influencer_confirmed?'✅':'⏳'}\n**Participante:** <@${p.jogador_id}> ${p.player_confirmed?'✅':'⏳'}\n\nOs dois precisam confirmar para iniciar a partida. Qualquer um dos participantes pode cancelar enquanto aguarda.`)],
    components:[new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`if:confirmar:${p.id}`).setLabel('Confirmar').setEmoji('✅').setStyle(ButtonStyle.Success).setDisabled(!!(p.player_confirmed && p.influencer_confirmed)),
      new ButtonBuilder().setCustomId(`if:cancelar:${p.id}`).setLabel('Cancelar').setEmoji('❌').setStyle(ButtonStyle.Danger)
    )]
  });
  const influMatchAdminPayload = (p, f) => ({
    embeds:[new EmbedBuilder().setColor(0xFFFFFF).setTitle('🛡️・PAINEL ADMINISTRATIVO DA ARENA')
      .setDescription(`Os dois participantes confirmaram. A partida está liberada.\n\n**Jogo:** ${f.jogo}\n**Modo:** ${f.modo}\n**Influenciador:** <@${p.influencer_id}>\n**Participante:** <@${p.jogador_id}>\n\nSomente administradores podem usar os controles abaixo.`)],
    components:[new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`if:admfinalizar:${p.id}`).setLabel('Finalizar arena e chamar próximo').setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`if:admcancelar:${p.id}`).setLabel('Cancelar arena').setEmoji('❌').setStyle(ButtonStyle.Danger)
    )]
  });
  async function cancelarInflu(partidaId, i, adminAction=false) {
    const p=influPartida(partidaId);
    if(!p || !['criando','aguardando_confirmacao','andamento'].includes(p.status)) return i.reply({content:'⚠️ Esta arena já foi encerrada ou não existe.',ephemeral:true});
    if(adminAction ? !admin(i) : (i.user.id!==p.influencer_id && i.user.id!==p.jogador_id))
      return i.reply({content:adminAction?'🚫 Somente administradores podem cancelar pelo painel administrativo.':'🚫 Somente o influenciador e o participante desta arena podem cancelar antes do início.',ephemeral:true});
    db.prepare("UPDATE f2_influ_partidas SET status='cancelada',finalizada_em=?,finalizada_por=? WHERE id=?").run(Date.now(),i.user.id,partidaId);
    db.prepare("UPDATE f2_influ_entradas SET status='desistiu' WHERE fila_id=? AND user_id=? AND status='em_partida'").run(p.fila_id,p.jogador_id);
    db.prepare("UPDATE f2_influ_filas SET status=CASE WHEN status='ocupada' THEN 'aberta' ELSE status END,partida_ativa=NULL WHERE id=?").run(p.fila_id);
    await i.update({embeds:[new EmbedBuilder().setColor(0xE50914).setTitle('❌ ARENA CANCELADA').setDescription(`Arena cancelada por <@${i.user.id}>. A fila foi liberada novamente.`)],components:[]});
    await atualizarPainelInflu(p.fila_id);
    const prox=await iniciarProximo(p.fila_id,i.guild);
    if(prox?.error) await i.followUp({content:'⚠️ A arena foi cancelada, mas não consegui chamar o próximo da fila. Confira a permissão Gerenciar Canais.',ephemeral:true});
  }
  async function confirmarInflu(partidaId, i) {
    const p=influPartida(partidaId);
    if(!p || p.status!=='aguardando_confirmacao') return i.reply({content:'⚠️ Esta arena não está aguardando confirmação.',ephemeral:true});
    if(i.user.id===p.jogador_id) db.prepare('UPDATE f2_influ_partidas SET player_confirmed=1 WHERE id=?').run(partidaId);
    else if(i.user.id===p.influencer_id) db.prepare('UPDATE f2_influ_partidas SET influencer_confirmed=1 WHERE id=?').run(partidaId);
    else return i.reply({content:'🚫 Somente o influenciador e o participante desta arena podem confirmar.',ephemeral:true});
    const atualizado=influPartida(partidaId), f=influFila(p.fila_id);
    if(atualizado.player_confirmed && atualizado.influencer_confirmed) {
      db.prepare("UPDATE f2_influ_partidas SET status='andamento' WHERE id=? AND status='aguardando_confirmacao'").run(partidaId);
      await i.update(influMatchAdminPayload(influPartida(partidaId),f));
    } else {
      await i.update(influMatchConfirmPayload(atualizado,f));
      await i.followUp({content:'✅ Sua confirmação foi registrada. Aguardando a outra pessoa.',ephemeral:true});
    }
  }
  async function finalizarInflu(partidaId, i) {
    if(!admin(i)) return i.reply({content:'🚫 Somente administradores podem usar os controles desta arena.',ephemeral:true});
    const p=influPartida(partidaId);
    if(!p||p.status!=='andamento') return i.reply({content:'⚠️ Esta arena ainda não foi confirmada pelos dois participantes ou já foi finalizada.',ephemeral:true});
    db.prepare("UPDATE f2_influ_partidas SET status='finalizada',finalizada_em=?,finalizada_por=? WHERE id=?").run(Date.now(),i.user.id,partidaId);
    db.prepare("UPDATE f2_influ_entradas SET status='concluida' WHERE fila_id=? AND user_id=? AND status='em_partida'").run(p.fila_id,p.jogador_id);
    db.prepare("UPDATE f2_influ_filas SET status=CASE WHEN status='ocupada' THEN 'aberta' ELSE status END,partida_ativa=NULL WHERE id=?").run(p.fila_id);
    await i.update({embeds:[new EmbedBuilder().setColor(0xFFFFFF).setTitle('✅ ARENA FINALIZADA').setDescription(`Partida encerrada pelo administrador <@${i.user.id}>. O próximo da fila será chamado.`)],components:[]});
    await atualizarPainelInflu(p.fila_id);
    const prox=await iniciarProximo(p.fila_id,i.guild);
    if(prox?.error) await i.followUp({content:'⚠️ A partida terminou, mas não consegui criar a próxima arena. Confira a permissão Gerenciar Canais do bot.',ephemeral:true});
  }

  const influencerOnly = (i, f) => i.user.id === f.influencer_id;
  const influencerControlPanel = f => ({content:`⚙️ **Configurações da fila #${f.id} — ${f.nome}**\nSomente o influenciador responsável pode alterar estas opções.\n\n**Jogo:** ${f.jogo}\n**Modo:** ${f.modo}\n**ID da sala:** ${f.room_id || 'Não informado'}\n**Status:** ${f.status}`,ephemeral:true,components:[
    new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`if:config:${f.id}`).setLabel('Editar informações / ID da sala').setEmoji('📝').setStyle(ButtonStyle.Primary)),
    new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`if:toggle:${f.id}`).setLabel(f.status==='pausada'?'Reabrir fila':'Pausar fila').setEmoji(f.status==='pausada'?'▶️':'⏸️').setStyle(ButtonStyle.Secondary),new ButtonBuilder().setCustomId(`if:close:${f.id}`).setLabel('Encerrar fila').setEmoji('🔒').setStyle(ButtonStyle.Danger))
  ]});
  function influencerConfigModal(f) {
    const modal=new ModalBuilder().setCustomId(`if:saveconfig:${f.id}`).setTitle(`Configurar fila #${f.id}`);
    const field=(id,label,value,style=TextInputStyle.Short,required=false,max=1000)=>new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(required).setMaxLength(max).setValue(String(value||'').slice(0,max)));
    modal.addComponents(field('room_id','ID da sala / conta',f.room_id,TextInputStyle.Short,false,100),field('jogo','Jogo',f.jogo,TextInputStyle.Short,true,60),field('modo','Modo',f.modo,TextInputStyle.Short,true,80),field('regras','Regras',f.regras,TextInputStyle.Paragraph,true,1000));
    return modal;
  }

  async function handle(i) {
    if (i.isModalSubmit() && i.customId === 'parceria:enviar') {
      const nome=i.fields.getTextInputValue('nome').trim(), convite=i.fields.getTextInputValue('convite').trim(), descricao=i.fields.getTextInputValue('descricao').trim(), comprovante=i.fields.getTextInputValue('comprovante').trim();
      if(!/^https?:\/\//i.test(convite)||!/^https?:\/\//i.test(comprovante)) return i.reply({content:'Informe links HTTPS válidos para o convite e o comprovante (imagem hospedada).',ephemeral:true});
      const id=db.prepare('INSERT INTO f2_parcerias(guild_id,user_id,nome,convite,descricao,comprovante,criado_em) VALUES(?,?,?,?,?,?,?)').run(i.guild.id,i.user.id,nome,convite,descricao,comprovante,Date.now()).lastInsertRowid;
      const conf=db.prepare('SELECT * FROM f2_parceria_config WHERE guild_id=?').get(i.guild.id);
      const review=conf?.canal_revisao && await i.guild.channels.fetch(conf.canal_revisao).catch(()=>null);
      if(!review?.isTextBased()) return i.reply({content:'Sua solicitação foi registrada, mas a equipe ainda não configurou o canal de revisão. Avise um administrador.',ephemeral:true});
      const embed=new EmbedBuilder().setColor(0xE50914).setTitle(`✧・PARCERIA #${id}`).setDescription(`**Servidor:** ${nome}\n**Solicitante:** <@${i.user.id}>\n**Convite:** ${convite}\n**Descrição:** ${descricao}\n**Comprovante:** ${comprovante}\n\n**Status:** Pendente de revisão humana. A IA não verificou a imagem automaticamente.`);
      await review.send({embeds:[embed],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`parceria:aprovar:${id}`).setLabel('Aprovar e publicar').setStyle(ButtonStyle.Success),new ButtonBuilder().setCustomId(`parceria:recusar:${id}`).setLabel('Recusar').setStyle(ButtonStyle.Danger))]});
      audit(i.guild.id,i.user.id,'PARCERIA_ENVIADA',`#${id}`); return i.reply({content:`✅ Solicitação #${id} enviada para análise da equipe.`,ephemeral:true});
    }
    if (i.isButton() && i.customId?.startsWith('parceria:')) {
      const [,acao,idRaw]=i.customId.split(':'), id=Number(idRaw), row=db.prepare('SELECT * FROM f2_parcerias WHERE id=? AND guild_id=?').get(id,i.guild.id);
      if(!row||row.status!=='pendente') return i.reply({content:'Esta solicitação já foi analisada ou não existe.',ephemeral:true});
      if(!admin(i)) return i.reply({content:'Somente administradores podem revisar parcerias.',ephemeral:true});
      if(acao==='aprovar') {
        const conf=db.prepare('SELECT * FROM f2_parceria_config WHERE guild_id=?').get(i.guild.id), pub=conf?.canal_publicacao && await i.guild.channels.fetch(conf.canal_publicacao).catch(()=>null);
        if(!pub?.isTextBased()) return i.reply({content:'Canal de publicação não configurado ou inacessível.',ephemeral:true});
        await pub.send({embeds:[new EmbedBuilder().setColor(0xFFFFFF).setTitle(`✧・PARCERIA: ${row.nome}`).setDescription(`${row.descricao}\n\n**Convite:** ${row.convite}`).setFooter({text:`Comprovante enviado: ${row.comprovante}`})]});
        db.prepare("UPDATE f2_parcerias SET status='aprovada',revisado_por=?,revisado_em=? WHERE id=?").run(i.user.id,Date.now(),id);
      } else db.prepare("UPDATE f2_parcerias SET status='recusada',revisado_por=?,revisado_em=? WHERE id=?").run(i.user.id,Date.now(),id);
      audit(i.guild.id,i.user.id,`PARCERIA_${acao.toUpperCase()}`,`#${id}`); return i.update({content:`Solicitação #${id}: ${acao==='aprovar'?'aprovada e publicada':'recusada'} por <@${i.user.id}>.`,embeds:[],components:[]});
    }
    if (i.isButton() && i.customId?.startsWith('mj:')) {
      const [,id,acao]=i.customId.split(':'), jogo=db.prepare('SELECT * FROM f2_jogos WHERE id=? AND guild_id=?').get(id,i.guild.id);
      if(!jogo) return i.reply({content:'Este minijogo não existe mais.',ephemeral:true});
      const render=(row, aviso='')=>{
        const data=(()=>{try{return JSON.parse(row.dados||'{}')}catch{return {}}})();
        const duel=!!row.player2_id, vez=data.turn||row.user_id;
        let content=`🎮 **${row.tipo==='bomba'?'Campo minado':'Adivinhe o número'}**\nJogadores: <@${row.user_id}>${duel?` vs <@${row.player2_id}>`: ' (solo)'}\n${duel?`Vez de: <@${vez}>`: 'Sua partida'}${aviso?'\n\n'+aviso:''}`;
        let buttons=[];
        if(row.estado==='aguardando') buttons=[new ButtonBuilder().setCustomId(`mj:${row.id}:join`).setLabel('⚔︎ Entrar na partida').setStyle(ButtonStyle.Success),new ButtonBuilder().setCustomId(`mj:${row.id}:solo`).setLabel('Jogar sozinho').setStyle(ButtonStyle.Secondary)];
        else if(row.estado==='ativo') {
          if(row.tipo==='bomba') buttons=Array.from({length:9},(_,k)=>new ButtonBuilder().setCustomId(`mj:${row.id}:${k}`).setLabel(String(k+1)).setStyle(ButtonStyle.Secondary));
          else buttons=Array.from({length:10},(_,k)=>new ButtonBuilder().setCustomId(`mj:${row.id}:${k+1}`).setLabel(String(k+1)).setStyle(ButtonStyle.Primary));
        } else buttons=[new ButtonBuilder().setCustomId(`mj:${row.id}:again`).setLabel('🔄 Jogar novamente').setStyle(ButtonStyle.Success),new ButtonBuilder().setCustomId(`mj:${row.id}:close`).setLabel('Fechar').setStyle(ButtonStyle.Secondary)];
        return {content,components:linhasBotoes(buttons)};
      };
      if(acao==='join') { if(jogo.estado!=='aguardando') return i.reply({content:'Esta partida já começou ou terminou.',ephemeral:true}); if(i.user.id===jogo.user_id) return i.reply({content:'Convide um amigo para entrar nesta partida.',ephemeral:true}); db.prepare("UPDATE f2_jogos SET player2_id=?,estado='ativo',dados=? WHERE id=?").run(i.user.id,JSON.stringify({turn:jogo.user_id,opened:[]}),id); const atualizado=db.prepare('SELECT * FROM f2_jogos WHERE id=?').get(id); return i.update(render(atualizado,'Partida iniciada! Boa sorte aos dois.')); }
      if(acao==='solo') { if(i.user.id!==jogo.user_id||jogo.estado!=='aguardando') return i.reply({content:'Somente quem criou a partida pode iniciar no modo solo.',ephemeral:true}); db.prepare("UPDATE f2_jogos SET estado='ativo',dados=? WHERE id=?").run(JSON.stringify({turn:jogo.user_id,opened:[]}),id); return i.update(render(db.prepare('SELECT * FROM f2_jogos WHERE id=?').get(id),'Partida iniciada no modo solo.')); }
      if(acao==='close') { if(![jogo.user_id,jogo.player2_id].includes(i.user.id)) return i.reply({content:'Somente os jogadores podem fechar a partida.',ephemeral:true}); return i.update({content:'Partida encerrada.',components:[]}); }
      if(acao==='again') { if(![jogo.user_id,jogo.player2_id].filter(Boolean).includes(i.user.id)) return i.reply({content:'Somente os jogadores podem reiniciar esta partida.',ephemeral:true}); const bombOrTarget=jogo.tipo==='bomba'?String(Math.floor(Math.random()*9)):String(1+Math.floor(Math.random()*10)); db.prepare("UPDATE f2_jogos SET estado='ativo',dados=? WHERE id=?").run(JSON.stringify({value:Number(bombOrTarget),turn:jogo.user_id,opened:[]}),id); const atualizado=db.prepare('SELECT * FROM f2_jogos WHERE id=?').get(id); return i.update(render(atualizado,'🔄 Nova rodada!')); }
      if(!['ativo'].includes(jogo.estado)) return i.reply({content:'A partida já terminou. Use Jogar novamente.',ephemeral:true});
      if(![jogo.user_id,jogo.player2_id].filter(Boolean).includes(i.user.id)) return i.reply({content:'Você não participa desta partida.',ephemeral:true});
      let data; try{data=JSON.parse(jogo.dados||'{}')}catch{data={}}; const duel=!!jogo.player2_id, turn=data.turn||jogo.user_id;
      if(duel&&i.user.id!==turn) return i.reply({content:'Ainda não é sua vez!',ephemeral:true});
      if(jogo.tipo==='bomba') { const bomb=Number(data.value??jogo.dados), n=Number(acao); if(!Number.isInteger(n)||n<0||n>8) return i.reply({content:'Jogada inválida.',ephemeral:true}); if(n===bomb) { db.prepare("UPDATE f2_jogos SET estado='perdeu' WHERE id=?").run(id); const vencedor=duel?(i.user.id===jogo.user_id?jogo.player2_id:jogo.user_id):null; return i.update({content:`💥 <@${i.user.id}> encontrou a bomba! ${vencedor?`🏆 Vencedor: <@${vencedor}>`:'Fim de jogo.'}`,components:linhasBotoes([new ButtonBuilder().setCustomId(`mj:${id}:again`).setLabel('🔄 Jogar novamente').setStyle(ButtonStyle.Success)])}); } data.opened=[...(data.opened||[]),n]; if(duel) data.turn=i.user.id===jogo.user_id?jogo.player2_id:jogo.user_id; db.prepare("UPDATE f2_jogos SET dados=? WHERE id=?").run(JSON.stringify(data),id); const atualizado=db.prepare('SELECT * FROM f2_jogos WHERE id=?').get(id); const payload=render(atualizado,`🟢 Casa segura! ${duel?'Agora é a vez do próximo jogador.':'Continue escolhendo.'}`); payload.components=linhasBotoes(Array.from({length:9},(_,k)=>new ButtonBuilder().setCustomId(`mj:${id}:${k}`).setLabel(data.opened.includes(k)?'✅':String(k+1)).setStyle(data.opened.includes(k)?ButtonStyle.Success:ButtonStyle.Secondary).setDisabled(data.opened.includes(k)))); return i.update(payload); }
      if(jogo.tipo==='numero') { const palpite=Number(acao), alvo=Number(data.value??jogo.dados); if(!Number.isInteger(palpite)||palpite<1||palpite>10) return i.reply({content:'Escolha um número de 1 a 10.',ephemeral:true}); if(palpite===alvo) { db.prepare("UPDATE f2_jogos SET estado='vencido' WHERE id=?").run(id); return i.update({content:`🎉 <@${i.user.id}> acertou e venceu!`,components:linhasBotoes([new ButtonBuilder().setCustomId(`mj:${id}:again`).setLabel('🔄 Jogar novamente').setStyle(ButtonStyle.Success)])}); } if(duel) data.turn=i.user.id===jogo.user_id?jogo.player2_id:jogo.user_id; db.prepare('UPDATE f2_jogos SET dados=? WHERE id=?').run(JSON.stringify(data),id); if(duel) return i.update({content:`🔢 ${palpite<alvo?'É maior!':'É menor!'} Agora é a vez de <@${data.turn}>.`,components:linhasBotoes(Array.from({length:10},(_,k)=>new ButtonBuilder().setCustomId(`mj:${id}:${k+1}`).setLabel(String(k+1)).setStyle(ButtonStyle.Primary)))}); return i.reply({content:palpite<alvo?'É maior! Tente novamente.':'É menor! Tente novamente.',ephemeral:true}); }
      return i.reply({content:'Jogo não reconhecido.',ephemeral:true});
    }
    if (i.isModalSubmit() && i.customId?.startsWith('if:saveconfig:')) {
      const id=Number(i.customId.split(':')[2]), f=influFila(id);
      if(!f||f.guild_id!==i.guild.id||!influencerOnly(i,f)) return i.reply({content:'🚫 Somente o influenciador responsável pode alterar esta fila.',ephemeral:true});
      const room=i.fields.getTextInputValue('room_id').trim();
      const jogo=i.fields.getTextInputValue('jogo').trim();
      const modo=i.fields.getTextInputValue('modo').trim();
      const regras=i.fields.getTextInputValue('regras').trim();
      if(!jogo||!modo||!regras) return i.reply({content:'Preencha jogo, modo e regras.',ephemeral:true});
      db.prepare('UPDATE f2_influ_filas SET room_id=?,jogo=?,modo=?,regras=? WHERE id=? AND guild_id=?').run(room||null,jogo,modo,regras,id,i.guild.id);
      audit(i.guild.id,i.user.id,'FILA_INFLU_CONFIG_ATUALIZADA',`#${id}; sala=${room||'vazia'}`);
      await atualizarPainelInflu(id);
      return i.reply({content:'✅ Configurações e ID da sala atualizados. O painel da fila já foi atualizado.',ephemeral:true});
    }
    if (i.isButton() && i.customId?.startsWith('ppt:')) { const [,id,escolha]=i.customId.split(':'); if(escolha==='again') return i.update({content:'✊ Pedra, papel e tesoura: escolha uma opção.',components:linhasBotoes(['pedra','papel','tesoura'].map(v=>new ButtonBuilder().setCustomId(`ppt:${id}:${v}`).setLabel(v).setStyle(ButtonStyle.Primary)))}); const botplay=['pedra','papel','tesoura'][Math.floor(Math.random()*3)], win=escolha===botplay?'Empate':({pedra:'tesoura',papel:'pedra',tesoura:'papel'}[escolha]===botplay?'Você venceu!':'Você perdeu!'); return i.update({content:`Você: **${escolha}**\nDJ-CS: **${botplay}**\n**${win}**`,components:linhasBotoes([new ButtonBuilder().setCustomId(`ppt:${id}:again`).setLabel('🔄 Jogar novamente').setStyle(ButtonStyle.Success)])}); }
    if (i.isButton() && i.customId?.startsWith('quiz:')) { const [,id,answer]=i.customId.split(':'); if(answer==='again') return i.update({content:'🧠 Quiz: quanto é 7 × 8?',components:linhasBotoes(['54','56','64'].map(v=>new ButtonBuilder().setCustomId(`quiz:${id}:${v}`).setLabel(v).setStyle(ButtonStyle.Primary)))}); return i.update({content:answer==='56'?'✅ Correto! 7 × 8 = 56.':'❌ Não foi dessa vez. A resposta é 56.',components:linhasBotoes([new ButtonBuilder().setCustomId(`quiz:${id}:again`).setLabel('🔄 Jogar novamente').setStyle(ButtonStyle.Success)])}); }
    if (i.isButton() && i.customId?.startsWith('rz:')) {
      const acao=i.customId.split(':')[1];
      const cadastrado=db.prepare('SELECT 1 FROM f2_mediadores WHERE guild_id=? AND user_id=?').get(i.guild.id,i.user.id);
      if(!cadastrado) return i.reply({content:'🚫 Você ainda não foi cadastrado no rodízio. Peça a um administrador para usar /rodizio adicionar.',ephemeral:true});
      if(acao==='entrar') db.prepare('UPDATE f2_mediadores SET disponivel=1 WHERE guild_id=? AND user_id=?').run(i.guild.id,i.user.id);
      else if(acao==='sair') db.prepare('UPDATE f2_mediadores SET disponivel=0 WHERE guild_id=? AND user_id=?').run(i.guild.id,i.user.id);
      const payload=rodizioPayload(i.guild.id);
      return i.update(payload);
    }
    if (i.isButton() && i.customId?.startsWith('if:')) {
      const [,acao,idRaw]=i.customId.split(':'); const id=Number(idRaw);
      if(acao==='confirmar') return confirmarInflu(id,i);
      if(acao==='cancelar') return cancelarInflu(id,i,false);
      if(acao==='admfinalizar') return finalizarInflu(id,i);
      if(acao==='admcancelar') return cancelarInflu(id,i,true);
      const f=influFila(id); if(!f||f.guild_id!==i.guild.id) return i.reply({content:'Fila não encontrada neste servidor.',ephemeral:true});
      if(acao==='gear') {
        if(!influencerOnly(i,f)) return i.reply({content:'🚫 A engrenagem é exclusiva do influenciador responsável por esta fila.',ephemeral:true});
        return i.reply(influencerControlPanel(f));
      }
      if(['config','toggle','close'].includes(acao)) {
        if(!influencerOnly(i,f)) return i.reply({content:'🚫 Somente o influenciador responsável pode mexer nestas configurações.',ephemeral:true});
        if(acao==='config') return i.showModal(influencerConfigModal(f));
        if(acao==='toggle') {
          if(f.status==='encerrada') return i.reply({content:'Esta fila já foi encerrada.',ephemeral:true});
          const novo=f.status==='pausada'?(f.partida_ativa?'ocupada':'aberta'):'pausada';
          db.prepare('UPDATE f2_influ_filas SET status=? WHERE id=? AND guild_id=?').run(novo,id,i.guild.id);
          audit(i.guild.id,i.user.id,novo==='pausada'?'FILA_INFLU_PAUSADA':'FILA_INFLU_REABERTA',`#${id}`);
          await atualizarPainelInflu(id);
          return i.update({content:`✅ Fila ${novo==='pausada'?'pausada':'reaberta'}.`,components:[],embeds:[]});
        }
        if(acao==='close') {
          db.prepare("UPDATE f2_influ_filas SET status='encerrada' WHERE id=? AND guild_id=?").run(id,i.guild.id);
          audit(i.guild.id,i.user.id,'FILA_INFLU_ENCERRADA',`#${id}`);
          await atualizarPainelInflu(id);
          return i.update({content:'🔒 Fila encerrada.',components:[],embeds:[]});
        }
      }
      if(acao==='entrar') {
        if(!['aberta','ocupada'].includes(f.status)) return i.reply({content:'⏸️ Esta fila está pausada ou encerrada.',ephemeral:true});
        if(i.user.id===f.influencer_id) return i.reply({content:'Você é o influenciador desta fila e não pode entrar como participante.',ephemeral:true});
        const n=db.prepare("SELECT COUNT(*) n FROM f2_influ_entradas WHERE fila_id=? AND status IN ('aguardando','em_partida')").get(id).n;
        if(n>=f.vagas) return i.reply({content:'⚠️ A fila atingiu o limite de vagas.',ephemeral:true});
        try { db.prepare("INSERT INTO f2_influ_entradas(guild_id,fila_id,user_id,status,entrou_em) VALUES(?,?,?,'aguardando',?)").run(i.guild.id,id,i.user.id,Date.now()); }
        catch { return i.reply({content:'Você já está ou já participou desta fila.',ephemeral:true}); }
        await i.update(influPayload(influFila(id)));
        const match=await iniciarProximo(id,i.guild);
        if(match?.error) return i.followUp({content:'Não consegui abrir a arena. O participante voltou para a fila; confira as permissões do bot.',ephemeral:true});
        return;
      }
      if(acao==='sair') {
        const r=db.prepare("UPDATE f2_influ_entradas SET status='desistiu' WHERE fila_id=? AND user_id=? AND status='aguardando'").run(id,i.user.id);
        if(!r.changes) return i.reply({content:'Você não está aguardando nesta fila.',ephemeral:true});
        return i.update(influPayload(influFila(id)));
      }
    }
    if (!i.isChatInputCommand()) return false;
    if (i.commandName==='mensagens_privadas') { const on=i.options.getSubcommand()==='aceitar'?1:0; db.prepare('INSERT INTO f2_privacidade_dm(guild_id,user_id,aceitou,atualizado_em) VALUES(?,?,?,?) ON CONFLICT(guild_id,user_id) DO UPDATE SET aceitou=excluded.aceitou,atualizado_em=excluded.atualizado_em').run(i.guild.id,i.user.id,on,Date.now()); return i.reply({content:on?'✅ Você aceitou receber novidades deste servidor por mensagem privada. Para parar, use /mensagens_privadas recusar.':'🔕 Você não receberá mais campanhas deste servidor por DM.',ephemeral:true}); }
    if (i.commandName==='voz') { const sub=i.options.getSubcommand(); if(sub==='sair') { const c=getVoiceConnection(i.guild.id); if(c) c.destroy(); voiceConnections.delete(i.guild.id); return i.reply({content:'🔇 Saí do canal de voz.',ephemeral:true}); } const member=await i.guild.members.fetch(i.user.id); const vc=member.voice?.channel; if(!vc) return i.reply({content:'Entre primeiro em um canal de voz.',ephemeral:true}); if(!vc.permissionsFor(bot.user).has(PermissionFlagsBits.Connect)) return i.reply({content:'Preciso das permissões Conectar e Falar no canal.',ephemeral:true}); const conn=joinVoiceChannel({channelId:vc.id,guildId:i.guild.id,adapterCreator:i.guild.voiceAdapterCreator,selfDeaf:true}); voiceConnections.set(i.guild.id,conn); return i.reply({content:`🔇 Conectado silenciosamente em **${vc.name}**. Não vou reproduzir áudio.`,ephemeral:true}); }
    if (i.commandName==='minijogo') { const tipo=i.options.getString('jogo'), id=require('crypto').randomBytes(5).toString('hex'); if(['bomba','numero'].includes(tipo)) { db.prepare('INSERT INTO f2_jogos(id,guild_id,user_id,tipo,estado,dados,criado_em) VALUES(?,?,?,?,?,?,?)').run(id,i.guild.id,i.user.id,tipo,'aguardando',JSON.stringify({value:tipo==='bomba'?Math.floor(Math.random()*9):1+Math.floor(Math.random()*10),turn:i.user.id,opened:[]}),Date.now()); const botoes=[new ButtonBuilder().setCustomId(`mj:${id}:join`).setLabel('⚔︎ Convidar / jogar com amigo').setStyle(ButtonStyle.Success),new ButtonBuilder().setCustomId(`mj:${id}:solo`).setLabel('Jogar sozinho').setStyle(ButtonStyle.Secondary)]; return i.reply({content:`${tipo==='bomba'?'💣 **Campo minado** — ':'🔢 **Adivinhe o número** — '}partida criada por <@${i.user.id}>. Escolha jogar solo ou deixe um amigo entrar pelo botão.`,components:linhasBotoes(botoes),ephemeral:false}); } if(tipo==='ppt') return i.reply({content:'✊ Pedra, papel e tesoura: escolha uma opção.',components:linhasBotoes(['pedra','papel','tesoura'].map(v=>new ButtonBuilder().setCustomId(`ppt:${id}:${v}`).setLabel(v).setStyle(ButtonStyle.Primary))),ephemeral:true}); if(tipo==='quiz') return i.reply({content:'🧠 Quiz: quanto é 7 × 8?',components:linhasBotoes(['54','56','64'].map(v=>new ButtonBuilder().setCustomId(`quiz:${id}:${v}`).setLabel(v).setStyle(ButtonStyle.Primary))),ephemeral:true}); }
    if (i.commandName==='parceria') { const sub=i.options.getSubcommand(); if(sub==='configurar') { if(!admin(i)) return i.reply({content:'Somente administradores podem configurar.',ephemeral:true}); const a=i.options.getChannel('revisao'), b=i.options.getChannel('publicacao'); db.prepare('INSERT INTO f2_parceria_config(guild_id,canal_revisao,canal_publicacao) VALUES(?,?,?) ON CONFLICT(guild_id) DO UPDATE SET canal_revisao=excluded.canal_revisao,canal_publicacao=excluded.canal_publicacao').run(i.guild.id,a.id,b.id); return i.reply({content:'✅ Canais de revisão e publicação configurados.',ephemeral:true}); } const modal=new ModalBuilder().setCustomId('parceria:enviar').setTitle('Solicitar parceria'); const field=(id,label,style,max)=>new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(true).setMaxLength(max)); modal.addComponents(field('nome','Nome do servidor',TextInputStyle.Short,80),field('convite','Link de convite HTTPS',TextInputStyle.Short,200),field('descricao','Descrição da divulgação',TextInputStyle.Paragraph,800),field('comprovante','Link HTTPS do print',TextInputStyle.Short,300)); return i.showModal(modal); }
    if (i.commandName==='campanha') { if(!admin(i)) return i.reply({content:'Somente administradores podem enviar campanhas.',ephemeral:true}); await i.deferReply({ephemeral:true}); const membros=await i.guild.members.fetch(); const aceitos=db.prepare('SELECT user_id FROM f2_privacidade_dm WHERE guild_id=? AND aceitou=1').all(i.guild.id).map(x=>x.user_id); const alvos=aceitos.filter(id=>membros.has(id)).slice(0,100); let enviados=0, falhas=0; const mensagem=i.options.getString('mensagem'); for(let n=0;n<alvos.length;n+=20) { for(const id of alvos.slice(n,n+20)) { try { const u=await bot.users.fetch(id); await u.send(`✧・**Novidade de ${i.guild.name}**\n\n${mensagem}\n\nPara parar, use /mensagens_privadas recusar no servidor.`); enviados++; } catch { falhas++; } } if(n+20<alvos.length) await new Promise(r=>setTimeout(r,5000)); } audit(i.guild.id,i.user.id,'CAMPANHA_ENVIADA',`enviadas=${enviados}; falhas=${falhas}`); return i.editReply(`📨 Campanha concluída. Enviadas: **${enviados}**; falhas: **${falhas}**. Limite aplicado: 100 membros que aceitaram receber.`); }
    if (!['rodizio','fila_influ','arenaadm','jogadoradm','mediadoradm','agendar','relatorio','backup'].includes(i.commandName)) return false;
    if (!admin(i) && i.commandName!=='fila_influ') { await i.reply({content:'🚫 Apenas administradores podem usar esta função.',ephemeral:true}); return true; }
    const g=i.guild.id, sub=i.options.getSubcommand(false), now=Date.now();
    if(i.commandName==='rodizio') {
      if(sub==='painel') {
        const canal=i.options.getChannel('canal'); const payload=rodizioPayload(g);
        const antigo=db.prepare('SELECT * FROM f2_rodizio_paineis WHERE guild_id=?').get(g);
        let msg=null;
        if(antigo) { const c=await i.guild.channels.fetch(antigo.canal_id).catch(()=>null); msg=c&&await c.messages.fetch(antigo.mensagem_id).catch(()=>null); }
        if(msg&&canal.id===antigo.canal_id) await msg.edit(payload);
        else { msg=await canal.send(payload); if(antigo) { const c=await i.guild.channels.fetch(antigo.canal_id).catch(()=>null); const m=c&&await c.messages.fetch(antigo.mensagem_id).catch(()=>null); if(m) await m.delete().catch(()=>{}); } }
        db.prepare('INSERT INTO f2_rodizio_paineis(guild_id,canal_id,mensagem_id,atualizado_em) VALUES(?,?,?,?) ON CONFLICT(guild_id) DO UPDATE SET canal_id=excluded.canal_id,mensagem_id=excluded.mensagem_id,atualizado_em=excluded.atualizado_em').run(g,canal.id,msg.id,now);
        await i.reply({content:`✅ Painel do rodízio publicado/atualizado em ${canal}.`,ephemeral:true}); return true;
      }
      if(sub==='adicionar'||sub==='remover') { const u=i.options.getUser('mediador'); db.prepare('INSERT INTO f2_mediadores(guild_id,user_id,disponivel) VALUES(?,?,?) ON CONFLICT(guild_id,user_id) DO UPDATE SET disponivel=excluded.disponivel').run(g,u.id,sub==='adicionar'?1:0); audit(g,i.user.id,sub==='adicionar'?'RODIZIO_ADICIONADO':'RODIZIO_REMOVIDO',u.id); await atualizarPainelRodizio(g); await i.reply({content:`${sub==='adicionar'?'🟢':'💤'} ${u} ${sub==='adicionar'?'adicionado ao':'retirado do'} rodízio.`,ephemeral:true}); return true; }
      if(sub==='resetar') { db.prepare('UPDATE f2_mediadores SET ultima_atividade=0 WHERE guild_id=? AND disponivel=1').run(g); audit(g,i.user.id,'RODIZIO_RESETADO'); await atualizarPainelRodizio(g); await i.reply({content:'♻️ Ordem do rodízio reiniciada.',ephemeral:true}); return true; }
      const rows=rodizioRows(g); await i.reply({content:rows.length?rows.map((m,n)=>`${n===0?'➡️':'▫️'} ${n+1}. <@${m.id}>`).join('\n'):'Nenhum mediador disponível.',ephemeral:true}); return true;
    }
    if(i.commandName==='fila_influ') {
      if(sub==='criar') {
        const influencer=i.options.getUser('influenciador')||i.user;
        if(influencer.id!==i.user.id&&!admin(i)) { await i.reply({content:'Só um administrador pode criar fila para outro influenciador.',ephemeral:true}); return true; }
        const canal=i.options.getChannel('canal'); if(!canal?.isTextBased()) { await i.reply({content:'Escolha um canal de texto.',ephemeral:true}); return true; }
        const filaExistente=db.prepare("SELECT id FROM f2_influ_filas WHERE guild_id=? AND influencer_id=? AND status!='encerrada' LIMIT 1").get(g,influencer.id);
        const partidaExistente=db.prepare("SELECT id FROM f2_influ_partidas WHERE guild_id=? AND influencer_id=? AND status IN ('criando','aguardando_confirmacao','andamento') LIMIT 1").get(g,influencer.id);
        if(filaExistente||partidaExistente) { await i.reply({content:`⚠️ ${influencer} já tem uma fila ativa ou uma arena em andamento. Encerre a fila atual e finalize a arena antes de criar outra.`,ephemeral:true}); return true; }
        const id=db.prepare("INSERT INTO f2_influ_filas(guild_id,influencer_id,jogo,nome,preco,modo,regras,vagas,canal_id,status,criada_em) VALUES(?,?,?,?,?,?,?,?,?,'aberta',?)").run(g,influencer.id,i.options.getString('jogo'),i.options.getString('nome'),i.options.getNumber('preco'),i.options.getString('modo'),i.options.getString('regras'),i.options.getInteger('vagas'),canal.id,now).lastInsertRowid;
        const f=influFila(id); const msg=await canal.send(influPayload(f)); db.prepare('UPDATE f2_influ_filas SET mensagem_id=? WHERE id=?').run(msg.id,id); audit(g,i.user.id,'FILA_INFLU_CRIADA',`#${id} ${f.jogo} / ${f.nome}`);
        await i.reply({content:`✅ Fila **#${id}** publicada em ${canal}. O influenciador é ${influencer}.\n-# O valor é apenas informativo; o bot não recebe nem processa pagamentos.`,ephemeral:true}); return true;
      }
      if(sub==='listar') { const rows=db.prepare('SELECT * FROM f2_influ_filas WHERE guild_id=? AND (influencer_id=? OR ?=1) ORDER BY id DESC LIMIT 20').all(g,i.user.id,admin(i)?1:0); await i.reply({content:rows.map(f=>`**#${f.id} ${f.nome}** • ${f.jogo} • ${f.status} • <#${f.canal_id}>`).join('\n')||'Você ainda não criou filas.',ephemeral:true}); return true; }
      const id=i.options.getInteger('id'), f=influFila(id); if(!f||f.guild_id!==g||(!admin(i)&&f.influencer_id!==i.user.id)) { await i.reply({content:'Fila não encontrada ou você não tem permissão para alterá-la.',ephemeral:true}); return true; }
      if(sub==='pausar') db.prepare("UPDATE f2_influ_filas SET status='pausada' WHERE id=? AND status!='encerrada'").run(id);
      else if(sub==='abrir') db.prepare("UPDATE f2_influ_filas SET status=CASE WHEN partida_ativa IS NULL THEN 'aberta' ELSE 'ocupada' END WHERE id=? AND status!='encerrada'").run(id);
      else if(sub==='encerrar') db.prepare("UPDATE f2_influ_filas SET status='encerrada' WHERE id=?").run(id);
      if(sub==='abrir') await iniciarProximo(id,i.guild);
      await atualizarPainelInflu(id); audit(g,i.user.id,`FILA_INFLU_${sub.toUpperCase()}`,`#${id}`); await i.reply({content:`✅ Fila #${id}: ${sub}.`,ephemeral:true}); return true;
    }
    if (!['arenaadm','jogadoradm','mediadoradm','agendar','relatorio','backup'].includes(i.commandName)) return false;
    if (!admin(i)) { await i.reply({content:'🚫 Apenas administradores podem usar esta função.',ephemeral:true}); return true; }
    // g, sub e now já foram definidos no início do handler.

    if (i.commandName==='arenaadm') {
      if(sub==='criar') {
        const id=nextId('f2_arenas').get(g).n, nome=i.options.getString('nome'), canal=i.options.getChannel('canal');
        db.prepare('INSERT INTO f2_arenas(guild_id,id,nome,canal_id,regras,valor,criada_em,atualizada_em) VALUES(?,?,?,?,?,?,?,?)').run(g,id,nome,canal?.id||null,i.options.getString('regras')||'',i.options.getInteger('valor')||0,now,now);
        audit(g,i.user.id,'ARENA_CRIADA',`#${id} ${nome}`); await i.reply({content:`⚔︎・Arena **#${id} — ${nome}** criada neste servidor.`,ephemeral:true});
      } else if(sub==='listar') {
        const rows=db.prepare('SELECT * FROM f2_arenas WHERE guild_id=? AND excluida_em IS NULL ORDER BY id DESC LIMIT 20').all(g);
        const desc=rows.map(a=>`**#${a.id} ${a.nome}** — ${a.status} ${a.canal_id?`• <#${a.canal_id}>`:''}`).join('\n')||'Nenhuma arena cadastrada.';
        await i.reply({embeds:[new EmbedBuilder().setColor(0xE50914).setTitle('⚔︎・ARENAS').setDescription(desc)],ephemeral:true});
      } else if(sub==='editar') {
        const id=i.options.getInteger('id'), row=db.prepare('SELECT * FROM f2_arenas WHERE guild_id=? AND id=? AND excluida_em IS NULL').get(g,id);
        if(!row) await i.reply({content:'Arena não encontrada neste servidor.',ephemeral:true});
        else { const nome=i.options.getString('nome')??row.nome, status=i.options.getString('status')??row.status, regras=i.options.getString('regras')??row.regras; db.prepare('UPDATE f2_arenas SET nome=?,status=?,regras=?,atualizada_em=? WHERE guild_id=? AND id=?').run(nome,status,regras,now,g,id); audit(g,i.user.id,'ARENA_EDITADA',`#${id}`); await i.reply({content:`✅ Arena #${id} atualizada.`,ephemeral:true}); }
      } else {
        const id=i.options.getInteger('id'), r=db.prepare('UPDATE f2_arenas SET excluida_em=?,atualizada_em=? WHERE guild_id=? AND id=? AND excluida_em IS NULL').run(now,now,g,id); audit(g,i.user.id,'ARENA_EXCLUIDA',`#${id}`); await i.reply({content:r.changes?'🗑️ Arena removida da lista ativa.':'Arena não encontrada.',ephemeral:true});
      }
      return true;
    }
    if(i.commandName==='jogadoradm') {
      const u=i.options.getUser('jogador');
      db.prepare('INSERT OR IGNORE INTO f2_jogadores(guild_id,user_id,criado_em) VALUES(?,?,?)').run(g,u.id,now);
      if(sub==='ver') { const p=db.prepare('SELECT * FROM f2_jogadores WHERE guild_id=? AND user_id=?').get(g,u.id); const hist=db.prepare('SELECT * FROM f2_partidas WHERE guild_id=? AND (p1=? OR p2=?) ORDER BY criada_em DESC LIMIT 5').all(g,u.id,u.id); await i.reply({embeds:[new EmbedBuilder().setColor(0xE50914).setTitle(`✧・${u.username}`).setDescription(`Vitórias: **${p.wins}** • Derrotas: **${p.losses}**\nAvisos: **${p.avisos}**\nSuspenso: **${p.suspenso_ate>now?`até <t:${Math.floor(p.suspenso_ate/1000)}:f>`:'não'}**\nPartidas registradas: **${hist.length} recentes**`)],ephemeral:true}); }
      if(sub==='aviso') { db.prepare('UPDATE f2_jogadores SET avisos=avisos+1 WHERE guild_id=? AND user_id=?').run(g,u.id); audit(g,i.user.id,'JOGADOR_AVISADO',u.id); await i.reply({content:`⚠️ Aviso registrado para ${u}.`,ephemeral:true}); }
      if(sub==='suspender') { const until=now+i.options.getInteger('horas')*3600000; db.prepare('UPDATE f2_jogadores SET suspenso_ate=? WHERE guild_id=? AND user_id=?').run(until,g,u.id); audit(g,i.user.id,'JOGADOR_SUSPENSO',`${u.id} até ${until}`); await i.reply({content:`⏸️ Suspensão administrativa registrada para ${u}.`,ephemeral:true}); }
      return true;
    }
    if(i.commandName==='mediadoradm') {
      const u=i.options.getUser('mediador'); db.prepare('INSERT OR IGNORE INTO f2_mediadores(guild_id,user_id) VALUES(?,?)').run(g,u.id);
      if(sub==='disponibilidade') { const v=i.options.getBoolean('disponivel')?1:0; db.prepare('UPDATE f2_mediadores SET disponivel=?,ultima_atividade=? WHERE guild_id=? AND user_id=?').run(v,now,g,u.id); audit(g,i.user.id,'MEDIADOR_DISPONIBILIDADE',`${u.id}:${v}`); await i.reply({content:`${u} agora está ${v?'disponível':'indisponível'}.`,ephemeral:true}); }
      else { const m=db.prepare('SELECT * FROM f2_mediadores WHERE guild_id=? AND user_id=?').get(g,u.id); await i.reply({content:`✧・Relatório de ${u}\nDisponível: **${m.disponivel?'sim':'não'}**\nPartidas contabilizadas: **${m.partidas}**\nÚltima atividade: ${m.ultima_atividade?`<t:${Math.floor(m.ultima_atividade/1000)}:R>`:'sem registro'}`,ephemeral:true}); }
      return true;
    }
    if(i.commandName==='agendar') {
      const canal=i.options.getChannel('canal'), msg=i.options.getString('mensagem'), when=Date.parse(i.options.getString('quando'));
      if(!canal?.isTextBased()||!Number.isFinite(when)||when<=now) { await i.reply({content:'Informe um canal de texto e uma data futura válida em formato ISO.',ephemeral:true}); return true; }
      db.prepare('INSERT INTO f2_agendamentos(guild_id,canal_id,conteudo,enviar_em,criado_por) VALUES(?,?,?,?,?)').run(g,canal.id,msg,when,i.user.id); audit(g,i.user.id,'MENSAGEM_AGENDADA',`${canal.id}:${when}`); await i.reply({content:`✧・Mensagem agendada para <#${canal.id}> em <t:${Math.floor(when/1000)}:F>.`,ephemeral:true}); return true;
    }
    if(i.commandName==='relatorio') {
      const arenas=db.prepare('SELECT COUNT(*) n FROM f2_arenas WHERE guild_id=? AND excluida_em IS NULL').get(g).n;
      const jogadores=db.prepare('SELECT COUNT(*) n FROM f2_jogadores WHERE guild_id=?').get(g).n;
      const mediadores=db.prepare('SELECT COUNT(*) n FROM f2_mediadores WHERE guild_id=? AND disponivel=1').get(g).n;
      const logs=db.prepare('SELECT COUNT(*) n FROM f2_logs WHERE guild_id=? AND criado_em>?').get(g,now-86400000).n;
      await i.reply({embeds:[new EmbedBuilder().setColor(0xE50914).setTitle('✧・RELATÓRIO FOUNDER').addFields({name:'Arenas cadastradas',value:String(arenas),inline:true},{name:'Jogadores cadastrados',value:String(jogadores),inline:true},{name:'Mediadores disponíveis',value:String(mediadores),inline:true},{name:'Ações nas últimas 24h',value:String(logs),inline:true})],ephemeral:true}); return true;
    }
    if(i.commandName==='backup') {
      const tables=['f2_privacidade_dm','f2_parcerias','f2_parceria_config','f2_jogos','f2_arenas','f2_jogadores','f2_partidas','f2_mediadores','f2_agendamentos','f2_logs','f2_config','f2_rodizio_paineis','f2_influ_filas','f2_influ_entradas','f2_influ_partidas'];
      const data={schema:'founder-guild-v2',guild_id:g,created_at:new Date(now).toISOString(),tables:{}};
      for(const t of tables) data.tables[t]=db.prepare(`SELECT * FROM ${t} WHERE guild_id=?`).all(g);
      audit(g,i.user.id,'BACKUP_GERADO','Backup por servidor');
      await i.reply({content:'📦 Backup isolado deste servidor:',files:[new AttachmentBuilder(Buffer.from(JSON.stringify(data,null,2)),{name:`founder-backup-${g}.json`})],ephemeral:true}); return true;
    }
    return false;
  }

  // Worker de agendamentos: envia apenas para o guild_id que criou a mensagem.
  const sendDue = async () => {
    const due=db.prepare('SELECT * FROM f2_agendamentos WHERE enviado_em IS NULL AND enviar_em<=? ORDER BY enviar_em LIMIT 25').all(Date.now());
    for(const job of due) {
      try { const guild=bot.guilds.cache.get(job.guild_id); const channel=guild&&await guild.channels.fetch(job.canal_id).catch(()=>null); if(channel?.isTextBased()) await channel.send({content:job.conteudo,allowedMentions:{parse:[]}}); db.prepare('UPDATE f2_agendamentos SET enviado_em=? WHERE id=? AND enviado_em IS NULL').run(Date.now(),job.id); audit(job.guild_id,null,'MENSAGEM_AGENDADA_ENVIADA',`#${job.id}`); }
      catch(e) { console.error('Falha no agendamento Founder:',e); }
    }
  };
  const timer=setInterval(()=>sendDue().catch(console.error),30000); timer.unref?.();
  return {commands:cmds,handle,audit,close:()=>clearInterval(timer)};
}
module.exports={installFounderFeatures};
