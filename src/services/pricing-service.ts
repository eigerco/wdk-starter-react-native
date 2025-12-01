import { BitfinexPricingClient } from '@tetherto/wdk-pricing-bitfinex-http';
import { PricingProvider } from '@tetherto/wdk-pricing-provider';
import { AssetTicker } from '@tetherto/wdk-react-native-provider';
import DecimalJS from 'decimal.js';

export enum FiatCurrency {
  USD = 'USD',
}

const COINGECKO_API_URL =
  'https://api.coingecko.com/api/v3/simple/price?vs_currencies=usd&ids=movement';

async function fetchMovePriceFromCoinGecko(): Promise<number> {
  try {
    const response = await fetch(COINGECKO_API_URL);
    if (!response.ok) {
      console.warn('Failed to fetch MOVE price from CoinGecko, using fallback');
      return 1;
    }
    const data = await response.json();
    return data.movement?.usd || 1;
  } catch (error) {
    console.warn('Error fetching MOVE price from CoinGecko:', error);
    return 1;
  }
}

class PricingService {
  private static instance: PricingService;
  private provider: PricingProvider | null = null;
  private fiatExchangeRateCache:
    | Record<FiatCurrency, Record<AssetTicker, number>>
    | undefined;
  private isInitialized: boolean = false;

  private constructor() {}

  static getInstance(): PricingService {
    if (!PricingService.instance) {
      PricingService.instance = new PricingService();
    }
    return PricingService.instance;
  }

  async initialize(): Promise<void> {
    if (this.provider) return;

    try {
      const client = new BitfinexPricingClient();

      this.provider = new PricingProvider({
        client,
        priceCacheDurationMs: 1000 * 60 * 60, // 1 hour
      });

      // Fetch MOVE price from CoinGecko
      const movePrice = await fetchMovePriceFromCoinGecko();

      // Fetch and update exchange rate cache
      this.fiatExchangeRateCache = {
        [FiatCurrency.USD]: {
          [AssetTicker.BTC]: await this.provider.getLastPrice(
            AssetTicker.BTC,
            FiatCurrency.USD
          ),
          [AssetTicker.USDT]: 1,
          [AssetTicker.XAUT]: await this.provider.getLastPrice(
            AssetTicker.XAUT,
            FiatCurrency.USD
          ),
          [AssetTicker.MOVE]: movePrice,
        },
      };

      this.isInitialized = true;
    } catch (error) {
      console.error('Failed to initialize pricing service:', error);
      throw error;
    }
  }

  async getFiatValue(
    value: number,
    asset: AssetTicker,
    currency: FiatCurrency
  ): Promise<number> {
    if (!this.isInitialized || !this.fiatExchangeRateCache) {
      throw new Error('Pricing service not initialized. Call initialize() first.');
    }

    return new DecimalJS(value)
      .mul(this.fiatExchangeRateCache[currency][asset])
      .toNumber();
  }

  async refreshExchangeRates(): Promise<void> {
    if (!this.provider) {
      throw new Error('Pricing service not initialized');
    }

    try {
      // Fetch MOVE price from CoinGecko
      const movePrice = await fetchMovePriceFromCoinGecko();

      this.fiatExchangeRateCache = {
        [FiatCurrency.USD]: {
          [AssetTicker.BTC]: await this.provider.getLastPrice(
            AssetTicker.BTC,
            FiatCurrency.USD
          ),
          [AssetTicker.USDT]: 1,
          [AssetTicker.XAUT]: await this.provider.getLastPrice(
            AssetTicker.XAUT,
            FiatCurrency.USD
          ),
          [AssetTicker.MOVE]: movePrice,
        },
      };

      this.isInitialized = true;
    } catch (error) {
      console.error('Failed to refresh exchange rates:', error);
      throw error;
    }
  }

  getExchangeRate(asset: AssetTicker, currency: FiatCurrency): number | undefined {
    return this.fiatExchangeRateCache?.[currency]?.[asset];
  }

  isReady(): boolean {
    return this.isInitialized;
  }
}

export const pricingService = PricingService.getInstance();
