# UserVault API

API REST para contas de usuário, catálogo, estoque e pedidos. Implementada em Node.js, Express, TypeORM e PostgreSQL, com Redis para invalidação de sessões. O Docker Compose executa a API, o Redis e o Nginx como proxy reverso.

## Requisitos

- Node.js 24 ou Docker Desktop com Docker Compose.
- Banco PostgreSQL acessível (por exemplo, um projeto Supabase).
- Redis: incluído no Docker Compose; necessário também ao executar localmente.

## Configuração

Copie o modelo de ambiente:

```powershell
Copy-Item .env.example .env
```

Preencha `DATABASE_URL` com a URI de conexão PostgreSQL e defina `JWT_SECRET` como um segredo aleatório forte. `URL_REDIS` deve apontar para Redis (`redis://redis:6379` no Compose). `LIMITE_CONEXOES_BANCO` controla o máximo de conexões do pool por instância.

O `.env` contém credenciais e não deve ser enviado ao Git. O TypeORM está configurado com `synchronize: false`, então aplique os scripts SQL manualmente na ordem abaixo em um banco novo:

1. `database/init/001-schema.sql` cria `users` e `products`.
2. `db/schema.sql` cria `orders`, `order_products` e `messages`.

## Executar com Docker

```powershell
docker compose up --build
```

A API fica acessível pelo Nginx em `http://localhost:8080`. Para parar os containers: `docker compose down`.

Para desenvolvimento local, com PostgreSQL e Redis já disponíveis e variáveis configuradas:

```powershell
npm install
npm run dev
```

O servidor inicializa PostgreSQL e Redis antes de escutar na porta `PORT` (3000 por padrão). `npm start` inicia o mesmo servidor sem modo watch.

## Autenticação e papéis

Crie uma conta em `POST /users` e autentique em `POST /auth`. O login retorna um JWT com validade de uma hora. Envie-o nas rotas protegidas:

```http
Authorization: Bearer SEU_TOKEN
```

As contas novas recebem o papel `user`. Rotas administrativas exigem `role: admin` no usuário. Um novo login invalida o token anterior; alterar ou excluir a conta também invalida as sessões existentes. O Redis precisa estar disponível para validar tokens.

## Rotas

| Método | Caminho | Acesso | Descrição |
| --- | --- | --- | --- |
| `GET` | `/` | Público | Mensagem de disponibilidade da API. |
| `GET` | `/health` | Público | Verifica API, PostgreSQL e Redis; retorna `503` se algum serviço estiver indisponível. |
| `POST` | `/auth` | Público | Autentica com `name` e `password`; retorna JWT. |
| `POST` | `/users` | Público | Cria usuário com senha armazenada em hash. |
| `GET` | `/users/all` | Autenticado | Lista IDs e nomes de usuários. |
| `PATCH` | `/users/:userId` | Próprio usuário ou admin | Atualiza nome e/ou senha; invalida sessões existentes. |
| `DELETE` | `/users/:userId` | Próprio usuário ou admin | Exclui conta e invalida sessões existentes. |
| `GET` | `/products` | Público | Lista produtos e estoque. |
| `POST` | `/products` | Admin | Cria produto. |
| `PATCH` | `/products/:productId` | Admin | Atualiza nome e/ou preço. |
| `DELETE` | `/products/:productId` | Admin | Exclui produto. |
| `PATCH` | `/products/:productId/stock-movements` | Admin | Registra entrada ou saída de estoque. |
| `POST` | `/orders` | Autenticado | Cria pedido com itens e preços atuais dos produtos. |
| `GET` | `/orders` | Autenticado | Lista pedidos próprios; admin lista todos. |
| `GET` | `/orders/:orderId` | Dono ou admin | Consulta pedido e itens. |
| `POST` | `/orders/:orderId/checkout` | Dono ou admin | Simula pagamento e, se aprovado, baixa estoque. |
| `PATCH` | `/orders/:orderId/status` | Admin | Avança o status de processamento/entrega. |
| `GET` | `/messages` | Admin | Lista eventos de status; aceita `order_id` e `status` como filtros. |
| `GET` | `/messages/:messageId` | Admin | Consulta evento de status. |

