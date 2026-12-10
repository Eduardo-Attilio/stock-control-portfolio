# Referência da API REST

A URL base local é `http://127.0.0.1:3002` e o prefixo é `/api`. As tabelas omitem o prefixo. Envie JSON nas operações com corpo, salvo quando usar `multipart/form-data` para avatar.

## Contrato HTTP

- `GET /api/ping` é público e retorna HTTP 200 com `{"pong":true}`.
- As rotas protegidas recebem `Authorization: Bearer <token>`. A sessão pessoal dá acesso aos recursos autorizados. A sessão restrita atende à conclusão da ativação, consulta do estado próprio e logout.
- As respostas JSON tratadas seguem `{"error":null,"data":...}` em sucesso e `{"error":"mensagem","data":null}` em erro. Avatares são respostas binárias. As rotas de recursos autenticadas usam `Cache-Control: no-store`.
- `:id` e os identificadores de recursos são UUIDs. Em autenticação, `userCode` é texto com dígitos, como `"010000"` em uma instalação demonstrativa limpa.

| HTTP | Uso |
| --- | --- |
| 200 | Consultas, validação prévia, alterações e mudanças de situação. |
| 201 | Criação, lançamento de movimento ou emissão administrativa de código. |
| 400 | Campo inválido, JSON malformado ou regra de negócio como saída sem saldo suficiente. |
| 401 | Credencial ou sessão inválida, vencida ou revogada. |
| 403 | Sessão válida sem a autoridade exigida. |
| 404 | Recurso inexistente ou fora do escopo de visibilidade, conforme a rota. |
| 409 | Conflito de estado, unicidade, histórico ou concorrência. |
| 413 | Corpo geral ou arquivo acima do limite. |
| 429 | Limite de requisições atingido, com `Retry-After` em segundos. |
| 500 | Falha interna com mensagem genérica. |

### Consultas e validação prévia

Usuários, produtos e movimentações são paginados. `offset` começa em 0 e `limit` aceita 1 a 100, com padrão 10. Os filtros são aplicados antes da paginação. `status` aceita `active`, `inactive` e `all`. Usuários, categorias e produtos usam `active` por padrão, e setores usam `all`. Em contas, `active` inclui pendentes de ativação inicial.

Em respostas bem-sucedidas de `GET /users`, `GET /products` e `GET /moves`, o campo numérico `total` informa quantos registros correspondem aos filtros e ao escopo de acesso antes de aplicar `offset` e `limit`. O campo `data` continua sendo o array da página. Uma página após o último registro retorna `data: []` com o total da consulta. Uma consulta sem resultados retorna `total: 0`.

As rotas `POST /users/validate`, `POST /sectors/validate`, `POST /categories/validate` e `POST /products/validate` recebem o mesmo corpo e exigem a mesma autorização efetiva dos respectivos cadastros. Quando aprovadas, retornam `{"error":null,"data":null}` sem gravar, gerar códigos ou consumir IDs. A criação verifica novamente as condições.

Exemplo de consulta com um marcador para o token:

```http
GET /api/products?status=active&offset=0&limit=10 HTTP/1.1
Host: 127.0.0.1:3002
Authorization: Bearer <token-da-sessao>
```

## Autenticação

| Método e rota | Acesso e entrada | Dados e efeito |
| --- | --- | --- |
| `POST /auth/login` | Público. `userCode`, `password`. | Perfil e token pessoal. Substitui as sessões anteriores da conta. |
| `POST /auth/activate` | Público. `userCode`, `code`. | Consome o código e retorna sessão restrita com `mustChangePassword`, `token` e `expiresAt`. |
| `POST /auth/activate/password` | Sessão restrita. `newPassword`. | Conclui a ativação e revoga as sessões. |
| `POST /auth/reset-password` | Público. `userCode`, `code`, `newPassword`. | Redefine a senha de administrador ou funcionário e revoga as sessões. |
| `GET /auth/me` | Sessão pessoal ou restrita. | Perfil próprio e concessões efetivas. Para sessão restrita, somente `id` e `mustChangePassword`. |
| `PATCH /auth/me` | Sessão pessoal. `email`, `currentPassword` quando o e-mail muda, `name` para o Master ou campos de avatar. | Atualiza o perfil e preserva a sessão. |
| `POST /auth/change-password` | Sessão pessoal. `currentPassword`, `newPassword`. | Atualiza a senha e revoga as sessões. |
| `POST /auth/logout` | Sessão pessoal ou restrita. | Revoga a sessão apresentada e retorna `data.message`. |

