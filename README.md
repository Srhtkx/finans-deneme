# Aether Portfolio

Çoklu piyasa / dijital varlık **portföy takip** platformu. Binance, OKX, CoinGecko, **Borsa İstanbul** ve **TEFAS fon** verisini tek bir unified portfolio altında birleştirir. Emir gönderme, iptal ve çekim **yoktur** (READ ONLY).

## Çalıştırma

```bash
cp .env.example .env
# ENCRYPTION_KEY üretin:
# node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

npm install
npx prisma db push
npm run db:seed
npm run dev
```

- UI: http://localhost:5173
- API: http://localhost:4000
- Demo giriş: `demo@local` / `demo` (veya “Demo ile devam et”)

`MOCK_MODE=true` (varsayılan) iken hesap/pozisyon verisi mock provider’lardan gelir; **public piyasa verisi** yine resmi Binance / OKX / CoinGecko REST+WebSocket uçlarından alınır. BIST son fiyat **Sabah gecikmeli canlı borsa** + İş Yatırım kapanış (Yahoo isteğe bağlı overlay). Gerçek borsa bakiyesi için `MOCK_MODE=false` yapıp Connections ekranından yalnızca **read** API anahtarı kaydedin.

## Mimari

```
Exchange WebSocket → Provider adapter → Market Data Service → Cache
        → Portfolio Engine → Application WebSocket → React (hücre bazlı güncelleme)
```

Yeni borsa: `IMarketDataProvider` / `IAccountProvider` implement edip `ProviderRegistry`’e kaydedin.

Ayrıntılı resmi API notları: [docs/providers.md](docs/providers.md)

## Test

```bash
npm test
```
# finans-deneme
