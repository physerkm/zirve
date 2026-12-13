---
title: Faz 8 — Bonus görevler
summary: "Docker, CI, Outbox, strongly-typed ID, PostgreSQL'e geçiş ve diğer ileri görevler."
level: advanced
---
Ana projeyi bitirdikten sonra seviyenizi artırmak için seçebileceğiniz görevler. Her biri bağımsızdır; istediğiniz sırayla yapabilirsiniz.

| Görev | Ne öğretir? |
| --- | --- |
| **PostgreSQL'e geçiş** | Clean Architecture'ın getirisini somut olarak görürsünüz: yalnızca Infrastructure ve yapılandırma değişmeli. Domain, Application ve testlerin büyük kısmı hiç değişmemeli |
| **Docker**: Docker Desktop'ı kurun, uygulamayı container'a alın (`dotnet publish` ile SDK'nın yerleşik container desteği ya da çok aşamalı Dockerfile), docker compose ile SQL Server | Container'lar, ortam değişkenleriyle yapılandırma |
| **Testcontainers**'a geçiş | Testlerin her makinede aynı veritabanıyla çalışması |
| **GitHub Actions** ile CI: her push'ta build + test | Sürekli entegrasyon |
| **Outbox pattern**: domain event'leri aynı transaction'da bir tabloya yazın, arka plan servisiyle işleyin | Güvenilir mesajlaşma, `BackgroundService` |
| **Strongly-typed ID**'ler (BookId, MemberId…) | Primitive obsession'ın son kalesini yıkmak; yanlış id'yi yanlış yere geçirmenin derleme hatası olması |
| **API versioning** (Asp.Versioning.Http) ile bir v2 endpoint | Geriye dönük uyumluluk |
| **Refresh token** akışı | Kısa ömürlü access token + uzun ömürlü refresh token, token iptali |
| **HybridCache** ile kitap detayı önbelleği | Bellek + dağıtık önbellek, stampede koruması |
| **.NET 10 yerleşik minimal API validasyonu** ile FluentValidation karşılaştırması | Framework'ün yeni özelliklerini değerlendirme |
| **OpenTelemetry** ile trace ve metrik | Modern gözlemlenebilirlik |
