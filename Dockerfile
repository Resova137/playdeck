FROM node:22-slim

WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .

ENV PORT=3456
ENV CRAWL_INTERVAL_HOURS=6
EXPOSE 3456

VOLUME ["/app/data"]
CMD ["npm", "start"]
