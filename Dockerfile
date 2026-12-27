# The landing page, documentation and demo as static files. In Coolify: build pack Dockerfile, port 80.
FROM node:24-slim AS build
ARG NODE_ENV
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY packages/editor/package.json packages/editor/
# Coolify can set NODE_ENV to production, which would leave out the build tools.
RUN npm ci --include=dev
COPY docs/package.json docs/package-lock.json docs/
RUN npm ci --include=dev --prefix docs
COPY . .
RUN npm run site && find docs/dist -type f \( -name '*.html' -o -name '*.js' -o -name '*.css' -o -name '*.svg' -o -name '*.xml' -o -name '*.md' -o -name '*.txt' \) -exec gzip -9 -k {} +

FROM nginx:stable-alpine
COPY demo/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/docs/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
