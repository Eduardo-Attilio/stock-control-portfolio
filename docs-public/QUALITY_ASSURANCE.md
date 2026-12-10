# Garantia de qualidade

## Estratégia de validação

| Verificação | Ambiente e objetivo |
| --- | --- |
| Unitários do backend | O runner `node:test` verifica validadores, regras de autorização, limites de requisição, sanitização de erros e guardas do ambiente de teste sem acessar PostgreSQL. |
| Integração do backend | Rotas Express reais, Drizzle e PostgreSQL com dados sintéticos. Cada suíte prepara seu banco vazio, aplica as migrações e executa a API em porta efêmera. |
| Testes do frontend em modo de produção | Next.js compilado com API HTTP simulada em memória. Verifica configuração em execução, sessão, navegação, tratamento de falhas e formulários. |
| Testes em navegador | Chrome ou Chromium automatizado com viewport, temas, navegação e fluxos de interação. A suíte do painel conserva a API simulada. |
| Conferências funcionais manuais | Validação da aplicação local, dos perfis, da instalação limpa e da carga demonstrativa. |
| Tipos, lint, builds e migrações | TypeScript nos dois projetos, ESLint no frontend, compilação dos dois projetos e integridade dos metadados de migração. |

As suítes de integração exigem instância PostgreSQL dedicada, porta explícita em loopback, um banco vazio por suíte e marcador próprio. As validações conferem o destino e bloqueiam concorrência sobre o mesmo banco de teste. Os testes usam fixtures sintéticas. O setup e os comandos completos estão no [guia do backend](../backend/README.md#testes-automatizados).

A rodada de referência usou Node.js 24.15.0 e npm 11.12.1 no host, PostgreSQL 17.12 no Compose isolado e Chromium para o painel. O script de teste do frontend importa TypeScript diretamente e exige suporte nativo à remoção de tipos, habilitado por padrão a partir de Node.js 22.18.0 no ramo 22. Para o cenário em navegador, aponte `STOCK_TEST_CHROME` para o executável. [Suporte a TypeScript no Node.js](https://nodejs.org/api/typescript.html#type-stripping) · [Guia do frontend](../frontend/README.md#testes-do-painel-compilado).

## Resultados de 08/12/2026

| Verificação | Resultado |
| --- | --- |
| Testes unitários do backend | 33 aprovados |
| Testes de integração do backend | 29 aprovados |
| Total do backend | 62 aprovados |
| Testes do frontend | 21 aprovados |
| Total de testes automatizados | 83 aprovados |
| Conferências funcionais manuais acumuladas | 139 aprovadas |

A execução automatizada final terminou sem reprovações ou testes ignorados. As verificações de tipos, lint, builds e integridade das migrações foram aprovadas.

| Cobertura V8 do backend | Percentual |
| --- | --- |
| Linhas | 96,78% |
| Ramificações | 92,59% |
| Funções | 92,46% |

Os percentuais correspondem aos módulos carregados e exercitados na execução dos mesmos 62 testes do backend. Scripts operacionais como seed e inicialização do servidor ficam fora dessa medição. A cobertura mede código exercitado pelas suítes.

## Revalidação de 09/12/2026

No Windows, a instalação pelos lockfiles, a checagem TypeScript, o lint do frontend e os dois builds passaram com Node.js 26.15.0 LTS e npm 12.2.3. O backend aprovou 33 unitários e 29 testes de integração. O painel compilado aprovou 21 testes com API simulada, incluindo os cenários em Chrome.

A cobertura V8 do backend registrou 96,78% de linhas, 92,59% de ramificações e 92,46% de funções. O Compose isolado, com Node.js 26.14.0 em Alpine 3.24 e PostgreSQL 17.12, aplicou as 12 migrações e serviu a API. A reconstrução com as correções de pacotes Alpine preservou o volume, a conta sintética e as migrações. O login no painel compilado e o acesso ao dashboard confirmaram a comunicação com a API e o banco. Sharp 0.35.6 e bcrypt 6.0.0 passaram em testes de execução no Windows e no contêiner da API. Naquela rodada, a execução em Alpine com Node.js 26.15.0 aguardava a publicação da tag oficial.

## Painel compilado em 09/12/2026

Na validação posterior da interface, o build, a checagem TypeScript e os 22 testes do frontend passaram com API simulada e Chromium. Os cenários abrangeram contadores e paginação de produtos, painéis do Dashboard e a grade de setores em diferentes larguras.

## Runtime Docker após a ATUAL-02

Em 09/12/2026, o Compose isolado executou a API com Node.js 26.15.0, npm 12.2.3 e PostgreSQL 17.12. Foram conferidos os hashes e os registros das 13 migrações, a separação dos papéis SQL, a execução da API como usuário `node`, o processamento de imagem com Sharp, a comparação de senha com bcrypt, o ping, o login e a leitura autenticada. Passaram 33 testes unitários e 30 de integração, com uma rodada adicional da suíte de operações para observar os bloqueios entre sessões do PostgreSQL.

A comparação local dos 19 pacotes Alpine de cada imagem atualizada com os registros públicos de correções não encontrou versões abaixo das correções registradas. Os resultados de auditoria npm do build indicaram zero avisos nas árvores instaladas. [Base oficial de segurança do Alpine 3.24](https://secdb.alpinelinux.org/v3.24/).

## Cenários validados

- **Autenticação e sessões.** Login por ID, primeiro acesso, recuperação, limitação de tentativas, vencimento, revogação e alteração de e-mail com sessão preservada.
- **Hierarquia e permissões.** Gestão de setores, concessões diretas, transição para responsável ativo, revogação e acesso conforme o perfil.
- **Integridade cadastral.** Unicidade, validação prévia, edição autorizada, histórico protegido, inativação, reativação e exclusão condicionada.
- **Estoque e concorrência.** Entradas, saídas concorrentes, preservação de saldo, rollback e disputa entre entrada e inativação.
- **Financeiro.** Custo médio, precisão decimal, totais e restrição dos indicadores patrimoniais.
- **Correções, estornos e auditoria.** Recálculo retroativo, integridade dos movimentos originais, registros vinculados e autoria.
- **Responsividade.** Login em diferentes larguras, temas, sugestões de busca, navegação por teclado, mouse e toque.
- **Instalação e demonstração.** Banco migrado, carga inicial, login e disponibilidade de catálogo, perfis, movimentações e indicadores.

## Segurança e alcance

A validação local inclui hash de senhas, validade e revogação de sessões, códigos temporários de uso único, limites de autenticação, autorização no backend e privilégios mínimos no PostgreSQL. Também cobre isolamento de serviços, avatares protegidos, validação de entradas, cabeçalhos de segurança, tratamento de erros, integridade transacional e proteção da trilha de auditoria.

A revisão de segurança usou OWASP Top 10, ASVS e OWASP API Security como referências técnicas de análise. Os resultados descrevem o escopo local e a configuração demonstrativa. Uma implantação pública exige avaliação complementar do ambiente, transporte seguro, desempenho e disponibilidade. [OWASP Top 10](https://owasp.org/projects/top-ten) · [OWASP ASVS](https://owasp.org/projects/asvs) · [OWASP API Security](https://owasp.org/projects/api-security-project).
