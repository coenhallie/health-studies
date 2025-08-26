// Comprehensive Ticker Resolution Service
// Supports NASDAQ, NYSE, OTC Markets, Pink Sheets, and International Exchanges

import { pharmaCompanies, getCompanyByName } from '../data/pharma-companies.js';
import { TickerLookupService, utils } from '../data/ticker-data-sources.js';
import { apiService } from './apiService.js';

export class ComprehensiveTickerResolver {
  constructor() {
    this.lookupService = new TickerLookupService();
    this.cache = new Map();

    // Extended company name variations for better matching
    this.companyNameVariations = this.buildNameVariations();
  }

  // Main resolution function - tries multiple strategies
  async resolveCompanyTicker(companyName) {
    if (!companyName || typeof companyName !== 'string') {
      return null;
    }

    const normalizedName = this.normalizeCompanyName(companyName);

    // Check cache first
    if (this.cache.has(normalizedName)) {
      return this.cache.get(normalizedName);
    }

    // Try multiple resolution strategies
    const strategies = [
      () => this.exactMatch(companyName),
      () => this.fuzzyMatch(companyName),
      () => this.partialMatch(companyName),
      () => this.aliasMatch(companyName),
      () => this.lookupService.lookupTicker(companyName),
    ];

    for (const strategy of strategies) {
      try {
        const result = await strategy();
        if (result) {
          this.cache.set(normalizedName, result);
          return this.enrichCompanyData(result);
        }
      } catch (error) {
        console.warn(`Ticker resolution strategy failed: ${error.message}`);
        continue;
      }
    }

    return null;
  }

  // Exact name match
  exactMatch(companyName) {
    return getCompanyByName(companyName);
  }

  // Fuzzy matching with similarity scoring
  fuzzyMatch(companyName) {
    const normalized = this.normalizeCompanyName(companyName);
    let bestMatch = null;
    let bestScore = 0;

    for (const company of pharmaCompanies) {
      const score = this.calculateSimilarity(
        normalized,
        this.normalizeCompanyName(company.name)
      );
      if (score > 0.8 && score > bestScore) {
        bestScore = score;
        bestMatch = company;
      }
    }

    return bestMatch;
  }

  // Partial name matching
  partialMatch(companyName) {
    const normalized = this.normalizeCompanyName(companyName);
    const words = normalized.split(' ').filter((word) => word.length > 2);

    for (const company of pharmaCompanies) {
      const companyNormalized = this.normalizeCompanyName(company.name);

      // Check if significant words match
      const matchingWords = words.filter((word) =>
        companyNormalized.includes(word)
      );

      if (matchingWords.length >= Math.min(2, words.length)) {
        return company;
      }
    }

    return null;
  }

  // Alias and abbreviation matching
  aliasMatch(companyName) {
    const variations = this.companyNameVariations.get(
      this.normalizeCompanyName(companyName)
    );
    if (variations) {
      return variations;
    }

    // Check reverse lookup
    for (const [key, company] of this.companyNameVariations) {
      if (key.includes(this.normalizeCompanyName(companyName))) {
        return company;
      }
    }

    return null;
  }

  // Build company name variations and aliases
  buildNameVariations() {
    const variations = new Map();

    for (const company of pharmaCompanies) {
      const normalized = this.normalizeCompanyName(company.name);
      variations.set(normalized, company);

      // Add common variations
      const aliases = this.generateAliases(company.name);
      aliases.forEach((alias) => {
        variations.set(this.normalizeCompanyName(alias), company);
      });
    }

    // Add manual mappings for common variations
    this.addManualMappings(variations);

    return variations;
  }

  // Generate common aliases for company names
  generateAliases(companyName) {
    const aliases = [];

    // Remove common suffixes
    const suffixes = [
      'Inc.',
      'Inc',
      'Corporation',
      'Corp.',
      'Corp',
      'Company',
      'Co.',
      'Co',
      'Ltd.',
      'Ltd',
      'PLC',
      'AG',
      'A/S',
    ];
    let baseName = companyName;

    suffixes.forEach((suffix) => {
      if (baseName.endsWith(suffix)) {
        aliases.push(baseName.replace(new RegExp(`\\s*${suffix}$`, 'i'), ''));
      }
    });

    // Add abbreviations
    const words = companyName.split(' ').filter((word) => word.length > 0);
    if (words.length > 1) {
      // First letter abbreviation
      const abbreviation = words
        .map((word) => word.charAt(0).toUpperCase())
        .join('');
      if (abbreviation.length >= 2 && abbreviation.length <= 5) {
        aliases.push(abbreviation);
      }
    }

    return aliases;
  }

