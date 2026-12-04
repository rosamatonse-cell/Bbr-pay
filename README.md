# BBR Pay

Marketplace de produtos digitais da **BBR INDÚSTRIA**, desenvolvido para Moçambique e mercado internacional.

## Estado atual

- Frontend responsivo em português.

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

Projeto: `bbr-pay`  
Project ref: `impdwucwldezwicvxcwb`  
Região: `eu-west-1`

### Primeiro administrador

1. O proprietário da plataforma cria a conta de administração usando um número de telefone controlado por si.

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
