# Wiki EVAGRI : site MkDocs (Material) compilé en mode strict, servi en statique par nginx.
# Build : docker build -t evagri-wiki .
FROM python:3.12-slim AS build
WORKDIR /site
RUN pip install --no-cache-dir "mkdocs-material==9.6.*"
COPY mkdocs.yml ./
COPY docs ./docs
RUN mkdocs build --strict -d /out

FROM nginx:1.27-alpine
COPY --from=build /out /usr/share/nginx/html
EXPOSE 80
