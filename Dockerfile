FROM node:18-alpine AS builder
RUN apk add --no-cache \
    build-base \
    cairo-dev \
    jpeg-dev \
    pango-dev \
    giflib-dev \
    python3 \
    make \
    g++ \
    libc6-compat \
    udev \
    ttf-freefont \
    ttf-liberation \
    ttf-dejavu \
    fontconfig \
    fontconfig-dev \
    freetype-dev \
    libjpeg-turbo-dev \
    libpng-dev \
    librsvg \
    libxi \
    libxrender \
    xorg-server

WORKDIR /app

COPY package*.json ./

RUN if [ -f .npmrc ]; then \
      cp .npmrc . || echo "No .npmrc file found, continuing without it"; \
    else \
      echo "No .npmrc file found, continuing without it"; \
    fi

RUN npm install --legacy-peer-deps

COPY . .

RUN npm run build

FROM node:18-alpine

RUN apk add --no-cache \
    cairo \
    jpeg \
    pango \
    giflib \
    ttf-freefont \
    ttf-liberation \
    ttf-dejavu \
    fontconfig \
    freetype \
    libjpeg-turbo \
    libpng \
    librsvg \
    libxi \
    libxrender \
    xorg-server

WORKDIR /app

COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist

RUN addgroup -S appgroup && adduser -S appuser -G appgroup
RUN chown -R appuser:appgroup /app
USER appuser

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/health || exit 1

CMD ["node", "dist/main.js"]