O perfil contém `id`, `code` numérico, `name`, `email`, `avatar`, `role`, `sectorId`, `deletedAt`, `mustChangePassword` e `isAdmin`. A consulta pessoal também retorna `sectorIds` e `permissions`. Códigos são hexadecimais de uso único, com validade de 15 minutos. Senhas novas precisam de pelo menos oito caracteres e até 72 bytes em UTF-8. A sessão pessoal tem prazo absoluto de sete dias. A limitação de autenticação restringe temporariamente novas tentativas por três minutos após cinco falhas para a mesma combinação de fluxo, ID e origem.

## Usuários

O Master gerencia administradores e funcionários. Administradores consultam e gerenciam funcionários dos setores atribuídos. A edição do próprio cadastro também está disponível em `/auth/me`.

| Método e rota | Parâmetros, acesso e operação |
| --- | --- |
| `GET /users` | Lista contas dentro do escopo. Filtros opcionais `name`, `role` (`master`, `admin`, `user`), `sectorId`, `status`, `offset` e `limit`. |
| `GET /users/:id` | Consulta uma conta autorizada. |
| `POST /users` | `name`, `email`, `role` opcional (`user` por padrão) e `permissions` opcionais. Exige `sectorId` de um setor ativo e autorizado para funcionário ou `sectorIds` para administrador. Cria conta pendente e entrega o código de ativação ao gestor. |
| `POST /users/validate` | Valida os campos, o escopo e as concessões de criação. |
| `PUT /users/:id` | Campos opcionais `name`, `email`, `removeAvatar`, `avatar` e `access`. Somente o Master corrige o nome de conta ativa. A alteração administrativa de e-mail aplica-se a subordinados autorizados. Em multipart, envie `access` como JSON textual. |
| `DELETE /users/:id` | Inativa e revoga sessões e códigos. |
| `POST /users/:id/reactivate` | Reativa e conserva a etapa de ativação. |
| `PUT /users/:id/role` | Master. `role` (`admin` ou `user`) e setor ou setores exigidos para a mudança. Revoga sessões quando há mudança de papel. |
| `PUT /users/:id/sector` | Transfere funcionário para `sectorId`. O administrador precisa de escopo na origem e no destino. |
| `PUT /users/:id/sectors` | Master. Substitui os `sectorIds` atribuídos ao administrador. |
| `PUT /users/:id/permissions` | Substitui `permissions` dentro da autoridade vigente. |
| `POST /users/:id/reset-code` | Emite código de ativação ou recuperação conforme a situação. Retorna o código, o vencimento e o ID numérico. |

`access` aceita `role`, `sectorId`, `sectorIds` e `permissions`. Uma concessão é um par `{ resource, operation }`, com até 16 pares por lista. `dashboard` aceita `read`. `categories` e `products` aceitam `read`, `create`, `update` e `deactivate`. `moves` aceita `read`, `create_in`, `create_out`, `adjust`, `correct` e `reverse`, com as três últimas reservadas ao nível administrativo. O e-mail duplicado gera conflito sem identificar a outra conta.

## Setores