Os corpos de requisição são validados com Zod. IDs inválidos retornam `400`; falta de autenticação retorna `401`; token inválido ou expirado retorna `403`; acesso negado retorna `403`.

### Pedido e pagamento

Ao criar um pedido, a API verifica os produtos, calcula o preço e registra o status inicial `Processing pedido`. O checkout aceita `pix`, `boleto` ou `card`. A integração em `api/integration/paymentGateway.js` é simulada: cartões terminados em `0000` são recusados e compras no cartão acima de R$ 10.000 são recusadas. Não é um processador de pagamentos real.

Após aprovação, a API marca o pedido como `Aprovado`, registra `paid_at`, baixa o estoque atomicamente e grava um evento. As transições administrativas seguintes são `Em separação` → `Enviado` → `Em rota de entrega` → `Entregue`. Recusas ficam no status `Pagamento recusado`. Eventos são consultados pelas rotas `/messages`.

### Paginação das listagens

As rotas `GET /users/all`, `GET /products`, `GET /orders` e `GET /messages` retornam os registros no formato abaixo:

```json
{
  "data": [],
  "pagination": {
    "page": 1,
    "limit": 50
  }
}
```

Os parâmetros de consulta disponíveis são:

| Parâmetro | Tipo e padrão | Descrição |
| --- | --- | --- |
| `page` | inteiro positivo; padrão `1` | Página usada na paginação por offset. |
| `limit` | inteiro de `1` a `100`; padrão `50` | Número máximo de registros retornados. |
| `include_total` | `true` ou `false`; padrão `false` | Quando `true`, inclui `total` e `total_pages` em `pagination`. Requer uma contagem adicional no banco. |
| `cursor` | inteiro não negativo | Ativa a paginação por cursor. Use o `next_cursor` retornado pela página anterior. |

Use `page` para navegação comum, por exemplo `GET /products?page=2&limit=20`. Para percorrer grandes volumes sem o custo de páginas anteriores, use cursor:

```http
GET /orders?cursor=0&limit=50
```

Nesse modo, a resposta contém `pagination.cursor`, `pagination.limit` e `pagination.next_cursor`. Enquanto `next_cursor` não for `null`, envie seu valor na próxima requisição. `cursor` tem precedência sobre `page`; `include_total=true` continua podendo ser usado nos dois modos.

`GET /messages` também aceita os filtros `order_id` e `status`, que podem ser combinados com qualquer opção de paginação.

## Infraestrutura

- `api/server.js` inicializa as dependências e inicia o Express criado por `api/app.js`.
- `api/config/data-source.js` configura TypeORM/PostgreSQL e TLS.
- `api/config/redis.js` configura a conexão Redis e a versão dos tokens.
- `nginx/default.conf` encaminha tráfego para a API; apenas a porta `8080` do Nginx é publicada no host pelo Compose.
- O cabeçalho `X-Instance-ID` identifica a instância da API.

No Compose, o Redis não persiste dados. Se ele reiniciar, sessões existentes deixam de validar e usuários precisarão entrar novamente. Cada instância da API abre seu próprio pool de banco; ajuste `LIMITE_CONEXOES_BANCO` considerando o número de réplicas e o limite do PostgreSQL.

## Testes

```powershell
npm test
```

Os testes unitários usam banco e Redis em memória e cobrem autenticação, invalidação de tokens, pedidos, mensagens, paginação e gateway de pagamento.

Para validar o esquema em um PostgreSQL exclusivo de testes, configure `TEST_DATABASE_URL` e execute:

```powershell
npm run test:integration
```

Não use o banco de produção nessa suíte: ela cria registros dentro de uma transação e depende do esquema definido em `database/init/001-schema.sql` e `db/schema.sql`.

Para exercitar criação de pedidos, checkout e baixas de estoque concorrentes contra a API e um banco de testes, inicie a stack, configure `TEST_DATABASE_URL` e execute:

```powershell
npm run test:load:writes
```

O teste cria dados com o prefixo `load-test-`, verifica estoque final e contagens de pedidos/mensagens aprovados e remove seus dados ao terminar. Ajuste `LOAD_WRITE_REQUESTS` (padrão `20`) e `LOAD_WRITE_CONCURRENCY` (padrão `5`) conforme a capacidade do ambiente.
