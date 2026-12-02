# BBR Pay

Marketplace de produtos digitais da **BBR INDÚSTRIA**, desenvolvido para Moçambique e mercado internacional.

## Estado atual

A aplicação está em desenvolvimento ativo. O catálogo público, autenticação, candidatura de vendedores, submissão e moderação de produtos, suporte e áreas administrativas usam dados reais do Supabase. O catálogo inclui pesquisa, filtros, ordenação por data/preço/nome e detalhes de produto. O painel do vendedor lista os seus produtos, estados de revisão e observações. As compras e os pagamentos permanecem desativados até concluir a integração do gateway.

- Frontend responsivo em português.
- Supabase Auth para registo e login de compradores.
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

1. Registar uma conta pela página BBR Pay.
2. Confirmar o email e entrar na conta.
3. O proprietário deve promover manualmente a conta inicial a administrador no SQL Editor do projeto, substituindo o email pelo email usado no registo:

```sql
update public.profiles
set role = 'admin', updated_at = now()
where email = 'EMAIL_DO_ADMIN';
```

Não existe registo público de administradores nem possibilidade de um utilizador promover a própria conta.

## Pagamentos e entrega

A rota `POST /api/webhooks/pagar` permanece desativada (503). Nenhuma encomenda pode ser criada ou marcada como paga pela interface enquanto o gateway não estiver integrado. Não se marca uma encomenda como paga até a integração com Pagar.co.mz usar a documentação oficial, validação criptográfica do evento, idempotência e atualização transacional no servidor.

Quando uma encomenda é validada e passa para `paid`, o trigger da base de dados cria os registos de entrega. Os ficheiros ficam num bucket privado e o comprador só pode descarregar um ficheiro associado a uma das suas encomendas pagas.

**Não ativar pagamentos reais antes de concluir e testar a verificação oficial do webhook.**

## Deploy

O serviço Render `bbr-pay` serve frontend e backend na mesma origem. O plano gratuito pode suspender o serviço por inatividade e não deve ser considerado infraestrutura de pagamento de produção com SLA.
