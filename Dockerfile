FROM node:22-alpine
WORKDIR /app
COPY --chown=node:node package.json standalone.js ./
COPY --chown=node:node tgcloud/lib ./tgcloud/lib
COPY --chown=node:node web ./web
RUN mkdir /data && chown node:node /data
USER node
ENV PORT=8080 DB_PATH=/data/nardy.sqlite
EXPOSE 8080
CMD ["node","standalone.js"]
