# Regras de negócio do Stock Control

## Identidade e autenticação

A instalação tem um Master único e protegido contra inativação, exclusão ou alteração de papel. A conta possui UUID interno e ID numérico imutáveis. O painel apresenta o ID com pelo menos seis dígitos. Login, ativação e recuperação usam esse ID. Zeros à esquerda são aceitos.

Uma conta nova fica pendente até seu titular informar o ID e o código de ativação e definir uma senha pessoal. Códigos de ativação e recuperação são de uso único e vencem em 15 minutos. A reemissão invalida o código anterior. Senhas novas exigem pelo menos oito caracteres e até 72 bytes em UTF-8. A troca de senha ou redefinição revoga sessões e requer novo login. A recuperação por código atende administradores e funcionários ativos.

A sessão pessoal vence em sete dias, com prazo absoluto. Um novo login substitui a sessão anterior. Logout e inativação revogam sessões. Cinco falhas para a mesma combinação de fluxo, ID e origem acionam uma restrição temporária de três minutos. Alterar o próprio e-mail exige a senha atual e preserva a sessão (RN-14).

## Gestão de contas

O Master gerencia administradores e funcionários. Administradores gerenciam funcionários dos setores sob sua responsabilidade e precisam de escopo na origem e no destino para uma transferência. Funcionários têm acesso ao próprio perfil. O Master pode corrigir nomes de contas ativas, inclusive a própria (RN-13). Contas admitem homônimos e exigem e-mails únicos. O UUID e o ID numérico permanecem fixos.

A inativação encerra o acesso e revoga sessões e códigos. Uma conta reativada conserva seu ID e sua etapa de ativação. O cadastro da conta é preservado permanentemente para manter as referências de autoria e auditoria.

## Perfis e permissões

| Perfil | Acesso |
| --- | --- |
| Master | Administração da instalação, atribuições setoriais, operações de estoque e indicadores patrimoniais. |
| Administrador | Gestão de funcionários em setores atribuídos, conforme a hierarquia. Operações de catálogo, estoque e Dashboard dependem das concessões individuais. |
| Funcionário | Operações expressamente concedidas dentro do escopo setorial, como consultar, cadastrar ou editar catálogo, movimentar entradas ou saídas e consultar indicadores operacionais. |

Entrada e saída são concessões independentes. Ajuste físico, correção e estorno exigem a autorização correspondente e são reservados ao Master e a administradores autorizados.

O setor tem no máximo um administrador responsável. Um administrador pode responder por vários setores. Com responsável ativo, o funcionário precisa da concessão individual e da permissão equivalente do administrador. Em setor ativo sem responsável, o Master pode conceder operações diretamente aos funcionários (RN-11). Uma nomeação pendente suspende as operações dos funcionários do setor até o administrador concluir o primeiro acesso. Ao efetivar a nomeação, as concessões compatíveis são preservadas, e as incompatíveis são revogadas. A saída ou perda de autoridade do responsável pode retirar concessões delegadas. Concessões revogadas exigem nova concessão explícita (RN-12).

## Setores, categorias e produtos

Setores organizam contas e delegação de autoridade. O catálogo e o estoque são globais. Todos os setores, inclusive Geral, seguem as mesmas regras de manutenção. O cadastro de um funcionário exige escolher explicitamente um setor ativo e elegível para quem cadastra (RN-16). O Master pode corrigir nomes de setores ativos com vínculos, de categorias ativas com produtos e de produtos ativos com histórico, incluindo a categoria de destino ativa (RN-15). A unidade de medida do produto permanece fixa após a primeira movimentação.

Produtos, categorias e setores têm nomes únicos por domínio. No caso de produtos, a unicidade vale para todo o catálogo. A comparação normaliza espaços, ignora diferenças de capitalização e mantém a distinção de acentos e pontuação. Registros inativos continuam reservando seus nomes. A validação prévia de cadastros preserva o rascunho e a confirmação definitiva revalida as condições da gravação.

Produtos usam `kg`, `g`, `l`, `ml` ou `un`. O máximo de estoque deve ser maior ou igual ao mínimo. Os limites são editáveis em produtos ativos. A alteração direta de saldo ou custo pelo cadastro é bloqueada. Perfis abaixo do Master têm restrições adicionais à edição de campos de identificação vinculados ao histórico.

