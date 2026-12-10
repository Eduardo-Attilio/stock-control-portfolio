# Stock Control

MVP full stack de gerenciamento de estoque para aprendizado de engenharia de software e portfólio profissional. O sistema reúne o catálogo, o histórico de movimentações e a gestão de acessos em um painel executado localmente, com dados demonstrativos.

**Responsável pelas evoluções:** Eduardo Attilio · [GitHub](https://github.com/Eduardo-Attilio)

![Dashboard Master do Stock Control em tema escuro](screenshots/dashboard-dark.png)

## Funcionalidades

- Produtos e categorias com busca, filtros, paginação, contadores e controle de situação.
- Entradas, saídas, ajustes físicos, correções e estornos, com consulta individual e identificação do responsável.
- Painel com alertas de estoque baixo, produtos sem saídas e indicadores financeiros restritos ao Master.
- Gestão de contas e setores com perfis Master, administrador e funcionário, permissões por setor e concessões individuais.
- Login por ID numérico, fluxo de ativação, recuperação de conta e gerenciamento de sessões.
- Interface responsiva com temas claro e escuro.

## Demonstração visual

Clique em uma captura para abrir a imagem original.

### Dashboards

<table>
  <tr>
    <td align="center">
      <a href="screenshots/dashboard-administrator.png"><img src="screenshots/dashboard-administrator.png" alt="Dashboard do administrador" width="440"></a><br>
      <strong>Dashboard do administrador</strong>
    </td>
    <td align="center">
      <a href="screenshots/dashboard-operator.png"><img src="screenshots/dashboard-operator.png" alt="Dashboard do operador" width="440"></a><br>
      <strong>Dashboard do operador</strong>
    </td>
  </tr>
  <tr>
    <td align="center" colspan="2">
      <a href="screenshots/dashboard-light.png"><img src="screenshots/dashboard-light.png" alt="Dashboard Master em tema claro" width="440"></a><br>
      <strong>Dashboard Master em tema claro</strong>
    </td>
  </tr>
</table>

### Catálogo

<table>
  <tr>
    <td align="center">
      <a href="screenshots/products.png"><img src="screenshots/products.png" alt="Catálogo de produtos" width="440"></a><br>
      <strong>Catálogo de produtos</strong>
    </td>
    <td align="center">
      <a href="screenshots/products-filtered.png"><img src="screenshots/products-filtered.png" alt="Alimentos ativos na página 2" width="440"></a><br>
      <strong>Alimentos ativos na página 2</strong>
    </td>
  </tr>
  <tr>
    <td align="center" colspan="2">
      <a href="screenshots/categories.png"><img src="screenshots/categories.png" alt="Categorias e contagem de produtos" width="440"></a><br>
      <strong>Categorias e contagem de produtos</strong>
    </td>
  </tr>
</table>

### Movimentações

<table>
  <tr>
    <td align="center">
      <a href="screenshots/movements.png"><img src="screenshots/movements.png" alt="Histórico de entradas e saídas" width="440"></a><br>
      <strong>Histórico de entradas e saídas</strong>
    </td>
    <td align="center">
      <a href="screenshots/movement-detail.png"><img src="screenshots/movement-detail.png" alt="Consulta de uma movimentação" width="440"></a><br>
      <strong>Consulta de uma movimentação</strong>
    </td>
  </tr>
  <tr>
    <td align="center" colspan="2">
      <a href="screenshots/movement-form.png"><img src="screenshots/movement-form.png" alt="Formulário de lançamento" width="440"></a><br>
      <strong>Formulário de lançamento</strong>
    </td>
  </tr>
</table>

### Administração

<table>
  <tr>
    <td align="center">
      <a href="screenshots/users.png"><img src="screenshots/users.png" alt="Lista de usuários" width="440"></a><br>
      <strong>Lista de usuários</strong>
    </td>
    <td align="center">
      <a href="screenshots/user-permissions.png"><img src="screenshots/user-permissions.png" alt="Permissões individuais" width="440"></a><br>
      <strong>Permissões individuais</strong>
    </td>
  </tr>
  <tr>
    <td align="center" colspan="2">
      <a href="screenshots/sectors.png"><img src="screenshots/sectors.png" alt="Gestão de setores" width="440"></a><br>
      <strong>Gestão de setores</strong>
    </td>
  </tr>
</table>

### Autenticação e responsividade

<table>
  <tr>
    <td align="center">
      <a href="screenshots/login.png"><img src="screenshots/login.png" alt="Tela de login por ID" width="440"></a><br>
      <strong>Tela de login por ID</strong>
    </td>
    <td align="center">
      <a href="screenshots/dashboard-mobile.png"><img src="screenshots/dashboard-mobile.png" alt="Dashboard no celular" width="200"></a><br>
      <strong>Dashboard no celular</strong>
    </td>
  </tr>
</table>

## Diferenciais técnicos

- **Valorização do estoque.** O Custo Médio Ponderado Móvel acompanha as movimentações, com recálculo em correções e estornos.
- **Integridade e rastreabilidade.** Transações e bloqueios no PostgreSQL preservam o saldo sob operações concorrentes. O histórico vincula correções e estornos às movimentações originais, e a auditoria registra operações sensíveis.
- **Inicialização reproduzível.** O Docker Compose provisiona os papéis do PostgreSQL, aplica as migrações versionadas e prepara o volume de avatares antes de iniciar a API.

## Tecnologias

| Camada | Versões de referência |
| --- | --- |
| Painel | Next.js 16.4.6, React 19.3.1, TypeScript 6.0.3, Tailwind CSS 4.3.5 e Recharts 3.11.3 |
| API REST | Express 5.3.0, TypeScript 6.0.3, Zod 4.6.7, Drizzle ORM 0.45.4 e postgres.js 4.2.0 |
| Ambiente local e Compose | Node.js 26.15.0 LTS e npm 12.2.3 no host Windows e na imagem da API. PostgreSQL 17.12 e Alpine 3.24 no Compose. |
| Testes | Runner nativo do Node.js, PostgreSQL isolado e Chrome ou Chromium, conforme a suíte. |

As versões das bibliotecas vêm dos lockfiles. Os requisitos mínimos para a instalação estão no [guia abaixo](#instalação-e-execução-local).

## Arquitetura

```mermaid
flowchart LR
    B[Navegador] --> N[Painel Next.js]
    N -->|API REST| E[API Express]
    E -->|Drizzle ORM| P[(PostgreSQL)]
    E --> V[(Volume de avatares)]
```

O servidor Next.js intermedeia as chamadas do navegador. A API concentra as regras de negócio e de autorização, e o PostgreSQL aplica as restrições de integridade. Consulte os fluxos e relacionamentos na [arquitetura do projeto](docs-public/ARCHITECTURE.md).

## Segurança e controle de acesso

- A API confere as permissões na leitura e na escrita, valida a entrada e protege o acesso aos avatares. A hierarquia limita a administração de contas e as permissões efetivas de cada perfil.
- As senhas usam bcrypt. As sessões têm expiração e revogação. Ativação e recuperação usam códigos temporários de uso único, e a autenticação limita tentativas.
- O banco separa administração, migração e execução. O Compose publica a API e o PostgreSQL em loopback. O painel também usa loopback nas instruções padrão.

A configuração foi validada para execução local controlada com dados demonstrativos. Uma implantação pública requer avaliação própria de transporte seguro, segredos, segurança, recuperação e disponibilidade.

## Testes e qualidade

| Validação registrada | Resultado |
| --- | --- |
| Backend, runtime Docker, 09/12/2026 | 33 testes unitários e 30 de integração aprovados |
| Frontend compilado com API simulada e Chromium, 09/12/2026 | 22 testes aprovados |
| Conferências funcionais acumuladas até 08/12/2026 | 139 aprovadas |

A cobertura V8 de 08/12/2026 foi de **96,78% em linhas**, **92,59% em ramificações** e **92,46% em funções**, nos módulos exercitados pelos 62 testes do backend daquela rodada. Consulte a [garantia de qualidade](docs-public/QUALITY_ASSURANCE.md) para os ambientes, cenários e comandos.

## Instalação e execução local

### Requisitos

- Git, PowerShell para seguir os exemplos, Docker com Compose e Node.js com npm capaz de ler os lockfiles no formato 3 (`npm ci`). Os manifestos não fixam uma versão mínima do npm.
- Os lockfiles indicam Node.js 20.9.0 como mínimo declarado pelo Next.js e pelo Sharp. A instalação completa inclui dependências transitivas do frontend que exigem pelo menos 20.19.0 no ramo 20 ou 22.13.0 no ramo 22. A API usa `URL.parse`, disponível nessas versões. Use uma linha compatível ainda suportada, com as atualizações de segurança aplicáveis. [Calendário do Node.js](https://nodejs.org/en/about/previous-releases).
- O Dockerfile fixa Node.js 26.15.0 LTS em Alpine 3.24 e npm 12.2.3 em todas as etapas. O Compose constrói o serviço de banco a partir da imagem oficial PostgreSQL 17.12 em Alpine 3.24, fixada por digest. As duas imagens recebem correções pontuais de pacotes do Alpine. O ambiente Windows de referência usa Node.js 26.15.0 LTS e npm 12.2.3.

### Clonar e preparar o ambiente

Com acesso ao repositório, execute:

```powershell
git clone https://github.com/Eduardo-Attilio/stock-control-portfolio.git
Set-Location stock-control-portfolio

if (-not (Test-Path -LiteralPath backend/.env)) {
    Copy-Item -LiteralPath backend/.env.example -Destination backend/.env
}
if (-not (Test-Path -LiteralPath frontend/.env.local)) {
    Copy-Item -LiteralPath frontend/.env.example -Destination frontend/.env.local
}
```

As cópias se destinam à primeira instalação e preservam arquivos existentes. Edite os arquivos locais antes de subir os serviços. Gere um valor independente para cada uma das três senhas do PostgreSQL e para a chave compartilhada:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

No `backend/.env`, use o modelo a seguir e substitua os marcadores entre `<` e `>`:

```dotenv
PROJECT_NAME=stock-control
APP_NAME=Stock Control
POSTGRES_DB=stockcontrol
POSTGRES_USER=postgres
POSTGRES_PASSWORD=<senha-do-administrador-do-postgresql>
POSTGRES_PORT=5434
POSTGRES_HOST_PORT=5435
DB_MIGRATOR_PASSWORD=<senha-do-stock_migrator>
DB_RUNTIME_PASSWORD=<senha-do-stock_runtime>
DATABASE_URL=postgresql://stock_runtime:<senha-runtime-codificada>@127.0.0.1:5435/stockcontrol
PORT=3002
NODE_ENV=development
CORS_ORIGIN=http://localhost:3003
AUTH_PROXY_KEY=<64-caracteres-hexadecimais>
SEED_DEMO_DATA=false
```

`POSTGRES_PASSWORD` é a senha do administrador do PostgreSQL, usado no provisionamento. `DB_MIGRATOR_PASSWORD` pertence ao proprietário dos objetos da aplicação, que aplica as migrações. `DB_RUNTIME_PASSWORD` pertence ao papel restrito usado pela API. As três senhas devem ser distintas. Em `DATABASE_URL`, use a senha do runtime e a porta **publicada** (`POSTGRES_HOST_PORT`) para conectar pelo host. Se a senha incluir caracteres especiais, codifique-a para uso em URL. Valores hexadecimais simplificam essa configuração.

No `frontend/.env.local`, configure:

```dotenv
API_BASE_URL=http://127.0.0.1:3002
AUTH_PROXY_KEY=<mesmo-valor-do-backend>
```

`API_BASE_URL` é o endereço usado pelo servidor Next.js para chamar o Express, sem o prefixo `/api`. `AUTH_PROXY_KEY` é a chave privada compartilhada pelos dois servidores. Se alterar a porta publicada da API por meio de `API_HOST_PORT`, ajuste também `API_BASE_URL`. Se alterar a origem do painel, ajuste `CORS_ORIGIN`. Preserve os arquivos reais de ambiente localmente.

### Iniciar o backend

A partir da raiz, entre em `backend/` e instale as dependências do host. Inicie o Docker Desktop, quando aplicável, e aguarde o mecanismo Docker ficar disponível antes de rodar o Compose.

```powershell
Set-Location backend
npm ci
docker compose up -d --build
docker compose ps -a
Invoke-RestMethod -Uri 'http://127.0.0.1:3002/api/ping'
```

| Serviço | Estado esperado |
| --- | --- |
| `app` | `Up` |
| `db` | `Up (healthy)` |
| `database-setup` | `Exited (0)` |
| `avatar-volume` | `Exited (0)` |

Os serviços auxiliares encerram após concluir suas tarefas. O Compose provisiona os papéis do PostgreSQL, aplica as migrações e prepara as permissões do volume de avatares antes de iniciar a API. O ping responde com `{"pong":true}`. Se a primeira consulta chegar enquanto o Express está iniciando, aguarde alguns segundos e repita o ping. Em caso de falha persistente, confira a configuração sem exibir os valores de ambiente e consulte os logs do serviço afetado:

```powershell
docker compose config --quiet
docker compose ps -a
docker compose logs --tail 80 db database-setup avatar-volume app
```

### Dados demonstrativos

Uma instalação local recém-migrada pode receber a carga diretamente. O seed exige habilitação explícita, a conexão do proprietário dos objetos e uma base vazia de dados da aplicação. A carga mantém o setor Geral da migração histórica se ele estiver intacto ou o cadastra como setor comum se a tabela estiver vazia. O seed recusa `NODE_ENV=production` e impede cargas repetidas em bases preenchidas.

No `backend/.env`, mantenha os e-mails sintéticos exatamente como no exemplo e preencha os cinco campos de senha:

```dotenv
SEED_DEMO_DATA=false

SEED_MASTER_EMAIL=master@example.test
SEED_MASTER_PASSWORD=

SEED_ADMIN_COMPRAS_EMAIL=admin.compras@example.test
SEED_ADMIN_COMPRAS_PASSWORD=

SEED_ADMIN_LOGISTICA_EMAIL=admin.logistica@example.test
SEED_ADMIN_LOGISTICA_PASSWORD=

SEED_USER_COMPRAS_EMAIL=usuario.compras@example.test
SEED_USER_COMPRAS_PASSWORD=

SEED_USER_LOGISTICA_EMAIL=usuario.logistica@example.test
SEED_USER_LOGISTICA_PASSWORD=
```

Use senhas distintas com pelo menos oito caracteres e no máximo 72 bytes em UTF-8, exclusivas da demonstração e independentes das credenciais de infraestrutura.

Em um PowerShell dedicado, a partir de `backend/`, sem variáveis herdadas de outra instalação, configure a URL do migrador apenas no processo. A atribuição captura a saída do Node.js e preserva a URL fora do terminal. Execute cada comando na ordem abaixo:

1. Derive temporariamente a conexão com `stock_migrator`.

   ```powershell
   $env:DATABASE_URL = node --env-file=.env -e "const url = new URL(process.env.DATABASE_URL); url.username = 'stock_migrator'; url.password = process.env.DB_MIGRATOR_PASSWORD; console.log(url.href)"
   ```

   Só prossiga se o comando terminar com código `0` (`$LASTEXITCODE`).

2. Habilite a carga no processo.

   ```powershell
   $env:SEED_DEMO_DATA="true"
   ```

3. Execute a carga e confira o resumo e os IDs informados.

   ```powershell
   npm run db:seed
   ```

4. Remova a conexão temporária, inclusive se a carga falhar.

   ```powershell
   Remove-Item Env:DATABASE_URL
   ```

5. Remova a habilitação temporária, inclusive se a carga falhar.

   ```powershell
   Remove-Item Env:SEED_DEMO_DATA
   ```

Mantenha `DATABASE_URL` no arquivo `backend/.env` apontando para `stock_runtime` e `SEED_DEMO_DATA=false`.

O seed prepara cinco usuários ativos e 60 produtos distribuídos em cinco categorias. Eletrônicos reúne oito produtos. O catálogo renovado só é inserido quando o script é executado explicitamente em uma base de aplicação vazia. Uma instalação já populada conserva seus registros.

### Acesso ao sistema

Abra outro terminal na raiz do repositório. Para o uso local, mantenha o painel acessível apenas no próprio computador.

```powershell
Set-Location frontend
npm ci
npm run dev -- --hostname 127.0.0.1
```

Acesse `http://localhost:3003/login` e informe o **ID numérico** e a senha definida na instalação. O e-mail identifica o cadastro. Os IDs abaixo são esperados na primeira carga limpa. Em caso de diferença, use os IDs do resumo do seed.

| Perfil | ID | Escopo demonstrado |
| --- | --- | --- |
| Master | `010000` | Gestão da instalação e acesso aos indicadores patrimoniais. |
| Administrador de Compras | `010001` | Gestão dos funcionários atribuídos e operações de catálogo e entrada concedidas. |
| Operador de Compras | `010002` | Consultas operacionais, cadastros de catálogo e entradas concedidas. |
| Administrador de Logística | `010003` | Gestão dos funcionários atribuídos e operações de saída concedidas. |
| Operador de Logística | `010004` | Consultas operacionais e saídas concedidas. |

O alcance efetivo depende da hierarquia, do setor e das concessões de cada conta. Consulte as [regras de negócio](docs-public/BUSINESS_RULES.md).

#### Execução compilada

Encerre o servidor de desenvolvimento antes do build. Para verificar a execução **local por HTTP**, configure `SESSION_COOKIE_SECURE=false` no `frontend/.env.local`. O modo compilado ativa `Secure` por padrão, e uma futura implantação HTTPS deve mantê-lo ativo. A configuração é lida em execução.

```powershell
npm run build
npm start -- --hostname 127.0.0.1
```

O build compila o painel. `npm start` serve o build em `http://localhost:3003/login`.

#### Acesso opcional pela rede local

Para acessar o painel de outro dispositivo em uma rede confiável, use `npm run dev -- --hostname 0.0.0.0` em desenvolvimento ou `npm start -- --hostname 0.0.0.0` após o build. A API e o PostgreSQL permanecem restritos ao computador. Siga a configuração de IP, origem e cookie no [guia de acesso em rede local](frontend/README.md#acesso-em-rede-local).

#### Alternativa sem dados demonstrativos

Em uma base recém-migrada, escolha o bootstrap quando quiser começar apenas com o Master. Configure `MASTER_NAME` e `MASTER_EMAIL` em `backend/.env`. A partir de `backend/`, com a conexão habitual de `stock_runtime`, execute:

```powershell
npm run db:bootstrap-master
```

O comando apresenta o ID e o código de ativação uma vez. Trate o código como segredo. Na página de primeiro acesso do painel, informe esses dados, defina a senha pessoal e volte ao login. O código tem validade de 15 minutos. Seed e bootstrap são alternativas para preparar a base.

### Comandos cotidianos

| Diretório | Comando | Uso |
| --- | --- | --- |
| `backend/` | `docker compose up -d --build` | Inicia os serviços e reconstrói as imagens quando necessário. |
| `backend/` | `docker compose stop` | Para os serviços preservando os volumes. |
| `backend/` | `docker compose up -d` | Retoma a execução com as imagens existentes. |
| `backend/` | `docker compose logs --tail 80 app` | Consulta o diagnóstico da API. |
| `frontend/` | `npm run dev -- --hostname 127.0.0.1` | Inicia o desenvolvimento no próprio computador. Use `Ctrl+C` para encerrar. |
| `frontend/` | `npm run build` e `npm start -- --hostname 127.0.0.1` | Compila e serve o painel no próprio computador. |

## Documentação complementar

- [Backend e PostgreSQL](backend/README.md)
- [Frontend e sessão](frontend/README.md)
- [Arquitetura](docs-public/ARCHITECTURE.md)
- [Regras de negócio](docs-public/BUSINESS_RULES.md)
- [Referência da API REST](docs-public/API_REFERENCE.md)
- [Garantia de qualidade](docs-public/QUALITY_ASSURANCE.md)

## Licenciamento

O Stock Control é um projeto destinado a fins educacionais e de portfólio profissional.

Os manifestos utilizam `UNLICENSED`. Os componentes de terceiros permanecem sujeitos às suas respectivas licenças.
