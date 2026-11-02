# UserVault API — Nginx, Docker e Supabase

API REST para gerenciamento de usuários, produtos e estoque. A aplicação usa
Node.js, Express e TypeORM; o banco PostgreSQL é hospedado no Supabase e o
Nginx atua como *reverse proxy* para a API.

## Arquitetura

```text
Cliente (navegador, Postman ou frontend)
              |
              | HTTP: localhost:8080
              v
        Nginx (container, porta 80)
              |
              | HTTP: api:3000 — rede interna do Docker
              v
       API Node.js / Express (container)
              |
              | PostgreSQL com TLS
              v
       Supabase — Session Pooler
```

Somente o Nginx expõe uma porta para a máquina local. A API não publica a
porta `3000`: ela só pode ser acessada pelo Nginx na rede interna do Docker.

## Tecnologias

- Node.js e Express
- TypeORM e PostgreSQL
- Supabase (PostgreSQL hospedado)
- Docker e Docker Compose
- Nginx
- JWT, bcrypt e Zod

## Pré-requisitos

- Docker Desktop em execução, com Docker Compose habilitado.
- Um projeto Supabase com acesso ao banco de dados.

## Configuração

1. Crie o arquivo de ambiente local:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Gere um segredo para o JWT e defina-o no arquivo `.env`:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

3. No Supabase, abra **Connect** e copie a URI de **Session Pooler**. Defina-a
   como `DATABASE_URL` no `.env`. Substitua apenas `[YOUR-PASSWORD]` pela senha
   do banco de dados.

   ```env
   JWT_SECRET=um-segredo-longo-e-aleatorio
   DATABASE_URL=postgresql://postgres.PROJECT_REF:SUA_SENHA@POOLER_HOST:5432/postgres
   LIMITE_CONEXOES_BANCO=5
   URL_REDIS=redis://redis:6379
   ```

   `DATABASE_URL` é uma credencial privada. Não use uma chave de API do
   Supabase e não envie esse valor ao GitHub. Se a senha possuir `@`, `#`, `:`,
   `/`, `?`, espaço ou outro caractere reservado em uma URL, codifique-a antes
   de colocá-la na URI.

4. Em um projeto Supabase novo, abra o **SQL Editor** e execute o arquivo
   [`database/init/001-schema.sql`](database/init/001-schema.sql). Ele cria as
   tabelas `users` e `products` usadas pela API.

## Executando

Para criar as imagens e iniciar a aplicação:

```powershell
docker compose up --build
```

Para executar em segundo plano:

```powershell
docker compose up --build -d
```

Teste a API através do Nginx:

```powershell
Invoke-WebRequest http://localhost:8080/
```

A resposta esperada é `Welcome to the API!` com status `200`.

Para visualizar o diagnóstico completo da infraestrutura no navegador, abra
<http://localhost:8080/health>. A rota só retorna `200` quando a API, o
Supabase e o Redis estiverem acessíveis:

```json
{
  "status": "operacional",
  "servicos": {
    "api": "online",
    "banco": "conectado",
    "redis": "conectado"
  }
}
```

Para parar os containers:

```powershell
docker compose down
```

Esse comando remove os containers e a rede local, mas não remove nenhum dado
do Supabase.

## Rotas principais

| Método | Rota | Descrição |
| --- | --- | --- |
| `GET` | `/` | Verifica se a API está disponível. |
| `POST` | `/auth` | Autentica um usuário e retorna um JWT. |
| `POST` | `/users` | Cria um usuário. |
| `GET` | `/users/all` | Lista usuários autenticados. |
| `GET` | `/products` | Lista produtos. |
| `POST` | `/products` | Cria um produto (requer autenticação administrativa). |
| `PATCH` | `/products/:productId` | Atualiza um produto (requer autenticação administrativa). |
| `PATCH` | `/products/:productId/stock-movements` | Registra entrada ou saída de estoque (requer autenticação administrativa; retorna o produto no mesmo formato de `GET /products`). |
| `GET` | `/cart` | Lista os itens do carrinho autenticado. |
| `POST` | `/cart/items` | Adiciona uma quantidade ao carrinho e reserva o estoque. |
| `DELETE` | `/cart/items/:productId` | Remove um produto do carrinho e libera sua reserva. |
| `POST` | `/cart/checkout` | Cria o pedido a partir do carrinho e finaliza o pagamento. |
| `POST` | `/orders` | Cria um pedido diretamente (requer autenticação administrativa; uso interno). |
| `GET` | `/orders` | Lista os pedidos do usuário autenticado. |
| `GET` | `/orders/:orderId` | Consulta um pedido. |
| `POST` | `/orders/:orderId/checkout` | Finaliza o pagamento de um pedido existente (requer autenticação administrativa; uso interno). |
| `PATCH` | `/orders/:orderId/status` | Atualiza o status do pedido (requer autenticação administrativa). |

