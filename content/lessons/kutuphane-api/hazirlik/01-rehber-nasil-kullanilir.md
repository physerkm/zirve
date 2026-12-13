---
title: Bu rehber nasıl kullanılır?
summary: Fazların yapısı, çalışma döngüsü, bulgu seviyeleri ve projenin yol haritası.
level: beginner
---
> **Uçtan uca .NET 10 Minimal API — Clean Architecture, Clean Code ve best practice'lerle.** Bu rehberde tek satır C# kodu yok. Ne yapacağınızı, neden yapacağınızı ve nasıl test edeceğinizi anlatır; kodu siz yazacaksınız.

> **Bilgi:** Rehber, kodunuzu inceleyen birinin ağzından yazıldı. Metindeki “ben”, review'ı yapacak kişidir: bir mentor, bir ekip arkadaşı ya da kodunuzu okuyabilen bir yapay zekâ asistanı. Tek başınıza çalışıyorsanız her fazın kabul kriterlerini ve “Review'da bakacaklarım” listesini kendi kendinizi denetlemek için kullanın.

Bu belge, sıfırdan çalışan bir Web API'yi sizin yazmanız için hazırlanmış bir yol haritasıdır. **İçinde C# kodu bulunmaz.** Her adımda ne inşa edeceğinizi, hangi kurallara uyacağınızı, nasıl test edeceğinizi ve review'da neye bakacağımı bulacaksınız. Yalnızca proje oluşturma, paket ekleme ve migration gibi kurulum adımları için terminal komutları verildi; bunlar uygulama kodu değildir.

## 1.1 Her fazın yapısı

| Bölüm | İçerik |
| --- | --- |
| Amaç / Öğrenecekleriniz | Fazın neden var olduğu ve size hangi kavramları kazandıracağı |
| Görevler | Yazmanız gereken sınıflar, sorumlulukları ve kuralları. Sınıf ve metot adları önerilir, gövdeleri size kalır |
| Kabul kriterleri | Fazı “bitti” saymak için sağlanması gereken koşullar (işaretleyebileceğiniz kutular) |
| Kendiniz test edin | Elle ya da otomatik deneyeceğiniz senaryolar ve beklenen sonuçlar |
| Review'da bakacaklarım | Kontrol ederken özellikle dikkat edeceğim noktalar. Önceden bilmeniz hata yapmanızı azaltır |

## 1.2 Çalışma döngüsü

1. Fazın tamamını baştan sona okuyun; kodlamaya başlamadan önce ne inşa edeceğinizi kafanızda canlandırın.
2. Kodu yazın. Takılırsanız önce Microsoft Learn dokümanına bakın ([Kaynaklar](/tracks/kutuphane-api/kaynaklar)). Sonra bana kavramı sorabilirsiniz: kod değil, açıklama ve yön isteyebilirsiniz.
3. `dotnet build` **sıfır uyarı, sıfır hata** ile bitmeli; `dotnet test` tamamen yeşil olmalı.
4. Değişikliklerinizi commit'leyin. Mesaj önerisi: `feat(faz-1): domain katmani ve unit testler`.
5. Bana **“Faz 1 bitti, kontrol et”** yazın. Kodunuzu okuyup build ve testleri çalıştırırım, bulgularımı yazarım.
6. Bulguları düzeltin, tekrar kontrol isteyin. Kritik ve Önemli bulgu kalmayınca bir sonraki faza geçin.

> **Bilgi:** Review sırasında kodunuzu ben düzeltmem ve hazır kod vermem. Her bulgu için dosya ve satır, sorunun ne olduğu, neden sorun olduğu ve hangi yöne gitmeniz gerektiğine dair bir ipucu yazarım. “Daha fazla ipucu ver” ya da “sadece hangi dosyada olduğunu söyle” diyerek seviyeyi ayarlayabilirsiniz.

## 1.3 Bulgu seviyeleri

| Seviye | Anlamı | Ne yapmalısınız? |
| --- | --- | --- |
| **Kritik** | Hata, güvenlik açığı, veri kaybı ya da bozuk iş kuralı | Düzeltmeden sonraki faza geçmeyin |
| **Önemli** | Mimari ihlali, katman sızıntısı, best practice dışı kullanım | Düzeltin; gerekçeniz varsa tartışalım |
| **Öneri** | Okunabilirlik, isimlendirme, küçük sadeleştirmeler | İsteğe bağlı |

## 1.4 Yol haritası

| Faz | Konu | Faz sonunda elinizde olan |
| --- | --- | --- |
| 0 | Çözüm iskeleti | Kuralları sıkı, derlenen boş çözüm; test projeleri hazır |
| 1 | Domain katmanı | İş kurallarını koruyan zengin model, unit testler, mimari testler |
| 2 | Application katmanı | Tüm use case'ler, validasyon ve log decorator'ları, handler testleri |
| 3 | Infrastructure katmanı | EF Core, migration'lar, seed verisi, şifre ve token altyapısı |
| 4 | API katmanı (Minimal API) | Yazar ve kitap endpoint'leri, tutarlı hata yanıtları, OpenAPI ve Scalar |
| 5 | Kimlik ve yetkilendirme | JWT girişi, roller, rate limiting, uçtan uca ödünç akışı |
| 6 | Cross-cutting konular | Yapısal loglama, health check, CORS, output cache |
| 7 | Entegrasyon ve mimari testleri | Gerçek veritabanına karşı uçtan uca testler, eşzamanlılık testi, kapsam raporu |
| 8 | Bonus | Docker, CI, Outbox, strongly-typed ID, PostgreSQL'e geçiş… |
