# Painel web do Stock Control

O painel Next.js oferece catálogo, movimentações, indicadores e gestão de contas. A interface adapta menus, formulários e ações às permissões efetivas do titular. Consulte o [guia principal](../README.md) para iniciar a API e preparar uma conta.

## Configuração inicial

Na primeira instalação, em `frontend/`, copie `.env.example` para `.env.local` se o destino ainda não existir. Preencha os valores locais e execute `npm ci`.

A validação de 09/12/2026 usou Node.js 26.15.0 LTS e npm 12.2.3 no Windows. Consulte os [requisitos do projeto](../README.md#requisitos) e o [resultado da validação](../docs-public/QUALITY_ASSURANCE.md#revalidação-de-09122026).

```dotenv
API_BASE_URL=http://127.0.0.1:3002
AUTH_PROXY_KEY=<mesma-chave-privada-do-backend>
# SESSION_COOKIE_SECURE=false
# LAN_DEV_HOST=<IPv4-do-host>
```

- `API_BASE_URL` é lida em execução pelo servidor Next.js. Use uma URL HTTP ou HTTPS sem o sufixo `/api`, credenciais, consulta ou fragmento. Um build pode ser servido com outro endereço da API sem recompilar.
- `AUTH_PROXY_KEY` tem 64 caracteres hexadecimais e deve coincidir com a chave do backend. O servidor Next.js assina os metadados de origem usados pela API no controle de tentativas de autenticação.
- `SESSION_COOKIE_SECURE` é opcional e aceita exatamente `true` ou `false`. Em desenvolvimento o padrão é `false`. No modo compilado é `true`.
- `LAN_DEV_HOST` é opcional e só se aplica ao desenvolvimento. Informe um IPv4 sem protocolo ou porta para autorizar a origem dos recursos de desenvolvimento.

Reinicie o servidor após alterar seu ambiente. A porta e a interface de escuta são argumentos da linha de comando. O servidor escuta por padrão em `0.0.0.0:3003`. Para restringir ao computador, use `npm run dev -- --hostname 127.0.0.1` ou o mesmo argumento com `npm start`. Se mudar a porta com `-- --port 3303`, ajuste `CORS_ORIGIN` no backend para a origem utilizada.

## Desenvolvimento e execução compilada

| Comando | Uso |
| --- | --- |
| `npm run dev` | Inicia o painel de desenvolvimento. |
| `npx tsc --noEmit --incremental false` | Verifica os tipos TypeScript sem emitir JavaScript. |
| `npm run lint` | Executa o ESLint. |
| `npm run build` | Compila e gera o build em `.next/`. |
| `npm start` | Serve o build local. |
| `npm run test:production` | Compila e testa o modo de produção com API simulada e portas efêmeras. |

Abra `http://localhost:3003/login`. Para verificar o build local, encerre o servidor de desenvolvimento, execute `npm run build` e depois `npm start`. Configure `SESSION_COOKIE_SECURE=false` somente para a verificação por HTTP local. Uma eventual implantação HTTPS deve manter o atributo `Secure` ativo.

## Sessão e integração com a API

O login usa ID numérico e senha. O Next.js armazena o token no cookie de sessão `session_token`, com `HttpOnly`, `SameSite=Lax` e caminho `/`. O prazo absoluto da sessão pessoal é de sete dias. A sessão restrita de primeiro acesso vence junto ao código, em até 15 minutos. O painel verifica o perfil no servidor e redireciona uma sessão restrita à definição de senha.

O logout solicita primeiro a revogação na API e limpa o cookie após sucesso ou confirmação de sessão inválida. Uma falha de infraestrutura durante a revogação mantém a sessão disponível para nova tentativa. Ao restaurar páginas protegidas pelo histórico, o painel revalida a sessão. A troca ou redefinição de senha exige novo login. O titular pode alterar seu e-mail com a confirmação da senha atual e conservar a sessão (RN-14).

As Server Actions encaminham operações à API e apresentam mensagens em português para validações e regras de negócio. Uma sessão inválida conduz ao login. O painel aplica o bloqueio quando a operação é proibida. Falhas de infraestrutura recebem mensagem genérica na interface e diagnóstico técnico no servidor. Se a verificação da sessão falhar ao enviar um formulário, a ação mantém os dados disponíveis e interrompe o envio.

As fotos são solicitadas em `/avatars/:id` na própria origem do Next.js. O servidor consulta a API com a sessão do titular e entrega os bytes sem cache compartilhado.

## Fluxos e responsividade

A interface exibe o ID das contas para consulta e mantém o UUID como identificador interno. A edição apresenta os campos protegidos e habilita as correções permitidas ao Master (RN-13 e RN-15). O próprio perfil usa uma única ação de salvamento para alterações de e-mail e avatar. A confirmação prévia de cadastros preserva o rascunho quando a API rejeita a operação.

A busca de produtos oferece sugestões após dois caracteres e mantém a paginação ao aplicar filtros. Os campos de quantidade aceitam vírgula ou ponto e enviam texto decimal à API. Se a permissão de entrada for revogada durante o cadastro de um produto com saldo inicial, o formulário zera o estoque inicial e preserva os outros dados. Consulte as [regras de negócio](../docs-public/BUSINESS_RULES.md).

Os formulários e o menu se adaptam a telas pequenas. A busca pode ser operada por teclado, mouse ou toque. A navegação agrupa os atalhos conforme as permissões e pode ser recolhida em uma faixa de ícones no desktop. O menu de tema conserva as opções Claro, Escuro e Sistema.

O Dashboard Master apresenta o valor diário das saídas em um gráfico de área, com o painel de atenção ao estoque ao lado em telas largas e a tabela de produtos estagnados abaixo do gráfico. Os perfis administrativo e operacional consultam contagens de movimentações e painéis de estoque conforme suas permissões.

## Acesso em rede local

Para uma conferência a partir de outro dispositivo, mantenha `API_BASE_URL=http://127.0.0.1:3002`, com a API e o PostgreSQL em loopback. Configure `LAN_DEV_HOST` com o IPv4 do computador em desenvolvimento e use `npm run dev -- --hostname 0.0.0.0`. Para o build local, use `npm start -- --hostname 0.0.0.0` e o ajuste de cookie para HTTP. Acesse o IP do computador na porta 3003 e autentique-se nesse endereço. O cookie de `localhost` pertence a outro host.

Se precisar liberar a porta do painel no firewall, restrinja a liberação à rede privada confiável. HTTP na LAN não criptografa o tráfego. Use exclusivamente credenciais e dados sintéticos. A configuração do ambiente local não implica homologação para acesso público.

## Testes do painel compilado

Pare o servidor local antes de executar `npm run test:production`. Use um Node.js compatível com leitura nativa dos arquivos TypeScript importados pelo runner. A rodada de referência usou Node.js 24.15.0. A suíte usa Next.js compilado e uma API HTTP simulada em memória, sem PostgreSQL. Ela verifica configuração em execução, cookies, redirecionamentos, erros e fluxos operacionais. Os testes de API real e PostgreSQL estão no [guia do backend](../backend/README.md#testes-automatizados).

Para incluir os cenários em navegador, defina `STOCK_TEST_CHROME` com o caminho do executável Chrome ou Chromium antes de rodar a suíte. Ela usa um perfil temporário e cobre pesquisa, filtros, confirmações e renderização em diferentes larguras e temas. O comando gera um build que pode substituir o build local anterior. [Resultados consolidados](../docs-public/QUALITY_ASSURANCE.md).
