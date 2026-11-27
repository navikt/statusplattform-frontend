FROM europe-north1-docker.pkg.dev/cgr-nav/pull-through/nav.no/node:24-dev AS builder

USER root
WORKDIR /app

COPY package*.json ./

RUN --mount=type=secret,id=NODE_AUTH_TOKEN sh -c \
    'export NPM_CONFIG_USERCONFIG=/tmp/build.npmrc && \
     npm config set @navikt:registry=https://npm.pkg.github.com && \
     npm config set //npm.pkg.github.com/:_authToken="$(cat /run/secrets/NODE_AUTH_TOKEN)" && \
     npm ci && \
     rm /tmp/build.npmrc'

COPY babel.config.json babel.config.json
COPY tsconfig.json tsconfig.json
COPY next-env.d.ts next-env.d.ts
COPY src/ src/
COPY public/ public/
COPY next.config.js next.config.js

RUN npm run build

FROM europe-north1-docker.pkg.dev/cgr-nav/pull-through/nav.no/node:24-slim

WORKDIR /app
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public

USER node
EXPOSE 3000

CMD ["server.js"]
