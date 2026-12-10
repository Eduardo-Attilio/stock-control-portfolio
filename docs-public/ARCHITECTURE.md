# Arquitetura do Stock Control

O Stock Control reúne um painel Next.js, uma API REST Express e um banco PostgreSQL. A execução local usa o Next.js no host e o Docker Compose para a API, o banco e os serviços auxiliares de inicialização. O Express concentra as regras de domínio e o PostgreSQL aplica as restrições de persistência.

A API usa uma imagem oficial do Node.js como base. O serviço de banco parte da imagem oficial PostgreSQL 17.12 em Alpine 3.24, fixada por digest. Os Dockerfiles aplicam correções pontuais aos pacotes do Alpine durante a construção das imagens.

```mermaid
flowchart LR
    B[Navegador] -->|Páginas e formulários HTTP| N[Servidor Next.js]
    N -->|REST JSON ou multipart com Bearer| E[API Express]
    E -->|Drizzle ORM e postgres.js| P[(PostgreSQL)]
    E -->|Leitura e gravação autorizadas| V[(Volume de avatares)]
```

## Organização do código

| Caminho | Responsabilidade |
| --- | --- |
| [`frontend/app/`](../frontend/app/) e [`frontend/components/`](../frontend/components/) | Páginas, roteamento, formulários e componentes de interface. |
| [`frontend/actions/`](../frontend/actions/), [`frontend/services/`](../frontend/services/) e [`frontend/lib/`](../frontend/lib/) | Server Actions, chamadas à API, sessão e utilitários do painel. |
| [`backend/src/routes/`](../backend/src/routes/), [`controllers/`](../backend/src/controllers/), [`middlewares/`](../backend/src/middlewares/) e [`validators/`](../backend/src/validators/) | Roteamento, autenticação, validação, limites de requisição e contrato HTTP. |
| [`backend/src/services/`](../backend/src/services/) | Regras de negócio, autorização, transações e acesso aos dados. |
| [`backend/src/db/schema/`](../backend/src/db/schema/) e [`backend/drizzle/`](../backend/drizzle/) | Modelagem relacional, índices, restrições, funções SQL e migrações. |
| [`backend/tools/`](../backend/tools/) | Provisionamento do banco e concessões do papel de execução. |

## Fluxo de requisições

1. O navegador carrega a página ou envia um formulário ao Next.js. O servidor consulta a sessão e chama a API a partir da `API_BASE_URL` de execução.
2. O Next.js encaminha o token da sessão em `Authorization: Bearer`. Nos fluxos de credenciais, a origem observada no socket do cliente é enviada com uma assinatura baseada na chave compartilhada.
3. O Express autentica a sessão, valida os dados e aplica a autorização ao recurso. As operações sensíveis reavaliam a identidade e a permissão na transação.
4. O serviço consulta ou grava os dados pelo Drizzle e devolve os campos autorizados. O Next.js renderiza o resultado ou apresenta a mensagem correspondente.

A foto de perfil segue a mesma origem do painel. A rota Next.js encaminha a consulta de imagem ao Express com a sessão do titular. O arquivo fica no volume de avatares e a API confere o escopo do leitor antes de entregá-lo.

## Persistência e relacionamentos

O diagrama reúne os relacionamentos operacionais principais. Os schemas também mantêm referências de autoria e atualização dos cadastros.

```mermaid
erDiagram
    SECTORS o|--o{ USERS : lota
    USERS ||--o{ ADMIN_SECTORS : administra
    SECTORS ||--o| ADMIN_SECTORS : possui
    USERS ||--o{ USER_PERMISSIONS : recebe
    USERS ||--o{ USER_SESSIONS : inicia
    USERS ||--o{ PASSWORD_RESET_CODES : recebe
    USERS ||--o{ AUDIT_EVENTS : executa
    SECTORS o|--o{ AUDIT_EVENTS : contextualiza
    CATEGORIES ||--o{ PRODUCTS : classifica
    PRODUCTS ||--o{ MOVES : recebe
    USERS ||--o{ MOVES : registra
    MOVES o|--o{ MOVES : referencia
    MOVES ||--o| MOVE_VALUATIONS : valoriza
```

