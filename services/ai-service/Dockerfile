FROM node:24-alpine

WORKDIR /app

# Install production dependencies using package-lock.json
COPY package*.json ./
RUN npm ci --omit=dev

# Copy application source
COPY src ./src

# Run as non-root user for security
USER node

ENV NODE_ENV=production
EXPOSE 3000

CMD ["node", "src/app.js"]