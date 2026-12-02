# BBR Pay

Marketplace de produtos digitais da **BBR INDÚSTRIA**, desenvolvido para Moçambique e mercado internacional.

## Estado atual

- Frontend responsivo em português.
- Supabase Auth para registo e login de compradores.
- Perfis com papéis buyer, seller, admin e support.
- Dashboard administrativo protegido por Row Level Security.
- Moderação de produtos: aprovar, rejeitar ou pedir revisão.
- Candidaturas de vendedores; aprovação promove o perfil para seller.
- Pedidos de suporte.
- Upload privado de ficheiros digitais (limite atual do bucket: 50 MB).
- Registo automático de entregas quando uma encomenda muda para paid.
- Acesso de download condicionado a uma encomenda paga e à identidade do comprador.
- Registo de auditoria para decisões de moderação e aprovação de vendedores.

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

A rota `POST /api/webhooks/pagar` permanece desativada (503). Não se marca uma encomenda como paga até a integração com Pagar.co.mz usar a documentação oficial, validação criptográfica do evento, idempotência e atualização transacional no servidor.

Quando uma encomenda é validada e passa para `paid`, o trigger da base de dados cria os registos de entrega. Os ficheiros ficam num bucket privado e o comprador só pode descarregar um ficheiro associado a uma das suas encomendas pagas.

**Não ativar pagamentos reais antes de concluir e testar a verificação oficial do webhook.**

## Deploy

O serviço Render `bbr-pay` serve frontend e backend na mesma origem. O plano gratuito pode suspender o serviço por inatividade e não deve ser considerado infraestrutura de pagamento de produção com SLA.
