---
title: Faz 5 — Kimlik doğrulama ve yetkilendirme
summary: "JWT girişi, rol bazlı policy'ler, rate limiting ve uçtan uca ödünç akışı."
level: advanced
---
| Faz özeti |  |
| --- | --- |
| **Amaç** | JWT ile giriş, rol bazlı erişim ve ödünç akışının tamamını hayata geçirmek. |
| **Öğrenecekleriniz** | JWT Bearer doğrulaması, claim'ler, authorization policy'leri, user secrets, rate limiting, OpenAPI güvenlik şeması. |
| **Faz sonunda elinizde olacak** | [Bölüm 3.3](/tracks/kutuphane-api/proje-tanimi)'teki tüm endpoint'lerin doğru yetkilerle çalıştığı, uçtan uca test edilmiş bir API. |

## Görevler

### 5.1 JWT doğrulaması

- JwtBearer kimlik doğrulamasını ekleyin: issuer, audience, lifetime ve imza anahtarı doğrulansın. Değerleri yine `JwtOptions`'tan okuyun; aynı ayarları iki yerde tekrar etmeyin.
- `ClockSkew` varsayılanı 5 dakikadır; neden var olduğunu araştırın ve küçültün.
- Gelen claim adlarının .NET tarafından uzun URI'lere dönüştürülmemesi için `MapInboundClaims` ayarını inceleyin.

### 5.2 Yetkilendirme policy'leri

- İki policy: `Librarian` (rolü Librarian olan) ve `Member` (rolü Member olan). Policy adlarını sabitlerde tutun.
- Yetkiyi tek tek endpoint'lere değil, mümkün olduğunca route group seviyesinde uygulayın. Anonim kalması gerekenleri açıkça `AllowAnonymous` ile işaretleyin.
- Yetki matrisi [Bölüm 3.3](/tracks/kutuphane-api/proje-tanimi)'teki tabloyla birebir aynı olmalı.

### 5.3 Auth, Members ve Loans endpoint'leri

[Bölüm 3.3](/tracks/kutuphane-api/proje-tanimi)'te Faz 5'e ayrılmış tüm endpoint'leri yazın. Register 201 ile `Location: /api/v1/members/me` dönebilir.

### 5.4 Rate limiting

- Login endpoint'ine IP adresine göre bölümlenmiş (partitioned) sabit pencere (fixed window) limiti uygulayın: dakikada 5 deneme.
- Limit aşıldığında 429 Too Many Requests dönsün.
- `UseRateLimiter`'ın middleware hattındaki yerine dikkat edin.

### 5.5 OpenAPI'de Bearer şeması

Scalar'dan token girerek korumalı endpoint'leri deneyebilmek için OpenAPI dokümanına Bearer güvenlik şeması ekleyen bir document transformer yazın. Araştırın: “ASP.NET Core OpenAPI document transformer bearer”.

### 5.6 .http dosyasını genişletin

Login isteğinin yanıtındaki token'ı bir değişkende yakalayıp sonraki isteklerde kullanın (REST Client bunu destekler).

## Kendiniz test edin (uçtan uca senaryo)

Bu senaryoyu sırasıyla uygulayın. Her adımın sonucunu not edin:

| # | Adım | Beklenen |
| --- | --- | --- |
| 1 | Token olmadan POST /books | 401 |
| 2 | Member token'ı ile POST /books | 403 |
| 3 | Register: zayıf şifre / aynı e-posta ikinci kez / geçerli | 400 / 409 / 201 |
| 4 | Login: yanlış şifre; ardından aynı dakikada 6. deneme | 401; ardından 429 |
| 5 | Librarian ile giriş yapın; Member ile giriş yapın | İki ayrı token |
| 6 | Member olarak 3 farklı kitap ödünç alın | 201 × 3 |
| 7 | 4. kitabı ödünç almayı deneyin | 409 `Members.LoanLimitReached` |
| 8 | Elinizdeki bir kitabı tekrar ödünç almayı deneyin | 409 `Members.AlreadyBorrowedThisBook` |
| 9 | Tek kopyası olan ve başkasında duran kitabı almayı deneyin | 409 `Books.NoCopiesAvailable` |
| 10 | Bir ödüncü uzatın; aynısını tekrar uzatın | 204; ardından 409 |
| 11 | Başka bir üyenin ödüncünü uzatmayı deneyin | 404 ya da 403 (Faz 2'deki kararınız) |
| 12 | Librarian ile bir ödüncü iade alın | 200, `lateFee: 0`, kitabın stoğu bir arttı |
| 13 | SQL ile bir ödüncün DueAt değerini geçmişe çekin; GET /loans/overdue | Ödünç listede |
| 14 | O üyeyle yeni bir kitap almayı deneyin | 409 `Members.HasOverdueLoans` |
| 15 | Gecikmiş ödüncü iade alın | 200, ceza gecikme günü × 5,00 |
| 16 | Aktif ödüncü olan üyeyi pasifleştirin; iadelerden sonra tekrar deneyin | 409; ardından 204 |
| 17 | Pasif üyeyle ödünç almayı deneyin | 409 `Members.Inactive` |
| 18 | Süresi dolmuş bir token ile istek atın (test için süreyi geçici olarak 1 dakika yapın) | 401 |

## Kabul kriterleri

- [ ] Repoda hiçbir sır yok; `appsettings.json`'daki Jwt bölümünde Secret alanı yok.
- [ ] Veritabanındaki şifreler hash'li.
- [ ] Hiçbir yanıtta PasswordHash dönmüyor.
- [ ] Yetki matrisi endpoint tablosuyla birebir aynı.
- [ ] Yukarıdaki 18 adımın hepsi beklendiği gibi çalışıyor.

## Review'da bakacaklarım

- Sır sızıntısı
- Claim adlarının tutarlılığı
- Policy'lerin yanlış gruplara uygulanması
- User enumeration açığı
- Middleware sırası (authentication, authorization, rate limiter)
- Token doğrulama parametrelerinin eksikliği
