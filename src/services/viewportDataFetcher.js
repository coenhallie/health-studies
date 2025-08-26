/**
 * Viewport-Based Data Fetching Service
 * Monitors scroll events and triggers API calls only for companies visible in the viewport
 * Includes batching, rate limiting, and exponential backoff retry logic
 */

import { ViewportObserver } from '../utils/viewportObserver.js';
import { ScrollDebouncer } from '../utils/scrollDebouncer.js';
import { apiService } from './apiService.js';
import { apiConfig } from '../config/apiConfig.js';

export class ViewportDataFetcher {
  constructor(options = {}) {
    this.options = {
      scrollDebounceDelay: 500, // 500ms scroll debounce
      batchSize: 5, // Maximum companies to fetch in one batch
      batchDelay: 100, // Delay between batched requests
      maxRetries: 3, // Maximum retry attempts
      baseRetryDelay: 1000, // Base delay for exponential backoff
      rateLimitBuffer: 100, // Buffer time before rate limit reset
      ...options,
    };

    // Initialize utilities
    this.viewportObserver = new ViewportObserver({
      rootMargin: '100px', // Start fetching slightly before entering viewport
      threshold: 0.1,
    });

    this.scrollDebouncer = new ScrollDebouncer({
      delay: this.options.scrollDebounceDelay,
    });

    // State management
    this.pendingFetches = new Set(); // Companies waiting to be fetched
    this.activeFetches = new Map(); // Currently active fetch requests
    this.fetchedData = new Map(); // Cached fetched data
    this.retryQueue = new Map(); // Failed requests awaiting retry
    this.rateLimitStatus = new Map(); // Rate limit tracking per API
    this.batchTimeout = null;

    // Callbacks
    this.callbacks = new Map();

    this.init();
  }

  /**
   * Initialize the viewport data fetcher
   */
  init() {
    // Set up viewport observer callback
    this.viewportObserver.addCallback('dataFetcher', (visibilityChanges) => {
      this.handleVisibilityChange(visibilityChanges);
    });

    // Set up scroll debouncer callback
    this.scrollDebouncer.addCallback(
      'dataFetcher',
      (scrollEvent) => {
        this.handleScrollEnd(scrollEvent);
      },
      { events: ['scrollEnd'] }
    );
  }

  /**
   * Register a table row for viewport monitoring
   * @param {HTMLElement} element - Table row element
   * @param {Object} companyData - Company data to associate with the element
   */
  observeCompanyRow(element, companyData) {
    if (!element || !companyData) return;

    this.viewportObserver.observe(element, {
      type: 'company',
      companyId: companyData.id || companyData.name,
      companyName: companyData.name,
      sponsorName: companyData.sponsorName,
      ...companyData,
    });
  }

  /**
   * Stop observing a table row
   * @param {HTMLElement} element - Table row element to stop observing
   */
  unobserveCompanyRow(element) {
    this.viewportObserver.unobserve(element);
  }

  /**
   * Handle visibility changes from the viewport observer
   * @param {Object} visibilityChanges - Object with visible and hidden arrays
   */
  handleVisibilityChange(visibilityChanges) {
    // Add newly visible companies to pending fetch queue
    visibilityChanges.visible.forEach(({ data }) => {
      if (data && data.type === 'company' && data.companyId) {
        this.queueCompanyForFetch(data);
      }
    });

    // Optionally cancel fetches for hidden companies
    visibilityChanges.hidden.forEach(({ data }) => {
      if (data && data.type === 'company' && data.companyId) {
        this.cancelPendingFetch(data.companyId);
      }
    });
  }

  /**
   * Handle scroll end events
   * @param {Object} scrollEvent - Scroll event data
   */
  handleScrollEnd(scrollEvent) {
    // Process pending fetches when scrolling stops
    this.processPendingFetches();
  }

  /**
   * Queue a company for data fetching
   * @param {Object} companyData - Company data
   */
  queueCompanyForFetch(companyData) {
    const companyId = companyData.companyId;

    // Skip if already fetched or currently fetching
    if (this.fetchedData.has(companyId) || this.activeFetches.has(companyId)) {
      return;
    }

    // Add to pending queue
    this.pendingFetches.add(companyData);

    // Debounce batch processing
    this.debounceBatchProcessing();
  }

