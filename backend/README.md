# API do Stock Control

A API REST em Express e TypeScript valida requisições, reavalia a autorização e persiste catálogo, contas e movimentações no PostgreSQL. O [guia principal](../README.md) descreve a primeira instalação, e a [referência da API](../docs-public/API_REFERENCE.md) reúne seus contratos.

## Execução e papéis do PostgreSQL

| Papel | Responsabilidade |
| --- | --- |
| `POSTGRES_USER` | Administra o banco e provisiona os papéis pelo serviço `database-setup`. |
| `stock_migrator` | Possui os objetos da aplicação, aplica migrações e pode executar o seed demonstrativo. |
| `stock_runtime` | Executa a API e o bootstrap do Master com privilégios de leitura e escrita limitados às operações necessárias. |

O Compose lê a configuração de `backend/.env`. A API dentro do contêiner usa `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` e `PGPASSWORD` fornecidos pelo Compose. A API e os comandos no host usam a `DATABASE_URL` que aponta para a porta publicada. A API roda como `node` no contêiner e usa o volume de avatares já preparado pelo serviço `avatar-volume`.

O serviço `db` usa o `Dockerfile.postgres`, baseado na imagem oficial PostgreSQL 17.12 em Alpine 3.24, fixada por digest. O build aplica a atualização pontual do BusyBox. A configuração de portas, o entrypoint e o volume persistente do PostgreSQL seguem o procedimento de instalação.

### Desenvolvimento no host

