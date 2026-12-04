# DJ-CS Discord Bot

## Instalação

- Use Node.js 20 ou superior.
- Mantenha `index.js`, `founder_features.js` e `package.json` na mesma pasta.
- Para o modo central de bot único, configure as variáveis conforme a seção **Licenciamento por servidor** (`DJCS_CENTRAL_MODE=1` e `TOKEN_ENCRYPTION_KEY` também são obrigatórias nesta versão).
- Monte um volume persistente para a pasta `database/`.
- Execute `npm install` e depois `npm start`.

## Atualização dos painéis

Em `/painel` > `Verificação` ou `Tickets`, selecione o canal e publique novamente.
O bot procura a mensagem antiga e a edita, substituindo os componentes anteriores.
Assim, adicionar/remover botões e republicar não deve acumular painéis repetidos.
Se mudar o canal, o bot publica no novo canal e remove o painel antigo depois que a nova
mensagem for criada com sucesso. Painéis antigos também são procurados no canal selecionado
para fazer a migração automática para o registro novo.

## Permissões

- Ver canais, Enviar mensagens e Inserir links/embeds para publicar painéis.
- Gerenciar canais e acesso à categoria para criar tickets.
- Gerenciar cargos para entregar o cargo de verificação; o cargo do bot deve estar acima.

## Verificação local

Execute `npm run check` para validar a sintaxe dos arquivos JavaScript.

O banco continua em `database/joryel_pro.db` para preservar dados de versões anteriores.
Esse nome é apenas interno; a identidade visível é DJ-CS.

## Rodízio de mediadores

1. Use `/rodizio adicionar mediador:@pessoa` para cadastrar cada mediador.
2. Use `/rodizio painel canal:#canal` para publicar o painel. A republicação edita a mensagem já registrada.
3. Mediadores cadastrados podem usar **Entrar no rodízio** e **Ficar indisponível**.
4. `/rodizio ver` mostra a ordem; `/rodizio resetar` reinicia a ordem de atendimento.
5. As filas normais escolhem o mediador disponível que está há mais tempo sem receber uma arena. A ordem e a disponibilidade ficam isoladas por servidor.

## Filas com influenciador

Use `/fila_influ criar` e preencha primeiro **jogo**, depois nome, preço exibido, modo, regras, vagas e canal. O influenciador é quem executa o comando, a menos que um administrador selecione outro usuário.

- O primeiro participante abre uma arena privada com o influenciador.
- Enquanto houver uma arena ativa, o botão muda para **Entrar como próximo**: não inicia outra partida, apenas coloca a pessoa no fim da fila.
- O administrador finaliza a arena pelo botão dentro do canal privado. O bot chama automaticamente o próximo e cria a nova arena.
- `/fila_influ listar`, `/fila_influ pausar id`, `/fila_influ abrir id` e `/fila_influ encerrar id` administram as filas.
- O preço é somente informativo no painel. Esta versão não recebe, confirma nem processa pagamentos.

## Permissões adicionais

Para filas de influenciador, o bot precisa de **Ver canais**, **Enviar mensagens**, **Inserir links/embeds** e **Gerenciar canais** para criar os canais privados das arenas. O influenciador, participante e bot recebem acesso ao canal; administradores do servidor mantêm acesso pelo privilégio de Administrador.

## Painel administrativo compacto

O `/painel` agora abre com oito atalhos em botões (Arena/Filas, Lojinha,
Mediadores/Rodízio, Ranking, Segurança, Moderação, Sistemas e Backup), quatro
indicadores resumidos e o banner configurado em `imagem_banner`. O botão
`＋ Mostrar outras opções` expande o seletor com as demais seções; `− Ocultar
opções extras` recolhe novamente. O banner pode ser alterado na seção de textos,
visual e valores do próprio `/painel`.

## Licenciamento por servidor (uma única instância DJ-CS)

O modo central usa uma única aplicação, um único token `DISCORD_TOKEN` e uma única instância do DJ-CS para atender vários servidores. Não solicite nem armazene tokens de bots de clientes nesse fluxo. Cada servidor ativa sua própria licença com uma KEY vinculada ao ID do servidor e ao dono oficial do servidor.

### Fluxo de ativação
1. Configure `DISCORD_TOKEN`, `CLIENT_ID`, `DONO_ID`, `GUILD_ID` e `DJCS_CENTRAL_MODE=1` na Railway.
2. Convide o mesmo bot DJ-CS aos servidores que ele deverá atender, com os escopos `bot` e `applications.commands`.
3. Antes de ativar, cada servidor vê somente `/ativar_key`.
4. O dono oficial do servidor informa uma KEY gerada para aquele ID de servidor.
5. Depois da validação, o bot publica os comandos permitidos e confirma a quantidade retornada pelo Discord.
6. No servidor principal (`GUILD_ID`), a KEY especial `Rick` só funciona para o dono global (`DONO_ID`), que também precisa ser o dono oficial do servidor. Ela libera o catálogo completo, inclusive comandos de fundador.
7. Nos demais servidores, uma KEY válida libera os recursos normais, sem `/key_gerar` e `/servidores`.
8. `/minha_key` consulta a licença e sua validade; `/renovar_key` renova uma licença com uma nova KEY vinculada ao mesmo servidor e dono.

### Segurança e sincronização
- `GUILD_ID` identifica exclusivamente o servidor principal. `DONO_ID` identifica exclusivamente o dono global.
- A KEY `Rick` não é universal e é recusada fora do servidor principal.
- O bot confirma a lista efetivamente retornada pela API do Discord; divergências aparecem nos logs e na resposta de ativação.
- No início do processo, o bot sincroniza novamente os comandos de cada servidor de acordo com sua licença.
- Mantenha um volume persistente em `database/` para preservar licenças e configurações.
- Não compartilhe o token do bot nem o coloque em mensagens do Discord.

