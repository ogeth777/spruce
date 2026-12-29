# SPRUCE — zero-dependency Node.js agent.
# No node_modules: the agent uses only the Node standard library, so the
# image builds in seconds and `fly launch` needs no build step beyond this.
FROM node:22-slim

WORKDIR /app

COPY . .

ENV NODE_ENV=production \
    PORT=8080

EXPOSE 8080

# Fly Machines and Sprites both expect 0.0.0.0, never 127.0.0.1.
CMD ["node", "src/server.js"]
