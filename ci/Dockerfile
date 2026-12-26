# Node and Chrome, for the tests in Jenkins. Chrome for Linux only exists for x64.
ARG NODE=24
FROM node:${NODE}-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl fonts-liberation \
  && curl -fsSL -o /tmp/chrome.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb \
  && apt-get install -y --no-install-recommends /tmp/chrome.deb \
  && rm -rf /tmp/chrome.deb /var/lib/apt/lists/*