Rotas protegidas exigem o JWT no cabeçalho:

```http
Authorization: Bearer SEU_TOKEN
```

### Carrinho e checkout

O carrinho pertence ao usuário autenticado. Para adicionar uma quantidade de
um produto, envie:

```http
POST /cart/items
Content-Type: application/json

{
  "product_id": 1,
  "quantity": 2
}
```

`GET /cart` lista os itens e o total. `DELETE /cart/items/1` remove o produto
e libera sua reserva. Cada inclusão reserva o estoque no Redis atomicamente;
se não houver quantidade disponível, a API responde `409`.

Para criar o pedido a partir do carrinho e efetuar o pagamento:

```http
POST /cart/checkout
Content-Type: application/json

{
  "payment": {
    "method": "pix"
  }
}
```

No fluxo normal da aplicação, use `POST /cart/checkout`. As rotas diretas
`POST /orders` e `POST /orders/:orderId/checkout` são restritas a administradores.

O pagamento aprovado ou recusado limpa o carrinho e libera as reservas. Se o
pagamento não puder ser processado, o carrinho permanece disponível para nova
tentativa. O carrinho expira após 30 minutos sem alterações, liberando a
reserva; qualquer nova alteração reinicia esse prazo.

## Redis e invalidação de tokens

O Redis é um armazenamento em memória compartilhado entre as réplicas da API.
Em cada login, a API incrementa a versão de token do usuário no Redis e inclui
essa versão no novo JWT. Nas rotas protegidas, a versão do JWT precisa ser a
mesma versão salva no Redis.

Consequentemente, quando o usuário faz login novamente, o token anterior é
invalidado imediatamente. O Redis não expõe portas para a máquina local: só a
API pode acessá-lo pela rede interna do Docker, no endereço `redis:6379`.

Os dados do Redis desta configuração são temporários. Se o container Redis for
reiniciado, os tokens ativos deixam de ser válidos e os usuários precisarão
autenticar novamente.

## Nginx

O arquivo [`nginx/default.conf`](nginx/default.conf) encaminha requisições para
o serviço `api` na porta `3000` e preserva informações úteis da requisição nos
cabeçalhos `Host`, `X-Real-IP`, `X-Forwarded-For` e `X-Forwarded-Proto`.

O nome `api` funciona como DNS interno do Docker. O bloco `upstream` permite
escalar a API sem alterar a URL pública:

```powershell
docker compose up --scale api=3 -d
```

Cada réplica possui seu próprio pool de conexões. Com `LIMITE_CONEXOES_BANCO=5` e três
réplicas, a aplicação pode abrir até 15 conexões com o Supabase. Ajuste esse
limite conforme o plano e o limite de conexões do seu projeto Supabase.

## Segurança de variáveis de ambiente

O arquivo `.env` já está listado no `.gitignore` e não é rastreado neste
repositório. Antes de publicar, confira:

```powershell
git check-ignore -v .env
git status
```

O comando `git check-ignore` deve indicar uma regra do `.gitignore`, e
`git status` não deve mostrar `.env` entre os arquivos a enviar.

O `.env.example` deve conter apenas nomes de variáveis e valores fictícios;
ele pode ser enviado ao GitHub. Se algum segredo já tiver sido adicionado a um
commit, removê-lo do arquivo não basta: altere a credencial imediatamente e
remova o segredo também do histórico antes de tornar o repositório público.