  /**
   * Cancel a pending fetch for a company
   * @param {string} companyId - Company identifier
   */
  cancelPendingFetch(companyId) {
    // Remove from pending queue
    for (const companyData of this.pendingFetches) {
      if (companyData.companyId === companyId) {
        this.pendingFetches.delete(companyData);
        break;
      }
    }

    // Cancel active fetch if exists
    if (this.activeFetches.has(companyId)) {
      const controller = this.activeFetches.get(companyId);
      if (controller && controller.abort) {
        controller.abort();
      }
      this.activeFetches.delete(companyId);
    }
  }

  /**
   * Debounce batch processing to avoid excessive API calls
   */
  debounceBatchProcessing() {
    if (this.batchTimeout) {
      clearTimeout(this.batchTimeout);
    }

    this.batchTimeout = setTimeout(() => {
      this.processPendingFetches();
    }, this.options.batchDelay);
  }

  /**
   * Process pending fetches in batches
   */
  async processPendingFetches() {
    if (this.pendingFetches.size === 0) return;

    // Convert pending fetches to array and clear the set
    const pendingArray = Array.from(this.pendingFetches);
    this.pendingFetches.clear();

    // Process in batches
    const batches = this.createBatches(pendingArray, this.options.batchSize);

    for (const batch of batches) {
      await this.processBatch(batch);

      // Add delay between batches to respect rate limits
      if (batches.indexOf(batch) < batches.length - 1) {
        await this.delay(this.options.batchDelay);
      }
    }
  }

  /**
   * Create batches from an array
   * @param {Array} array - Array to batch
   * @param {number} batchSize - Size of each batch
   * @returns {Array} Array of batches
   */
  createBatches(array, batchSize) {
    const batches = [];
    for (let i = 0; i < array.length; i += batchSize) {
      batches.push(array.slice(i, i + batchSize));
    }
    return batches;
  }

  /**
   * Process a batch of company data fetches
   * @param {Array} batch - Batch of company data objects
   */
  async processBatch(batch) {
    const fetchPromises = batch.map((companyData) =>
      this.fetchCompanyData(companyData)
    );

    // Wait for all fetches in the batch to complete
    const results = await Promise.allSettled(fetchPromises);

    // Handle results and trigger callbacks
    results.forEach((result, index) => {
      const companyData = batch[index];

      if (result.status === 'fulfilled') {
        this.handleFetchSuccess(companyData, result.value);
      } else {
        this.handleFetchError(companyData, result.reason);
      }
    });
  }