  // Add manual mappings for known variations
  addManualMappings(variations) {
    const manualMappings = {
      'j&j': 'Johnson & Johnson',
      jnj: 'Johnson & Johnson',
      gsk: 'GlaxoSmithKline plc',
      bmy: 'Bristol-Myers Squibb',
      bms: 'Bristol-Myers Squibb',
      abbvie: 'AbbVie Inc.',
      lilly: 'Eli Lilly and Company',
      merck: 'Merck & Co., Inc.',
      pfizer: 'Pfizer Inc.',
      novartis: 'Novartis AG',
      roche: 'Roche Holding AG',
      sanofi: 'Sanofi',
      astrazeneca: 'AstraZeneca PLC',
      amgen: 'Amgen Inc.',
      gilead: 'Gilead Sciences, Inc.',
      biogen: 'Biogen Inc.',
      regeneron: 'Regeneron Pharmaceuticals',
      vertex: 'Vertex Pharmaceuticals',
      moderna: 'Moderna, Inc.',
      illumina: 'Illumina, Inc.',
    };

    for (const [alias, companyName] of Object.entries(manualMappings)) {
      const company = getCompanyByName(companyName);
      if (company) {
        variations.set(alias, company);
      }
    }
  }

  // Normalize company names for comparison
  normalizeCompanyName(name) {
    return name
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Calculate string similarity using Levenshtein distance
  calculateSimilarity(str1, str2) {
    const matrix = [];
    const len1 = str1.length;
    const len2 = str2.length;

    for (let i = 0; i <= len2; i++) {
      matrix[i] = [i];
    }

    for (let j = 0; j <= len1; j++) {
      matrix[0][j] = j;
    }

    for (let i = 1; i <= len2; i++) {
      for (let j = 1; j <= len1; j++) {
        if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            matrix[i][j - 1] + 1,
            matrix[i - 1][j] + 1
          );
        }
      }
    }

    const maxLen = Math.max(len1, len2);
    return maxLen === 0 ? 1 : (maxLen - matrix[len2][len1]) / maxLen;
  }

  // Enrich company data with additional information
  enrichCompanyData(company) {
    if (!company) return null;

    return {
      ...company,
      tickerDisplay: this.formatTickerDisplay(company.ticker, company.exchange),
      exchangeType: utils.getExchangeType(company.exchange),
      isPennyStock: this.isPennyStock(company),
      marketCapCategory: company.marketCap || 'Unknown',
      riskLevel: this.assessRiskLevel(company),
    };
  }

  // Format ticker for display
  formatTickerDisplay(ticker, exchange) {
    const exchangeEmojis = {
      NYSE: '🏛️',
      NASDAQ: '📈',
      NYSEAMERICAN: '🇺🇸',
      OTC: '💱',
      'Pink Sheets': '🌸',
      OTCQX: '⭐',
      OTCQB: '📊',
    };

    const emoji = exchangeEmojis[exchange] || '📈';
    return `${emoji} ${ticker} (${exchange})`;
  }

  // Determine if company is likely a penny stock
  isPennyStock(company) {
    return (
      company.marketCap === 'Small' ||
      company.marketCap === 'Micro' ||
      company.exchange === 'OTC' ||
      company.exchange === 'Pink Sheets'
    );
  }

  // Assess risk level based on company characteristics
  assessRiskLevel(company) {
    let riskScore = 0;

    // Market cap risk
    if (company.marketCap === 'Small') riskScore += 2;
    if (company.marketCap === 'Micro') riskScore += 3;

    // Exchange risk
    if (company.exchange === 'OTC') riskScore += 2;
    if (company.exchange === 'Pink Sheets') riskScore += 3;

    // Sector risk (biotech is inherently riskier)
    if (company.sector === 'Biotechnology') riskScore += 1;

    if (riskScore >= 5) return 'High';
    if (riskScore >= 3) return 'Medium';
    return 'Low';
  }

  // Get companies by exchange type
  getCompaniesByExchange(exchangeType) {
    return pharmaCompanies.filter((company) => {
      const type = utils.getExchangeType(company.exchange);
      return type === exchangeType;
    });
  }

  // Get penny stocks
  getPennyStocks() {
    return pharmaCompanies.filter((company) => this.isPennyStock(company));
  }

  // Get OTC companies
  getOTCCompanies() {
    return pharmaCompanies.filter(
      (company) =>
        company.exchange === 'OTC' ||
        company.exchange === 'OTCQX' ||
        company.exchange === 'OTCQB' ||
        company.exchange === 'Pink Sheets'
    );
  }
}

// Create singleton instance
export const tickerResolver = new ComprehensiveTickerResolver();

// Export utility functions
export { utils as tickerUtils };

export default tickerResolver;
