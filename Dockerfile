# The reader: the app and its gateway in one small image.
#
#   docker build -t agent2reader .
#   docker run --rm -p 127.0.0.1:8780:8780 -v "$PWD/notes:/kb/notes:ro" agent2reader /kb/notes
#
# Read-only by default, so mount knowledge read-only. Only a KB with `save_answers` on needs a
# writable mount: editors and admins can then add answer files, never overwrite or delete.
# See docs/docker.md.

# Node 22 LTS, pinned to one multi-arch build: a tag can be moved, a digest cannot. To update,
# take the new tag's digest (docker buildx imagetools inspect node:<tag>) and change both lines.
FROM node:22.24.0-alpine3.25@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS build
WORKDIR /src
COPY package.json package-lock.json ./
# --ignore-scripts: no dependency runs code at install time; the build needs none.
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
RUN npx tsc --noEmit && npx tsc -p server && npx vite build && npm run build:gateway

FROM node:22.24.0-alpine3.25@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400
# One bundled file and the static app: no node_modules, no package manager at run time.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /opt/yarn* /usr/local/bin/yarn*
WORKDIR /app
COPY --from=build /src/server/dist/gateway.mjs ./gateway.mjs
COPY --from=build /src/dist ./dist
COPY --from=build /src/LICENSE ./LICENSE
USER node
EXPOSE 8780
ENV NODE_ENV=production
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8780/api/health',{headers:{host:'127.0.0.1:8780'}}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["node", "/app/gateway.mjs", "--listen", "0.0.0.0:8780", "--web-dir", "/app/dist"]
CMD ["--config", "/config/reader.yaml"]
