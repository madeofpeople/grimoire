FROM node:22-alpine
WORKDIR /app
ARG PUBLIC_PB_URL=http://127.0.0.1:8091
ENV PUBLIC_PB_URL=$PUBLIC_PB_URL
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV HOST=0.0.0.0
ENV PORT=4321
EXPOSE 4321
CMD ["node", "./dist/server/entry.mjs"]
