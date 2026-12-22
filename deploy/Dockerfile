FROM node:22-alpine
WORKDIR /app
ADD music-runtime.tar.gz /app/
RUN mkdir -p /app/.local && chown node:node /app/.local
ENV NODE_ENV=production PORT=3210 MUSIC_LAN=1 MUSIC_MENU_LYRICS=0
USER node
EXPOSE 3210
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node","-e","const name=process.env.MUSIC_HTTPS_HOST;if(!name)process.exit(1);require('node:https').get({host:'127.0.0.1',port:3210,servername:name,headers:{Host:name},path:'/api/session'},r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"]
CMD ["node","server/start.js"]