## Ciclo de vida dos cadastros

Cadastros inativos permanecem disponíveis para consulta por perfis autorizados, mas não podem ser editados, inclusive pelo Master. A edição exige a reativação prévia do cadastro e permanece sujeita às respectivas regras de negócio.

| Cadastro | Inativação e reativação | Exclusão definitiva |
| --- | --- | --- |
| Produto | A inativação exige saldo exatamente zero. A reativação exige categoria ativa e conserva histórico e identidade. | Master, produto inativo, saldo zero e ausência de movimentos. |
| Categoria | A inativação exige ausência de produtos ativos vinculados. Pode ser reativada por perfil com a concessão correspondente. | Master, categoria inativa e sem nenhum produto vinculado, inclusive inativo. |
| Setor | O Master inativa setores sem contas vinculadas ou administrador responsável e pode reativá-los. | Master, setor inativo sem contas, responsáveis ou referências setoriais na auditoria. |
| Conta | Perfis autorizados podem inativar e reativar contas sob sua autoridade. A conta Master permanece ativa. | Registro permanente. |

A exclusão definitiva exige confirmação e mantém o evento de auditoria. Produtos inativos permanecem consultáveis no histórico e têm suas operações de estoque bloqueadas.

## Estoque e movimentações

Entradas e saídas normais exigem produto ativo, quantidade positiva e permissão para a direção correspondente. Estoque inicial positivo é uma entrada vinculada ao cadastro e requer a autorização de entrada e o custo de aquisição. Com saldo inicial zero, o custo é dispensado. O saldo pode ser fracionário e permanece não negativo.

- **Ajuste físico.** Representa a diferença apurada na conferência de estoque, como entrada ou saída, com justificativa. Usa a média do saldo disponível como base de custo.
- **Correção.** Registra a alteração da quantidade ou do custo de um movimento normal com justificativa. Somente entradas admitem correção de custo. A quantidade corrigida substitui a quantidade efetiva do original e a valorização é reprocessada a partir de sua data. Um saldo histórico negativo ou falta de base necessária impede o commit.
- **Estorno.** Cria um evento inverso, com justificativa, na data da operação. Um original admite um estorno. Movimentos vinculados de correção devem ser tratados por meio do original. Um movimento com quantidade efetiva diferente da original precisa ter essa diferença desfeita antes do estorno.

Os movimentos originais preservam seus dados. Ajustes físicos, correções e estornos exigem justificativa de 10 a 1.000 caracteres após aparar espaços. O histórico identifica responsável, produto, natureza e vínculos.

## Valorização e indicadores

A entrada normal exige custo de aquisição válido e não negativo. A média após uma aquisição é o valor a custo do estoque anterior mais o valor da aquisição, dividido pelo novo saldo. Quando o saldo anterior é zero, a nova entrada estabelece a média. Saídas usam a média vigente. O estorno de uma saída repõe estoque pelo custo efetivo daquela saída e recalcula a média. O estorno de uma entrada retira pela média vigente na data do estorno.

Os custos de aquisição aceitam até quatro casas decimais em centavos. A média interna usa até 24 casas decimais em centavos. Custo zero é válido. Ao zerar o saldo, a média vigente fica sem valor e o histórico permanece. A interface formata os valores em reais com duas casas, sem usar esse arredondamento para atualizar estoque ou totais. Um valor legado sem base de custo verificável pode tornar o indicador patrimonial indisponível.

A leitura operacional do Dashboard inclui contagens de movimentos, produtos ativos com saldo até 110% do mínimo e produtos ativos sem saídas no período. Patrimônio do estoque, valores consolidados de entradas e saídas, gráfico financeiro e custos protegidos nas consultas são exclusivos do Master. Um operador autorizado pode informar o custo de uma aquisição no formulário correspondente. Essa concessão mantém restritas as consultas patrimoniais e os custos históricos.

## Auditoria

A trilha registra autoria, momento, recurso, operação e campos afetados. Correções cadastrais registram os valores anterior e novo aplicáveis. Movimentos e eventos vinculados preservam os dados originais, e a trilha mantém a referência de cadastros excluídos definitivamente.