### Variáveis obrigatórias na Railway
- `DISCORD_TOKEN`: token do único bot DJ-CS.
- `CLIENT_ID`: ID da aplicação desse bot.
- `DONO_ID`: seu ID de usuário Discord.
- `GUILD_ID`: ID do seu servidor principal.
- `DJCS_CENTRAL_MODE=1`.
- `TOKEN_ENCRYPTION_KEY`: segredo legado exigido pelo modo central nesta versão; mantenha-o estável enquanto a base existente depender dele.
- `IA_ENCRYPTION_KEY`: segredo separado para as chaves de IA.

## Várias APIs de IA por servidor

Cada servidor configura suas próprias chaves e modelos. As chaves são criptografadas com AES-256-GCM no SQLite e nunca são exibidas nos comandos de listagem. Configure `IA_ENCRYPTION_KEY` na hospedagem com um segredo aleatório forte (mínimo de 20 caracteres) e mantenha exatamente o mesmo valor após reinicializações e atualizações. Se perder ou trocar esse segredo, as chaves salvas não poderão ser descriptografadas e precisarão ser cadastradas novamente.

Provedores compatíveis nesta versão: Groq, OpenRouter, Together AI e Cerebras (API de chat compatível com OpenAI). Cada servidor pode cadastrar uma chave/modelo por provedor:

- `/ia_api_adicionar provedor chave modelo` — cadastra ou atualiza a API no servidor atual.
- `/ia_api_lista` — lista provedores e modelos sem revelar as chaves.
- `/ia_api_padrao provedor` — escolhe o provedor principal.
- `/ia_api_remover provedor` — remove a API daquele servidor.
- `/ia_status` — mostra o estado das configurações.
- `/ia` — conversa usando o provedor principal; se ele atingir limite ou ficar indisponível, tenta os outros provedores ativos.
- `/ia_limpar` — limpa o histórico privado daquele usuário e servidor.

Somente administradores ou o dono do servidor podem cadastrar, remover e escolher provedores. As chaves são enviadas como opção privada do comando e gravadas criptografadas no banco. Use apenas modelos liberados pelo provedor da chave cadastrada. As cotas e cobranças dependem de cada provedor; ter uma API cadastrada não significa uso gratuito ou ilimitado.


## Recursos adicionais desta atualização

- `/minijogo jogo:` abre Campo Minado, Adivinhe o Número, Pedra-Papel-Tesoura ou um Quiz rápido. Os jogos são recreativos e não usam moedas nem apostas.
- `/voz entrar` conecta o bot ao canal de voz em que o administrador está; `/voz sair` desconecta. A conexão permanece silenciosa, sem reproduzir áudio.
- `/parceria configurar` define o canal privado de revisão e o canal de publicação. `/parceria solicitar` abre o formulário para nome, convite, descrição e link HTTPS do comprovante. A aprovação/recusa é feita por administrador.
- `/mensagens_privadas aceitar` e `/mensagens_privadas recusar` controlam o consentimento para campanhas por DM.
- `/campanha mensagem:` envia apenas a membros que aceitaram, com limite de 100 destinatários e lotes de até 20.

### Permissões e limites

- Para o recurso de voz, conceda ao bot a permissão **Conectar** no canal e mantenha habilitado o intent **Guild Voice States** no código (já incluído nesta versão). O bot entra em modo silencioso e não precisa de permissão para transmitir áudio.
- Para parcerias, configure dois canais de texto; restrinja o canal de revisão à equipe. O comprovante é enviado como link e a equipe deve conferir manualmente. **A análise automática de imagem por IA não está ativada nesta versão**: os provedores de IA configurados no projeto não garantem leitura de imagens.
- Campanhas não incluem membros que não deram consentimento. O membro pode revogar a qualquer momento com `/mensagens_privadas recusar`.
- Execute `npm install` após atualizar para instalar também `@discordjs/voice`.


## Identidade visual minimalista (ícones brancos)

A pasta `assets/icons/` contém 13 ícones PNG transparentes (128×128) e seus SVGs editáveis, em traço branco e estilo minimalista: home, chart, settings, users, shield, gamepad, trophy, ticket, shop, wallet, headset, sparkles e calendar.

**Como ativar no Discord:**
1. No servidor, abra **Configurações do servidor → Emojis → Adicionar emoji**.
2. Envie os PNGs de `assets/icons/` e use os nomes `djcs_home`, `djcs_chart`, `djcs_settings`, `djcs_users`, `djcs_shield`, `djcs_gamepad`, `djcs_trophy`, `djcs_ticket`, `djcs_shop`, `djcs_wallet`, `djcs_headset`, `djcs_sparkles` e `djcs_calendar`.
3. Copie o emoji criado pelo Discord (formato `<:nome:ID>`).
4. No bot, abra `/painel → Textos, visual e valores` e edite os textos dos botões centrais. Coloque o emoji personalizado antes do texto, por exemplo: `<:djcs_users:ID> Perfil`. O bot já reconhece emojis personalizados nesse campo.
5. Publique novamente o painel central para atualizar a mensagem.

O bot precisa da permissão **Usar emojis externos** quando os emojis estiverem em outro servidor. Os PNGs têm fundo transparente e traço branco; em fundos claros podem ficar pouco visíveis.

Biblioteca de referência visual pesquisada: [Lucide Icons no GitHub](https://github.com/lucide-icons/lucide), projeto de ícones vetoriais de código aberto (licença ISC; alguns ícones derivados de Feather mantêm aviso MIT). Os arquivos incluídos nesta pasta são desenhos do pacote DJ-CS, não uma cópia dos arquivos do repositório.
