// Real API Service Implementation for Ticker Resolution
// Supports Alpha Vantage, Yahoo Finance, Finnhub, and other data sources

export class APIService {
  constructor() {
    this.rateLimits = new Map();
    this.cache = new Map();
    this.cacheExpiry = 5 * 60 * 1000; // 5 minutes cache
  }

  // Alpha Vantage API Implementation
  async searchAlphaVantage(query, apiKey = 'demo') {
    const cacheKey = `av_search_${query}`;

    // Check cache first
    if (this.isValidCache(cacheKey)) {
      return this.cache.get(cacheKey).data;
    }

    // Check rate limits
    if (!this.checkRateLimit('alphavantage', 5, 60000)) {
      // 5 calls per minute
      console.warn('Alpha Vantage rate limit exceeded');
      return null;
    }

    try {
      const url = `https://www.alphavantage.co/query?function=SYMBOL_SEARCH&keywords=${encodeURIComponent(
        query
      )}&apikey=${apiKey}`;

      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Alpha Vantage API error: ${response.status}`);
      }

      const data = await response.json();

      // Handle API errors
      if (data['Error Message']) {
        throw new Error(data['Error Message']);
      }

      if (data['Note']) {
        console.warn('Alpha Vantage API limit:', data['Note']);
        return null;
      }

      const matches = data['bestMatches'] || [];
      const result = this.parseAlphaVantageResults(matches, query);

      // Cache the result
      this.cache.set(cacheKey, {
        data: result,
        timestamp: Date.now(),
      });

      return result;
    } catch (error) {
      console.error('Alpha Vantage search error:', error);
      return null;
    }
  }

  // Yahoo Finance API Implementation (using unofficial endpoint)
  async searchYahooFinance(query) {
    const cacheKey = `yf_search_${query}`;

    // Check cache first
    if (this.isValidCache(cacheKey)) {
      return this.cache.get(cacheKey).data;
    }

    // Check rate limits
    if (!this.checkRateLimit('yahoo', 10, 60000)) {
      // 10 calls per minute
      console.warn('Yahoo Finance rate limit exceeded');
      return null;
    }

    try {
      // Using Yahoo Finance search endpoint
      const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
        query
      )}&lang=en-US&region=US&quotesCount=10&newsCount=0`;

      const response = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
      });

      if (!response.ok) {
        throw new Error(`Yahoo Finance API error: ${response.status}`);
      }

      const data = await response.json();
      const quotes = data.quotes || [];
      const result = this.parseYahooFinanceResults(quotes, query);

      // Cache the result
      this.cache.set(cacheKey, {
        data: result,
        timestamp: Date.now(),
      });

