# BBR Pay

Marketplace de produtos digitais da **BBR INDÚSTRIA**, desenvolvido para Moçambique e mercado internacional.

## Estado atual

A aplicação está em desenvolvimento ativo. O catálogo público, autenticação, candidatura de vendedores, submissão e moderação de produtos, suporte e áreas administrativas usam dados reais do Supabase. O catálogo inclui pesquisa, filtros, ordenação por data/preço/nome e detalhes de produto. O painel do vendedor lista os seus produtos, estados de revisão e observações. As compras e os pagamentos permanecem desativados até concluir a integração do gateway. O registo usa apenas número e palavra-passe; não há campo de email nem etapa de código SMS na interface.

- Frontend responsivo em português.
- Supabase Auth para registo e login com número de celular e palavra-passe (sem código SMS, desde que a confirmação de telefone esteja desativada no Auth).
- Perfis com papéis buyer, seller, admin e support.
- Dashboard administrativo protegido por Row Level Security.
- Moderação administrativa de produtos: aprovar, rejeitar ou pedir revisão com motivo.
- Registo de auditoria das decisões de moderação e aprovação de vendedores.
- Candidaturas de vendedores; aprovação promove o perfil para seller.
- Pedidos de suporte.
- Upload privado de ficheiros digitais (limite atual do bucket: 50 MB).
- Registo automático de entregas quando uma encomenda muda para paid.
- Caminhos internos dos ficheiros não são selecionáveis pelo catálogo público.
- Downloads por URL assinada de curta duração, apenas após validação de uma encomenda paga e da identidade do comprador; cada pedido de download incrementa o contador.
- A política de Storage verifica o estado pago no servidor da base de dados.
- Registo de auditoria para decisões de moderação e aprovação de vendedores.
- Painel de suporte separado das funções administrativas; a equipa de suporte só vê e atualiza pedidos de suporte.

## Desenvolvimento local

Requer Node.js 18 ou superior.

```bash
npm install
npm start
```

Abrir http://localhost:3000.

## Supabase

Projeto: `bbr-pay`  
Project ref: `impdwucwldezwicvxcwb`  
Região: `eu-west-1`

As migrações SQL foram aplicadas diretamente ao projeto Supabase. A chave publishable usada no frontend é pública e está sujeita às políticas RLS. Nunca colocar uma chave secret/service-role no frontend ou no Git.

### Primeiro administrador

1. O proprietário da plataforma cria a conta de administração usando um número de telefone controlado por si.
2. No Supabase, o proprietário identifica o UUID exato dessa conta em Authentication → Users.
3. O proprietário atribui o papel `admin` à conta no SQL Editor, substituindo o UUID pelo valor verificado:

```sql
update public.profiles
set role = 'admin', updated_at = now()
where id = 'UUID_DA_CONTA_VERIFICADA';
```

Nunca atribuir o papel `admin` com base apenas num número de telefone fornecido por terceiros. O registo público cria sempre compradores; vendedores e administradores dependem de aprovação.

Não existe registo público de administradores nem possibilidade de um utilizador promover a própria conta.

## Pagamentos e entrega

A rota `POST /api/webhooks/pagar` permanece desativada (503). Nenhuma encomenda pode ser criada ou marcada como paga pela interface enquanto o gateway não estiver integrado. Não se marca uma encomenda como paga até a integração com Pagar.co.mz usar a documentação oficial, validação criptográfica do evento, idempotência e atualização transacional no servidor.

Quando uma encomenda é validada e passa para `paid`, o trigger da base de dados cria os registos de entrega. Os ficheiros ficam num bucket privado e o comprador só pode descarregar um ficheiro associado a uma das suas encomendas pagas.

**Não ativar pagamentos reais antes de concluir e testar a verificação oficial do webhook.**

## Deploy

O serviço Render `bbr-pay` serve frontend e backend na mesma origem. O plano gratuito pode suspender o serviço por inatividade e não deve ser considerado infraestrutura de pagamento de produção com SLA.

## BBR Pay Universal MCP — núcleo de desenvolvimento

O endpoint remoto é `POST /mcp`. O MCP disponibiliza ferramentas de consulta e de desenvolvimento ligadas ao repositório GitHub configurado.

### Ferramentas disponíveis nesta versão

- Estado e informações do projeto; pesquisa do catálogo público.
- Listar e criar branches de trabalho.
- Listar pastas, ler, criar, atualizar e remover ficheiros.
- Histórico e comparação de código; pesquisa de código e tarefas.
- Criar e acompanhar issues e comentários.
- Criar, consultar e integrar pull requests.
- Consultar, executar e repetir workflows de CI/CD.
- Consultar tags e releases e preparar versões.

As alterações de código são feitas em branches com prefixo `ai-workspace/`, para permitir que qualquer cliente MCP autorizado desenvolva e proponha alterações sem escrever diretamente na branch principal. O servidor valida o scope de escrita por cliente.

### Variáveis necessárias no Render

- `BBR_MCP_API_KEY`: chave administrativa do MCP.
- `BBR_MCP_CLIENT_KEYS`: objeto JSON com chaves separadas e scopes `read` e `write` por cliente IA.
- `BBR_GITHUB_TOKEN`: token GitHub fine-grained com permissões necessárias no repositório.
- `BBR_GITHUB_REPO`: repositório autorizado (por padrão `rosamatonse-cell/Bbr-pay`).
- `BBR_MCP_ALLOWED_ORIGINS`: origens web autorizadas, separadas por vírgula, se clientes enviarem Origin.
- `SUPABASE_URL` e `SUPABASE_ANON_KEY`: leitura do catálogo público.

Nunca guardar tokens reais no Git ou no frontend. O token GitHub deve ter acesso apenas ao repositório pretendido e às permissões necessárias. A API GitHub permite criar e atualizar ficheiros com permissões Contents write; workflows podem exigir permissões adicionais. <https://docs.github.com/en/rest/repos/contents>

### Ligar clientes MCP

Usa o endereço `https://SEU-DOMINIO/mcp` e uma chave própria para cada cliente. Um cliente com scope `write` pode criar branches, editar código e abrir pull requests. Clientes sem esse scope ficam limitados à leitura.

O protocolo MCP permite aos clientes descobrir e invocar ferramentas; cada cliente externo tem de suportar MCP e ser autorizado individualmente. <https://modelcontextprotocol.io/specification/2025-03-26>

### Limites

O núcleo de desenvolvimento está ligado ao GitHub. Deploy automático, gestão de base de dados, integrações Lovable/Base44 e execução de aplicações serão acrescentados como conectores próprios; não são simulados por ferramentas genéricas. Pagamentos continuam separados e desativados até validação do gateway.
