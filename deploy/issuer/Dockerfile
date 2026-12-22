FROM node:22-alpine
COPY lancert_0.7.0_linux_amd64.tar.gz /tmp/lancert.tar.gz
RUN echo "8a122f3e98eb05e5303915b89a19e20d989f4972b1a7cd6726edf903112cd5c1  /tmp/lancert.tar.gz" | sha256sum -c - \
    && tar -xzf /tmp/lancert.tar.gz -C /usr/local/bin lancert \
    && rm /tmp/lancert.tar.gz \
    && mkdir -p /var/lib/music-certs/lancert \
    && chown -R node:node /var/lib/music-certs \
    && chmod 700 /var/lib/music-certs/lancert
ENV XDG_CONFIG_HOME=/var/lib/music-certs
USER node
CMD ["sh", "-c", "while true; do lancert renew || echo 'Certificate renewal check failed' >&2; sleep 43200; done"]