| Método e rota | Parâmetros, acesso e operação |
| --- | --- |
| `GET /sectors` | Master ou administrador. Lista setores da instalação ou atribuídos, respectivamente. Aceita `status` e informa `employeePermissions` e `directManagement`. |
| `POST /sectors` | Master. Cria com `name`. |
| `POST /sectors/validate` | Master. Verifica `name` e disponibilidade. |
| `PUT /sectors/:id` | Master. Corrige `name` de setor ativo. |
| `PUT /sectors/:id/administrator` | Master. Transfere a responsabilidade com `fromAdminId` e `toAdminId`. |
| `DELETE /sectors/:id` | Master. Inativa setor elegível e retorna o registro atualizado. |
| `POST /sectors/:id/reactivate` | Master. Reativa o setor e retorna o registro atualizado. |
| `DELETE /sectors/:id/permanent` | Master. Exige `{"confirm":true}` e setor inativo sem contas, atribuições ou referências históricas. |

Todos os setores seguem as mesmas regras de manutenção. Nomes equivalentes ocupados ou mudanças de estado incompatíveis podem gerar 409.

## Categorias

| Método e rota | Parâmetros, acesso e operação |
| --- | --- |
| `GET /categories` | `categories:read`. Aceita `status` e `includeProductCount=true` para contar produtos ativos, com permissão adicional `products:read`. |
| `GET /categories/:id` | `categories:read`. Consulta a categoria. |
| `POST /categories` | `categories:create`. Cria com `name`. |
| `POST /categories/validate` | `categories:create`. Verifica `name` e disponibilidade. |
| `PUT /categories/:id` | `categories:update`. Altera `name` de categoria ativa conforme a proteção dos vínculos. |
| `DELETE /categories/:id` | `categories:deactivate`. Inativa se não houver produtos ativos vinculados. |
| `POST /categories/:id/reactivate` | `categories:deactivate`. Reativa a categoria. |
| `DELETE /categories/:id/permanent` | Master. Exige `{"confirm":true}` e categoria inativa sem produtos vinculados. |

## Produtos

| Método e rota | Parâmetros, acesso e operação |
| --- | --- |
| `GET /products` | `products:read`. Filtros `name`, `categoryId`, `status`, `offset` e `limit`. |
| `GET /products/:id` | `products:read`. Consulta produto e os campos autorizados. |
| `GET /products/name-options` | `products:read`. `name` de 2 a 255 caracteres após normalização. Aceita `categoryId` e `status` opcionais. Retorna até 20 sugestões com `id`, `name` e `unitType`. |
| `GET /products/category-options` | Permissão de produto indicada por `operation` (`read`, `create`, `update`). Aceita `status` para `read`. Criação e edição selecionam categorias ativas. |
| `POST /products` | `products:create`. Exige `name`, `categoryId`, `unitType` (`kg`, `g`, `l`, `ml`, `un`). `quantity`, `minimumQuantity` e `maximumQuantity` têm padrão zero. Saldo inicial positivo exige `moves:create_in` e `unitPrice`. |
| `POST /products/validate` | Verifica os campos e permissões do cadastro, inclusive entrada inicial, custo e categoria ativa. |
| `PUT /products/:id` | `products:update`. Ao menos um campo entre `name`, `categoryId`, `unitType`, `minimumQuantity` e `maximumQuantity`. Aplicam-se os limites de edição do histórico. |
| `DELETE /products/:id` | `products:deactivate`. Exige saldo exatamente zero. |
| `POST /products/:id/reactivate` | `products:deactivate`. Exige categoria ativa. |
| `DELETE /products/:id/permanent` | Master. Exige `{"confirm":true}` e produto inativo sem saldo ou movimentações. |

A busca considera trechos literais, normaliza espaços e desconsidera capitalização. Nomes equivalentes ocupados retornam 409, inclusive entre categorias diferentes. A edição direta de `quantity` ou `unitPrice` gera 400. Com estoque inicial zero, o custo enviado isoladamente é descartado. O Master recebe os custos autorizados e o indicador de histórico valorizado `hasCostHistory`. O custo médio vigente pode ser nulo. A resposta operacional para os demais perfis omite os campos de custo protegidos.

## Movimentações

