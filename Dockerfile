# Build del client
FROM node:20-alpine AS client-build

WORKDIR /app/client

# Copio package.json e package-lock.json e installo tutto (incl. devDependencies)
COPY client/package*.json ./
RUN npm install --include=dev

COPY client/ ./

# Garantisco permessi eseguibili ai binari locali (vite)
RUN chmod +x ./node_modules/.bin/vite

# Build del client
RUN npm run build

# Build del server
FROM node:20-alpine

WORKDIR /app

COPY server/package*.json ./
RUN npm install

COPY server/ ./

# Copio il build del client
COPY --from=client-build /app/client/dist ./public

VOLUME ["/app/data"]
ENV PORT=3000
EXPOSE 3000

CMD ["node", "server.js"]
