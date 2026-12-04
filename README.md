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

## BBR Pay Universal MCP (fase inicial)

O endpoint MCP remoto é `POST /mcp` e usa o transporte Streamable HTTP em modo stateless. Nesta primeira fase, o servidor expõe apenas operações de consulta:

- `bbr_health`: estado operacional não sensível do marketplace e do MCP.
- `bbr_search_public_products`: pesquisa no catálogo de produtos aprovados.
- Recurso `bbr://status`: resumo não sensível do estado do serviço.

### Configuração no Render

Adicionar estas variáveis privadas no serviço `bbr-pay`:

- `BBR_MCP_API_KEY`: token longo e aleatório para autenticar os clientes MCP.
- `SUPABASE_URL`: URL do projeto Supabase.
- `SUPABASE_ANON_KEY`: chave publishable/anon do Supabase.

Não colocar tokens reais no Git, no frontend ou em mensagens. O endpoint responde 503 até `BBR_MCP_API_KEY` estar configurada e exige `Authorization: Bearer <token>` em cada pedido.

### Exemplo de cliente MCP

Configurar o cliente compatível com MCP para usar o endereço remoto `https://SEU-DOMINIO/mcp` e fornecer o token por um gestor de segredos do próprio cliente. Não colar o token em ficheiros partilhados.

### Limites desta fase

Ainda não existem ferramentas para editar código, alterar dados, administrar contas, publicar aplicações ou executar deploys. Essas capacidades serão acrescentadas por etapas, com permissões separadas, registos de auditoria, backups e confirmação humana para operações sensíveis. O MCP não ativa nem altera pagamentos; a integração do gateway continua separada e desativada até validação oficial.
