FROM node:22-alpine
WORKDIR /app
COPY server.mjs ./server.mjs
COPY dist ./dist
ENV PORT=8080
ENV DIST_ROOT=/app/dist
EXPOSE 8080
USER node
CMD ["node", "server.mjs"]