A validação de 09/12/2026 usou Node.js 26.15.0 LTS e npm 12.2.3 no Windows. As versões configuradas para o Compose estão nos [requisitos do projeto](../README.md#requisitos).

Com o banco provisionado e migrado pelo Compose, execute em `backend/`:

```powershell
npm ci
docker compose stop app
docker compose up -d --wait db
npm run dev
```

Use a `DATABASE_URL` de `stock_runtime` e deixe a porta da API livre. O servidor no host escuta em loopback por padrão e usa o diretório local para avatares. Para execução compilada no host, pare o modo watch e rode `npm run build` e `npm start`. Para retornar ao Compose, encerre a API do host e execute `docker compose up -d --build`.

### Migrações e atualização de bases existentes

No fluxo Compose, o serviço `database-setup` provisiona os papéis, assume a titularidade dos objetos existentes quando necessário, aplica as migrações pendentes e configura as permissões do runtime. Preserve o projeto Compose, o volume, o usuário e as credenciais administrativas da instalação existente. Complete as variáveis novas a partir de [`.env.example`](.env.example) e mantenha a mesma `AUTH_PROXY_KEY` no frontend. Após conferir o backup, execute `docker compose up -d --build`. O fluxo preserva os dados e dispensa reset ou seed.

Quando for necessário migrar manualmente, use um banco já provisionado, o papel proprietário e um PowerShell dedicado sem variáveis de outra instalação. Confira o destino e revise o SQL antes de executar. Na pasta `backend/`:

```powershell
try {
    $env:DATABASE_URL = node --env-file=.env -e "const url = new URL(process.env.DATABASE_URL); url.username = 'stock_migrator'; url.password = process.env.DB_MIGRATOR_PASSWORD; console.log(url.href)"
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar a conexão do migrador.' }

    npm run db:migrate
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao aplicar as migrações.' }
} finally {
    Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
}
```

Depois da migração manual, confira as permissões do runtime antes de reativar a API. O processo completo do Compose também reaplica as concessões esperadas. Para uma base antiga anterior à unicidade de nomes, consulte conflitos com `node --env-file=.env --import tsx src/db/check-catalog-name-conflicts.ts` usando uma conexão de leitura autorizada e resolva as duplicidades antes de reaplicar a migração. Uma atualização entre versões principais do PostgreSQL exige um plano de migração dos dados e um backup testado.

Se precisar consultar o ID do Master de uma base existente antes de entrar no painel, consulte `SELECT code FROM users WHERE role = 'master';` em uma sessão administrativa local. As contas conservam seus IDs e senhas.

| Comando | Uso |
| --- | --- |
| `npm run dev`, `npm run build`, `npm start` | Watch no host, compilação e execução compilada. |
| `npm run db:generate` | Gera arquivos de migração para revisão do SQL. |
| `npm run db:migrate` | Aplica as migrações versionadas com o papel proprietário. |
| `npm run db:push` | Sincroniza diretamente o schema, para experimentos em base descartável. |
| `npm run db:studio` | Abre o Drizzle Studio com a conexão configurada. |
| `npm run db:bootstrap-master` | Provisiona o Master ou reemite o código de uma conta Master ainda pendente, com o e-mail correspondente. |
| `npm run db:seed` | Carrega uma base demonstrativa vazia com adesão explícita e conexão de `stock_migrator`. |

## Contratos e integridade

- **Cadastro.** As quatro rotas de validação prévia consultam autorização, campos e conflitos sem gravar. A criação verifica novamente os dados vigentes dentro da operação. Produtos têm nome único no catálogo, e categorias e setores têm nomes únicos nos respectivos domínios, inclusive entre inativos. As contas admitem homônimos e exigem e-mail único.
- **Contas e hierarquia.** O Master pode conceder operações diretamente a funcionários de setores ativos sem administrador. Uma nomeação pendente suspende as operações do setor. Quando o responsável se torna efetivo, ficam as concessões compatíveis com seu teto, as incompatíveis são revogadas e exigem nova concessão explícita para voltar. Administradores gerenciam funcionários de seus setores, e funcionários atuam dentro de suas concessões efetivas. [Regras de hierarquia](../docs-public/BUSINESS_RULES.md#perfis-e-permissões).
- **Correções cadastrais.** O Master pode corrigir nomes de contas ativas e os campos autorizados de catálogos e setores ativos com histórico. UUID e ID numérico da conta são imutáveis. A unidade do produto permanece fixa após a primeira movimentação. A migração `0011_catalog_corrections` sustenta a proteção dos identificadores e o registro de valores anterior e novo na auditoria.
- **Setores.** Todos os setores seguem as mesmas regras de manutenção. A migração `0012_explicit_employee_sector` retira o valor padrão de `users.sector_id`. Cadastros de funcionários exigem seleção explícita de um setor ativo dentro do escopo de quem cadastra.
- **Credenciais.** Cinco falhas de autenticação para a mesma combinação de fluxo, ID e origem acionam uma restrição temporária de três minutos. Os códigos de ativação e recuperação vencem em 15 minutos. Alterar o próprio e-mail exige a senha atual e preserva a sessão. Alterações de senha revogam as sessões e exigem novo login.
- **Estoque.** Movimentos, saldos, valorização e auditoria são registrados com controle transacional. A média usa aritmética decimal no PostgreSQL. Correção e estorno são eventos vinculados ao original, com justificativa. A API reserva valores patrimoniais ao Master. [Regras de estoque](../docs-public/BUSINESS_RULES.md#estoque-e-movimentações).

Para diagnosticar a inicialização, execute `docker compose config --quiet`, `docker compose ps -a` e `docker compose logs --tail 80 db database-setup avatar-volume app`. O ping verifica o processo HTTP. Erros internos retornam mensagem genérica da API e diagnóstico restrito no servidor. A interface traduz as respostas conhecidas para português.

## Ambiente demonstrativo separado

Use esta opção para manter duas instalações independentes. Reserve nome, portas, banco, credenciais e chave exclusivos. O nome do projeto determina a rede e os volumes do Compose.

1. Em `backend/`, copie `.env.example` para `.env.demo` se o destino ainda não existir. Configure `PROJECT_NAME=stock-control-demo`, `POSTGRES_DB=stockcontrol_demo`, `API_HOST_PORT=3302`, `POSTGRES_HOST_PORT=5535` e `CORS_ORIGIN=http://localhost:3303`. Mantenha as portas internas padrão e a `DATABASE_URL` do papel `stock_runtime`, ajustada para `127.0.0.1:5535/stockcontrol_demo`. Preencha as senhas demonstrativas e deixe `SEED_DEMO_DATA=false`.
2. Em um PowerShell dedicado, sem variáveis herdadas de outra instalação, execute a partir de `backend/`:

   ```powershell
   npm ci
   docker compose --env-file .env.demo -p stock-control-demo config --quiet
   docker compose --env-file .env.demo -p stock-control-demo up -d --build
   docker compose --env-file .env.demo -p stock-control-demo ps -a
   Invoke-RestMethod -Uri 'http://127.0.0.1:3302/api/ping'
   ```

3. Carregue os dados na base recém-migrada. O script npm padrão lê `.env`, por isso este fluxo aponta diretamente para o arquivo isolado:

   ```powershell
   try {
       $env:DATABASE_URL = node --env-file=.env.demo -e "const url = new URL(process.env.DATABASE_URL); url.username = 'stock_migrator'; url.password = process.env.DB_MIGRATOR_PASSWORD; console.log(url.href)"
       if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar a conexão do migrador.' }
       $env:SEED_DEMO_DATA = 'true'
       node --env-file=.env.demo --import tsx src/db/seed.ts
       if ($LASTEXITCODE -ne 0) { throw 'Falha ao executar o seed.' }
   } finally {
       Remove-Item Env:DATABASE_URL, Env:SEED_DEMO_DATA -ErrorAction SilentlyContinue
   }
   ```

4. Em outro PowerShell dedicado, em `frontend/`, instale as dependências se necessário e carregue no processo a chave da demonstração sem imprimi-la. As variáveis do processo prevalecem sobre `.env.local`:

   ```powershell
   $env:API_BASE_URL = 'http://127.0.0.1:3302'
   $env:AUTH_PROXY_KEY = node --env-file=../backend/.env.demo -e "process.stdout.write(process.env.AUTH_PROXY_KEY)"
   npm run dev -- --hostname 127.0.0.1 --port 3303
   ```

   Acesse `http://localhost:3303/login`. Use uma janela privativa ou um perfil de navegador separado ao manter os dois painéis no mesmo host, pois cookies são vinculados ao host e compartilhados entre portas. Ao terminar, feche o terminal dedicado e execute `docker compose --env-file .env.demo -p stock-control-demo stop` em `backend/` para parar a demonstração preservando seus volumes.

## Testes automatizados

Use as dependências instaladas por `npm ci`. O runner `node:test` carrega TypeScript com `tsx` e mede a cobertura no V8.

| Comando | Uso |
| --- | --- |
| `npm test` ou `npm run test:unit` | Testes unitários sem PostgreSQL. |
| `npm run test:watch` | Reexecuta os unitários em modo watch. |
| `npm run test:integration` | Executa as quatro suítes com Express e PostgreSQL reais. |
| `npm run test:coverage` | Executa unitários e integração e grava `coverage/lcov.info`. Requer novos bancos vazios quando as suítes já rodaram. |
| `npx tsc --noEmit` | Verifica os tipos TypeScript sem gerar o build. |
| `npx drizzle-kit check` | Confere a consistência dos metadados de migração. |

| Suíte | Variável exclusiva | Nome-base exigido pelo teste |
| --- | --- | --- |
| `accounts.integration.mjs` | `STAGE3_TEST_DATABASE_URL` | `stock_control_stage3_test` |
| `move-period.integration.mjs` | `PERIOD_TEST_DATABASE_URL` | `stock_control_period_test` |
| `operations.integration.mjs` | `STAGE4_TEST_DATABASE_URL` | `stock_control_stage4_test` |
| `sector-move-integrity.integration.mjs` | `STAGE5A_TEST_DATABASE_URL` | `stock_control_stage5a_test` |

A suíte de períodos importa utilitários da interface e requer `npm ci` também em `frontend/`. Para testar a API com privilégios de execução, provisione `stock_runtime` na instância exclusiva e configure `STOCK_TEST_RUNTIME_PASSWORD`. As quatro URLs continuam identificando os proprietários das fixtures.

### Ambiente de integração

Use uma instância PostgreSQL exclusiva de testes, com diretório de dados ou volume próprio, escutando em `127.0.0.1` em uma porta diferente da instalação habitual. Crie um usuário de teste com permissão de proprietário apenas nos bancos de teste. Prepare um banco vazio e identificado por suíte. O comando de teste valida o host, a porta e o nome-base da URL, exige o marcador no banco conectado e confirma que o esquema está vazio antes de aplicar migrações. Um bloqueio consultivo impede duas execuções concorrentes sobre o mesmo banco. As suítes usam uma porta HTTP efêmera, aplicam as próprias migrações e criam seus dados sintéticos. Execute-as em um terminal dedicado, sem carregar os arquivos de ambiente da aplicação ou executar o seed.

Exemplo em PowerShell com `createdb` e `psql` no PATH, uma instância de teste ativa em uma porta de exemplo (55436) e um usuário de teste com permissão para criar os bancos. Se a instância exigir senha, use somente as credenciais locais de teste e mantenha a URL fora de arquivos versionados e logs. Cada execução precisa de um novo sufixo numérico em `$runId`.

```powershell
$testPort = 55436
$testUser = 'stock_test'
$runId = 1
$testDatabases = [ordered]@{
    STAGE3_TEST_DATABASE_URL  = "stock_control_stage3_test_$runId"
    PERIOD_TEST_DATABASE_URL  = "stock_control_period_test_$runId"
    STAGE4_TEST_DATABASE_URL  = "stock_control_stage4_test_$runId"
    STAGE5A_TEST_DATABASE_URL = "stock_control_stage5a_test_$runId"
}
foreach ($entry in $testDatabases.GetEnumerator()) {
    $name = $entry.Value
    createdb -h 127.0.0.1 -p $testPort -U $testUser -T template0 $name
    if ($LASTEXITCODE -ne 0) { throw "Falha ao criar $name" }
    psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $testPort -U $testUser -d $name `
        -c "COMMENT ON DATABASE $name IS 'stock-control-integration-test'"
    if ($LASTEXITCODE -ne 0) { throw "Falha ao identificar $name como banco de testes" }
    Set-Item -Path "Env:$($entry.Key)" -Value "postgresql://${testUser}@127.0.0.1:${testPort}/$name"
}
npm run test:integration
```

Para rodar apenas uma suíte, basta configurar o banco daquela suíte e executar, por exemplo, `node --import tsx --test tests/accounts.integration.mjs`. Os bancos continuam disponíveis para inspecionar os resultados. Prepare bancos vazios com outro sufixo para repetir a execução.

O LCOV e o resumo V8 refletem os módulos TypeScript carregados e os caminhos exercitados. Scripts operacionais como a inicialização do servidor e o seed ficam fora dessa medição. Os resultados consolidados estão em [Garantia de qualidade](../docs-public/QUALITY_ASSURANCE.md).
