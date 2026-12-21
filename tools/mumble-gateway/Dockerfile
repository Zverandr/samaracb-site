FROM node:20-alpine

WORKDIR /app

COPY server.js package.json ./

ENV NODE_ENV=production \
    PORT=64737 \
    HOST=0.0.0.0 \
    MUMBLE_HOST=m.samarasdr.com \
    MUMBLE_PORT=64738

EXPOSE 64737

USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||64737)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
