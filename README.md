# DJ-CS Discord Bot

## Instalação

- Use Node.js 20 ou superior.
- Mantenha `index.js`, `founder_features.js` e `package.json` na mesma pasta.
- Para o modo multi-bot, configure as variáveis do bot central conforme a seção **Arquitetura multi-bot** (`DJCS_CENTRAL_MODE=1` e `TOKEN_ENCRYPTION_KEY` também são obrigatórias).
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

## Arquitetura multi-bot por cliente (modo central)

Esta versão separa o DJ-CS em duas partes:

- **Bot central:** fica no servidor do cliente e oferece somente ativação, consulta de validade, renovação e comandos de proprietário para gerar/administrar licenças.
- **Bot particular:** cada cliente cria sua própria aplicação no Discord Developer Portal, convida o bot para o servidor e informa o token no formulário privado do bot central. O sistema inicia uma instância independente para esse token.

### Fluxo do cliente
1. O proprietário gera uma KEY com `/key_gerar dono servidor_id dias`.
2. O cliente cria a aplicação/bot no Discord Developer Portal, habilita os intents privilegiados exigidos pelo projeto (Message Content e Server Members) e convida esse bot ao servidor com os escopos `bot` e `applications.commands`. Ele ficará offline até a ativação.
3. O bot central também precisa estar convidado ao servidor do cliente. O dono executa `/ativar_key` nele.
4. O formulário solicita KEY, ID do servidor, ID da aplicação e token do bot particular. O ID do usuário proprietário é identificado automaticamente pelo Discord.
5. O sistema valida o token, confere se o bot corresponde ao ID da aplicação e se já está no servidor. Só então consome a KEY e inicia o bot particular.
6. O bot particular carrega os comandos DJ-CS, tem seu próprio SQLite em `database/tenants/<guild_id>.db` e publica `/minha_key` para consultar a validade.
7. No bot central, `/minha_key` mostra a validade e oferece o botão **Renovar licença**. Também é possível usar `/renovar_key key`.
8. Ao vencer, a instância particular encerra automaticamente. O bot central continua online para consulta e renovação. Após renovar, a instância do cliente é iniciada novamente.

### Isolamento e segurança
- Cada servidor tem processo, token, ID de aplicação e banco de dados próprios.
- Tokens são armazenados criptografados com AES-256-GCM em `clientes_bots`; não são escritos nos logs nem exibidos novamente.
- O token é recebido por formulário privado do Discord. O cliente deve tratar esse token como senha e, se suspeitar de exposição, regenerá-lo no Developer Portal.
- O bot particular é restrito ao servidor vinculado. Se for convidado a outro servidor, sai dele; se for removido do servidor vinculado, encerra a instância.
- O servidor da hospedagem deve manter um volume persistente em `database/`. O bot central e todas as instâncias de clientes usam o mesmo processo hospedeiro, mas arquivos SQLite separados. Cada nova instância começa com as configurações padrão do DJ-CS; os dados antigos do bot único não são copiados automaticamente para os bancos novos.

### Configuração da hospedagem
Configure no serviço principal:
- `DISCORD_TOKEN`: token do bot central.
- `CLIENT_ID`: ID da aplicação do bot central.
- `DONO_ID`: seu ID Discord (proprietário global).
- `GUILD_ID`: seu servidor principal.
- `DJCS_CENTRAL_MODE=1`.
- `TOKEN_ENCRYPTION_KEY`: segredo aleatório com pelo menos 32 caracteres. Mantenha exatamente o mesmo valor; se perdê-lo, tokens já armazenados não poderão ser descriptografados.
- `IA_ENCRYPTION_KEY`: segredo separado para as chaves de IA, se usar esse recurso.

O host precisa permitir processos Node.js filhos e conexões de saída ao Discord Gateway. A capacidade de CPU/RAM cresce conforme o número de bots ativos. O ZIP não configura a hospedagem nem cria automaticamente as aplicações dos clientes; cada cliente ainda precisa criar e convidar seu próprio bot no Developer Portal.

O comando `/ativar_key` do bot central abre o formulário de conexão; `/minha_key` consulta a licença; `/renovar_key` aceita uma KEY nova. A KEY `rick` não é mais uma licença universal permanente.

## Inteligência Artificial (Groq)

O bot inclui os comandos `/ia`, `/ia_limpar` e `/ia_status`. A integração usa a API compatível com OpenAI da Groq e o modelo padrão `openai/gpt-oss-20b`. O acesso gratuito depende da disponibilidade do modelo e das cotas/limites da conta do provedor; não é ilimitado.

Configure `GROQ_API_KEY` nas variáveis de ambiente da hospedagem. Opcionalmente, configure `GROQ_MODEL` para outro modelo habilitado na sua conta. Nunca publique a chave no Discord, no GitHub ou em arquivos compartilhados. Se o provedor exigir idade mínima para criar/administrar uma conta, a configuração deve ser feita por um responsável adulto, respeitando os termos do serviço.

O histórico é mantido temporariamente na memória do processo, separado por servidor e usuário, e é apagado quando o bot reinicia ou quando o usuário executa `/ia_limpar`.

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


## Lojinha expandida

A loja aceita quatro tipos de produto cadastrados em `/painel` > **Lojinha**:

- `cargo`: entrega automaticamente o cargo associado (o cargo deve estar acima do bot).
- `digital`: exibe no canal privado de pedido o link ou texto configurado em **Entrega / emoji**.
- `servico`: abre um canal privado para combinar a execução do serviço.
- `manual`: abre um canal privado para a equipe entregar o produto manualmente.

Toda compra usa o saldo de moedas interno do servidor, reserva uma unidade do estoque e cria um canal privado com o comprador e a equipe. O canal usa a categoria configurada para tickets (`ticket_categoria_id`), quando houver. A equipe pode marcar o pedido como concluído; comprador ou equipe podem fechar o canal. O painel da loja mostra pedidos recentes.

Para cadastrar: abra `/painel` > **Lojinha** > **Adicionar**. Informe nome, preço em moedas, descrição, estoque (`-1` para ilimitado) e tipo (`cargo`, `digital`, `servico` ou `manual`). Depois abra o item e use **Entrega / emoji** para configurar o emoji e, para produtos digitais, o texto ou link entregue. Para produtos do tipo `cargo`, associe o cargo no seletor do item.

Permissões necessárias: **Gerenciar Canais**, **Ver Canais**, **Enviar Mensagens**, **Inserir Links** e acesso à categoria de tickets. Para produtos do tipo `cargo`, também é necessário **Gerenciar Cargos**, com o cargo do bot acima do cargo vendido. O checkout desta implementação usa apenas moedas internas do servidor; não processa pagamentos externos.
