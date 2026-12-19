# syntax=docker/dockerfile:1
# Derleme bağlamı depo köküdür:  docker build -f web/Dockerfile .

# Tarayıcıdaki C# çalıştırıcısı (giriş yapmamış kullanıcının C# alıştırmaları): sunucuyla aynı derleyici, WebAssembly.
# Yayın çıktısındaki _framework klasörü web uygulamasına /csharp/_framework olarak eklenir (bkz.
# scripts/build-csharp-runner.mjs). Önceden sıkıştırılmış .gz kopyaları nginx'in gzip_static'i için tutulur; .br
# kopyalarını nginx kullanmaz.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS csharp
WORKDIR /src
COPY global.json Directory.Build.props Directory.Packages.props ./
COPY src/Zirve.Shared/Zirve.Shared.csproj src/Zirve.Shared/
COPY src/Zirve.CSharp/Zirve.CSharp.csproj src/Zirve.CSharp/
COPY src/Zirve.BrowserRunner/Zirve.BrowserRunner.csproj src/Zirve.BrowserRunner/
RUN dotnet restore src/Zirve.BrowserRunner/Zirve.BrowserRunner.csproj
COPY src/Zirve.Shared src/Zirve.Shared
COPY src/Zirve.CSharp src/Zirve.CSharp
COPY src/Zirve.BrowserRunner src/Zirve.BrowserRunner
RUN dotnet publish src/Zirve.BrowserRunner/Zirve.BrowserRunner.csproj -c Release -o /publish --no-restore \
    && rm -f /publish/wwwroot/_framework/*.br

FROM node:24-bookworm-slim AS build
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web ./
COPY --from=csharp /publish/wwwroot/_framework public/csharp/_framework
RUN npm run build

# Yetkisiz kullanıcıyla çalışan nginx: statik dosyaları sunar ve /api isteklerini API'ye iletir.
FROM nginxinc/nginx-unprivileged:stable-alpine AS final
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /web/dist /usr/share/nginx/html
EXPOSE 8080
