FROM node:24.21.0-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY services ./services
USER node
ENV PORT=8080
EXPOSE 8080
# Node 24 runs the TypeScript sources directly (types are stripped), so there is no build step.
CMD ["node", "services/api/server.ts"]
ARG MW_RELEASE_NUMBER=dev
ARG MW_SOURCE_COMMIT=unknown
ENV MW_RELEASE_NUMBER=$MW_RELEASE_NUMBER MW_SOURCE_COMMIT=$MW_SOURCE_COMMIT
