FROM node:24-bookworm-slim

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY --chown=node:node api ./api

ENV NODE_ENV=production
USER node

EXPOSE 3000

CMD ["node", "api/app.js"]