| Método e rota | Parâmetros, acesso e operação |
| --- | --- |
| `GET /moves` | `moves:read`. Aceita `id`, `productId`, `originalMoveId`, `type` (`in`, `out`), `nature` (`normal`, `adjustment`, `reversal`), `startDate`, `endDate`, `offset` e `limit`. Correções são ajustes vinculados. |
| `GET /moves/product-options` | `moves:create_in`, `moves:create_out` ou `moves:adjust`. Busca produtos ativos por `name` a partir de dois caracteres. |
| `POST /moves` | `productId`, `type`, `quantity` positiva e `requestId` opcional. Use `moves:create_in` e `unitPrice` para entrada, ou `moves:create_out` para saída. |
| `POST /moves/adjustments` | `moves:adjust`. `productId`, `type`, `quantity` positiva, `justification` e `requestId` opcional. |
| `POST /moves/corrections` | `moves:correct`. `originalMoveId`, `expectedCorrectionCount`, `justification` e ao menos um campo entre `correctedQuantity` e `correctedUnitPrice`. Somente entradas normais aceitam correção de custo. |
| `POST /moves/reversals` | `moves:reverse`. `originalMoveId` e `justification`. Cria a operação inversa, sujeita aos vínculos e ao saldo disponível. |

Prefira texto decimal com ponto, como `"2.75"` para quantidade ou `"1250.5"` para custo em centavos. Aquisição aceita até quatro casas decimais em centavos e máximo de 2.147.483.647 centavos. Justificativas têm de 10 a 1.000 caracteres após aparar espaços. `requestId` é um UUID v4 e permite repetir um envio idêntico sem duplicá-lo. Conflitos de correção incluem alteração da contagem esperada e risco de saldo histórico negativo. Movimentos em produto inativo retornam 404.

A leitura informa o estado do movimento e seus vínculos, incluindo `userName`, `userCode`, `adjustmentKind`, `effectiveQuantity`, `correctionCount`, `isReversed`, `canCorrect` e `canReverse`. O Master também acessa `unitPrice`, `effectiveUnitPrice` e `correctedUnitPrice`.

## Dashboard

| Método e rota | Dados e autorização |
| --- | --- |
| `GET /dashboard/inventory-value` | Master. `totalValue` em centavos, com o valor a custo do estoque atual. |
| `GET /dashboard/moves-summary` | `dashboard:read`. Contagens em `in` e `out`, com campo `value` em centavos para o Master. |
| `GET /dashboard/moves-graph` | Master. `date` e `totalValue` das saídas por dia. |
| `GET /dashboard/low-stock` | `dashboard:read`. Produtos ativos com saldo até 110% do mínimo. |
| `GET /dashboard/stagnant-products` | `dashboard:read`. Produtos ativos sem saídas no período. |

Movimentações, resumo, gráfico e produtos sem saídas aceitam `startDate` e `endDate` de forma independente. Os limites são inclusivos em datas civis `YYYY-MM-DD` de `America/Sao_Paulo`. Datas inválidas ou invertidas retornam 400. Os totais usam as projeções efetivas das movimentações e podem retornar `null` se houver custo legado indisponível.

## Avatares

`GET /auth/avatars/:id` exige sessão pessoal. Autoriza a leitura pelo titular ou por gestor no escopo da conta informada e responde com bytes JPEG ou PNG e `Cache-Control: private, no-store`. O painel usa a rota `/avatars/:id` na própria origem Next.js para intermediar a leitura.

Envie uma imagem JPEG, PNG ou WebP de até 5 MiB no campo multipart `avatar` de `PATCH /auth/me` ou `PUT /users/:id`, conforme o escopo. Para remover a foto, use `removeAvatar: true` em JSON ou `removeAvatar=true` em multipart. Upload e remoção são alternativas no mesmo envio.

[Arquitetura](ARCHITECTURE.md) · [Regras de negócio](BUSINESS_RULES.md) · [Configuração da API](../backend/README.md)