  /**
   * Fetch data for a single company with retry logic
   * @param {Object} companyData - Company data
   * @returns {Promise} Fetch promise
   */
  async fetchCompanyData(companyData) {
    const companyId = companyData.companyId;
    const maxRetries = this.options.maxRetries;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        // Check rate limits before making request
        await this.checkRateLimits();

        // Create abort controller for this fetch
        const controller = new AbortController();
        this.activeFetches.set(companyId, controller);

        // Attempt to fetch company data
        const data = await this.performCompanyFetch(
          companyData,
          controller.signal
        );

        // Remove from active fetches
        this.activeFetches.delete(companyId);

        return data;
      } catch (error) {
        // Remove from active fetches
        this.activeFetches.delete(companyId);

        // Handle rate limit errors
        if (this.isRateLimitError(error)) {
          await this.handleRateLimitError(error);

          // Retry immediately for rate limit errors
          continue;
        }

        // Handle other errors with exponential backoff
        if (attempt < maxRetries) {
          const delay = this.calculateRetryDelay(attempt);
          await this.delay(delay);
          continue;
        }

        // Max retries exceeded
        throw error;
      }
    }
  }

  /**
   * Perform the actual company data fetch
   * @param {Object} companyData - Company data
   * @param {AbortSignal} signal - Abort signal
   * @returns {Promise} Fetch result
   */
  async performCompanyFetch(companyData, signal) {
    const sponsorName = companyData.sponsorName || companyData.companyName;

    if (!sponsorName) {
      throw new Error('No sponsor name provided for company data fetch');
    }

    // Try multiple API sources in order of preference
    const apiSources = ['yahooFinance', 'alphaVantage', 'finnhub'];
    let lastError = null;

    for (const source of apiSources) {
      try {
        // Check if this API source is rate limited
        if (this.isApiRateLimited(source)) {
          continue;
        }

        let result = null;

        switch (source) {
          case 'yahooFinance':
            result = await apiService.searchYahooFinance(sponsorName);
            break;
          case 'alphaVantage':
            result = await apiService.searchAlphaVantage(sponsorName);
            break;
          case 'finnhub':
            const apiKey = apiConfig.finnhub.apiKey;
            if (apiKey) {
              result = await apiService.searchFinnhub(sponsorName, apiKey);
            }
            break;
        }

        if (result) {
          // Enrich the result with additional data
          return {
            ...result,
            source,
            fetchedAt: Date.now(),
            companyId: companyData.companyId,
            originalQuery: sponsorName,
          };
        }
      } catch (error) {
        lastError = error;

        // Update rate limit status if needed
        if (this.isRateLimitError(error)) {
          this.updateRateLimitStatus(source, error);
        }

        continue;
      }
    }

    // If no API source worked, throw the last error
    throw lastError || new Error(`No data found for company: ${sponsorName}`);
  }

  /**
   * Check if any API is rate limited and wait if necessary
   */
  async checkRateLimits() {
    const now = Date.now();

    for (const [api, status] of this.rateLimitStatus) {
      if (status.limitedUntil && now < status.limitedUntil) {
        const waitTime =
          status.limitedUntil - now + this.options.rateLimitBuffer;
        await this.delay(waitTime);
      }
    }
  }

  /**
   * Check if a specific API is currently rate limited
   * @param {string} api - API name
   * @returns {boolean} True if rate limited
   */
  isApiRateLimited(api) {
    const status = this.rateLimitStatus.get(api);
    if (!status) return false;

    return status.limitedUntil && Date.now() < status.limitedUntil;
  }

  /**
   * Check if an error is a rate limit error
   * @param {Error} error - Error to check
   * @returns {boolean} True if rate limit error
   */
  isRateLimitError(error) {
    const message = error.message?.toLowerCase() || '';
    return (
      message.includes('rate limit') ||
      message.includes('too many requests') ||
      message.includes('429') ||
      error.status === 429
    );
  }

  /**
   * Handle rate limit errors
   * @param {Error} error - Rate limit error
   */
  async handleRateLimitError(error) {
    console.warn('Rate limit encountered:', error.message);

    // Extract wait time from error if available
    const waitTime = this.extractWaitTimeFromError(error) || 60000; // Default 1 minute

    await this.delay(waitTime);
  }

  /**
   * Update rate limit status for an API
   * @param {string} api - API name
   * @param {Error} error - Rate limit error
   */
  updateRateLimitStatus(api, error) {
    const waitTime = this.extractWaitTimeFromError(error) || 60000;

    this.rateLimitStatus.set(api, {
      limitedUntil: Date.now() + waitTime,
      lastError: error.message,
    });
  }

  /**
   * Extract wait time from rate limit error
   * @param {Error} error - Rate limit error
   * @returns {number} Wait time in milliseconds
   */
  extractWaitTimeFromError(error) {
    // Try to extract from Retry-After header or error message
    const message = error.message || '';
    const retryAfterMatch = message.match(/retry after (\d+)/i);

    if (retryAfterMatch) {
      return parseInt(retryAfterMatch[1]) * 1000;
    }

    // Default exponential backoff
    return 60000; // 1 minute
  }

  /**
   * Calculate retry delay with exponential backoff
   * @param {number} attempt - Attempt number (0-based)
   * @returns {number} Delay in milliseconds
   */
  calculateRetryDelay(attempt) {
    const baseDelay = this.options.baseRetryDelay;
    const exponentialDelay = baseDelay * Math.pow(2, attempt);
    const jitter = Math.random() * 1000; // Add jitter to prevent thundering herd

    return Math.min(exponentialDelay + jitter, 30000); // Cap at 30 seconds
  }

  /**
   * Handle successful fetch
   * @param {Object} companyData - Original company data
   * @param {Object} fetchedData - Fetched data
   */
  handleFetchSuccess(companyData, fetchedData) {
    const companyId = companyData.companyId;

    // Cache the fetched data
    this.fetchedData.set(companyId, fetchedData);

    // Remove from retry queue if it was there
    this.retryQueue.delete(companyId);

    // Trigger success callbacks
    this.triggerCallbacks('fetchSuccess', {
      companyData,
      fetchedData,
      companyId,
    });
  }

  /**
   * Handle fetch error
   * @param {Object} companyData - Original company data
   * @param {Error} error - Fetch error
   */
  handleFetchError(companyData, error) {
    const companyId = companyData.companyId;

    console.error(`Failed to fetch data for company ${companyId}:`, error);

    // Add to retry queue for later processing
    this.retryQueue.set(companyId, {
      companyData,
      error,
      retryCount: 0,
      nextRetryAt: Date.now() + this.calculateRetryDelay(0),
    });

    // Trigger error callbacks
    this.triggerCallbacks('fetchError', {
      companyData,
      error,
      companyId,
    });
  }

  /**
   * Add a callback for fetch events
   * @param {string} callbackId - Unique callback identifier
   * @param {Function} callback - Callback function
   */
  addCallback(callbackId, callback) {
    this.callbacks.set(callbackId, callback);
  }

  /**
   * Remove a callback
   * @param {string} callbackId - Callback identifier
   */
  removeCallback(callbackId) {
    this.callbacks.delete(callbackId);
  }

  /**
   * Trigger callbacks for an event
   * @param {string} eventType - Event type
   * @param {Object} eventData - Event data
   */
  triggerCallbacks(eventType, eventData) {
    this.callbacks.forEach((callback, callbackId) => {
      try {
        callback({
          eventType,
          ...eventData,
          callbackId,
        });
      } catch (error) {
        console.error(
          `Error in viewport data fetcher callback ${callbackId}:`,
          error
        );
      }
    });
  }

  /**
   * Get cached data for a company
   * @param {string} companyId - Company identifier
   * @returns {Object|null} Cached data or null
   */
  getCachedData(companyId) {
    return this.fetchedData.get(companyId) || null;
  }

  /**
   * Check if data exists for a company
   * @param {string} companyId - Company identifier
   * @returns {boolean} True if data exists
   */
  hasData(companyId) {
    return this.fetchedData.has(companyId);
  }

  /**
   * Force fetch data for a company (bypass viewport check)
   * @param {Object} companyData - Company data
   * @returns {Promise} Fetch promise
   */
  async forceFetch(companyData) {
    return this.fetchCompanyData(companyData);
  }

  /**
   * Retry failed fetches
   */
  async retryFailedFetches() {
    const now = Date.now();
    const retriesToProcess = [];

    // Find retries that are ready to be processed
    for (const [companyId, retryData] of this.retryQueue) {
      if (now >= retryData.nextRetryAt) {
        retriesToProcess.push({ companyId, ...retryData });
      }
    }

    // Process retries
    for (const retry of retriesToProcess) {
      try {
        const result = await this.fetchCompanyData(retry.companyData);
        this.handleFetchSuccess(retry.companyData, result);
      } catch (error) {
        retry.retryCount++;

        if (retry.retryCount >= this.options.maxRetries) {
          // Max retries exceeded, remove from queue
          this.retryQueue.delete(retry.companyId);
          this.triggerCallbacks('fetchFailed', {
            companyData: retry.companyData,
            error,
            companyId: retry.companyId,
          });
        } else {
          // Update retry data
          retry.nextRetryAt = now + this.calculateRetryDelay(retry.retryCount);
          this.retryQueue.set(retry.companyId, retry);
        }
      }
    }
  }

  /**
   * Utility delay function
   * @param {number} ms - Milliseconds to delay
   * @returns {Promise} Delay promise
   */
  delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Get statistics about the fetcher
   * @returns {Object} Statistics object
   */
  getStats() {
    return {
      pendingFetches: this.pendingFetches.size,
      activeFetches: this.activeFetches.size,
      cachedData: this.fetchedData.size,
      retryQueue: this.retryQueue.size,
      rateLimitedApis: Array.from(this.rateLimitStatus.keys()).filter((api) =>
        this.isApiRateLimited(api)
      ),
      observedElements: this.viewportObserver.getStats().totalObserved,
      visibleElements: this.viewportObserver.getStats().currentlyVisible,
    };
  }

  /**
   * Destroy the viewport data fetcher
   */
  destroy() {
    // Clear timeouts
    if (this.batchTimeout) {
      clearTimeout(this.batchTimeout);
    }

    // Cancel all active fetches
    for (const controller of this.activeFetches.values()) {
      if (controller && controller.abort) {
        controller.abort();
      }
    }

    // Destroy utilities
    this.viewportObserver.disconnect();
    this.scrollDebouncer.destroy();

    // Clear all data
    this.pendingFetches.clear();
    this.activeFetches.clear();
    this.fetchedData.clear();
    this.retryQueue.clear();
    this.rateLimitStatus.clear();
    this.callbacks.clear();
  }
}

// Create a default instance for easy use
export const defaultViewportDataFetcher = new ViewportDataFetcher();

// Export utility function to create new instances
export const createViewportDataFetcher = (options) =>
  new ViewportDataFetcher(options);

export default ViewportDataFetcher;