      return result;
    } catch (error) {
      console.error('Yahoo Finance search error:', error);
      return null;
    }
  }

  // Finnhub API Implementation
  async searchFinnhub(query, apiKey) {
    if (!apiKey) {
      console.warn('Finnhub API key not provided');
      return null;
    }

    const cacheKey = `fh_search_${query}`;

    // Check cache first
    if (this.isValidCache(cacheKey)) {
      return this.cache.get(cacheKey).data;
    }

    // Check rate limits
    if (!this.checkRateLimit('finnhub', 60, 60000)) {
      // 60 calls per minute
      console.warn('Finnhub rate limit exceeded');
      return null;
    }

    try {
      const url = `https://finnhub.io/api/v1/search?q=${encodeURIComponent(
        query
      )}&token=${apiKey}`;

      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Finnhub API error: ${response.status}`);
      }

      const data = await response.json();
      const result = this.parseFinnhubResults(data.result || [], query);

      // Cache the result
      this.cache.set(cacheKey, {
        data: result,
        timestamp: Date.now(),
      });

      return result;
    } catch (error) {
      console.error('Finnhub search error:', error);
      return null;
    }
  }

  // Get company profile from Yahoo Finance
  async getCompanyProfile(ticker) {
    const cacheKey = `profile_${ticker}`;

    // Check cache first
    if (this.isValidCache(cacheKey)) {
      return this.cache.get(cacheKey).data;
    }

    try {
      const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${ticker}?modules=summaryProfile,price,defaultKeyStatistics`;

      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Yahoo Finance profile error: ${response.status}`);
      }

      const data = await response.json();
      const result = this.parseYahooProfile(data.quoteSummary?.result?.[0]);

      // Cache the result
      this.cache.set(cacheKey, {
        data: result,
        timestamp: Date.now(),
      });

      return result;
    } catch (error) {
      console.error('Yahoo Finance profile error:', error);
      return null;
    }
  }

  // OTC Markets scraping (simplified)
  async searchOTCMarkets(query) {
    // Note: This would require a backend proxy due to CORS
    // For now, return null and rely on static database
    console.warn('OTC Markets search requires backend proxy due to CORS');
    return null;
  }

  // Parse Alpha Vantage search results
  parseAlphaVantageResults(matches, query) {
    if (!matches || matches.length === 0) return null;

    // Find best match
    const bestMatch =
      matches.find(
        (match) =>
          match['2. name'].toLowerCase().includes(query.toLowerCase()) ||
          match['1. symbol'].toLowerCase() === query.toLowerCase()
      ) || matches[0];

    if (!bestMatch) return null;

    return {
      name: bestMatch['2. name'],
      ticker: bestMatch['1. symbol'],
      exchange: this.mapExchange(bestMatch['4. region']),
      type: bestMatch['3. type'],
      source: 'Alpha Vantage',
    };
  }

  // Parse Yahoo Finance search results
  parseYahooFinanceResults(quotes, query) {
    if (!quotes || quotes.length === 0) return null;

    // Find best match - prioritize exact ticker matches
    const exactMatch = quotes.find(
      (quote) =>
        quote.symbol && quote.symbol.toLowerCase() === query.toLowerCase()
    );

    const nameMatch = quotes.find(
      (quote) =>
        quote.longname &&
        quote.longname.toLowerCase().includes(query.toLowerCase())
    );

    const bestMatch = exactMatch || nameMatch || quotes[0];
    if (!bestMatch) return null;

    return {
      name: bestMatch.longname || bestMatch.shortname || bestMatch.symbol,
      ticker: bestMatch.symbol,
      exchange: this.mapYahooExchange(bestMatch.exchange),
      marketCap: this.categorizeMarketCap(bestMatch.marketCap),
      price: bestMatch.regularMarketPrice,
      source: 'Yahoo Finance',
    };
  }

  // Parse Finnhub search results
  parseFinnhubResults(results, query) {
    if (!results || results.length === 0) return null;

    // Find best match
    const bestMatch =
      results.find(
        (result) =>
          result.description.toLowerCase().includes(query.toLowerCase()) ||
          result.symbol.toLowerCase() === query.toLowerCase()
      ) || results[0];

    if (!bestMatch) return null;

    return {
      name: bestMatch.description,
      ticker: bestMatch.symbol,
      exchange: bestMatch.primary_exchange || 'Unknown',
      type: bestMatch.type,
      source: 'Finnhub',
    };
  }

  // Parse Yahoo Finance company profile
  parseYahooProfile(profile) {
    if (!profile) return null;

    const summaryProfile = profile.summaryProfile || {};
    const price = profile.price || {};
    const keyStats = profile.defaultKeyStatistics || {};

    return {
      name: price.longName || price.shortName,
      ticker: price.symbol,
      exchange: this.mapYahooExchange(price.exchangeName),
      sector: summaryProfile.sector,
      industry: summaryProfile.industry,
      marketCap: price.marketCap?.raw,
      price: price.regularMarketPrice?.raw,
      employees: summaryProfile.fullTimeEmployees,
      website: summaryProfile.website,
      description: summaryProfile.longBusinessSummary,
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

  // Cache validation helper
  isValidCache(key) {
    if (!this.cache.has(key)) return false;

    const cached = this.cache.get(key);
    return Date.now() - cached.timestamp < this.cacheExpiry;
  }

  // Clear expired cache entries
  clearExpiredCache() {
    const now = Date.now();
    for (const [key, value] of this.cache.entries()) {
      if (now - value.timestamp >= this.cacheExpiry) {
        this.cache.delete(key);
      }
    }
  }
}

// Create singleton instance
export const apiService = new APIService();

// Cleanup expired cache every 10 minutes
setInterval(() => {
  apiService.clearExpiredCache();
}, 10 * 60 * 1000);

export default apiService;
