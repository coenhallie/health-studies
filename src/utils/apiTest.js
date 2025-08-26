// Simple API Test Utility to verify proxy setup
// Run this in browser console to test API connectivity

export const testAPIs = async () => {
  console.log('🧪 Testing API Connectivity with Proxy...\n');

  const tests = [
    {
      name: 'Alpha Vantage',
      url: '/api/alphavantage/query?function=SYMBOL_SEARCH&keywords=IBM&apikey=URWCTFXIUZ79MQZ1',
      expectedField: 'bestMatches',
    },
    {
      name: 'Yahoo Finance',
      url: '/api/yahoo/v1/finance/search?q=Apple&lang=en-US&region=US&quotesCount=5&newsCount=0',
      expectedField: 'quotes',
    },
    {
      name: 'Finnhub',
      url: '/api/finnhub/api/v1/search?q=AAPL&token=d2mj25pr01qog443uq20d2mj25pr01qog443uq2g',
      expectedField: 'result',
    },
  ];

  const results = [];

  for (const test of tests) {
    try {
      console.log(`Testing ${test.name}...`);
      const response = await fetch(test.url);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();

      if (data[test.expectedField]) {
        console.log(`✅ ${test.name}: SUCCESS`);
        results.push({ name: test.name, status: 'SUCCESS', data: data });
      } else {
        console.log(
          `⚠️ ${test.name}: No expected data field '${test.expectedField}'`
        );
        results.push({ name: test.name, status: 'PARTIAL', data: data });
      }
    } catch (error) {
      console.log(`❌ ${test.name}: FAILED - ${error.message}`);
      results.push({ name: test.name, status: 'FAILED', error: error.message });
    }

    // Add longer delay between requests to respect rate limits
    await new Promise((resolve) => setTimeout(resolve, 5000)); // 5 second delay
  }

  console.log('\n📊 Test Results Summary:');
  results.forEach((result) => {
    const status =
      result.status === 'SUCCESS'
        ? '✅'
        : result.status === 'PARTIAL'
        ? '⚠️'
        : '❌';
    console.log(`${status} ${result.name}: ${result.status}`);
  });

  return results;
};

// Test individual API endpoints
export const testAlphaVantage = async (symbol = 'IBM') => {
  try {
    const response = await fetch(
      `/api/alphavantage/query?function=SYMBOL_SEARCH&keywords=${symbol}&apikey=URWCTFXIUZ79MQZ1`
    );
    const data = await response.json();
    console.log('Alpha Vantage Response:', data);
    return data;
  } catch (error) {
    console.error('Alpha Vantage Error:', error);
    return null;
  }
};

export const testYahooFinance = async (query = 'Apple') => {
  try {
    const response = await fetch(
      `/api/yahoo/v1/finance/search?q=${encodeURIComponent(
        query
      )}&lang=en-US&region=US&quotesCount=5&newsCount=0`
    );
    const data = await response.json();
    console.log('Yahoo Finance Response:', data);
    return data;
  } catch (error) {
    console.error('Yahoo Finance Error:', error);
    return null;
  }
};

export const testFinnhub = async (symbol = 'AAPL') => {
  try {
    const response = await fetch(
      `/api/finnhub/api/v1/search?q=${symbol}&token=d2mj25pr01qog443uq20d2mj25pr01qog443uq2g`
    );
    const data = await response.json();
    console.log('Finnhub Response:', data);
    return data;
  } catch (error) {
    console.error('Finnhub Error:', error);
    return null;
  }
};

// Make functions available globally for console testing
if (typeof window !== 'undefined') {
  window.testAPIs = testAPIs;
  window.testAlphaVantage = testAlphaVantage;
  window.testYahooFinance = testYahooFinance;
  window.testFinnhub = testFinnhub;
}

export default { testAPIs, testAlphaVantage, testYahooFinance, testFinnhub };
