# Use official Node.js LTS image
FROM node:20-alpine

# Set working directory
WORKDIR /app

# Copy server package definitions
COPY server/package*.json ./server/

# Install production dependencies
WORKDIR /app/server
RUN npm install --omit=dev

# Copy application files
WORKDIR /app
COPY index.html ./
COPY assets ./assets
COPY server ./server

# Expose API and web ports
EXPOSE 5000

# Start server (auto-initializes SQLite DB on first run)
CMD ["node", "server/server.js"]
