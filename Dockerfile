FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json nest-cli.json tsconfig*.json ./
RUN npm ci
COPY . .
ARG APP
RUN npm run build:${APP}

FROM node:20-alpine
WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
ARG APP
ENV APP_NAME=${APP}
CMD node dist/apps/${APP_NAME}/main
