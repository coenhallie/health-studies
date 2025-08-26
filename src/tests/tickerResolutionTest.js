// Comprehensive Test Suite for Ticker Resolution System
// Tests real API integrations and fallback mechanisms

import { tickerResolver } from '../services/tickerResolutionService.js';
import { TickerLookupService } from '../data/ticker-data-sources.js';
import { apiConfig } from '../config/apiConfig.js';

export class TickerResolutionTester {
  constructor() {
    this.testResults = [];
    this.lookupService = new TickerLookupService();
  }

  // Run all tests
  async runAllTests() {
    console.log('🧪 Starting Ticker Resolution Tests...\n');

    const testSuites = [
      () => this.testStaticDatabase(),
      () => this.testYahooFinanceAPI(),
      () => this.testAlphaVantageAPI(),
      () => this.testFinnhubAPI(),
      () => this.testPennyStockResolution(),
      () => this.testOTCCompanies(),
      () => this.testFuzzyMatching(),
      () => this.testCaching(),
      () => this.testRateLimiting(),
      () => this.testErrorHandling(),
    ];

    for (const testSuite of testSuites) {
      try {
        await testSuite();
      } catch (error) {
        console.error('Test suite failed:', error);
      }
    }

    this.printSummary();
    return this.testResults;
  }

  // Test static database resolution
  async testStaticDatabase() {
    console.log('📊 Testing Static Database Resolution...');

    const testCases = [
      { input: 'Pfizer Inc.', expected: 'PFE' },
      { input: 'pfizer', expected: 'PFE' },
      { input: 'Johnson & Johnson', expected: 'JNJ' },
      { input: 'VistaGen Therapeutics', expected: 'VTGN' },
      { input: 'Actinium Pharmaceuticals', expected: 'ATNM' },
      { input: 'BioXcel Therapeutics', expected: 'BTAI' },
      { input: 'Tonix Pharmaceuticals', expected: 'TNXP' },
      { input: 'CytoDyn Inc.', expected: 'CYDY' },
    ];

    for (const testCase of testCases) {
      try {
        const result = await tickerResolver.resolveCompanyTicker(
          testCase.input
        );
        const success = result && result.ticker === testCase.expected;

        this.logTest(
          'Static DB',
          testCase.input,
          testCase.expected,
          result?.ticker || 'null',
          success
        );
      } catch (error) {
        this.logTest(
          'Static DB',
          testCase.input,
          testCase.expected,
          'ERROR',
          false
        );
      }
    }
  }

  // Test Yahoo Finance API
  async testYahooFinanceAPI() {
    console.log('🟡 Testing Yahoo Finance API...');

    const testCases = [
      'Apple Inc.',
      'Microsoft Corporation',
      'Tesla Inc.',
      'Moderna Inc.',
      'Novavax Inc.',
    ];

    for (const company of testCases) {
      try {
        const result = await this.lookupService.searchYahooFinance(company);
        const success = result && result.ticker;

        this.logTest(
          'Yahoo API',
          company,
          'ticker',
          result?.ticker || 'null',
          success
        );

        // Add delay to respect rate limits
        await this.delay(1000);
      } catch (error) {
        this.logTest('Yahoo API', company, 'ticker', 'ERROR', false);
      }
    }
  }

  // Test Alpha Vantage API
  async testAlphaVantageAPI() {
    console.log('🔵 Testing Alpha Vantage API...');

    const testCases = ['IBM', 'AAPL', 'MSFT', 'VTGN', 'ATNM'];

    for (const symbol of testCases) {
      try {
        const result = await this.lookupService.searchAlphaVantage(symbol);
        const success = result && result.ticker;

        this.logTest(
          'Alpha Vantage',
          symbol,
          'ticker',
          result?.ticker || 'null',
          success
        );

        // Add delay to respect rate limits (demo key is very limited)
        await this.delay(12000); // 12 seconds for demo key
      } catch (error) {
        this.logTest('Alpha Vantage', symbol, 'ticker', 'ERROR', false);
      }
    }
  }

  // Test Finnhub API (if API key is available)
  async testFinnhubAPI() {
    console.log('🟢 Testing Finnhub API...');

    if (!apiConfig.finnhub.apiKey) {
      console.log('⚠️  Finnhub API key not configured, skipping tests');
      return;
    }

    const testCases = ['AAPL', 'TSLA', 'VTGN', 'ATNM'];

    for (const symbol of testCases) {
      try {
        const result = await this.lookupService.searchFinnhub(symbol);
        const success = result && result.ticker;

        this.logTest(
          'Finnhub',
          symbol,
          'ticker',
          result?.ticker || 'null',
          success
        );

        await this.delay(1000);
      } catch (error) {
        this.logTest('Finnhub', symbol, 'ticker', 'ERROR', false);
      }
    }
  }

  // Test penny stock resolution
  async testPennyStockResolution() {
    console.log('💰 Testing Penny Stock Resolution...');

    const pennyStocks = [
      'VistaGen Therapeutics',
      'Actinium Pharmaceuticals',
      'BioXcel Therapeutics',
      'Tonix Pharmaceuticals',
      'CytoDyn Inc.',
      'Ocugen Inc.',
      'Cassava Sciences',
    ];

    for (const stock of pennyStocks) {
      try {
        const result = await tickerResolver.resolveCompanyTicker(stock);
        const isPenny = result && tickerResolver.isPennyStock(result);

        this.logTest(
          'Penny Stock',
          stock,
          'is penny stock',
          isPenny ? 'YES' : 'NO',
          isPenny
        );
      } catch (error) {
        this.logTest('Penny Stock', stock, 'is penny stock', 'ERROR', false);
      }
    }
  }

