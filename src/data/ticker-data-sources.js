// Comprehensive Ticker Data Sources and APIs for Multi-Exchange Support
// Including NASDAQ, NYSE, OTC Markets, Pink Sheets, and International Exchanges

export const tickerDataSources = {
  // Free APIs for ticker data
  apis: {
    alphaVantage: {
      name: 'Alpha Vantage',
      url: 'https://www.alphavantage.co/documentation/',
      supports: ['NYSE', 'NASDAQ', 'AMEX', 'OTC', 'International'],
      freeLimit: '25 requests per day',
      features: ['Real-time quotes', 'Historical data', 'Technical indicators'],
      apiKey: 'required',
      example:
        'https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=IBM&apikey=demo',
    },

    finnhub: {
      name: 'Finnhub',
      url: 'https://finnhub.io/docs/api',
      supports: ['NYSE', 'NASDAQ', 'OTC', 'International'],
      freeLimit: '60 calls per minute',
      features: ['Real-time data', 'Company profiles', 'News'],
      apiKey: 'required',
    },

    iexCloud: {
      name: 'IEX Cloud',
      url: 'https://iexcloud.io/docs/api/',
      supports: ['NYSE', 'NASDAQ', 'OTC'],
      freeLimit: '100,000 core data credits per month',
      features: ['Real-time quotes', 'Company data', 'Financials'],
      apiKey: 'required',
    },

    yahooFinance: {
      name: 'Yahoo Finance (Unofficial)',
      url: 'https://github.com/ranaroussi/yfinance',
      supports: ['NYSE', 'NASDAQ', 'OTC', 'International'],
      freeLimit: 'Rate limited',
      features: ['Historical data', 'Company info', 'Financials'],
      apiKey: 'not required',
    },

    otcMarkets: {
      name: 'OTC Markets',
      url: 'https://www.otcmarkets.com/',
      supports: ['OTCQX', 'OTCQB', 'Pink Sheets'],
      freeLimit: 'Web scraping only',
      features: ['OTC company data', 'Pink sheet listings'],
      apiKey: 'not available',
    },
  },

  // Exchange classifications
  exchanges: {
    major: ['NYSE', 'NASDAQ', 'AMEX'],
    otc: ['OTCQX', 'OTCQB', 'Pink Sheets', 'Grey Market'],
    international: ['LSE', 'TSX', 'ASX', 'JSE', 'BSE'],
  },

  // Market cap classifications for penny stocks
  marketCapRanges: {
    megaCap: '> $200B',
    largeCap: '$10B - $200B',
    midCap: '$2B - $10B',
    smallCap: '$300M - $2B',
    microCap: '$50M - $300M',
    nanoCap: '< $50M',
    pennyStock: '< $5 per share',
  },
};

// Ticker lookup service with multiple fallback sources and real API implementations
export class TickerLookupService {
  constructor() {
    this.cache = new Map();
    this.rateLimits = new Map();
    this.apiKeys = {
      alphaVantage: import.meta.env.VITE_ALPHA_VANTAGE_API_KEY || 'demo',
      finnhub: import.meta.env.VITE_FINNHUB_API_KEY || null,
    };
  }

  // Set API keys
  setApiKeys(keys) {
    this.apiKeys = { ...this.apiKeys, ...keys };
  }

