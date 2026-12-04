# DJ-CS — Multi-bot com Supabase

Projeto do DJ-CS organizado para administrar várias instâncias Discord independentes. O bot central controla clientes e Keys; cada cliente conecta o próprio bot usando seu próprio token.

## Estrutura

- `index.js` — processo central e roteamento dos comandos.
- `founder_features.js` — recursos exclusivos Founder.
- `src/infrastructure/` — integrações externas e infraestrutura.
- `src/services/` — serviços de negócio e sincronização.
- `database/tenants/<GUILD_ID>.db` — dados isolados de cada cliente.
- `supabase/migrations/` — migrações SQL.
- `assets/icons/` — ícones do painel.
- `docs/ARQUITETURA.md` — descrição dos fluxos e limites de persistência.

## Configuração Railway

Configure as variáveis de `.env.example` na Railway. Além das variáveis Discord e de criptografia, esta versão exige:

- `SUPABASE_URL=https://gakjgdyzptqzbltejfye.supabase.co`
- `SUPABASE_SERVICE_ROLE_KEY` — copie a chave secreta `service_role`/secret do projeto DJ-CS em Supabase → Project Settings → API Keys. Guarde-a apenas como variável privada da Railway.

Não envie tokens ou chaves secretas no chat. Não use a chave `service_role` em painel web, código frontend ou no Discord.

## Instalação e validação

```bash
npm install
npm run check
npm start
```

No modo central, o processo faz uma sincronização inicial e depois atualiza os registros centrais no Supabase a cada 15 segundos. Se a conexão ou as credenciais estiverem ausentes, o processo central não inicia para evitar operar sem a integração configurada.

## Dados e persistência

Clientes, Keys, bots, servidores e auditoria são sincronizados nas seis tabelas centrais do Supabase. Os recursos internos de cada bot (arenas, perfis, loja, tickets, configurações e demais recursos que já existiam) permanecem em SQLite separado por servidor. Configure volume persistente da Railway montado para a pasta `database/`.

Consulte `docs/ARQUITETURA.md` antes de implantar.
