# BBR Pay — BBR INDÚSTRIA

Marketplace de produtos digitais para Moçambique e mercados internacionais.

## Executar

- Requer Node.js 18 ou superior.
- `npm start`
- A aplicação serve o frontend e a API na mesma origem.
- Verificação: `GET /api/health`.

## Pagamentos

A integração Pagar.co.mz permanece desativada até validar a documentação oficial, assinatura dos webhooks, idempotência e persistência transacional. O endpoint provisório não confirma pagamentos. Nunca colocar chaves ou segredos no Git.