  // Main lookup function with fallback sources
  async lookupTicker(companyName, options = {}) {
    const cacheKey = companyName.toLowerCase();

    // Check cache first
    if (this.cache.has(cacheKey)) {
      console.log(`📋 Cache hit for: ${companyName}`);
      return this.cache.get(cacheKey);
    }

    console.log(`🔍 Looking up ticker for: ${companyName}`);

    // Try multiple sources in order of preference (prioritize static database)
    const sources = [
      () => this.searchStaticDatabase(companyName), // Try static first for speed and reliability
      () => this.searchYahooFinance(companyName), // Works via proxy, most reliable API
      () => this.searchAlphaVantage(companyName), // Backup option
      () => this.searchFinnhub(companyName), // Last resort
    ];

    for (let i = 0; i < sources.length; i++) {
      const source = sources[i];
      try {
        console.log(
          `🔄 Trying source ${i + 1}/${sources.length} for: ${companyName}`
        );
        const result = await source();
        if (result) {
          console.log(`✅ Found ticker data for ${companyName}:`, result);
          this.cache.set(cacheKey, result);
          return result;
        }

        // Only add delay for API calls, not static database
        if (i > 0) {
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      } catch (error) {
        console.warn(
          `❌ Ticker lookup source ${i + 1} failed for ${companyName}:`,
          error.message
        );

        // Add longer delay on error for API calls only
        if (i > 0) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
        continue;
      }
    }

    console.log(`❌ No ticker found for: ${companyName}`);
    return null;
  }

  // Alpha Vantage search with real API implementation
  async searchAlphaVantage(companyName) {
    // More lenient rate limiting - 3 calls per 5 minutes
    if (!this.checkRateLimit('alphavantage', 3, 300000)) {
      console.log('🚫 Alpha Vantage rate limit exceeded, skipping...');
      return null;
    }

    // Skip if API key is demo or missing
    if (!this.apiKeys.alphaVantage || this.apiKeys.alphaVantage === 'demo') {
      console.log('🚫 Alpha Vantage API key missing or demo, skipping...');
      return null;
    }

    try {
      const url = `/api/alphavantage/query?function=SYMBOL_SEARCH&keywords=${encodeURIComponent(
        companyName
      )}&apikey=${this.apiKeys.alphaVantage}`;

      console.log(`🔗 Alpha Vantage request for: ${companyName}`);
      const response = await fetch(url);

      if (!response.ok) {
        if (response.status === 429) {
          console.log('🚫 Alpha Vantage rate limited (429), backing off...');
          // Reset rate limit counter to prevent further calls for 10 minutes
          this.rateLimits.set('alphavantage', Array(10).fill(Date.now()));
        } else if (response.status === 422) {
          console.log(
            '🚫 Alpha Vantage unprocessable entity (422), invalid request'
          );
        } else {
          console.log(`🚫 Alpha Vantage HTTP error: ${response.status}`);
        }
        return null;
      }

      const data = await response.json();

      // Check for API limit messages
      if (data['Note'] && data['Note'].includes('API call frequency')) {
        console.log('🚫 Alpha Vantage API frequency limit reached');
        // Block further calls for 1 hour
        this.rateLimits.set('alphavantage', Array(100).fill(Date.now()));
        return null;
      }

      if (data['Error Message']) {
        console.log('🚫 Alpha Vantage API error:', data['Error Message']);
        return null;
      }

      const matches = data['bestMatches'] || [];
      if (matches.length === 0) {
        console.log(`🔍 Alpha Vantage: No matches found for ${companyName}`);
        return null;
      }

      const bestMatch = matches[0];
      const result = {
        name: bestMatch['2. name'],
        ticker: bestMatch['1. symbol'],
        exchange: this.mapExchange(bestMatch['4. region']),
        type: bestMatch['3. type'],
        source: 'Alpha Vantage',
      };

      console.log(`✅ Alpha Vantage found: ${result.ticker} - ${result.name}`);
      return result;
    } catch (error) {
      console.error('❌ Alpha Vantage search error:', error);
      return null;
    }
  }

  // Yahoo Finance search with real API implementation
  async searchYahooFinance(companyName) {
    // More lenient rate limiting - 5 calls per minute
    if (!this.checkRateLimit('yahoo', 5, 60000)) {
      console.log('🚫 Yahoo Finance rate limit exceeded, skipping...');
      return null;
    }

    try {
      const url = `/api/yahoo/v1/finance/search?q=${encodeURIComponent(
        companyName
      )}&lang=en-US&region=US&quotesCount=10&newsCount=0`;

      console.log(`🔗 Yahoo Finance request for: ${companyName}`);
      const response = await fetch(url);

      if (!response.ok) {
        if (response.status === 429) {
          console.log('🚫 Yahoo Finance rate limited (429), backing off...');
          // Block for 2 minutes
          this.rateLimits.set('yahoo', Array(10).fill(Date.now()));
        } else if (response.status === 422) {
          console.log(
            '🚫 Yahoo Finance unprocessable entity (422), invalid request'
          );
        } else {
          console.log(`🚫 Yahoo Finance HTTP error: ${response.status}`);
        }
        return null;
      }

      const data = await response.json();
      const quotes = data.quotes || [];

      if (quotes.length === 0) {
        console.log(`🔍 Yahoo Finance: No quotes found for ${companyName}`);
        return null;
      }

      // Find best match with improved logic
      const exactMatch = quotes.find(
        (quote) =>
          quote.symbol &&
          quote.symbol.toLowerCase() === companyName.toLowerCase()
      );

      const nameMatch = quotes.find(
        (quote) =>
          quote.longname &&
          quote.longname.toLowerCase().includes(companyName.toLowerCase())
      );

      const shortNameMatch = quotes.find(
        (quote) =>
          quote.shortname &&
          quote.shortname.toLowerCase().includes(companyName.toLowerCase())
      );

      const bestMatch = exactMatch || nameMatch || shortNameMatch || quotes[0];

      const result = {
        name: bestMatch.longname || bestMatch.shortname || bestMatch.symbol,
        ticker: bestMatch.symbol,
        exchange: this.mapYahooExchange(bestMatch.exchange),
        marketCap: this.categorizeMarketCap(bestMatch.marketCap),
        price: bestMatch.regularMarketPrice,
        source: 'Yahoo Finance',
      };

      console.log(`✅ Yahoo Finance found: ${result.ticker} - ${result.name}`);
      return result;
    } catch (error) {
      console.error('❌ Yahoo Finance search error:', error);
      return null;
    }
  }

  // Finnhub search with proxy to avoid CORS
  async searchFinnhub(companyName) {
    // Check API key and rate limit - 10 calls per minute
    if (!this.apiKeys.finnhub) {
      console.log('🚫 Finnhub API key missing, skipping...');
      return null;
    }

    if (!this.checkRateLimit('finnhub', 10, 60000)) {
      console.log('🚫 Finnhub rate limit exceeded, skipping...');
      return null;
    }

    try {
      const url = `/api/finnhub/api/v1/search?q=${encodeURIComponent(
        companyName
      )}&token=${this.apiKeys.finnhub}`;

      console.log(`🔗 Finnhub request for: ${companyName}`);
      const response = await fetch(url);

      if (!response.ok) {
        if (response.status === 429) {
          console.log('🚫 Finnhub rate limited (429), backing off...');
          // Block for 2 minutes
          this.rateLimits.set('finnhub', Array(20).fill(Date.now()));
        } else if (response.status === 422) {
          console.log('🚫 Finnhub unprocessable entity (422), invalid request');
        } else if (response.status === 401) {
          console.log('🚫 Finnhub unauthorized (401), check API key');
        } else {
          console.log(`🚫 Finnhub HTTP error: ${response.status}`);
        }
        return null;
      }

      const data = await response.json();

      // Check for API error responses
      if (data.error) {
        console.log('🚫 Finnhub API error:', data.error);
        return null;
      }

      const results = data.result || [];

      if (results.length === 0) {
        console.log(`🔍 Finnhub: No results found for ${companyName}`);
        return null;
      }

      const bestMatch = results[0];
      const result = {
        name: bestMatch.description,
        ticker: bestMatch.symbol,
        exchange: bestMatch.primary_exchange || 'Unknown',
        type: bestMatch.type,
        source: 'Finnhub',
      };

      console.log(`✅ Finnhub found: ${result.ticker} - ${result.name}`);
      return result;
    } catch (error) {
      console.error('❌ Finnhub search error:', error);
      return null;
    }
  }

  // OTC Markets search (placeholder - requires backend proxy)
  async searchOTCMarkets(companyName) {
    // OTC Markets requires web scraping or backend proxy due to CORS
    console.warn('OTC Markets search requires backend proxy due to CORS');
    return null;
  }

  // Search static database (fallback)
  async searchStaticDatabase(companyName) {
    return await this.findInStaticData(companyName);
  }

  // Find company in static database with improved matching
  async findInStaticData(companyName) {
    try {
      // Import pharmaCompanies dynamically to avoid circular dependency
      const { pharmaCompanies } = await import('../data/pharma-companies.js');

      const normalizedQuery = companyName.toLowerCase().trim();

      // Try exact match first
      let match = pharmaCompanies.find(
        (company) => company.name.toLowerCase() === normalizedQuery
      );

      if (match) return this.normalizeCompanyData(match);

      // Try partial match
      match = pharmaCompanies.find(
        (company) =>
          company.name.toLowerCase().includes(normalizedQuery) ||
          normalizedQuery.includes(company.name.toLowerCase())
      );

      if (match) return this.normalizeCompanyData(match);

      // Try ticker match
      match = pharmaCompanies.find(
        (company) => company.ticker.toLowerCase() === normalizedQuery
      );

      if (match) return this.normalizeCompanyData(match);

      // Try fuzzy matching for common variations
      const words = normalizedQuery
        .split(' ')
        .filter((word) => word.length > 2);
      if (words.length > 0) {
        match = pharmaCompanies.find((company) => {
          const companyWords = company.name.toLowerCase().split(' ');
          return words.some((word) =>
            companyWords.some(
              (companyWord) =>
                companyWord.includes(word) || word.includes(companyWord)
            )
          );
        });

        if (match) return this.normalizeCompanyData(match);
      }

      return null;
    } catch (error) {
      console.error('Error accessing pharma companies database:', error);
      return null;
    }
  }

  // Normalize company data from different sources
  normalizeCompanyData(data) {
    if (!data) return null;

    return {
      name: data.name,
      ticker: data.ticker,
      exchange: data.exchange || 'Unknown',
      sector: data.sector || 'Biotechnology',
      marketCap: data.marketCap || 'Unknown',
      price: data.price || null,
      specialties: data.specialties || [],
      description: data.description || '',
      source: data.source || 'Static Database',
    };
  }

  // Map exchange names to standard format
  mapExchange(region) {
    const exchangeMap = {
      'United States': 'NYSE/NASDAQ',
      US: 'NYSE/NASDAQ',
      NASDAQ: 'NASDAQ',
      NYSE: 'NYSE',
      OTC: 'OTC',
      'Pink Sheets': 'Pink Sheets',
    };
    return exchangeMap[region] || region || 'Unknown';
  }

  // Map Yahoo Finance exchange names
  mapYahooExchange(exchangeName) {
    if (!exchangeName) return 'Unknown';

    const exchangeMap = {
      NMS: 'NASDAQ',
      NYQ: 'NYSE',
      ASE: 'NYSEAMERICAN',
      OTC: 'OTC',
      PNK: 'Pink Sheets',
    };

    return exchangeMap[exchangeName] || exchangeName;
  }

  // Categorize market cap
  categorizeMarketCap(marketCap) {
    if (!marketCap) return 'Unknown';

    const cap =
      typeof marketCap === 'number' ? marketCap : parseFloat(marketCap);

    if (cap > 200000000000) return 'Mega Cap';
    if (cap > 10000000000) return 'Large Cap';
    if (cap > 2000000000) return 'Mid Cap';
    if (cap > 300000000) return 'Small Cap';
    if (cap > 50000000) return 'Micro Cap';
    return 'Nano Cap';
  }

  // Rate limiting helper
  checkRateLimit(service, maxCalls, timeWindow) {
    const now = Date.now();
    const key = service;

    if (!this.rateLimits.has(key)) {
      this.rateLimits.set(key, []);
    }

    const calls = this.rateLimits.get(key);

    // Remove old calls outside the time window
    const validCalls = calls.filter(
      (timestamp) => now - timestamp < timeWindow
    );

    if (validCalls.length >= maxCalls) {
      return false;
    }

    validCalls.push(now);
    this.rateLimits.set(key, validCalls);
    return true;
  }
}

// Exchange-specific ticker formats
export const tickerFormats = {
  NYSE: (ticker) => ticker.toUpperCase(),
  NASDAQ: (ticker) => ticker.toUpperCase(),
  OTCQX: (ticker) => ticker.toUpperCase(),
  OTCQB: (ticker) => ticker.toUpperCase(),
  PinkSheets: (ticker) => ticker.toUpperCase(),
  LSE: (ticker) => `${ticker.toUpperCase()}.L`,
  TSX: (ticker) => `${ticker.toUpperCase()}.TO`,
  ASX: (ticker) => `${ticker.toUpperCase()}.AX`,
};

// Utility functions
export const utils = {
  isPennyStock: (price) => price < 5,

  getExchangeType: (exchange) => {
    if (tickerDataSources.exchanges.major.includes(exchange)) return 'major';
    if (tickerDataSources.exchanges.otc.includes(exchange)) return 'otc';
    if (tickerDataSources.exchanges.international.includes(exchange))
      return 'international';
    return 'unknown';
  },

  formatTickerDisplay: (ticker, exchange) => {
    const formatter = tickerFormats[exchange];
    return formatter ? formatter(ticker) : ticker.toUpperCase();
  },

  getMarketCapCategory: (marketCap) => {
    if (marketCap > 200000000000) return 'Mega Cap';
    if (marketCap > 10000000000) return 'Large Cap';
    if (marketCap > 2000000000) return 'Mid Cap';
    if (marketCap > 300000000) return 'Small Cap';
    if (marketCap > 50000000) return 'Micro Cap';
    return 'Nano Cap';
  },
};

export default TickerLookupService;