O UUID mantém os vínculos entre registros. O código numérico das contas serve à identificação e à autenticação. As atribuições de `admin_sectors` restringem cada setor a um responsável. Funcionários exigem um vínculo setorial explícito no cadastro. `user_permissions` guarda concessões individuais e distingue as feitas diretamente pelo Master. Produtos e estoque formam um catálogo global.

As restrições relacionais garantem chaves válidas, unicidade, quantidades e vínculos entre movimentos do mesmo produto. Índices únicos de nomes incluem registros inativos e tratam nomes equivalentes por capitalização e espaços. Uma restrição parcial limita o cadastro ao Master da instalação. Gatilhos protegem movimentos e identificadores imutáveis.

## Autenticação e autorização

O banco guarda hashes de senha com bcrypt e resumos de tokens e códigos. Sessões possuem vencimento e marca de revogação. O Next.js usa cookie `HttpOnly`, `SameSite=Lax` e `Secure` conforme o ambiente. Uma sessão restrita separa a etapa de ativação do acesso ao painel.

A API aplica a hierarquia e as concessões efetivas no acesso a dados e nas gravações. O escopo setorial limita a gestão de contas. A autorização operacional distingue cada ação e mantém os indicadores patrimoniais reservados ao Master. Os limites de tentativas de autenticação usam conta e origem, com controles complementares de volume de requisições. Consulte as [regras de negócio](BUSINESS_RULES.md).

## Papéis do banco e isolamento

O administrador do PostgreSQL provisiona os papéis. `stock_migrator` é proprietário dos objetos e aplica migrações. `stock_runtime` recebe os privilégios de execução limitados aos objetos, comandos e colunas necessários. O Compose publica as portas da API e do banco em loopback. O serviço de preparação de avatares ajusta o volume, e a API executa com usuário sem privilégios de root.

## Transações, concorrência e auditoria

As operações de estoque bloqueiam a linha do produto para serializar lançamentos e mudanças de situação concorrentes. Uma saída só é gravada após validar a disponibilidade. A correção, o recálculo de projeções, o saldo e a auditoria são confirmados na mesma transação. Uma rejeição deixa o estado anterior íntegro.

Operações que alteram a hierarquia usam bloqueio consultivo de escrita. Consultas e gravações autorizadas tomam o bloqueio compartilhado correspondente e conferem a sessão e as contas relacionadas. A ordenação dos bloqueios reduz disputas entre atualizações de permissão e operações do usuário. Os índices do banco resolvem disputas de unicidade mesmo após uma validação prévia aprovada.

A tabela `audit_events` registra ator, instante, operação, recurso, referência e campos afetados. Correções cadastrais autorizadas registram os valores anterior e novo dos campos previstos. A autorização SQL protege a trilha e mantém credenciais fora dos eventos.

## Estoque e valorização

`moves` conserva os fatos originais e os eventos vinculados. `move_valuations` guarda a quantidade e o custo efetivos de cada movimentação valorizada, e `products` guarda saldo e média vigentes. A entrada recalcula a média pelo custo de aquisição ponderado com o saldo anterior. Saídas usam a média vigente. A correção reprocessa cronologicamente os movimentos do produto e atualiza suas projeções. Os cálculos usam `numeric` no PostgreSQL, e a interface formata os valores em reais.

## Limites

A separação entre navegador, Next.js, API e banco centraliza regras sensíveis no backend e mantém as credenciais de infraestrutura nos servidores. O ambiente foi validado para execução local com dados sintéticos. Topologia pública, TLS, operação de múltiplas instâncias, monitoramento, recuperação e capacidade exigem avaliação de implantação própria. [Garantia de qualidade](QUALITY_ASSURANCE.md).