  // Test OTC companies
  async testOTCCompanies() {
    console.log('💱 Testing OTC Companies...');

    const otcCompanies = ['CytoDyn Inc.', 'Roche Holding AG', 'Bayer AG'];

    for (const company of otcCompanies) {
      try {
        const result = await tickerResolver.resolveCompanyTicker(company);
        const isOTC =
          result &&
          tickerResolver
            .getOTCCompanies()
            .some((c) => c.ticker === result.ticker);

        this.logTest(
          'OTC Company',
          company,
          'is OTC',
          isOTC ? 'YES' : 'NO',
          result !== null
        );
      } catch (error) {
        this.logTest('OTC Company', company, 'is OTC', 'ERROR', false);
      }
    }
  }

  // Test fuzzy matching
  async testFuzzyMatching() {
    console.log('🔍 Testing Fuzzy Matching...');

    const fuzzyTests = [
      { input: 'pfizer', expected: 'PFE' },
      { input: 'johnson johnson', expected: 'JNJ' },
      { input: 'eli lilly', expected: 'LLY' },
      { input: 'vistagen', expected: 'VTGN' },
      { input: 'actinium pharma', expected: 'ATNM' },
    ];

    for (const test of fuzzyTests) {
      try {
        const result = await tickerResolver.resolveCompanyTicker(test.input);
        const success = result && result.ticker === test.expected;

        this.logTest(
          'Fuzzy Match',
          test.input,
          test.expected,
          result?.ticker || 'null',
          success
        );
      } catch (error) {
        this.logTest('Fuzzy Match', test.input, test.expected, 'ERROR', false);
      }
    }
  }

  // Test caching mechanism
  async testCaching() {
    console.log('🗄️ Testing Caching Mechanism...');

    const testCompany = 'Pfizer Inc.';

    // First call (should hit database/API)
    const start1 = Date.now();
    const result1 = await tickerResolver.resolveCompanyTicker(testCompany);
    const time1 = Date.now() - start1;

    // Second call (should hit cache)
    const start2 = Date.now();
    const result2 = await tickerResolver.resolveCompanyTicker(testCompany);
    const time2 = Date.now() - start2;

    const cacheWorking = time2 < time1 && result1?.ticker === result2?.ticker;

    this.logTest(
      'Cache',
      testCompany,
      'faster on 2nd call',
      `${time1}ms -> ${time2}ms`,
      cacheWorking
    );
  }

  // Test rate limiting
  async testRateLimiting() {
    console.log('⏱️ Testing Rate Limiting...');

    const service = new TickerLookupService();
    let rateLimitHit = false;

    // Make rapid calls to test rate limiting
    for (let i = 0; i < 15; i++) {
      const canCall = service.checkRateLimit('test', 10, 60000);
      if (!canCall) {
        rateLimitHit = true;
        break;
      }
    }

    this.logTest(
      'Rate Limit',
      '15 rapid calls',
      'should hit limit',
      rateLimitHit ? 'HIT' : 'NOT HIT',
      rateLimitHit
    );
  }

  // Test error handling
  async testErrorHandling() {
    console.log('❌ Testing Error Handling...');

    const errorTests = [
      { input: '', description: 'empty string' },
      { input: null, description: 'null input' },
      { input: undefined, description: 'undefined input' },
      {
        input: 'NONEXISTENT_COMPANY_XYZ123',
        description: 'non-existent company',
      },
    ];

    for (const test of errorTests) {
      try {
        const result = await tickerResolver.resolveCompanyTicker(test.input);
        const handled = result === null;

        this.logTest(
          'Error Handling',
          test.description,
          'null result',
          result === null ? 'null' : 'unexpected result',
          handled
        );
      } catch (error) {
        this.logTest(
          'Error Handling',
          test.description,
          'null result',
          'EXCEPTION',
          false
        );
      }
    }
  }

  // Helper methods
  logTest(category, input, expected, actual, success) {
    const status = success ? '✅' : '❌';
    const result = {
      category,
      input,
      expected,
      actual,
      success,
      timestamp: new Date().toISOString(),
    };

    this.testResults.push(result);
    console.log(`${status} ${category}: ${input} -> ${actual}`);
  }

  printSummary() {
    const total = this.testResults.length;
    const passed = this.testResults.filter((r) => r.success).length;
    const failed = total - passed;
    const passRate = ((passed / total) * 100).toFixed(1);

    console.log('\n📋 Test Summary:');
    console.log(`Total Tests: ${total}`);
    console.log(`Passed: ${passed} (${passRate}%)`);
    console.log(`Failed: ${failed}`);

    if (failed > 0) {
      console.log('\n❌ Failed Tests:');
      this.testResults
        .filter((r) => !r.success)
        .forEach((r) => console.log(`  - ${r.category}: ${r.input}`));
    }
  }

  delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

// Export test runner
export const runTickerTests = async () => {
  const tester = new TickerResolutionTester();
  return await tester.runAllTests();
};

// Auto-run tests if this file is executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  runTickerTests();
}

export default TickerResolutionTester;
