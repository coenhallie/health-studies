// API Configuration for Ticker Resolution Services
// This file manages API keys and settings for various financial data providers

export const apiConfig = {
  // Alpha Vantage Configuration
  alphaVantage: {
    apiKey: import.meta.env.VITE_ALPHA_VANTAGE_API_KEY || 'demo',
    baseUrl: 'https://www.alphavantage.co/query',
    rateLimit: {
      maxCalls: 5,
      timeWindow: 60000, // 1 minute
    },
    endpoints: {
      symbolSearch: 'SYMBOL_SEARCH',
      quote: 'GLOBAL_QUOTE',
      companyOverview: 'OVERVIEW',
    },
  },

  // Yahoo Finance Configuration (Unofficial API)
  yahooFinance: {
    baseUrl: 'https://query1.finance.yahoo.com',
    rateLimit: {
      maxCalls: 10,
      timeWindow: 60000, // 1 minute
    },
    endpoints: {
      search: '/v1/finance/search',
      quote: '/v10/finance/quoteSummary',
      chart: '/v8/finance/chart',
    },
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    },
  },

  // Finnhub Configuration
  finnhub: {
    apiKey: import.meta.env.VITE_FINNHUB_API_KEY || null,
    baseUrl: 'https://finnhub.io/api/v1',
    rateLimit: {
      maxCalls: 60,
      timeWindow: 60000, // 1 minute
    },
    endpoints: {
      search: '/search',
      quote: '/quote',
      profile: '/stock/profile2',
    },
  },

  // IEX Cloud Configuration
  iexCloud: {
    apiKey: import.meta.env.VITE_IEX_CLOUD_API_KEY || null,
    baseUrl: 'https://cloud.iexapis.com/stable',
    rateLimit: {
      maxCalls: 100,
      timeWindow: 60000, // 1 minute
    },
    endpoints: {
      search: '/search',
      quote: '/stock/{symbol}/quote',
      company: '/stock/{symbol}/company',
    },
  },

  // Polygon.io Configuration
  polygon: {
    apiKey: import.meta.env.VITE_POLYGON_API_KEY || null,
    baseUrl: 'https://api.polygon.io',
    rateLimit: {
      maxCalls: 5,
      timeWindow: 60000, // 1 minute (free tier)
    },
    endpoints: {
      tickers: '/v3/reference/tickers',
      quote: '/v2/aggs/ticker/{ticker}/prev',
    },
  },

  // Cache Configuration
  cache: {
    defaultTTL: 5 * 60 * 1000, // 5 minutes
    maxSize: 1000, // Maximum number of cached entries
    cleanupInterval: 10 * 60 * 1000, // 10 minutes
  },

  // Fallback Configuration
  fallback: {
    retryAttempts: 3,
    retryDelay: 1000, // 1 second
    timeoutMs: 10000, // 10 seconds
  },

  // Exchange Mappings
  exchangeMappings: {
    // Alpha Vantage mappings
    'United States': 'NYSE/NASDAQ',
    US: 'NYSE/NASDAQ',

    // Yahoo Finance mappings
    NMS: 'NASDAQ',
    NYQ: 'NYSE',
    ASE: 'NYSEAMERICAN',
    OTC: 'OTC',
    PNK: 'Pink Sheets',

    // Standard mappings
    NASDAQ: 'NASDAQ',
    NYSE: 'NYSE',
    OTCQX: 'OTCQX',
    OTCQB: 'OTCQB',
    'Pink Sheets': 'Pink Sheets',
  },

  // Market Cap Thresholds (in USD)
  marketCapThresholds: {
    megaCap: 200000000000, // $200B+
    largeCap: 10000000000, // $10B - $200B
    midCap: 2000000000, // $2B - $10B
    smallCap: 300000000, // $300M - $2B
    microCap: 50000000, // $50M - $300M
    nanoCap: 0, // < $50M
  },

  // Risk Assessment Weights
  riskWeights: {
    marketCap: {
      'Mega Cap': 0,
      'Large Cap': 1,
      'Mid Cap': 2,
      'Small Cap': 3,
      'Micro Cap': 4,
      'Nano Cap': 5,
    },
    exchange: {
      NYSE: 0,
      NASDAQ: 0,
      NYSEAMERICAN: 1,
      OTCQX: 2,
      OTCQB: 3,
      OTC: 4,
      'Pink Sheets': 5,
    },
    sector: {
      Pharmaceutical: 1,
      Biotechnology: 2,
      'Medical Technology': 1,
    },
  },
};

// Environment-specific overrides
if (import.meta.env.MODE === 'development') {
  // Development settings
  apiConfig.cache.defaultTTL = 1 * 60 * 1000; // 1 minute cache in dev
  apiConfig.fallback.retryAttempts = 1; // Fewer retries in dev
}

if (import.meta.env.MODE === 'production') {
  // Production settings
  apiConfig.cache.defaultTTL = 15 * 60 * 1000; // 15 minute cache in prod
  apiConfig.fallback.retryAttempts = 5; // More retries in prod
}

// Helper functions
export const getApiKey = (provider) => {
  return apiConfig[provider]?.apiKey || null;
};

export const getRateLimit = (provider) => {
  return apiConfig[provider]?.rateLimit || { maxCalls: 5, timeWindow: 60000 };
};

export const getEndpoint = (provider, endpoint) => {
  const config = apiConfig[provider];
  if (!config) return null;

  return `${config.baseUrl}${config.endpoints[endpoint]}`;
};

export const mapExchange = (exchangeName) => {
  return apiConfig.exchangeMappings[exchangeName] || exchangeName || 'Unknown';
};

export const categorizeMarketCap = (marketCap) => {
  if (!marketCap || isNaN(marketCap)) return 'Unknown';

  const cap = parseFloat(marketCap);
  const thresholds = apiConfig.marketCapThresholds;

  if (cap >= thresholds.megaCap) return 'Mega Cap';
  if (cap >= thresholds.largeCap) return 'Large Cap';
  if (cap >= thresholds.midCap) return 'Mid Cap';
  if (cap >= thresholds.smallCap) return 'Small Cap';
  if (cap >= thresholds.microCap) return 'Micro Cap';
  return 'Nano Cap';
};

export const calculateRiskScore = (company) => {
  let score = 0;
  const weights = apiConfig.riskWeights;

  // Market cap risk
  if (company.marketCap && weights.marketCap[company.marketCap]) {
    score += weights.marketCap[company.marketCap];
  }

  // Exchange risk
  if (company.exchange && weights.exchange[company.exchange]) {
    score += weights.exchange[company.exchange];
  }

  // Sector risk
  if (company.sector && weights.sector[company.sector]) {
    score += weights.sector[company.sector];
  }

  // Convert score to risk level
  if (score >= 8) return 'High';
  if (score >= 4) return 'Medium';
  return 'Low';
};

export default apiConfig;
